import test from 'node:test';
import assert from 'node:assert/strict';
import {createHostedGameWalletIntent,createHostedGameRefundIntent,executeHostedGameWalletIntent,listPendingHostedGameWalletIntents} from './sharika-wallet-saga.mjs';

class FakeDB {
  constructor(){this.rows=new Map()}
  prepare(sql){const db=this;return {bind(...a){return {
    async run(){
      if(sql.includes('INSERT OR IGNORE INTO hosted_game_wallet_intents')){
        const [id,slug,uid,room,table,action,amount,request,round,hash,payload]=a;
        const key=[slug,uid,request].join('|');
        if(!db.rows.has(key))db.rows.set(key,{id,game_slug:slug,auth_uid:uid,room_id:room,table_id:table,action,amount,request_id:request,round_id:round,payload_hash:hash,payload_json:payload,status:'pending',receipt_coins:null,receipt_duplicate:null,created_at:'now',completed_at:null});
        return {meta:{changes:1}};
      }
      if(sql.includes("SET status='complete'")){
        const row=[...db.rows.values()].find(x=>x.id===a[2]);
        if(row?.status==='pending'){row.status='complete';row.receipt_coins=a[0];row.receipt_duplicate=a[1];row.completed_at='now';return {meta:{changes:1}}}
        return {meta:{changes:0}};
      }
      return {meta:{changes:0}};
    },
    async first(){
      if(sql.includes('WHERE game_slug=? AND auth_uid=? AND request_id=?'))return db.rows.get(a.join('|'))||null;
      if(sql.includes('WHERE id=?'))return [...db.rows.values()].find(x=>x.id===a[0])||null;
      return null;
    },
    async all(){return {results:[...db.rows.values()].filter(x=>x.status==='pending').slice(0,a[0])}}
  }}}}
}
const session={gameSlug:'star-monkey-1',authUid:'uid-1',roomId:'room-1',tableId:'main',gameSessionToken:'a'.repeat(43),env:{}};

test('creates a pending immutable intent before wallet execution',async()=>{
 const db=new FakeDB();
 const x=await createHostedGameWalletIntent({db,session,action:'debit',amount:100,requestId:'bet:round-1:uid-1',roundId:'round-1',payload:{bets:[{slot:1,amount:100}]}});
 assert.equal(x.status,'pending');assert.equal(x.coins,null);
 assert.equal((await listPendingHostedGameWalletIntents(db)).length,1);
});
test('rejects reuse of a request ID with changed payload or amount',async()=>{
 const db=new FakeDB(),args={db,session,action:'debit',amount:100,requestId:'bet:round-1:uid-1',roundId:'round-1',payload:{slot:1}};
 await createHostedGameWalletIntent(args);
 await assert.rejects(()=>createHostedGameWalletIntent({...args,payload:{slot:2}}),/intent_conflict/);
 await assert.rejects(()=>createHostedGameWalletIntent({...args,amount:200}),/intent_conflict/);
});
test('validates game, user, room and table scope before execution',async()=>{
 const db=new FakeDB();
 const x=await createHostedGameWalletIntent({db,session,action:'debit',amount:100,requestId:'bet:round-2:uid-1',roundId:'round-2',payload:{slot:1}});
 await assert.rejects(()=>executeHostedGameWalletIntent({db,env:{},session:{...session,roomId:'other'},intentId:x.id}),/not_found/);
});
test('persists the exact Sharika receipt and replays completed intents',async()=>{
 const db=new FakeDB();
 const x=await createHostedGameWalletIntent({db,session,action:'debit',amount:100,requestId:'bet:round-3:uid-1',roundId:'round-3',payload:{slot:1}});
 // Replace the imported wallet helper's network dependency through a controlled global fetch.
 const oldFetch=globalThis.fetch;globalThis.fetch=async(url,init)=>new Response(JSON.stringify({ok:true,action:'debit',amount:100,coins:900,game_slug:session.gameSlug,round_id:'round-3',duplicate:false}),{status:200,headers:{'content-type':'application/json'}});
 try{
  const done=await executeHostedGameWalletIntent({db,env:{SHARIKA_API_ORIGIN:'https://api.sharika.app',HOSTED_GAME_REDEEM_SECRET:'x'.repeat(40)},session,intentId:x.id});
  assert.equal(done.status,'complete');assert.equal(done.coins,900);
  const replay=await executeHostedGameWalletIntent({db,env:{SHARIKA_API_ORIGIN:'https://api.sharika.app',HOSTED_GAME_REDEEM_SECRET:'x'.repeat(40)},session,intentId:x.id});
  assert.equal(replay.coins,900);assert.equal(replay.replayed,true);
 }finally{globalThis.fetch=oldFetch}
});
test('network timeout leaves intent pending for same-key retry',async()=>{
 const db=new FakeDB();
 const x=await createHostedGameWalletIntent({db,session,action:'debit',amount:100,requestId:'bet:round-4:uid-1',roundId:'round-4',payload:{slot:1}});
 const oldFetch=globalThis.fetch;globalThis.fetch=async()=>{throw new Error('offline')};
 try{await assert.rejects(()=>executeHostedGameWalletIntent({db,session,intentId:x.id}));assert.equal((await listPendingHostedGameWalletIntents(db)).length,1)}
 finally{globalThis.fetch=oldFetch}
});

test('lost successful wallet response retries the same request ID and recovers the original receipt',async()=>{
 const db=new FakeDB();
 const x=await createHostedGameWalletIntent({db,session:{...session,gameSlug:'star-tpjp'},action:'credit',amount:750,
  requestId:'tpjp-jackpot:claim-001',roundId:'round-9',payload:{kind:'star-tpjp-jackpot',claim_id:'claim-001'}});
 const oldFetch=globalThis.fetch;
 const committed=new Map();let calls=0;
 globalThis.fetch=async(url,init)=>{
  calls++;const body=JSON.parse(init.body),key=body.request_id;
  if(!committed.has(key))committed.set(key,{ok:true,action:body.action,amount:body.amount,coins:1750,game_slug:'star-tpjp',round_id:body.round_id,duplicate:false});
  if(calls===1)throw new Error('response_lost_after_remote_commit');
  return new Response(JSON.stringify({...committed.get(key),duplicate:true}),{status:200,headers:{'content-type':'application/json'}});
 };
 const env={SHARIKA_API_ORIGIN:'https://api.sharika.app',HOSTED_GAME_REDEEM_SECRET:'x'.repeat(40)};
 try{
  await assert.rejects(()=>executeHostedGameWalletIntent({db,env,session:{...session,gameSlug:'star-tpjp'},intentId:x.id}),/unavailable/);
  assert.equal((await listPendingHostedGameWalletIntents(db)).length,1);
  const retry=await executeHostedGameWalletIntent({db,env,session:{...session,gameSlug:'star-tpjp'},intentId:x.id});
  assert.equal(calls,2);
  assert.equal(retry.status,'complete');
  assert.equal(retry.coins,1750);
  assert.equal(retry.replayed,true);
  assert.equal(committed.size,1);
 }finally{globalThis.fetch=oldFetch}
});


test('refund intent calls the distinct original-debit refund endpoint and replays its exact receipt',async()=>{
 const db=new FakeDB(),refundRequest='refund:round-5:uid-1',originalDebit='bet:round-5:uid-1';
 const refund=await createHostedGameRefundIntent({db,session,amount:100,requestId:refundRequest,
  roundId:'round-5',originalDebitRequestId:originalDebit,payload:{void_reason:'round_void'}});
 assert.equal(refund.action,'refund');
 const oldFetch=globalThis.fetch;let calls=0;
 globalThis.fetch=async(url,init)=>{
  calls++;assert.match(String(url),/internal\\/v1\\/hosted-games\\/wallet\\/refund$/);
  const body=JSON.parse(init.body);
  assert.equal(body.original_debit_request_id,originalDebit);
  assert.equal(body.amount,100);
  return new Response(JSON.stringify({ok:true,action:'refund',amount:100,coins:1000,
   game_slug:session.gameSlug,round_id:'round-5',original_debit_request_id:originalDebit,duplicate:false}),
   {status:201,headers:{'content-type':'application/json'}});
 };
 const env={SHARIKA_API_ORIGIN:'https://api.sharika.app',HOSTED_GAME_REDEEM_SECRET:'x'.repeat(40)};
 try{
  const done=await executeHostedGameWalletIntent({db,env,session,intentId:refund.id});
  assert.equal(done.action,'refund');assert.equal(done.status,'complete');assert.equal(done.coins,1000);
  const replay=await executeHostedGameWalletIntent({db,env,session,intentId:refund.id});
  assert.equal(replay.action,'refund');assert.equal(replay.replayed,true);assert.equal(calls,1);
 }finally{globalThis.fetch=oldFetch}
});

test('refund intent rejects changing the original debit under the same idempotency key',async()=>{
 const db=new FakeDB(),args={db,session,amount:100,requestId:'refund:round-6:uid-1',
  roundId:'round-6',originalDebitRequestId:'bet:round-6:uid-1'};
 await createHostedGameRefundIntent(args);
 await assert.rejects(()=>createHostedGameRefundIntent({...args,originalDebitRequestId:'bet:other-round:uid-1'}),/intent_conflict/);
});
