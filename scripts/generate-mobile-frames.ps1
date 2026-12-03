<#
.SYNOPSIS
    Ghanem Furniture - Vertical 9:16 Mobile Hero Frames Generator
.DESCRIPTION
    Generates a lightweight vertical 9:16 WebP frame sequence for mobile (<=768px) from scripts/source/kitchen.mp4:
    - Crops center 9:16 slice: crop=ih*9/16:ih:(iw-ih*9/16)/2:0
    - Scales to 540x960 (or optional 720x1280) with Lanczos filter
    - Samples 60 frames (fps=6 across 10s video) at WebP quality 70 into images/hero-frames-mobile/
    - Also generates images/hero-poster-mobile.webp (frame 1) for instant LCP
.PARAMETER InputVideo
    Source MP4 video path. Default: scripts/source/kitchen.mp4
.PARAMETER OutputDir
    Output directory. Default: images/hero-frames-mobile
.PARAMETER Width
    Output frame width (540 or 720). Default: 540 (540x960)
.PARAMETER Quality
    WebP quality (0-100). Default: 70
.PARAMETER Fps
    Frames per second (6 = 60 frames for 10s video, 5 = 50 frames). Default: 6
#>

param (
    [string]$InputVideo = "scripts/source/kitchen.mp4",
    [string]$OutputDir = "images/hero-frames-mobile",
    [int]$Width = 540,
    [int]$Quality = 70,
    [int]$Fps = 6
)

$Height = [math]::Round($Width * 16 / 9)

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host " Ghanem Furniture - Mobile 9:16 Hero Frames Generator" -ForegroundColor Cyan
Write-Host " Target: ${Width}x${Height} WebP (q=$Quality, fps=$Fps)" -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Cyan

# Resolve ffmpeg binary
$ffmpegCmd = $null
if (Get-Command ffmpeg -ErrorAction SilentlyContinue) {
    $ffmpegCmd = "ffmpeg"
} elseif (Test-Path "node_modules/ffmpeg-static/ffmpeg.exe") {
    $ffmpegCmd = (Resolve-Path "node_modules/ffmpeg-static/ffmpeg.exe").Path
}

if (-not $ffmpegCmd) {
    Write-Error "ffmpeg not found in PATH or node_modules/ffmpeg-static/ffmpeg.exe"
    exit 1
}

if (-not (Test-Path $InputVideo)) {
    Write-Error "Input video not found: $InputVideo"
    exit 1
}

New-Item -ItemType Directory -Force -Path $OutputDir | Out-Null
Remove-Item "$OutputDir/*.webp" -Force -ErrorAction SilentlyContinue

$filter = "fps=$Fps,crop=ih*9/16:ih:(iw-ih*9/16)/2:0,scale=${Width}:${Height}:flags=lanczos"

Write-Host "`n[1/2] Generating vertical 9:16 mobile frames in '$OutputDir'..." -ForegroundColor Yellow
& $ffmpegCmd -y -i $InputVideo -an -vf $filter -c:v libwebp -quality $Quality -vframes 60 "$OutputDir/frame-%03d.webp"

if ($LASTEXITCODE -ne 0) {
    Write-Error "ffmpeg failed while generating mobile frames."
    exit 1
}

Write-Host "`n[2/2] Generating mobile 9:16 poster (images/hero-poster-mobile.webp)..." -ForegroundColor Yellow
$posterFilter = "crop=ih*9/16:ih:(iw-ih*9/16)/2:0,scale=${Width}:${Height}:flags=lanczos"
& $ffmpegCmd -y -i $InputVideo -an -vf $posterFilter -vframes 1 -c:v libwebp -quality 78 "images/hero-poster-mobile.webp"

$files = Get-ChildItem "$OutputDir/*.webp"
$totalBytes = ($files | Measure-Object -Property Length -Sum).Sum
$totalMB = [math]::Round($totalBytes / 1MB, 2)
$posterKB = [math]::Round((Get-Item "images/hero-poster-mobile.webp").Length / 1KB, 2)

Write-Host "`n==========================================================" -ForegroundColor Green
Write-Host " Mobile 9:16 Frames Generated Successfully!" -ForegroundColor Green
Write-Host " Count: $($files.Count) frames (${Width}x${Height})" -ForegroundColor Green
Write-Host " Total Weight: $totalMB MB (Target: < 3 MB)" -ForegroundColor Green
Write-Host " Mobile Poster: $posterKB KB (images/hero-poster-mobile.webp)" -ForegroundColor Green
Write-Host "==========================================================" -ForegroundColor Green
