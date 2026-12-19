import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const app=await readFile(new URL('../web/app.js',import.meta.url),'utf8');
const privateIndex=await readFile(new URL('../src/private-index.mjs',import.meta.url),'utf8');
const boardLobby=await readFile(new URL('../../cloudflare/star-games-wallet/runtime-snapshot/sharika-board-match.mjs',import.meta.url),'utf8');
const boardGameplay=await readFile(new URL('../../cloudflare/star-games-wallet/runtime-snapshot/sharika-board-match-gameplay.mjs',import.meta.url),'utf8');
const engineBridge=await readFile(new URL('../../cloudflare/src/game-engine-bridge.mjs',import.meta.url),'utf8');
const privateCenter=await readFile(new URL('../../cloudflare/src/private-center.mjs',import.meta.url),'utf8');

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

test('private center resolves every catalog game path before serving assets',()=>{
  assert.match(privateIndex,/for\(const game of STAR_GAME_CATALOG\)/);
  assert.match(privateIndex,/path===prefix\.slice\(0,-1\)\|\|path\.startsWith\(prefix\)/);
  for(const id of ['star-77','star-777','star-777-pro','star-rocket','star-food','lantern','star-fruit','star-tp','star-tpjp','star-lion','star-ludo-1','star-ludo-2','star-ludo-3','star-domino-1','star-domino-2','star-domino-3','star-jackaroo-1','star-jackaroo-2','star-jackaroo-3']){
    assert.ok(privateIndex.includes("id:'"+id+"'"),'catalog entry missing: '+id);
  }
});

test('private profile endpoint publishes canonical public_id and never returns auth_uid',()=>{
  assert.match(privateIndex,/return \{id,public_id:id,name:/);
  const start=privateIndex.indexOf('async function publicGameProfile');
  const end=privateIndex.indexOf("if(path==='/api/center/me/profile'",start);
  const projection=privateIndex.slice(start,end);
  assert.doesNotMatch(projection,/auth_uid\s*:/);
  assert.match(projection,/SELECT public_no,name,country,pic,wealth_level/);
});

test('free board-game lobby attaches only public player profile fields',()=>{
  assert.match(boardLobby,/async function publicPlayerProfile\(db,authUid\)/);
  assert.match(boardLobby,/view\(record,session,env\.SHARIKA_ID_DB\)/);
  assert.match(boardLobby,/publicPlayerProfile\(profileDB,p\.auth_uid/);
  assert.match(boardLobby,/publicId,name:String\(row\.name/);
  assert.match(boardLobby,/wealthLevel:Number\(row\.wealth_level\)/);
  assert.match(boardLobby,/displayId:String\(special\?\.special_id\|\|publicId\)/);
  assert.match(boardLobby,/profile:profiles\[i\]/);
  const start=boardLobby.indexOf('async function publicPlayerProfile');
  const end=boardLobby.indexOf('async function view',start);
  const projection=boardLobby.slice(start,end);
  assert.doesNotMatch(projection,/auth_uid\s*:/);
  assert.doesNotMatch(projection,/email|phone|coins|wallet/i);
});

test('free board-game start, command and live views are wired to gameplay with profiles',()=>{
  assert.match(boardLobby,/import \{handleSharikaBoardMatchGameplay\} from '\.\/sharika-board-match-gameplay\.mjs'/);
  assert.match(boardLobby,/return handleSharikaBoardMatchGameplay\(\{request,env,session\}\)/);
  assert.doesNotMatch(boardLobby,/board_match_gameplay_adapter_not_ready/);
  assert.match(boardGameplay,/async function publicPlayerProfiles\(db,ps\)/);
  assert.match(boardGameplay,/profile:profiles\[i\]\|\|null/);
  assert.match(boardGameplay,/const profiles=await publicPlayerProfiles\(profileDB,ps\)/);
  assert.match(boardGameplay,/publicPlayerProfiles\(env\.SHARIKA_ID_DB,record\.ps\)/);
  assert.match(boardGameplay,/startGame\(env\.DB,env\.SHARIKA_ID_DB,record,session,body\)/);
  assert.match(boardGameplay,/commandGame\(env\.DB,env\.SHARIKA_ID_DB,record,session,body\)/);
  assert.match(boardGameplay,/if\(!db\|\|typeof db\.prepare!=='function'\)return ps\.map\(\(\)=>null\)/);
  assert.match(boardGameplay,/players:playersView\(ps,profiles\)/);
});

test('authenticated match bootstrap returns public-only opponent profiles',()=>{
  assert.match(engineBridge,/u\.public_no,u\.country,u\.pic,u\.wealth_level/);
  assert.match(engineBridge,/profile:publicId\.length===8\?/);
  assert.match(privateCenter,/matchPlayers=engine\.players\|\|\[\]/);
  assert.match(privateCenter,/match_players:matchPlayers\.map/);
  assert.doesNotMatch(privateCenter,/match_players:matchPlayers\.map\(p=>\(\{[^}]*user_id/);
});
