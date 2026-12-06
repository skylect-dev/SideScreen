using System.IO;
using Microsoft.Web.WebView2.Core;

namespace SideScreen.Services;

public static class WebViewEnvironmentService
{
    private static readonly SemaphoreSlim Gate = new(1, 1);
    private static CoreWebView2Environment? _sharedEnv;

    public static async Task<CoreWebView2Environment> GetSharedEnvironmentAsync(string appDataDir)
    {
        if (_sharedEnv is not null) return _sharedEnv;

        await Gate.WaitAsync();
        try
        {
            if (_sharedEnv is null)
            {
                // Separate UserDataFolder by integrity level so elevated restarts never hit UIPI 0x80070578
                var suffix = StartupService.IsElevated() ? "wv2_data_admin" : "wv2_data_user";
                var userDataDir = Path.Combine(appDataDir, suffix);
                Directory.CreateDirectory(userDataDir);
                _sharedEnv = await CoreWebView2Environment.CreateAsync(null, userDataDir);
            }
            return _sharedEnv;
        }
        finally
        {
            Gate.Release();
        }
    }

    public static void Reset()
    {
        _sharedEnv = null;
    }
}
