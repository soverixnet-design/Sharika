import {HOSTED_WALLET_GAME_IDS} from './private-center.mjs';

const REDEEM_PATH='/internal/v1/hosted-games/redeem';
const VALIDATE_PATH='/internal/v1/hosted-games/session/validate';
const TRANSACTION_PATH='/internal/v1/hosted-games/wallet/transaction';
const REFUND_PATH='/internal/v1/hosted-games/wallet/refund';
const REQUEST_ID=/^[A-Za-z0-9:_-]{12,80}$/;
const ROUND_ID=/^[A-Za-z0-9:_-]{1,100}$/;
const MAX_WALLET_AMOUNT=250000000000000;
const TOKEN=/^[A-Za-z0-9_-]{43}$/;
const SLUG=/^[a-z0-9][a-z0-9-]{1,63}$/;
const TTL_SECONDS=1800;
const enc=new TextEncoder();
const json=(body,status=200)=>new Response(JSON.stringify(body),{
  status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'private, no-store','x-content-type-options':'nosniff'}
});
async function sha(value){
  const digest=await crypto.subtle.digest('SHA-256',enc.encode(value));
  return Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('');
}
function randomToken(){
  return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))
    .replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
}
function safeEqual(a,b){
  if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false;
  let diff=0;
  for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);
  return diff===0;
}
async function readBody(request){
  const length=Number(request.headers.get('content-length')||0);
  if(length>2048)throw new Error('request_too_large');
  const raw=await request.text();
  if(raw.length>2048)throw new Error('request_too_large');
  let body;
  try{body=JSON.parse(raw)}catch{throw new Error('invalid_json')}
  if(!body||Array.isArray(body)||typeof body!=='object')throw new Error('invalid_json');
  return body;
}
function authorized(request,env){
  const secret=env?.HOSTED_GAME_REDEEM_SECRET;
  if(env?.SHARIKA_ENV!=='staging'||env?.SHARIKA_PLAY_ISOLATED_DATA==='true'||typeof secret!=='string'||secret.length<32)return false;
  return safeEqual(request.headers.get('authorization')||'','Bearer '+secret);
}

/**
 * Private service-to-service bridge for one-use hosted game tickets.
 * This endpoint is staging-only; wallet operations are accepted only from the trusted Star Worker service binding.
 */
export async function handleHostedGameSessionInternal(request,env){
  const path=new URL(request.url).pathname;
  if(![REDEEM_PATH,VALIDATE_PATH,TRANSACTION_PATH,REFUND_PATH].includes(path))return null;
  if(request.method!=='POST')return json({error:'method_not_allowed'},405);
  if(!authorized(request,env))return json({error:'service_unauthorized'},401);
  if(!env?.DB)return json({error:'database_unavailable'},503);

  let body;
  try{body=await readBody(request)}catch(error){
    return json({error:error.message==='request_too_large'?'request_too_large':'invalid_json'},400);
  }

  if(path===REDEEM_PATH){
    if(Object.keys(body).some(key=>!['launch_ticket','game_slug'].includes(key))||
       typeof body.launch_ticket!=='string'||!TOKEN.test(body.launch_ticket)||
       typeof body.game_slug!=='string'||!SLUG.test(body.game_slug)||
       !HOSTED_WALLET_GAME_IDS.has(body.game_slug))
      return json({error:'invalid_redemption'},400);

    const now=Math.floor(Date.now()/1000);
    const ticketHash=await sha(body.launch_ticket);
    const gameSession=randomToken();
    const sessionHash=await sha(gameSession);
    const sessionId=crypto.randomUUID();
    try{
      const launch=await env.DB.prepare(
        'SELECT l.id,l.game_slug,l.auth_uid,l.room_id,l.table_id,l.game_mode '+
        'FROM sharika_game_launch_sessions l '+
        'JOIN sharika_game_integrations i ON i.game_slug=l.game_slug AND i.enabled=1 AND i.wallet_mode=\'sharika-coins\' '+
        'JOIN sharika_game_catalog c ON c.id=l.game_slug AND c.enabled=1 '+
        'JOIN sharika_center_publishing p ON p.id=l.game_slug AND p.kind=\'game\' AND p.published=1 '+
        'JOIN sharika_users u ON u.auth_uid=l.auth_uid AND u.status=\'active\' AND u.minor=0 '+
        'WHERE l.ticket_hash=? AND l.game_slug=? AND l.expires_at>? AND l.consumed_at IS NULL LIMIT 1'
      ).bind(ticketHash,body.game_slug,now).first();
      if(!launch)return json({error:'ticket_invalid_or_expired'},401);

      const roomId=launch.room_id||'center';
      const results=await env.DB.batch([
        env.DB.prepare(
          'UPDATE sharika_game_launch_sessions SET consumed_at=? '+
          'WHERE id=? AND ticket_hash=? AND game_slug=? AND expires_at>? AND consumed_at IS NULL'
        ).bind(now,launch.id,ticketHash,body.game_slug,now),
        env.DB.prepare(
          'INSERT INTO sharika_hosted_game_sessions(id,launch_session_id,session_hash,game_slug,auth_uid,room_id,table_id,game_mode,created_at,expires_at) '+
          'SELECT ?,l.id,?,l.game_slug,l.auth_uid,COALESCE(l.room_id,\'center\'),l.table_id,l.game_mode,?,? '+
          'FROM sharika_game_launch_sessions l WHERE l.id=? AND l.ticket_hash=? AND l.consumed_at=? '+
          'AND NOT EXISTS(SELECT 1 FROM sharika_hosted_game_sessions s WHERE s.launch_session_id=l.id)'
        ).bind(sessionId,sessionHash,now,now+TTL_SECONDS,launch.id,ticketHash,now)
      ]);
      const changes=Number(results?.[0]?.meta?.changes??results?.[0]?.changes??0);
      if(changes!==1)return json({error:'ticket_invalid_or_expired'},401);
      const stored=await env.DB.prepare(
        'SELECT id FROM sharika_hosted_game_sessions WHERE launch_session_id=? AND session_hash=? AND expires_at>? AND revoked_at IS NULL'
      ).bind(launch.id,sessionHash,now).first();
      if(!stored)return json({error:'session_store_write_failed'},503);
      return json({
        game_session:gameSession,game_slug:launch.game_slug,auth_uid:launch.auth_uid,
        room_id:roomId,table_id:launch.table_id,game_mode:launch.game_mode,
        expires_in_seconds:TTL_SECONDS
      },201);
    }catch(error){
      console.error('hosted_game_session_redeem_failed',error?.name||'Error');
      return json({error:'session_store_unavailable'},503);
    }
  }

  if(typeof body.game_session!=='string'||!TOKEN.test(body.game_session))
    return json({error:'invalid_game_session'},400);
  try{
    const row=await env.DB.prepare(
      'SELECT s.id AS session_id,s.game_slug,s.auth_uid,s.room_id,s.table_id,s.game_mode,s.expires_at,'+
      'u.name AS display_name,u.public_no,u.coins '+
      'FROM sharika_hosted_game_sessions s '+
      'JOIN sharika_users u ON u.auth_uid=s.auth_uid AND u.status=' + "'active' AND u.minor=0 " +
      'JOIN sharika_game_integrations i ON i.game_slug=s.game_slug AND i.enabled=1 AND i.wallet_mode=' + "'sharika-coins' " +
      'JOIN sharika_game_catalog c ON c.id=s.game_slug AND c.enabled=1 '+
      'JOIN sharika_center_publishing p ON p.id=s.game_slug AND p.kind=' + "'game' AND p.published=1 " +
      'WHERE s.session_hash=? AND s.expires_at>? AND s.revoked_at IS NULL LIMIT 1'
    ).bind(await sha(body.game_session),Math.floor(Date.now()/1000)).first();
    if(!row)return json({error:'game_session_invalid_or_expired'},401);
    const remaining=Math.max(0,Number(row.expires_at)-Math.floor(Date.now()/1000));
    if(path===VALIDATE_PATH)return json({
      valid:true,game_slug:row.game_slug,auth_uid:row.auth_uid,room_id:row.room_id,
      table_id:row.table_id,game_mode:row.game_mode,display_name:row.display_name,
      public_no:Number(row.public_no),coins:Number(row.coins),expires_in_seconds:remaining
    });

    const session={id:row.session_id,gameSlug:row.game_slug,authUid:row.auth_uid,
      roomId:row.room_id,tableId:row.table_id,gameMode:row.game_mode};
    if(path===TRANSACTION_PATH){
      if(Object.keys(body).some(key=>!['game_session','action','amount','request_id','round_id'].includes(key))||
         !['debit','credit'].includes(body.action)||!Number.isSafeInteger(body.amount)||
         body.amount<1||body.amount>MAX_WALLET_AMOUNT||!REQUEST_ID.test(body.request_id||'')||
         !ROUND_ID.test(body.round_id||''))return json({error:'invalid_wallet_transaction'},400);
      const prior=await env.DB.prepare(
        'SELECT action,amount,round_id,balance_after,ledger_reason FROM sharika_hosted_game_transactions '+
        'WHERE auth_uid=? AND game_slug=? AND request_id=? LIMIT 1'
      ).bind(session.authUid,session.gameSlug,body.request_id).first();
      if(prior&&(prior.action!==body.action||Number(prior.amount)!==body.amount||prior.round_id!==body.round_id||prior.ledger_reason!==(body.action==='debit'?'game_bet':'game_win')))
        return json({error:'wallet_request_conflict'},409);
      if(!prior){
        try{
          await env.DB.prepare(
            'INSERT OR IGNORE INTO sharika_hosted_game_transactions '+
            '(id,session_id,game_slug,auth_uid,round_id,action,amount,request_id,created_at,ledger_reason) '+
            'VALUES(?,?,?,?,?,?,?,?,?,?)'
          ).bind(crypto.randomUUID(),session.id,session.gameSlug,session.authUid,body.round_id,
            body.action,body.amount,body.request_id,Math.floor(Date.now()/1000),
            body.action==='debit'?'game_bet':'game_win').run();
        }catch(error){
          const message=String(error?.message||'');
          if(message.includes('hosted_game_insufficient_coins'))return json({error:'insufficient_coins'},422);
          if(message.includes('hosted_game_session_invalid'))return json({error:'game_session_invalid_or_expired'},401);
          if(message.includes('hosted_game_wallet_limit'))return json({error:'wallet_limit_exceeded'},409);
          throw error;
        }
      }
      const saved=await env.DB.prepare(
        'SELECT action,amount,round_id,balance_after FROM sharika_hosted_game_transactions '+
        'WHERE auth_uid=? AND game_slug=? AND request_id=? LIMIT 1'
      ).bind(session.authUid,session.gameSlug,body.request_id).first();
      if(!saved||saved.action!==body.action||Number(saved.amount)!==body.amount||saved.round_id!==body.round_id||
         !Number.isSafeInteger(Number(saved.balance_after))||saved.ledger_reason!==(body.action==='debit'?'game_bet':'game_win'))return json({error:'wallet_transaction_not_committed'},503);
      return json({ok:true,action:body.action,amount:body.amount,coins:Number(saved.balance_after),
        game_slug:session.gameSlug,round_id:body.round_id,duplicate:!!prior});
    }
    if(path===REFUND_PATH){
      if(Object.keys(body).some(key=>!['game_session','amount','request_id','round_id','original_debit_request_id'].includes(key))||
         !Number.isSafeInteger(body.amount)||body.amount<1||body.amount>MAX_WALLET_AMOUNT||
         !REQUEST_ID.test(body.request_id||'')||!ROUND_ID.test(body.round_id||'')||
         !REQUEST_ID.test(body.original_debit_request_id||'')||body.request_id===body.original_debit_request_id)return json({error:'invalid_wallet_refund'},400);
      const original=await env.DB.prepare(
        'SELECT amount,round_id FROM sharika_hosted_game_transactions '+
        'WHERE auth_uid=? AND game_slug=? AND request_id=? AND action=' + "'debit' LIMIT 1"
      ).bind(session.authUid,session.gameSlug,body.original_debit_request_id).first();
      if(!original||Number(original.amount)!==body.amount||original.round_id!==body.round_id)
        return json({error:'original_debit_not_found'},409);
      const priorRefundTransaction=await env.DB.prepare(
        'SELECT action,amount,round_id,ledger_reason FROM sharika_hosted_game_transactions '+
        'WHERE auth_uid=? AND game_slug=? AND request_id=? LIMIT 1'
      ).bind(session.authUid,session.gameSlug,body.request_id).first();
      if(priorRefundTransaction&&(priorRefundTransaction.action!=='credit'||
         Number(priorRefundTransaction.amount)!==body.amount||priorRefundTransaction.round_id!==body.round_id||
         priorRefundTransaction.ledger_reason!=='game_refund'))return json({error:'wallet_request_conflict'},409);
      const refundId=await sha([session.authUid,session.gameSlug,body.original_debit_request_id].join(':'));
      const existingRefund=await env.DB.prepare(
        'SELECT request_id,amount,round_id,original_debit_request_id FROM sharika_hosted_game_refunds WHERE id=?'
      ).bind(refundId).first();
      try{
        await env.DB.batch([
          env.DB.prepare(
            'INSERT OR IGNORE INTO sharika_hosted_game_refunds '+
            '(id,session_id,game_slug,auth_uid,round_id,original_debit_request_id,amount,request_id,created_at) '+
            'VALUES(?,?,?,?,?,?,?,?,?)'
          ).bind(refundId,session.id,session.gameSlug,session.authUid,body.round_id,
            body.original_debit_request_id,body.amount,body.request_id,Math.floor(Date.now()/1000)),
          env.DB.prepare(
            'INSERT OR IGNORE INTO sharika_hosted_game_transactions '+
            '(id,session_id,game_slug,auth_uid,round_id,action,amount,request_id,created_at,ledger_reason) '+
            'SELECT ?,?,?,?,?, ' + "'credit'" + ',?,?,?,' + "'game_refund'" + ' WHERE EXISTS '+
            '(SELECT 1 FROM sharika_hosted_game_refunds WHERE id=? AND request_id=?)'
          ).bind(crypto.randomUUID(),session.id,session.gameSlug,session.authUid,body.round_id,
            body.amount,body.request_id,Math.floor(Date.now()/1000),refundId,body.request_id)
        ]);
      }catch(error){
        const message=String(error?.message||'');
        if(message.includes('hosted_game_session_invalid'))return json({error:'game_session_invalid_or_expired'},401);
        if(message.includes('hosted_game_wallet_limit'))return json({error:'wallet_limit_exceeded'},409);
        throw error;
      }
      const refund=await env.DB.prepare(
        'SELECT request_id,amount,round_id,original_debit_request_id FROM sharika_hosted_game_refunds WHERE id=?'
      ).bind(refundId).first();
      if(!refund||refund.request_id!==body.request_id||Number(refund.amount)!==body.amount||
         refund.round_id!==body.round_id||refund.original_debit_request_id!==body.original_debit_request_id)
        return json({error:'wallet_refund_conflict'},409);
      const saved=await env.DB.prepare(
        'SELECT amount,round_id,balance_after,action,ledger_reason FROM sharika_hosted_game_transactions '+
        'WHERE auth_uid=? AND game_slug=? AND request_id=? LIMIT 1'
      ).bind(session.authUid,session.gameSlug,body.request_id).first();
      if(!saved||saved.action!=='credit'||saved.ledger_reason!=='game_refund'||Number(saved.amount)!==body.amount||saved.round_id!==body.round_id||
         !Number.isSafeInteger(Number(saved.balance_after)))return json({error:'wallet_refund_not_committed'},503);
      const balance=Number(saved.balance_after);
      await env.DB.prepare('UPDATE sharika_hosted_game_refunds SET balance_after=? WHERE id=? AND balance_after IS NULL')
        .bind(balance,refundId).run();
      return json({ok:true,action:'refund',amount:body.amount,coins:balance,game_slug:session.gameSlug,
        round_id:body.round_id,original_debit_request_id:body.original_debit_request_id,
        duplicate:!!existingRefund});
    }
    return json({error:'internal_route_not_found'},404);
  }catch(error){
    console.error('hosted_game_wallet_operation_failed',error?.name||'Error');
    return json({error:'wallet_service_unavailable'},503);
  }
}
