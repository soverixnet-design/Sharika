import sqlite3
import time
from pathlib import Path

db=sqlite3.connect(":memory:")
db.execute("PRAGMA foreign_keys=ON")
db.executescript("""
CREATE TABLE sharika_users(auth_uid TEXT PRIMARY KEY,status TEXT NOT NULL,minor INTEGER NOT NULL DEFAULT 0,coins INTEGER NOT NULL DEFAULT 0,updated_at TEXT);
CREATE TABLE sharika_wallet_ledger(id INTEGER PRIMARY KEY AUTOINCREMENT,auth_uid TEXT NOT NULL,currency TEXT NOT NULL,delta INTEGER NOT NULL,balance_after INTEGER NOT NULL,reason TEXT NOT NULL,request_id TEXT NOT NULL UNIQUE);
""")
migration=Path(__file__).parents[1]/"migrations"/"0149_recovered_ocean_hunter.sql"
db.executescript(migration.read_text())
db.executemany("INSERT INTO sharika_users(auth_uid,status,minor,coins) VALUES(?,?,?,?)",[
 ("p1","active",0,10000),("minor","active",1,10000)
])
now=int(time.time()*1000)
db.execute("""INSERT INTO sharika_ocean_hunter_sessions(user_uid,table_id,seed_hex,next_spawn_ms,next_boss_ms)
 VALUES('p1','normal',?,?,?)""",("a"*64,now-1,now+38000))
db.execute("""INSERT INTO sharika_ocean_hunter_fish(user_uid,uid,fish_id,mult,path_json,t0_ms,dur_ms,created_seq)
 VALUES('p1',1,'clownfish',2,'[0,100,100,100,200,100,300,100]',?,?,1)""",(now-1000,10000))

def shot(uid,shot_id,amount,fired,request_id):
 return db.execute("""INSERT INTO sharika_ocean_hunter_shots
 (shot_id,user_uid,amount,table_id,angle,lock_uid,fired_ms,request_id)
 VALUES(?,?,?,'normal',0,1,?,?)""",(shot_id,uid,amount,fired,request_id))

shot("p1","ocean-shot-0001",100,now,"ocean-request-0001")
assert db.execute("SELECT coins FROM sharika_users WHERE auth_uid='p1'").fetchone()[0]==9900
try:
 shot("p1","ocean-shot-bad01",150,now,"ocean-request-bad01")
 raise AssertionError("invalid Ocean Hunter stake was accepted")
except sqlite3.IntegrityError as exc:
 assert "ocean_invalid_bet" in str(exc)
try:
 shot("minor","ocean-shot-minor1",100,now,"ocean-request-minor1")
 raise AssertionError("minor account shot was accepted")
except sqlite3.IntegrityError as exc:
 assert "ocean_user_ineligible" in str(exc)

db.execute("""UPDATE sharika_ocean_hunter_fish SET status='caught',caught_by_shot_id='ocean-shot-0001'
 WHERE user_uid='p1' AND uid=1 AND status='active'""")
db.execute("""UPDATE sharika_ocean_hunter_shots SET status='caught',fish_uid=1,payout=200,
 settled_at=datetime('now') WHERE shot_id='ocean-shot-0001'""")
assert db.execute("SELECT coins FROM sharika_users WHERE auth_uid='p1'").fetchone()[0]==10100
assert db.execute("SELECT COUNT(*) FROM sharika_ocean_hunter_records").fetchone()[0]==1

shot("p1","ocean-shot-0002",100,now,"ocean-request-0002")
try:
 db.execute("""UPDATE sharika_ocean_hunter_shots SET status='caught',fish_uid=1,payout=200,
  settled_at=datetime('now') WHERE shot_id='ocean-shot-0002'""")
 raise AssertionError("a second shot claimed the same fish")
except sqlite3.IntegrityError as exc:
 assert "ocean_fish_claim_lost" in str(exc)
assert db.execute("SELECT coins FROM sharika_users WHERE auth_uid='p1'").fetchone()[0]==10000

shot("p1","ocean-shot-exp01",100,now-15000,"ocean-request-exp01")
db.execute("""UPDATE sharika_ocean_hunter_shots SET status='expired',settled_at=datetime('now')
 WHERE shot_id='ocean-shot-exp01'""")
assert db.execute("SELECT coins FROM sharika_users WHERE auth_uid='p1'").fetchone()[0]==10000
ledger=db.execute("SELECT delta FROM sharika_wallet_ledger WHERE auth_uid='p1' ORDER BY id").fetchall()
assert ledger==[(-100,),(200,),(-100,),( -100,),(100,)]
print("PASS: Ocean Hunter table stake validation, adult-account gate, atomic fish claim, one-time catch payout and delayed shot refund")
