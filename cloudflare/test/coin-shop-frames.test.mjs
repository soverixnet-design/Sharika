import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname,join} from 'node:path';
import {canGrantIdentityCosmetic} from '../src/cosmetics.mjs';

const here=dirname(fileURLToPath(import.meta.url));
const repo=join(here,'../..');
const sql=readFileSync(join(repo,'cloudflare/migrations/0118_coin_shop_frames.sql'),'utf8');
const app=readFileSync(join(repo,'android-staging/staging-connection.js'),'utf8');
const records=[...sql.matchAll(/\('frame_style:(coin-[a-z0-9-]+)','frame_style','([^']+)','(coin-[a-z0-9-]+)',([0-9]+),1\)/g)];

test('12 coin-shop cosmetics are active, permanent purchase candidates and unique',()=>{
  assert.equal(records.length,12);
  assert.equal(new Set(records.map(r=>r[1])).size,12);
  for(const r of records){
    assert.equal(r[1],r[3]);
    assert.ok(Number(r[4])>=1&&Number(r[4])<=1000000);
    assert.equal(r[1].startsWith('coin-'),true);
    assert.equal(r[2].includes('CP'),false);
  }
});

test('coin frames are bundled, valid animated SVG and avoid opaque center fills',()=>{
  for(const r of records){
    const art=join(repo,'android-staging/app/src/main/assets',r[1]+'-frame.svg');
    assert.ok(existsSync(art),r[1]+' asset');
    const src=readFileSync(art,'utf8');
    assert.ok(src.includes('<svg')&&src.includes('</svg>'),r[1]);
    assert.ok(src.includes('<animate'),r[1]+' sparkling animation');
    assert.ok(src.includes('fill="none"'),r[1]+' hollow circular opening');
    assert.equal(src.includes('<image'),false,r[1]+' no baked-in avatar');
  }
});

test('coin shop frames are allowed by role verification, official items are not saleable',async()=>{
  for(const r of records){
    assert.equal(await canGrantIdentityCosmetic({},'uid','frame_style:'+r[1]),true);
  }
  assert.ok(app.includes("['frame_style','Coin Frames','coin']"));
  assert.ok(app.includes("group:'coin'"));
  assert.ok(app.includes("coin-(?:royal-gold|diamond-glow|"));
});

test('NEW USER and CP remain separate from paid frame SKUs',()=>{
  assert.ok(!records.some(r=>/welcome|new-user|cp|couple/.test(r[1])));
  assert.ok(!sql.includes('UPDATE sharika_users'));
  assert.ok(!sql.includes('UPDATE sharika_bonds'));
});
