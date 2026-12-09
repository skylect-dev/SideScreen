using System.IO;
using Microsoft.Win32;
using SideScreen.Models;
using SideScreen.Windows;
using Application = System.Windows.Application;
using WindowState = System.Windows.WindowState;

namespace SideScreen.Services;

public sealed class AppCoordinator : IDisposable
{
    private readonly ConfigService _configService = new();
    private readonly MonitorService _monitorService = new();
    private readonly HardwareMonitorService _hardwareService = new();
    private readonly MediaService _mediaService = new();
    private readonly WeatherService _weatherService = new();
    private readonly AudioSpectrumService _audioService = new();
    private readonly NotificationService _notificationService = new();
    private readonly TrayService _trayService = new();

    private readonly string _webUiDir;
    private readonly CancellationTokenSource _cts = new();

    private StudioWindow? _studioWindow;
    private DisplayWindow? _displayWindow;
    private TelemetrySnapshot? _latestSnapshot;
    private MediaTelemetry _cachedMedia = new();
    private DateTime _lastMediaUtc = DateTime.MinValue;
    private bool _isGameModeActive;
    private bool _isDisposed;
    private bool _isExiting;

    public bool ShouldMinimizeToTrayOnClose => !_isExiting && _configService.Current.MinimizeToTrayOnClose;

    public AppCoordinator()
    {
        _webUiDir = Path.Combine(AppContext.BaseDirectory, "WebUI");
    }

    public bool Start(bool launchedAtStartup)
    {
        LogService.Clear();
        LogService.Info($"Starting SideScreen (launchedAtStartup={launchedAtStartup}, elevated={StartupService.IsElevated()})");
        var monitors = _monitorService.GetMonitors();
        LogService.Info($"Detected {monitors.Count} monitor(s): {string.Join(", ", monitors.Select(m => $"{m.DeviceName} {m.Width}x{m.Height}"))}");
        var config = _configService.Load(monitors);

        if (config.AlwaysRunAsAdmin && !StartupService.IsElevated())
        {
            LogService.Info("AlwaysRunAsAdmin is enabled; requesting UAC elevation...");
            if (StartupService.RestartAsAdministrator(launchedAtStartup ? "--startup" : null))
            {
                return false;
            }
            LogService.Info("UAC elevation declined or failed; continuing in Standard Mode.");
        }

        StartupService.SyncStartupRegistration(config.StartWithWindows, config.AlwaysRunAsAdmin);

        _trayService.OpenStudioRequested += () => Application.Current.Dispatcher.Invoke(ShowStudio);
        _trayService.ToggleDisplayRequested += () => Application.Current.Dispatcher.Invoke(ToggleDisplay);
        _trayService.ToggleClickThroughRequested += () => Application.Current.Dispatcher.Invoke(ToggleClickThrough);
        _trayService.StepPageRequested += delta => Application.Current.Dispatcher.Invoke(() => StepPage(delta));
        _trayService.SelectProfileRequested += id => Application.Current.Dispatcher.Invoke(() => SelectProfile(id));
        _trayService.ExitRequested += () => Application.Current.Dispatcher.Invoke(ExitApplication);

        SystemEvents.DisplaySettingsChanged += OnDisplaySettingsChanged;

        if (config.DisplayEnabledOnStartup)
        {
            LaunchDisplay();
        }

        if (!(launchedAtStartup && config.StartMinimizedToTray))
        {
            ShowStudio();
        }

        RefreshTray();
        SyncAudioCapture();
        _notificationService.NewNotificationArrived += OnNewNotificationArrived;
        _ = _notificationService.InitializeAsync();
        _ = RunTelemetryLoopAsync(_cts.Token);
        _ = RunAudioLoopAsync(_cts.Token);
        return true;
    }

    public void ShowStudio()
    {
        if (_studioWindow is null)
        {
            _studioWindow = new StudioWindow(this, _webUiDir, _configService.MediaDir, _configService.AppDataDir);
            _studioWindow.Closed += (_, _) => _studioWindow = null;
        }

        if (!_studioWindow.IsVisible)
            _studioWindow.Show();

        if (_studioWindow.WindowState == WindowState.Minimized)
            _studioWindow.WindowState = WindowState.Normal;

        _studioWindow.Topmost = true;
        _studioWindow.Topmost = false;
        _studioWindow.Activate();
    }

    public void ToggleDisplay()
    {
        if (_displayWindow is not null)
        {
            StopDisplay();
        }
        else
        {
            LaunchDisplay();
        }

        _configService.Update(c => c.DisplayEnabledOnStartup = _displayWindow is not null);
        RefreshTray();
        _studioWindow?.PushMessage(BuildStatusPayload());
    }

    public void LaunchDisplay()
    {
        var config = _configService.Current;
        var monitor = _monitorService.ResolveSelectedMonitor(config.SelectedMonitorDeviceName);
        if (monitor is null) return;

        if (_displayWindow is null)
        {
            _displayWindow = new DisplayWindow(
                this,
                monitor,
                config.AlwaysOnTop,
                config.HideCursorOnDisplay,
                config.DisplayClickThrough,
                config.PageHotkeysEnabled,
                _webUiDir,
                _configService.MediaDir,
                _configService.AppDataDir);

            _displayWindow.Closed += (_, _) =>
            {
                _displayWindow = null;
                RefreshTray();
                _studioWindow?.PushMessage(BuildStatusPayload());
            };
            _displayWindow.Show();
        }
        else
        {
            _displayWindow.UpdatePlacement(
                monitor,
                config.AlwaysOnTop,
                config.HideCursorOnDisplay,
                config.DisplayClickThrough,
                config.PageHotkeysEnabled);
        }

        _displayWindow.PushState(config, _configService.GetActiveProfile(), monitor, _latestSnapshot);
        RefreshTray();
    }

    public void StopDisplay()
    {
        if (_displayWindow is null) return;
        _displayWindow.Close();
        _displayWindow = null;
        RefreshTray();
    }

    public void SendTestNotificationPopup()
    {
        var item = new NotificationItem
        {
            Id = (uint)Random.Shared.Next(100000, 999999),
            AppName = "Discord",
            Title = "Alex · #general",
            Body = "Hop in voice chat! Ready for another match?",
            TimestampMs = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()
        };
        PushNotificationPopup(item, forceInStudio: true);
    }

    private void OnNewNotificationArrived(NotificationItem item)
    {
        if (!_configService.Current.NotificationsEnabled || !_configService.Current.NotificationPopupEnabled)
            return;
        PushNotificationPopup(item, forceInStudio: false);
    }

    private void PushNotificationPopup(NotificationItem item, bool forceInStudio)
    {
        var cfg = _configService.Current;
        _ = Application.Current.Dispatcher.BeginInvoke(() =>
        {
            _displayWindow?.PushNotificationPopup(item, cfg);
            if (forceInStudio || _studioWindow is { IsVisible: true })
            {
                _studioWindow?.PushMessage(new { type = "notificationPopup", item, config = cfg });
            }
        });
    }

    public void ToggleClickThrough()
    {
        _configService.Update(c => c.DisplayClickThrough = !c.DisplayClickThrough);
        SyncDisplayWithCurrentConfig();
        RefreshTray();
        _studioWindow?.PushMessage(BuildStudioInitPayload());
    }

    public void StepPage(int delta)
    {
        var cfg = _configService.Current;
        var pages = cfg.PageIds.Where(id => cfg.Profiles.Any(p => p.Id == id)).ToList();
        if (pages.Count <= 1) return;

        var idx = pages.IndexOf(cfg.ActiveProfileId);
        if (idx < 0) idx = 0;
        var nextIdx = ((idx + delta) % pages.Count + pages.Count) % pages.Count;
        var nextId = pages[nextIdx];
        SelectProfile(nextId);
    }

    public Task ControlMediaAsync(string action) => _mediaService.ControlAsync(action);

    public void ResetDisplayPeaks() => _displayWindow?.ResetPeaks();

    public Task<UpdateCheckResult> CheckForUpdatesAsync(string? source) => UpdateService.CheckForUpdatesAsync(source);

    public void SelectProfile(string profileId)
    {
        _configService.Update(c => c.ActiveProfileId = profileId);
        SyncAudioCapture();
        SyncDisplayWithCurrentConfig();
        RefreshTray();
        _studioWindow?.PushMessage(new { type = "activeProfileChanged", activeProfileId = profileId });
    }

    public void ResetConfigToDefaults()
    {
        var fresh = new AppConfig
        {
            Profiles = ConfigService.BuildBuiltInPresets()
        };
        fresh.ActiveProfileId = fresh.Profiles.FirstOrDefault()?.Id ?? "";
        fresh.PageIds = [fresh.ActiveProfileId];
        ApplyConfigFromStudio(fresh);
    }

    public void ApplyConfigFromStudio(AppConfig updated)
    {
        _configService.Update(c =>
        {
            c.SelectedMonitorDeviceName = updated.SelectedMonitorDeviceName;
            c.ActiveProfileId = updated.ActiveProfileId;
            c.DisplayEnabledOnStartup = updated.DisplayEnabledOnStartup;
            c.StartWithWindows = updated.StartWithWindows;
            c.AlwaysRunAsAdmin = updated.AlwaysRunAsAdmin;
            c.SuppressAdminPrompt = updated.SuppressAdminPrompt;
            c.StartMinimizedToTray = updated.StartMinimizedToTray;
            c.MinimizeToTrayOnClose = updated.MinimizeToTrayOnClose;
            c.AlwaysOnTop = updated.AlwaysOnTop;
            c.HideCursorOnDisplay = updated.HideCursorOnDisplay;
            c.DisplayClickThrough = updated.DisplayClickThrough;
            c.TouchMediaControls = updated.TouchMediaControls;
            c.PauseWhenFullscreenGame = updated.PauseWhenFullscreenGame;
            c.SwipeEnabled = updated.SwipeEnabled;
            c.PageHotkeysEnabled = updated.PageHotkeysEnabled;
            c.ShowPageIndicator = updated.ShowPageIndicator;
            c.AutoCycleSeconds = Math.Clamp(updated.AutoCycleSeconds, 0, 3600);
            c.PageIds = updated.PageIds ?? [];
            c.UpdateSource = updated.UpdateSource ?? "";
            c.PollingIntervalMs = Math.Clamp(updated.PollingIntervalMs, 100, 5000);
            c.TemperatureUnit = updated.TemperatureUnit;
            c.WeatherTemperatureUnit = updated.WeatherTemperatureUnit;
            c.WeatherCity = updated.WeatherCity;
            c.WeatherLat = updated.WeatherLat;
            c.WeatherLon = updated.WeatherLon;
            c.ClockFormat = updated.ClockFormat;
            c.AudioSourceId = updated.AudioSourceId;
            c.AudioSensitivity = Math.Clamp(updated.AudioSensitivity, 0.3, 4.0);
            c.NotificationsEnabled = updated.NotificationsEnabled;
            c.NotificationPopupEnabled = updated.NotificationPopupEnabled;
            c.NotificationPopupStyle = updated.NotificationPopupStyle;
            c.NotificationPopupPosition = updated.NotificationPopupPosition;
            c.NotificationPopupDurationSec = Math.Clamp(updated.NotificationPopupDurationSec, 2, 20);
            c.HasCompletedOnboarding = updated.HasCompletedOnboarding;
            if (updated.Profiles.Count > 0)
                c.Profiles = updated.Profiles;
        });

        StartupService.SyncStartupRegistration(
            _configService.Current.StartWithWindows,
            _configService.Current.AlwaysRunAsAdmin);

        SyncAudioCapture();
        SyncDisplayWithCurrentConfig();
        RefreshTray();
    }

    public void IdentifyMonitors()
    {
        var monitors = _monitorService.GetMonitors();
        foreach (var m in monitors)
        {
            var overlay = new IdentifyOverlayWindow(m);
            overlay.Show();
        }
    }

    public void RefreshMonitors()
    {
        var monitors = _monitorService.GetMonitors();
        if (monitors.Count > 0 && monitors.All(m => m.DeviceName != _configService.Current.SelectedMonitorDeviceName))
        {
            var preferred = monitors.FirstOrDefault(m => !m.IsPrimary) ?? monitors[0];
            _configService.Update(c => c.SelectedMonitorDeviceName = preferred.DeviceName);
        }
        SyncDisplayWithCurrentConfig();
    }

    public string ImportMediaFile(string sourcePath) => _configService.ImportMediaFile(sourcePath);

    public string? ExportProfileJson(string profileId) => _configService.ExportProfileJson(profileId);

    public ScreenProfile ImportProfileJson(string json)
    {
        var profile = _configService.ImportProfileJson(json);
        SyncDisplayWithCurrentConfig();
        RefreshTray();
        return profile;
    }

    public void RestoreBuiltInPresets()
    {
        var builtIns = ConfigService.BuildBuiltInPresets();
        _configService.Update(c =>
        {
            var custom = c.Profiles.Where(p => builtIns.All(b => b.Id != p.Id)).ToList();
            c.Profiles = [.. builtIns, .. custom];
            if (c.Profiles.All(p => p.Id != c.ActiveProfileId))
                c.ActiveProfileId = c.Profiles[0].Id;
        });
        SyncAudioCapture();
        SyncDisplayWithCurrentConfig();
        RefreshTray();
    }

    public Task<(bool Ok, string City, double Lat, double Lon)> ResolveWeatherCityAsync(string query)
        => _weatherService.ResolveCityAsync(query);

    public void RestartAsAdmin(bool? alwaysRunAsAdmin = null)
    {
        if (alwaysRunAsAdmin.HasValue)
        {
            _configService.Update(c =>
            {
                c.AlwaysRunAsAdmin = alwaysRunAsAdmin.Value;
                if (alwaysRunAsAdmin.Value) c.SuppressAdminPrompt = true;
            });
        }

        if (StartupService.RestartAsAdministrator())
        {
            ExitApplication();
        }
    }

    public object BuildStudioInitPayload()
    {
        var monitors = _monitorService.GetMonitors();
        return new
        {
            type = "init",
            config = _configService.Current,
            monitors,
            audioDevices = _audioService.GetDevices(),
            isElevated = StartupService.IsElevated(),
            isDisplayActive = _displayWindow is not null,
            isGameModeActive = _isGameModeActive,
            appVersion = UpdateService.GetCurrentVersion(),
            snapshot = _latestSnapshot
        };
    }

    public object BuildAudioDevicesPayload() => new
    {
        type = "audioDevices",
        audioDevices = _audioService.GetDevices()
    };

    public object BuildStatusPayload() => new
    {
        type = "status",
        isDisplayActive = _displayWindow is not null,
        isElevated = StartupService.IsElevated()
    };

    private void SyncDisplayWithCurrentConfig()
    {
        if (_displayWindow is null) return;

        var config = _configService.Current;
        var monitor = _monitorService.ResolveSelectedMonitor(config.SelectedMonitorDeviceName);
        if (monitor is null) return;

        _displayWindow.UpdatePlacement(
            monitor,
            config.AlwaysOnTop,
            config.HideCursorOnDisplay,
            config.DisplayClickThrough,
            config.PageHotkeysEnabled);
        _displayWindow.PushState(config, _configService.GetActiveProfile(), monitor, _latestSnapshot);
    }

    private void RefreshTray()
    {
        _trayService.RefreshState(
            _displayWindow is not null,
            _configService.Current.DisplayClickThrough,
            _configService.Current.Profiles,
            _configService.Current.ActiveProfileId);
    }

    private void OnDisplaySettingsChanged(object? sender, EventArgs e)
    {
        Application.Current.Dispatcher.BeginInvoke(() =>
        {
            RefreshMonitors();
            _studioWindow?.PushMessage(BuildStudioInitPayload());
        });
    }

    private void SyncAudioCapture()
    {
        var cfg = _configService.Current;
        var profile = _configService.GetActiveProfile();
        var hasViz = profile.Widgets.Any(w => w.Type == "audio_viz");
        var shouldCapture = hasViz && !_isGameModeActive;
        _audioService.Configure(cfg.AudioSourceId, cfg.AudioSensitivity, shouldCapture);
    }

    private async Task RunTelemetryLoopAsync(CancellationToken ct)
    {
        var lastGameCheckUtc = DateTime.MinValue;
        var lastAutoCycleUtc = DateTime.UtcNow;

        while (!ct.IsCancellationRequested)
        {
            var cycleStart = DateTime.UtcNow;
            try
            {
                var config = _configService.Current;

                if (config.AutoCycleSeconds > 0 &&
                    config.PageIds.Count > 1 &&
                    !_isGameModeActive &&
                    _displayWindow is not null &&
                    (cycleStart - lastAutoCycleUtc).TotalSeconds >= config.AutoCycleSeconds)
                {
                    lastAutoCycleUtc = cycleStart;
                    _ = Application.Current.Dispatcher.BeginInvoke(() => StepPage(1));
                }

                if ((cycleStart - lastGameCheckUtc).TotalMilliseconds >= 1000)
                {
                    lastGameCheckUtc = cycleStart;
                    var nextGameMode = config.PauseWhenFullscreenGame && GameModeService.IsFullscreenGameActive();
                    if (nextGameMode != _isGameModeActive)
                    {
                        _isGameModeActive = nextGameMode;
                        SyncAudioCapture();
                        LogService.Info($"Auto Game Mode changed: {_isGameModeActive}");
                    }
                }

                if ((cycleStart - _lastMediaUtc).TotalMilliseconds >= 500)
                {
                    _cachedMedia = await _mediaService.GetCurrentMediaAsync();
                    _lastMediaUtc = DateTime.UtcNow;
                }

                var notifications = config.NotificationsEnabled
                    ? await _notificationService.RefreshAsync(config.NotificationPopupEnabled)
                    : new NotificationSummary { AccessStatus = "Disabled" };

                var weather = _weatherService.GetCachedOrRefresh(config.WeatherCity, config.WeatherLat, config.WeatherLon);
                var audio = _audioService.Sample();
                var gameMode = _isGameModeActive;
                var snapshot = await Task.Run(() => _hardwareService.Sample(_cachedMedia, weather, audio, notifications, gameMode), ct);
                if (_latestSnapshot is null)
                {
                    LogService.Info($"First telemetry sample: CPU={snapshot.Cpu.Name} ({snapshot.Cpu.LoadPercent}% {snapshot.Cpu.TempC}C), GPU={snapshot.Gpu.Name} ({snapshot.Gpu.LoadPercent}% {snapshot.Gpu.TempC}C), RAM={snapshot.Memory.UsedGb}/{snapshot.Memory.TotalGb}GB, RawSensors={snapshot.RawSensors.Count}");
                }
                _latestSnapshot = snapshot;

                _ = Application.Current.Dispatcher.BeginInvoke(() =>
                {
                    _displayWindow?.PushTelemetry(snapshot);
                    if (_studioWindow is { IsVisible: true })
                    {
                        _studioWindow.PushMessage(new { type = "telemetry", snapshot });
                    }
                });

                var targetInterval = _isGameModeActive
                    ? Math.Max(1000, config.PollingIntervalMs)
                    : Math.Clamp(config.PollingIntervalMs, 100, 5000);
                var elapsed = (int)(DateTime.UtcNow - cycleStart).TotalMilliseconds;
                var delay = Math.Max(40, targetInterval - elapsed);
                await Task.Delay(delay, ct);
            }
            catch (OperationCanceledException)
            {
                break;
            }
            catch (Exception ex)
            {
                LogService.Error("Telemetry loop error", ex);
                await Task.Delay(1000, ct);
            }
        }
    }

    private async Task RunAudioLoopAsync(CancellationToken ct)
    {
        while (!ct.IsCancellationRequested)
        {
            try
            {
                await Task.Delay(33, ct);
                if (_isGameModeActive) continue;

                var profile = _configService.GetActiveProfile();
                if (!profile.Widgets.Any(w => w.Type == "audio_viz")) continue;

                var audio = _audioService.Sample();
                _ = Application.Current.Dispatcher.BeginInvoke(() =>
                {
                    _displayWindow?.PushAudio(audio);
                    if (_studioWindow is { IsVisible: true })
                    {
                        _studioWindow.PushMessage(new { type = "audio", audio });
                    }
                });
            }
            catch (OperationCanceledException)
            {
                break;
            }
            catch { /* ignore transient audio frame error */ }
        }
    }

    public void ExitApplication()
    {
        _isExiting = true;
        Dispose();
        Application.Current.Shutdown();
    }

    public void Dispose()
    {
        if (_isDisposed) return;
        _isDisposed = true;
        _cts.Cancel();
        SystemEvents.DisplaySettingsChanged -= OnDisplaySettingsChanged;
        _trayService.Dispose();
        _audioService.Dispose();
        _hardwareService.Dispose();
        _cts.Dispose();
    }
}
