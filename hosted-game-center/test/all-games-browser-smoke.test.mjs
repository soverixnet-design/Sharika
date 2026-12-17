import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join,dirname,normalize,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';
import site from '../src/index.mjs';

const root=join(dirname(fileURLToPath(import.meta.url)),'../dist');
const publicHost='https://sharika-games-web-staging.soverixnet.workers.dev';
const privateHost='https://sharika-private-center-staging.soverixnet.workers.dev';
const starHost='https://games.sharika.app';
const env={ASSETS:{fetch:async()=>new Response('')}};
const catalog=(await (await site.fetch(new Request(publicHost+'/api/catalog'),env)).json()).games;
const contentType=p=>p.endsWith('.html')?'text/html; charset=utf-8':
 p.endsWith('.js')?'text/javascript; charset=utf-8':
 p.endsWith('.css')?'text/css; charset=utf-8':
 p.endsWith('.svg')?'image/svg+xml':
 p.endsWith('.png')?'image/png':
 p.endsWith('.webp')?'image/webp':
 p.endsWith('.jpg')?'image/jpeg':
 p.endsWith('.mp3')?'audio/mpeg':'application/octet-stream';
const privateCsp="default-src 'self'; img-src 'self' "+starHost+" data:; style-src 'self'; script-src 'self'; "+
 "frame-src 'self' "+publicHost+" "+starHost+"; connect-src 'self'; object-src 'none'; "+
 "base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const publicCsp="default-src 'self'; img-src 'self' "+starHost+" data:; style-src 'self'; script-src 'self'; "+
 "frame-src 'self' "+starHost+"; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'";
const publicGameCsp="default-src 'none'; img-src "+publicHost+" data: blob:; "+
 "script-src "+publicHost+" 'unsafe-inline'; style-src "+publicHost+" 'unsafe-inline'; "+
 "font-src "+publicHost+" data:; connect-src 'none'; media-src "+publicHost+" data: blob:; "+
 "frame-ancestors "+privateHost+" "+publicHost;

function fakeNativeBridge(ids){
 if(window!==window.top)return;
 window.__qaRequests=[];
 window.SharikaGameBridge={
   onmessage:null,
   postMessage(json){
     const request=JSON.parse(json);
     window.__qaRequests.push(request.path);
     let data={};
     if(request.path==='/api/v1/me')
       data={name:'Game QA',public_id:'10000011',display_id:'10000011',coins:1000000};
     else if(request.path==='/api/v1/center/manifest')
       data={games:[
         ...ids.map(id=>({id}))
       ]};
     else data={error:'read_only_browser_QA'};
     queueMicrotask(()=>this.onmessage?.({data:JSON.stringify({
       id:request.id,ok:!data.error,...(data.error?{error:data.error}:{data})
     })}));
   }
 };
}

function installAssetRouting(context){
 return context.route('**/*',async route=>{
   const url=new URL(route.request().url());
   if(![new URL(publicHost).hostname,new URL(privateHost).hostname,new URL(starHost).hostname].includes(url.hostname)){
     await route.abort();return;
   }
   const origin=url.origin;
   const isPrivate=origin===privateHost;
   if(origin===starHost&&url.pathname.startsWith('/cards-hd/')){
     await route.fulfill({status:200,contentType:'image/png',
       body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l/8AAAAASUVORK5CYII=','base64')});
     return;
   }
   if(origin===starHost&&url.pathname.startsWith('/games/')){
     const game=catalog.find(g=>(g.id==='lantern'||g.id.startsWith('star-'))&&
       new URL(g.asset,starHost).pathname===url.pathname);
     if(!game){await route.fulfill({status:404,body:'unknown_star_game'});return;}
     await route.fulfill({status:200,contentType:'text/html',
       headers:{'content-security-policy':"default-src 'none'; frame-ancestors "+privateHost+" "+publicHost},
       body:'<!doctype html><title>'+game.name+'</title><body>Star game preview '+game.name+'</body>'});
     return;
   }
   if(url.pathname==='/api/catalog'){
     await route.fulfill({status:200,contentType:'application/json',
       body:JSON.stringify({games:catalog,requires_sharika_app:true})});return;
   }
   if(url.pathname==='/api/center/manifest'){
     await route.fulfill({status:isPrivate?200:404,contentType:'application/json',
       body:JSON.stringify(isPrivate?{rankings:[],events:[],modules:[]}:{error:'not_found'})});
     return;
   }
   const path=normalize(join(root,url.pathname==='/'?'index.html':url.pathname));
   if(!path.startsWith(root+sep)){await route.fulfill({status:404,body:''});return;}
   try{
     const headers={'content-type':contentType(path),'cache-control':'no-store'};
     if(isPrivate&&url.pathname==='/')headers['content-security-policy']=privateCsp;
     if(!isPrivate&&origin===publicHost&&url.pathname==='/')headers['content-security-policy']=publicCsp;
     if(!isPrivate&&url.pathname.startsWith('/games/'))
       headers['content-security-policy']=publicGameCsp;
     await route.fulfill({status:200,body:readFileSync(path),headers});
   }catch{await route.fulfill({status:404,body:'missing_file'});}
 });
}
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function loadedFrame(page,game){
 const isStar=game.id==='lantern'||game.id.startsWith('star-');
 const host=isStar?starHost:publicHost;
 const asset=game.id==='greedybaby'?'/games/original-games/greedybaby.html':game.asset;
 const expected=host+new URL(asset,host).pathname;
 for(let i=0;i<120;i++){
   const child=page.frames().find(f=>f.parentFrame()&&f.url().startsWith(expected));
   if(child&&await child.locator('body').count())return child;
   await delay(75);
 }
 throw Error('game iframe not loaded: '+game.id+' '+game.asset);
}

test('public demo shows all available static games without private /api/center/manifest', {timeout:40000},async()=>{
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 try{
   const ctx=await browser.newContext({viewport:{width:390,height:820}});
   await installAssetRouting(ctx);
   const page=await ctx.newPage();
   await page.goto(publicHost+'/',{waitUntil:'domcontentloaded'});
   await page.locator('#games .tile').first().waitFor();
   assert.equal(await page.locator('#games .tile').count(),catalog.length);
   const publicStarImages=await page.locator('#games .tile img').evaluateAll(images=>images.filter(img=>img.src.includes('/cards-hd/')).map(img=>img.src));
   assert.equal(publicStarImages.length,37,'all 37 new Star games should have individual HD cover images');
   const enabledTiles=await page.locator('#games .tile:enabled').count();
   const debug=await page.evaluate(()=>({bridge:!!window.SharikaGameBridge,host:location.hostname,requests:window.__qaRequests||[]}));
   const statusText=await page.locator('#status').textContent();
   assert.equal(enabledTiles,catalog.length,JSON.stringify({enabledTiles,expected:catalog.length,totalTiles:await page.locator('#games .tile').count(),statusText,debug}));
   const privateStarImages=await page.locator('#games .tile img').evaluateAll(images=>images.filter(img=>img.src.includes('/cards-hd/')).map(img=>img.src));
   assert.equal(privateStarImages.length,37,'all 37 new Star games should have individual HD cover images');
   assert.match(await page.locator('#status').textContent(),/free browser demo/i);
 }finally{await browser.close();}
});

test('private native Game Center loads every sandboxed game asset without account cookie', {timeout:160000},async()=>{
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 try{
   const ctx=await browser.newContext({viewport:{width:390,height:820}});
   await ctx.addInitScript(fakeNativeBridge,catalog.map(game=>game.id));
   await installAssetRouting(ctx);
   const page=await ctx.newPage();
   await page.goto(privateHost+'/?surface=app',{waitUntil:'domcontentloaded'});
   await page.locator('#games .tile').first().waitFor();
   const enabledTiles=await page.locator('#games .tile:enabled').count();
   const debug=await page.evaluate(()=>({bridge:!!window.SharikaGameBridge,host:location.hostname,requests:window.__qaRequests||[]}));
   const statusText=await page.locator('#status').textContent();
   assert.equal(enabledTiles,catalog.length,JSON.stringify({enabledTiles,expected:catalog.length,totalTiles:await page.locator('#games .tile').count(),statusText,debug}));
   for(const [i,game] of catalog.entries()){
     const tile=page.locator('#games .tile').nth(i);
     await tile.click();
     if(/^star-(ludo|domino|jackaroo)-[1-3]$/.test(game.id)){
       const modal=page.locator('#sh-board-match-modal');
       await modal.waitFor();
       const labels=await modal.locator('button').allTextContents();
       assert.ok(labels.some(label=>label.includes('Play Random')),game.id+': missing random matchmaking action');
       assert.ok(labels.some(label=>label.includes('Invite Friend')),game.id+': missing friend invite action');
       await modal.locator('button').filter({hasText:'Close'}).click();
       continue;
     }
     const child=await loadedFrame(page,game);
     const gameHost=game.id==='lantern'||game.id.startsWith('star-')?starHost:publicHost;
     assert.ok(child.url().startsWith(gameHost+'/games/'));
     const body=await child.locator('body').textContent();
     assert.ok((body||'').trim().length>10,game.id+': empty hosted game document');
     // Bet chips, fruit pictures, card art and game sprites must decode in
     // the real sandboxed Chromium frame, not merely exist as HTML source.
     const brokenVisibleImages=await child.evaluate(async()=>{
       const images=[...document.images].filter(img=>{
         if(!img.getAttribute('src'))return false;
         const style=getComputedStyle(img),bounds=img.getBoundingClientRect();
         return style.display!=='none'&&style.visibility!=='hidden'&&
           bounds.width>1&&bounds.height>1;
       });
       return (await Promise.all(images.map(async img=>{
         try{
           await Promise.race([img.decode(),
             new Promise(resolve=>setTimeout(resolve,2500))]);
         }catch(_){}
         return img.complete&&img.naturalWidth===0?
           (img.currentSrc||img.src).slice(0,140):null;
       }))).filter(Boolean);
     });
     assert.deepEqual(brokenVisibleImages,[],
       game.id+': visible game chip/card image failed to decode');
     const bridge=await child.evaluate(()=>{
       try {return window.parent.SharikaGameBridge?'leaked':'isolated';}
       catch {return 'isolated';}
     });
     assert.equal(bridge,'isolated',game.id+': game iframe accessed privileged parent');
     await page.locator('#exit').click();
   }
 }finally{await browser.close();}
});
