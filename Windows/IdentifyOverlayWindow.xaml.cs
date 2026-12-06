using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Interop;
using System.Windows.Threading;
using SideScreen.Models;

namespace SideScreen.Windows;

public partial class IdentifyOverlayWindow : Window
{
    private const int GwlExStyle = -20;
    private const int WsExToolWindow = 0x00000080;
    private const int WsExNoActivate = 0x08000000;
    private const int WsExTransparent = 0x00000020;
    private const uint SwpNoActivate = 0x0010;
    private const uint SwpShowWindow = 0x0040;
    private static readonly IntPtr HwndTopMost = new(-1);

    [DllImport("user32.dll")]
    private static extern int GetWindowLong(IntPtr hwnd, int index);

    [DllImport("user32.dll")]
    private static extern int SetWindowLong(IntPtr hwnd, int index, int newStyle);

    [DllImport("user32.dll")]
    private static extern bool SetWindowPos(IntPtr hwnd, IntPtr hwndInsertAfter, int x, int y, int cx, int cy, uint flags);

    private readonly MonitorInfo _monitor;

    public IdentifyOverlayWindow(MonitorInfo monitor)
    {
        InitializeComponent();
        _monitor = monitor;
        NumberText.Text = monitor.Index.ToString();
        TitleText.Text = monitor.FriendlyName;
        SubtitleText.Text = $"{monitor.Width} × {monitor.Height} · {monitor.Orientation}";

        SourceInitialized += (_, _) =>
        {
            var hwnd = new WindowInteropHelper(this).Handle;
            var style = GetWindowLong(hwnd, GwlExStyle);
            SetWindowLong(hwnd, GwlExStyle, style | WsExToolWindow | WsExNoActivate | WsExTransparent);
            SetWindowPos(hwnd, HwndTopMost, _monitor.X, _monitor.Y, _monitor.Width, _monitor.Height, SwpNoActivate | SwpShowWindow);
        };

        var timer = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(2400) };
        timer.Tick += (_, _) =>
        {
            timer.Stop();
            Close();
        };
        timer.Start();
    }
}
