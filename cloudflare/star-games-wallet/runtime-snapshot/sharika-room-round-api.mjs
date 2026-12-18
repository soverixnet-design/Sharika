import {
  ROOM_ROUND_GAME_SLUGS, roomRoundConfig, roomRoundPhase, createRoomRoundResult,
  validateRoomRoundBets, calculateRoomRoundPayout, roomRoundWinningSlots
} from './sharika-room-round.mjs';
import {createHostedGameWalletIntent,executeHostedGameWalletIntent} from './sharika-wallet-saga.mjs';
import {tpjpContribution,calculateTpjpJackpot} from './sharika-tpjp-jackpot.mjs';

const JSON_HEADERS={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:JSON_HEADERS});
const sha=async value=>{const d=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value));return [...new Uint8Array(d)].map(x=>x.toString(16).padStart(2,"0")).join("")};
const parseExtra=value=>{try{return value?JSON.parse(value):null}catch{return null}};
const commandPattern=/^[A-Za-z0-9:_-]{8,80}$/;
const validSession=s=>s&&ROOM_ROUND_GAME_SLUGS.includes(s.gameSlug)&&["room","center"].includes(s.gameMode)&&
  typeof s.authUid==="string"&&typeof s.roomId==="string"&&s.roomId.length>0&&typeof s.tableId==="string"&&
  typeof s.gameSessionToken==="string";

async function ensureRoundRecord(db,slug,roundNo){
  let row=await db.prepare("SELECT result_index,result_extra_json,result_hash FROM hosted_game_rounds WHERE game_slug=? AND round_no=?")
    .bind(slug,roundNo).first();
  if(!row){
    const seeds=crypto.getRandomValues(new Uint32Array(2));
    const result=createRoomRoundResult(slug,seeds[0],seeds[1]);
    const extra=result.extra?JSON.stringify(result.extra):null;
    const resultHash=await sha(JSON.stringify({slug,roundNo,result}));
    await db.prepare("INSERT OR IGNORE INTO hosted_game_rounds(game_slug,round_no,result_index,result_extra_json,result_hash) VALUES(?,?,?,?,?)")
      .bind(slug,roundNo,result.main,extra,resultHash).run();
    row=await db.prepare("SELECT result_index,result_extra_json,result_hash FROM hosted_game_rounds WHERE game_slug=? AND round_no=?")
      .bind(slug,roundNo).first();
  }
  if(!row||!Number.isSafeInteger(Number(row.result_index))||typeof row.result_hash!=="string")
    throw new Error("room_round_result_unavailable");
  const main=Number(row.result_index),extra=parseExtra(row.result_extra_json);
  return {roundNo,main,extra,lit:roomRoundWinningSlots(slug,main,extra),resultHash:row.result_hash};
}
async function ensureRound(db,slug,now){
  const phase=roomRoundPhase(slug,now),record=await ensureRoundRecord(db,slug,phase.roundNo);
  return {...phase,...record};
}
const roundIdOf=r=>String(r.roundNo);
const betPayload=(roundId,bets)=>({round_id:roundId,bets});
const requestId=async(prefix,value)=>prefix+":"+await sha(value);
export function roomRoundCurrentBalance(session,settlement){
  return settlement?._freshReceipt===true&&Number.isSafeInteger(Number(settlement.receipt_coins))
    ?Number(settlement.receipt_coins):Number(session?.coins||0);
}
export function roomRoundJackpotAmount(claim){
  return claim?.status==="paid"&&Number.isSafeInteger(Number(claim.share))&&Number(claim.share)>0
    ?Number(claim.share):0;
}

async function postTpjpContribution(db,session,command){
  if(session.gameSlug!=="star-tpjp")return null;
  const stake=Number(command.stake),contribution=tpjpContribution(stake);
  const id=await sha(["tpjp-contribution",session.authUid,command.id].join(":"));
  const ledgerId=contribution>0?await sha(["tpjp-pool-contribution",command.id].join(":")):null;
  const request= "tpjp:contrib:"+await sha([session.authUid,command.id].join(":"));
  await db.prepare(`INSERT OR IGNORE INTO hosted_game_tpjp_contributions
    (id,game_slug,auth_uid,room_id,table_id,round_no,command_id,stake,contribution,bets_json,payload_hash,status)
    VALUES(?,'star-tpjp',?,?,?,?,?,?,?,?,?,'pending')`)
    .bind(id,session.authUid,session.roomId,session.tableId,Number(command.round_no),command.command_id,
      stake,contribution,command.bets_json,command.payload_hash).run();
  const saved=await db.prepare("SELECT * FROM hosted_game_tpjp_contributions WHERE game_slug='star-tpjp' AND auth_uid=? AND command_id=?")
    .bind(session.authUid,command.command_id).first();
  if(!saved||saved.id!==id||Number(saved.stake)!==stake||Number(saved.contribution)!==contribution||
     saved.payload_hash!==command.payload_hash)throw new Error("tpjp_contribution_conflict");
  if(contribution>0){
    await db.prepare(`INSERT OR IGNORE INTO hosted_game_tpjp_pool_ledger
      (id,game_slug,round_no,entry_type,amount,request_id,reference_id)
      VALUES(?,'star-tpjp',?,'contribution',?,?,?)`)
      .bind(ledgerId,Number(command.round_no),contribution,request,id).run();
    const ledger=await db.prepare("SELECT id,amount,reference_id FROM hosted_game_tpjp_pool_ledger WHERE request_id=?")
      .bind(request).first();
    if(!ledger||ledger.id!==ledgerId||Number(ledger.amount)!==contribution||ledger.reference_id!==id)
      throw new Error("tpjp_contribution_ledger_conflict");
  }
  await db.prepare("UPDATE hosted_game_tpjp_contributions SET ledger_id=?,status='posted',updated_at=CURRENT_TIMESTAMP WHERE id=? AND status IN ('pending','posted')")
    .bind(ledgerId,id).run();
  const posted=await db.prepare("SELECT status,ledger_id FROM hosted_game_tpjp_contributions WHERE id=?").bind(id).first();
  if(!posted||posted.status!=="posted"||posted.ledger_id!==(ledgerId||null))throw new Error("tpjp_contribution_post_failed");
  return {stake,contribution};
}

export async function completePendingDebit({db,env,session,command}){
  let intent=null;
  if(["debit_pending","debited","settlement_pending","settled"].includes(command.status)){
    intent=await executeHostedGameWalletIntent({db,env,session,intentId:command.debit_intent_id});
    if(intent.status!=="complete")throw new Error("room_round_debit_not_complete");
    if(command.status==="debit_pending"){
      await db.prepare("UPDATE hosted_game_round_commands SET status='debited',updated_at=CURRENT_TIMESTAMP WHERE id=? AND status IN ('debit_pending','debited')")
        .bind(command.id).run();
    }
  }
  await postTpjpContribution(db,session,command);
  return intent;
}

async function settlePlayerRound({db,env,session,round}){
  let saved=await db.prepare("SELECT * FROM hosted_game_round_settlements WHERE game_slug=? AND auth_uid=? AND round_no=?")
    .bind(session.gameSlug,session.authUid,round.roundNo).first();
  if(saved?.status==="settled")return saved;
  if(!saved){
    const rows=await db.prepare("SELECT id,bets_json,status FROM hosted_game_round_commands WHERE game_slug=? AND auth_uid=? AND room_id=? AND table_id=? AND round_no=? AND status IN ('debited','settlement_pending','settled') ORDER BY created_at ASC")
      .bind(session.gameSlug,session.authUid,session.roomId,session.tableId,round.roundNo).all();
    if(!rows.results?.length)return null;
    const allBets=[];
    for(const row of rows.results){let bets;try{bets=JSON.parse(row.bets_json)}catch{throw new Error("room_round_persisted_bets_invalid")}allBets.push(...bets)}
    const payout=calculateRoomRoundPayout(session.gameSlug,allBets,{main:round.main,extra:round.extra});
    const settlementId=await sha([session.gameSlug,session.authUid,String(round.roundNo)].join(":"));
    const creditRequest=payout.payout>0?await requestId("win",settlementId):null;
    let creditIntent=null;
    if(payout.payout>0){
      creditIntent=await createHostedGameWalletIntent({db,session,action:"credit",amount:payout.payout,
        requestId:creditRequest,roundId:String(round.roundNo),
        payload:{kind:"room-round-payout",round_no:round.roundNo,result_hash:round.resultHash,bets:allBets,payout:payout.payout}});
    }
    await db.prepare(`INSERT OR IGNORE INTO hosted_game_round_settlements
      (id,game_slug,auth_uid,room_id,table_id,round_no,stake,payout,net,result_hash,credit_intent_id,status)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`)
      .bind(settlementId,session.gameSlug,session.authUid,session.roomId,session.tableId,round.roundNo,
        payout.stake,payout.payout,payout.net,round.resultHash,creditIntent?.id||null,
        payout.payout>0?"credit_pending":"settled").run();
    saved=await db.prepare("SELECT * FROM hosted_game_round_settlements WHERE game_slug=? AND auth_uid=? AND round_no=?")
      .bind(session.gameSlug,session.authUid,round.roundNo).first();
    if(!saved||Number(saved.stake)!==payout.stake||Number(saved.payout)!==payout.payout||
       saved.result_hash!==round.resultHash||saved.credit_intent_id!==(creditIntent?.id||null))
      throw new Error("room_round_settlement_conflict");
    await db.prepare("UPDATE hosted_game_round_commands SET status='settlement_pending',updated_at=CURRENT_TIMESTAMP WHERE game_slug=? AND auth_uid=? AND round_no=? AND status='debited'")
      .bind(session.gameSlug,session.authUid,round.roundNo).run();
  }
  if(saved.status==="credit_pending"){
    const receipt=await executeHostedGameWalletIntent({db,env,session,intentId:saved.credit_intent_id});
    if(receipt.status!=="complete")throw new Error("room_round_credit_not_complete");
    await db.prepare("UPDATE hosted_game_round_settlements SET status='settled',receipt_coins=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='credit_pending'")
      .bind(receipt.coins,saved.id).run();
    saved=await db.prepare("SELECT * FROM hosted_game_round_settlements WHERE id=?").bind(saved.id).first();
    if(saved)saved={...saved,_freshReceipt:receipt.replayed!==true};
  }
  await db.prepare("UPDATE hosted_game_round_commands SET status='settled',updated_at=CURRENT_TIMESTAMP WHERE game_slug=? AND auth_uid=? AND round_no=? AND status IN ('debited','settlement_pending')")
    .bind(session.gameSlug,session.authUid,round.roundNo).run();
  return saved;
}

async function ensureTpjpRunArtifacts({db,run}){
  if(Number(run.paid)>0){
    const existingLedger=await db.prepare("SELECT amount,reference_id FROM hosted_game_tpjp_pool_ledger WHERE entry_type='jackpot_reserve' AND reference_id=?")
      .bind(run.id).first();
    // A paid run and its reserve are committed in one D1 batch. A missing
    // reserve is therefore corruption, not a cue to debit the pool on replay.
    if(!existingLedger||Number(existingLedger.amount)!==Number(run.paid)||existingLedger.reference_id!==run.id)
      throw new Error("tpjp_pool_reserve_conflict");
  }
  let shares;
  try{shares=JSON.parse(run.shares_json)}catch{throw new Error("tpjp_saved_shares_invalid")}
  if(!Array.isArray(shares)||shares.length!==Number(run.winners))throw new Error("tpjp_saved_shares_invalid");
  for(const share of shares){
    if(!share||typeof share.authUid!=="string"||!share.authUid||
       !Number.isSafeInteger(share.mainStake)||share.mainStake<1||
       !Number.isSafeInteger(share.share)||share.share<1)throw new Error("tpjp_saved_share_invalid");
    const claimId=await sha(["tpjp-claim",run.id,share.authUid].join(":"));
    await db.prepare(`INSERT OR IGNORE INTO hosted_game_tpjp_claims
      (id,run_id,game_slug,round_no,auth_uid,main_stake,share,status)
      VALUES(?,?,'star-tpjp',?,?,?,?,'pending')`)
      .bind(claimId,run.id,Number(run.round_no),share.authUid,share.mainStake,share.share).run();
    const claim=await db.prepare("SELECT id,main_stake,share FROM hosted_game_tpjp_claims WHERE run_id=? AND auth_uid=?")
      .bind(run.id,share.authUid).first();
    if(!claim||claim.id!==claimId||Number(claim.main_stake)!==share.mainStake||Number(claim.share)!==share.share)
      throw new Error("tpjp_claim_conflict");
  }
  const count=await db.prepare("SELECT COUNT(*) AS n FROM hosted_game_tpjp_claims WHERE run_id=?").bind(run.id).first();
  if(Number(count?.n||0)!==shares.length)throw new Error("tpjp_claim_count_conflict");
  return run;
}

async function finalizeTpjpRound({db,round}){
  const existing=await db.prepare("SELECT * FROM hosted_game_tpjp_runs WHERE game_slug='star-tpjp' AND round_no=?")
    .bind(round.roundNo).first();
  if(existing){
    if(existing.result_hash!==round.resultHash)throw new Error("tpjp_run_conflict");
    return ensureTpjpRunArtifacts({db,run:existing});
  }
  const pending=await db.prepare(`SELECT COUNT(*) AS n
    FROM hosted_game_round_commands c
    LEFT JOIN hosted_game_tpjp_contributions t
      ON t.game_slug=c.game_slug AND t.auth_uid=c.auth_uid AND t.command_id=c.command_id
    WHERE c.game_slug='star-tpjp' AND c.round_no=?
      AND c.status IN ('debit_pending','debited','settlement_pending','settled')
      AND (t.id IS NULL OR t.status<>'posted')`).bind(round.roundNo).first();
  if(Number(pending?.n||0)>0)throw new Error("tpjp_contributions_pending");
  const pool=await db.prepare("SELECT pool_balance FROM hosted_game_tpjp_pool_state WHERE game_slug='star-tpjp'").first();
  if(!pool)throw new Error("tpjp_pool_state_missing");
  const rows=await db.prepare("SELECT auth_uid,bets_json FROM hosted_game_round_commands WHERE game_slug='star-tpjp' AND round_no=? AND status IN ('debited','settlement_pending','settled')")
    .bind(round.roundNo).all();
  const bets=[];
  for(const row of rows.results||[]){
    let list;try{list=JSON.parse(row.bets_json)}catch{throw new Error("tpjp_persisted_bets_invalid")}
    for(const bet of list)bets.push({authUid:row.auth_uid,slot:Number(bet.slot),amount:Number(bet.amount)});
  }
  const result=calculateTpjpJackpot({poolBefore:Number(pool.pool_balance),hand:Number(round.extra?.hand||0),
    mainSlot:Number(round.main),bets});
  const runId=await sha(["tpjp-run",String(round.roundNo),round.resultHash].join(":"));
  const sharesJson=JSON.stringify(result.shares);
  // The pool snapshot, run row and reserve ledger are one conditional D1 batch.
  // If another round or a late contribution changes the pool after the read,
  // this INSERT selects no row and the caller retries against the new balance.
  const statements=[db.prepare(`INSERT OR IGNORE INTO hosted_game_tpjp_runs
    (id,game_slug,round_no,result_hash,hand,main_slot,main_total,grade,pct,pool_before,distributable,paid,pool_after,winners,shares_json,status)
    SELECT ?,'star-tpjp',?,?,?,?,?,?,?,?,?,?,?,?,?,'reserved'
    WHERE (SELECT pool_balance FROM hosted_game_tpjp_pool_state WHERE game_slug='star-tpjp')=?
      AND NOT EXISTS(
        SELECT 1 FROM hosted_game_round_commands c
        LEFT JOIN hosted_game_tpjp_contributions t
          ON t.game_slug=c.game_slug AND t.auth_uid=c.auth_uid AND t.command_id=c.command_id
        WHERE c.game_slug='star-tpjp' AND c.round_no=?
          AND c.status IN ('debit_pending','debited','settlement_pending','settled')
          AND (t.id IS NULL OR t.status<>'posted')
      )`).bind(runId,round.roundNo,round.resultHash,result.hand,result.mainSlot,result.mainTotal,
        result.grade,result.pct,result.poolBefore,result.distributable,result.paid,result.poolAfter,
        result.winners,sharesJson,Number(pool.pool_balance),round.roundNo)];
  if(result.paid>0){
    statements.push(db.prepare(`INSERT OR IGNORE INTO hosted_game_tpjp_pool_ledger
      (id,game_slug,round_no,entry_type,amount,request_id,reference_id)
      SELECT ?,'star-tpjp',round_no,'jackpot_reserve',paid,?,id
      FROM hosted_game_tpjp_runs r WHERE id=? AND result_hash=? AND paid>0
        AND NOT EXISTS(SELECT 1 FROM hosted_game_tpjp_pool_ledger l
          WHERE l.entry_type='jackpot_reserve' AND l.reference_id=r.id)`)
      .bind(await sha(["tpjp-reserve",runId].join(":")),"tpjp:reserve:"+runId,runId,round.resultHash));
  }
  await db.batch(statements);
  const saved=await db.prepare("SELECT * FROM hosted_game_tpjp_runs WHERE game_slug='star-tpjp' AND round_no=?")
    .bind(round.roundNo).first();
  if(!saved)throw new Error("tpjp_pool_changed_retry");
  if(saved.id!==runId||saved.result_hash!==round.resultHash)throw new Error("tpjp_run_conflict");
  return ensureTpjpRunArtifacts({db,run:saved});
}

async function payTpjpClaims({db,env,session,currentRoundNo}){
  if(session.gameSlug!=="star-tpjp")return null;
  const due=await db.prepare(`SELECT c.* FROM hosted_game_tpjp_claims c
    WHERE c.game_slug='star-tpjp' AND c.round_no<=? AND c.auth_uid=? AND c.status<>'paid'
    ORDER BY c.round_no ASC LIMIT 25`).bind(currentRoundNo,session.authUid).all();
  let last=null;
  for(const claim of due.results||[]){
  let intentId=claim.credit_intent_id;
  if(!intentId){
    const request="tpjp-jackpot:"+await sha([claim.run_id,claim.auth_uid].join(":"));
    const intent=await createHostedGameWalletIntent({db,session,action:"credit",amount:Number(claim.share),
      requestId:request,roundId:String(claim.round_no),
      payload:{kind:"star-tpjp-jackpot",run_id:claim.run_id,claim_id:claim.id,share:Number(claim.share)}});
    intentId=intent.id;
    await db.prepare("UPDATE hosted_game_tpjp_claims SET credit_intent_id=?,status='credit_pending',updated_at=CURRENT_TIMESTAMP WHERE id=? AND credit_intent_id IS NULL")
      .bind(intentId,claim.id).run();
  }
  const current=await db.prepare("SELECT * FROM hosted_game_tpjp_claims WHERE id=?").bind(claim.id).first();
  if(!current||current.credit_intent_id!==intentId)throw new Error("tpjp_claim_intent_conflict");
  const receipt=await executeHostedGameWalletIntent({db,env,session,intentId});
  if(receipt.status!=="complete")throw new Error("tpjp_claim_credit_pending");
  await db.prepare("UPDATE hosted_game_tpjp_claims SET status='paid',receipt_coins=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='credit_pending'")
    .bind(receipt.coins,claim.id).run();
  last=await db.prepare("SELECT * FROM hosted_game_tpjp_claims WHERE id=?").bind(claim.id).first();
  }
  return last;
}

async function settleOutstandingPlayerRounds({db,env,session,currentRoundNo}){
  const debitQueue=await db.prepare("SELECT * FROM hosted_game_round_commands WHERE game_slug=? AND auth_uid=? AND room_id=? AND table_id=? AND round_no<=? AND status IN ('debit_pending','debited') ORDER BY round_no ASC,created_at ASC LIMIT 25")
    .bind(session.gameSlug,session.authUid,session.roomId,session.tableId,currentRoundNo).all();
  for(const command of debitQueue.results||[])await completePendingDebit({db,env,session,command});
  const q=await db.prepare("SELECT DISTINCT round_no FROM hosted_game_round_commands WHERE game_slug=? AND auth_uid=? AND room_id=? AND table_id=? AND round_no<? AND status IN ('debited','settlement_pending') ORDER BY round_no ASC LIMIT 25")
    .bind(session.gameSlug,session.authUid,session.roomId,session.tableId,currentRoundNo).all();
  for(const item of q.results||[]){
    const roundNo=Number(item.round_no);
    const row=await db.prepare("SELECT result_index,result_extra_json,result_hash FROM hosted_game_rounds WHERE game_slug=? AND round_no=?")
      .bind(session.gameSlug,roundNo).first();
    if(!row)throw new Error("room_round_historical_result_missing");
    const main=Number(row.result_index),extra=parseExtra(row.result_extra_json);
    const historicalRound={roundNo,main,extra,resultHash:row.result_hash};
    await settlePlayerRound({db,env,session,round:historicalRound});
  }
  if(session.gameSlug==="star-tpjp"){
    const prior=await db.prepare("SELECT round_no,result_index,result_extra_json,result_hash FROM hosted_game_rounds WHERE game_slug='star-tpjp' AND round_no<? ORDER BY round_no ASC LIMIT 25")
      .bind(currentRoundNo).all();
    for(const row of prior.results||[]){
      await finalizeTpjpRound({db,round:{roundNo:Number(row.round_no),main:Number(row.result_index),
        extra:parseExtra(row.result_extra_json),resultHash:row.result_hash}});
    }
  }
}

async function collectBets(db,slug,roundNo,uid=null){
  const sql=uid
    ?"SELECT bets_json FROM hosted_game_round_commands WHERE game_slug=? AND round_no=? AND auth_uid=? AND status IN ('debited','settlement_pending','settled')"
    :"SELECT bets_json FROM hosted_game_round_commands WHERE game_slug=? AND round_no=? AND status IN ('debited','settlement_pending','settled')";
  const q=uid
    ?await db.prepare("SELECT auth_uid,bets_json FROM hosted_game_round_commands WHERE game_slug=? AND round_no=? AND auth_uid=? AND status IN ('debited','settlement_pending','settled')").bind(slug,roundNo,uid).all()
    :await db.prepare("SELECT auth_uid,bets_json FROM hosted_game_round_commands WHERE game_slug=? AND round_no=? AND status IN ('debited','settlement_pending','settled')").bind(slug,roundNo).all();
  const totals=Object.create(null),playerSets=Object.create(null);
  for(const row of q.results||[]){let bets;try{bets=JSON.parse(row.bets_json)}catch{continue}
    for(const b of bets){const slot=Number(b.slot),amount=Number(b.amount);totals[slot]=(totals[slot]||0)+amount;
      if(!playerSets[slot])playerSets[slot]=new Set();playerSets[slot].add(row.auth_uid)}
  }
  const players=Object.create(null);for(const [slot,set] of Object.entries(playerSets))players[slot]=set.size;
  return {totals,players};
}

export function roomRoundHistoryWindow(gameSlug,now=Date.now()){
  const phase=roomRoundPhase(gameSlug,now);
  const endRound=phase.roundNo-1;
  return {startRound:Math.max(0,endRound-19),endRound,count:Math.min(20,endRound+1),phase:phase.phase,currentRound:phase.roundNo};
}
async function completedRoundHistory(db,gameSlug,now){
  const window=roomRoundHistoryWindow(gameSlug,now);
  // Fill missing historical result rows in one D1 batch. The previous
  // per-round SELECT/INSERT loop made every state poll issue up to 40 D1
  // round trips, causing multi-second room loads and slow game polling.
  if(window.endRound>=window.startRound){
    const inserts=[];
    for(let n=window.startRound;n<=window.endRound;n++){
      const seeds=crypto.getRandomValues(new Uint32Array(2));
      const result=createRoomRoundResult(gameSlug,seeds[0],seeds[1]);
      const extra=result.extra?JSON.stringify(result.extra):null;
      const resultHash=await sha(JSON.stringify({slug:gameSlug,roundNo:n,result}));
      inserts.push(db.prepare("INSERT OR IGNORE INTO hosted_game_rounds(game_slug,round_no,result_index,result_extra_json,result_hash) VALUES(?,?,?,?,?)")
        .bind(gameSlug,n,result.main,extra,resultHash));
    }
    if(inserts.length)await db.batch(inserts);
  }
  const q=window.endRound<window.startRound?{results:[]}:await db.prepare(
    "SELECT round_no,result_index,result_extra_json FROM hosted_game_rounds WHERE game_slug=? AND round_no BETWEEN ? AND ? ORDER BY round_no DESC LIMIT 20"
  ).bind(gameSlug,window.startRound,window.endRound).all();
  return (q.results||[]).map(row=>roomRoundHistoryRow(gameSlug,row));
}

export function roomRoundHistoryRow(gameSlug,row){
  const extra=parseExtra(row.result_extra_json),main=Number(row.result_index);
  const lit=roomRoundWinningSlots(gameSlug,main,extra);
  const isTeenPatti=gameSlug==="star-tp"||gameSlug==="star-tpjp";
  const isRoulette=gameSlug.startsWith("star-orbit-")||gameSlug.startsWith("star-royal-");
  const resultExtra=isTeenPatti&&extra?{
    pokers:extra.pokers||[],hand:extra.hand||0,
    ...(gameSlug==="star-tpjp"?{slot:extra.slot??-1,slotShow:extra.slotShow||[]}:{})
  }:isRoulette?{number:main}:extra;
  // Older recovered game bundles read top-level main/lit/extra, while newer
  // clients consume result.main/result.lit. Publish both shapes during the
  // transition so Last 20 never renders an unknown face or an empty strip.
  const result={main,lit,...(isTeenPatti&&extra?{extra:resultExtra}:isRoulette?{extra:resultExtra}:{})};
  return {roundId:String(row.round_no),main,lit,
    ...(extra?.event?{event:extra.event}:{}),
    ...(resultExtra?{extra:resultExtra}:{}),result};
}

async function stateResponse({db,env,session,now}){
  const cfg=roomRoundConfig(session.gameSlug),round=await ensureRound(db,session.gameSlug,now);
  const roundHistory=await completedRoundHistory(db,session.gameSlug,now);
  await settleOutstandingPlayerRounds({db,env,session,currentRoundNo:round.roundNo});
  if(session.gameSlug==="star-tpjp"&&round.phase==="settle"){
    await finalizeTpjpRound({db,round});
  }
  if(session.gameSlug==="star-tpjp"){
    await payTpjpClaims({db,env,session,currentRoundNo:round.rou

--- TRUNCATED ---
Response was ~8,639 tokens (limit: 6,000). Use more specific queries to reduce response size.