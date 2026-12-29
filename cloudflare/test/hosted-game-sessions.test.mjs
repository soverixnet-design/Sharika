import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {handleHostedGameSessionInternal} from '../src/hosted-game-sessions.mjs';

if(!globalThis.crypto)globalThis.crypto=webcrypto;
const SECRET='staging-only-hosted-game-redeem-secret-32chars';
const ticket='A'.repeat(43);
async function hash(value){
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));
 return Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('');
}
function fakeDb(){
 const launch={id:'launch-1',game_slug:'star-monkey-2',auth_uid:'firebase:user-1',
  room_id:null,table_id:'main',game_mode:'center',expires_at:Math.floor(Date.now()/1000)+90,
  consumed_at:null,ticket_hash:null};
 const sessions=[],transactions=[],refunds=[];
 let coins=500;
 const db={
  prepare(sql){return statement(sql);},
  async batch(statements){
   const update=statements[0],insert=statements[1],ua=update.args,ia=insert.args,now=ua[0];
   let changed=0,inserted=0;
   if(launch.id===ua[1]&&launch.ticket_hash===ua[2]&&launch.game_slug===ua[3]&&
      launch.expires_at>ua[4]&&launch.consumed_at===null){launch.consumed_at=now;changed=1;}
   if(launch.id===ia[4]&&launch.ticket_hash===ia[5]&&launch.consumed_at===ia[6]&&
      !sessions.some(s=>s.launch_session_id===launch.id)){
    sessions.push({id:ia[0],launch_session_id:launch.id,session_hash:ia[1],
      game_slug:launch.game_slug,auth_uid:launch.auth_uid,room_id:'center',
      table_id:launch.table_id,game_mode:launch.game_mode,created_at:ia[2],expires_at:ia[3],revoked_at:null});
    inserted=1;
   }
   return [{meta:{changes:changed}},{meta:{changes:inserted}}];
  }
 };
 function statement(sql){
  return {sql,args:[],bind(...args){this.args=args;return this;},
   async run(){
    if(sql.includes('INSERT OR IGNORE INTO sharika_hosted_game_refunds')){
     const [id,sessionId,gameSlug,authUid,roundId,originalDebitRequestId,amount,requestId,createdAt]=this.args;
     const original=transactions.find(x=>x.auth_uid===authUid&&x.game_slug===gameSlug&&
       x.request_id===originalDebitRequestId&&x.action==='debit'&&x.round_id===roundId);
     if(!original||original.amount!==amount)throw new Error('hosted_game_refund_original_debit_missing');
     if(!refunds.some(x=>x.id===id)){
      coins+=amount;
      refunds.push({id,session_id:sessionId,game_slug:gameSlug,auth_uid:authUid,round_id:roundId,
       original_debit_request_id:originalDebitRequestId,amount,request_id:requestId,balance_after:coins});
     }
     return {meta:{changes:1}};
    }
    if(sql.includes('INSERT OR IGNORE INTO sharika_hosted_game_transactions')){
     const [id,sessionId,gameSlug,authUid,roundId,action,amount,requestId,createdAt,ledgerReason]=this.args;
     if(!transactions.some(x=>x.auth_uid===authUid&&x.game_slug===gameSlug&&x.request_id===requestId)){
      if(action==='debit'&&coins<amount)throw new Error('hosted_game_insufficient_coins');
      coins+=action==='debit'?-amount:amount;
      transactions.push({id,session_id:sessionId,game_slug:gameSlug,auth_uid:authUid,
       round_id:roundId,action,amount,request_id:requestId,balance_after:coins,ledger_reason:ledgerReason});
     }
     return {meta:{changes:1}};
    }
    return {meta:{changes:0}};
   },
   async first(){
    if(sql.includes('FROM sharika_game_launch_sessions l')){
     if(launch.ticket_hash===this.args[0]&&launch.game_slug===this.args[1]&&
        launch.expires_at>this.args[2]&&launch.consumed_at===null)
      return {id:launch.id,game_slug:launch.game_slug,auth_uid:launch.auth_uid,
       room_id:launch.room_id,table_id:launch.table_id,game_mode:launch.game_mode};
     return null;
    }
    if(sql.includes('FROM sharika_hosted_game_sessions WHERE launch_session_id')){
     return sessions.find(s=>s.launch_session_id===this.args[0]&&s.session_hash===this.args[1]&&
       s.expires_at>this.args[2]&&!s.revoked_at)?{id:sessions[0]?.id}:null;
    }
    if(sql.includes('FROM sharika_hosted_game_transactions')){
     const row=transactions.find(x=>x.auth_uid===this.args[0]&&x.game_slug===this.args[1]&&
       x.request_id===this.args[2]);
     if(!row)return null;
     const selected=sql.match(/SELECT\\s+([\\s\\S]+?)\\s+FROM\\s+sharika_hosted_game_transactions/i)?.[1]||'';
     const fields=selected.split(',').map(column=>column.trim().split(/\\s+AS\\s+/i).pop().split('.').pop());
     return Object.fromEntries(fields.map(field=>[field,row[field]]));
    }
    if(sql.includes('FROM sharika_hosted_game_refunds')){
     return refunds.find(x=>x.id===this.args[0])||null;
    }
    if(sql.includes('FROM sharika_hosted_game_sessions s')){
     return sessions.find(s=>s.session_hash===this.args[0]&&s.expires_at>this.args[1]&&!s.revoked_at)
      ?{session_id:'session-1',game_slug:'star-monkey-2',auth_uid:'firebase:user-1',room_id:'center',
        table_id:'main',game_mode:'center',expires_at:Math.floor(Date.now()/1000)+900,
        display_name:'Test Player',public_no:10000001,coins}:null;
    }
    return null;
   }
  };
 }
 return {db,launch,sessions,transactions,refunds,getCoins:()=>coins};
}
function request(path,body,secret=SECRET){
 return new Request('https://api-staging.test'+path,{method:'POST',
  headers:{authorization:'Bearer '+secret,'content-type':'application/json'},
  body:JSON.stringify(body)});
}
const envFor=DB=>({DB,SHARIKA_ENV:'staging',HOSTED_GAME_REDEEM_SECRET:SECRET});

test('hosted game internal route ignores unrelated paths',async()=>{
 const {db}=fakeDb();
 assert.equal(await handleHostedGameSessionInternal(new Request('https://api.test/health'),envFor(db)),null);
});
test('hosted game redemption rejects missing service authentication',async()=>{
 const {db}=fakeDb();
 const res=await handleHostedGameSessionInternal(request('/internal/v1/hosted-games/redeem',
  {launch_ticket:ticket,game_slug:'star-monkey-2'},'wrong-secret'),envFor(db));
 assert.equal(res.status,401);
 assert.equal((await res.json()).error,'service_unauthorized');
});
test('hosted game redemption consumes a launch ticket once and validates the session',async()=>{
 const {db,launch,sessions}=fakeDb();
 launch.ticket_hash=await hash(ticket);
 const redeemed=await handleHostedGameSessionInternal(request('/internal/v1/hosted-games/redeem',
  {launch_ticket:ticket,game_slug:'star-monkey-2'}),envFor(db));
 assert.equal(redeemed.status,201);
 const session=await redeemed.json();
 assert.match(session.game_session,/^[A-Za-z0-9_-]{43}$/);
 assert.equal(session.game_slug,'star-monkey-2');
 assert.equal(session.room_id,'center');
 assert.equal(session.expires_in_seconds,1800);
 assert.equal(launch.consumed_at!==null,true);
 assert.equal(sessions.length,1);

 const replay=await handleHostedGameSessionInternal(request('/internal/v1/hosted-games/redeem',
  {launch_ticket:ticket,game_slug:'star-monkey-2'}),envFor(db));
 assert.equal(replay.status,401);

 const validated=await handleHostedGameSessionInternal(request('/internal/v1/hosted-games/session/validate',
  {game_session:session.game_session}),envFor(db));
 assert.equal(validated.status,200);
 const result=await validated.json();
 assert.equal(result.valid,true);
 assert.equal(result.game_slug,'star-monkey-2');
 assert.equal(result.auth_uid,'firebase:user-1');
 assert.equal(result.coins,500);
});
test('hosted game redemption rejects free or unregistered game slugs',async()=>{
 const {db}=fakeDb();
 const res=await handleHostedGameSessionInternal(request('/internal/v1/hosted-games/redeem',
  {launch_ticket:ticket,game_slug:'star-ludo-1'}),envFor(db));
 assert.equal(res.status,400);
 assert.equal((await res.json()).error,'invalid_redemption');
});
test('hosted game internal routes are unavailable outside staging',async()=>{
 const {db}=fakeDb();
 const res=await handleHostedGameSessionInternal(request('/internal/v1/hosted-games/redeem',
  {launch_ticket:ticket,game_slug:'star-monkey-2'}),{...envFor(db),SHARIKA_ENV:'production'});
 assert.equal(res.status,401);
});

test('hosted game wallet transaction debits Sharika coins and safely replays by request id',async()=>{
 const {db,launch,transactions,getCoins}=fakeDb();
 launch.ticket_hash=await hash(ticket);
 const redeemed=await handleHostedGameSessionInternal(request('/internal/v1/hosted-games/redeem',
  {launch_ticket:ticket,game_slug:'star-monkey-2'}),envFor(db));
 const session=await redeemed.json();
 const validated=await handleHostedGameSessionInternal(request('/internal/v1/hosted-games/session/validate',
  {game_session:session.game_session}),envFor(db));
 const validation=await validated.json();
 assert.equal(validation.expires_in_seconds,900);

 const payload={game_session:session.game_session,action:'debit',amount:100,
  request_id:'monkey-bet:request-001',round_id:'round-123'};
 const first=await handleHostedGameSessionInternal(request('/internal/v1/hosted-games/wallet/transaction',payload),envFor(db));
 assert.equal(first.status,200);
 const result=await first.json();
 assert.equal(result.coins,400);
 assert.equal(result.duplicate,false);
 assert.equal(transactions.length,1);
 assert.equal(getCoins(),400);

 const replay=await handleHostedGameSessionInternal(request('/internal/v1/hosted-games/wallet/transaction',payload),envFor(db));
 assert.equal(replay.status,200);
 const repeated=await replay.json();
 assert.equal(repeated.coins,400);
 assert.equal(repeated.duplicate,true);
 assert.equal(transactions.length,1);
 assert.equal(getCoins(),400);
});

test('hosted game wallet transaction rejects insufficient coins without a ledger movement',async()=>{
 const {db,launch,transactions,getCoins}=fakeDb();
 launch.ticket_hash=await hash(ticket);
 const redeemed=await handleHostedGameSessionInternal(request('/internal/v1/hosted-games/redeem',
  {launch_ticket:ticket,game_slug:'star-monkey-2'}),envFor(db));
 const session=await redeemed.json();
 const res=await handleHostedGameSessionInternal(request('/internal/v1/hosted-games/wallet/transaction',{
  game_session:session.game_session,action:'debit',amount:900,request_id:'monkey-bet:request-002',round_id:'round-124'
 }),envFor(db));
 assert.equal(res.status,422);
 assert.equal((await res.json()).error,'insufficient_coins');
 assert.equal(transactions.length,0);
 assert.equal(getCoins(),500);
});

test('hosted game refund credits once through refund ledger trigger and safely replays',async()=>{
 const {db,launch,transactions,refunds,getCoins}=fakeDb();
 launch.ticket_hash=await hash(ticket);
 const redeemed=await handleHostedGameSessionInternal(request('/internal/v1/hosted-games/redeem',
  {launch_ticket:ticket,game_slug:'star-monkey-2'}),envFor(db));
 const session=await redeemed.json();
 const debitPayload={game_session:session.game_session,action:'debit',amount:100,
  request_id:'monkey-bet:refundtest1',round_id:'round-refund1'};
 const debit=await handleHostedGameSessionInternal(request('/internal/v1/hosted-games/wallet/transaction',debitPayload),envFor(db));
 assert.equal(debit.status,200);
 assert.equal(getCoins(),400);
 const refundPayload={game_session:session.game_session,amount:100,
  request_id:'monkey-refund:request1',round_id:'round-refund1',
  original_debit_request_id:'monkey-bet:refundtest1'};
 const first=await handleHostedGameSessionInternal(request('/internal/v1/hosted-games/wallet/refund',refundPayload),envFor(db));
 assert.equal(first.status,200);
 const firstBody=await first.json();
 assert.equal(firstBody.coins,500);
 assert.equal(firstBody.duplicate,false);
 assert.equal(refunds.length,1);
 assert.equal(transactions.length,1);
 assert.equal(getCoins(),500);
 const replay=await handleHostedGameSessionInternal(request('/internal/v1/hosted-games/wallet/refund',refundPayload),envFor(db));
 assert.equal(replay.status,200);
 const replayBody=await replay.json();
 assert.equal(replayBody.coins,500);
 assert.equal(replayBody.duplicate,true);
 assert.equal(refunds.length,1);
 assert.equal(transactions.length,1);
 assert.equal(getCoins(),500);
});
