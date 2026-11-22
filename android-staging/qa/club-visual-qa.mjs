import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFileSync, mkdirSync} from 'node:fs';
import {join, extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';

const here = fileURLToPath(new URL('.', import.meta.url));
const assets = join(here, '../app/src/main/assets');
const output = join(here, '../../club-visual-qa-artifacts');
mkdirSync(output, {recursive:true});

const baseHtml = `<!DOCTYPE html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<style>html,body{margin:0;background:#160d14;color:#fff;font-family:system-ui,sans-serif}button{cursor:pointer}#enter{padding:20px;}</style>
</head><body><button id="enter" data-sharika-club>My Club</button><script>
window.__calls=[];
const picCanvas=document.createElement('canvas');picCanvas.width=128;picCanvas.height=128;
const pc=picCanvas.getContext('2d');pc.fillStyle='#432d40';pc.fillRect(0,0,128,128);
pc.fillStyle='#d9a75d';pc.fillRect(8,8,112,112);pc.fillStyle='#352b45';pc.fillRect(13,13,102,102);
pc.font='bold 65px Georgia';pc.textAlign='center';pc.fillStyle='#ffe6ba';pc.fillText('S',64,87);
const image=picCanvas.toDataURL('image/png');
const state={mine:{id:1,name:'Y77',medal:'Y77',exp:0,avatar:'',announcement:'Welcome to Sharika Club',role:'Owner'},
 members:[
  {name:'MD shakil',public_no:10000003,role:'Owner',pic:image,country:'BD',wealth_level:72,charm_level:8,sbf_level:7},
  {name:'No SBF user',public_no:10009999,role:'Member',pic:image,country:'BD',wealth_level:3,charm_level:4,sbf_level:0}
 ],
 progress:{club_score:0,my_score:0},
 rankings:{daily:[],weekly:[],monthly:[]},ranking:[],
 club_rankings:Object.fromEntries(['daily','weekly','monthly'].map(period=>[period,[
  {id:1,name:'Y77',medal:'Y77',score:3700,exp:0,members:1,avatar:image,owner_name:'MD shakil',owner_pic:image},
  {id:2,name:'Banglade',medal:'B',score:1200,exp:0,members:1,avatar:'',owner_name:'Soverix Net',owner_pic:image}
 ]])),
 clubs:[{id:1,name:'Y77',members:1,exp:0},{id:2,name:'Banglade',members:1,exp:0}],
 my_applications:[],
 pending:[],invites:[],awards:[],transfer:null,week_end:'2027-01-01T00:00:00Z'};
window.sharikaAgencyApi = async (method,path,body) => {
window.__calls.push({method,path,body});
if(method==='GET' && path==='/clubs/home') return structuredClone(state);
if(method==='POST'&&path==='/clubs/avatar'){state.mine.avatar=body.avatar;return {updated:true};}
if(method==='POST'&&path==='/clubs/dissolve'){
  state.mine=null;state.members=[];state.clubs=state.clubs.filter(c=>c.id!==body.club);
  return {dissolved:true};
}
if(method==='POST'&&path==='/clubs/apply'){
  if(state.mine)throw Error('already_in_club');
  if(!state.my_applications.some(x=>x.club===body.club))
    state.my_applications.push({club:body.club});
  return {updated:true};
}
return {updated:true};
};
window.confirm=()=>true;
</script><script src="/club-ui.js"></script></body></html>`;

const server = createServer((req,res)=>{
  const url=new URL(req.url,'http://127.0.0.1');
  if(url.pathname==='/'||url.pathname==='/index.html'){
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});
    res.end(baseHtml);return;
  }
  const relative=url.pathname.replace(/^\/+/, '');
  if(relative.includes('..')) {res.writeHead(400);res.end();return;}
  try{
    const data=readFileSync(join(assets,relative));
    const types={'.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.webp':'image/webp','.html':'text/html'};
    res.writeHead(200,{'Content-Type':types[extname(relative)]||'application/octet-stream'});
    res.end(data);
  }catch{res.writeHead(404);res.end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;

const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
try {
const page=await browser.newPage({viewport:{width:393,height:852},deviceScaleFactor:1});
const errors=[];
page.on('pageerror',error=>errors.push(error.message));
await page.goto(origin);
await page.locator('[data-sharika-club]').click();
await page.locator('.sharika-club-name').waitFor();
assert.equal(await page.locator('.sharika-club-name').textContent(),'Y77');
assert.equal(await page.locator('.sharika-club-page').isVisible(),true);
assert.equal(await page.locator('.sharika-club-dialog').count(),0,'Legacy modal must not exist');
await page.screenshot({path:join(output,'01-club-home.png')});
assert.match(await page.locator('.sh-club-id-plaque').innerText(),/CLUB ID/);
await page.getByRole('button',{name:/Club Rankings/}).click();
await page.locator('.sh-club-community-podium').waitFor();
assert.match(await page.locator('.sh-club-community-podium').innerText(),/Y77/);
assert.match(await page.locator('.sh-club-community-podium').innerText(),/Banglade/);
await page.locator('.sh-club-ranking-hero-art').waitFor();
await page.waitForFunction(()=> {
  const root=document.querySelector('.sh-club-community-ranking');
  const imgs=[...root.querySelectorAll('img[src*="sharika-icons/ranking/"]')];
  return imgs.length>=4 && imgs.every(img=>img.complete && img.naturalWidth>0);
});
await page.screenshot({path:join(output,'06-club-global-rankings.png')});
await page.locator('.sharika-club-bar button').first().click();
await page.getByRole('button',{name:/Weekly Awards/}).click();
await page.waitForFunction(()=>{
  const imgs=[...document.querySelectorAll('.sh-club-ranking-reward-art img')];
  return imgs.length===6 && imgs.every(img=>img.complete && img.naturalWidth>0);
});
await page.screenshot({path:join(output,'12-ranking-reward-art.png')});
await page.locator('.sharika-club-bar button').first().click();
const imgs=await page.locator('img').evaluateAll(nodes=>nodes.map(img=>({src:img.getAttribute('src'),loaded:img.complete&&img.naturalWidth>0})));
const missing=imgs.filter(img=>!img.loaded && img.src);
assert.deepEqual(missing,[],'Broken Club assets: '+JSON.stringify(missing));
const frame=await page.locator('.sharika-club-frame').boundingBox();
assert(frame&&frame.x>=0&&frame.x+frame.width<=393,'Club frame clipped on mobile');
await page.locator('.sharika-club-menu button').first().click();
await page.locator('.sharika-club-listrow').first().waitFor();
assert.match(await page.locator('.sharika-club-listrow').first().innerText(),/10000003/);
assert.equal(await page.locator('.sharika-club-listrow').first().locator('.sh-club-sbf-tag').innerText(),'SBF 7');
assert.equal(await page.locator('.sharika-club-listrow').nth(1).locator('.sh-club-sbf-tag').count(),0,
  'An account with no verified SBF grant must not display a tag');
assert.equal(await page.locator('.sharika-club-listrow').first().locator('img.sh-club-number-badge').count(),1,
  'The user-provided Level 72 badge must replace the generic level icon');
await page.screenshot({path:join(output,'02-club-members.png')});
await page.locator('.sharika-club-bar button').first().click();
await page.getByRole('button',{name:/View Club Levels/}).click();
await page.locator('.sharika-club-main-badge').waitFor();
await page.screenshot({path:join(output,'03-club-level.png')});
await page.locator('.sharika-club-bar button').first().click();
await page.getByRole('button',{name:'Club options'}).click();
await page.screenshot({path:join(output,'04-club-options.png')});
const [fileChooser]=await Promise.all([
  page.waitForEvent('filechooser',{timeout:12000}),
  page.locator('.sh-club-modal .sh-club-sheet-action').filter({hasText:'Change Club Photo'}).click()
]);
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScL/nwAAAABJRU5ErkJggg==','base64');
await fileChooser.setFiles({name:'club-photo.png',mimeType:'image/png',buffer:png});
await page.waitForFunction(()=>window.__calls.some(c=>c.path==='/clubs/avatar'));
await page.waitForFunction(() => {
  const photo=document.querySelector('.sharika-club-frame .sharika-club-avatar');
  return photo && /^data:image\//.test(photo.src) && photo.complete && photo.naturalWidth>0;
});
await page.screenshot({path:join(output,'11-club-photo-updated.png')});
await page.locator('.sharika-club-name').waitFor();
// An owner can browse another Club, but cannot apply while already owning one.
await page.getByRole('button',{name:/Explore Clubs/}).click();
await page.locator('.sh-club-discovery-card').first().waitFor();
assert.equal(await page.getByRole('button',{name:'Apply to join this Club'}).count(),0,
  'Owner must leave or dissolve before joining a different Club');
await page.screenshot({path:join(output,'07-club-switch-guidance.png')});
await page.locator('.sharika-club-bar button').first().click();
await page.getByRole('button',{name:'Club options'}).click();
await page.getByRole('button',{name:/Dismiss Club/}).click();
await page.locator('.sh-club-invite-input').fill('Y77');
await page.locator('.sh-club-disband-checkbox input').check();
await page.screenshot({path:join(output,'05-club-dismiss-confirmation.png')});
await page.getByRole('button',{name:/Dismiss Club permanently/}).click();
await page.waitForFunction(()=>window.__calls.some(c=>c.path==='/clubs/dissolve'));
assert.equal(await page.getByRole('button',{name:/Create Club/}).count(),1);
await page.getByRole('button',{name:'Apply to join this Club'}).click();
await page.waitForFunction(()=>window.__calls.some(c=>c.path==='/clubs/apply'));
assert.equal(await page.getByRole('button',{name:'Application pending'}).isDisabled(),true);
await page.screenshot({path:join(output,'08-club-pending-application.png')});
assert.deepEqual(errors,[],'Browser exceptions: '+errors.join('; '));
console.log(JSON.stringify({result:'PASS',screenshots:8,brokenImages:0,clubPhotoUploaded:true,ownerDismissFlow:true,ownerJoinBlocked:true,postDismissApplicationPending:true,mobileViewport:'393x852',source:'staging UI with isolated fake data, no live account writes'}));
await page.close();

// A brand-new account must land directly on GLOBAL Club Rankings.
// It must be able to apply without first creating its own Club.
const visitor=await browser.newPage({viewport:{width:393,height:852},deviceScaleFactor:1});
const visitorErrors=[];
visitor.on('pageerror',error=>visitorErrors.push(error.message));
await visitor.goto(origin);
await visitor.evaluate(()=>{state.mine=null;state.members=[];});
await visitor.locator('[data-sharika-club]').click();
await visitor.locator('.sh-club-community-podium').waitFor();
assert.match(await visitor.locator('.sh-club-community-podium').innerText(),/Y77/);
assert.match(await visitor.locator('.sh-club-community-podium').innerText(),/Banglade/);
await visitor.screenshot({path:join(output,'09-new-user-club-ranking-first.png')});
assert.equal(await visitor.getByRole('button',{name:'Apply to join this Club'}).count(),2);
await visitor.getByRole('button',{name:'Apply to join this Club'}).first().click();
await visitor.waitForFunction(()=>window.__calls.some(c=>c.path==='/clubs/apply'));
assert.equal(await visitor.getByRole('button',{name:'Application pending'}).count(),1);
await visitor.screenshot({path:join(output,'10-guest-join-request-pending.png')});
assert.equal(await visitor.evaluate(()=>window.sharikaClubBack()),true,
  'Android Back must close ranking-first Club for a new user');
assert.equal(await visitor.locator('#sh-club-page').isVisible(),false);
assert.deepEqual(visitorErrors,[]);
await visitor.close();
console.log('PASS: new account sees ranking first, requests join, and receives Pending Approval');
}finally{await browser.close();server.close();}
