"""Standalone Sharika VPS inventory and SSH preflight. Run behind HTTPS."""
import base64
import hmac
import ipaddress
import json
import os
from pathlib import Path
import re
import sqlite3
import subprocess
import tempfile
from http.server import BaseHTTPRequestHandler, HTTPServer

ROLES = ("All Services", "Voice Server", "Game Server", "Gift & Media Server", "Backup Server")
FIELDS = ("name", "provider", "ip", "username", "port", "role", "host_key")
PREFLIGHT = "uname -s; command -v docker || true; command -v sudo || true; uptime"


def validate(data):
    if not isinstance(data, dict) or set(data) != set(FIELDS):
        raise ValueError("Fill in all server fields.")
    if any(not isinstance(data[key], str) for key in FIELDS if key != "port"):
        raise ValueError("Invalid server fields.")
    data = {key: value.strip() if isinstance(value, str) else value for key, value in data.items()}
    if any(not 1 <= len(data[key]) <= 100 for key in ("name", "provider")):
        raise ValueError("Enter a server name and provider (up to 100 characters).")
    address = ipaddress.ip_address(data["ip"])
    if not address.is_global or address.is_multicast or address.is_reserved or "%" in data["ip"]:
        raise ValueError("Enter a public unicast VPS IP.")
    data["ip"] = str(address)
    if not re.fullmatch(r"[a-z_][a-z0-9_-]{0,31}", data["username"]):
        raise ValueError("Invalid SSH username.")
    if type(data["port"]) is not int or not 1 <= data["port"] <= 65535:
        raise ValueError("Invalid SSH port.")
    if data["role"] not in ROLES:
        raise ValueError("Choose a server role.")
    parts = data["host_key"].split()
    if len(parts) != 2 or not re.fullmatch(r"ssh-ed25519 [A-Za-z0-9+/]{68}", data["host_key"]):
        raise ValueError("Enter the VPS SSH Ed25519 host public key with its key type.")
    if not base64.b64decode(parts[1]).startswith(b"\x00\x00\x00\x0bssh-ed25519\x00\x00\x00\x20"):
        raise ValueError("Invalid Ed25519 host public key.")
    return data


def preflight(server, identity):
    with tempfile.TemporaryDirectory() as directory:
        known_hosts = Path(directory) / "known_hosts"
        host = server["ip"] if server["port"] == 22 else f'[{server["ip"]}]:{server["port"]}'
        known_hosts.write_text(f'{host} {server["host_key"]}\n')
        result = subprocess.run(
            ["ssh", "-F", "/dev/null", "-i", identity, "-p", str(server["port"]),
             "-o", "BatchMode=yes", "-o", "IdentitiesOnly=yes", "-o", "IdentityAgent=none",
             "-o", "StrictHostKeyChecking=yes", "-o", f"UserKnownHostsFile={known_hosts}",
             "-o", "GlobalKnownHostsFile=/dev/null", "-o", "ConnectTimeout=6",
             "-o", "ClearAllForwardings=yes", "-l", server["username"], "--",
             server["ip"], PREFLIGHT],
            stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL, timeout=12, check=False,
        )
    return result.returncode == 0


class Manager(BaseHTTPRequestHandler):
    def setup(self):
        super().setup()
        self.connection.settimeout(15)

    def reply(self, status, body, content_type="application/json; charset=utf-8"):
        if isinstance(body, dict):
            body = json.dumps(body).encode()
        self.send_response(status)
        if status == 401:
            self.send_header("WWW-Authenticate", 'Basic realm="Sharika Server Manager", charset="UTF-8"')
        self.send_header("Content-Type", content_type)
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Security-Policy", "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def authenticated(self):
        actual = self.headers.get("Authorization", "").encode()
        if hmac.compare_digest(actual, self.server.authorization):
            return True
        self.reply(401, {"error": "Super Admin sign-in required."})
        return False

    def do_GET(self):
        if not self.authenticated():
            return
        assets = {"/": ("index.html", "text/html"), "/manager.js": ("manager.js", "text/javascript"),
                  "/manager.css": ("manager.css", "text/css")}
        if self.path in assets:
            file, mime = assets[self.path]
            self.reply(200, Path(__file__).with_name(file).read_bytes(), mime + "; charset=utf-8")
        elif self.path == "/api/servers":
            rows = self.server.db.execute("SELECT record, checked_at FROM servers ORDER BY name").fetchall()
            self.reply(200, {"servers": [dict(json.loads(record), checked_at=checked_at) for record, checked_at in rows],
                             "public_key": self.server.public_key, "roles": ROLES})
        else:
            self.reply(404, {"error": "Page unavailable."})

    def do_POST(self):
        if not self.authenticated():
            return
        if self.path != "/api/servers":
            self.reply(404, {"error": "Page unavailable."})
            return
        if self.headers.get("Origin") != self.server.origin or self.headers.get_content_type() != "application/json":
            self.reply(403, {"error": "Request must originate from Server Manager."})
            return
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if not 0 < size <= 4096:
                raise ValueError("Invalid request size.")
            server = validate(json.loads(self.rfile.read(size)))
        except ValueError as error:
            self.reply(400, {"error": str(error)})
            return
        try:
            connected = preflight(server, self.server.identity)
        except (OSError, subprocess.TimeoutExpired):
            connected = False
        if not connected:
            self.reply(422, {"error": "SSH check failed. Verify the address, username, authorized key and pinned host key."})
            return
        public_record = {key: server[key] for key in FIELDS if key != "host_key"}
        with self.server.db:
            self.server.db.execute(
                """INSERT INTO servers VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
                   ON CONFLICT(ip, port) DO UPDATE SET name=excluded.name,
                   record=excluded.record, checked_at=excluded.checked_at""",
                (server["ip"], server["port"], server["name"], json.dumps(public_record)),
            )
        self.reply(200, {"message": "SSH verified. Server saved in inventory."})


def main():
    os.umask(0o077)
    origin = os.environ["SHARIKA_MANAGER_ORIGIN"].rstrip("/")
    password = os.environ["SHARIKA_MANAGER_PASSWORD"]
    if not re.fullmatch(r"https://[A-Za-z0-9.-]+(?::[0-9]+)?", origin) or len(password) < 32:
        raise SystemExit("Configure an HTTPS origin and a dedicated password of at least 32 characters.")
    with HTTPServer(("127.0.0.1", 8793), Manager) as server:
        server.origin = origin
        server.identity = os.environ["SHARIKA_MANAGER_IDENTITY"]
        server.public_key = Path(server.identity + ".pub").read_text().strip()
        server.authorization = b"Basic " + base64.b64encode(f"superadmin:{password}".encode())
        with sqlite3.connect(os.environ["SHARIKA_MANAGER_DB"]) as database:
            database.execute("""CREATE TABLE IF NOT EXISTS servers (
                ip TEXT, port INTEGER, name TEXT, record TEXT, checked_at TEXT,
                PRIMARY KEY(ip, port))""")
            server.db = database
            server.serve_forever()


if __name__ == "__main__":
    main()
