import test from 'node:test';
import assert from 'node:assert/strict';
import {authorizeSharikaAppGameRequest} from './sharika-app-game-gateway.mjs';

const session='s'.repeat(43);
const env={SHARIKA_API_ORIGIN:'https://sharika-api-staging.soverixnet.workers.dev',HOSTED_GAME_REDEEM_SECRET:'k'.repeat(48)};
const originalFetch=globalThis.fetch;

test('rejects requests without an opaque Sharika game session',async()=>{
 const request=new Request('https://games.sharika.app/api/room-round/state');
 const result=await authorizeSharikaAppGameRequest({request,env,gameSlug:'star-monkey-3'});
 assert.equal(result.ok,false);assert.equal(result.status,401);
});

test('rejects unknown slug and unsupported route before validation',async()=>{
 let calls=0;globalThis.fetch=async()=>{calls++;throw new Error('should not call');};
 const request=new Request('https://games.sharika.app/api/room-round/state',{headers:{authorization:'Bearer '+session}});
 const result=await authorizeSharikaAppGameRequest({request,env,gameSlug:'star-box'});
 assert.equal(result.ok,false);assert.equal(result.status,404);assert.equal(calls,0);
});

test('rejects route-family mismatch before validation',async()=>{
 let calls=0;globalThis.fetch=async()=>{calls++;throw new Error('should not call');};
 const request=new Request('https://games.sharika.app/v1/games/slot777/spin',{headers:{authorization:'Bearer '+session}});
 const result=await authorizeSharikaAppGameRequest({request,env,gameSlug:'star-monkey-3'});
 assert.equal(result.ok,false);assert.equal(result.status,404);assert.equal(calls,0);
});

test('returns only bound Sharika identity after server validation',async()=>{
 globalThis.fetch=async(url,init)=>{
  assert.equal(url,env.SHARIKA_API_ORIGIN+'/internal/v1/hosted-games/session/validate');
  assert.equal(init.headers.authorization,'Bearer '+env.HOSTED_GAME_REDEEM_SECRET);
  return new Response(JSON.stringify({valid:true,game_slug:'star-monkey-3',auth_uid:'uid-1',room_id:'room-9',table_id:'main',game_mode:'room',expires_in_seconds:600}),{status:200});
 };
 const request=new Request('https://games.sharika.app/api/room-round/state',{headers:{authorization:'Bearer '+session}});
 const result=await authorizeSharikaAppGameRequest({request,env,gameSlug:'star-monkey-3'});
 assert.equal(result.ok,true);assert.equal(result.family,'room-round');
 assert.deepEqual(result.identity,{authUid:'uid-1',roomId:'room-9',tableId:'main',gameSlug:'star-monkey-3',gameMode:'room'});
 assert.equal('balance' in result.identity,false);
});


const roomRoundSlugs=[
 ...['royal','orbit','monkey','football','racing','forest'].flatMap(group=>[1,2,3].map(n=>'star-'+group+'-'+n)),
 'star-food','star-fruit','star-lion','lantern','star-tp','star-tpjp'
];

test('classifies all 24 recovered room-round titles and binds every one to the same-origin Sharika session',async()=>{
 for(const gameSlug of roomRoundSlugs){
  let calls=0;
  globalThis.fetch=async(url,init)=>{
   calls++;
   assert.equal(url,env.SHARIKA_API_ORIGIN+'/internal/v1/hosted-games/session/validate');
   assert.equal(init.method,'POST');
   const body=JSON.parse(init.body);
   assert.equal(body.game_session,session);
   return new Response(JSON.stringify({valid:true,game_slug:gameSlug,auth_uid:'uid-1',room_id:'room-9',table_id:'main',game_mode:'room',expires_in_seconds:600}),{status:200});
  };
  const request=new Request('https://games.sharika.app/api/room-round/state',{headers:{authorization:'Bearer '+session}});
  const result=await authorizeSharikaAppGameRequest({request,env,gameSlug});
  assert.equal(result.ok,true,gameSlug);
  assert.equal(result.family,'room-round',gameSlug);
  assert.equal(result.identity.gameSlug,gameSlug);
  assert.equal(result.identity.authUid,'uid-1');
  assert.equal(calls,1,gameSlug);
 }
 assert.equal(roomRoundSlugs.length,24);
 assert.equal(new Set(roomRoundSlugs).size,24);
});

test('Star 77 gateway allows its compatibility routes only for a bound Star 77 session',async()=>{
 for(const path of ['/v1/sessions','/v1/games/super77/bootstrap','/v1/games/super77/state',
  '/v1/games/super77/bets','/v1/games/super77/bets/batch','/v1/games/super77/history',
  '/v1/games/super77/records','/v1/games/super77/rounds/42','/v1/games/super77/settings',
  '/v1/games/super77/leaderboard/daily','/v1/games/super77/stream-tickets','/v1/games/super77/stream']){
  globalThis.fetch=async()=>new Response(JSON.stringify({valid:true,game_slug:'star-77',auth_uid:'uid-1',room_id:'room-9',table_id:'main',game_mode:'room',expires_in_seconds:600}),{status:200});
  const request=new Request('https://games.sharika.app'+path,{method:path==='/v1/sessions'?'POST':'GET',headers:{authorization:'Bearer '+session,origin:'https://games.sharika.app','sec-fetch-site':'same-origin'}});
  const result=await authorizeSharikaAppGameRequest({request,env,gameSlug:'star-77'});
  assert.equal(result.ok,true,path);
 }
});
test('room-round gateway rejects unsupported paths and methods without contacting Sharika',async()=>{
 let calls=0;globalThis.fetch=async()=>{calls++;throw new Error('must not validate');};
 const badPath=new Request('https://games.sharika.app/api/room-round/admin',{headers:{authorization:'Bearer '+session}});
 const badPathResult=await authorizeSharikaAppGameRequest({request:badPath,env,gameSlug:'star-monkey-3'});
 assert.equal(badPathResult.status,404);
 const badMethod=new Request('https://games.sharika.app/api/room-round/state',{method:'DELETE',headers:{authorization:'Bearer '+session}});
 const badMethodResult=await authorizeSharikaAppGameRequest({request:badMethod,env,gameSlug:'star-monkey-3'});
 assert.equal(badMethodResult.status,405);
 assert.equal(calls,0);
});


const allRecoveredSlugs=[
 ...roomRoundSlugs,
 ...['domino','jackaroo','ludo'].flatMap(group=>[1,2,3].map(n=>'star-'+group+'-'+n)),
 'star-777','star-777-pro','star-rocket','star-77'
];
const routeBySlug=slug=>{
 if(/^star-(domino|jackaroo|ludo)-[123]$/.test(slug))return '/api/matches';
 if(slug==='star-777')return '/v1/games/slot777/bootstrap';
 if(slug==='star-777-pro')return '/v1/games/slot777pro/bootstrap';
 if(slug==='star-rocket')return '/v1/games/crash/bootstrap';
 if(slug==='star-77')return '/v1/games/super77/state';
 return '/api/room-round/state';
};

test('all 37 recovered game slugs map to exactly one supported Sharika session-gated engine family',async()=>{
 assert.equal(allRecoveredSlugs.length,37);
 assert.equal(new Set(allRecoveredSlugs).size,37);
 for(const gameSlug of allRecoveredSlugs){
  const request=new Request('https://games.sharika.app'+routeBySlug(gameSlug),{headers:{authorization:'Bearer '+session}});
  globalThis.fetch=async(url,init)=>{
   assert.equal(url,env.SHARIKA_API_ORIGIN+'/internal/v1/hosted-games/session/validate');
   assert.equal(init.method,'POST');
   assert.deepEqual(JSON.parse(init.body),{game_session:session});
   return new Response(JSON.stringify({valid:true,game_slug:gameSlug,auth_uid:'uid-1',room_id:'room-9',table_id:'main',game_mode:'room',expires_in_seconds:600}),{status:200});
  };
  const result=await authorizeSharikaAppGameRequest({request,env,gameSlug});
  assert.equal(result.ok,true,gameSlug);
  assert.equal(result.identity.gameSlug,gameSlug);
  assert.equal(result.identity.authUid,'uid-1');
 }
});

test.after(()=>{globalThis.fetch=originalFetch;});
