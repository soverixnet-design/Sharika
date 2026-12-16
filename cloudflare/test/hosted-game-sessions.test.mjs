import test from 'node:test';
import assert from 'node:assert/strict';
import {handleHostedGameRedeem,handleHostedGameSessionValidate} from '../src/hosted-game-sessions.mjs';

const SECRET='test-only-server-secret-value-32-bytes-minimum';
function request(body,authorization='Bearer '+SECRET){
 return new Request('https://api.unit.test/internal/v1/hosted-games/redeem',{
  method:'POST',headers:{'content-type':'application/json',authorization},
  body:JSON.stringify(body)
 });
}
function fakeDb({row=null,error=null}={}){
 const calls=[];
 return {calls,prepare(sql){return {sql,args:[],bind(...args){this.args=args;return this;},
  async first(){calls.push({sql:this.sql,args:this.args});if(error)throw error;return row;}
 };}};
}

test('redeem requires a configured service secret and never opens the database first',async()=>{
 const db=fakeDb();
 const response=await handleHostedGameRedeem({request:request({
  launch_ticket:'A'.repeat(43),game_slug:'star-monkey-3'
 }),env:{DB:db}});
 assert.equal(response.status,503);
 assert.equal((await response.json()).error,'service_auth_not_configured');
 assert.equal(db.calls.length,0);
});

test('redeem rejects a wrong service credential before database access',async()=>{
 const db=fakeDb();
 const response=await handleHostedGameRedeem({request:request({
  launch_ticket:'A'.repeat(43),game_slug:'star-monkey-3'
 },'Bearer wrong-secret-value-that-is-long-enough-000'),env:{DB:db,HOSTED_GAME_REDEEM_SECRET:SECRET}});
 assert.equal(response.status,401);
 assert.equal(db.calls.length,0);
});

test('redeem rejects caller-supplied identity or wallet fields',async()=>{
 const db=fakeDb();
 const response=await handleHostedGameRedeem({request:request({
  launch_ticket:'A'.repeat(43),game_slug:'star-monkey-3',auth_uid:'attacker',coins:999999
 }),env:{DB:db,HOSTED_GAME_REDEEM_SECRET:SECRET}});
 assert.equal(response.status,400);
 assert.equal((await response.json()).error,'invalid_redemption');
 assert.equal(db.calls.length,0);
});

test('redeem atomically consumes one ticket and returns only an opaque short-lived session',async()=>{
 const db=fakeDb({row:{
  id:'session-id',game_slug:'star-monkey-3',room_id:'room1234',
  table_id:'main',game_mode:'room',expires_at:Math.floor(Date.now()/1000)+1800
 }});
 const ticket='T'.repeat(43);
 const response=await handleHostedGameRedeem({request:request({
  launch_ticket:ticket,game_slug:'star-monkey-3'
 }),env:{DB:db,HOSTED_GAME_REDEEM_SECRET:SECRET}});
 assert.equal(response.status,201);
 const data=await response.json();
 assert.match(data.game_session,/^[A-Za-z0-9_-]{43}$/);
 assert.equal(data.game_slug,'star-monkey-3');
 assert.equal(data.room_id,'room1234');
 assert.equal(data.table_id,'main');
 assert.equal(data.game_mode,'room');
 assert.ok(data.expires_in_seconds>0&&data.expires_in_seconds<=1800);
 assert.equal(db.calls.length,1);
 const {sql,args}=db.calls[0];
 assert.match(sql,/INSERT OR IGNORE INTO sharika_hosted_game_sessions/);
 assert.match(sql,/JOIN sharika_game_integrations/);
 assert.match(sql,/JOIN sharika_users/);
 assert.match(sql,/JOIN sharika_room_members/);
 assert.match(sql,/i\.enabled=1/);
 assert.match(sql,/i\.wallet_mode='sharika-coins'/);
 assert.match(sql,/u\.status='active'/);
 assert.match(sql,/l\.expires_at>\?/);
 assert.match(sql,/NOT EXISTS/);
 assert.match(sql,/l\.consumed_at IS NULL/);
 assert.equal(args.length,8);
 const ticketDigest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(ticket));
 const ticketHash=Array.from(new Uint8Array(ticketDigest),b=>b.toString(16).padStart(2,'0')).join('');
 assert.equal(args[5],ticketHash);
 const sessionDigest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(data.game_session));
 const sessionHash=Array.from(new Uint8Array(sessionDigest),b=>b.toString(16).padStart(2,'0')).join('');
 assert.equal(args[1],sessionHash);
 assert.equal(args.includes(ticket),false);
 assert.equal(args.includes(data.game_session),false);
});

test('redeem fails closed for expired, replayed, wrong-game or non-member tickets',async()=>{
 const db=fakeDb({row:null});
 const response=await handleHostedGameRedeem({request:request({
  launch_ticket:'T'.repeat(43),game_slug:'star-monkey-3'
 }),env:{DB:db,HOSTED_GAME_REDEEM_SECRET:SECRET}});
 assert.equal(response.status,401);
 assert.equal((await response.json()).error,'ticket_invalid_expired_or_replayed');
 assert.equal(db.calls.length,1);
});

test('redeem does not expose a browser CORS grant',async()=>{
 const db=fakeDb({row:{
  id:'session-id',game_slug:'star-monkey-3',room_id:'room1234',
  table_id:'main',game_mode:'room',expires_at:Math.floor(Date.now()/1000)+1800
 }});
 const response=await handleHostedGameRedeem({request:request({
  launch_ticket:'T'.repeat(43),game_slug:'star-monkey-3'
 }),env:{DB:db,HOSTED_GAME_REDEEM_SECRET:SECRET}});
 assert.equal(response.headers.get('access-control-allow-origin'),null);
 assert.equal(response.headers.get('cache-control'),'no-store');
});


test('session validation requires the same server-only credential',async()=>{
 const db=fakeDb();
 const response=await handleHostedGameSessionValidate({request:request({
  game_session:'S'.repeat(43)
 },'Bearer invalid-but-long-enough-server-credential-000'),env:{
  DB:db,HOSTED_GAME_REDEEM_SECRET:SECRET
 }});
 assert.equal(response.status,401);
 assert.equal(db.calls.length,0);
});

test('session validation returns only the server-bound session identity and room context',async()=>{
 const db=fakeDb({row:{
  game_slug:'star-monkey-3',auth_uid:'firebase:real-user',room_id:'room1234',
  table_id:'main',game_mode:'room',expires_at:Math.floor(Date.now()/1000)+600
 }});
 const session='S'.repeat(43);
 const response=await handleHostedGameSessionValidate({request:request({
  game_session:session
 }),env:{DB:db,HOSTED_GAME_REDEEM_SECRET:SECRET}});
 assert.equal(response.status,200);
 const data=await response.json();
 assert.equal(data.valid,true);
 assert.equal(data.game_slug,'star-monkey-3');
 assert.equal(data.auth_uid,'firebase:real-user');
 assert.equal(data.room_id,'room1234');
 assert.equal(data.table_id,'main');
 assert.equal(data.game_mode,'room');
 assert.ok(data.expires_in_seconds>0&&data.expires_in_seconds<=600);
 const {sql,args}=db.calls[0];
 assert.match(sql,/JOIN sharika_game_integrations/);
 assert.match(sql,/JOIN sharika_users/);
 assert.match(sql,/JOIN sharika_room_members/);
 assert.match(sql,/s\.revoked_at IS NULL/);
 assert.match(sql,/i\.enabled=1/);
 assert.match(sql,/i\.wallet_mode='sharika-coins'/);
 assert.match(sql,/u\.status='active'/);
 assert.equal(args.length,2);
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(session));
 const hash=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
 assert.equal(args[0],hash);
 assert.equal(args.includes(session),false);
});

test('session validation fails closed for expired, revoked, disabled or non-member sessions',async()=>{
 const db=fakeDb({row:null});
 const response=await handleHostedGameSessionValidate({request:request({
  game_session:'S'.repeat(43)
 }),env:{DB:db,HOSTED_GAME_REDEEM_SECRET:SECRET}});
 assert.equal(response.status,401);
 assert.equal((await response.json()).error,'game_session_invalid_expired_or_revoked');
 assert.equal(db.calls.length,1);
});

test('session validation rejects caller-supplied identity and balance fields',async()=>{
 const db=fakeDb();
 const response=await handleHostedGameSessionValidate({request:request({
  game_session:'S'.repeat(43),auth_uid:'attacker',coins:1000000
 }),env:{DB:db,HOSTED_GAME_REDEEM_SECRET:SECRET}});
 assert.equal(response.status,400);
 assert.equal((await response.json()).error,'invalid_game_session');
 assert.equal(db.calls.length,0);
});
