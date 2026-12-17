import test from 'node:test';
import assert from 'node:assert/strict';
import {handleSharikaRoomRound} from './sharika-room-round-api.mjs';

const session={gameSlug:'star-monkey-1',authUid:'uid-1',roomId:'room-1',tableId:'main',gameMode:'room',displayName:'Player',coins:1000,gameSessionToken:'A'.repeat(43)};
test('fails closed for a game outside the room-round family',async()=>{
 const response=await handleSharikaRoomRound({request:new Request('https://games.sharika.app/api/room-round/state'),env:{DB:{}},session:{...session,gameSlug:'star-777'}});
 assert.equal(response.status,401);
});
test('fails closed when the recovered-game D1 binding is absent',async()=>{
 const response=await handleSharikaRoomRound({request:new Request('https://games.sharika.app/api/room-round/state'),env:{},session});
 assert.equal(response.status,503);
});
test('rejects unsupported routes and methods without touching a wallet',async()=>{
 const response=await handleSharikaRoomRound({request:new Request('https://games.sharika.app/api/room-round/bets',{method:'GET'}),env:{DB:{}},session});
 assert.equal(response.status,404);
});
test('rejects unknown body fields and malformed bet commands',async()=>{
 const response=await handleSharikaRoomRound({request:new Request('https://games.sharika.app/api/room-round/bets',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({command_id:'command-123',round_id:'0',bets:[],extra:true})}),env:{DB:{}},session});
 assert.equal(response.status,400);
});
