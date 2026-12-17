import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {chromium} from 'playwright';

const source=path=>readFileSync(new URL('../../'+path,import.meta.url),'utf8');
const client=source('android-staging/staging-connection.js');
const app=source('app/index.html');
const room=JSON.parse(app.match(/var ROOM_HTML=("(?:[^"\\]|\\.)*")/)[1]);
function between(first,last){
  const start=client.indexOf(first),end=client.indexOf(last,start);
  assert.ok(start>=0&&end>start);
  return client.slice(start,end);
}

test('room options keep actions available while recommendations load',async()=>{
  const browser=await chromium.launch({args:['--no-sandbox']});
  try{
    const page=await browser.newPage({viewport:{width:360,height:740}});
    await page.route('http://room.test/',route=>route.fulfill({contentType:'text/html',body:room}));
    await page.goto('http://room.test/');
    await page.evaluate(()=>document.documentElement.classList.add('royal-room'));
    await page.addStyleTag({content:source('app/royal-room-ui.css')});
    await page.addStyleTag({content:source('android-staging/royal-premium.css')});
    await page.addScriptTag({content:source('app/royal-room-ui.js')});
    await page.addScriptTag({content:
      "var joinedRoom={id:'current'},playStoreMode=false,originalGameCards=[];"+
      "var CFG={viewerCountry:'BD',rooms:[{id:'current',country_pinned:true},{id:'1',name:'Local',owner_country:'BD',country_pinned:true},{id:'2',name:'World',country_pinned:true},{id:'3',name:'Unpinned'}]};"+
      "var A={myRoom:CFG.rooms[1]},verifiedCoverUrl=()=>'',api=()=>new Promise(resolve=>window.publish=resolve),errText=String;"+
      "var eventsSeen=[];window.openRoom=r=>eventsSeen.push(r.id);window.minimizeRoom=()=>eventsSeen.push('minimize');window.leaveRoom=()=>eventsSeen.push('leave');"+
      "var showGameCard=(doc,inside,notify,id)=>eventsSeen.push('game/'+id);"+
      between('  function pinnedExitRooms(','  function attachFrame(')+
      "document.getElementById('exit').onclick=()=>openRoomExitMenu(joinedRoom,window);"});
    assert.equal(await page.locator('.top .sh-settings').count(),0);
    assert.equal(await page.locator('#min').isVisible(),false);
    assert.equal(await page.locator('#roomBtn').isVisible(),true);
    const menu=page.locator('#sh-room-exit-menu');
    await page.locator('#exit').click();
    assert.equal(await menu.getByRole('button',{name:'Minimize'}).isVisible(),true);
    assert.deepEqual(await menu.locator('.sh-exit-grid b').allTextContents(),['Local','World']);
    await menu.getByRole('button',{name:'Minimize'}).click();
    await page.evaluate(()=>publish({games:[{id:'royal-slots',title:'Stale'}]}));
    await page.locator('#exit').click();
    assert.equal(await menu.getByText('Stale').count(),0);
    await page.evaluate(()=>publish({games:[{id:'royal-slots',title:'Royal Slots'},{id:'unavailable',title:'Unknown'}]}));
    await menu.getByRole('button',{name:'Royal Slots'}).click();
    await page.locator('#exit').click();
    await menu.getByRole('button',{name:'Local'}).click();
    await page.locator('#exit').click();
    await menu.getByRole('button',{name:'Leave room'}).click();
    assert.deepEqual(await page.evaluate(()=>eventsSeen),['minimize','game/royal-slots','1','leave']);
  }finally{await browser.close();}
});

test('opening portrait fits its circle and leaves the name and Skip visible',async()=>{
  const browser=await chromium.launch({args:['--no-sandbox']});
  try{
    const page=await browser.newPage();
    const baseStyles=[...app.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map(m=>m[0]).join('');
    await page.setContent('<html class="royal-root"><head>'+baseStyles+'</head><body><div id="app"><div id="sp"><img data-logo alt="Sharika"></div></div></body></html>');
    await page.addStyleTag({content:source('android-staging/royal-winged-theme.css')});
    await page.addScriptTag({content:'var session={user:{id:"test"}};'+between('  function openingStyles()','  async function openingOnLaunch()')});
    for(const [width,height] of [[320,640],[393,853],[740,360]]){
      await page.setViewportSize({width,height});
      await page.evaluate(()=>{
        const canvas=document.createElement('canvas');canvas.width=240;canvas.height=800;
        const context=canvas.getContext('2d');context.fillStyle='#ecc';context.fillRect(0,0,240,800);
        document.getElementById('sp').classList.remove('off');
        displayOpening({show:true,duration_seconds:30,person:{name:'A long featured name',title:'TOP SENDING',public_id:'10000101',pic:canvas.toDataURL()}});
      });
      await page.locator('.sh-o-portrait img').evaluate(img=>img.decode());
      const metrics=await page.evaluate(()=>{
        const rect=q=>document.querySelector(q).getBoundingClientRect();
        const portrait=rect('.sh-o-portrait'),image=rect('.sh-o-portrait img'),name=rect('.sh-o-name'),skip=rect('.sh-o-skip');
        return {circle:Math.abs(portrait.width-portrait.height)<1,aligned:Math.abs(image.y-portrait.y)<1&&Math.abs(image.x-portrait.x)<1,
          fits:Math.abs(image.height-portrait.height)<1&&Math.abs(image.width-portrait.width)<1,
          separate:name.top>=portrait.bottom,footer:skip.bottom<=innerHeight+1,
          fill:getComputedStyle(document.querySelector('.sh-o-portrait img')).objectFit};
      });
      assert.deepEqual(metrics,{circle:true,aligned:true,fits:true,separate:true,footer:true,fill:'cover'},width+'×'+height);
      await page.getByRole('button',{name:/Skip/}).click();
      assert.equal(await page.locator('#sh-opening').count(),0);
    }
  }finally{await browser.close();}
});
