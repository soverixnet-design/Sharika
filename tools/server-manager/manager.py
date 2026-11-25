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
from uuid import uuid4
from contextlib import closing
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, ProxyHandler, build_opener
from concurrent.futures import ThreadPoolExecutor
from http.server import BaseHTTPRequestHandler, HTTPServer
from datetime import datetime, timezone

ROLES = ("All Services", "Voice Server", "Game Server", "Gift & Media Server", "Backup Server")
FIELDS = ("name", "provider", "ip", "username", "port", "role", "host_key")
PREFLIGHT = "uname -s"
METRICS = """LC_ALL=C
export LC_ALL
head -n 1 /proc/stat
sleep 1
head -n 1 /proc/stat
awk '/^MemTotal:/ {total=$2} /^MemAvailable:/ {available=$2}
     END {if (total && available != "") print total, available}' /proc/meminfo
"""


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


def https_origin(value):
    if not isinstance(value, str) or not re.fullmatch(r"https://[A-Za-z0-9.-]+/?", value):
        raise ValueError("Enter an HTTPS origin without a port or path.")
    hostname = urlsplit(value).hostname
    labels = hostname.split(".")
    if len(hostname) > 253 or len(labels) < 2 or not labels[-1].isalpha() or any(
        not re.fullmatch(r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?", label) for label in labels
    ):
        raise ValueError("Enter a public DNS hostname.")
    return "https://" + hostname


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def managed_health(origin):
    try:
        with build_opener(ProxyHandler({}), NoRedirect()).open(origin + "/health", timeout=6) as response:
            return 200 <= response.status < 300
    except OSError:
        return False


def run_ssh(server, identity, command, *, capture=False, script=None, timeout=12):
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
             server["ip"], command],
            stdin=subprocess.DEVNULL if script is None else None, input=script,
            stdout=subprocess.PIPE if capture else subprocess.DEVNULL,
            stderr=subprocess.DEVNULL, timeout=timeout, check=False,
        )
    return result


def read_metrics(output):
    try:
        first, second, memory = output.splitlines()
        samples = [line.split() for line in (first, second)]
        if any(len(sample) < 9 or sample[0] != b"cpu" for sample in samples):
            return {}
        before, after = ([int(value) for value in sample[1:9]] for sample in samples)
        deltas = [end - start for start, end in zip(before, after)]
        total_cpu = sum(deltas)
        total_ram, available = map(int, memory.split())
        if min(deltas) < 0 or not total_cpu or not 0 <= available <= total_ram or not total_ram:
            return {}
        return {
            "cpu": round(100 * (total_cpu - deltas[3] - deltas[4]) / total_cpu),
            "ram": round(100 * (total_ram - available) / total_ram),
        }
    except ValueError:
        return {}


def initialize(database):
    with database:
        database.execute("""CREATE TABLE IF NOT EXISTS servers (
            ip TEXT, port INTEGER, name TEXT, record TEXT, checked_at TEXT,
            PRIMARY KEY(ip, port))""")
        columns = {column[1] for column in database.execute("PRAGMA table_info(servers)")}
        if "host_key" not in columns:
            database.execute("ALTER TABLE servers ADD COLUMN host_key TEXT")


        database.execute("""CREATE TABLE IF NOT EXISTS managed_servers (
            origin TEXT PRIMARY KEY, name TEXT NOT NULL, provider TEXT NOT NULL,
            role TEXT NOT NULL, checked_at TEXT NOT NULL)""")
        database.execute("""CREATE TABLE IF NOT EXISTS bootstrap_jobs (
            id TEXT PRIMARY KEY, ip TEXT NOT NULL, port INTEGER NOT NULL,
            status TEXT NOT NULL, message TEXT NOT NULL,
            updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)""")
        database.execute("""UPDATE bootstrap_jobs SET status='failed',
            message='Manager restarted during setup. Check the VPS and retry.',
            updated_at=CURRENT_TIMESTAMP WHERE status='running'""")


def bootstrap(db_path, identity, server, job_id):
    status = 'failed'
    message = 'Docker setup failed. Check SSH, sudo access and the VPS package manager.'
    try:
        script = Path(__file__).with_name('bootstrap-docker.sh').read_bytes()
        result = run_ssh(server, identity, '/bin/sh -s', script=script, timeout=600)
        if result.returncode == 0:
            status, message = 'succeeded', 'Docker daemon responded successfully.'
        elif result.returncode == 20:
            message = 'Docker setup currently supports Ubuntu VPS hosts.'
    except subprocess.TimeoutExpired:
        message = 'Docker setup timed out. Check the VPS before retrying.'
    except OSError:
        pass
    with closing(sqlite3.connect(db_path)) as database, database:
        database.execute("""UPDATE bootstrap_jobs SET status=?, message=?,
            updated_at=CURRENT_TIMESTAMP WHERE id=?""", (status, message, job_id))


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
                             "public_key": self.server.public_key, "roles": ROLES,
                             "bootstrap_enabled": self.server.bootstrap_enabled})
        elif self.path == "/api/managed-servers":
            rows = self.server.db.execute(
                "SELECT origin, name, provider, role, checked_at FROM managed_servers ORDER BY name"
            )
            fields = ("origin", "name", "provider", "role", "checked_at")
            self.reply(200, {"servers": [dict(zip(fields, row)) for row in rows],
                             "origins": sorted(self.server.managed_origins)})
        elif re.fullmatch(r"/api/bootstrap/[a-f0-9]{32}", self.path):
            row = self.server.db.execute(
                "SELECT status, message, updated_at FROM bootstrap_jobs WHERE id=?",
                (self.path.rsplit("/", 1)[1],),
            ).fetchone()
            if row is None:
                self.reply(404, {"error": "Docker setup job was not found."})
            else:
                self.reply(200, dict(zip(("status", "message", "updated_at"), row)))
        else:
            self.reply(404, {"error": "Page unavailable."})

    def do_POST(self):
        if not self.authenticated():
            return
        if self.path not in {"/api/servers", "/api/servers/metrics", "/api/bootstrap",
                             "/api/managed-servers", "/api/managed-servers/health"}:
            self.reply(404, {"error": "Page unavailable."})
            return
        if self.headers.get("Origin") != self.server.origin or self.headers.get_content_type() != "application/json":
            self.reply(403, {"error": "Request must originate from Server Manager."})
            return
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if not 0 < size <= 4096:
                raise ValueError("Invalid request size.")
            data = json.loads(self.rfile.read(size))
        except ValueError as error:
            self.reply(400, {"error": str(error)})
            return
        if self.path.startswith("/api/managed-servers"):
            self.managed(data, register=self.path == "/api/managed-servers")
            return
        if self.path == "/api/bootstrap":
            self.start_bootstrap(data)
            return
        if self.path == "/api/servers/metrics":
            self.metrics(data)
            return
        try:
            server = validate(data)
        except ValueError as error:
            self.reply(400, {"error": str(error)})
            return
        try:
            connected = run_ssh(server, self.server.identity, PREFLIGHT).returncode == 0
        except (OSError, subprocess.TimeoutExpired):
            connected = False
        if not connected:
            self.reply(422, {"error": "SSH check failed. Verify the address, username, authorized key and pinned host key."})
            return
        public_record = {key: server[key] for key in FIELDS if key != "host_key"}
        with self.server.db:
            self.server.db.execute(
                """INSERT INTO servers (ip, port, name, record, checked_at, host_key)
                   VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP, ?)
                   ON CONFLICT(ip, port) DO UPDATE SET name=excluded.name,
                   record=excluded.record, checked_at=excluded.checked_at, host_key=excluded.host_key""",
                (server["ip"], server["port"], server["name"], json.dumps(public_record), server["host_key"]),
            )
        self.reply(200, {"message": "SSH verified. Server saved in inventory."})

    def managed(self, data, *, register):
        try:
            expected = {"origin", "name", "provider", "role"} if register else {"origin"}
            if not isinstance(data, dict) or set(data) != expected:
                raise ValueError("Enter the managed server details.")
            origin = https_origin(data["origin"])
            if register and (
                any(not isinstance(data[key], str) or not 1 <= len(data[key].strip()) <= 100
                    for key in ("name", "provider")) or data["role"] not in ROLES
            ):
                raise ValueError("Enter a name, provider and valid role.")
        except ValueError as error:
            self.reply(400, {"error": str(error)})
            return
        if origin not in self.server.managed_origins:
            self.reply(403, {"error": "This origin is not enabled by the manager operator."})
            return
        database = self.server.db
        if not register and not database.execute(
            "SELECT 1 FROM managed_servers WHERE origin=?", (origin,)
        ).fetchone():
            self.reply(404, {"error": "Managed server is not registered."})
            return
        online = managed_health(origin)
        if register:
            if not online:
                self.reply(422, {"error": "The managed server's HTTPS /health endpoint did not succeed."})
                return
            with database:
                database.execute("""INSERT INTO managed_servers VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
                    ON CONFLICT(origin) DO UPDATE SET name=excluded.name, provider=excluded.provider,
                    role=excluded.role, checked_at=excluded.checked_at""",
                    (origin, data["name"].strip(), data["provider"].strip(), data["role"]))
        self.reply(200, {"status": "HTTPS healthy" if online else "HTTPS unavailable"})

    def registered_server(self, data):
        if (not isinstance(data, dict) or not isinstance(data.get("ip"), str)
                or len(data["ip"]) > 45 or type(data.get("port")) is not int
                or not 1 <= data["port"] <= 65535):
            self.reply(400, {"error": "A registered server address is required."})
            return
        row = self.server.db.execute(
            "SELECT record, host_key FROM servers WHERE ip=? AND port=?",
            (data["ip"], data["port"]),
        ).fetchone()
        if row is None:
            self.reply(404, {"error": "Server is not registered."})
            return
        record, host_key = row
        if not host_key:
            self.reply(409, {"error": "Verify this server again to save its SSH host key."})
            return
        try:
            return validate(dict(json.loads(record), host_key=host_key))
        except ValueError:
            self.reply(409, {"error": "Register this server again before continuing."})

    def start_bootstrap(self, data):
        if not self.server.bootstrap_enabled:
            self.reply(403, {"error": "Docker setup is disabled on this manager."})
            return
        server = self.registered_server(data)
        if server is None:
            return
        database = self.server.db
        running = database.execute(
            "SELECT id, ip, port FROM bootstrap_jobs WHERE status='running'"
        ).fetchone()
        if running:
            if running[1:] == (server["ip"], server["port"]):
                self.reply(202, {"id": running[0]})
            else:
                self.reply(409, {"error": "A Docker setup job is already running."})
            return
        job_id = uuid4().hex
        with database:
            database.execute("""INSERT INTO bootstrap_jobs (id, ip, port, status, message)
                VALUES (?, ?, ?, 'running', 'Setting up Docker…')""",
                (job_id, server["ip"], server["port"]))
        self.server.executor.submit(bootstrap, self.server.db_path, self.server.identity, server, job_id)
        self.reply(202, {"id": job_id})

    def metrics(self, data):
        server = self.registered_server(data)
        if server is None:
            return
        try:
            result = run_ssh(server, self.server.identity, METRICS, capture=True)
            online = result.returncode == 0
            usage = read_metrics(result.stdout) if online else {}
        except (ValueError, OSError, subprocess.TimeoutExpired):
            online, usage = False, {}
        self.reply(200, {
            "status": "SSH reachable" if online else "SSH unavailable",
            "sampled_at": datetime.now(timezone.utc).isoformat(),
            **usage,
        })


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
        server.db_path = os.environ["SHARIKA_MANAGER_DB"]
        server.managed_origins = {https_origin(value.strip()) for value in
                                  os.environ.get("SHARIKA_MANAGER_MANAGED_ORIGINS", "").split(",")
                                  if value.strip()}
        server.bootstrap_enabled = os.environ.get("SHARIKA_MANAGER_ENABLE_DOCKER") == "1"
        with closing(sqlite3.connect(server.db_path)) as database, ThreadPoolExecutor(max_workers=1) as executor:
            initialize(database)
            server.db = database
            server.executor = executor
            server.serve_forever()


if __name__ == "__main__":
    main()
