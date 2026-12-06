using System.IO;
using System.Runtime.InteropServices;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Windows;
using System.Windows.Interop;
using Microsoft.Web.WebView2.Core;
using SideScreen.Models;
using SideScreen.Services;

namespace SideScreen.Windows;

public partial class DisplayWindow : Window
{
    private const int GwlExStyle = -20;
    private const int WsExToolWindow = 0x00000080;
    private const int WsExNoActivate = 0x08000000;
    private const int WsExTransparent = 0x00000020;
    private const uint SwpNoActivate = 0x0010;
    private const uint SwpShowWindow = 0x0040;
    private const uint SwpFrameChanged = 0x0020;
    private const int WmHotkey = 0x0312;
    private const int HotkeyPrevId = 9001;
    private const int HotkeyNextId = 9002;
    private const uint ModAlt = 0x0001;
    private const uint ModControl = 0x0002;
    private const uint ModNoRepeat = 0x4000;
    private const uint VkLeft = 0x25;
    private const uint VkRight = 0x27;
    private static readonly IntPtr HwndTopMost = new(-1);
    private static readonly IntPtr HwndNoTopMost = new(-2);

    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        NumberHandling = JsonNumberHandling.AllowNamedFloatingPointLiterals
    };

    [DllImport("user32.dll")]
    private static extern int GetWindowLong(IntPtr hwnd, int index);

    [DllImport("user32.dll")]
    private static extern int SetWindowLong(IntPtr hwnd, int index, int newStyle);

    [DllImport("user32.dll")]
    private static extern bool SetWindowPos(IntPtr hwnd, IntPtr hwndInsertAfter, int x, int y, int cx, int cy, uint flags);

    [DllImport("user32.dll")]
    private static extern bool RegisterHotKey(IntPtr hWnd, int id, uint fsModifiers, uint vk);

    [DllImport("user32.dll")]
    private static extern bool UnregisterHotKey(IntPtr hWnd, int id);

    private readonly AppCoordinator _coordinator;
    private readonly string _webUiDir;
    private readonly string _mediaDir;
    private readonly string _userDataDir;
    private MonitorInfo _monitor;
    private bool _alwaysOnTop;
    private bool _clickThrough;
    private bool _hotkeysEnabled;
    private bool _webReady;
    private string? _lastStateJson;

    public DisplayWindow(
        AppCoordinator coordinator,
        MonitorInfo monitor,
        bool alwaysOnTop,
        bool hideCursor,
        bool clickThrough,
        bool hotkeysEnabled,
        string webUiDir,
        string mediaDir,
        string userDataDir)
    {
        InitializeComponent();
        _coordinator = coordinator;
        _monitor = monitor;
        _alwaysOnTop = alwaysOnTop;
        _clickThrough = clickThrough;
        _hotkeysEnabled = hotkeysEnabled;
        _webUiDir = webUiDir;
        _mediaDir = mediaDir;
        _userDataDir = userDataDir;

        ApplyCursorSetting(hideCursor);

        SourceInitialized += (_, _) =>
        {
            var hwnd = new WindowInteropHelper(this).Handle;
            HwndSource.FromHwnd(hwnd)?.AddHook(WndProc);
            ApplyWindowStyles();
            ApplyHotkeys();
            ApplyMonitorPlacement();
        };

        Closed += (_, _) =>
        {
            var hwnd = new WindowInteropHelper(this).Handle;
            if (hwnd != IntPtr.Zero)
            {
                UnregisterHotKey(hwnd, HotkeyPrevId);
                UnregisterHotKey(hwnd, HotkeyNextId);
            }
        };

        Loaded += async (_, _) =>
        {
            ApplyMonitorPlacement();
            LogService.Info($"DisplayWindow Loaded fired (size={ActualWidth}x{ActualHeight}, target={_monitor.X},{_monitor.Y} {_monitor.Width}x{_monitor.Height})");
            await InitializeWebViewAsync();
        };
    }

    public void UpdatePlacement(MonitorInfo monitor, bool alwaysOnTop, bool hideCursor, bool clickThrough, bool hotkeysEnabled)
    {
        _monitor = monitor;
        _alwaysOnTop = alwaysOnTop;
        _clickThrough = clickThrough;
        _hotkeysEnabled = hotkeysEnabled;
        ApplyCursorSetting(hideCursor);
        ApplyWindowStyles();
        ApplyHotkeys();
        ApplyMonitorPlacement();
    }

    public void PushState(AppConfig config, ScreenProfile profile, MonitorInfo monitor, TelemetrySnapshot? snapshot)
    {
        try
        {
            var payload = new
            {
                type = "state",
                config,
                profile,
                monitor,
                snapshot
            };
            var json = JsonSerializer.Serialize(payload, JsonOptions);
            _lastStateJson = json;

            Dispatcher.BeginInvoke(() =>
            {
                if (!_webReady) return;
                try
                {
                    WebView.CoreWebView2?.PostWebMessageAsJson(json);
                }
                catch (Exception ex)
                {
                    LogService.Error("DisplayWindow PostWebMessageAsJson state failed", ex);
                }
            });
        }
        catch (Exception ex)
        {
            LogService.Error("DisplayWindow PushState serialize failed", ex);
        }
    }

    public void PushTelemetry(TelemetrySnapshot snapshot)
    {
        try
        {
            var json = JsonSerializer.Serialize(new { type = "telemetry", snapshot }, JsonOptions);
            Dispatcher.BeginInvoke(() =>
            {
                if (!_webReady) return;
                try
                {
                    WebView.CoreWebView2?.PostWebMessageAsJson(json);
                }
                catch (Exception ex)
                {
                    LogService.Error("DisplayWindow PostWebMessageAsJson telemetry failed", ex);
                }
            });
        }
        catch (Exception ex)
        {
            LogService.Error("DisplayWindow PushTelemetry serialize failed", ex);
        }
    }

    public void PushAudio(AudioTelemetry audio)
    {
        try
        {
            var json = JsonSerializer.Serialize(new { type = "audio", audio }, JsonOptions);
            Dispatcher.BeginInvoke(() =>
            {
                if (!_webReady) return;
                try
                {
                    WebView.CoreWebView2?.PostWebMessageAsJson(json);
                }
                catch { /* ignore */ }
            });
        }
        catch { /* ignore */ }
    }

    public void PushNotificationPopup(NotificationItem item, AppConfig config)
    {
        try
        {
            var json = JsonSerializer.Serialize(new { type = "notificationPopup", item, config }, JsonOptions);
            Dispatcher.BeginInvoke(() =>
            {
                if (!_webReady) return;
                try
                {
                    WebView.CoreWebView2?.PostWebMessageAsJson(json);
                }
                catch { /* ignore */ }
            });
        }
        catch { /* ignore */ }
    }

    public void ResetPeaks()
    {
        try
        {
            var json = JsonSerializer.Serialize(new { type = "resetPeaks" }, JsonOptions);
            Dispatcher.BeginInvoke(() =>
            {
                if (!_webReady) return;
                try
                {
                    WebView.CoreWebView2?.PostWebMessageAsJson(json);
                }
                catch { /* ignore */ }
            });
        }
        catch { /* ignore */ }
    }

    private void ApplyCursorSetting(bool hideCursor)
    {
        Cursor = (!_clickThrough && !hideCursor) ? System.Windows.Input.Cursors.Arrow : System.Windows.Input.Cursors.None;
    }

    private void ApplyWindowStyles()
    {
        var hwnd = new WindowInteropHelper(this).Handle;
        if (hwnd == IntPtr.Zero) return;

        var style = GetWindowLong(hwnd, GwlExStyle) | WsExToolWindow | WsExNoActivate;
        if (_clickThrough) style |= WsExTransparent;
        else style &= ~WsExTransparent;
        SetWindowLong(hwnd, GwlExStyle, style);
    }

    private void ApplyHotkeys()
    {
        var hwnd = new WindowInteropHelper(this).Handle;
        if (hwnd == IntPtr.Zero) return;

        UnregisterHotKey(hwnd, HotkeyPrevId);
        UnregisterHotKey(hwnd, HotkeyNextId);
        if (_hotkeysEnabled)
        {
            RegisterHotKey(hwnd, HotkeyPrevId, ModControl | ModAlt | ModNoRepeat, VkLeft);
            RegisterHotKey(hwnd, HotkeyNextId, ModControl | ModAlt | ModNoRepeat, VkRight);
        }
    }

    private IntPtr WndProc(IntPtr hwnd, int msg, IntPtr wParam, IntPtr lParam, ref bool handled)
    {
        if (msg == WmHotkey)
        {
            var id = wParam.ToInt32();
            if (id == HotkeyPrevId)
            {
                _coordinator.StepPage(-1);
                handled = true;
            }
            else if (id == HotkeyNextId)
            {
                _coordinator.StepPage(1);
                handled = true;
            }
        }
        return IntPtr.Zero;
    }

    private void ApplyMonitorPlacement()
    {
        var hwnd = new WindowInteropHelper(this).Handle;
        if (hwnd == IntPtr.Zero) return;

        var insertAfter = _alwaysOnTop ? HwndTopMost : HwndNoTopMost;
        SetWindowPos(hwnd, insertAfter, _monitor.X, _monitor.Y, _monitor.Width, _monitor.Height, SwpNoActivate | SwpShowWindow | SwpFrameChanged);
    }

    private async Task InitializeWebViewAsync()
    {
        try
        {
            LogService.Info("DisplayWindow GetSharedEnvironmentAsync starting");
            var env = await WebViewEnvironmentService.GetSharedEnvironmentAsync(_userDataDir);
            LogService.Info("DisplayWindow EnsureCoreWebView2Async starting");
            await WebView.EnsureCoreWebView2Async(env);
            LogService.Info("DisplayWindow EnsureCoreWebView2Async completed");

            var core = WebView.CoreWebView2;
            core.Settings.AreDefaultContextMenusEnabled = false;
            core.Settings.AreDevToolsEnabled = false;
            core.Settings.IsZoomControlEnabled = false;
            core.Settings.IsStatusBarEnabled = false;

            core.SetVirtualHostNameToFolderMapping(
                "sidescreen.local",
                _webUiDir,
                CoreWebView2HostResourceAccessKind.Allow);

            core.SetVirtualHostNameToFolderMapping(
                "sidescreen-media.local",
                _mediaDir,
                CoreWebView2HostResourceAccessKind.Allow);

            MediaRequestHandler.Attach(core, _mediaDir);

            core.WebMessageReceived += async (_, args) =>
            {
                try
                {
                    using var doc = JsonDocument.Parse(args.WebMessageAsJson);
                    var root = doc.RootElement;
                    var msgType = root.TryGetProperty("type", out var tp) ? tp.GetString() : null;
                    if (msgType == "ready")
                    {
                        _webReady = true;
                        LogService.Info("DisplayWindow JS reported ready");
                        if (_lastStateJson is not null)
                        {
                            core.PostWebMessageAsJson(_lastStateJson);
                        }
                    }
                    else if (msgType == "stepPage")
                    {
                        var delta = root.TryGetProperty("delta", out var dp) ? dp.GetInt32() : 1;
                        _coordinator.StepPage(delta);
                    }
                    else if (msgType == "selectPage")
                    {
                        var pid = root.TryGetProperty("profileId", out var pp) ? pp.GetString() : null;
                        if (!string.IsNullOrWhiteSpace(pid)) _coordinator.SelectProfile(pid);
                    }
                    else if (msgType == "mediaControl")
                    {
                        var action = root.TryGetProperty("action", out var ap) ? ap.GetString() : null;
                        if (!string.IsNullOrWhiteSpace(action))
                            await _coordinator.ControlMediaAsync(action);
                    }
                    else if (msgType == "jsError")
                    {
                        LogService.Error($"DisplayWindow JS error: {args.WebMessageAsJson}");
                    }
                }
                catch (Exception ex)
                {
                    LogService.Error("DisplayWindow WebMessageReceived error", ex);
                }
            };

            core.ProcessFailed += async (_, args) =>
            {
                _webReady = false;
                LogService.Error($"DisplayWindow WebView2 ProcessFailed: kind={args.ProcessFailedKind}, reason={args.Reason}, exitCode={args.ExitCode}, desc={args.ProcessDescription}");
                if (args.ProcessFailedKind == CoreWebView2ProcessFailedKind.BrowserProcessExited)
                {
                    WebViewEnvironmentService.Reset();
                    await RecoverWebViewAsync();
                }
                else
                {
                    core.Reload();
                }
            };

            core.NavigationCompleted += (_, e) =>
            {
                LogService.Info($"DisplayWindow NavigationCompleted: success={e.IsSuccess}, status={e.WebErrorStatus}");
                if (!e.IsSuccess) return;
                _webReady = true;
                if (_lastStateJson is not null)
                {
                    core.PostWebMessageAsJson(_lastStateJson);
                }
            };

            LogService.Info($"DisplayWindow navigating to https://sidescreen.local/display.html (WebUiDir={_webUiDir})");
            core.Navigate("https://sidescreen.local/display.html");
        }
        catch (Exception ex)
        {
            LogService.Error("DisplayWindow InitializeWebViewAsync failed", ex);
            System.Windows.MessageBox.Show(
                $"Failed to initialize display renderer:\n{ex.Message}",
                "SideScreen",
                MessageBoxButton.OK,
                MessageBoxImage.Warning);
        }
    }

    private async Task RecoverWebViewAsync()
    {
        try
        {
            await Dispatcher.InvokeAsync(async () =>
            {
                RootGrid.Children.Clear();
                WebView = new Microsoft.Web.WebView2.Wpf.WebView2
                {
                    DefaultBackgroundColor = System.Drawing.Color.FromArgb(255, 6, 8, 15)
                };
                RootGrid.Children.Add(WebView);
                await InitializeWebViewAsync();
            });
        }
        catch (Exception ex)
        {
            LogService.Error("DisplayWindow RecoverWebViewAsync failed", ex);
        }
    }
}
