import test from 'node:test';
import assert from 'node:assert/strict';
import {redeemSharikaLaunchTicket,validateSharikaGameSession,transactSharikaGameCoins} from './sharika-session-client.mjs';

const env={SHARIKA_API_ORIGIN:'https://sharika-api-staging.soverixnet.workers.dev',HOSTED_GAME_REDEEM_SECRET:'s'.repeat(48)};
const ticket='t'.repeat(43);
const session='g'.repeat(43);
const originalFetch=globalThis.fetch;

function mockFetch(handler){
  globalThis.fetch=async (url,init)=>handler(String(url),init);
}
function json(data,status=200){return new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json'}});}

test('redeems only a slug-bound opaque Sharika session over server auth',async()=>{
  mockFetch(async(url,init)=>{
    assert.equal(url,env.SHARIKA_API_ORIGIN+'/internal/v1/hosted-games/redeem');
    assert.equal(init.method,'POST');
    assert.equal(init.headers.authorization,'Bearer '+env.HOSTED_GAME_REDEEM_SECRET);
    assert.deepEqual(JSON.parse(init.body),{launch_ticket:ticket,game_slug:'star-monkey-3'});
    return json({game_session:session,game_slug:'star-monkey-3',room_id:'room-1',table_id:'main',game_mode:'room',expires_in_seconds:1200},201);
  });
  const value=await redeemSharikaLaunchTicket(env,ticket,'star-monkey-3');
  assert.equal(value.gameSession,session);
  assert.equal(value.roomId,'room-1');
  assert.equal(value.gameSlug,'star-monkey-3');
});

test('rejects invalid ticket before making a network request',async()=>{
  let called=false;
  mockFetch(async()=>{called=true;return json({});});
  await assert.rejects(()=>redeemSharikaLaunchTicket(env,'bad','star-monkey-3'),/invalid_sharika_launch_ticket/);
  assert.equal(called,false);
});

test('fails closed when the API origin is not HTTPS',async()=>{
  let called=false;
  mockFetch(async()=>{called=true;return json({});});
  await assert.rejects(()=>redeemSharikaLaunchTicket({...env,SHARIKA_API_ORIGIN:'http://example.com'},ticket,'star-monkey-3'),/sharika_api_origin_invalid/);
  assert.equal(called,false);
});

test('rejects a response bound to a different game slug',async()=>{
  mockFetch(async()=>json({game_session:session,game_slug:'star-lion',room_id:'room-1',table_id:'main',game_mode:'room',expires_in_seconds:1200},201));
  await assert.rejects(()=>redeemSharikaLaunchTicket(env,ticket,'star-monkey-3'),/sharika_session_response_invalid/);
});

test('revalidates session against the expected slug and never returns a client wallet',async()=>{
  mockFetch(async(url,init)=>{
    assert.equal(url,env.SHARIKA_API_ORIGIN+'/internal/v1/hosted-games/session/validate');
    assert.deepEqual(JSON.parse(init.body),{game_session:session});
    return json({valid:true,game_slug:'star-monkey-3',auth_uid:'uid-1',room_id:'room-1',table_id:'main',game_mode:'room',expires_in_seconds:900});
  });
  const value=await validateSharikaGameSession(env,session,'star-monkey-3');
  assert.equal(value.authUid,'uid-1');
  assert.equal('balance' in value,false);
});

test('rejects a mismatched validation slug',async()=>{
  mockFetch(async()=>json({valid:true,game_slug:'star-lion',auth_uid:'uid-1',room_id:'room-1',table_id:'main',game_mode:'room',expires_in_seconds:900}));
  await assert.rejects(()=>validateSharikaGameSession(env,session,'star-monkey-3'),/sharika_game_session_invalid/);
});

test.after(()=>{globalThis.fetch=originalFetch;});


test('sends an idempotent coin debit to the private Sharika wallet route',async()=>{
  mockFetch(async(url,init)=>{
    assert.equal(url,env.SHARIKA_API_ORIGIN+'/internal/v1/hosted-games/wallet/transaction');
    assert.equal(init.headers.authorization,'Bearer '+env.HOSTED_GAME_REDEEM_SECRET);
    assert.deepEqual(JSON.parse(init.body),{
      game_session:session,action:'debit',amount:250,
      request_id:'spin-req-00000001',round_id:'round-17'
    });
    return json({ok:true,duplicate:false,action:'debit',amount:250,coins:9750,game_slug:'star-777',round_id:'round-17'});
  });
  const result=await transactSharikaGameCoins(env,session,'debit',250,'spin-req-00000001','round-17');
  assert.deepEqual(result,{action:'debit',amount:250,coins:9750,gameSlug:'star-777',roundId:'round-17',duplicate:false});
});

test('rejects unsafe coin transaction parameters before network access',async()=>{
  let called=false;
  mockFetch(async()=>{called=true;return json({});});
  await assert.rejects(()=>transactSharikaGameCoins(env,session,'credit',0,'bad','round-17'),/invalid_hosted_game_wallet_transaction/);
  assert.equal(called,false);
});

test('rejects malformed wallet transaction response',async()=>{
  mockFetch(async()=>json({ok:true,duplicate:false,action:'credit',amount:100,coins:'100',game_slug:'star-777',round_id:'round-17'}));
  await assert.rejects(()=>transactSharikaGameCoins(env,session,'credit',100,'payout-req-0001','round-17'),/sharika_wallet_transaction_response_invalid/);
});


test('accepts a verified center-mode hosted game session',async()=>{
  mockFetch(async(url,init)=>{
    assert.equal(url,env.SHARIKA_API_ORIGIN+'/internal/v1/hosted-games/session/validate');
    assert.deepEqual(JSON.parse(init.body),{game_session:session});
    return json({valid:true,game_slug:'star-food',auth_uid:'uid-1',room_id:'center',
      table_id:'main',game_mode:'center',expires_in_seconds:900});
  });
  const value=await validateSharikaGameSession(env,session,'star-food');
  assert.equal(value.gameMode,'center');
  assert.equal(value.roomId,'center');
});

test('uses the private Sharika API service binding for wallet transactions',async()=>{
  let called=false;
  const service={async fetch(request){
    called=true;
    assert.equal(new URL(request.url).pathname,'/internal/v1/hosted-games/wallet/transaction');
    assert.equal(request.headers.get('authorization'),'Bearer '+env.HOSTED_GAME_REDEEM_SECRET);
    assert.deepEqual(await request.json(),{
      game_session:session,action:'debit',amount:250,
      request_id:'spin-req-00000001',round_id:'round-17'
    });
    return json({ok:true,duplicate:false,action:'debit',amount:250,coins:9750,game_slug:'star-777',round_id:'round-17'});
  }};
  globalThis.fetch=async()=>{throw new Error('public fetch fallback must not be used')};
  const result=await transactSharikaGameCoins({...env,SHARIKA_API:service},session,'debit',250,'spin-req-00000001','round-17');
  assert.equal(called,true);
  assert.equal(result.coins,9750);
});
