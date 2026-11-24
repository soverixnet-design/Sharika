'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=__dirname;
const sources=JSON.parse(fs.readFileSync(path.join(root,'special-gifts-github-sources.json'),'utf8'));
const planned=JSON.parse(fs.readFileSync(path.join(root,'special-gifts-half-screen-manifest.json'),'utf8'));
const client=fs.readFileSync(path.join(root,'staging-connection.js'),'utf8');
const backend=fs.readFileSync(path.join(root,'../cloudflare/src/index.mjs'),'utf8');

test('real GitHub media only, every binary has immutable upstream provenance',()=>{
  assert.equal(sources.sources.length,14);
  assert.equal(sources.commercial_publish_approved,false);
  assert.equal(sources.staging_gift_activation_approved,false);
  assert.equal(new Set(sources.sources.map(x=>x.blob_sha)).size,14);
  for(const s of sources.sources){
    assert.match(s.repo,/^[\w.-]+\/[\w.-]+$/);
    assert.match(s.commit,/^[a-f0-9]{40}$/);
    assert.match(s.blob_sha,/^[a-f0-9]{40}$/);
    assert.ok(s.bytes>10000);
    assert.ok(['mp4','gif','webp','svga'].includes(s.format));
    assert.equal(s.half_screen_max_vh,70);
    assert.equal(s.status,'source_identified_unapproved');
    assert.equal(s.license_review,'repository has license; ownership and separate sample-media rights not independently verified');
  }
});
test('twelve price tiers remain inactive, no reused synthetic media links',()=>{
  assert.equal(planned.items.length,12);
  for(const gift of planned.items){
    assert.equal(gift.gift_group,'special');
    assert.equal(gift.screen_mode,'half');
    assert.equal(gift.active,false);
    assert.equal(gift.animation_url,null);
  }
});
test('native GIF/WebP gets centered half-screen rendering for verified Special gift events',()=>{
  assert.match(client,/function isGiftAnimatedImageMedia\(value\)/);
  assert.match(client,/if\(item\.gift_group==='special'&&isGiftAnimatedImageMedia\(animation\)\)/);
  assert.match(client,/box\.classList\.add\('sh-gift-parade-video','sh-gift-half-screen'\)/);
  assert.match(client,/clip\.className='sh-gift-animation-image'/);
  assert.match(client,/gifOrWebp\.addEventListener\('error',fallback/);
  assert.match(client,/max-height:70vh/);
  assert.match(client,/if\(isVideoMedia\(animation\)\)/);
  assert.match(backend,/gift_group:e\.gift_group\|\|'standard'/);
});


test('verified Special GIF/WebP receipt selects actual cinematic overlay instead of old gift notice',()=>{
  const assignment=client.match(/const featured=Number\(event\.tab\)===FEATURED_GIFT_TAB\|\|[\s\S]*?isGiftAnimatedImageMedia\(verifiedAnimation\)\);/);
  assert.ok(assignment,'special animated gift must be eligible for featured playback');
  assert.match(client,/const verifiedAnimation=verifiedMediaUrl\(event\.animation_url\);/);
  const expression=assignment[0].replace(/^const featured=/,'').replace(/;$/,'');
  const testFeature=new Function('event','FEATURED_GIFT_TAB','isVideoMedia',
    'isGiftAnimatedImageMedia','verifiedAnimation','return '+expression);
  const isVideoMedia=v=>/\.(mp4|webm)(?:[?#]|$)/i.test(v||'');
  const isGiftAnimatedImageMedia=v=>/\.(gif|webp)(?:[?#]|$)/i.test(v||'');
  const cases=[
    {tab:0,gift_group:'special',url:'https://cdn.example/real-rocket.gif',expected:true},
    {tab:0,gift_group:'special',url:'https://cdn.example/proposal.webp',expected:true},
    {tab:0,gift_group:'special',url:'https://cdn.example/crown.webm',expected:true},
    {tab:0,gift_group:'regular',url:'https://cdn.example/legacy.gif',expected:false},
    {tab:0,gift_group:'special',url:'',expected:false},
    {tab:1,gift_group:'luxury',url:'',expected:true},
    {tab:0,gift_group:'regular',url:'https://cdn.example/car.mp4',expected:true}
  ];
  for(const c of cases){
    assert.equal(Boolean(testFeature({tab:c.tab,gift_group:c.gift_group},1,
      isVideoMedia,isGiftAnimatedImageMedia,c.url)),c.expected,JSON.stringify(c));
  }
  assert.match(client,/const gifOrWebp=box\.querySelector\('img\.sh-gift-animation-image'\)/);
  assert.match(client,/queueGiftPresentation\(frame,event,featured\)/);
  assert.match(client,/if\(shownGiftEvents\.has\(id\)\)return;/);
});
test('server-verified gift gallery previews actual GIF/WebP, not an old icon',()=>{
  assert.match(client,/const verifiedAnimation=verifiedMediaUrl\(gift\.animation_url\)/);
  assert.match(client,/const animationThumb=!cover&&gift\.gift_group==='special'&&\s*isGiftAnimatedImageMedia\(verifiedAnimation\)/);
  assert.match(client,/animationThumb\?'<img loading="lazy" decoding="async" src="'\+animationThumb/);
  assert.match(client,/const cover=imageSafe\(gift\.image_url\)/);
  assert.match(client,/const hasVideo=!!imageSafe\(gift\.animation_url\)/);
  assert.equal(sources.staging_gift_activation_approved,false);
});
