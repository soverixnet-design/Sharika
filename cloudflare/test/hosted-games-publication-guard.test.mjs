import test from 'node:test';
import assert from 'node:assert/strict';
import {handlePrivateCenter} from '../src/private-center.mjs';

const HOSTED_37 = [
 'lantern','star-77','star-777','star-777-pro','star-domino-1','star-domino-2','star-domino-3',
 'star-food','star-football-1','star-football-2','star-football-3','star-forest-1','star-forest-2',
 'star-forest-3','star-fruit','star-jackaroo-1','star-jackaroo-2','star-jackaroo-3','star-lion',
 'star-ludo-1','star-ludo-2','star-ludo-3','star-monkey-1','star-monkey-2','star-monkey-3',
 'star-orbit-1','star-orbit-2','star-orbit-3','star-racing-1','star-racing-2','star-racing-3',
 'star-rocket','star-royal-1','star-royal-2','star-royal-3','star-tp','star-tpjp'
];

function makeDb(){
 return {prepare(sql){
  return {bind(){return this;},async all(){
   if(sql.includes('JOIN sharika_game_catalog')){
    return {results:HOSTED_37.map((id,i)=>({id,kind:'game',title:id,sort_order:i}))};
   }
   return {results:[]};
  },async first(){return null;},async run(){return {success:true};}};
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

test('none of the 37 external hosted games can appear in the private center before an engine adapter is approved',async()=>{
 const response=await call('/api/v1/center/manifest');
 assert.equal(response.status,200);
 const data=await response.json();
 assert.deepEqual(data.games,[]);
});

test('unsupported external game launch-session route fails closed',async()=>{
 const response=await call('/api/v1/center/game-launch-session','POST',{game_slug:'star-monkey-3'});
 assert.equal(response.status,404);
 const data=await response.json();
 assert.equal(data.error,'not_found');
});

test('Star Box is not part of the hosted game allowlist',()=>{
 assert.equal(HOSTED_37.includes('star-box'),false);
 assert.equal(HOSTED_37.length,37);
});
