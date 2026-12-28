# Downloads the Elementum engine binary for Windows into engine\bin\elementum.exe.
#
# Elementum does not publish standalone binaries: the binary ships inside the
# plugin.video.elementum add-on zips (that is also what elementum-docker pulls).
# This script fetches the latest add-on release and extracts the Windows
# binary. The binary is gitignored; run this once per clone:
#   npm run engine:get:win
#
# Usage: scripts\get-engine.ps1 [platform]   (default: windows_x64)
param(
  [string]$Platform = "windows_x64"
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$binDir = Join-Path $root "engine\bin"
$bin = Join-Path $binDir "elementum.exe"

if (Test-Path $bin) {
  Write-Host "engine binary already present: $bin"
  exit 0
}

# Optional authenticated API call (see get-engine.sh): CI runners share
# egress IPs, where the anonymous API limit is easily exhausted.
$apiHeaders = @{ "User-Agent" = "cynora-setup" }
if ($env:GITHUB_TOKEN) {
  $apiHeaders["Authorization"] = "Bearer $env:GITHUB_TOKEN"
}

Write-Host "Fetching the latest plugin.video.elementum release..."
$release = Invoke-RestMethod -Uri "https://api.github.com/repos/elgatito/plugin.video.elementum/releases/latest" -Headers $apiHeaders

$asset = $release.assets | Where-Object { $_.name -like "*$Platform.zip" } | Select-Object -First 1
if (-not $asset) {
  Write-Host "No $Platform asset found in release $($release.tag_name)."
  Write-Host "Download it by hand from: https://github.com/elgatito/plugin.video.elementum/releases/latest"
  exit 1
}

Write-Host "Downloading $($asset.browser_download_url)"
$tmp = Join-Path ([System.IO.Path]::GetTempPath()) ("cynora-engine-" + [guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Path $tmp | Out-Null
try {
  Invoke-WebRequest -Uri $asset.browser_download_url -OutFile (Join-Path $tmp "pkg.zip") -UserAgent "cynora-setup"
  # .NET's own extractor instead of Expand-Archive: the -Force path trips over
  # this zip on CI runners ("ExtractToDirectory ... argument count: 3"), and
  # the fresh temp dir needs no overwrite support anyway.
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  New-Item -ItemType Directory -Path (Join-Path $tmp "pkg") -Force | Out-Null
  [System.IO.Compression.ZipFile]::ExtractToDirectory((Join-Path $tmp "pkg.zip"), (Join-Path $tmp "pkg"))

  $binary = Get-ChildItem -Path (Join-Path $tmp "pkg") -Recurse -Filter "elementum.exe" |
    Where-Object { $_.FullName -like "*$Platform*" } |
    Select-Object -First 1
  if (-not $binary) {
    $binary = Get-ChildItem -Path (Join-Path $tmp "pkg") -Recurse -Filter "elementum.exe" |
      Select-Object -First 1
  }
  if (-not $binary) {
    Write-Host "elementum.exe was not found inside the zip."
    exit 1
  }

  New-Item -ItemType Directory -Path $binDir -Force | Out-Null
  Copy-Item $binary.FullName $bin -Force
  Write-Host "installed: $bin ($([math]::Round((Get-Item $bin).Length / 1MB)) MB)"
}
finally {
  Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue
}
