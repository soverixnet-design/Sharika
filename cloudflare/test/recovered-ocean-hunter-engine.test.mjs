import test from 'node:test';
import assert from 'node:assert/strict';
import {
 createOceanHunterWave,createOceanHunterBoss,oceanHunterCatch,
 oceanHunterFishPosition,oceanHunterShotPosition,OCEAN_HUNTER_FISH,OCEAN_HUNTER_RULES
} from '../src/recovered-ocean-hunter-engine.mjs';

test('Ocean Hunter waves are deterministic, bounded and use original fish identifiers',()=>{
 const a=createOceanHunterWave({seed:'ocean-seed-0001',now:100000,nextUid:1,first:true});
 const b=createOceanHunterWave({seed:'ocean-seed-0001',now:100000,nextUid:1,first:true});
 assert.deepEqual(a,b);
 assert.equal(a.fish.length,16);
 assert.equal(new Set(a.fish.map(f=>f.uid)).size,a.fish.length);
 for(const fish of a.fish){
  assert.ok(OCEAN_HUNTER_FISH.some(x=>x.id===fish.id&&!x.boss));
  assert.equal(fish.path.length,8);
  assert.ok(fish.dur>0);
  assert.ok(fish.t0>=100000-fish.dur&&fish.t0<=103000);
 }
});

test('Ocean Hunter schools preserve staggered spawn timing and valid Bezier paths',()=>{
 const wave=createOceanHunterWave({seed:'school-seed-0042',now:200000,nextUid:20,count:22});
 assert.equal(wave.fish.length,22);
 assert.ok(wave.fish.every(f=>f.uid>=20&&f.path.every(Number.isFinite)));
 assert.ok(wave.fish.every(f=>f.t0>=200000));
});

test('Ocean Hunter boss waves use a server-owned boss identity and delayed spawn',()=>{
 const boss=createOceanHunterBoss({seed:'boss-seed-1234',now:300000,nextUid:99});
 assert.ok(OCEAN_HUNTER_FISH.some(f=>f.id===boss.boss.id&&f.boss));
 assert.equal(boss.boss.in,3);
 assert.equal(boss.fish.uid,99);
 assert.equal(boss.fish.t0,303000);
 assert.ok(boss.nextBossAt>=338000&&boss.nextBossAt<=355000);
});

test('Ocean Hunter fish paths resolve only inside their server spawn lifetime',()=>{
 const wave=createOceanHunterWave({seed:'position-seed-99',now:500000,nextUid:1,count:1});
 const fish=wave.fish[0];
 assert.equal(oceanHunterFishPosition(fish,fish.t0-1),null);
 assert.ok(oceanHunterFishPosition(fish,fish.t0));
 assert.equal(oceanHunterFishPosition(fish,fish.t0+fish.dur+1),null);
});

test('Ocean Hunter catch outcome is deterministic and server calculates the payout',()=>{
 const fish=OCEAN_HUNTER_FISH.find(f=>f.id==='clownfish');
 const shot={id:'shot-ocean-0001',amount:100,firedAt:1000};
 const target={...fish,uid:42};
 const a=oceanHunterCatch('ocean-catch-seed-0001',target,shot);
 const b=oceanHunterCatch('ocean-catch-seed-0001',target,shot);
 assert.deepEqual(a,b);
 assert.equal(a.uid,42);
 assert.equal(a.mult,2);
 assert.equal(a.win,a.caught?200:0);
});

test('Ocean Hunter server rules retain the original cannon fire limits',()=>{
 assert.deepEqual(OCEAN_HUNTER_RULES,{fireRate:{normal:3.2,fast:6},maxBullets:20,bulletSpeed:880,bulletLife:12,maxBetPerShot:10000});
 const pos=oceanHunterShotPosition({angle:0,firedAt:1000},1500);
 assert.ok(Number.isFinite(pos.x)&&Number.isFinite(pos.y));
});
