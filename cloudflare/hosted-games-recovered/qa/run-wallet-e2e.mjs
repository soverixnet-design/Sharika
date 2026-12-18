import { createHash, randomBytes, randomUUID } from "node:crypto";
import { calculateRoomRoundPayout, roomRoundPhase, roomRoundWinningSlots } from "../sharika-room-round.mjs";

const ACCOUNT_ID = "d81cf7c48fb9b36d468cb0a08720cd74";
const SHARIKA_DB = "b2c62252-12a5-4740-90c7-01a536d9a39a";
const GAME_DB = "efab521f-9e92-457f-8e16-a51804fc63b7";
const GAME_ORIGIN = "https://star-games-wallet-staging.soverixnet.workers.dev";
const TOKEN = process.env.CLOUDFLARE_API_TOKEN;
const GAME_SLUG = process.env.GAME_SLUG || "star-food";
const ALLOWED = new Set(["star-77","star-food","lantern","star-fruit","star-tp","star-tpjp","star-lion","star-monkey-1","star-monkey-2","star-monkey-3","star-football-1","star-football-2","star-football-3","star-racing-1","star-racing-2","star-racing-3","star-forest-1","star-forest-2","star-forest-3","star-royal-1","star-royal-2","star-royal-3","star-orbit-1","star-orbit-2","star-orbit-3"]);
const AMOUNT = 100;
if (!TOKEN) throw new Error("CLOUDFLARE_API_TOKEN is required");
if (process.env.CLOUDFLARE_ACCOUNT_ID !== ACCOUNT_ID) throw new Error("Unexpected Cloudflare account");
if (!ALLOWED.has(GAME_SLUG)) throw new Error("Unsupported room-round E2E game slug");

const sha256 = value => createHash("sha256").update(value).digest("hex");
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
async function d1(databaseId, sql, params = []) {
  const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${ACCOUNT_ID}/d1/database/${databaseId}/query`, {
    method:"POST", headers:{authorization:`Bearer ${TOKEN}`,"content-type":"application/json"},
    body:JSON.stringify({sql,params})
  });
  const data = await response.json();
  if (!response.ok || data.success !== true) throw new Error(`D1 query failed (${response.status}): ${JSON.stringify(data.errors || data)}`);
  return data.result?.[0]?.results || [];
}
async function gameFetch(path,{cookie="",method="GET",body}={}) {
  const headers={origin:GAME_ORIGIN,"sec-fetch-site":"same-origin"};
  if(cookie)headers.cookie=cookie;
  if(body!==undefined)headers["content-type"]="application/json";
  const response=await fetch(GAME_ORIGIN+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),redirect:"error"});
  const raw=await response.text();let payload;
  try{payload=JSON.parse(raw)}catch{payload={raw:raw.slice(0,500)}}
  return {status:response.status,headers:response.headers,body:payload};
}
const report={test:"deployed-staging-room-round-worker-to-sharika-wallet",environment:"staging",game_slug:GAME_SLUG,synthetic_launch_fixture:true,firebase_token_issuance_tested:false};
let launchId=null,sessionId=null,userUid=null;
try{
  const nonce=randomBytes(6).toString("hex");
  userUid=`qa-hosted-e2e-20261218-${GAME_SLUG}-${nonce}`;
  const publicNo=88000000+randomBytes(4).readUInt32BE(0)%11999999;
  const launchTicket=randomBytes(32).toString("base64url"),ticketHash=sha256(launchTicket);
  launchId=`qa-launch-${randomUUID()}`;
  const nowSeconds=Math.floor(Date.now()/1000);
  const collision=await d1(SHARIKA_DB,"SELECT auth_uid,public_no FROM sharika_users WHERE auth_uid=? OR public_no=?",[userUid,publicNo]);
  if(collision.length)throw new Error("Synthetic QA identity collision");
  await d1(SHARIKA_DB,"INSERT INTO sharika_users(public_no,auth_uid,name,birthdate,minor,coins,country) VALUES(?,?,?,'1990-01-01',0,10000,'QA')",[publicNo,userUid,"Hosted Wallet E2E QA"]);
  await d1(SHARIKA_DB,"INSERT INTO sharika_game_launch_sessions(id,ticket_hash,game_slug,auth_uid,room_id,match_id,expires_at,table_id,game_mode) VALUES(?,?,?, ?,NULL,NULL,?,'main','center')",[launchId,ticketHash,GAME_SLUG,userUid,nowSeconds+180]);

  const before=(await d1(SHARIKA_DB,"SELECT coins,status,minor FROM sharika_users WHERE auth_uid=?",[userUid]))[0];
  if(!before||before.status!=="active"||Number(before.minor)!==0||Number(before.coins)!==10000)throw new Error("Synthetic QA user precondition failed");
  const preflight=(await d1(SHARIKA_DB,
    "SELECT l.game_slug,l.auth_uid,l.room_id,l.table_id,l.game_mode,l.expires_at,l.consumed_at,i.enabled,i.wallet_mode,u.status,u.minor,(l.ticket_hash=?) AS ticket_hash_matches,(l.expires_at>?) AS ticket_not_expired FROM sharika_game_launch_sessions l JOIN sharika_game_integrations i ON i.game_slug=l.game_slug JOIN sharika_users u ON u.auth_uid=l.auth_uid WHERE l.id=?",
    [ticketHash,nowSeconds,launchId]))[0];
  report.launch_preflight=preflight;
  if(!preflight||preflight.game_slug!==GAME_SLUG||preflight.ticket_hash_matches!==1||preflight.ticket_not_expired!==1||
    Number(preflight.enabled)!==1||preflight.wallet_mode!=="sharika-coins"||preflight.status!=="active"||
    Number(preflight.minor)!==0||preflight.game_mode!=="center"||preflight.room_id!==null||preflight.consumed_at!==null)
    throw new Error("Synthetic launch ticket preflight failed");

  const redemption=await gameFetch("/api/sharika/session/redeem",{method:"POST",body:{launch_ticket:launchTicket,game_slug:GAME_SLUG}});
  report.redemption_http_status=redemption.status;
  if(redemption.status!==201)throw new Error(`Worker redemption failed: ${JSON.stringify(redemption.body)}`);
  const setCookie=redemption.headers.get("set-cookie")||"",cookie=setCookie.split(";")[0];
  if(!cookie.startsWith("__Host-sharika_game_session="))throw new Error("HttpOnly session cookie was not set");
  const token=decodeURIComponent(cookie.slice(cookie.indexOf("=")+1)),tokenHash=sha256(token);
  const providerSession=(await d1(GAME_DB,"SELECT id,game_slug,auth_uid,room_id,table_id,game_mode FROM sharika_app_game_sessions WHERE token_hash=?",[tokenHash]))[0];
  if(!providerSession||providerSession.game_slug!==GAME_SLUG||providerSession.auth_uid!==userUid||providerSession.room_id!=="center"||providerSession.game_mode!=="center")
    throw new Error("Hosted Worker did not persist the redeemed Sharika session");
  sessionId=providerSession.id;

  // Verify the exact static game document and bundle the app will render after
  // the HttpOnly cookie is installed. This catches demo-wallet fallbacks that
  // a direct API-only E2E would otherwise miss.
  const pageResponse=await fetch(GAME_ORIGIN+`/games/${GAME_SLUG}/index.html`,{
    headers:{origin:GAME_ORIGIN,"sec-fetch-site":"same-origin",cookie},redirect:"error"
  });
  const pageHtml=await pageResponse.text();
  if(!pageResponse.ok||/Demo\s+coins|VCOIN/i.test(pageHtml)||!/<title[^>]*>/.test(pageHtml))
    throw new Error(`Authenticated game page did not load cleanly: HTTP ${pageResponse.status}`);
  report.game_page_http_status=pageResponse.status;
  // Recovered games do not all use the same bundle filename. Verify every
  // executable script and module-preload referenced by the authenticated page.
  const scriptSources=[
    ...[...pageHtml.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/gi)].map(x=>x[1]),
    ...[...pageHtml.matchAll(/<link\b(?=[^>]*\brel=["']modulepreload["'])[^>]*\bhref=["']([^"']+)["'][^>]*>/gi)].map(x=>x[1]),
    ...[...pageHtml.matchAll(/<link\b(?=[^>]*\brel=["']preload["'])(?=[^>]*\bas=["']script["'])[^>]*\bhref=["']([^"']+)["'][^>]*>/gi)].map(x=>x[1])
  ];
  const uniqueScripts=[...new Set(scriptSources)];
  if(!uniqueScripts.length)throw new Error("Authenticated game page has no executable JavaScript assets");
  const bundleChecks=[];
  for(const source of uniqueScripts){
    const scriptUrl=new URL(source,GAME_ORIGIN+`/games/${GAME_SLUG}/index.html`);
    if(scriptUrl.origin!==new URL(GAME_ORIGIN).origin)throw new Error("Authenticated game page references a foreign script origin");
    const response=await fetch(scriptUrl,{headers:{origin:GAME_ORIGIN,"sec-fetch-site":"same-origin",cookie},redirect:"error"});
    const body=await response.text();
    const demoCurrency=/Demo\s+coins|Virtual\s+coins|VCOIN/i.test(body);
    bundleChecks.push({path:scriptUrl.pathname,status:response.status,bytes:body.length,demo_currency:demoCurrency});
    if(!response.ok||demoCurrency)throw new Error(`Authenticated game script failed wallet check: ${scriptUrl.pathname} HTTP ${response.status} demo_currency=${demoCurrency}`);
  }
  report.game_bundle_checks=bundleChecks;

  const deadline=Date.now()+65000;let betState=null;
  while(Date.now()<deadline){
    const clock=roomRoundPhase(GAME_SLUG,Date.now());
    if(clock.phase==="bet"&&clock.msLeft>=5000){
      const current=await gameFetch("/api/room-round/state",{cookie});
      if(current.status!==200)throw new Error(`Authenticated state failed: ${JSON.stringify(current.body)}`);
      const state=current.body.state,round=state?.round;
      if(round?.phase==="bet"&&Number(round.msLeft)>=5000){
        if(!Number.isFinite(Number(round.endsAt))||Number(round.endsAt)<=Date.now())
          throw new Error(`Game timer state has no future endsAt: ${JSON.stringify(round)}`);
        const history=state.last20||state.history;
        if(!Array.isArray(history)||history.length===0)
          throw new Error("Game Last 20 state is empty");
        for(const row of history){
          if(!Number.isInteger(Number(row.main))||!Array.isArray(row.lit)||row.lit.length===0)
            throw new Error(`Game Last 20 result is not flattened for the recovered UI: ${JSON.stringify(row)}`);
          if((GAME_SLUG==="star-tp"||GAME_SLUG==="star-tpjp")&&
             (!Array.isArray(row.extra?.pokers)||row.extra.pokers.length<3||Number(row.extra.hand)<1))
            throw new Error(`Teen Patti Last 20 metadata is incomplete: ${JSON.stringify(row)}`);
        }
        betState=round;report.last20_rows_checked=history.length;break;
      }
    }
    const next=roomRoundPhase(GAME_SLUG,Date.now());
    await pause(Math.max(100,Math.min(1500,next.phase==="bet"?Math.max(100,next.msLeft-5000):next.endsAt-Date.now()+100)));
  }
  if(!betState)throw new Error("No usable bet window within 65 seconds");
  const roundNo=Number(betState.id);
  const round=(await d1(GAME_DB,"SELECT result_index,result_extra_json,result_hash FROM hosted_game_rounds WHERE game_slug=? AND round_no=?",[GAME_SLUG,roundNo]))[0];
  if(!round||!Number.isInteger(Number(round.result_index)))throw new Error("Server result row missing");
  const serverResult=Number(round.result_index),extra=round.result_extra_json?JSON.parse(round.result_extra_json):null;
  const winningSlots=roomRoundWinningSlots(GAME_SLUG,serverResult,extra);
  const winningSlot=Number(winningSlots[0]);
  const payout=calculateRoomRoundPayout(GAME_SLUG,[{slot:winningSlot,amount:AMOUNT}],{main:serverResult,extra});
  const expectedPayout=payout.payout;
  if(expectedPayout<1)throw new Error("Chosen server result did not produce a positive win");
  const command={command_id:`qa-e2e-${randomUUID()}`,round_id:String(roundNo),bets:[{slot:winningSlot,amount:AMOUNT}]};
  const debit=await gameFetch("/api/room-round/bets",{cookie,method:"POST",body:command});
  report.bet_http_status=debit.status;report.debit_receipt=debit.body;
  if(debit.status!==200||Number(debit.body.total)!==AMOUNT||Number(debit.body.balance)!==Number(before.coins)-AMOUNT)
    throw new Error(`Sharika debit did not complete: ${JSON.stringify(debit.body)}`);
  const replayWait=Math.max(0,Number(betState.endsAt)-Date.now()+150);
  if(replayWait>65000)throw new Error("Unexpected room-round betting window duration");
  await pause(replayWait);
  const closedClock=roomRoundPhase(GAME_SLUG,Date.now());
  if(closedClock.phase==="bet"&&closedClock.roundId===String(roundNo))throw new Error("Betting window did not close before replay verification");
  const replay=await gameFetch("/api/room-round/bets",{cookie,method:"POST",body:command});
  report.duplicate_replay_http_status=replay.status;report.duplicate_replay=replay.body;report.duplicate_replayed_after_window_closed=true;
  if(replay.status!==200||replay.body.replayed!==true)throw new Error(`Duplicate bet replay after close failed: ${JSON.stringify(replay.body)}`);

  const settleDeadline=Date.now()+65000;let settlement=null;
  while(Date.now()<settleDeadline){
    const current=await gameFetch("/api/room-round/state",{cookie});
    if(current.status!==200)throw new Error(`Settlement poll failed: ${JSON.stringify(current.body)}`);
    const state=current.body.state;
    settlement=(state?.settlementRecords||[]).find(x=>Number(x.roundId)===roundNo)||
      (state?.mySettlement&&Number(state.mySettlement.roundId)===roundNo?state.mySettlement:null);
    if(settlement&&Number(settlement.stake)===AMOUNT&&Number(settlement.payout)===expectedPayout)break;
    await pause(400);
  }
  if(!settlement)throw new Error("Game engine did not settle the bet within 65 seconds");

  const [transactions,ledger,intents,balanceRows,sessionRows,launchRows]=await Promise.all([
    d1(SHARIKA_DB,"SELECT id,game_slug,round_id,action,amount,balance_after,request_id,created_at FROM sharika_hosted_game_transactions WHERE auth_uid=? AND game_slug=? AND round_id=? ORDER BY created_at,id",[userUid,GAME_SLUG,String(roundNo)]),
    d1(SHARIKA_DB,"SELECT id,delta,balance_after,reason,request_id,created_at FROM sharika_wallet_ledger WHERE auth_uid=? AND currency='coins' AND request_id LIKE ? ORDER BY id",[userUid,`hosted-game:%:${GAME_SLUG}:%`]),
    d1(GAME_DB,"SELECT id,action,amount,request_id,round_id,status,receipt_coins FROM hosted_game_wallet_intents WHERE auth_uid=? AND game_slug=? AND round_id=? ORDER BY created_at,id",[userUid,GAME_SLUG,String(roundNo)]),
    d1(SHARIKA_DB,"SELECT coins FROM sharika_users WHERE auth_uid=?",[userUid]),
    d1(SHARIKA_DB,"SELECT id,game_slug,auth_uid,room_id,table_id,game_mode,expires_at,revoked_at FROM sharika_hosted_game_sessions WHERE launch_session_id=?",[launchId]),
    d1(SHARIKA_DB,"SELECT consumed_at FROM sharika_game_launch_sessions WHERE id=?",[launchId])
  ]);
  const after=Number(balanceRows[0]?.coins),expectedBalance=Number(before.coins)-AMOUNT+expectedPayout;
  const checks={
    worker_redemption:redemption.status===201,
    hosted_session_persisted:providerSession.id===sessionId,
    debit_and_credit_rows:transactions.length===2&&transactions.some(x=>x.action==="debit"&&Number(x.amount)===AMOUNT)&&transactions.some(x=>x.action==="credit"&&Number(x.amount)===expectedPayout),
    canonical_ledger_rows:ledger.length===2&&ledger.some(x=>x.reason==="game_bet"&&Number(x.delta)===-AMOUNT)&&ledger.some(x=>x.reason==="game_win"&&Number(x.delta)===expectedPayout),
    provider_intents_completed:intents.length===2&&intents.every(x=>x.status==="complete"),
    duplicate_request_replayed:replay.status===200&&replay.body.replayed===true,
    game_settlement_matches_payout:Number(settlement.payout)===expectedPayout,
    canonical_balance_reconciles:after===expectedBalance,
    launch_session_consumed:sessionRows.length===1&&sessionRows[0].revoked_at===null&&launchRows.length===1&&launchRows[0].consumed_at!==null
  };
  Object.assign(report,{auth_uid:userUid,public_no:publicNo,provider_session_id:sessionId,balance_before:Number(before.coins),round_id:String(roundNo),
    server_result_index:serverResult,bet_slot:winningSlot,winning_slots:payout.winningSlots,bet_amount:AMOUNT,expected_payout:expectedPayout,game_settlement:settlement,
    hosted_game_transactions:transactions,sharika_wallet_ledger:ledger,provider_wallet_intents:intents,balance_after:after,
    expected_balance_after:expectedBalance,checks});
  if(Object.values(checks).some(v=>!v))throw new Error("Database evidence reconciliation failed");
  report.result="PASS";console.log(JSON.stringify(report,null,2));
}catch(error){
  report.result="FAIL";report.error=String(error?.message||error);console.error(JSON.stringify(report,null,2));process.exitCode=1;
}finally{
  if(launchId){
    const now=Math.floor(Date.now()/1000);
    await d1(SHARIKA_DB,"UPDATE sharika_hosted_game_sessions SET revoked_at=? WHERE launch_session_id=? AND revoked_at IS NULL",[now,launchId]).catch(()=>{});
    await d1(SHARIKA_DB,"UPDATE sharika_game_launch_sessions SET consumed_at=COALESCE(consumed_at,?) WHERE id=?",[Date.now(),launchId]).catch(()=>{});
  }
  if(sessionId)await d1(GAME_DB,"UPDATE sharika_app_game_sessions SET revoked_at=? WHERE id=? AND revoked_at IS NULL",[Math.floor(Date.now()/1000),sessionId]).catch(()=>{});
  else if(userUid){
    const refs=(await d1(SHARIKA_DB,"SELECT (SELECT COUNT(*) FROM sharika_hosted_game_sessions WHERE auth_uid=?) AS sessions,(SELECT COUNT(*) FROM sharika_hosted_game_transactions WHERE auth_uid=?) AS transactions,(SELECT COUNT(*) FROM sharika_wallet_ledger WHERE auth_uid=?) AS ledger",[userUid,userUid,userUid]).catch(()=>[]))[0];
    if(refs&&Number(refs.sessions)===0&&Number(refs.transactions)===0&&Number(refs.ledger)===0){
      if(launchId)await d1(SHARIKA_DB,"DELETE FROM sharika_game_launch_sessions WHERE id=?",[launchId]).catch(()=>{});
      await d1(SHARIKA_DB,"DELETE FROM sharika_users WHERE auth_uid=? AND name='Hosted Wallet E2E QA' AND coins=10000",[userUid]).catch(()=>{});
    }
  }
}
