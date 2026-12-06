namespace SideScreen.Models;

public sealed class MonitorInfo
{
    public int Index { get; set; }
    public string DeviceName { get; set; } = "";
    public string FriendlyName { get; set; } = "";
    public bool IsPrimary { get; set; }
    public int X { get; set; }
    public int Y { get; set; }
    public int Width { get; set; }
    public int Height { get; set; }
    public double DpiScale { get; set; } = 1.0;
    public string Orientation => Width >= Height
        ? (Width >= Height * 2.2 ? "Ultrawide" : "Landscape")
        : (Height >= Width * 2.2 ? "Vertical Strip" : "Portrait");
    public string AspectLabel => $"{Width}×{Height}";
}

public sealed class TelemetrySnapshot
{
    public long TimestampMs { get; set; }
    public bool IsElevated { get; set; }
    public string Hostname { get; set; } = Environment.MachineName;
    public string UptimeFormatted { get; set; } = "0h 0m";
    public CpuTelemetry Cpu { get; set; } = new();
    public GpuTelemetry Gpu { get; set; } = new();
    public MemoryTelemetry Memory { get; set; } = new();
    public List<FanTelemetry> Fans { get; set; } = [];
    public List<StorageTelemetry> Storage { get; set; } = [];
    public NetworkTelemetry Network { get; set; } = new();
    public MediaTelemetry Media { get; set; } = new();
    public WeatherTelemetry Weather { get; set; } = new();
    public AudioTelemetry Audio { get; set; } = new();
    public NotificationSummary Notifications { get; set; } = new();
    public bool IsGameModeActive { get; set; }
    public List<RawSensorReading> RawSensors { get; set; } = [];
}

public sealed class NotificationSummary
{
    public string AccessStatus { get; set; } = "Unknown"; // Allowed, Denied, Unspecified, Unsupported
    public int TotalCount { get; set; }
    public List<AppNotificationBadge> Apps { get; set; } = [];
    public List<NotificationItem> Recent { get; set; } = [];
}

public sealed class AppNotificationBadge
{
    public string AppId { get; set; } = "";
    public string AppName { get; set; } = "";
    public int Count { get; set; }
    public string? IconBase64 { get; set; }
    public string LatestTitle { get; set; } = "";
    public string LatestBody { get; set; } = "";
    public long LatestTimeMs { get; set; }
}

public sealed class NotificationItem
{
    public uint Id { get; set; }
    public string AppName { get; set; } = "";
    public string Title { get; set; } = "";
    public string Body { get; set; } = "";
    public string? IconBase64 { get; set; }
    public long TimestampMs { get; set; }
}

public sealed class AudioTelemetry
{
    public bool IsCapturing { get; set; }
    public string DeviceName { get; set; } = "No Audio";
    public string Flow { get; set; } = "Output"; // "Output" or "Input"
    public double PeakLevel { get; set; }
    public double[] Bands { get; set; } = new double[24];
}

public sealed class AudioDeviceInfo
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    public string Flow { get; set; } = "Output"; // "Output" or "Input"
    public bool IsDefault { get; set; }
}

public sealed class CpuTelemetry
{
    public string Name { get; set; } = "CPU";
    public double LoadPercent { get; set; }
    public double? TempC { get; set; }
    public double? ClockMhz { get; set; }
    public double? PowerWatts { get; set; }
    public int CoreCount { get; set; } = Environment.ProcessorCount;
    public List<double> CoreLoads { get; set; } = [];
}

public sealed class GpuTelemetry
{
    public string Name { get; set; } = "GPU";
    public double LoadPercent { get; set; }
    public double? TempC { get; set; }
    public double? HotSpotTempC { get; set; }
    public double VramUsedMb { get; set; }
    public double VramTotalMb { get; set; }
    public double? CoreClockMhz { get; set; }
    public double? MemoryClockMhz { get; set; }
    public double? PowerWatts { get; set; }
    public double? FanRpm { get; set; }
    public double? FanPercent { get; set; }
}

public sealed class MemoryTelemetry
{
    public double UsedGb { get; set; }
    public double TotalGb { get; set; }
    public double LoadPercent { get; set; }
    public double? TempC { get; set; }
}

public sealed class FanTelemetry
{
    public string Name { get; set; } = "";
    public double Rpm { get; set; }
    public double? Percent { get; set; }
}

public sealed class StorageTelemetry
{
    public string Name { get; set; } = "";
    public string DriveLetter { get; set; } = "";
    public double UsedPercent { get; set; }
    public double FreeGb { get; set; }
    public double TotalGb { get; set; }
    public double? TempC { get; set; }
    public double ReadMbps { get; set; }
    public double WriteMbps { get; set; }
}

public sealed class NetworkTelemetry
{
    public string AdapterName { get; set; } = "Network";
    public double DownloadMbps { get; set; }
    public double UploadMbps { get; set; }
    public bool IsConnected { get; set; }
}

public sealed class MediaTelemetry
{
    public bool IsActive { get; set; }
    public bool IsPlaying { get; set; }
    public string Title { get; set; } = "";
    public string Artist { get; set; } = "";
    public string Album { get; set; } = "";
    public string AppName { get; set; } = "";
    public double PositionSec { get; set; }
    public double DurationSec { get; set; }
    public string? ThumbnailBase64 { get; set; }
}

public sealed class WeatherTelemetry
{
    public bool IsLoaded { get; set; }
    public string City { get; set; } = "";
    public double TempC { get; set; }
    public double FeelsLikeC { get; set; }
    public double HighC { get; set; }
    public double LowC { get; set; }
    public int Humidity { get; set; }
    public double WindSpeedKmh { get; set; }
    public int WindDirectionDeg { get; set; }
    public int PrecipChance { get; set; }
    public double UvIndex { get; set; }
    public bool IsDay { get; set; } = true;
    public string Sunrise { get; set; } = "";
    public string Sunset { get; set; } = "";
    public int WeatherCode { get; set; }
    public string Condition { get; set; } = "Clear";
    public List<WeatherDayForecast> Forecast { get; set; } = [];
}

public sealed class WeatherDayForecast
{
    public string Day { get; set; } = "";
    public int WeatherCode { get; set; }
    public string Condition { get; set; } = "";
    public double HighC { get; set; }
    public double LowC { get; set; }
    public int PrecipChance { get; set; }
}

public sealed class RawSensorReading
{
    public string Id { get; set; } = "";
    public string Hardware { get; set; } = "";
    public string Category { get; set; } = "";
    public string Name { get; set; } = "";
    public double Value { get; set; }
    public string Unit { get; set; } = "";
}
