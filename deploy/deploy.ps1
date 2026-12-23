#Requires -Version 5.1
<#
.SYNOPSIS
  Build the platform image, ship it to the model host and restart the container.

.DESCRIPTION
  Runs from a Windows workstation with Docker Desktop and OpenSSH. The host already runs
  the QrioSera-1 model container and Caddy; this script only replaces the platform image.

.EXAMPLE
  .\deploy\deploy.ps1

.EXAMPLE
  .\deploy\deploy.ps1 -Target ubuntu@qriosera.duckdns.org -SshKey C:\keys\model-host.pem
#>
param(
  [string]$Target = "ubuntu@qriosera.duckdns.org",
  [string]$SshKey = "$env:USERPROFILE\OneDrive\Documents\AWS\documind-key.pem",
  [string]$SiteUrl = "https://qriosera.duckdns.org",
  [string]$Tag = "",
  [switch]$SkipBuild
)

$ErrorActionPreference = "Stop"
$repoRoot = Split-Path -Parent $PSScriptRoot
$image = "qriosera-platform:latest"
$tar = Join-Path $env:TEMP "qriosera-platform.tar"
$gz = "$tar.gz"
$pkg = Get-Content (Join-Path $repoRoot "package.json") -Raw | ConvertFrom-Json
$deployTag = if ($Tag) { $Tag } else { "v$($pkg.version)" }
if ($deployTag -notmatch '^[A-Za-z0-9_.-]+$') { throw "Invalid image tag: $deployTag" }

if (-not (Test-Path $SshKey)) { throw "SSH key not found: $SshKey" }

Push-Location $repoRoot
try {
  if (-not $SkipBuild) {
    Write-Host "==> Building $image for linux/amd64"
    docker build --platform linux/amd64 --build-arg "NEXT_PUBLIC_SITE_URL=$SiteUrl" -t $image .
    if ($LASTEXITCODE -ne 0) { throw "docker build failed" }
  }

  Write-Host "==> Saving and compressing the image"
  if (Test-Path $gz) { Remove-Item $gz -Force }
  docker save $image -o $tar
  if ($LASTEXITCODE -ne 0) { throw "docker save failed" }
  # GZip the archive directly. Do not use `tar -czf`: on Windows that wraps the
  # archive inside another tar, which `docker load` rejects.
  $in = [System.IO.File]::OpenRead($tar)
  $out = [System.IO.File]::Create($gz)
  $gzip = [System.IO.Compression.GZipStream]::new($out, [System.IO.Compression.CompressionLevel]::Optimal)
  try { $in.CopyTo($gzip) } finally { $gzip.Dispose(); $out.Dispose(); $in.Dispose() }
  Remove-Item $tar -Force
  Write-Host ("    {0:N1} MB" -f ((Get-Item $gz).Length / 1MB))

  Write-Host "==> Uploading to $Target"
  # -4: the host only has an IPv4 address, but DuckDNS also publishes an IPv6 NAT64 record.
  scp -4 -i $SshKey $gz "${Target}:/tmp/qriosera-platform.tar.gz"
  scp -4 -i $SshKey "deploy/docker-compose.yml" "${Target}:/tmp/qriosera-platform-compose.yml"
  scp -4 -i $SshKey "deploy/.env.example" "${Target}:/tmp/qriosera-platform.env.example"
  scp -4 -i $SshKey "deploy/remote.sh" "${Target}:/tmp/qriosera-platform-remote.sh"
  if ($LASTEXITCODE -ne 0) { throw "scp failed" }

  Write-Host "==> Loading and restarting ($deployTag)"
  # Shared with the GitHub Actions Deploy workflow so both paths behave identically.
  ssh -4 -i $SshKey $Target "DEPLOY_TAG=$deployTag bash /tmp/qriosera-platform-remote.sh"
  if ($LASTEXITCODE -ne 0) { throw "remote deploy failed" }

  Write-Host "==> Done. Verify:"
  Write-Host "    https://qriosera.duckdns.org/          (platform)"
  Write-Host "    https://qriosera.duckdns.org/health    (model server)"
  Write-Host "    https://qriosera.duckdns.org/api/health (platform liveness)"
} finally {
  Pop-Location
}
