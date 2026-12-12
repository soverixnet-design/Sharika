"""Virtual-only Lucky Box points ledger and Coin Lucky Bag SQL regression checks.

Mirrors coin-envelope-escrow.test.py, but every debit/credit must move
practice coins in the sharika_virtual_* tables only: sharika_users.coins and
sharika_wallet_ledger must never change.
"""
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
db.executescript((root/"migrations/0141_virtual_lucky_box_and_coin_packets.sql").read_text())
send="""INSERT INTO sharika_virtual_packets
 (packet_id,room_id,sender_uid,mode,total_coins,remaining_coins,recipient_count,
 created_at_ms,opens_at_ms,expires_at_ms)
 VALUES(?,'10000001','sender',?, ?, ?, ?, ?, ?, ?)"""
claim="""INSERT INTO sharika_virtual_packet_claims
 (packet_id,recipient_uid,claim_request_id,coins,claimed_at_ms)
 VALUES(?,?,?,?,?)"""
def rejected(statement,args,needle):
    try:
        db.execute(statement,args)
    except sqlite3.IntegrityError as error:
        assert needle in str(error), (needle,str(error))
        return
    raise AssertionError("should have rejected "+needle)
def balance(uid):
    row=db.execute("SELECT practice_coins FROM sharika_virtual_balances WHERE auth_uid=?",
        (uid,)).fetchone()
    return row[0] if row else 0
def wallet(uid):
    return db.execute("SELECT coins FROM sharika_users WHERE auth_uid=?",
        (uid,)).fetchone()[0]
packet="virtual-packet:first:1"
args=(packet,'ordinary',500,500,2,1000000,1005000,4600000)
# Settings seed enabled=1; flip off to prove the kill-switch, then back on.
db.execute("UPDATE sharika_virtual_packet_settings SET enabled=0")
rejected(send,args,"virtual_packet_disabled")
db.execute("UPDATE sharika_virtual_packet_settings SET enabled=1")
# Over the 1,000 practice-coin cap is rejected by the table CHECK.
rejected(send,(("virtual-packet:toobig",)+args[1:2]+(1001,1001,1,1000000,1005000,4600000)),
         "CHECK constraint failed")
db.execute(send,args)
assert balance('sender')==500, balance('sender')
assert wallet('sender')==10000
assert db.execute("SELECT COUNT(*) FROM sharika_wallet_ledger").fetchone()[0]==0
rejected(send,args,"UNIQUE constraint")
rejected(send,(("virtual-packet:second:1",'ordinary',100,100,1,1001000,1006000,4601000)),
         "virtual_packet_other_active")
rejected(claim,(packet,'guest1','virtual-claim:early:1',250,1004999),
         "virtual_packet_claim_closed")
rejected(claim,(packet,'sender','virtual-claim:own:12345',250,1005001),
         "virtual_packet_invalid_recipient")
db.execute(claim,(packet,'guest1','virtual-claim:first:1',250,1005000))
rejected(claim,(packet,'guest1','virtual-claim:double:1',250,1005001),
         "UNIQUE constraint")
assert balance('guest1')==250
db.execute(claim,(packet,'guest2','virtual-claim:second:1',250,1005001))
assert db.execute("SELECT remaining_coins,claimed_count,status FROM sharika_virtual_packets").fetchone()==(0,2,"completed")
assert balance('guest2')==250
assert wallet('guest1')==0 and wallet('guest2')==0
assert db.execute("SELECT COUNT(*) FROM sharika_wallet_ledger").fetchone()[0]==0
# Expired packet refunds unclaimed practice coins to the sender exactly once.
db.execute(send,(("virtual-packet:refund:1",'ordinary',300,300,1,2000000,2005000,5600000)))
assert balance('sender')==200
db.execute("""INSERT INTO sharika_virtual_packet_refunds
 (packet_id,sender_uid,coins,refunded_at_ms) VALUES(?,?,?,?)""",
 ("virtual-packet:refund:1",'sender',300,5600001))
assert balance('sender')==500
assert db.execute("SELECT status FROM sharika_virtual_packets WHERE packet_id='virtual-packet:refund:1'").fetchone()[0]=='expired'
rejected("""INSERT INTO sharika_virtual_packet_refunds
 (packet_id,sender_uid,coins,refunded_at_ms) VALUES(?,?,?,?)""",
 ("virtual-packet:refund:1",'sender',300,5600002),"UNIQUE constraint")
assert balance('sender')==500
assert wallet('sender')==10000
print("virtual packets SQL checks passed")
