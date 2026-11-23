import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read=path=>readFileSync(new URL(path,import.meta.url),'utf8');
const markup=read('../web/index.html');
const css=read('../web/style.css');
const logic=read('../web/app.js');
const builder=read('../scripts/build.mjs');
const native=read('../../android-staging/app/src/main/java/com/soverixnet/sharika/SharikaGameCenterActivity.java');
const main=read('../../android-staging/app/src/main/java/com/soverixnet/sharika/SharikaActivity.java');
const adapter=read('../../android-staging/staging-connection.js');
const backend=read('../../cloudflare/src/admin.mjs');

test('Royal Spotlight contains three real leaderboard slots, not marketing categories',()=>{
  const hero=markup.slice(markup.indexOf('id="royal-hero"'),markup.indexOf('id="hot-section"'));
  assert.match(hero,/game-top-three/);
  for(const period of ['daily','weekly','monthly'])
    assert.ok(hero.includes('data-ranking-period="'+period+'"'));
  for(const stale of ['POPULAR','FEATURED','NEW'])assert.ok(!hero.includes(stale));
  assert.match(logic,/for\(let rank=1;rank<=3;rank\+\+\)/);
});

test('top three uses only settled, server-side all-game winning data',()=>{
  assert.match(logic,/\/api\/v1\/rankings\?kind=games&period='\+period/);
  assert.match(logic,/verified_game_win_ledger/);
  assert.match(backend,/kind==='games'/);
  assert.match(backend,/sharika_wallet_ledger l/);
  assert.match(backend,/AND l.delta>0/);
  assert.match(backend,/l.reason IN/);
  for(const reason of [
    'game_win','original_game_win','greedy_wheel_win','gaddy_game_win',
    'fruit_royale_win','cleopatra_win','food_deluxe_win',
    'greedy_classic_win','royal_ace_win','royal_slots_win'
  ])assert.ok(backend.includes("'"+reason+"'"),'Ranking omitted verified game win '+reason);
  assert.match(logic,/!bridge.*Verified rankings in Sharika app only/);
});

test('ranking cards show name and flag, not the ID, and use verified equipped frames',()=>{
  assert.match(logic,/const name=String\(person\?\.name\|\|leader\.name/);
  assert.match(logic,/const flag=rankFlag\(person\?\.country\)/);
  assert.match(logic,/const art=rankFrame\(person\?\.frame_style\|\|leader\.frame_style\)/);
  assert.match(logic,/className='hero-rank-frame'/);
  assert.match(logic,/className='hero-rank-avatar'/);
  assert.ok(logic.includes("'/api/v1/users/'+x.public_id"),'User identity must be fetched from the verified API');
  assert.ok(!/node\.append\([^\n]*public_id/.test(logic));
  assert.match(css,/hero-rank-name/);
  assert.match(css,/hero-rank-flag/);
});

test('no fake players are printed when fewer than three users have settled wins',()=>{
  assert.match(logic,/label.textContent='No ranked player'/);
  assert.match(logic,/Number\(x.total\)>0/);
  assert.match(logic,/users\[rank-1\]/);
  assert.ok(logic.includes('Rankings could not load · Retry'));
});

test('native profile navigation is strict main-frame and isolated',()=>{
  assert.match(native,/request\.isForMainFrame\(\) && "sharika-app"\.equals\(uri\.getScheme\(\)\)/);
  assert.match(native,/"profile"\.equals\(uri\.getHost\(\)\)/);
  assert.match(native,/SITE_ORIGIN\.equals/);
  assert.match(native,/publicId\.matches\("\[0-9\]\{8\}"\)/);
  assert.match(native,/Intent\.FLAG_ACTIVITY_CLEAR_TOP \| Intent\.FLAG_ACTIVITY_SINGLE_TOP/);
  assert.match(main,/openRankedGameProfile\(intent\)/);
  assert.match(adapter,/window\.sharikaOpenGameRankedProfile=publicId/);
});

test('only first-party frame art is bundled, not remote untrusted user paths',()=>{
  assert.match(builder,/mkdirSync\(join\(dist,'frames','sharika-premium'\)/);
  assert.match(builder,/missing_rank_frame_asset/);
  assert.match(builder,/club-lux-/);
  assert.match(logic,/^\s*function rankFrame\(style\)/m);
  assert.match(css,/hero-rank-frame/);
});

test('duplicate website header is hidden without hiding game tiles',()=>{
  assert.match(css,/\.app-surface:not\(\.room-mode\) \.app-toolbar\{display:none!important\}/);
  assert.match(css,/\.premium-browser body:not\(\.is-playing\)>header\{display:none!important\}/);
  assert.match(markup,/id="hot-section"/);
  assert.match(markup,/id="games"/);
});

test('ranking periods are selected from server data without stale-tab overwrite',()=>{
  assert.match(logic,/rankingPeriodNames=\{daily:'Daily',weekly:'Weekly',monthly:'Monthly'\}/);
  assert.match(logic,/board\?\.period!==period/);
  assert.match(logic,/version!==rankLoadVersion/);
  assert.match(logic,/rankLastLoadedAt=Date\.now\(\)/);
  assert.match(logic,/renderTopThree\(users,\[\],period\)/);
  assert.match(logic,/rankCard\(rank,users\[rank-1\],people\[rank-1\],period\)/);
  assert.match(css,/\.game-ranking-period button\[aria-pressed="true"\]/);
});

test('game cards and server entitlements do not wait on slow avatar or optional website link',()=>{
  assert.match(logic,/const manifestTask=bridge\?call\('GET','\/api\/v1\/center\/manifest'\)/);
  assert.match(logic,/const response=await fetch\('\/api\/catalog'/);
  assert.match(logic,/const manifestResult=await manifestTask/);
  assert.doesNotMatch(logic,/await profileTask/);
  assert.match(logic,/if\(privateHost\)\{\s*\/\/ Optional website navigation/);
  // Authenticated manifest remains mandatory. A slow profile request may
  // never accidentally publish an unpublished game or enable demo wagering.
  assert.match(logic,/if\(!manifestResult\?\.ok\)throw/);
  assert.match(logic,/games=games\.filter\(x=>visible\.has\(x\.id\)\)/);
});
