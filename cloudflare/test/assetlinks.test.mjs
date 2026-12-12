import test from 'node:test';
import assert from 'node:assert/strict';
import {handleAssetLinks,PLAY_SIGNING_SHA256_PLACEHOLDER}
  from '../src/invite-link.mjs';

const url='https://sharika-api-play-virtual.soverixnet.workers.dev/.well-known/assetlinks.json';

test('assetlinks.json is served only by the play-virtual Worker',async()=>{
  const play=handleAssetLinks(new Request(url), '/.well-known/assetlinks.json', true);
  assert.ok(play);
  assert.equal(play.status,200);
  assert.match(play.headers.get('content-type'),/application\/json/);
  const body=await play.json();
  assert.equal(body.length,1);
  assert.deepEqual(body[0].relation,['delegate_permission/common.handle_all_urls']);
  assert.equal(body[0].target.namespace,'android_app');
  assert.equal(body[0].target.package_name,'com.soverixnet.sharika');
  assert.deepEqual(body[0].target.sha256_cert_fingerprints,
    [PLAY_SIGNING_SHA256_PLACEHOLDER]);
  // Staging must not serve the Play fingerprint, and other paths must not match.
  assert.equal(handleAssetLinks(new Request(url), '/.well-known/assetlinks.json', false),null);
  assert.equal(handleAssetLinks(new Request(url), '/.well-known/assetlinks.json'),null);
  assert.equal(handleAssetLinks(new Request('https://play.example/other'),
    '/other', true),null);
});

test('assetlinks placeholder is not a real fingerprint',()=>{
  // A real SHA-256 fingerprint is 64 hex chars with colons; the placeholder
  // must stay obviously fake until the owner supplies the Play signing value.
  assert.equal(/[0-9a-fA-F]{2}(:[0-9a-fA-F]{2}){31}/.test(PLAY_SIGNING_SHA256_PLACEHOLDER),false);
  assert.match(PLAY_SIGNING_SHA256_PLACEHOLDER,/PLACEHOLDER/);
});
