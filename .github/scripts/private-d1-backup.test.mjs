import assert from 'node:assert/strict';
import test from 'node:test';
import { privateBackup } from './private-d1-backup.mjs';

const env = { SHARIKA_BACKUP_TARGET:'staging', SHARIKA_PRIVATE_BACKUP_ENABLED:'true',
  SHARIKA_D1_EXPORT_TOKEN:'test-d1', SHARIKA_R2_BACKUP_TOKEN:'test-r2',
  GITHUB_REF:'refs/heads/main', GITHUB_RUN_ID:'21', GITHUB_RUN_ATTEMPT:'2' };
const fixture = Buffer.from('CREATE TABLE backup_probe (id INTEGER PRIMARY KEY);\nINSERT INTO backup_probe VALUES(7);\n');
const response = (result) => Response.json({ success:true, result });

function server({ publicDomain=false, corrupted=false, failedExport=false } = {}) {
  const calls = [];
  let didUpload = false;
  const request = async (target, options) => {
    const url = new URL(target);
    calls.push({path:url.pathname,method:options.method,authorization:options.headers?.Authorization});
    if (url.pathname.endsWith('/domains/managed')) return response({enabled:publicDomain});
    if (url.pathname.endsWith('/domains/custom')) return response({domains:[]});
    if (url.pathname.endsWith('/export')) {
      assert.equal(options.headers.Authorization, 'Bearer test-d1');
      assert.match(url.pathname, /b2c62252-12a5-4740-90c7-01a536d9a39a/);
      const body = JSON.parse(options.body);
      assert.equal(body.output_format, 'polling');
      if (failedExport) return response({status:'error',success:false});
      return response(body.current_bookmark
        ? {status:'complete',success:true,result:{signed_url:'https://dumps.example.test/sample.sql'}}
        : {status:'active',success:true,at_bookmark:'mock-bookmark'});
    }
    if (url.hostname === 'dumps.example.test') {
      assert.equal(options.headers?.Authorization, undefined);
      return new Response(fixture);
    }
    if (url.pathname.includes('/objects/')) {
      assert.match(url.pathname, /sharika-d1-staging-private-backups/);
      assert.equal(options.headers.Authorization, 'Bearer test-r2');
      if (options.method === 'PUT') {
        didUpload = true;
        assert.deepEqual(options.body,fixture);
        return new Response(null,{status:201});
      }
      assert.equal(didUpload,true);
      return new Response(corrupted ? 'wrong' : fixture);
    }
    throw new Error('Unrecognized mock path');
  };
  return { calls, request };
}

test('polls export and verifies that the exact file reaches private staging R2', async () => {
  const mock=server();
  const result=await privateBackup(env,mock.request,async ()=>{});
  assert.equal(result.bytes,fixture.length);
  assert.match(result.key,/^staging-\d{4}-\d\d-\d\d-21-2\.sql$/);
  assert.equal(mock.calls.filter(x=>x.path.endsWith('/domains/managed')).length,2);
});
test('public bucket aborts before export', async () => {
  const mock=server({publicDomain:true});
  await assert.rejects(privateBackup(env,mock.request),/privacy check failed/);
  assert.equal(mock.calls.length,2);
});
test('not enabled, wrong branch or shared credential abort before network', async () => {
  const mock=server();
  for (const flags of [{SHARIKA_PRIVATE_BACKUP_ENABLED:'false'},{GITHUB_REF:'refs/heads/qa'},{SHARIKA_R2_BACKUP_TOKEN:'test-d1'}])
    await assert.rejects(privateBackup({...env,...flags},mock.request));
  assert.equal(mock.calls.length,0);
});
test('does not upload on failed D1 export', async () => {
  const mock=server({failedExport:true});
  await assert.rejects(privateBackup(env,mock.request),/D1 export failed/);
  assert.equal(mock.calls.some(x=>x.method==='PUT'),false);
});
test('mismatched object cannot report success', async () => {
  const mock=server({corrupted:true});
  await assert.rejects(privateBackup(env,mock.request,async ()=>{}),/snapshot verification failed/);
});
