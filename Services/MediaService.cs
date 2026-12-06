using System.IO;
using Windows.Media.Control;
using SideScreen.Models;

namespace SideScreen.Services;

public sealed class MediaService
{
    private GlobalSystemMediaTransportControlsSessionManager? _manager;
    private string? _lastThumbnailKey;
    private string? _cachedThumbnailBase64;

    public async Task<MediaTelemetry> GetCurrentMediaAsync()
    {
        var result = new MediaTelemetry();
        try
        {
            _manager ??= await GlobalSystemMediaTransportControlsSessionManager.RequestAsync();
            var session = _manager?.GetCurrentSession();
            if (session is null) return result;

            var props = await session.TryGetMediaPropertiesAsync();
            var playback = session.GetPlaybackInfo();
            var timeline = session.GetTimelineProperties();

            if (props is null) return result;

            var title = props.Title?.Trim() ?? "";
            var artist = props.Artist?.Trim() ?? "";
            if (string.IsNullOrEmpty(title) && string.IsNullOrEmpty(artist))
                return result;

            result.IsActive = true;
            result.IsPlaying = playback?.PlaybackStatus == GlobalSystemMediaTransportControlsSessionPlaybackStatus.Playing;
            result.Title = title;
            result.Artist = artist;
            result.Album = props.AlbumTitle?.Trim() ?? "";
            result.AppName = CleanAppId(session.SourceAppUserModelId);

            if (timeline is not null)
            {
                result.DurationSec = Math.Max(0, timeline.EndTime.TotalSeconds);
                var pos = timeline.Position.TotalSeconds;
                if (result.IsPlaying && timeline.LastUpdatedTime > DateTimeOffset.MinValue)
                {
                    var elapsed = (DateTimeOffset.UtcNow - timeline.LastUpdatedTime).TotalSeconds;
                    if (elapsed is > 0 and < 300)
                        pos += elapsed;
                }
                result.PositionSec = Math.Clamp(pos, 0, result.DurationSec > 0 ? result.DurationSec : pos);
            }

            var key = $"{result.Title}|{result.Artist}|{result.Album}";
            if (key == _lastThumbnailKey && _cachedThumbnailBase64 is not null)
            {
                result.ThumbnailBase64 = _cachedThumbnailBase64;
            }
            else if (props.Thumbnail is not null)
            {
                try
                {
                    using var stream = await props.Thumbnail.OpenReadAsync();
                    using var netStream = stream.AsStreamForRead();
                    using var ms = new MemoryStream();
                    await netStream.CopyToAsync(ms);
                    if (ms.Length > 0)
                    {
                        var mime = string.IsNullOrWhiteSpace(stream.ContentType) ? "image/png" : stream.ContentType;
                        _cachedThumbnailBase64 = $"data:{mime};base64,{Convert.ToBase64String(ms.ToArray())}";
                        _lastThumbnailKey = key;
                        result.ThumbnailBase64 = _cachedThumbnailBase64;
                    }
                }
                catch
                {
                    _cachedThumbnailBase64 = null;
                    _lastThumbnailKey = key;
                }
            }
            else
            {
                _cachedThumbnailBase64 = null;
                _lastThumbnailKey = key;
            }
        }
        catch
        {
            // Graceful fallback when media service is unavailable
        }

        return result;
    }

    public async Task ControlAsync(string action)
    {
        try
        {
            _manager ??= await GlobalSystemMediaTransportControlsSessionManager.RequestAsync();
            var session = _manager?.GetCurrentSession();
            if (session is null) return;

            switch (action)
            {
                case "playPause":
                    await session.TryTogglePlayPauseAsync();
                    break;
                case "next":
                    await session.TrySkipNextAsync();
                    break;
                case "previous":
                    await session.TrySkipPreviousAsync();
                    break;
            }
        }
        catch { /* ignore media control failures */ }
    }

    private static string CleanAppId(string? appId)
    {
        if (string.IsNullOrWhiteSpace(appId)) return "";
        if (appId.Contains("Spotify", StringComparison.OrdinalIgnoreCase)) return "Spotify";
        if (appId.Contains("Chrome", StringComparison.OrdinalIgnoreCase)) return "Chrome";
        if (appId.Contains("msedge", StringComparison.OrdinalIgnoreCase)) return "Edge";
        if (appId.Contains("AppleMusic", StringComparison.OrdinalIgnoreCase)) return "Apple Music";
        if (appId.Contains("Tidal", StringComparison.OrdinalIgnoreCase)) return "TIDAL";
        if (appId.Contains("vlc", StringComparison.OrdinalIgnoreCase)) return "VLC";
        if (appId.Contains("firefox", StringComparison.OrdinalIgnoreCase)) return "Firefox";

        var baseName = Path.GetFileNameWithoutExtension(appId.Split('!')[0]);
        return baseName;
    }
}
