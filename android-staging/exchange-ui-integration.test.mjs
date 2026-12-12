import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const file=path=>readFileSync(new URL(path,import.meta.url),'utf8');
const html=file('../app/index.html');
const adapter=file('./staging-connection.js');
const gradle=file('./app/build.gradle');
const exchangeStart=html.indexOf('function renderRcp(){');
const exchangeEnd=html.indexOf('var SELL=',exchangeStart);
const ui=html.slice(exchangeStart,exchangeEnd);

test('the reference exchange tab and compact dialog ship in the Android WebView',()=>{
  assert.ok(exchangeStart>0&&exchangeEnd>exchangeStart);
  assert.match(gradle,/from\(rootProject\.file\('\.\.\/app\/index\.html'\)\)/);
  for(const marker of ['sh-exchange-clean','sh-ex-balance','sh-exchange-open',
    'Exchange Coins','sh-ex-overlay','Enter the number of exchanges',
    'sh-exchange-amount','sh-exchange-confirm','sh-exchange-cancel'])
    assert.ok(ui.includes(marker),marker+' absent');
  assert.match(html,/id="sharika-compact-exchange-css"/);
  assert.doesNotMatch(ui,/Review custom amount|Use maximum available/);
});

test('Play edition blocks purchases while retaining diamond exchange',()=>{
  assert.match(adapter,/id="sh-play-open-exchange"/);
  assert.match(adapter,/root\.querySelector\('#sh-play-open-exchange'\)\.onclick/);
  assert.match(adapter,/window\.rechargeSheet\(1\)/);
  const gate=adapter.slice(adapter.indexOf('window.rechargeSheet=function(...args)'),adapter.indexOf('const value=originalRechargeSheet.apply'));
  assert.ok(gate.includes('if(args[0]!==1)'));
  assert.ok(gate.includes("if(playStoreMode===true){toast('Coin purchases are not available in the Google Play edition.');return;}"));
  assert.ok(!gate.includes('showPlayCoinShop('));
  assert.match(adapter,/native\('playBillingPurchase'/);
});

test('the exchange action is verified, idempotent, balance-limited and rate-revision bound',()=>{
  const p=adapter.indexOf("const button=event.target.closest?.('#sh-exchange-max,#sh-exchange-custom,#sh-exchange-confirm')");
  const end=adapter.indexOf("function nextWalletRequestId(prefix)",p);
  const handler=adapter.slice(p,end);
  assert.ok(p>0&&end>p);
  assert.match(handler,/await refreshVerifiedExchangeRate\(\)/);
  assert.match(handler,/button\.isConnected/);
  assert.match(handler,/Number\.isSafeInteger\(amount\)/);
  assert.match(handler,/amount%unit!==0/);
  assert.match(handler,/Math\.min\(balance,window\.SHARIKA_EXCHANGE_MAX\)/);
  assert.match(handler,/nextWalletRequestId\('exchange'\)/);
  assert.match(handler,/api\('POST','\/wallet\/exchange'/);
  assert.match(handler,/exchange_rate_revision:selectedExchangeRevision/);
  assert.match(handler,/await refreshWalletAfterConfirmedTransaction/);
  assert.doesNotMatch(handler,/addCoins\(|addDia\(/);
});

test('verified diamond balance replaces the original demonstration balance',()=>{
  assert.match(adapter,/window\.RS = function \(\) \{ return \{\.\.\.balance\}; \};/);
  assert.match(adapter,/balance = \{coins:Number\(wallet\.coins\)\|\|0,dia:Number\(wallet\.diamonds\)\|\|0/);
  assert.match(ui,/Number\(RS\(\)\.dia\)/);
});

test('Diamond Exchange stays available when recharge is disabled by admin',()=>{
  // Currency exchange must not be gated by the unrelated recharge toggle.
  assert.match(html,/function rechargeSheet\(tab\)\{var A_=ADM\(\);if\(tab!==1&&A_&&A_\.flags&&A_\.flags\.recharge===false\)/);
  assert.match(html,/if\(target===0&&A_&&A_\.flags&&A_\.flags\.recharge===false\)/);
  assert.match(adapter,/window\.rechargeSheet\(1\)/);
});

test('Exchange uses screenshot-cyan header across royal theme overrides',()=>{
  assert.match(html,/Keep the Exchange page cyan even under the global royal theme/);
  assert.match(html,/html\.royal-root \.rcp\.sh-exchange-clean \.rch/);
  assert.match(html,/background:linear-gradient\(180deg,#71e0f5 0%,#43bde4 100%\)!important/);
});

test('Play blocks coin checkout but keeps exchange; direct edition uses its own recharge flow',async()=>{
  const {runInNewContext}=await import('node:vm');
  const start=adapter.indexOf("if(typeof originalRechargeSheet==='function')window.rechargeSheet");
  const end=adapter.indexOf("  document.addEventListener('click'",start);
  assert.ok(start>0 && end>start);
  const calls=[];
  const ctx={window:{},playStoreMode:true,toast:()=>calls.push('blocked'),
    originalRechargeSheet:tab=>calls.push(tab),
    refreshVerifiedExchangeRate:async()=>calls.push('exchange'),
    refreshVerifiedRechargeRate:async()=>calls.push('recharge')};
  runInNewContext(adapter.slice(start,end),ctx);
  ctx.window.rechargeSheet(0);
  ctx.window.rechargeSheet(1);
  assert.deepEqual(calls,['blocked',1,'exchange']);
  ctx.playStoreMode=false;
  ctx.window.rechargeSheet(0);
  assert.deepEqual(calls.slice(-2),[0,'recharge']);
});
