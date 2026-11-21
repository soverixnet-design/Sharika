import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read=path=>readFileSync(new URL(path,import.meta.url),'utf8');
const worker=read('../src/index.mjs');
const coordinator=read('../src/voice-room.mjs');
const ui=read('../../app/royal-room-ui.js');
const bridge=read('../../android-staging/staging-connection.js');
const native=read('../../android-staging/app/src/main/java/com/soverixnet/sharika/SharikaActivity.java');

test('room tools require membership; moderator actions are checked by Worker',()=>{
  assert.match(worker,/parts\.length===6 && action==='tools'/);
  assert.match(worker,/if\(!member\)return fail\('join_room_first',403,cors\)/);
  assert.match(worker,/kind==='counter'&&!moderator/);
  assert.match(worker,/kind==='clean-text'/);
  assert.match(worker,/room_moderator_only/);
  assert.match(worker,/coordinator\.roomToolAct\(kind,uid,publicId\(actor\.public_no\)/);
});

test('room interactions use isolated Durable Object events, rate limits and server randomness',()=>{
  for(const table of ['room_tool_events','room_tool_throttle','room_chat_meta'])
    assert.ok(coordinator.includes(table),table);
  for(const kind of ['counter','wheel','smash-eggs','dice','number','rps'])
    assert.ok(coordinator.includes("'"+kind+"'"),kind);
  assert.match(coordinator,/crypto\.getRandomValues\(new Uint32Array\(1\)\)/);
  assert.match(coordinator,/room_tool_rate_limited/);
  assert.match(coordinator,/Never reveal a pending player's hand/);
  assert.match(coordinator,/virtual_only:true/);
  assert.doesNotMatch(coordinator.slice(coordinator.indexOf('roomToolAct('),
    coordinator.indexOf('roomChatClear()')),/wallet|debit|payout|coins/i);
});

test('gift count reads D1 confirmed events and cannot mutate balances',()=>{
  const start=worker.indexOf("if(kind==='gift-count')");
  const end=worker.indexOf("if(kind==='clean-text')",start);
  assert.ok(start>=0&&end>start);
  const block=worker.slice(start,end);
  assert.match(block,/request\.method!=='GET'/);
  assert.match(block,/FROM sharika_gift_events WHERE room_id=\?/);
  assert.match(block,/SUM\(quantity\)/);
  assert.match(block,/SUM\(price_coins\*quantity\)/);
  assert.doesNotMatch(block,/UPDATE|INSERT|DELETE/);
});

test('chat clearing broadcasts revision to every live room and keeps future message cursor',()=>{
  assert.match(coordinator,/roomChatClear\(\)/);
  assert.match(coordinator,/DELETE FROM room_chat/);
  assert.match(coordinator,/UPDATE room_chat_meta SET revision=revision\+1/);
  assert.match(coordinator,/return \{messages,revision\}/);
  assert.match(bridge,/roomChatRevision=latestRevision/);
  assert.match(bridge,/frame\.\$\?\.\('chat'\)\?\.replaceChildren\(\)/);
});

test('Android WebView allows exact room tools routes but not arbitrary URLs',()=>{
  assert.match(native,/\/tools\/\(counter\|wheel\|smash-eggs\|dice\|number\|rps\|pk\|mic-pk\|jackpot\|red-envelope\)/);
  assert.match(native,/\/tools\/gift-count/);
  assert.match(native,/\/tools\/clean-text/);
  assert.match(bridge,/loadRoomTool:kind=>api\('GET','\/rooms\/'\+room\.id\+'\/tools\/'\+kind\)/);
  assert.match(bridge,/sendRoomTool:\(kind,payload\)=>api\('POST'/);
});

test('all twelve Room Tools expose real handlers with clearly defined scopes',()=>{
  for(const kind of ['counter','wheel','gift-count','clean-text',
    'dice','rps','number','pk','mic-pk'])
    assert.ok(ui.includes("openVerifiedRoomTool('"+kind+"'"),kind);
  for(const kind of ['smash-eggs','jackpot','red-envelope'])
    assert.ok(ui.includes("openRoomParty('"+kind+"'"),kind);
  assert.match(ui,/openVisualEffectTool\('gift'/);
  assert.match(ui,/openVisualEffectTool\('entry'/);
  assert.doesNotMatch(ui,/null, 'Not enabled'/);
  assert.match(ui,/This setting affects visual overlays on your device only/);
  assert.match(ui,/Shared room results · Virtual entertainment only/);
});

test('gift PK is restricted to verified room members and reads immutable gift events',()=>{
  assert.match(worker,/kind==='pk'\|\|kind==='mic-pk'/);
  assert.match(worker,/body\.action!=='start'/);
  assert.match(worker,/pk_participants_not_in_room/);
  assert.match(worker,/Number\.isInteger\(row\.seat_no\)/);
  assert.match(worker,/JOIN sharika_users u ON u\.auth_uid=e\.recipient_uid/);
  assert.match(worker,/WHERE e\.room_id=\? AND e\.created_at>=\?/);
  assert.match(worker,/winner_public_id:/);
  assert.match(coordinator,/roomToolPkStart\(kind,left,right\)/);
  assert.match(ui,/Start 3-minute gift PK/);
});

test('visual toggles suppress only local media but preserve verified events and chat',()=>{
  assert.match(bridge,/roomToolVisualPreferences=\{gift:true,entry:true\}/);
  assert.match(bridge,/frame\?\.__sharikaGiftOverlayEnabled===false/);
  assert.match(bridge,/frame\.__sharikaEntryOverlayEnabled===false/);
  assert.match(bridge,/appendGiftChatReceipt\(event\)/);
  assert.match(bridge,/roomToolVisualPreferences\[kind\]=enabled/);
});
