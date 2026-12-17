import sqlite3
from pathlib import Path
db=sqlite3.connect(":memory:")
db.executescript(Path("cloudflare/hosted-games-recovered/sharika-room-round-schema.draft.sql").read_text())
for table, expected in {
 "hosted_game_rounds":{"game_slug","round_no","result_index","result_extra_json","result_hash"},
 "hosted_game_round_commands":{"id","auth_uid","room_id","table_id","round_no","command_id","payload_hash","bets_json","stake","debit_intent_id","status"},
 "hosted_game_round_settlements":{"id","auth_uid","room_id","table_id","round_no","stake","payout","net","result_hash","credit_intent_id","status","receipt_coins"}
}.items():
 cols={r[1] for r in db.execute(f"PRAGMA table_info({table})")}
 assert expected<=cols,(table,expected-cols)
 assert not ({"balance","wallet_balance","coins"}&cols)
db.execute("""INSERT INTO hosted_game_round_settlements
(id,game_slug,auth_uid,room_id,table_id,round_no,stake,payout,net,result_hash,status)
VALUES(?,?,?,?,?,?,?,?,?,?,?)""",("a"*64,"star-monkey-1","u1","r1","main",1,100,0,-100,"b"*64,"settled"))
print("Hosted-game room-round schema checks passed")
