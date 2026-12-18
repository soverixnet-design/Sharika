import test from 'node:test';
import assert from 'node:assert/strict';
import {handleSharikaSlot} from './sharika-slot-api.mjs';

function dbMock(){
 const calls=[];
 return {calls,prepare(sql){return {sql,args:[],bind(...args){this.args=args;return this;},
  async all(){calls.push({kind:'all',sql,args:this.args});return {results:[]};},
  async first(){calls.push({kind:'first',sql,args:this.args});return null;}
 };}};
}

test('slot game bootstrap returns a Sharika cookie-session ticket before slot state loads',async()=>{
 const DB=dbMock();
 const session={gameSlug:'star-box',gameMode:'center',authUid:'firebase:box-user',roomId:'center',tableId:'main',gameSessionToken:'B'.repeat(43),displayName:'Box Player',coins:765432};
 const response=await handleSharikaSlot({
  request:new Request('https://games.sharika.app/api/new-games/bootstrap',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({launch_code:'sharika-cookie-session',game_id:'star-box',gameId:'star-box',roomId:'center',tableId:'main'})}),
  env:{DB},session
 });
 assert.equal(response.status,201);
 const body=await response.json();
 assert.equal(body.session.session_token,'S'.repeat(43));
 assert.equal(body.ticket.ticket,'S'.repeat(43));
 assert.equal(body.session.balance,765432);
 assert.equal(body.state.balance,765432);
});

test('slot bootstrap rejects a mismatched game slug',async()=>{
 const response=await handleSharikaSlot({
  request:new Request('https://games.sharika.app/api/new-games/bootstrap',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({game_id:'star-777'})}),
  env:{DB:dbMock()},
  session:{gameSlug:'star-box',gameMode:'center',authUid:'firebase:box-user',roomId:'center',tableId:'main',gameSessionToken:'B'.repeat(43),coins:765432}
 });
 assert.equal(response.status,401);
 assert.equal((await response.json()).code,'game_session_context_mismatch');
});

test('slot state uses the current Sharika session balance, not an old slot receipt',async()=>{
 const DB=dbMock();
 const response=await handleSharikaSlot({
  request:new Request('https://games.sharika.app/v1/games/slot777/state',{method:'GET'}),
  env:{DB},
  session:{gameSlug:'star-777',gameMode:'room',authUid:'firebase:user-1',roomId:'room12345',tableId:'main',gameSessionToken:'T'.repeat(43),coins:4321}
 });
 assert.equal(response.status,200);
 const body=await response.json();
 assert.equal(body.balance,4321);
 assert.equal(DB.calls.some(x=>/credit_receipt_coins|debit_receipt_coins/.test(x.sql)),false);
});

test('slot state remains bound to the authenticated slot game slug',async()=>{
 const response=await handleSharikaSlot({
  request:new Request('https://games.sharika.app/v1/games/slot777/state',{method:'GET'}),
  env:{DB:dbMock()},
  session:{gameSlug:'star-777-pro',gameMode:'room',authUid:'firebase:user-1',roomId:'room12345',tableId:'main',gameSessionToken:'T'.repeat(43),coins:4321}
 });
 assert.equal(response.status,401);
});


test('Star 777 legacy engine session id sg is accepted for the authenticated Star 777 cookie only',async()=>{
 const session={gameSlug:'star-777',gameMode:'room',authUid:'firebase:star-777',roomId:'room77777',tableId:'main',gameSessionToken:'S'.repeat(43),displayName:'Star 777 Player',coins:67890};
 const response=await handleSharikaSlot({
  request:new Request('https://games.sharika.app/v1/sessions',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({game_id:'sg',launch_code:'S'.repeat(43)})}),
  env:{DB:dbMock()},session
 });
 assert.equal(response.status,200);
 const body=await response.json();
 assert.equal(body.player.id,session.authUid);
 assert.equal(body.balance,session.coins);
 assert.equal(body.currency,'COIN');
});

test('shared sg engine alias is accepted only through each matching authenticated slot cookie',async()=>{
 const session={gameSlug:'star-777-pro',gameMode:'center',authUid:'firebase:slot-pro',roomId:'center',tableId:'main',gameSessionToken:'P'.repeat(43),coins:98765};
 const response=await handleSharikaSlot({
  request:new Request('https://games.sharika.app/v1/sessions',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({game_id:'sg',launch_code:'S'.repeat(43)})}),
  env:{DB:dbMock()},session
 });
 assert.equal(response.status,200);
 const body=await response.json();
 assert.equal(body.player.id,session.authUid);
 assert.equal(body.balance,session.coins);
});

test('Star Box center session exposes current Sharika balance and approved chip sizes',async()=>{
 const DB=dbMock();
 const response=await handleSharikaSlot({
  request:new Request('https://games.sharika.app/v1/games/starbox/state',{method:'GET'}),
  env:{DB},
  session:{gameSlug:'star-box',gameMode:'center',authUid:'firebase:star-box-user',
   roomId:'center',tableId:'main',gameSessionToken:'B'.repeat(43),coins:765432}
 });
 assert.equal(response.status,200);
 const body=await response.json();
 assert.equal(body.balance,765432);
 assert.deepEqual(body.bets,[50,500,5000,50000]);
});

test('Star Box rejects an invalid chest before creating any wallet intent',async()=>{
 const DB=dbMock();
 const response=await handleSharikaSlot({
  request:new Request('https://games.sharika.app/v1/games/starbox/spin',{
   method:'POST',headers:{'content-type':'application/json','Idempotency-Key':'starbox-invalid-001'},
   body:JSON.stringify({amount:500,pick:8})
  }),
  env:{DB},
  session:{gameSlug:'star-box',gameMode:'center',authUid:'firebase:star-box-user',
   roomId:'center',tableId:'main',gameSessionToken:'B'.repeat(43),coins:765432}
 });
 assert.equal(response.status,422);
 assert.equal((await response.json()).code,'star_box_invalid_chest');
 assert.equal(DB.calls.length,0);
});

test('Star Box enforces its minimum stake before any wallet ledger read or write',async()=>{
 const DB=dbMock();
 const response=await handleSharikaSlot({
  request:new Request('https://games.sharika.app/v1/games/starbox/spin',{
   method:'POST',headers:{'content-type':'application/json','Idempotency-Key':'starbox-small-001'},
   body:JSON.stringify({amount:49,pick:0})
  }),
  env:{DB},
  session:{gameSlug:'star-box',gameMode:'center',authUid:'firebase:star-box-user',
   roomId:'center',tableId:'main',gameSessionToken:'B'.repeat(43),coins:765432}
 });
 assert.equal(response.status,422);
 assert.equal((await response.json()).code,'star_box_stake_limit');
 assert.equal(DB.calls.length,0);
});

test('Star Box pending debit recovery route is scoped to the current authenticated game session',async()=>{
 const DB=dbMock();
 const response=await handleSharikaSlot({
  request:new Request('https://games.sharika.app/v1/games/starbox/recover',{
   method:'POST',headers:{'content-type':'application/json'},
   body:JSON.stringify({round_id:'unknown-round-001'})
  }),
  env:{DB},
  session:{gameSlug:'star-box',gameMode:'center',authUid:'firebase:star-box-user',
   roomId:'center',tableId:'main',gameSessionToken:'B'.repeat(43),coins:765432}
 });
 assert.equal(response.status,404);
 assert.equal((await response.json()).code,'not_found');
});

test('Star Box recovery never auto-retries a manual-review debit row',async()=>{
 const row={round_id:'round-manual-001',game_slug:'star-box',auth_uid:'firebase:star-box-user',
  room_id:'center',table_id:'main',bet:500,win:0,odds:0,
  detail_json:JSON.stringify({selectedChest:2,prizeIndex:0,multiplier:0}),status:'manual_review',
  debit_receipt_coins:null,created_at:'2026-12-18 00:00:00'};
 let writes=0;
 const DB={prepare(){return {bind(){return this;},async first(){return row;},async run(){writes++;return {success:true};}}}};
 const response=await handleSharikaSlot({
  request:new Request('https://games.sharika.app/v1/games/starbox/recover',{
   method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({round_id:row.round_id})
  }),
  env:{DB},
  session:{gameSlug:'star-box',gameMode:'center',authUid:'firebase:star-box-user',
   roomId:'center',tableId:'main',gameSessionToken:'B'.repeat(43),coins:765432}
 });
 assert.equal(response.status,200);
 assert.equal((await response.json()).roundId,row.round_id);
 assert.equal(writes,0);
});
