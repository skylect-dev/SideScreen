using System.Net.Http;
using System.Text.Json;
using SideScreen.Models;

namespace SideScreen.Services;

public sealed class WeatherService
{
    private static readonly HttpClient Http = new() { Timeout = TimeSpan.FromSeconds(8) };

    private WeatherTelemetry _cached = new();
    private DateTime _lastFetchUtc = DateTime.MinValue;
    private string _lastCityKey = "";
    private bool _fetching;

    public WeatherTelemetry GetCachedOrRefresh(string city, double? lat, double? lon)
    {
        var cityKey = $"{city}|{lat}|{lon}";
        var stale = DateTime.UtcNow - _lastFetchUtc > TimeSpan.FromMinutes(15) || cityKey != _lastCityKey;

        if (stale && !_fetching)
        {
            _fetching = true;
            _lastCityKey = cityKey;
            _ = RefreshAsync(city, lat, lon);
        }

        return _cached;
    }

    public async Task<(bool Ok, string City, double Lat, double Lon)> ResolveCityAsync(string query)
    {
        try
        {
            var url = $"https://geocoding-api.open-meteo.com/v1/search?name={Uri.EscapeDataString(query)}&count=1&language=en&format=json";
            using var resp = await Http.GetAsync(url);
            if (!resp.IsSuccessStatusCode) return (false, query, 0, 0);

            using var doc = JsonDocument.Parse(await resp.Content.ReadAsStringAsync());
            if (!doc.RootElement.TryGetProperty("results", out var results) || results.GetArrayLength() == 0)
                return (false, query, 0, 0);

            var first = results[0];
            var name = first.GetProperty("name").GetString() ?? query;
            var admin = first.TryGetProperty("admin1", out var a) ? a.GetString() : null;
            var resolvedLat = first.GetProperty("latitude").GetDouble();
            var resolvedLon = first.GetProperty("longitude").GetDouble();
            var display = string.IsNullOrWhiteSpace(admin) ? name : $"{name}, {admin}";

            _lastFetchUtc = DateTime.MinValue; // Force immediate refresh
            return (true, display, resolvedLat, resolvedLon);
        }
        catch
        {
            return (false, query, 0, 0);
        }
    }

    private async Task RefreshAsync(string city, double? lat, double? lon)
    {
        try
        {
            var targetLat = lat;
            var targetLon = lon;
            var resolvedCity = city;

            if (targetLat is null || targetLon is null || string.Equals(city, "Auto", StringComparison.OrdinalIgnoreCase))
            {
                try
                {
                    using var geoResp = await Http.GetAsync("https://get.geojs.io/v1/ip/geo.json");
                    if (geoResp.IsSuccessStatusCode)
                    {
                        using var geoDoc = JsonDocument.Parse(await geoResp.Content.ReadAsStringAsync());
                        if (geoDoc.RootElement.TryGetProperty("latitude", out var latProp) &&
                            geoDoc.RootElement.TryGetProperty("longitude", out var lonProp) &&
                            double.TryParse(latProp.GetString(), System.Globalization.CultureInfo.InvariantCulture, out var parsedLat) &&
                            double.TryParse(lonProp.GetString(), System.Globalization.CultureInfo.InvariantCulture, out var parsedLon))
                        {
                            targetLat = parsedLat;
                            targetLon = parsedLon;
                            resolvedCity = geoDoc.RootElement.TryGetProperty("city", out var c)
                                ? c.GetString() ?? "Local"
                                : "Local";
                        }
                    }
                }
                catch { /* ignore */ }
            }

            if (targetLat is null || targetLon is null)
                return;

            var url = string.Format(
                System.Globalization.CultureInfo.InvariantCulture,
                "https://api.open-meteo.com/v1/forecast?latitude={0}&longitude={1}&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,weather_code,wind_speed_10m,wind_direction_10m&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,uv_index_max,sunrise,sunset&timezone=auto&forecast_days=4",
                targetLat.Value,
                targetLon.Value);

            using var resp = await Http.GetAsync(url);
            if (!resp.IsSuccessStatusCode) return;

            using var doc = JsonDocument.Parse(await resp.Content.ReadAsStringAsync());
            var current = doc.RootElement.GetProperty("current");
            var daily = doc.RootElement.GetProperty("daily");

            var code = current.GetProperty("weather_code").GetInt32();
            var tempC = Math.Round(current.GetProperty("temperature_2m").GetDouble(), 1);
            var feelsC = current.TryGetProperty("apparent_temperature", out var ap) ? Math.Round(ap.GetDouble(), 1) : tempC;
            var isDay = !current.TryGetProperty("is_day", out var idp) || idp.GetInt32() == 1;
            var windKmh = current.TryGetProperty("wind_speed_10m", out var wsp) ? Math.Round(wsp.GetDouble(), 1) : 0;
            var windDeg = current.TryGetProperty("wind_direction_10m", out var wdp) ? wdp.GetInt32() : 0;

            var precip0 = daily.TryGetProperty("precipitation_probability_max", out var pp) && pp.GetArrayLength() > 0 && pp[0].ValueKind == JsonValueKind.Number
                ? pp[0].GetInt32() : 0;
            var uv0 = daily.TryGetProperty("uv_index_max", out var uvp) && uvp.GetArrayLength() > 0 && uvp[0].ValueKind == JsonValueKind.Number
                ? Math.Round(uvp[0].GetDouble(), 1) : 0;

            static string ExtractTime(JsonElement el, string prop)
            {
                if (!el.TryGetProperty(prop, out var arr) || arr.GetArrayLength() == 0) return "";
                var raw = arr[0].GetString() ?? "";
                var tIdx = raw.IndexOf('T');
                return tIdx >= 0 && raw.Length >= tIdx + 6 ? raw.Substring(tIdx + 1, 5) : "";
            }

            var forecast = new List<WeatherDayForecast>();
            if (daily.TryGetProperty("time", out var times) &&
                daily.TryGetProperty("temperature_2m_max", out var highs) &&
                daily.TryGetProperty("temperature_2m_min", out var lows))
            {
                var codesArr = daily.TryGetProperty("weather_code", out var wc) ? wc : default;
                var count = Math.Min(4, times.GetArrayLength());
                for (int i = 0; i < count; i++)
                {
                    var dateStr = times[i].GetString() ?? "";
                    var dayLabel = i == 0 ? "Today" : (DateTime.TryParse(dateStr, out var dt) ? dt.ToString("ddd") : dateStr);
                    var dayCode = codesArr.ValueKind == JsonValueKind.Array && i < codesArr.GetArrayLength() ? codesArr[i].GetInt32() : code;
                    var dayPrecip = daily.TryGetProperty("precipitation_probability_max", out var pArr) && i < pArr.GetArrayLength() && pArr[i].ValueKind == JsonValueKind.Number
                        ? pArr[i].GetInt32() : 0;

                    forecast.Add(new WeatherDayForecast
                    {
                        Day = dayLabel,
                        WeatherCode = dayCode,
                        Condition = DescribeWeatherCode(dayCode),
                        HighC = Math.Round(highs[i].GetDouble(), 1),
                        LowC = Math.Round(lows[i].GetDouble(), 1),
                        PrecipChance = dayPrecip
                    });
                }
            }

            _cached = new WeatherTelemetry
            {
                IsLoaded = true,
                City = string.IsNullOrWhiteSpace(resolvedCity) ? "Local" : resolvedCity,
                TempC = tempC,
                FeelsLikeC = feelsC,
                Humidity = current.GetProperty("relative_humidity_2m").GetInt32(),
                WindSpeedKmh = windKmh,
                WindDirectionDeg = windDeg,
                PrecipChance = precip0,
                UvIndex = uv0,
                IsDay = isDay,
                Sunrise = ExtractTime(daily, "sunrise"),
                Sunset = ExtractTime(daily, "sunset"),
                WeatherCode = code,
                Condition = DescribeWeatherCode(code),
                HighC = Math.Round(daily.GetProperty("temperature_2m_max")[0].GetDouble(), 1),
                LowC = Math.Round(daily.GetProperty("temperature_2m_min")[0].GetDouble(), 1),
                Forecast = forecast
            };
            _lastFetchUtc = DateTime.UtcNow;
        }
        catch
        {
            // Keep last cached weather on transient failure
        }
        finally
        {
            _fetching = false;
        }
    }

    private static string DescribeWeatherCode(int code) => code switch
    {
        0 => "Clear",
        1 => "Mostly Clear",
        2 => "Partly Cloudy",
        3 => "Overcast",
        45 or 48 => "Fog",
        51 or 53 or 55 => "Drizzle",
        61 or 63 or 65 => "Rain",
        71 or 73 or 75 or 77 => "Snow",
        80 or 81 or 82 => "Showers",
        95 or 96 or 99 => "Thunderstorm",
        _ => "Cloudy"
    };
}
