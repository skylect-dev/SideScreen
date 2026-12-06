using System.Collections.Concurrent;
using System.Diagnostics;
using System.IO;
using System.Text.RegularExpressions;
using Windows.Foundation;
using Windows.UI.Notifications;
using Windows.UI.Notifications.Management;
using SideScreen.Models;

namespace SideScreen.Services;

public sealed class NotificationService
{
    private readonly ConcurrentDictionary<string, string?> _iconCache = new(StringComparer.OrdinalIgnoreCase);
    private readonly HashSet<uint> _seenIds = [];
    private readonly SemaphoreSlim _pollGate = new(1, 1);

    private UserNotificationListener? _listener;
    private NotificationSummary _latest = new();
    private bool _initialized;
    private bool _accessRequested;
    private int _lastDiscordWindowUnread;

    public event Action<NotificationItem>? NewNotificationArrived;

    public NotificationSummary Latest => _latest;

    public async Task InitializeAsync()
    {
        try
        {
            _listener = UserNotificationListener.Current;
            if (_listener is null)
            {
                _latest = new NotificationSummary { AccessStatus = "Unsupported" };
                return;
            }

            if (!_accessRequested)
            {
                _accessRequested = true;
                var status = await _listener.RequestAccessAsync();
                _latest.AccessStatus = status.ToString();
                LogService.Info($"NotificationListener access status: {status}");
            }

            _listener.NotificationChanged += (_, _) => _ = RefreshAsync(true);
            await RefreshAsync(true);
        }
        catch (Exception ex)
        {
            _latest = new NotificationSummary { AccessStatus = "Unsupported" };
            LogService.Error("NotificationService.InitializeAsync failed", ex);
        }
    }

    public async Task<NotificationSummary> RefreshAsync(bool emitPopups)
    {
        if (!await _pollGate.WaitAsync(0))
            return _latest;

        try
        {
            if (_listener is null)
            {
                _latest = new NotificationSummary { AccessStatus = "Unsupported" };
                return _latest;
            }

            var access = _listener.GetAccessStatus();
            if (access != UserNotificationListenerAccessStatus.Allowed)
            {
                _latest = new NotificationSummary { AccessStatus = access.ToString() };
                return _latest;
            }

            var toasts = await _listener.GetNotificationsAsync(NotificationKinds.Toast);
            var items = new List<(string AppId, NotificationItem Item)>();
            var newItems = new List<NotificationItem>();
            var currentIds = new HashSet<uint>();

            foreach (var u in toasts.OrderByDescending(x => x.CreationTime))
            {
                currentIds.Add(u.Id);

                var appId = u.AppInfo?.AppUserModelId ?? u.AppInfo?.PackageFamilyName ?? "Windows";
                var appName = u.AppInfo?.DisplayInfo?.DisplayName?.Trim();
                if (string.IsNullOrWhiteSpace(appName))
                    appName = CleanAppId(appId);

                var (title, body) = ExtractToastText(u);
                if (string.IsNullOrWhiteSpace(title) && string.IsNullOrWhiteSpace(body))
                    title = appName;

                var icon = await GetOrLoadAppIconAsync(appId, u.AppInfo);
                var tsMs = u.CreationTime.ToUnixTimeMilliseconds();

                var item = new NotificationItem
                {
                    Id = u.Id,
                    AppName = appName,
                    Title = title,
                    Body = body,
                    IconBase64 = icon,
                    TimestampMs = tsMs
                };

                items.Add((appId, item));

                if (_initialized && !_seenIds.Contains(u.Id))
                {
                    newItems.Add(item);
                }
            }

            // Track seen IDs cleanly
            foreach (var id in currentIds)
                _seenIds.Add(id);

            if (!_initialized)
                _initialized = true;

            // Group by app for badge widget
            var badges = items
                .GroupBy(x => x.Item.AppName, StringComparer.OrdinalIgnoreCase)
                .Select(g =>
                {
                    var latest = g.OrderByDescending(x => x.Item.TimestampMs).First();
                    return new AppNotificationBadge
                    {
                        AppId = latest.AppId,
                        AppName = latest.Item.AppName,
                        Count = g.Count(),
                        IconBase64 = g.Select(x => x.Item.IconBase64).FirstOrDefault(x => x is not null),
                        LatestTitle = latest.Item.Title,
                        LatestBody = latest.Item.Body,
                        LatestTimeMs = latest.Item.TimestampMs
                    };
                })
                .OrderByDescending(b => b.LatestTimeMs)
                .ToList();

            // Bonus Discord unread-badge fallback if Discord isn't already in Windows Action Center
            var hasDiscordToast = badges.Any(b => b.AppName.Contains("Discord", StringComparison.OrdinalIgnoreCase));
            if (!hasDiscordToast)
            {
                var discordUnread = GetDiscordWindowUnreadCount();
                if (discordUnread > 0)
                {
                    var discordBadge = new AppNotificationBadge
                    {
                        AppId = "Discord",
                        AppName = "Discord",
                        Count = discordUnread,
                        IconBase64 = _iconCache.TryGetValue("Discord", out var cached) ? cached : null,
                        LatestTitle = $"{discordUnread} unread ping{(discordUnread == 1 ? "" : "s")}",
                        LatestBody = "Detected via Discord taskbar badge",
                        LatestTimeMs = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()
                    };
                    badges.Insert(0, discordBadge);

                    if (emitPopups && discordUnread > _lastDiscordWindowUnread)
                    {
                        newItems.Add(new NotificationItem
                        {
                            Id = (uint)(900000000 + discordUnread),
                            AppName = "Discord",
                            Title = "New Discord Ping",
                            Body = $"You have {discordUnread} unread notification{(discordUnread == 1 ? "" : "s")} in Discord",
                            IconBase64 = discordBadge.IconBase64,
                            TimestampMs = discordBadge.LatestTimeMs
                        });
                    }
                }
                _lastDiscordWindowUnread = discordUnread;
            }

            var totalCount = badges.Sum(b => b.Count);
            _latest = new NotificationSummary
            {
                AccessStatus = "Allowed",
                TotalCount = totalCount,
                Apps = badges,
                Recent = items.Take(8).Select(x => x.Item).ToList()
            };

            if (emitPopups)
            {
                foreach (var n in newItems.OrderBy(x => x.TimestampMs))
                {
                    NewNotificationArrived?.Invoke(n);
                }
            }

            return _latest;
        }
        catch (Exception ex)
        {
            LogService.Error("NotificationService.RefreshAsync failed", ex);
            return _latest;
        }
        finally
        {
            _pollGate.Release();
        }
    }

    private async Task<string?> GetOrLoadAppIconAsync(string appId, global::Windows.ApplicationModel.AppInfo? appInfo)
    {
        if (_iconCache.TryGetValue(appId, out var existing))
            return existing;

        string? dataUri = null;
        try
        {
            var logoRef = appInfo?.DisplayInfo?.GetLogo(new global::Windows.Foundation.Size(64, 64));
            if (logoRef is not null)
            {
                using var stream = await logoRef.OpenReadAsync();
                using var netStream = stream.AsStreamForRead();
                using var ms = new MemoryStream();
                await netStream.CopyToAsync(ms);
                if (ms.Length > 0)
                {
                    var mime = string.IsNullOrWhiteSpace(stream.ContentType) ? "image/png" : stream.ContentType;
                    dataUri = $"data:{mime};base64,{Convert.ToBase64String(ms.ToArray())}";
                }
            }
        }
        catch { /* ignore missing app icon */ }

        _iconCache[appId] = dataUri;
        if (appId.Contains("Discord", StringComparison.OrdinalIgnoreCase) && dataUri is not null)
        {
            _iconCache["Discord"] = dataUri;
        }
        return dataUri;
    }

    private static (string Title, string Body) ExtractToastText(UserNotification u)
    {
        try
        {
            var binding = u.Notification?.Visual?.GetBinding(KnownNotificationBindings.ToastGeneric);
            if (binding is null) return ("", "");

            var texts = binding.GetTextElements()
                .Select(t => t.Text?.Trim() ?? "")
                .Where(t => !string.IsNullOrEmpty(t))
                .ToList();

            if (texts.Count == 0) return ("", "");
            var title = texts[0];
            var body = texts.Count > 1 ? string.Join(" · ", texts.Skip(1)) : "";
            return (title, body);
        }
        catch
        {
            return ("", "");
        }
    }

    private static int GetDiscordWindowUnreadCount()
    {
        try
        {
            foreach (var proc in Process.GetProcessesByName("Discord"))
            {
                var title = proc.MainWindowTitle;
                if (string.IsNullOrWhiteSpace(title)) continue;
                var m = Regex.Match(title, @"^\((\d+)\)");
                if (m.Success && int.TryParse(m.Groups[1].Value, out var count))
                    return count;
            }
        }
        catch { /* ignore */ }
        return 0;
    }

    private static string CleanAppId(string appId)
    {
        if (appId.Contains("Discord", StringComparison.OrdinalIgnoreCase)) return "Discord";
        if (appId.Contains("Slack", StringComparison.OrdinalIgnoreCase)) return "Slack";
        if (appId.Contains("Teams", StringComparison.OrdinalIgnoreCase)) return "Teams";
        if (appId.Contains("Steam", StringComparison.OrdinalIgnoreCase)) return "Steam";
        if (appId.Contains("Spotify", StringComparison.OrdinalIgnoreCase)) return "Spotify";
        if (appId.Contains("Chrome", StringComparison.OrdinalIgnoreCase)) return "Chrome";
        if (appId.Contains("Edge", StringComparison.OrdinalIgnoreCase)) return "Edge";
        var basePart = appId.Split('!')[0];
        var lastDot = basePart.LastIndexOf('.');
        return lastDot >= 0 && lastDot < basePart.Length - 1 ? basePart[(lastDot + 1)..] : basePart;
    }
}
