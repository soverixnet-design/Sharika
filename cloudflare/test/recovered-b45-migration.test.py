import sqlite3
import time
from pathlib import Path

sql_path = Path(__file__).parents[1] / "migrations" / "0147_recovered_b45_wallet.sql"
db = sqlite3.connect(":memory:")
db.execute("PRAGMA foreign_keys=ON")
db.executescript("""
CREATE TABLE sharika_users(
 auth_uid TEXT PRIMARY KEY,status TEXT NOT NULL,minor INTEGER NOT NULL DEFAULT 0,
 coins INTEGER NOT NULL DEFAULT 0,updated_at TEXT
);
CREATE TABLE sharika_wallet_ledger(
 id INTEGER PRIMARY KEY AUTOINCREMENT,auth_uid TEXT NOT NULL,currency TEXT NOT NULL,
 delta INTEGER NOT NULL,balance_after INTEGER NOT NULL,reason TEXT NOT NULL,request_id TEXT NOT NULL UNIQUE
);
""")
db.executescript(sql_path.read_text())

def user(uid, coins=100_000, minor=0):
 db.execute("INSERT INTO sharika_users(auth_uid,status,minor,coins) VALUES(?,?,?,?)",(uid,"active",minor,coins))

def make_round(number, outcome):
 now=int(time.time()*1000)
 values=(f"b45:{number}",number,now-1000,now+1000,now+2000,now+7000,now+8000,now+12000,
         "a"*64,"b"*64,outcome)
 db.execute("""INSERT INTO sharika_b45_rounds
 (id,round_no,starts_ms,bet_closes_ms,draw_ms,pick_closes_ms,result_ms,closes_ms,
  seed_hex,commit_sha256,outcome_json) VALUES(?,?,?,?,?,?,?,?,?,?,?)""",values)

def bet(uid, number, target, amount, request_id):
 return db.execute("""INSERT INTO sharika_b45_bets
 (round_no,round_id,user_uid,target,amount,request_id) VALUES(?,?,?,?,?,?)""",
 (number,f"b45:{number}",uid,target,amount,request_id))

user("player",100_000)
make_round(1,'{"spot":"chest","bonus":{"kind":"chest"}}')
bet("player",1,"chest",500,"b45-request-0001")
assert db.execute("SELECT coins FROM sharika_users WHERE auth_uid='player'").fetchone()[0]==99_500
assert db.execute("SELECT delta FROM sharika_wallet_ledger WHERE auth_uid='player'").fetchone()[0]==-500

try:
 bet("player",1,"chest",700,"b45-invalid-chip-01")
 raise AssertionError("invalid B45 chip was accepted")
except sqlite3.IntegrityError as exc:
 assert "CHECK constraint" in str(exc)

user("minor",100_000,minor=1)
try:
 bet("minor",1,"chest",500,"b45-minor-0001")
 raise AssertionError("minor account wager was accepted")
except sqlite3.IntegrityError as exc:
 assert "b45_user_ineligible" in str(exc)

time.sleep(2.1)
db.execute("INSERT INTO sharika_b45_picks(round_id,user_uid,choice) VALUES('b45:1','player',17)")
assert db.execute("SELECT choice FROM sharika_b45_picks WHERE round_id='b45:1' AND user_uid='player'").fetchone()[0]==17
try:
 db.execute("INSERT INTO sharika_b45_picks(round_id,user_uid,choice) VALUES('b45:1','player',18)")
 raise AssertionError("second B45 pick was accepted")
except sqlite3.IntegrityError:
 pass

time.sleep(6.1)
bet_id=db.execute("SELECT id FROM sharika_b45_bets WHERE user_uid='player'").fetchone()[0]
db.execute("""UPDATE sharika_b45_bets SET status='settled',payout=5000,
 result_json='{"result":{"spot":"chest"}}',settled_at=datetime('now') WHERE id=?""",(bet_id,))
assert db.execute("SELECT coins FROM sharika_users WHERE auth_uid='player'").fetchone()[0]==104_500
ledger=db.execute("SELECT delta FROM sharika_wallet_ledger WHERE auth_uid='player' ORDER BY id").fetchall()
assert ledger==[(-500,),(5000,)]
print("PASS: B45 isolated migration, exact chip validation, minor-account block, one-time bonus pick, atomic wallet debit and payout ledger")
