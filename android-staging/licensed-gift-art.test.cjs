'use strict';
// Run from repository root: node --test android-staging/licensed-gift-art.test.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = __dirname;
const artDir = path.join(root, 'app/src/main/assets/sharika-licensed-gifts');
const script = fs.readFileSync(path.join(root, 'licensed-gift-art.js'), 'utf8');
const gradle = fs.readFileSync(path.join(root, 'app/build.gradle'), 'utf8');

test('six attributed SVGs are packaged without a solid background', () => {
  for (const id of ['rose','heart','ring','diamond','rocket','crown']) {
    const svg = fs.readFileSync(path.join(artDir, id + '.svg'), 'utf8');
    assert.match(svg, /<svg[^>]*viewBox="0 0 512 512"/);
    assert.match(svg, /CC BY 3\.0/);
    assert.doesNotMatch(svg, /<path d="M0 0h512v512H0z"\s*\/>/);
  }
  const credits = fs.readFileSync(path.join(artDir, 'LICENSE-ATTRIBUTION.md'), 'utf8');
  assert.match(credits, /creativecommons\.org\/licenses\/by\/3\.0/);
  assert.match(credits, /Lorc/);
  assert.match(credits, /Delapouite/);
});

test('staging APK loads visual integration but does not alter gift transactions', () => {
  assert.match(gradle, /src="\.\/licensed-gift-art\.js"/);
  assert.match(gradle, /from\(rootProject\.file\('licensed-gift-art\.js'\)\)/);
  assert.match(script, /if \(!gift\[4\]\) gift\[4\] =/);
  assert.doesNotMatch(script, /api\/v1|fetch\(|sendGift\s*\(|S\.coins\s*=/);
});
