import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const java=readFileSync(new URL('../../android-staging/app/src/main/java/com/soverixnet/sharika/SharikaGameCenterActivity.java',import.meta.url),'utf8');
const privateSite=readFileSync(new URL('../src/private-index.mjs',import.meta.url),'utf8');

test('Gaddy ranked GET queries are allowed through both secure Android game bridges',()=>{
  const room=readFileSync(new URL('../../android-staging/app/src/main/java/com/soverixnet/sharika/SharikaActivity.java',import.meta.url),'utf8');
  for(const source of [java,room]){
    const route=source.split('\n').find(line=>line.includes('/original-games/')&&line.includes('/rankings\\\\?period='));
    assert.ok(route);
    const allowed=new RegExp(JSON.parse(route.match(/path\.matches\(("[^"]+")\)/)[1]));
    for(const game of ['sovera-gaddy','greedybaby','fruit-royale']){
      const path='/api/v1/original-games/'+game+'/rankings?period=daily';
      assert.ok(allowed.test(path));
      assert.ok(allowed.test(path+'&metric=totalWin'));
      assert.equal(allowed.test(path+'&metric=other'),false);
    }
  }
});

test('signed-in private game iframe stays embed-safe without public demo wallet',()=>{
  assert.ok(privateSite.includes('frame-src \'self\''));
  assert.ok(privateSite.includes('policy=policy.replace('));
  assert.ok(privateSite.includes('.replace(\'<script src="/practice.js" defer></script>\',\'\')'));
  assert.ok(privateSite.includes('LIVE GAME · SHARIKA APP REQUIRED'));
  assert.ok(privateSite.includes('eventAudienceAllows'));
});
