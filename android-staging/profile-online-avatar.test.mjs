import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read=path=>readFileSync(new URL(path,import.meta.url),'utf8');
const worker=read('../cloudflare/src/index.mjs');
const adapter=read('./staging-connection.js');

test('public member presence remains server-verified and the own profile uses its heartbeat',()=>{
  assert.match(worker,/async function profilePresence\(env,authUid\)/);
  assert.match(worker,/presenceUser\(authUid\)/);
  assert.match(worker,/presence:memberPresence/);
  assert.ok(!worker.slice(worker.indexOf("if (path === '/api/v1/me') {"),
    worker.indexOf("if (request.method === 'POST')")).includes('presence:'));
  assert.ok(adapter.includes("await api('POST','/presence/heartbeat',{room_id:activeRoom})"));
  assert.match(adapter,/profile\.presence=\{online:true,room_id:activeRoom\}/);
});
test('main profile photo is painted from the authenticated server profile URL',()=>{
  assert.match(adapter,/function verifiedAvatarUrl\(value\)/);
  assert.match(adapter,/function renderVerifiedIdentity\(\)/);
  assert.match(adapter,/paintVerifiedAvatar\(avatarPhoto,profile\?\.pic,document\)/);
  assert.ok(adapter.includes('sharika-api-staging'));
});

test('main profile online dot reflects verified presence and is not a local demo flag',()=>{
  assert.match(adapter,/function paintMainProfilePresence\(hero\)/);
  assert.match(adapter,/profile\?\.presence\?\.online===true/);
  assert.match(adapter,/sh-main-online-dot/);
  assert.ok(adapter.includes("await api('POST','/presence/heartbeat',{room_id:activeRoom})"));
  assert.match(adapter,/profile\.presence=\{online:true,room_id:activeRoom\}/);
  assert.match(adapter,/profile\.presence=\{online:false,room_id:null\}/);
});

test('public member online status still rechecks presence before room navigation',()=>{
  assert.match(adapter,/current\?\.presence\?\.online!==true/);
  assert.match(adapter,/await window\.openRoom\(verified\)/);
});
