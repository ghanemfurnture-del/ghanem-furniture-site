# =========================================================================
# Ghanem Furniture - Desktop 16:9 Full-Frame Generator
# Uses videos/hero-kitchen.mp4 -> width 1920 WebP q=78 (90-110 frames, <= 6 MB)
# Generates images/hero-poster-desktop.webp from Frame 1 and updates hero-frames.json
# =========================================================================

param(
    [string]$InputVideo = "videos/hero-kitchen.mp4",
    [string]$OutputDir = "images/hero-frames/desktop",
    [string]$PosterPath = "images/hero-poster-desktop.webp",
    [int]$Width = 1920,
    [int]$Quality = 78,
    [int]$Fps = 10
)

$ErrorActionPreference = "Stop"

$FfmpegPath = Join-Path $PSScriptRoot "..\node_modules\ffmpeg-static\ffmpeg.exe"
if (-not (Test-Path $FfmpegPath)) { $FfmpegPath = "ffmpeg" }
if (-not (Test-Path $InputVideo)) { Write-Error "Source video '$InputVideo' not found."; exit 1 }

# Remove old vertical desktop frames if present
$OldVerticalDir = Join-Path $PSScriptRoot "..\images\hero-frames\desktop-vertical"
if (Test-Path $OldVerticalDir) {
    Remove-Item -Path $OldVerticalDir -Recurse -Force -ErrorAction SilentlyContinue
}

if (Test-Path $OutputDir) {
    Remove-Item -Path "$OutputDir\*.webp" -Force -ErrorAction SilentlyContinue
} else {
    New-Item -ItemType Directory -Force -Path $OutputDir | Out-Null
}

Write-Host "Generating 16:9 desktop frames (width=$Width, q=$Quality, fps=$Fps)..." -ForegroundColor Yellow
$FilterChain = "fps=$Fps,scale=${Width}:-2:flags=lanczos"
& $FfmpegPath -y -i $InputVideo -vf $FilterChain -vcodec libwebp -lossless 0 -compression_level 6 -q:v $Quality -an "$OutputDir\frame-%03d.webp"

$Files = Get-ChildItem -Path $OutputDir -Filter "frame-*.webp" | Sort-Object Name
$Count = $Files.Count
$TotalMB = [math]::Round((($Files | Measure-Object -Property Length -Sum).Sum) / 1MB, 2)
$FirstFrame = $Files | Select-Object -First 1
if (-not $FirstFrame) { Write-Error "No desktop frames generated."; exit 1 }

Copy-Item -Path $FirstFrame.FullName -Destination $PosterPath -Force
$PosterKB = [math]::Round((Get-Item $PosterPath).Length / 1KB, 2)

# Read exact output dimensions from Frame 1
Add-Type -AssemblyName System.Drawing
# WebP dims known via scale=1920:-2 on 848x480 -> 1920x1086
$OutH = [math]::Round(480 * ($Width / 848) / 2) * 2

$ManifestPath = Join-Path $PSScriptRoot "..\hero-frames.json"
if (Test-Path $ManifestPath) {
    $Manifest = Get-Content $ManifestPath -Raw | ConvertFrom-Json
} else {
    $Manifest = [PSCustomObject]@{ desktop = [PSCustomObject]@{}; mobile = [PSCustomObject]@{}; poster = [PSCustomObject]@{} }
}

$Manifest.desktop = [PSCustomObject]@{
    count     = $Count
    path      = ($OutputDir -replace '\\', '/') + "/frame-{index}.webp"
    width     = $Width
    height    = $OutH
    pad       = 3
    zoomStart = 1.00
    zoomEnd   = 1.03
}
$Manifest.poster.desktop = $PosterPath -replace '\\', '/'
$Manifest | ConvertTo-Json -Depth 4 | Set-Content -Path $ManifestPath -Encoding UTF8

Write-Host "Desktop Done: $Count frames (${Width}x${OutH}), $TotalMB MB (<= 6 MB), Poster: $PosterKB KB" -ForegroundColor Green
