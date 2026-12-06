using System.IO;
using System.Text.Json;
using SideScreen.Models;

namespace SideScreen.Services;

public sealed class ConfigService
{
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        WriteIndented = true,
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        PropertyNameCaseInsensitive = true
    };

    public string AppDataDir { get; }
    public string ConfigPath { get; }
    public string MediaDir { get; }

    public AppConfig Current { get; private set; } = new();

    public event Action<AppConfig>? ConfigChanged;

    public ConfigService()
    {
        AppDataDir = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),
            "SideScreen");
        ConfigPath = Path.Combine(AppDataDir, "config.json");
        MediaDir = Path.Combine(AppDataDir, "media");

        Directory.CreateDirectory(AppDataDir);
        Directory.CreateDirectory(MediaDir);
    }

    public AppConfig Load(IReadOnlyList<MonitorInfo> monitors)
    {
        if (File.Exists(ConfigPath))
        {
            try
            {
                var json = File.ReadAllText(ConfigPath);
                var loaded = JsonSerializer.Deserialize<AppConfig>(json, JsonOptions);
                if (loaded is not null)
                {
                    Current = loaded;
                    if (string.IsNullOrWhiteSpace(Current.UpdateSource))
                        Current.UpdateSource = "skylect-dev/SideScreen";
                    EnsurePresetsExist();
                    EnsureValidMonitorSelection(monitors);
                    return Current;
                }
            }
            catch
            {
                // Fall back to fresh defaults if corrupted
            }
        }

        Current = CreateInitialConfig(monitors);
        Save();
        return Current;
    }

    public void Save()
    {
        var json = JsonSerializer.Serialize(Current, JsonOptions);
        File.WriteAllText(ConfigPath, json);
        ConfigChanged?.Invoke(Current);
    }

    public void Update(Action<AppConfig> mutate)
    {
        mutate(Current);
        Save();
    }

    public ScreenProfile GetActiveProfile()
    {
        return Current.Profiles.FirstOrDefault(p => p.Id == Current.ActiveProfileId)
               ?? Current.Profiles.First();
    }

    public string ImportMediaFile(string sourcePath)
    {
        var ext = Path.GetExtension(sourcePath);
        var safeName = $"bg_{DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()}{ext}";
        var destPath = Path.Combine(MediaDir, safeName);
        File.Copy(sourcePath, destPath, overwrite: true);
        return safeName;
    }

    public string? ExportProfileJson(string profileId)
    {
        var profile = Current.Profiles.FirstOrDefault(p => p.Id == profileId);
        return profile is null ? null : JsonSerializer.Serialize(profile, JsonOptions);
    }

    public ScreenProfile ImportProfileJson(string json)
    {
        var profile = JsonSerializer.Deserialize<ScreenProfile>(json, JsonOptions)
                      ?? throw new InvalidDataException("Invalid SideScreen profile JSON.");

        profile.Id = $"imported-{Guid.NewGuid().ToString("N")[..6]}";
        if (string.IsNullOrWhiteSpace(profile.Name))
            profile.Name = "Imported Profile";

        Current.Profiles.Add(profile);
        Current.ActiveProfileId = profile.Id;
        Save();
        return profile;
    }

    private void EnsureValidMonitorSelection(IReadOnlyList<MonitorInfo> monitors)
    {
        if (monitors.Count == 0) return;

        var exists = monitors.Any(m => m.DeviceName == Current.SelectedMonitorDeviceName);
        if (!exists)
        {
            var preferred = monitors.FirstOrDefault(m => !m.IsPrimary) ?? monitors[0];
            Current.SelectedMonitorDeviceName = preferred.DeviceName;
        }
    }

    private static AppConfig CreateInitialConfig(IReadOnlyList<MonitorInfo> monitors)
    {
        var preferred = monitors.FirstOrDefault(m => !m.IsPrimary) ?? monitors.FirstOrDefault();
        var defaultProfileId = "obsidian-portrait";

        if (preferred is not null)
        {
            defaultProfileId = preferred.Orientation switch
            {
                "Ultrawide" => "hyperbar-ultrawide",
                "Landscape" => "neon-horizon",
                "Vertical Strip" or "Portrait" => "obsidian-portrait",
                _ => "obsidian-portrait"
            };
        }

        return new AppConfig
        {
            SelectedMonitorDeviceName = preferred?.DeviceName,
            ActiveProfileId = defaultProfileId,
            DisplayEnabledOnStartup = true,
            HideCursorOnDisplay = true,
            MinimizeToTrayOnClose = true,
            Profiles = BuildBuiltInPresets()
        };
    }

    private void EnsurePresetsExist()
    {
        var builtIns = BuildBuiltInPresets();
        if (Current.Profiles.Count == 0)
        {
            Current.Profiles = builtIns;
        }
        else
        {
            // Merge any newly introduced built-in presets so upgrades appear automatically
            foreach (var preset in builtIns)
            {
                if (Current.Profiles.All(p => p.Id != preset.Id))
                {
                    Current.Profiles.Add(preset);
                }
            }
        }

        if (Current.Profiles.All(p => p.Id != Current.ActiveProfileId))
        {
            Current.ActiveProfileId = Current.Profiles[0].Id;
        }

        // Keep PageIds valid; default to active profile + Comms & Alerts if newly upgrading
        Current.PageIds = Current.PageIds
            .Where(id => Current.Profiles.Any(p => p.Id == id))
            .Distinct()
            .ToList();
        if (Current.PageIds.Count == 0)
        {
            Current.PageIds.Add(Current.ActiveProfileId);
            var second = Current.Profiles.FirstOrDefault(p => p.Id == "comms-cockpit" && p.Id != Current.ActiveProfileId)
                         ?? Current.Profiles.FirstOrDefault(p => p.Id != Current.ActiveProfileId);
            if (second is not null) Current.PageIds.Add(second.Id);
        }
    }

    public static List<ScreenProfile> BuildBuiltInPresets() =>
    [
        // 1. Portrait Flagship (ideal for 600x1024, 480x800, 1080x1920 vertical case screens)
        new ScreenProfile
        {
            Id = "obsidian-portrait",
            Name = "Obsidian Glass",
            Description = "Tall portrait cockpit with aurora glow, ring gauges, live sparklines & media",
            OrientationHint = "portrait",
            Columns = 6,
            Rows = 12,
            Gap = 12,
            Padding = 16,
            Theme = new ThemeConfig
            {
                AccentColor = "#38bdf8",
                SecondaryColor = "#a855f7",
                BackgroundType = "aurora",
                BackgroundColor = "#06080f",
                BackgroundSecondary = "#0f172a",
                CardStyle = "glass",
                CardOpacity = 0.56,
                CornerRadius = 18
            },
            Widgets =
            [
                new WidgetConfig { Id = "w1", Type = "clock", Title = "Clock", Col = 1, Row = 1, ColSpan = 3, RowSpan = 2, Variant = "hero" },
                new WidgetConfig { Id = "w2", Type = "weather", Title = "Weather", Col = 4, Row = 1, ColSpan = 3, RowSpan = 2, Variant = "compact" },
                new WidgetConfig { Id = "w3", Type = "cpu", Title = "Processor", Col = 1, Row = 3, ColSpan = 3, RowSpan = 3, Variant = "ring" },
                new WidgetConfig { Id = "w4", Type = "gpu", Title = "Graphics", Col = 4, Row = 3, ColSpan = 3, RowSpan = 3, Variant = "ring" },
                new WidgetConfig { Id = "w5", Type = "ram", Title = "Memory", Col = 1, Row = 6, ColSpan = 3, RowSpan = 2, Variant = "bar" },
                new WidgetConfig { Id = "w6", Type = "fans", Title = "Cooling", Col = 4, Row = 6, ColSpan = 3, RowSpan = 2, Variant = "compact" },
                new WidgetConfig { Id = "w7", Type = "media", Title = "Now Playing", Col = 1, Row = 8, ColSpan = 6, RowSpan = 2, Variant = "hero" },
                new WidgetConfig { Id = "w8", Type = "network", Title = "Network", Col = 1, Row = 10, ColSpan = 3, RowSpan = 2, Variant = "sparkline" },
                new WidgetConfig { Id = "w9", Type = "storage", Title = "Drives", Col = 4, Row = 10, ColSpan = 3, RowSpan = 2, Variant = "compact" },
                new WidgetConfig { Id = "w10", Type = "sysinfo", Title = "System", Col = 1, Row = 12, ColSpan = 6, RowSpan = 1, Variant = "compact" }
            ]
        },

        // 2. Cyberdeck Matrix (Portrait)
        new ScreenProfile
        {
            Id = "cyberdeck-portrait",
            Name = "Cyberdeck Matrix",
            Description = "Matrix data rain with neon rim cards, per-core CPU bars, thermal matrix & power draw",
            OrientationHint = "portrait",
            Columns = 6,
            Rows = 12,
            Gap = 10,
            Padding = 14,
            Theme = new ThemeConfig
            {
                AccentColor = "#22d3ee",
                SecondaryColor = "#f43f5e",
                BackgroundType = "matrix",
                BackgroundColor = "#04070d",
                BackgroundSecondary = "#0a1120",
                CardStyle = "neon",
                CardOpacity = 0.64,
                CornerRadius = 14
            },
            Widgets =
            [
                new WidgetConfig { Id = "cm1", Type = "badge", Title = "SIDESCREEN // TELEMETRY", Col = 1, Row = 1, ColSpan = 4, RowSpan = 1, Variant = "compact" },
                new WidgetConfig { Id = "cm2", Type = "clock", Title = "Time", Col = 5, Row = 1, ColSpan = 2, RowSpan = 1, Variant = "compact" },
                new WidgetConfig { Id = "cm3", Type = "cpu", Title = "CPU Core", Col = 1, Row = 2, ColSpan = 3, RowSpan = 3, Variant = "sparkline" },
                new WidgetConfig { Id = "cm4", Type = "gpu", Title = "GPU Core", Col = 4, Row = 2, ColSpan = 3, RowSpan = 3, Variant = "ring" },
                new WidgetConfig { Id = "cm5", Type = "cpu_cores", Title = "Core Matrix", Col = 1, Row = 5, ColSpan = 6, RowSpan = 2, Variant = "bar" },
                new WidgetConfig { Id = "cm6", Type = "vram", Title = "VRAM & Clocks", Col = 1, Row = 7, ColSpan = 3, RowSpan = 2, Variant = "bar" },
                new WidgetConfig { Id = "cm7", Type = "temps", Title = "Thermals", Col = 4, Row = 7, ColSpan = 3, RowSpan = 2, Variant = "compact" },
                new WidgetConfig { Id = "cm8", Type = "power", Title = "Total Power", Col = 1, Row = 9, ColSpan = 3, RowSpan = 2, Variant = "compact" },
                new WidgetConfig { Id = "cm9", Type = "network", Title = "Uplink", Col = 4, Row = 9, ColSpan = 3, RowSpan = 2, Variant = "sparkline" },
                new WidgetConfig { Id = "cm10", Type = "audio_viz", Title = "Audio Spectrum", Col = 1, Row = 11, ColSpan = 6, RowSpan = 2, Variant = "bar" }
            ]
        },

        // 3. Tokyo Midnight (Portrait)
        new ScreenProfile
        {
            Id = "tokyo-midnight",
            Name = "Tokyo Midnight",
            Description = "Sakura pink & indigo waves backdrop with hero clock, album-art media & sleek bars",
            OrientationHint = "portrait",
            Columns = 6,
            Rows = 12,
            Gap = 12,
            Padding = 16,
            Theme = new ThemeConfig
            {
                AccentColor = "#ec4899",
                SecondaryColor = "#818cf8",
                BackgroundType = "waves",
                BackgroundColor = "#090612",
                BackgroundSecondary = "#160d29",
                CardStyle = "glass",
                CardOpacity = 0.52,
                CornerRadius = 22
            },
            Widgets =
            [
                new WidgetConfig { Id = "tm1", Type = "clock", Title = "Tokyo Time", Col = 1, Row = 1, ColSpan = 6, RowSpan = 2, Variant = "hero" },
                new WidgetConfig { Id = "tm2", Type = "media", Title = "Now Playing", Col = 1, Row = 3, ColSpan = 6, RowSpan = 3, Variant = "hero" },
                new WidgetConfig { Id = "tm3", Type = "cpu", Title = "CPU", Col = 1, Row = 6, ColSpan = 3, RowSpan = 3, Variant = "ring" },
                new WidgetConfig { Id = "tm4", Type = "gpu", Title = "GPU", Col = 4, Row = 6, ColSpan = 3, RowSpan = 3, Variant = "ring" },
                new WidgetConfig { Id = "tm5", Type = "ram", Title = "Memory", Col = 1, Row = 9, ColSpan = 3, RowSpan = 2, Variant = "bar" },
                new WidgetConfig { Id = "tm6", Type = "weather", Title = "Weather", Col = 4, Row = 9, ColSpan = 3, RowSpan = 2, Variant = "hero" },
                new WidgetConfig { Id = "tm7", Type = "audio_viz", Title = "Spectrum", Col = 1, Row = 11, ColSpan = 6, RowSpan = 2, Variant = "bar" }
            ]
        },

        // 4. Emerald Reactor (Portrait)
        new ScreenProfile
        {
            Id = "emerald-reactor",
            Name = "Emerald Reactor",
            Description = "Bio-emerald sonar pulse backdrop with high-contrast power, thermals & cooling focus",
            OrientationHint = "portrait",
            Columns = 6,
            Rows = 12,
            Gap = 11,
            Padding = 15,
            Theme = new ThemeConfig
            {
                AccentColor = "#10b981",
                SecondaryColor = "#22d3ee",
                BackgroundType = "pulse",
                BackgroundColor = "#040b09",
                BackgroundSecondary = "#081c17",
                CardStyle = "glass",
                CardOpacity = 0.58,
                CornerRadius = 16
            },
            Widgets =
            [
                new WidgetConfig { Id = "er1", Type = "clock", Title = "Reactor Clock", Col = 1, Row = 1, ColSpan = 4, RowSpan = 2, Variant = "hero" },
                new WidgetConfig { Id = "er2", Type = "power", Title = "Power", Col = 5, Row = 1, ColSpan = 2, RowSpan = 2, Variant = "compact" },
                new WidgetConfig { Id = "er3", Type = "temps", Title = "Thermal Array", Col = 1, Row = 3, ColSpan = 6, RowSpan = 2, Variant = "bar" },
                new WidgetConfig { Id = "er4", Type = "cpu", Title = "Processor", Col = 1, Row = 5, ColSpan = 3, RowSpan = 3, Variant = "ring" },
                new WidgetConfig { Id = "er5", Type = "gpu", Title = "Graphics", Col = 4, Row = 5, ColSpan = 3, RowSpan = 3, Variant = "ring" },
                new WidgetConfig { Id = "er6", Type = "fans", Title = "Fans", Col = 1, Row = 8, ColSpan = 3, RowSpan = 2, Variant = "bar" },
                new WidgetConfig { Id = "er7", Type = "storage", Title = "Storage", Col = 4, Row = 8, ColSpan = 3, RowSpan = 2, Variant = "bar" },
                new WidgetConfig { Id = "er8", Type = "media", Title = "Media", Col = 1, Row = 10, ColSpan = 6, RowSpan = 3, Variant = "hero" }
            ]
        },

        // 5. Ultrawide Case Bar (ideal for 1920x480, 1280x400, 1920x515 case strip screens)
        new ScreenProfile
        {
            Id = "hyperbar-ultrawide",
            Name = "Hyperbar Telemetry",
            Description = "Wide horizontal bar layout with cyber grid backdrop & live telemetry strip",
            OrientationHint = "ultrawide",
            Columns = 12,
            Rows = 4,
            Gap = 10,
            Padding = 14,
            Theme = new ThemeConfig
            {
                AccentColor = "#22d3ee",
                SecondaryColor = "#f43f5e",
                BackgroundType = "cyber",
                BackgroundColor = "#05070c",
                BackgroundSecondary = "#0d1322",
                CardStyle = "neon",
                CardOpacity = 0.62,
                CornerRadius = 14
            },
            Widgets =
            [
                new WidgetConfig { Id = "u1", Type = "clock", Title = "Time", Col = 1, Row = 1, ColSpan = 2, RowSpan = 2, Variant = "compact" },
                new WidgetConfig { Id = "u2", Type = "weather", Title = "Weather", Col = 1, Row = 3, ColSpan = 2, RowSpan = 2, Variant = "compact" },
                new WidgetConfig { Id = "u3", Type = "cpu", Title = "CPU", Col = 3, Row = 1, ColSpan = 3, RowSpan = 4, Variant = "ring" },
                new WidgetConfig { Id = "u4", Type = "gpu", Title = "GPU", Col = 6, Row = 1, ColSpan = 3, RowSpan = 4, Variant = "ring" },
                new WidgetConfig { Id = "u5", Type = "ram", Title = "RAM", Col = 9, Row = 1, ColSpan = 2, RowSpan = 2, Variant = "bar" },
                new WidgetConfig { Id = "u6", Type = "temps", Title = "Temps", Col = 11, Row = 1, ColSpan = 2, RowSpan = 2, Variant = "compact" },
                new WidgetConfig { Id = "u7", Type = "media", Title = "Now Playing", Col = 9, Row = 3, ColSpan = 4, RowSpan = 2, Variant = "compact" }
            ]
        },

        // 6. Liquid Wave Bar (Ultrawide)
        new ScreenProfile
        {
            Id = "liquid-wave-bar",
            Name = "Liquid Wave Bar",
            Description = "Smooth flowing wave canvas for ultrawide bars with spectrum, cores & media",
            OrientationHint = "ultrawide",
            Columns = 12,
            Rows = 4,
            Gap = 10,
            Padding = 14,
            Theme = new ThemeConfig
            {
                AccentColor = "#818cf8",
                SecondaryColor = "#ec4899",
                BackgroundType = "waves",
                BackgroundColor = "#070612",
                BackgroundSecondary = "#141029",
                CardStyle = "glass",
                CardOpacity = 0.52,
                CornerRadius = 18
            },
            Widgets =
            [
                new WidgetConfig { Id = "lw1", Type = "clock", Title = "Clock", Col = 1, Row = 1, ColSpan = 3, RowSpan = 2, Variant = "hero" },
                new WidgetConfig { Id = "lw2", Type = "audio_viz", Title = "Spectrum", Col = 1, Row = 3, ColSpan = 3, RowSpan = 2, Variant = "bar" },
                new WidgetConfig { Id = "lw3", Type = "cpu", Title = "CPU", Col = 4, Row = 1, ColSpan = 3, RowSpan = 4, Variant = "sparkline" },
                new WidgetConfig { Id = "lw4", Type = "gpu", Title = "GPU", Col = 7, Row = 1, ColSpan = 3, RowSpan = 4, Variant = "ring" },
                new WidgetConfig { Id = "lw5", Type = "media", Title = "Now Playing", Col = 10, Row = 1, ColSpan = 3, RowSpan = 2, Variant = "compact" },
                new WidgetConfig { Id = "lw6", Type = "network", Title = "Network", Col = 10, Row = 3, ColSpan = 3, RowSpan = 2, Variant = "sparkline" }
            ]
        },

        // 7. Landscape 16:9 / 1024x600 / 800x480
        new ScreenProfile
        {
            Id = "neon-horizon",
            Name = "Neon Horizon",
            Description = "Balanced landscape dashboard for 5\"-10\" HDMI panels & secondary monitors",
            OrientationHint = "landscape",
            Columns = 12,
            Rows = 8,
            Gap = 12,
            Padding = 16,
            Theme = new ThemeConfig
            {
                AccentColor = "#818cf8",
                SecondaryColor = "#34d399",
                BackgroundType = "aurora",
                BackgroundColor = "#070812",
                BackgroundSecondary = "#111827",
                CardStyle = "glass",
                CardOpacity = 0.54,
                CornerRadius = 18
            },
            Widgets =
            [
                new WidgetConfig { Id = "n1", Type = "clock", Title = "Clock", Col = 1, Row = 1, ColSpan = 4, RowSpan = 2, Variant = "hero" },
                new WidgetConfig { Id = "n2", Type = "weather", Title = "Weather", Col = 5, Row = 1, ColSpan = 3, RowSpan = 2, Variant = "compact" },
                new WidgetConfig { Id = "n3", Type = "media", Title = "Now Playing", Col = 8, Row = 1, ColSpan = 5, RowSpan = 2, Variant = "compact" },
                new WidgetConfig { Id = "n4", Type = "cpu", Title = "Processor", Col = 1, Row = 3, ColSpan = 4, RowSpan = 4, Variant = "ring" },
                new WidgetConfig { Id = "n5", Type = "gpu", Title = "Graphics", Col = 5, Row = 3, ColSpan = 4, RowSpan = 4, Variant = "ring" },
                new WidgetConfig { Id = "n6", Type = "ram", Title = "Memory", Col = 9, Row = 3, ColSpan = 4, RowSpan = 2, Variant = "bar" },
                new WidgetConfig { Id = "n7", Type = "fans", Title = "Cooling", Col = 9, Row = 5, ColSpan = 4, RowSpan = 2, Variant = "compact" },
                new WidgetConfig { Id = "n8", Type = "network", Title = "Network", Col = 1, Row = 7, ColSpan = 6, RowSpan = 2, Variant = "sparkline" },
                new WidgetConfig { Id = "n9", Type = "storage", Title = "Storage", Col = 7, Row = 7, ColSpan = 6, RowSpan = 2, Variant = "compact" }
            ]
        },

        // 8. Particle Studio (Landscape)
        new ScreenProfile
        {
            Id = "particle-studio",
            Name = "Particle Studio",
            Description = "Glowing bokeh particles with CPU core matrix, VRAM monitor & live thermals",
            OrientationHint = "landscape",
            Columns = 12,
            Rows = 8,
            Gap = 12,
            Padding = 16,
            Theme = new ThemeConfig
            {
                AccentColor = "#f97316",
                SecondaryColor = "#38bdf8",
                BackgroundType = "particles",
                BackgroundColor = "#08070d",
                BackgroundSecondary = "#141222",
                CardStyle = "glass",
                CardOpacity = 0.55,
                CornerRadius = 18
            },
            Widgets =
            [
                new WidgetConfig { Id = "ps1", Type = "clock", Title = "Clock", Col = 1, Row = 1, ColSpan = 4, RowSpan = 2, Variant = "hero" },
                new WidgetConfig { Id = "ps2", Type = "temps", Title = "Thermals", Col = 5, Row = 1, ColSpan = 4, RowSpan = 2, Variant = "compact" },
                new WidgetConfig { Id = "ps3", Type = "power", Title = "Power Draw", Col = 9, Row = 1, ColSpan = 4, RowSpan = 2, Variant = "compact" },
                new WidgetConfig { Id = "ps4", Type = "cpu", Title = "CPU", Col = 1, Row = 3, ColSpan = 4, RowSpan = 4, Variant = "ring" },
                new WidgetConfig { Id = "ps5", Type = "gpu", Title = "GPU", Col = 5, Row = 3, ColSpan = 4, RowSpan = 4, Variant = "ring" },
                new WidgetConfig { Id = "ps6", Type = "vram", Title = "VRAM", Col = 9, Row = 3, ColSpan = 4, RowSpan = 2, Variant = "bar" },
                new WidgetConfig { Id = "ps7", Type = "cpu_cores", Title = "Cores", Col = 9, Row = 5, ColSpan = 4, RowSpan = 2, Variant = "bar" },
                new WidgetConfig { Id = "ps8", Type = "media", Title = "Now Playing", Col = 1, Row = 7, ColSpan = 8, RowSpan = 2, Variant = "hero" },
                new WidgetConfig { Id = "ps9", Type = "audio_viz", Title = "Visualizer", Col = 9, Row = 7, ColSpan = 4, RowSpan = 2, Variant = "bar" }
            ]
        },

        // 9. Minimalist Mono (adaptive clean editorial aesthetic)
        new ScreenProfile
        {
            Id = "minimal-mono",
            Name = "Minimalist Mono",
            Description = "Ultra-clean high-contrast typography & crisp sparklines without visual clutter",
            OrientationHint = "auto",
            Columns = 6,
            Rows = 10,
            Gap = 10,
            Padding = 18,
            Theme = new ThemeConfig
            {
                AccentColor = "#f8fafc",
                SecondaryColor = "#f97316",
                BackgroundType = "solid",
                BackgroundColor = "#09090b",
                BackgroundSecondary = "#18181b",
                CardStyle = "solid",
                CardOpacity = 0.85,
                CornerRadius = 14
            },
            Widgets =
            [
                new WidgetConfig { Id = "m1", Type = "clock", Title = "Time", Col = 1, Row = 1, ColSpan = 6, RowSpan = 2, Variant = "hero" },
                new WidgetConfig { Id = "m2", Type = "cpu", Title = "CPU", Col = 1, Row = 3, ColSpan = 3, RowSpan = 3, Variant = "sparkline" },
                new WidgetConfig { Id = "m3", Type = "gpu", Title = "GPU", Col = 4, Row = 3, ColSpan = 3, RowSpan = 3, Variant = "sparkline" },
                new WidgetConfig { Id = "m4", Type = "ram", Title = "RAM", Col = 1, Row = 6, ColSpan = 3, RowSpan = 2, Variant = "bar" },
                new WidgetConfig { Id = "m5", Type = "network", Title = "Net", Col = 4, Row = 6, ColSpan = 3, RowSpan = 2, Variant = "compact" },
                new WidgetConfig { Id = "m6", Type = "media", Title = "Audio", Col = 1, Row = 8, ColSpan = 6, RowSpan = 2, Variant = "compact" },
                new WidgetConfig { Id = "m7", Type = "sysinfo", Title = "Host", Col = 1, Row = 10, ColSpan = 6, RowSpan = 1, Variant = "compact" }
            ]
        },

        // 10. Starfield Pulse (compact / square / small screens)
        new ScreenProfile
        {
            Id = "starfield-pulse",
            Name = "Starfield Pulse",
            Description = "Animated deep-space particle canvas with bold vitals for compact displays",
            OrientationHint = "auto",
            Columns = 6,
            Rows = 8,
            Gap = 10,
            Padding = 14,
            Theme = new ThemeConfig
            {
                AccentColor = "#ec4899",
                SecondaryColor = "#38bdf8",
                BackgroundType = "starfield",
                BackgroundColor = "#03040a",
                BackgroundSecondary = "#0d0f1f",
                CardStyle = "glass",
                CardOpacity = 0.48,
                CornerRadius = 20
            },
            Widgets =
            [
                new WidgetConfig { Id = "s1", Type = "clock", Title = "Clock", Col = 1, Row = 1, ColSpan = 6, RowSpan = 2, Variant = "hero" },
                new WidgetConfig { Id = "s2", Type = "cpu", Title = "CPU", Col = 1, Row = 3, ColSpan = 3, RowSpan = 3, Variant = "ring" },
                new WidgetConfig { Id = "s3", Type = "gpu", Title = "GPU", Col = 4, Row = 3, ColSpan = 3, RowSpan = 3, Variant = "ring" },
                new WidgetConfig { Id = "s4", Type = "ram", Title = "RAM", Col = 1, Row = 6, ColSpan = 3, RowSpan = 1, Variant = "bar" },
                new WidgetConfig { Id = "s5", Type = "weather", Title = "Weather", Col = 4, Row = 6, ColSpan = 3, RowSpan = 1, Variant = "compact" },
                new WidgetConfig { Id = "s6", Type = "media", Title = "Now Playing", Col = 1, Row = 7, ColSpan = 6, RowSpan = 2, Variant = "hero" }
            ]
        },

        // 11. Comms & Alerts (Portrait with Notifications Badges + Vitals)
        new ScreenProfile
        {
            Id = "comms-cockpit",
            Name = "Comms & Alerts",
            Description = "Live Windows & Discord notification badges paired with CPU/GPU vitals & media",
            OrientationHint = "portrait",
            Columns = 6,
            Rows = 12,
            Gap = 12,
            Padding = 16,
            Theme = new ThemeConfig
            {
                AccentColor = "#818cf8",
                SecondaryColor = "#38bdf8",
                BackgroundType = "aurora",
                BackgroundColor = "#060811",
                BackgroundSecondary = "#11162b",
                CardStyle = "glass",
                CardOpacity = 0.56,
                CornerRadius = 18
            },
            Widgets =
            [
                new WidgetConfig { Id = "cc1", Type = "clock", Title = "Clock", Col = 1, Row = 1, ColSpan = 4, RowSpan = 2, Variant = "hero" },
                new WidgetConfig { Id = "cc2", Type = "weather", Title = "Weather", Col = 5, Row = 1, ColSpan = 2, RowSpan = 2, Variant = "compact" },
                new WidgetConfig { Id = "cc3", Type = "notifications", Title = "Alerts", Col = 1, Row = 3, ColSpan = 6, RowSpan = 3, Variant = "badges" },
                new WidgetConfig { Id = "cc4", Type = "cpu", Title = "CPU", Col = 1, Row = 6, ColSpan = 3, RowSpan = 3, Variant = "ring" },
                new WidgetConfig { Id = "cc5", Type = "gpu", Title = "GPU", Col = 4, Row = 6, ColSpan = 3, RowSpan = 3, Variant = "ring" },
                new WidgetConfig { Id = "cc6", Type = "media", Title = "Now Playing", Col = 1, Row = 9, ColSpan = 6, RowSpan = 2, Variant = "hero" },
                new WidgetConfig { Id = "cc7", Type = "audio_viz", Title = "Audio", Col = 1, Row = 11, ColSpan = 6, RowSpan = 2, Variant = "bar" }
            ]
        }
    ];
}
