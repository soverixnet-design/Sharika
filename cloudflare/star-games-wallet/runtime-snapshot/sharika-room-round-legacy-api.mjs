import {handleSharikaRoomRound} from './sharika-room-round-api.mjs';

const ENGINE_ALIASES = Object.freeze({
  'star-lion': Object.freeze(['superlion','star-lion']),
  'star-tpjp': Object.freeze(['teenpattijp','star-tpjp','tpjp'])
});
const JSON_HEADERS = {
  'content-type':'application/json; charset=utf-8',
  'cache-control':'no-store',
  'x-content-type-options':'nosniff'
};
const DEFAULT_SETTINGS = Object.freeze({musicVolume:70,sfxVolume:80,muted:false,lowFx:false});
const reply=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:JSON_HEADERS});
const ticket=()=>crypto.randomUUID().replace(/-/g,'');

function validSession(session) {
  return !!session && typeof session.authUid==='string' && session.authUid.length>0 &&
    Object.hasOwn(ENGINE_ALIASES,session.gameSlug);
}

async function callRoomRound({request,env,session,handleRoomRound,targetPath,method,body}) {
  const target=new URL(request.url);
  target.pathname=targetPath;
  const headers=new Headers(request.headers);
  headers.delete('content-length');
  headers.set('content-type','application/json');
  const inner=new Request(target.toString(),{
    method,
    headers,
    body:method==='GET'?undefined:JSON.stringify(body||{})
  });
  const response=await handleRoomRound({request:inner,env,session});
  const payload=await response.json().catch(()=>({error:'invalid_room_round_response'}));
  return {response,payload};
}

function streamResponse({request,env,session,handleRoomRound}) {
  const encoder=new TextEncoder();
  let stopped=false;
  let timer=null;
  let busy=false;
  let lastPhase='';
  let lastResult='';
  let lastSettlement='';
  let lastJackpot='';
  let pollCount=0;
  const stream=new ReadableStream({
    start(controller) {
      const send=(event,data)=>{
        if(stopped)return;
        try {
          controller.enqueue(encoder.encode('event: '+event+'\ndata: '+JSON.stringify(data||{})+'\n\n'));
        } catch {
          stopped=true;
        }
      };
      const poll=async()=>{
        if(stopped||busy)return;
        busy=true;
        try {
          const {response,payload}=await callRoomRound({
            request,env,session,handleRoomRound,
            targetPath:'/api/room-round/state',method:'GET'
          });
          if(!response.ok) {
            send('error',{message:payload.error||'state_unavailable'});
          } else {
            const state=payload.state||payload;
            const round=state.round||{};
            const roundId=String(round.id??'');
            const tick={
              roundId,
              phase:String(round.phase||''),
              endsAt:round.endsAt??null,
              serverTime:state.serverTime??Date.now(),
              msLeft:round.msLeft??null,
              slotTotals:state.slotTotals||{},
              slotCaps:state.slotCaps||{},
              jackpot:Number(state.jackpot??0),
              online:Number(state.online??0)
            };
            send('tick',tick);
            const phaseKey=roundId+':'+tick.phase;
            if(phaseKey!==lastPhase) {
              lastPhase=phaseKey;
              send('phase',tick);
            }
            if(state.result) {
              const resultKey=JSON.stringify(state.result);
              if(resultKey!==lastResult) {
                lastResult=resultKey;
                send('result',{...state.result,roundId,endsAt:tick.endsAt,serverTime:tick.serverTime});
              }
            }
            if(state.mySettlement) {
              const settlementKey=JSON.stringify(state.mySettlement);
              if(settlementKey!==lastSettlement) {
                lastSettlement=settlementKey;
                send('settle',{
                  roundId,
                  me:state.mySettlement,
                  result:state.result||null,
                  pool:tick.jackpot,
                  endsAt:tick.endsAt
                });
              }
            }
            const jackpotKey=String(tick.jackpot);
            if(jackpotKey!==lastJackpot) {
              lastJackpot=jackpotKey;
              send('jackpot',{amount:tick.jackpot});
            }
          }
          pollCount++;
          if(pollCount%5===0)send('ping',{serverTime:Date.now()});
        } catch {
          send('error',{message:'state_unavailable'});
        } finally {
          busy=false;
          if(!stopped)timer=setTimeout(poll,1500);
        }
      };
      send('ping',{serverTime:Date.now()});
      poll();
    },
    cancel() {
      stopped=true;
      if(timer)clearTimeout(timer);
    }
  });
  return new Response(stream,{
    status:200,
    headers:{
      ...JSON_HEADERS,
      'content-type':'text/event-stream; charset=utf-8',
      'cache-control':'no-cache, no-transform',
      'connection':'keep-alive',
      'x-accel-buffering':'no'
    }
  });
}

/**
 * Compatibility adapter for the recovered Star Lion / Star TPJP clients.
 * The HttpOnly Sharika app-session cookie remains the authentication boundary;
 * legacy launch codes and client-supplied player identities are never trusted.
 */
export async function handleSharikaLegacyRoomRound({
  request,env,session,path=new URL(request.url).pathname,
  handleRoomRound=handleSharikaRoomRound
}) {
  if(!validSession(session))return reply({error:'sharika_legacy_room_round_session_required'},401);
  const slug=session.gameSlug;
  const aliases=ENGINE_ALIASES[slug];
  const url=new URL(request.url);

  if((path==='/v1/stream-tickets'||path==='/v1/games/superlion/stream-tickets'||path==='/v1/games/teenpattijp/stream-tickets')&&request.method==='POST') {
    return reply({ticket:ticket(),expires_at:new Date(Date.now()+60000).toISOString()});
  }

  const profile={
    id:String(session.publicNo||session.authUid),
    public_id:String(session.publicNo||''),
    name:String(session.displayName||'Sharika Player')
  };
  const balance=Math.max(0,Number(session.coins)||0);
  if(path==='/v1/sessions'&&request.method==='POST') {
    return reply({session:{session_token:'sharika-cookie-session',player:profile,balance,currency:'SHARIKA_COINS'},balance,currency:'SHARIKA_COINS'});
  }

  const match=/^\/v1\/games\/([^/]+)\/(.+)$/.exec(path);
  if(!match)return reply({error:'not_found'},404);
  const [,engine,action]=match;
  if(!aliases.includes(engine))return reply({error:'wrong_game'},403);
  if(action==='session'&&request.method==='GET') {
    const {response,payload}=await callRoomRound({
      request,env,session,handleRoomRound,
      targetPath:'/api/room-round/state',method:'GET'
    });
    const state=payload.state||payload;
    if(!response.ok)return reply(payload,response.status);
    return reply({session:{session_token:'sharika-cookie-session',player:profile,
      balance:Number(state.balance??balance),currency:'SHARIKA_COINS'},
      balance:Number(state.balance??balance),currency:'SHARIKA_COINS'});
  }

  if(action==='stream-tickets'&&request.method==='POST')return reply({ticket:ticket(),expires_at:new Date(Date.now()+60000).toISOString()});

  if(action==='stream'&&request.method==='GET') {
    if(!url.searchParams.get('ticket'))return reply({error:'stream_ticket_required'},401);
    return streamResponse({request,env,session,handleRoomRound});
  }

  if(action==='bootstrap'&&request.method==='POST') {
    const body=await request.json().catch(()=>({}));
    const supplied=String(body?.game_id||'');
    if(supplied&&supplied!==slug&&!aliases.includes(supplied))
      return reply({error:'wrong_game'},403);
    const {response,payload}=await callRoomRound({
      request,env,session,handleRoomRound,
      targetPath:'/api/new-games/bootstrap',
      method:'POST',
      body:{game_id:slug,room_id:session.roomId,table_id:session.tableId}
    });
    if(!response.ok)return reply(payload,response.status);
    const player={
      id:String(session.authUid),
      public_id:String(session.publicNo||''),
      name:String(session.displayName||'Sharika Player')
    };
    return reply({
      session:{...payload.session,player,profile:player,
        balance:Number(payload.state?.balance??session.coins??0),currency:'SHARIKA_COINS'},
      state:payload.state,
      stream_ticket:{
        ticket:ticket(),
        expires_at:new Date(Date.now()+60000).toISOString()
      }
    });
  }

  if(action==='state'&&request.method==='GET') {
    const {response,payload}=await callRoomRound({
      request,env,session,handleRoomRound,
      targetPath:'/api/room-round/state',method:'GET'
    });
    return reply(payload.state||payload,response.status);
  }

  if((action==='bets'||action==='bets/batch')&&request.method==='POST') {
    const body=await request.json().catch(()=>({}));
    const commandId=request.headers.get('Idempotency-Key')||body.command_id||ticket();
    const bets=action==='bets/batch'&&Array.isArray(body.bets)?body.bets:
      (Array.isArray(body.bets)?body.bets:[{slot:body.slot,amount:body.amount}]);
    const {response,payload}=await callRoomRound({
      request,env,session,handleRoomRound,
      targetPath:'/api/room-round/bets',
      method:'POST',
      body:{
        command_id:String(commandId),
        round_id:String(body.round_id??''),
        bets
      }
    });
    return reply(payload,response.status);
  }

  if(action==='history'&&request.method==='GET') {
    const {response,payload}=await callRoomRound({
      request,env,session,handleRoomRound,
      targetPath:'/api/room-round/history',method:'GET'
    });
    return reply(payload,response.status);
  }

  if(action==='records'&&request.method==='GET') {
    const {response,payload}=await callRoomRound({
      request,env,session,handleRoomRound,
      targetPath:'/api/room-round/records',method:'GET'
    });
    return reply(payload,response.status);
  }

  if(action==='settings'&&request.method==='GET')return reply({settings:DEFAULT_SETTINGS});
  if(action==='settings'&&['POST','PUT'].includes(request.method)) {
    const body=await request.json().catch(()=>({}));
    return reply({settings:{...DEFAULT_SETTINGS,...body}});
  }
  if(action==='leaderboard/daily'&&request.method==='GET')return reply({rows:[]});
  if(action==='rebets'&&request.method==='POST')return reply({error:'rebet_unavailable'},409);

  const roundMatch=/^rounds\/([A-Za-z0-9_-]+)$/.exec(action);
  if(roundMatch&&request.method==='GET') {
    const {response,payload}=await callRoomRound({
      request,env,session,handleRoomRound,
      targetPath:'/api/room-round/history',method:'GET'
    });
    if(!response.ok)return reply(payload,response.status);
    const rows=payload.results||payload.history||[];
    const found=rows.find(row=>String(row.roundId||row.round_id||row.id)===roundMatch[1]);
    return found?reply({round:found}):reply({error:'round_not_found'},404);
  }

  return reply({error:'legacy_room_round_route_not_found'},404);
}
