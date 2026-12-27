import test from 'node:test';
import assert from 'node:assert/strict';
import {handlePrivateCenter} from '../src/private-center.mjs';

function launchDb({slug='fruit-royale',walletMode='none',integrationWallet=walletMode,licenseEnforced=0,licenseStatus='active',tenantStatus='active',adapterState='active'}={}){
 const writes=[];
 const db={writes,prepare(sql){
  return {bind(...args){return {
   async first(){
    if(sql.includes('FROM sharika_game_license_products p'))return {license_enforced:licenseEnforced,adapter_state:adapterState,wallet_mode:walletMode,integration_enabled:1,launch_path:'/games/'+slug+'/index.html',integration_wallet:integrationWallet,game_enabled:1,published:1};
    if(sql.includes('FROM sharika_game_licenses l JOIN sharika_game_license_tenants'))return {license_id:'shl_0123456789abcdef0123456789abcdef',status:licenseStatus,expires_at:null,tenant_status:tenantStatus};
    if(sql.includes('COUNT(*) AS n FROM sharika_game_launch_sessions'))return {n:0};
    if(sql.includes('FROM sharika_game_integrations'))return {
     game_slug:slug,launch_path:'/games/'+slug+'/index.html',
     multiplayer:/^star-(ludo|domino|jackaroo)-[1-3]$/.test(slug)?1:0,enabled:1,wallet_mode:integrationWallet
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
async function launch({slug='fruit-royale',walletMode='none',integrationWallet=walletMode,licenseEnforced=0,licenseStatus='active',tenantStatus='active',adapterState='active'}={}){
 const db=launchDb({slug,walletMode,integrationWallet,licenseEnforced,licenseStatus,tenantStatus,adapterState});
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

test('an activated license gate still permits a valid active tenant grant',async()=>{
 const {response}=await launch({licenseEnforced:1,licenseStatus:'active',tenantStatus:'active'});
 assert.equal(response.status,201);
 assert.equal((await response.json()).launch_allowed,true);
});

test('free multiplayer launch ignores legacy coin wallet flag and never settles coins',async()=>{
 const {response,db}=await launch({slug:'star-ludo-1',walletMode:'none',integrationWallet:'sharika-coins',licenseEnforced:1});
 assert.equal(response.status,201);
 const result=await response.json();
 assert.equal(result.wallet_mode,'none');
 assert.equal(result.settlement_enabled,false);
 assert.equal(result.play_mode,'free-multiplayer');
 assert.equal(db.writes.length,1);
});

test('free multiplayer also launches when integration is migrated to none',async()=>{
 const {response}=await launch({slug:'star-domino-2',walletMode:'none',integrationWallet:'none',licenseEnforced:1});
 assert.equal(response.status,201);
 const result=await response.json();
 assert.equal(result.wallet_mode,'none');
 assert.equal(result.settlement_enabled,false);
 assert.equal(result.play_mode,'free-multiplayer');
});

test('a pending license blocks launch after enforcement is enabled',async()=>{
 const {response,db}=await launch({licenseEnforced:1,licenseStatus:'pending'});
 assert.equal(response.status,403);
 assert.deepEqual(await response.json(),{error:'game_license_required'});
 assert.equal(db.writes.length,1);
 assert.match(db.writes[0].sql,/validation_denied/);
});

test('pending adapter cannot use the legacy license-enforcement bypass',async()=>{
 const {response,db}=await launch({slug:'greedy',walletMode:'sharika-coins',integrationWallet:'sharika-coins',licenseEnforced:0,adapterState:'pending_adapter'});
 assert.equal(response.status,403);
 assert.deepEqual(await response.json(),{error:'game_license_required'});
 assert.equal(db.writes.length,0);
});

test('a suspended tenant blocks an otherwise active license',async()=>{
 const {response,db}=await launch({licenseEnforced:1,licenseStatus:'active',tenantStatus:'suspended'});
 assert.equal(response.status,403);
 assert.deepEqual(await response.json(),{error:'game_license_required'});
 assert.equal(db.writes.length,1);
 assert.match(db.writes[0].sql,/validation_denied/);
});

test('all nine Ludo, Domino and Jackaroo variants are no-wallet multiplayer launches',async()=>{
 const slugs=[
  'star-ludo-1','star-ludo-2','star-ludo-3',
  'star-domino-1','star-domino-2','star-domino-3',
  'star-jackaroo-1','star-jackaroo-2','star-jackaroo-3'
 ];
 for(const slug of slugs){
  const {response,db}=await launch({slug,walletMode:'none',integrationWallet:'sharika-coins',licenseEnforced:1});
  assert.equal(response.status,201,slug);
  const result=await response.json();
  assert.equal(result.wallet_mode,'none',slug);
  assert.equal(result.settlement_enabled,false,slug);
  assert.equal(result.play_mode,'free-multiplayer',slug);
  assert.equal(db.writes.length,1,slug);
 }
});
