import test from 'node:test';
import assert from 'node:assert/strict';
import {redeemSharikaAppSession,resolveSharikaAppSession,handleSharikaAppSessionStatus,handleSharikaAppSessionRevoke,isRecoveredGameEngineApi,isTrustedGameEngineRequest} from './sharika-app-session.mjs';

const token='S'.repeat(43);
const env={SHARIKA_API_ORIGIN:'https://sharika-api-staging.soverixnet.workers.dev',HOSTED_GAME_REDEEM_SECRET:'s'.repeat(48)};
const origin='https://games.sharika.app';
const ticket='T'.repeat(43);
const valid={game_session:token,auth_uid:'uid-42',game_slug:'star-monkey-3',room_id:'room-7',table_id:'main',game_mode:'room',expires_in_seconds:900};

function makeDb({row=null,failWrite=false}={}){
 const calls=[];
 return {calls,prepare(sql){return {bind(...args){return {
  async first(){calls.push({kind:'first',sql,args});return row;},
  async run(){calls.push({kind:'run',sql,args});if(failWrite)throw new Error('write_failed');return {success:true};}
 };}}}};
}
function req(path,method='POST',body={},headers={}){
 return new Request(origin+path,{method,headers:{origin,'content-type':'application/json',...headers},body:method==='GET'?undefined:JSON.stringify(body)});
}
function withFetch(fn){
 const old=globalThis.fetch;globalThis.fetch=fn;
 return ()=>{globalThis.fetch=old};
}

test('redeems a game-bound ticket into an HttpOnly cookie without exposing the token',async()=>{
 const db=makeDb();const restore=withFetch(async(url,init)=>{
  assert.equal(url,env.SHARIKA_API_ORIGIN+'/internal/v1/hosted-games/redeem');
  assert.equal(init.headers.authorization,'Bearer '+env.HOSTED_GAME_REDEEM_SECRET);
  assert.deepEqual(JSON.parse(init.body),{launch_ticket:ticket,game_slug:'star-monkey-3'});
  return Response.json(valid,{status:201});
 });
 try{
  const response=await redeemSharikaAppSession({request:req('/api/sharika/session/redeem','POST',{launch_ticket:ticket,game_slug:'star-monkey-3'}),env:{...env,DB:db}});
  const body=await response.json();
  assert.equal(response.status,201);assert.equal(body.ok,true);assert.equal(body.game_slug,'star-monkey-3');
  assert.equal('game_session' in body,false);
  const cookie=response.headers.get('set-cookie');
  assert.match(cookie,/__Host-sharika_game_session=/);assert.match(cookie,/HttpOnly/);assert.match(cookie,/Secure/);assert.match(cookie,/SameSite=None/);
  assert.equal(db.calls.filter(x=>x.kind==='run').length,1);
  assert.equal(db.calls[0].args[2],'star-monkey-3');assert.equal(db.calls[0].args[3],'uid-42');
 }finally{restore()}
});

test('uses the private Sharika API service binding for ticket redemption',async()=>{
 const db=makeDb();let serviceCalled=false;
 const service={async fetch(request){
  serviceCalled=true;
  assert.equal(new URL(request.url).pathname,'/internal/v1/hosted-games/redeem');
  assert.equal(request.headers.get('authorization'),'Bearer '+env.HOSTED_GAME_REDEEM_SECRET);
  assert.deepEqual(await request.json(),{launch_ticket:ticket,game_slug:'star-monkey-3'});
  return Response.json(valid,{status:201});
 }};
 const restore=withFetch(async()=>{throw new Error('public fetch fallback must not be used')});
 try{
  const response=await redeemSharikaAppSession({
   request:req('/api/sharika/session/redeem','POST',{launch_ticket:ticket,game_slug:'star-monkey-3'}),
   env:{...env,DB:db,SHARIKA_API:service}
  });
  assert.equal(response.status,201);
  assert.equal(serviceCalled,true);
 }finally{restore()}
});

test('distinguishes a service-secret failure from an invalid launch ticket',async()=>{
 const restore=withFetch(async()=>Response.json({error:'service_unauthorized'},{status:401}));
 try{
  const response=await redeemSharikaAppSession({
   request:req('/api/sharika/session/redeem','POST',{launch_ticket:ticket,game_slug:'star-monkey-3'}),
   env:{...env,DB:makeDb()}
  });
  assert.equal(response.status,502);
  assert.deepEqual(await response.json(),{error:'sharika_service_auth_failed'});
 }finally{restore()}
});

test('rejects a foreign origin before contacting Sharika',async()=>{
 let called=false;const restore=withFetch(async()=>{called=true;return Response.json(valid,{status:201})});
 try{
  const response=await redeemSharikaAppSession({request:new Request('https://games.sharika.app/api/sharika/session/redeem',{method:'POST',headers:{origin:'https://evil.example','content-type':'application/json'},body:JSON.stringify({launch_ticket:ticket,game_slug:'star-monkey-3'})}),env:{...env,DB:makeDb()}});
  assert.equal(response.status,403);assert.equal(called,false);
 }finally{restore()}
});

test('rejects a redemption response bound to another game',async()=>{
 const restore=withFetch(async()=>Response.json({...valid,game_slug:'star-ludo-1'},{status:201}));
 try{
  const response=await redeemSharikaAppSession({request:req('/api/sharika/session/redeem','POST',{launch_ticket:ticket,game_slug:'star-monkey-3'}),env:{...env,DB:makeDb()}});
  assert.equal(response.status,502);
 }finally{restore()}
});

test('stores no raw session token when the Worker session DB write fails',async()=>{
 const restore=withFetch(async()=>Response.json(valid,{status:201}));
 try{
  const response=await redeemSharikaAppSession({request:req('/api/sharika/session/redeem','POST',{launch_ticket:ticket,game_slug:'star-monkey-3'}),env:{...env,DB:makeDb({failWrite:true})}});
  assert.equal(response.status,503);assert.equal(response.headers.get('set-cookie'),null);
 }finally{restore()}
});

test('validates the HttpOnly cookie against the Sharika API and stored context',async()=>{
 const db=makeDb({row:{id:'session-1',game_slug:'star-monkey-3',auth_uid:'uid-42',room_id:'room-7',table_id:'main',game_mode:'room',expires_at:Math.floor(Date.now()/1000)+900}});
 const restore=withFetch(async(url,init)=>{
  assert.equal(url,env.SHARIKA_API_ORIGIN+'/internal/v1/hosted-games/session/validate');
  assert.equal(JSON.parse(init.body).game_session,token);
  return Response.json({valid:true,game_slug:'star-monkey-3',auth_uid:'uid-42',room_id:'room-7',table_id:'main',game_mode:'room',display_name:'Test User',public_no:12345678,coins:7500,expires_in_seconds:850});
 });
 try{
  const request=req('/api/sharika/session/status','GET',{}, {cookie:'__Host-sharika_game_session='+token});
  const result=await resolveSharikaAppSession({request,env:{...env,DB:db}});
  assert.equal(result.ok,true);assert.equal(result.session.authUid,'uid-42');
  const status=await handleSharikaAppSessionStatus({request,env:{...env,DB:db}});
  assert.equal(status.status,200);
  const publicStatus=await status.json();
  assert.equal(publicStatus.coins,undefined);
  assert.equal(JSON.stringify(publicStatus).includes(token),false);
  assert.equal(JSON.stringify(publicStatus).includes('gameSessionToken'),false);
 }finally{restore()}
});

test('revokes and clears the HttpOnly cookie',async()=>{
 const db=makeDb();const request=req('/api/sharika/session/revoke','POST',{}, {cookie:'__Host-sharika_game_session='+token});
 const response=await handleSharikaAppSessionRevoke({request,env:{DB:db}});
 assert.equal(response.status,200);assert.match(response.headers.get('set-cookie'),/Max-Age=0/);assert.match(response.headers.get('set-cookie'),/SameSite=None/);
 assert.equal(db.calls[0].kind,'run');
});


test('allows a same-origin status GET without an Origin header',async()=>{
 const db=makeDb({row:{id:'session-1',game_slug:'star-monkey-3',auth_uid:'uid-42',room_id:'room-7',table_id:'main',game_mode:'room',expires_at:Math.floor(Date.now()/1000)+900}});
 const restore=withFetch(async()=>Response.json({valid:true,game_slug:'star-monkey-3',auth_uid:'uid-42',room_id:'room-7',table_id:'main',game_mode:'room',display_name:'Test User',public_no:12345678,coins:7500,expires_in_seconds:850}));
 try{
  const request=new Request(origin+'/api/sharika/session/status',{method:'GET',headers:{cookie:'__Host-sharika_game_session='+token}});
  const response=await handleSharikaAppSessionStatus({request,env:{...env,DB:db}});
  assert.equal(response.status,200);
 }finally{restore()}
});


test('recognizes all recovered engine API families for mandatory Sharika session enforcement',()=>{
 for(const path of ['/api/matches','/api/matches/abc','/api/room-round/state','/api/new-games/bootstrap',
  '/v1/games/slot777/spin','/v1/games/slot777pro/spin','/v1/crash/bets','/v1/games/super77/state'])
  assert.equal(isRecoveredGameEngineApi(path),true,path);
 for(const path of ['/api/catalog','/api/sharika/session/status','/health','/games/star-monkey-3/index.html'])
  assert.equal(isRecoveredGameEngineApi(path),false,path);
});


test('rejects cross-site or originless state-changing requests to game engine APIs',()=>{
 const sameOriginPost=new Request(origin+'/api/room-round/bets',{method:'POST',headers:{origin,'sec-fetch-site':'same-origin'}});
 const crossSitePost=new Request(origin+'/api/room-round/bets',{method:'POST',headers:{origin:'https://evil.example','sec-fetch-site':'cross-site'}});
 const originlessPost=new Request(origin+'/api/room-round/bets',{method:'POST',headers:{'sec-fetch-site':'same-origin'}});
 const crossSiteGet=new Request(origin+'/api/room-round/state',{method:'GET',headers:{origin:'https://evil.example','sec-fetch-site':'cross-site'}});
 const sameOriginGet=new Request(origin+'/api/room-round/state',{method:'GET',headers:{'sec-fetch-site':'same-origin'}});
 assert.equal(isTrustedGameEngineRequest(sameOriginPost),true);
 assert.equal(isTrustedGameEngineRequest(crossSitePost),false);
 assert.equal(isTrustedGameEngineRequest(originlessPost),false);
 assert.equal(isTrustedGameEngineRequest(crossSiteGet),false);
 assert.equal(isTrustedGameEngineRequest(sameOriginGet),true);
});
