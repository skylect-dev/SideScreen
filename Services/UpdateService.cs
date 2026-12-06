using System.IO;
using System.Net.Http;
using System.Reflection;
using System.Text.Json;

namespace SideScreen.Services;

public sealed class UpdateCheckResult
{
    public bool Ok { get; set; }
    public string CurrentVersion { get; set; } = "0.2.0";
    public string LatestVersion { get; set; } = "0.2.0";
    public bool UpdateAvailable { get; set; }
    public string ReleaseNotes { get; set; } = "";
    public string DownloadUrl { get; set; } = "";
    public string Message { get; set; } = "";
}

public static class UpdateService
{
    private static readonly HttpClient Http = new()
    {
        Timeout = TimeSpan.FromSeconds(8)
    };

    static UpdateService()
    {
        Http.DefaultRequestHeaders.UserAgent.ParseAdd("SideScreen/0.2.0");
    }

    public static string GetCurrentVersion()
    {
        var v = Assembly.GetExecutingAssembly().GetName().Version;
        return v is null ? "0.2.0" : $"{v.Major}.{v.Minor}.{Math.Max(0, v.Build)}";
    }

    public static async Task<UpdateCheckResult> CheckForUpdatesAsync(string? source)
    {
        var current = GetCurrentVersion();
        if (string.IsNullOrWhiteSpace(source))
        {
            return new UpdateCheckResult
            {
                Ok = true,
                CurrentVersion = current,
                LatestVersion = current,
                UpdateAvailable = false,
                Message = "Running local release v" + current + ". Enter a local dist folder path or GitHub repo (owner/repo) to check for updates."
            };
        }

        var trimmed = source.Trim();
        try
        {
            // 1. Local directory or local version.json path
            if (Directory.Exists(trimmed) || File.Exists(trimmed))
            {
                var manifestPath = Directory.Exists(trimmed) ? Path.Combine(trimmed, "version.json") : trimmed;
                if (!File.Exists(manifestPath))
                {
                    return new UpdateCheckResult
                    {
                        Ok = false,
                        CurrentVersion = current,
                        Message = $"No version.json manifest found in {trimmed}"
                    };
                }

                var json = await File.ReadAllTextAsync(manifestPath);
                return ParseManifestJson(json, current, Path.GetDirectoryName(manifestPath) ?? "");
            }

            // 2. Direct HTTP(S) manifest URL
            if (trimmed.StartsWith("http://", StringComparison.OrdinalIgnoreCase) ||
                trimmed.StartsWith("https://", StringComparison.OrdinalIgnoreCase))
            {
                if (trimmed.Contains("github.com/", StringComparison.OrdinalIgnoreCase) && !trimmed.EndsWith(".json", StringComparison.OrdinalIgnoreCase))
                {
                    var uri = new Uri(trimmed);
                    var segs = uri.AbsolutePath.Trim('/').Split('/');
                    if (segs.Length >= 2)
                        trimmed = $"{segs[0]}/{segs[1]}";
                }
                else
                {
                    using var resp = await Http.GetAsync(trimmed);
                    resp.EnsureSuccessStatusCode();
                    var json = await resp.Content.ReadAsStringAsync();
                    return ParseManifestJson(json, current, "");
                }
            }

            // 3. GitHub owner/repo
            if (trimmed.Contains('/'))
            {
                var apiUrl = $"https://api.github.com/repos/{trimmed.Trim('/')}/releases/latest";
                using var resp = await Http.GetAsync(apiUrl);
                if (!resp.IsSuccessStatusCode)
                {
                    return new UpdateCheckResult
                    {
                        Ok = false,
                        CurrentVersion = current,
                        Message = $"GitHub check returned {(int)resp.StatusCode} ({resp.ReasonPhrase})."
                    };
                }

                using var doc = JsonDocument.Parse(await resp.Content.ReadAsStringAsync());
                var root = doc.RootElement;
                var tag = (root.TryGetProperty("tag_name", out var tp) ? tp.GetString() : "") ?? current;
                var latest = tag.TrimStart('v', 'V');
                var notes = (root.TryGetProperty("body", out var bp) ? bp.GetString() : "") ?? "";
                var htmlUrl = (root.TryGetProperty("html_url", out var hp) ? hp.GetString() : "") ?? "";
                var avail = CompareVersions(latest, current) > 0;

                return new UpdateCheckResult
                {
                    Ok = true,
                    CurrentVersion = current,
                    LatestVersion = latest,
                    UpdateAvailable = avail,
                    ReleaseNotes = notes,
                    DownloadUrl = htmlUrl,
                    Message = avail ? $"Update v{latest} available!" : $"Up to date (v{current})."
                };
            }

            return new UpdateCheckResult
            {
                Ok = false,
                CurrentVersion = current,
                Message = "Enter a valid local folder, version.json URL, or GitHub owner/repo."
            };
        }
        catch (Exception ex)
        {
            return new UpdateCheckResult
            {
                Ok = false,
                CurrentVersion = current,
                Message = $"Update check failed: {ex.Message}"
            };
        }
    }

    private static UpdateCheckResult ParseManifestJson(string json, string current, string baseDir)
    {
        using var doc = JsonDocument.Parse(json);
        var root = doc.RootElement;
        var latest = (root.TryGetProperty("version", out var vp) ? vp.GetString() : current) ?? current;
        latest = latest.TrimStart('v', 'V');
        var notes = (root.TryGetProperty("notes", out var np) ? np.GetString() : "") ?? "";
        var download = (root.TryGetProperty("downloadUrl", out var dp) ? dp.GetString() : "") ?? baseDir;
        var avail = CompareVersions(latest, current) > 0;

        return new UpdateCheckResult
        {
            Ok = true,
            CurrentVersion = current,
            LatestVersion = latest,
            UpdateAvailable = avail,
            ReleaseNotes = notes,
            DownloadUrl = download,
            Message = avail ? $"Update v{latest} available!" : $"Up to date (v{current})."
        };
    }

    private static int CompareVersions(string a, string b)
    {
        if (Version.TryParse(a.Split('-')[0], out var va) && Version.TryParse(b.Split('-')[0], out var vb))
            return va.CompareTo(vb);
        return string.Compare(a, b, StringComparison.OrdinalIgnoreCase);
    }
}
