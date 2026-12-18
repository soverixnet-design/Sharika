import {handleSharikaRoomRound} from './sharika-room-round-api.mjs';

const HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'};
const json=(body,status=200,headers={})=>new Response(JSON.stringify(body),{status,headers:{...HEADERS,...headers}});
const sha=async value=>{const d=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));return [...new Uint8Array(d)].map(x=>x.toString(16).padStart(2,'0')).join('')};

export function toStar77State(state){
 const round=state?.round||{},duration=Number(round.roundMs)||32000;
 return {
  serverTime:Number(state?.serverTime)||Date.now(),
  round:{
   id:Number(round.id),phase:round.phase,endsAt:Number(round.endsAt),
   roundMs:duration,revealAt:Number(round.revealAt),settleAt:Number(round.settleAt),
   timing:{startedAt:Number(round.endsAt)-duration,betMs:16000,revealAt:16000,settleAt:26000,roundMs:duration}
  },
  balance:Number(state?.balance)||0,
  myBets:Array.isArray(state?.myBets)?state.myBets:[0,0,0],
  slotTotals:Array.isArray(state?.slotTotals)?state.slotTotals:[0,0,0],
  slotCaps:Array.isArray(state?.slotCaps)?state.slotCaps:[200000,200000,200000],
  chips:Array.isArray(state?.chips)?state.chips:[50,500,5000,50000],
  last20:Array.isArray(state?.settlementRecords)?state.settlementRecords:[],
  online:1,jackpot:0,jackpotRule:null,
  result:state?.result?{main:Number(state.result.main),lit:Array.isArray(state.result.lit)?state.result.lit:[Number(state.result.main)],extra:{slot:-1}}:null,
  mySettlement:state?.mySettlement||null
 };
}

function innerRequest(request,path,method='GET',body){
 const url=new URL(request.url);url.pathname=path;url.search='';
 const headers=new Headers(request.headers);headers.delete('content-length');
 if(body!==undefined)headers.set('content-type','application/json');
 const init={method,headers};
 if(body!==undefined)init.body=JSON.stringify(body);
 return new Request(url.toString(),init);
}
async function roundApi({request,env,session,path,method='GET',body}){
 return handleSharikaRoomRound({request:innerRequest(request,path,method,body),env,session});
}
async function readState(args){
 const response=await roundApi({...args,path:'/api/room-round/state'});
 const data=await response.json();
 if(!response.ok)throw Object.assign(new Error(data?.error||'star77_state_unavailable'),{status:response.status});
 return toStar77State(data.state);
}
async function readCollection(args,path){
 const response=await roundApi({...args,path});
 const data=await response.json();
 if(!response.ok)return json({code:data?.error||'star77_request_failed'},response.status);
 return json(data);
}
async function streamResponse({request,env,session}){
 let closed=false,timer=null,lastRound=null,lastPhase=null,lastPing=Date.now();
 const enc=new TextEncoder();
 const stream=new ReadableStream({
  start(controller){
   const send=(event,data)=>{if(closed)return;try{controller.enqueue(enc.encode('event: '+event+'\ndata: '+JSON.stringify(data)+'\n\n'));}catch{closed=true;}};
   const pump=async()=>{
    if(closed)return;
    try{
     const state=await readState({request,env,session}),r=state.round,roundId=Number(r.id);
     if(roundId!==lastRound){lastRound=roundId;lastPhase='';send('phase',{roundId,phase:r.phase,endsAt:r.endsAt});}
     if(r.phase!==lastPhase){
      lastPhase=r.phase;send('phase',{roundId,phase:r.phase,endsAt:r.endsAt});
      if(r.phase==='reveal'&&state.result)send('result',{roundId,...state.result,endsAt:r.endsAt,timing:r.timing});
      if(r.phase==='settle'){
       const me=state.mySettlement||{stake:state.myBets.reduce((a,x)=>a+x,0),payout:0,net:0,balance:state.balance};
       send('settle',{roundId,endsAt:r.endsAt,result:state.result||{main:0,lit:[0],extra:{slot:-1}},me:{stake:me.stake,payout:me.payout,net:me.net,balance:me.balance,jackpot:0}});
      }
     }
     send('tick',{roundId,phase:r.phase,endsAt:r.endsAt,slotTotals:state.slotTotals,slotCaps:state.slotCaps,online:1,jackpot:0});
     if(Date.now()-lastPing>10000){send('ping',{});lastPing=Date.now();}
    }catch{}
    if(!closed)timer=setTimeout(pump,1000);
   };
   pump();
   request.signal.addEventListener('abort',()=>{closed=true;if(timer)clearTimeout(timer);try{controller.close();}catch{}},{once:true});
  },
  cancel(){closed=true;if(timer)clearTimeout(timer);}
 });
 return new Response(stream,{headers:{...HEADERS,'content-type':'text/event-stream','cache-control':'no-cache, no-transform','connection':'keep-alive'}});
}

export function validStar77Session(session){
 return !!session&&session.gameSlug==='star-77'&&['room','center'].includes(session.gameMode)&&
  typeof session.authUid==='string'&&session.authUid.length>0&&
  typeof session.roomId==='string'&&session.roomId.length>0&&
  typeof session.tableId==='string'&&session.tableId.length>0&&
  typeof session.gameSessionToken==='string'&&session.gameSessionToken.length>0;
}

export async function handleSharikaStar77({request,env,session}){
 if(!validStar77Session(session))return json({code:'star77_session_invalid'},401);
 if(!env?.DB)return json({code:'star77_store_unavailable'},503);
 const path=new URL(request.url).pathname;
 try{
  if(path==='/v1/sessions'&&request.method==='POST'){
   let body;try{body=await request.json();}catch{return json({code:'malformed_request'},400);}
   if(!body||!['star-77','super77','sg'].includes(String(body.game_id||'')))return json({code:'invalid_game'},400);
   const state=await readState({request,env,session});
   return json({session:{session_token:'sharika-cookie-session',player:{id:session.authUid,name:session.displayName},balance:state.balance,currency:'SHARIKA_COINS'},balance:state.balance,currency:'SHARIKA_COINS'});
  }
  if(path==='/v1/games/super77/bootstrap'&&request.method==='POST'){
   let body;try{body=await request.json();}catch{return json({code:'malformed_request'},400);}
   if(!body||!['star-77','super77','sg'].includes(String(body.game_id||'')))return json({code:'invalid_game'},400);
   const state=await readState({request,env,session}),expires=new Date(Date.now()+60000).toISOString();
   return json({session:{session_token:'sharika-cookie-session',player:{id:session.authUid,name:session.displayName},balance:state.balance,currency:'SHARIKA_COINS'},state,stream_ticket:{ticket:'sharika-cookie-session',expires_at:expires}});
  }
  if(path==='/v1/games/super77/state'&&request.method==='GET')return json(await readState({request,env,session}));
  if(path==='/v1/games/super77/bets'||path==='/v1/games/super77/bets/batch'){
   if(request.method!=='POST')return json({code:'method_not_allowed'},405);
   let body;try{body=await request.json();}catch{return json({code:'malformed_request'},400);}
   const key=request.headers.get('Idempotency-Key')||body?.command_id||'';
   if(typeof key!=='string'||key.length<8||key.length>200||!body||typeof body.round_id!=='string'&&typeof body.round_id!=='number')
    return json({code:'invalid_bet_command'},400);
   const bets=path.endsWith('/batch')?body.bets:[{slot:body.slot,amount:body.amount}];
   if(!Array.isArray(bets)||!bets.length||bets.length>3)return json({code:'invalid_bet_list'},400);
   const commandId='star77:'+await sha(key);
   const response=await roundApi({request,env,session,path:'/api/room-round/bets',method:'POST',
    body:{command_id:commandId,round_id:String(body.round_id),bets}});
   const result=await response.json();
   if(!response.ok)return json({code:result?.error||'bet_rejected',detail:result?.error||'Bet rejected'},response.status);
   const state=await readState({request,env,session});
   return json({roundId:String(result.roundId),balance:Number(result.balance),myBets:state.myBets,
    placed:bets.map(x=>({slot:Number(x.slot),amount:Number(x.amount)})),failed:[],replayed:result.replayed===true});
  }
  if(path==='/v1/games/super77/history'&&request.method==='GET'){
   const response=await roundApi({request,env,session,path:'/api/room-round/history'});
   const data=await response.json();
   if(!response.ok)return json({code:data?.error||'history_unavailable'},response.status);
   return json({results:(data.results||[]).map(x=>({roundId:String(x.roundId),main:Number(x.result?.main),lit:x.result?.lit||[Number(x.result?.main)],extra:{slot:-1}}))});
  }
  if(path==='/v1/games/super77/records'&&request.method==='GET')return await readCollection({request,env,session},'/api/room-round/records');
  const detail=/^\/v1\/games\/super77\/rounds\/(\d+)$/.exec(path);
  if(detail&&request.method==='GET'){
   const [historyResponse,recordsResponse]=await Promise.all([
    roundApi({request,env,session,path:'/api/room-round/history'}),
    roundApi({request,env,session,path:'/api/room-round/records'})
   ]);
   const history=await historyResponse.json(),records=await recordsResponse.json(),roundId=detail[1];
   const found=(history.results||[]).find(x=>String(x.roundId)===roundId);
   if(!found)return json({code:'round_not_found'},404);
   const me=(records.records||[]).find(x=>String(x.roundId)===roundId)||{stake:0,payout:0,net:0,balance:session.coins};
   const duration=32000;
   return json({settled:true,roundId,endsAt:(Number(roundId)+1)*duration,
    result:{main:Number(found.result?.main),lit:found.result?.lit||[Number(found.result?.main)],extra:{slot:-1}},
    me:{stake:Number(me.stake),payout:Number(me.payout),net:Number(me.net),balance:Number(me.balance??session.coins),jackpot:0}});
  }
  if(path==='/v1/games/super77/settings'&&request.method==='GET')
   return json({settings:{muted:false,vibration:true,lowFx:false,musicVolume:70,sfxVolume:70,lang:'en'}});
  if(path==='/v1/games/super77/settings'&&request.method==='PUT')
   return json({ok:true});
  if(path==='/v1/games/super77/leaderboard/daily'&&request.method==='GET')
   return json({board:[],me:{rank:0,payout:0}});
  if(path==='/v1/games/super77/stream-tickets'&&request.method==='POST')
   return json({ticket:'sharika-cookie-session',expires_at:new Date(Date.now()+60000).toISOString()});
  if(path==='/v1/games/super77/stream'&&request.method==='GET')return await streamResponse({request,env,session});
  return json({code:'not_found'},404);
 }catch(error){
  return json({code:String(error?.message||'star77_internal_error').slice(0,120)},Number(error?.status)||503);
 }
}