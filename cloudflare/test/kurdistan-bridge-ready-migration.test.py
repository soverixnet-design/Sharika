"""Validate the score-only Kurdistan Bridge staging adapter activation."""
from pathlib import Path
import sqlite3

root=Path(__file__).resolve().parents[1]
sql=(root/'migrations'/'staging'/'0151_kurdistan_bridge_adapter_ready.sql').read_text()
db=sqlite3.connect(':memory:')
db.executescript("""
CREATE TABLE sharika_game_catalog(
 id TEXT PRIMARY KEY, enabled INTEGER NOT NULL DEFAULT 1,
 updated_at TEXT NOT NULL DEFAULT(datetime('now')));
CREATE TABLE sharika_center_publishing(
 id TEXT PRIMARY KEY, kind TEXT NOT NULL, title TEXT NOT NULL,
 published INTEGER NOT NULL DEFAULT 0, sort_order INTEGER NOT NULL DEFAULT 0,
 updated_by TEXT, updated_at TEXT NOT NULL DEFAULT(datetime('now')));
CREATE TABLE sharika_game_integrations(
 game_slug TEXT PRIMARY KEY, game_name TEXT NOT NULL, launch_path TEXT NOT NULL,
 multiplayer INTEGER NOT NULL DEFAULT 0, enabled INTEGER NOT NULL DEFAULT 0,
 wallet_mode TEXT NOT NULL DEFAULT 'sharika-coins',
 created_at TEXT NOT NULL DEFAULT(datetime('now')),
 updated_at TEXT NOT NULL DEFAULT(datetime('now')));
CREATE TABLE sharika_game_license_products(
 game_id TEXT PRIMARY KEY, provider TEXT NOT NULL DEFAULT 'sharika',
 version TEXT NOT NULL DEFAULT '1.0.0', launch_path TEXT, adapter_key TEXT,
 wallet_mode TEXT NOT NULL DEFAULT 'pending',
 license_enforced INTEGER NOT NULL DEFAULT 1, adapter_state TEXT NOT NULL DEFAULT 'pending_adapter',
 readiness_note TEXT NOT NULL DEFAULT 'Awaiting adapter and runtime verification',
 created_at TEXT NOT NULL DEFAULT(datetime('now')),
 updated_at TEXT NOT NULL DEFAULT(datetime('now')));
CREATE TABLE sharika_wallet_ledger(auth_uid TEXT,delta INTEGER,reason TEXT);
INSERT INTO sharika_game_catalog(id,enabled) VALUES('kurdistanbridge',0);
INSERT INTO sharika_center_publishing(id,kind,title,published,sort_order)
 VALUES('kurdistanbridge','game','Kurdistan Bridge',0,114);
INSERT INTO sharika_game_license_products(game_id,adapter_state,wallet_mode)
 VALUES('kurdistanbridge','pending_adapter','pending');
""")
db.executescript(sql)
db.executescript(sql)
assert db.execute("SELECT enabled FROM sharika_game_catalog WHERE id='kurdistanbridge'").fetchone()==(1,)
assert db.execute("SELECT published FROM sharika_center_publishing WHERE id='kurdistanbridge'").fetchone()==(1,)
assert db.execute("SELECT launch_path,enabled,wallet_mode FROM sharika_game_integrations WHERE game_slug='kurdistanbridge'").fetchone()==(
 '/games/kurdistanbridge/index.html',1,'sharika-coins')
assert db.execute("SELECT launch_path,adapter_key,wallet_mode,license_enforced,adapter_state FROM sharika_game_license_products WHERE game_id='kurdistanbridge'").fetchone()==(
 '/games/kurdistanbridge/index.html','kurdistan-bridge-server-replay-v1','none',0,'ready_for_qa')
assert db.execute('SELECT COUNT(*) FROM sharika_wallet_ledger').fetchone()==(0,)
print('Kurdistan Bridge staging migration: idempotent score-only adapter activation; no wallet ledger writes')
