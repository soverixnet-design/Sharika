#!/usr/bin/env python3
"""SQLite regression test for center-mode hosted-game sessions and wallet triggers."""
from pathlib import Path
import sqlite3
import time

ROOT = Path(__file__).resolve().parents[1]
conn = sqlite3.connect(":memory:")
conn.row_factory = sqlite3.Row
conn.execute("PRAGMA foreign_keys=ON")

conn.executescript("""
CREATE TABLE sharika_game_integrations(
  game_slug TEXT PRIMARY KEY, enabled INTEGER NOT NULL, wallet_mode TEXT NOT NULL
);
CREATE TABLE sharika_users(
  auth_uid TEXT PRIMARY KEY, status TEXT NOT NULL, minor INTEGER NOT NULL,
  coins INTEGER NOT NULL, updated_at TEXT
);
CREATE TABLE sharika_rooms(id TEXT PRIMARY KEY);
CREATE TABLE sharika_room_members(room_id TEXT NOT NULL, user_id TEXT NOT NULL,
  PRIMARY KEY(room_id,user_id));
CREATE TABLE sharika_wallet_ledger(
  auth_uid TEXT NOT NULL, currency TEXT NOT NULL, delta INTEGER NOT NULL,
  balance_after INTEGER NOT NULL, reason TEXT NOT NULL, request_id TEXT NOT NULL UNIQUE
);
CREATE TABLE sharika_game_launch_sessions(
  id TEXT PRIMARY KEY, ticket_hash TEXT NOT NULL UNIQUE,
  game_slug TEXT NOT NULL REFERENCES sharika_game_integrations(game_slug),
  auth_uid TEXT NOT NULL REFERENCES sharika_users(auth_uid),
  room_id TEXT REFERENCES sharika_rooms(id), match_id TEXT,
  expires_at INTEGER NOT NULL, consumed_at INTEGER,
  created_at TEXT NOT NULL DEFAULT(datetime('now')),
  table_id TEXT NOT NULL DEFAULT 'main' CHECK(length(table_id) BETWEEN 1 AND 40),
  game_mode TEXT NOT NULL DEFAULT 'room' CHECK(game_mode IN ('room')),
  CHECK(consumed_at IS NULL OR consumed_at>0)
);
""")

for migration in (
    ROOT / "manual-staging-migrations/20261217_create_hosted_game_sessions.sql",
    ROOT / "manual-staging-migrations/20261217_create_hosted_game_wallet_transactions.sql",
    ROOT / "manual-staging-migrations/20261217_expand_hosted_game_center_mode.sql",
):
    conn.executescript(migration.read_text(encoding="utf-8"))

now = int(time.time())
conn.execute("INSERT INTO sharika_game_integrations VALUES(?,?,?)",
             ("star-food", 1, "sharika-coins"))
conn.execute("INSERT INTO sharika_users VALUES(?,?,?,?,?)",
             ("adult-user", "active", 0, 1000, "now"))
conn.execute("INSERT INTO sharika_game_launch_sessions"
             "(id,ticket_hash,game_slug,auth_uid,room_id,expires_at,table_id,game_mode)"
             " VALUES(?,?,?,?,?,?,?,?)",
             ("launch-center", "ticket-hash-center", "star-food", "adult-user",
              None, now + 900, "main", "center"))
conn.execute("INSERT INTO sharika_hosted_game_sessions"
             "(id,launch_session_id,session_hash,game_slug,auth_uid,room_id,table_id,game_mode,created_at,expires_at)"
             " VALUES(?,?,?,?,?,?,?,?,?,?)",
             ("center-session", "launch-center", "session-hash-center", "star-food",
              "adult-user", "center", "main", "center", now, now + 1800))
assert conn.execute("SELECT consumed_at FROM sharika_game_launch_sessions WHERE id='launch-center'").fetchone()[0] == now

conn.execute("INSERT INTO sharika_hosted_game_transactions"
             "(id,session_id,game_slug,auth_uid,round_id,action,amount,request_id,created_at)"
             " VALUES(?,?,?,?,?,?,?,?,?)",
             ("debit-1", "center-session", "star-food", "adult-user", "round-1",
              "debit", 100, "star-food-debit-0001", now))
conn.execute("INSERT INTO sharika_hosted_game_transactions"
             "(id,session_id,game_slug,auth_uid,round_id,action,amount,request_id,created_at)"
             " VALUES(?,?,?,?,?,?,?,?,?)",
             ("credit-1", "center-session", "star-food", "adult-user", "round-1",
              "credit", 150, "star-food-credit-0001", now))
assert conn.execute("SELECT coins FROM sharika_users WHERE auth_uid='adult-user'").fetchone()[0] == 1050
assert [r[0] for r in conn.execute(
    "SELECT balance_after FROM sharika_hosted_game_transactions ORDER BY id"
)] == [1050, 900] or conn.execute(
    "SELECT COUNT(*) FROM sharika_hosted_game_transactions WHERE balance_after IN (900,1050)"
).fetchone()[0] == 2
assert conn.execute("SELECT COUNT(*) FROM sharika_wallet_ledger").fetchone()[0] == 2

# Center-mode sessions are not tied to a voice-room membership.
conn.execute("INSERT INTO sharika_users VALUES(?,?,?,?,?)",
             ("minor-user", "active", 1, 1000, "now"))
conn.execute("INSERT INTO sharika_game_launch_sessions"
             "(id,ticket_hash,game_slug,auth_uid,room_id,expires_at,table_id,game_mode)"
             " VALUES(?,?,?,?,?,?,?,?)",
             ("launch-minor", "ticket-hash-minor", "star-food", "minor-user",
              None, now + 900, "main", "center"))
conn.execute("INSERT INTO sharika_hosted_game_sessions"
             "(id,launch_session_id,session_hash,game_slug,auth_uid,room_id,table_id,game_mode,created_at,expires_at)"
             " VALUES(?,?,?,?,?,?,?,?,?,?)",
             ("minor-session", "launch-minor", "session-hash-minor", "star-food",
              "minor-user", "center", "main", "center", now, now + 1800))
try:
    conn.execute("INSERT INTO sharika_hosted_game_transactions"
                 "(id,session_id,game_slug,auth_uid,round_id,action,amount,request_id,created_at)"
                 " VALUES(?,?,?,?,?,?,?,?,?)",
                 ("minor-debit", "minor-session", "star-food", "minor-user", "round-2",
                  "debit", 10, "star-food-minor-0001", now))
    raise AssertionError("minor account unexpectedly passed wallet validation")
except sqlite3.IntegrityError as exc:
    assert "hosted_game_session_invalid" in str(exc)

# A room-mode session still requires actual room membership.
conn.execute("INSERT INTO sharika_rooms VALUES('room-12345678')")
conn.execute("INSERT INTO sharika_room_members VALUES('room-12345678','adult-user')")
conn.execute("INSERT INTO sharika_game_launch_sessions"
             "(id,ticket_hash,game_slug,auth_uid,room_id,expires_at,table_id,game_mode)"
             " VALUES(?,?,?,?,?,?,?,?)",
             ("launch-room", "ticket-hash-room", "star-food", "adult-user",
              "room-12345678", now + 900, "main", "room"))
conn.execute("INSERT INTO sharika_hosted_game_sessions"
             "(id,launch_session_id,session_hash,game_slug,auth_uid,room_id,table_id,game_mode,created_at,expires_at)"
             " VALUES(?,?,?,?,?,?,?,?,?,?)",
             ("room-session", "launch-room", "session-hash-room", "star-food",
              "adult-user", "room-12345678", "main", "room", now, now + 1800))
conn.execute("INSERT INTO sharika_hosted_game_transactions"
             "(id,session_id,game_slug,auth_uid,round_id,action,amount,request_id,created_at)"
             " VALUES(?,?,?,?,?,?,?,?,?)",
             ("room-debit", "room-session", "star-food", "adult-user", "round-room",
              "debit", 50, "star-food-room-0001", now))
assert conn.execute("SELECT coins FROM sharika_users WHERE auth_uid='adult-user'").fetchone()[0] == 1000

# The game-engine session store also accepts center-mode sessions.
conn.executescript("""
CREATE TABLE sharika_app_game_sessions(
  id TEXT PRIMARY KEY, token_hash TEXT NOT NULL UNIQUE, game_slug TEXT NOT NULL,
  auth_uid TEXT NOT NULL, room_id TEXT NOT NULL, table_id TEXT NOT NULL,
  game_mode TEXT NOT NULL CHECK(game_mode='room'),
  created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, revoked_at INTEGER
);
CREATE INDEX idx_sharika_app_sessions_expiry ON sharika_app_game_sessions(expires_at,revoked_at);
CREATE INDEX idx_sharika_app_sessions_user ON sharika_app_game_sessions(auth_uid,expires_at);
""")
conn.executescript((ROOT / "hosted-games-recovered/migrations/20261217_expand_sharika_app_game_sessions_center_mode.sql").read_text(encoding="utf-8"))
conn.execute("INSERT INTO sharika_app_game_sessions"
             "(id,token_hash,game_slug,auth_uid,room_id,table_id,game_mode,created_at,expires_at)"
             " VALUES(?,?,?,?,?,?,?,?,?)",
             ("app-center", "app-token-hash", "star-food", "adult-user",
              "center", "main", "center", now, now + 1800))
assert conn.execute("SELECT game_mode FROM sharika_app_game_sessions WHERE id='app-center'").fetchone()[0] == "center"

print("hosted game center-mode migration and Sharika wallet ledger checks passed")
