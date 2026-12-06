using System.IO;
using Microsoft.Web.WebView2.Core;

namespace SideScreen.Services;

public static class MediaRequestHandler
{
    public static void Attach(CoreWebView2 core, string mediaDir)
    {
        core.AddWebResourceRequestedFilter("https://sidescreen-media.local/*", CoreWebView2WebResourceContext.All);
        core.WebResourceRequested += (_, args) =>
        {
            try
            {
                var uri = new Uri(args.Request.Uri);
                var fileName = Uri.UnescapeDataString(uri.AbsolutePath.TrimStart('/'));
                if (string.IsNullOrWhiteSpace(fileName) || fileName.Contains("..") || fileName.Contains('/') || fileName.Contains('\\'))
                    return;

                var fullPath = Path.Combine(mediaDir, fileName);
                if (!File.Exists(fullPath))
                {
                    args.Response = core.Environment.CreateWebResourceResponse(null, 404, "Not Found", "Access-Control-Allow-Origin: *");
                    return;
                }

                var mime = GetMimeType(Path.GetExtension(fullPath));
                var fileLen = new FileInfo(fullPath).Length;
                var rangeHeader = args.Request.Headers.Contains("Range")
                    ? args.Request.Headers.GetHeader("Range")
                    : null;

                if (!string.IsNullOrWhiteSpace(rangeHeader) && TryParseRange(rangeHeader, fileLen, out var start, out var end))
                {
                    var len = end - start + 1;
                    var buffer = new byte[len];
                    using (var fs = new FileStream(fullPath, FileMode.Open, FileAccess.Read, FileShare.ReadWrite))
                    {
                        fs.Seek(start, SeekOrigin.Begin);
                        var read = 0;
                        while (read < len)
                        {
                            var n = fs.Read(buffer, read, (int)(len - read));
                            if (n <= 0) break;
                            read += n;
                        }
                    }

                    var ms = new MemoryStream(buffer, 0, buffer.Length, writable: false);
                    var headers =
                        $"Content-Type: {mime}\r\n" +
                        "Accept-Ranges: bytes\r\n" +
                        "Access-Control-Allow-Origin: *\r\n" +
                        $"Content-Range: bytes {start}-{end}/{fileLen}\r\n" +
                        $"Content-Length: {len}";
                    args.Response = core.Environment.CreateWebResourceResponse(ms, 206, "Partial Content", headers);
                }
                else
                {
                    var fs = new FileStream(fullPath, FileMode.Open, FileAccess.Read, FileShare.ReadWrite);
                    var headers =
                        $"Content-Type: {mime}\r\n" +
                        "Accept-Ranges: bytes\r\n" +
                        "Access-Control-Allow-Origin: *\r\n" +
                        $"Content-Length: {fileLen}";
                    args.Response = core.Environment.CreateWebResourceResponse(fs, 200, "OK", headers);
                }
            }
            catch (Exception ex)
            {
                LogService.Error("MediaRequestHandler error", ex);
            }
        };
    }

    private static bool TryParseRange(string header, long totalLen, out long start, out long end)
    {
        start = 0;
        end = Math.Max(0, totalLen - 1);
        if (!header.StartsWith("bytes=", StringComparison.OrdinalIgnoreCase) || totalLen <= 0)
            return false;

        var parts = header["bytes=".Length..].Split('-', 2);
        if (parts.Length != 2) return false;

        if (!long.TryParse(parts[0], out start))
            start = 0;

        if (long.TryParse(parts[1], out var parsedEnd))
            end = Math.Min(totalLen - 1, parsedEnd);
        else
            end = Math.Min(totalLen - 1, start + 2 * 1024 * 1024 - 1); // 2MB chunk

        if (start < 0 || start > end || start >= totalLen)
            return false;

        return true;
    }

    private static string GetMimeType(string ext) => ext.ToLowerInvariant() switch
    {
        ".mp4" => "video/mp4",
        ".webm" => "video/webm",
        ".gif" => "image/gif",
        ".webp" => "image/webp",
        ".png" => "image/png",
        ".jpg" or ".jpeg" => "image/jpeg",
        _ => "application/octet-stream"
    };
}
