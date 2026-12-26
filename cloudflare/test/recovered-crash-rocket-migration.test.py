import sqlite3
import time
from pathlib import Path

db=sqlite3.connect(":memory:")
db.execute("PRAGMA foreign_keys=ON")
db.executescript("""
CREATE TABLE sharika_users(auth_uid TEXT PRIMARY KEY,status TEXT NOT NULL,minor INTEGER NOT NULL DEFAULT 0,coins INTEGER NOT NULL DEFAULT 0,updated_at TEXT);
CREATE TABLE sharika_wallet_ledger(id INTEGER PRIMARY KEY AUTOINCREMENT,auth_uid TEXT NOT NULL,currency TEXT NOT NULL,delta INTEGER NOT NULL,balance_after INTEGER NOT NULL,reason TEXT NOT NULL,request_id TEXT NOT NULL UNIQUE);
""")
migration=Path(__file__).parents[1]/"migrations"/"0148_recovered_crashrocket_wallet.sql"
db.executescript(migration.read_text())
db.execute("UPDATE sharika_crashrocket_jackpot SET coins=1000 WHERE id=1")
db.executemany("INSERT INTO sharika_users(auth_uid,status,minor,coins) VALUES(?,?,?,?)",[
 ("p1","active",0,100000),("p2","active",0,100000),("minor","active",1,100000)
])
now=int(time.time()*1000)
db.execute("""INSERT INTO sharika_crashrocket_rounds
(id,round_no,starts_ms,bet_closes_ms,fly_event_ms,flight_ms,jackpot_trigger_ms,crash_at_ms,result_ready_ms,closes_ms,seed_hex,commit_sha256,crash_cents)
VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)""",
("crashrocket:1",1,now-1000,now+1000,now+2000,now+3000,now+5000,now+8000,now+8250,now+14000,"a"*64,"b"*64,2000))

def bet(uid,slot,amount,rid):
 db.execute("""INSERT INTO sharika_crashrocket_bets(round_id,round_no,user_uid,slot,amount,request_id)
 VALUES('crashrocket:1',1,?,?,?,?)""",(uid,slot,amount,rid))

bet("p1",0,1000,"crash-bet-p1-0001")
bet("p2",0,5000,"crash-bet-p2-0001")
assert db.execute("SELECT coins FROM sharika_users WHERE auth_uid='p1'").fetchone()[0]==99000
assert db.execute("SELECT coins FROM sharika_users WHERE auth_uid='p2'").fetchone()[0]==95000
assert db.execute("SELECT coins FROM sharika_users WHERE auth_uid='minor'").fetchone()[0]==100000
try:
 bet("minor",0,100,"crash-minor-0001")
 raise AssertionError("minor account wager was accepted")
except sqlite3.IntegrityError as exc:
 assert "crashrocket_user_ineligible" in str(exc)

time.sleep(3.1)
db.execute("UPDATE sharika_crashrocket_rounds SET jackpot_prepared=1 WHERE id='crashrocket:1'")
assert db.execute("SELECT jackpot_balance FROM sharika_crashrocket_rounds WHERE id='crashrocket:1'").fetchone()[0]==1000
assert db.execute("SELECT coins FROM sharika_crashrocket_jackpot WHERE id=1").fetchone()[0]==1060

time.sleep(2.1)
db.execute("UPDATE sharika_crashrocket_rounds SET jackpot_awarded=1 WHERE id='crashrocket:1'")
assert db.execute("SELECT jackpot_total,jackpot_winners FROM sharika_crashrocket_rounds WHERE id='crashrocket:1'").fetchone()==(100,2)
assert db.execute("SELECT coins FROM sharika_crashrocket_jackpot WHERE id=1").fetchone()[0]==955
assert db.execute("SELECT coins FROM sharika_users WHERE auth_uid='p1'").fetchone()[0]==99017
assert db.execute("SELECT coins FROM sharika_users WHERE auth_uid='p2'").fetchone()[0]==95088

db.execute("""UPDATE sharika_crashrocket_bets SET status='cashed',cashout_mult_cents=110,payout=1100,
 settled_at=datetime('now') WHERE user_uid='p1' AND round_id='crashrocket:1'""")
assert db.execute("SELECT coins FROM sharika_users WHERE auth_uid='p1'").fetchone()[0]==100117

time.sleep(3.1)
db.execute("""UPDATE sharika_crashrocket_bets SET status='lost',settled_at=datetime('now')
 WHERE user_uid='p2' AND round_id='crashrocket:1' AND status='accepted'""")
assert db.execute("SELECT status FROM sharika_crashrocket_bets WHERE user_uid='p2'").fetchone()[0]=='lost'
assert db.execute("SELECT coins FROM sharika_users WHERE auth_uid='p2'").fetchone()[0]==95088
p1ledger=db.execute("SELECT delta FROM sharika_wallet_ledger WHERE auth_uid='p1' ORDER BY id").fetchall()
p2ledger=db.execute("SELECT delta FROM sharika_wallet_ledger WHERE auth_uid='p2' ORDER BY id").fetchall()
assert p1ledger==[(-1000,),(17,),(1100,)]
assert p2ledger==[(-5000,),(88,)]
# A crash exactly at 10.01x must still permit the jackpot event at that same timestamp.
db.execute("""INSERT INTO sharika_crashrocket_rounds
(id,round_no,starts_ms,bet_closes_ms,fly_event_ms,flight_ms,jackpot_trigger_ms,crash_at_ms,result_ready_ms,closes_ms,seed_hex,commit_sha256,crash_cents)
VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)""",
("crashrocket:3",3,now-100_000,now-90_000,now-80_000,now-70_000,now-50_000,now-50_000,now-49_000,now-40_000,"c"*64,"d"*64,1001))
assert db.execute("SELECT jackpot_trigger_ms=crash_at_ms FROM sharika_crashrocket_rounds WHERE id='crashrocket:3'").fetchone()[0]==1

print("PASS: Crash Rocket D1 stake debit, adult-account gate, 1% pool contribution, pre-round 10% jackpot split, cashout credit and crash loss")
