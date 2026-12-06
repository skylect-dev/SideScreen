using NAudio.CoreAudioApi;
using NAudio.Dsp;
using NAudio.Wave;
using SideScreen.Models;

namespace SideScreen.Services;

public sealed class AudioSpectrumService : IDisposable
{
    private const int FftLength = 1024;
    private const int FftLog2 = 10;
    private const int BandCount = 24;

    private readonly object _lock = new();
    private readonly float[] _ringBuffer = new float[FftLength];
    private readonly Complex[] _fftBuffer = new Complex[FftLength];
    private readonly double[] _smoothedBands = new double[BandCount];
    private readonly float[] _hannWindow = new float[FftLength];

    private IWaveIn? _capture;
    private int _ringPos;
    private int _sampleRate = 48000;
    private int _channels = 2;
    private WaveFormatEncoding _encoding = WaveFormatEncoding.IeeeFloat;
    private int _bitsPerSample = 32;

    private string _currentSourceId = "";
    private string _deviceName = "No Audio";
    private string _deviceFlow = "Output";
    private bool _isCapturing;
    private double _sensitivity = 1.2;
    private DateTime _lastAudioUtc = DateTime.MinValue;
    private bool _disposed;

    public AudioSpectrumService()
    {
        for (var i = 0; i < FftLength; i++)
        {
            _hannWindow[i] = (float)(0.5 * (1.0 - Math.Cos(2.0 * Math.PI * i / (FftLength - 1))));
        }
    }

    public IReadOnlyList<AudioDeviceInfo> GetDevices()
    {
        var list = new List<AudioDeviceInfo>();
        try
        {
            using var enumerator = new MMDeviceEnumerator();
            string? defaultOutId = null;
            string? defaultInId = null;

            try { defaultOutId = enumerator.GetDefaultAudioEndpoint(DataFlow.Render, Role.Multimedia)?.ID; } catch { /* none */ }
            try { defaultInId = enumerator.GetDefaultAudioEndpoint(DataFlow.Capture, Role.Multimedia)?.ID; } catch { /* none */ }

            foreach (var dev in enumerator.EnumerateAudioEndPoints(DataFlow.Render, DeviceState.Active))
            {
                list.Add(new AudioDeviceInfo
                {
                    Id = dev.ID,
                    Name = dev.FriendlyName,
                    Flow = "Output",
                    IsDefault = dev.ID == defaultOutId
                });
            }

            foreach (var dev in enumerator.EnumerateAudioEndPoints(DataFlow.Capture, DeviceState.Active))
            {
                list.Add(new AudioDeviceInfo
                {
                    Id = dev.ID,
                    Name = dev.FriendlyName,
                    Flow = "Input",
                    IsDefault = dev.ID == defaultInId
                });
            }
        }
        catch (Exception ex)
        {
            LogService.Error("AudioSpectrumService.GetDevices failed", ex);
        }

        return list;
    }

    public void Configure(string? sourceId, double sensitivity, bool shouldCapture)
    {
        var targetId = string.IsNullOrWhiteSpace(sourceId) ? "auto-output" : sourceId;
        lock (_lock)
        {
            _sensitivity = Math.Clamp(sensitivity, 0.3, 4.0);

            if (!shouldCapture)
            {
                StopCaptureLocked();
                return;
            }

            if (_capture is not null && targetId == _currentSourceId)
                return;

            StopCaptureLocked();
            StartCaptureLocked(targetId);
        }
    }

    public AudioTelemetry Sample()
    {
        lock (_lock)
        {
            var bands = new double[BandCount];
            var silenceAgeMs = (DateTime.UtcNow - _lastAudioUtc).TotalMilliseconds;

            if (_isCapturing && silenceAgeMs > 110)
            {
                // Decay smoothly during silence (WASAPI loopback stops firing callbacks when silent)
                for (var i = 0; i < BandCount; i++)
                {
                    _smoothedBands[i] *= 0.72;
                    if (_smoothedBands[i] < 0.01) _smoothedBands[i] = 0;
                    bands[i] = Math.Round(_smoothedBands[i], 3);
                }
            }
            else
            {
                for (var i = 0; i < BandCount; i++)
                {
                    bands[i] = Math.Round(_smoothedBands[i], 3);
                }
            }

            return new AudioTelemetry
            {
                IsCapturing = _isCapturing,
                DeviceName = _deviceName,
                Flow = _deviceFlow,
                PeakLevel = bands.Length > 0 ? Math.Round(bands.Max(), 3) : 0,
                Bands = bands
            };
        }
    }

    private void StartCaptureLocked(string sourceId)
    {
        _currentSourceId = sourceId;
        try
        {
            using var enumerator = new MMDeviceEnumerator();
            MMDevice? device = null;
            var isInput = false;

            if (sourceId == "auto-output")
            {
                device = enumerator.GetDefaultAudioEndpoint(DataFlow.Render, Role.Multimedia);
                isInput = false;
            }
            else if (sourceId == "auto-input")
            {
                device = enumerator.GetDefaultAudioEndpoint(DataFlow.Capture, Role.Multimedia);
                isInput = true;
            }
            else
            {
                try
                {
                    device = enumerator.GetDevice(sourceId);
                    isInput = device.DataFlow == DataFlow.Capture;
                }
                catch
                {
                    device = enumerator.GetDefaultAudioEndpoint(DataFlow.Render, Role.Multimedia);
                    isInput = false;
                }
            }

            if (device is null)
            {
                _deviceName = "No Audio Device";
                _isCapturing = false;
                return;
            }

            _deviceName = device.FriendlyName;
            _deviceFlow = isInput ? "Input" : "Output";

            var cap = isInput
                ? (IWaveIn)new WasapiCapture(device)
                : new WasapiLoopbackCapture(device);

            _sampleRate = cap.WaveFormat.SampleRate;
            _channels = Math.Max(1, cap.WaveFormat.Channels);
            _encoding = cap.WaveFormat.Encoding;
            _bitsPerSample = cap.WaveFormat.BitsPerSample;

            cap.DataAvailable += OnDataAvailable;
            cap.RecordingStopped += (_, args) =>
            {
                if (args.Exception is not null)
                {
                    LogService.Error("WASAPI recording stopped with error", args.Exception);
                }
            };

            cap.StartRecording();
            _capture = cap;
            _isCapturing = true;
            LogService.Info($"AudioSpectrum started on {_deviceFlow}: {_deviceName} ({_sampleRate}Hz, {_channels}ch)");
        }
        catch (Exception ex)
        {
            _isCapturing = false;
            _deviceName = "Audio Unavailable";
            LogService.Error("AudioSpectrum failed to start", ex);
        }
    }

    private void StopCaptureLocked()
    {
        _isCapturing = false;
        if (_capture is null) return;
        try
        {
            _capture.DataAvailable -= OnDataAvailable;
            _capture.StopRecording();
            _capture.Dispose();
        }
        catch { /* ignore */ }
        _capture = null;
        _currentSourceId = "";
    }

    private void OnDataAvailable(object? sender, WaveInEventArgs e)
    {
        if (e.BytesRecorded <= 0) return;

        lock (_lock)
        {
            _lastAudioUtc = DateTime.UtcNow;
            var bytesPerSample = Math.Max(2, _bitsPerSample / 8);
            var frameSize = bytesPerSample * _channels;
            var frameCount = e.BytesRecorded / frameSize;

            for (var f = 0; f < frameCount; f++)
            {
                var baseIdx = f * frameSize;
                float mono = 0f;

                if (_encoding == WaveFormatEncoding.IeeeFloat && bytesPerSample == 4)
                {
                    for (var ch = 0; ch < _channels; ch++)
                        mono += BitConverter.ToSingle(e.Buffer, baseIdx + ch * 4);
                    mono /= _channels;
                }
                else if (bytesPerSample == 2)
                {
                    for (var ch = 0; ch < _channels; ch++)
                        mono += BitConverter.ToInt16(e.Buffer, baseIdx + ch * 2) / 32768f;
                    mono /= _channels;
                }
                else if (bytesPerSample == 4)
                {
                    for (var ch = 0; ch < _channels; ch++)
                        mono += BitConverter.ToInt32(e.Buffer, baseIdx + ch * 4) / 2147483648f;
                    mono /= _channels;
                }

                _ringBuffer[_ringPos] = mono;
                _ringPos = (_ringPos + 1) % FftLength;
            }

            ComputeFftBandsLocked();
        }
    }

    private void ComputeFftBandsLocked()
    {
        for (var i = 0; i < FftLength; i++)
        {
            var idx = (_ringPos + i) % FftLength;
            _fftBuffer[i].X = _ringBuffer[idx] * _hannWindow[i];
            _fftBuffer[i].Y = 0;
        }

        FastFourierTransform.FFT(true, FftLog2, _fftBuffer);

        const double minFreq = 35.0;
        var maxFreq = Math.Min(15000.0, _sampleRate * 0.48);
        var binHz = _sampleRate / (double)FftLength;
        var halfBins = FftLength / 2;

        for (var b = 0; b < BandCount; b++)
        {
            var f0 = minFreq * Math.Pow(maxFreq / minFreq, b / (double)BandCount);
            var f1 = minFreq * Math.Pow(maxFreq / minFreq, (b + 1) / (double)BandCount);

            var binStart = Math.Clamp((int)Math.Floor(f0 / binHz), 1, halfBins - 1);
            var binEnd = Math.Clamp((int)Math.Ceiling(f1 / binHz), binStart, halfBins - 1);

            double sumSq = 0;
            var count = 0;
            for (var k = binStart; k <= binEnd; k++)
            {
                var re = _fftBuffer[k].X;
                var im = _fftBuffer[k].Y;
                var mag = Math.Sqrt(re * re + im * im);
                sumSq += mag * mag;
                count++;
            }

            var rms = count > 0 ? Math.Sqrt(sumSq / count) : 0;
            // Subtle high-frequency tilt compensation + perceptual log curve
            var tilt = 1.0 + (b / (double)BandCount) * 1.45;
            var dbScaled = Math.Log10(1.0 + rms * 140.0 * tilt * _sensitivity) / 1.85;
            var target = Math.Clamp(dbScaled, 0.0, 1.0);

            // Fast attack, smooth release
            if (target > _smoothedBands[b])
                _smoothedBands[b] = _smoothedBands[b] * 0.25 + target * 0.75;
            else
                _smoothedBands[b] = _smoothedBands[b] * 0.74 + target * 0.26;
        }
    }

    public void Dispose()
    {
        if (_disposed) return;
        _disposed = true;
        lock (_lock)
        {
            StopCaptureLocked();
        }
    }
}
