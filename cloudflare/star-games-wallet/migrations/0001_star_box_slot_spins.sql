-- Staging-only schema extension for the existing durable slot-spin wallet saga.
-- Preserve every Star 777 / Star 777 Pro row and both query indexes.
CREATE TABLE hosted_game_slot_spins_star_box_new (
 round_id TEXT PRIMARY KEY CHECK(length(round_id) BETWEEN 8 AND 100),
 game_slug TEXT NOT NULL CHECK(game_slug IN ('star-777','star-777-pro','star-box')),
 auth_uid TEXT NOT NULL,
 room_id TEXT NOT NULL,
 table_id TEXT NOT NULL,
 idempotency_key_hash TEXT NOT NULL CHECK(length(idempotency_key_hash)=64),
 debit_intent_id TEXT NOT NULL CHECK(length(debit_intent_id)=64),
 credit_intent_id TEXT CHECK(credit_intent_id IS NULL OR length(credit_intent_id)=64),
 bet INTEGER NOT NULL CHECK(bet BETWEEN 1 AND 100000),
 win INTEGER NOT NULL CHECK(win>=0),
 odds REAL NOT NULL CHECK(odds>=0 AND odds<=5000),
 detail_json TEXT NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('debit_pending','spin_pending','credit_pending','settled','manual_review')),
 debit_receipt_coins INTEGER CHECK(debit_receipt_coins IS NULL OR debit_receipt_coins>=0),
 credit_receipt_coins INTEGER CHECK(credit_receipt_coins IS NULL OR credit_receipt_coins>=0),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(game_slug,auth_uid,idempotency_key_hash),
 CHECK((status='settled' AND ((win=0 AND credit_receipt_coins IS NULL AND debit_receipt_coins IS NOT NULL) OR (win>0 AND credit_receipt_coins IS NOT NULL))) OR status<>'settled')
);

INSERT INTO hosted_game_slot_spins_star_box_new
 SELECT * FROM hosted_game_slot_spins;

DROP TABLE hosted_game_slot_spins;

ALTER TABLE hosted_game_slot_spins_star_box_new RENAME TO hosted_game_slot_spins;

CREATE INDEX idx_hosted_slot_spins_pending
 ON hosted_game_slot_spins(status,updated_at);

CREATE INDEX idx_hosted_slot_spins_user_recent
 ON hosted_game_slot_spins(game_slug,auth_uid,created_at);
