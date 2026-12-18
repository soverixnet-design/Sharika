import test from 'node:test';
import assert from 'node:assert/strict';
import {handleSharikaRoomRound,roomRoundCurrentBalance,roomRoundJackpotAmount} from './sharika-room-round-api.mjs';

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

test('room-round uses the current Sharika balance after another game changed the wallet',()=>{
 assert.equal(roomRoundCurrentBalance({...session,coins:875},{receipt_coins:1200,status:'settled'}),875);
});
test('room-round uses the exact fresh receipt immediately after a payout',()=>{
 assert.equal(roomRoundCurrentBalance({...session,coins:900},{receipt_coins:1200,status:'settled',_freshReceipt:true}),1200);
});
test('room-round uses a newly completed debit receipt instead of the pre-request session snapshot',()=>{
 assert.equal(roomRoundCurrentBalance({...session,coins:100000},null,40000),40000);
});
test('room-round accepts a fresh zero balance receipt after a full debit',()=>{
 assert.equal(roomRoundCurrentBalance({...session,coins:100000},null,0),0);
});
test('room-round does not replace a fresh balance with a historical zero-payout record',()=>{
 assert.equal(roomRoundCurrentBalance({...session,coins:750},{receipt_coins:null,status:'settled'}),750);
});

test('room-round does not treat a replayed historical wallet receipt as fresh',()=>{
 assert.equal(roomRoundCurrentBalance({...session,coins:640},{receipt_coins:1200,status:'settled',_freshReceipt:false}),640);
});

test('only a completed TPJP claim is exposed as jackpot winnings',()=>{
 assert.equal(roomRoundJackpotAmount({status:'paid',share:250}),250);
 assert.equal(roomRoundJackpotAmount({status:'credit_pending',share:250}),0);
 assert.equal(roomRoundJackpotAmount({status:'pending',share:250}),0);
 assert.equal(roomRoundJackpotAmount({status:'paid',share:0}),0);
 assert.equal(roomRoundJackpotAmount({status:'paid',share:'250'}),250);
});

test('room-round bootstrap exposes the authenticated Sharika public profile',async()=>{
 const response=await handleSharikaRoomRound({
  request:new Request('https://games.sharika.app/api/new-games/bootstrap',{
   method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({withState:false})
  }),
  env:{DB:{}},session:{...session,publicNo:10000001}
 });
 assert.equal(response.status,201);
 const body=await response.json();
 assert.equal(body.session.player.id,'uid-1');
 assert.equal(body.session.player.public_id,'10000001');
 assert.equal(body.session.profile.publicId,'10000001');
 assert.equal(body.session.profile.displayName,'Player');
});
