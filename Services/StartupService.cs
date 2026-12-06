using System.Diagnostics;
using System.Security.Principal;
using Microsoft.Win32;

namespace SideScreen.Services;

public static class StartupService
{
    private const string RunKeyPath = @"SOFTWARE\Microsoft\Windows\CurrentVersion\Run";
    private const string AppValueName = "SideScreen";
    private const string ScheduledTaskName = "SideScreenAutoStart";

    public static bool IsElevated()
    {
        using var identity = WindowsIdentity.GetCurrent();
        var principal = new WindowsPrincipal(identity);
        return principal.IsInRole(WindowsBuiltInRole.Administrator);
    }

    public static void SyncStartupRegistration(bool startWithWindows, bool alwaysAdmin)
    {
        var exePath = Environment.ProcessPath;
        if (string.IsNullOrWhiteSpace(exePath)) return;

        if (!startWithWindows)
        {
            SetRegistryRun(false, exePath);
            if (IsElevated()) SetScheduledTask(false, exePath);
            return;
        }

        if (alwaysAdmin && IsElevated())
        {
            // Elevated logon startup requires Task Scheduler (/RL HIGHEST); HKCU\Run blocks elevated EXEs
            SetRegistryRun(false, exePath);
            SetScheduledTask(true, exePath);
        }
        else
        {
            if (IsElevated()) SetScheduledTask(false, exePath);
            SetRegistryRun(true, exePath);
        }
    }

    public static bool RestartAsAdministrator(string? arguments = null)
    {
        var exePath = Environment.ProcessPath;
        if (string.IsNullOrWhiteSpace(exePath)) return false;

        try
        {
            var psi = new ProcessStartInfo
            {
                FileName = exePath,
                Arguments = arguments ?? "",
                UseShellExecute = true,
                Verb = "runas"
            };
            Process.Start(psi);
            return true;
        }
        catch
        {
            return false;
        }
    }

    private static void SetRegistryRun(bool enabled, string exePath)
    {
        try
        {
            using var key = Registry.CurrentUser.OpenSubKey(RunKeyPath, writable: true);
            if (key is null) return;

            if (enabled)
                key.SetValue(AppValueName, $"\"{exePath}\" --startup");
            else
                key.DeleteValue(AppValueName, throwOnMissingValue: false);
        }
        catch { /* ignore registry permission errors */ }
    }

    private static void SetScheduledTask(bool enabled, string exePath)
    {
        try
        {
            var args = enabled
                ? $"/Create /TN \"{ScheduledTaskName}\" /TR \"\\\"{exePath}\\\" --startup\" /SC ONLOGON /RL HIGHEST /F"
                : $"/Delete /TN \"{ScheduledTaskName}\" /F";

            var psi = new ProcessStartInfo
            {
                FileName = "schtasks.exe",
                Arguments = args,
                UseShellExecute = false,
                CreateNoWindow = true,
                RedirectStandardOutput = true,
                RedirectStandardError = true
            };
            using var p = Process.Start(psi);
            p?.WaitForExit(3000);
        }
        catch { /* ignore task scheduler errors */ }
    }
}
