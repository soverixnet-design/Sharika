import {createHash,randomBytes,randomUUID} from 'node:crypto';

const ACCOUNT='d81cf7c48fb9b36d468cb0a08720cd74';
const SHARIKA_DB='b2c62252-12a5-4740-90c7-01a536d9a39a';
const API_ORIGIN='https://sharika-api-staging.soverixnet.workers.dev';
const TOKEN=process.env.CLOUDFLARE_API_TOKEN;
const SECRET=process.env.HOSTED_GAME_REDEEM_SECRET;
const GAMES=['star-food','lantern','star-fruit','star-tp','star-tpjp','star-lion','star-777-pro'];
if(!TOKEN||!SECRET||SECRET.length<32)throw new Error('Cloudflare token and staging internal secret are required');
const sha=value=>createHash('sha256').update(value).digest('hex');
const b64url=bytes=>Buffer.from(bytes).toString('base64url');
async function d1(sql,params=[]){
 const response=await fetch(`https://api.cloudflare.com/client/v4/accounts/${ACCOUNT}/d1/database/${SHARIKA_DB}/query`,{
  method:'POST',headers:{authorization:`Bearer ${TOKEN}`,'content-type':'application/json'},
  body:JSON.stringify({sql,params})
 });
 const data=await response.json();
 if(!response.ok||data.success!==true)throw new Error('D1 query failed: '+JSON.stringify(data.errors||data));
 return data.result?.[0]?.results||[];
}
async function call(path,body){
 const response=await fetch(API_ORIGIN+path,{method:'POST',headers:{
  authorization:'Bearer '+SECRET,'content-type':'application/json','cache-control':'no-store'
 },body:JSON.stringify(body)});
 const data=await response.json().catch(()=>({}));
 return {status:response.status,body:data};
}
const uid='qa-hosted-refund-'+randomUUID();
let publicNo=88000000+randomBytes(4).readUInt32BE(0)%11999999;
const used=await d1('SELECT auth_uid FROM sharika_users WHERE auth_uid=? OR public_no=?',[uid,publicNo]);
if(used.length)throw new Error('Synthetic QA identity collision');
await d1("INSERT INTO sharika_users(public_no,auth_uid,name,birthdate,minor,coins,country) VALUES(?,?,?,'1990-01-01',0,10000,'QA')",
 [publicNo,uid,'Hosted Refund QA']);
const sessions=[];
const evidence=[];
try{
 for(const game of GAMES){
  const token=b64url(randomBytes(32)),sessionId=b64url(randomBytes(18));
  const now=Math.floor(Date.now()/1000),roundId='qa-refund-'+randomUUID();
  const launchId='qa-refund-launch-'+randomUUID();
  sessions.push(sessionId);
  await d1("INSERT INTO sharika_hosted_game_sessions(id,launch_session_id,session_hash,game_slug,auth_uid,room_id,table_id,game_mode,created_at,expires_at) VALUES(?,?,?,?,?,'center','main','center',?,?)",
   [sessionId,launchId,sha(token),game,uid,now,now+900]);
  const debitRequest='qa-debit:'+randomUUID();
  const debit=await call('/internal/v1/hosted-games/wallet/transaction',{
   game_session:token,action:'debit',amount:100,request_id:debitRequest,round_id:roundId
  });
  if(debit.status!==201||debit.body.coins!==9900)throw new Error(game+' debit failed: '+JSON.stringify(debit));
  const refundRequest='qa-refund:'+randomUUID();
  const refundBody={game_session:token,amount:100,request_id:refundRequest,round_id:roundId,original_debit_request_id:debitRequest};
  const refund=await call('/internal/v1/hosted-games/wallet/refund',refundBody);
  if(refund.status!==201||refund.body.coins!==10000||refund.body.action!=='refund')throw new Error(game+' refund failed: '+JSON.stringify(refund));
  const replay=await call('/internal/v1/hosted-games/wallet/refund',refundBody);
  if(replay.status!==200||replay.body.duplicate!==true||replay.body.coins!==10000)throw new Error(game+' refund replay failed: '+JSON.stringify(replay));
  const over=await call('/internal/v1/hosted-games/wallet/refund',{...refundBody,amount:1,request_id:'qa-overrefund:'+randomUUID()});
  if(over.status!==409||over.body.error!=='refund_exceeds_original_debit')throw new Error(game+' over-refund was not rejected: '+JSON.stringify(over));
  const rows=await d1("SELECT reason,delta,balance_after,request_id FROM sharika_wallet_ledger WHERE auth_uid=? AND currency='coins' AND request_id IN (?,?) ORDER BY id",
   [uid,'hosted-game:debit:'+game+':'+debitRequest,'hosted-game:refund:'+game+':'+refundRequest]);
  if(rows.length!==2||rows[0].reason!=='game_bet'||Number(rows[0].delta)!==-100||
     rows[1].reason!=='game_refund'||Number(rows[1].delta)!==100||
     Number(rows[1].balance_after)!==10000)throw new Error(game+' ledger reconciliation failed: '+JSON.stringify(rows));
  evidence.push({game,round_id:roundId,debit_http:debit.status,debit_coins:debit.body.coins,
   refund_http:refund.status,refund_coins:refund.body.coins,replay_http:replay.status,
   replayed:replay.body.duplicate,over_refund_http:over.status,over_refund_error:over.body.error,ledger:rows});
 }
 const final=(await d1('SELECT coins FROM sharika_users WHERE auth_uid=?',[uid]))[0];
 if(Number(final?.coins)!==10000)throw new Error('Final synthetic balance did not reconcile to 10000');
 const report={result:'PASS',environment:'staging',synthetic_user:uid,public_no:publicNo,
  games:evidence,final_balance:Number(final.coins),production_touched:false};
 console.log(JSON.stringify(report,null,2));
}finally{
 for(const id of sessions)await d1('UPDATE sharika_hosted_game_sessions SET revoked_at=? WHERE id=? AND revoked_at IS NULL',[Math.floor(Date.now()/1000),id]).catch(()=>{});
}
