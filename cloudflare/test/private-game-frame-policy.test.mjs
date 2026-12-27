import test from 'node:test';
import assert from 'node:assert/strict';
import {privateGameFramePolicy} from '../../hosted-game-center/src/private-index.mjs';

test('private game route replaces upstream frame-ancestors none with same-origin only',()=>{
 const upstream="default-src 'none'; script-src 'self'; frame-ancestors 'none'; object-src 'none'";
 const actual=privateGameFramePolicy(upstream,'/games/b45/index.html');
 assert.match(actual,/frame-ancestors 'self'/);
 assert.doesNotMatch(actual,/frame-ancestors 'none'/);
 assert.equal(actual.includes('https://'),false);
 assert.equal(actual.includes('*'),false);
 // The upstream deny directive must be replaced, not appended as a duplicate.
});

test('non-game routes keep their original frame-ancestors policy',()=>{
 const upstream="default-src 'none'; frame-ancestors 'none'";
 assert.equal(privateGameFramePolicy(upstream,'/index.html'),upstream);
});

test('private game route adds same-origin frame policy when upstream omitted it',()=>{
 assert.equal(privateGameFramePolicy("default-src 'self'",'/games/oceanhunter/index.html'),
  "default-src 'self'; frame-ancestors 'self'");
});
