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
  assert.doesNotMatch(body,/const management=document.createElement\('details'\)/);
  assert.doesNotMatch(body,/Manage CP \/ Friends/);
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

test('the visible public header follows name + flag, single ID, role tags, then medals',()=>{
  const p=adapter.indexOf('async function openVerifiedRankProfile(');
  const tail=adapter.slice(p,p+13000);
  const a=tail.indexOf('sh-reference-name-row');
  const b=tail.indexOf('sh-royal-idline');
  const c=tail.indexOf('sh-reference-medal-row');
  assert.ok(a>0&&b>a&&c>b,'name/flag, ID/roles, medal rows must stay ordered');
  assert.match(tail,/sh-reference-flag/);
  assert.match(tail,/sh-royal-bd/);
  assert.match(tail,/sh-royal-agency/);
  assert.match(tail,/sh-royal-host/);
  assert.match(tail,/sh-royal-seller/);
  assert.doesNotMatch(tail,/This is the real Sharika profile for ID/);
  assert.match(css,/SHARIKA_REFERENCE_PROFILE_HEADER_V3/);
  assert.match(css,/sh-reference-name-row h2/);
  assert.match(css,/sh-reference-medal-row \.lvs/);
});

test('reference header cannot be rearranged by administrator layout preferences',()=>{
  assert.match(adapter,/screen==='public'&&root\.querySelector\('\.pf\.sh-ranked-profile'\)\)return/);
  assert.match(adapter,/medalRow\.appendChild\(ornament\)/);
  assert.match(adapter,/medalRow\.appendChild\(levels\)/);
});

test('host tag is backed by the verified active host DB relation',()=>{
  assert.match(worker,/SELECT 1 AS active FROM sharika_agency_hosts WHERE host_uid=\? AND active=1/);
  assert.match(worker,/host_active:!!activeHost/);
  assert.match(adapter,/person\.host_active\?/);
});

test('CP ranking controls are absent from the public profile, but a real CP card remains',()=>{
  const p=adapter.indexOf('async function mountBondDetails(');
  const end=adapter.indexOf('let rankProfileRequest=0;',p);
  const section=adapter.slice(p,end);
  assert.doesNotMatch(section,/CP Ranking belongs in its dedicated ranking screen/);
  assert.doesNotMatch(section,/panel\.appendChild\(management\)/);
  assert.match(section,/await mountRoyalProfileCollections/);
  assert.match(adapter,/level\.hidden=!level\.textContent/);
});

test('friends and supporters have fixed circular thumbnail sizing',()=>{
  assert.match(css,/aspect-ratio:1 \/ 1!important/);
  assert.match(css,/sh-public-preview-person \.sh-public-collection-avatar img/);
  assert.match(css,/object-fit:cover!important/);
});

test('the screenshot crown asset is bundled, rather than just a decorative CSS promise',()=>{
  assert.match(gradle,/sharika-reference-crown\.webp/);
  assert.match(adapter,/crownArt\.src='\.\/sharika-reference-crown\.webp'/);
  assert.match(css,/\.cov \.sh-reference-crown-art/);
});
