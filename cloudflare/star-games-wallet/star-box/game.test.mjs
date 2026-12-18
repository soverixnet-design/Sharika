import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const root=new URL('./',import.meta.url);
const html=readFileSync(new URL('index.html',root),'utf8');
const js=readFileSync(new URL('game.js',root),'utf8');
const css=readFileSync(new URL('game.css',root),'utf8');

test('Star Box page contains eight selectable chests and no demo wallet labels',()=>{
 assert.equal((html.match(/class="chest(?: selected)?"/g)||[]).length,8);
 for(let i=1;i<=8;i++)assert.ok(html.includes('chest-'+i+'.webp'));
 assert.ok(html.includes('SHARIKA WALLET'));
 assert.ok(!html.includes('DEMO COIN'));
});

test('Star Box UI uses authenticated server state, spin, stop and recovery routes',()=>{
 for(const route of ['/v1/games/starbox/state','/v1/games/starbox/spin','/v1/games/starbox/stop','/v1/games/starbox/recover'])
  assert.ok(js.includes(route), 'missing '+route);
 assert.ok(js.includes("credentials:'include'"));
 assert.ok(js.includes("headers['Idempotency-Key']=requestId"));
 assert.ok(js.includes('crypto.randomUUID()'));
});

test('Star Box UI never chooses a prize or mutates a wallet balance on the client',()=>{
 assert.ok(!js.includes('Math.random'));
 assert.ok(!/balance\s*[-+]=/.test(js));
 assert.ok(!/localStorage\.setItem\([^)]*balance/i.test(js));
 assert.ok(js.includes('result.win'));
 assert.ok(js.includes('setBalance(result.balance)'));
});

test('Star Box primary action stays reachable in short Android WebView viewports',()=>{
 assert.match(css,/html\{[^}]*overflow-y:auto/);
 assert.match(css,/body\{[^}]*overflow-y:auto/);
 assert.match(css,/\.open-btn\{[^}]*position:sticky/);
 assert.match(css,/env\(safe-area-inset-bottom\)/);
 assert.match(css,/@media\(max-width:600px\) and \(max-height:760px\)/);
});
