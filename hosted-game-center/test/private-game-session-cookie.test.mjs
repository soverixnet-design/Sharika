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
