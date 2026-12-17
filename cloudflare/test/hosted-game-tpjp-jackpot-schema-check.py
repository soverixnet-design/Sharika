import sqlite3
from pathlib import Path

db=sqlite3.connect(":memory:")
db.execute("PRAGMA foreign_keys=ON")
db.executescript(Path("cloudflare/hosted-games-recovered/sharika-room-round-schema.draft.sql").read_text())
db.executescript(Path("cloudflare/hosted-games-recovered/hosted-game-wallet-saga-schema.draft.sql").read_text())
db.executescript(Path("cloudflare/hosted-games-recovered/sharika-tpjp-jackpot-schema.draft.sql").read_text())

tables={
 "hosted_game_tpjp_pool_state":{"game_slug","pool_balance","lifetime_contributions","lifetime_paid"},
 "hosted_game_tpjp_pool_ledger":{"id","round_no","entry_type","amount","request_id","reference_id"},
 "hosted_game_tpjp_contributions":{"auth_uid","round_no","command_id","stake","contribution","bets_json","payload_hash","ledger_id","status"},
 "hosted_game_tpjp_runs":{"round_no","result_hash","hand","main_slot","main_total","grade","pct","pool_before","distributable","paid","pool_after","shares_json"},
 "hosted_game_tpjp_claims":{"run_id","auth_uid","main_stake","share","credit_intent_id","status","receipt_coins"}
}
for table,expected in tables.items():
 cols={r[1] for r in db.execute(f"PRAGMA table_info({table})")}
 assert expected<=cols,(table,expected-cols)
 assert not ({"balance","wallet_balance","coins"}&cols),(table,"local wallet column")

# Seed a parent room-round command and its immutable jackpot contribution.
db.execute("INSERT INTO hosted_game_rounds(game_slug,round_no,result_index,result_hash) VALUES('star-tpjp',1,0,?)",("a"*64,))
db.execute("""INSERT INTO hosted_game_round_commands
(id,game_slug,auth_uid,room_id,table_id,round_no,command_id,payload_hash,bets_json,stake,debit_intent_id,status)
VALUES(?,?,?,?,?,?,?,?,?,?,?,'debited')""",("b"*64,"star-tpjp","u1","r1","main",1,"command-0001","c"*64,'[{"slot":0,"amount":10001}]',10001,"d"*64))
db.execute("""INSERT INTO hosted_game_tpjp_contributions
(id,game_slug,auth_uid,room_id,table_id,round_no,command_id,stake,contribution,bets_json,payload_hash,status)
VALUES(?,?,?,?,?,?,?,?,?,?,?,'pending')""",("e"*64,"star-tpjp","u1","r1","main",1,"command-0001",10001,100,'[{"slot":0,"amount":10001}]',"c"*64))
db.execute("""INSERT INTO hosted_game_tpjp_pool_ledger
(id,game_slug,round_no,entry_type,amount,request_id,reference_id)
VALUES(?,?,?,?,?,?,?)""",("f"*64,"star-tpjp",1,"contribution",100,"tpjp:contrib:1","e"*64))
db.execute("UPDATE hosted_game_tpjp_contributions SET ledger_id=?,status='posted' WHERE id=?",("f"*64,"e"*64))
pool=db.execute("SELECT pool_balance,lifetime_contributions,lifetime_paid FROM hosted_game_tpjp_pool_state").fetchone()
assert pool==(100,100,0),pool

# A single immutable round run reserves the amount from the pool.
db.execute("""INSERT INTO hosted_game_tpjp_runs
(id,game_slug,round_no,result_hash,hand,main_slot,main_total,grade,pct,pool_before,distributable,paid,pool_after,winners,shares_json,status)
VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'reserved')""",("1"*64,"star-tpjp",1,"a"*64,6,0,10001,10001,0.1,100,10,10,90,1,'[{"authUid":"u1","mainStake":10001,"share":10}]'))
db.execute("""INSERT INTO hosted_game_tpjp_claims
(id,run_id,game_slug,round_no,auth_uid,main_stake,share,status)
VALUES(?,?,?,?,?,?,?,'pending')""",("2"*64,"1"*64,"star-tpjp",1,"u1",10001,10))
db.execute("""INSERT INTO hosted_game_tpjp_pool_ledger
(id,game_slug,round_no,entry_type,amount,request_id,reference_id)
VALUES(?,?,?,?,?,?,?)""",("3"*64,"star-tpjp",1,"jackpot_reserve",10,"tpjp:reserve:1","1"*64))
pool=db.execute("SELECT pool_balance,lifetime_contributions,lifetime_paid FROM hosted_game_tpjp_pool_state").fetchone()
assert pool==(90,100,10),pool

try:
 db.execute("""INSERT INTO hosted_game_tpjp_pool_ledger
 (id,game_slug,round_no,entry_type,amount,request_id,reference_id)
 VALUES(?,?,?,?,?,?,?)""",("4"*64,"star-tpjp",2,"jackpot_reserve",91,"tpjp:reserve:2","2"*64))
 raise AssertionError("pool reserve must not overdraw liability")
except sqlite3.IntegrityError as exc:
 assert "tpjp_pool_insufficient" in str(exc)

try:
 db.execute("UPDATE hosted_game_tpjp_pool_ledger SET amount=11 WHERE id=?",("f"*64,))
 raise AssertionError("pool ledger update should fail")
except sqlite3.IntegrityError:
 pass
try:
 db.execute("UPDATE hosted_game_tpjp_contributions SET contribution=99 WHERE id=?",("e"*64,))
 raise AssertionError("contribution financial fields should be immutable")
except sqlite3.IntegrityError:
 pass
try:
 db.execute("UPDATE hosted_game_tpjp_claims SET share=11 WHERE id=?",("2"*64,))
 raise AssertionError("claim amount should be immutable")
except sqlite3.IntegrityError:
 pass
print("Hosted-game TPJP jackpot schema checks passed")

# Duplicate/replayed contribution, run, reserve and claim writes are idempotent.
db.execute("""INSERT OR IGNORE INTO hosted_game_tpjp_pool_ledger
(id,game_slug,round_no,entry_type,amount,request_id,reference_id)
VALUES(?,?,?,?,?,?,?)""",("9"*64,"star-tpjp",1,"contribution",100,"tpjp:contrib:retry","e"*64))
assert db.execute("SELECT COUNT(*) FROM hosted_game_tpjp_pool_ledger WHERE entry_type='contribution' AND reference_id=?",("e"*64,)).fetchone()[0]==1
assert db.execute("SELECT pool_balance FROM hosted_game_tpjp_pool_state").fetchone()[0]==90

db.execute("""INSERT OR IGNORE INTO hosted_game_tpjp_runs
(id,game_slug,round_no,result_hash,hand,main_slot,main_total,grade,pct,pool_before,distributable,paid,pool_after,winners,shares_json,status)
VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'reserved')""",("8"*64,"star-tpjp",1,"a"*64,6,0,10001,10001,0.1,100,10,10,90,1,'[{"authUid":"u1","mainStake":10001,"share":10}]'))
assert db.execute("SELECT COUNT(*) FROM hosted_game_tpjp_runs WHERE game_slug='star-tpjp' AND round_no=1").fetchone()[0]==1
assert db.execute("SELECT id FROM hosted_game_tpjp_runs WHERE round_no=1").fetchone()[0]=="1"*64

db.execute("""INSERT OR IGNORE INTO hosted_game_tpjp_pool_ledger
(id,game_slug,round_no,entry_type,amount,request_id,reference_id)
VALUES(?,?,?,?,?,?,?)""",("7"*64,"star-tpjp",1,"jackpot_reserve",10,"tpjp:reserve:retry","1"*64))
assert db.execute("SELECT pool_balance FROM hosted_game_tpjp_pool_state").fetchone()[0]==90
assert db.execute("SELECT COUNT(*) FROM hosted_game_tpjp_pool_ledger WHERE entry_type='jackpot_reserve' AND reference_id=?",("1"*64,)).fetchone()[0]==1

db.execute("""INSERT OR IGNORE INTO hosted_game_tpjp_claims
(id,run_id,game_slug,round_no,auth_uid,main_stake,share,status)
VALUES(?,?,?,?,?,?,?,'pending')""",("6"*64,"1"*64,"star-tpjp",1,"u1",10001,10))
assert db.execute("SELECT COUNT(*) FROM hosted_game_tpjp_claims WHERE run_id=? AND auth_uid=?",("1"*64,"u1")).fetchone()[0]==1

# A qualifying round with an empty pool has no payable claims and reserves nothing.
db.execute("INSERT INTO hosted_game_rounds(game_slug,round_no,result_index,result_hash) VALUES('star-tpjp',2,0,?)",("d"*64,))
db.execute("""INSERT INTO hosted_game_tpjp_runs
(id,game_slug,round_no,result_hash,hand,main_slot,main_total,grade,pct,pool_before,distributable,paid,pool_after,winners,shares_json,status)
VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'reserved')""",("5"*64,"star-tpjp",2,"d"*64,6,0,10001,10001,0.1,0,0,0,0,0,'[]'))
assert db.execute("SELECT COUNT(*) FROM hosted_game_tpjp_claims WHERE round_no=2").fetchone()[0]==0
assert db.execute("SELECT pool_balance FROM hosted_game_tpjp_pool_state").fetchone()[0]==90
print("TPJP replay/idempotency and zero-pool checks passed")
