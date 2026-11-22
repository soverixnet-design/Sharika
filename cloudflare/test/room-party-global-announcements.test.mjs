import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,statSync} from 'node:fs';

const load=relative=>readFileSync(new URL(relative,import.meta.url),'utf8');
const worker=load('../src/index.mjs');
const coordinator=load('../src/voice-room.mjs');
const client=load('../../android-staging/staging-connection.js');
const room=load('../../app/royal-room-ui.js');
const native=load('../../android-staging/app/src/main/java/com/soverixnet/sharika/SharikaActivity.java');
const gradle=load('../../android-staging/app/build.gradle');

test('only authenticated successful packet sends and claims reach global announcements',()=>{
  const action=worker.slice(worker.indexOf("if(parts.length===6 && action==='tools'"),
    worker.indexOf("if(kind==='pk'||kind==='mic-pk')",worker.indexOf("if(parts.length===6 && action==='tools'")));
  assert.ok(action.indexOf("if(result.error)return fail")<
    action.indexOf("roomPartyGlobalPublish(event)"));
  assert.match(action,/kind==='red-envelope'&&!result\.duplicate/);
  assert.match(action,/\['send','claim'\]\.includes\(body\.action\)/);
  assert.match(action,/roomId\+':'\+packet\.round_id\+':'\+body\.action\+':'\+actorId/);
  assert.match(action,/const claimant=packet\.players\?\.find\(p=>p\.id===actorId\)/);
  assert.doesNotMatch(action,/coins_debited\s*[+\-*]?=/);
});

test('global feed is read-only, authenticated and does not reveal wallet data',()=>{
  assert.match(worker,/path==='\/api\/v1\/room-party\/announcements'&&request\.method==='GET'/);
  assert.match(worker,/await assertActive\(env\.DB,uid\);\s*if\(!env\.VOICE_ROOMS\)/);
  assert.match(native,/path\.equals\("\/api\/v1\/room-party\/announcements"\)\) return method\.equals\("GET"\)/);
  assert.match(coordinator,/CREATE TABLE IF NOT EXISTS room_party_global_events/);
  assert.match(coordinator,/event_key TEXT NOT NULL UNIQUE/);
  assert.match(coordinator,/roomPartyGlobalList\(\)/);
  assert.match(coordinator,/ORDER BY id DESC LIMIT 80/);
  assert.doesNotMatch(coordinator.slice(
    coordinator.indexOf('roomPartyGlobalPublish(event)'),
    coordinator.indexOf('roomPartyRead(kind,viewerId=')),
    /UPDATE sharika_wallet|INSERT INTO sharika_wallet|coins_debited=/i);
});

test('all views show only verified banners with a room join action',()=>{
  assert.match(client,/api\('GET','\/room-party\/announcements'\)/);
  assert.match(client,/event\.practice_only!==true/);
  assert.match(client,/button\.onclick=\(\)=>\{button\.remove\(\);navigateToPacketRoom\(item\);\}/);
  assert.match(client,/api\('GET','\/rooms\/search\?q='\+encodeURIComponent\(roomId\)\)/);
  assert.match(client,/await window\.openRoom\(verified\)/);
  assert.match(client,/joinedRoom!==window\.cur/);
  assert.match(client,/const action=String\(event\.kind\)\.startsWith\('coin_packet_'\)/);
  assert.match(client,/frame\.SharikaRoomPremium\[action\]\(\)/);
});

test('the new design uses the requested source icon atlas without a wallet charge',()=>{
  const atlas=new URL('../../app/red-packet-sprites.webp',import.meta.url);
  assert.ok(statSync(atlas).size>4000);
  assert.match(gradle,/from\(rootProject\.file\('\.\.\/app\/red-packet-sprites\.webp'\)\)/);
  for(const token of ['sh-packet-one','sh-packet-pair','sh-packet-stack',
    'sh-packet-pile','sh-packet-envelope-icon','sh-packet-help-icon']){
    assert.ok(room.includes(token),token);
  }
  assert.match(room,/Number of Recipients/);
  assert.match(room,/function refreshPacketShortcut\(\)/);
  assert.match(room,/positionPacketShortcut\(\)/);
  assert.match(room,/window\.SharikaOpenRedEnvelope=/);
  assert.match(room,/openRedEnvelope:\(\)=>window\.SharikaOpenRedEnvelope/);
  assert.match(room,/no wallet debit, coin return or cash prizes/i);
});
