import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {chromium} from 'playwright';

const html=readFileSync(new URL('../../android-staging/app/src/main/assets/star-ludo/index.html',import.meta.url),'utf8');
function makeMatch(count){
 const colors=count===2?[0,2]:[0,1,2,3];
 const players=colors.map((color,i)=>({uid:'u'+(i+1),name:'Player '+(i+1),color,boardSeat:color,
  tokens:[-1,-1,-1,-1],moves:0,captures:0,progress:0,finishedTokens:0}));
 return {id:count===2?'m1':'m4',gameId:'star-ludo-1',phase:'active',version:1,viewerUID:'u1',ownerUID:'u1',
  state:{phase:'roll',mode:'quick',players,turn:0,turnPlayer:'u1',dice:null,legal:[],message:'',winner:null}};
}
test('Ludo browser: opposite-corner dice, turn ownership, legal token and move progress',async()=>{
 const matches={m1:makeMatch(2),m4:makeMatch(4)};
 let redeemed=false;
 const server=createServer(async(req,res)=>{
  const chunks=[];for await(const chunk of req)chunks.push(chunk);
  const raw=Buffer.concat(chunks).toString();
  res.setHeader('content-type','application/json; charset=utf-8');
  if(req.url==='/api/sharika/session/redeem'&&req.method==='POST'){
   const body=JSON.parse(raw);redeemed=body.launch_ticket==='A'.repeat(43)&&body.game_slug==='star-ludo-1';
   res.setHeader('set-cookie','__Host-sharika_game_session='+('B'.repeat(43))+'; Path=/; HttpOnly; SameSite=Lax');
   res.writeHead(201);res.end(JSON.stringify({ok:true,game_slug:body.game_slug}));return;
  }
  const match=req.url.match(/^\/api\/matches\/(m1|m4)(?:\/commands)?$/);
  if(match){
   const id=match[1],record=matches[id];
   if(req.method==='GET'){res.writeHead(200);res.end(JSON.stringify(record));return}
   const body=JSON.parse(raw),st=record.state;
   if(body.type==='roll'){st.phase='move';st.dice=6;st.legal=[0,1,2,3];}
   else if(body.type==='move'){st.players[0].tokens[body.payload.token]=0;st.players[0].moves++;st.players[0].progress++;st.phase='roll';st.dice=null;st.turn=1;st.turnPlayer=st.players[1].uid;st.legal=[];st.message=''}
   record.version++;res.writeHead(200);res.end(JSON.stringify(record));return;
  }
  if(req.url.startsWith('/games/star-ludo-1/index.html')){res.setHeader('content-type','text/html; charset=utf-8');res.writeHead(200);res.end(html);return}
  res.writeHead(404);res.end(JSON.stringify({error:'not_found'}));
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const address=server.address(),origin='http://127.0.0.1:'+address.port;
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 try{
  const page=await browser.newPage({viewport:{width:1100,height:850}});
  await page.goto(origin+'/games/star-ludo-1/index.html?match=m1&ticket='+('A'.repeat(43)));
  await page.locator('#p0 .dice button').waitFor({state:'visible'});
  assert.equal(redeemed,true,'one-time launch ticket must be exchanged for the HttpOnly session');
  assert.equal(await page.locator('#p0').isVisible(),true);
  assert.equal(await page.locator('#p2').isVisible(),true);
  assert.equal(await page.locator('#p1').isVisible(),false);
  assert.equal(await page.locator('#p3').isVisible(),false);
  assert.equal(await page.locator('#p0 .dice button').isEnabled(),true);
  assert.equal(await page.locator('#p2 .dice button').isEnabled(),false);
  await page.locator('#p0 .dice button').click();
  await page.locator('#board .token.legal').first().waitFor({state:'visible'});
  await page.locator('#board .token.legal').first().click();
  await page.waitForFunction(()=>document.querySelector('#p0 .pstats')?.textContent.includes('চাল 1'));
  assert.match(await page.locator('#p0 .pstats').textContent(),/এগিয়েছে 1/);
  assert.equal(await page.locator('#p2').evaluate(el=>el.classList.contains('active')),true);
  const mobile=await browser.newPage({viewport:{width:390,height:844}});
  await mobile.goto(origin+'/games/star-ludo-1/index.html?match=m4&ticket='+('A'.repeat(43)));
  await mobile.locator('#p3').waitFor({state:'visible'});
  assert.equal(await mobile.locator('#p0').isVisible(),true);
  assert.equal(await mobile.locator('#p1').isVisible(),true);
  assert.equal(await mobile.locator('#p2').isVisible(),true);
  assert.equal(await mobile.locator('#p3').isVisible(),true);
  await mobile.close();await page.close();
 }finally{await browser.close();await new Promise(resolve=>server.close(resolve))}
});
