import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import test from 'node:test';
import {KURDISTAN_BRIDGE_CLIENT,injectKurdistanBridgeClient,stripKurdistanBridgeDemoHtml} from '../src/kurdistan-bridge-client.mjs';

test('removes the local demo-coin override while preserving the original server file',()=>{
  const source='window.originalServerReady=true;;(()=>{const K="sharika_demo_coins_v1";window.API={build:"kb-1-demo"};})();';
  const injected=injectKurdistanBridgeClient(source);
  assert.match(injected,/window\.originalServerReady=true/);
  assert.doesNotMatch(injected,/sharika_demo_coins_v1/);
  assert.match(injected,/sharika:original-request/);
  assert.match(injected,/window\.API = api/);
});

test('routes Kurdistan Bridge profile, run and leaderboard calls through the authenticated parent bridge',async()=>{
  const listeners={};
  const sent=[];
  const parent={postMessage(message,targetOrigin){sent.push({message,targetOrigin});}};
  const window={
    parent,
    location:{ancestorOrigins:['https://sharika-private-center-staging.soverixnet.workers.dev']},
    addEventListener(type,listener){listeners[type]=listener;}
  };
  runInNewContext(KURDISTAN_BRIDGE_CLIENT,{window,setTimeout,clearTimeout,Map,Promise,String,Array,Object});
  const respond=(id,value)=>listeners.message({source:parent,data:{type:'sharika:original-response',id,ok:true,value}});

  assert.equal(window.API.live(),true);
  assert.equal(window.API.needsName(),false);

  const startPromise=window.API.startRun();
  assert.equal(sent[0].message.game,'kurdistanbridge');
  assert.equal(sent[0].message.action,'start');
  assert.equal(sent[0].message.method,'POST');
  assert.equal(sent[0].message.body.build,'kb-1');
  respond(1,{ok:true,runId:'run-1',seed:17,entry:0});
  assert.equal((await startPromise).runId,'run-1');

  const trace=[{dt:0.016,u2:0,jump:false}];
  const endPromise=window.API.endRun({runId:'run-1',trace});
  assert.equal(sent[1].message.action,'end');
  assert.equal(sent[1].message.method,'POST');
  assert.equal(sent[1].message.body.runId,'run-1');
  assert.equal(sent[1].message.body.trace.length,1);
  respond(2,{ok:true,accepted:true,reward:0});
  assert.equal((await endPromise).accepted,true);

  const boardPromise=window.API.board('weekly');
  assert.equal(sent[2].message.action,'leaderboard');
  assert.equal(sent[2].message.method,'GET');
  assert.equal(sent[2].message.query.period,'week');
  respond(3,{period:'week',entries:[]});
  assert.equal((await boardPromise).ok,true);

  const mePromise=window.API.me();
  assert.equal(sent[3].message.action,'me');
  assert.equal(sent[3].message.method,'GET');
  respond(4,{name:'Test Player',public_id:'12345678',pic:''});
  const me=await mePromise;
  assert.equal(me.name,'Test Player');
  assert.equal(me.entryFee,0);
  assert.equal(me.rewardsEnabled,false);
  assert.equal(window.API.player().name,'Test Player');
});


test('removes only the separate demo Worker API script from the authenticated game HTML',()=>{
  const html='<script src="js/server.js"></script><script>window.keepOriginal=true;</script>'+
    '<script>(function(){const K="sharika_demo_coins_v1";window.API={build:"kb-1-demo"};})();</script>'+
    '<script src="js/game.js"></script>';
  const cleaned=stripKurdistanBridgeDemoHtml(html);
  assert.ok(cleaned.includes('js/server.js'));
  assert.ok(cleaned.includes('window.keepOriginal=true'));
  assert.ok(cleaned.includes('js/game.js'));
  assert.doesNotMatch(cleaned,/kb-1-demo|sharika_demo_coins_v1/);
});
