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


# Stale pool snapshots cannot create a second round run after another
# round has reserved from the same pool. The caller must reread and retry.
def reserve_round(round_no, snapshot, paid, run_id):
 db.execute("""INSERT OR IGNORE INTO hosted_game_tpjp_runs
 (id,game_slug,round_no,result_hash,hand,main_slot,main_total,grade,pct,pool_before,distributable,paid,pool_after,winners,shares_json,status)
 SELECT ?,'star-tpjp',?,?,6,0,10001,10001,0.5,?,?,?, ?,0,'[]','reserved'
 WHERE (SELECT pool_balance FROM hosted_game_tpjp_pool_state WHERE game_slug='star-tpjp')=?
 AND NOT EXISTS(
  SELECT 1 FROM hosted_game_round_commands c
  LEFT JOIN hosted_game_tpjp_contributions t
   ON t.game_slug=c.game_slug AND t.auth_uid=c.auth_uid AND t.command_id=c.command_id
  WHERE c.game_slug='star-tpjp' AND c.round_no=?
   AND c.status IN ('debit_pending','debited','settlement_pending','settled')
   AND (t.id IS NULL OR t.status<>'posted')
 )""",(run_id,round_no,"b"*64,snapshot,paid,paid,snapshot-paid,snapshot,round_no))
 row=db.execute("SELECT * FROM hosted_game_tpjp_runs WHERE round_no=?",(round_no,)).fetchone()
 if row and paid:
  db.execute("""INSERT OR IGNORE INTO hosted_game_tpjp_pool_ledger
   (id,game_slug,round_no,entry_type,amount,request_id,reference_id)
   SELECT ?,'star-tpjp',round_no,'jackpot_reserve',paid,?,id
   FROM hosted_game_tpjp_runs WHERE id=?""",("a"*62+f"{round_no:02d}","tpjp:reserve:"+str(round_no),run_id))
 return row

# Pool currently 90 after the fixture reserve. First round takes half.
assert reserve_round(10,90,45,"1"*63+"a") is not None
assert db.execute("SELECT pool_balance FROM hosted_game_tpjp_pool_state").fetchone()[0]==45
# A concurrent caller that read 90 before round 10 committed must not create round 11.
assert reserve_round(11,90,45,"1"*63+"b") is None
assert db.execute("SELECT COUNT(*) FROM hosted_game_tpjp_runs WHERE round_no=11").fetchone()[0]==0
# Retrying from the fresh pool snapshot succeeds and reserves only half of 45.
assert reserve_round(11,45,22,"1"*63+"b") is not None
assert db.execute("SELECT pool_balance FROM hosted_game_tpjp_pool_state").fetchone()[0]==23

# A debited or debit-pending command without a posted contribution blocks finalization.
db.execute("INSERT INTO hosted_game_rounds(game_slug,round_no,result_index,result_hash) VALUES('star-tpjp',12,0,?)",("c"*64,))
db.execute("""INSERT INTO hosted_game_round_commands
(id,game_slug,auth_uid,room_id,table_id,round_no,command_id,payload_hash,bets_json,stake,debit_intent_id,status)
VALUES(?,?,?,?,?,?,?,?,?,?,?,'debit_pending')""",("d"*64,"star-tpjp","u2","r1","main",12,"command-0012","e"*64,'[{"slot":0,"amount":10001}]',10001,"f"*64))
blocked=db.execute("""SELECT COUNT(*) FROM hosted_game_round_commands c
LEFT JOIN hosted_game_tpjp_contributions t
 ON t.game_slug=c.game_slug AND t.auth_uid=c.auth_uid AND t.command_id=c.command_id
WHERE c.game_slug='star-tpjp' AND c.round_no=12
 AND c.status IN ('debit_pending','debited','settlement_pending','settled')
 AND (t.id IS NULL OR t.status<>'posted')""").fetchone()[0]
assert blocked==1
print("TPJP stale-snapshot serialization and pending-debit gates passed")

# Rechecking an old run after later rounds have consumed more of the pool
# must not attempt to reinsert its already-posted reserve (which could now
# exceed the remaining balance and trip the insufficient-funds trigger).
pool_before_replay=db.execute("SELECT pool_balance FROM hosted_game_tpjp_pool_state").fetchone()[0]
db.execute("""INSERT OR IGNORE INTO hosted_game_tpjp_pool_ledger
 (id,game_slug,round_no,entry_type,amount,request_id,reference_id)
 SELECT ?,'star-tpjp',round_no,'jackpot_reserve',paid,?,id
 FROM hosted_game_tpjp_runs r WHERE id=? AND paid>0
 AND NOT EXISTS(SELECT 1 FROM hosted_game_tpjp_pool_ledger l
  WHERE l.entry_type='jackpot_reserve' AND l.reference_id=r.id)""",
 ("b"*64,"tpjp:reserve:10-replay","1"*63+"a"))
assert db.execute("SELECT pool_balance FROM hosted_game_tpjp_pool_state").fetchone()[0]==pool_before_replay
print("TPJP existing reserve replay after later pool depletion passed")


# Two independent SQLite connections take the same pre-batch pool snapshot.
# Their D1-style atomic conditional batches must allow only one reserve.
import os, tempfile, threading
fd, concurrency_path = tempfile.mkstemp(prefix="tpjp-concurrency-", suffix=".sqlite")
os.close(fd)
try:
 init=sqlite3.connect(concurrency_path, timeout=10)
 init.execute("PRAGMA journal_mode=WAL")
 init.execute("PRAGMA foreign_keys=ON")
 init.executescript(Path("cloudflare/hosted-games-recovered/sharika-room-round-schema.draft.sql").read_text())
 init.executescript(Path("cloudflare/hosted-games-recovered/hosted-game-wallet-saga-schema.draft.sql").read_text())
 init.executescript(Path("cloudflare/hosted-games-recovered/sharika-tpjp-jackpot-schema.draft.sql").read_text())
 init.execute("""INSERT INTO hosted_game_tpjp_pool_ledger
  (id,game_slug,round_no,entry_type,amount,request_id,reference_id)
  VALUES(?,'star-tpjp',0,'contribution',100,'tpjp:concurrency-seed','seed-ref')""",("c"*64,))
 init.commit();init.close()
 barrier=threading.Barrier(2); outcomes=[]; failures=[]
 def concurrent_finalize(round_no):
  con=sqlite3.connect(concurrency_path, timeout=10, isolation_level=None)
  con.execute("PRAGMA foreign_keys=ON")
  con.execute("PRAGMA busy_timeout=10000")
  snapshot=con.execute("SELECT pool_balance FROM hosted_game_tpjp_pool_state WHERE game_slug='star-tpjp'").fetchone()[0]
  barrier.wait(timeout=5)
  try:
   con.execute("BEGIN IMMEDIATE")
   run_id=(str(round_no).zfill(64))[-64:]
   cur=con.execute("""INSERT OR IGNORE INTO hosted_game_tpjp_runs
    (id,game_slug,round_no,result_hash,hand,main_slot,main_total,grade,pct,pool_before,distributable,paid,pool_after,winners,shares_json,status)
    SELECT ?,'star-tpjp',?, ?,6,0,10001,10001,0.5,?,?,60,?,0,'[]','reserved'
    WHERE (SELECT pool_balance FROM hosted_game_tpjp_pool_state WHERE game_slug='star-tpjp')=?
    AND NOT EXISTS(
     SELECT 1 FROM hosted_game_round_commands c
     LEFT JOIN hosted_game_tpjp_contributions t
      ON t.game_slug=c.game_slug AND t.auth_uid=c.auth_uid AND t.command_id=c.command_id
     WHERE c.game_slug='star-tpjp' AND c.round_no=?
      AND c.status IN ('debit_pending','debited','settlement_pending','settled')
      AND (t.id IS NULL OR t.status<>'posted')
    )""",(run_id,round_no,("d"*62)+f"{round_no:02d}",snapshot,snapshot-60,snapshot-60,snapshot,round_no))
   if cur.rowcount:
    con.execute("""INSERT INTO hosted_game_tpjp_pool_ledger
     (id,game_slug,round_no,entry_type,amount,request_id,reference_id)
     VALUES(?,'star-tpjp',?,'jackpot_reserve',60,?,?)""",
     (("e"*62)+f"{round_no:02d}",round_no,"tpjp:concurrent-reserve:"+str(round_no),run_id))
   con.commit()
   outcomes.append((round_no,cur.rowcount))
  except Exception as exc:
   con.rollback();failures.append(repr(exc))
  finally: con.close()
 threads=[threading.Thread(target=concurrent_finalize,args=(20+i,)) for i in range(2)]
 for t in threads:t.start()
 for t in threads:t.join(timeout=15)
 assert all(not t.is_alive() for t in threads), "concurrent finalize test timed out"
 assert not failures, failures
 assert sorted(x[1] for x in outcomes)==[0,1], outcomes
 check=sqlite3.connect(concurrency_path)
 assert check.execute("SELECT COUNT(*) FROM hosted_game_tpjp_runs").fetchone()[0]==1
 assert check.execute("SELECT COUNT(*) FROM hosted_game_tpjp_pool_ledger WHERE entry_type='jackpot_reserve'").fetchone()[0]==1
 assert check.execute("SELECT pool_balance FROM hosted_game_tpjp_pool_state").fetchone()[0]==40
 check.close()
 print("TPJP two-connection concurrent stale-snapshot reserve test passed")
finally:
 try: os.unlink(concurrency_path)
 except FileNotFoundError: pass
