# Travel-Split-Expenses

**RoamLedger** — travel expense tracker for your **whole crew**: one shared trip on your server, every phone sees the same ledger when someone saves.

Offline-first PWA with join codes, settle-up currency, splits, and Tailscale-friendly deploy.

**Public repo:** no secrets in git — read **[docs/SECURITY.md](docs/SECURITY.md)** before you deploy.

## Run locally (Windows)

### UI only (no multi-device — not recommended for crew use)

Double-click `start-app.cmd` → always **`http://127.0.0.1:8766/`** (bookmark it).  
If you open a **different port or URL** each time, the browser treats it as a new app and looks empty.

### App + crew API (recommended for testing)

1. Docker Desktop running  
2. Double-click **`start-with-server.cmd`**  
3. Open **`http://127.0.0.1:8765/`**

## Deploy (VPS / Linode)

### Stack files

| Goal | Compose | Caddy |
|------|---------|--------|
| Tailscale or IP (HTTP on loopback) | `deploy/docker-compose.ip.yml` | `Caddyfile.ip` |
| Domain + HTTPS | `deploy/docker-compose.yml` | `Caddyfile` |

On the server:

```bash
cd /opt/roamledger/deploy
cp .env.example .env   # set ROAMLEDGER_SECRET — see docs/SECURITY.md
docker compose -f docker-compose.ip.yml up -d --build
curl -s http://127.0.0.1/api/health
```

### Deploy from Windows

1. Copy **`deploy/deploy.config.example.ps1`** → **`deploy/deploy.local.ps1`** (gitignored), set SSH host and key.  
2. Run **`deploy-to-linode.ps1`** (upload skips `.env` and `deploy.local.ps1`).  
3. On server, create `.env` if missing (script can generate a secret) and run compose as above.

### Public IP + HTTP (no Tailscale)

Open **80** and **22** on the firewall. Crew uses **`http://YOUR_LINODE_IP/`**. No HTTPS — know the risk on untrusted networks.

### With a domain (HTTPS)

1. DNS **A** record → server IP.  
2. Edit **`deploy/Caddyfile`** (domain + email).  
3. `cd deploy && docker compose up -d --build`

## Tailscale only (recommended)

Crew reaches the app over your **tailnet**, not the public internet.

1. Deploy with **`docker-compose.ip.yml`** (Caddy on **127.0.0.1:80**). Do **not** open public **80/tcp** unless you want the world on the app.  
2. Firewall: `ufw allow in on tailscale0` (and SSH as you prefer).  
3. On the server:

```bash
bash /opt/roamledger/deploy/tailscale-serve.sh
tailscale serve status
```

4. Crew URL: **`https://YOUR-MACHINE.YOUR-TAILNET.ts.net/trip/`** (exact host from `tailscale serve status`).

**Invite crew:** Tailscale admin → **Users** (join your tailnet) or **Share** only the VPS machine ([docs](https://tailscale.com/docs/reference/inviting-vs-sharing)).  
**Travelers:** install Tailscale, VPN on → open **`…/trip/`** → **# Join** with the trip code. Test on networks you will use.

**If API sticks:** `cd /opt/roamledger/deploy && docker compose -f docker-compose.ip.yml restart api` then `curl -s http://127.0.0.1/api/health`.

## Crew sync (expectations)

Small-group **shared ledger** (2–8 people on a 1 GB VM) — not multi-tenant accounting.

| Topic | Reality |
|--------|---------|
| **Join code** | Like a shared password — full read/write for that trip. |
| **Updates** | ~**8 s** polling while the tab is visible; faster right after someone saves. |
| **Conflicts** | If two saves collide, the app loads the **server** copy and shows a notice. |
| **Offline** | Edits on one phone are not smart-merged yet. |
| **Receipts** | Synced with the trip; large photos bloat the server DB. |

**Flow:** Creator → trip **Settings** → **Create share code** → crew **# Join** → add expenses.

## How data is stored

| Situation | What happens |
|-----------|----------------|
| Trip **without** share code | That browser only (IndexedDB). |
| Trip **with** share code | Saves go to the server SQLite DB; other devices refresh when online. |

## OCR (optional)

Receipt **Read receipt** uses jsDelivr by default. To self-host: `.\scripts\fetch-vendor.ps1` (creates **`vendor/tesseract/`**, gitignored).