// Shareable, zero-stake room minigames. This module does not read or mutate
// wallets, gift inventories, salary ledgers, Google billing or real currency.
// The authenticated Worker supplies members and moderator permission.
export const PARTY_KINDS=Object.freeze(['jackpot','smash-eggs','red-envelope']);
const PRIZES=Object.freeze([
  {label:'Rose',points:10,emoji:'🌹'},
  {label:'Star',points:25,emoji:'⭐'},
  {label:'Crown',points:50,emoji:'👑'},
  {label:'Diamond',points:100,emoji:'💎'},
  {label:'Phoenix',points:250,emoji:'🦅'},
  {label:'Royal Egg',points:500,emoji:'🥚'}
]);
const JACKPOT_POINTS=Object.freeze([100,150,200,300,500,700]);
const MAX_PARTY_PLAYERS=20;
const MAX_JACKPOT_PLAYERS=9;

export function securePartyRandomBelow(limit){
  if(!Number.isSafeInteger(limit)||limit<1||limit>1000000)
    throw new RangeError('invalid_random_limit');
  const size=0x100000000;
  const cap=size-(size%limit);
  let value;
  do {value=crypto.getRandomValues(new Uint32Array(1))[0];}
  while(value>=cap);
  return value%limit;
}

const safeInt=(value,min,max)=>Number.isSafeInteger(value)&&value>=min&&value<=max;
const who=actor=>({
  id:String(actor.id),name:String(actor.name||'Member').slice(0,80),
  pic:typeof actor.pic==='string'&&actor.pic.startsWith('https://')?
    actor.pic.slice(0,1024):''
});
const player=(actor,now)=>({
  ...who(actor),points:0,plays:0,joined_at_ms:now,last_action_ms:0,loot:[]
});
const active=(state,now)=>state&&state.phase!=='finished'&&
  Number(state.expires_at_ms)>now;
const completed=(state,now)=>state&&state.phase!=='lobby'&&
  Number(state.expires_at_ms)<=now;
const capRequests=state=>{state.requests=(state.requests||[]).slice(-120);};
const sameRequest=(state,actor,input)=>state?.requests?.some(x=>
  x.id===actor.id&&x.request_id===input.request_id);
const remember=(state,actor,input,now)=>{
  state.requests??=[];
  state.requests.push({id:actor.id,request_id:input.request_id,at_ms:now});
  capRequests(state);
};
const fail=error=>({error});
export function transitionRoomParty(kind,prior,actor,moderator,input,now,rand=securePartyRandomBelow){
  if(!PARTY_KINDS.includes(kind))return fail('invalid_room_party');
  if(!input||!['create','join','start','throw','smash','send','claim'].includes(input.action)||
    typeof input.request_id!=='string'||
    !/^[a-zA-Z0-9:_-]{12,80}$/.test(input.request_id))
    return fail('invalid_room_party_action');
  if(!actor?.id||!actor?.name)return fail('invalid_actor');
  if(sameRequest(prior,actor,input))return {state:prior,duplicate:true};
  let state=prior?JSON.parse(JSON.stringify(prior)):null;
  const action=input.action;
  const current=state?.players?.find(p=>p.id===actor.id);
  if(kind==='red-envelope'){
    if(action==='send'){
      if(active(state,now))return fail('packet_already_active');
      const amount=input.amount,slots=input.recipient_count;
      if(!safeInt(amount,500,1000000)||!safeInt(slots,1,20)||
         amount<slots||!['random','ordinary'].includes(input.mode)||
         (input.message!==undefined&&
         (typeof input.message!=='string'||input.message.length>80)))
        return fail('invalid_practice_packet');
      state={kind,round_id:now,phase:'active',owner:who(actor),mode:input.mode,
        amount,recipient_count:slots,message:String(input.message||'Good luck!'),
        created_at_ms:now,opens_at_ms:now+5000,expires_at_ms:now+3600000,
        players:[],requests:[],practice_only:true,coins_debited:0};
    }else if(action==='claim'){
      if(!state)return fail('no_packet');
      if(state.expires_at_ms<=now)return fail('packet_expired');
      if(state.owner.id===actor.id)return fail('sender_cannot_claim_own_packet');
      if(state.players.some(p=>p.id===actor.id))return fail('already_claimed');
      // The five-second opening delay is enforced by the room coordinator,
      // not by the client animation. Old packets without this field remain valid.
      if(now<Number(state.opens_at_ms||0))return fail('packet_not_open_yet');
      if(state.players.length>=state.recipient_count)return fail('packet_empty');
      const claimed=state.players.reduce((n,p)=>n+p.points,0);
      const left=state.amount-claimed;
      const slotsLeft=state.recipient_count-state.players.length;
      const points=slotsLeft===1?left:state.mode==='ordinary'?
        Math.floor(left/slotsLeft):
        1+rand(Math.max(1,Math.min(left-slotsLeft+1,
          Math.max(1,Math.ceil(left/slotsLeft)*2))));
      state.players.push({...player(actor,now),points,plays:1});
      if(state.players.length===state.recipient_count)state.phase='finished';
    }else return fail('invalid_packet_action');
  }else if(kind==='jackpot'){
    if(action==='create'){
      if(!moderator)return fail('room_moderator_only');
      if(state&&state.phase==='running'&&state.expires_at_ms>now)
        return fail('round_in_progress');
      state={kind,round_id:now,phase:'lobby',owner:who(actor),
        created_at_ms:now,expires_at_ms:now+600000,
        players:[player(actor,now)],requests:[],practice_only:true,coins_debited:0};
    }else if(action==='join'){
      if(!state||state.phase!=='lobby'||state.expires_at_ms<=now)
        return fail('join_closed');
      if(current)return {state,duplicate:true};
      if(state.players.length>=MAX_JACKPOT_PLAYERS)return fail('game_full');
      state.players.push(player(actor,now));
    }else if(action==='start'){
      if(!moderator)return fail('room_moderator_only');
      if(!state||state.phase!=='lobby'||state.expires_at_ms<=now)
        return fail('game_not_ready');
      if(state.players.length<2)return fail('at_least_two_players');
      state.phase='running';state.started_at_ms=now;
      state.expires_at_ms=now+180000;
    }else if(action==='throw'){
      if(!state||state.phase!=='running'||state.expires_at_ms<=now)
        return fail('round_not_running');
      if(!current)return fail('join_game_first');
      if(current.last_action_ms&&now-current.last_action_ms<2500)
        return fail('throw_cooldown');
      const value=JACKPOT_POINTS[rand(JACKPOT_POINTS.length)];
      const row=state.players.find(p=>p.id===actor.id);
      row.points+=value;row.plays+=1;row.last_action_ms=now;
      state.last_result={id:actor.id,name:actor.name,points:value,at_ms:now};
    }else return fail('invalid_jackpot_action');
  }else{
    if(action==='create'){
      if(!moderator)return fail('room_moderator_only');
      // A paid entry and a gift inventory grant require a separate reviewed
      // ledger flow. Never accept a forged client entry_fee_coins.
      if(input.entry_fee_coins!==0)return fail('paid_entry_not_enabled');
      if(state&&state.phase==='running'&&state.expires_at_ms>now)
        return fail('round_in_progress');
      state={kind,round_id:now,phase:'running',owner:who(actor),
        created_at_ms:now,started_at_ms:now,expires_at_ms:now+300000,
        entry_fee_coins:0,players:[player(actor,now)],requests:[],
        practice_only:true,coins_debited:0};
    }else if(action==='join'){
      if(!state||state.phase!=='running'||state.expires_at_ms<=now)
        return fail('round_not_running');
      if(current)return {state,duplicate:true};
      if(state.players.length>=MAX_PARTY_PLAYERS)return fail('game_full');
      state.players.push(player(actor,now));
    }else if(action==='smash'){
      if(!state||state.phase!=='running'||state.expires_at_ms<=now)
        return fail('round_not_running');
      if(!current)return fail('join_game_first');
      if(current.last_action_ms&&now-current.last_action_ms<1800)
        return fail('smash_cooldown');
      const prize=PRIZES[rand(PRIZES.length)];
      const row=state.players.find(p=>p.id===actor.id);
      row.points+=prize.points;row.plays+=1;row.last_action_ms=now;
      row.loot=[...(row.loot||[]),{label:prize.label,emoji:prize.emoji,
        points:prize.points}].slice(-12);
      state.last_result={id:actor.id,name:actor.name,emoji:prize.emoji,
        label:prize.label,points:prize.points,at_ms:now};
    }else return fail('invalid_smash_action');
  }
  remember(state,actor,input,now);
  return {state,duplicate:false};
}

export function publicRoomParty(kind,record,now,viewerId){
  if(!PARTY_KINDS.includes(kind))return fail('invalid_room_party');
  if(!record)return {kind,state:null,throw_ranking:[],frequency_ranking:[],
    server_time_ms:now,practice_only:true};
  const state=JSON.parse(JSON.stringify(record));
  delete state.requests;
  const players=state.players.map(p=>{
    const {last_action_ms,joined_at_ms,...publicPlayer}=p;
    if(viewerId!==p.id)delete publicPlayer.loot;
    return publicPlayer;
  });
  state.players=players;
  state.phase=completed(state,now)?'finished':state.phase;
  const ranks=field=>players.slice().sort((a,b)=>
    (b[field]-a[field])||(b.points-a.points)||a.id.localeCompare(b.id))
    .map((p,i)=>({rank:i+1,id:p.id,name:p.name,pic:p.pic,
      points:p.points,plays:p.plays}));
  const self=players.find(p=>p.id===viewerId)||null;
  return {kind,state,throw_ranking:ranks('points'),frequency_ranking:ranks('plays'),
    self,server_time_ms:now,practice_only:true};
}
