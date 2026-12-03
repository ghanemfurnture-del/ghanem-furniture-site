<#
.SYNOPSIS
    Ghanem Furniture - Vertical 9:16 Mobile Hero Frames Generator (90-120 Smooth Frames)
.DESCRIPTION
    Generates a high-fluidity vertical 9:16 WebP sequence for mobile (<=768px) from scripts/source/kitchen.mp4:
    - Crops center 9:16 slice: crop=ih*9/16:ih:(iw-ih*9/16)/2:0
    - Scales to 540x960 (or custom -Width) with Lanczos filter
    - Samples up to 120 frames (12fps from 24fps source, or optional -UseMinterpolate for MCI motion interpolation)
    - Keeps WebP quality ~70 so total weight stays <= 2.5-3MB
    - Updates hero-frames.json mobile section automatically
#>

param (
    [string]$InputVideo = "scripts/source/kitchen.mp4",
    [string]$OutputDir = "images/hero-frames-mobile",
    [int]$Width = 480,
    [int]$Quality = 70,
    [int]$TargetFrames = 90,
    [switch]$UseMinterpolate
)

$Height = [math]::Round(($Width * 16 / 9) / 2) * 2
$Fps = [math]::Round($TargetFrames / 10, 2)

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host " Ghanem Furniture - Mobile 9:16 Smooth Frames Generator" -ForegroundColor Cyan
Write-Host " Target: $TargetFrames frames | ${Width}x${Height} WebP (q=$Quality, fps=$Fps)" -ForegroundColor Cyan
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

$filter = if ($UseMinterpolate) {
    "minterpolate=fps=${Fps}:mi_mode=mci:mc_mode=aobmc:vsbmc=1,crop=ih*9/16:ih:(iw-ih*9/16)/2:0,scale=${Width}:${Height}:flags=lanczos"
} else {
    "fps=${Fps},crop=ih*9/16:ih:(iw-ih*9/16)/2:0,scale=${Width}:${Height}:flags=lanczos"
}

Write-Host "`n[1/2] Generating $TargetFrames vertical 9:16 mobile frames in '$OutputDir'..." -ForegroundColor Yellow
& $ffmpegCmd -y -i $InputVideo -an -vf $filter -c:v libwebp -quality $Quality -vframes $TargetFrames "$OutputDir/frame-%03d.webp"

if ($LASTEXITCODE -ne 0) {
    Write-Error "ffmpeg failed while generating mobile frames."
    exit 1
}

Write-Host "`n[2/2] Generating mobile 9:16 poster (images/hero-poster-mobile.webp)..." -ForegroundColor Yellow
$posterFilter = "crop=ih*9/16:ih:(iw-ih*9/16)/2:0,scale=${Width}:${Height}:flags=lanczos"
& $ffmpegCmd -y -i $InputVideo -an -vf $posterFilter -vframes 1 -c:v libwebp -quality 76 "images/hero-poster-mobile.webp"

$files = Get-ChildItem "$OutputDir/*.webp"
$totalBytes = ($files | Measure-Object -Property Length -Sum).Sum
$totalMB = [math]::Round($totalBytes / 1MB, 2)
$posterKB = [math]::Round((Get-Item "images/hero-poster-mobile.webp").Length / 1KB, 2)

# Update hero-frames.json if present
if (Test-Path "hero-frames.json") {
    $json = Get-Content "hero-frames.json" -Raw | ConvertFrom-Json
    $json.mobile.count = $files.Count
    $json.mobile.path = "$OutputDir/frame-{index}.webp"
    $json.mobile.width = $Width
    $json.mobile.height = $Height
    $json | ConvertTo-Json -Depth 4 | Set-Content -Path "hero-frames.json" -Encoding UTF8
}

Write-Host "`n==========================================================" -ForegroundColor Green
Write-Host " Mobile 9:16 Smooth Frames Generated Successfully!" -ForegroundColor Green
Write-Host " Count: $($files.Count) frames (${Width}x${Height})" -ForegroundColor Green
Write-Host " Total Weight: $totalMB MB (Target <= 3 MB)" -ForegroundColor Green
Write-Host " Mobile Poster: $posterKB KB (images/hero-poster-mobile.webp)" -ForegroundColor Green
Write-Host "==========================================================" -ForegroundColor Green
