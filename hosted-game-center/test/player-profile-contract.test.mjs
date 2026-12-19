import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const app=await readFile(new URL('../web/app.js',import.meta.url),'utf8');
const privateIndex=await readFile(new URL('../src/private-index.mjs',import.meta.url),'utf8');

function loadCleanProfile(){
  const start=app.indexOf('function cleanProfile(data){');
  const end=app.indexOf('\n function displayProfile(',start);
  assert.ok(start>=0&&end>start,'cleanProfile implementation must exist');
  const source=app.slice(start,end);
  return new Function('safeAvatar',source+'; return cleanProfile;')(()=> '');
}

test('game profile keeps canonical public ID separate from special display ID',()=>{
  const cleanProfile=loadCleanProfile();
  const profile=cleanProfile({
    id:'10000027',public_id:'10000027',display_id:'778899',
    name:'Sharika Player',pic:'',country:'OM',wealth_level:4,charm_level:3
  });
  assert.ok(profile);
  assert.equal(profile.publicId,'10000027');
  assert.equal(profile.id,'778899');
});

test('game profile accepts canonical ID fallback and rejects non-canonical IDs',()=>{
  const cleanProfile=loadCleanProfile();
  assert.equal(cleanProfile({id:'10000028',name:'Player'}).publicId,'10000028');
  assert.equal(cleanProfile({id:'778899',name:'Player'}),null);
});

test('private profile endpoint publishes canonical public_id and never returns auth_uid',()=>{
  assert.match(privateIndex,/return \{id,public_id:id,name:/);
  const start=privateIndex.indexOf('async function publicGameProfile');
  const end=privateIndex.indexOf("if(path==='/api/center/me/profile'",start);
  const projection=privateIndex.slice(start,end);
  assert.doesNotMatch(projection,/auth_uid\s*:/);
  assert.match(projection,/SELECT public_no,name,country,pic,wealth_level/);
});
