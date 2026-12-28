import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const source=readFileSync(new URL('../app/src/main/java/com/soverixnet/sharika/SharikaGameCenterActivity.java',import.meta.url),'utf8');
const bridge=readFileSync(new URL('../app/src/main/java/com/soverixnet/sharika/SharikaHostedGameBridge.java',import.meta.url),'utf8');

test('Game Center launch failure presents a retry action instead of a dead-end screen',()=>{
  assert.match(source,/private void showPrivateCenterError\(String detail\)/);
  assert.match(source,/retry\.setText\("Retry"\)/);
  assert.match(source,/retry\.setOnClickListener\(view -> \{/);
  assert.match(source,/retry\.setEnabled\(false\)/);
  assert.match(source,/openAuthenticatedPrivateCenter\(\)/);
});

test('retry uses the authenticated launch-ticket flow and never exposes Firebase tokens in URLs',()=>{
  assert.match(source,/getIdToken\(false\)/);
  assert.match(source,/Authorization/);
  assert.match(source,/\/api\/v1\/center\/launch-ticket/);
  assert.match(source,/web\.loadUrl\(SITE_ORIGIN \+ "\/session\?ticket="/);
  assert.doesNotMatch(source,/loadUrl\([^\n]*idToken/);
});

test('hosted game pages use the existing allowlisted document-start bridge, not a legacy native interface',()=>{
  assert.match(source,/SharikaHostedGameBridge\.install\(web\)/);
  assert.match(bridge,/WebViewCompat\.addDocumentStartJavaScript/);
  assert.match(bridge,/new HashSet<>\(Arrays\.asList\(ORIGIN, GAME_ASSET_ORIGIN\)\)/);
  assert.doesNotMatch(source,/web\.addJavascriptInterface/);
});

test('Android Java source contains no escaped newline accidentally inserted into import declarations',()=>{
  assert.doesNotMatch(source,/\\nimport android\.widget\.LinearLayout;/);
  assert.match(source,/import android\.widget\.LinearLayout;\n/);
});


test('hosted game session cookie is issued to the game asset origin that serves authenticated game APIs',()=>{
  assert.match(bridge,/new URL\(GAME_ASSET_ORIGIN \+ path\)/);
  assert.match(bridge,/setCookie\(GAME_ASSET_ORIGIN, cookie/);
  assert.match(bridge,/getCookie\(GAME_ASSET_ORIGIN\)/);
  assert.match(bridge,/setRequestProperty\("Origin", GAME_ASSET_ORIGIN\)/);
  // Parent-frame messages must continue targeting the authenticated center origin.
  assert.match(bridge,/postMessage\(\{type:type\},'https:\/\/sharika-private-center-staging\\.soverixnet\\.workers\\.dev'/);
});
