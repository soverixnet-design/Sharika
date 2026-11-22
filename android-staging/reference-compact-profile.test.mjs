import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read=path=>readFileSync(new URL(path,import.meta.url),'utf8');
const adapter=read('./staging-connection.js');
const css=read('../app/sharika-cover-profile.css');
const worker=read('../cloudflare/src/index.mjs');
const coordinator=read('../cloudflare/src/voice-room.mjs');
const gradle=read('./app/build.gradle');

test('the reference size is scoped to the public ID profile, not the main wallet',()=>{
  assert.match(css,/SHARIKA_REFERENCE_COMPACT_PROFILE_V2/);
  assert.match(css,/#pfo #pfc \.pf\.sh-ranked-profile/);
  assert.match(css,/height:clamp\(258px,35dvh,305px\)/);
  assert.match(css,/profile-crown\.webp/);
  assert.doesNotMatch(css,/#v-me\.profile-royal/);
  assert.match(gradle,/sharika-cover-profile\.css/);
  assert.match(gradle,/profile-crown\.webp/);
});

test('friends, followers and following are the only public summary counters',()=>{
  const start=adapter.indexOf('async function mountBondDetails(');
  const end=adapter.indexOf('let rankProfileRequest=0;',start);
  assert.ok(start>=0&&end>start);
  const body=adapter.slice(start,end);
  assert.match(body,/data\.friendships\?\.length\|\|0,'Friends'/);
  assert.match(body,/data\.followers,'Followers'/);
  assert.match(body,/data\.following,'Following'/);
  assert.doesNotMatch(body,/\[data\.visitors,'Visitors'\]/);
  assert.match(body,/sh-reference-manage/);
});

test('the 4 friend and 5 supporter positions never invent users',()=>{
  assert.match(adapter,/\['friends',friendPreview,4\],\['supporters',donors,5\]/);
  assert.match(adapter,/sh-public-empty-slot/);
  assert.match(adapter,/container\.childElementCount;slot<max/);
  assert.match(adapter,/royalShowcaseTile\(member,section\)/);
});

test('public collection has exactly the six requested tab labels',()=>{
  assert.match(adapter,/\['honor','Honor Title',''\]/);
  for(const label of ['Medal','Vehicle','Headwear','Gift','Impression'])
    assert.ok(adapter.includes("'"+label+"',''"));
  assert.match(adapter,/section==='honor'/);
});

test('online room jump uses authenticated active presence and rechecks on click',()=>{
  assert.match(coordinator,/async presenceUser\(uid\)/);
  assert.match(coordinator,/last_seen>=\?/);
  assert.match(worker,/presence:memberPresence/);
  assert.match(worker,/async function profilePresence/);
  assert.match(adapter,/const current=await api\('GET','\/users\/'\+canonicalId\)/);
  assert.match(adapter,/current\?\.presence\?\.online!==true/);
  assert.match(adapter,/await window\.openRoom\(verified\)/);
  assert.match(adapter,/found\?\.rooms/);
});

test('only real equipped ID cosmetics and active CP can display',()=>{
  assert.match(adapter,/decorateVerifiedPublicProfile\(root,person\)/);
  assert.match(adapter,/paintVerifiedSbfBadge\(publicLabel,person\)/);
  assert.match(adapter,/data\.cp\?\.partner/);
  assert.match(adapter,/verifiedCpLevel/);
  assert.match(adapter,/Number\(data\.cp\?\.created_at_ms\)/);
});
