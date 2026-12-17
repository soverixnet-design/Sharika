import sqlite3
from pathlib import Path
sql=Path("cloudflare/hosted-games-recovered/sharika-slot-schema.draft.sql").read_text()
db=sqlite3.connect(":memory:")
db.executescript(sql)
cols={r[1] for r in db.execute("PRAGMA table_info(hosted_game_slot_spins)")}
required={"round_id","game_slug","auth_uid","room_id","table_id","idempotency_key_hash","debit_intent_id","credit_intent_id","bet","win","odds","detail_json","status","debit_receipt_coins","credit_receipt_coins"}
assert required<=cols, required-cols
assert not any("balance" in c.lower() and c not in {"debit_receipt_coins","credit_receipt_coins"} for c in cols)
try:
 db.execute("INSERT INTO hosted_game_slot_spins(round_id,game_slug,auth_uid,room_id,table_id,idempotency_key_hash,debit_intent_id,bet,win,odds,detail_json,status) VALUES('round-123','star-777','u','r','t',?,? ,10,0,0,'{}','spin_pending')",("a"*64,"b"*64))
except sqlite3.IntegrityError as e:
 raise AssertionError(e)
try:
 db.execute("INSERT INTO hosted_game_slot_spins(round_id,game_slug,auth_uid,room_id,table_id,idempotency_key_hash,debit_intent_id,bet,win,odds,detail_json,status) VALUES('round-456','star-777','u','r','t',?,? ,10,0,0,'{}','spin_pending')",("a"*64,"c"*64))
 raise AssertionError("duplicate idempotency key accepted")
except sqlite3.IntegrityError:
 pass
print("hosted-game slot schema checks passed")
