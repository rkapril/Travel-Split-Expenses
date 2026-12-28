# Security (public repo)

This project is **source code only**. Nothing in git should contain your production secrets, SSH keys, or crew URLs.

## What must stay private

| Item | Where it lives |
|------|----------------|
| `ROAMLEDGER_SECRET` | `deploy/.env` on the server (gitignored) |
| Deploy SSH host/key | `deploy/deploy.local.ps1` on your PC (gitignored) |
| Trip join codes | Server SQLite + crew phones — not in the repo |

If `ROAMLEDGER_SECRET` leaks, rotate it on the server and have the crew **re-join** trips (room tokens are derived from the secret + join code).

## How auth works

- **Join code** = shared password for a trip. Anyone who has it can read and change that trip’s data.
- **Room token** (Bearer) is issued after join; stored only on clients that joined.
- **Creating** a new shared trip (`POST /api/group-trips`) is **not** user-authenticated — intended for a small VPS you control, behind Tailscale or a firewall.

There are **no per-user accounts** or roles in this version.

## Deploy checklist

1. Copy `deploy/.env.example` → `deploy/.env` and set `ROAMLEDGER_SECRET` with at least **32 random characters** (`openssl rand -hex 32`).
2. Do **not** deploy with the example secret — the API **refuses to start** unless `ROAMLEDGER_ALLOW_INSECURE_SECRET=1` (local Docker dev only).
3. Prefer **Tailscale-only** access (see **Tailscale only** in the [README](../README.md)) so the app is not on the public internet.
4. Treat join codes like passwords; revoke by creating a new shared trip if a code spreads.

## Reporting

For vulnerabilities in this repo, open a private security advisory on GitHub or contact the maintainer directly.