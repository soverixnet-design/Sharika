// Staging virtual-coin packets. D1 triggers provide atomic escrow, payout and
// refund; never combine this with the zero-stake practice Red Envelope state.
import {securePartyRandomBelow} from './room-party-games.mjs';
const ID=/^[a-zA-Z0-9:_-]{12,80}$/;
const safe=n=>Number.isSafeInteger(n);
const error=message=>{
  const text=String(message?.message||message);
  return ['coin_packet_disabled','coin_packet_invalid_sender',
    'coin_packet_other_active','coin_packet_invalid_amount',
    'coin_packet_insufficient_balance','coin_packet_invalid_recipient',
    'coin_packet_claim_closed','coin_packet_recipient_balance_overflow',
    'coin_packet_invalid_refund','coin_packet_refund_balance_blocked']
    .find(code=>text.includes(code))||'coin_packet_conflict';
};
const name=x=>String(x||'Member').slice(0,80);
const no=x=>String(x||'').padStart(8,'0');

export async function settleExpiredCoinPackets(db,now=Date.now(),limit=20){
  const rows=await db.prepare(
    "SELECT packet_id,sender_uid,remaining_coins FROM sharika_coin_packets "+
    "WHERE status='active' AND remaining_coins>0 AND expires_at_ms<=? "+
    "ORDER BY expires_at_ms LIMIT ?"
  ).bind(now,Math.max(1,Math.min(100,limit))).all();
  const result={attempted:0,refunded:0,errors:[]};
  for(const row of rows.results||[]){
    result.attempted++;
    try{
      await db.prepare(
        'INSERT INTO sharika_coin_packet_refunds(packet_id,sender_uid,coins,refunded_at_ms) '+
        'VALUES(?,?,?,?)'
      ).bind(row.packet_id,row.sender_uid,row.remaining_coins,now).run();
      result.refunded++;
    }catch(e){
      // Another Worker may have settled the same packet; never double-credit.
      const after=await db.prepare(
        'SELECT packet_id FROM sharika_coin_packet_refunds WHERE packet_id=?'
      ).bind(row.packet_id).first();
      if(!after)result.errors.push(error(e));
    }
  }
  return result;
}
async function view(db,roomId,uid,packetId=null){
  const packet=await db.prepare(
    'SELECT p.*,u.public_no AS sender_no,u.name AS sender_name,u.pic AS sender_pic '+
    'FROM sharika_coin_packets p JOIN sharika_users u ON u.auth_uid=p.sender_uid '+
    'WHERE p.room_id=? AND (? IS NULL OR p.packet_id=?) '+
    'ORDER BY p.created_at_ms DESC LIMIT 1'
  ).bind(roomId,packetId,packetId).first();
  if(!packet)return {enabled:true,kind:'coin-envelope',state:null,
    self:null,throw_ranking:[],frequency_ranking:[],server_time_ms:Date.now(),
    practice_only:false};
  const claims=await db.prepare(
    'SELECT c.coins,c.claimed_at_ms,u.auth_uid,u.public_no,u.name,u.pic '+
    'FROM sharika_coin_packet_claims c JOIN sharika_users u ON u.auth_uid=c.recipient_uid '+
    'WHERE c.packet_id=? ORDER BY c.claimed_at_ms,c.claim_request_id'
  ).bind(packet.packet_id).all();
  const players=(claims.results||[]).map(c=>({
    id:no(c.public_no),name:name(c.name),pic:c.pic||'',
    points:Number(c.coins),plays:1,claimed_at_ms:Number(c.claimed_at_ms)
  }));
  const state={
    kind:'coin-envelope',packet_id:packet.packet_id,
    round_id:Number(packet.created_at_ms),phase:packet.status,
    owner:{id:no(packet.sender_no),name:name(packet.sender_name),
      pic:packet.sender_pic||''},
    mode:packet.mode,message:packet.note,amount:Number(packet.total_coins),
    remaining_coins:Number(packet.remaining_coins),recipient_count:packet.recipient_count,
    claimed_count:packet.claimed_count,
    created_at_ms:Number(packet.created_at_ms),
    opens_at_ms:Number(packet.opens_at_ms),expires_at_ms:Number(packet.expires_at_ms),
    players,practice_only:false,coins_debited:Number(packet.total_coins)
  };
  const rows=players.slice().sort((a,b)=>b.points-a.points||a.id.localeCompare(b.id))
    .map((p,i)=>({...p,rank:i+1}));
  const viewer=await db.prepare('SELECT public_no FROM sharika_users WHERE auth_uid=?')
    .bind(uid).first();
  const self=players.find(p=>p.id===no(viewer?.public_no))||null;
  return {enabled:true,kind:'coin-envelope',state,
    self,
    throw_ranking:rows,frequency_ranking:rows,server_time_ms:Date.now(),
    practice_only:false};
}
export async function handleCoinEnvelope({request,db,uid,roomId,actor,
    readBody,reply,fail,cors}){
  if(!db)return fail('coin_packet_db_unavailable',503,cors);
  const policy=await db.prepare(
    'SELECT enabled,max_amount,max_recipients FROM sharika_coin_packet_settings WHERE id=1'
  ).first();
  if(!policy||Number(policy.enabled)!==1){
    if(request.method==='GET')return reply({enabled:false,kind:'coin-envelope',
      state:null,practice_only:false,server_time_ms:Date.now()},200,cors);
    return fail('coin_packet_disabled',503,cors);
  }
  // Lazy recovery complements scheduled refunds if the Worker was offline.
  await settleExpiredCoinPackets(db,Date.now(),10);
  if(request.method==='GET')return reply({...await view(db,roomId,uid),enabled:true},200,cors);
  if(request.method!=='POST')return fail('method_not_allowed',405,cors);
  if(actor?.minor)return fail('coin_packet_age_restricted',403,cors);
  const body=await readBody(request);
  if(!ID.test(String(body.request_id||'')))
    return fail('invalid_coin_packet_request',400,cors);
  const now=Date.now();
  if(body.action==='send'){
    const amount=body.amount,slots=body.recipient_count,mode=body.mode;
    if(!safe(amount)||amount<500||amount>Number(policy.max_amount)||
       !safe(slots)||slots<1||slots>Number(policy.max_recipients)||
       slots>amount||!['random','ordinary'].includes(mode)||
       (body.message!==undefined&&
        (typeof body.message!=='string'||body.message.length>80)))
      return fail('invalid_coin_packet',400,cors);
    const previous=await db.prepare(
      'SELECT sender_uid,room_id FROM sharika_coin_packets WHERE packet_id=?'
    ).bind(body.request_id).first();
    if(previous){
      if(previous.sender_uid!==uid||previous.room_id!==roomId)
        return fail('coin_packet_idempotency_conflict',409,cors);
      return reply({...await view(db,roomId,uid,body.request_id),duplicate:true},200,cors);
    }
    try{
      await db.prepare('INSERT INTO sharika_coin_packets '+
        '(packet_id,room_id,sender_uid,mode,note,total_coins,remaining_coins,'+
        'recipient_count,created_at_ms,opens_at_ms,expires_at_ms) '+
        'VALUES(?,?,?,?,?,?,?,?,?,?,?)'
      ).bind(body.request_id,roomId,uid,mode,
        String(body.message||'Good luck!'),amount,amount,slots,
        now,now+5000,now+3600000).run();
    }catch(e){return fail(error(e),409,cors);}
    return reply({...await view(db,roomId,uid,body.request_id),action:'send',duplicate:false},201,cors);
  }
  if(body.action==='claim'){
    if(!ID.test(String(body.packet_id||'')))
      return fail('invalid_coin_packet_id',400,cors);
    const previous=await db.prepare(
      'SELECT recipient_uid,packet_id FROM sharika_coin_packet_claims WHERE claim_request_id=?'
    ).bind(body.request_id).first();
    if(previous){
      if(previous.recipient_uid!==uid||previous.packet_id!==body.packet_id)
        return fail('coin_packet_idempotency_conflict',409,cors);
      return reply({...await view(db,roomId,uid,body.packet_id),duplicate:true},200,cors);
    }
    // Recheck under D1's claim trigger: stale concurrent reads cannot mint
    // coins or occupy the final slot twice.
    for(let attempt=0;attempt<3;attempt++){
      const packet=await db.prepare(
        'SELECT * FROM sharika_coin_packets WHERE packet_id=? AND room_id=?'
      ).bind(body.packet_id,roomId).first();
      if(!packet)return fail('coin_packet_not_found',404,cors);
      if(packet.sender_uid===uid)return fail('coin_packet_sender_cannot_claim',403,cors);
      if(packet.opens_at_ms>now)return fail('coin_packet_not_open_yet',409,cors);
      if(packet.status!=='active'||packet.expires_at_ms<=now)
        return fail('coin_packet_closed',409,cors);
      const already=await db.prepare(
        'SELECT packet_id FROM sharika_coin_packet_claims WHERE packet_id=? AND recipient_uid=?'
      ).bind(packet.packet_id,uid).first();
      if(already)return fail('coin_packet_already_claimed',409,cors);
      const slots=Number(packet.recipient_count)-Number(packet.claimed_count);
      const remaining=Number(packet.remaining_coins);
      if(!safe(slots)||slots<1||remaining<slots)
        return fail('coin_packet_empty',409,cors);
      const coins=slots===1?remaining:packet.mode==='ordinary'?
        Math.floor(remaining/slots):
        1+securePartyRandomBelow(Math.min(remaining-slots+1,
          Math.max(1,Math.ceil(remaining/slots)*2)));
      try{
        await db.prepare(
          'INSERT INTO sharika_coin_packet_claims '+
          '(packet_id,recipient_uid,claim_request_id,coins,claimed_at_ms) VALUES(?,?,?,?,?)'
        ).bind(packet.packet_id,uid,body.request_id,coins,now).run();
        return reply({...await view(db,roomId,uid,body.packet_id),action:'claim',duplicate:false},201,cors);
      }catch(e){
        const settled=await db.prepare(
          'SELECT packet_id,recipient_uid FROM sharika_coin_packet_claims WHERE claim_request_id=?'
        ).bind(body.request_id).first();
        if(settled&&settled.packet_id===packet.packet_id&&settled.recipient_uid===uid)
          return reply({...await view(db,roomId,uid,body.packet_id),duplicate:true},200,cors);
        if(error(e)==='coin_packet_claim_closed'&&attempt<2)continue;
        return fail(error(e),409,cors);
      }
    }
    return fail('coin_packet_concurrent_claim',409,cors);
  }
  return fail('invalid_coin_packet_action',400,cors);
}

// ---- Play virtual-only Coin Lucky Bag (1.0.41) ----
// Mirrors handleCoinEnvelope, but every debit/credit moves non-redeemable
// practice coins in the SEPARATE sharika_virtual_* tables (migration 0141).
// It never touches sharika_users.coins, sharika_wallet_ledger, or the wallet
// triggers. Caps: <=1,000 practice coins per packet, 1-hour expiry,
// unclaimed coins return once to the sender via settleExpiredVirtualCoinPackets.
// Every response carries {virtual_only:true}. The real-wallet 403 in index.mjs
// still guards any request that would reach handleCoinEnvelope in Play.
const virtualError=message=>{
  const text=String(message?.message||message);
  return ['virtual_packet_disabled','virtual_packet_invalid_sender',
    'virtual_packet_other_active','virtual_packet_invalid_amount',
    'virtual_packet_insufficient_balance','virtual_packet_invalid_recipient',
    'virtual_packet_claim_closed','virtual_packet_recipient_balance_overflow',
    'virtual_packet_invalid_refund','virtual_packet_refund_balance_blocked']
    .find(code=>text.includes(code))||'virtual_packet_conflict';
};
const vfail=(code,status,cors,reply)=>reply({virtual_only:true,error:code},status,cors);

export async function settleExpiredVirtualCoinPackets(db,now=Date.now(),limit=20){
  const rows=await db.prepare(
    "SELECT packet_id,sender_uid,remaining_coins FROM sharika_virtual_packets "+
    "WHERE status='active' AND remaining_coins>0 AND expires_at_ms<=? "+
    "ORDER BY expires_at_ms LIMIT ?"
  ).bind(now,Math.max(1,Math.min(100,limit))).all();
  const result={attempted:0,refunded:0,errors:[]};
  for(const row of rows.results||[]){
    result.attempted++;
    try{
      await db.prepare(
        'INSERT INTO sharika_virtual_packet_refunds(packet_id,sender_uid,coins,refunded_at_ms) '+
        'VALUES(?,?,?,?)'
      ).bind(row.packet_id,row.sender_uid,row.remaining_coins,now).run();
      result.refunded++;
    }catch(e){
      // Another Worker may have settled the same packet; never double-credit.
      const after=await db.prepare(
        'SELECT packet_id FROM sharika_virtual_packet_refunds WHERE packet_id=?'
      ).bind(row.packet_id).first();
      if(!after)result.errors.push(virtualError(e));
    }
  }
  return result;
}
async function virtualBalance(db,uid){
  const row=await db.prepare(
    'SELECT practice_coins FROM sharika_virtual_balances WHERE auth_uid=?'
  ).bind(uid).first();
  return Number(row?.practice_coins||0);
}
async function virtualView(db,roomId,uid,packetId=null){
  const packet=await db.prepare(
    'SELECT p.*,u.public_no AS sender_no,u.name AS sender_name,u.pic AS sender_pic '+
    'FROM sharika_virtual_packets p JOIN sharika_users u ON u.auth_uid=p.sender_uid '+
    'WHERE p.room_id=? AND (? IS NULL OR p.packet_id=?) '+
    'ORDER BY p.created_at_ms DESC LIMIT 1'
  ).bind(roomId,packetId,packetId).first();
  if(!packet)return {virtual_only:true,enabled:true,kind:'coin-envelope',state:null,
    self:null,throw_ranking:[],frequency_ranking:[],server_time_ms:Date.now(),
    practice_only:true,practice_balance:await virtualBalance(db,uid)};
  const claims=await db.prepare(
    'SELECT c.coins,c.claimed_at_ms,u.auth_uid,u.public_no,u.name,u.pic '+
    'FROM sharika_virtual_packet_claims c JOIN sharika_users u ON u.auth_uid=c.recipient_uid '+
    'WHERE c.packet_id=? ORDER BY c.claimed_at_ms,c.claim_request_id'
  ).bind(packet.packet_id).all();
  const players=(claims.results||[]).map(c=>({
    id:no(c.public_no),name:name(c.name),pic:c.pic||'',
    points:Number(c.coins),plays:1,claimed_at_ms:Number(c.claimed_at_ms)
  }));
  const state={
    kind:'coin-envelope',packet_id:packet.packet_id,
    round_id:Number(packet.created_at_ms),phase:packet.status,
    owner:{id:no(packet.sender_no),name:name(packet.sender_name),
      pic:packet.sender_pic||''},
    mode:packet.mode,message:packet.note,amount:Number(packet.total_coins),
    remaining_coins:Number(packet.remaining_coins),recipient_count:packet.recipient_count,
    claimed_count:packet.claimed_count,
    created_at_ms:Number(packet.created_at_ms),
    opens_at_ms:Number(packet.opens_at_ms),expires_at_ms:Number(packet.expires_at_ms),
    players,practice_only:true,coins_debited:Number(packet.total_coins)
  };
  const rows=players.slice().sort((a,b)=>b.points-a.points||a.id.localeCompare(b.id))
    .map((p,i)=>({...p,rank:i+1}));
  const viewer=await db.prepare('SELECT public_no FROM sharika_users WHERE auth_uid=?')
    .bind(uid).first();
  const self=players.find(p=>p.id===no(viewer?.public_no))||null;
  return {virtual_only:true,enabled:true,kind:'coin-envelope',state,
    self,
    throw_ranking:rows,frequency_ranking:rows,server_time_ms:Date.now(),
    practice_only:true,practice_balance:await virtualBalance(db,uid)};
}
export async function handleVirtualCoinEnvelope({request,db,uid,roomId,actor,
    readBody,reply,fail,cors}){
  if(!db)return vfail('virtual_packet_db_unavailable',503,cors,reply);
  const policy=await db.prepare(
    'SELECT enabled,max_amount,max_recipients FROM sharika_virtual_packet_settings WHERE id=1'
  ).first();
  if(!policy||Number(policy.enabled)!==1){
    if(request.method==='GET')return reply({virtual_only:true,enabled:false,kind:'coin-envelope',
      state:null,practice_only:true,server_time_ms:Date.now()},200,cors);
    return vfail('virtual_packet_disabled',503,cors,reply);
  }
  // Lazy recovery complements scheduled refunds if the Worker was offline.
  await settleExpiredVirtualCoinPackets(db,Date.now(),10);
  if(request.method==='GET')return reply({...await virtualView(db,roomId,uid),enabled:true},200,cors);
  if(request.method!=='POST')return vfail('method_not_allowed',405,cors,reply);
  if(actor?.minor)return vfail('coin_packet_age_restricted',403,cors,reply);
  const body=await readBody(request);
  if(!ID.test(String(body.request_id||'')))
    return vfail('invalid_coin_packet_request',400,cors,reply);
  const now=Date.now();
  if(body.action==='send'){
    const amount=body.amount,slots=body.recipient_count,mode=body.mode;
    if(!safe(amount)||amount<10||amount>Number(policy.max_amount)||
       !safe(slots)||slots<1||slots>Number(policy.max_recipients)||
       slots>amount||!['random','ordinary'].includes(mode)||
       (body.message!==undefined&&
        (typeof body.message!=='string'||body.message.length>80)))
      return vfail('invalid_coin_packet',400,cors,reply);
    const previous=await db.prepare(
      'SELECT sender_uid,room_id FROM sharika_virtual_packets WHERE packet_id=?'
    ).bind(body.request_id).first();
    if(previous){
      if(previous.sender_uid!==uid||previous.room_id!==roomId)
        return vfail('coin_packet_idempotency_conflict',409,cors,reply);
      return reply({...await virtualView(db,roomId,uid,body.request_id),duplicate:true},200,cors);
    }
    try{
      await db.prepare('INSERT INTO sharika_virtual_packets '+
        '(packet_id,room_id,sender_uid,mode,note,total_coins,remaining_coins,'+
        'recipient_count,created_at_ms,opens_at_ms,expires_at_ms) '+
        'VALUES(?,?,?,?,?,?,?,?,?,?,?)'
      ).bind(body.request_id,roomId,uid,mode,
        String(body.message||'Good luck!'),amount,amount,slots,
        now,now+5000,now+3600000).run();
    }catch(e){return vfail(virtualError(e),409,cors,reply);}
    return reply({...await virtualView(db,roomId,uid,body.request_id),action:'send',duplicate:false},201,cors);
  }
  if(body.action==='claim'){
    if(!ID.test(String(body.packet_id||'')))
      return vfail('invalid_coin_packet_id',400,cors,reply);
    const previous=await db.prepare(
      'SELECT recipient_uid,packet_id FROM sharika_virtual_packet_claims WHERE claim_request_id=?'
    ).bind(body.request_id).first();
    if(previous){
      if(previous.recipient_uid!==uid||previous.packet_id!==body.packet_id)
        return vfail('coin_packet_idempotency_conflict',409,cors,reply);
      return reply({...await virtualView(db,roomId,uid,body.packet_id),duplicate:true},200,cors);
    }
    // Recheck under D1's claim trigger: stale concurrent reads cannot mint
    // practice coins or occupy the final slot twice.
    for(let attempt=0;attempt<3;attempt++){
      const packet=await db.prepare(
        'SELECT * FROM sharika_virtual_packets WHERE packet_id=? AND room_id=?'
      ).bind(body.packet_id,roomId).first();
      if(!packet)return vfail('virtual_packet_not_found',404,cors,reply);
      if(packet.sender_uid===uid)return vfail('coin_packet_sender_cannot_claim',403,cors,reply);
      if(packet.opens_at_ms>now)return vfail('coin_packet_not_open_yet',409,cors,reply);
      if(packet.status!=='active'||packet.expires_at_ms<=now)
        return vfail('coin_packet_closed',409,cors,reply);
      const already=await db.prepare(
        'SELECT packet_id FROM sharika_virtual_packet_claims WHERE packet_id=? AND recipient_uid=?'
      ).bind(packet.packet_id,uid).first();
      if(already)return vfail('coin_packet_already_claimed',409,cors,reply);
      const slots=Number(packet.recipient_count)-Number(packet.claimed_count);
      const remaining=Number(packet.remaining_coins);
      if(!safe(slots)||slots<1||remaining<slots)
        return vfail('coin_packet_empty',409,cors,reply);
      const coins=slots===1?remaining:packet.mode==='ordinary'?
        Math.floor(remaining/slots):
        1+securePartyRandomBelow(Math.min(remaining-slots+1,
          Math.max(1,Math.ceil(remaining/slots)*2)));
      try{
        await db.prepare(
          'INSERT INTO sharika_virtual_packet_claims '+
          '(packet_id,recipient_uid,claim_request_id,coins,claimed_at_ms) VALUES(?,?,?,?,?)'
        ).bind(packet.packet_id,uid,body.request_id,coins,now).run();
        return reply({...await virtualView(db,roomId,uid,body.packet_id),action:'claim',duplicate:false},201,cors);
      }catch(e){
        const settled=await db.prepare(
          'SELECT packet_id,recipient_uid FROM sharika_virtual_packet_claims WHERE claim_request_id=?'
        ).bind(body.request_id).first();
        if(settled&&settled.packet_id===packet.packet_id&&settled.recipient_uid===uid)
          return reply({...await virtualView(db,roomId,uid,body.packet_id),duplicate:true},200,cors);
        if(virtualError(e)==='virtual_packet_claim_closed'&&attempt<2)continue;
        return vfail(virtualError(e),409,cors,reply);
      }
    }
    return vfail('coin_packet_concurrent_claim',409,cors,reply);
  }
  return vfail('invalid_coin_packet_action',400,cors,reply);
}
