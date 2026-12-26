import sqlite3
import time
from pathlib import Path

sql_path = Path(__file__).parents[1] / "migrations" / "0144_recovered_original_games_phase1.sql"
catalog_sql_path = Path(__file__).parents[1] / "migrations" / "0145_recovered_original_catalog.sql"
db = sqlite3.connect(":memory:")
db.execute("PRAGMA foreign_keys=ON")
db.executescript("""
CREATE TABLE sharika_users(
  auth_uid TEXT PRIMARY KEY,
  status TEXT NOT NULL,
  minor INTEGER NOT NULL DEFAULT 0,
  coins INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT
);
CREATE TABLE sharika_wallet_ledger(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  auth_uid TEXT NOT NULL,
  currency TEXT NOT NULL,
  delta INTEGER NOT NULL,
  balance_after INTEGER NOT NULL,
  reason TEXT NOT NULL,
  request_id TEXT NOT NULL UNIQUE
);
CREATE TABLE sharika_game_catalog(
  id TEXT PRIMARY KEY,
  enabled INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE sharika_center_publishing(
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  published INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0,
  updated_by TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
""")
# Greedy already exists and must not be disabled by the recovered-game migrations.
db.execute("INSERT INTO sharika_game_catalog(id,enabled) VALUES('greedy',1)")
db.execute("INSERT INTO sharika_center_publishing(id,kind,title,published,sort_order) VALUES('greedy','game','Monkey Greedy',1,100)")
db.executescript(sql_path.read_text())
db.executescript(catalog_sql_path.read_text())

all_recovered_games = ["arabnations", "b45", "blackbeard", "crashrocket",
                       "egyptianqueen", "gateszagros", "geyzargreedy", "greedy",
                       "kawayasngar", "kurdishwolf", "kurdistanbridge", "lucky77",
                       "luckywheel", "mrmar", "oceanhunter", "roulette",
                       "teenpatti", "zeustreasures"]
assert db.execute(
    "SELECT COUNT(*) FROM sharika_game_catalog WHERE id IN (%s)" %
    ",".join("?" for _ in all_recovered_games), all_recovered_games
).fetchone()[0] == 18
assert db.execute(
    "SELECT COUNT(*) FROM sharika_game_catalog WHERE id IN (%s) AND enabled=0" %
    ",".join("?" for _ in all_recovered_games), all_recovered_games
).fetchone()[0] == 17
assert db.execute("SELECT enabled FROM sharika_game_catalog WHERE id='greedy'").fetchone()[0] == 1
assert db.execute(
    "SELECT COUNT(*) FROM sharika_center_publishing WHERE id IN (%s) AND kind='game'" %
    ",".join("?" for _ in all_recovered_games), all_recovered_games
).fetchone()[0] == 18
assert db.execute("SELECT published FROM sharika_center_publishing WHERE id='greedy'").fetchone()[0] == 1

expected_games = ["arabnations", "geyzargreedy", "kurdishwolf", "lucky77",
                  "luckywheel", "roulette", "teenpatti"]
assert db.execute(
    "SELECT COUNT(*) FROM sharika_game_catalog WHERE id IN (%s) AND enabled=0" %
    ",".join("?" for _ in expected_games), expected_games
).fetchone()[0] == 7
assert db.execute(
    "SELECT COUNT(*) FROM sharika_center_publishing WHERE id IN (%s) AND kind='game' AND published=0" %
    ",".join("?" for _ in expected_games), expected_games
).fetchone()[0] == 7

now = int(time.time() * 1000)
def user(uid, coins=1_000_000, minor=0):
    db.execute("INSERT INTO sharika_users(auth_uid,status,minor,coins) VALUES(?,?,?,?)",
               (uid, "active", minor, coins))

def round_row(game, number=1):
    duration = 60_000
    start = now - 1_000
    db.execute("""INSERT INTO sharika_recovered_original_rounds
      (id,game_slug,round_no,starts_ms,bet_closes_ms,result_ms,closes_ms,seed_hex,commit_sha256)
      VALUES(?,?,?,?,?,?,?,?,?)""",
      (f"{game}:{number}", game, number, start, now + 30_000, now + 40_000,
       now + duration, "a" * 64, "b" * 64))

def bet(uid, game, target, amount, request_id):
    return db.execute("""INSERT INTO sharika_recovered_original_bets
      (game_slug,round_no,round_id,user_uid,target,amount,request_id)
      VALUES(?,?,?,?,?,?,?)""",
      (game, 1, f"{game}:1", uid, target, amount, request_id))

user("u1", 200_000)
round_row("arabnations")
bet("u1", "arabnations", "ps", 1_000, "request-bet-0001")
assert db.execute("SELECT coins FROM sharika_users WHERE auth_uid='u1'").fetchone()[0] == 199_000
bet_id = db.execute("SELECT id FROM sharika_recovered_original_bets WHERE user_uid='u1'").fetchone()[0]
db.execute("UPDATE sharika_users SET status='blocked' WHERE auth_uid='u1'")
db.execute("""UPDATE sharika_recovered_original_bets SET status='settled',payout=100_000,
  result_json=?,settled_at=datetime('now') WHERE id=?""", ('{"result":"ps"}', bet_id))
assert db.execute("SELECT coins FROM sharika_users WHERE auth_uid='u1'").fetchone()[0] == 299_000
assert db.execute("SELECT COUNT(*) FROM sharika_wallet_ledger WHERE auth_uid='u1'").fetchone()[0] == 2

user("u2", 1_000_000)
round_row("roulette")
for i in range(10):
    bet("u2", "roulette", "red", 10_000, f"roulette-red-{i:02d}")
try:
    bet("u2", "roulette", "red", 10_000, "roulette-red-over")
    raise AssertionError("roulette per-target limit was not enforced")
except sqlite3.IntegrityError as exc:
    assert "recovered_original_item_limit" in str(exc)

user("u3", 1_000_000)
round_row("luckywheel")
for i, target in enumerate(["tiger","fox","elephant","rabbit","hippo"]):
    bet("u3", "luckywheel", target, 500, f"luckywheel-{i:02d}")
try:
    bet("u3", "luckywheel", "frog", 500, "luckywheel-sixth")
    raise AssertionError("Lucky Wheel target cap was not enforced")
except sqlite3.IntegrityError as exc:
    assert "recovered_original_targets" in str(exc)

user("u4", 100_000, minor=1)
round_row("teenpatti")
try:
    bet("u4", "teenpatti", "house", 50, "teenpatti-minor-001")
    raise AssertionError("minor account was not blocked")
except sqlite3.IntegrityError as exc:
    assert "recovered_original_user_ineligible" in str(exc)

user("u5", 1_000_000)
round_row("geyzargreedy")
for i in range(7):
    bet("u5", "geyzargreedy", "hotdog", 20_000, f"geyzar-hotdog-{i:02d}")
try:
    bet("u5", "geyzargreedy", "hotdog", 20_000, "geyzar-hotdog-over")
    raise AssertionError("Geyzar Greedy basket cap was not enforced")
except sqlite3.IntegrityError as exc:
    assert "recovered_original_item_limit" in str(exc)

user("u6", 1_000_000)
round_row("kurdishwolf")
for i in range(9):
    bet("u6", "kurdishwolf", "wolf", 20_000, f"kurdish-wolf-{i:02d}")
try:
    bet("u6", "kurdishwolf", "wolf", 20_000, "kurdish-wolf-over")
    raise AssertionError("Kurdish Wolf basket cap was not enforced")
except sqlite3.IntegrityError as exc:
    assert "recovered_original_item_limit" in str(exc)

print("PASS: migration syntax, wallet debit/credit triggers after account block, roulette and basket limits, Lucky Wheel target cap, and minor-account block")
