import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const read=path=>readFileSync(new URL(path,import.meta.url),'utf8');
const activity=read('./app/src/main/java/com/soverixnet/sharika/SharikaActivity.java');
const gradle=read('./app/build.gradle');
const adapter=read('./staging-connection.js');
const safety=read('./startup-safety.js');

test('native WebView is revealed on first committed frame and has an unconditional timeout',()=>{
  assert.match(activity,/onPageCommitVisible\(WebView view, String url\)/);
  assert.match(activity,/view\.postDelayed\(\(\) -> \{/);
  assert.match(activity,/\}, 8000L\);/);
  assert.match(activity,/showVerifiedWebView\(\);/);
  assert.doesNotMatch(activity,/revealWhenStagingAdapterReady/);
});

test('APK skips the pre-auth demo room render and simulated splash timer',()=>{
  assert.match(gradle,/replace\('renderRooms\(\);refresh\(\);', '.*authenticated initial render/);
  assert.match(gradle,/replace\('setTimeout\(function\(\)\{\$\("sp"\).*1300\);', '.*authenticated splash timing/);
});

test('optional weekly opening cannot hold the splash longer than 1.5 seconds',()=>{
  assert.match(adapter,/new Promise\(resolve=>setTimeout\(\(\)=>resolve\(null\),1500\)\)/);
});

function runWatchdog({connected,opening=false}) {
  const classes=initial=>({
    values:new Set(initial),
    contains(value){return this.values.has(value);},
    add(value){this.values.add(value);},
    remove(value){this.values.delete(value);}
  });
  const app={classList:classes(['sharika-startup-verifying'])};
  const splash={classList:classes(['sharika-opening-pending'])};
  const auth={classList:classes([])};
  const nodes={'app':app,'sp':splash,'au':auth};
  if(opening)nodes['sh-opening']={};
  let authShown=0,scheduled=[];
  const document={
    readyState:'complete',
    getElementById(id){return nodes[id]||null;},
    querySelector(){return null;},
    createElement(){return {style:{},setAttribute(){},append(){},appendChild(){},textContent:''};},
    body:{appendChild(node){nodes[node.id]=node;}}
  };
  const window={
    setTimeout(fn){scheduled.push(fn);return scheduled.length;},
    SharikaServer:{connected:()=>connected},
    showAuth(){authShown++;},
    location:{reload(){}}
  };
  vm.runInNewContext(safety,{window,document,Date,console});
  assert.equal(scheduled.length,1,'watchdog should schedule exactly one initial deadline');
  scheduled[0]();
  return {app,splash,authShown,nodes};
}

test('connected session cannot bypass splash release watchdog',()=>{
  const result=runWatchdog({connected:true});
  assert.equal(result.app.classList.contains('sharika-startup-verifying'),false);
  assert.equal(result.splash.classList.contains('sharika-opening-pending'),false);
  assert.equal(result.splash.classList.contains('off'),true);
  assert.equal(result.authShown,0);
});

test('failed session restoration releases splash and exposes secure login',()=>{
  const result=runWatchdog({connected:false});
  assert.equal(result.app.classList.contains('sharika-startup-verifying'),false);
  assert.equal(result.splash.classList.contains('off'),true);
  assert.equal(result.authShown,1);
});

test('a real featured opening card is not interrupted by the watchdog',()=>{
  const result=runWatchdog({connected:true,opening:true});
  assert.equal(result.app.classList.contains('sharika-startup-verifying'),true);
  assert.equal(result.splash.classList.contains('sharika-opening-pending'),true);
});
