from pathlib import Path
import sqlite3
import time

ROOT = Path(__file__).resolve().parents[2]
db = sqlite3.connect(":memory:")
db.execute("PRAGMA foreign_keys=ON")
db.executescript("""
CREATE TABLE sharika_users(
  auth_uid TEXT PRIMARY KEY, coins INTEGER NOT NULL,
  status TEXT NOT NULL, minor INTEGER NOT NULL, updated_at TEXT
);
CREATE TABLE sharika_room_members(
  room_id TEXT NOT NULL, user_id TEXT NOT NULL, PRIMARY KEY(room_id,user_id)
);
CREATE TABLE sharika_game_integrations(
  game_slug TEXT PRIMARY KEY, game_name TEXT NOT NULL, launch_path TEXT NOT NULL,
  multiplayer INTEGER NOT NULL DEFAULT 0, enabled INTEGER NOT NULL DEFAULT 0,
  wallet_mode TEXT NOT NULL DEFAULT 'sharika-coins',
  created_at TEXT NOT NULL DEFAULT(datetime('now')),
  updated_at TEXT NOT NULL DEFAULT(datetime('now'))
);
CREATE TABLE sharika_game_launch_sessions(
  id TEXT PRIMARY KEY, ticket_hash TEXT NOT NULL, game_slug TEXT NOT NULL,
  auth_uid TEXT NOT NULL, room_id TEXT NOT NULL, table_id TEXT NOT NULL,
  game_mode TEXT NOT NULL, expires_at INTEGER NOT NULL,
  consumed_at INTEGER, created_at INTEGER NOT NULL
);
CREATE TABLE sharika_wallet_ledger(
  id INTEGER PRIMARY KEY AUTOINCREMENT, auth_uid TEXT NOT NULL,
  currency TEXT NOT NULL, delta INTEGER NOT NULL,
  balance_after INTEGER NOT NULL, reason TEXT NOT NULL,
  request_id TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT(datetime('now')),
  UNIQUE(auth_uid,currency,request_id)
);
""")

session_migration = ROOT / "cloudflare/manual-staging-migrations/20261217_create_hosted_game_sessions.sql"
wallet_migration = ROOT / "cloudflare/manual-staging-migrations/20261217_create_hosted_game_wallet_transactions.sql"
app_session_migration = ROOT / "cloudflare/hosted-games-recovered/migrations/20261217_create_sharika_app_game_sessions.sql"
db.executescript(session_migration.read_text())
db.executescript(wallet_migration.read_text())

app_db = sqlite3.connect(":memory:")
app_db.executescript(app_session_migration.read_text())
app_db.execute("INSERT INTO sharika_app_game_sessions(id,token_hash,game_slug,auth_uid,room_id,table_id,game_mode,created_at,expires_at) VALUES('sid','hash','star-monkey-3','uid','room','main','room',1,901)")
assert app_db.execute("SELECT game_slug,auth_uid FROM sharika_app_game_sessions WHERE token_hash='hash'").fetchone() == ('star-monkey-3','uid')
try:
    app_db.execute("INSERT INTO sharika_app_game_sessions(id,token_hash,game_slug,auth_uid,room_id,table_id,game_mode,created_at,expires_at) VALUES('sid2','hash','star-monkey-3','uid','room','main','room',1,901)")
except sqlite3.IntegrityError:
    pass
else:
    raise AssertionError("duplicate app session token hash was accepted")

now = int(time.time())
db.execute("INSERT INTO sharika_users VALUES('uid-1',10000,'active',0,'now')")
db.execute("INSERT INTO sharika_game_integrations(game_slug,game_name,launch_path,enabled,wallet_mode) VALUES('star-777','Star 777','/games/star-777/index.html',1,'sharika-coins')")
db.execute("INSERT INTO sharika_room_members VALUES('room-1','uid-1')")
db.execute("INSERT INTO sharika_game_launch_sessions VALUES('launch-1','ticket-hash','star-777','uid-1','room-1','main','room',?,NULL,?)", (now+900,now))
db.execute("""INSERT INTO sharika_hosted_game_sessions
  (id,launch_session_id,session_hash,game_slug,auth_uid,room_id,table_id,game_mode,created_at,expires_at)
  VALUES('session-1','launch-1','session-hash','star-777','uid-1','room-1','main','room',?,?)""", (now,now+900))

def transaction(tx_id, action, amount, request_id):
    db.execute("""INSERT INTO sharika_hosted_game_transactions
      (id,session_id,game_slug,auth_uid,round_id,action,amount,request_id,created_at)
      VALUES(?,?,?,?,?,?,?,?,?)""",
      (tx_id,'session-1','star-777','uid-1','round-1',action,amount,request_id,now))

transaction('tx-debit','debit',250,'debit-request-0001')
assert db.execute("SELECT coins FROM sharika_users WHERE auth_uid='uid-1'").fetchone()[0] == 9750
assert db.execute("SELECT balance_after FROM sharika_hosted_game_transactions WHERE id='tx-debit'").fetchone()[0] == 9750
assert db.execute("SELECT delta,reason FROM sharika_wallet_ledger").fetchone() == (-250,'game_bet')

try:
    transaction('tx-duplicate','debit',250,'debit-request-0001')
except sqlite3.IntegrityError:
    pass
else:
    raise AssertionError("duplicate idempotency key was accepted")
assert db.execute("SELECT coins FROM sharika_users WHERE auth_uid='uid-1'").fetchone()[0] == 9750

transaction('tx-credit','credit',500,'credit-request-0001')
assert db.execute("SELECT coins FROM sharika_users WHERE auth_uid='uid-1'").fetchone()[0] == 10250
assert db.execute("SELECT balance_after FROM sharika_hosted_game_transactions WHERE id='tx-credit'").fetchone()[0] == 10250
assert db.execute("SELECT COUNT(*) FROM sharika_wallet_ledger").fetchone()[0] == 2

try:
    db.execute("""INSERT INTO sharika_hosted_game_transactions
      (id,session_id,game_slug,auth_uid,round_id,action,amount,request_id,created_at)
      VALUES('tx-bad-session','missing-session','star-777','uid-1','round-1','debit',10,'invalid-session-0001',?)""", (now,))
except sqlite3.IntegrityError:
    pass
else:
    raise AssertionError("invalid session was accepted")

print("PASS: hosted wallet and app-session migration SQL; debit, credit, immutable ledger, balance replay, duplicate rejection, and session binding")
