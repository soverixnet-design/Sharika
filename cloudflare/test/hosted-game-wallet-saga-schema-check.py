import sqlite3
from pathlib import Path

schema = Path("cloudflare/hosted-games-recovered/hosted-game-wallet-saga-schema.draft.sql").read_text()
db = sqlite3.connect(":memory:")
db.executescript(schema)
cols = {r[1] for r in db.execute("PRAGMA table_info(hosted_game_wallet_intents)")}
required = {"id","game_slug","auth_uid","room_id","table_id","action","amount","request_id","round_id","payload_hash","payload_json","status","receipt_coins","receipt_duplicate","created_at","completed_at"}
assert required <= cols, required - cols
assert "balance" not in cols and "coins" not in cols
db.execute("""INSERT INTO hosted_game_wallet_intents
(id,game_slug,auth_uid,room_id,table_id,action,amount,request_id,round_id,payload_hash,payload_json)
VALUES(?,?,?,?,?,?,?,?,?,?,?)""", ("a"*64,"star-monkey-1","u1","r1","main","debit",10,"request:123456","round1","b"*64,'{"slot":1}'))
try:
    db.execute("""INSERT INTO hosted_game_wallet_intents
    (id,game_slug,auth_uid,room_id,table_id,action,amount,request_id,round_id,payload_hash,payload_json)
    VALUES(?,?,?,?,?,?,?,?,?,?,?)""", ("c"*64,"star-monkey-1","u1","r1","main","debit",10,"request:123456","round1","b"*64,'{"slot":1}'))
    raise AssertionError("duplicate logical request accepted")
except sqlite3.IntegrityError:
    pass
try:
    db.execute("UPDATE hosted_game_wallet_intents SET status='complete' WHERE id=?", ("a"*64,))
    raise AssertionError("completed intent without receipt accepted")
except sqlite3.IntegrityError:
    pass
print("Hosted-game wallet saga schema checks passed")


review_cols={r[1] for r in db.execute("PRAGMA table_info(hosted_game_wallet_reviews)")}
assert {"id","intent_id","game_slug","reason","first_seen_at","last_seen_at","observations","status"} <= review_cols
assert "auth_uid" not in review_cols and "gameSessionToken" not in review_cols
db.execute("""INSERT INTO hosted_game_wallet_reviews(id,intent_id,game_slug,reason)
 VALUES(?,?,?,'stale_pending')""",("d"*64,"a"*64,"star-monkey-1"))
db.execute("""INSERT INTO hosted_game_wallet_reviews(id,intent_id,game_slug,reason)
 VALUES(?,?,?,'stale_pending') ON CONFLICT(intent_id) DO UPDATE SET
 last_seen_at=CURRENT_TIMESTAMP,observations=hosted_game_wallet_reviews.observations+1
 WHERE hosted_game_wallet_reviews.status='open'""",("e"*64,"a"*64,"star-monkey-1"))
assert db.execute("SELECT observations FROM hosted_game_wallet_reviews WHERE intent_id=?",("a"*64,)).fetchone()[0]==2
try:
 db.execute("""INSERT INTO hosted_game_wallet_reviews(id,intent_id,game_slug,reason,status)
 VALUES(?,?,?,'stale_pending','invalid')""",("f"*64,"a"*64,"star-monkey-1"))
 raise AssertionError("invalid review status accepted")
except sqlite3.IntegrityError:
 pass
print("Hosted-game wallet review queue schema checks passed")
