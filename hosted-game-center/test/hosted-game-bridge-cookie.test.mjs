import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('Android hosted-game bridge accepts the exact HttpOnly cookie issued by the game Worker',()=>{
 const worker=readFileSync(new URL('../../cloudflare/star-games-wallet/runtime-snapshot/sharika-app-session.mjs',import.meta.url),'utf8');
 const bridge=readFileSync(new URL('../../android-staging/app/src/main/java/com/soverixnet/sharika/SharikaHostedGameBridge.java',import.meta.url),'utf8');
 const cookie=worker.match(/const COOKIE\s*=\s*['"]([^'"]+)['"]/);
 assert.ok(cookie,'game Worker must declare its session cookie');
 assert.ok(bridge.includes('cookieHeader.contains("'+cookie[1]+'=")'),
  'Android must verify the exact cookie issued by the game Worker');
 assert.ok(!bridge.includes('cookieHeader.contains("__Host-sh_center=")'),
  'private-center browser cookie must not be confused with the hosted-game session cookie');
 assert.ok(bridge.includes('setRequestProperty("Sec-Fetch-Site", "same-origin")'),
  'native redemption must send same-origin Fetch Metadata');
});
