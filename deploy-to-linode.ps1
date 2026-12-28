# Deploy to your VPS (e.g. Linode + Tailscale). Requires deploy/deploy.local.ps1 — see deploy.config.example.ps1
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$configPath = Join-Path $root 'deploy\deploy.local.ps1'
$examplePath = Join-Path $root 'deploy\deploy.config.example.ps1'

if (-not (Test-Path -LiteralPath $configPath)) {
  Write-Error @"
Missing $configPath
Copy deploy\deploy.config.example.ps1 to deploy\deploy.local.ps1 and set your SSH host and key.
"@
}

. $configPath

foreach ($name in @('DeploySshKey', 'DeploySshHost', 'DeployRemotePath')) {
  if (-not (Get-Variable -Name $name -ValueOnly -ErrorAction SilentlyContinue)) {
    Write-Error "deploy.local.ps1 must set `$$name"
  }
}

$key = $DeploySshKey
$hostName = $DeploySshHost
$remote = $DeployRemotePath

if (-not (Test-Path -LiteralPath $key)) {
  Write-Error "SSH key not found: $key"
}

Write-Host "1. Uploading to ${hostName}:${remote} (excluding secrets) ..."
$stage = Join-Path $env:TEMP "roamledger-deploy-$([guid]::NewGuid().ToString('n').Substring(0, 8))"
New-Item -ItemType Directory -Force -Path $stage | Out-Null
try {
  robocopy $root $stage /E /XD .git vendor /XF deploy.local.ps1 .env /NFL /NDL /NJH /NJS /nc /ns /np | Out-Null
  if ($LASTEXITCODE -ge 8) { throw "robocopy failed with exit $LASTEXITCODE" }
  ssh -i $key root@$hostName "mkdir -p $remote"
  scp -i $key -r "$stage\*" "root@${hostName}:${remote}/"
} finally {
  Remove-Item -Recurse -Force $stage -ErrorAction SilentlyContinue
}

Write-Host "2. Starting Docker stack on server ..."
$remoteScript = @"
set -e
cd $remote/deploy
if [ ! -f .env ]; then
  cp .env.example .env
  SECRET=`$(openssl rand -hex 32 2>/dev/null || head -c 32 /dev/urandom | xxd -p -c 64)
  sed -i "s/replace-with-openssl-rand-hex-32/roam-`${SECRET}/" .env 2>/dev/null || true
fi
if ! command -v docker >/dev/null 2>&1; then
  export DEBIAN_FRONTEND=noninteractive
  apt-get update -qq
  apt-get install -y docker.io docker-compose curl
  systemctl enable --now docker
fi
docker-compose -f docker-compose.ip.yml up -d --build
sleep 2
echo ""
echo "=== Health (on server) ==="
curl -sf http://127.0.0.1/api/health && echo ""
echo ""
echo "=== Tailscale Serve (run if not done) ==="
echo "  bash $remote/deploy/tailscale-serve.sh"
echo "  tailscale serve status"
"@

ssh -i $key root@$hostName $remoteScript

Write-Host ""
Write-Host "Deploy upload finished."
if ($DeployCrewUrl) {
  Write-Host "Crew URL (from your config): $DeployCrewUrl"
} else {
  Write-Host "Set `$DeployCrewUrl in deploy.local.ps1 or use: tailscale serve status"
}