import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('hosted Star game session cookie is available to the isolated cross-site game iframe',()=>{
 const worker=readFileSync(new URL('../src/private-index.mjs',import.meta.url),'utf8');
 const activity=readFileSync(new URL('../../android-staging/app/src/main/java/com/soverixnet/sharika/SharikaGameCenterActivity.java',import.meta.url),'utf8');
 const cookie=worker.match(/'set-cookie':'__Host-sh_center='\+token\+'; Path=\\/; HttpOnly; Secure; SameSite=None; Max-Age=1800'/);
 assert.ok(cookie,'private center must issue the browser session cookie');
 assert.match(cookie[0],/Path=\//);
 assert.match(cookie[0],/HttpOnly/);
 assert.match(cookie[0],/Secure/);
 assert.match(cookie[0],/SameSite=None/);
 assert.doesNotMatch(cookie[0],/SameSite=Lax|SameSite=Strict/);
 assert.match(activity,/setAcceptThirdPartyCookies\(web,true\)/,
  'Android WebView must permit the trusted hosted game iframe to send its session cookie');
});
