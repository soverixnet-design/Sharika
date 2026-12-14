import test from 'node:test';
import assert from 'node:assert/strict';
import {handleAssetLinks,handleInviteLanding} from '../src/invite-link.mjs';

const fingerprints=[
  '4A:3A:49:72:E6:47:7E:5C:22:20:1D:A2:A9:A3:1D:C2:9C:05:02:D9:07:15:AD:44:AA:CC:92:2B:EF:E0:B2:20',
  'FF:EB:01:F0:39:B8:ED:B6:05:CF:6E:22:BF:64:37:CE:0A:AA:F7:15:8F:5E:38:CF:52:A3:82:33:28:A0:A3:7F',
  '67:BB:65:97:CE:36:10:3B:09:D2:B7:13:6B:1E:71:BC:5E:AD:42:9A:33:30:D3:F2:6C:D9:7E:A8:C1:1B:A7:B6',
  'DE:8A:F0:78:CD:AA:20:1C:37:F7:24:4C:AE:F3:99:5E:7B:99:06:34:06:29:5C:2A:52:24:18:D3:85:2D:8F:63',
  '3B:1F:09:17:44:10:61:DD:A0:A4:36:D5:29:E3:F7:A1:56:21:11:BF:75:08:EC:85:56:5A:9F:60:09:C7:64:B2'
];

test('production Asset Links serves all five verified release certificates',async()=>{
  const response=handleAssetLinks(new Request('https://sharika-api-production.soverixnet.workers.dev/.well-known/assetlinks.json'),
    '/.well-known/assetlinks.json',true,fingerprints.join(','));
  assert.equal(response.status,200);
  assert.match(response.headers.get('content-type'),/application\/json/);
  const body=await response.json();
  assert.equal(body[0].target.package_name,'com.soverixnet.sharika');
  assert.deepEqual(body[0].target.sha256_cert_fingerprints,fingerprints);
});

test('Asset Links fails closed when any configured certificate is malformed',()=>{
  const response=handleAssetLinks(new Request('https://example.test/.well-known/assetlinks.json'),
    '/.well-known/assetlinks.json',true,[...fingerprints,'not-a-certificate'].join(','));
  assert.equal(response.status,503);
});

test('production invite landing never exposes the staging APK download',async()=>{
  const response=handleInviteLanding(new Request('https://sharika-api-production.soverixnet.workers.dev/invite/12345678'),
    '/invite/12345678',true);
  assert.equal(response.status,200);
  const body=await response.text();
  assert.match(body,/play\.google\.com/);
  assert.doesNotMatch(body,/STAGING_APK|Download Test APK|sharika-invite-autolink-staging/);
});
