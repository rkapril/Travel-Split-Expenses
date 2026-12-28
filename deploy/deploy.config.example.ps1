# Copy to deploy.local.ps1 (same folder) and edit. deploy.local.ps1 is gitignored.
#
# Use your Tailscale machine name or SSH target, e.g. the Linode hostname in Tailscale admin.
$DeploySshKey = "$env:USERPROFILE\.ssh\id_ed25519"
$DeploySshHost = 'YOUR-SERVER'          # e.g. my-vps (Tailscale SSH / MagicDNS)
$DeployRemotePath = '/opt/roamledger'
# After: tailscale serve status — paste crew PWA URL (optional, for deploy script messages)
$DeployCrewUrl = 'https://YOUR-MACHINE.YOUR-TAILNET.ts.net/trip/'