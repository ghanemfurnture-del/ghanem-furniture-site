# =========================================================================
# Ghanem Furniture - Desktop Vertical 9:16 Hero Frames Generator
# Uses videos/hero-kitchen-vertical.mp4 -> 1080x1920 WebP (target <= 6 MB)
# Generates images/hero-poster-desktop.webp from Frame 1 and updates hero-frames.json
# =========================================================================

param(
    [string]$InputVideo = "videos/hero-kitchen-vertical.mp4",
    [string]$OutputDir = "images/hero-frames/desktop-vertical",
    [string]$PosterPath = "images/hero-poster-desktop.webp",
    [int]$Width = 1080,
    [int]$Height = 1920,
    [int]$Quality = 75,
    [int]$Fps = 12
)

$ErrorActionPreference = "Stop"

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host " Ghanem Furniture - Vertical 9:16 Desktop Frames (1080x1920)" -ForegroundColor Cyan
Write-Host " Source: $InputVideo | Target: ${Width}x${Height} WebP q=${Quality} (fps=${Fps})" -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Cyan

$FfmpegPath = Join-Path $PSScriptRoot "..\node_modules\ffmpeg-static\ffmpeg.exe"
if (-not (Test-Path $FfmpegPath)) {
    $FfmpegPath = "ffmpeg"
}

if (-not (Test-Path $InputVideo)) {
    Write-Error "Source vertical video '$InputVideo' not found."
    exit 1
}

if (Test-Path $OutputDir) {
    Remove-Item -Path "$OutputDir\*.webp" -Force -ErrorAction SilentlyContinue
} else {
    New-Item -ItemType Directory -Force -Path $OutputDir | Out-Null
}

Write-Host "`n[1/2] Generating native 9:16 desktop frames in '$OutputDir'..." -ForegroundColor Yellow

$FilterChain = "fps=$Fps,scale=${Width}:${Height}:flags=lanczos"
& $FfmpegPath -y -i $InputVideo `
    -vf $FilterChain `
    -vcodec libwebp `
    -lossless 0 `
    -compression_level 6 `
    -q:v $Quality `
    -an `
    "$OutputDir\frame-%03d.webp"

$Files = Get-ChildItem -Path $OutputDir -Filter "frame-*.webp" | Sort-Object Name
$Count = $Files.Count
$TotalBytes = ($Files | Measure-Object -Property Length -Sum).Sum
$TotalMB = [math]::Round($TotalBytes / 1MB, 2)

$FirstFrame = $Files | Select-Object -First 1
if (-not $FirstFrame) {
    Write-Error "No desktop vertical frames were generated!"
    exit 1
}

Write-Host "`n[2/2] Generating matching 1080x1920 desktop poster ($PosterPath) from Frame 1..." -ForegroundColor Yellow
Copy-Item -Path $FirstFrame.FullName -Destination $PosterPath -Force
$PosterKB = [math]::Round((Get-Item $PosterPath).Length / 1KB, 2)

# Update hero-frames.json preserving mobile profile
$ManifestPath = Join-Path $PSScriptRoot "..\hero-frames.json"
if (Test-Path $ManifestPath) {
    $Manifest = Get-Content $ManifestPath -Raw | ConvertFrom-Json
} else {
    $Manifest = [PSCustomObject]@{
        desktop = [PSCustomObject]@{}
        mobile  = [PSCustomObject]@{
            count  = 94
            path   = "images/hero-frames-mobile/frame-{index}.webp"
            width  = 720
            height = 1280
            pad    = 3
        }
        poster  = [PSCustomObject]@{}
    }
}

$Manifest.desktop = [PSCustomObject]@{
    count  = $Count
    path   = "$OutputDir/frame-{index}.webp" -replace '\\', '/'
    width  = $Width
    height = $Height
    pad    = 3
}
$Manifest.poster = [PSCustomObject]@{
    desktop = $PosterPath -replace '\\', '/'
    mobile  = "images/hero-poster-mobile.webp"
}

$Manifest | ConvertTo-Json -Depth 4 | Set-Content -Path $ManifestPath -Encoding UTF8

Write-Host "`n==========================================================" -ForegroundColor Green
Write-Host " Native 9:16 Desktop Frames Generated Successfully!" -ForegroundColor Green
Write-Host " Count: $Count frames (${Width}x${Height})" -ForegroundColor Green
Write-Host " Total Weight: $TotalMB MB (Target <= 6 MB)" -ForegroundColor Green
Write-Host " Desktop Poster: $PosterKB KB (exact copy of Frame 1)" -ForegroundColor Green
Write-Host "==========================================================" -ForegroundColor Green
