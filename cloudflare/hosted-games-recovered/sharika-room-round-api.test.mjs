import test from 'node:test';
import assert from 'node:assert/strict';
import {handleSharikaRoomRound,completePendingDebit,roomRoundCurrentBalance,roomRoundJackpotAmount,roomRoundHistoryWindow,roomRoundHistoryRow} from './sharika-room-round-api.mjs';
import {ROOM_ROUND_GAME_SLUGS,roomRoundConfig} from './sharika-room-round.mjs';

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
 const response=await handleSharikaRoomRound({request:new Request('https://games.sharika.app/api/room-round/bets',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({command_id:'command-123',round_id:'0',bets:[],extra:true})}),env:{DB:{prepare(){throw new Error('unexpected_d1_access')}}},session:{...session,gameSlug:'star-food'}});
 assert.equal(response.status,400);
});

test('room-round uses the current Sharika balance after another game changed the wallet',()=>{
 assert.equal(roomRoundCurrentBalance({...session,coins:875},{receipt_coins:1200,status:'settled'}),875);
});
test('room-round uses the exact fresh receipt immediately after a payout',()=>{
 assert.equal(roomRoundCurrentBalance({...session,coins:900},{receipt_coins:1200,status:'settled',_freshReceipt:true}),1200);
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

test('Last 20 history excludes the currently betting round and returns 20 completed rounds',()=>{
 const cfg=roomRoundHistoryWindow('star-forest-2',10_000_000_000);
 assert.equal(cfg.phase,'bet');
 assert.equal(cfg.endRound,cfg.currentRound-1);
 assert.equal(cfg.startRound,cfg.endRound-19);
 assert.equal(cfg.count,20);
});
test('Last 20 history includes the current round once its result is revealed',()=>{
 const duration=30_000,roundNo=500,now=roundNo*duration+21_000;
 const cfg=roomRoundHistoryWindow('star-forest-2',now);
 assert.equal(cfg.phase,'reveal');
 assert.equal(cfg.endRound,roundNo-1);
 assert.equal(cfg.startRound,roundNo-20);
 assert.equal(cfg.count,20);
});
test('Last 20 history also excludes the active round during settlement',()=>{
 const now=500*30_000+28_000;
 const cfg=roomRoundHistoryWindow('star-forest-2',now);
 assert.equal(cfg.phase,'settle');
 assert.equal(cfg.endRound,499);
});
test('Last 20 history never includes a future round near the start of the epoch',()=>{
 const cfg=roomRoundHistoryWindow('star-forest-2',1_000);
 assert.equal(cfg.endRound,-1);
 assert.equal(cfg.count,0);
});

test('all six hosted room-round wallet games are explicitly registered',()=>{
 const expected=['star-food','lantern','star-fruit','star-tp','star-tpjp','star-lion'];
 assert.deepEqual([...ROOM_ROUND_GAME_SLUGS].filter(x=>expected.includes(x)).sort(),expected.sort());
 for(const slug of expected)assert.ok(roomRoundConfig(slug).slots>0,slug);
});

test('duplicate room-round bet replays the original completed debit receipt',async()=>{
 const intent={id:'a'.repeat(64),game_slug:'star-food',auth_uid:'uid-1',room_id:'center',table_id:'main',
  action:'debit',amount:100,request_id:'bet:stable-request-id',round_id:'12345',status:'complete',
  receipt_coins:900,receipt_duplicate:0};
 const db={prepare(sql){assert.match(sql,/SELECT \* FROM hosted_game_wallet_intents WHERE id=\?/);return {bind(id){assert.equal(id,intent.id);return {first:async()=>intent}}}}};
 const result=await completePendingDebit({db,env:{},session:{...session,gameSlug:'star-food',roomId:'center'},command:{...intent,id:intent.id,status:'debited',debit_intent_id:intent.id}});
 assert.equal(result.status,'complete');
 assert.equal(result.coins,900);
 assert.equal(result.replayed,true);
});

test('Last 20 rows expose flattened main/lit fields as well as the nested result for Food, Fruit, Lion and Light',()=>{
 for(const slug of ['star-food','star-fruit','star-lion','lantern']){
  const row=roomRoundHistoryRow(slug,{round_no:123,result_index:2,result_extra_json:JSON.stringify({event:'salad'})});
  assert.equal(row.roundId,'123');
  assert.equal(row.main,2,slug);
  assert.ok(Array.isArray(row.lit)&&row.lit.length>0,slug);
  assert.equal(row.result.main,2,slug);
 }
});
test('TP and TPJP Last 20 rows expose main and poker metadata at the top level and nested result',()=>{
 const pokers=[[{rank:1,suit:0},{rank:2,suit:0},{rank:3,suit:0}],[{rank:4,suit:1},{rank:5,suit:1},{rank:6,suit:1}],[{rank:7,suit:2},{rank:8,suit:2},{rank:9,suit:2}]];
 const tp=roomRoundHistoryRow('star-tp',{round_no:124,result_index:1,result_extra_json:JSON.stringify({pokers,hand:4})});
 assert.equal(tp.main,1);
 assert.equal(tp.extra.hand,4);
 assert.deepEqual(tp.extra.pokers,pokers);
 assert.equal(tp.result.main,1);
 assert.equal(tp.result.extra.hand,4);
 const tpjp=roomRoundHistoryRow('star-tpjp',{round_no:125,result_index:2,result_extra_json:JSON.stringify({pokers,hand:5,slot:4,slotShow:[2]})});
 assert.equal(tpjp.main,2);
 assert.equal(tpjp.extra.hand,5);
 assert.equal(tpjp.extra.slot,4);
 assert.deepEqual(tpjp.extra.slotShow,[2]);
 assert.equal(tpjp.result.extra.hand,5);
});
