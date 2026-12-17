import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read=path=>readFileSync(new URL(path,import.meta.url),'utf8');
const adapter=read('../../android-staging/staging-connection.js');
const native=read('../../android-staging/app/src/main/java/com/soverixnet/sharika/SharikaActivity.java');
const exchange=read('../../app/index.html');
const roomCss=read('../../app/reference-room.css');

test('sign out asks first and Android WebView presents a native confirm dialog',()=>{
  assert.match(adapter,/window\.logout=function\(\)\{\s*if\(!window\.confirm\('Are you sure you want to sign out\?'\)\)return;/);
  assert.match(native,/onJsConfirm\(WebView view, String url, String message, JsResult result\)/);
  assert.match(native,/setNegativeButton\("Cancel"/);
  assert.match(native,/contains\("sign out"\)/);
});

test('wallet history reads the canonical ledger instead of a local/demo list',()=>{
  assert.match(adapter,/async function showWalletHistory\(\)/);
  assert.match(adapter,/api\('GET','\/wallet'\)/);
  assert.match(adapter,/Array\.isArray\(wallet\.ledger\)/);
  assert.match(adapter,/Transaction history/);
  assert.match(adapter,/window\.SharikaServer=\{api,reloadWallet,reloadRooms,showWalletHistory/);
});

test('exchange fallback matches the configured 100 diamonds to 40 coins policy',()=>{
  assert.match(adapter,/window\.SHARIKA_EXCHANGE_FROM=100;\s*window\.SHARIKA_EXCHANGE_TO=40;/);
  assert.match(exchange,/sh-ex-min-value/);
  assert.match(exchange,/Rate: /);
  assert.doesNotMatch(exchange,/background:#71e0f5|background:#07dfec|background:#06caad/);
});

test('country labels resolve ISO codes consistently instead of showing raw codes',()=>{
  assert.match(adapter,/const countryCode=manualCountryCode\(person\.country\)/);
  assert.match(adapter,/const countryDisplay=manualCountryLabel\(person\.country\)/);
  assert.match(adapter,/title="\'+sellerEscape\(countryDisplay\)/);
});

test('room cards preserve server presence counts and assistant leaves scroll clearance',()=>{
  assert.match(adapter,/const onlineCount=Math\.max\(0,Number\(room\.online_count\)\|\|0\)/);
  assert.doesNotMatch(adapter,/const verified=\{\.\.\.room,n:0,online_count:0/);
  assert.match(adapter,/#v-home\{padding-bottom:calc\(190px/);
  assert.match(adapter,/width:58px;height:58px/);
  assert.match(adapter,/calc\(140px \+ env\(safe-area-inset-bottom,0px\)\);scroll-padding-bottom:140px/);
});

test('theme shop uses the same dark navy and gold palette as the app',()=>{
  assert.match(roomCss,/\.sh-theme-shop\s*\{[^}]*color:#f5e8c6; background:#0b1220/s);
  assert.match(roomCss,/\.sh-theme-grid article\s*\{[^}]*background:#17243b/s);
  assert.match(exchange,/\.rcp\.sh-exchange-clean[^}]*background:#0b1220/s);
});
