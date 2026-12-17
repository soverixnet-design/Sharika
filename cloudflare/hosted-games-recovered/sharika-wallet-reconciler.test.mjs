import test from 'node:test';
import assert from 'node:assert/strict';
import {scanStaleHostedGameWalletIntents,listOpenHostedGameWalletReviews,reconciliationSecretMatches,handleWalletReconciliationReview} from './sharika-wallet-reconciler.mjs';

class ReviewDB{
 constructor(){this.reviews=[];this.calls=[]}
 prepare(sql){const db=this;return {bind(...args){return {
  async run(){db.calls.push({sql,args});if(sql.includes('INSERT INTO hosted_game_wallet_reviews')){db.reviews.push({review_id:'a'.repeat(64),intent_id:'b'.repeat(64),game_slug:'star-tpjp',reason:'stale_pending',observations:1,status:'open'});return {meta:{changes:1}}}return {meta:{changes:0}}},
  async first(){db.calls.push({sql,args});return {count:db.reviews.filter(x=>x.status==='open').length}},
  async all(){db.calls.push({sql,args});return {results:db.reviews.filter(x=>x.status==='open').map(x=>({...x,room_id:'room-1',table_id:'main',action:'credit',amount:100,request_id:'tpjp:claim:123456',round_id:'round-1',created_at:'2026-12-17 00:00:00'})).slice(0,args[0])}}
 }}}}
 first(){return Promise.resolve({count:this.reviews.filter(x=>x.status==='open').length})}
}

test('scheduled scan only records stale pending intents and never invokes wallet execution',async()=>{
 const db=new ReviewDB(),result=await scanStaleHostedGameWalletIntents(db,{olderThanMinutes:12,limit:7});
 assert.deepEqual(result,{scanned:1,openReviews:1});
 const scan=db.calls.find(x=>x.sql.includes('INSERT INTO hosted_game_wallet_reviews'));
 assert.ok(scan.sql.includes("i.status='pending'"));
 assert.ok(scan.sql.includes("datetime(i.created_at)<=datetime('now',?)"));
 assert.deepEqual(scan.args,['-12 minutes',7]);
 assert.ok(!scan.sql.includes('UPDATE hosted_game_wallet_intents'));
});

test('review list is bounded and contains no raw user UID or session token',async()=>{
 const db=new ReviewDB();db.reviews.push({review_id:'a'.repeat(64),intent_id:'b'.repeat(64),game_slug:'star-tpjp',reason:'stale_pending',observations:2,status:'open'});
 const rows=await listOpenHostedGameWalletReviews(db,{limit:10});
 assert.equal(rows.length,1);
 assert.equal(rows[0].amount,100);
 assert.equal('auth_uid' in rows[0],false);
 assert.equal('gameSessionToken' in rows[0],false);
 assert.equal(db.calls[0].args[0],10);
});

test('review endpoint requires a strong bearer secret and is read-only',async()=>{
 const db=new ReviewDB(),env={DB:db,HOSTED_GAME_RECONCILIATION_SECRET:'s'.repeat(48)};
 const bad=await handleWalletReconciliationReview({request:new Request('https://games.sharika.app/internal/v1/hosted-games/reconciliation/reviews'),env});
 assert.equal(bad.status,401);
 const good=await handleWalletReconciliationReview({request:new Request('https://games.sharika.app/internal/v1/hosted-games/reconciliation/reviews?limit=5',{headers:{Authorization:'Bearer '+'s'.repeat(48)}}),env});
 assert.equal(good.status,200);
 assert.equal((await good.json()).ok,true);
 const method=await handleWalletReconciliationReview({request:new Request('https://games.sharika.app/internal/v1/hosted-games/reconciliation/reviews',{method:'POST',headers:{Authorization:'Bearer '+'s'.repeat(48)}}),env});
 assert.equal(method.status,405);
});

test('secret comparison rejects absent, short and altered credentials',()=>{
 const req=value=>new Request('https://example.test',{headers:value?{Authorization:'Bearer '+value}:{}});
 assert.equal(reconciliationSecretMatches(req('s'.repeat(48)),'s'.repeat(48)),true);
 assert.equal(reconciliationSecretMatches(req('s'.repeat(47)+'x'),'s'.repeat(48)),false);
 assert.equal(reconciliationSecretMatches(req('short'),'short'),false);
 assert.equal(reconciliationSecretMatches(req(null),'s'.repeat(48)),false);
});
