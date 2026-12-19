import test from 'node:test';
import assert from 'node:assert/strict';
import {handleSharikaLegacyRoomRound} from './sharika-room-round-legacy-api.mjs';

const session=(gameSlug='star-lion')=>({
  authUid:'uid-1',gameSlug,roomId:'room-1',tableId:'main',
  gameMode:'room',displayName:'Player One',coins:1000
});
const request=(path,method='GET',body,headers={})=>new Request('https://games-private-staging.sharika.app'+path,{
  method,
  headers:{...(body?{'content-type':'application/json'}:{}),...headers},
  body:body?JSON.stringify(body):undefined
});
const json=async response=>({status:response.status,body:await response.json()});
const response=(body,status=200)=>new Response(JSON.stringify(body),{
  status,headers:{'content-type':'application/json'}
});

test('Star Lion bootstrap bridges to the Sharika room-round session and state',async()=>{
  const calls=[];
  const handleRoomRound=async({request})=>{
    calls.push({path:new URL(request.url).pathname,method:request.method,body:request.method==='GET'?null:await request.json()});
    return response({
      session:{session_token:'S'.repeat(43),player:{id:'uid-1',name:'Player One'},balance:1000,currency:'COIN'},
      state:{round:{id:'17',phase:'bet'},serverTime:1234}
    },201);
  };
  const result=await json(await handleSharikaLegacyRoomRound({
    request:request('/v1/games/superlion/bootstrap','POST',{game_id:'star-lion',launch_code:'ignored'}),
    env:{},session:{...session(),publicNo:10000001},handleRoomRound
  }));
  assert.equal(result.status,200);
  assert.equal(result.body.session.player.public_id,'10000001');
  assert.equal(result.body.session.profile.name,'Player One');
  assert.equal(calls[0].path,'/api/new-games/bootstrap');
  assert.equal(calls[0].body.game_id,'star-lion');
  assert.equal(result.body.session.player.id,'uid-1');
  assert.equal(result.body.state.round.id,'17');
  assert.ok(result.body.stream_ticket.ticket);
  assert.ok(Date.parse(result.body.stream_ticket.expires_at)>Date.now());
});

test('Star TPJP bets map the legacy single bet into a wallet-backed room-round command',async()=>{
  let captured;
  const handleRoomRound=async({request})=>{
    captured={path:new URL(request.url).pathname,body:await request.json(),idempotency:request.headers.get('Idempotency-Key')};
    return response({roundId:'17',total:500,balance:500});
  };
  const result=await json(await handleSharikaLegacyRoomRound({
    request:request('/v1/games/teenpattijp/bets','POST',{
      round_id:'17',slot:'pair',amount:500,room_id:'room-1'
    },{'Idempotency-Key':'bet:uid-1:17:001'}),
    env:{},session:session('star-tpjp'),handleRoomRound
  }));
  assert.equal(result.status,200);
  assert.equal(captured.path,'/api/room-round/bets');
  assert.equal(captured.body.command_id,'bet:uid-1:17:001');
  assert.equal(captured.body.round_id,'17');
  assert.deepEqual(captured.body.bets,[{slot:'pair',amount:500}]);
  assert.equal(captured.idempotency,'bet:uid-1:17:001');
});

test('a legacy engine alias cannot launch a different authenticated game',async()=>{
  const result=await json(await handleSharikaLegacyRoomRound({
    request:request('/v1/games/superbox/bootstrap','POST',{game_id:'star-box'}),
    env:{},session:session('star-lion'),
    handleRoomRound:async()=>response({})
  }));
  assert.equal(result.status,403);
  assert.equal(result.body.error,'wrong_game');
});

test('stream ticket is issued only for a Sharika-authenticated legacy room game',async()=>{
  const result=await json(await handleSharikaLegacyRoomRound({
    request:request('/v1/stream-tickets','POST',{}),
    env:{},session:session()
  }));
  assert.equal(result.status,200);
  assert.equal(typeof result.body.ticket,'string');
  assert.ok(result.body.ticket.length>=32);
  assert.ok(Date.parse(result.body.expires_at)>Date.now());
});

test('legacy SSE stream emits room-round ticks and can be cancelled',async()=>{
  const handleRoomRound=async()=>response({state:{
    serverTime:1234,
    round:{id:'17',phase:'bet',endsAt:9000,msLeft:7000},
    slotTotals:{pair:100},slotCaps:{pair:1000},jackpot:250,online:2,
    result:null,mySettlement:null
  }});
  const res=await handleSharikaLegacyRoomRound({
    request:request('/v1/games/superlion/stream?ticket=one-time'),
    env:{},session:session(),handleRoomRound
  });
  assert.match(res.headers.get('content-type'),/text\/event-stream/);
  const reader=res.body.getReader();
  const decoder=new TextDecoder();
  const first=await reader.read();
  const second=await reader.read();
  const payload=decoder.decode(first.value)+decoder.decode(second.value);
  assert.match(payload,/event: ping/);
  assert.match(payload,/event: tick/);
  assert.match(payload,/event: phase/);
  await reader.cancel();
});

test('unsupported game slugs fail closed',async()=>{
  const result=await json(await handleSharikaLegacyRoomRound({
    request:request('/v1/games/superlion/bootstrap','POST',{game_id:'star-lion'}),
    env:{},session:session('star-777')
  }));
  assert.equal(result.status,401);
});

test('legacy game session returns the authenticated Sharika profile and balance',async()=>{
  const result=await json(await handleSharikaLegacyRoomRound({
    request:request('/v1/sessions','POST',{}),
    env:{},session:{...session(),publicNo:10000001,coins:9876}
  }));
  assert.equal(result.status,200);
  assert.deepEqual(result.body.session.player,{
    id:'10000001',public_id:'10000001',name:'Player One'
  });
  assert.equal(result.body.session.balance,9876);
  assert.equal(result.body.session.currency,'SHARIKA_COINS');
});

test('Star Lion batch bets map every wager into one idempotent wallet command',async()=>{
  let captured;
  const handleRoomRound=async({request})=>{
    captured=await request.json();
    return response({roundId:'18',total:300,balance:700});
  };
  const result=await json(await handleSharikaLegacyRoomRound({
    request:request('/v1/games/superlion/bets/batch','POST',{
      round_id:'18',bets:[{slot:0,amount:100},{slot:2,amount:200}]
    },{'Idempotency-Key':'batch:uid-1:18'}),
    env:{},session:session(),handleRoomRound
  }));
  assert.equal(result.status,200);
  assert.deepEqual(captured.bets,[{slot:0,amount:100},{slot:2,amount:200}]);
  assert.equal(captured.command_id,'batch:uid-1:18');
});
test('per-game stream ticket route is supported for Star TPJP',async()=>{
  const result=await json(await handleSharikaLegacyRoomRound({
    request:request('/v1/games/teenpattijp/stream-tickets','POST',{}),
    env:{},session:session('star-tpjp')
  }));
  assert.equal(result.status,200);
  assert.equal(typeof result.body.ticket,'string');
  assert.ok(Date.parse(result.body.expires_at)>Date.now());
});
