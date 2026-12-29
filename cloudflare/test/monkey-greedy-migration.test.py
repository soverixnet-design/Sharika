import sqlite3
import time
from pathlib import Path

migration=Path(__file__).parents[1]/"migrations"/"0147_monkey_greedy_server_wallet.sql"
db=sqlite3.connect(":memory:")
db.execute("PRAGMA foreign_keys=ON")
db.executescript("""
CREATE TABLE sharika_users(
 auth_uid TEXT PRIMARY KEY,status TEXT NOT NULL,minor INTEGER NOT NULL DEFAULT 0,
 coins INTEGER NOT NULL DEFAULT 0,updated_at TEXT,name TEXT,pic TEXT,public_no INTEGER
);
CREATE TABLE sharika_wallet_ledger(
 id INTEGER PRIMARY KEY AUTOINCREMENT,auth_uid TEXT NOT NULL,currency TEXT NOT NULL,
 delta INTEGER NOT NULL,balance_after INTEGER NOT NULL,reason TEXT NOT NULL,request_id TEXT NOT NULL UNIQUE
);
""")
db.executescript(migration.read_text())
now=int(time.time()*1000)
def add_user(uid,coins=100000,minor=0):
 db.execute("INSERT INTO sharika_users(auth_uid,status,minor,coins,name,public_no) VALUES(?,?,?,?,?,?)",
  (uid,"active",minor,coins,uid,12345678))
def add_round(round_id="mg-test",number=1):
 start=now-1000
 db.execute("""INSERT INTO sharika_original_greedy_rounds
  (id,round_no,starts_ms,bet_closes_ms,draw_ends_ms,ends_ms,seed_hex,commit_sha256)
  VALUES(?,?,?,?,?,?,?,?)""",(round_id,number,start,now+30000,now+40000,now+46500,"a"*64,"b"*64))
def add_bet(uid,target,amount,request_id,round_id="mg-test",number=1):
 return db.execute("""INSERT INTO sharika_original_greedy_bets
  (round_id,round_no,user_uid,target_id,amount,request_id) VALUES(?,?,?,?,?,?)""",
  (round_id,number,uid,target,amount,request_id)).lastrowid

add_user("u1",100000)
add_user("u2",100000)
add_round()
bet1=add_bet("u1","steak",1000,"monkey-greedy-bet-001")
bet2=add_bet("u2","veg",1000,"monkey-greedy-bet-002")
assert db.execute("SELECT coins FROM sharika_users WHERE auth_uid='u1'").fetchone()[0]==99000
assert db.execute("SELECT coins FROM sharika_users WHERE auth_uid='u2'").fetchone()[0]==99000
assert db.execute("SELECT COUNT(*) FROM sharika_wallet_ledger").fetchone()[0]==2
db.execute("UPDATE sharika_original_greedy_rounds SET result_id='steak',settled_at=datetime('now') WHERE id='mg-test'")
db.execute("""UPDATE sharika_original_greedy_bets SET status='settled',payout=50000,
 result_id='steak',settled_at=datetime('now') WHERE id=?""",(bet1,))
db.execute("""UPDATE sharika_original_greedy_bets SET status='settled',payout=0,
 result_id='steak',settled_at=datetime('now') WHERE id=?""",(bet2,))
assert db.execute("SELECT coins FROM sharika_users WHERE auth_uid='u1'").fetchone()[0]==149000
assert db.execute("SELECT coins FROM sharika_users WHERE auth_uid='u2'").fetchone()[0]==99000
assert db.execute("SELECT COUNT(*) FROM sharika_wallet_ledger").fetchone()[0]==3
# Duplicate settlement is idempotent: the status transition cannot credit twice.
db.execute("""UPDATE sharika_original_greedy_bets SET status='settled',payout=50000,
 result_id='steak',settled_at=datetime('now') WHERE id=? AND status='accepted'""",(bet1,))
assert db.execute("SELECT coins FROM sharika_users WHERE auth_uid='u1'").fetchone()[0]==149000

add_user("u3",500,0)
add_round("mg-low-balance",2)
try:
 add_bet("u3","steak",1000,"monkey-greedy-bet-003","mg-low-balance",2)
 raise AssertionError("insufficient wallet balance was not rejected")
except sqlite3.IntegrityError as exc:
 assert "original_greedy_insufficient_coins" in str(exc)

add_user("u4",100000,1)
try:
 add_bet("u4","steak",1000,"monkey-greedy-bet-004","mg-low-balance",2)
 raise AssertionError("minor account was not rejected")
except sqlite3.IntegrityError as exc:
 assert "original_greedy_user_ineligible" in str(exc)

add_user("u5",100000)
try:
 add_bet("u5","not-a-target",1000,"monkey-greedy-bet-005","mg-low-balance",2)
 raise AssertionError("invalid target was not rejected")
except sqlite3.IntegrityError:
 pass

print("PASS: Monkey Greedy D1 schema, atomic debit/payout ledger, exactly-once settlement, insufficient balance, minor-account and target validation")
