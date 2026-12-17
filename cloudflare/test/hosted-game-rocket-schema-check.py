import sqlite3
from pathlib import Path
sql=Path("cloudflare/hosted-games-recovered/sharika-rocket-schema.draft.sql").read_text()
db=sqlite3.connect(":memory:")
db.executescript(sql)
pos={r[1] for r in db.execute("PRAGMA table_info(hosted_game_rocket_positions)")}
rounds={r[1] for r in db.execute("PRAGMA table_info(hosted_game_rocket_rounds)")}
assert {"round_id","auth_uid","room_id","table_id","slot","amount","status","debit_intent_id","credit_intent_id","reward"}<=pos
assert {"round_id","rate","takeoff_at","crash_point","phase"}<=rounds
assert not any("balance" in c.lower() for c in pos|rounds)
db.execute("INSERT INTO hosted_game_rocket_rounds(round_id,rate,takeoff_at,crash_point,phase) VALUES('rocket-12345678',0.06,1000,2,'bet')")
db.execute("INSERT INTO hosted_game_rocket_positions(round_id,auth_uid,room_id,table_id,slot,amount,status,bet_request_hash,debit_intent_id) VALUES('rocket-12345678','u','r','t',0,100,'debit_pending',?,?)",("a"*64,"b"*64))
try:
 db.execute("INSERT INTO hosted_game_rocket_positions(round_id,auth_uid,room_id,table_id,slot,amount,status,bet_request_hash,debit_intent_id) VALUES('rocket-12345678','u','r','t',0,100,'debit_pending',?,?)",("c"*64,"d"*64))
 raise AssertionError("duplicate player slot accepted")
except sqlite3.IntegrityError: pass
print("hosted-game rocket schema checks passed")
