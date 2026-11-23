import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname,resolve} from 'node:path';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const seed=readFileSync(resolve(root,'cloudflare/staging-seeds/20261124_special_github_video_drafts.sql'),'utf8');
const planned=JSON.parse(readFileSync(resolve(root,'android-staging/special-gifts-half-screen-manifest.json'),'utf8'));
const upstream=JSON.parse(readFileSync(resolve(root,'android-staging/special-gifts-github-sources.json'),'utf8'));

test('exactly 12 Special Gift staging drafts match the user approved half-screen prices',()=>{
  const rows=[...seed.matchAll(/\((2000\d\d),'([^']+)','([^']+)',1,(\d+),NULL,NULL,0,'','special'\)/g)];
  assert.equal(rows.length,12);
  const expected=planned.items;
  for(const [i,row] of rows.entries()){
    assert.equal(Number(row[1]),200001+i);
    assert.equal(row[2],expected[i].name);
    assert.equal(Number(row[4]),expected[i].price_coins);
    assert.equal(expected[i].screen_mode,'half');
    assert.equal(expected[i].active,false);
  }
});
test('staging draft seed can never enable paid or unapproved Github demo media',()=>{
  assert.match(seed,/INSERT OR IGNORE INTO sharika_gifts/);
  assert.doesNotMatch(seed,/\bUPDATE\b|\bDELETE\b|\bDROP\b|\bREPLACE\b/i);
  assert.equal(upstream.commercial_publish_approved,false);
  assert.equal(upstream.staging_gift_activation_approved,false);
  assert.equal(upstream.sources.length,14);
  assert.ok(planned.items.every(g=>!g.animation_url));
});
