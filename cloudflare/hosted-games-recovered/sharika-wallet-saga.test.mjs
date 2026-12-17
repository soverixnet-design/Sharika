import test from 'node:test';
import assert from 'node:assert/strict';
import {createHostedGameWalletIntent,executeHostedGameWalletIntent,listPendingHostedGameWalletIntents} from './sharika-wallet-saga.mjs';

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
 const mod=await import('./sharika-wallet-saga.mjs');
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
