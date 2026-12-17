import {createHash,randomBytes,randomUUID} from "node:crypto";
const ACCOUNT_ID="d81cf7c48fb9b36d468cb0a08720cd74";
const SHARIKA_DB="b2c62252-12a5-4740-90c7-01a536d9a39a";
const GAME_DB="efab521f-9e92-457f-8e16-a51804fc63b7";
const ORIGIN="https://star-games-wallet-staging.soverixnet.workers.dev";
const TOKEN=process.env.CLOUDFLARE_API_TOKEN,SLUG="star-777-pro",AMOUNT=100;
if(!TOKEN||process.env.CLOUDFLARE_ACCOUNT_ID!==ACCOUNT_ID)throw new Error("Missing token or unexpected Cloudflare account");
const sha=value=>createHash("sha256").update(value).digest("hex");
async function d1(db,sql,params=[]){
 const r=await fetch(`https://api.cloudflare.com/client/v4/accounts/${ACCOUNT_ID}/d1/database/${db}/query`,{method:"POST",headers:{authorization:`Bearer ${TOKEN}`,"content-type":"application/json"},body:JSON.stringify({sql,params})});
 const j=await r.json();if(!r.ok||!j.success)throw new Error(`D1 query failed: ${JSON.stringify(j.errors||j)}`);return j.result?.[0]?.results||[];
}
async function call(path,{cookie="",body,headers={}}={}){
 const h={origin:ORIGIN,"sec-fetch-site":"same-origin",...headers};if(cookie)h.cookie=cookie;if(body!==undefined)h["content-type"]="application/json";
 const r=await fetch(ORIGIN+path,{method:body===undefined?"GET":"POST",headers:h,body:body===undefined?undefined:JSON.stringify(body),redirect:"error"});
 const raw=await r.text();let data;try{data=JSON.parse(raw)}catch{data={raw:raw.slice(0,400)}}return {status:r.status,headers:r.headers,body:data};
}
const report={test:"deployed-staging-star-777-pro-wallet-e2e",environment:"staging",game_slug:SLUG,synthetic_launch_fixture:true,firebase_token_issuance_tested:false};
let launchId=null,sessionId=null,userUid=null;
try{
 const nonce=randomBytes(6).toString("hex");userUid=`qa-hosted-slot-e2e-${nonce}`;
 const publicNo=88000000+randomBytes(4).readUInt32BE(0)%11999999;
 const ticket=randomBytes(32).toString("base64url"),ticketHash=sha(ticket);launchId=`qa-slot-launch-${randomUUID()}`;
 const now=Math.floor(Date.now()/1000);
 if((await d1(SHARIKA_DB,"SELECT auth_uid FROM sharika_users WHERE auth_uid=? OR public_no=?",[userUid,publicNo])).length)throw new Error("Synthetic identity collision");
 await d1(SHARIKA_DB,"INSERT INTO sharika_users(public_no,auth_uid,name,birthdate,minor,coins,country) VALUES(?,?,?,'1990-01-01',0,10000,'QA')",[publicNo,userUid,"Hosted Slot Wallet E2E QA"]);
 await d1(SHARIKA_DB,"INSERT INTO sharika_game_launch_sessions(id,ticket_hash,game_slug,auth_uid,room_id,match_id,expires_at,table_id,game_mode) VALUES(?,?,?, ?,NULL,NULL,?,'main','center')",[launchId,ticketHash,SLUG,userUid,now+180]);
 const pre=(await d1(SHARIKA_DB,"SELECT l.game_slug,l.auth_uid,l.game_mode,l.consumed_at,i.enabled,i.wallet_mode,u.status,u.minor,(l.ticket_hash=?) ticket_ok,(l.expires_at>?) time_ok FROM sharika_game_launch_sessions l JOIN sharika_game_integrations i ON i.game_slug=l.game_slug JOIN sharika_users u ON u.auth_uid=l.auth_uid WHERE l.id=?",[ticketHash,now,launchId]))[0];
 report.launch_preflight=pre;
 if(!pre||pre.game_slug!==SLUG||pre.ticket_ok!==1||pre.time_ok!==1||Number(pre.enabled)!==1||pre.wallet_mode!=="sharika-coins"||pre.status!=="active"||Number(pre.minor)!==0||pre.game_mode!=="center"||pre.consumed_at!==null)throw new Error("Slot launch ticket preflight failed");
 const redeem=await call("/api/sharika/session/redeem",{body:{launch_ticket:ticket,game_slug:SLUG}});
 report.redemption_http_status=redeem.status;if(redeem.status!==201)throw new Error(`Launch redemption failed: ${JSON.stringify(redeem.body)}`);
 const setCookie=redeem.headers.get("set-cookie")||"",cookie=setCookie.split(";")[0];
 if(!cookie.startsWith("__Host-sharika_game_session="))throw new Error("HttpOnly session cookie missing");
 const token=decodeURIComponent(cookie.slice(cookie.indexOf("=")+1)),tokenHash=sha(token);
 const provider=(await d1(GAME_DB,"SELECT id,game_slug,auth_uid,room_id,table_id,game_mode FROM sharika_app_game_sessions WHERE token_hash=?",[tokenHash]))[0];
 if(!provider||provider.game_slug!==SLUG||provider.auth_uid!==userUid||provider.room_id!=="center"||provider.game_mode!=="center")throw new Error("Slot app session persistence failed");
 sessionId=provider.id;
 const pageResponse=await fetch(ORIGIN+"/games/star-777-pro/index.html",{headers:{origin:ORIGIN,"sec-fetch-site":"same-origin",cookie},redirect:"error"});
 const pageHtml=await pageResponse.text();
 if(!pageResponse.ok||!pageHtml.includes("Star 777 Pro")||/Demo coins|VCOIN/i.test(pageHtml))
  throw new Error("Authenticated Star 777 Pro game page is missing or still exposes demo currency");
 report.game_page_http_status=pageResponse.status;
 const spins=[];let winning=null;
 for(let attempt=1;attempt<=60;attempt++){
   const key=`qa-slot-${randomUUID()}`;
   const spin=await call("/v1/games/slot777pro/spin",{cookie,body:{amount:AMOUNT},headers:{"Idempotency-Key":key}});
   if(spin.status!==200||!spin.body.roundId||Number(spin.body.bet)!==AMOUNT||spin.body.settled!==false||
      !Array.isArray(spin.body.detail?.grid)||spin.body.detail.grid.length!==9)
    throw new Error(`Slot spin receipt is not proven to the UI: ${JSON.stringify(spin.body)}`);
   const replay=await call("/v1/games/slot777pro/spin",{cookie,body:{amount:AMOUNT},headers:{"Idempotency-Key":key}});
   if(replay.status!==200||replay.body.replayed!==true)throw new Error(`Slot idempotent replay failed: ${JSON.stringify(replay.body)}`);
   const stop=await call("/v1/games/slot777pro/stop",{cookie,body:{round_id:String(spin.body.roundId)}});
   if(stop.status!==200||stop.body.settled!==true)throw new Error(`Slot settlement failed: ${JSON.stringify(stop.body)}`);
   spins.push({attempt,round_id:stop.body.roundId,bet:Number(stop.body.bet),win:Number(stop.body.win),odds:Number(stop.body.odds),balance:Number(stop.body.balance),replay:replay.body});
   if(Number(stop.body.win)>0){winning=stop.body;break;}
 }
 if(!winning)throw new Error("No positive Star 777 Pro result within 60 spins");
 const [transactions,ledger,intents,spinRows,balanceRows,sessionRows,launchRows]=await Promise.all([
  d1(SHARIKA_DB,"SELECT id,game_slug,round_id,action,amount,balance_after,request_id FROM sharika_hosted_game_transactions WHERE auth_uid=? AND game_slug=? ORDER BY created_at,id",[userUid,SLUG]),
  d1(SHARIKA_DB,"SELECT id,delta,balance_after,reason,request_id FROM sharika_wallet_ledger WHERE auth_uid=? AND currency='coins' AND request_id LIKE ? ORDER BY id",[userUid,`hosted-game:%:${SLUG}:%`]),
  d1(GAME_DB,"SELECT id,action,amount,request_id,round_id,status,receipt_coins FROM hosted_game_wallet_intents WHERE auth_uid=? AND game_slug=? ORDER BY created_at,id",[userUid,SLUG]),
  d1(GAME_DB,"SELECT round_id,bet,win,odds,status FROM hosted_game_slot_spins WHERE auth_uid=? AND game_slug=? ORDER BY created_at,round_id",[userUid,SLUG]),
  d1(SHARIKA_DB,"SELECT coins FROM sharika_users WHERE auth_uid=?",[userUid]),
  d1(SHARIKA_DB,"SELECT id,revoked_at FROM sharika_hosted_game_sessions WHERE launch_session_id=?",[launchId]),
  d1(SHARIKA_DB,"SELECT consumed_at FROM sharika_game_launch_sessions WHERE id=?",[launchId])
 ]);
 const totalStake=spins.reduce((sum,x)=>sum+x.bet,0),totalWin=spins.reduce((sum,x)=>sum+x.win,0),after=Number(balanceRows[0]?.coins),expected=10000-totalStake+totalWin;
 const debitRows=transactions.filter(x=>x.action==="debit"),creditRows=transactions.filter(x=>x.action==="credit");
 const checks={
  worker_redemption:redeem.status===201,provider_session_persisted:provider.id===sessionId,
  each_spin_has_debit:debitRows.length===spins.length&&debitRows.every(x=>Number(x.amount)===AMOUNT),
  one_winning_credit:creditRows.length===1&&Number(creditRows[0].amount)===Number(winning.win),
  ledger_matches_debits_and_win:ledger.filter(x=>x.reason==="game_bet").length===spins.length&&ledger.filter(x=>x.reason==="game_win").length===1,
  all_intents_complete:intents.length===spins.length+1&&intents.every(x=>x.status==="complete"),
  every_spin_settled:spinRows.length===spins.length&&spinRows.every(x=>x.status==="settled"),
  duplicate_spin_requests_replayed:spins.every(x=>x.replay.replayed===true),
  balance_reconciles:after===expected,
  launch_session_consumed:sessionRows.length===1&&sessionRows[0].revoked_at===null&&launchRows.length===1&&launchRows[0].consumed_at!==null
 };
 Object.assign(report,{auth_uid:userUid,public_no:publicNo,provider_session_id:sessionId,spins,winning_spin:winning,transactions,ledger,intents,slot_spin_records:spinRows,
  total_stake:totalStake,total_win:totalWin,balance_after:after,expected_balance_after:expected,checks});
 if(Object.values(checks).some(x=>!x))throw new Error("Star 777 Pro database reconciliation failed");
 report.result="PASS";console.log(JSON.stringify(report,null,2));
}catch(error){report.result="FAIL";report.error=String(error?.message||error);console.error(JSON.stringify(report,null,2));process.exitCode=1;}
finally{
 if(launchId){const now=Math.floor(Date.now()/1000);await d1(SHARIKA_DB,"UPDATE sharika_hosted_game_sessions SET revoked_at=? WHERE launch_session_id=? AND revoked_at IS NULL",[now,launchId]).catch(()=>{});await d1(SHARIKA_DB,"UPDATE sharika_game_launch_sessions SET consumed_at=COALESCE(consumed_at,?) WHERE id=?",[Date.now(),launchId]).catch(()=>{});}
 if(sessionId)await d1(GAME_DB,"UPDATE sharika_app_game_sessions SET revoked_at=? WHERE id=? AND revoked_at IS NULL",[Math.floor(Date.now()/1000),sessionId]).catch(()=>{});
 else if(userUid){const refs=(await d1(SHARIKA_DB,"SELECT (SELECT COUNT(*) FROM sharika_hosted_game_sessions WHERE auth_uid=?) sessions,(SELECT COUNT(*) FROM sharika_hosted_game_transactions WHERE auth_uid=?) transactions,(SELECT COUNT(*) FROM sharika_wallet_ledger WHERE auth_uid=?) ledger",[userUid,userUid,userUid]).catch(()=>[]))[0];if(refs&&Number(refs.sessions)===0&&Number(refs.transactions)===0&&Number(refs.ledger)===0){if(launchId)await d1(SHARIKA_DB,"DELETE FROM sharika_game_launch_sessions WHERE id=?",[launchId]).catch(()=>{});await d1(SHARIKA_DB,"DELETE FROM sharika_users WHERE auth_uid=? AND name='Hosted Slot Wallet E2E QA' AND coins=10000",[userUid]).catch(()=>{});}}
}
