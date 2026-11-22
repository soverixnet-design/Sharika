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

test('Play Billing shop keeps purchases and exposes separate diamond-only exchange',()=>{
  assert.match(adapter,/id="sh-play-open-exchange"/);
  assert.match(adapter,/root\.querySelector\('#sh-play-open-exchange'\)\.onclick/);
  assert.match(adapter,/window\.rechargeSheet\(1\)/);
  assert.match(adapter,/if\(playStoreMode===true\)\{showPlayCoinShop\(\);return;\}/);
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
