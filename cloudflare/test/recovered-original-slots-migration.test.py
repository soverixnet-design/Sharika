import sqlite3
from pathlib import Path

path = Path(__file__).parents[1] / "migrations" / "0146_recovered_original_slots.sql"
db = sqlite3.connect(":memory:")
db.execute("PRAGMA foreign_keys=ON")
db.executescript("""
CREATE TABLE sharika_users(auth_uid TEXT PRIMARY KEY,status TEXT NOT NULL,minor INTEGER NOT NULL DEFAULT 0,coins INTEGER NOT NULL DEFAULT 0,updated_at TEXT);
CREATE TABLE sharika_wallet_ledger(id INTEGER PRIMARY KEY AUTOINCREMENT,auth_uid TEXT NOT NULL,currency TEXT NOT NULL,delta INTEGER NOT NULL,balance_after INTEGER NOT NULL,reason TEXT NOT NULL,request_id TEXT NOT NULL UNIQUE);
""")
db.executescript(path.read_text())
db.execute("INSERT INTO sharika_users(auth_uid,status,minor,coins) VALUES('u1','active',0,100000)")
db.execute("""INSERT INTO sharika_recovered_original_slot_spins
 (game_slug,user_uid,request_id,bet,payout,seed_hex,commit_sha256,result_json)
 VALUES('blackbeard','u1','slot-request-0001',200,700,?,?,?)""",
 ("a"*64,"b"*64,'{"round":{"total":700},"seed_hex":"'+"a"*64+'","commit_sha256":"'+"b"*64+'"}'))
assert db.execute("SELECT coins FROM sharika_users WHERE auth_uid='u1'").fetchone()[0] == 100500
assert db.execute("SELECT COUNT(*) FROM sharika_wallet_ledger WHERE auth_uid='u1'").fetchone()[0] == 2
try:
 db.execute("""INSERT INTO sharika_recovered_original_slot_spins
  (game_slug,user_uid,request_id,bet,seed_hex,commit_sha256,result_json)
  VALUES('gateszagros','u1','slot-request-invalid',150,?,?,?)""",
  ("c"*64,"d"*64,'{"round":{"total":0}}'))
 raise AssertionError("invalid configured stake was accepted")
except sqlite3.IntegrityError as e:
 assert "recovered_original_slot_invalid_bet" in str(e)
db.execute("INSERT INTO sharika_users(auth_uid,status,minor,coins) VALUES('u2','active',1,1000)")
try:
 db.execute("""INSERT INTO sharika_recovered_original_slot_spins
  (game_slug,user_uid,request_id,bet,seed_hex,commit_sha256,result_json)
  VALUES('blackbeard','u2','slot-request-minor',100,?,?,?)""",
  ("e"*64,"f"*64,'{"round":{"total":0}}'))
 raise AssertionError("minor account was accepted")
except sqlite3.IntegrityError as e:
 assert "recovered_original_slot_user_ineligible" in str(e)
assert db.execute("SELECT coins FROM sharika_users WHERE auth_uid='u2'").fetchone()[0] == 1000
db.execute("INSERT INTO sharika_users(auth_uid,status,minor,coins) VALUES('u3','active',0,50)")
try:
 db.execute("""INSERT INTO sharika_recovered_original_slot_spins
  (game_slug,user_uid,request_id,bet,payout,seed_hex,commit_sha256,result_json)
  VALUES('blackbeard','u3','slot-request-no-funds',100,0,?,?,?)""",
  ("1"*64,"2"*64,'{"round":{"total":0}}'))
 raise AssertionError("insufficient wallet balance was accepted")
except sqlite3.IntegrityError as e:
 assert "recovered_original_slot_insufficient_coins" in str(e)
assert db.execute("SELECT coins FROM sharika_users WHERE auth_uid='u3'").fetchone()[0] == 50
assert db.execute("SELECT COUNT(*) FROM sharika_recovered_original_slot_spins WHERE user_uid='u3'").fetchone()[0] == 0
assert db.execute("SELECT COUNT(*) FROM sharika_wallet_ledger WHERE auth_uid='u3'").fetchone()[0] == 0
print("PASS: atomic slot stake debit and payout, configured bet enforcement, minor-account block, and insufficient-funds rollback")
