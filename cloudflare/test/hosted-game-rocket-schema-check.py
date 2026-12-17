import sqlite3
from pathlib import Path
import time

sql=Path("cloudflare/hosted-games-recovered/sharika-rocket-schema.draft.sql").read_text()
db=sqlite3.connect(":memory:")
db.executescript(sql)

pos={r[1] for r in db.execute("PRAGMA table_info(hosted_game_rocket_positions)")}
rounds={r[1] for r in db.execute("PRAGMA table_info(hosted_game_rocket_rounds)")}
assert {"round_id","auth_uid","room_id","table_id","slot","amount","status","debit_intent_id","credit_intent_id","reward","debit_receipt_coins","credit_receipt_coins","cashout_type"}<=pos
assert {"round_id","rate","takeoff_at","crash_point","phase"}<=rounds
assert not any("balance" in c.lower() for c in pos|rounds), "local coin balance must never be stored"

now=int(time.time()*1000)
db.execute("INSERT INTO hosted_game_rocket_control(game_slug,round_id,updated_at) VALUES('star-rocket','rocket-12345678',?)",(now,))
db.execute("INSERT INTO hosted_game_rocket_rounds(round_id,rate,takeoff_at,crash_point,phase,updated_at) VALUES('rocket-12345678',0.06,?,2,'bet',?)",(now+60000,now))

def insert(uid,slot,amount,key,intent):
 db.execute("""INSERT INTO hosted_game_rocket_positions
 (round_id,auth_uid,room_id,table_id,slot,amount,status,bet_request_hash,debit_intent_id)
 VALUES('rocket-12345678',?,'room','table',?,?,'debit_pending',?,?)""",(uid,slot,amount,key*64,intent*64))

insert("u",0,100000,"a","b")
try:
 insert("u",0,100,"c","d")
 raise AssertionError("duplicate player slot accepted")
except sqlite3.IntegrityError: pass

try:
 insert("u",1,100001,"e","f")
 raise AssertionError("per-position stake limit accepted")
except sqlite3.IntegrityError: pass

try:
 insert("u",1,100001,"e","f")
 raise AssertionError("per-position stake limit accepted")
except sqlite3.IntegrityError: pass

# The per-player round cap is enforced in SQLite even if two API requests race.
try:
 insert("u",1,100001,"g","h")
 raise AssertionError("round stake cap accepted")
except sqlite3.IntegrityError: pass

# Valid second position exactly at the remaining cap.
insert("u",1,100000,"i","j")
db.execute("INSERT INTO hosted_game_rocket_rounds(round_id,rate,takeoff_at,crash_point,phase,updated_at) VALUES('rocket-old-round',0.06,?,2,'bet',?)",(now+60000,now))
try:
 db.execute("""INSERT INTO hosted_game_rocket_positions
 (round_id,auth_uid,room_id,table_id,slot,amount,status,bet_request_hash,debit_intent_id)
 VALUES('rocket-old-round','other','room','table',0,1,'debit_pending',?,?)""",("k"*64,"l"*64))
 raise AssertionError("non-current round accepted a bet")
except sqlite3.IntegrityError as exc:
 if "rocket_round_not_betting" not in str(exc): raise

try:
 db.execute("UPDATE hosted_game_rocket_positions SET amount=1 WHERE auth_uid='u' AND slot=0")
 raise AssertionError("immutable wager amount changed")
except sqlite3.IntegrityError: pass

db.execute("UPDATE hosted_game_rocket_positions SET status='joined',debit_receipt_coins=900 WHERE auth_uid='u' AND slot=0")
db.execute("UPDATE hosted_game_rocket_positions SET status='cashout_pending',cashout_point=1.5,reward=150,cashout_type='auto' WHERE auth_uid='u' AND slot=0")
db.execute("UPDATE hosted_game_rocket_positions SET credit_intent_id=? WHERE auth_uid='u' AND slot=0",("c"*64,))
db.execute("UPDATE hosted_game_rocket_positions SET status='cashed',credit_receipt_coins=1050 WHERE auth_uid='u' AND slot=0")
for statement in [
 "UPDATE hosted_game_rocket_positions SET cashout_point=1.6 WHERE auth_uid='u' AND slot=0",
 "UPDATE hosted_game_rocket_positions SET credit_intent_id=? WHERE auth_uid='u' AND slot=0",
 "UPDATE hosted_game_rocket_positions SET debit_receipt_coins=901 WHERE auth_uid='u' AND slot=0",
 "UPDATE hosted_game_rocket_positions SET credit_receipt_coins=1051 WHERE auth_uid='u' AND slot=0",
]:
 try:
  db.execute(statement,("d"*64,) if "credit_intent_id=?" in statement else ())
  raise AssertionError("immutable Rocket settlement data changed")
 except sqlite3.IntegrityError: pass
db.execute("INSERT INTO hosted_game_rocket_auto_settings(auth_uid,room_id,table_id,enabled_a,enabled_b,target_a,target_b) VALUES('u','room','table',1,0,1.5,2)")
try:
 db.execute("UPDATE hosted_game_rocket_auto_settings SET target_a=0 WHERE auth_uid='u'")
 raise AssertionError("invalid auto target accepted")
except sqlite3.IntegrityError: pass

db.execute("INSERT INTO hosted_game_rocket_visits(lifecycle,auth_uid,room_id,table_id,last_seen_at,expires_at) VALUES(?,?,?,?,?,?)",("z"*64,"u","room","table",now,now+60000))
db.execute("INSERT INTO hosted_game_rocket_stream_tickets(ticket_hash,auth_uid,room_id,table_id,lifecycle,expires_at) VALUES(?,?,?,?,?,?)",("y"*64,"u","room","table","z"*64,now+60000))
print("hosted-game rocket schema checks passed")
