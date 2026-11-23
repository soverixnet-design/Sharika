'use strict';
// Regression: half-screen Special Gift media must never overwrite legacy gifts
// or charge for unlicensed/unfinished assets.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const client=fs.readFileSync(path.join(__dirname,'staging-connection.js'),'utf8');
const backend=fs.readFileSync(path.join(__dirname,'../cloudflare/src/index.mjs'),'utf8');
const {items}=JSON.parse(fs.readFileSync(path.join(__dirname,'special-gifts-half-screen-manifest.json'),'utf8'));

test('all twelve user-requested gifts are half screen, inactive until original media exists',()=>{
 assert.equal(items.length,12);
 assert.equal(new Set(items.map(g=>g.slug)).size,12);
 assert.equal(new Set(items.map(g=>g.name)).size,12);
 const expected=[100000,100000,500000,500000,1000000,1000000,
   2000000,2000000,5000000,5000000,10000000,10000000];
 assert.deepEqual(items.map(g=>g.price_coins),expected);
 for(const g of items){
   assert.equal(g.tab,1);assert.equal(g.gift_group,'special');
   assert.equal(g.screen_mode,'half');assert.equal(g.max_video_height_vh,70);
   assert.equal(g.active,false);
   assert.equal(g.poster_url,null);assert.equal(g.animation_url,null);
   assert.equal(g.media_status,'awaiting_original_or_commercially_licensed_video');
 }
});
test('only verified Special Gift room events receive the half-screen treatment',()=>{
 assert.match(client,/if\(item\.gift_group==='special'\)box\.classList\.add\('sh-gift-half-screen'\)/);
 assert.match(client,/sh-gift-parade-video\.sh-gift-half-screen video\{/);
 assert.match(client,/max-height:70vh/);
 assert.match(client,/shGiftHalfCenterZoom/);
 assert.match(client,/if\(isVideoMedia\(animation\)\)/);
 assert.match(client,/const featured=Number\(event\.tab\)===FEATURED_GIFT_TAB/);
});
test('server sends gift_group from the settled event, not an arbitrary client value',()=>{
 assert.match(backend,/g\.name,g\.emoji,g\.tab,g\.gift_group,g\.animation_url/);
 assert.match(backend,/gift_group:e\.gift_group\|\|'standard'/);
 assert.match(backend,/JOIN sharika_gifts g ON g\.id=e\.gift_id/);
});
