using System.Text.Json.Serialization;

namespace SideScreen.Models;

public sealed class AppConfig
{
    public string? SelectedMonitorDeviceName { get; set; }
    public string ActiveProfileId { get; set; } = "obsidian-portrait";
    public bool DisplayEnabledOnStartup { get; set; } = true;
    public bool StartWithWindows { get; set; } = false;
    public bool AlwaysRunAsAdmin { get; set; } = false;
    public bool SuppressAdminPrompt { get; set; } = false;
    public bool StartMinimizedToTray { get; set; } = false;
    public bool MinimizeToTrayOnClose { get; set; } = true;
    public bool AlwaysOnTop { get; set; } = false;
    public bool HideCursorOnDisplay { get; set; } = true;
    public bool DisplayClickThrough { get; set; } = false;
    public bool TouchMediaControls { get; set; } = true;
    public bool PauseWhenFullscreenGame { get; set; } = true;
    public bool SwipeEnabled { get; set; } = true;
    public bool PageHotkeysEnabled { get; set; } = true;
    public bool ShowPageIndicator { get; set; } = true;
    public int AutoCycleSeconds { get; set; } = 0;
    public List<string> PageIds { get; set; } = [];
    public string UpdateSource { get; set; } = "skylect-dev/SideScreen";
    public int PollingIntervalMs { get; set; } = 250;
    public string TemperatureUnit { get; set; } = "C"; // "C" or "F" (hardware sensors)
    public string? WeatherTemperatureUnit { get; set; } // "C" or "F" (defaults to TemperatureUnit if null)
    public string WeatherCity { get; set; } = "Auto";
    public double? WeatherLat { get; set; }
    public double? WeatherLon { get; set; }
    public string ClockFormat { get; set; } = "24h"; // "12h" or "24h"
    public string AudioSourceId { get; set; } = "auto-output"; // "auto-output", "auto-input", or MMDevice ID
    public double AudioSensitivity { get; set; } = 1.2;
    public bool NotificationsEnabled { get; set; } = true;
    public bool NotificationPopupEnabled { get; set; } = true;
    public string NotificationPopupStyle { get; set; } = "ios"; // ios, android, fullscreen, minimal
    public string NotificationPopupPosition { get; set; } = "top"; // top, bottom
    public int NotificationPopupDurationSec { get; set; } = 6;
    public bool HasCompletedOnboarding { get; set; } = false;
    public List<ScreenProfile> Profiles { get; set; } = [];
}

public sealed class ScreenProfile
{
    public string Id { get; set; } = Guid.NewGuid().ToString("N")[..8];
    public string Name { get; set; } = "Custom Profile";
    public string Description { get; set; } = "";
    public string OrientationHint { get; set; } = "auto"; // "auto", "portrait", "landscape", "ultrawide"
    public int Columns { get; set; } = 6;
    public int Rows { get; set; } = 10;
    public int Gap { get; set; } = 12;
    public int Padding { get; set; } = 16;
    public ThemeConfig Theme { get; set; } = new();
    public List<WidgetConfig> Widgets { get; set; } = [];
}

public sealed class ThemeConfig
{
    public string AccentColor { get; set; } = "#38bdf8";
    public string SecondaryColor { get; set; } = "#a855f7";
    public string BackgroundType { get; set; } = "aurora"; // aurora, cyber, starfield, gradient, solid, media
    public string BackgroundColor { get; set; } = "#07090f";
    public string BackgroundSecondary { get; set; } = "#111827";
    public string? BackgroundMediaFile { get; set; } // filename stored in %AppData%/SideScreen/media or absolute path
    public double BackgroundMediaOpacity { get; set; } = 0.65;
    public int BackgroundBlur { get; set; } = 0;
    public string BackgroundMediaLoopMode { get; set; } = "loop"; // loop, boomerang, once
    public double BackgroundMediaSpeed { get; set; } = 1.0;
    public double BackgroundMediaStartSec { get; set; } = 0;
    public double BackgroundMediaEndSec { get; set; } = 0;
    public bool BackgroundMediaPaused { get; set; } = false;
    public string BackgroundMediaFit { get; set; } = "cover"; // cover, contain, fill
    public long BackgroundMediaSeekNonce { get; set; } = 0;
    public string CardStyle { get; set; } = "glass"; // glass, solid, neon, minimal
    public double CardOpacity { get; set; } = 0.55;
    public int CornerRadius { get; set; } = 18;
    public string FontFamily { get; set; } = "Inter, 'Segoe UI Variable', 'Segoe UI', sans-serif";
    public string TextColor { get; set; } = "#f8fafc";
    public double TextScale { get; set; } = 1.0;
    public double AnimationIntensity { get; set; } = 1.0;
    public int AnimationFpsCap { get; set; } = 30; // 60, 30, 15, or 0 (Static)
    public double Brightness { get; set; } = 1.0;
    public bool OledPixelShift { get; set; } = false;
}

public sealed class WidgetConfig
{
    public string Id { get; set; } = Guid.NewGuid().ToString("N")[..8];
    public string Type { get; set; } = "cpu"; // clock, weather, cpu, gpu, ram, fans, storage, network, media, sysinfo, sensor, divider
    public string Title { get; set; } = "";
    public int Col { get; set; } = 1;
    public int Row { get; set; } = 1;
    public int ColSpan { get; set; } = 3;
    public int RowSpan { get; set; } = 2;
    public string Variant { get; set; } = "ring"; // ring, sparkline, bar, compact, hero
    public string? AccentOverride { get; set; }
    public string? TextColorOverride { get; set; }
    public string? CustomSensorId { get; set; }
    public string? FontFamily { get; set; }
    public double? TextScale { get; set; }
    public string? CardStyleOverride { get; set; }
    public bool? ShowHeader { get; set; }
    public bool? ShowFooter { get; set; }
    public string? CustomSubtext { get; set; }
    public Dictionary<string, string>? Options { get; set; }
}
