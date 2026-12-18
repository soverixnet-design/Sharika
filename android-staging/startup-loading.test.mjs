import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read=path=>readFileSync(new URL(path,import.meta.url),'utf8');
const activity=read('./app/src/main/java/com/soverixnet/sharika/SharikaActivity.java');
const gradle=read('./app/build.gradle');
const adapter=read('./staging-connection.js');

test('Android WebView no longer waits 5.5 seconds after page load',()=>{
  assert.match(activity,/onPageStarted\(WebView view, String url, Bitmap favicon\)/);
  assert.match(activity,/revealWhenStagingAdapterReady\(view, deadline\)/);
  assert.match(activity,/typeof window\.SharikaServer\.connected==='function'/);
  assert.match(activity,/SystemClock\.elapsedRealtime\(\) >= deadlineElapsedMs/);
  assert.match(activity,/view\.post\(\(\) -> \{/);
  assert.doesNotMatch(activity,/}, 5500\);/);
});

test('APK skips the pre-auth demo room render and simulated splash timer',()=>{
  assert.match(gradle,/replace\('renderRooms\(\);refresh\(\);', '.*authenticated initial render/);
  assert.match(gradle,/replace\('setTimeout\(function\(\)\{\$\("sp"\).*1300\);', '.*authenticated splash timing/);
});

test('optional weekly opening cannot hold the splash longer than 1.5 seconds',()=>{
  assert.match(adapter,/new Promise\(resolve=>setTimeout\(\(\)=>resolve\(null\),1500\)\)/);
  assert.doesNotMatch(adapter,/new Promise\(resolve=>setTimeout\(\(\)=>resolve\(null\),4000\)\)/);
});

test('startup watchdog still exposes a recovery screen if the adapter fails',()=>{
  const safety=read('./startup-safety.js');
  assert.match(safety,/MAX_STARTUP_MS = 12000/);
  assert.match(safety,/Sharika could not finish opening/);
});
