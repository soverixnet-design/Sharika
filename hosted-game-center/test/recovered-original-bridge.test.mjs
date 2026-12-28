import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {
 ARAB_NATIONS_BRIDGE,B45_BRIDGE,CRASH_ROCKET_BRIDGE,OCEAN_HUNTER_BRIDGE,GEYZAR_GREEDY_BRIDGE,KURDISH_WOLF_BRIDGE,
 LUCKY_77_BRIDGE,LUCKY_WHEEL_BRIDGE,ROULETTE_BRIDGE,TEEN_PATTI_BRIDGE,
 recoveredOriginalBridgeForPath,stripOriginalGameDemoMarkup
} from '../src/recovered-original-bridges.mjs';
import {recoveredOriginalSlotBridgeForPath} from '../src/recovered-original-slot-bridges.mjs';

test('seven recovered wheel bridge paths remain mapped',()=>{
 for(const [game,bridge] of [
  ['arabnations',ARAB_NATIONS_BRIDGE],['geyzargreedy',GEYZAR_GREEDY_BRIDGE],
  ['kurdishwolf',KURDISH_WOLF_BRIDGE],['lucky77',LUCKY_77_BRIDGE],
  ['luckywheel',LUCKY_WHEEL_BRIDGE],['roulette',ROULETTE_BRIDGE],
  ['teenpatti',TEEN_PATTI_BRIDGE]
 ]){
  assert.equal(recoveredOriginalBridgeForPath('/games/'+game+'/js/bridge.js'),bridge);
  assert.doesNotThrow(()=>new vm.Script(bridge));
  assert.match(bridge,new RegExp('game:"'+game+'"'));
  assert.match(bridge,/mode:function\(\)\{return "server";\}/);
  assert.doesNotMatch(bridge,/LocalServer|Math\.random/);
 }
 assert.equal(recoveredOriginalBridgeForPath('/games/b45/js/bridge.js'),B45_BRIDGE);
 assert.doesNotThrow(()=>new vm.Script(B45_BRIDGE));
 assert.match(B45_BRIDGE,/game:\"b45\"/);
 assert.match(B45_BRIDGE,/pick_request/);
 assert.match(B45_BRIDGE,/api\(\"pick\",\"POST\"/);
 assert.doesNotMatch(B45_BRIDGE,/Math\.random|LocalServer|Demo\.handle/);
 assert.equal(recoveredOriginalBridgeForPath('/games/crashrocket/js/bridge.js'),CRASH_ROCKET_BRIDGE);
 assert.doesNotThrow(()=>new vm.Script(CRASH_ROCKET_BRIDGE));
 assert.match(CRASH_ROCKET_BRIDGE,/game:\"crashrocket\"/);
 assert.match(CRASH_ROCKET_BRIDGE,/cashout_request/);
 assert.match(CRASH_ROCKET_BRIDGE,/api\(\"cashout\",\"POST\"/);
 assert.doesNotMatch(CRASH_ROCKET_BRIDGE,/LocalServer|Math\.random|isFallbackDemo:function\(\)\{return true/);
});

test('wheel bridge requests state and routes a wallet bet through the authenticated parent',async()=>{
 const messages=[],events=[];let listener=null;
 const parent={postMessage:m=>messages.push(m)};
 const window={parent,addEventListener:(type,fn)=>{if(type==='message')listener=fn;}};
 const document={visibilityState:'visible',addEventListener:()=>{}};
 const context={window,document,console,Date,JSON,Number,Math,Object,String,Array,Promise,Error,
  setTimeout:()=>1,clearTimeout:()=>{}};
 new vm.Script(ARAB_NATIONS_BRIDGE).runInNewContext(context);
 for(const type of ['init','round','totals','balance','players','ping','net','draw','result'])
  window.Net.on(type,event=>events.push(event));
 window.Net.send('ready');
 assert.equal(messages[0].action,'state');
 listener({source:parent,origin:'https://sharika-private-center-staging.soverixnet.workers.dev',
  data:{type:'sharika:original-response',id:messages[0].id,ok:true,value:{
   roundId:42,phase:'betting',remaining:12,balance:9000,winToday:0,
   user:{id:'10000001',public_id:'10000001',name:'Test User',avatar:''},
   config:{timing:{betting:20,draw:6,result:5,gap:1.5},chips:[{value:10}]},
   mine:{},totals:{},recent:[],players:1,date:'2026/12/26'
  }}});
 await Promise.resolve();await Promise.resolve();
 assert.ok(events.some(e=>e.type==='init'&&e.mode==='server'));
 const bet=window.Net.request('bet_request',{roundId:42,target:'ps',amount:100});
 const req=messages[messages.length-1];
 assert.equal(req.action,'bet');assert.equal(req.method,'POST');
 assert.equal(req.body.target,'ps');
 assert.match(req.body.requestId,/^[A-Za-z0-9:_-]{12,80}$/);
 listener({source:parent,origin:'https://sharika-private-center-staging.soverixnet.workers.dev',
  data:{type:'sharika:original-response',id:req.id,ok:true,value:{
   ok:true,balance:8900,mine:{ps:100},totals:{ps:100},roundId:42
  }}});
 assert.equal((await bet).balance,8900);
});

test('B45 bridge polls the authenticated server and sends wallet bets and bonus picks',async()=>{
 const messages=[],events=[];let listener=null;
 const parent={postMessage:m=>messages.push(m)};
 const window={parent,addEventListener:(type,fn)=>{if(type==='message')listener=fn;}};
 const context={window,document:{visibilityState:'visible',addEventListener:()=>{}},console,Date,JSON,Number,Math,Object,String,Array,Promise,Error,
  setTimeout:()=>1,clearTimeout:()=>{}};
 new vm.Script(B45_BRIDGE).runInNewContext(context);
 for(const type of ['init','round','draw','bonus','result','balance','net'])window.Net.on(type,event=>events.push(event));
 window.Net.send('ready');
 assert.equal(messages[0].action,'state');assert.equal(messages[0].method,'GET');
 const origin='https://sharika-private-center-staging.soverixnet.workers.dev';
 listener({source:parent,origin,data:{type:'sharika:original-response',id:messages[0].id,ok:true,value:{
  game:'b45',roundId:12,phase:'betting',remaining:11,balance:9000,winToday:0,players:1,
  user:{id:'10000001',public_id:'10000001',name:'Player',avatar:''},
  config:{timing:{betting:15,spin:9},chips:[{value:500},{value:1000}]},
  mine:{},totals:{},recent:[],round:{round_no:12,bet_closes_ms:Date.now()+11000,pick_closes_ms:Date.now()+21000}
 }}});
 await Promise.resolve();await Promise.resolve();
 assert.ok(events.some(e=>e.type==='init'&&e.mode==='server'));
 const betPromise=window.Net.request('bet_request',{roundId:12,target:'chest',amount:500});
 const betReq=messages[messages.length-1];
 assert.equal(betReq.action,'bet');assert.equal(betReq.method,'POST');assert.equal(betReq.body.target,'chest');
 listener({source:parent,origin,data:{type:'sharika:original-response',id:betReq.id,ok:true,value:{ok:true,balance:8500,roundId:12,mine:{chest:500},totals:{chest:500}}}});
 assert.equal((await betPromise).balance,8500);
 const pickPromise=window.Net.request('pick_request',{roundId:12,choice:23});
 const pickReq=messages[messages.length-1];
 assert.equal(pickReq.action,'pick');assert.equal(pickReq.method,'POST');assert.equal(JSON.stringify(pickReq.body),JSON.stringify({roundId:12,choice:23}));
 listener({source:parent,origin,data:{type:'sharika:original-response',id:pickReq.id,ok:true,value:{ok:true,choice:23}}});
 assert.equal((await pickPromise).choice,23);
});

test('five recovered slot bridges are server-only and mapped to the right games',()=>{
 for(const [game,globalName] of [
  ['blackbeard','BlackBeard'],['egyptianqueen','EgyptianQueen'],
  ['gateszagros','Zagros'],['kawayasngar','Kaway'],['zeustreasures','ZeusTreasures']
 ]){
  const bridge=recoveredOriginalSlotBridgeForPath('/games/'+game+'/js/bridge.js');
  assert.ok(bridge,game+' bridge is registered');
  assert.doesNotThrow(()=>new vm.Script(bridge));
  assert.match(bridge,new RegExp('game="'+game+'"'));
  assert.match(bridge,/api\("spin","POST"/);
  assert.match(bridge,/mode:function\(\)\{return "server";\}/);
  assert.doesNotMatch(bridge,/LocalServer|Math\.random|mode:function\(\)\{return "demo";\}/);
 }
 assert.equal(recoveredOriginalSlotBridgeForPath('/games/b45/js/bridge.js'),null);
});

test('Crash Rocket bridge polls authenticated state and sends wallet bet/cashout requests',async()=>{
 const messages=[],events=[];let listener=null;
 const parent={postMessage:m=>messages.push(m)};
 const window={parent,addEventListener:(type,fn)=>{if(type==='message')listener=fn;}};
 const document={visibilityState:'visible',addEventListener:()=>{}};
 const context={window,document,console,Date,JSON,Number,Math,Object,String,Array,Promise,Error,
  setTimeout:()=>1,clearTimeout:()=>{}};
 new vm.Script(CRASH_ROCKET_BRIDGE).runInNewContext(context);
 for(const type of ['init','round','fly','balance','net'])window.Net.on(type,event=>events.push(event));
 window.Net.send('ready');
 const stateReq=messages[0];assert.equal(stateReq.action,'state');
 listener({source:parent,origin:'https://sharika-private-center-staging.soverixnet.workers.dev',
  data:{type:'sharika:original-response',id:stateReq.id,ok:true,value:{
   game:'crashrocket',mode:'server',roundId:7,phase:'flying',elapsed:2.5,crash:0,
   balance:9000,jackpot:1000,total:500,players:2,mine:[null,null],list:[],recent:[],
   config:{chips:[{value:100}]},user:{id:'10000001',name:'Player'}
  }}});
 await Promise.resolve();await Promise.resolve();await Promise.resolve();
 assert.ok(events.some(e=>e.type==='init'&&e.mode==='server'));
 assert.ok(events.some(e=>e.type==='round'&&e.roundId===7));
 assert.ok(events.some(e=>e.type==='fly'&&e.startIn===-2500));
 const bet=window.Net.request('bet_request',{roundId:7,slot:0,amount:100});
 const betReq=messages[messages.length-1];
 assert.equal(betReq.action,'bet');assert.equal(betReq.method,'POST');assert.equal(betReq.body.slot,0);
 listener({source:parent,origin:'https://sharika-private-center-staging.soverixnet.workers.dev',
  data:{type:'sharika:original-response',id:betReq.id,ok:true,value:{ok:true,balance:8900,slot:0,amount:100}}});
 assert.equal((await bet).ok,true);
 const cashout=window.Net.request('cashout_request',{roundId:7,slot:0});
 const cashReq=messages[messages.length-1];
 assert.equal(cashReq.action,'cashout');assert.equal(cashReq.method,'POST');
 listener({source:parent,origin:'https://sharika-private-center-staging.soverixnet.workers.dev',
  data:{type:'sharika:original-response',id:cashReq.id,ok:true,value:{ok:true,win:125,mult:1.25,balance:9025}}});
 assert.equal((await cashout).win,125);
});
test('Crash Rocket bridge starts the countdown during the locking phase without restarting flight',async()=>{
 const messages=[],events=[];let listener=null,visibility=null;
 const parent={postMessage:m=>messages.push(m)};
 const window={parent,addEventListener:(type,fn)=>{if(type==='message')listener=fn;}};
 const document={visibilityState:'visible',addEventListener:(type,fn)=>{if(type==='visibilitychange')visibility=fn;}};
 const context={window,document,console,Date,JSON,Number,Math,Object,String,Array,Promise,Error,
  setTimeout:()=>1,clearTimeout:()=>{}};
 new vm.Script(CRASH_ROCKET_BRIDGE).runInNewContext(context);
 for(const type of ['round','fly'])window.Net.on(type,event=>events.push(event));
 window.Net.send('ready');
 const first=messages[0];
 listener({source:parent,origin:'https://sharika-private-center-staging.soverixnet.workers.dev',
  data:{type:'sharika:original-response',id:first.id,ok:true,value:{
   roundId:8,phase:'drawing',startIn:700,remaining:0,elapsed:0,balance:10000,jackpot:0,total:0,players:0,mine:[null,null],list:[],recent:[]
  }}});
 await Promise.resolve();await Promise.resolve();await Promise.resolve();
 assert.ok(events.some(e=>e.type==='round'&&e.phase==='locking'));
 assert.ok(events.some(e=>e.type==='fly'&&e.startIn===700));
 document.visibilityState='visible';visibility();
 const second=messages[messages.length-1];
 listener({source:parent,origin:'https://sharika-private-center-staging.soverixnet.workers.dev',
  data:{type:'sharika:original-response',id:second.id,ok:true,value:{
   roundId:8,phase:'flying',startIn:0,elapsed:0.3,balance:10000,jackpot:0,total:0,players:0,mine:[null,null],list:[],recent:[]
  }}});
 await Promise.resolve();await Promise.resolve();await Promise.resolve();
 assert.equal(events.filter(e=>e.type==='fly').length,1);
});
test('remaining pending original game directories fail closed before asset fallback',()=>{
 const worker=readFileSync(new URL('../src/private-index.mjs',import.meta.url),'utf8');
 for(const game of ['kurdistanbridge','mrmar','oceanhunter'])
  assert.ok(worker.includes("['/games/"+game+"','"+game+"']"),game+' directory is mapped to its publication gate');
 assert.ok(worker.includes("if(!active||enabled?.enabled!==1)return json({error:'game_hidden'},403)"));
});
test('Ocean Hunter bridge polls server fish and routes shots, catches, expiry, table and records',async()=>{
 const messages=[],events=[];let listener=null;
 const parent={postMessage:m=>messages.push(m)};
 const window={parent,addEventListener:(type,fn)=>{if(type==='message')listener=fn;}};
 const document={visibilityState:'visible',addEventListener:()=>{}};
 const context={window,document,console,Date,JSON,Number,Math,Object,String,Array,Promise,Error,
  setTimeout:()=>1,clearTimeout:()=>{}};
 new vm.Script(OCEAN_HUNTER_BRIDGE).runInNewContext(context);
 for(const type of ['init','spawn','boss','balance','net'])window.Net.on(type,event=>events.push(event));
 window.Net.send('ready');
 const state=messages[0];assert.equal(state.action,'state');assert.equal(state.query.cursor,0);
 listener({source:parent,origin:'https://sharika-private-center-staging.soverixnet.workers.dev',
  data:{type:'sharika:original-response',id:state.id,ok:true,value:{
   mode:'server',balance:5000,table:'normal',tables:[{id:'normal',min:100,max:1000,step:100}],
   serverTime:12345,cursor:2,spawn:[{uid:1,id:'clownfish',path:[0,100,100,100,200,100,300,100],t0:12345,dur:10000}],
   boss:{id:'golden_shark',in:3},user:{id:'10000001',name:'Player'}
  }}});
 await Promise.resolve();await Promise.resolve();await Promise.resolve();
 assert.ok(events.some(e=>e.type==='init'&&e.mode==='server'));
 assert.ok(events.some(e=>e.type==='spawn'&&e.fish[0].uid===1));
 assert.ok(events.some(e=>e.type==='boss'&&e.id==='golden_shark'));
 const shot=window.Net.request('shot_request',{shotId:'shot-ocean-0001',bet:100,angle:0,table:'normal',lock:1});
 const shotReq=messages[messages.length-1];assert.equal(shotReq.action,'shot');assert.equal(shotReq.method,'POST');
 listener({source:parent,origin:'https://sharika-private-center-staging.soverixnet.workers.dev',
  data:{type:'sharika:original-response',id:shotReq.id,ok:true,value:{ok:true,balance:4900}}});
 assert.equal((await shot).ok,true);
 const hit=window.Net.request('hit_request',{shotId:'shot-ocean-0001',uid:1,x:100,y:100});
 const hitReq=messages[messages.length-1];assert.equal(hitReq.action,'hit');
 listener({source:parent,origin:'https://sharika-private-center-staging.soverixnet.workers.dev',
  data:{type:'sharika:original-response',id:hitReq.id,ok:true,value:{ok:true,caught:true,win:200,balance:5100}}});
 assert.equal((await hit).win,200);
 const expire=window.Net.request('shot_expire',{shotId:'shot-ocean-0002'});
 const expireReq=messages[messages.length-1];assert.equal(expireReq.action,'expire');
 listener({source:parent,origin:'https://sharika-private-center-staging.soverixnet.workers.dev',
  data:{type:'sharika:original-response',id:expireReq.id,ok:true,value:{ok:true,balance:5200}}});
 assert.equal((await expire).ok,true);
 const table=window.Net.request('table_request',{table:'vip'});
 const tableReq=messages[messages.length-1];assert.equal(tableReq.action,'table');
 listener({source:parent,origin:'https://sharika-private-center-staging.soverixnet.workers.dev',
  data:{type:'sharika:original-response',id:tableReq.id,ok:true,value:{ok:true,table:'vip'}}});
 assert.equal((await table).table,'vip');
 const records=window.Net.request('record_request',{});
 const recordsReq=messages[messages.length-1];assert.equal(recordsReq.action,'records');
 listener({source:parent,origin:'https://sharika-private-center-staging.soverixnet.workers.dev',
  data:{type:'sharika:original-response',id:recordsReq.id,ok:true,value:{ok:true,list:[]}}});
 assert.equal((await records).ok,true);
});
test('slot bridge requests server wallet balance and returns server spin result',async()=>{
 const messages=[],events=[];let listener=null;
 const parent={postMessage:m=>messages.push(m)};
 const window={parent,addEventListener:(type,fn)=>{if(type==='message')listener=fn;}};
 const context={window,document:{},console,Date,JSON,Number,Math,Object,String,Array,Promise,Error,
  setTimeout:()=>1,clearTimeout:()=>{}};
 const bridge=recoveredOriginalSlotBridgeForPath('/games/blackbeard/js/bridge.js');
 new vm.Script(bridge).runInNewContext(context);
 for(const type of ['init','net'])window.Net.on(type,event=>events.push(event));
 window.Net.send('ready');
 assert.equal(messages[0].action,'state');
 listener({source:parent,origin:'https://sharika-private-center-staging.soverixnet.workers.dev',
  data:{type:'sharika:original-response',id:messages[0].id,ok:true,value:{
   balance:12000,user:{id:'10000001',name:'Player'}
  }}});
 await Promise.resolve();await Promise.resolve();
 assert.ok(events.some(e=>e.type==='init'&&e.balance===12000&&e.mode==='server'));
 const spin=window.Net.request('spin_request',{bet:200});
 const req=messages[messages.length-1];
 assert.equal(req.action,'spin');assert.equal(req.method,'POST');assert.equal(req.body.bet,200);
 assert.match(req.body.requestId,/^[A-Za-z0-9:_-]{12,80}$/);
 listener({source:parent,origin:'https://sharika-private-center-staging.soverixnet.workers.dev',
  data:{type:'sharika:original-response',id:req.id,ok:true,value:{
   ok:true,balance:11800,roundId:15,round:{bet:200,base:{grid:[]},free:[],total:0}
  }}});
 const result=await spin;
 assert.equal(result.ok,true);assert.equal(result.balance,11800);assert.equal(result.roundId,15);
});

test('Android native allowlist includes authenticated recovered wheel, Crash Rocket and slot API families',()=>{
 const java=readFileSync(new URL(
  '../../android-staging/app/src/main/java/com/soverixnet/sharika/SharikaGameCenterActivity.java',
  import.meta.url),'utf8');
 const start=java.indexOf('static boolean allowedGameRoute(String method,String path)');
 const end=java.indexOf('private void openAuthenticatedPrivateCenter()',start);
 assert.ok(start>0&&end>start,'native route allowlist exists');
 const allow=java.slice(start,end);
 for(const game of ['arabnations','b45','crashrocket','oceanhunter','geyzargreedy','kurdishwolf','lucky77','luckywheel','roulette','teenpatti',
  'blackbeard','egyptianqueen','gateszagros','kawayasngar','zeustreasures','kurdistanbridge'])
  assert.ok(allow.includes(game),game+' is allowlisted');
 assert.ok(allow.includes('(state|history)$'));
 assert.ok(allow.includes('/spin$'));
  assert.ok(allow.includes('original-games/(arabnations|b45|'));
  assert.ok(allow.includes('(bet|pick)'));
 assert.ok(allow.includes('original-games/crashrocket/(bet|cashout)'));
 assert.ok(allow.includes('original-games/crashrocket/(state|history|rankings|players|winners|balance)'));
 assert.ok(allow.includes('crashrocket/rankings\\\\?period=(daily|weekly|monthly)'));
 assert.ok(allow.includes('original-games/kurdistanbridge/(start|end)'));
 assert.ok(allow.includes('original-games/kurdistanbridge/leaderboard\\\\?period=(day|week|month)'));
  assert.ok(allow.includes('original-games/oceanhunter/(state|records)'));
 assert.ok(allow.includes('original-games/kurdistanbridge/(start|end)'));
 assert.ok(!allow.includes('original-games/mrmar'));
 assert.ok(allow.includes('rankings\\\\?period='));
 assert.ok(!allow.includes('rankings\\\\\\\\?period='));
});

test('Kurdistan Bridge server adapter proxies run start, replay settlement and leaderboard through the authenticated parent',async()=>{
 const bridge=recoveredOriginalBridgeForPath('/games/kurdistanbridge/js/server.js');
 assert.ok(bridge,'private server adapter replaces the insecure bearer-token demo client');
 assert.doesNotThrow(()=>new vm.Script(bridge));
 assert.match(bridge,/game:['"]kurdistanbridge['"]/);
 assert.match(bridge,/request\('start','POST'/);
 assert.match(bridge,/request\('end','POST'/);
 assert.match(bridge,/request\('leaderboard','GET'/);
 assert.doesNotMatch(bridge,/Authorization|Bearer |firebase|localStorage\.setItem\([^)]*token/i);
 const sent=[],listeners={};
 const Net={inApp:()=>true,on:(type,fn)=>{(listeners[type]??=[]).push(fn);},send:(type,data)=>sent.push({type,...data})};
 const window={Net};
 const context={window,Net,Promise,Date,JSON,Number,String,Object,Array,Error,Math,setTimeout:()=>1,clearTimeout:()=>{}};
 new vm.Script(bridge).runInNewContext(context);
 assert.equal(window.API.live(),true);
 const start=window.API.startRun();
 assert.equal(sent[0].action,'start');assert.equal(sent[0].method,'POST');
 listeners['sharika:original-response'][0]({type:'sharika:original-response',id:sent[0].id,ok:true,value:{ok:true,runId:'run-1',seed:123,entry:0,build:'kb-1'}});
 assert.equal((await start).runId,'run-1');
 const end=window.API.endRun({runId:'run-1',trace:[{dt:.02,u2:0,jump:false}]});
 assert.equal(sent[1].action,'end');assert.equal(sent[1].method,'POST');
 listeners['sharika:original-response'][0]({type:'sharika:original-response',id:sent[1].id,ok:true,value:{ok:true,accepted:true,distance:120,score:120,reward:0}});
 assert.equal((await end).accepted,true);
 const board=window.API.board('week');
 assert.equal(sent[2].action,'leaderboard');assert.equal(sent[2].method,'GET');
 assert.equal(sent[2].query.period,'week');
 listeners['sharika:original-response'][0]({type:'sharika:original-response',id:sent[2].id,ok:true,value:{period:'week',entries:[],me:null}});
 assert.equal((await board).period,'week');
});

test('Kurdistan Bridge remains locked but its recovered bundle is routed through private R2 storage',()=>{
 const worker=readFileSync(new URL('../src/private-index.mjs',import.meta.url),'utf8');
 assert.match(worker,/\['\/games\/kurdistanbridge','kurdistanbridge'\]/);
 assert.match(worker,/kurdistanbridge.*zeustreasures|zeustreasures.*kurdistanbridge/);
 assert.match(worker,/LOCKED_GAME_IDS=new Set\(\[\s*'greedy','kurdistanbridge','mrmar'/);
});

test('Kurdistan Bridge and Mr. Mar use separate authenticated server adapters',()=>{
 const worker=readFileSync(new URL('../../cloudflare/src/index.mjs',import.meta.url),'utf8');
 assert.match(worker,/parts\[3\]==='kurdistanbridge'/);
 assert.match(worker,/handleKurdistanBridgeRequest/);
 assert.match(worker,/path==='\/api\/v1\/mrmar\/ws'/);
 assert.match(worker,/handleMrMarWebSocket/);
 const room=readFileSync(new URL('../../cloudflare/src/mrmar-room.mjs',import.meta.url),'utf8');
 assert.match(room,/class MrMarRoom extends DurableObject/);
 assert.match(room,/sharika_hosted_game_transactions/);
 assert.match(room,/mrmar_entry_fee/);
 assert.match(room,/mrmar_cashout/);
 assert.match(room,/sharika_mrmar_leaderboard/);
 assert.doesNotMatch(room,/message\.amount/);
 const app=readFileSync(new URL('../web/app.js',import.meta.url),'utf8');
 assert.match(app,/game\.id==='mrmar'/);
 assert.match(app,/type:'host_init',server:\{url:socket\.href,token:launch\.ticket\}/);
 assert.doesNotMatch(app,/type:'init',server:\{url:socket\.href,token:launch\.ticket\}/);
 assert.match(app,/SHARIKA_PROFILE_INIT/);
});

test('private center routes R2 assets and server bridge replacements for fifteen original game paths',()=>{
 const worker=readFileSync(new URL('../src/private-index.mjs',import.meta.url),'utf8');
 for(const game of ['arabnations','b45','geyzargreedy','kurdishwolf','lucky77','luckywheel','roulette','teenpatti',
  'blackbeard','egyptianqueen','gateszagros','kawayasngar','zeustreasures']){
  assert.ok(worker.includes("['/games/"+game+"'"),game+' path is mapped');
  assert.ok(worker.includes("'"+game+"'"),game+' catalog is referenced');
 }
 assert.match(worker,/recoveredOriginalBridgeForPath\(path\)/);
 assert.match(worker,/recoveredOriginalSlotBridgeForPath\(path\)/);
 assert.match(worker,/ORIGINAL_GAME_ASSETS\.fetch/);
});


test('Game Center separates fifteen launchable originals from the three in-development titles',()=>{
 const worker=readFileSync(new URL('../src/private-index.mjs',import.meta.url),'utf8');
 const app=readFileSync(new URL('../web/app.js',import.meta.url),'utf8');
 const html=readFileSync(new URL('../web/index.html',import.meta.url),'utf8');
 const ready=worker.match(/const ORIGINAL_GAME_CATALOG_READY=\[([\s\S]*?)\n\];/);
 assert.ok(ready);
 const playable=[...ready[1].matchAll(/\{id:'([^']+)'/g)].map(x=>x[1]).filter(id=>id!=='mrmar');
 assert.equal(playable.length,15);
 for(const id of playable)assert.ok(app.includes("'"+id+"'")||worker.includes("id:'"+id+"'"),id+' is present in app catalog');
 assert.match(worker,/LOCKED_GAME_IDS=new Set\(\[\s*'greedy','kurdistanbridge','mrmar'/);
 assert.match(html,/id="available-games-section"/);
 assert.match(html,/id="pending-games-section"/);
 assert.match(html,/id="pending-games"/);
 assert.match(app,/pendingSection\.hidden=inRoom\|\|pendingAll\.childElementCount===0/);
 assert.match(app,/g\.original_integration_pending===true\?pendingAll:all/);
 assert.match(app,/pendingAll\.querySelectorAll\('.tile'\)/);
});


test('private original game HTML cannot load local demo servers or display demo controls',()=>{
 const source='<script src="js/bridge.js"></script><script src="js/localserver.js"></script><script src="js/demo.js"></script><script src="js/game.js"></script>'+
  '<div id="demoTag">DEMO</div><div id="demoPanel" class="hidden"><button>Test</button></div>';
 const html=stripOriginalGameDemoMarkup(source);
 assert.doesNotMatch(html,/(?:localserver|demo)\.js/i);
 assert.match(html,/id="demoTag"[^>]*hidden/);
 assert.match(html,/id="demoPanel"[^>]*hidden/);
 assert.match(html,/js\/bridge\.js/);
 assert.match(html,/js\/game\.js/);
});
