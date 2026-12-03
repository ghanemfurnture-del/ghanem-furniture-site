<#
.SYNOPSIS
    Ghanem Furniture - Script to generate optimized WebP frame sequences for Hero Scroll Motion (Desktop & Mobile).
.DESCRIPTION
    Converts an MP4 source video into:
    1. Desktop frames (120 frames, 1280x720, WebP quality 70, target <= 6MB).
    2. Mobile vertical 9:16 frames (120 frames by default at 12fps from 24fps source, 540x960, WebP quality 70, target <= 3MB).
       Supports optional -UseMinterpolate (minterpolate=mi_mode=mci) if source video is low FPS.
    3. Automatically updates hero-frames.json at repository root with count, path, width, height.
#>

param (
    [string]$InputVideo = "scripts/source/kitchen.mp4",
    [string]$DesktopOutputDir = "images/hero-frames/desktop",
    [string]$MobileOutputDir = "images/hero-frames-mobile",
    [int]$DesktopFrames = 120,
    [int]$MobileFrames = 120,
    [int]$Quality = 70,
    [switch]$UseMinterpolate
)

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host " Ghanem Furniture - Cinema Hero Frames Generator" -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Cyan

# 1. Resolve ffmpeg binary
$ffmpegCmd = $null
if (Get-Command ffmpeg -ErrorAction SilentlyContinue) {
    $ffmpegCmd = "ffmpeg"
} elseif (Test-Path "node_modules/ffmpeg-static/ffmpeg.exe") {
    $ffmpegCmd = (Resolve-Path "node_modules/ffmpeg-static/ffmpeg.exe").Path
}

if (-not $ffmpegCmd) {
    Write-Error "Error: ffmpeg could not be found. Ensure ffmpeg is in PATH or install ffmpeg-static."
    exit 1
}

if (-not (Test-Path $InputVideo)) {
    Write-Error "Error: Input video not found at '$InputVideo'."
    exit 1
}

New-Item -ItemType Directory -Force -Path $DesktopOutputDir, $MobileOutputDir | Out-Null
Remove-Item "$DesktopOutputDir/*.webp" -Force -ErrorAction SilentlyContinue

$desktopFps = [math]::Max(1, [math]::Round($DesktopFrames / 10))
$desktopFilter = if ($UseMinterpolate) {
    "minterpolate=fps=${desktopFps}:mi_mode=mci:mc_mode=aobmc:vsbmc=1,scale=1280:720:flags=lanczos"
} else {
    "fps=${desktopFps},scale=1280:720:flags=lanczos"
}

Write-Host "`n[1/3] Generating Desktop Frames ($DesktopFrames frames, 1280x720 WebP q=$Quality)..." -ForegroundColor Yellow
& $ffmpegCmd -y -i $InputVideo -an -vf $desktopFilter -c:v libwebp -quality $Quality -vframes $DesktopFrames "$DesktopOutputDir/frame-%03d.webp"

Write-Host "`n[2/3] Generating Mobile 9:16 Frames ($MobileFrames frames)..." -ForegroundColor Yellow
$mobileArgs = @("-ExecutionPolicy", "Bypass", "-File", "scripts/generate-mobile-frames.ps1", "-InputVideo", $InputVideo, "-OutputDir", $MobileOutputDir, "-TargetFrames", $MobileFrames, "-Quality", $Quality)
if ($UseMinterpolate) { $mobileArgs += "-UseMinterpolate" }
& powershell @mobileArgs

Write-Host "`n[3/3] Generating Desktop Poster Fallback..." -ForegroundColor Yellow
& $ffmpegCmd -y -i $InputVideo -an -vframes 1 -c:v libwebp -quality 82 "images/hero-poster.webp"

$dFiles = Get-ChildItem "$DesktopOutputDir/*.webp"
$mFiles = Get-ChildItem "$MobileOutputDir/*.webp"
$dSize = [math]::Round((($dFiles | Measure-Object -Property Length -Sum).Sum / 1MB), 2)
$mSize = [math]::Round((($mFiles | Measure-Object -Property Length -Sum).Sum / 1MB), 2)

# Write hero-frames.json manifest
$manifest = [ordered]@{
    desktop = [ordered]@{
        count  = $dFiles.Count
        path   = "$DesktopOutputDir/frame-{index}.webp"
        width  = 1280
        height = 720
        pad    = 3
    }
    mobile = [ordered]@{
        count  = $mFiles.Count
        path   = "$MobileOutputDir/frame-{index}.webp"
        width  = 540
        height = 960
        pad    = 3
    }
    poster = [ordered]@{
        desktop = "images/hero-poster.webp"
        mobile  = "images/hero-poster-mobile.webp"
    }
}
$manifest | ConvertTo-Json -Depth 4 | Set-Content -Path "hero-frames.json" -Encoding UTF8

Write-Host "`n==========================================================" -ForegroundColor Green
Write-Host " Cinema Frames & hero-frames.json Updated!" -ForegroundColor Green
Write-Host " Desktop: $($dFiles.Count) frames | Total Size: $dSize MB (Target <= 6 MB)" -ForegroundColor Green
Write-Host " Mobile:  $($mFiles.Count) frames | Total Size: $mSize MB (Target <= 3 MB)" -ForegroundColor Green
Write-Host "==========================================================" -ForegroundColor Green
