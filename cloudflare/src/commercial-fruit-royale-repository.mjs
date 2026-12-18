// Durable D1 repository for the partner Fruit Royale adapter.
// This module is server-only. It never reads or mutates Sharika user coin balances.
const GAME = "fruit-royale";
const ROUND_MS = 40_000;
const BET_MS = 28_000;
const LEASE_MS = 30_000;
const ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{1,127}$/;
const REQUEST = /^[A-Za-z0-9][A-Za-z0-9._:-]{11,127}$/;
const fail = (code, status=409) => Object.assign(new Error(code), {code,status});

function randomHex(bytes=32) {
  return [...crypto.getRandomValues(new Uint8Array(bytes))]
    .map(v=>v.toString(16).padStart(2,"0")).join("");
}
async function sha256(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map(v=>v.toString(16).padStart(2,"0")).join("");
}
function mapRound(row) {
  if (!row) return null;
  return {id:row.round_id,roundNo:row.round_no,status:row.status,
    startsAt:row.starts_ms,betClosesAt:row.bet_closes_ms,closesAt:row.closes_ms,
    seedHex:row.seed_hex,commitment:row.commit_sha256};
}
function mapBet(row) {
  if (!row) return null;
  let debitReceipt=null,outcome=null,creditReceipt=null;
  try { debitReceipt=row.debit_receipt_json?JSON.parse(row.debit_receipt_json):null; } catch {}
  try { outcome=row.outcome_json?JSON.parse(row.outcome_json):null; } catch {}
  try { creditReceipt=row.credit_receipt_json?JSON.parse(row.credit_receipt_json):null; } catch {}
  return {id:row.id,merchantId:row.merchant_id,playerRef:row.player_ref,gameId:row.game_id,
    roundId:row.round_id,fruitId:row.fruit_id,amount:row.amount,requestId:row.request_id,
    status:row.status,debitKey:row.debit_key,debitReceipt,payout:row.payout,outcome,
    creditReceipt,settlementLeaseToken:row.settlement_lease_token,
    settlementLeaseExpiresAt:row.settlement_lease_expires_ms,
    settlementAttempts:row.settlement_attempts,acceptedAt:row.accepted_at_ms,
    settledAt:row.settled_at_ms};
}

export async function createCommercialFruitRound(db,{merchantId,roundNo,nowMs=Date.now(),seedHex}={}) {
  if (!db || !ID.test(merchantId||"") || !Number.isSafeInteger(roundNo) || roundNo<0)
    throw fail("commercial_fruit_round_invalid",400);
  const startsMs=roundNo*ROUND_MS,betClosesMs=startsMs+BET_MS,closesMs=startsMs+ROUND_MS;
  const roundId="fruit-royale:"+roundNo;
  const seed=seedHex||randomHex();
  if (!/^[a-f0-9]{64}$/i.test(seed)) throw fail("commercial_fruit_seed_invalid",400);
  const commitment=await sha256(seed+"|"+roundId+"|"+merchantId);
  await db.prepare(
    "INSERT OR IGNORE INTO sharika_commercial_fruit_rounds "+
    "(merchant_id,game_id,round_id,round_no,starts_ms,bet_closes_ms,closes_ms,seed_hex,commit_sha256,status) "+
    "VALUES(?,?,?,?,?,?,?,?,?,'open')"
  ).bind(merchantId,GAME,roundId,roundNo,startsMs,betClosesMs,closesMs,seed,commitment).run();
  const saved=await db.prepare(
    "SELECT * FROM sharika_commercial_fruit_rounds WHERE merchant_id=? AND game_id=? AND round_id=?"
  ).bind(merchantId,GAME,roundId).first();
  if (!saved) throw fail("commercial_fruit_round_unavailable",503);
  return mapRound(saved);
}

export function createCommercialFruitRepository(db,{leaseMs=LEASE_MS}={}) {
  if (!db || typeof db.prepare!=="function" || !Number.isSafeInteger(leaseMs) ||
      leaseMs<1000 || leaseMs>300000) throw fail("commercial_fruit_repository_invalid",500);
  const getBetByRequest=async(merchantId,playerRef,requestId)=>{
    const row=await db.prepare(
      "SELECT * FROM sharika_commercial_fruit_bets WHERE merchant_id=? AND player_ref=? AND request_id=?"
    ).bind(merchantId,playerRef,requestId).first();
    return mapBet(row);
  };
  return Object.freeze({
    async getRound(roundId) {
      const row=await db.prepare(
        "SELECT * FROM sharika_commercial_fruit_rounds WHERE merchant_id=? AND game_id=? AND round_id=?"
      ).bind(this.merchantId||"",GAME,roundId).first();
      return mapRound(row);
    },
    getBetByRequest,
    async insertPendingBet(record) {
      if (!record || !ID.test(record.merchantId||"") || !ID.test(record.playerRef||"") ||
          record.gameId!==GAME || !REQUEST.test(record.requestId||"") ||
          !/^fruit-royale:[0-9]{1,16}$/.test(record.roundId||"") ||
          !Number.isSafeInteger(record.amount) || record.amount<1 || record.amount>1_000_000_000_000)
        throw fail("commercial_fruit_pending_bet_invalid",400);
      const id=crypto.randomUUID();
      const debitKey="fruit-bet:"+record.requestId;
      await db.prepare(
        "INSERT OR IGNORE INTO sharika_commercial_fruit_bets "+
        "(id,merchant_id,player_ref,game_id,round_id,fruit_id,amount,request_id,status,debit_key) "+
        "VALUES(?,?,?,?,?,?,?,?,'pending',?)"
      ).bind(id,record.merchantId,record.playerRef,GAME,record.roundId,record.fruitId,
        record.amount,record.requestId,debitKey).run();
      const saved=await getBetByRequest(record.merchantId,record.playerRef,record.requestId);
      if (!saved) throw fail("commercial_fruit_pending_bet_insert_failed",503);
      return saved;
    },
    async markBetAccepted({merchantId,playerRef,requestId,debitKey,debitReceipt}) {
      if (!debitReceipt || debitReceipt.ok!==true) throw fail("commercial_fruit_debit_unconfirmed",503);
      const receiptJson=JSON.stringify(debitReceipt);
      await db.prepare(
        "UPDATE sharika_commercial_fruit_bets SET status='accepted',debit_receipt_json=?,accepted_at_ms=? "+
        "WHERE merchant_id=? AND player_ref=? AND request_id=? AND status='pending' AND debit_key=?"
      ).bind(receiptJson,Date.now(),merchantId,playerRef,requestId,debitKey).run();
      const saved=await getBetByRequest(merchantId,playerRef,requestId);
      if (!saved || !["accepted","settling","settled"].includes(saved.status) ||
          saved.debitKey!==debitKey) throw fail("commercial_fruit_accept_transition_failed",503);
      return saved;
    },
    async claimBetForSettlement({betId,merchantId,playerRef,nowMs=Date.now()}) {
      if (!ID.test(String(betId||"")) || !ID.test(merchantId||"") || !ID.test(playerRef||"") ||
          !Number.isSafeInteger(nowMs)) throw fail("commercial_fruit_settlement_claim_invalid",400);
      const leaseToken=randomHex(24),expires=nowMs+leaseMs;
      await db.prepare(
        "UPDATE sharika_commercial_fruit_bets SET status='settling',settlement_lease_token=?,"+
        "settlement_lease_expires_ms=?,settlement_attempts=settlement_attempts+1 "+
        "WHERE id=? AND merchant_id=? AND player_ref=? AND "+
        "(status='accepted' OR (status='settling' AND settlement_lease_expires_ms<=?)) "+
        "AND EXISTS (SELECT 1 FROM sharika_commercial_fruit_rounds r "+
        "WHERE r.merchant_id=sharika_commercial_fruit_bets.merchant_id "+
        "AND r.game_id=sharika_commercial_fruit_bets.game_id "+
        "AND r.round_id=sharika_commercial_fruit_bets.round_id AND r.closes_ms<=?)"
      ).bind(leaseToken,expires,betId,merchantId,playerRef,nowMs,nowMs).run();
      const row=await db.prepare(
        "SELECT b.*,r.seed_hex,r.commit_sha256 FROM sharika_commercial_fruit_bets b "+
        "JOIN sharika_commercial_fruit_rounds r ON r.merchant_id=b.merchant_id "+
        "AND r.game_id=b.game_id AND r.round_id=b.round_id "+
        "WHERE b.id=? AND b.merchant_id=? AND b.player_ref=? AND b.status='settling' "+
        "AND b.settlement_lease_token=?"
      ).bind(betId,merchantId,playerRef,leaseToken).first();
      if (!row) return null;
      return {...mapBet(row),leaseToken,seedHex:row.seed_hex,commitment:row.commit_sha256};
    },
    async markBetSettled({betId,leaseToken,payout,result,creditReceipt,settledAt=Date.now()}) {
      if (!ID.test(String(betId||"")) || !/^[a-f0-9]{48}$/.test(leaseToken||"") ||
          !Number.isSafeInteger(payout) || payout<0 || !result ||
          (payout>0 && (!creditReceipt || creditReceipt.ok!==true)))
        throw fail("commercial_fruit_settlement_finalize_invalid",400);
      const receiptJson=JSON.stringify(creditReceipt||{ok:true,amount:0,kind:"no_payout"});
      await db.prepare(
        "UPDATE sharika_commercial_fruit_bets SET status='settled',payout=?,outcome_json=?,"+
        "credit_receipt_json=?,settled_at_ms=?,settlement_lease_token=NULL,settlement_lease_expires_ms=NULL "+
        "WHERE id=? AND status='settling' AND settlement_lease_token=?"
      ).bind(payout,JSON.stringify(result),receiptJson,settledAt,betId,leaseToken).run();
      const row=await db.prepare(
        "SELECT * FROM sharika_commercial_fruit_bets WHERE id=?"
      ).bind(betId).first();
      const saved=mapBet(row);
      if (saved?.status==="settled" && saved.payout===payout) return saved;
      throw fail("commercial_fruit_settlement_lease_lost",409);
    }
  });
}
