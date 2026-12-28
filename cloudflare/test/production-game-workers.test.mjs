import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
const wallet=read('../workers/star-games-wallet-production.mjs');
const adapter=read('../workers/monkey-greedy-adapter-production.mjs');
const unified=read('../../hosted-game-center/workers/sharika-games-unified-production.mjs');
const walletConfig=JSON.parse(read('../wrangler.star-games-wallet.production.jsonc'));
const adapterConfig=JSON.parse(read('../wrangler.monkey-greedy-adapter.production.jsonc'));
const unifiedConfig=JSON.parse(read('../../hosted-game-center/wrangler.unified.production.jsonc'));

test('Production wallet Worker is isolated and cannot issue demo or dev tickets',()=>{
  for(const origin of ['sharika-api-staging.soverixnet.workers.dev','games-private-staging.sharika.app',
    'sharika-private-center-staging.soverixnet.workers.dev','star-games-wallet-staging.soverixnet.workers.dev'])
    assert.equal(wallet.includes(origin),false,origin+' must not appear in Production Worker source');
  assert.equal(wallet.includes('/api/new-games/demo-ticket'),false);
  assert.equal(wallet.includes('/api/new-games/dev-ticket'),false);
  assert.match(wallet,/worker: "star-games-wallet-production"/);
  assert.match(wallet,/public_game_access: false/);
  assert.match(wallet,/clean\.startsWith\("\/games\/greedy\/"\) \? "greedy\/" \+ clean\.slice\(14\)/);
});

test('Production Monkey Greedy adapter targets only the Production wallet Worker',()=>{
  assert.match(adapter,/star-games-wallet-production\.soverixnet\.workers\.dev/);
  assert.doesNotMatch(adapter,/star-games-wallet-staging|staging: true/);
  assert.match(adapter,/environment: "production"/);
});

test('Production unified host calls Production API, wallet and original asset Worker',()=>{
  assert.match(unified,/sharika-api-production\.soverixnet\.workers\.dev/);
  assert.match(unified,/star-games-wallet-production\.soverixnet\.workers\.dev/);
  assert.match(unified,/sharika-games-demo-18\.soverixnet\.workers\.dev/);
  assert.match(unified,/demoCoins:false/);
  assert.match(unified,/productionWalletIsolated:true/);
  assert.doesNotMatch(unified,/sharika-api-staging|games-private-staging|star-games-wallet-staging/);
  assert.doesNotMatch(unified,/productionWalletUntouched:true/);
});

test('Production game Worker configs use only Production D1, R2 and service targets',()=>{
  assert.equal(walletConfig.name,'star-games-wallet-production');
  assert.equal(walletConfig.d1_databases[0].database_id,'32768e12-a572-4832-a82a-32f354d9fe00');
  assert.equal(walletConfig.d1_databases[0].migrations_dir,'migrations/production-games');
  assert.equal(walletConfig.d1_databases[1].database_id,'44425c0a-c691-4e39-a11a-a6e29089d1a3');
  assert.equal(walletConfig.vars.SHARIKA_ENV,'production');
  assert.equal(walletConfig.vars.GAME_ORIGIN,'https://star-games-wallet-production.soverixnet.workers.dev');
  assert.equal(walletConfig.r2_buckets.every(x=>!x.bucket_name.includes('staging')),true);
  assert.deepEqual(walletConfig.services.map(x=>x.service).sort(),
    ['monkey-greedy-adapter-production','sharika-api-production'].sort());
  assert.equal(adapterConfig.name,'monkey-greedy-adapter-production');
  assert.equal(adapterConfig.d1_databases[0].database_id,'44425c0a-c691-4e39-a11a-a6e29089d1a3');
  assert.equal(adapterConfig.services[0].service,'star-games-wallet-production');
  assert.equal(unifiedConfig.name,'sharika-games-unified-production');
  assert.deepEqual(unifiedConfig.services.map(x=>x.service).sort(),
    ['sharika-games-demo-18','sharika-api-production','star-games-wallet-production'].sort());
});

test('Android direct release uses Production origins while Google Play stays gated',()=>{
  const gradle=read('../../android-staging/app/build.gradle');
  const activity=read('../../android-staging/app/src/main/java/com/soverixnet/sharika/SharikaGameCenterActivity.java');
  const bridge=read('../../android-staging/app/src/main/java/com/soverixnet/sharika/SharikaHostedGameBridge.java');
  const app=read('../../hosted-game-center/web/app.js');
  assert.match(gradle,/direct\s*\{/);
  assert.match(gradle,/buildConfigField 'boolean', 'SHARIKA_PLAY_BUILD', 'false'/);
  assert.match(gradle,/https:\/\/sharika-api-production\.soverixnet\.workers\.dev/);
  assert.match(gradle,/https:\/\/sharika-private-center-production\.soverixnet\.workers\.dev/);
  assert.match(gradle,/https:\/\/star-games-wallet-production\.soverixnet\.workers\.dev/);
  assert.match(gradle,/https:\/\/sharika-games-unified-production\.soverixnet\.workers\.dev/);
  assert.match(gradle,/buildConfigField 'boolean', 'SHARIKA_PLAY_BUILD', 'true'/);
  assert.match(activity,/BuildConfig\.SHARIKA_PRIVATE_CENTER_ORIGIN/);
  assert.match(activity,/boolean productionPair/);
  assert.match(bridge,/BuildConfig\.SHARIKA_GAME_ASSET_ORIGIN/);
  assert.doesNotMatch(bridge,/sharika-private-center-staging\.soverixnet\.workers\.dev/);
  assert.match(app,/STAR_GAME_ASSET_ORIGIN=IS_PROD_HOST\?'https:\/\/star-games-wallet-production\.soverixnet\.workers\.dev'/);
});
