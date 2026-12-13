const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const repo = path.resolve(__dirname, '..');
const imageUrl = 'https://sharika-api-staging.soverixnet.workers.dev/api/v1/banners/1/image?v=2';
const imageBanner = {
  id: 12, published: true, status: 'live', banner_id: 1, title: 'CP Friend Star', subtitle: 'Extra subtitle', emoji: '🎉',
  color_a: '#112233', color_b: '#445566', action: 'recharge', banner_image_url: new URL(imageUrl).pathname + '?v=2'
};

function renderStagingBanner(rows) {
  const src = fs.readFileSync(path.join(__dirname, 'staging-connection.js'), 'utf8');
  const start = src.indexOf('function verifiedBannerImageUrl(');
  const end = src.indexOf('async function refreshVerifiedBanners()', start);
  assert.ok(start > 0 && end > start, 'verified banner renderer must exist');
  const elements = {ban: {innerHTML: ''}, dots: {innerHTML: ''}};
  const context = {
    playStoreMode: false,
    window: {CFG: {}},
    document: {getElementById(id) {return elements[id]}, createElement() {return {}},
      head: {appendChild() {}}},
    sellerEscape(v) {return String(v).replace(/[&<>"']/g, c => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[c])}
  };
  vm.runInNewContext(src.slice(start, end) + '\nrenderVerifiedBanners([],rows);',
    {...context, rows});
  return elements.ban.innerHTML;
}

test('staging photo banners show only the original artwork', () => {
  const html = renderStagingBanner([imageBanner,{...imageBanner,id:88,title:"Weekly Event",scoring_mode:"gift_points"}]);
  assert.match(html, /class="slide slide--image"/);
  assert.match(html, /class="banner-art"/);
  assert.match(html, /object-fit|loading="eager"/);
  assert.doesNotMatch(html, /<b>|<small>|<i>|linear-gradient|rgba\(/);
  assert.match(html, /aria-label="CP Friend Star"/);
});

test('text-only banners retain their title, subtitle and action card', () => {
  const html = renderStagingBanner([{...imageBanner, banner_image_url: null}]);
  assert.match(html, /<b>CP Friend Star<\/b><small>🔴 Live now · Tap for event ranking and rewards<\/small>/);
  assert.match(html, /linear-gradient\(135deg/);
  assert.doesNotMatch(html, /banner-art|slide--image/);
});

test('original carousel also omits image-overlay text and light effects', () => {
  const html = fs.readFileSync(path.join(repo, 'app/index.html'), 'utf8');
  const baseCss = html.slice(html.indexOf('.slide.slide--image'), html.indexOf('@keyframes fl'));
  const goldCss = fs.readFileSync(path.join(repo, 'app/golden-home.css'), 'utf8');
  assert.match(baseCss, /\.slide\.slide--image::after\{content:none\}/);
  assert.match(baseCss, /object-fit:contain/);
  assert.match(goldCss, /\.slide\.slide--image::after \{ content: none; \}/);
  assert.match(html, /b\.img\s*\?'<div class="slide slide--image"/);
  assert.doesNotMatch(html.slice(html.indexOf('applyAdmin();$("ban").innerHTML'),
    html.indexOf('$("dots").innerHTML')), /rgba\(0,0,0,\.6\)/);
});

test('unpublished or unrelated campaigns stay hidden', () => {
  const html=renderStagingBanner([{...imageBanner,published:false},{...imageBanner,id:99,title:'Unrelated'}]);
  assert.match(html,/CP Friend Star.*Weekly Star/);
  assert.doesNotMatch(html,/Unrelated|banner-art/);
});
test('a mismatched banner ID cannot supply the campaign artwork', () => {
  const html=renderStagingBanner([{...imageBanner,banner_id:3}]);
  assert.match(html,/CP Friend Star/);
  assert.doesNotMatch(html,/banner-art/);
});

test('only two Star cards survive duplicates and changing server IDs',()=>{
  const src=fs.readFileSync(path.join(__dirname,'staging-connection.js'),'utf8');
  const ctx={window:{CFG:{}},document:{getElementById(){},createElement(){return {}},head:{appendChild(){}}},rows:[
    {...imageBanner,id:91,status:'ended',title:'Weekly Star',scoring_mode:'gift_points'},
    {...imageBanner,id:92,title:'Weekly Event',scoring_mode:'gift_points',banner_id:2},
    {...imageBanner,id:14,title:'CP Event'}, {...imageBanner,id:12,title:'Summer Festival'}
  ],showStarEvents:kind=>ctx.opened.push(kind),opened:[]};
  vm.runInNewContext(src.slice(src.indexOf('function verifiedBannerImageUrl('),src.indexOf('async function refreshVerifiedBanners()'))+
    '\nrenderVerifiedBanners([],rows);\n'+src.slice(src.lastIndexOf('  window.showSharikaEvent=async function(id)'),src.lastIndexOf('  window.showWeeklyStarEvent=async function')),ctx);
  assert.deepEqual(Array.from(ctx.window.CFG.banners,b=>b.event_id),['cp','weekly']);
  assert.equal(ctx.window.CFG.banners[1].img,null);
  for(const id of ['cp','weekly',92,14])ctx.window.showSharikaEvent(id);
  assert.deepEqual(ctx.opened,['cp','weekly','weekly','cp']);
});
