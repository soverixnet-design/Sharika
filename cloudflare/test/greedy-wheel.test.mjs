import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto,createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {greedyOutcome,greedyPayout,settleGreedyDueBets,handleGreedyRequest} from '../src/greedy-wheel.mjs';

const queueSource=readFileSync(new URL('../../android-staging/app/src/main/assets/original-games/rapid-bets.js',import.meta.url),'utf8');
if(!globalThis.crypto)globalThis.crypto=webcrypto;
const seed='0123456789abcdef'.repeat(4);
function database(){
  const sqlite=new DatabaseSync(':memory:');
  sqlite.exec(readFileSync(new URL('../migrations/0001_initial.sql',import.meta.url),'utf8'));
  sqlite.exec(readFileSync(new URL('../migrations/0027_greedy_wheel.sql',import.meta.url),'utf8'));
  sqlite.prepare('INSERT INTO sharika_users(public_no,auth_uid,name,birthdate,minor,coins) VALUES(?,?,?,?,?,?)')
    .run(10000001,'adult-1','Verified Adult','1990-01-01',0,100000);
  return {
    sqlite,
    db:{prepare(sql){
      const stmt=sqlite.prepare(sql);
      let args=[];
      return {
        bind(...values){args=values;return this;},
        async first(){return stmt.get(...args)||null;},
        async all(){return {results:stmt.all(...args)};},
        async run(){return {meta:stmt.run(...args)};}
      };
    }}
  };
}
function round(sqlite,number,now){
  sqlite.prepare('INSERT INTO sharika_greedy_rounds '+
    '(id,round_no,starts_ms,bet_closes_ms,settles_ms,ends_ms,seed_hex,commit_sha256) '+
    'VALUES(?,?,?,?,?,?,?,?)').run('greedy:'+number,number,now-1000,now+15000,
    now+25000,now+30000,seed,createHash('sha256').update(seed).digest('hex'));
}

test('app-wide winner feed includes only credited wins strictly above 500000',async()=>{
  const {sqlite,db}=database();
  const now=Date.now(),roundNo=Math.floor(now/41000)-1;
  round(sqlite,roundNo,now);
  round(sqlite,roundNo-1,now);
  const addUser=sqlite.prepare('INSERT INTO sharika_users '+
    '(public_no,auth_uid,name,birthdate,minor,coins) VALUES(?,?,?,?,?,?)');
  addUser.run(10000002,'adult-2','At threshold','1990-01-01',0,100000);
  addUser.run(10000003,'adult-3','Below threshold','1990-01-01',0,100000);
  const addBet=sqlite.prepare('INSERT INTO sharika_greedy_bets '+
    '(round_id,round_no,user_uid,item_id,amount,request_id) VALUES(?,?,?,?,?,?)');
  const settle=sqlite.prepare("UPDATE sharika_greedy_bets SET status='settled',"+
    "payout=?,result_id='pizza',settled_at=datetime('now') WHERE request_id=?");
  for(const [suffix,number,user,item,win] of [
    [1,roundNo,'adult-1','shrimp',350000],
    [2,roundNo,'adult-1','fish',150001],
    [3,roundNo,'adult-2','shrimp',500000],
    [4,roundNo,'adult-3','shrimp',499999],
    [5,roundNo-1,'adult-1','shrimp',900000],
    [6,roundNo-1,'adult-2','fish',null]
  ]){
    const requestId='greedy-global-feed-'+suffix;
    addBet.run('greedy:'+number,number,user,item,1000,requestId);
    if(win!==null)settle.run(win,requestId);
  }
  sqlite.prepare('UPDATE sharika_greedy_rounds SET starts_ms=?,bet_closes_ms=?,settles_ms=?,ends_ms=?')
    .run(now-41000,now-11000,now-5000,now);
  const get=(method='GET',uid='adult-1')=>handleGreedyRequest({
    request:new Request('https://sharika.test/api/v1/greedy-wheel/winners',{method}),
    db,uid,action:'winners',reply:(data,status)=>Response.json(data,{status}),
    fail:(error,status)=>Response.json({error},{status}),cors:{}
  });
  const first=await get();
  assert.equal(first.status,200);
  assert.deepEqual((await first.json()).winners.map(({userId,win})=>[userId,win]),[['10000001',500001]]);
  assert.equal((await get('POST')).status,405);
  assert.equal((await get('GET','unknown')).status,403);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM sharika_greedy_bets WHERE status='accepted'").get().n,1);
  sqlite.close();
});

test('in-game result shows a small credited winner for the exact round, not a loser',async()=> {
  const {sqlite,db}=database(),now=Date.now(),roundNo=Math.floor(now/41000);
  round(sqlite,roundNo,now);
  sqlite.prepare('INSERT INTO sharika_users(public_no,auth_uid,name,birthdate,minor,coins) VALUES(?,?,?,?,?,?)')
    .run(10000009,'qa-loser','Losing player','1990-01-01',0,100000);
  const bet=sqlite.prepare('INSERT INTO sharika_greedy_bets(round_id,round_no,user_uid,item_id,amount,request_id) VALUES(?,?,?,?,?,?)');
  bet.run('greedy:'+roundNo,roundNo,'adult-1','corn',1000,'qa-in-result-small-win');
  bet.run('greedy:'+roundNo,roundNo,'qa-loser','fish',1000,'qa-in-result-loss');
  sqlite.prepare("UPDATE sharika_greedy_bets SET status='settled',payout=CASE WHEN user_uid='adult-1' THEN 5000 ELSE 0 END,result_id='corn',settled_at=datetime('now')").run();
  sqlite.prepare('UPDATE sharika_greedy_rounds SET starts_ms=?,bet_closes_ms=?,settles_ms=?,ends_ms=?')
    .run(now-37000,now-7000,now-1000,now+4000);
  const response=await handleGreedyRequest({
    request:new Request('https://sharika.test/api/v1/greedy-wheel/state'),db,uid:'adult-1',action:'state',
    reply:(data,status)=>Response.json(data,{status}),fail:(error,status)=>Response.json({error},{status}),cors:{}
  });
  const result=(await response.json()).result;
  assert.equal(result.round,roundNo);
  assert.deepEqual(result.top.map(({userId,win})=>[userId,win]),[['10000001',5000]]);
  sqlite.close();
});

test('Greedy waits for all settlement batches before showing a final win and wallet',async t=>{
  const {sqlite,db}=database(),now=Date.now(),roundNo=Math.floor(now/41000);
  t.after(()=>sqlite.close());
  t.mock.method(Date,'now',()=>now);
  round(sqlite,roundNo,now);
  const resultId=await greedyOutcome({seed_hex:seed,round_no:roundNo});
  const items=['shrimp','fish','chicken','steak','cabbage','carrot','corn','tomato'];
  const winItem=items.find(item=>greedyPayout(item,1000,resultId)>0);
  const lossItem=items.find(item=>greedyPayout(item,1000,resultId)===0);
  const expectedWin=2*greedyPayout(winItem,1000,resultId);
  sqlite.prepare('INSERT INTO sharika_users(public_no,auth_uid,name,birthdate,minor,coins) VALUES(?,?,?,?,?,?)')
    .run(10000009,'qa-other','Other player','1990-01-01',0,100000);
  const bet=sqlite.prepare('INSERT INTO sharika_greedy_bets(round_id,round_no,user_uid,item_id,amount,request_id) VALUES(?,?,?,?,?,?)');
  for(let n=0;n<41;n++){
    const mine=n===0||n===40;
    bet.run('greedy:'+roundNo,roundNo,mine?'adult-1':'qa-other',mine?winItem:lossItem,1000,'qa-batch-round-'+n);
  }
  sqlite.prepare('UPDATE sharika_greedy_rounds SET starts_ms=?,bet_closes_ms=?,settles_ms=?,ends_ms=?')
    .run(now-37000,now-7000,now-1000,now+4000);
  const state=async()=>await (await handleGreedyRequest({
    request:new Request('https://sharika.test/api/v1/greedy-wheel/state'),db,uid:'adult-1',action:'state',
    reply:(data,status)=>Response.json(data,{status}),fail:(error,status)=>Response.json({error},{status}),cors:{}
  })).json();
  const pending=await state();
  assert.equal(pending.state.phase,'spinning');
  assert.equal(pending.state.round,roundNo);
  assert.equal(pending.result,undefined,'never show the partial payout as final');
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM sharika_greedy_bets WHERE status='accepted'").get().n,1);

  const done=await state();
  assert.equal(done.state.phase,'result');
  assert.equal(done.result.round,roundNo);
  assert.equal(done.result.you.win,expectedWin);
  assert.equal(done.result.you.balance,100000-2000+expectedWin);
  assert.equal(done.todayWin,expectedWin);
  assert.deepEqual(done.result.top.map(({userId,win})=>[userId,win]),[['10000001',expectedWin]]);
  const replay=await state();
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM sharika_wallet_ledger WHERE reason='greedy_wheel_win'").get().n,2);

  // Feed the exact API payloads through the packaged Android WebView bridge.
  const bridge=readFileSync(new URL('../../android-staging/app/src/main/assets/greedy-wheel/sharika-bridge.js',import.meta.url),'utf8');
  const listeners=new Map(),queued=[],seen=[];
  let packet;
  const parent={postMessage(value){packet=value;}};
  const window={WebSocket:class NativeWebSocket{},parent,addEventListener(n,fn){listeners.set(n,fn);}};
  runInNewContext(queueSource+'\nconst createRoundTapQueue=window.createRoundTapQueue;\n'+bridge,{
    window,crypto:webcrypto,Uint8Array,setTimeout:()=>1,clearTimeout:()=>{},
    setInterval:()=>2,clearInterval:()=>{},queueMicrotask:fn=>queued.push(fn)
  });
  const socket=new window.WebSocket('wss://sharika-greedy.invalid/ws?qa=1');
  socket.onmessage=event=>seen.push(JSON.parse(event.data));
  const deliver=value=>listeners.get('message')({source:parent,data:{
    type:'sharika:greedy-response',id:packet.id,ok:true,value
  }});
  queued.shift()();
  deliver(pending);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(seen.filter(message=>message.t==='result').length,0);
  const finished=socket.poll();
  deliver(done);
  await finished;
  const repeated=socket.poll();
  deliver(replay);
  await repeated;
  const displayed=seen.filter(message=>message.t==='result');
  assert.equal(displayed.length,1);
  assert.equal(displayed[0].round,roundNo);
  assert.equal(displayed[0].you.win,expectedWin);
  assert.equal(displayed[0].you.balance,done.result.you.balance);
  socket.close();
});

test('Greedy outcomes are deterministic and specials pay the source multipliers',async()=>{
  const example={seed_hex:seed,round_no:1234};
  const a=await greedyOutcome(example),b=await greedyOutcome(example);
  assert.equal(a,b);
  assert.ok(['shrimp','fish','chicken','steak','cabbage','carrot','corn','tomato','salad','pizza'].includes(a));
  assert.equal(greedyPayout('shrimp',100,'pizza'),1000);
  assert.equal(greedyPayout('fish',100,'pizza'),1500);
  assert.equal(greedyPayout('chicken',100,'pizza'),2500);
  assert.equal(greedyPayout('steak',100,'pizza'),4500);
  assert.equal(greedyPayout('tomato',100,'salad'),500);
  assert.equal(greedyPayout('shrimp',100,'salad'),0);
  assert.equal(greedyPayout('steak',100,'shrimp'),0);
});

test('D1 migration debits once, rejects insufficient funds, and settles once',async()=>{
  const {sqlite,db}=database(),now=Date.now();
  round(sqlite,78,now);
  const add=sqlite.prepare('INSERT INTO sharika_greedy_bets '+
    '(round_id,round_no,user_uid,item_id,amount,request_id) VALUES(?,?,?,?,?,?)');
  add.run('greedy:78',78,'adult-1','shrimp',1000,'greedy-test-request-000001');
  assert.equal(sqlite.prepare("SELECT coins FROM sharika_users WHERE auth_uid='adult-1'").get().coins,99000);
  assert.throws(()=>add.run('greedy:78',78,'adult-1','shrimp',1000,'greedy-test-request-000001'));
  assert.throws(()=>add.run('greedy:78',78,'adult-1','fish',100000,'greedy-test-request-000002'));
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM sharika_wallet_ledger').get().n,1);
  // Settlement test with the saved commitment's actual deterministic outcome.
  const result=await greedyOutcome({seed_hex:seed,round_no:78});
  const payout=greedyPayout('shrimp',1000,result);
  sqlite.prepare("UPDATE sharika_greedy_bets SET status='settled',payout=?,result_id=?,settled_at=datetime('now') WHERE id=1 AND status='accepted'")
    .run(payout,result);
  assert.equal(sqlite.prepare('SELECT coins FROM sharika_users WHERE auth_uid=?').get('adult-1').coins,99000+payout);
  sqlite.prepare("UPDATE sharika_greedy_bets SET status='settled' WHERE id=1 AND status='accepted'").run();
  assert.equal(sqlite.prepare('SELECT coins FROM sharika_users WHERE auth_uid=?').get('adult-1').coins,99000+payout);
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM sharika_wallet_ledger').get().n,payout?2:1);
  await settleGreedyDueBets(db,now);
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM sharika_greedy_bets').get().n,1);
  sqlite.close();
});

test('Greedy bet replay has stable idempotency and altered replay is rejected',async()=>{
  const {sqlite,db}=database(),now=Date.now();
  const n=Math.floor(now/41000);
  round(sqlite,n,now);
  sqlite.prepare('INSERT INTO sharika_greedy_bets '+
    '(round_id,round_no,user_uid,item_id,amount,request_id) VALUES(?,?,?,?,?,?)')
    .run('greedy:'+n,n,'adult-1','corn',1000,'greedy-replay-same-000001');
  const reply=(data,status)=>Response.json(data,{status});
  const fail=(error,status)=>Response.json({error},{status});
  const request=body=>handleGreedyRequest({
    request:new Request('https://sharika.test/api/v1/greedy-wheel/bet',{
      method:'POST',body:JSON.stringify(body)}),db,uid:'adult-1',action:'bet',reply,fail,cors:{}
  });
  const input={round:n,itemId:'corn',amount:1000,request_id:'greedy-replay-same-000001'};
  const first=await request(input);
  assert.equal(first.status,200);
  assert.equal((await first.json()).duplicate,true);
  const conflict=await request({...input,amount:2000});
  assert.equal(conflict.status,409);
  assert.equal((await conflict.json()).error,'idempotency_conflict');
  assert.equal(sqlite.prepare('SELECT coins FROM sharika_users WHERE auth_uid=?').get('adult-1').coins,99000);
  sqlite.close();
});

test('verified adult state uses the server wallet and never exposes seed during betting',async()=>{
  const {sqlite,db}=database();
  const reply=(data,status)=>Response.json(data,{status});
  const fail=(error,status)=>Response.json({error},{status});
  const res=await handleGreedyRequest({
    request:new Request('https://sharika.test/api/v1/greedy-wheel/state'),
    db,uid:'adult-1',action:'state',reply,fail,cors:{}
  });
  assert.equal(res.status,200);
  const data=await res.json();
  assert.equal(data.balance,100000);
  assert.equal(data.user.id,'10000001');
  assert.deepEqual(data.config.chips,[1000,10000,100000,1000000,10000000]);
  assert.equal(data.myBets.length,8);
  assert.equal(data.state.totals.length,8);
  if(data.state.phase==='betting'){
    assert.equal(data.result,undefined);
    assert.equal(data.state.resultId,undefined);
  }else if(data.state.phase==='result'){
    const commit=createHash('sha256').update(data.result.seed).digest('hex');
    assert.equal(data.result.hash,commit);
  }
  sqlite.close();
});

test('Today revenue counts settled gross winnings only and resets on UTC day',async()=>{
  const {sqlite,db}=database();
  const now=Date.now(),n=Math.floor(now/41000);
  round(sqlite,n,now);
  const add=sqlite.prepare('INSERT INTO sharika_greedy_bets '+
    '(round_id,round_no,user_uid,item_id,amount,request_id) VALUES(?,?,?,?,?,?)');
  add.run('greedy:'+n,n,'adult-1','corn',1000,'greedy-daily-win-000001');
  add.run('greedy:'+n,n,'adult-1','fish',1000,'greedy-daily-lose-000002');
  add.run('greedy:'+n,n,'adult-1','steak',1000,'greedy-daily-old-000003');
  sqlite.prepare("UPDATE sharika_greedy_bets SET status='settled',result_id='corn',payout=5000,"+
    "settled_at=datetime('now') WHERE request_id='greedy-daily-win-000001'").run();
  sqlite.prepare("UPDATE sharika_greedy_bets SET status='settled',result_id='corn',payout=0,"+
    "settled_at=datetime('now') WHERE request_id='greedy-daily-lose-000002'").run();
  sqlite.prepare("UPDATE sharika_greedy_bets SET status='settled',result_id='corn',payout=120000,"+
    "settled_at=datetime('now','-1 day') WHERE request_id='greedy-daily-old-000003'").run();
  const response=await handleGreedyRequest({
    request:new Request('https://sharika.test/api/v1/greedy-wheel/state'),db,
    uid:'adult-1',action:'state',reply:(data,status)=>Response.json(data,{status}),
    fail:(error,status)=>Response.json({error},{status}),cors:{}
  });
  assert.equal(response.status,200);
  const state=await response.json();
  assert.equal(state.todayDay,new Date().toISOString().slice(0,10));
  assert.equal(state.todayWin,5000,'gross payout excludes losing stakes and prior-day wins');
  assert.equal(state.balance,100000-3000+5000+120000,
    'server wallet preserves all actual stake debits and payout credits');
  sqlite.close();
});

test('Android iframe always uses authenticated parent bridge, not fake local money',()=>{
  const root=new URL('../../android-staging/app/src/main/assets/greedy-wheel/',import.meta.url);
  const html=readFileSync(new URL('index.html',root),'utf8');
  const bridge=readFileSync(new URL('sharika-bridge.js',root),'utf8');
  const adapter=readFileSync(new URL('../../android-staging/staging-connection.js',import.meta.url),'utf8');
  assert.match(html,/sharika-bridge\.js/);
  assert.doesNotMatch(html,/__PORT_8080__/);
  assert.match(bridge,/sharika:greedy-request/);
  assert.match(bridge,/crypto\.getRandomValues/);
  assert.match(adapter,/current\.item\.id==='greedy-wheel'/);
  assert.match(adapter,/\/greedy-wheel\/.*data\.action/);
});

test('opening Greedy mid-result shows the already settled outcome immediately',async()=>{
  const root=new URL('../../android-staging/app/src/main/assets/greedy-wheel/',import.meta.url);
  const bridge=readFileSync(new URL('sharika-bridge.js',root),'utf8');
  const listeners=new Map(),queued=[];
  let request;
  const parent={postMessage(message){request=message;}};
  const window={WebSocket:class NativeWebSocket{},parent,
    addEventListener(name,callback){listeners.set(name,callback);}};
  runInNewContext(queueSource+"\nconst createRoundTapQueue=window.createRoundTapQueue;\n"+bridge,{window,crypto:webcrypto,Uint8Array,
    setTimeout:()=>1,clearTimeout:()=>{},setInterval:()=>2,clearInterval:()=>{},
    queueMicrotask:callback=>queued.push(callback)});
  const socket=new window.WebSocket('wss://sharika-greedy.invalid/ws?demo=1');
  const seen=[];
  socket.onmessage=event=>seen.push(JSON.parse(event.data));
  queued.shift()();
  assert.equal(request.action,'state');
  const now=Date.now();
  listeners.get('message')({source:parent,data:{type:'sharika:greedy-response',
    id:request.id,ok:true,value:{serverTime:now,balance:1234,
      user:{id:'10000001',name:'Adult'},config:{chips:[1000]},history:[],
      myBets:Array(8).fill(0),state:{round:44,phase:'result',
        endsAt:now+1000,totals:Array(8).fill(0),resultId:'corn'},
      result:{round:44,resultId:'corn',endsAt:now+1000,
        you:{bet:1000,win:5000,balance:1234},top:[]}}
  }});
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(seen.map(x=>x.t),['hello','result']);
  assert.equal(seen[1].you.win,5000);
  socket.close();
});


test('Greedy lost receipts are retried by ID and cannot double-charge a later tap',async()=>{
  const bridge=readFileSync(new URL('../../android-staging/app/src/main/assets/greedy-wheel/sharika-bridge.js',import.meta.url),'utf8');
  const listeners=new Map(),requests=[],timers=new Map(),seen=[];
  let timerId=0;
  const parent={postMessage(data){requests.push(data);}};
  const window={WebSocket:class NativeSocket{},parent,
    addEventListener(name,fn){listeners.set(name,fn);}};
  runInNewContext(queueSource+"\nconst createRoundTapQueue=window.createRoundTapQueue;\n"+bridge,{window,crypto:webcrypto,Uint8Array,
    setTimeout(fn){timers.set(++timerId,fn);return timerId;},
    clearTimeout(id){timers.delete(id);},
    setInterval:()=>1,clearInterval:()=>{},
    queueMicrotask:()=>{}});
  const socket=new window.WebSocket('wss://sharika-greedy.invalid/ws?test=1');
  socket.readyState=1;
  socket.onmessage=event=>seen.push(JSON.parse(event.data));
  const send=(reqId,itemId)=>socket.send(JSON.stringify({
    t:'bet',reqId,round:321,itemId,amount:1000
  }));
  const flush=()=>new Promise(resolve=>setImmediate(resolve));
  function timeoutNext(){
    const first=timers.entries().next().value;
    assert.ok(first,'a pending bridge timeout must exist');
    timers.delete(first[0]);first[1]();
  }
  Object.assign(socket,{phase:'betting',round:321,balance:100000,closes:Date.now()+10000});
  send(1,'fish');timeoutNext();await flush();
  const first=requests.at(-1);
  assert.equal(first.action,'bet');
  const originalId=first.body.taps[0].request_id;
  send(2,'chicken');
  timeoutNext();await flush(); // Lose the first response.
  timeoutNext();await flush(); // Reconcile using the original packet.
  const replay=requests.at(-1);
  assert.equal(replay.body.taps[0].request_id,originalId);
  function receipt(req,balance){
    listeners.get('message')({source:parent,data:{type:'sharika:greedy-response',
      id:req.id,ok:true,value:{coins:balance,round_no:321,receipts:[{
        request_id:req.body.taps[0].request_id,bet_id:req.id}]}}});
  }
  receipt(replay,99000);await flush();
  const second=requests.at(-1);
  assert.notEqual(second.body.taps[0].request_id,originalId);
  receipt(second,98000);await flush();
  assert.deepEqual(seen.filter(m=>m.t==='tap_receipt').map(m=>m.reqId),[1,2]);
  socket.close();
});

test('packaged Greedy sheet cannot fall back to fake demo coins when bridge is missing',()=>{
  const source=readFileSync(new URL('../../android-staging/app/src/main/assets/greedy-wheel/game.js',import.meta.url),'utf8');
  const guard=source.indexOf("else if (qs.get('sheet') === '1')");
  assert.ok(guard>0);
  const branch=source.slice(guard,source.indexOf('} else {',guard));
  assert.match(branch,/S\.balance = 0/);
  assert.doesNotMatch(branch,/demoStartBetting/);
});
