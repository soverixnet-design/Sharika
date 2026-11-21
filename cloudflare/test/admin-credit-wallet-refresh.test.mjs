import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const adapter=readFileSync(new URL('../../android-staging/staging-connection.js',import.meta.url),'utf8');
const admin=readFileSync(new URL('../../admin/connection.js',import.meta.url),'utf8');

test('an external admin grant is refreshed only via the authenticated wallet on foreground and a passive interval',async()=>{
  const start=adapter.indexOf('  let lastPassiveWalletCheck=0,passiveWalletRequest=null;');
  const end=adapter.indexOf('  async function refreshWalletAfterConfirmedTransaction(',start);
  assert.ok(start>0&&end>start);
  const handlers=new Map();
  let walletReads=0,periodic=null;
  const doc={hidden:false,addEventListener:(event,fn)=>handlers.set('doc:'+event,fn)};
  const win={addEventListener:(event,fn)=>handlers.set('win:'+event,fn)};
  const ctx={session:{user:{id:'test-uid'}},document:doc,window:win,
    reloadWallet:async()=>{walletReads++;return {coins:123};},
    errText:e=>String(e),console,
    setInterval:(fn,ms)=>{assert.equal(ms,30000);periodic=fn;}
  };
  runInNewContext(adapter.slice(start,end),ctx);
  assert.equal(typeof periodic,'function');
  handlers.get('doc:visibilitychange')();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(walletReads,1);
  periodic(); // 25-second guard avoids a second fetch immediately
  assert.equal(walletReads,1);
  doc.hidden=true;
  handlers.get('doc:visibilitychange')();
  assert.equal(walletReads,1);
  doc.hidden=false;
  handlers.get('win:pageshow')();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(walletReads,2);
  assert.match(adapter,/const wallet = await api\('GET','\/wallet'\)/);
  assert.match(adapter,/scheduleVoiceRetry\(wantedVoiceRoom,'app foregrounded with stale voice',true\)/);
});

test('admin direct credits are scoped to Staging and require an explicit environment acknowledgement',()=>{
  const start=admin.indexOf('async function mountDirectRecharge(root){');
  const end=admin.indexOf('P.rech=async function()',start);
  assert.ok(start>0&&end>start);
  const source=admin.slice(start,end);
  assert.match(source,/STAGING WALLET ONLY/);
  assert.match(source,/direct-confirm-staging/);
  assert.match(source,/button.disabled=!checkedRecipient\|\|!confirmedStaging.checked/);
  assert.match(source,/play-testers\?q=/);
  assert.match(source,/target_public_id:target,expected_recipient_id:checkedRecipient.public_id/);
});
