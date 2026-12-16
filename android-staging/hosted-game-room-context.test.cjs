'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = __dirname;
const read = relative => fs.readFileSync(path.join(root, relative), 'utf8');

const bridge = read('staging-connection.js');
const activity = read('app/src/main/java/com/soverixnet/sharika/SharikaActivity.java');
const dialog = read('app/src/main/java/com/soverixnet/sharika/SharikaRoomGameDialog.java');
const api = fs.readFileSync(path.join(root, '../cloudflare/src/private-center.mjs'), 'utf8');

assert.match(bridge, /const roomId=insideRoom\?String\(visit\?\.id\|\|' '\)\s*:/);
assert.match(bridge, /window\.cur\?\.id!==roomId/);
assert.match(bridge, /tableId:'main'/);
assert.match(activity, /roomId=data\.optString\("roomId",""\)/);
assert.match(activity, /roomId\.matches\("\[A-Za-z0-9_\-\]\{8\}"\)/);
assert.match(activity, /SharikaRoomGameDialog\.show\(this,gameId,roomId,tableId\)/);
assert.match(dialog, /private final String roomId;/);
assert.match(dialog, /private final String tableId;/);
assert.match(dialog, /this\.roomId=roomId;/);
assert.match(dialog, /this\.tableId=tableId;/);
assert.match(api, /WHERE room_id=\? AND user_id=\?/);
assert.match(api, /if\(!member\)return deny\('room_membership_required',403\)/);

console.log('Hosted game room-context handoff checks passed.');
