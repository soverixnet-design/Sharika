"""Independent SQLite smoke test for the additive Rocket staging migration."""
from pathlib import Path
import sqlite3

root = Path(__file__).resolve().parents[2]
migration = (root / "cloudflare/migrations/0120_five_level_rocket_event.sql").read_text()
db = sqlite3.connect(":memory:")
db.execute("PRAGMA foreign_keys=ON")
db.executescript("""
CREATE TABLE sharika_rooms(id TEXT PRIMARY KEY, name TEXT NOT NULL);
CREATE TABLE sharika_users(
 auth_uid TEXT PRIMARY KEY, public_no INTEGER UNIQUE, status TEXT NOT NULL,
 coins INTEGER NOT NULL, updated_at TEXT
);
CREATE TABLE sharika_gift_transactions(
 id INTEGER PRIMARY KEY, sender_uid TEXT REFERENCES sharika_users(auth_uid),
 room_id TEXT REFERENCES sharika_rooms(id), total_coins INTEGER NOT NULL,
 request_id TEXT NOT NULL
);
CREATE TABLE sharika_wallet_ledger(
 id INTEGER PRIMARY KEY AUTOINCREMENT,auth_uid TEXT,currency TEXT,delta INTEGER,
 balance_after INTEGER,reason TEXT,request_id TEXT UNIQUE
);
CREATE TABLE sharika_admin_audit(
 id INTEGER PRIMARY KEY,actor_id TEXT,action TEXT,details_json TEXT
);
INSERT INTO sharika_rooms VALUES('12345678','Rocket test room');
INSERT INTO sharika_users(auth_uid,public_no,status,coins) VALUES
 ('sender',10000011,'active',500000000),
 ('guest-a',10000012,'active',1000),
 ('guest-b',10000013,'active',1000);
""")
db.executescript(migration)
assert db.execute("SELECT enabled FROM sharika_rocket_settings").fetchone()[0] == 0
db.execute("UPDATE sharika_rocket_settings SET enabled=1 WHERE id=1")
def contribute(tx,coins):
    db.execute("INSERT INTO sharika_gift_transactions VALUES(?,?,?,?,?)",
               (tx,"sender","12345678",coins,"request:"+str(tx)))
    db.execute(
      "INSERT OR IGNORE INTO sharika_rocket_contributions "
      "(transaction_id,room_id,campaign_id,total_coins,created_at_ms)"
      " VALUES(?,?,?,?,?)",
      (tx,"12345678",1,coins,1700000000000+tx*1000)
    )
contribute(1,1_000_000)
assert db.execute("SELECT level FROM sharika_rocket_launches").fetchall() == [(1,)]
db.execute("INSERT OR IGNORE INTO sharika_rocket_contributions "
           "(transaction_id,room_id,campaign_id,total_coins,created_at_ms)"
           " VALUES(1,'12345678',1,1000000,1700000000000)")
assert db.execute("SELECT total_coins FROM sharika_rocket_room_progress").fetchone()[0] == 1_000_000
contribute(2,19_000_000)
contribute(3,80_000_000)
assert db.execute("SELECT level FROM sharika_rocket_launches ORDER BY level").fetchall() == [
 (1,), (2,), (3,), (4,), (5,)
]
launches = db.execute("SELECT id,level,starts_at_ms,closes_at_ms,ends_at_ms,"
                      "reward_pool_coins FROM sharika_rocket_launches ORDER BY level").fetchall()
assert all(x[2]<x[3]<x[4] for x in launches)
assert all(launches[i][2]>=launches[i-1][4] for i in range(1,5))
assert db.execute("SELECT total_coins FROM sharika_rocket_room_progress").fetchone()[0] == 100_000_000
first=launches[0]
db.execute("INSERT INTO sharika_rocket_claims VALUES(?,?,?)",
           (first[0],"guest-a",first[2]+3000))
db.execute("INSERT INTO sharika_rocket_claims VALUES(?,?,?)",
           (first[0],"guest-b",first[2]+4000))
for guest in ("guest-a","guest-b"):
    db.execute("INSERT OR IGNORE INTO sharika_rocket_awards VALUES(?,?,?,?)",
               (first[0],guest,50_000,first[4]+1))
    db.execute("INSERT OR IGNORE INTO sharika_rocket_awards VALUES(?,?,?,?)",
               (first[0],guest,50_000,first[4]+1))
assert db.execute("SELECT coins FROM sharika_users WHERE auth_uid='guest-a'").fetchone()[0] == 51_000
assert db.execute("SELECT coins FROM sharika_users WHERE auth_uid='guest-b'").fetchone()[0] == 51_000
assert db.execute("SELECT COUNT(*) FROM sharika_wallet_ledger").fetchone()[0] == 2
try:
    db.execute("INSERT INTO sharika_rocket_awards VALUES(?,?,?,?)",
               (first[0],"sender",1,first[4]+1))
    raise AssertionError("Unclaimed award incorrectly allowed")
except sqlite3.IntegrityError:
    pass
db.execute("UPDATE sharika_rocket_settings SET campaign_id=2 WHERE id=1")
db.execute("INSERT INTO sharika_gift_transactions VALUES(4,'sender','12345678',1000000,'request:4')")
db.execute("INSERT INTO sharika_rocket_contributions VALUES(4,'12345678',2,1000000,1700000005000)")
assert db.execute("SELECT COUNT(*) FROM sharika_rocket_launches WHERE campaign_id=2").fetchone()[0] == 1
print("PASS: five ordered launches, one count per gift, immutable audited virtual awards and new campaign")
