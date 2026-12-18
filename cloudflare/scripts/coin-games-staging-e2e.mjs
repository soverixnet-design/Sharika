import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {writeFileSync} from 'node:fs';

const ACCOUNT_ID='d81cf7c48fb9b36d468cb0a08720cd74';
const CENTRAL_DB='b2c62252-12a5-4740-90c7-01a536d9a39a';
const GAME_DB='efab521f-9e92-457f-8e16-a51804fc63b7';
const GAME_ORIGIN='https://games-private-staging.sharika.app';
const QA_UID='qa:coin-games-e2e-'+(process.env.GITHUB_RUN_ID||Date.now().toString())+'-'+(process.env.GITHUB_RUN_ATTEMPT||'1');
const QA_SEED=100000000;
const MIN_QA_BALANCE=10000000;
const API_TOKEN=process.env.CLOUDFLARE_API_TOKEN||'';
const roomRoundSlugs=[
 'star-royal-1','star-royal-2','star-royal-3',
 'star-orbit-1','star-orbit-2','star-orbit-3',
 'star-football-1','star-football-2','star-football-3',
 'star-racing-1','star-racing-2','star-racing-3',
 'star-monkey-1','star-monkey-2','star-monkey-3',
 'star-forest-1','star-forest-2','star-forest-3',
 'star-77','star-tp','star-tpjp','lantern','star-food','star-fruit','star-lion'
];
const slotGames=[
 {slug:'star-777',api:'slot777',stake:10,maxTries:80},
 {slug:'star-777-pro',api:'slot777pro',stake:10,maxTries:80},
 {slug:'star-box',api:'starbox',stake:50,maxTries:40,pick:0}
];
const allSlugs=[...roomRoundSlugs,...slotGames.map(x=>x.slug),'star-rocket'];
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,Math.max(0,ms)));
const sha=value=>createHash('sha256').update(value).digest('hex');
const fail=(message)=>{throw new Error(message)};
const records=new Map(allSlugs.map(slug=>[slug,{game:slug,open:false,play:false,debit:false,payout:false,realWallet:false,errors:[]}]));
let startedAt=Math.floor(Date.now()/1000);

async function d1(databaseId,sql,params=[]){
 const response=await fetch('https://api.cloudflare.com/client/v4/accounts/'+ACCOUNT_ID+'/d1/database/'+databaseId+'/query',{
  method:'POST',headers:{authorization:'Bearer '+API_TOKEN,'content-type':'application/json'},
  body:JSON.stringify({sql,params})
 });
 let payload;try{payload=await response.json()}catch{fail('Cloudflare D1 returned non-JSON response ('+response.status+')')}
 if(!response.ok||payload.success!==true||payload.errors?.length){
  const detail=(payload.errors||[]).map(x=>x.message||x.code||'D1 error').join('; ');
  fail('D1 query failed ('+response.status+'): '+(detail||'unknown error'));
 }
 const result=payload.result?.[0]||{};
 return {rows:result.results||[],changes:Number(result.meta?.changes||0),meta:result.meta||{}};
}
async function ensureQaAccount(){
 let found=await d1(CENTRAL_DB,'SELECT public_no,coins,status,minor FROM sharika_users WHERE auth_uid=?',[QA_UID]);
 if(!found.rows.length){
  const candidates=Array.from({length:999},(_,i)=>'('+(99000001+i)+')').join(',');
  const available=await d1(CENTRAL_DB,
   'WITH candidates(n) AS (VALUES '+candidates+') SELECT n FROM candidates WHERE NOT EXISTS(SELECT 1 FROM sharika_users u WHERE u.public_no=candidates.n) AND NOT EXISTS(SELECT 1 FROM sharika_special_ids s WHERE length(s.special_id)=8 AND CAST(s.special_id AS INTEGER)=candidates.n) LIMIT 1');
  if(!available.rows.length)fail('No unused staging QA public ID is available');
  const publicNo=Number(available.rows[0].n);
  await d1(CENTRAL_DB,"INSERT INTO sharika_users(public_no,auth_uid,name,birthdate,minor,country,coins,status) VALUES(?,?,?,'2000-01-01',0,'QA',?,'active')",
   [publicNo,QA_UID,'Coin Game QA',QA_SEED]);
  await d1(CENTRAL_DB,"INSERT INTO sharika_wallet_ledger(auth_uid,currency,delta,balance_after,reason,request_id) VALUES(?,'coins',?,?,'qa_seed','qa-coin-games-seed-v1')",
   [QA_UID,QA_SEED,QA_SEED]);
  found=await d1(CENTRAL_DB,'SELECT public_no,coins,status,minor FROM sharika_users WHERE auth_uid=?',[QA_UID]);
 }else{
  const user=found.rows[0];
  if(Number(user.minor)!==0)fail('Synthetic QA account is unexpectedly marked minor');
  if(user.status!=='active'){
   await d1(CENTRAL_DB,"UPDATE sharika_users SET status='active' WHERE auth_uid=?",[QA_UID]);
  }
  if(Number(user.coins)<MIN_QA_BALANCE)fail('Synthetic QA wallet is below the safe test balance; refusing to top up implicitly');
 }
 return found.rows[0];
}
async function blockQaAccount(){
 if(!API_TOKEN)return;
 try{await d1(CENTRAL_DB,"UPDATE sharika_users SET status='blocked' WHERE auth_uid=?",[QA_UID]);}
 catch(error){console.error('QA account cleanup warning:',String(error.message||error));}
}
async function walletBalance(){
 const q=await d1(CENTRAL_DB,'SELECT coins FROM sharika_users WHERE auth_uid=?',[QA_UID]);
 if(!q.rows.length)fail('Synthetic QA wallet disappeared');
 return Number(q.rows[0].coins);
}
async function gameConfigs(){
 const values=allSlugs.map(()=>'?').join(',');
 const q=await d1(CENTRAL_DB,
  "SELECT i.game_slug,i.launch_path,i.enabled,i.wallet_mode,COALESCE(p.published,0) AS published FROM sharika_game_integrations i LEFT JOIN sharika_center_publishing p ON p.kind='game' AND p.id=i.game_slug WHERE i.game_slug IN ("+values+") ORDER BY i.game_slug",allSlugs);
 if(q.rows.length!==29)fail('Expected 29 coin game integrations; found '+q.rows.length);
 for(const row of q.rows){
  if(Number(row.enabled)!==1||row.wallet_mode!=='sharika-coins'||Number(row.published)!==1||typeof row.launch_path!=='string'||!row.launch_path.startsWith('/'))
   fail('Game integration is not fully enabled/published on Sharika Coins: '+row.game_slug);
 }
 return new Map(q.rows.map(row=>[row.game_slug,row]));
}
async function createContext(slug,config){
 const record=records.get(slug);
 const ticket=randomBytes(32).toString('base64url');
 const now=Math.floor(Date.now()/1000);
 await d1(CENTRAL_DB,'INSERT INTO sharika_game_launch_sessions(id,ticket_hash,game_slug,auth_uid,room_id,table_id,game_mode,expires_at) VALUES(?,?,?,?,?,?,?,?)',
  [randomUUID(),sha(ticket),slug,QA_UID,null,'main','center',now+900]);
 const redeemed=await fetch(GAME_ORIGIN+'/api/sharika/session/redeem',{
  method:'POST',headers:{origin:GAME_ORIGIN,'sec-fetch-site':'same-origin','content-type':'application/json'},
  body:JSON.stringify({launch_ticket:ticket,game_slug:slug})
 });
 const cookieHeader=redeemed.headers.get('set-cookie')||'';
 const cookie=cookieHeader.split(';')[0];
 let redeemBody={};try{redeemBody=await redeemed.json()}catch{}
 if(!redeemed.ok||!cookie.includes('='))fail('Game session redeem failed for '+slug+' ('+redeemed.status+'): '+JSON.stringify(redeemBody));
 const ctx={slug,config,cookie,record};
 try{
  const page=await fetch(new URL(config.launch_path,GAME_ORIGIN),{headers:{cookie,origin:GAME_ORIGIN,'sec-fetch-site':'same-origin'}});
  const html=await page.text();
  record.open=page.ok&&page.headers.get('content-type')?.includes('text/html')&&html.length>500;
  if(!record.open)record.errors.push('game page did not return a usable HTML document ('+page.status+')');
 }catch(error){record.errors.push('page open: '+String(error.message||error))}
 return ctx;
}
async function gameRequest(ctx,path,{method='GET',body,headers={}}={}){
 const requestHeaders={cookie:ctx.cookie,origin:GAME_ORIGIN,'sec-fetch-site':'same-origin',...headers};
 if(body!==undefined)requestHeaders['content-type']='application/json';
 const response=await fetch(new URL(path,GAME_ORIGIN),{
  method,headers:requestHeaders,body:body===undefined?undefined:JSON.stringify(body),
  signal:AbortSignal.timeout(20000)
 });
 const raw=await response.text();let data;
 try{data=JSON.parse(raw)}catch{fail(ctx.slug+' '+path+' returned non-JSON HTTP '+response.status)}
 if(!response.ok)fail(ctx.slug+' '+path+' HTTP '+response.status+': '+JSON.stringify(data));
 return data;
}
async function txRows(slug,roundId){
 const q=await d1(CENTRAL_DB,
  "SELECT t.action,t.amount,t.round_id,t.request_id,t.balance_after,l.delta,l.balance_after AS ledger_balance,l.reason FROM sharika_hosted_game_transactions t LEFT JOIN sharika_wallet_ledger l ON l.auth_uid=t.auth_uid AND l.currency='coins' AND l.request_id='hosted-game:'||t.action||':'||t.game_slug||':'||t.request_id WHERE t.auth_uid=? AND t.game_slug=? AND t.round_id=? AND t.created_at>=? ORDER BY t.created_at,t.id",
  [QA_UID,slug,String(roundId),startedAt]);
 return q.rows;
}
async function txRowsForGame(slug){
 const q=await d1(CENTRAL_DB,
  "SELECT t.action,t.amount,t.round_id,t.request_id,t.balance_after,l.delta,l.balance_after AS ledger_balance,l.reason FROM sharika_hosted_game_transactions t LEFT JOIN sharika_wallet_ledger l ON l.auth_uid=t.auth_uid AND l.currency='coins' AND l.request_id='hosted-game:'||t.action||':'||t.game_slug||':'||t.request_id WHERE t.auth_uid=? AND t.game_slug=? AND t.created_at>=? ORDER BY t.created_at,t.id",
  [QA_UID,slug,startedAt]);
 return q.rows;
}
function verifiedRow(row,action){
 if(!row)fail('missing '+action+' transaction for '+(row?.round_id||'game round'));
 const amount=Number(row.amount),delta=Number(row.delta),balance=Number(row.balance_after),ledgerBalance=Number(row.ledger_balance);
 if(!Number.isSafeInteger(amount)||amount<=0||!Number.isSafeInteger(balance)||delta!==(action==='debit'?-amount:amount)||ledgerBalance!==balance)
  fail('wallet ledger does not match '+action+' transaction');
 const expectedReason=action==='debit'?'game_bet':'game_win';
 if(row.reason!==expectedReason)fail('unexpected '+action+' ledger reason: '+row.reason);
 return row;
}
async function roomState(ctx){
 const data=await gameRequest(ctx,'/api/room-round/state');
 if(data.scope?.gameId!==ctx.slug||!data.state?.round||!Array.isArray(data.state.slotCaps))fail('room-round state did not match the active game session');
 return data.state;
}
async function waitForRoomBet(ctx){
 let state=await roomState(ctx);
 const deadline=Date.now()+180000;
 for(let attempt=0;attempt<5&&Date.now()<deadline;attempt++){
  const round=state.round,roundMs=Number(round.roundMs)||30000,serverTime=Number(state.serverTime)||Date.now();
  if(round.phase==='bet'&&Number(round.msLeft)>2500)return state;
  const nextStart=(Math.floor(serverTime/roundMs)+1)*roundMs;
  await sleep(Math.min(Math.max(250,nextStart-Date.now()+400),Math.max(0,deadline-Date.now())));
  if(Date.now()<deadline)state=await roomState(ctx);
 }
 fail('no usable betting window within 180 seconds for '+ctx.slug);
}
async function prepareRoomBet(ctx){
 const record=ctx.record,initial=await walletBalance();
 try{
  const initialState=await roomState(ctx);
  record.realWallet=Number(initialState.balance)===initial;
  for(let attempt=0;attempt<3;attempt++){
   const state=await waitForRoomBet(ctx);
   const roundId=String(state.round.id),amount=Number(state.chips?.[0]||10),slotCount=state.slotCaps.length;
   if(!slotCount||!Number.isSafeInteger(amount)||amount<1)fail('invalid room-round stake/slot configuration');
   const bets=Array.from({length:slotCount},(_,slot)=>({slot,amount}));
   const commandId='qa-coin-'+ctx.slug+'-'+randomUUID().replaceAll('-','').slice(0,24);
   let placed;
   try{placed=await gameRequest(ctx,'/api/room-round/bets',{method:'POST',body:{command_id:commandId,round_id:roundId,bets}})}
   catch(error){if(String(error.message).includes('round_closed')&&attempt<5)continue;throw error}
   const rows=await txRows(ctx.slug,roundId),debitRows=rows.filter(x=>x.action==='debit'&&x.reason==='game_bet');
   debitRows.forEach(row=>verifiedRow(row,'debit'));
   const stake=bets.reduce((sum,x)=>sum+x.amount,0),debited=debitRows.reduce((sum,row)=>sum+Number(row.amount),0);
   const lastDebit=debitRows[debitRows.length-1];
   if(debited!==stake||Number(placed.total)!==stake||!lastDebit||Number(placed.balance)!==Number(lastDebit.balance_after))
    fail('room-round debit receipt does not match the real wallet');
   record.debit=true;
   record.realWallet=record.realWallet&&Number(placed.balance)===Number(lastDebit.balance_after);
   record.errors=record.errors.filter(x=>!x.startsWith('room-round'));
   const serverTime=Number(state.serverTime)||Date.now(),roundMs=Number(state.round.roundMs)||30000;
   return {ctx,roundId,endAt:(Math.floor(serverTime/roundMs)+1)*roundMs+800,stake};
  }
  fail('room-round could not accept a bet after three fresh windows');
 }catch(error){record.errors.push('room-round play: '+String(error.message||error));return null}
}
async function settleRoomBet(item){
 const {ctx,roundId,endAt,stake}=item,record=ctx.record;
 await sleep(Math.max(0,endAt-Date.now()));
 try{
  let state=await roomState(ctx),settlement=(state.settlementRecords||[]).find(x=>String(x.roundId)===roundId);
  for(let attempt=0;!settlement&&attempt<12;attempt++){await sleep(500);state=await roomState(ctx);settlement=(state.settlementRecords||[]).find(x=>String(x.roundId)===roundId)}
  if(!settlement)fail('round did not settle for '+roundId);
  if(Number(settlement.stake)!==stake||Number(settlement.payout)<=0)fail('game completed but did not return a positive winning payout');
  const rows=await txRows(ctx.slug,roundId),debitRows=rows.filter(x=>x.action==='debit'&&x.reason==='game_bet'),creditRows=rows.filter(x=>x.action==='credit'&&x.reason==='game_win');
  debitRows.forEach(row=>verifiedRow(row,'debit'));creditRows.forEach(row=>verifiedRow(row,'credit'));
  if(debitRows.reduce((sum,row)=>sum+Number(row.amount),0)!==stake||creditRows.reduce((sum,row)=>sum+Number(row.amount),0)<Number(settlement.payout))
   fail('wallet debit/credit receipts do not match the game settlement');
  const balance=await walletBalance();
  if(Number(state.balance)!==balance){
   state=await roomState(ctx);
   if(Number(state.balance)!==await walletBalance())fail('room-round display balance differs from Sharika wallet');
  }
  record.play=true;record.debit=true;record.payout=true;record.realWallet=record.realWallet&&debitRows.length>0&&creditRows.length>0;
 }catch(error){record.errors.push('room-round settlement: '+String(error.message||error))}
}
async function testRoomRoundGames(contexts){
 // Test one game at a time against the shared QA wallet. Concurrent games
 // can legitimately advance the same wallet between balance snapshots and
 // make a per-game receipt comparison nondeterministic.
 const prepared=[];
 for(const ctx of contexts){
  const item=await prepareRoomBet(ctx);
  if(item)prepared.push(item);
 }
 prepared.sort((a,b)=>a.endAt-b.endAt);
 for(const item of prepared)await settleRoomBet(item);
}
async function testSlotGame(ctx,slot){
 const record=ctx.record,initial=await walletBalance();
 try{
  const state=await gameRequest(ctx,'/v1/games/'+slot.api+'/state');
  record.realWallet=Number(state.balance)===initial;
  let expectedBalance=initial,won=false,attempts=0;
  const rounds=[];
  for(;attempts<slot.maxTries;attempts++){
   const key='qa-slot-'+ctx.slug+'-'+randomUUID().replaceAll('-','');
   const body={amount:slot.stake,...(slot.pick===undefined?{}:{pick:slot.pick})};
   const spin=await gameRequest(ctx,'/v1/games/'+slot.api+'/spin',{method:'POST',body,headers:{'Idempotency-Key':key}});
   if(!spin.roundId||Number(spin.bet)!==slot.stake||!Number.isSafeInteger(Number(spin.win)))fail('slot spin did not return a valid game round');
   expectedBalance-=slot.stake;
   if(Number(spin.balance)!==expectedBalance)record.realWallet=false;
   const stopped=await gameRequest(ctx,'/v1/games/'+slot.api+'/stop',{method:'POST',body:{round_id:spin.roundId}});
   if(stopped.settled!==true||Number(stopped.win)!==Number(spin.win))fail('slot spin did not settle the same result');
   expectedBalance+=Number(spin.win);
   if(Number(stopped.balance)!==expectedBalance)record.realWallet=false;
   rounds.push({roundId:spin.roundId,win:Number(spin.win)});
   record.play=true;
   if(Number(spin.win)>0){won=true;break}
   await sleep(100);
  }
  const allRows=await txRowsForGame(ctx.slug);
  for(const round of rounds){
   const rows=allRows.filter(x=>String(x.round_id)===String(round.roundId));
   const debit=verifiedRow(rows.find(x=>x.action==='debit'&&x.reason==='game_bet'),'debit');
   if(Number(debit.amount)!==slot.stake)record.realWallet=false;
   if(round.win>0){
    const credit=verifiedRow(rows.find(x=>x.action==='credit'&&x.reason==='game_win'),'credit');
    if(Number(credit.amount)!==round.win)record.realWallet=false;
    record.payout=true;
   }else if(rows.some(x=>x.action==='credit'))fail('zero-win slot round unexpectedly credited a payout');
  }
  record.debit=rounds.length>0&&rounds.every(round=>allRows.some(x=>String(x.round_id)===String(round.roundId)&&x.action==='debit'&&x.reason==='game_bet'));
  if(expectedBalance!==await walletBalance())record.realWallet=false;
  if(!won)record.errors.push('no winning result found after '+attempts+' real spins; debit/play worked but payout path was not observed');
 }catch(error){record.errors.push('slot play: '+String(error.message||error))}
}
async function rocketState(ctx,lifecycle){
 return await gameRequest(ctx,'/v1/games/crash/state',{headers:{'X-Crash-Lifecycle':lifecycle}});
}
async function testRocket(ctx){
 const record=ctx.record,initial=await walletBalance();
 try{
  const bootstrap=await gameRequest(ctx,'/v1/games/crash/bootstrap',{method:'POST',body:{}});
  const lifecycle=String(bootstrap.lifecycle||'');
  if(!lifecycle||!bootstrap.state||Number(bootstrap.state.balance)!==initial)record.realWallet=false;
  else record.realWallet=true;
  let won=false,attempts=0;
  for(;attempts<30;attempts++){
   let state=await rocketState(ctx,lifecycle);
   for(let wait=0;!(state.phase==='bet'&&Number(state.countdown)>2)&&wait<80;wait++){
    await sleep(250);state=await rocketState(ctx,lifecycle);
   }
   if(!(state.phase==='bet'&&Number(state.countdown)>2))fail('Rocket did not expose a safe betting window');
   const roundId=String(state.round_id),key='qa-rocket-bet-'+randomUUID().replaceAll('-','');
   let bet;
   try{bet=await gameRequest(ctx,'/v1/games/crash/bets',{method:'POST',body:{round_id:roundId,slot:0,amount:100},
    headers:{'Idempotency-Key':key,'X-Crash-Lifecycle':lifecycle}})}
   catch(error){if(String(error.message).includes('round_locked')&&attempt<29)continue;throw error}
   const debitRows=await txRows(ctx.slug,roundId),debit=verifiedRow(debitRows.find(x=>x.action==='debit'),'debit');
   if(Number(debit.amount)!==100||Number(bet.balance)!==Number(debit.balance_after))record.realWallet=false;
   record.debit=true;record.play=true;
   let cashed=false;
   for(let poll=0;poll<180;poll++){
    state=await rocketState(ctx,lifecycle);
    const pos=state.positions?.[0];
    if(pos?.status==='cashed'){cashed=true;break}
    const serverNow=Number(state.server_time)||Date.now();
    const takeoffAt=Number(state.take_off_at)||serverNow;
    const multiplier=Math.floor(Math.exp(Number(state.rate)*Math.max(0,serverNow-takeoffAt)/1000)*100)/100;
    if(state.phase==='run'&&multiplier>=1.1){
     try{
      const cashout=await gameRequest(ctx,'/v1/games/crash/cashouts',{method:'POST',body:{round_id:roundId,slot:0},
       headers:{'Idempotency-Key':'qa-rocket-cashout-'+randomUUID().replaceAll('-',''),'X-Crash-Lifecycle':lifecycle}});
      if(Number(cashout.reward)>100){
       const rows=await txRows(ctx.slug,roundId),credit=verifiedRow(rows.find(x=>x.action==='credit'),'credit');
       if(Number(credit.amount)!==Number(cashout.reward)||Number(cashout.balance)!==Number(credit.balance_after))record.realWallet=false;
       won=true;cashed=true;record.payout=true;
      }
      break;
     }catch(error){if(!String(error.message).includes('round_locked'))throw error}
    }
    if(state.phase==='crashed'||pos?.status==='lost')break;
    await sleep(150);
   }
   if(won)break;
   if(!cashed)continue;
  }
  if(!won)record.errors.push('Rocket did not produce a successful cashout in '+attempts+' attempts');
  const finalState=await rocketState(ctx,lifecycle);
  if(Number(finalState.balance)!==await walletBalance())record.realWallet=false;
  await gameRequest(ctx,'/v1/games/crash/leave',{method:'POST',body:{},headers:{'X-Crash-Lifecycle':lifecycle}}).catch(()=>{});
 }catch(error){record.errors.push('Rocket play: '+String(error.message||error))}
}
async function main(){
 if(process.env.COIN_GAMES_E2E_ENABLED!=='true')fail('Set COIN_GAMES_E2E_ENABLED=true to run this staging-only wallet test');
 if(process.env.CLOUDFLARE_ACCOUNT_ID!==ACCOUNT_ID)fail('Refusing to run against a non-staging Cloudflare account');
 if(!API_TOKEN)fail('CLOUDFLARE_API_TOKEN is required for staging QA wallet setup');
 if(!GAME_ORIGIN.includes('staging'))fail('Refusing non-staging game origin');
 const qa=await ensureQaAccount();
 console.log('STAGING_QA_ACCOUNT_READY public_no='+qa.public_no+' (synthetic account; blocked after run)');
 const configs=await gameConfigs();
 const contexts=[];
 for(const slug of allSlugs){
  const record=records.get(slug);
  try{const ctx=await createContext(slug,configs.get(slug));contexts.push(ctx);console.log('GAME_OPEN '+slug+' '+(record.open?'PASS':'FAIL'));}
  catch(error){record.errors.push('session/open: '+String(error.message||error));console.log('GAME_OPEN '+slug+' FAIL');}
 }
 const roomContexts=contexts.filter(x=>roomRoundSlugs.includes(x.slug));
 await testRoomRoundGames(roomContexts);
 for(const slot of slotGames){
  const ctx=contexts.find(x=>x.slug===slot.slug);
  if(ctx)await testSlotGame(ctx,slot);
 }
 const rocket=contexts.find(x=>x.slug==='star-rocket');
 if(rocket)await testRocket(rocket);
 for(const slug of allSlugs){
  const r=records.get(slug);
  console.log('COIN_GAME_RESULT '+JSON.stringify(r));
 }
 const passed=allSlugs.filter(slug=>{const r=records.get(slug);return r.open&&r.play&&r.debit&&r.payout&&r.realWallet}).length;
 const report={environment:'staging',tested_at:new Date().toISOString(),qa_account:QA_UID,total:allSlugs.length,passed,failed:allSlugs.length-passed,games:allSlugs.map(slug=>records.get(slug))};
 writeFileSync('coin-games-e2e-results.json',JSON.stringify(report,null,2));
 console.log('COIN_GAME_SUMMARY '+passed+'/'+allSlugs.length+' passed');
 if(passed!==allSlugs.length)process.exitCode=1;
}
try{await main()}catch(error){console.error('COIN_GAMES_E2E_FATAL '+String(error.message||error));process.exitCode=1}
finally{await blockQaAccount()}
