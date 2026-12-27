import test from 'node:test';
import assert from 'node:assert/strict';
import {HOSTED_WALLET_GAME_IDS,HOSTED_MATCH_GAME_IDS,handlePrivateCenter} from '../src/private-center.mjs';

const expected=[
  "star-royal-1",
  "star-royal-2",
  "star-royal-3",
  "star-orbit-1",
  "star-orbit-2",
  "star-orbit-3",
  "star-football-1",
  "star-football-2",
  "star-football-3",
  "star-racing-1",
  "star-racing-2",
  "star-racing-3",
  "star-monkey-1",
  "star-monkey-2",
  "star-monkey-3",
  "star-forest-1",
  "star-forest-2",
  "star-forest-3",
  "star-77",
  "star-777",
  "star-777-pro",
  "star-rocket",
  "star-food",
  "lantern",
  "star-fruit",
  "star-tp",
  "star-tpjp",
  "star-lion"
];
test('28 requested Star coin games plus Mr Mar use the Sharika wallet adapter',()=>{
 assert.equal(HOSTED_WALLET_GAME_IDS.size,29);
 assert.deepEqual([...HOSTED_WALLET_GAME_IDS].sort(),[...expected,'mrmar'].sort());
 for(const slug of [
  'star-ludo-1','star-ludo-2','star-ludo-3',
  'star-domino-1','star-domino-2','star-domino-3',
  'star-jackaroo-1','star-jackaroo-2','star-jackaroo-3',
  'star-box'
 ])assert.equal(HOSTED_WALLET_GAME_IDS.has(slug),false,slug+' must not use the wallet adapter');
});

test('all 28 requested Star coin games receive a one-time Sharika wallet launch ticket',async()=>{
 for(const slug of expected){
  const statements=[];
  const db={prepare(sql){
   const statement={sql,args:[],bind(...args){this.args=args;return this;},
    async first(){
     if(sql.includes('SELECT license_enforced FROM sharika_game_license_products'))return {license_enforced:0};
     if(sql.includes('COUNT(*) AS n FROM sharika_game_launch_sessions'))return {n:0};
     if(sql.includes('FROM sharika_game_integrations'))return {
      game_slug:slug,launch_path:'/games/'+slug+'/index.html',enabled:1,wallet_mode:'sharika-coins',multiplayer:0
     };
     if(sql.includes('FROM sharika_center_publishing p JOIN sharika_game_catalog'))return {id:slug};
     if(sql.includes('FROM sharika_users u WHERE'))return {
      public_no:12345678,name:'Staging QA',pic:null,minor:0,special_id:null
     };
     return null;
    },
    async run(){statements.push({sql,args:this.args});return {success:true,meta:{changes:1}};}
   };
   return statement;
  }};
  const reply=(value,status=200,headers={})=>new Response(JSON.stringify(value),{status,headers});
  const fail=(reason,status=400,headers={})=>new Response(JSON.stringify({error:reason}),{status,headers});
  const path='/api/v1/center/game-launch-session';
  const response=await handlePrivateCenter({
   request:new Request('https://staging.test'+path,{method:'POST',
    headers:{'content-type':'application/json'},
    body:JSON.stringify({game_slug:slug,game_mode:'center',room_id:''})}),
   path,db,uid:'firebase:staging-qa',reply,fail,cors:{},env:{}
  });
  assert.equal(response.status,201,slug);
  const result=await response.json();
  assert.equal(result.launch_allowed,true,slug);
  assert.equal(result.wallet_mode,'sharika-coins',slug);
  assert.equal(result.settlement_enabled,true,slug);
  assert.equal(result.play_mode,'sharika-coins',slug);
  assert.ok(typeof result.ticket==='string'&&result.ticket.length>=40,slug);
  assert.ok(statements.some(x=>x.sql.includes('INSERT INTO sharika_game_launch_sessions')),slug);
 }
});


const freeExpected=[
 'star-ludo-1','star-ludo-2','star-ludo-3',
 'star-domino-1','star-domino-2','star-domino-3',
 'star-jackaroo-1','star-jackaroo-2','star-jackaroo-3'
];

test('the nine Ludo, Domino and Jackaroo variants remain free multiplayer games',()=>{
 assert.equal(HOSTED_MATCH_GAME_IDS.size,9);
 assert.deepEqual([...HOSTED_MATCH_GAME_IDS].sort(),[...freeExpected].sort());
 for(const slug of freeExpected)assert.equal(HOSTED_WALLET_GAME_IDS.has(slug),false,slug);
 assert.equal(HOSTED_WALLET_GAME_IDS.has('star-box'),false);
});

test('free board games receive a launch ticket without wallet settlement or a pre-created match',async()=>{
 for(const slug of freeExpected){
  const statements=[];
  const db={prepare(sql){
   const statement={sql,args:[],bind(...args){this.args=args;return this;},
    async first(){
     if(sql.includes('SELECT license_enforced FROM sharika_game_license_products'))return {license_enforced:0};
     if(sql.includes('COUNT(*) AS n FROM sharika_game_launch_sessions'))return {n:0};
     if(sql.includes('FROM sharika_game_integrations'))return {
      game_slug:slug,launch_path:'/games/'+slug+'/index.html',enabled:1,wallet_mode:'sharika-coins',multiplayer:1
     };
     if(sql.includes('FROM sharika_center_publishing p JOIN sharika_game_catalog'))return {id:slug};
     if(sql.includes('FROM sharika_users u WHERE'))return {
      public_no:12345678,name:'Staging QA',pic:null,minor:0,special_id:null
     };
     return null;
    },
    async run(){statements.push({sql,args:this.args});return {success:true,meta:{changes:1}};}
   };
   return statement;
  }};
  const reply=(value,status=200,headers={})=>new Response(JSON.stringify(value),{status,headers});
  const fail=(reason,status=400,headers={})=>new Response(JSON.stringify({error:reason}),{status,headers});
  const path='/api/v1/center/game-launch-session';
  const response=await handlePrivateCenter({
   request:new Request('https://staging.test'+path,{method:'POST',
    headers:{'content-type':'application/json'},
    body:JSON.stringify({game_slug:slug,game_mode:'center',room_id:'',table_id:'main'})}),
   path,db,uid:'firebase:staging-qa',reply,fail,cors:{},env:{}
  });
  assert.equal(response.status,201,slug);
  const result=await response.json();
  assert.equal(result.launch_allowed,true,slug);
  assert.equal(result.settlement_enabled,false,slug);
  assert.equal(result.play_mode,'free-multiplayer',slug);
  assert.equal(result.match_id,null,slug);
  assert.ok(typeof result.ticket==='string'&&result.ticket.length>=40,slug);
  const insert=statements.find(x=>x.sql.includes('INSERT INTO sharika_game_launch_sessions'));
  assert.ok(insert,slug);
  assert.equal(insert.args[5],null,slug+' must not bind a wallet/engine match');
 }
});
