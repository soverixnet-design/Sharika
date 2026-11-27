import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {setTimeout as sleep} from 'node:timers/promises';

test('Food Wheel accepts 30 touch releases per second while receipts are delayed',async()=>{
  const assets=new URL('../../android-staging/app/src/main/assets/original-games/',import.meta.url);
  const html=readFileSync(new URL('food-wheel-deluxe.html',assets),'utf8');
  const queueSource=readFileSync(new URL('rapid-bets.js',assets),'utf8');
  const button={style:{},contains:target=>target===button,
    addEventListener(type,fn){this[type]=fn;}};
  const context={window:{},crypto,setTimeout,
    document:{elementFromPoint:x=>x>=0?button:null},
    btn:(element,action)=>{element.onclick=action;}};
  runInNewContext(queueSource,context);
  runInNewContext(html.slice(html.indexOf('function betButton('),html.indexOf('function build(){')),context);
  let coins=3200;
  const jobs=[],ids=new Set();
  const enqueue=context.window.createRoundTapQueue({openRound:n=>n===1,onTap(){},
    send:async body=>{
      await sleep(180);
      const receipts=body.taps.map(tap=>{
        assert.ok(!ids.has(tap.request_id));
        ids.add(tap.request_id);
        coins-=tap.amount;
        return {request_id:tap.request_id,bet_id:ids.size};
      });
      return {round_no:1,coins,receipts};
    }});
  context.betButton(button,()=>jobs.push(enqueue(1,[100,0,0,0,0,0,0,0],100,3200)));
  function release(points){
    let canceled=false;
    button.touchend({cancelable:true,preventDefault(){canceled=true;},
      changedTouches:points.map(x=>({clientX:x,clientY:0}))});
    if(!canceled)button.onclick();
  }
  const start=performance.now();
  for(let i=0;i<30;i++){
    await sleep(Math.max(0,start+i*1000/30-performance.now()));
    release([1]);
  }
  assert.equal(jobs.length,30);
  release([-1]); // Released outside: no wager.
  assert.equal(jobs.length,30);
  release([1,1]); // Two contacts ending together each count once.
  const receipts=await Promise.all(jobs);
  assert.equal(receipts.length,32);
  assert.equal(ids.size,32);
  assert.equal(coins,0);
});
