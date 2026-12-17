import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const app=readFileSync(new URL('../web/app.js',import.meta.url),'utf8');

test('Game Center keeps the Admin Special ID separate from the permanent Public ID',()=>{
 assert.match(app,/const specialId=String\(data\.special_id\|\|''\)\.trim\(\)/);
 assert.match(app,/special_id:verifiedProfile\.specialId\|\|null/);
 assert.match(app,/public_id:verifiedProfile\.publicId/);
 assert.match(app,/const displayId=verifiedProfile\.specialId\|\|verifiedProfile\.id/);
});

test('hosted games request a server-authorized launch both inside and outside rooms',()=>{
 assert.match(app,/\/api\/v1\/center\/game-launch-session/);
 assert.match(app,/game_mode:'center'/);
 assert.match(app,/room_id:roomId,table_id:tableId,game_mode:'room'/);
 assert.match(app,/result\.identity\|\|null/);
});

test('server-resolved Special ID is forwarded to the hosted game frame',()=>{
 assert.match(app,/identityParams\.set\('special_id'/);
 assert.match(app,/identityParams\.set\('public_id'/);
 assert.match(app,/type:'sharika:verified-profile'/);
});
