<#
.SYNOPSIS
    Ghanem Furniture - Native 9:16 Mobile Hero Frames Generator (from videos/hero-kitchen-vertical.mp4)
.DESCRIPTION
    Extracts evenly spaced vertical 9:16 WebP frames directly from videos/hero-kitchen-vertical.mp4 WITHOUT crop:
    - Target resolution: 720x1280
    - Format: WebP quality 80
    - No minterpolate (direct even frame sampling at fps=12 from 24fps source -> ~94 frames)
    - Target total size: <= 5 MB
    - Generates matching 720x1280 mobile poster from Frame 1
    - Updates hero-frames.json automatically
#>

param (
    [string]$InputVideo = "videos/hero-kitchen-vertical.mp4",
    [string]$OutputDir = "images/hero-frames-mobile",
    [int]$Width = 720,
    [int]$Height = 1280,
    [int]$Quality = 80,
    [int]$Fps = 12
)

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host " Ghanem Furniture - Native Vertical Mobile Frames" -ForegroundColor Cyan
Write-Host " Source: $InputVideo | Target: ${Width}x${Height} WebP q=$Quality (fps=$Fps)" -ForegroundColor Cyan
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

# Direct scale without crop and without minterpolate
$filter = "fps=${Fps},scale=${Width}:${Height}:flags=lanczos"

Write-Host "`n[1/2] Generating native vertical frames in '$OutputDir'..." -ForegroundColor Yellow
& $ffmpegCmd -y -i $InputVideo -an -vf $filter -c:v libwebp -quality $Quality -vframes 120 "$OutputDir/frame-%03d.webp"

if ($LASTEXITCODE -ne 0) {
    Write-Error "ffmpeg failed while generating mobile frames."
    exit 1
}

Write-Host "`n[2/2] Generating matching 720x1280 poster (images/hero-poster-mobile.webp) from Frame 1..." -ForegroundColor Yellow
Copy-Item "$OutputDir/frame-001.webp" "images/hero-poster-mobile.webp" -Force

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
Write-Host " Native 9:16 Mobile Frames Generated Successfully!" -ForegroundColor Green
Write-Host " Count: $($files.Count) frames (${Width}x${Height})" -ForegroundColor Green
Write-Host " Total Weight: $totalMB MB (Target <= 5 MB)" -ForegroundColor Green
Write-Host " Mobile Poster: $posterKB KB (exact copy of Frame 1)" -ForegroundColor Green
Write-Host "==========================================================" -ForegroundColor Green
