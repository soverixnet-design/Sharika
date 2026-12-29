import { DurableObject } from 'cloudflare:workers';
import { MarSim } from './mrmar-sim.mjs';

const ENTRY_FEE=100;
const SESSION_TTL=86400;
const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store'};
const hex=bytes=>Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('');
const randomHex=(n=16)=>hex(crypto.getRandomValues(new Uint8Array(n)));
const sha=async value=>hex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))));
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:JSON_HEADERS});
const gridKey=(x,y)=>(Math.floor(x/160)*65536+Math.floor(y/160));

function makeRng(seed,state){
  const box={value:Number.isInteger(state)?state:(parseInt(String(seed||'').slice(0,8),16)>>>0)||0x6d2b79f5};
  const rng=()=>{box.value=(Math.imul(box.value,1664525)+1013904223)>>>0;return box.value/4294967296;};
  rng.state=box;
  return rng;
}
function serializeWorld(world,rngState){
  return JSON.stringify({
    tickN:world.tickN,time:world.time,pool:world.pool,house:world.house,paidOut:world.paidOut,
    entries:world.entries,coinAcc:world.coinAcc,nextId:world.nextId,rngState,
    snakes:[...world.snakes.values()],foods:[...world.foods.values()],coins:[...world.coins.values()]
  });
}
function restoreWorld(state,seed){
  const parsed=typeof state==='string'?JSON.parse(state):state;
  const rng=makeRng(seed,parsed.rngState);
  const world=new MarSim.World({rng});
  world.snakes=new Map();world.foods=new Map();world.coins=new Map();world.fgrid=new Map();
  world.tickN=Number(parsed.tickN)||0;world.time=Number(parsed.time)||0;
  world.pool=Number(parsed.pool)||0;world.house=Number(parsed.house)||0;
  world.paidOut=Number(parsed.paidOut)||0;world.entries=Number(parsed.entries)||0;
  world.coinAcc=Number(parsed.coinAcc)||0;world.nextId=Number(parsed.nextId)||1;
  const add=(map,item)=>{map.set(item.id,item);const key=gridKey(item.x,item.y);let set=world.fgrid.get(key);if(!set)world.fgrid.set(key,set=new Set());set.add(item);};
  for(const snake of parsed.snakes||[])world.snakes.set(snake.id,snake);
  for(const item of parsed.foods||[])add(world.foods,item);
  for(const item of parsed.coins||[])add(world.coins,item);
  world.events=[];world._frame=null;
  return {world,rng};
}

export class MrMarRoom extends DurableObject {
  constructor(ctx,env){
    super(ctx,env);this.ctx=ctx;this.env=env;this.db=env.DB;
    this.roomId='';this.tableId='main';this.matchId=null;this.serverSeed=null;
    this.world=null;this.rng=null;this.players=new Map();this.snakeOwners=new Map();
    this.sockets=new Map();this.timer=null;this.ticking=false;this.persistAt=0;
    this.pendingSettlements=new Set();this.ready=null;
  }

  async fetch(request){
    if(request.headers.get('Upgrade')?.toLowerCase()!=='websocket')return json({error:'websocket_required'},426);
    if(!this.db)return json({error:'database_unavailable'},503);
    const url=new URL(request.url);
    const room=url.searchParams.get('roomId')||'center';
    const table=url.searchParams.get('tableId')||'main';
    if(!/^(center|[A-Za-z0-9_-]{8})$/.test(room)||!/^[A-Za-z0-9_-]{1,40}$/.test(table))
      return json({error:'invalid_game_table'},400);
    this.roomId=room;this.tableId=table;
    const pair=new WebSocketPair(),client=pair[0],server=pair[1];
    server.accept();
    this.sockets.set(server,{uid:null,connectedAt:Date.now()});
    server.addEventListener('message',event=>{
      this.handleMessage(server,event.data).catch(error=>{
        this.send(server,{t:'error',code:this.errorCode(error)});
      });
    });
    server.addEventListener('close',()=>this.handleClose(server));
    server.addEventListener('error',()=>this.handleClose(server));
    this.startTicker();
    return new Response(null,{status:101,webSocket:client});
  }

  errorCode(error){
    const message=String(error?.message||'');
    if(message.includes('hosted_game_insufficient_coins'))return 'balance';
    if(message.includes('hosted_game_session_invalid'))return 'auth';
    if(message.includes('profile_unavailable')||message.includes('game_not_eligible'))return 'banned';
    if(message.includes('elsewhere'))return 'elsewhere';
    return 'server';
  }
  send(ws,data){
    try{if(ws.readyState===1)ws.send(typeof data==='string'?data:JSON.stringify(data));}catch{}
  }
  broadcast(data){
    for(const ws of this.sockets.keys())this.send(ws,data);
  }

  async ensureMatch(){
    if(this.world)return;
    let id=await this.ctx.storage.get('mrmar_match_id');
    let row=id?await this.db.prepare('SELECT * FROM sharika_mrmar_matches WHERE match_id=?').bind(id).first():null;
    if(!row||row.status==='finished'||row.status==='cancelled'){
      id='mrmar-'+randomHex(16);this.serverSeed=randomHex(32);
      await this.db.prepare("INSERT INTO sharika_mrmar_matches(match_id,status,server_seed,entry_fee,house_coins,pool_coins) VALUES(?,'waiting',?, ?,0,0)")
        .bind(id,this.serverSeed,ENTRY_FEE).run();
      await this.ctx.storage.put('mrmar_match_id',id);
      row=await this.db.prepare('SELECT * FROM sharika_mrmar_matches WHERE match_id=?').bind(id).first();
    }else{
      this.serverSeed=row.server_seed;
    }
    this.matchId=id;
    const hadState=Boolean(row.state_json);
    if(hadState){
      try{const restored=restoreWorld(row.state_json,this.serverSeed);this.world=restored.world;this.rng=restored.rng;}
      catch{throw new Error('mrmar_state_restore_failed');}
    }else{
      this.rng=makeRng(this.serverSeed);
      this.world=new MarSim.World({rng:this.rng});
    }
    const players=await this.db.prepare(
      "SELECT p.*,u.public_no,u.name AS profile_name,u.pic AS profile_pic,s.expires_at AS session_expires " +
      "FROM sharika_mrmar_players p JOIN sharika_users u ON u.auth_uid=p.user_uid " +
      "LEFT JOIN sharika_hosted_game_sessions s ON s.id=p.session_id WHERE p.match_id=?"
    ).bind(this.matchId).all();
    const totals=await this.db.prepare(
      "SELECT COALESCE(SUM(entry_coins),0) AS entries,COALESCE(SUM(payout_coins),0) AS paid,"+
      "COALESCE(SUM(CASE WHEN status IN ('alive','disconnected') THEN carried_coins ELSE 0 END),0) AS carried "+
      "FROM sharika_mrmar_players WHERE match_id=?"
    ).bind(this.matchId).first();
    const totalEntries=Number(totals?.entries)||0,totalPaid=Number(totals?.paid)||0,totalCarried=Number(totals?.carried)||0;
    if(!hadState){
      this.world.entries=totalEntries;
      this.world.house=Math.floor(totalEntries*this.world.cfg.houseRate);
      this.world.paidOut=totalPaid;
      this.world.pool=Math.max(0,Math.floor(totalEntries*(1-this.world.cfg.houseRate))-totalPaid-totalCarried);
    }else{
      const entryDelta=Math.max(0,Math.floor((totalEntries-Number(this.world.entries||0))/ENTRY_FEE));
      for(let i=0;i<entryDelta;i++)this.world.payEntry(ENTRY_FEE);
      this.world.paidOut=Math.max(Number(this.world.paidOut)||0,totalPaid);
    }
    for(const row of players.results||[]){
      let snake=this.world.snakes.get(Number(row.snake_id));
      if(!['alive','disconnected'].includes(row.status)){
        if(snake){
          if(row.status==='dead')this.world.bodyToOrbs(snake,.5);
          this.world.snakes.delete(snake.id);
        }
        continue;
      }
      if(!snake){
        snake=this.world.addSnake({uid:row.user_uid,name:row.profile_name||row.display_name,skin:Number(row.skin)||0,lifeId:Number(row.life_id)||1});
        const carried=Math.max(0,Number(row.carried_coins)||0);
        if(carried){
          snake.carried=carried;snake.mass=12+carried*.2;snake.r=MarSim.radius(snake.mass);snake.len=MarSim.length(snake.mass);
          snake.pts=[];for(let i=0;i<Math.ceil(snake.len/10);i++)snake.pts.push({
            x:snake.x-Math.cos(snake.ang)*i*10,y:snake.y-Math.sin(snake.ang)*i*10
          });
        }
        await this.db.prepare("UPDATE sharika_mrmar_players SET snake_id=? WHERE match_id=? AND user_uid=?")
          .bind(snake.id,this.matchId,row.user_uid).run();
      }
      const player={uid:row.user_uid,sessionId:row.session_id,publicId:String(row.public_no).padStart(8,'0'),
        name:row.profile_name||row.display_name,pic:row.profile_pic||row.avatar_url||'',
        snakeId:Number(snake.id),lifeId:Number(row.life_id)||1,ws:null,viewer:null,
        disconnectedAt:Date.now(),balance:null};
      this.players.set(player.uid,player);this.snakeOwners.set(player.snakeId,player.uid);
    }
    const pending=await this.db.prepare("SELECT request_id FROM sharika_mrmar_settlements WHERE match_id=? AND status='pending'").bind(this.matchId).all();
    for(const item of pending.results||[])this.pendingSettlements.add(item.request_id);
  }

  async redeemTicket(ticket){
    if(typeof ticket!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(ticket))throw new Error('auth');
    const digest=await sha(ticket),now=Math.floor(Date.now()/1000);
    const launch=await this.db.prepare(
      "SELECT s.id,s.auth_uid,s.room_id,s.table_id,s.game_mode,s.expires_at,s.consumed_at,"+
      "u.public_no,u.name,u.pic,u.status,u.minor,i.enabled,i.wallet_mode "+
      "FROM sharika_game_launch_sessions s "+
      "JOIN sharika_users u ON u.auth_uid=s.auth_uid "+
      "JOIN sharika_game_integrations i ON i.game_slug=s.game_slug "+
      "JOIN sharika_game_catalog c ON c.id=s.game_slug "+
      "JOIN sharika_center_publishing p ON p.id=s.game_slug AND p.kind='game' AND p.published=1 "+
      "WHERE s.ticket_hash=? AND s.game_slug='mrmar' AND c.enabled=1 LIMIT 1"
    ).bind(digest).first();
    if(!launch||launch.status!=='active'||Number(launch.minor)!==0||Number(launch.enabled)!==1||
      launch.wallet_mode!=='sharika-coins'||Number(launch.expires_at)<=now)throw new Error('auth');
    const expectedRoom=launch.game_mode==='center'?'center':launch.room_id;
    if(expectedRoom!==this.roomId||launch.table_id!==this.tableId)throw new Error('auth');
    await this.ensureMatch();
    let session=await this.db.prepare(
      'SELECT id,expires_at,revoked_at FROM sharika_hosted_game_sessions WHERE launch_session_id=?'
    ).bind(launch.id).first();
    if(!session){
      const claimed=await this.db.prepare(
        'UPDATE sharika_game_launch_sessions SET consumed_at=? WHERE id=? AND consumed_at IS NULL AND expires_at>? RETURNING id'
      ).bind(now,launch.id,now).first();
      if(!claimed)throw new Error('auth');
      const token=randomHex(32),sessionId='mrmar-session-'+randomHex(12),sessionHash=await sha(token);
      const room=expectedRoom,mode=launch.game_mode,expires=now+SESSION_TTL;
      await this.db.prepare(
        'INSERT INTO sharika_hosted_game_sessions(id,launch_session_id,session_hash,game_slug,auth_uid,room_id,table_id,game_mode,created_at,expires_at) VALUES(?,?,?,?,?,?,?,?,?,?)'
      ).bind(sessionId,launch.id,sessionHash,'mrmar',launch.auth_uid,room,launch.table_id,mode,now,expires).run();
      session={id:sessionId,expires_at:expires,revoked_at:null};
    }
    if(session.revoked_at!==null||Number(session.expires_at)<=now)throw new Error('auth');
    const balance=await this.db.prepare("SELECT coins FROM sharika_users WHERE auth_uid=? AND status='active'").bind(launch.auth_uid).first();
    if(!balance)throw new Error('profile_unavailable');
    return {uid:launch.auth_uid,sessionId:session.id,publicId:String(launch.public_no).padStart(8,'0'),
      name:String(launch.name||'Sharika Player').slice(0,80),pic:launch.pic||'',balance:Number(balance.coins)||0};
  }

  async handleMessage(ws,raw){
    if(typeof raw!=='string'||raw.length>4096)return;
    let message;try{message=JSON.parse(raw)}catch{return;}
    if(!message||typeof message!=='object'||Array.isArray(message))return;
    let socket=this.sockets.get(ws);if(!socket)return;
    if(!socket.uid){
      if(message.t!=='hello')return this.send(ws,{t:'error',code:'auth'});
      const player=await this.redeemTicket(message.token);
      const previous=this.players.get(player.uid);
      if(previous?.ws&&previous.ws!==ws){this.send(previous.ws,{t:'error',code:'elsewhere'});try{previous.ws.close(4001,'elsewhere')}catch{}}
      let current=this.players.get(player.uid);
      if(!current)current={...player,snakeId:0,lifeId:0,ws:null,viewer:null,disconnectedAt:null};
      Object.assign(current,player,{ws,disconnectedAt:null});
      this.players.set(player.uid,current);socket.uid=player.uid;
      current.viewer=new MarSim.Viewer(this.world,current.snakeId||0);
      const balance=await this.db.prepare("SELECT coins FROM sharika_users WHERE auth_uid=? AND status='active'").bind(player.uid).first();
      const playing=current.snakeId&&this.world.snakes.has(current.snakeId)?current.snakeId:0;
      this.send(ws,{t:'hello_ok',user:{id:player.publicId,name:player.name},cfg:this.world.cfg,
        balance:Number(balance?.coins)||0,playing:playing||false,demo:false});
      this.sendLeaderboard(current);
      if(playing)this.send(ws,{t:'joined',id:playing});
      return;
    }
    const player=this.players.get(socket.uid);
    if(!player||player.ws!==ws)return;
    switch(message.t){
      case 'ping':this.send(ws,{t:'pong',c:message.c});break;
      case 'view':
        if(Number.isFinite(Number(message.w))&&Number.isFinite(Number(message.h)))
          player.viewer?.setView(message.w,message.h);
        break;
      case 'join':await this.joinPlayer(player,message);break;
      case 'in':
        if(player.snakeId&&Number.isFinite(Number(message.a)))
          this.world.input(player.snakeId,Number(message.a),Number(message.b)===1);
        break;
      case 'cash':if(player.snakeId)this.world.startCash(player.snakeId);break;
      case 'cashx':if(player.snakeId)this.world.cancelCash(player.snakeId);break;
      case 'history':await this.sendHistory(player);break;
      case 'top':await this.sendTop(player);break;
    }
  }

  async joinPlayer(player,message){
    const current=player.snakeId&&this.world.snakes.get(player.snakeId);
    if(current?.alive){this.send(player.ws,{t:'joined',id:current.id});return;}
    if(this.world.snakes.size>=80){this.send(player.ws,{t:'error',code:'full'});return;}
    const skin=Math.max(0,Math.min(9,Number(message.skin)|0));
    const lifeId=Math.max(1,player.lifeId+1);
    const snakeId=this.world.nextId;
    const requestId='mrmar-entry-'+player.sessionId+'-'+lifeId;
    const roundId=this.matchId+':'+lifeId;
    const now=Math.floor(Date.now()/1000);
    try{
      await this.db.batch([
        this.db.prepare(
          "INSERT INTO sharika_hosted_game_transactions(id,session_id,game_slug,auth_uid,round_id,action,amount,request_id,created_at,ledger_reason) VALUES(?,?,?,?,?,'debit',?,?,?,'mrmar_entry_fee')"
        ).bind('mrmar-tx-'+randomHex(12),player.sessionId,'mrmar',player.uid,roundId,ENTRY_FEE,requestId,now),
        this.db.prepare(
          "INSERT INTO sharika_mrmar_players(match_id,user_uid,snake_id,display_name,avatar_url,skin,entry_coins,carried_coins,payout_coins,status,session_id,life_id,finished_at) "+
          "VALUES(?,?,?,?,?,?,?,0,0,'alive',?,?,NULL) ON CONFLICT(match_id,user_uid) DO UPDATE SET "+
          "snake_id=excluded.snake_id,display_name=excluded.display_name,avatar_url=excluded.avatar_url,skin=excluded.skin,"+
          "entry_coins=sharika_mrmar_players.entry_coins+excluded.entry_coins,status='alive',session_id=excluded.session_id,"+
          "life_id=excluded.life_id,finished_at=NULL"
        ).bind(this.matchId,player.uid,snakeId,player.name,player.pic,skin,ENTRY_FEE,player.sessionId,lifeId)
      ]);
    }catch(error){
      const message=String(error?.message||'');
      this.send(player.ws,{t:'error',code:message.includes('hosted_game_insufficient_coins')?'balance':
        message.includes('profile_unavailable')?'banned':'wallet'});return;
    }
    this.world.payEntry(ENTRY_FEE);
    const snake=this.world.addSnake({uid:player.uid,name:player.name,skin,lifeId});
    if(snake.id!==snakeId)throw new Error('mrmar_snake_id_mismatch');
    player.snakeId=snake.id;player.lifeId=lifeId;player.viewer=new MarSim.Viewer(this.world,snake.id);
    this.snakeOwners.set(snake.id,player.uid);
    await this.db.prepare("UPDATE sharika_mrmar_matches SET status='running',updated_at=datetime('now') WHERE match_id=?")
      .bind(this.matchId).run();
    const balance=await this.db.prepare('SELECT coins FROM sharika_users WHERE auth_uid=?').bind(player.uid).first();
    player.balance=Number(balance?.coins)||0;
    this.send(player.ws,{t:'joined',id:snake.id});
    this.send(player.ws,{t:'balance',balance:player.balance});
    this.broadcastLeaderboard();
  }

  async settleCashout(event){
    const player=this.players.get(event.uid);
    const row=await this.db.prepare(
      'SELECT session_id,life_id FROM sharika_mrmar_players WHERE match_id=? AND user_uid=?'
    ).bind(this.matchId,event.uid).first();
    if(!row?.session_id)return;
    const amount=Math.max(0,Math.floor(Number(event.amount)||0));
    const lifeId=Number(event.lifeId)||Number(row.life_id)||1;
    const requestId='mrmar-cash-'+row.session_id+'-'+lifeId;
    const settlementId='mrmar-settle-'+randomHex(12);
    await this.db.prepare(
      "INSERT OR IGNORE INTO sharika_mrmar_settlements(settlement_id,match_id,user_uid,session_id,life_id,amount,lost,best_mass,kills,seconds,result,reason,by_name,request_id,status) " +
      "VALUES(?,?,?,?,?,?,0,?,?,?,'cashed','cashout','',?,'pending')"
    ).bind(settlementId,this.matchId,event.uid,row.session_id,lifeId,amount,
      Number(event.best)||0,Number(event.kills)||0,Math.floor(Number(event.time)||0),requestId).run();
    await this.processPendingSettlement(requestId);
  }

  async processPendingSettlement(requestId){
    const settlement=await this.db.prepare("SELECT * FROM sharika_mrmar_settlements WHERE request_id=? AND status='pending'").bind(requestId).first();
    if(!settlement)return;
    const now=Math.floor(Date.now()/1000);
    try{
      const statements=[];
      if(Number(settlement.amount)>0){
        statements.push(this.db.prepare(
          "INSERT OR IGNORE INTO sharika_hosted_game_transactions(id,session_id,game_slug,auth_uid,round_id,action,amount,request_id,created_at,ledger_reason) VALUES(?,?,?,?,?,'credit',?,?,?,'mrmar_cashout')"
        ).bind('mrmar-tx-'+randomHex(12),settlement.session_id,'mrmar',settlement.user_uid,
          this.matchId+':'+settlement.life_id,Number(settlement.amount),settlement.request_id,now));
      }
      statements.push(this.db.prepare(
        "UPDATE sharika_mrmar_settlements SET status='complete',balance_after=(SELECT coins FROM sharika_users WHERE auth_uid=?),completed_at=datetime('now') WHERE request_id=? AND status='pending'"
      ).bind(settlement.user_uid,requestId));
      statements.push(this.db.prepare(
        "UPDATE sharika_mrmar_players SET status='cashed_out',payout_coins=payout_coins+?,carried_coins=0,finished_at=datetime('now') WHERE match_id=? AND user_uid=?"
      ).bind(Number(settlement.amount),this.matchId,settlement.user_uid));
      statements.push(this.db.prepare(
        "INSERT INTO sharika_mrmar_leaderboard(user_uid,period_key,best_mass,kills,cashed_coins) VALUES(?,?,?,?,?) " +
        "ON CONFLICT(user_uid,period_key) DO UPDATE SET best_mass=MAX(best_mass,excluded.best_mass),kills=kills+excluded.kills," +
        "cashed_coins=cashed_coins+excluded.cashed_coins,updated_at=datetime('now')"
      ).bind(settlement.user_uid,new Date().toISOString().slice(0,10).replace(/-/g,''),
        Number(settlement.best_mass)||0,Number(settlement.kills)||0,Number(settlement.amount)||0));
      await this.db.batch(statements);
      const balance=await this.db.prepare('SELECT coins FROM sharika_users WHERE auth_uid=?').bind(settlement.user_uid).first();
      const player=this.players.get(settlement.user_uid);
      if(player?.ws){
        player.balance=Number(balance?.coins)||0;
        this.send(player.ws,{t:'cashed',amount:Number(settlement.amount),balance:player.balance,
          mass:Number(settlement.best_mass)||0,kills:Number(settlement.kills)||0,time:Number(settlement.seconds)||0});
      }
      this.pendingSettlements.delete(requestId);
    }catch(error){
      this.pendingSettlements.add(requestId);
    }
  }

  async handleSimulationEvents(events){
    for(const event of events){
      if(event.e==='cashed')await this.settleCashout(event);
      else if(event.e==='dead'){
        const player=this.players.get(event.uid);
        const row=await this.db.prepare('SELECT session_id,life_id FROM sharika_mrmar_players WHERE match_id=? AND user_uid=?')
          .bind(this.matchId,event.uid).first();
        if(row?.session_id){
          const lifeId=Number(event.lifeId)||Number(row.life_id)||1;
          const requestId='mrmar-dead-'+row.session_id+'-'+lifeId;
          await this.db.batch([
            this.db.prepare(
              "INSERT OR IGNORE INTO sharika_mrmar_settlements(settlement_id,match_id,user_uid,session_id,life_id,amount,lost,best_mass,kills,seconds,result,reason,by_name,request_id,status) " +
              "VALUES(?,?,?,?,?,0,?,?,?,?, 'lost',?,?,?,'complete')"
            ).bind('mrmar-settle-'+randomHex(12),this.matchId,event.uid,row.session_id,lifeId,
              Math.floor(Number(event.lost)||0),Number(event.best)||0,Number(event.kills)||0,
              Math.floor(Number(event.time)||0),event.byUid?'eaten':'wall',String(event.byName||''),requestId),
            this.db.prepare(
              "UPDATE sharika_mrmar_players SET status='dead',carried_coins=0,finished_at=datetime('now') WHERE match_id=? AND user_uid=?"
            ).bind(this.matchId,event.uid),
            this.db.prepare(
              "INSERT INTO sharika_mrmar_leaderboard(user_uid,period_key,best_mass,kills,cashed_coins) VALUES(?,?,?, ?,0) " +
              "ON CONFLICT(user_uid,period_key) DO UPDATE SET best_mass=MAX(best_mass,excluded.best_mass),kills=kills+excluded.kills,updated_at=datetime('now')"
            ).bind(event.uid,new Date().toISOString().slice(0,10).replace(/-/g,''),Number(event.best)||0,Number(event.kills)||0)
          ]);
        }
        if(player?.ws)this.send(player.ws,{t:'dead',by:event.byName||'',lost:Number(event.lost)||0,
          mass:Number(event.mass)||0,kills:Number(event.kills)||0,time:Number(event.time)||0});
        this.broadcast({t:'feed',k:event.byUid?1:0,a:event.byName||'',b:event.name||'',lost:Number(event.lost)||0});
      }
    }
  }

  async sendTop(player){
    const day=new Date().toISOString().slice(0,10).replace(/-/g,'');
    const result=await this.db.prepare(
      "SELECT u.auth_uid,u.name,u.pic,u.public_no,l.best_mass,l.kills,l.cashed_coins " +
      "FROM sharika_mrmar_leaderboard l JOIN sharika_users u ON u.auth_uid=l.user_uid " +
      "WHERE l.period_key=? AND u.status='active'"
    ).bind(day).all();
    const rows=(result.results||[]).map(row=>({
      uid:row.auth_uid,name:row.name||'Sharika Player',pic:/^https:\/\//i.test(row.pic||'')?row.pic:'',
      public_id:String(row.public_no).padStart(8,'0'),best_mass:Number(row.best_mass)||0,
      kills:Number(row.kills)||0,cashed_coins:Number(row.cashed_coins)||0
    }));
    const rich=[...rows].sort((a,b)=>b.cashed_coins-a.cashed_coins).slice(0,10)
      .map(row=>({name:row.name,v:row.cashed_coins,me:row.uid===player.uid,public_id:row.public_id,pic:row.pic}));
    const long=[...rows].sort((a,b)=>b.best_mass-a.best_mass).slice(0,10)
      .map(row=>({name:row.name,v:row.best_mass,me:row.uid===player.uid,public_id:row.public_id,pic:row.pic}));
    this.send(player.ws,{t:'top',rich,long,demo:false});
  }

  async sendHistory(player){
    const result=await this.db.prepare(
      "SELECT s.*, (SELECT amount FROM sharika_hosted_game_transactions t " +
      "WHERE t.session_id=s.session_id AND t.game_slug='mrmar' AND t.round_id=s.match_id||':'||s.life_id AND t.action='debit' LIMIT 1) AS entry " +
      "FROM sharika_mrmar_settlements s WHERE s.user_uid=? AND s.status='complete' " +
      "ORDER BY s.created_at DESC LIMIT 30"
    ).bind(player.uid).all();
    const list=(result.results||[]).map(row=>{
      const parsed=Date.parse(String(row.created_at||'').replace(' ','T')+'Z');
      return {result:row.result,reason:row.reason,at:Number.isFinite(parsed)?new Date(parsed).toISOString():new Date().toISOString(),
        secs:Number(row.seconds)||0,kills:Number(row.kills)||0,len:Number(row.best_mass)||0,
        entry:Number(row.entry)||ENTRY_FEE,paid:row.result==='cashed'?Number(row.amount)||0:0,
        lost:Number(row.lost)||0,by:row.by_name||''};
    });
    this.send(player.ws,{t:'history',list});
  }

  sendLeaderboard(player){
    const board=this.world.leaderboard();
    const list=board.list.map(item=>{
      const uid=this.snakeOwners.get(item[0])||this.world.snakes.get(item[0])?.uid;
      const profile=this.players.get(uid);
      const pic=/^https:\/\//i.test(profile?.pic||'')?profile.pic:'';
      return [...item,profile?.publicId||'',pic];
    });
    const ranks=board.ranks||[];
    this.send(player.ws,{t:'lb',list,total:board.total,rich:board.rich,
      rank:player.snakeId?ranks.indexOf(player.snakeId)+1:0,demo:false});
  }
  broadcastLeaderboard(){for(const player of this.players.values())if(player.ws)this.sendLeaderboard(player);}

  async persist(){
    if(!this.world||!this.matchId)return;
    const state=serializeWorld(this.world,this.rng?.state?.value);
    await this.db.prepare(
      'UPDATE sharika_mrmar_matches SET tick=?,house_coins=?,pool_coins=?,state_json=?,updated_at=datetime(\'now\') WHERE match_id=?'
    ).bind(this.world.tickN,Math.round(this.world.house),Math.round(this.world.pool),state,this.matchId).run();
    for(const player of this.players.values()){
      const snake=this.world.snakes.get(player.snakeId);
      if(snake)await this.db.prepare(
        "UPDATE sharika_mrmar_players SET carried_coins=? WHERE match_id=? AND user_uid=?"
      ).bind(Math.floor(snake.carried),this.matchId,player.uid).run();
    }
  }

  async tick(){
    if(this.ticking||!this.world)return;
    this.ticking=true;
    try{
      this.world.tick();
      const events=this.world.events.slice();
      await this.handleSimulationEvents(events);
      for(const player of this.players.values()){
        if(!player.ws&&player.disconnectedAt&&Date.now()-player.disconnectedAt>30000){
          const snake=this.world.snakes.get(player.snakeId);
          if(snake?.alive&&!snake.cashing)this.world.startCash(player.snakeId);
        }
      }
      for(const [ws,socket] of this.sockets){
        const player=socket.uid?this.players.get(socket.uid):null;
        if(!player)continue;
        if(player.viewer)this.send(ws,player.viewer.snapshotJSON(events));
      }
      this.world.events=[];
      if(this.world.tickN%20===0){
        await this.persist();
        for(const id of [...this.pendingSettlements])await this.processPendingSettlement(id);
        this.broadcastLeaderboard();
      }
      if(!this.sockets.size&&![...this.players.values()].some(p=>this.world.snakes.get(p.snakeId)?.alive)){
        if(this.timer){clearInterval(this.timer);this.timer=null;}
        await this.persist();
      }
    }finally{this.ticking=false;}
  }

  startTicker(){
    if(this.timer)return;
    this.timer=setInterval(()=>this.tick().catch(()=>{}),50);
  }

  handleClose(ws){
    const socket=this.sockets.get(ws);this.sockets.delete(ws);
    if(!socket?.uid)return;
    const player=this.players.get(socket.uid);
    if(player?.ws===ws){player.ws=null;player.disconnectedAt=Date.now();
      this.db.prepare("UPDATE sharika_mrmar_players SET status='disconnected' WHERE match_id=? AND user_uid=? AND status='alive'")
        .bind(this.matchId,player.uid).run().catch(()=>{});}
  }
}
