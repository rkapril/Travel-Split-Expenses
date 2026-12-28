#!/bin/bash
# Run on the Linode as root (Ubuntu/Debian) after uploading RoamLedger to /opt/roamledger
set -euo pipefail
cd "$(dirname "$0")"
if ! command -v docker >/dev/null 2>&1; then
  apt-get update
  apt-get install -y docker.io docker-compose curl
  systemctl enable --now docker
fi
if [ ! -f .env ]; then
  cp .env.example .env
  sed -i "s/replace-with-openssl-rand-hex-32/roam-$(openssl rand -hex 32)/" .env 2>/dev/null || true
  echo "Created deploy/.env — keep ROAMLEDGER_SECRET safe."
fi
docker-compose -f docker-compose.ip.yml up -d --build
echo ""
echo "Health check:"
curl -sf "http://127.0.0.1/api/health" && echo ""
echo "Crew URL: http://$(curl -sf ifconfig.me 2>/dev/null || hostname -I | awk '{print $1}')/"