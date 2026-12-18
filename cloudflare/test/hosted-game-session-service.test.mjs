import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {handleHostedGameSessionService} from '../src/hosted-game-session-service.mjs';

if(!globalThis.crypto)globalThis.crypto=webcrypto;
const secret='staging-hosted-game-session-secret-32-bytes-minimum';
const b64=value=>Buffer.from(value).toString('base64url');
async function hash(value){return Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))).toString('hex')}

function makeD1({reportedChanges=null}={}){
 const raw=new DatabaseSync(':memory:');
 raw.exec("PRAGMA foreign_keys=ON;\n"+
  "CREATE TABLE sharika_users(auth_uid TEXT PRIMARY KEY,public_no INTEGER NOT NULL,name TEXT NOT NULL,coins INTEGER NOT NULL,status TEXT NOT NULL,minor INTEGER NOT NULL DEFAULT 0);\n"+
  "CREATE TABLE sharika_game_integrations(game_slug TEXT PRIMARY KEY,enabled INTEGER NOT NULL,wallet_mode TEXT NOT NULL);\n"+
  "CREATE TABLE sharika_game_launch_sessions(id TEXT PRIMARY KEY,ticket_hash TEXT NOT NULL UNIQUE,game_slug TEXT NOT NULL,auth_uid TEXT NOT NULL,room_id TEXT,table_id TEXT NOT NULL,game_mode TEXT NOT NULL,expires_at INTEGER NOT NULL,consumed_at INTEGER);\n"+
  "CREATE TABLE sharika_hosted_game_sessions(id TEXT PRIMARY KEY,launch_session_id TEXT NOT NULL,session_hash TEXT NOT NULL UNIQUE,game_slug TEXT NOT NULL,auth_uid TEXT NOT NULL,room_id TEXT NOT NULL,table_id TEXT NOT NULL,game_mode TEXT NOT NULL,created_at INTEGER NOT NULL,expires_at INTEGER NOT NULL,revoked_at INTEGER);\n"+
  "CREATE TABLE sharika_wallet_ledger(id INTEGER PRIMARY KEY AUTOINCREMENT,auth_uid TEXT NOT NULL,currency TEXT NOT NULL,delta INTEGER NOT NULL,balance_after INTEGER NOT NULL,reason TEXT NOT NULL,request_id TEXT NOT NULL,UNIQUE(auth_uid,currency,request_id));\n"+
  "CREATE TABLE sharika_hosted_game_transactions(id TEXT PRIMARY KEY,session_id TEXT NOT NULL,game_slug TEXT NOT NULL,auth_uid TEXT NOT NULL,round_id TEXT NOT NULL,action TEXT NOT NULL CHECK(action IN ('debit','credit')),amount INTEGER NOT NULL,request_id TEXT NOT NULL,balance_after INTEGER,created_at INTEGER NOT NULL,ledger_reason TEXT NOT NULL DEFAULT '',UNIQUE(auth_uid,game_slug,request_id));\n"+
  "CREATE TRIGGER hosted_game_tx_validate BEFORE INSERT ON sharika_hosted_game_transactions BEGIN "+
  "SELECT RAISE(ABORT,'hosted_game_session_invalid') WHERE NOT EXISTS(SELECT 1 FROM sharika_hosted_game_sessions s JOIN sharika_game_integrations i ON i.game_slug=s.game_slug JOIN sharika_users u ON u.auth_uid=s.auth_uid WHERE s.id=NEW.session_id AND s.game_slug=NEW.game_slug AND s.auth_uid=NEW.auth_uid AND s.expires_at>CAST(strftime('%s','now') AS INTEGER) AND s.revoked_at IS NULL AND s.game_mode='center' AND s.room_id='center' AND i.enabled=1 AND i.wallet_mode='sharika-coins' AND u.status='active' AND u.minor=0); "+
  "SELECT RAISE(ABORT,'hosted_game_insufficient_coins') WHERE NEW.action='debit' AND NOT EXISTS(SELECT 1 FROM sharika_users WHERE auth_uid=NEW.auth_uid AND status='active' AND minor=0 AND coins>=NEW.amount); "+
  "SELECT RAISE(ABORT,'hosted_game_wallet_limit') WHERE NEW.action='credit' AND NOT EXISTS(SELECT 1 FROM sharika_users WHERE auth_uid=NEW.auth_uid AND status='active' AND coins<=1000000000000-NEW.amount); END;\n"+
  "CREATE TRIGGER hosted_game_tx_apply_wallet AFTER INSERT ON sharika_hosted_game_transactions BEGIN "+
  "UPDATE sharika_users SET coins=CASE WHEN NEW.action='debit' THEN coins-NEW.amount ELSE coins+NEW.amount END WHERE auth_uid=NEW.auth_uid AND status='active' AND (NEW.action='credit' OR (minor=0 AND coins>=NEW.amount)) AND (NEW.action='debit' OR coins<=1000000000000-NEW.amount); "+
  "SELECT RAISE(ABORT,'hosted_game_wallet_apply_failed') WHERE changes()!=1; "+
  "INSERT INTO sharika_wallet_ledger(auth_uid,currency,delta,balance_after,reason,request_id) VALUES(NEW.auth_uid,'coins',CASE WHEN NEW.action='debit' THEN -NEW.amount ELSE NEW.amount END,(SELECT coins FROM sharika_users WHERE auth_uid=NEW.auth_uid),CASE WHEN NEW.ledger_reason!='' THEN NEW.ledger_reason ELSE CASE WHEN NEW.action='debit' THEN 'game_bet' ELSE 'game_win' END END,'hosted-game:'||NEW.action||':'||NEW.game_slug||':'||NEW.request_id); "+
  "UPDATE sharika_hosted_game_transactions SET balance_after=(SELECT coins FROM sharika_users WHERE auth_uid=NEW.auth_uid) WHERE id=NEW.id; END;");
 function prepare(sql){
  let values=[];
  const item={
   sql,values,
   bind(...args){values=args;this.values=args;return this;},
   async first(){return raw.prepare(sql).get(...values)||null;},
   async all(){return {results:raw.prepare(sql).all(...values)};},
   async run(){const r=raw.prepare(sql).run(...values);return {meta:{changes:reportedChanges===null?Number(r.changes):reportedChanges,last_row_id:Number(r.lastInsertRowid||0)}};}
  };
  return item;
 }
 const DB={
  prepare,
  async batch(items){
   raw.exec('BEGIN');
   try{
    const results=items.map(item=>{const r=raw.prepare(item.sql).run(...item.values);return {meta:{changes:Number(r.changes),last_row_id:Number(r.lastInsertRowid||0)}};});
    raw.exec('COMMIT');return results;
   }catch(error){raw.exec('ROLLBACK');throw error;}
  }
 };
 return {DB,raw};
}

async function fixture({coins=5000,walletMode='sharika-coins',enabled=1,minor=0,status='active',withHostedSession=true,reportedChanges=null}={}){
 const {DB,raw}=makeD1({reportedChanges}),now=Math.floor(Date.now()/1000);
 const ticket=b64(Buffer.alloc(32,7)),gameSessionToken=b64(Buffer.alloc(32,9));
 raw.prepare('INSERT INTO sharika_users(auth_uid,public_no,name,coins,status,minor) VALUES(?,?,?,?,?,?)')
  .run('uid-1',12345678,'Test Player',coins,status,minor);
 raw.prepare('INSERT INTO sharika_game_integrations(game_slug,enabled,wallet_mode) VALUES(?,?,?)')
  .run('star-royal-1',enabled,walletMode);
 raw.prepare('INSERT INTO sharika_game_launch_sessions(id,ticket_hash,game_slug,auth_uid,room_id,table_id,game_mode,expires_at) VALUES(?,?,?,?,?,?,?,?)')
  .run('launch-1',await hash(ticket),'star-royal-1','uid-1',null,'main','center',now+900);
 if(withHostedSession){
  raw.prepare('INSERT INTO sharika_hosted_game_sessions(id,launch_session_id,session_hash,game_slug,auth_uid,room_id,table_id,game_mode,created_at,expires_at) VALUES(?,?,?,?,?,?,?,?,?,?)')
   .run('session-1','launch-1',await hash(gameSessionToken),'star-royal-1','uid-1','center','main','center',now,now+1800);
 }
 return {DB,raw,ticket,gameSessionToken,env:{DB,HOSTED_GAME_REDEEM_SECRET:secret,SHARIKA_ENV:'staging'}};
}

const request=(path,body,auth=secret)=>new Request('https://api-staging.example'+path,{
 method:'POST',headers:{authorization:'Bearer '+auth,'content-type':'application/json'},body:JSON.stringify(body)
});
async function call(f,path,body,auth=secret){
 return handleHostedGameSessionService({request:request(path,body,auth),env:f.env,path});
}
const transactionPath='/internal/v1/hosted-games/wallet/transaction';
const refundPath='/internal/v1/hosted-games/wallet/refund';
const tx=(f,action,amount,requestId='qa-request-0001',roundId='round-1')=>call(f,transactionPath,{
 game_session:f.gameSessionToken,action,amount,request_id:requestId,round_id:roundId
});
const balance=f=>Number(f.raw.prepare("SELECT coins FROM sharika_users WHERE auth_uid='uid-1'").get().coins);
const ledger=(f,requestId)=>f.raw.prepare('SELECT * FROM sharika_wallet_ledger WHERE auth_uid=? AND request_id=?').get('uid-1',requestId);
const txRow=(f,requestId)=>f.raw.prepare('SELECT * FROM sharika_hosted_game_transactions WHERE auth_uid=? AND request_id=?').get('uid-1',requestId);

test('rejects service calls without the shared secret',async t=>{
 const f=await fixture();t.after(()=>f.raw.close());
 const r=await call(f,'/internal/v1/hosted-games/wallet/transaction',{
  game_session:f.gameSessionToken,action:'debit',amount:100,request_id:'qa-request-0001',round_id:'round-1'
 },'wrong-secret');
 assert.equal(r.status,401);assert.equal((await r.json()).error,'service_unauthorized');
});

test('redeems a one-use center launch ticket and validates its session',async t=>{
 const f=await fixture({withHostedSession:false});t.after(()=>f.raw.close());
 const r=await call(f,'/internal/v1/hosted-games/redeem',{launch_ticket:f.ticket,game_slug:'star-royal-1'});
 assert.equal(r.status,201);const redeemed=await r.json();
 assert.equal(redeemed.game_slug,'star-royal-1');assert.equal(redeemed.room_id,'center');assert.equal(redeemed.game_mode,'center');
 const v=await call(f,'/internal/v1/hosted-games/session/validate',{game_session:redeemed.game_session});
 assert.equal(v.status,200);const valid=await v.json();
 assert.equal(valid.valid,true);assert.equal(valid.auth_uid,'uid-1');assert.equal(valid.coins,5000);
 const second=await call(f,'/internal/v1/hosted-games/redeem',{launch_ticket:f.ticket,game_slug:'star-royal-1'});
 assert.equal(second.status,401);
});

test('debit atomically deducts real Sharika coins and writes a matching ledger receipt',async t=>{
 const f=await fixture();t.after(()=>f.raw.close());
 const r=await tx(f,'debit',100);assert.equal(r.status,200);
 const data=await r.json();assert.equal(data.ok,true);assert.equal(data.action,'debit');assert.equal(data.coins,4900);assert.equal(data.duplicate,false);
 assert.equal(balance(f),4900);
 const l=ledger(f,'hosted-game:debit:star-royal-1:qa-request-0001');
 assert.equal(l.delta,-100);assert.equal(l.balance_after,4900);assert.equal(l.reason,'game_bet');
 const row=txRow(f,'qa-request-0001');assert.equal(row.action,'debit');assert.equal(row.amount,100);assert.equal(row.balance_after,4900);
});

test('first-time debit and credit receipts remain non-replayed when D1 changes metadata is zero',async t=>{
 const f=await fixture({reportedChanges:0});t.after(()=>f.raw.close());
 const debit=await tx(f,'debit',100,'qa-d1-zero-debit-001','round-zero-1');
 assert.equal(debit.status,200);
 const debitData=await debit.json();assert.equal(debitData.duplicate,false);assert.equal(debitData.coins,4900);
 const credit=await tx(f,'credit',25,'qa-d1-zero-credit-02','round-zero-2');
 assert.equal(credit.status,200);
 const creditData=await credit.json();assert.equal(creditData.duplicate,false);assert.equal(creditData.coins,4925);
 assert.equal(balance(f),4925);
});

test('wallet debit idempotency replays the original receipt without charging twice',async t=>{
 const f=await fixture();t.after(()=>f.raw.close());
 const first=await tx(f,'debit',100);assert.equal(first.status,200);
 const credit=await tx(f,'credit',50,'qa-credit-request-0002','round-2');assert.equal(credit.status,200);
 const replay=await tx(f,'debit',100);assert.equal(replay.status,200);
 const data=await replay.json();assert.equal(data.duplicate,true);assert.equal(data.coins,4900);
 assert.equal(balance(f),4950);
 assert.equal(f.raw.prepare("SELECT COUNT(*) n FROM sharika_wallet_ledger WHERE auth_uid='uid-1'").get().n,2);
});

test('rejects insufficient balance without creating a transaction or ledger row',async t=>{
 const f=await fixture({coins:25});t.after(()=>f.raw.close());
 const r=await tx(f,'debit',100);assert.equal(r.status,409);
 assert.equal((await r.json()).error,'insufficient_coins');assert.equal(balance(f),25);
 assert.equal(f.raw.prepare("SELECT COUNT(*) n FROM sharika_hosted_game_transactions").get().n,0);
 assert.equal(f.raw.prepare("SELECT COUNT(*) n FROM sharika_wallet_ledger").get().n,0);
});

test('credit adds winnings to the same Sharika wallet and records game_win',async t=>{
 const f=await fixture({coins:5000});t.after(()=>f.raw.close());
 const r=await tx(f,'credit',750,'qa-win-request-0003','round-3');assert.equal(r.status,200);
 const data=await r.json();assert.equal(data.coins,5750);assert.equal(data.duplicate,false);assert.equal(balance(f),5750);
 const l=ledger(f,'hosted-game:credit:star-royal-1:qa-win-request-0003');
 assert.equal(l.delta,750);assert.equal(l.balance_after,5750);assert.equal(l.reason,'game_win');
});

test('refund is linked to an original debit and cannot exceed its remaining amount',async t=>{
 const f=await fixture({coins:5000});t.after(()=>f.raw.close());
 const debit=await tx(f,'debit',100,'qa-original-debit-0004','round-4');assert.equal(debit.status,200);
 const refundBody={game_session:f.gameSessionToken,amount:60,request_id:'qa-refund-request-0005',
  round_id:'round-4',original_debit_request_id:'qa-original-debit-0004'};
 const refund=await call(f,refundPath,refundBody);assert.equal(refund.status,200);
 const data=await refund.json();assert.equal(data.action,'refund');assert.equal(data.coins,4960);assert.equal(data.duplicate,false);assert.equal(balance(f),4960);
 const refundLedger=ledger(f,'hosted-game:credit:star-royal-1:qa-refund-request-0005');
 assert.equal(refundLedger.delta,60);assert.equal(refundLedger.reason,'game_refund:qa-original-debit-0004');
 const duplicate=await call(f,refundPath,refundBody);assert.equal(duplicate.status,200);
 assert.equal((await duplicate.json()).duplicate,true);assert.equal(balance(f),4960);
 const overRefund=await call(f,refundPath,{...refundBody,amount:50,request_id:'qa-refund-request-0006'});
 assert.equal(overRefund.status,409);assert.equal((await overRefund.json()).error,'refund_exceeds_original_debit');
 assert.equal(balance(f),4960);
});

test('rejects credit that would exceed the real wallet balance cap',async t=>{
 const f=await fixture({coins:999999999999});t.after(()=>f.raw.close());
 const r=await tx(f,'credit',2,'qa-credit-cap-0007','round-7');assert.equal(r.status,409);
 assert.equal((await r.json()).error,'coin_balance_limit');assert.equal(balance(f),999999999999);
});

test('rejects demo-only, disabled, minor, inactive, expired and revoked sessions',async t=>{
 for(const options of [{walletMode:'demo-only'},{enabled:0},{minor:1},{status:'blocked'}]){
  const f=await fixture(options);t.after(()=>f.raw.close());
  const r=await tx(f,'debit',10,'qa-request-0010','round-10');assert.equal(r.status,401);
  assert.equal(balance(f),options.coins??5000);
 }
 const expired=await fixture();t.after(()=>expired.raw.close());
 expired.raw.prepare('UPDATE sharika_hosted_game_sessions SET expires_at=?').run(Math.floor(Date.now()/1000)-1);
 const e=await tx(expired,'debit',10,'qa-request-0011','round-11');assert.equal(e.status,401);
 const revoked=await fixture();t.after(()=>revoked.raw.close());
 revoked.raw.prepare('UPDATE sharika_hosted_game_sessions SET revoked_at=?').run(Math.floor(Date.now()/1000));
 const v=await tx(revoked,'debit',10,'qa-request-0012','round-12');assert.equal(v.status,401);
});

test('rejects reuse of an idempotency key with different transaction data',async t=>{
 const f=await fixture();t.after(()=>f.raw.close());
 const first=await tx(f,'debit',100,'qa-request-0013','round-13');assert.equal(first.status,200);
 const conflict=await tx(f,'debit',101,'qa-request-0013','round-13');assert.equal(conflict.status,409);
 assert.equal((await conflict.json()).error,'hosted_game_wallet_idempotency_conflict');
 assert.equal(balance(f),4900);
});

test('keeps all internal service endpoints disabled outside staging',async t=>{
 const f=await fixture();t.after(()=>f.raw.close());
 const r=await handleHostedGameSessionService({request:request('/internal/v1/hosted-games/wallet/transaction',{}),
  env:{DB:f.DB,HOSTED_GAME_REDEEM_SECRET:secret,SHARIKA_ENV:'production'},path:'/internal/v1/hosted-games/wallet/transaction'});
 assert.equal(r.status,404);
});
