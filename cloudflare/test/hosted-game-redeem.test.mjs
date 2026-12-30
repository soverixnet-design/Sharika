import test from 'node:test';
import assert from 'node:assert/strict';
import {handleHostedGameInternal} from '../src/private-center.mjs';

const secret='s'.repeat(48);
const ticket='T'.repeat(43);
const sessionToken='S'.repeat(43);
const env={HOSTED_GAME_REDEEM_SECRET:secret};
const reply=(value,status=200,headers={})=>new Response(JSON.stringify(value),{status,headers});
const fail=(error,status=400,headers={})=>new Response(JSON.stringify({error}),{status,headers});

function request(path,body,authorization='Bearer '+secret){
 return new Request('https://api.staging.test'+path,{
  method:'POST',
  headers:{authorization,'content-type':'application/json'},
  body:JSON.stringify(body)
 });
}
function launchRow(overrides={}){
 return {
  id:'launch-row-1',auth_uid:'firebase:staging-user',game_slug:'star-monkey-2',
  room_id:null,table_id:'main',game_mode:'center',
  expires_at:Math.floor(Date.now()/1000)+90,status:'active',minor:0,
  integration_enabled:1,wallet_mode:'sharika-coins',catalog_enabled:1,published:1,
  ...overrides
 };
}
function sessionRow(overrides={}){
 return {
  game_slug:'star-monkey-2',auth_uid:'firebase:staging-user',room_id:'center',
  table_id:'main',game_mode:'center',display_name:'Staging QA',
  public_no:12345678,coins:7500,...overrides
 };
}
function fakeDb({launch=null,session=null,batchResults=null}={}){
 const calls=[];
 const db={
  calls,
  prepare(sql){
   const statement={sql,args:[],bind(...args){this.args=args;return this;},
    async first(){
     calls.push({kind:'first',sql,args:this.args});
     if(sql.includes('FROM sharika_game_launch_sessions s'))return launch;
     if(sql.includes('FROM sharika_hosted_game_sessions s'))return session;
     return null;
    }};
   return statement;
  },
  async batch(statements){
   calls.push({kind:'batch',statements:statements.map(s=>({sql:s.sql,args:s.args}))});
   return batchResults||[{meta:{changes:1}},{meta:{changes:1}}];
  }
 };
 return db;
}
async function invoke({path,body,db,authorization}){
 return handleHostedGameInternal({request:request(path,body,authorization),path,db,env,reply,fail});
}

test('redeems a live Star launch ticket atomically into a 30-minute Sharika session',async()=>{
 const db=fakeDb({launch:launchRow()});
 const response=await invoke({path:'/internal/v1/hosted-games/redeem',
  body:{launch_ticket:ticket,game_slug:'star-monkey-2'},db});
 const data=await response.json();
 assert.equal(response.status,201);
 assert.equal(data.game_slug,'star-monkey-2');
 assert.equal(data.auth_uid,'firebase:staging-user');
 assert.equal(data.room_id,'center');
 assert.equal(data.table_id,'main');
 assert.equal(data.game_mode,'center');
 assert.equal(data.expires_in_seconds,1800);
 assert.match(data.game_session,/^[A-Za-z0-9_-]{43}$/);
 const batch=db.calls.find(x=>x.kind==='batch');
 assert.ok(batch);
 assert.match(batch.statements[0].sql,/consumed_at IS NULL/);
 assert.match(batch.statements[1].sql,/INSERT INTO sharika_hosted_game_sessions/);
 assert.equal(batch.statements[0].args[1],'launch-row-1');
 assert.equal(batch.statements[1].args[2],'star-monkey-2');
});

test('rejects an invalid service secret before reading or writing D1',async()=>{
 const db=fakeDb({launch:launchRow()});
 const response=await invoke({path:'/internal/v1/hosted-games/redeem',
  body:{launch_ticket:ticket,game_slug:'star-monkey-2'},db,authorization:'Bearer wrong'});
 assert.equal(response.status,401);
 assert.equal((await response.json()).error,'service_unauthorized');
 assert.equal(db.calls.length,0);
});

test('rejects expired or already-consumed launch tickets',async()=>{
 const db=fakeDb({launch:null});
 const response=await invoke({path:'/internal/v1/hosted-games/redeem',
  body:{launch_ticket:ticket,game_slug:'star-monkey-2'},db});
 assert.equal(response.status,401);
 assert.equal((await response.json()).error,'launch_ticket_invalid_or_expired');
 assert.equal(db.calls.some(x=>x.kind==='batch'),false);
});

test('rejects games outside the explicit hosted wallet and free-match allowlists',async()=>{
 const db=fakeDb({launch:launchRow({game_slug:'star-box'})});
 const response=await invoke({path:'/internal/v1/hosted-games/redeem',
  body:{launch_ticket:ticket,game_slug:'star-box'},db});
 assert.equal(response.status,403);
 assert.equal((await response.json()).error,'game_not_enabled');
 assert.equal(db.calls.length,0);
});

test('rechecks account, integration, catalog and publication before ticket consumption',async()=>{
 for(const override of [
  {status:'suspended'},
  {minor:1},
  {integration_enabled:0},
  {wallet_mode:'demo-only'},
  {catalog_enabled:0},
  {published:0}
 ]){
  const db=fakeDb({launch:launchRow(override)});
  const response=await invoke({path:'/internal/v1/hosted-games/redeem',
   body:{launch_ticket:ticket,game_slug:'star-monkey-2'},db});
  assert.notEqual(response.status,201,JSON.stringify(override));
  assert.equal(db.calls.some(x=>x.kind==='batch'),false,JSON.stringify(override));
 }
});

test('validates the stored session and returns the current D1 coin balance',async()=>{
 const db=fakeDb({session:sessionRow()});
 const response=await invoke({path:'/internal/v1/hosted-games/session/validate',
  body:{game_session:sessionToken},db});
 const data=await response.json();
 assert.equal(response.status,200);
 assert.equal(data.valid,true);
 assert.equal(data.game_slug,'star-monkey-2');
 assert.equal(data.auth_uid,'firebase:staging-user');
 assert.equal(data.room_id,'center');
 assert.equal(data.display_name,'Staging QA');
 assert.equal(data.public_no,12345678);
 assert.equal(data.coins,7500);
 assert.equal(JSON.stringify(data).includes(sessionToken),false);
});

test('rejects invalid or revoked hosted sessions',async()=>{
 const db=fakeDb({session:null});
 const response=await invoke({path:'/internal/v1/hosted-games/session/validate',
  body:{game_session:sessionToken},db});
 assert.equal(response.status,401);
 assert.equal((await response.json()).error,'hosted_game_session_invalid');
});

test('rejects unknown internal paths without exposing a handler',async()=>{
 const db=fakeDb();
 const result=await handleHostedGameInternal({request:request('/internal/v1/hosted-games/other',{}),
  path:'/internal/v1/hosted-games/other',db,env,reply,fail});
 assert.equal(result,null);
 assert.equal(db.calls.length,0);
});
