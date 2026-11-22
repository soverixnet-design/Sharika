"""Atomic, disabled-by-default virtual coin Red Envelope SQL regression checks."""
from pathlib import Path
import sqlite3

root=Path(__file__).resolve().parents[1]
db=sqlite3.connect(":memory:")
db.execute("PRAGMA foreign_keys=ON")
db.executescript("""
CREATE TABLE sharika_users (
 auth_uid TEXT PRIMARY KEY,coins INTEGER NOT NULL CHECK(coins>=0),
 status TEXT NOT NULL DEFAULT 'active',updated_at TEXT
);
CREATE TABLE sharika_rooms(id TEXT PRIMARY KEY,owner_id TEXT);
CREATE TABLE sharika_room_members(room_id TEXT,user_id TEXT,PRIMARY KEY(room_id,user_id));
CREATE TABLE sharika_wallet_ledger (
 id INTEGER PRIMARY KEY AUTOINCREMENT,auth_uid TEXT,currency TEXT,delta INTEGER NOT NULL,
 balance_after INTEGER,reason TEXT,request_id TEXT,
 UNIQUE(auth_uid,currency,request_id)
);
INSERT INTO sharika_users(auth_uid,coins) VALUES
 ('sender',10000),('guest1',0),('guest2',0),('guest3',0);
INSERT INTO sharika_rooms VALUES('10000001','sender');
INSERT INTO sharika_room_members VALUES
 ('10000001','sender'),('10000001','guest1'),
 ('10000001','guest2'),('10000001','guest3');
""")
db.executescript((root/"migrations/0110_coin_envelope_escrow.sql").read_text())
send="""INSERT INTO sharika_coin_packets
 (packet_id,room_id,sender_uid,mode,total_coins,remaining_coins,recipient_count,
 created_at_ms,opens_at_ms,expires_at_ms)
 VALUES(?,'10000001','sender',?, ?, ?, ?, ?, ?, ?)"""
claim="""INSERT INTO sharika_coin_packet_claims
 (packet_id,recipient_uid,claim_request_id,coins,claimed_at_ms)
 VALUES(?,?,?,?,?)"""
def rejected(statement,args,needle):
    try:
        db.execute(statement,args)
    except sqlite3.IntegrityError as error:
        assert needle in str(error), (needle,str(error))
        return
    raise AssertionError("should have rejected "+needle)
packet="packet:first:12345"
args=(packet,'ordinary',1500,1500,2,1000000,1005000,4600000)
rejected(send,args,"coin_packet_disabled")
assert db.execute("SELECT coins FROM sharika_users WHERE auth_uid='sender'").fetchone()[0]==10000
db.execute("UPDATE sharika_coin_packet_settings SET enabled=1")
db.execute(send,args)
assert db.execute("SELECT coins FROM sharika_users WHERE auth_uid='sender'").fetchone()[0]==8500
assert db.execute("SELECT COUNT(*) FROM sharika_wallet_ledger").fetchone()[0]==1
rejected(send,args,"UNIQUE constraint")
rejected(send,("packet:second:1234",'ordinary',500,500,1,1001000,1006000,4601000),
         "coin_packet_other_active")
rejected(claim,(packet,'guest1','claim:early:12345',750,1004999),"coin_packet_claim_closed")
rejected(claim,(packet,'sender','claim:own:1234567',750,1005001),"coin_packet_invalid_recipient")
db.execute(claim,(packet,'guest1','claim:first:123456',750,1005000))
rejected(claim,(packet,'guest1','claim:double:12345',750,1005001),"UNIQUE constraint")
db.execute(claim,(packet,'guest2','claim:second:12345',750,1005001))
assert db.execute("SELECT remaining_coins,claimed_count,status FROM sharika_coin_packets").fetchone()==(0,2,"completed")
assert db.execute("SELECT coins FROM sharika_users WHERE auth_uid='guest1'").fetchone()[0]==750
assert db.execute("SELECT coins FROM sharika_users WHERE auth_uid='guest2'").fetchone()[0]==750
assert db.execute("SELECT SUM(delta) FROM sharika_wallet_ledger").fetchone()[0]==0
assert db.execute("SELECT COUNT(*) FROM sharika_wallet_ledger").fetchone()[0]==3
rejected(claim,(packet,'guest3','claim:too-late:1234',100,1005002),"coin_packet_claim_closed")
# A new partially claimed packet refunds exactly its unclaimed amount after expiry.
packet2="packet:refund:12345"
db.execute(send,(packet2,'random',1000,1000,3,5000000,5005000,8600000))
db.execute(claim,(packet2,'guest3','claim:third:12345',120,5005000))
refund="""INSERT INTO sharika_coin_packet_refunds
(packet_id,sender_uid,coins,refunded_at_ms) VALUES(?,?,?,?)"""
rejected(refund,(packet2,'sender',880,8599999),"coin_packet_invalid_refund")
rejected(refund,(packet2,'sender',500,8600000),"coin_packet_invalid_refund")
db.execute(refund,(packet2,'sender',880,8600000))
rejected(refund,(packet2,'sender',880,8600001),"UNIQUE constraint")
assert db.execute("SELECT status,remaining_coins FROM sharika_coin_packets WHERE packet_id=?",(packet2,)).fetchone()==('expired',0)
assert db.execute("SELECT coins FROM sharika_users WHERE auth_uid='sender'").fetchone()[0]==8380
assert db.execute("SELECT coins FROM sharika_users WHERE auth_uid='guest3'").fetchone()[0]==120
assert db.execute("SELECT SUM(delta) FROM sharika_wallet_ledger").fetchone()[0]==0
assert db.execute("SELECT COUNT(*) FROM sharika_wallet_ledger").fetchone()[0]==6
# A sender suspended *after* funding the packet still owns its escrow.
# Rejecting the refund would strand coins permanently and could starve later
# packets in the limited expiry-refund sweep.
packet3="packet:suspended:1234"
db.execute(send,(packet3,'ordinary',500,500,1,9000000,9005000,12600000))
assert db.execute("SELECT coins FROM sharika_users WHERE auth_uid='sender'").fetchone()[0]==7880
db.execute("UPDATE sharika_users SET status='suspended' WHERE auth_uid='sender'")
db.execute(refund,(packet3,'sender',500,12600000))
assert db.execute("SELECT coins FROM sharika_users WHERE auth_uid='sender'").fetchone()[0]==8380
assert db.execute("SELECT status,remaining_coins FROM sharika_coin_packets WHERE packet_id=?",(packet3,)).fetchone()==('expired',0)
assert db.execute("SELECT SUM(delta) FROM sharika_wallet_ledger").fetchone()[0]==0
rejected(refund,(packet3,'sender',500,12600001),"UNIQUE constraint")
print("Coin packet escrow, early claim, replay, concurrent-slot guard and refund SQL checks passed")
