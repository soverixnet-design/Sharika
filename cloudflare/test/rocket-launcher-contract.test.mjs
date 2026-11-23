import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const src=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
const server=src('cloudflare/src/index.mjs');
const rocket=src('cloudflare/src/rocket-event.mjs');
const migration=src('cloudflare/migrations/0120_five_level_rocket_event.sql');
const client=src('android-staging/staging-connection.js');
const native=src('android-staging/app/src/main/java/com/soverixnet/sharika/SharikaActivity.java');
const room=src('app/royal-room-ui.js');
const css=src('app/royal-room-ui.css');
const admin=src('admin/connection.js');
const config=JSON.parse(src('cloudflare/wrangler.jsonc'));

test('rocket gifts are server-settled, staging-only and idempotent',()=>{
  assert.match(server,/!selfGift&&gift\.tab!==2/);
  assert.match(server,/statements\.push\(rocketGiftContribution\(env\.DB,uid,requestId\)\)/);
  assert.match(server,/env\.SHARIKA_ROCKET_STAGING_ENABLED==='true'/);
  assert.match(server,/env\.SHARIKA_COINS_CASH_REDEEMABLE==='false'/);
  assert.match(rocket,/INSERT OR IGNORE INTO sharika_rocket_contributions/);
  assert.match(migration,/transaction_id INTEGER PRIMARY KEY REFERENCES sharika_gift_transactions/);
  assert.match(migration,/CREATE TRIGGER IF NOT EXISTS sharika_rocket_contribute/);
  assert.equal(config.name,'sharika-api-staging');
  assert.equal(config.vars.SHARIKA_ROCKET_STAGING_ENABLED,'false');
  assert.equal(config.vars.SHARIKA_COINS_CASH_REDEEMABLE,'false');
});
test('five ordered launch milestones and immutable one-time award ledger',()=>{
  for(let i=1;i<=5;i++){
    assert.match(migration,new RegExp('s\\.target_'+i));
    assert.match(migration,new RegExp('s\\.reward_'+i));
  }
  assert.match(migration,/PRIMARY KEY\(launch_id,auth_uid\)/);
  assert.match(migration,/CREATE TRIGGER IF NOT EXISTS sharika_rocket_award_credit/);
  assert.match(migration,/rocket_event_reward/);
  assert.match(migration,/rocket_award_immutable/);
  assert.match(rocket,/settleExpiredRocketLaunches/);
  assert.match(rocket,/ROW_NUMBER\(\) OVER/);
});
test('server-authenticated claim, room join and Play build denial',()=>{
  assert.match(server,/handleRocketApp/);
  assert.match(server,/handleRocketAdmin/);
  assert.match(rocket,/join_room_first/);
  assert.match(rocket,/rocket_claim_closed/);
  assert.match(rocket,/rocket_claim_full_or_closed/);
  assert.match(native,/\/api\/v1\/rocket\/announcements/);
  assert.match(native,/\/api\/v1\/rocket\/launches/);
  assert.match(native,/royal-ace\|lucky-box\|events\|rocket\|role-applications/);
  assert.match(client,/function navigateToRocketRoom/);
  assert.match(client,/window\.openRoom\(verified\)/);
  assert.match(client,/rocketGlobalBannerStyle/);
});
test('animated rocket rises, waits, leaves; banner carousel remains independent',()=>{
  assert.match(room,/function showRocketFlight/);
  assert.match(room,/starts\+2000/);
  assert.match(room,/current==='hold'/);
  assert.match(room,/showRocket:showRocketFlight/);
  assert.match(css,/@keyframes shRocketRise/);
  assert.match(css,/@keyframes shRocketDepart/);
  assert.match(css,/pointer-events:none/);
  assert.match(admin,/P\.rocket=async function/);
  assert.match(admin,/P\.roomBanners=async function/);
  assert.match(client,/pollRocketAnnouncements/);
});
