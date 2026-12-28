@echo off
cd /d "%~dp0deploy"
if not exist .env copy .env.example .env >nul 2>&1
echo Starting RoamLedger with local API on http://127.0.0.1:8765/
echo Requires Docker Desktop. Press Ctrl+C to stop.
docker compose -f docker-compose.yml -f docker-compose.local.yml up --build