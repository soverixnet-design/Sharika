const ID = /^[A-Za-z0-9:_-]{1,100}$/;
const SLUG = /^[a-z0-9][a-z0-9-]{1,63}$/;
const REQUEST = /^[A-Za-z0-9:_-]{12,80}$/;

function assertScope({ gameSlug, userId, sessionId }) {
  if (!SLUG.test(gameSlug || "")) throw new TypeError("invalid_game_slug");
  if (typeof userId !== "string" || !userId || userId.length > 128) throw new TypeError("invalid_user_id");
  if (typeof sessionId !== "string" || !sessionId || sessionId.length > 128) throw new TypeError("invalid_session_id");
}

function decode(row) {
  if (!row) return null;
  let outcome = null;
  if (row.outcome_json) {
    try { outcome = JSON.parse(row.outcome_json); }
    catch { throw new Error("hosted_round_outcome_corrupt"); }
  }
  return {
    game_slug: row.game_slug,
    user_id: row.user_id,
    session_id: row.session_id,
    round_id: row.round_id,
    stake: Number(row.stake),
    request_hash: row.request_hash,
    debit_request_id: row.debit_request_id,
    credit_request_id: row.credit_request_id,
    status: row.status,
    outcome,
    payout: row.payout === null ? null : Number(row.payout)
  };
}

/**
 * D1 adapter for settlement-service.mjs.
 * Bind one adapter instance to one validated hosted-game session.
 */
export function createHostedRoundStore(db, scope) {
  if (!db || typeof db.prepare !== "function") throw new TypeError("d1_database_required");
  assertScope(scope);
  const { gameSlug, userId, sessionId } = scope;

  const select = () => db.prepare(
    "SELECT game_slug,user_id,session_id,round_id,stake,request_hash,debit_request_id,credit_request_id,status,outcome_json,payout FROM sharika_hosted_game_rounds WHERE game_slug=? AND user_id=? AND session_id=? AND round_id=? LIMIT 1"
  );

  async function get(roundId) {
    if (typeof roundId !== "string" || !ID.test(roundId)) throw new TypeError("invalid_round_id");
    return decode(await select().bind(gameSlug, userId, sessionId, roundId).first());
  }

  return {
    async createOrGet(input) {
      const { roundId, stake, requestHash, debitRequestId, creditRequestId } = input || {};
      if (input.gameSlug !== gameSlug || input.userId !== userId) throw new Error("round_scope_mismatch");
      if (typeof roundId !== "string" || !ID.test(roundId)) throw new TypeError("invalid_round_id");
      if (!Number.isSafeInteger(stake) || stake < 1 || stake > 1_000_000) throw new RangeError("stake_out_of_range");
      if (!/^[a-f0-9]{64}$/.test(requestHash || "")) throw new TypeError("invalid_round_request_hash");
      if (!REQUEST.test(debitRequestId || "") || !REQUEST.test(creditRequestId || "")) throw new TypeError("invalid_wallet_request_id");

      await db.prepare(
        "INSERT INTO sharika_hosted_game_rounds(id,game_slug,user_id,session_id,round_id,stake,request_hash,debit_request_id,credit_request_id,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?, 'reserved', ?, ?) ON CONFLICT(game_slug,user_id,round_id) DO NOTHING"
      ).bind(crypto.randomUUID(), gameSlug, userId, sessionId, roundId, stake, requestHash, debitRequestId, creditRequestId, Date.now(), Date.now()).run();

      const row = await get(roundId);
      if (!row || row.stake !== stake || row.request_hash !== requestHash || row.debit_request_id !== debitRequestId ||
          row.credit_request_id !== creditRequestId || row.session_id !== sessionId) {
        throw new Error("round_identity_conflict");
      }
      return row;
    },

    async get(roundId) {
      return get(roundId);
    },

    async markDebited(roundId, requestId) {
      const row = await get(roundId);
      if (!row || row.debit_request_id !== requestId) throw new Error("round_debit_identity_conflict");
      if (["debited", "outcome_saved", "settled"].includes(row.status)) return row;
      if (row.status !== "reserved") throw new Error("round_invalid_state");
      await db.prepare(
        "UPDATE sharika_hosted_game_rounds SET status='debited',debited_at=?,updated_at=? WHERE game_slug=? AND user_id=? AND session_id=? AND round_id=? AND status='reserved' AND debit_request_id=?"
      ).bind(Date.now(), Date.now(), gameSlug, userId, sessionId, roundId, requestId).run();
      const updated = await get(roundId);
      if (!updated || !["debited", "outcome_saved", "settled"].includes(updated.status)) throw new Error("round_debit_transition_failed");
      return updated;
    },

    async saveOutcome(roundId, outcome) {
      if (!outcome || !Number.isSafeInteger(outcome.payout) || outcome.payout < 0 || outcome.payout > 100_000_000) {
        throw new TypeError("invalid_round_outcome");
      }
      const serialized = JSON.stringify(outcome);
      const row = await get(roundId);
      if (!row) throw new Error("round_not_found");
      if (row.outcome) {
        if (JSON.stringify(row.outcome) !== serialized) throw new Error("round_outcome_conflict");
        return row;
      }
      if (row.status !== "debited") throw new Error("round_invalid_state");
      await db.prepare(
        "UPDATE sharika_hosted_game_rounds SET status='outcome_saved',outcome_json=?,payout=?,updated_at=? WHERE game_slug=? AND user_id=? AND session_id=? AND round_id=? AND status='debited' AND outcome_json IS NULL"
      ).bind(serialized, outcome.payout, Date.now(), gameSlug, userId, sessionId, roundId).run();
      const updated = await get(roundId);
      if (!updated?.outcome || JSON.stringify(updated.outcome) !== serialized) throw new Error("round_outcome_transition_failed");
      return updated;
    },

    async markSettled(roundId, requestId) {
      const row = await get(roundId);
      if (!row || row.credit_request_id !== requestId) throw new Error("round_credit_identity_conflict");
      if (row.status === "settled") return row;
      if (row.status !== "outcome_saved") throw new Error("round_invalid_state");
      await db.prepare(
        "UPDATE sharika_hosted_game_rounds SET status='settled',settled_at=?,updated_at=? WHERE game_slug=? AND user_id=? AND session_id=? AND round_id=? AND status='outcome_saved' AND credit_request_id=?"
      ).bind(Date.now(), Date.now(), gameSlug, userId, sessionId, roundId, requestId).run();
      const updated = await get(roundId);
      if (updated?.status !== "settled") throw new Error("round_settlement_transition_failed");
      return updated;
    }
  };
}
