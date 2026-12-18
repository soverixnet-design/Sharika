import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {handleHostedGameSessionService} from '../src/hosted-game-session-service.mjs';
if(!globalThis.crypto)globalThis.crypto=webcrypto;
const secret='staging-hosted-game-session-secret-32-bytes-minimum';
const b64=value=>Buffer.from(value).toString('base64url');
async function hash(value){return Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))).toString('hex')}
function fixture(){
 const ticket=b64(Buffer.alloc(32,7));
 const launch={id:'launch-1',game_slug:'star-royal-1',auth_uid:'uid-1',room_id:null,table_id:'main',game_mode:'center'};
 let sessionRow=null,consumed=false;
 const DB={prepare(sql){
  let args=[];
  return {
   bind(...values){args=values;return this;},
   async first(){
    if(sql.startsWith('UPDATE sharika_game_launch_sessions')){
     if(consumed||args[1]!==await hash(ticket)||args[2]!==launch.game_slug)return null;
     consumed=true;return launch;
    }
    if(sql.startsWith('SELECT u.auth_uid'))
     return {auth_uid:'uid-1',public_no:12345678,name:'Test Player',coins:5000,minor:0,enabled:1,wallet_mode:'sharika-coins'};
    if(sql.startsWith('SELECT s.game_slug')){
     if(!sessionRow||args[0]!==sessionRow.session_hash)return null;
     return {...sessionRow,name:'Test Player',public_no:12345678,coins:5000,status:'active',minor:0,enabled:1,wallet_mode:'sharika-coins'};
    }
    return null;
   },
   async run(){
    sessionRow={id:args[0],launch_session_id:args[1],session_hash:args[2],game_slug:args[3],
     auth_uid:args[4],room_id:args[5],table_id:args[6],game_mode:args[7],expires_at:args[9]};
    return {success:true};
   }
  };
 }};
 return {ticket,DB,get consumed(){return consumed}};
}
const request=(path,body,auth=secret)=>new Request('https://api-staging.example'+path,{
 method:'POST',headers:{authorization:'Bearer '+auth,'content-type':'application/json'},body:JSON.stringify(body)
});
test('rejects service calls without the shared secret',async()=>{
 const {DB}=fixture();
 const r=await handleHostedGameSessionService({request:request('/internal/v1/hosted-games/redeem',
  {launch_ticket:'x',game_slug:'star-royal-1'},'wrong-secret'),
  env:{DB,HOSTED_GAME_REDEEM_SECRET:secret,SHARIKA_ENV:'staging'},path:'/internal/v1/hosted-games/redeem'});
 assert.equal(r.status,401);assert.equal((await r.json()).error,'service_unauthorized');
});
test('redeems a one-use center launch ticket and validates its session',async()=>{
 const f=fixture(),env={DB:f.DB,HOSTED_GAME_REDEEM_SECRET:secret,SHARIKA_ENV:'staging'};
 const r=await handleHostedGameSessionService({request:request('/internal/v1/hosted-games/redeem',
  {launch_ticket:f.ticket,game_slug:'star-royal-1'}),env,path:'/internal/v1/hosted-games/redeem'});
 assert.equal(r.status,201);const redeemed=await r.json();
 assert.equal(redeemed.game_slug,'star-royal-1');assert.equal(redeemed.room_id,'center');assert.equal(redeemed.game_mode,'center');
 const v=await handleHostedGameSessionService({request:request('/internal/v1/hosted-games/session/validate',
  {game_session:redeemed.game_session}),env,path:'/internal/v1/hosted-games/session/validate'});
 assert.equal(v.status,200);const valid=await v.json();
 assert.equal(valid.valid,true);assert.equal(valid.auth_uid,'uid-1');assert.equal(valid.coins,5000);
 const second=await handleHostedGameSessionService({request:request('/internal/v1/hosted-games/redeem',
  {launch_ticket:f.ticket,game_slug:'star-royal-1'}),env,path:'/internal/v1/hosted-games/redeem'});
 assert.equal(second.status,401);
});
test('keeps internal service endpoints disabled outside staging',async()=>{
 const {DB}=fixture();
 const r=await handleHostedGameSessionService({request:request('/internal/v1/hosted-games/redeem',{}),
  env:{DB,HOSTED_GAME_REDEEM_SECRET:secret,SHARIKA_ENV:'production'},path:'/internal/v1/hosted-games/redeem'});
 assert.equal(r.status,404);
});
