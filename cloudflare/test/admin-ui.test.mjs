import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Script } from 'node:vm';

const source=readFileSync(new URL('../../admin/connection.js',import.meta.url),'utf8');

test('admin staging connector parses as JavaScript without changing original template',()=>{
  assert.doesNotThrow(()=>new Script(source,{filename:'admin/connection.js'}));
  assert.match(source,/const originalShell = window\.shell/);
  assert.match(source,/originalShell\(\)/);
});

test('ranking UI exposes verified recharge, room, rich and charm kinds',()=>{
  assert.match(source,/const kinds=\{rich:'Rich · sent',charm:'Charm · received',room:'Rooms',[\s\S]*noble:'Active Noble',games:'Verified Game Wins',recharge:'Top Recharge'/);
  assert.match(source,/api\('GET','rankings\?kind='\+kind\+'&period='\+period\)/);
  assert.match(source,/kind==='recharge'\?'Approved recharge coins':'Gift coins'/);
  assert.match(source,/No approved recharges recorded for this period/);
  assert.doesNotMatch(source,/window\.D\.users=\[\{.*demo/);
});

test('moderation panel renders signed-in reports and opens the real Support Inbox',()=>{
  assert.match(source,/P\.mod=async function\(\)/);
  assert.match(source,/api\('GET','reports'\)/);
  assert.match(source,/reports\.length/);
  assert.match(source,/details\.textContent=String\(report\.body\|\|'\'\)/);
  assert.match(source,/openRecord\('support',report\.reporter_public_id\)/);
});

test('gift audit panel displays real backend settlements, including fractional room and diamond accrual',()=>{
  assert.match(source,/id="gift-settlement-list"/);
  assert.match(source,/api\('GET','gift-settlements'\)/);
  assert.match(source,/room_reward_hundredths/);
  assert.match(source,/recipient_diamond_hundredths/);
  assert.match(source,/lucky_payout_coins/);
  assert.match(source,/Only Super Admin and Finance roles can view wallet settlements/);
});

test('staff accounts use Firebase verification and exact permission-scoped UI controls',()=>{
  assert.match(source,/api\('POST','staff',/);
  assert.match(source,/api\('PATCH','staff\/'\+id,/);
  assert.match(source,/new_staff_id_token:created\.idToken/);
  assert.match(source,/requestType:'VERIFY_EMAIL'/);
  assert.match(source,/const permitted = role==='staff'/);
  assert.match(source,/password\.length<12/);
  assert.match(source,/api\('POST',debit\?'wallet\/debit':'recharge-user',/);
  assert.match(source,/pendingAdminCredit\?\.fingerprint===fingerprint/);
  assert.match(source,/staff permissions/);
  assert.match(source,/id="staff-duration"/);
  assert.match(source,/data-staff-expiry/);
  assert.match(source,/data-staff-revoke/);
  assert.match(source,/api\('DELETE','staff\/'\+id\)/);
  assert.match(source,/expires_at_ms:expiresAt/);
});

test('premium admin panel offers independent purchasing, grant and automatic gift/level policies',()=>{
  assert.match(source,/\['premium','👑','VIP \/ SVIP \/ Noble'\]/);
  assert.match(source,/P\.premium=async function\(\)/);
  for(const key of ['purchase_enabled','admin_grant_enabled','auto_enabled',
    'auto_by_level','auto_by_gifts'])assert.ok(source.includes(key),key);
  for(const key of ['min_wealth_level','min_gift_coins','price_coins','duration_days',
    'daily_bonus_coins'])assert.ok(source.includes(key),key);
  assert.match(source,/api\('PATCH','premium',\{policy,tiers,svip_levels\}\)/);
  assert.match(source,/api\('GET','premium\?public_id='\+id\)/);
  assert.match(source,/api\('POST','premium\/grant',\{public_id:id,tier,duration_days:days,/);
  assert.match(source,/svip_level:svipLevel/);
  assert.match(source,/sh-premium-grant-level/);
  assert.match(source,/role==='super'\?/);
});

test('verified Admin login is a semantic form with one keyboard submit and browser autofill',()=>{
  const html=readFileSync(new URL('../../admin/index.html',import.meta.url),'utf8');
  assert.match(html,/id="sh-admin-login-form" autocomplete="on"/);
  assert.match(html,/id="em" type="email" autocomplete="username"/);
  assert.match(html,/id="pw" type="password" autocomplete="current-password"/);
  assert.match(html,/type="submit" id="go"/);
  assert.match(html,/id="le" aria-live="polite"/);
  assert.match(source,/loginForm\.onsubmit=event=>\{event\.preventDefault\(\);submit\(\);\}/);
  assert.match(source,/email\.onkeydown=null;/);
  assert.match(source,/password\.onkeydown=null;/);
});

test('verified Moderation and Operations Center survive placeholder registration',()=>{
  const registry=source.match(/const verifiedPages=new Set\(\[([\s\S]*?)\]\)/)?.[1];
  assert.ok(registry);
  for(const page of ['mod','operations']){
    assert.match(registry,new RegExp("'"+page+"'"));
  }
});

test('Server Manager link uses an HTTPS origin without touching the inline script',()=>{
  const worker=readFileSync(new URL('../src/admin-frontend-worker.mjs',import.meta.url),'utf8');
  const source=worker.slice(worker.indexOf('function adminPageWithServerManager'),worker.indexOf('async function serve'));
  const addOrigin=new Function(source+'; return adminPageWithServerManager;')();
  const template='<head><script>example()</script></head>';
  assert.equal(addOrigin(template,undefined),template);
  assert.equal(addOrigin(template,'http://manager.example'),template);
  assert.equal(addOrigin(template,'https://manager.example/?x=1'),template);
  assert.equal(addOrigin(template,'https://x" onload="evil'),template);
  assert.equal(addOrigin(template,'https://manager.example/'),
    '<head><script>example()</script><meta name="sharika-server-manager" content="https://manager.example"></head>');
  assert.match(worker,/adminPageWithServerManager\(html, env\.SHARIKA_MANAGER_ORIGIN\)/);
});
