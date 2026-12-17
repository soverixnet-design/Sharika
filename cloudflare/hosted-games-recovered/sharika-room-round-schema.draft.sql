-- Draft only. Apply together with hosted-game-wallet-saga-schema.draft.sql.
-- This migration must target the recovered-games Worker D1 binding, not Sharika API D1.
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS hosted_game_rounds (
 game_slug TEXT NOT NULL, round_no INTEGER NOT NULL CHECK(round_no>=0),
 result_index INTEGER NOT NULL CHECK(result_index>=0), result_extra_json TEXT,
 result_hash TEXT NOT NULL CHECK(length(result_hash)=64),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(game_slug,round_no)
);
CREATE TABLE IF NOT EXISTS hosted_game_round_commands (
 id TEXT PRIMARY KEY CHECK(length(id)=64), game_slug TEXT NOT NULL, auth_uid TEXT NOT NULL,
 room_id TEXT NOT NULL, table_id TEXT NOT NULL, round_no INTEGER NOT NULL, command_id TEXT NOT NULL,
 payload_hash TEXT NOT NULL CHECK(length(payload_hash)=64), bets_json TEXT NOT NULL,
 stake INTEGER NOT NULL CHECK(stake BETWEEN 1 AND 400000), debit_intent_id TEXT NOT NULL CHECK(length(debit_intent_id)=64),
 status TEXT NOT NULL CHECK(status IN ('debit_pending','debited','settlement_pending','settled','manual_review')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(game_slug,auth_uid,command_id),
 FOREIGN KEY(game_slug,round_no) REFERENCES hosted_game_rounds(game_slug,round_no)
);
CREATE INDEX IF NOT EXISTS idx_hosted_round_commands_due ON hosted_game_round_commands(status,updated_at);
CREATE TABLE IF NOT EXISTS hosted_game_round_settlements (
 id TEXT PRIMARY KEY CHECK(length(id)=64), game_slug TEXT NOT NULL, auth_uid TEXT NOT NULL,
 room_id TEXT NOT NULL, table_id TEXT NOT NULL, round_no INTEGER NOT NULL,
 stake INTEGER NOT NULL CHECK(stake>=0), payout INTEGER NOT NULL CHECK(payout>=0), net INTEGER NOT NULL,
 result_hash TEXT NOT NULL CHECK(length(result_hash)=64), credit_intent_id TEXT,
 status TEXT NOT NULL CHECK(status IN ('credit_pending','settled','manual_review')),
 receipt_coins INTEGER CHECK(receipt_coins IS NULL OR receipt_coins>=0),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(game_slug,auth_uid,round_no),
 CHECK((status='settled' AND ((payout=0 AND receipt_coins IS NULL) OR (payout>0 AND receipt_coins IS NOT NULL))) OR status<>'settled')
);
CREATE INDEX IF NOT EXISTS idx_hosted_round_settlements_due ON hosted_game_round_settlements(status,updated_at);
