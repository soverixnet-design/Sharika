'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = __dirname;
const audit = JSON.parse(fs.readFileSync(path.join(root,'github-gift-source-quality-review.json'),'utf8'));
const source = JSON.parse(fs.readFileSync(path.join(root,'special-gifts-github-sources.json'),'utf8'));
const planned = JSON.parse(fs.readFileSync(path.join(root,'special-gifts-half-screen-manifest.json'),'utf8'));
const client = fs.readFileSync(path.join(root,'staging-connection.js'),'utf8');

test('each authentic GitHub file has a source-matched, rights-blocked quality review', () => {
  assert.equal(audit.items.length,14);
  assert.deepEqual(new Set(audit.items.map(x=>x.id)),new Set(source.sources.map(x=>x.id)));
  assert.equal(audit.production_ready_count,0);
  assert.equal(source.commercial_publish_approved,false);
  assert.equal(source.staging_gift_activation_approved,false);
  for(const item of audit.items){
    const linked=source.sources.find(x=>x.id===item.id);
    assert.equal(linked.format,item.format,item.id);
    assert.equal(item.active_in_gift_catalog,false,item.id);
    assert.equal(item.media_approved_for_monetized_distribution,false,item.id);
    assert.equal(item.has_verified_alpha,false,item.id);
    assert.equal(item.media_commercial_permission,'not verified',item.id);
    assert.equal(item.half_screen_target_vh,70,item.id);
  }
});
test('no unfinished planned Special Gift becomes buyable or replaces an old one', () => {
  assert.equal(planned.items.length,12);
  assert.ok(planned.items.every(x=>x.active===false&&x.animation_url===null));
  assert.match(client,/max-height:70vh/);
  assert.match(client,/if\(item\.gift_group==='special'&&isGiftAnimatedImageMedia\(animation\)\)/);
});
test('technical inspection flags decoder failures and subpremium sources truthfully',()=>{
  const proposal=audit.items.find(x=>x.id==='royal-proposal');
  assert.equal(proposal.technical_status,'decode_failure');
  const low=audit.items.filter(x=>x.technical_status==='low_res_mobile');
  assert.equal(low.length,6);
  assert.ok(low.every(x=>x.width<400));
  const mp4=audit.items.filter(x=>x.format==='mp4');
  assert.equal(mp4.length,4);
  assert.ok(mp4.every(x=>x.technical_status==='needs_YYEVA_decoder'));
  const svga=audit.items.filter(x=>x.format==='svga');
  assert.equal(svga.length,3);
  assert.ok(svga.every(x=>x.technical_status==='requires_native_SVGA'));
});
