'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const base=__dirname;
const js=fs.readFileSync(path.join(base,'staging-connection.js'),'utf8');
const assets=path.join(base,'app/src/main/assets/sharika-premium');
test('SVIP visual previews are discoverable without granting purchase, ownership or equipping',()=>{
  for(const [kind,label] of [['frame_style','SVIP Frames'],['entry_style','SVIP Entry'],['medal_style','SVIP Medals'],['name_tag_style','SVIP Tags']]){
    assert.ok(js.includes("['"+kind+"','"+label+"','svip']"));
  }
  assert.ok(js.includes("gallery==='svip'?'SVIP Animated'"));
  assert.ok(js.includes("item.source==='sharika'&&item.group===gallery"));
  assert.ok(js.includes("previewOnly:true,owned:false,active:false"));
  assert.ok(js.includes("!x.owned"), 'unowned server catalog is still gated');
});
test('all 8 locally packaged SVIP frames remain available for previews',()=>{
  for(let n=1;n<=8;n++){
    const f='svip-frame-'+String(n).padStart(2,'0')+'.webp';
    assert.ok(fs.statSync(path.join(assets,f)).size>10000,f);
  }
});
