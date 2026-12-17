-- Draft only. Apply together with hosted-game-wallet-saga-schema.draft.sql and
-- sharika-room-round-schema.draft.sql to the recovered-games Worker D1 binding.
-- This is an auditable liability subledger for Star TPJP, not a local wallet.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS hosted_game_tpjp_pool_state (
 game_slug TEXT PRIMARY KEY CHECK(game_slug='star-tpjp'),
 pool_balance INTEGER NOT NULL DEFAULT 0 CHECK(pool_balance>=0),
 lifetime_contributions INTEGER NOT NULL DEFAULT 0 CHECK(lifetime_contributions>=0),
 lifetime_paid INTEGER NOT NULL DEFAULT 0 CHECK(lifetime_paid>=0),
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT OR IGNORE INTO hosted_game_tpjp_pool_state(game_slug) VALUES('star-tpjp');

CREATE TABLE IF NOT EXISTS hosted_game_tpjp_pool_ledger (
 id TEXT PRIMARY KEY CHECK(length(id)=64),
 game_slug TEXT NOT NULL CHECK(game_slug='star-tpjp'),
 round_no INTEGER NOT NULL CHECK(round_no>=0),
 entry_type TEXT NOT NULL CHECK(entry_type IN ('contribution','jackpot_reserve')),
 amount INTEGER NOT NULL CHECK(amount>0),
 request_id TEXT NOT NULL UNIQUE,
 reference_id TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(game_slug) REFERENCES hosted_game_tpjp_pool_state(game_slug)
);
CREATE INDEX IF NOT EXISTS idx_hosted_tpjp_ledger_round ON hosted_game_tpjp_pool_ledger(game_slug,round_no,entry_type);
CREATE UNIQUE INDEX IF NOT EXISTS idx_hosted_tpjp_contribution_once
 ON hosted_game_tpjp_pool_ledger(reference_id) WHERE entry_type='contribution';
CREATE UNIQUE INDEX IF NOT EXISTS idx_hosted_tpjp_reserve_once
 ON hosted_game_tpjp_pool_ledger(reference_id) WHERE entry_type='jackpot_reserve';

-- The ledger is the only writer of the aggregate pool balance. A reserve is
-- rejected before insertion if the available liability is insufficient.
CREATE TRIGGER IF NOT EXISTS hosted_tpjp_reserve_requires_funds
BEFORE INSERT ON hosted_game_tpjp_pool_ledger
WHEN NEW.entry_type='jackpot_reserve'
 AND COALESCE((SELECT pool_balance FROM hosted_game_tpjp_pool_state WHERE game_slug=NEW.game_slug),0)<NEW.amount
BEGIN SELECT RAISE(ABORT,'tpjp_pool_insufficient'); END;
CREATE TRIGGER IF NOT EXISTS hosted_tpjp_ledger_apply
AFTER INSERT ON hosted_game_tpjp_pool_ledger
BEGIN
 UPDATE hosted_game_tpjp_pool_state
 SET pool_balance=pool_balance+CASE WHEN NEW.entry_type='contribution' THEN NEW.amount ELSE -NEW.amount END,
     lifetime_contributions=lifetime_contributions+CASE WHEN NEW.entry_type='contribution' THEN NEW.amount ELSE 0 END,
     lifetime_paid=lifetime_paid+CASE WHEN NEW.entry_type='jackpot_reserve' THEN NEW.amount ELSE 0 END,
     updated_at=CURRENT_TIMESTAMP
 WHERE game_slug=NEW.game_slug;
END;

CREATE TABLE IF NOT EXISTS hosted_game_tpjp_contributions (
 id TEXT PRIMARY KEY CHECK(length(id)=64),
 game_slug TEXT NOT NULL CHECK(game_slug='star-tpjp'),
 auth_uid TEXT NOT NULL,
 room_id TEXT NOT NULL,
 table_id TEXT NOT NULL,
 round_no INTEGER NOT NULL CHECK(round_no>=0),
 command_id TEXT NOT NULL,
 stake INTEGER NOT NULL CHECK(stake BETWEEN 1 AND 400000),
 contribution INTEGER NOT NULL CHECK(contribution BETWEEN 0 AND 4000),
 bets_json TEXT NOT NULL,
 payload_hash TEXT NOT NULL CHECK(length(payload_hash)=64),
 ledger_id TEXT,
 status TEXT NOT NULL CHECK(status IN ('pending','posted','manual_review')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(game_slug,auth_uid,command_id),
 FOREIGN KEY(game_slug,auth_uid,command_id)
  REFERENCES hosted_game_round_commands(game_slug,auth_uid,command_id),
 FOREIGN KEY(ledger_id) REFERENCES hosted_game_tpjp_pool_ledger(id),
 CHECK(contribution=stake/100),
 CHECK((status='posted' AND ((contribution=0 AND ledger_id IS NULL) OR (contribution>0 AND ledger_id IS NOT NULL))) OR status<>'posted')
);
CREATE INDEX IF NOT EXISTS idx_hosted_tpjp_contributions_round ON hosted_game_tpjp_contributions(game_slug,round_no,status);

CREATE TABLE IF NOT EXISTS hosted_game_tpjp_runs (
 id TEXT PRIMARY KEY CHECK(length(id)=64),
 game_slug TEXT NOT NULL CHECK(game_slug='star-tpjp'),
 round_no INTEGER NOT NULL CHECK(round_no>=0),
 result_hash TEXT NOT NULL CHECK(length(result_hash)=64),
 hand INTEGER NOT NULL CHECK(hand BETWEEN 0 AND 6),
 main_slot INTEGER NOT NULL CHECK(main_slot BETWEEN 0 AND 2),
 main_total INTEGER NOT NULL CHECK(main_total>=0),
 grade INTEGER NOT NULL CHECK(grade IN (0,10001,100000,1000000)),
 pct REAL NOT NULL CHECK(pct IN (0,0.1,0.3,0.5)),
 pool_before INTEGER NOT NULL CHECK(pool_before>=0),
 distributable INTEGER NOT NULL CHECK(distributable>=0 AND distributable<=pool_before),
 paid INTEGER NOT NULL CHECK(paid>=0 AND paid<=distributable),
 pool_after INTEGER NOT NULL CHECK(pool_after=pool_before-paid),
 winners INTEGER NOT NULL CHECK(winners>=0),
 shares_json TEXT NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('reserved','settled','manual_review')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(game_slug,round_no)
);

CREATE TABLE IF NOT EXISTS hosted_game_tpjp_claims (
 id TEXT PRIMARY KEY CHECK(length(id)=64),
 run_id TEXT NOT NULL REFERENCES hosted_game_tpjp_runs(id),
 game_slug TEXT NOT NULL CHECK(game_slug='star-tpjp'),
 round_no INTEGER NOT NULL CHECK(round_no>=0),
 auth_uid TEXT NOT NULL,
 main_stake INTEGER NOT NULL CHECK(main_stake>0),
 share INTEGER NOT NULL CHECK(share>0),
 credit_intent_id TEXT,
 status TEXT NOT NULL CHECK(status IN ('pending','credit_pending','paid','manual_review')),
 receipt_coins INTEGER CHECK(receipt_coins IS NULL OR receipt_coins>=0),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(run_id,auth_uid),
 CHECK((status='paid' AND receipt_coins IS NOT NULL AND credit_intent_id IS NOT NULL) OR status<>'paid')
);
CREATE INDEX IF NOT EXISTS idx_hosted_tpjp_claims_due ON hosted_game_tpjp_claims(status,updated_at);

CREATE TRIGGER IF NOT EXISTS hosted_tpjp_pool_ledger_no_update
BEFORE UPDATE ON hosted_game_tpjp_pool_ledger BEGIN SELECT RAISE(ABORT,'tpjp_pool_ledger_immutable'); END;
CREATE TRIGGER IF NOT EXISTS hosted_tpjp_pool_ledger_no_delete
BEFORE DELETE ON hosted_game_tpjp_pool_ledger BEGIN SELECT RAISE(ABORT,'tpjp_pool_ledger_immutable'); END;
CREATE TRIGGER IF NOT EXISTS hosted_tpjp_contribution_financial_fields_immutable
BEFORE UPDATE OF game_slug,auth_uid,room_id,table_id,round_no,command_id,stake,contribution,bets_json,payload_hash
ON hosted_game_tpjp_contributions
BEGIN SELECT RAISE(ABORT,'tpjp_contribution_immutable'); END;
CREATE TRIGGER IF NOT EXISTS hosted_tpjp_contribution_ledger_link_once
BEFORE UPDATE OF ledger_id ON hosted_game_tpjp_contributions
WHEN OLD.ledger_id IS NOT NULL AND NEW.ledger_id IS NOT OLD.ledger_id
BEGIN SELECT RAISE(ABORT,'tpjp_contribution_ledger_link_immutable'); END;
CREATE TRIGGER IF NOT EXISTS hosted_tpjp_run_financial_fields_immutable
BEFORE UPDATE OF result_hash,hand,main_slot,main_total,grade,pct,pool_before,distributable,paid,pool_after,winners,shares_json
ON hosted_game_tpjp_runs BEGIN SELECT RAISE(ABORT,'tpjp_run_immutable'); END;
CREATE TRIGGER IF NOT EXISTS hosted_tpjp_claim_financial_fields_immutable
BEFORE UPDATE OF run_id,auth_uid,main_stake,share ON hosted_game_tpjp_claims
BEGIN SELECT RAISE(ABORT,'tpjp_claim_immutable'); END;
CREATE TRIGGER IF NOT EXISTS hosted_tpjp_claim_intent_immutable
BEFORE UPDATE OF credit_intent_id ON hosted_game_tpjp_claims
WHEN OLD.credit_intent_id IS NOT NULL AND NEW.credit_intent_id IS NOT OLD.credit_intent_id
BEGIN SELECT RAISE(ABORT,'tpjp_claim_intent_immutable'); END;
CREATE TRIGGER IF NOT EXISTS hosted_tpjp_claim_receipt_immutable
BEFORE UPDATE OF receipt_coins ON hosted_game_tpjp_claims
WHEN OLD.receipt_coins IS NOT NULL AND NEW.receipt_coins IS NOT OLD.receipt_coins
BEGIN SELECT RAISE(ABORT,'tpjp_claim_receipt_immutable'); END;
