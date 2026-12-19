import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const source=readFileSync(new URL('./staging-connection.js',import.meta.url),'utf8');

test('verified room gift picker intercepts toolbar and seat-menu actions',()=>{
  assert.match(source,/frame\.giftSheet\s*=\s*function\s*\(\)\s*\{\s*void openVerifiedGiftBox\(null\)/);
  assert.match(source,/addEventListener\('click'[\s\S]{0,500}#bGift,\[data-a="gf"\][\s\S]{0,500}stopImmediatePropagation\(\)[\s\S]{0,500}openVerifiedGiftBox\(null\)/);
});

test('gift catalog tab values are normalized before category filtering',()=>{
  assert.match(source,/map\(g=>\(\{\.\.\.g,tab:Number\(g\.tab\)\}\)\)\.filter\(g=>g\.tab===0\|\|g\.tab===1/);
});

test('gift catalog remains visible when the room member roster request fails',()=>{
  const start=source.indexOf('async function openVerifiedGiftBox');
  const end=source.indexOf('    function appendGiftChatReceipt',start);
  assert.ok(start>0&&end>start,'verified gift box loader must exist');
  const loader=source.slice(start,end);
  assert.match(loader,/Promise\.allSettled\(\[/);
  assert.match(loader,/if\(catalogResult\.status!=='fulfilled'\)throw catalogResult\.reason/);
  assert.match(loader,/const roomRoster=rosterUnavailable\?\{members:\[\]\}:rosterResult\.value/);
  assert.match(loader,/rosterUnavailable\?'Member list unavailable · retrying…':'No verified room members online'/);
  assert.match(loader,/rosterUnavailable=false;rosterFromSnapshot\(next\)/);
});

test('gift catalog rejects an admin-page URL or video file as a poster',()=>{
  const start=source.indexOf('  function isVideoMedia(value){');
  const end=source.indexOf('  function cosmeticMedia(item){',start);
  assert.ok(start>0&&end>start,'gift media helpers must exist');
  const helper=source.slice(start,end);
  const context={
    URL,
    verifiedMediaUrl(value){
      if(typeof value!=='string'||value.length>500)return '';
      try{const url=new URL(value);return url.protocol==='https:'&&!url.username&&!url.password?url.href:'';}
      catch(_){return '';}
    },
    window:{SharikaLicensedGiftArt:{posterFor(){return '';}}}
  };
  const media=runInNewContext(helper+';({giftCatalogPoster,giftAnimationUrl})',context);
  assert.equal(media.giftCatalogPoster({
    id:200031,image_url:'https://sharika-admin-staging.soverixnet.workers.dev/admin/?v=1',
    animation_url:'https://sharika-admin-staging.soverixnet.workers.dev/admin/?v=1'
  }),'');
  assert.equal(media.giftCatalogPoster({
    id:200032,image_url:'https://sharika-api-staging.soverixnet.workers.dev/api/v1/media/gift.mp4',
    animation_url:'https://sharika-api-staging.soverixnet.workers.dev/api/v1/media/gift.mp4'
  }),'');
  assert.equal(media.giftAnimationUrl({
    animation_url:'https://sharika-api-staging.soverixnet.workers.dev/api/v1/media/gift.mp4'
  }),'https://sharika-api-staging.soverixnet.workers.dev/api/v1/media/gift.mp4');
  assert.equal(media.giftAnimationUrl({
    animation_url:'https://sharika-admin-staging.soverixnet.workers.dev/admin/?v=1'
  }),'');
});
