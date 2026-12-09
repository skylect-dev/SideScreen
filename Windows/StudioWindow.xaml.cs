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

public partial class StudioWindow : Window
{
    private const int WmNclbuttondown = 0x00A1;
    private const int HtCaption = 0x2;

    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        PropertyNameCaseInsensitive = true,
        NumberHandling = JsonNumberHandling.AllowNamedFloatingPointLiterals
    };

    [DllImport("user32.dll")]
    private static extern bool ReleaseCapture();

    [DllImport("user32.dll")]
    private static extern IntPtr SendMessage(IntPtr hWnd, int msg, int wParam, int lParam);

    [DllImport("dwmapi.dll")]
    private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int attrValue, int attrSize);

    private const int DwmwaUseImmersiveDarkMode = 20;
    private const int DwmwaWindowCornerPreference = 33;
    private const int DwmwaBorderColor = 34;
    private const int DwmwcpRound = 2;

    private readonly AppCoordinator _coordinator;
    private readonly string _webUiDir;
    private readonly string _mediaDir;
    private readonly string _userDataDir;
    private bool _webReady;

    public StudioWindow(AppCoordinator coordinator, string webUiDir, string mediaDir, string userDataDir)
    {
        InitializeComponent();
        _coordinator = coordinator;
        _webUiDir = webUiDir;
        _mediaDir = mediaDir;
        _userDataDir = userDataDir;

        SourceInitialized += (_, _) =>
        {
            try
            {
                var hwnd = new WindowInteropHelper(this).Handle;
                if (hwnd != IntPtr.Zero)
                {
                    int dark = 1;
                    _ = DwmSetWindowAttribute(hwnd, DwmwaUseImmersiveDarkMode, ref dark, sizeof(int));
                    int round = DwmwcpRound;
                    _ = DwmSetWindowAttribute(hwnd, DwmwaWindowCornerPreference, ref round, sizeof(int));
                    int borderCol = 0x00333333; // BGR subtle neutral border
                    _ = DwmSetWindowAttribute(hwnd, DwmwaBorderColor, ref borderCol, sizeof(int));
                }
            }
            catch
            {
                // Non-critical on older Windows builds
            }
        };

        Loaded += async (_, _) =>
        {
            LogService.Info("StudioWindow Loaded fired");
            await InitializeWebViewAsync();
        };
        Closing += (_, e) =>
        {
            if (_coordinator.ShouldMinimizeToTrayOnClose)
            {
                e.Cancel = true;
                Hide();
            }
        };
    }

    public void PushMessage(object payload)
    {
        if (_isDragging) return;
        try
        {
            var json = JsonSerializer.Serialize(payload, JsonOptions);
            Dispatcher.BeginInvoke(() =>
            {
                if (!_webReady) return;
                try
                {
                    WebView.CoreWebView2?.PostWebMessageAsJson(json);
                }
                catch (Exception ex)
                {
                    LogService.Error("StudioWindow PostWebMessageAsJson failed", ex);
                }
            });
        }
        catch (Exception ex)
        {
            LogService.Error("StudioWindow PushMessage serialize failed", ex);
        }
    }

    private async Task InitializeWebViewAsync()
    {
        if (_webReady) return;

        try
        {
            LogService.Info("StudioWindow GetSharedEnvironmentAsync starting");
            var env = await WebViewEnvironmentService.GetSharedEnvironmentAsync(_userDataDir);
            LogService.Info("StudioWindow EnsureCoreWebView2Async starting");
            await WebView.EnsureCoreWebView2Async(env);
            LogService.Info("StudioWindow EnsureCoreWebView2Async completed");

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
                await HandleWebMessageAsync(args.WebMessageAsJson);
            };

            core.ProcessFailed += async (_, args) =>
            {
                _webReady = false;
                LogService.Error($"StudioWindow WebView2 ProcessFailed: kind={args.ProcessFailedKind}, reason={args.Reason}, exitCode={args.ExitCode}, desc={args.ProcessDescription}");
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
                LogService.Info($"StudioWindow NavigationCompleted: success={e.IsSuccess}, status={e.WebErrorStatus}");
                if (!e.IsSuccess) return;
                _webReady = true;
                PushMessage(_coordinator.BuildStudioInitPayload());
            };

            LogService.Info($"StudioWindow navigating to https://sidescreen.local/studio.html (WebUiDir={_webUiDir})");
            core.Navigate("https://sidescreen.local/studio.html");
        }
        catch (Exception ex)
        {
            LogService.Error("StudioWindow InitializeWebViewAsync failed", ex);
            System.Windows.MessageBox.Show(
                $"Failed to initialize SideScreen Studio:\n{ex.Message}",
                "SideScreen",
                MessageBoxButton.OK,
                MessageBoxImage.Error);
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
                    DefaultBackgroundColor = System.Drawing.Color.FromArgb(255, 28, 28, 28)
                };
                RootGrid.Children.Add(WebView);
                await InitializeWebViewAsync();
            });
        }
        catch (Exception ex)
        {
            LogService.Error("StudioWindow RecoverWebViewAsync failed", ex);
        }
    }

    private async Task HandleWebMessageAsync(string rawJson)
    {
        try
        {
            using var doc = JsonDocument.Parse(rawJson);
            var root = doc.RootElement;
            if (!root.TryGetProperty("type", out var typeProp)) return;
            var type = typeProp.GetString();

            switch (type)
            {
                case "ready":
                    _webReady = true;
                    LogService.Info("StudioWindow JS reported ready");
                    PushMessage(_coordinator.BuildStudioInitPayload());
                    break;

                case "jsError":
                    LogService.Error($"StudioWindow JS error: {rawJson}");
                    break;

                case "saveConfig":
                    if (root.TryGetProperty("config", out var cfgElem))
                    {
                        var updated = JsonSerializer.Deserialize<AppConfig>(cfgElem.GetRawText(), JsonOptions);
                        if (updated is not null)
                        {
                            _coordinator.ApplyConfigFromStudio(updated);
                        }
                    }
                    break;

                case "resetConfig":
                    _coordinator.ResetConfigToDefaults();
                    PushMessage(_coordinator.BuildStatusPayload());
                    break;

                case "toggleDisplay":
                    _coordinator.ToggleDisplay();
                    PushMessage(_coordinator.BuildStatusPayload());
                    break;

                case "identifyMonitors":
                    _coordinator.IdentifyMonitors();
                    break;

                case "refreshMonitors":
                    _coordinator.RefreshMonitors();
                    PushMessage(_coordinator.BuildStudioInitPayload());
                    break;

                case "refreshAudioDevices":
                    PushMessage(_coordinator.BuildAudioDevicesPayload());
                    break;

                case "testNotificationPopup":
                    _coordinator.SendTestNotificationPopup();
                    break;

                case "resetPeaks":
                    _coordinator.ResetDisplayPeaks();
                    break;

                case "stepPage":
                    if (root.TryGetProperty("delta", out var deltaProp))
                        _coordinator.StepPage(deltaProp.GetInt32());
                    break;

                case "checkUpdates":
                    var src = root.TryGetProperty("source", out var srcProp) ? srcProp.GetString() : "";
                    var upd = await _coordinator.CheckForUpdatesAsync(src);
                    PushMessage(new { type = "updateResult", result = upd });
                    break;

                case "openExternal":
                    if (root.TryGetProperty("target", out var tgtProp))
                    {
                        var tgt = tgtProp.GetString();
                        if (!string.IsNullOrWhiteSpace(tgt))
                        {
                            System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo
                            {
                                FileName = tgt,
                                UseShellExecute = true
                            });
                        }
                    }
                    break;

                case "openNotificationSettings":
                    System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo
                    {
                        FileName = "ms-settings:privacy-notifications",
                        UseShellExecute = true
                    });
                    break;

                case "pickBackgroundMedia":
                    var mediaFile = PickMediaFile();
                    if (mediaFile is not null)
                    {
                        PushMessage(new { type = "mediaPicked", fileName = mediaFile });
                    }
                    break;

                case "exportProfile":
                    if (root.TryGetProperty("profileId", out var pidProp))
                    {
                        ExportProfile(pidProp.GetString() ?? "");
                    }
                    break;

                case "importProfile":
                    ImportProfile();
                    break;

                case "resetPresets":
                    _coordinator.RestoreBuiltInPresets();
                    PushMessage(_coordinator.BuildStudioInitPayload());
                    break;

                case "searchWeatherCity":
                    if (root.TryGetProperty("query", out var qProp))
                    {
                        var result = await _coordinator.ResolveWeatherCityAsync(qProp.GetString() ?? "");
                        PushMessage(new
                        {
                            type = "weatherResolved",
                            ok = result.Ok,
                            city = result.City,
                            lat = result.Lat,
                            lon = result.Lon
                        });
                    }
                    break;

                case "restartAsAdmin":
                    bool? alwaysAdmin = root.TryGetProperty("alwaysAdmin", out var aaProp)
                        ? aaProp.GetBoolean()
                        : null;
                    _coordinator.RestartAsAdmin(alwaysAdmin);
                    break;

                case "windowDrag":
                    DragWindowNative();
                    break;

                case "windowAction":
                    if (root.TryGetProperty("action", out var actProp))
                    {
                        HandleWindowAction(actProp.GetString());
                    }
                    break;
            }
        }
        catch
        {
            // Keep studio resilient to malformed messages
        }
    }

    private volatile bool _isDragging;

    private void DragWindowNative()
    {
        if (WindowState == WindowState.Maximized) return;
        var hwnd = new WindowInteropHelper(this).Handle;
        if (hwnd == IntPtr.Zero) return;
        _isDragging = true;
        try
        {
            ReleaseCapture();
            SendMessage(hwnd, WmNclbuttondown, HtCaption, 0);
        }
        finally
        {
            _isDragging = false;
        }
    }

    private void HandleWindowAction(string? action)
    {
        switch (action)
        {
            case "minimize":
                WindowState = WindowState.Minimized;
                break;
            case "maximize":
                WindowState = WindowState == WindowState.Maximized
                    ? WindowState.Normal
                    : WindowState.Maximized;
                PushMessage(new { type = "windowState", maximized = WindowState == WindowState.Maximized });
                break;
            case "close":
                Close();
                break;
        }
    }

    private string? PickMediaFile()
    {
        var dialog = new Microsoft.Win32.OpenFileDialog
        {
            Title = "Choose Background Image, GIF, or Video",
            Filter = "Media Files|*.mp4;*.webm;*.gif;*.png;*.jpg;*.jpeg;*.webp|All Files|*.*"
        };

        if (dialog.ShowDialog(this) != true) return null;
        return _coordinator.ImportMediaFile(dialog.FileName);
    }

    private void ExportProfile(string profileId)
    {
        var json = _coordinator.ExportProfileJson(profileId);
        if (json is null) return;

        var dialog = new Microsoft.Win32.SaveFileDialog
        {
            Title = "Export SideScreen Profile",
            Filter = "SideScreen Profile (*.sidescreen.json)|*.sidescreen.json|JSON (*.json)|*.json",
            FileName = $"{profileId}.sidescreen.json"
        };

        if (dialog.ShowDialog(this) == true)
        {
            File.WriteAllText(dialog.FileName, json);
        }
    }

    private void ImportProfile()
    {
        var dialog = new Microsoft.Win32.OpenFileDialog
        {
            Title = "Import SideScreen Profile",
            Filter = "SideScreen Profile (*.sidescreen.json;*.json)|*.sidescreen.json;*.json"
        };

        if (dialog.ShowDialog(this) != true) return;

        try
        {
            var json = File.ReadAllText(dialog.FileName);
            _coordinator.ImportProfileJson(json);
            PushMessage(_coordinator.BuildStudioInitPayload());
        }
        catch (Exception ex)
        {
            System.Windows.MessageBox.Show(
                $"Could not import profile:\n{ex.Message}",
                "Import Error",
                MessageBoxButton.OK,
                MessageBoxImage.Warning);
        }
    }
}
