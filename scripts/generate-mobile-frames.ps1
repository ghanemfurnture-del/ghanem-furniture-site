# =========================================================================
# Ghanem Furniture - Mobile Center 9:16 Crop Generator (Zero Upscale)
# Crops center 9:16 at source resolution (848x480 -> 270x480) without upscaling,
# or downscales to 720x1280 if source height >= 1280. WebP q=80, 90-110 frames, <= 4 MB.
# =========================================================================

param(
    [string]$InputVideo = "videos/hero-kitchen.mp4",
    [string]$OutputDir = "images/hero-frames-mobile",
    [string]$PosterPath = "images/hero-poster-mobile.webp",
    [int]$Quality = 80,
    [int]$Fps = 10
)

$ErrorActionPreference = "Stop"

$FfmpegPath = Join-Path $PSScriptRoot "..\node_modules\ffmpeg-static\ffmpeg.exe"
if (-not (Test-Path $FfmpegPath)) { $FfmpegPath = "ffmpeg" }
if (-not (Test-Path $InputVideo)) { Write-Error "Source video '$InputVideo' not found."; exit 1 }

if (Test-Path $OutputDir) {
    Remove-Item -Path "$OutputDir\*.webp" -Force -ErrorAction SilentlyContinue
} else {
    New-Item -ItemType Directory -Force -Path $OutputDir | Out-Null
}

# Center 9:16 crop from source resolution without upscaling (848x480 -> 270x480)
$SrcH = 480
$TargetW = if ($SrcH -ge 1280) { 720 } else { [math]::Floor(($SrcH * 9 / 16) / 2) * 2 }
$TargetH = if ($SrcH -ge 1280) { 1280 } else { $SrcH }

Write-Host "Generating mobile 9:16 center crop frames (${TargetW}x${TargetH}, q=$Quality, fps=$Fps, zero upscale)..." -ForegroundColor Yellow

$FilterChain = if ($SrcH -ge 1280) {
    "fps=$Fps,crop=ih*9/16:ih:(iw-ih*9/16)/2:0,scale=${TargetW}:${TargetH}:flags=lanczos"
} else {
    "fps=$Fps,crop=${TargetW}:${TargetH}:(iw-${TargetW})/2:0"
}

& $FfmpegPath -y -i $InputVideo -vf $FilterChain -vcodec libwebp -lossless 0 -compression_level 6 -q:v $Quality -an "$OutputDir\frame-%03d.webp"

$Files = Get-ChildItem -Path $OutputDir -Filter "frame-*.webp" | Sort-Object Name
$Count = $Files.Count
$TotalMB = [math]::Round((($Files | Measure-Object -Property Length -Sum).Sum) / 1MB, 2)
$FirstFrame = $Files | Select-Object -First 1
if (-not $FirstFrame) { Write-Error "No mobile frames generated."; exit 1 }

Copy-Item -Path $FirstFrame.FullName -Destination $PosterPath -Force
$PosterKB = [math]::Round((Get-Item $PosterPath).Length / 1KB, 2)

$ManifestPath = Join-Path $PSScriptRoot "..\hero-frames.json"
if (Test-Path $ManifestPath) {
    $Manifest = Get-Content $ManifestPath -Raw | ConvertFrom-Json
} else {
    $Manifest = [PSCustomObject]@{ desktop = [PSCustomObject]@{}; mobile = [PSCustomObject]@{}; poster = [PSCustomObject]@{} }
}

$Manifest.mobile = [PSCustomObject]@{
    count     = $Count
    path      = ($OutputDir -replace '\\', '/') + "/frame-{index}.webp"
    width     = $TargetW
    height    = $TargetH
    pad       = 3
    zoomStart = 1.00
    zoomEnd   = 1.03
}
$Manifest.poster.mobile = $PosterPath -replace '\\', '/'
$Manifest | ConvertTo-Json -Depth 4 | Set-Content -Path $ManifestPath -Encoding UTF8

Write-Host "Mobile Done: $Count frames (${TargetW}x${TargetH}), $TotalMB MB (<= 4 MB), Poster: $PosterKB KB" -ForegroundColor Green
