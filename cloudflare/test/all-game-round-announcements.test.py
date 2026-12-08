"""Synthetic SQL checks: no Cloudflare access or account coins."""
from pathlib import Path
import sqlite3

root = Path(__file__).resolve().parents[1]
db = sqlite3.connect(':memory:')
db.executescript("""
CREATE TABLE sharika_top_announcements(id INTEGER PRIMARY KEY,kind TEXT,sender_uid TEXT,label TEXT,amount INTEGER);
CREATE TABLE sharika_wallet_ledger(currency TEXT,delta INTEGER,reason TEXT,auth_uid TEXT);
""")
games = [
 ('sharika_game_bets','food-wheel','Food Wheel','game_win'),
 ('sharika_game_bets','jackpot-fruit','Jackpot Fruit','game_win'),
 ('sharika_original_game_bets','sovera-food','Sovera Food','original_game_win'),
 ('sharika_original_game_bets','night-food','Night Food','original_game_win'),
 ('sharika_original_game_bets','jackpot-fruit','Jackpot Fruit','original_game_win'),
 ('sharika_food_deluxe_bets','food-deluxe','Food Wheel Deluxe','food_deluxe_win'),
 ('sharika_greedy_bets','greedy-wheel','Greedy Wheel','greedy_wheel_win'),
 ('sharika_greedy_classic_bets','greedy-classic','Greedy Classic','greedy_classic_win'),
 ('sharika_greedybaby_bets','greedybaby','GreedyBaby','greedybaby_win'),
 ('sharika_gaddy_bets','sovera-gaddy','Sovera Gaddy','gaddy_game_win'),
 ('sharika_fruit_royale_bets','fruit-royale','Fruit Royale','fruit_royale_win'),
]
tables = {table: reason for table, _, _, reason in games}
for table, reason in tables.items():
    db.executescript(f"""
CREATE TABLE {table}(id INTEGER PRIMARY KEY,game TEXT,round_no INTEGER,round_id TEXT,user_uid TEXT,payout INTEGER,status TEXT);
CREATE TRIGGER {table}_qa_credit AFTER UPDATE OF status ON {table}
WHEN OLD.status='accepted' AND NEW.status='settled' AND NEW.payout>0
BEGIN
  INSERT INTO sharika_wallet_ledger VALUES('coins',NEW.payout,'{reason}',NEW.user_uid);
END;
""")
db.executescript((root/'migrations/0140_all_game_round_announcements.sql').read_text())
for i, (table, game_id, label, _) in enumerate(games, 1):
    user = f'qa-{i}'
    for n, uid, round_id in [(1,user,'same'), (2,user,'same'), (3,user,'different'), (4,'qa-loser','same')]:
        db.execute(f'INSERT INTO {table} VALUES(?,?,?,?,?,?,?)',
                   (i*10+n,game_id,2 if n==3 else 1,round_id,uid,0,'accepted'))
    base = db.execute('SELECT COUNT(*) FROM sharika_top_announcements').fetchone()[0]
    first_win = 499966 if game_id == 'greedy-wheel' else 40
    expected_win = first_win + 35
    db.execute(f"UPDATE {table} SET status='settled',payout=? WHERE id=?", (first_win,i*10+1))
    assert db.execute('SELECT COUNT(*) FROM sharika_top_announcements').fetchone()[0]==base, game_id
    db.execute(f"UPDATE {table} SET status='settled',payout=35 WHERE id=?", (i*10+2,))
    db.execute(f"UPDATE {table} SET status='settled',payout=0 WHERE id=?", (i*10+4,))
    db.execute(f"UPDATE {table} SET status='settled' WHERE id=?", (i*10+2,))
    got = db.execute('SELECT label,amount FROM sharika_top_announcements WHERE sender_uid=?', (user,)).fetchall()
    assert got==[(label,expected_win)], (game_id,got)
    assert db.execute('SELECT COUNT(*) FROM sharika_top_announcements').fetchone()[0]==base+1,game_id
    assert db.execute('SELECT SUM(delta) FROM sharika_wallet_ledger WHERE auth_uid=?',(user,)).fetchone()[0]==expected_win
    if game_id == 'greedy-wheel':
        for offset, payout in [(0, 25), (1, 500000), (2, 500001)]:
            req = 1000 + offset
            later_round = f'later-{offset}'
            db.execute(f'INSERT INTO {table} VALUES(?,?,?,?,?,?,?)',
                       (req,game_id,3+offset,later_round,user,0,'accepted'))
            db.execute(f"UPDATE {table} SET status='settled',payout=? WHERE id=?", (payout,req))
        # Neither the small win nor the exact boundary is app-wide.
        assert db.execute('SELECT amount FROM sharika_top_announcements WHERE sender_uid=? ORDER BY id',(user,)).fetchall()==[(500001,), (500001,)]
for reason,label in [('cleopatra_win','Cleopatra'),('royal_ace_win','Royal Ace'),('royal_slots_win','Royal Slots')]:
    db.execute("INSERT INTO sharika_wallet_ledger VALUES('coins',25,?,'slot-winner')",(reason,))
    db.execute("INSERT INTO sharika_wallet_ledger VALUES('coins',0,?,'slot-loser')",(reason,))
    assert db.execute('SELECT amount FROM sharika_top_announcements WHERE label=?',(label,)).fetchall()==[(25,)]
db.execute("INSERT INTO sharika_wallet_ledger VALUES('coins',33,'seller_recharge','recharge')")
assert db.execute("SELECT kind,amount FROM sharika_top_announcements WHERE sender_uid='recharge'").fetchall()==[('recharge',33)]
assert not db.execute("SELECT id FROM sharika_top_announcements WHERE sender_uid IN ('qa-loser','slot-loser')").fetchall()
print('PASS: 14 engine paths; split payouts, losses, round isolation, duplicate suppression and recharge retention')
