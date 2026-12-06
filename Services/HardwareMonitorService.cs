using System.Diagnostics;
using System.IO;
using System.Net.NetworkInformation;
using System.Runtime.InteropServices;
using LibreHardwareMonitor.Hardware;
using SideScreen.Models;

namespace SideScreen.Services;

public sealed class HardwareMonitorService : IDisposable
{
    private readonly Computer _computer;
    private readonly UpdateVisitor _visitor = new();
    private readonly object _lock = new();

    private PerformanceCounter? _cpuFallbackCounter;
    private bool _lhmOpened;
    private bool _disposed;

    // Network delta tracking
    private long _lastNetRxBytes;
    private long _lastNetTxBytes;
    private DateTime _lastNetSampleUtc = DateTime.MinValue;
    private string _activeNetAdapter = "Network";
    private bool _activeNetConnected;

    // Fast/slow path caches so 100ms-250ms polling stays ultra-lightweight
    private DateTime _lastSlowPollUtc = DateTime.MinValue;
    private List<FanTelemetry> _cachedMoboFans = [];
    private List<StorageTelemetry> _cachedStorage = [];
    private List<RawSensorReading> _cachedSlowRawSensors = [];
    private double? _cachedMoboCpuTemp;
    private double? _cachedMemTemp;

    private sealed class UpdateVisitor : IVisitor
    {
        public void VisitComputer(IComputer computer) => computer.Traverse(this);

        public void VisitHardware(IHardware hardware)
        {
            hardware.Update();
            foreach (var sub in hardware.SubHardware)
                sub.Accept(this);
        }

        public void VisitSensor(ISensor sensor) { }
        public void VisitParameter(IParameter parameter) { }
    }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Auto)]
    private struct MEMORYSTATUSEX
    {
        public uint dwLength;
        public uint dwMemoryLoad;
        public ulong ullTotalPhys;
        public ulong ullAvailPhys;
        public ulong ullTotalPageFile;
        public ulong ullAvailPageFile;
        public ulong ullTotalVirtual;
        public ulong ullAvailVirtual;
        public ulong ullAvailExtendedVirtual;
    }

    [DllImport("kernel32.dll", CharSet = CharSet.Auto, SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool GlobalMemoryStatusEx(ref MEMORYSTATUSEX lpBuffer);

    public HardwareMonitorService()
    {
        _computer = new Computer
        {
            IsCpuEnabled = true,
            IsGpuEnabled = true,
            IsMemoryEnabled = true,
            IsMotherboardEnabled = true,
            IsControllerEnabled = true,
            IsStorageEnabled = true,
            IsNetworkEnabled = true
        };
    }

    public void Initialize()
    {
        lock (_lock)
        {
            if (_lhmOpened) return;
            try
            {
                _computer.Open();
                _lhmOpened = true;
            }
            catch
            {
                _lhmOpened = false;
            }

            try
            {
                _cpuFallbackCounter = new PerformanceCounter("Processor Information", "% Processor Utility", "_Total");
                _ = _cpuFallbackCounter.NextValue();
            }
            catch
            {
                try
                {
                    _cpuFallbackCounter = new PerformanceCounter("Processor", "% Processor Time", "_Total");
                    _ = _cpuFallbackCounter.NextValue();
                }
                catch
                {
                    _cpuFallbackCounter = null;
                }
            }
        }
    }

    public TelemetrySnapshot Sample(MediaTelemetry media, WeatherTelemetry weather, AudioTelemetry audio, NotificationSummary notifications, bool isGameMode)
    {
        lock (_lock)
        {
            if (!_lhmOpened) Initialize();

            var snapshot = new TelemetrySnapshot
            {
                TimestampMs = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(),
                IsElevated = StartupService.IsElevated(),
                UptimeFormatted = FormatUptime(TimeSpan.FromMilliseconds(Environment.TickCount64)),
                Media = media,
                Weather = weather,
                Audio = audio,
                Notifications = notifications,
                IsGameModeActive = isGameMode
            };

            var nowUtc = DateTime.UtcNow;
            var runSlowPath = (nowUtc - _lastSlowPollUtc).TotalMilliseconds >= 1000;
            if (runSlowPath) _lastSlowPollUtc = nowUtc;

            var fastRawSensors = new List<RawSensorReading>();
            var slowRawSensors = new List<RawSensorReading>();
            var moboFans = new List<FanTelemetry>();
            var lhmStorageStats = new List<(string Name, double? TempC, double ReadMbps, double WriteMbps)>();

            if (_lhmOpened)
            {
                try
                {
                    foreach (var hw in _computer.Hardware)
                    {
                        var isFastHw = hw.HardwareType is HardwareType.Cpu
                            or HardwareType.GpuNvidia
                            or HardwareType.GpuAmd
                            or HardwareType.GpuIntel;

                        if (isFastHw)
                        {
                            hw.Update();
                            CollectHardware(hw, snapshot, fastRawSensors, lhmStorageStats, snapshot.Fans);
                            foreach (var sub in hw.SubHardware)
                            {
                                sub.Update();
                                CollectHardware(sub, snapshot, fastRawSensors, lhmStorageStats, snapshot.Fans);
                            }
                        }
                        else if (runSlowPath)
                        {
                            hw.Accept(_visitor);
                            CollectHardware(hw, snapshot, slowRawSensors, lhmStorageStats, moboFans);
                            foreach (var sub in hw.SubHardware)
                            {
                                CollectHardware(sub, snapshot, slowRawSensors, lhmStorageStats, moboFans);
                            }
                        }
                    }

                    if (runSlowPath)
                    {
                        _cachedMoboFans = moboFans;
                        _cachedSlowRawSensors = slowRawSensors;
                        _cachedMemTemp = snapshot.Memory.TempC;
                    }
                }
                catch
                {
                    // Continue with OS fallbacks
                }
            }

            if (!runSlowPath)
            {
                snapshot.Memory.TempC = _cachedMemTemp;
            }
            snapshot.Fans.AddRange(_cachedMoboFans);

            if (snapshot.Cpu.TempC is null && _cachedMoboCpuTemp is not null)
                snapshot.Cpu.TempC = _cachedMoboCpuTemp;
            else if (runSlowPath && snapshot.Cpu.TempC is not null)
                _cachedMoboCpuTemp = snapshot.Cpu.TempC;

            // CPU Load fallback if LHM missed it
            if (snapshot.Cpu.LoadPercent <= 0 && _cpuFallbackCounter is not null)
            {
                try
                {
                    snapshot.Cpu.LoadPercent = Math.Clamp(Math.Round(_cpuFallbackCounter.NextValue(), 1), 0, 100);
                }
                catch { /* ignore */ }
            }

            // Memory reliable OS query fallback
            PopulateMemoryFromOs(snapshot.Memory);

            // Storage drives + LHM disk temp/throughput enrichment (1s cadence)
            if (runSlowPath || _cachedStorage.Count == 0)
            {
                var freshStorage = new List<StorageTelemetry>();
                PopulateStorage(freshStorage, lhmStorageStats);
                _cachedStorage = freshStorage;
            }
            snapshot.Storage = _cachedStorage;

            // Network speeds via OS NetworkInterface (zero-privilege, exact)
            PopulateNetwork(snapshot.Network);

            // Combine fast + slow raw sensors cleanly
            snapshot.RawSensors = [.. fastRawSensors, .. _cachedSlowRawSensors];
            snapshot.RawSensors = snapshot.RawSensors
                .OrderBy(s => s.Hardware)
                .ThenBy(s => s.Category)
                .ThenBy(s => s.Name)
                .ToList();

            return snapshot;
        }
    }

    private static void CollectHardware(
        IHardware hw,
        TelemetrySnapshot snapshot,
        List<RawSensorReading> rawSensors,
        List<(string Name, double? TempC, double ReadMbps, double WriteMbps)> lhmStorageStats,
        List<FanTelemetry> targetFans)
    {
        switch (hw.HardwareType)
        {
            case HardwareType.Cpu:
                if (!string.IsNullOrWhiteSpace(hw.Name))
                    snapshot.Cpu.Name = CleanHardwareName(hw.Name);

                var clocks = new List<double>();
                var coreLoads = new List<(int Index, double Val)>();

                foreach (var s in hw.Sensors)
                {
                    AddRawSensor(hw.Name, s, rawSensors);
                    if (!s.Value.HasValue || float.IsNaN(s.Value.Value) || float.IsInfinity(s.Value.Value)) continue;
                    var v = (double)s.Value.Value;

                    if (s.SensorType == SensorType.Load)
                    {
                        if (s.Name.Contains("Total", StringComparison.OrdinalIgnoreCase))
                            snapshot.Cpu.LoadPercent = Math.Clamp(Math.Round(v, 1), 0, 100);
                        else if (s.Name.StartsWith("CPU Core #", StringComparison.OrdinalIgnoreCase))
                            coreLoads.Add((coreLoads.Count, Math.Clamp(Math.Round(v, 1), 0, 100)));
                    }
                    else if (s.SensorType == SensorType.Temperature && v is > 0 and < 135)
                    {
                        if (s.Name.Contains("Package", StringComparison.OrdinalIgnoreCase) ||
                            s.Name.Contains("Tctl", StringComparison.OrdinalIgnoreCase) ||
                            s.Name.Contains("Core Average", StringComparison.OrdinalIgnoreCase) ||
                            snapshot.Cpu.TempC is null)
                        {
                            snapshot.Cpu.TempC = Math.Round(v, 1);
                        }
                    }
                    else if (s.SensorType == SensorType.Clock &&
                             v > 0 &&
                             s.Name.Contains("Core", StringComparison.OrdinalIgnoreCase) &&
                             !s.Name.Contains("Bus", StringComparison.OrdinalIgnoreCase))
                    {
                        clocks.Add(v);
                    }
                    else if (s.SensorType == SensorType.Power &&
                             v > 0 &&
                             (s.Name.Contains("Package", StringComparison.OrdinalIgnoreCase) ||
                              s.Name.Contains("CPU", StringComparison.OrdinalIgnoreCase)))
                    {
                        snapshot.Cpu.PowerWatts = Math.Round(v, 1);
                    }
                }

                if (clocks.Count > 0)
                    snapshot.Cpu.ClockMhz = Math.Round(clocks.Max(), 0);
                if (coreLoads.Count > 0)
                    snapshot.Cpu.CoreLoads = coreLoads.Select(c => c.Val).ToList();
                break;

            case HardwareType.GpuNvidia:
            case HardwareType.GpuAmd:
            case HardwareType.GpuIntel:
                // Prefer discrete GPU over integrated if multiple exist
                var isDiscrete = hw.HardwareType is HardwareType.GpuNvidia or HardwareType.GpuAmd;
                var alreadyHasDiscrete = snapshot.Gpu.Name != "GPU" && snapshot.Gpu.VramTotalMb > 1024;
                if (alreadyHasDiscrete && !isDiscrete) break;

                if (!string.IsNullOrWhiteSpace(hw.Name))
                    snapshot.Gpu.Name = CleanHardwareName(hw.Name);

                foreach (var s in hw.Sensors)
                {
                    AddRawSensor(hw.Name, s, rawSensors);
                    if (!s.Value.HasValue || float.IsNaN(s.Value.Value) || float.IsInfinity(s.Value.Value)) continue;
                    var v = (double)s.Value.Value;

                    switch (s.SensorType)
                    {
                        case SensorType.Load when s.Name.Contains("Core", StringComparison.OrdinalIgnoreCase):
                            snapshot.Gpu.LoadPercent = Math.Clamp(Math.Round(v, 1), 0, 100);
                            break;
                        case SensorType.Temperature when v is > 0 and < 135 && s.Name.Contains("Hot Spot", StringComparison.OrdinalIgnoreCase):
                            snapshot.Gpu.HotSpotTempC = Math.Round(v, 1);
                            break;
                        case SensorType.Temperature when v is > 0 and < 135 && (s.Name.Contains("Core", StringComparison.OrdinalIgnoreCase) || snapshot.Gpu.TempC is null):
                            snapshot.Gpu.TempC = Math.Round(v, 1);
                            break;
                        case SensorType.SmallData when s.Name.Contains("GPU Memory Used", StringComparison.OrdinalIgnoreCase):
                            snapshot.Gpu.VramUsedMb = Math.Round(v, 0);
                            break;
                        case SensorType.SmallData when s.Name.Contains("GPU Memory Total", StringComparison.OrdinalIgnoreCase):
                            snapshot.Gpu.VramTotalMb = Math.Round(v, 0);
                            break;
                        case SensorType.Clock when s.Name.Contains("Core", StringComparison.OrdinalIgnoreCase):
                            snapshot.Gpu.CoreClockMhz = Math.Round(v, 0);
                            break;
                        case SensorType.Clock when s.Name.Contains("Memory", StringComparison.OrdinalIgnoreCase):
                            snapshot.Gpu.MemoryClockMhz = Math.Round(v, 0);
                            break;
                        case SensorType.Power when s.Name.Contains("Package", StringComparison.OrdinalIgnoreCase) || s.Name.Contains("GPU", StringComparison.OrdinalIgnoreCase):
                            snapshot.Gpu.PowerWatts = Math.Round(v, 1);
                            break;
                        case SensorType.Fan:
                            snapshot.Gpu.FanRpm = Math.Round(v, 0);
                            if (v > 0)
                            {
                                targetFans.Add(new FanTelemetry
                                {
                                    Name = "GPU Fan",
                                    Rpm = Math.Round(v, 0),
                                    Percent = snapshot.Gpu.FanPercent
                                });
                            }
                            break;
                        case SensorType.Control when s.Name.Contains("Fan", StringComparison.OrdinalIgnoreCase):
                            snapshot.Gpu.FanPercent = Math.Round(v, 0);
                            break;
                    }
                }
                break;

            case HardwareType.Motherboard:
            case HardwareType.SuperIO:
            case HardwareType.Cooler:
                foreach (var s in hw.Sensors)
                {
                    AddRawSensor(hw.Name, s, rawSensors);
                    if (!s.Value.HasValue || float.IsNaN(s.Value.Value) || float.IsInfinity(s.Value.Value)) continue;
                    var v = (double)s.Value.Value;

                    if (s.SensorType == SensorType.Fan && v > 0)
                    {
                        targetFans.Add(new FanTelemetry
                        {
                            Name = s.Name,
                            Rpm = Math.Round(v, 0)
                        });
                    }
                    else if (s.SensorType == SensorType.Temperature &&
                             v is > 0 and < 135 &&
                             snapshot.Cpu.TempC is null &&
                             s.Name.Contains("CPU", StringComparison.OrdinalIgnoreCase))
                    {
                        snapshot.Cpu.TempC = Math.Round(v, 1);
                    }
                }
                break;

            case HardwareType.Memory:
                foreach (var s in hw.Sensors)
                {
                    AddRawSensor(hw.Name, s, rawSensors);
                    if (!s.Value.HasValue || float.IsNaN(s.Value.Value) || float.IsInfinity(s.Value.Value)) continue;
                    var v = (double)s.Value.Value;
                    if (s.SensorType == SensorType.Temperature)
                        snapshot.Memory.TempC = Math.Round(v, 1);
                }
                break;

            case HardwareType.Storage:
                double? diskTemp = null;
                double readMbps = 0;
                double writeMbps = 0;
                foreach (var s in hw.Sensors)
                {
                    AddRawSensor(hw.Name, s, rawSensors);
                    if (!s.Value.HasValue || float.IsNaN(s.Value.Value) || float.IsInfinity(s.Value.Value)) continue;
                    var v = (double)s.Value.Value;

                    if (s.SensorType == SensorType.Temperature && diskTemp is null)
                        diskTemp = Math.Round(v, 1);
                    else if (s.SensorType == SensorType.Throughput)
                    {
                        if (s.Name.Contains("Read", StringComparison.OrdinalIgnoreCase))
                            readMbps = Math.Round(v / (1024.0 * 1024.0), 1);
                        else if (s.Name.Contains("Write", StringComparison.OrdinalIgnoreCase))
                            writeMbps = Math.Round(v / (1024.0 * 1024.0), 1);
                    }
                }
                lhmStorageStats.Add((hw.Name, diskTemp, readMbps, writeMbps));
                break;

            default:
                foreach (var s in hw.Sensors)
                    AddRawSensor(hw.Name, s, rawSensors);
                break;
        }
    }

    private static void AddRawSensor(string hardwareName, ISensor sensor, List<RawSensorReading> list)
    {
        if (!sensor.Value.HasValue || float.IsNaN(sensor.Value.Value) || float.IsInfinity(sensor.Value.Value)) return;
        list.Add(new RawSensorReading
        {
            Id = sensor.Identifier.ToString(),
            Hardware = CleanHardwareName(hardwareName),
            Category = sensor.SensorType.ToString(),
            Name = sensor.Name,
            Value = Math.Round(sensor.Value.Value, 2),
            Unit = sensor.SensorType switch
            {
                SensorType.Temperature => "°C",
                SensorType.Load => "%",
                SensorType.Clock => "MHz",
                SensorType.Power => "W",
                SensorType.Fan => "RPM",
                SensorType.Control => "%",
                SensorType.Voltage => "V",
                SensorType.SmallData => "MB",
                SensorType.Data => "GB",
                SensorType.Throughput => "B/s",
                _ => ""
            }
        });
    }

    private static void PopulateMemoryFromOs(MemoryTelemetry mem)
    {
        try
        {
            var status = new MEMORYSTATUSEX { dwLength = (uint)Marshal.SizeOf<MEMORYSTATUSEX>() };
            if (GlobalMemoryStatusEx(ref status))
            {
                const double gb = 1024.0 * 1024.0 * 1024.0;
                mem.TotalGb = Math.Round(status.ullTotalPhys / gb, 1);
                mem.UsedGb = Math.Round((status.ullTotalPhys - status.ullAvailPhys) / gb, 1);
                mem.LoadPercent = status.dwMemoryLoad;
            }
        }
        catch { /* ignore */ }
    }

    private static void PopulateStorage(
        List<StorageTelemetry> storage,
        List<(string Name, double? TempC, double ReadMbps, double WriteMbps)> lhmStats)
    {
        try
        {
            var drives = DriveInfo.GetDrives()
                .Where(d => d.IsReady && d.DriveType == DriveType.Fixed)
                .ToList();

            for (var i = 0; i < drives.Count; i++)
            {
                var d = drives[i];
                const double gb = 1024.0 * 1024.0 * 1024.0;
                var totalGb = d.TotalSize / gb;
                var freeGb = d.AvailableFreeSpace / gb;
                var usedPct = totalGb > 0 ? ((totalGb - freeGb) / totalGb) * 100.0 : 0;
                var lhm = i < lhmStats.Count ? lhmStats[i] : default;

                storage.Add(new StorageTelemetry
                {
                    Name = string.IsNullOrWhiteSpace(d.VolumeLabel) ? $"Local Disk ({d.Name.TrimEnd('\\')})" : d.VolumeLabel,
                    DriveLetter = d.Name.TrimEnd('\\'),
                    TotalGb = Math.Round(totalGb, 0),
                    FreeGb = Math.Round(freeGb, 0),
                    UsedPercent = Math.Round(usedPct, 1),
                    TempC = lhm.TempC,
                    ReadMbps = lhm.ReadMbps,
                    WriteMbps = lhm.WriteMbps
                });
            }
        }
        catch { /* ignore */ }
    }

    private void PopulateNetwork(NetworkTelemetry net)
    {
        try
        {
            var interfaces = NetworkInterface.GetAllNetworkInterfaces()
                .Where(n =>
                    n.OperationalStatus == OperationalStatus.Up &&
                    n.NetworkInterfaceType != NetworkInterfaceType.Loopback &&
                    n.NetworkInterfaceType != NetworkInterfaceType.Tunnel &&
                    !n.Description.Contains("Virtual", StringComparison.OrdinalIgnoreCase) &&
                    !n.Description.Contains("Hyper-V", StringComparison.OrdinalIgnoreCase))
                .ToList();

            if (interfaces.Count == 0)
            {
                net.IsConnected = false;
                return;
            }

            // Pick interface with default gateway or highest traffic
            var primary = interfaces
                .OrderByDescending(n => n.GetIPProperties().GatewayAddresses.Count > 0 ? 1 : 0)
                .ThenByDescending(n => n.GetIPStatistics().BytesReceived)
                .First();

            var stats = primary.GetIPStatistics();
            var now = DateTime.UtcNow;
            var rx = stats.BytesReceived;
            var tx = stats.BytesSent;

            if (_lastNetSampleUtc != DateTime.MinValue && _activeNetAdapter == primary.Name)
            {
                var elapsed = (now - _lastNetSampleUtc).TotalSeconds;
                if (elapsed > 0.1)
                {
                    var rxDiff = Math.Max(0, rx - _lastNetRxBytes);
                    var txDiff = Math.Max(0, tx - _lastNetTxBytes);
                    net.DownloadMbps = Math.Round((rxDiff * 8.0) / (elapsed * 1_000_000.0), 2);
                    net.UploadMbps = Math.Round((txDiff * 8.0) / (elapsed * 1_000_000.0), 2);
                }
            }

            _lastNetRxBytes = rx;
            _lastNetTxBytes = tx;
            _lastNetSampleUtc = now;
            _activeNetAdapter = primary.Name;
            _activeNetConnected = true;

            net.AdapterName = primary.Name;
            net.IsConnected = _activeNetConnected;
        }
        catch
        {
            net.IsConnected = false;
        }
    }

    private static string CleanHardwareName(string raw)
    {
        return raw
            .Replace("NVIDIA GeForce ", "", StringComparison.OrdinalIgnoreCase)
            .Replace("AMD Radeon ", "Radeon ", StringComparison.OrdinalIgnoreCase)
            .Replace("(R)", "", StringComparison.OrdinalIgnoreCase)
            .Replace("(TM)", "", StringComparison.OrdinalIgnoreCase)
            .Trim();
    }

    private static string FormatUptime(TimeSpan t)
    {
        if (t.TotalDays >= 1)
            return $"{(int)t.TotalDays}d {t.Hours}h {t.Minutes}m";
        if (t.TotalHours >= 1)
            return $"{t.Hours}h {t.Minutes}m";
        return $"{t.Minutes}m {t.Seconds}s";
    }

    public void Dispose()
    {
        if (_disposed) return;
        _disposed = true;
        try { _cpuFallbackCounter?.Dispose(); } catch { /* ignore */ }
        try
        {
            if (_lhmOpened) _computer.Close();
        }
        catch { /* ignore */ }
    }
}
