import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html=readFileSync(new URL('../app/index.html',import.meta.url),'utf8');
const adapter=readFileSync(new URL('./staging-connection.js',import.meta.url),'utf8');
const gradle=readFileSync(new URL('./app/build.gradle',import.meta.url),'utf8');
const profile=readFileSync(new URL('../app/sharika-cover-profile.css',import.meta.url),'utf8');

test('merged APK uses the screenshot Exchange Coins button and centered dialog',()=>{
 assert.match(html,/id="sharika-compact-exchange-css"/);
 assert.match(html,/id=\\"sh-exchange-open\\"/);
 assert.match(html,/Exchange Coins/);
 assert.match(html,/Enter the number of exchanges/);
 assert.match(html,/id=\\"sh-ex-overlay\\"/);
 assert.match(html,/id=\\"sh-exchange-cancel\\"/);
 assert.match(html,/id=\\"sh-exchange-confirm\\"/);
 assert.match(html,/\.sh-ex-overlay\[hidden\]\{display:none!important\}/);
 assert.match(html,/\.sh-ex-balance\{/);
 assert.match(html,/\.sh-ex-dialog h3\{/);
});

test('exchange page no longer includes large orange coin balance, packages or Max Available',()=>{
 const start=html.indexOf('function renderRcp()');
 assert.ok(start>0);
 const body=html.slice(start,start+12000);
 assert.match(body,/if\(!RCT\) h\+=/);
 assert.match(body,/\}else\{\s*h\+='<div class=\\"sh-ex-page/);
 assert.doesNotMatch(body,/Choose diamonds to exchange for coins/);
 assert.doesNotMatch(body,/Use maximum available/);
 assert.doesNotMatch(body,/Review custom amount/);
 assert.match(body,/classList\.toggle\("sh-exchange-clean",RCT===1\)/);
});

test('amount validation uses admin-configurable exchange ratio and wallet cap',()=>{
 const start=html.indexOf('function updateExchangePreview()');
 assert.ok(start>0);
 const body=html.slice(start,start+1500);
 assert.match(body,/SHARIKA_EXCHANGE_FROM/);
 assert.match(body,/SHARIKA_EXCHANGE_TO/);
 assert.match(body,/SHARIKA_EXCHANGE_MAX/);
 assert.match(body,/amount%from===0/);
 assert.match(body,/amount<=capped/);
 assert.match(body,/confirmExchange\.disabled=!valid/);
});

test('Confirm performs only the real authenticated idempotent wallet transaction',()=>{
 assert.doesNotMatch(html,/confirmExchange\.onclick=function\(\)\{toast\("Exchange requires a verified wallet connection/);
 assert.match(adapter,/#sh-exchange-max,#sh-exchange-custom,#sh-exchange-confirm/);
 assert.match(adapter,/const direct=button\.id==='sh-exchange-confirm'/);
 assert.match(adapter,/event\.stopImmediatePropagation\(\)/);
 assert.match(adapter,/nextWalletRequestId\('exchange'\)/);
 assert.match(adapter,/pendingExchangeRequest=\{diamonds:selectedDiamonds,requestId\}/);
 assert.match(adapter,/api\('POST','\/wallet\/exchange'/);
 assert.match(adapter,/exchange_rate_revision:selectedExchangeRevision/);
 assert.match(adapter,/refreshWalletAfterConfirmedTransaction/);
 assert.match(adapter,/Exchange already completed/);
});

test('the same APK retains original profile fix and both WebView files',()=>{
 assert.match(profile,/SHARIKA_REFERENCE_PROFILE_HEADER_V3/);
 assert.match(adapter,/sh-reference-name-row/);
 assert.match(adapter,/sh-reference-medal-row/);
 assert.match(gradle,/from\(rootProject\.file\('\.\.\/app\/index\.html'\)\)/);
 assert.match(gradle,/from\(rootProject\.file\('staging-connection\.js'\)\)/);
});
