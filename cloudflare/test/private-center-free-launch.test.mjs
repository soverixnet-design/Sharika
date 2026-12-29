import test from 'node:test';
import assert from 'node:assert/strict';
import {handlePrivateCenter} from '../src/private-center.mjs';

function launchDb({slug='fruit-royale',walletMode='none',launchPath='/games/'+slug+'/index.html'}={}){
 const writes=[];
 const db={writes,prepare(sql){
  return {bind(...args){return {
   async first(){
    if(sql.includes('COUNT(*) AS n FROM sharika_game_launch_sessions'))return {n:0};
    if(sql.includes('FROM sharika_game_integrations'))return {
     game_slug:slug,launch_path:launchPath,
     multiplayer:0,enabled:1,wallet_mode:walletMode
    };
    if(sql.includes('FROM sharika_center_publishing p JOIN sharika_game_catalog'))return {id:slug};
    if(sql.includes('FROM sharika_users u WHERE u.auth_uid'))return {
     public_no:12345678,name:'Sharika Test',pic:null,minor:0
    };
    return null;
   },
   async run(){writes.push({sql,args});return {success:true};},
   async all(){return {results:[]};}
  };}};
 }};
 return db;
}
const reply=(value,status=200)=>new Response(JSON.stringify(value),{status});
const fail=(error,status=400)=>new Response(JSON.stringify({error}),{status});
async function launch({slug='fruit-royale',walletMode='none',launchPath='/games/'+slug+'/index.html'}={}){
 const db=launchDb({slug,walletMode,launchPath});
 const request=new Request('https://api.test/api/v1/center/game-launch-session',{
  method:'POST',headers:{'content-type':'application/json'},
  body:JSON.stringify({game_slug:slug,game_mode:'center',room_id:'',table_id:'main'})
 });
 const response=await handlePrivateCenter({request,path:'/api/v1/center/game-launch-session',
  db,uid:'firebase:test-user',reply,fail,cors:{},env:{}});
 return {response,db};
}
test('published free web games receive a short-lived launch ticket without wallet settlement',async()=>{
 const {response,db}=await launch();
 assert.equal(response.status,201);
 const result=await response.json();
 assert.equal(result.launch_allowed,true);
 assert.match(result.ticket,/^[A-Za-z0-9_-]{43}$/);
 assert.equal(result.game_slug,'fruit-royale');
 assert.equal(result.launch_path,'/games/fruit-royale/index.html');
 assert.equal(result.wallet_mode,'none');
 assert.equal(result.settlement_enabled,false);
 assert.equal(result.play_mode,'free');
 assert.equal(db.writes.length,1);
 assert.match(db.writes[0].sql,/INSERT INTO sharika_game_launch_sessions/);
});
test('wallet games cannot downgrade to no-wallet launch mode',async()=>{
 const {response,db}=await launch({slug:'star-77',walletMode:'none'});
 assert.equal(response.status,409);
 assert.deepEqual(await response.json(),{error:'wallet_mode_not_supported'});
 assert.equal(db.writes.length,0);
});
test('free no-wallet launch mode remains limited to explicitly hosted game IDs',async()=>{
 const {response,db}=await launch({slug:'unregistered-free-game',walletMode:'none'});
 assert.equal(response.status,409);
 assert.deepEqual(await response.json(),{error:'wallet_mode_not_supported'});
 assert.equal(db.writes.length,0);
});


test('verified legacy game asset paths are accepted without issuing a Star-session ticket',async()=>{
 const asset='/games/original-games/royal-ace-deluxe.html';
 const {response,db}=await launch({slug:'royal-ace',walletMode:'sharika-coins',launchPath:asset});
 assert.equal(response.status,200);
 const result=await response.json();
 assert.equal(result.launch_allowed,true);
 assert.equal(result.launch_path,asset);
 assert.equal(result.wallet_mode,'sharika-coins');
 assert.equal(result.settlement_enabled,false);
 assert.equal(result.play_mode,'preview');
 assert.equal(db.writes.length,0);
});
test('legacy game launch paths cannot be replaced with an arbitrary asset',async()=>{
 const {response,db}=await launch({slug:'royal-ace',walletMode:'sharika-coins',
  launchPath:'/games/attacker/index.html'});
 assert.equal(response.status,409);
 assert.deepEqual(await response.json(),{error:'invalid_game_launch_path'});
 assert.equal(db.writes.length,0);
});
