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

test('real verified Gift Box uses licensed poster fallback, not legacy .gf cards', () => {
  const giftUI = fs.readFileSync(path.join(root, 'staging-connection.js'), 'utf8');
  assert.match(gradle, /src="\.\/licensed-gift-art\.js"/);
  assert.match(gradle, /from\(rootProject\.file\('licensed-gift-art\.js'\)\)/);
  assert.match(giftUI, /const cover=giftCatalogPoster\(gift\)/);
  assert.match(giftUI, /const poster=giftCatalogPoster\(gift\)/);
  const vm=require('node:vm');
  const start=giftUI.indexOf('  function giftCatalogPoster(');
  const end=giftUI.indexOf('  function isVideoMedia(',start);
  const poster=vm.runInNewContext(giftUI.slice(start,end)+';giftCatalogPoster',{
    window:{SharikaLicensedGiftArt:require('./licensed-gift-art.js')},
    verifiedMediaUrl:value=>value||''
  });
  const animation_url='https://raw.githubusercontent.com/soverixnet-design/Sharika/example/media/special-gifts/rocket-launch.webm';
  assert.equal(poster({id:18,name:'Rocket'}),'./sharika-licensed-gifts/rocket.svg');
  assert.equal(poster({id:200009,name:'Rocket Launch',animation_url}),'./event-stars/assets/rocket-launch.webp');
  const image_url='https://cdn.example/updated.webp';
  assert.equal(poster({id:200009,name:'Rocket Launch',animation_url,image_url}),image_url);
  assert.ok(fs.statSync(path.join(root,'app/src/main/assets/event-stars/assets/rocket-launch.webp')).size>0);
  assert.match(giftUI, /card\.className='sh-gb-card'/);
  assert.match(giftUI, /'\/gifts'/);
  assert.doesNotMatch(script, /fetch\(|sendGift\s*\(|S\.coins\s*=/);
});

test('poster mapping is exact, does not invent gifts, and never replaces verified media', () => {
  const {posterFor}=require('./licensed-gift-art.js');
  for(const [name,file] of Object.entries({
    'Rose':'rose.svg','Heart':'heart.svg','Ring':'ring.svg',
    'Diamond':'diamond.svg','Rocket':'rocket.svg','Royal Crown':'crown.svg'
  })){
    assert.equal(posterFor({name}), './sharika-licensed-gifts/' + file);
  }
  assert.equal(posterFor({name:'Unlisted Super Gift'}), '');
  assert.equal(posterFor({name:'Royal Crown', image_url:'https://cdn.example/crown.png'}), '');
  assert.equal(posterFor({name:'Rocket', animation_url:'https://cdn.example/rocket.webm'}), '');
  assert.equal(posterFor(null), '');
});
