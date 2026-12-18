import {validateRocketBet,rocketMultiplier,rocketCashout,rocketAutoCashout,validateRocketRoundTotal,rocketCrashPoint} from './sharika-rocket.mjs';
import {createHostedGameWalletIntent,executeHostedGameWalletIntent} from './sharika-wallet-saga.mjs';

const SLUG='star-rocket';
const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'};
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:JSON_HEADERS});
const sha=async value=>{const d=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));return [...new Uint8Array(d)].map(x=>x.toString(16).padStart(2,'0')).join('')};
const requestId=async(prefix,value)=>prefix+':'+await sha(value);
const validSession=s=>s&&s.gameSlug===SLUG&&['room','center'].includes(s.gameMode)&&typeof s.authUid==='string'&&typeof s.roomId==='string'&&typeof s.tableId==='string'&&typeof s.gameSessionToken==='string';
const token=()=>[...crypto.getRandomValues(new Uint8Array(32))].map(x=>x.toString(16).padStart(2,'0')).join('');
const crashAt=r=>Number(r.takeoff_at)+Math.ceil(Math.log(Number(r.crash_point))/Number(r.rate)*1000);
const phaseAt=(r,now)=>now<Number(r.takeoff_at)?'bet':now<crashAt(r)?'run':now<crashAt(r)+4000?'crashed':'settle';

async function ensureCurrentRound(db,now){
 await db.prepare("INSERT OR IGNORE INTO hosted_game_rocket_control(game_slug,round_id,updated_at) VALUES('star-rocket',NULL,?)").bind(now).run();
 let control=await db.prepare("SELECT round_id FROM hosted_game_rocket_control WHERE game_slug='star-rocket'").first();
 let round=control?.round_id?await db.prepare("SELECT * FROM hosted_game_rocket_rounds WHERE round_id=?").bind(control.round_id).first():null;
 if(!round||now>=crashAt(round)+4000){
  if(round)await db.prepare("UPDATE hosted_game_rocket_rounds SET phase='settle',updated_at=? WHERE round_id=?").bind(now,round.round_id).run();
  const id='rocket-'+crypto.randomUUID(),word=crypto.getRandomValues(new Uint32Array(1))[0],point=rocketCrashPoint(word),takeoff=now+8000;
  await db.prepare("INSERT INTO hosted_game_rocket_rounds(round_id,rate,takeoff_at,crash_point,phase,created_at,updated_at) VALUES(?,0.06,?,?,'bet',CURRENT_TIMESTAMP,?)").bind(id,takeoff,point,now).run();
  await db.prepare("UPDATE hosted_game_rocket_control SET round_id=?,updated_at=? WHERE game_slug='star-rocket' AND round_id IS ?").bind(id,now,control?.round_id??null).run();
  control=await db.prepare("SELECT round_id FROM hosted_game_rocket_control WHERE game_slug='star-rocket'").first();
  if(control?.round_id!==id){
   await db.prepare("DELETE FROM hosted_game_rocket_rounds WHERE round_id=? AND NOT EXISTS(SELECT 1 FROM hosted_game_rocket_control WHERE round_id=?)").bind(id,id).run();
  }
  round=await db.prepare("SELECT * FROM hosted_game_rocket_rounds WHERE round_id=?").bind(control.round_id).first();
 }
 if(!round)throw new Error('rocket_round_unavailable');
 const phase=phaseAt(round,now);
 if(round.phase!==phase)await db.prepare("UPDATE hosted_game_rocket_rounds SET phase=?,updated_at=? WHERE round_id=?").bind(phase,now,round.round_id).run();
 return {...round,phase};
}

async function ensureDebitIntent({db,session,row}){
 const rid=await requestId('rocket-bet',[SLUG,session.authUid,row.bet_request_hash].join(':'));
 const payload={kind:'star-rocket-bet',round_id:row.round_id,slot:Number(row.slot),amount:Number(row.amount)};
 const intent=await createHostedGameWalletIntent({db,session,action:'debit',amount:Number(row.amount),requestId:rid,roundId:row.round_id,payload});
 if(intent.id!==row.debit_intent_id)throw new Error('rocket_debit_intent_conflict');
 return intent;
}
async function completeDebit({db,env,session,row}){
 await ensureDebitIntent({db,session,row});
 const receipt=await executeHostedGameWalletIntent({db,env,session,intentId:row.debit_intent_id});
 if(receipt.status!=='complete')throw new Error('rocket_debit_not_complete');
 await db.prepare("UPDATE hosted_game_rocket_positions SET status='joined',debit_receipt_coins=?,updated_at=CURRENT_TIMESTAMP WHERE round_id=? AND auth_uid=? AND slot=? AND status='debit_pending'")
  .bind(receipt.coins,row.round_id,session.authUid,row.slot).run();
 return receipt;
}

async function createCreditIntent({db,session,row}){
 const rid=await requestId('rocket-cashout',[session.gameSlug,session.authUid,row.round_id,row.slot].join(':'));
 const payload={kind:'star-rocket-cashout',round_id:row.round_id,slot:Number(row.slot),stake:Number(row.amount),point:Number(row.cashout_point),reward:Number(row.reward)};
 const intent=await createHostedGameWalletIntent({db,session,action:'credit',amount:Number(row.reward),requestId:rid,roundId:row.round_id,payload});
 await db.prepare("UPDATE hosted_game_rocket_positions SET credit_intent_id=?,updated_at=CURRENT_TIMESTAMP WHERE round_id=? AND auth_uid=? AND slot=? AND status='cashout_pending' AND credit_intent_id IS NULL")
  .bind(intent.id,row.round_id,session.authUid,row.slot).run();
 const saved=await db.prepare("SELECT * FROM hosted_game_rocket_positions WHERE round_id=? AND auth_uid=? AND slot=?").bind(row.round_id,session.authUid,row.slot).first();
 if(!saved||saved.credit_intent_id!==intent.id)throw new Error('rocket_credit_intent_conflict');
 return saved;
}

async function completeCredit({db,env,session,row}){
 let saved=row;
 if(!saved.credit_intent_id)saved=await createCreditIntent({db,session,row:saved});
 const receipt=await executeHostedGameWalletIntent({db,env,session,intentId:saved.credit_intent_id});
 if(receipt.status!=='complete')throw new Error('rocket_credit_not_complete');
 await db.prepare("UPDATE hosted_game_rocket_positions SET status='cashed',credit_receipt_coins=?,updated_at=CURRENT_TIMESTAMP WHERE round_id=? AND auth_uid=? AND slot=? AND status='cashout_pending'")
  .bind(receipt.coins,saved.round_id,session.authUid,saved.slot).run();
 const result=await db.prepare("SELECT * FROM hosted_game_rocket_positions WHERE round_id=? AND auth_uid=? AND slot=?").bind(saved.round_id,session.authUid,saved.slot).first();
 if(!result||result.status!=='cashed')throw new Error('rocket_cashout_receipt_persist_failed');
 return {row:result,receipt};
}

async function markCashoutPending({db,session,row,point,reward,requestHash,round,now=Date.now(),allowAfterCrash=false,cashoutType='manual'}){
 const end=crashAt(round);
 await db.prepare("UPDATE hosted_game_rocket_positions SET status='cashout_pending',cashout_point=?,reward=?,cashout_request_hash=?,cashout_type=?,credit_intent_id=NULL,updated_at=CURRENT_TIMESTAMP WHERE round_id=? AND auth_uid=? AND slot=? AND status='joined' AND EXISTS(SELECT 1 FROM hosted_game_rocket_rounds r WHERE r.round_id=? AND ? >= r.takeoff_at AND (? < ? OR ?=1))")
  .bind(point,reward,requestHash,cashoutType,row.round_id,session.authUid,row.slot,round.round_id,now,now,end,allowAfterCrash?1:0).run();
 const saved=await db.prepare("SELECT * FROM hosted_game_rocket_positions WHERE round_id=? AND auth_uid=? AND slot=?").bind(row.round_id,session.authUid,row.slot).first();
 if(!saved||!['cashout_pending','cashed'].includes(saved.status))throw new Error('rocket_cashout_state_conflict');
 return saved;
}

async function processPosition({db,env,session,row,round,auto,now}){
 let current=row,freshCoins=null;
 if(current.status==='debit_pending'){
  if(round.phase!=='bet'){
   await db.prepare("UPDATE hosted_game_rocket_positions SET status='manual_review',updated_at=CURRENT_TIMESTAMP WHERE round_id=? AND auth_uid=? AND slot=? AND status='debit_pending'")
    .bind(current.round_id,session.authUid,current.slot).run();
   current=await db.prepare("SELECT * FROM hosted_game_rocket_positions WHERE round_id=? AND auth_uid=? AND slot=?").bind(current.round_id,session.authUid,current.slot).first();
   return {row:current,freshCoins};
  }
  const receipt=await completeDebit({db,env,session,row:current});
  if(!receipt.replayed)freshCoins=receipt.coins;
  current=await db.prepare("SELECT * FROM hosted_game_rocket_positions WHERE round_id=? AND auth_uid=? AND slot=?").bind(current.round_id,session.authUid,current.slot).first();
 }
 if(current.status==='cashout_pending'){
  const done=await completeCredit({db,env,session,row:current});
  if(!done.receipt.replayed)freshCoins=done.receipt.coins;
  return {row:done.row,freshCoins};
 }
 if(current.status!=='joined')return {row:current,freshCoins};
 const enabled=!!auto?.['enabled_'+(Number(current.slot)===0?'a':'b')];
 const target=Number(auto?.['target_'+(Number(current.slot)===0?'a':'b')]);
 if(enabled&&Number.isFinite(target)&&target>=1.01){
  if(round.phase==='run'){
   const result=rocketAutoCashout({amount:Number(current.amount),target,rate:Number(round.rate),elapsedMs:Math.max(0,now-Number(round.takeoff_at)),crashPoint:Number(round.crash_point),phase:'run'});
   if(result.triggered){
    const requestHash=await sha('auto:'+current.round_id+':'+session.authUid+':'+current.slot);
    current=await markCashoutPending({db,session,row:current,point:result.point,reward:result.reward,requestHash,round,now,allowAfterCrash:false,cashoutType:'auto'});
    const done=await completeCredit({db,env,session,row:current});
    if(!done.receipt.replayed)freshCoins=done.receipt.coins;
    return {row:done.row,freshCoins};
   }
  }else if((round.phase==='crashed'||round.phase==='settle')&&target<Number(round.crash_point)){
   const result=rocketAutoCashout({amount:Number(current.amount),target,rate:Number(round.rate),elapsedMs:Math.max(0,crashAt(round)-Number(round.takeoff_at)),crashPoint:Number(round.crash_point),phase:round.phase});
   if(result.triggered){
    const requestHash=await sha('auto:'+current.round_id+':'+session.authUid+':'+current.slot);
    current=await markCashoutPending({db,session,row:current,point:target,reward:Math.floor(Number(current.amount)*target),requestHash,round,now,allowAfterCrash:true,cashoutType:'auto'});
    const done=await completeCredit({db,env,session,row:current});
    if(!done.receipt.replayed)freshCoins=done.receipt.coins;
    return {row:done.row,freshCoins};
   }
  }
 }
 if(round.phase==='crashed'||round.phase==='settle'){
  await db.prepare("UPDATE hosted_game_rocket_positions SET status='lost',updated_at=CURRENT_TIMESTAMP WHERE round_id=? AND auth_uid=? AND slot=? AND status='joined'")
   .bind(current.round_id,session.authUid,current.slot).run();
  current=await db.prepare("SELECT * FROM hosted_game_rocket_positions WHERE round_id=? AND auth_uid=? AND slot=?").bind(current.round_id,session.authUid,current.slot).first();
 }
 return {row:current,freshCoins};
}

async function settleOpenPositions({db,env,session,now}){
 const q=await db.prepare("SELECT p.*,r.rate,r.takeoff_at,r.crash_point,r.phase round_phase FROM hosted_game_rocket_positions p JOIN hosted_game_rocket_rounds r ON r.round_id=p.round_id WHERE p.auth_uid=? AND p.room_id=? AND p.table_id=? AND p.status IN ('debit_pending','joined','cashout_pending') ORDER BY r.takeoff_at ASC LIMIT 25")
  .bind(session.authUid,session.roomId,session.tableId).all();
 const auto=await db.prepare("SELECT enabled_a,enabled_b,target_a,target_b FROM hosted_game_rocket_auto_settings WHERE auth_uid=? AND room_id=? AND table_id=?").bind(session.authUid,session.roomId,session.tableId).first();
 let freshCoins=null;
 for(const row of q.results||[]){
  const round={...row,phase:phaseAt(row,now)};
  if(row.round_phase!==round.phase)await db.prepare("UPDATE hosted_game_rocket_rounds SET phase=?,updated_at=? WHERE round_id=?").bind(round.phase,now,row.round_id).run();
  const processed=await processPosition({db,env,session,row,round,auto,now});
  if(processed?.freshCoins!==null&&processed?.freshCoins!==undefined)freshCoins=processed.freshCoins;
 }
 return {freshCoins};
}

async function rocketState({db,env,session,now=Date.now()}){
 const round=await ensureCurrentRound(db,now);
 const settlement=await settleOpenPositions({db,env,session,now});
 const rows=await db.prepare("SELECT slot,amount,status,cashout_point,reward,cashout_type FROM hosted_game_rocket_positions WHERE round_id=? AND auth_uid=? ORDER BY slot")
  .bind(round.round_id,session.authUid).all();
 const auto=await db.prepare("SELECT enabled_a,enabled_b,target_a,target_b FROM hosted_game_rocket_auto_settings WHERE auth_uid=? AND room_id=? AND table_id=?")
  .bind(session.authUid,session.roomId,session.tableId).first();
 const positions=[0,1].map(slot=>{
  const x=(rows.results||[]).find(v=>Number(v.slot)===slot);
  return x?{amount:Number(x.amount),status:x.status==='joined'||x.status==='debit_pending'||x.status==='cashout_pending'||x.status==='manual_review'?'open':x.status==='cashed'?'cashed':'lost',point:x.cashout_point==null?null:Number(x.cashout_point),reward:Number(x.reward)||0,type:x.status==='cashed'?(x.cashout_type||'manual'):null}:{amount:0,status:'none',point:null,reward:null,type:null};
 });
 const hist=await db.prepare("SELECT round_id,crash_point FROM hosted_game_rocket_rounds WHERE phase IN ('crashed','settle') ORDER BY created_at DESC LIMIT 12").all();
 return {server_time:now,round_id:round.round_id,phase:round.phase,take_off_at:Number(round.takeoff_at),countdown:Math.max(0,Math.ceil((Number(round.takeoff_at)-now)/1000)),rate:Number(round.rate),crash_point:round.phase==='crashed'||round.phase==='settle'?Number(round.crash_point):null,balance:Number(settlement.freshCoins??session.coins),currency:'SHARIKA_COINS',chips:[10,100,1000,10000],limits:{min_target:1.01,max_target:1000000},positions,bettors:0,auto:{enabled:[!!auto?.enabled_a,!!auto?.enabled_b],targets:[Number(auto?.target_a)||2,Number(auto?.target_b)||2]},history:(hist.results||[]).map(x=>({round_id:x.round_id,point:Number(x.crash_point)}))};
}

async function activeLifecycle({db,session}){
 return await db.prepare("SELECT lifecycle FROM hosted_game_rocket_visits WHERE auth_uid=? AND room_id=? AND table_id=? AND status='active' AND expires_at>? ORDER BY last_seen_at DESC LIMIT 1")
  .bind(session.authUid,session.roomId,session.tableId,Date.now()).first();
}
async function requireActiveLifecycle({request,db,session,required=false}){
 const supplied=request.headers.get('X-Crash-Lifecycle')||'';
 const active=await activeLifecycle({db,session});
 if(!active)return !required;
 return !supplied||supplied===active.lifecycle;
}

async function enter({db,session}){
 const lifecycle=token(),now=Date.now();
 await db.prepare("UPDATE hosted_game_rocket_visits SET status='closed' WHERE auth_uid=? AND room_id=? AND table_id=? AND status='active'")
  .bind(session.authUid,session.roomId,session.tableId).run();
 await db.prepare("INSERT INTO hosted_game_rocket_visits(lifecycle,auth_uid,room_id,table_id,last_seen_at,expires_at,status) VALUES(?,?,?,?,?,?,'active')")
  .bind(lifecycle,session.authUid,session.roomId,session.tableId,now,now+86400000).run();
 return lifecycle;
}
async function bootstrap({request,db,env,session}){
 let lifecycle=await enter({db,session});
 const state=await rocketState({db,env,session});
 const stream=await createStreamTicket({db,session,lifecycle});
 return json({session:{session_token:'sharika-cookie-session',player:{id:session.authUid,name:session.displayName},balance:state.balance,currency:'SHARIKA_COINS'},lifecycle,state,stream_ticket:{ticket:stream,expires_at:new Date(Date.now()+60000).toISOString()}});
}
async function createStreamTicket({db,session,lifecycle}){
 const active=await db.prepare("SELECT lifecycle FROM hosted_game_rocket_visits WHERE lifecycle=? AND auth_uid=? AND room_id=? AND table_id=? AND status='active' AND expires_at>?")
  .bind(lifecycle,session.authUid,session.roomId,session.tableId,Date.now()).first();
 if(!active)throw new Error('rocket_lifecycle_closed');
 const ticket=token(),exp=Date.now()+60000;
 await db.prepare("INSERT INTO hosted_game_rocket_stream_tickets(ticket_hash,auth_uid,room_id,table_id,lifecycle,expires_at) VALUES(?,?,?,?,?,?)")
  .bind(await sha(ticket),session.authUid,session.roomId,session.tableId,lifecycle,exp).run();
 return ticket;
}

export function encodeRocketSseFrame(id,event,data){
 return 'id: '+id+'\nevent: '+event+'\ndata: '+JSON.stringify(data)+'\n\n';
}

async function stream({request,db,env,session}){
 const params=new URL(request.url).searchParams;
 const ticket=String(params.get('ticket')||'');
 const lifecycle=String(params.get('lifecycle')||'');
 if(!/^[a-f0-9]{64}$/.test(ticket))return json({code:'invalid_stream_ticket'},401);
 const hash=await sha(ticket),row=await db.prepare("SELECT * FROM hosted_game_rocket_stream_tickets WHERE ticket_hash=? AND auth_uid=? AND room_id=? AND table_id=? AND used_at IS NULL AND expires_at>?")
  .bind(hash,session.authUid,session.roomId,session.tableId,Date.now()).first();
 if(!row||(lifecycle&&row.lifecycle!==lifecycle))return json({code:'invalid_stream_ticket'},401);
 const used=await db.prepare("UPDATE hosted_game_rocket_stream_tickets SET used_at=? WHERE ticket_hash=? AND used_at IS NULL").bind(Date.now(),hash).run();
 if(Number(used.meta?.changes??used.changes??0)!==1)return json({code:'invalid_stream_ticket'},401);
 let closed=false;
 const body=new ReadableStream({start(controller){
  const enc=new TextEncoder();let seq=0,lastRound='',lastPhase='';
  const pump=async()=>{
   if(closed)return;
   try{
    const visit=await db.prepare("SELECT lifecycle FROM hosted_game_rocket_visits WHERE lifecycle=? AND auth_uid=? AND status='active' AND expires_at>?")
     .bind(row.lifecycle,session.authUid,Date.now()).first();
    if(!visit){closed=true;controller.close();return;}
    const state=await rocketState({db,env,session});
    const changed=state.round_id!==lastRound||state.phase!==lastPhase;
    const event=changed?'state':'tick',data=changed?state:{server_time:state.server_time};
    controller.enqueue(enc.encode(encodeRocketSseFrame(++seq,event,data)));
    lastRound=state.round_id;lastPhase=state.phase;
   }catch{closed=true;try{controller.close()}catch{}return;}
   if(!closed)setTimeout(pump,1000);
  };
  pump();
 },cancel(){closed=true;}});
 request.signal.addEventListener('abort',()=>{closed=true;});
 return new Response(body,{headers:{...JSON_HEADERS,'content-type':'text/event-stream','cache-control':'no-cache, no-transform','connection':'keep-alive'}});
}

async function bet({request,db,env,session}){
 let body;try{body=await request.json()}catch{return json({code:'malformed_request'},400)}
 if(!body||Array.isArray(body)||typeof body!=='object'||Object.keys(body).some(k=>!['round_id','slot','amount'].includes(k)))return json({code:'invalid_bet_request'},400);
 const key=request.headers.get('Idempotency-Key')||'';
 let input;try{input=validateRocketBet({roundId:String(body.round_id||''),slot:Number(body.slot),amount:Number(body.amount),idempotencyKey:key,phase:'bet'})}catch(e){return json({code:e.message},422)}
 const keyHash=await sha(input.idempotencyKey);
 let old=await db.prepare("SELECT * FROM hosted_game_rocket_positions WHERE game_slug=? AND auth_uid=? AND bet_request_hash=?")
  .bind(SLUG,session.authUid,keyHash).first();
 if(old){
  if(old.round_id!==input.roundId||Number(old.slot)!==input.slot||Number(old.amount)!==input.amount||old.room_id!==session.roomId||old.table_id!==session.tableId)return json({code:'idempotency_key_conflict'},409);
  if(old.status==='manual_review')return json({code:'bet_needs_review'},409);
  try{
   if(old.status==='debit_pending'){
    const oldRound=await db.prepare("SELECT * FROM hosted_game_rocket_rounds WHERE round_id=?").bind(old.round_id).first();
    if(!oldRound||phaseAt(oldRound,Date.now())!=='bet'){
     await db.prepare("UPDATE hosted_game_rocket_positions SET status='manual_review',updated_at=CURRENT_TIMESTAMP WHERE round_id=? AND auth_uid=? AND slot=? AND status='debit_pending'")
      .bind(old.round_id,session.authUid,old.slot).run();
     return json({code:'round_locked'},409);
    }
    await completeDebit({db,env,session,row:old});
   }
   const fresh=await db.prepare("SELECT * FROM hosted_game_rocket_positions WHERE round_id=? AND auth_uid=? AND slot=?").bind(old.round_id,session.authUid,old.slot).first();
   return json({round_id:fresh.round_id,slot:Number(fresh.slot),amount:Number(fresh.amount),balance:session.coins,replayed:true});
  }catch(e){return json({code:String(e?.message||'rocket_bet_unavailable').slice(0,100)},/insufficient|balance_low/i.test(String(e?.message))?422:503)}
 }
 const round=await ensureCurrentRound(db,Date.now());
 if(round.round_id!==input.roundId||round.phase!=='bet')return json({code:'round_locked'},409);
 const occupied=await db.prepare("SELECT 1 FROM hosted_game_rocket_positions WHERE round_id=? AND auth_uid=? AND slot=?")
  .bind(input.roundId,session.authUid,input.slot).first();
 if(occupied)return json({code:'position_already_joined'},409);
 const total=await db.prepare("SELECT COALESCE(SUM(amount),0) total FROM hosted_game_rocket_positions WHERE round_id=? AND auth_uid=? AND status IN ('debit_pending','joined','cashout_pending','cashed')")
  .bind(input.roundId,session.authUid).first();
 try{validateRocketRoundTotal(Number(total?.total||0),input.amount)}catch(e){return json({code:e.message},422)}
 const rid=await requestId('rocket-bet',[SLUG,session.authUid,keyHash].join(':'));
 const debitIntentId=await sha([SLUG,session.authUid,rid].join(':'));
 await db.prepare("INSERT OR IGNORE INTO hosted_game_rocket_positions(round_id,game_slug,auth_uid,room_id,table_id,slot,amount,status,bet_request_hash,debit_intent_id) VALUES(?,?,?,?,?,?,?,'debit_pending',?,?)")
  .bind(input.roundId,SLUG,session.authUid,session.roomId,session.tableId,input.slot,input.amount,keyHash,debitIntentId).run();
 let saved=await db.prepare("SELECT * FROM hosted_game_rocket_positions WHERE round_id=? AND auth_uid=? AND slot=?")
  .bind(input.roundId,session.authUid,input.slot).first();
 if(!saved||saved.debit_intent_id!==debitIntentId||saved.bet_request_hash!==keyHash)return json({code:'position_already_joined'},409);
 try{
  const receipt=await completeDebit({db,env,session,row:saved});
  saved=await db.prepare("SELECT * FROM hosted_game_rocket_positions WHERE round_id=? AND auth_uid=? AND slot=?").bind(input.roundId,session.authUid,input.slot).first();
  return json({round_id:input.roundId,slot:input.slot,amount:input.amount,balance:receipt.replayed?session.coins:receipt.coins,replayed:receipt.replayed});
 }catch(e){return json({code:String(e?.message||'rocket_bet_unavailable').slice(0,100)},/insufficient|balance_low/i.test(String(e?.message))?422:503)}
}

async function cashout({request,db,env,session}){
 let body;try{body=await request.json()}catch{return json({code:'malformed_request'},400)}
 if(!body||Array.isArray(body)||typeof body!=='object'||Object.keys(body).some(k=>!['round_id','slot'].includes(k))||typeof body.round_id!=='string'||![0,1].includes(Number(body.slot)))return json({code:'invalid_cashout_request'},400);
 const key=request.headers.get('Idempotency-Key')||'';
 if(!/^[A-Za-z0-9:_-]{8,200}$/.test(key))return json({code:'invalid_rocket_idempotency_key'},422);
 let row=await db.prepare("SELECT * FROM hosted_game_rocket_positions WHERE round_id=? AND auth_uid=? AND room_id=? AND table_id=? AND slot=?")
  .bind(body.round_id,session.authUid,session.roomId,session.tableId,Number(body.slot)).first();
 if(!row)return json({code:'not_found'},404);
 if(row.status==='cashed')return json({round_id:row.round_id,slot:Number(row.slot),point:Number(row.cashout_point),reward:Number(row.reward),balance:session.coins,replayed:true});
 if(row.status==='cashout_pending'){
  try{const done=await completeCredit({db,env,session,row});return json({round_id:done.row.round_id,slot:Number(done.row.slot),point:Number(done.row.cashout_point),reward:Number(done.row.reward),balance:done.receipt.replayed?session.coins:done.receipt.coins,replayed:done.receipt.replayed});}
  catch(e){return json({code:String(e?.message||'rocket_cashout_unavailable').slice(0,100)},503)}
 }
 if(row.status!=='joined')return json({code:'position_not_open'},409);
 const round=await db.prepare("SELECT * FROM hosted_game_rocket_rounds WHERE round_id=?").bind(row.round_id).first();
 if(!round)return json({code:'rocket_round_unavailable'},503);
 const now=Date.now(),phase=phaseAt(round,now);
 if(phase!=='run')return json({code:'round_locked'},409);
 let result;try{result=rocketCashout({amount:Number(row.amount),rate:Number(round.rate),elapsedMs:Math.max(0,now-Number(round.takeoff_at)),crashPoint:Number(round.crash_point),phase:'run'});}
 catch(e){return json({code:e.message},409)}
 const requestHash=await sha(key);
 try{
  row=await markCashoutPending({db,session,row,point:result.point,reward:result.reward,requestHash,round,now,allowAfterCrash:false,cashoutType:'manual'});
  const done=await completeCredit({db,env,session,row});
  return json({round_id:done.row.round_id,slot:Number(done.row.slot),point:Number(done.row.cashout_point),reward:Number(done.row.reward),balance:done.receipt.replayed?session.coins:done.receipt.coins,replayed:done.receipt.replayed});
 }catch(e){return json({code:String(e?.message||'rocket_cashout_unavailable').slice(0,100)},503)}
}

async function autoSettings({request,db,session}){
 let body;try{body=await request.json()}catch{return json({code:'malformed_request'},400)}
 if(!body||Array.isArray(body)||typeof body!=='object'||Object.keys(body).some(k=>!['enabled','targets'].includes(k)))return json({code:'invalid_auto_settings'},400);
 const enabled=body.enabled,targets=body.targets;
 if(!Array.isArray(enabled)||enabled.length!==2||enabled.some(x=>typeof x!=='boolean')||
    !Array.isArray(targets)||targets.length!==2||targets.some(x=>typeof x!=='number'||!Number.isFinite(x)||x<1.01||x>1000000))
  return json({code:'invalid_auto_settings'},422);
 await db.prepare("INSERT INTO hosted_game_rocket_auto_settings(game_slug,auth_uid,room_id,table_id,enabled_a,enabled_b,target_a,target_b,updated_at) VALUES(?,?,?,?,?,?,?,?,CURRENT_TIMESTAMP) ON CONFLICT(auth_uid,room_id,table_id) DO UPDATE SET enabled_a=excluded.enabled_a,enabled_b=excluded.enabled_b,target_a=excluded.target_a,target_b=excluded.target_b,updated_at=CURRENT_TIMESTAMP")
  .bind(SLUG,session.authUid,session.roomId,session.tableId,enabled[0]?1:0,enabled[1]?1:0,Number(targets[0]),Number(targets[1])).run();
 return json({saved:true});
}

async function history({db}){
 const rows=await db.prepare("SELECT round_id,crash_point,created_at FROM hosted_game_rocket_rounds WHERE phase IN ('crashed','settle') ORDER BY created_at DESC LIMIT 50").all();
 return json({history:(rows.results||[]).map(x=>({round_id:x.round_id,point:Number(x.crash_point),time:x.created_at}))});
}
async function records({db,session}){
 const rows=await db.prepare("SELECT p.round_id,p.slot,p.amount,p.reward,p.cashout_point,p.cashout_type,p.status,p.created_at,r.crash_point FROM hosted_game_rocket_positions p JOIN hosted_game_rocket_rounds r ON r.round_id=p.round_id WHERE p.auth_uid=? AND p.room_id=? AND p.table_id=? AND r.phase IN ('crashed','settle') ORDER BY r.created_at DESC LIMIT 50")
  .bind(session.authUid,session.roomId,session.tableId).all();
 return json({records:(rows.results||[]).map(x=>({round_id:x.round_id,slot:Number(x.slot),amount:Number(x.amount),reward:Number(x.reward)||0,point:x.cashout_point==null?null:Number(x.cashout_point),crash_point:Number(x.crash_point),time:Date.parse(x.created_at+' UTC')||null,type:x.cashout_type||null,status:x.status}))});
}

async function legacySessionShim({request,session,path}){
 if(path==='/v1/dev/launch-codes'&&request.method==='POST'){
  let body;try{body=await request.json()}catch{return json({code:'malformed_request'},400)}
  const game=String(body?.game_id||'');
  if(!['crash','star-rocket','sg'].includes(game))return json({code:'invalid_game'},400);
  // Compatibility marker only. Authentication remains the HttpOnly Sharika cookie.
  return json({launch_code:'sharika-cookie-session',expires_at:new Date(Date.now()+60000).toISOString()},201);
 }
 if(path==='/v1/sessions'&&request.method==='POST'){
  let body;try{body=await request.json()}catch{return json({code:'malformed_request'},400)}
  if(!body||!['crash','star-rocket','sg'].includes(String(body.game_id||''))||body.launch_code!=='sharika-cookie-session')return json({code:'invalid_session'},401);
  return json({session_token:'sharika-cookie-session',player:{id:session.authUid,name:session.displayName},balance:session.coins,currency:'SHARIKA_COINS',development:false});
 }
 return null;
}

export async function handleSharikaRocket({request,env,session}){
 const path=new URL(request.url).pathname;
 if(!validSession(session))return json({error:'sharika_rocket_session_invalid'},401);
 if(!env?.DB)return json({error:'rocket_store_unavailable'},503);
 const db=env.DB;
 try{
  // Shared recovered-game bootstrap runs before Rocket's dedicated lifecycle
  // endpoint. Answer it from the already authenticated Sharika cookie session.
  if(path==='/api/new-games/bootstrap'&&request.method==='POST'){
   let body;try{body=await request.json()}catch{return json({code:'malformed_request'},400)}
   if(String(body?.game_id||'')!==SLUG)return json({code:'game_session_context_mismatch'},401);
   const marker='sharika-cookie-session';
   return json({session:{session_token:marker,player:{id:session.authUid,name:session.displayName},
    balance:Number(session.coins)||0,currency:'SHARIKA_COINS'},ticket:{ticket:marker}},201);
  }
  if(path==='/api/new-games/session-ticket'&&request.method==='POST'){
   let body;try{body=await request.json()}catch{return json({code:'malformed_request'},400)}
   if(String(body?.gameId||'')!==SLUG)return json({code:'game_session_context_mismatch'},401);
   return json({ticket:'sharika-cookie-session'});
  }
  if(path==='/v1/dev/launch-codes'||path==='/v1/sessions'){
   const shim=await legacySessionShim({request,session,path});
   if(shim)return shim;
  }
  if(path==='/v1/games/crash/bootstrap'&&request.method==='POST')return await bootstrap({request,db,env,session});
  if(path==='/v1/games/crash/enter'&&request.method==='POST')return json({lifecycle:await enter({db,session})});
  if(path==='/v1/games/crash/leave'&&request.method==='POST'){
   const life=request.headers.get('X-Crash-Lifecycle')||'';
   if(life){
    await db.prepare("UPDATE hosted_game_rocket_visits SET status='closed' WHERE lifecycle=? AND auth_uid=? AND room_id=? AND table_id=? AND status='active'")
     .bind(life,session.authUid,session.roomId,session.tableId).run();
   }else{
    await db.prepare("UPDATE hosted_game_rocket_visits SET status='closed' WHERE auth_uid=? AND room_id=? AND table_id=? AND status='active'")
     .bind(session.authUid,session.roomId,session.tableId).run();
   }
   return json({left:true});
  }
  if(path==='/v1/games/crash/state'&&request.method==='GET'){
   if(!(await requireActiveLifecycle({request,db,session,required:true})))return json({code:'lifecycle_closed'},409);
   return json(await rocketState({db,env,session}));
  }
  if(path==='/v1/games/crash/bets'&&request.method==='POST'){
   if(!(await requireActiveLifecycle({request,db,session,required:true})))return json({code:'lifecycle_closed'},409);
   return await bet({request,db,env,session});
  }
  if(path==='/v1/games/crash/cashouts'&&request.method==='POST'){
   if(!(await requireActiveLifecycle({request,db,session,required:true})))return json({code:'lifecycle_closed'},409);
   return await cashout({request,db,env,session});
  }
  if(path==='/v1/games/crash/auto'&&request.method==='PUT'){
   if(!(await requireActiveLifecycle({request,db,session,required:true})))return json({code:'lifecycle_closed'},409);
   return await autoSettings({request,db,session});
  }
  if(path==='/v1/games/crash/history'&&request.method==='GET')return await history({db});
  if(path==='/v1/games/crash/records'&&request.method==='GET')return await records({db,session});
  if(path==='/v1/stream-tickets'&&request.method==='POST'){
   const supplied=request.headers.get('X-Crash-Lifecycle')||'';
   if(!(await requireActiveLifecycle({request,db,session,required:true})))return json({code:'lifecycle_closed'},409);
   const active=await activeLifecycle({db,session});
   const life=supplied||active?.lifecycle;
   const ticket=await createStreamTicket({db,session,lifecycle:life});
   return json({ticket,expires_at:new Date(Date.now()+60000).toISOString()});
  }
  if(path==='/v1/games/crash/stream'&&request.method==='GET')return await stream({request,db,env,session});
  return json({code:'rocket_route_not_found'},404);
 }catch(e){return json({code:String(e?.message||'rocket_internal_error').slice(0,120)},503)}
}
