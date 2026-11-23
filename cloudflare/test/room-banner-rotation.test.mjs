import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read=path=>readFileSync(new URL('../../'+path,import.meta.url),'utf8');

test('one original room banner at a time is placed above gift controls',()=>{
  const js=read('app/royal-room-ui.js');
  const css=read('app/royal-room-ui.css');
  assert.match(js,/dock\.before\(eventStrip\)/);
  assert.match(js,/EVENT_BANNER_ROTATION_MS=5500/);
  assert.match(js,/card\.hidden=!visible/);
  assert.match(js,/currentIndex=\(currentIndex\+1\)%cards\.length/);
  assert.match(css,/\.sh-room-event-rotator \.sh-room-event-card\[hidden\]\{\s*display:none!important/);
  assert.match(css,/height:64px!important/);
});

test('server-ordered linked and promotional banners rotate without replacing original artwork',()=>{
  const js=read('app/royal-room-ui.js');
  const server=read('cloudflare/src/room-banners.mjs');
  assert.match(js,/\(Number\.isSafeInteger\(item\.event_id\).*\|\|bannerImage\(item\)\)/);
  assert.match(js,/card\.classList\.add\('sh-has-banner-art'\)/);
  assert.match(js,/if\(id\)card\.onclick=/);
  assert.match(server,/b\.sort_order,b\.id LIMIT 40/);
  assert.match(js,/window\.clearInterval\(eventBannerTimer\)/);
});

test('admin can add many banners, change their order and toggle visibility',()=>{
  const admin=read('admin/connection.js');
  assert.match(admin,/rb-new-order/);
  assert.match(admin,/sort_order=Number\(byId\('rb-new-order'\)\.value\)/);
  assert.match(admin,/sort_order:.*sort_order|sort_order\}/);
  assert.match(admin,/room-banners\/.*image/);
  const server=read('cloudflare/src/room-banners.mjs');
  assert.match(server,/room_banner_catalog_full/);
  assert.match(server,/sort_order/);
  assert.match(server,/active/);
});
