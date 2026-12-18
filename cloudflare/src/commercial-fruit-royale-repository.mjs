// Durable D1 repository for the partner Fruit Royale adapter.
// Server-only: it never reads or mutates Sharika user coin balances.
const GAME="fruit-royale",ROUND_MS=40000,BET_MS=28000,DEFAULT_LEASE_MS=30000;
const ID=/^[A-Za-z0-9][A-Za-z0-9._:-]{1,127}$/;
const REQUEST=/^[A-Za-z0-9][A-Za-z0-9._:-]{11,127}$/;
const fail=(code,status=409)=>Object.assign(new Error(code),{code,status});
const randomHex=(n=32)=>[...crypto.getRandomValues(new Uint8Array(n))].map(x=>x.toString(16).padStart(2,"0")).join("");
async function sha256(v){const b=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(v));return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,"0")).join("");}
function mapRound(r){return r?{id:r.round_id,roundNo:r.round_no,status:r.status,startsAt:r.starts_ms,betClosesAt:r.bet_closes_ms,closesAt:r.closes_ms,seedHex:r.seed_hex,commitment:r.commit_sha256}:null;}
function mapBet(r){
 if(!r)return null;
 const parse=k=>{try{return r[k]?JSON.parse(r[k]):null}catch{return null}};
 return {id:r.id,merchantId:r.merchant_id,playerRef:r.player_ref,gameId:r.game_id,roundId:r.round_id,
  fruitId:r.fruit_id,amount:r.amount,requestId:r.request_id,status:r.status,debitKey:r.debit_key,
  debitReceipt:parse("debit_receipt_json"),payout:r.payout,outcome:parse("outcome_json"),
  creditReceipt:parse("credit_receipt_json"),settlementLeaseToken:r.settlement_lease_token,
  settlementLeaseExpiresAt:r.settlement_lease_expires_ms,settlementAttempts:r.settlement_attempts,
  acceptedAt:r.accepted_at_ms,settledAt:r.settled_at_ms};
}
export async function createCommercialFruitRound(db,{merchantId,roundNo,seedHex}={}){
 if(!db||!ID.test(merchantId||"")||!Number.isSafeInteger(roundNo)||roundNo<0)throw fail("commercial_fruit_round_invalid",400);
 const starts=roundNo*ROUND_MS,betCloses=starts+BET_MS,closes=starts+ROUND_MS,id="fruit-royale:"+roundNo,seed=seedHex||randomHex();
 if(!/^[a-f0-9]{64}$/i.test(seed))throw fail("commercial_fruit_seed_invalid",400);
 const commitment=await sha256(seed+"|"+id+"|"+merchantId);
 await db.prepare("INSERT OR IGNORE INTO sharika_commercial_fruit_rounds (merchant_id,game_id,round_id,round_no,starts_ms,bet_closes_ms,closes_ms,seed_hex,commit_sha256,status) SELECT ?,?,?,?,?,?,?,?,?,'open' WHERE EXISTS (SELECT 1 FROM sharika_commercial_game_licenses WHERE merchant_id=? AND game_id=? AND status='active')")
  .bind(merchantId,GAME,id,roundNo,starts,betCloses,closes,seed,commitment,merchantId,GAME).run();
 const row=await db.prepare("SELECT * FROM sharika_commercial_fruit_rounds WHERE merchant_id=? AND game_id=? AND round_id=?").bind(merchantId,GAME,id).first();
 if(!row)throw fail("commercial_fruit_round_unavailable",503);
 return mapRound(row);
}
export function createCommercialFruitRepository(db,{merchantId,leaseMs=DEFAULT_LEASE_MS}={}){
 if(!db||typeof db.prepare!=="function"||!ID.test(merchantId||"")||!Number.isSafeInteger(leaseMs)||leaseMs<1000||leaseMs>300000)
  throw fail("commercial_fruit_repository_invalid",500);
 const getBetByRequest=async(m,p,r)=>{
  const row=await db.prepare("SELECT * FROM sharika_commercial_fruit_bets WHERE merchant_id=? AND player_ref=? AND request_id=?")
   .bind(m,p,r).first();return mapBet(row);
 };
 return Object.freeze({
  async getRound(roundId){
   const row=await db.prepare("SELECT r.* FROM sharika_commercial_fruit_rounds r JOIN sharika_commercial_game_licenses l ON l.merchant_id=r.merchant_id AND l.game_id=r.game_id WHERE r.merchant_id=? AND r.game_id=? AND r.round_id=? AND l.status='active'")
    .bind(merchantId,GAME,roundId).first();return mapRound(row);
  },
  getBetByRequest,
  async insertPendingBet(record){
   if(!record||record.merchantId!==merchantId||!ID.test(record.playerRef||"")||record.gameId!==GAME||
    !REQUEST.test(record.requestId||"")||!/^fruit-royale:[0-9]{1,16}$/.test(record.roundId||"")||
    !Number.isSafeInteger(record.amount)||record.amount<1||record.amount>1_000_000_000_000)
    throw fail("commercial_fruit_pending_bet_invalid",400);
   const id=crypto.randomUUID(),key="fruit-bet:"+id;
   await db.prepare("INSERT OR IGNORE INTO sharika_commercial_fruit_bets (id,merchant_id,player_ref,game_id,round_id,fruit_id,amount,request_id,status,debit_key) SELECT ?,?,?,?,?,?,?,?, 'pending',? WHERE EXISTS (SELECT 1 FROM sharika_commercial_game_licenses WHERE merchant_id=? AND game_id=? AND status='active') AND EXISTS (SELECT 1 FROM sharika_commercial_fruit_rounds WHERE merchant_id=? AND game_id=? AND round_id=? AND status='open' AND bet_closes_ms>?)")
    .bind(id,merchantId,record.playerRef,GAME,record.roundId,record.fruitId,record.amount,record.requestId,key,merchantId,GAME,merchantId,GAME,record.roundId,Date.now()).run();
   const saved=await getBetByRequest(merchantId,record.playerRef,record.requestId);
   if(!saved)throw fail("commercial_fruit_pending_bet_insert_failed",503);
   return saved;
  },
  async markBetAccepted({merchantId:m,playerRef,requestId,debitKey,debitReceipt}){
   if(m!==merchantId||!debitReceipt||debitReceipt.ok!==true)throw fail("commercial_fruit_debit_unconfirmed",503);
   await db.prepare("UPDATE sharika_commercial_fruit_bets SET status='accepted',debit_receipt_json=?,accepted_at_ms=? WHERE merchant_id=? AND player_ref=? AND request_id=? AND status='pending' AND debit_key=?")
    .bind(JSON.stringify(debitReceipt),Date.now(),merchantId,playerRef,requestId,debitKey).run();
   const saved=await getBetByRequest(merchantId,playerRef,requestId);
   if(!saved||!["accepted","settling","settled"].includes(saved.status)||saved.debitKey!==debitKey)
    throw fail("commercial_fruit_accept_transition_failed",503);
   return saved;
  },
  async claimBetForSettlement({betId,merchantId:m,playerRef,nowMs=Date.now()}){
   if(m!==merchantId||!ID.test(String(betId||""))||!ID.test(playerRef||"")||!Number.isSafeInteger(nowMs))
    throw fail("commercial_fruit_settlement_claim_invalid",400);
   const leaseToken=randomHex(24),expires=nowMs+leaseMs;
   await db.prepare("UPDATE sharika_commercial_fruit_bets SET status='settling',settlement_lease_token=?,settlement_lease_expires_ms=?,settlement_attempts=settlement_attempts+1 WHERE id=? AND merchant_id=? AND player_ref=? AND (status='accepted' OR (status='settling' AND settlement_lease_expires_ms<=?)) AND EXISTS (SELECT 1 FROM sharika_commercial_fruit_rounds r WHERE r.merchant_id=sharika_commercial_fruit_bets.merchant_id AND r.game_id=sharika_commercial_fruit_bets.game_id AND r.round_id=sharika_commercial_fruit_bets.round_id AND r.closes_ms<=?)")
    .bind(leaseToken,expires,betId,merchantId,playerRef,nowMs,nowMs).run();
   const row=await db.prepare("SELECT b.*,r.seed_hex,r.commit_sha256 FROM sharika_commercial_fruit_bets b JOIN sharika_commercial_fruit_rounds r ON r.merchant_id=b.merchant_id AND r.game_id=b.game_id AND r.round_id=b.round_id WHERE b.id=? AND b.merchant_id=? AND b.player_ref=? AND b.status='settling' AND b.settlement_lease_token=?")
    .bind(betId,merchantId,playerRef,leaseToken).first();
   return row?{...mapBet(row),leaseToken,seedHex:row.seed_hex,commitment:row.commit_sha256}:null;
  },
  async reserveJackpotForRound({roundId,betId}){
   if(!/^fruit-royale:[0-9]{1,16}$/.test(roundId||"")||!ID.test(String(betId||"")))
    throw fail("commercial_fruit_jackpot_reservation_invalid",400);
   if(typeof db.batch!=="function")throw fail("commercial_fruit_d1_batch_required",503);
   // A pending debit may have an ambiguous upstream outcome. Do not freeze the
   // jackpot participant snapshot until every pre-close debit is resolved.
   const pending=await db.prepare("SELECT COUNT(*) AS pending_count FROM sharika_commercial_fruit_bets WHERE merchant_id=? AND game_id=? AND round_id=? AND status='pending'")
    .bind(merchantId,GAME,roundId).first();
   if(Number(pending?.pending_count||0)>0)throw fail("commercial_fruit_jackpot_pending_bets",503);
   // Reservation and immutable stake snapshot are committed together. A retry can
   // reconstruct neither a second budget nor a different participant set.
   await db.batch([
    db.prepare("INSERT OR IGNORE INTO sharika_commercial_fruit_jackpot_pools(merchant_id,coins) VALUES(?,0)").bind(merchantId),
    db.prepare("INSERT OR IGNORE INTO sharika_commercial_fruit_jackpot_reservations(merchant_id,game_id,round_id,budget,total_stake) SELECT ?,?,?,CAST(p.coins/2 AS INTEGER),SUM(b.amount) FROM sharika_commercial_fruit_jackpot_pools p JOIN sharika_commercial_fruit_bets b ON b.merchant_id=p.merchant_id WHERE p.merchant_id=? AND b.game_id=? AND b.round_id=? AND b.status IN ('accepted','settling','settled') GROUP BY p.merchant_id HAVING SUM(b.amount)>0").bind(merchantId,GAME,roundId,merchantId,GAME,roundId),
    db.prepare("INSERT OR IGNORE INTO sharika_commercial_fruit_jackpot_round_bets(merchant_id,game_id,round_id,bet_id,stake) SELECT b.merchant_id,b.game_id,b.round_id,b.id,b.amount FROM sharika_commercial_fruit_bets b WHERE b.merchant_id=? AND b.game_id=? AND b.round_id=? AND b.status IN ('accepted','settling','settled') AND EXISTS (SELECT 1 FROM sharika_commercial_fruit_jackpot_reservations r WHERE r.merchant_id=b.merchant_id AND r.game_id=b.game_id AND r.round_id=b.round_id) AND NOT EXISTS (SELECT 1 FROM sharika_commercial_fruit_jackpot_round_bets s WHERE s.merchant_id=b.merchant_id AND s.game_id=b.game_id AND s.round_id=b.round_id)").bind(merchantId,GAME,roundId)
   ]);
   const reservation=await db.prepare("SELECT budget,total_stake FROM sharika_commercial_fruit_jackpot_reservations WHERE merchant_id=? AND game_id=? AND round_id=?").bind(merchantId,GAME,roundId).first();
   if(!reservation)return {budget:0,totalStake:0,award:0};
   const snapshot=await db.prepare("SELECT bet_id,stake FROM sharika_commercial_fruit_jackpot_round_bets WHERE merchant_id=? AND game_id=? AND round_id=? ORDER BY bet_id").bind(merchantId,GAME,roundId).all();
   const rows=snapshot.results||[],total=BigInt(reservation.total_stake),budget=BigInt(reservation.budget);
   if(total<=0n||rows.length===0)throw fail("commercial_fruit_jackpot_snapshot_invalid",503);
   let prefix=0n;const statements=[];
   for(const row of rows){
    const before=prefix*budget/total;prefix+=BigInt(row.stake);
    const award=prefix*budget/total-before;
    statements.push(db.prepare("INSERT OR IGNORE INTO sharika_commercial_fruit_jackpot_awards(bet_id,merchant_id,game_id,round_id,amount) VALUES(?,?,?,?,?)")
     .bind(row.bet_id,merchantId,GAME,roundId,Number(award)));
   }
   await db.batch(statements);
   const saved=await db.prepare("SELECT amount FROM sharika_commercial_fruit_jackpot_awards WHERE bet_id=? AND merchant_id=? AND round_id=?").bind(betId,merchantId,roundId).first();
   return {budget:Number(budget),totalStake:Number(total),award:saved?.amount||0};
  },
  async markBetSettled({betId,leaseToken,payout,result,creditReceipt,settledAt=Date.now()}){
   if(!ID.test(String(betId||""))||!/^[a-f0-9]{48}$/.test(leaseToken||"")||!Number.isSafeInteger(payout)||payout<0||!result||
    (payout>0&&(!creditReceipt||creditReceipt.ok!==true)))throw fail("commercial_fruit_settlement_finalize_invalid",400);
   const receipt=JSON.stringify(creditReceipt||{ok:true,amount:0,kind:"no_payout"});
   await db.prepare("UPDATE sharika_commercial_fruit_bets SET status='settled',payout=?,outcome_json=?,credit_receipt_json=?,settled_at_ms=?,settlement_lease_token=NULL,settlement_lease_expires_ms=NULL WHERE id=? AND status='settling' AND settlement_lease_token=?")
    .bind(payout,JSON.stringify(result),receipt,settledAt,betId,leaseToken).run();
   const saved=mapBet(await db.prepare("SELECT * FROM sharika_commercial_fruit_bets WHERE id=?").bind(betId).first());
   if(saved?.status==="settled"&&saved.payout===payout)return saved;
   throw fail("commercial_fruit_settlement_lease_lost",409);
  }
 });
}
