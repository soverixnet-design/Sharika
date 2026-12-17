import test from 'node:test';
import assert from 'node:assert/strict';
import {handlePrivateCenter,randomToken} from '../src/private-center.mjs';

// Exact 37 slugs read from sharika-staging.sharika_game_integrations.
// Star Box is intentionally excluded.
const HOSTED_37 = [
 'lantern','star-77','star-777','star-777-pro',
 'star-domino-1','star-domino-2','star-domino-3','star-food',
 'star-football-1','star-football-2','star-football-3',
 'star-forest-1','star-forest-2','star-forest-3','star-fruit',
 'star-jackaroo-1','star-jackaroo-2','star-jackaroo-3','star-lion',
 'star-ludo-1','star-ludo-2','star-ludo-3',
 'star-monkey-1','star-monkey-2','star-monkey-3',
 'star-orbit-1','star-orbit-2','star-orbit-3',
 'star-racing-1','star-racing-2','star-racing-3',
 'star-rocket','star-royal-1','star-royal-2','star-royal-3',
 'star-tp','star-tpjp'
];

function makeDb(){
 return {prepare(sql){
  return {bind(){return this;},async all(){
   if(sql.includes('JOIN sharika_game_catalog')){
    // The staging registry migration seeds all 37 with enabled=0 and
    // center_publishing.published=0; this mock represents that fail-closed state.
    return {results:HOSTED_37.map((id,i)=>({id,kind:'game',title:id,sort_order:i,enabled:0,published:0}))
      .filter(row=>row.enabled===1&&row.published===1)};
   }
   return {results:[]};
  },async first(){
   if(sql.includes('COUNT(*) AS n'))return {n:0};
   if(sql.includes('FROM sharika_game_integrations'))return {game_slug:'star-monkey-3',launch_path:'/games/star-monkey-3/index.html',multiplayer:1,enabled:0,wallet_mode:'sharika-coins'};
   if(sql.includes('FROM sharika_center_publishing'))return {id:'star-monkey-3'};
   if(sql.includes('FROM sharika_room_members'))return {ok:1};
   return null;
  },async run(){return {success:true};}};
 }};
}
const reply=(body,status=200)=>new Response(JSON.stringify(body),{status});
const fail=(error,status=400)=>new Response(JSON.stringify({error}),{status});
async function call(path,method='GET',body){
 return handlePrivateCenter({
  request:new Request('https://unit.test'+path,{method,headers:{'content-type':'application/json'},
   ...(body===undefined?{}:{body:JSON.stringify(body)})}),
  path,db:makeDb(),uid:'firebase:active-user',reply,fail,cors:{}
 });
}

test('the exact 37 hosted integration slugs are represented; Star Box is absent',()=>{
 assert.equal(HOSTED_37.length,37);
 assert.equal(new Set(HOSTED_37).size,37);
 assert.equal(HOSTED_37.includes('star-box'),false);
});

test('none of the 37 external hosted games can appear before an approved engine adapter exists',async()=>{
 const response=await call('/api/v1/center/manifest');
 assert.equal(response.status,200);
 const data=await response.json();
 assert.deepEqual(data.games,[]);
});

// The issuer validates its request before touching integration or room state.
test('hosted-game launch issuer rejects incomplete binding data',async()=>{
 const response=await call('/api/v1/center/game-launch-session','POST',{game_slug:'star-monkey-3'});
 assert.equal(response.status,400);
 const data=await response.json();
 assert.equal(data.error,'invalid_game_launch');
});

// Current staging registry has all 37 rows disabled. The issuer must fail closed.
test('hosted-game launch issuer refuses a disabled integration',async()=>{
 const response=await call('/api/v1/center/game-launch-session','POST',{
  game_slug:'star-monkey-3',room_id:'room1234',table_id:'main',game_mode:'room'
 });
 assert.equal(response.status,403);
 const data=await response.json();
 assert.equal(data.error,'game_not_enabled');
});

test('launch ticket tokens are always base64url-safe',()=>{
 const token=randomToken(new Uint8Array(32).fill(255));
 assert.match(token,/^[A-Za-z0-9_-]+$/);
 assert.equal(token.includes('+'),false);
 assert.equal(token.includes('/'),false);
});

test('enabled hosted-game launch issues a hashed, one-use 90-second room-bound ticket',async()=>{
 let inserted=null;
 const db={prepare(sql){return {args:[],bind(...args){this.args=args;return this;},
  async all(){return {results:[]};},
  async first(){
   if(sql.includes('COUNT(*) AS n'))return {n:0};
   if(sql.includes('FROM sharika_game_integrations'))return {
    game_slug:'star-monkey-3',launch_path:'/games/star-monkey-3/index.html',
    multiplayer:1,enabled:1,wallet_mode:'sharika-coins'
   };
   if(sql.includes('FROM sharika_center_publishing'))return {id:'star-monkey-3'};
   if(sql.includes('FROM sharika_room_members'))return {ok:1};
   return null;
  },
  async run(){if(sql.includes('INSERT INTO sharika_game_launch_sessions'))inserted={sql,args:this.args};return {success:true};}
 };}};
 const response=await handlePrivateCenter({
  request:new Request('https://unit.test/api/v1/center/game-launch-session',{
   method:'POST',headers:{'content-type':'application/json'},
   body:JSON.stringify({game_slug:'star-monkey-3',room_id:'room1234',table_id:'table-a',game_mode:'room'})
  }),
  path:'/api/v1/center/game-launch-session',db,uid:'firebase:active-user',reply,fail,cors:{}
 });
 assert.equal(response.status,201);
 const data=await response.json();
 assert.match(data.ticket,/^[A-Za-z0-9_-]{43}$/);
 assert.equal(data.settlement_enabled,false);
 assert.equal(data.wallet_mode,'sharika-coins');
 assert.ok(inserted);
 assert.equal(inserted.args[2],'star-monkey-3');
 assert.equal(inserted.args[3],'firebase:active-user');
 assert.equal(inserted.args[4],'room1234');
 assert.equal(inserted.args[5],'table-a');
 assert.equal(inserted.args[6],'room');
 assert.ok(inserted.args[1]!==data.ticket,'plaintext ticket must never be stored');
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(data.ticket));
 const expected=Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('');
 assert.equal(inserted.args[1],expected);
 assert.ok(inserted.args[7]>=Math.floor(Date.now()/1000)+89);
 assert.ok(inserted.args[7]<=Math.floor(Date.now()/1000)+90);
});

test('hosted-game launch denies users who are not members of the requested room',async()=>{
 const db={prepare(sql){return {bind(){return this;},async all(){return {results:[]};},
  async first(){
   if(sql.includes('COUNT(*) AS n'))return {n:0};
   if(sql.includes('FROM sharika_game_integrations'))return {
    game_slug:'star-monkey-3',launch_path:'/games/star-monkey-3/index.html',
    multiplayer:1,enabled:1,wallet_mode:'sharika-coins'
   };
   if(sql.includes('FROM sharika_center_publishing'))return {id:'star-monkey-3'};
   if(sql.includes('FROM sharika_room_members'))return null;
   return null;
  },async run(){throw new Error('must_not_insert_ticket');}
 };}};
 const response=await handlePrivateCenter({
  request:new Request('https://unit.test/api/v1/center/game-launch-session',{
   method:'POST',headers:{'content-type':'application/json'},
   body:JSON.stringify({game_slug:'star-monkey-3',room_id:'room1234',table_id:'main',game_mode:'room'})
  }),
  path:'/api/v1/center/game-launch-session',db,uid:'firebase:active-user',reply,fail,cors:{}
 });
 assert.equal(response.status,403);
 assert.equal((await response.json()).error,'room_membership_required');
});


function launchDb({count=0,integration={game_slug:'star-monkey-3',launch_path:'/games/star-monkey-3/index.html',multiplayer:1,enabled:1,wallet_mode:'sharika-coins'},member={ok:1},published=true}={}) {
 return {prepare(sql){return {bind(){return this;},
  async all(){return {results:[]};},
  async first(){
   if(sql.includes('COUNT(*) AS n'))return {n:count};
   if(sql.includes('FROM sharika_game_integrations'))return integration;
   if(sql.includes('FROM sharika_center_publishing'))return published?{id:integration.game_slug}:null;
   if(sql.includes('FROM sharika_room_members'))return member;
   return null;
  },
  async run(){throw new Error('unexpected_ticket_insert');}
 };}};
}

async function launchCall(db,body) {
 return handlePrivateCenter({
  request:new Request('https://unit.test/api/v1/center/game-launch-session',{
   method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)
  }),
  path:'/api/v1/center/game-launch-session',db,uid:'firebase:active-user',reply,fail,cors:{}
 });
}

test('launch issuer rejects caller-supplied identity and wallet fields',async()=>{
 const response=await launchCall(launchDb(),{
  game_slug:'star-monkey-3',room_id:'room1234',table_id:'main',game_mode:'room',
  auth_uid:'attacker',user_id:'attacker',coins:999999999
 });
 assert.equal(response.status,400);
 assert.equal((await response.json()).error,'invalid_game_launch');
});

test('launch issuer rejects a non-Sharika wallet integration',async()=>{
 const response=await launchCall(launchDb({integration:{
  game_slug:'star-monkey-3',launch_path:'/games/star-monkey-3/index.html',
  multiplayer:1,enabled:1,wallet_mode:'hosted-demo'
 }}),{
  game_slug:'star-monkey-3',room_id:'room1234',table_id:'main',game_mode:'room'
 });
 assert.equal(response.status,409);
 assert.equal((await response.json()).error,'wallet_mode_not_supported');
});

test('launch issuer rejects a launch path that does not match the canonical game route',async()=>{
 const response=await launchCall(launchDb({integration:{
  game_slug:'star-monkey-3',launch_path:'https://evil.example/game.html',
  multiplayer:1,enabled:1,wallet_mode:'sharika-coins'
 }}),{
  game_slug:'star-monkey-3',room_id:'room1234',table_id:'main',game_mode:'room'
 });
 assert.equal(response.status,409);
 assert.equal((await response.json()).error,'invalid_game_launch_path');
});

test('launch issuer rate-limits before creating a new ticket',async()=>{
 const response=await launchCall(launchDb({count:12}),{
  game_slug:'star-monkey-3',room_id:'room1234',table_id:'main',game_mode:'room'
 });
 assert.equal(response.status,429);
 assert.equal((await response.json()).error,'game_launch_rate_limited');
});


test('launch issuer refuses enabled integrations that remain unpublished or catalog-disabled',async()=>{
 const response=await launchCall(launchDb({published:false}),{
  game_slug:'star-monkey-3',room_id:'room1234',table_id:'main',game_mode:'room'
 });
 assert.equal(response.status,403);
 assert.equal((await response.json()).error,'game_not_published');
});
