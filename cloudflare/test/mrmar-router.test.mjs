import test from 'node:test';
import assert from 'node:assert/strict';
import {handleMrMarWebSocket} from '../src/mrmar-router.mjs';

function env(environment,origin='https://sharika-games-web-'+environment+'.soverixnet.workers.dev'){
 const calls=[];
 const MRMAR_ROOMS={
  idFromName:name=>(calls.push({name}),name),
  get:id=>({fetch:async request=>new Response(JSON.stringify({
   ok:true,id,origin:request.headers.get('origin')
  }),{headers:{'content-type':'application/json'}})})
 };
 return {env:{SHARIKA_ENV:environment,DB:{},MRMAR_ROOMS,MRMAR_GAME_ORIGIN:origin},calls};
}
function request(origin,query='roomId=center&tableId=main'){
 return {method:'GET',url:'https://api.example/api/v1/mrmar/ws?'+query,
  headers:new Headers({upgrade:'websocket',origin})};
}

test('Mr Mar WebSocket accepts the isolated Staging and Production game origins',async()=>{
 for(const environment of ['staging','production']){
  const origin='https://sharika-games-web-'+environment+'.soverixnet.workers.dev';
  const f=env(environment,origin);
  const response=await handleMrMarWebSocket(request(origin),f.env);
  assert.equal(response.status,200);
  const body=await response.json();
  assert.equal(body.ok,true);
  assert.equal(body.origin,origin);
  assert.equal(f.calls[0].name,'mrmar:center:main');
 }
});

test('Mr Mar WebSocket rejects mismatched origins and non-production environments',async()=>{
 const production=env('production','https://sharika-games-web-production.soverixnet.workers.dev');
 const wrong=await handleMrMarWebSocket(request('https://evil.example'),production.env);
 assert.equal(wrong.status,403);
 const preview=env('preview');
 const denied=await handleMrMarWebSocket(request('https://sharika-games-web-preview.soverixnet.workers.dev'),preview.env);
 assert.equal(denied.status,404);
 const play=env('production');
 play.env.SHARIKA_PLAY_ISOLATED_DATA='true';
 const playDenied=await handleMrMarWebSocket(request('https://sharika-games-web-production.soverixnet.workers.dev'),play.env);
 assert.equal(playDenied.status,404);
});

test('Mr Mar WebSocket validates upgrade, bindings and room/table identifiers',async()=>{
 const f=env('production');
 const noUpgrade=await handleMrMarWebSocket({
  method:'GET',url:'https://api.example/api/v1/mrmar/ws',
  headers:new Headers({origin:'https://sharika-games-web-production.soverixnet.workers.dev'})
 },f.env);
 assert.equal(noUpgrade.status,426);
 const invalid=await handleMrMarWebSocket(request('https://sharika-games-web-production.soverixnet.workers.dev','roomId=bad%2Froom&tableId=main'),f.env);
 assert.equal(invalid.status,400);
 const noBinding=await handleMrMarWebSocket(request('https://sharika-games-web-production.soverixnet.workers.dev'),{SHARIKA_ENV:'production',DB:{}});
 assert.equal(noBinding.status,503);
});
