const {chromium}=require('playwright');
const fs=require('node:fs');
const crypto=require('node:crypto');
const assert=require('node:assert/strict');
const origin='https://sharika-api-staging.soverixnet.workers.dev/api/v1';
const host='https://sharika-private-center-staging.soverixnet.workers.dev';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function main(){
 const key=JSON.parse(fs.readFileSync('android-staging/app/google-services.json')).client[0].api_key[0].current_key;
 const suffix=crypto.randomUUID(),email='sharika-qa-'+suffix+'@example.com';
 const auth=await fetch('https://identitytoolkit.googleapis.com/v1/accounts:signUp?key='+key,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email,password:crypto.randomBytes(24).toString('hex'),returnSecureToken:true})}).then(r=>r.json());
 if(!auth.idToken)throw Error('QA sign-up: '+auth.error?.message);
 const api=async(path,method='GET',body)=>{
  const r=await fetch(origin+path,{method,headers:{'content-type':'application/json',authorization:'Bearer '+auth.idToken},body:body?JSON.stringify(body):undefined});
  const v=await r.json();if(!r.ok)throw Error(path+' '+r.status+' '+JSON.stringify(v).slice(0,220));return v;
 };
 const profile=await api('/me','POST',{name:'Room integration QA',country:'BD',birthdate:'1991-02-03'});
 console.log('QA profile',profile.public_id);
 const results={};
 async function check(name,fn){try{results[name]=await fn();}catch(e){results[name]={error:String(e.message).slice(0,350)};}console.log(name,JSON.stringify(results[name]));}
 await check('daily',async()=>{assert.equal((await api('/daily')).prompt_due,true);await api('/daily/check-in','POST',{});assert.equal((await api('/daily')).prompt_due,false);return 'due before claim, suppressed after claim';});
 const room=await api('/rooms','POST',{name:'QA integration '+suffix.slice(0,6)});
 await check('themes',async()=>{const shop=await api('/me/room-theme-shop');await api('/rooms/'+room.id,'PATCH',{theme:'forest'});const vip=shop.themes[0];if(!vip)return {free:true,vip:'no published themes'};const base=(await api('/wallet')).coins;await api('/rooms/'+room.id,'PATCH',{theme:'catalog:'+vip.id,confirm_price:vip.price});await api('/rooms/'+room.id,'PATCH',{theme:'forest'});await api('/rooms/'+room.id,'PATCH',{theme:'catalog:'+vip.id});assert.equal(base-(await api('/wallet')).coins,vip.price);return {free:true,paidOnce:vip.price};});
 await check('gifts',async()=>{const catalog=await api('/gifts');const list=catalog.gifts||catalog;const g=list.filter(x=>x.tab===0).sort((a,b)=>a.price_coins-b.price_coins)[0];const send=id=>api('/rooms/'+room.id+'/gifts','POST',{gift_id:g.id,quantity:1,recipient_public_ids:[String(profile.public_id)],request_id:id});const id=crypto.randomUUID();const a=await send(id);const b=await send(id);assert.equal(b.transaction_id,a.transaction_id);for(let i=0;i<20;i++)await send(crypto.randomUUID());const feed=await api('/top-announcements');return {unique:21,idempotent:true,giftBanner:feed.events.some(x=>x.kind==='gift'&&x.name==='Room integration QA')};});
 await check('balance',()=>api('/wallet').then(w=>w.coins));
 const browser=await chromium.launch({args:['--no-sandbox']});
 try{
 for(const [game,file,selector] of [
 ['greedybaby','greedybaby','.t'],['food-deluxe','food-wheel-deluxe','.food.btn'],
 ['sovera-food','sovera-food-wheel','#s_chk'],['night-food','night-food-wheel','.it'],
 ['sovera-gaddy','sovera-gaddy-game','.slot'],['jackpot-fruit','jackpot-fruit','button.t']
 ]){
 await check(game,async()=>{
 const page=await browser.newPage();const received=new Set(),ack=new Set();let lastError='',openUntil=0;
 try{
 await page.exposeFunction('stageBridge',async m=>{
  if(!['bet','state','history','rankings','stats'].includes(m.action))throw Error('unexpected route');
  const taps=m.body?.taps||[];for(const t of taps)received.add(t.request_id);
  try{const v=await api('/original-games/'+game+'/'+m.action,m.action==='bet'?'POST':'GET',m.action==='bet'?m.body:undefined);
  if(m.action==='state')openUntil=Number(v.round?.bet_closes_ms||0);
  for(const r of v.receipts||[]){if(r.bet_id)ack.add(r.request_id);else lastError=r.error;}
  return {ok:true,value:v};}catch(e){lastError=e.message;return {ok:false,error:e.message};}
 });
 await page.route(host+'/qa-host',route=>route.fulfill({contentType:'text/html',body:'<iframe></iframe>'}));
 await page.route(host+'/qa-game',route=>route.fulfill({contentType:'text/html',body:fs.readFileSync('hosted-game-center/dist/games/original-games/'+file+'.html')}));
 await page.goto(host+'/qa-host');
 await page.evaluate(()=>{addEventListener('message',async e=>{if(!e.data?.action)return;const r=await window.stageBridge(e.data);e.source.postMessage({type:'sharika:original-response',id:e.data.id,...r},e.origin);});document.querySelector('iframe').src='/qa-game';});
 const frame=page.frames().find(f=>f.parentFrame());await frame.waitForSelector(selector,{timeout:12000});
 const deadline=Date.now()+45000;while(openUntil-Date.now()<4500 && Date.now()<deadline)await sleep(150);
 if(openUntil-Date.now()<4000)throw Error(lastError||'no verified open round');
 const ms=await frame.evaluate(sel=>{const t=performance.now();for(let i=0;i<30;i++)document.querySelector(sel).click();return Math.round(performance.now()-t)},selector);
 for(let i=0;i<70&&ack.size<30;i++)await sleep(150);
 return {clicks:30,dispatch_ms:ms,app_ids:received.size,server_receipts:ack.size,lastError};
 }finally{await page.close();}
 });
 }
 }finally{await browser.close();}
 fs.writeFileSync('staging-qa-results.json',JSON.stringify(results,null,2));
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
