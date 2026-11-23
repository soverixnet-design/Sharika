import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {webcrypto} from 'node:crypto';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const queueScript = read('../../android-staging/app/src/main/assets/original-games/rapid-bets.js');

function tapQueue(settings) {
  const window = {};
  // A rapid tap must never create a fullscreen or floating blocking status.
  const document = {body:{},createElement(){throw Error('unexpected blocking status overlay')}};
  runInNewContext(queueScript,{window,document,crypto:webcrypto,setTimeout});
  return window.createRoundTapQueue(settings);
}

test('tap feedback never creates a pending overlay and never promises unconfirmed success', async () => {
  let acknowledge;
  const enqueue = tapQueue({
    openRound:()=>true,
    send:()=>new Promise(resolve=>{acknowledge=resolve;})
  });
  let settled = false;
  const wager = enqueue(17,2,100,1000).then(receipt=>{settled=true;return receipt;});
  await new Promise(resolve=>setTimeout(resolve,5));
  assert.equal(settled,false,'a server receipt is required before confirming a bet');
  assert.equal(typeof acknowledge,'function');
  acknowledge({round_no:17,coins:900,receipts:[{request_id:'not-yet-known',bet_id:12}]});
  await assert.rejects(wager,/invalid_receipt/,'mismatched receipts never confirm a wager');
  assert.equal(settled,false);
});

test('accepted receipt confirms one debit with matching request ID', async () => {
  let calls=0;
  const enqueue=tapQueue({openRound:()=>true,send:async body=>{
    calls++;
    return {round_no:body.round_no,coins:700,
      receipts:body.taps.map(t=>({request_id:t.request_id,bet_id:19}))};
  }});
  const receipt=await enqueue(18,3,300,1000);
  assert.equal(receipt.coins,700);
  assert.equal(receipt.bet_id,19);
  assert.equal(calls,1);
});

test('games never show pending labels, but retain recovery and verified settlement',()=>{
  const base='../../android-staging/app/src/main/assets/original-games/';
  const rapid=read(base+'rapid-bets.js');
  const gaddy=read(base+'sovera-gaddy-live.js');
  const deluxe=read(base+'food-wheel-deluxe.html');
  const cleopatra=read(base+'cleopatra-slot.html');
  const royal=read(base+'royal-ace-deluxe.html');
  const worker=read('../src/index.mjs');
  assert.doesNotMatch(rapid,/document\.createElement\(['"]output['"]\)/);
  assert.doesNotMatch(gaddy,/['"] pending['"]|['"]Pending['"]/);
  assert.doesNotMatch(deluxe,/['"] PENDING['"]/);
  assert.doesNotMatch(cleopatra,/spins pending/i);
  assert.doesNotMatch(royal,/spins pending/i);
  assert.match(gaddy,/confirmedBetTone\(\)/);
  assert.match(gaddy,/receipt.*enqueue|await enqueue\(/s);
  assert.match(rapid,/bet_status_unknown_check_wallet/);
  for(const name of ['settleGaddyDueBets','settleOriginalDueBets','settleFoodDueBets',
     'settleGreedyDueBets','settleGreedyClassicDueBets','settleFruitDueBets',
     'settleAllDueBets'])
    assert.match(worker,new RegExp(name));
});

test('instant tap sound is synchronous and does not imply server acceptance',async()=>{
  let accept;
  const soundCalls=[];
  const enqueue=tapQueue({
    openRound:()=>true,
    onTap:()=>soundCalls.push('tap'),
    send:body=>new Promise(resolve=>{
      accept=()=>resolve({round_no:body.round_no,coins:900,
        receipts:body.taps.map(t=>({request_id:t.request_id,bet_id:81}))});
    })
  });
  const wager=enqueue(22,0,100,1000);
  assert.deepEqual(soundCalls,['tap'],'the user hears the local cue before any server request completes');
  await new Promise(resolve=>setTimeout(resolve,5));
  assert.equal(typeof accept,'function');
  accept();
  const receipt=await wager;
  assert.equal(receipt.coins,900,'only the server receipt updates the wallet');
});

test('closed rounds and insufficient wallets are silent',async()=>{
  let sounds=0;
  const noRound=tapQueue({openRound:()=>false,send:async()=>{},onTap:()=>{sounds++}});
  await assert.rejects(noRound(23,1,100,500),/betting_closed/);
  const noCoins=tapQueue({openRound:()=>true,send:async()=>{},onTap:()=>{sounds++}});
  await assert.rejects(noCoins(23,1,1000,500),/insufficient_coins/);
  assert.equal(sounds,0);
});

test('Gaddy tentative chip feedback never changes wallet and always clears on result',()=>{
  const live=read('../../android-staging/app/src/main/assets/original-games/sovera-gaddy-live.js');
  const layout=read('../../android-staging/app/src/main/assets/original-games/sovera-gaddy-game.html');
  assert.match(live,/showBetPreview\(round,pick,amount\)/);
  assert.match(live,/finally\s*\{[^}]*showBetPreview\(round,pick,-amount\)/);
  assert.match(live,/state\.coins=r\.coins;acceptedBetRevision\+\+/);
  assert.match(live,/refreshBetPreviews\(\)/);
  assert.match(layout,/\.slot\.tap-preview::after/);
  assert.doesNotMatch(layout,/#wheel \.slot\.pending/);
});

test('Android standalone and room Game Center retain a free bet network slot',()=>{
  for(const file of ['SharikaGameCenterActivity.java','SharikaRoomGameDialog.java']){
    const js=read('../../android-staging/app/src/main/java/com/soverixnet/sharika/'+file);
    assert.match(js,/Executors\.newFixedThreadPool\(4\)/);
    assert.match(js,/"GET"\.equals\(method\)\s*\?\s*3\s*:\s*4/);
    assert.match(js,/"POST"\.equals\(method\)\s*\?\s*4500\s*:\s*12000/);
    assert.match(js,/outstanding\.decrementAndGet\(\)/);
  }
});
