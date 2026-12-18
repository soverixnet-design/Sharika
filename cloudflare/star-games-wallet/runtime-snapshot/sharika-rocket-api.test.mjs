import test from 'node:test';
import assert from 'node:assert/strict';
import {handleSharikaRocket,encodeRocketSseFrame} from './sharika-rocket-api.mjs';

const session={gameSlug:'star-rocket',authUid:'uid-rocket',roomId:'room-rocket',tableId:'main',gameMode:'room',displayName:'Rocket Player',publicNo:123,coins:9000,gameSessionToken:'R'.repeat(43)};
const db={prepare(){throw new Error('database should not be touched in this test')}};

test('Rocket shared-engine bootstrap returns the authenticated Sharika host ticket',async()=>{
 const response=await handleSharikaRocket({request:new Request('https://games.sharika.app/api/new-games/bootstrap',{
  method:'POST',headers:{'content-type':'application/json'},
  body:JSON.stringify({game_id:'star-rocket',gameId:'star-rocket',launch_code:'sharika-cookie-session'})
 }),env:{DB:db},session});
 assert.equal(response.status,201);
 const body=await response.json();
 assert.equal(body.session.session_token,'sharika-cookie-session');
 assert.equal(body.ticket.ticket,'sharika-cookie-session');
 assert.equal(body.session.player.id,session.authUid);
 assert.equal(body.session.balance,session.coins);
 assert.equal(body.session.currency,'SHARIKA_COINS');
});

test('Rocket shared-engine session-ticket rejects another game slug',async()=>{
 const response=await handleSharikaRocket({request:new Request('https://games.sharika.app/api/new-games/session-ticket',{
  method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({gameId:'star-box'})
 }),env:{DB:db},session});
 assert.equal(response.status,401);
 assert.equal((await response.json()).code,'game_session_context_mismatch');
});

test('Rocket adapter rejects another game session before reading game state',async()=>{
 const response=await handleSharikaRocket({request:new Request('https://games.sharika.app/v1/games/crash/state'),env:{DB:db},session:{...session,gameSlug:'star-monkey-1'}});
 assert.equal(response.status,401);
 assert.equal((await response.json()).error,'sharika_rocket_session_invalid');
});

test('Rocket adapter fails closed when the recovered game database is missing',async()=>{
 const response=await handleSharikaRocket({request:new Request('https://games.sharika.app/v1/games/crash/state'),env:{},session});
 assert.equal(response.status,503);
 assert.equal((await response.json()).error,'rocket_store_unavailable');
});

test('legacy launch-code compatibility returns only a non-secret cookie marker',async()=>{
 const response=await handleSharikaRocket({request:new Request('https://games.sharika.app/v1/dev/launch-codes',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({game_id:'star-rocket'})}),env:{DB:db},session});
 assert.equal(response.status,201);
 const body=await response.json();
 assert.equal(body.launch_code,'sharika-cookie-session');
});
test('legacy session exchange returns the authenticated Sharika identity and never demo VCOIN',async()=>{
 const response=await handleSharikaRocket({request:new Request('https://games.sharika.app/v1/sessions',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({game_id:'sg',launch_code:'sharika-cookie-session'})}),env:{DB:db},session});
 assert.equal(response.status,200);
 const body=await response.json();
 assert.equal(body.player.id,session.authUid);
 assert.equal(body.balance,session.coins);
 assert.equal(body.currency,'SHARIKA_COINS');
 assert.equal(body.development,false);
});

test('unknown Rocket API routes do not fall through to demo handlers',async()=>{
 const response=await handleSharikaRocket({request:new Request('https://games.sharika.app/v1/games/crash/unknown'),env:{DB:db},session});
 assert.equal(response.status,404);
 assert.equal((await response.json()).code,'rocket_route_not_found');
});

test('legacy GET launch-code session exchange is not implemented by Sharika Rocket adapter',async()=>{
 const response=await handleSharikaRocket({request:new Request('https://games.sharika.app/v1/games/crash/bootstrap'),env:{DB:db},session});
 assert.equal(response.status,404);
});


test('Rocket accepts the authenticated Games Center session and keeps the Sharika wallet identity',async()=>{
 const centerSession={...session,roomId:'center',gameMode:'center'};
 const response=await handleSharikaRocket({
  request:new Request('https://games.sharika.app/v1/sessions',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({game_id:'sg',launch_code:'sharika-cookie-session'})}),
  env:{DB:db},session:centerSession
 });
 assert.equal(response.status,200);
 const body=await response.json();
 assert.equal(body.player.id,centerSession.authUid);
 assert.equal(body.balance,centerSession.coins);
 assert.equal(body.currency,'SHARIKA_COINS');
 assert.equal(body.development,false);
});

test('Rocket stream emits standards-compliant SSE frames with real line breaks',()=>{
 const frame=encodeRocketSseFrame(7,'state',{round_id:'rocket-test',phase:'bet'});
 assert.equal(frame,'id: 7\\nevent: state\\ndata: {"round_id":"rocket-test","phase":"bet"}\\n\\n');
 assert.ok(!frame.includes('\\\\n'),'SSE payload must not contain literal backslash-n separators');
});
