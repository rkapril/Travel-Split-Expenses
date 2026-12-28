"""RoamLedger API: shared crew trips (join code)."""
import hashlib
import hmac
import json
import os
import secrets
import sqlite3
import time
from datetime import datetime, timezone

from flask import Flask, jsonify, request

APP = Flask(__name__)
DB_PATH = os.environ.get("ROAMLEDGER_DB", "/data/roamledger.db")
MAX_BYTES = int(os.environ.get("ROAMLEDGER_MAX_BYTES", str(32 * 1024 * 1024)))
SERVER_SECRET = os.environ.get("ROAMLEDGER_SECRET", "")
JOIN_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"

_INSECURE_SECRETS = frozenset(
    {
        "",
        "change-me-in-production",
        "local-dev-change-me-to-something-long",
        "replace-with-openssl-rand-hex-32",
    }
)


def _validate_server_secret() -> None:
    if os.environ.get("ROAMLEDGER_ALLOW_INSECURE_SECRET") == "1":
        return
    if SERVER_SECRET in _INSECURE_SECRETS or len(SERVER_SECRET) < 32:
        raise RuntimeError(
            "Set ROAMLEDGER_SECRET to a random string (32+ chars) in deploy/.env. "
            "Never use the example value on a public server."
        )


_validate_server_secret()


def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def room_token_for_join_code(join_code: str) -> str:
    return hmac.new(
        SERVER_SECRET.encode("utf-8"),
        join_code.strip().upper().encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()


def make_join_code() -> str:
    return "".join(secrets.choice(JOIN_ALPHABET) for _ in range(8))


def db_conn():
    conn = sqlite3.connect(DB_PATH, timeout=15.0)
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA busy_timeout=15000")
    conn.execute(
        """CREATE TABLE IF NOT EXISTS group_trips (
            id TEXT PRIMARY KEY,
            join_code TEXT UNIQUE NOT NULL,
            token_hash TEXT UNIQUE NOT NULL,
            revision INTEGER NOT NULL,
            payload TEXT NOT NULL,
            updated_at TEXT NOT NULL
        )"""
    )
    return conn


def auth_token():
    header = request.headers.get("Authorization", "")
    if not header.startswith("Bearer "):
        return None
    token = header[7:].strip()
    if len(token) < 16:
        return None
    return token


def validate_trip_snapshot(data):
    return (
        isinstance(data, dict)
        and data.get("format") == "roamledger-trip"
        and isinstance(data.get("trip"), dict)
        and isinstance(data.get("expenses"), list)
    )


def group_row_by_token(token: str):
    key = token_hash(token)
    with db_conn() as conn:
        return conn.execute(
            "SELECT id, join_code, revision, payload, updated_at FROM group_trips WHERE token_hash = ?",
            (key,),
        ).fetchone()


@APP.get("/api/health")
def health():
    return jsonify({"ok": True})


@APP.post("/api/group-trips")
def create_group_trip():
    try:
        data = request.get_json(force=True)
    except Exception:
        return jsonify({"error": "invalid_json"}), 400
    if not validate_trip_snapshot(data):
        return jsonify({"error": "invalid_format"}), 400
    join_code = make_join_code()
    for _ in range(10):
        with db_conn() as conn:
            exists = conn.execute("SELECT 1 FROM group_trips WHERE join_code = ?", (join_code,)).fetchone()
        if not exists:
            break
        join_code = make_join_code()
    room_token = room_token_for_join_code(join_code)
    trip_id = secrets.token_hex(8)
    data["exportedAt"] = datetime.now(timezone.utc).isoformat()
    payload = json.dumps(data, separators=(",", ":"))
    now = datetime.now(timezone.utc).isoformat()
    with db_conn() as conn:
        conn.execute(
            "INSERT INTO group_trips (id, join_code, token_hash, revision, payload, updated_at) "
            "VALUES (?, ?, ?, ?, ?, ?)",
            (trip_id, join_code, token_hash(room_token), 1, payload, now),
        )
        conn.commit()
    return jsonify(
        {
            "joinCode": join_code,
            "roomToken": room_token,
            "revision": 1,
            "updatedAt": now,
        }
    )


@APP.post("/api/group-trips/join")
def join_group_trip():
    try:
        body = request.get_json(force=True)
    except Exception:
        return jsonify({"error": "invalid_json"}), 400
    code = str(body.get("joinCode", "")).strip().upper()
    if len(code) < 6:
        return jsonify({"error": "invalid_code"}), 400
    with db_conn() as conn:
        row = conn.execute(
            "SELECT join_code, revision, payload, updated_at FROM group_trips WHERE join_code = ?",
            (code,),
        ).fetchone()
    if not row:
        return jsonify({"error": "not_found"}), 404
    join_code, revision, payload, updated_at = row
    return jsonify(
        {
            "joinCode": join_code,
            "roomToken": room_token_for_join_code(join_code),
            "revision": revision,
            "updatedAt": updated_at,
            "snapshot": json.loads(payload),
        }
    )


@APP.get("/api/group-trips/live")
def group_trip_live():
    """Disabled: long-lived SSE exhausted gunicorn threads and blocked join."""
    return jsonify({"error": "sse_disabled", "hint": "use_polling"}), 410


@APP.get("/api/group-trips")
def get_group_trip():
    token = auth_token()
    if not token:
        return jsonify({"error": "unauthorized"}), 401
    row = group_row_by_token(token)
    if not row:
        return jsonify({"error": "not_found"}), 404
    _, join_code, revision, payload, updated_at = row
    return jsonify(
        {
            "joinCode": join_code,
            "revision": revision,
            "updatedAt": updated_at,
            "snapshot": json.loads(payload),
        }
    )


@APP.put("/api/group-trips")
def put_group_trip():
    token = auth_token()
    if not token:
        return jsonify({"error": "unauthorized"}), 401
    raw = request.get_data()
    if len(raw) > MAX_BYTES:
        return jsonify({"error": "payload_too_large"}), 413
    try:
        data = json.loads(raw.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError):
        return jsonify({"error": "invalid_json"}), 400
    if not validate_trip_snapshot(data):
        return jsonify({"error": "invalid_format"}), 400
    client_rev = data.get("revision")
    if not isinstance(client_rev, int):
        return jsonify({"error": "missing_revision"}), 400
    row = group_row_by_token(token)
    if not row:
        return jsonify({"error": "not_found"}), 404
    gid, join_code, revision, payload, _updated = row
    if client_rev != revision:
        return (
            jsonify(
                {
                    "error": "conflict",
                    "revision": revision,
                    "snapshot": json.loads(payload),
                }
            ),
            409,
        )
    data["exportedAt"] = datetime.now(timezone.utc).isoformat()
    new_payload = json.dumps(data, separators=(",", ":"))
    new_rev = revision + 1
    now = datetime.now(timezone.utc).isoformat()
    with db_conn() as conn:
        conn.execute(
            "UPDATE group_trips SET revision = ?, payload = ?, updated_at = ? WHERE id = ?",
            (new_rev, new_payload, now, gid),
        )
        conn.commit()
    return jsonify({"ok": True, "revision": new_rev, "updatedAt": now, "joinCode": join_code})


if __name__ == "__main__":
    os.makedirs(os.path.dirname(DB_PATH) or ".", exist_ok=True)
    APP.run(host="0.0.0.0", port=int(os.environ.get("PORT", "8080")))