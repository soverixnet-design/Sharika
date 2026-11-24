import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const admin=readFileSync(new URL('../src/admin.mjs',import.meta.url),'utf8');
const ui=readFileSync(new URL('../../admin/connection.js',import.meta.url),'utf8');
const shell=readFileSync(new URL('../../admin/index.html',import.meta.url),'utf8');
const club=readFileSync(new URL('../src/clubs.mjs',import.meta.url),'utf8');

test('operations center is reachable from the authenticated admin navigation',()=>{
  assert.match(shell,/\["operations","👑","Operations Center"\]/);
  assert.match(ui,/P\.operations=async function/);
  assert.match(ui,/P\.clubControl=async function/);
  assert.match(ui,/window\.shell\(\)/);
});
test('club inspector enforces super-admin access, strict IDs and GET-only',()=>{
  assert.match(admin,/operation==='clubs\/inspect'/);
  assert.match(admin,/request\.method!=='GET'/);
  assert.match(admin,/actor\.role!=='super'/);
  assert.match(admin,/invalid_club_id/);
  assert.match(admin,/SELECT c\.id,c\.name,c\.status/);
});
test('owner-only club avatar and dissolution are not bypassed',()=>{
  assert.match(club,/UPDATE sharika_clubs SET avatar=\? WHERE id=\? AND owner=\? AND status='active'/);
  assert.match(club,/if\(club\.owner!==uid\)/);
  assert.match(club,/confirmation_required/);
});
test('operations center does not simulate live data or coin changes',()=>{
  assert.match(ui,/api\('GET','clubs\/inspect\?id='/);
  assert.doesNotMatch(ui.slice(ui.indexOf('P.operations=async function'),ui.indexOf('P.audit=async function')),/api\('(?:POST|PATCH|DELETE)'/);
});

test('Club directory is verified, paginated and Super Admin read-only',()=>{
  assert.ok(admin.includes("operation==='clubs/list'"));
  assert.ok(admin.includes("actor.role!=='super'"));
  assert.ok(admin.includes('invalid_pagination'));
  assert.ok(admin.includes('invalid_club_status'));
  assert.ok(admin.includes('COUNT(*) FROM sharika_club_members'));
  assert.ok(ui.includes("api('GET','clubs/list?status='"));
  assert.ok(ui.includes('read-only verified D1 records'));
});
