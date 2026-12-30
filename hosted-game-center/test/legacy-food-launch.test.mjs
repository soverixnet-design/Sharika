import test from 'node:test';
import assert from 'node:assert/strict';
import privateCenter,{LOCKED_GAME_IDS} from '../src/private-index.mjs';

const token='A'.repeat(43);
const aliases=[
 ['/games/original-games/sovera-food-wheel.html','sovera-food'],
 ['/games/original-games/night-food-wheel.html','night-food'],
 ['/games/original-games/jackpot-fruit.html','jackpot-fruit']
];

function makeDb(){
 return {
  prepare(sql){
   return {
    bind(){return this;},
    async first(){
     if(sql.includes('FROM sharika_center_browser_sessions'))return {auth_uid:'test-member'};
     if(sql.includes('SELECT published FROM sharika_center_publishing'))return {published:1};
     if(sql.includes('SELECT enabled FROM sharika_game_catalog'))return {enabled:1};
     return null;
    },
    async all(){return {results:[]};},
    async run(){return {success:true};}
   };
  }
 };
}

test('only Food Wheel stays hard-locked; the three existing legacy food games pass the private launch gate',async()=>{
 assert.deepEqual([...LOCKED_GAME_IDS],['food-wheel']);
 const requested=[];
 const env={
  DB:makeDb(),
  ASSETS:{async fetch(request){
   requested.push(new URL(request.url).pathname);
   return new Response('<!doctype html><html><body>Existing legacy game</body></html>',{
    status:200,headers:{'content-type':'text/html; charset=utf-8'}
   });
  }}
 };
 for(const [path,id] of aliases){
  const response=await privateCenter.fetch(new Request('https://private.test'+path,{
   headers:{cookie:'__Host-sh_center='+token}
  }),env);
  assert.equal(response.status,200,id+' should pass the private launch route');
  assert.match(await response.text(),/Existing legacy game/,id+' should reach the legacy asset handler');
 }
 assert.deepEqual(requested,aliases.map(([path])=>path));
});
