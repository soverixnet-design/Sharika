#!/usr/bin/env python3
"""Validate the draft isolated Sharika board-match schema with SQLite."""
import pathlib
import sqlite3
import tempfile

ROOT = pathlib.Path(__file__).resolve().parents[2]
SCHEMA = ROOT / "cloudflare/hosted-games-recovered/sharika-board-match-schema.draft.sql"

def must_fail(db, sql, args=()):
    try:
        db.execute(sql, args)
    except sqlite3.IntegrityError:
        return
    raise AssertionError(f"Expected integrity failure: {sql}")

def main():
    with tempfile.NamedTemporaryFile(suffix=".sqlite") as tmp:
        db = sqlite3.connect(tmp.name)
        db.execute("PRAGMA foreign_keys = ON")
        db.executescript(SCHEMA.read_text())
        db.execute(
            "INSERT INTO sharika_board_matches "
            "(id,game_slug,room_id,table_id,phase,mode,max_players,created_by_uid) "
            "VALUES ('m1','star-ludo-1','r1','main','lobby','quick',4,'u1')"
        )
        db.execute(
            "INSERT INTO sharika_board_match_players(match_id,auth_uid,seat,display_name) "
            "VALUES ('m1','u1',0,'Player One')"
        )
        db.execute(
            "INSERT INTO sharika_board_match_commands "
            "(match_id,auth_uid,command_id,request_hash,response_json,resulting_version) "
            "VALUES ('m1','u1','command-0001','" + "a"*64 + "','{}',1)"
        )
        db.commit()

        must_fail(db,
            "INSERT INTO sharika_board_matches "
            "(id,game_slug,room_id,table_id,phase,mode,max_players,created_by_uid) "
            "VALUES ('bad','star-box','r1','main','lobby','quick',4,'u1')")
        must_fail(db,
            "INSERT INTO sharika_board_match_players(match_id,auth_uid,seat,display_name) "
            "VALUES ('m1','u2',0,'Player Two')")
        must_fail(db,
            "INSERT INTO sharika_board_match_commands "
            "(match_id,auth_uid,command_id,request_hash,response_json,resulting_version) "
            "VALUES ('m1','u1','command-0001','" + "b"*64 + "','{}',2)")
        must_fail(db,
            "INSERT INTO sharika_board_match_players(match_id,auth_uid,seat,display_name) "
            "VALUES ('missing','u9',1,'Orphan')")
        columns = {row[1] for row in db.execute("PRAGMA table_info(sharika_board_matches)")}
        forbidden = {"coins", "balance", "stake", "payout", "wallet_id"}
        assert not (columns & forbidden), columns & forbidden
        db.close()
    print("Sharika board-match draft schema checks passed")

if __name__ == "__main__":
    main()
