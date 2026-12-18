#!/usr/bin/env python3
"""Isolated SQLite verification for commercial Fruit Royale partner jackpot migrations."""
from pathlib import Path
import sqlite3

root=Path(__file__).resolve().parents[1]
db=sqlite3.connect(":memory:")
db.execute("PRAGMA foreign_keys=ON")
for name in (
    "0135_commercial_merchants.sql",
    "0137_commercial_fruit_royale.sql",
    "0138_commercial_fruit_jackpot.sql",
):
    db.executescript((root/"migrations"/name).read_text())

def merchant(mid):
    db.execute(
        "INSERT INTO sharika_commercial_merchants "
        "(merchant_id,display_name,status,wallet_origin,verified_host,"
        "wallet_secret_ciphertext,wallet_secret_key_version) "
        "VALUES(?,?,'active','https://wallet.example',?,?,?)",
        (mid,mid+" Ltd",mid+".example","ciphertext","v1"),
    )
    db.execute(
        "INSERT INTO sharika_commercial_game_licenses(merchant_id,game_id,status) "
        "VALUES(?,'fruit-royale','active')",(mid,)
    )

def round_row(mid,rid,no):
    db.execute(
        "INSERT INTO sharika_commercial_fruit_rounds "
        "(merchant_id,game_id,round_id,round_no,starts_ms,bet_closes_ms,closes_ms,seed_hex,commit_sha256) "
        "VALUES(?,'fruit-royale',?,?,0,28000,40000,?,?)",
        (mid,rid,no,"a"*64,"b"*64),
    )

def bet(mid,rid,bid,player,amount,request):
    db.execute(
        "INSERT INTO sharika_commercial_fruit_bets "
        "(id,merchant_id,player_ref,game_id,round_id,fruit_id,amount,request_id,debit_key) "
        "VALUES(?,?,?,'fruit-royale',?,'lemon',?,?,?)",
        (bid,mid,player,rid,amount,request,"fruit-bet:"+bid),
    )
    db.execute(
        "UPDATE sharika_commercial_fruit_bets SET status='accepted',"
        "debit_receipt_json='{"ok":true}' WHERE id=?",(bid,)
    )

merchant("merchant-a")
merchant("merchant-b")
round_row("merchant-a","fruit-royale:1",1)
round_row("merchant-b","fruit-royale:1",1)

bet("merchant-a","fruit-royale:1","a-bet-1","player-1",1000,"request-a-000001")
bet("merchant-a","fruit-royale:1","a-bet-2","player-2",2000,"request-a-000002")
bet("merchant-a","fruit-royale:1","a-bet-3","player-3",3000,"request-a-000003")
bet("merchant-b","fruit-royale:1","b-bet-1","player-1",4000,"request-b-000001")

assert db.execute(
    "SELECT coins FROM sharika_commercial_fruit_jackpot_pools WHERE merchant_id='merchant-a'"
).fetchone()==(300,)
assert db.execute(
    "SELECT coins FROM sharika_commercial_fruit_jackpot_pools WHERE merchant_id='merchant-b'"
).fetchone()==(200,)

# Repeating the accepted-state update must not post another 5% contribution.
db.execute("UPDATE sharika_commercial_fruit_bets SET status='accepted' WHERE id='a-bet-1'")
assert db.execute(
    "SELECT coins FROM sharika_commercial_fruit_jackpot_pools WHERE merchant_id='merchant-a'"
).fetchone()==(300,)

# Reserve half the pool once for this merchant and round.
db.execute(
    "INSERT OR IGNORE INTO sharika_commercial_fruit_jackpot_reservations "
    "(merchant_id,game_id,round_id,budget,total_stake) "
    "SELECT 'merchant-a','fruit-royale','fruit-royale:1',"
    "CAST(p.coins/2 AS INTEGER),SUM(b.amount) "
    "FROM sharika_commercial_fruit_jackpot_pools p "
    "JOIN sharika_commercial_fruit_bets b ON b.merchant_id=p.merchant_id "
    "WHERE p.merchant_id='merchant-a' AND b.game_id='fruit-royale' "
    "AND b.round_id='fruit-royale:1' AND b.status IN ('accepted','settling','settled') "
    "GROUP BY p.merchant_id HAVING SUM(b.amount)>0"
)
assert db.execute(
    "SELECT budget,total_stake FROM sharika_commercial_fruit_jackpot_reservations "
    "WHERE merchant_id='merchant-a'"
).fetchone()==(150,6000)
assert db.execute(
    "SELECT coins FROM sharika_commercial_fruit_jackpot_pools WHERE merchant_id='merchant-a'"
).fetchone()==(150,)

# An idempotent retry cannot reserve or subtract the pool a second time.
db.execute(
    "INSERT OR IGNORE INTO sharika_commercial_fruit_jackpot_reservations "
    "(merchant_id,game_id,round_id,budget,total_stake) "
    "VALUES('merchant-a','fruit-royale','fruit-royale:1',150,6000)"
)
assert db.execute(
    "SELECT coins FROM sharika_commercial_fruit_jackpot_pools WHERE merchant_id='merchant-a'"
).fetchone()==(150,)
assert db.execute(
    "SELECT coins FROM sharika_commercial_fruit_jackpot_pools WHERE merchant_id='merchant-b'"
).fetchone()==(200,)

# The round's stake membership is snapshotted once for deterministic award allocation.
db.execute(
    "INSERT OR IGNORE INTO sharika_commercial_fruit_jackpot_round_bets "
    "(merchant_id,game_id,round_id,bet_id,stake) "
    "SELECT b.merchant_id,b.game_id,b.round_id,b.id,b.amount "
    "FROM sharika_commercial_fruit_bets b WHERE b.merchant_id='merchant-a' "
    "AND b.game_id='fruit-royale' AND b.round_id='fruit-royale:1' "
    "AND b.status IN ('accepted','settling','settled')"
)
assert db.execute(
    "SELECT COUNT(*),SUM(stake) FROM sharika_commercial_fruit_jackpot_round_bets "
    "WHERE merchant_id='merchant-a'"
).fetchone()==(3,6000)
print("COMMERCIAL_FRUIT_ROYALE_5_PERCENT_CONTRIBUTION_MERCHANT_ISOLATION_AND_ONE_TIME_RESERVATION_OK")
