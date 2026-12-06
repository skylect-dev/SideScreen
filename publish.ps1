param(
    [switch]$SelfContained = $true,
    [string]$ReleaseNotes = "SideScreen Studio redesign, multi-page swipe & hotkeys, touch/click-through mode, media controls, and local installer/updater."
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$csprojPath = Join-Path $root "SideScreen.csproj"
$distDir = Join-Path $root "dist"
$outDir = Join-Path $distDir "SideScreen-win-x64"

[xml]$csproj = Get-Content -Path $csprojPath
$versionNode = $csproj.Project.PropertyGroup | ForEach-Object { $_.Version } | Where-Object { $_ } | Select-Object -First 1
$version = if ([string]::IsNullOrWhiteSpace($versionNode)) { "0.2.0" } else { $versionNode.Trim() }

if (!(Test-Path $distDir)) {
    New-Item -ItemType Directory -Path $distDir | Out-Null
}
if (Test-Path $outDir) {
    Remove-Item -Recurse -Force $outDir
}

$scFlag = if ($SelfContained) { "true" } else { "false" }

Write-Host "Publishing SideScreen v$version (SelfContained=$scFlag)..." -ForegroundColor Cyan
dotnet publish $csprojPath `
    -c Release `
    -r win-x64 `
    --self-contained $scFlag `
    -p:PublishSingleFile=false `
    -o $outDir

if ($LASTEXITCODE -ne 0) {
    throw "Publish failed with exit code $LASTEXITCODE"
}

$zipPath = Join-Path $distDir "SideScreen-win-x64.zip"
if (Test-Path $zipPath) {
    Remove-Item -Force $zipPath
}
Compress-Archive -Path "$outDir\*" -DestinationPath $zipPath

# Local Installer (zero dependencies: works out of the box on Windows 10/11)
$installPs1Path = Join-Path $distDir "Install-SideScreen.ps1"
$installPs1Content = @'
param(
    [string]$InstallDir = (Join-Path $env:LOCALAPPDATA "Programs\SideScreen"),
    [switch]$DesktopShortcut = $true,
    [switch]$LaunchAfterInstall = $true,
    [switch]$Silent = $false
)

$ErrorActionPreference = "Stop"
$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$sourceDir = Join-Path $scriptDir "SideScreen-win-x64"
$appVersion = "__VERSION__"

if (!(Test-Path (Join-Path $sourceDir "SideScreen.exe"))) {
    throw "Package folder not found at $sourceDir. Run publish.ps1 first."
}

Write-Host "Installing SideScreen v$appVersion to $InstallDir..." -ForegroundColor Cyan

# Stop running SideScreen instances before copying files
$running = Get-Process -Name "SideScreen" -ErrorAction SilentlyContinue
if ($running) {
    Write-Host "Stopping running SideScreen process..." -ForegroundColor Yellow
    $running | Stop-Process -Force -ErrorAction SilentlyContinue
    Start-Sleep -Milliseconds 600
}

if (!(Test-Path $InstallDir)) {
    New-Item -ItemType Directory -Path $InstallDir -Force | Out-Null
}

Copy-Item -Path "$sourceDir\*" -Destination $InstallDir -Recurse -Force

$exePath = Join-Path $InstallDir "SideScreen.exe"

# Write Uninstaller script inside InstallDir
$uninstallPs1 = Join-Path $InstallDir "Uninstall-SideScreen.ps1"
$uninstallLines = @(
    '$ErrorActionPreference = "SilentlyContinue"'
    '$targetDir = Split-Path -Parent $MyInvocation.MyCommand.Path'
    'Get-Process -Name "SideScreen" | Stop-Process -Force'
    'Start-Sleep -Milliseconds 500'
    '$startMenuDir = Join-Path $env:APPDATA "Microsoft\Windows\Start Menu\Programs\SideScreen"'
    'if (Test-Path $startMenuDir) { Remove-Item -Recurse -Force $startMenuDir }'
    '$desktopLink = Join-Path ([Environment]::GetFolderPath("Desktop")) "SideScreen.lnk"'
    'if (Test-Path $desktopLink) { Remove-Item -Force $desktopLink }'
    'Remove-Item -Path "HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\SideScreen" -Recurse -Force'
    'Remove-ItemProperty -Path "HKCU:\Software\Microsoft\Windows\CurrentVersion\Run" -Name "SideScreen" -ErrorAction SilentlyContinue'
    'Write-Host "SideScreen shortcuts and uninstall entry removed. Removing program files..." -ForegroundColor Cyan'
    'Start-Process -FilePath "powershell.exe" -ArgumentList "-NoProfile -WindowStyle Hidden -Command `"Start-Sleep -Milliseconds 800; Remove-Item -LiteralPath ''$targetDir'' -Recurse -Force`"" -WindowStyle Hidden'
)
Set-Content -Path $uninstallPs1 -Value ($uninstallLines -join [Environment]::NewLine) -Encoding UTF8

# Shortcuts
$wsh = New-Object -ComObject WScript.Shell
$startMenuDir = Join-Path $env:APPDATA "Microsoft\Windows\Start Menu\Programs\SideScreen"
if (!(Test-Path $startMenuDir)) {
    New-Item -ItemType Directory -Path $startMenuDir -Force | Out-Null
}

$startLink = $wsh.CreateShortcut((Join-Path $startMenuDir "SideScreen.lnk"))
$startLink.TargetPath = $exePath
$startLink.WorkingDirectory = $InstallDir
$startLink.IconLocation = "$exePath,0"
$startLink.Description = "SideScreen Dashboard & Studio"
$startLink.Save()

$uninstallLink = $wsh.CreateShortcut((Join-Path $startMenuDir "Uninstall SideScreen.lnk"))
$uninstallLink.TargetPath = "powershell.exe"
$uninstallLink.Arguments = "-ExecutionPolicy Bypass -File `"$uninstallPs1`""
$uninstallLink.WorkingDirectory = $InstallDir
$uninstallLink.IconLocation = "$exePath,0"
$uninstallLink.Save()

if ($DesktopShortcut) {
    $desktopLink = $wsh.CreateShortcut((Join-Path ([Environment]::GetFolderPath("Desktop")) "SideScreen.lnk"))
    $desktopLink.TargetPath = $exePath
    $desktopLink.WorkingDirectory = $InstallDir
    $desktopLink.IconLocation = "$exePath,0"
    $desktopLink.Description = "SideScreen Dashboard & Studio"
    $desktopLink.Save()
}

# Register per-user Apps & Features / Add-Remove Programs entry
$regPath = "HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\SideScreen"
if (!(Test-Path $regPath)) {
    New-Item -Path $regPath -Force | Out-Null
}
Set-ItemProperty -Path $regPath -Name "DisplayName" -Value "SideScreen"
Set-ItemProperty -Path $regPath -Name "DisplayVersion" -Value $appVersion
Set-ItemProperty -Path $regPath -Name "Publisher" -Value "SideScreen"
Set-ItemProperty -Path $regPath -Name "InstallLocation" -Value $InstallDir
Set-ItemProperty -Path $regPath -Name "DisplayIcon" -Value "$exePath,0"
Set-ItemProperty -Path $regPath -Name "UninstallString" -Value "powershell.exe -ExecutionPolicy Bypass -File `"$uninstallPs1`""
Set-ItemProperty -Path $regPath -Name "NoModify" -Value 1 -Type DWord
Set-ItemProperty -Path $regPath -Name "NoRepair" -Value 1 -Type DWord

Write-Host "SideScreen v$appVersion installed successfully!" -ForegroundColor Green

if ($LaunchAfterInstall -and -not $Silent) {
    Start-Process -FilePath $exePath -WorkingDirectory $InstallDir
}
'@
$installPs1Content = $installPs1Content.Replace("__VERSION__", $version)
Set-Content -Path $installPs1Path -Value $installPs1Content -Encoding UTF8

$installBatPath = Join-Path $distDir "Install-SideScreen.bat"
$installBatContent = @"
@echo off
title SideScreen v$version Installer
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0Install-SideScreen.ps1"
if errorlevel 1 (
    echo.
    echo Installation encountered an error.
    pause
)
"@
Set-Content -Path $installBatPath -Value $installBatContent -Encoding ASCII

# Optional Inno Setup compile if installed (Inno Setup 7 / 6)
$isccCandidates = @(
    "iscc",
    "$env:ProgramFiles\Inno Setup 7\ISCC.exe",
    "${env:ProgramFiles(x86)}\Inno Setup 7\ISCC.exe",
    "$env:LOCALAPPDATA\Programs\Inno Setup 7\ISCC.exe",
    "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe",
    "$env:ProgramFiles\Inno Setup 6\ISCC.exe",
    "$env:LOCALAPPDATA\Programs\Inno Setup 6\ISCC.exe"
)
$isccExe = $null
foreach ($cand in $isccCandidates) {
    $cmd = Get-Command $cand -ErrorAction SilentlyContinue
    if ($cmd) {
        $isccExe = $cmd.Source
        break
    }
    if (Test-Path $cand) {
        $isccExe = $cand
        break
    }
}

$installerRef = "Install-SideScreen.bat"
if ($isccExe) {
    Write-Host "Found Inno Setup compiler ($isccExe). Building Setup EXE..." -ForegroundColor Cyan
    & $isccExe "/DAppVersion=$version" (Join-Path $root "installer\SideScreen.iss")
    if ($LASTEXITCODE -eq 0) {
        $installerRef = "SideScreen-Setup-$version.exe"
    }
}

# Local / HTTP Update Manifest
$manifestPath = Join-Path $distDir "version.json"
$manifestObj = [ordered]@{
    version     = $version
    notes       = $ReleaseNotes
    downloadUrl = $installerRef
    zipUrl      = "SideScreen-win-x64.zip"
    publishedAt = (Get-Date).ToString("o")
}
$manifestObj | ConvertTo-Json -Depth 4 | Set-Content -Path $manifestPath -Encoding UTF8

Write-Host ""
Write-Host "Release package created:" -ForegroundColor Green
Write-Host "  Portable folder : $outDir"
Write-Host "  Zip archive     : $zipPath"
Write-Host "  Local installer : $installBatPath"
if ($isccExe) {
    Write-Host "  Inno Setup EXE  : $(Join-Path $distDir $installerRef)"
}
Write-Host "  Update manifest : $manifestPath"
