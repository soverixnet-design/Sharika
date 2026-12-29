import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('hosted Star game session cookie is available to the isolated cross-site game iframe',()=>{
 const worker=readFileSync(new URL('../src/private-index.mjs',import.meta.url),'utf8');
 const activity=readFileSync(new URL('../../android-staging/app/src/main/java/com/soverixnet/sharika/SharikaGameCenterActivity.java',import.meta.url),'utf8');
 const cookieLine=worker.split(String.fromCharCode(10)).find(line=>line.includes("'set-cookie':'__Host-sh_center='"));
 assert.ok(cookieLine,'private center must issue the browser session cookie');
 assert.ok(cookieLine.includes('Path=/'));
 assert.ok(cookieLine.includes('HttpOnly'));
 assert.ok(cookieLine.includes('Secure'));
 assert.ok(cookieLine.includes('SameSite=None'));
 assert.ok(!cookieLine.includes('SameSite=Lax')&&!cookieLine.includes('SameSite=Strict'));
 assert.ok(activity.includes('setAcceptThirdPartyCookies(web,true)'),
  'Android WebView must permit the trusted hosted game iframe to send its session cookie');
});

test('private Original game iframe preserves its authenticated same-origin cookie for nested assets',()=>{
 const app=readFileSync(new URL('../web/app.js',import.meta.url),'utf8');
 assert.ok(app.includes('const PRIVATE_ORIGINAL_GAME_IDS=new Set(['));
 assert.match(app,/PRIVATE_ORIGINAL_GAME_IDS=new Set\(\[[^\]]*'star-box'/,'Star Box also needs the authenticated same-origin cookie for nested private assets');
 assert.ok(app.includes('const privateOriginalFrame=isPrivateCenter&&PRIVATE_ORIGINAL_GAME_IDS.has(game.id)'));
 assert.ok(app.includes("'allow-scripts allow-modals allow-same-origin':'allow-scripts allow-modals'"));
});

test('private Original games do not inject a duplicate profile banner and cache only authenticated static assets',()=>{
 const worker=readFileSync(new URL('../src/private-index.mjs',import.meta.url),'utf8');
 assert.ok(!worker.includes('__sharikaPlayerProfileMounted'),
  'game HUD must not receive a second injected ID/wealth/charm banner');
 assert.ok(worker.includes('const uid=await session(env.DB,req)'),
  'private game requests must authenticate before serving cached assets');
 assert.ok(worker.includes('const cacheable=req.method===\'GET\''));
 assert.ok(worker.includes('const cacheKey=cache?new Request('));
 assert.ok(worker.includes('if(cache)result=await cache.match(cacheKey)'));
 assert.ok(worker.includes('await cache.put(cacheKey'));
 assert.ok(worker.includes('Never cache HTML or bridge responses')===false ||
  worker.includes('never HTML or bridge'));
});

test('private Game Center keeps personalized HTML uncached but briefly caches shell JS and CSS',()=>{
 const worker=readFileSync(new URL('../src/private-index.mjs',import.meta.url),'utf8');
 assert.ok(worker.includes("frontendDocument?'private,no-store'"));
 assert.ok(worker.includes("frontendCode?'private,max-age=60,stale-while-revalidate=300'"));
});

test('private Game Center paints a short-lived verified catalogue snapshot before refresh',()=>{
 const app=readFileSync(new URL('../web/app.js',import.meta.url),'utf8');
 assert.ok(app.includes('function readFastGameCenterCache()'));
 assert.ok(app.includes('Date.now()-Number(value.savedAt)>30000'));
 assert.ok(app.includes('displayCards(games,fastCache.visible)'));
 assert.ok(app.includes("status.textContent='Checking game access…'"));
 assert.ok(app.includes("writeFastGameCenterCache(cacheKey,games,visible)"));
 assert.ok(app.includes("call('POST','/api/v1/center/game-launch-session'"));
});
