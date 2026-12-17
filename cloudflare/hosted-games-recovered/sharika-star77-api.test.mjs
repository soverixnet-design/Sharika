import test from 'node:test';
import assert from 'node:assert/strict';
import {handleSharikaStar77,toStar77State} from './sharika-star77-api.mjs';

test('Star 77 adapter rejects a non-Star-77 or non-room session before accessing storage',async()=>{
  const response=await handleSharikaStar77({
    request:new Request('https://star-games-wallet-staging.soverixnet.workers.dev/v1/games/super77/state'),
    env:{},
    session:{gameSlug:'star-food',gameMode:'room',authUid:'uid-1',roomId:'room-1',tableId:'main'}
  });
  assert.equal(response.status,401);
  assert.deepEqual(await response.json(),{code:'star77_session_invalid'});
});

test('Star 77 state projects only server-settled Sharika coin balance and latest records',()=>{
  const projected=toStar77State({
    serverTime:1234,
    round:{id:7,phase:'bet',endsAt:9999,roundMs:32000,revealAt:5000,settleAt:8000},
    balance:4321,
    myBets:[50,0,500],
    slotTotals:[100,200,300],
    settlementRecords:[{roundId:'6',net:100}],
    result:{main:2,lit:[2,5]}
  });
  assert.equal(projected.balance,4321);
  assert.deepEqual(projected.myBets,[50,0,500]);
  assert.equal(projected.last20[0].roundId,'6');
  assert.equal(projected.result.main,2);
});
