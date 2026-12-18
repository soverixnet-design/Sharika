const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'};
const TICKET=/^[A-Za-z0-9_-]{43}$/;
const SLUG=/^[a-z0-9][a-z0-9-]{1,63}$/;
const REQUEST_ID=/^[A-Za-z0-9:_-]{12,80}$/;
const ROUND_ID=/^[A-Za-z0-9:_-]{1,100}$/;
const MAX_COINS=1000000000000;
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:JSON_HEADERS});
const sha=async value=>{const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));return [...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,'0')).join('')};
function serviceAuthorized(request,env){
 const expected=env?.HOSTED_GAME_REDEEM_SECRET,header=request.headers.get('authorization')||'';
 if(typeof expected!=='string'||expected.length<32||!header.startsWith('Bearer '))return false;
 const actual=header.slice(7),a=new TextEncoder().encode(actual),b=new TextEncoder().encode(expected);
 if(a.length!==b.length)return false;
 let diff=0;for(let i=0;i<a.length;i++)diff|=a[i]^b[i];
 return diff===0;
}
async function readBody(request){
 const raw=await request.text();if(raw.length>2048)throw new Error('request_too_large');
 const body=JSON.parse(raw);
 if(!body||Array.isArray(body)||typeof body!=='object')throw new Error('invalid_body');
 return body;
}
async function redeem(request,env){
 if(request.method!=='POST')return json({error:'method_not_allowed'},405);
 let body;try{body=await readBody(request)}catch(e){return json({error:e.message==='request_too_large'?'request_too_large':'invalid_json'},400)}
 if(Object.keys(body).some(k=>!['launch_ticket','game_slug'].includes(k))||
   typeof body.launch_ticket!=='string'||!TICKET.test(body.launch_ticket)||
   typeof body.game_slug!=='string'||!SLUG.test(body.game_slug))return json({error:'invalid_redemption'},400);
 if(!env?.DB)return json({error:'database_unavailable'},503);
 const now=Math.floor(Date.now()/1000),ticketHash=await sha(body.launch_ticket);
 let launch;
 try{
  launch=await env.DB.prepare('UPDATE sharika_game_launch_sessions SET consumed_at=? WHERE ticket_hash=? AND game_slug=? AND consumed_at IS NULL AND expires_at>? RETURNING id,game_slug,auth_uid,room_id,table_id,game_mode')
   .bind(now,ticketHash,body.game_slug,now).first();
 }catch{return json({error:'launch_ticket_store_unavailable'},503)}
 if(!launch)return json({error:'launch_ticket_invalid_or_expired'},401);
 let account;
 try{
  account=await env.DB.prepare("SELECT u.auth_uid,u.public_no,u.name,u.coins,u.minor,i.enabled,i.wallet_mode FROM sharika_users u JOIN sharika_game_integrations i ON i.game_slug=? WHERE u.auth_uid=? AND u.status='active' LIMIT 1")
   .bind(launch.game_slug,launch.auth_uid).first();
 }catch{return json({error:'game_session_store_unavailable'},503)}
 if(!account||account.enabled!==1||account.wallet_mode!=='sharika-coins'||Number(account.minor)!==0)
  return json({error:'game_session_not_eligible'},403);
 const gameSession=[...crypto.getRandomValues(new Uint8Array(32))].map(x=>x.toString(16).padStart(2,'0'));
 const token=btoa(String.fromCharCode(...Uint8Array.from(gameSession.map(x=>parseInt(x,16))))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/g,'');
 const sessionHash=await sha(token),id=crypto.randomUUID(),ttl=1800;
 const roomId=launch.game_mode==='center'?'center':String(launch.room_id||'');
 if(!roomId||!['room','center'].includes(launch.game_mode)||!launch.table_id)
  return json({error:'launch_ticket_context_invalid'},409);
 try{
  await env.DB.prepare('INSERT INTO sharika_hosted_game_sessions(id,launch_session_id,session_hash,game_slug,auth_uid,room_id,table_id,game_mode,created_at,expires_at) VALUES(?,?,?,?,?,?,?,?,?,?)')
   .bind(id,launch.id,sessionHash,launch.game_slug,launch.auth_uid,roomId,launch.table_id,launch.game_mode,now,now+ttl).run();
 }catch{return json({error:'game_session_store_write_failed'},503)}
 return json({game_session:token,game_slug:launch.game_slug,auth_uid:launch.auth_uid,room_id:roomId,
  table_id:launch.table_id,game_mode:launch.game_mode,expires_in_seconds:ttl},201);
}
async function loadGameSession(env,gameSession){
 if(!env?.DB)throw new Error('database_unavailable');
 if(typeof gameSession!=='string'||!TICKET.test(gameSession))return null;
 return await env.DB.prepare("SELECT s.id AS session_id,s.game_slug,s.auth_uid,s.room_id,s.table_id,s.game_mode,s.expires_at,u.name,u.public_no,u.coins,u.status,u.minor,i.enabled,i.wallet_mode FROM sharika_hosted_game_sessions s JOIN sharika_users u ON u.auth_uid=s.auth_uid JOIN sharika_game_integrations i ON i.game_slug=s.game_slug WHERE s.session_hash=? AND s.expires_at>? AND s.revoked_at IS NULL LIMIT 1")
  .bind(await sha(gameSession),Math.floor(Date.now()/1000)).first();
}
function eligibleSession(row){
 return !!row&&row.status==='active'&&Number(row.enabled)===1&&row.wallet_mode==='sharika-coins'&&Number(row.minor)===0;
}
async function validate(request,env){
 if(request.method!=='POST')return json({error:'method_not_allowed'},405);
 let body;try{body=await readBody(request)}catch(e){return json({error:e.message==='request_too_large'?'request_too_large':'invalid_json'},400)}
 if(Object.keys(body).length!==1||typeof body.game_session!=='string'||!TICKET.test(body.game_session))
  return json({error:'invalid_game_session'},400);
 let row;
 try{row=await loadGameSession(env,body.game_session)}catch{return json({error:'game_session_store_unavailable'},503)}
 if(!eligibleSession(row))return json({valid:false,error:'game_session_invalid'},401);
 return json({valid:true,game_slug:row.game_slug,auth_uid:row.auth_uid,room_id:row.room_id,table_id:row.table_id,
  game_mode:row.game_mode,display_name:row.name||'Sharika Player',public_no:Number(row.public_no)||0,
  coins:Number(row.coins)||0,expires_in_seconds:Math.max(1,Number(row.expires_at)-Math.floor(Date.now()/1000))});
}
async function readTransaction(env,session,requestId){
 return await env.DB.prepare('SELECT id,action,amount,round_id,balance_after FROM sharika_hosted_game_transactions WHERE auth_uid=? AND game_slug=? AND request_id=? LIMIT 1')
  .bind(session.auth_uid,session.game_slug,requestId).first();
}
async function readLedger(env,session,requestId){
 return await env.DB.prepare('SELECT delta,balance_after,reason FROM sharika_wallet_ledger WHERE auth_uid=? AND currency=? AND request_id=? LIMIT 1')
  .bind(session.auth_uid,'coins',requestId).first();
}
function transactionMatches(row,{action,amount,roundId}){
 return !!row&&row.action===action&&Number(row.amount)===amount&&row.round_id===roundId&&Number.isSafeInteger(Number(row.balance_after));
}
async function replayTransaction(env,session,row,{action,amount,roundId,requestId,reason,delta,responseAction=action,originalDebitRequestId}){
 if(!transactionMatches(row,{action:action==='refund'?'credit':action,amount,roundId}))
  return json({error:'hosted_game_wallet_idempotency_conflict'},409);
 const ledgerAction=action==='refund'?'credit':action;
 const ledgerRequestId='hosted-game:'+ledgerAction+':'+session.game_slug+':'+requestId;
 const ledger=await readLedger(env,session,ledgerRequestId);
 if(!ledger)return json({error:'hosted_game_wallet_receipt_missing'},503);
 if(Number(ledger.delta)!==delta||Number(ledger.balance_after)!==Number(row.balance_after))
  return json({error:'hosted_game_wallet_receipt_invalid'},503);
 if(ledger.reason!==reason)return json({error:'hosted_game_wallet_idempotency_conflict'},409);
 return json({ok:true,action:responseAction,amount,coins:Number(row.balance_after),game_slug:session.game_slug,
  round_id:roundId,duplicate:true,...(originalDebitRequestId?{original_debit_request_id:originalDebitRequestId}:{})});
}
async function transact(request,env){
 if(request.method!=='POST')return json({error:'method_not_allowed'},405);
 let body;try{body=await readBody(request)}catch(e){return json({error:e.message==='request_too_large'?'request_too_large':'invalid_json'},400)}
 if(Object.keys(body).some(k=>!['game_session','action','amount','request_id','round_id'].includes(k))||
   Object.keys(body).length!==5||typeof body.game_session!=='string'||!TICKET.test(body.game_session)||
   !['debit','credit'].includes(body.action)||!Number.isSafeInteger(body.amount)||body.amount<1||body.amount>250000000000000||
   typeof body.request_id!=='string'||!REQUEST_ID.test(body.request_id)||
   typeof body.round_id!=='string'||!ROUND_ID.test(body.round_id))return json({error:'invalid_hosted_game_wallet_transaction'},400);
 let session;
 try{session=await loadGameSession(env,body.game_session)}catch{return json({error:'game_session_store_unavailable'},503)}
 if(!eligibleSession(session))return json({error:'game_session_invalid'},401);
 const {action,amount,request_id:requestId,round_id:roundId}=body;
 const ledgerRequestId='hosted-game:'+action+':'+session.game_slug+':'+requestId;
 const reason=action==='debit'?'game_bet':'game_win',delta=action==='debit'?-amount:amount;
 let existing;
 try{existing=await readTransaction(env,session,requestId)}catch{return json({error:'wallet_transaction_store_unavailable'},503)}
 if(existing)return await replayTransaction(env,session,existing,{action,amount,roundId,requestId,reason,delta});
 const update=action==='debit'
  ?env.DB.prepare("UPDATE sharika_users SET coins=coins-?,updated_at=datetime('now') WHERE auth_uid=? AND status='active' AND coins>=?").bind(amount,session.auth_uid,amount)
  :env.DB.prepare("UPDATE sharika_users SET coins=coins+?,updated_at=datetime('now') WHERE auth_uid=? AND status='active' AND coins<=?").bind(amount,session.auth_uid,MAX_COINS-amount);
 const ledgerInsert=env.DB.prepare("INSERT INTO sharika_wallet_ledger(auth_uid,currency,delta,balance_after,reason,request_id) SELECT ?,'coins',?,coins,?,? FROM sharika_users WHERE auth_uid=? AND status='active' AND changes()=1")
  .bind(session.auth_uid,delta,reason,ledgerRequestId,session.auth_uid);
 const transactionInsert=env.DB.prepare("INSERT INTO sharika_hosted_game_transactions(id,session_id,game_slug,auth_uid,round_id,action,amount,request_id,balance_after,created_at) SELECT ?,?,?,?,?,?,?,?,coins,? FROM sharika_users WHERE auth_uid=? AND status='active' AND changes()=1")
  .bind(crypto.randomUUID(),session.session_id,session.game_slug,session.auth_uid,roundId,action,amount,requestId,Math.floor(Date.now()/1000),session.auth_uid);
 let batch;
 try{batch=await env.DB.batch([update,ledgerInsert,transactionInsert])}
 catch{
  try{existing=await readTransaction(env,session,requestId)}catch{return json({error:'wallet_transaction_store_unavailable'},503)}
  if(existing)return await replayTransaction(env,session,existing,{action,amount,roundId,requestId,reason,delta});
  return json({error:'wallet_transaction_unavailable'},503);
 }
 if(Number(batch?.[0]?.meta?.changes??batch?.[0]?.changes??0)!==1){
  let current;
  try{current=await env.DB.prepare("SELECT coins,status FROM sharika_users WHERE auth_uid=? LIMIT 1").bind(session.auth_uid).first()}catch{return json({error:'wallet_transaction_store_unavailable'},503)}
  if(!current||current.status!=='active')return json({error:'game_session_invalid'},401);
  return json({error:action==='debit'?'insufficient_coins':'coin_balance_limit',coins:Number(current.coins)||0},409);
 }
 let saved,ledger;
 try{saved=await readTransaction(env,session,requestId);ledger=await readLedger(env,session,ledgerRequestId)}catch{return json({error:'wallet_transaction_receipt_unavailable'},503)}
 if(!transactionMatches(saved,{action,amount,roundId})||!ledger||Number(ledger.delta)!==delta||
    Number(ledger.balance_after)!==Number(saved.balance_after)||ledger.reason!==reason)
  return json({error:'wallet_transaction_receipt_invalid'},503);
 return json({ok:true,action,amount,coins:Number(saved.balance_after),game_slug:session.game_slug,round_id:roundId,duplicate:false});
}
async function refund(request,env){
 if(request.method!=='POST')return json({error:'method_not_allowed'},405);
 let body;try{body=await readBody(request)}catch(e){return json({error:e.message==='request_too_large'?'request_too_large':'invalid_json'},400)}
 if(Object.keys(body).some(k=>!['game_session','amount','request_id','round_id','original_debit_request_id'].includes(k))||
   Object.keys(body).length!==5||typeof body.game_session!=='string'||!TICKET.test(body.game_session)||
   !Number.isSafeInteger(body.amount)||body.amount<1||body.amount>250000000000000||
   typeof body.request_id!=='string'||!REQUEST_ID.test(body.request_id)||
   typeof body.round_id!=='string'||!ROUND_ID.test(body.round_id)||
   typeof body.original_debit_request_id!=='string'||!REQUEST_ID.test(body.original_debit_request_id))
  return json({error:'invalid_hosted_game_refund'},400);
 let session;
 try{session=await loadGameSession(env,body.game_session)}catch{return json({error:'game_session_store_unavailable'},503)}
 if(!eligibleSession(session))return json({error:'game_session_invalid'},401);
 const {amount,request_id:requestId,round_id:roundId,original_debit_request_id:originalDebitRequestId}=body;
 const refundReason='game_refund:'+originalDebitRequestId;
 const ledgerRequestId='hosted-game:credit:'+session.game_slug+':'+requestId;
 let original,existing;
 try{
  original=await env.DB.prepare("SELECT amount,round_id FROM sharika_hosted_game_transactions WHERE auth_uid=? AND game_slug=? AND request_id=? AND action='debit' LIMIT 1")
   .bind(session.auth_uid,session.game_slug,originalDebitRequestId).first();
  existing=await readTransaction(env,session,requestId);
 }catch{return json({error:'wallet_refund_store_unavailable'},503)}
 if(!original)return json({error:'original_debit_not_found'},409);
 if(original.round_id!==roundId||amount>Number(original.amount))return json({error:'refund_original_debit_mismatch'},409);
 if(existing)return await replayTransaction(env,session,existing,{action:'refund',amount,roundId,requestId,reason:refundReason,delta:amount,responseAction:'refund',originalDebitRequestId});
 let refunded;
 try{refunded=await env.DB.prepare("SELECT COALESCE(SUM(delta),0) AS refunded FROM sharika_wallet_ledger WHERE auth_uid=? AND currency='coins' AND reason=? AND delta>0")
  .bind(session.auth_uid,refundReason).first()}catch{return json({error:'wallet_refund_store_unavailable'},503)}
 if(Number(refunded?.refunded||0)+amount>Number(original.amount))return json({error:'refund_exceeds_original_debit'},409);
 const update=env.DB.prepare("UPDATE sharika_users SET coins=coins+?,updated_at=datetime('now') WHERE auth_uid=? AND status='active' AND coins<=? AND (SELECT COALESCE(SUM(delta),0) FROM sharika_wallet_ledger WHERE auth_uid=? AND currency='coins' AND reason=? AND delta>0)+?<=?")
  .bind(amount,session.auth_uid,MAX_COINS-amount,session.auth_uid,refundReason,amount,Number(original.amount));
 const ledgerInsert=env.DB.prepare("INSERT INTO sharika_wallet_ledger(auth_uid,currency,delta,balance_after,reason,request_id) SELECT ?,'coins',?,coins,?,? FROM sharika_users WHERE auth_uid=? AND status='active' AND changes()=1")
  .bind(session.auth_uid,amount,refundReason,ledgerRequestId,session.auth_uid);
 const transactionInsert=env.DB.prepare("INSERT INTO sharika_hosted_game_transactions(id,session_id,game_slug,auth_uid,round_id,action,amount,request_id,balance_after,created_at) SELECT ?,?,?,?,?,?,?,?,?,? FROM sharika_users WHERE auth_uid=? AND status='active' AND changes()=1")
  .bind(crypto.randomUUID(),session.session_id,session.game_slug,session.auth_uid,roundId,'credit',amount,requestId,null,Math.floor(Date.now()/1000),session.auth_uid);
 // The balance is selected from the updated user row in a separate statement so
 // the refund ledger and transaction share the exact post-credit wallet receipt.
 const finalizeTransaction=env.DB.prepare("UPDATE sharika_hosted_game_transactions SET balance_after=(SELECT coins FROM sharika_users WHERE auth_uid=?) WHERE auth_uid=? AND game_slug=? AND request_id=? AND changes()=1")
  .bind(session.auth_uid,session.auth_uid,session.game_slug,requestId);
 let batch;
 try{batch=await env.DB.batch([update,ledgerInsert,transactionInsert,finalizeTransaction])}
 catch{
  try{existing=await readTransaction(env,session,requestId)}catch{return json({error:'wallet_refund_store_unavailable'},503)}
  if(existing)return await replayTransaction(env,session,existing,{action:'refund',amount,roundId,requestId,reason:refundReason,delta:amount,responseAction:'refund',originalDebitRequestId});
  return json({error:'wallet_refund_unavailable'},503);
 }
 if(Number(batch?.[0]?.meta?.changes??batch?.[0]?.changes??0)!==1){
  let current,nowRefunded;
  try{
   current=await env.DB.prepare("SELECT coins,status FROM sharika_users WHERE auth_uid=? LIMIT 1").bind(session.auth_uid).first();
   nowRefunded=await env.DB.prepare("SELECT COALESCE(SUM(delta),0) AS refunded FROM sharika_wallet_ledger WHERE auth_uid=? AND currency='coins' AND reason=? AND delta>0")
    .bind(session.auth_uid,refundReason).first();
  }catch{return json({error:'wallet_refund_store_unavailable'},503)}
  if(Number(nowRefunded?.refunded||0)+amount>Number(original.amount))return json({error:'refund_exceeds_original_debit'},409);
  if(!current||current.status!=='active')return json({error:'game_session_invalid'},401);
  return json({error:'coin_balance_limit',coins:Number(current.coins)||0},409);
 }
 let saved,ledger;
 try{saved=await readTransaction(env,session,requestId);ledger=await readLedger(env,session,ledgerRequestId)}catch{return json({error:'wallet_refund_receipt_unavailable'},503)}
 if(!transactionMatches(saved,{action:'credit',amount,roundId})||!ledger||Number(ledger.delta)!==amount||
    Number(ledger.balance_after)!==Number(saved.balance_after)||ledger.reason!==refundReason)
  return json({error:'wallet_refund_receipt_invalid'},503);
 return json({ok:true,action:'refund',amount,coins:Number(saved.balance_after),game_slug:session.game_slug,
  round_id:roundId,original_debit_request_id:originalDebitRequestId,duplicate:false});
}
export async function handleHostedGameSessionService({request,env,path}){
 if(!path?.startsWith('/internal/v1/hosted-games/'))return null;
 if(env?.SHARIKA_ENV!=='staging')return json({error:'not_found'},404);
 if(!serviceAuthorized(request,env))return json({error:'service_unauthorized'},401);
 if(path==='/internal/v1/hosted-games/redeem')return redeem(request,env);
 if(path==='/internal/v1/hosted-games/session/validate')return validate(request,env);
 if(path==='/internal/v1/hosted-games/wallet/transaction')return transact(request,env);
 if(path==='/internal/v1/hosted-games/wallet/refund')return refund(request,env);
 return json({error:'not_found'},404);
}
