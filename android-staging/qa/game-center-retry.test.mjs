import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const source=readFileSync(new URL('../app/src/main/java/com/soverixnet/sharika/SharikaGameCenterActivity.java',import.meta.url),'utf8');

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

test('hosted game pages receive an origin-scoped message bridge, not the legacy native interface',()=>{
  assert.match(source,/WebViewCompat\.addWebMessageListener/);
  assert.match(source,/Collections\.singleton\(SITE_ORIGIN\)/);
  assert.doesNotMatch(source,/web\.addJavascriptInterface/);
});
