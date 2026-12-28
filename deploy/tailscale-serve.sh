#!/bin/bash
# Tailnet HTTPS for RoamLedger (run on the VPS as root after the stack listens on 127.0.0.1:80).
# RoamLedger  → https://YOUR-MACHINE.YOUR-TAILNET.ts.net/trip/
# Optional: add another --set-path for other local services.
set -euo pipefail

tailscale serve reset 2>/dev/null || true
tailscale serve --bg --yes --set-path=/trip http://127.0.0.1:80

echo ""
echo "Crew URL (confirm with tailscale serve status):"
echo "  https://YOUR-MACHINE.YOUR-TAILNET.ts.net/trip/"
tailscale serve status