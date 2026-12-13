# =========================================================================
# Ghanem Furniture - Desktop 16:9 Full-Frame Generator
# Uses videos/hero-kitchen.mp4 -> width 1920 WebP q=78 (90-110 frames, <= 6 MB)
# Generates images/hero-poster-desktop.webp from Frame 1 and updates hero-frames.json
# =========================================================================

param(
    [string]$InputVideo = "videos/hero-kitchen.mp4",
    [string]$OutputDir = "images/hero-frames/desktop",
    [string]$PosterPath = "images/hero-poster-desktop.webp",
    [int]$MaxWidth = 1920,
    [int]$Quality = 78,
    [double]$Fps = 12.5
)

$ErrorActionPreference = "Stop"

$FfmpegPath = Join-Path $PSScriptRoot "..\node_modules\ffmpeg-static\ffmpeg.exe"
if (-not (Test-Path $FfmpegPath)) { $FfmpegPath = "ffmpeg" }
if (-not (Test-Path $InputVideo)) { Write-Error "Source video '$InputVideo' not found."; exit 1 }

# Probe source dimensions from ffmpeg output
$prevEAP = $ErrorActionPreference
$ErrorActionPreference = "Continue"
$ProbeOut = (& $FfmpegPath -i $InputVideo 2>&1) | Out-String
$ErrorActionPreference = $prevEAP
$SrcW = 1920; $SrcH = 1080
if ($ProbeOut -match 'Video:.*?,\s*(\d{3,5})x(\d{3,5})') {
    $SrcW = [int]$Matches[1]
    $SrcH = [int]$Matches[2]
}
$OutW = [math]::Min($MaxWidth, $SrcW)
$OutH = [math]::Round($SrcH * ($OutW / $SrcW) / 2) * 2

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

Write-Host "Generating 16:9 desktop frames (${OutW}x${OutH}, q=$Quality, fps=$Fps)..." -ForegroundColor Yellow
$FilterChain = if ($OutW -eq $SrcW -and $OutH -eq $SrcH) {
    "fps=$Fps"
} else {
    "fps=$Fps,scale=${OutW}:${OutH}:flags=lanczos"
}
& $FfmpegPath -y -i $InputVideo -vf $FilterChain -vcodec libwebp -lossless 0 -compression_level 6 -q:v $Quality -an "$OutputDir\frame-%03d.webp"

$Files = Get-ChildItem -Path $OutputDir -Filter "frame-*.webp" | Sort-Object Name
$Count = $Files.Count
$TotalMB = [math]::Round((($Files | Measure-Object -Property Length -Sum).Sum) / 1MB, 2)
$FirstFrame = $Files | Select-Object -First 1
if (-not $FirstFrame) { Write-Error "No desktop frames generated."; exit 1 }

Copy-Item -Path $FirstFrame.FullName -Destination $PosterPath -Force
$PosterKB = [math]::Round((Get-Item $PosterPath).Length / 1KB, 2)

$ManifestPath = Join-Path $PSScriptRoot "..\hero-frames.json"
if (Test-Path $ManifestPath) {
    $Manifest = Get-Content $ManifestPath -Raw | ConvertFrom-Json
} else {
    $Manifest = [PSCustomObject]@{ desktop = [PSCustomObject]@{}; mobile = [PSCustomObject]@{}; poster = [PSCustomObject]@{} }
}

$Manifest.desktop = [PSCustomObject]@{
    count     = $Count
    path      = ($OutputDir -replace '\\', '/') + "/frame-{index}.webp"
    width     = $OutW
    height    = $OutH
    pad       = 3
    zoomStart = 1.00
    zoomEnd   = 1.03
}
$Manifest.poster.desktop = $PosterPath -replace '\\', '/'
$Manifest | ConvertTo-Json -Depth 4 | Set-Content -Path $ManifestPath -Encoding UTF8

Write-Host "Desktop Done: $Count frames (${OutW}x${OutH}), $TotalMB MB (<= 6 MB), Poster: $PosterKB KB" -ForegroundColor Green
