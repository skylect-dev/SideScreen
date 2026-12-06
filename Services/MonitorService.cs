using System.Runtime.InteropServices;
using System.Windows.Forms;
using SideScreen.Models;

namespace SideScreen.Services;

public sealed class MonitorService
{
    private const int EddGetDeviceInterfaceName = 0x00000001;

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    private struct DISPLAY_DEVICE
    {
        public int cb;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)]
        public string DeviceName;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)]
        public string DeviceString;
        public int StateFlags;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)]
        public string DeviceID;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)]
        public string DeviceKey;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct POINT
    {
        public int X;
        public int Y;
    }

    private enum MonitorDpiType
    {
        EffectiveDpi = 0
    }

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern bool EnumDisplayDevices(string? lpDevice, uint iDevNum, ref DISPLAY_DEVICE lpDisplayDevice, uint dwFlags);

    [DllImport("user32.dll")]
    private static extern IntPtr MonitorFromPoint(POINT pt, uint dwFlags);

    [DllImport("shcore.dll")]
    private static extern int GetDpiForMonitor(IntPtr hmonitor, MonitorDpiType dpiType, out uint dpiX, out uint dpiY);

    public IReadOnlyList<MonitorInfo> GetMonitors()
    {
        var screens = Screen.AllScreens;
        var list = new List<MonitorInfo>(screens.Length);

        for (var i = 0; i < screens.Length; i++)
        {
            var s = screens[i];
            var friendly = GetFriendlyMonitorName(s.DeviceName, i + 1);
            var dpiScale = GetScaleForScreen(s);

            list.Add(new MonitorInfo
            {
                Index = i + 1,
                DeviceName = s.DeviceName,
                FriendlyName = friendly,
                IsPrimary = s.Primary,
                X = s.Bounds.X,
                Y = s.Bounds.Y,
                Width = s.Bounds.Width,
                Height = s.Bounds.Height,
                DpiScale = dpiScale
            });
        }

        return list;
    }

    public MonitorInfo? ResolveSelectedMonitor(string? deviceName)
    {
        var monitors = GetMonitors();
        if (monitors.Count == 0) return null;

        return monitors.FirstOrDefault(m => m.DeviceName == deviceName)
               ?? monitors.FirstOrDefault(m => !m.IsPrimary)
               ?? monitors[0];
    }

    private static string GetFriendlyMonitorName(string deviceName, int index)
    {
        try
        {
            var dd = new DISPLAY_DEVICE { cb = Marshal.SizeOf<DISPLAY_DEVICE>() };
            if (EnumDisplayDevices(deviceName, 0, ref dd, EddGetDeviceInterfaceName) &&
                !string.IsNullOrWhiteSpace(dd.DeviceString))
            {
                var name = dd.DeviceString.Trim();
                if (!string.Equals(name, "Generic PnP Monitor", StringComparison.OrdinalIgnoreCase))
                    return name;
            }

            // Try adapter string fallback
            var adapter = new DISPLAY_DEVICE { cb = Marshal.SizeOf<DISPLAY_DEVICE>() };
            if (EnumDisplayDevices(deviceName, 0, ref adapter, 0) &&
                !string.IsNullOrWhiteSpace(adapter.DeviceString))
            {
                return $"Display {index}";
            }
        }
        catch
        {
            // Ignore Win32 query errors
        }

        return $"Display {index}";
    }

    private static double GetScaleForScreen(Screen screen)
    {
        try
        {
            var pt = new POINT
            {
                X = screen.Bounds.X + screen.Bounds.Width / 2,
                Y = screen.Bounds.Y + screen.Bounds.Height / 2
            };
            var hMonitor = MonitorFromPoint(pt, 2 /* MONITOR_DEFAULTTONEAREST */);
            if (hMonitor != IntPtr.Zero && GetDpiForMonitor(hMonitor, MonitorDpiType.EffectiveDpi, out var dpiX, out _) == 0)
            {
                return Math.Round(dpiX / 96.0, 2);
            }
        }
        catch
        {
            // Ignore on unsupported systems
        }

        return 1.0;
    }
}
