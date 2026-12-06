using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Windows.Forms;

namespace SideScreen.Services;

public static class GameModeService
{
    private enum QUERY_USER_NOTIFICATION_STATE
    {
        QUNS_NOT_PRESENT = 1,
        QUNS_BUSY = 2,
        QUNS_RUNNING_D3D_FULL_SCREEN = 3,
        QUNS_PRESENTATION_MODE = 4,
        QUNS_ACCEPTS_NOTIFICATIONS = 5,
        QUNS_QUIET_TIME = 6
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct RECT
    {
        public int Left;
        public int Top;
        public int Right;
        public int Bottom;
    }

    [DllImport("shell32.dll")]
    private static extern int SHQueryUserNotificationState(out QUERY_USER_NOTIFICATION_STATE pquns);

    [DllImport("user32.dll")]
    private static extern IntPtr GetForegroundWindow();

    [DllImport("user32.dll")]
    private static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);

    [DllImport("user32.dll")]
    private static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);

    private static readonly int SelfPid = Process.GetCurrentProcess().Id;

    public static bool IsFullscreenGameActive()
    {
        try
        {
            if (SHQueryUserNotificationState(out var qState) == 0 &&
                qState is QUERY_USER_NOTIFICATION_STATE.QUNS_RUNNING_D3D_FULL_SCREEN or QUERY_USER_NOTIFICATION_STATE.QUNS_BUSY)
            {
                return true;
            }

            var fg = GetForegroundWindow();
            if (fg == IntPtr.Zero) return false;

            _ = GetWindowThreadProcessId(fg, out var pid);
            if (pid == SelfPid) return false;

            var cls = new StringBuilder(64);
            _ = GetClassName(fg, cls, cls.Capacity);
            var clsName = cls.ToString();
            if (clsName is "Progman" or "WorkerW" or "Shell_TrayWnd" or "Shell_SecondaryTrayWnd")
                return false;

            if (!GetWindowRect(fg, out var rect)) return false;

            var width = rect.Right - rect.Left;
            var height = rect.Bottom - rect.Top;
            var primary = Screen.PrimaryScreen;
            if (primary is null) return false;

            // Detect borderless fullscreen apps/games covering primary monitor
            return width >= primary.Bounds.Width - 4 &&
                   height >= primary.Bounds.Height - 4 &&
                   rect.Left <= primary.Bounds.Left + 4 &&
                   rect.Top <= primary.Bounds.Top + 4;
        }
        catch
        {
            return false;
        }
    }
}
