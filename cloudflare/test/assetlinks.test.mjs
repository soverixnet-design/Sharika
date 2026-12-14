import test from 'node:test';
import assert from 'node:assert/strict';
import {handleAssetLinks}
  from '../src/invite-link.mjs';

const cert=Array(32).fill('AB').join(':');
const url='https://sharika-api-play-virtual.soverixnet.workers.dev/.well-known/assetlinks.json';

test('assetlinks.json is served only by the play-virtual Worker',async()=>{
  const play=handleAssetLinks(new Request(url), '/.well-known/assetlinks.json', true,cert);
  assert.ok(play);
  assert.equal(play.status,200);
  assert.match(play.headers.get('content-type'),/application\/json/);
  const body=await play.json();
  assert.equal(body.length,1);
  assert.deepEqual(body[0].relation,['delegate_permission/common.handle_all_urls']);
  assert.equal(body[0].target.namespace,'android_app');
  assert.equal(body[0].target.package_name,'com.soverixnet.sharika');
  assert.deepEqual(body[0].target.sha256_cert_fingerprints,
    [cert]);
  // Staging must not serve the Play fingerprint, and other paths must not match.
  assert.equal(handleAssetLinks(new Request(url), '/.well-known/assetlinks.json', false),null);
  assert.equal(handleAssetLinks(new Request(url), '/.well-known/assetlinks.json'),null);
  assert.equal(handleAssetLinks(new Request('https://play.example/other'),
    '/other', true),null);
});

test('missing or malformed certificate fails closed',()=>{
  for(const value of [undefined,'placeholder',cert.slice(3)])
    assert.equal(handleAssetLinks(new Request(url),'/.well-known/assetlinks.json',true,value).status,503);
});
