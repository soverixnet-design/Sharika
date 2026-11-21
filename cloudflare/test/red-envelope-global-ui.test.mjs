import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=(location)=>readFileSync(new URL(location,import.meta.url),'utf8');
const worker=read('../src/index.mjs');
const coordinator=read('../src/voice-room.mjs');
const adapter=read('../../android-staging/staging-connection.js');
const native=read('../../android-staging/app/src/main/java/com/soverixnet/sharika/SharikaActivity.java');
const room=read('../../app/royal-room-ui.js');
const party=read('../src/room-party-games.mjs');

test('authenticated global practice Red Envelope feed has exact native GET route',()=>{
  assert.match(worker,/path==='\/api\/v1\/room-party-broadcasts'&&request.method==='GET'/);
  assert.match(worker,/await assertActive\(env.DB,uid\)/);
  assert.match(worker,/roomPresence\(env\)\.roomPartyBroadcastList\(\)/);
  assert.match(native,/path.equals\("\/api\/v1\/room-party-broadcasts"\)\) return method.equals\("GET"\)/);
  assert.doesNotMatch(native,/method.equals\("POST"\).*room-party-broadcasts/);
});

test('only committed room send/claim actions create broadcast events',()=>{
  assert.match(worker,/kind==='red-envelope'&&!result.duplicate/);
  assert.match(worker,/roomPartyBroadcastPush\(\{/);
  assert.match(coordinator,/UNIQUE\(room_id,event_type,round_id,actor_id\)/);
  assert.match(coordinator,/INSERT OR IGNORE INTO room_party_broadcasts/);
  assert.match(coordinator,/DELETE FROM room_party_broadcasts WHERE created_at_ms<\?/);
  assert.doesNotMatch(party,/sharika_wallet|wallet_ledger|sharika_gift_events/);
});

test('global packet CTA joins the verified room instead of a fake client room',()=>{
  assert.match(adapter,/api\('GET','\/room-party-broadcasts'\)/);
  assert.match(adapter,/window\.openRoom\(room\)/);
  assert.match(adapter,/window\.__sharikaPendingEnvelopeRoom=targetId/);
  assert.match(adapter,/window\.__sharikaPendingEnvelopeRoom===room.id/);
  assert.match(adapter,/SharikaRoomPremium\?\.openEnvelope\?\.\(\)/);
});

test('source room badge sits above Games banner and obeys actual room state',()=>{
  assert.match(room,/sideGame\.getBoundingClientRect\(\)/);
  assert.match(room,/sh-active-room-envelope/);
  assert.match(room,/view\.loadRoomTool\('red-envelope'\)/);
  assert.match(room,/row\.phase==='active'/);
  assert.match(room,/openEnvelope:\(\)=>openRoomParty\('red-envelope','Red Envelope'\)/);
});

test('reference pink practice panel retains server validated claims and instructions',()=>{
  assert.match(room,/sh-envelope-page/);
  assert.match(room,/FREE PRACTICE · No wallet debit or cash prizes/);
  assert.match(room,/coinChoices=\[1500,5000,8000,15000\]/);
  assert.match(room,/\['random','Random'\],\['ordinary','Ordinary'\]/);
  assert.match(room,/action:'claim'/);
  assert.match(room,/action:'send'/);
  assert.match(room,/No wallet debit, coin refund or cash prize/);
});
