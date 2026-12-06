# SideScreen

A modern, lightweight, release-ready Windows telemetry and widget dashboard built for secondary PC case displays of any shape or resolution (portrait strips, ultrawide case bars, 5"–10" HDMI screens, or full secondary monitors).

## Features

- **Visual Monitor Setup & Screen Identifier**: Scaled multi-monitor map, per-monitor DPI awareness, one-click **Identify Screens** overlay, non-focus-stealing (`WS_EX_NOACTIVATE`) borderless display window, and optional cursor hiding.
- **Zero-Config Hardware Telemetry**: Built-in `LibreHardwareMonitorLib` + Windows PDH/Win32 telemetry for CPU, GPU, VRAM, RAM, Cooling Fans, Storage drives, Network speeds, and all raw motherboard/sensor channels.
- **Media, Clock & Weather Widgets**: Native Windows Media Session **Now Playing** (Spotify, Chrome, Edge, Apple Music, etc. with blurred album-art backdrop), live clock, and Open-Meteo weather.
- **Adaptive Grid & Drag-and-Drop Editor**: Live WYSIWYG Studio preview matched to your selected monitor's exact aspect ratio. Drag widgets to move, drag the corner handle to resize, or customize variants (`Ring`, `Sparkline`, `Bar`, `Compact`).
- **Animated Backdrops**: GPU-friendly `Aurora`, `Cyber Grid`, `Starfield`, `Gradient`, `Solid`, or custom `MP4 / WebM / GIF / PNG / JPG` media backgrounds.
- **Portable Profiles & Tray Integration**: Built-in presets (`Obsidian Glass`, `Hyperbar Telemetry`, `Neon Horizon`, `Minimalist Mono`, `Starfield Pulse`), `.sidescreen.json` import/export, system tray controls, and optional Windows auto-start.

## Development

Requires **.NET 10 SDK** on Windows 10/11 (with Microsoft Edge WebView2 Runtime).

```powershell
dotnet run --project SideScreen.csproj
```

## Release Packaging

```powershell
.\publish.ps1
```

Creates a self-contained `win-x64` build in `dist\SideScreen-win-x64` and `dist\SideScreen-win-x64.zip`.
