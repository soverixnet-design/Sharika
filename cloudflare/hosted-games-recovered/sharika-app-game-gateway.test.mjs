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

test.after(()=>{globalThis.fetch=originalFetch;});
