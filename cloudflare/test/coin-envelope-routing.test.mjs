import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
const worker=read('../src/index.mjs');
const handler=read('../src/coin-envelope.mjs');
const coordinator=read('../src/voice-room.mjs');
const app=read('../../app/royal-room-ui.js');
const native=read('../../android-staging/app/src/main/java/com/soverixnet/sharika/SharikaActivity.java');
const client=read('../../android-staging/staging-connection.js');
const migration=read('../migrations/0110_coin_envelope_escrow.sql');
const admin=read('../../admin/connection.js');

test('virtual coin packets are separate from practice points and gated by explicit environment',()=>{
  assert.match(worker,/if\(kind==='coin-envelope'\)/);
  assert.match(worker,/env\.SHARIKA_COINS_CASH_REDEEMABLE!=='false'/);
  assert.match(worker,/playVirtualOnly\(env\)/);
  assert.match(worker,/if\(!member\)return fail\('join_room_first',403,cors\)/);
  assert.match(worker,/handleCoinEnvelope\(\{/);
  assert.match(handler,/coin_packet_disabled/);
  assert.match(migration,/INSERT OR IGNORE INTO sharika_coin_packet_settings\(id,enabled\) VALUES\(1,0\)/);
  assert.match(native,/\/tools\/coin-envelope\$/);
});

test('D1 triggers must debit before send, credit only after a serialized claim and refund unused coins once',()=>{
  assert.match(migration,/TRIGGER IF NOT EXISTS sharika_coin_packet_send_settle/);
  assert.match(migration,/coins=coins-NEW\.total_coins/);
  assert.match(migration,/TRIGGER IF NOT EXISTS sharika_coin_packet_claim_settle/);
  assert.match(migration,/coins=coins\+NEW\.coins/);
  assert.match(migration,/TRIGGER IF NOT EXISTS sharika_coin_packet_refund_settle/);
  assert.match(migration,/coin_packet_refund/);
  assert.match(handler,/claim_request_id/);
  assert.match(handler,/settleExpiredCoinPackets/);
  assert.match(worker,/response\.status===201/);
  assert.match(worker,/packet\.round_id\+':'\+result\.action/);
  assert.match(worker,/settleExpiredCoinPackets\(env\.DB,Date\.now\(\),60\)/);
});

test('only server-settled coin notices can reach live app and open verified source room',()=>{
  assert.match(coordinator,/coin_packet_sent','coin_packet_claimed/);
  assert.match(coordinator,/practice_only:!coinPacket/);
  assert.match(client,/event\.currency!=='coins'/);
  assert.match(client,/openCoinEnvelope/);
  assert.match(app,/Coin Lucky Bag/);
  assert.match(app,/openCoinEnvelope:\(\)=>window\.SharikaOpenCoinEnvelope/);
  assert.match(app,/coinPacket\?' virtual coins':' practice points'/);
  assert.match(app,/Coin Lucky Bag is disabled by admin/);
});

test('wallet retries and committed packet responses stay idempotent',()=>{
  assert.match(handler,/view\(db,roomId,uid,body\.request_id\)/);
  assert.match(handler,/view\(db,roomId,uid,body\.packet_id\)/);
  assert.match(handler,/\(\? IS NULL OR p\.packet_id=\?\)/);
  assert.match(app,/let coinPacketPending=null/);
  assert.match(app,/coinPacketPending\.request_id/);
  assert.match(app,/if\(coinPacket\)coinPacketPending=null/);
});

test('source room winner chat uses the verified post-credit coin amount only',()=>{
  assert.match(worker,/result\.action==='claim'/);
  assert.match(worker,/\.roomChatCoinPacketWinner\(\{/);
  assert.match(coordinator,/roomChatCoinPacketWinner\(event\)/);
  assert.match(coordinator,/system-coin-win:/);
  assert.match(coordinator,/Lucky Bag reward: I received /);
});

test('only a verified Super Admin can alter staging packet limits',()=>{
  assert.match(worker,/path==='\/api\/v1\/admin\/coin-envelope'/);
  assert.match(worker,/role='super'/);
  assert.match(worker,/coin_envelope_settings/);
  assert.match(admin,/P\.coinEnvelope=async function/);
  assert.match(admin,/api\('POST','coin-envelope'/);
});
