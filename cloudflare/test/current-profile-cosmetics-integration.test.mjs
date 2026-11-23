import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const file=p=>readFileSync(resolve(root,p),'utf8');
const app=file('android-staging/staging-connection.js');
const activity=file('android-staging/app/src/main/java/com/soverixnet/sharika/SharikaActivity.java');
const api=file('cloudflare/src/index.mjs');
const welcome=file('cloudflare/src/new-user-welcome.mjs');

test('latest reference profile markers survive every cosmetics update',()=>{
  for(const marker of ['sh-reference-medal-row','sh-layout-ornament','sh-profile-layout-css','profileLayoutCss()']){
    assert.ok(app.includes(marker),'Reference profile reverted; missing '+marker);
  }
  assert.ok(existsSync(resolve(root,'app/reference-profile.css')),'Reference profile CSS missing');
  assert.ok(app.includes('fitAndroidViewport(frame.document, true)'));
});

test('latest game and Club fixes remain on the integration base',()=>{
  for(const p of [
    'android-staging/app/src/main/assets/club-ui.js',
    'android-staging/app/src/main/assets/original-games/rapid-bets.js',
    'android-staging/app/src/main/assets/original-games/food-wheel-deluxe.html'
  ])assert.ok(existsSync(resolve(root,p)),'Latest branch asset lost: '+p);
  assert.ok(api.includes("handleCosmeticApp"),'Cosmetic Worker route missing');
});

test('new cosmetics are additive to latest UI; no stale profile shell',()=>{
  for(const marker of ['new-user-welcome','new-user-amethyst',"gallery==='welcome'","gallery==='coin'",
    "gallery==='identity'",'welcome-new-user-frame.gif','sharika:welcome-claimed']){
    assert.ok(app.includes(marker),'Latest profile missing '+marker);
  }
  assert.ok(app.includes("art:'./coin-'+slug+'-frame.'"),'Coin frames must dynamically resolve their bundled assets');
  assert.ok(app.includes('if(seatImage||/\\.(?:svg|gif)'),'Animated GIF must render as image');
  assert.ok(activity.includes('welcome-new-user.js'),'Welcome popup not injected');
  assert.ok(activity.includes('"/api/v1/welcome/claim"'),'Authenticated claim missing from native allowlist');
  assert.ok(api.includes("handleNewUserWelcome"),'Welcome Worker route absent');
  assert.equal((welcome.match(/'frame_style:new-user-/g)||[]).length,2);
  assert.equal((welcome.match(/'entry_style:new-user-welcome'/g)||[]).length,1);
});
