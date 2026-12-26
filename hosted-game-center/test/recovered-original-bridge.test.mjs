import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {
  ARAB_NATIONS_BRIDGE,
  GEYZAR_GREEDY_BRIDGE,
  KURDISH_WOLF_BRIDGE,
  LUCKY_77_BRIDGE,
  LUCKY_WHEEL_BRIDGE,
  ROULETTE_BRIDGE,
  TEEN_PATTI_BRIDGE,
  recoveredOriginalBridgeForPath
} from '../src/recovered-original-bridges.mjs';

test('Arab Nations bridge is served only for its private game bridge path',()=>{
  assert.equal(recoveredOriginalBridgeForPath('/games/arabnations/js/bridge.js'),ARAB_NATIONS_BRIDGE);
  assert.equal(recoveredOriginalBridgeForPath('/games/geyzargreedy/js/bridge.js'),GEYZAR_GREEDY_BRIDGE);
  assert.equal(recoveredOriginalBridgeForPath('/games/kurdishwolf/js/bridge.js'),KURDISH_WOLF_BRIDGE);
  assert.equal(recoveredOriginalBridgeForPath('/games/lucky77/js/bridge.js'),LUCKY_77_BRIDGE);
  assert.equal(recoveredOriginalBridgeForPath('/games/luckywheel/js/bridge.js'),LUCKY_WHEEL_BRIDGE);
  assert.equal(recoveredOriginalBridgeForPath('/games/roulette/js/bridge.js'),ROULETTE_BRIDGE);
  assert.equal(recoveredOriginalBridgeForPath('/games/teenpatti/js/bridge.js'),TEEN_PATTI_BRIDGE);
  assert.equal(recoveredOriginalBridgeForPath('/games/b45/js/bridge.js'),null);
});

test('Arab Nations bridge is valid JavaScript and cannot fall back to demo mode',()=>{
  assert.doesNotThrow(()=>new vm.Script(ARAB_NATIONS_BRIDGE));
  assert.match(ARAB_NATIONS_BRIDGE,/sharika:original-request/);
  assert.match(ARAB_NATIONS_BRIDGE,/game:"arabnations"/);
  assert.match(ARAB_NATIONS_BRIDGE,/mode:function\(\)\{return "server";\}/);
  assert.doesNotMatch(ARAB_NATIONS_BRIDGE,/LocalServer|Math\.random|mode:function\(\)\{return "demo";\}/);
  assert.match(ARAB_NATIONS_BRIDGE,/players_request/);
  assert.match(ARAB_NATIONS_BRIDGE,/requestId:requestId/);
});


test('Arab Nations bridge polls server state and sends wallet bets through the parent',async()=>{
  const messages=[],events=[],handlers={};
  let timer=0,windowMessage=null;
  const parent={postMessage:(message)=>messages.push(message)};
  const window={
    parent,
    addEventListener:(type,fn)=>{if(type==='message')windowMessage=fn;}
  };
  const document={visibilityState:'visible',addEventListener:()=>{}};
  const context={window,document,console,Date,JSON,Number,Math,Object,String,Array,Promise,Error,
    setTimeout:()=>++timer,clearTimeout:()=>{}};
  new vm.Script(ARAB_NATIONS_BRIDGE).runInNewContext(context);
  const net=window.Net;
  for(const type of ['init','round','totals','balance','players','ping','net','draw','result'])
    net.on(type,event=>events.push(event));
  net.send('ready');
  assert.equal(messages.length,1);
  assert.equal(messages[0].action,'state');
  windowMessage({source:parent,origin:'https://sharika-private-center-staging.soverixnet.workers.dev',
    data:{type:'sharika:original-response',id:messages[0].id,ok:true,value:{
      roundId:42,phase:'betting',remaining:12,balance:9000,winToday:0,
      user:{id:'10000001',public_id:'10000001',name:'Test User',avatar:''},
      config:{timing:{betting:20,draw:6,result:5,gap:1.5},chips:[{value:10}]},
      mine:{},totals:{},recent:[],players:1,date:'2026/12/26'
    }}});
  await Promise.resolve(); await Promise.resolve();
  assert.ok(events.some(e=>e.type==='init'&&e.mode==='server'));
  assert.ok(events.some(e=>e.type==='round'&&e.roundId===42));
  assert.ok(events.some(e=>e.type==='players'&&e.count===1));

  const betPromise=net.request('bet_request',{roundId:42,target:'ps',amount:100});
  const betRequest=messages[messages.length-1];
  assert.equal(betRequest.action,'bet');
  assert.equal(betRequest.method,'POST');
  assert.equal(betRequest.body.target,'ps');
  assert.match(betRequest.body.requestId,/^[A-Za-z0-9:_-]{12,80}$/);
  windowMessage({source:parent,origin:'https://sharika-private-center-staging.soverixnet.workers.dev',
    data:{type:'sharika:original-response',id:betRequest.id,ok:true,value:{
      ok:true,balance:8900,mine:{ps:100},totals:{ps:100},roundId:42
    }}});
  const betResult=await betPromise;
  assert.equal(betResult.ok,true);
  assert.equal(betResult.balance,8900);
});

test('Six additional recovered wheel games use the authenticated server bridge contract',()=>{
  for(const [game,bridge] of [
    ['geyzargreedy',GEYZAR_GREEDY_BRIDGE],['kurdishwolf',KURDISH_WOLF_BRIDGE],
    ['lucky77',LUCKY_77_BRIDGE],['luckywheel',LUCKY_WHEEL_BRIDGE],
    ['roulette',ROULETTE_BRIDGE],['teenpatti',TEEN_PATTI_BRIDGE]
  ]){
    assert.doesNotThrow(()=>new vm.Script(bridge));
    assert.match(bridge,new RegExp('game:"'+game+'"'));
    assert.match(bridge,/mode:function\(\)\{return "server";\}/);
    assert.doesNotMatch(bridge,/LocalServer|Math\.random/);
  }
});


test('Android native bridge allowlist admits only the seven integrated recovered-game API families',()=>{
  const java=readFileSync(new URL(
    '../../android-staging/app/src/main/java/com/soverixnet/sharika/SharikaGameCenterActivity.java',
    import.meta.url),'utf8');
  const start=java.indexOf('static boolean allowedGameRoute(String method,String path)');
  const end=java.indexOf('private void openAuthenticatedPrivateCenter()',start);
  assert.ok(start>0&&end>start,'native route allowlist exists');
  const allow=java.slice(start,end);
  for(const game of ['arabnations','geyzargreedy','kurdishwolf','lucky77','luckywheel','roulette','teenpatti']){
    assert.match(allow,new RegExp(game));
  }
  assert.match(allow,/original-games\/\([^)]+\)\/\(state\|history\|stats\|rankings\|winners\|players\)/);
  assert.match(allow,/original-games\/\([^)]+\)\/bet/);
  assert.match(allow,/period=\(daily\|weekly\|monthly\|lastweek\)/);
  assert.ok(allow.includes('rankings\\\\?period='), 'rankings query must use a literal question mark in the Java regex');
  assert.ok(!allow.includes('rankings\\\\\\\\?period='), 'rankings query must not accept an escaped backslash instead of the query delimiter');
  assert.doesNotMatch(allow,/original-games\/\(b45\|blackbeard\|crashrocket\|egyptianqueen\|gateszagros\|kawayasngar\|kurdistanbridge\|lucky77\|luckywheel\|mrmar\|oceanhunter\|roulette\|teenpatti\|zeustreasures\)/);
});


test('private center routes static R2 assets and bridge replacements for all seven integrated wheel games',()=>{
  const worker=readFileSync(new URL('../src/private-index.mjs',import.meta.url),'utf8');
  for(const game of ['arabnations','geyzargreedy','kurdishwolf','lucky77','luckywheel','roulette','teenpatti']){
    assert.match(worker,new RegExp("\\['/games/"+game+"'"));
    assert.match(worker,new RegExp("'"+game+"'"));
    assert.match(worker,new RegExp("/games/"+game+"/index\\.html"));
  }
  assert.match(worker,/recoveredOriginalBridgeForPath\(path\)/);
  assert.match(worker,/ORIGINAL_GAME_ASSETS\.fetch/);
  assert.match(worker,/\['arabnations','geyzargreedy','kurdishwolf','lucky77','luckywheel','roulette','teenpatti'\]\.includes\(entry\)/);
});
