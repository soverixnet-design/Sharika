// Sharika Rocket Launcher: server-authoritative, virtual-only, opt-in STAGING feature.
// No automatic Play deployment or production wallet changes.
// A rocket contribution is inserted in the same D1 batch as a settled ordinary gift;
// its D1 trigger owns milestone transitions and de-duplication.
const ROWS=r=>r?.results||[];
const LIMIT=1000000000000;
const PUBLIC_ROOM=/^[0-9]{8}$/;
const POSITIVE_ID=/^[1-9][0-9]{0,12}$/;
const ready=env=>env.SHARIKA_ROCKET_STAGING_ENABLED==='true'&&
  env.SHARIKA_COINS_CASH_REDEEMABLE==='false';

export function rocketGiftContribution(db,uid,requestId){
  // Prepare within the gift's existing D1 batch (same atomic transaction).
  return db.prepare(
    'INSERT OR IGNORE INTO sharika_rocket_contributions '+
    '(transaction_id,room_id,campaign_id,total_coins,created_at_ms) '+
    'SELECT t.id,t.room_id,s.campaign_id,t.total_coins,? '+
    'FROM sharika_gift_transactions t CROSS JOIN sharika_rocket_settings s '+
    'WHERE t.sender_uid=? AND t.request_id=? AND s.id=1 AND s.enabled=1'
  ).bind(Date.now(),uid,requestId);
}

function publicLaunch(row){
  return {launch_id:Number(row.id),room_id:row.room_id,
    room_name:String(row.room_name||'Voice Room').slice(0,80),
    level:Number(row.level),reward_pool_coins:Number(row.reward_pool_coins),
    starts_at_ms:Number(row.starts_at_ms),closes_at_ms:Number(row.closes_at_ms),
    ends_at_ms:Number(row.ends_at_ms)};
}

async function config(db){
  return db.prepare('SELECT * FROM sharika_rocket_settings WHERE id=1').first();
}
async function activeUser(db,uid){
  return db.prepare("SELECT auth_uid,public_no,coins FROM sharika_users WHERE auth_uid=? AND status='active'")
    .bind(uid).first();
}

// Called only after launch ends. INSERT OR IGNORE plus the award trigger means
// no repeated payout, including with concurrent readers / retried requests.
export async function settleExpiredRocketLaunches(db,now=Date.now(),limit=2){
  const due=ROWS(await db.prepare(
    'SELECT id,reward_pool_coins,ends_at_ms FROM sharika_rocket_launches '+
    'WHERE settled_at_ms IS NULL AND ends_at_ms<=? ORDER BY ends_at_ms LIMIT ?'
  ).bind(now,Math.max(1,Math.min(5,limit))).all());
  const completed=[];
  for(const launch of due){
    const launchId=Number(launch.id),pool=Number(launch.reward_pool_coins);
    const recipients=await db.prepare(
      'SELECT COUNT(*) AS n FROM sharika_rocket_claims c '+
      'JOIN sharika_users u ON u.auth_uid=c.auth_uid '+
      "WHERE c.launch_id=? AND u.status='active' AND u.coins<=?"
    ).bind(launchId,LIMIT-pool).first();
    const count=Number(recipients?.n||0);
    const statements=[];
    if(count>0&&pool>0){
      const base=Math.floor(pool/count),extra=pool%count;
      // A reward pool is split across every verified claimant. First extra
      // recipients receive one more virtual coin, so total never exceeds pool.
      if(base>0){
        statements.push(db.prepare(
          'INSERT OR IGNORE INTO sharika_rocket_awards'+
          '(launch_id,auth_uid,coins,awarded_at_ms) '+
          'SELECT ?,eligible.auth_uid,?+CASE WHEN eligible.ord<=? THEN 1 ELSE 0 END,? '+
          'FROM (SELECT c.auth_uid,ROW_NUMBER() OVER '+
          '(ORDER BY c.claimed_at_ms,c.auth_uid) AS ord '+
          'FROM sharika_rocket_claims c JOIN sharika_users u ON u.auth_uid=c.auth_uid '+
          "WHERE c.launch_id=? AND u.status='active' AND u.coins<=?) eligible "+
          'WHERE EXISTS (SELECT 1 FROM sharika_rocket_launches l '+
          'WHERE l.id=? AND l.settled_at_ms IS NULL AND l.ends_at_ms<=?)'
        ).bind(launchId,base,extra,now,launchId,LIMIT-pool,launchId,now));
      }else if(extra>0){
        statements.push(db.prepare(
          'INSERT OR IGNORE INTO sharika_rocket_awards'+
          '(launch_id,auth_uid,coins,awarded_at_ms) '+
          'SELECT ?,eligible.auth_uid,1,? FROM '+
          '(SELECT c.auth_uid,ROW_NUMBER() OVER '+
          '(ORDER BY c.claimed_at_ms,c.auth_uid) AS ord '+
          'FROM sharika_rocket_claims c JOIN sharika_users u ON u.auth_uid=c.auth_uid '+
          "WHERE c.launch_id=? AND u.status='active' AND u.coins<=?) eligible "+
          'WHERE eligible.ord<=? AND EXISTS (SELECT 1 FROM sharika_rocket_launches l '+
          'WHERE l.id=? AND l.settled_at_ms IS NULL AND l.ends_at_ms<=?)'
        ).bind(launchId,now,launchId,LIMIT-pool,extra,launchId,now));
      }
    }
    statements.push(db.prepare(
      'UPDATE sharika_rocket_launches SET settled_at_ms=? '+
      'WHERE id=? AND settled_at_ms IS NULL AND ends_at_ms<=?'
    ).bind(now,launchId,now));
    await db.batch(statements);
    completed.push(launchId);
  }
  return completed;
}

export async function handleRocketApp({request,env,uid,path,cors,reply,fail}){
  if(!path.startsWith('/api/v1/rocket/'))return null;
  if(!ready(env))return fail('rocket_staging_disabled',403,cors);
  const db=env.DB;
  if(!await activeUser(db,uid))return fail('profile_unavailable',403,cors);
  const settings=await config(db);
  if(!settings||!Number(settings.enabled))return fail('rocket_event_unpublished',403,cors);
  const now=Date.now();
  if(request.method==='GET')await settleExpiredRocketLaunches(db,now,2);
  if(path==='/api/v1/rocket/announcements'&&request.method==='GET'){
    const events=ROWS(await db.prepare(
      'SELECT l.id,l.room_id,l.level,l.reward_pool_coins,l.starts_at_ms,'+
      'l.closes_at_ms,l.ends_at_ms,r.name AS room_name '+
      'FROM sharika_rocket_launches l JOIN sharika_rooms r ON r.id=l.room_id '+
      'WHERE l.starts_at_ms<=? AND l.ends_at_ms>? '+
      'ORDER BY l.starts_at_ms DESC,l.id DESC LIMIT 30'
    ).bind(now,now).all()).map(publicLaunch);
    return reply({events,server_time_ms:now,virtual_coins_only:true},200,cors);
  }
  const room=/^\/api\/v1\/rocket\/rooms\/([0-9]{8})$/.exec(path);
  if(room&&request.method==='GET'){
    const roomId=room[1];
    const isMember=await db.prepare('SELECT 1 AS ok FROM sharika_room_members '+
      'WHERE room_id=? AND user_id=?').bind(roomId,uid).first();
    if(!isMember)return fail('join_room_first',403,cors);
    const progress=await db.prepare(
      'SELECT total_coins FROM sharika_rocket_room_progress '+
      'WHERE room_id=? AND campaign_id=?'
    ).bind(roomId,settings.campaign_id).first();
    const launches=ROWS(await db.prepare(
      'SELECT l.id,l.room_id,l.level,l.reward_pool_coins,l.starts_at_ms,'+
      'l.closes_at_ms,l.ends_at_ms,r.name AS room_name,'+
      '(SELECT 1 FROM sharika_rocket_claims c WHERE c.launch_id=l.id AND c.auth_uid=?) AS claimed,'+
      '(SELECT a.coins FROM sharika_rocket_awards a WHERE a.launch_id=l.id AND a.auth_uid=?) AS awarded '+
      'FROM sharika_rocket_launches l JOIN sharika_rooms r ON r.id=l.room_id '+
      'WHERE l.room_id=? AND l.campaign_id=? ORDER BY l.level ASC LIMIT 5'
    ).bind(uid,uid,roomId,settings.campaign_id).all());
    return reply({room_id:roomId,total_gift_coins:Number(progress?.total_coins)||0,
      targets:[1,2,3,4,5].map(i=>Number(settings['target_'+i])),
      levels:launches.map(l=>({...publicLaunch(l),claimed:!!l.claimed,awarded_coins:Number(l.awarded)||0})),
      server_time_ms:now,virtual_coins_only:true},200,cors);
  }
  const claim=/^\/api\/v1\/rocket\/launches\/([1-9][0-9]{0,12})\/claim$/.exec(path);
  if(claim&&request.method==='POST'){
    const id=Number(claim[1]);
    const launch=await db.prepare(
      'SELECT id,room_id,starts_at_ms,closes_at_ms,ends_at_ms FROM sharika_rocket_launches WHERE id=?'
    ).bind(id).first();
    if(!launch)return fail('rocket_launch_not_found',404,cors);
    const me=await db.prepare('SELECT 1 AS ok FROM sharika_room_members WHERE room_id=? AND user_id=?')
      .bind(launch.room_id,uid).first();
    if(!me)return fail('join_room_first',403,cors);
    const old=await db.prepare('SELECT claimed_at_ms FROM sharika_rocket_claims WHERE launch_id=? AND auth_uid=?')
      .bind(id,uid).first();
    if(old)return reply({claimed:true,duplicate:true,launch_id:id},200,cors);
    if(now<Number(launch.starts_at_ms)||now>=Number(launch.closes_at_ms))
      return fail('rocket_claim_closed',409,cors);
    await db.prepare(
      'INSERT OR IGNORE INTO sharika_rocket_claims(launch_id,auth_uid,claimed_at_ms) '+
      'SELECT ?,?,? WHERE EXISTS (SELECT 1 FROM sharika_rocket_launches l '+
      'WHERE l.id=? AND l.starts_at_ms<=? AND l.closes_at_ms>?) '+
      'AND (SELECT COUNT(*) FROM sharika_rocket_claims WHERE launch_id=?)<200'
    ).bind(id,uid,now,id,now,now,id).run();
    const present=await db.prepare('SELECT 1 AS ok FROM sharika_rocket_claims WHERE launch_id=? AND auth_uid=?')
      .bind(id,uid).first();
    if(!present)return fail('rocket_claim_full_or_closed',409,cors);
    // Enough joined claimants may end the holding phase early, but never
    // before a 12-second invitation period or without a 3-second countdown.
    await db.prepare(
      'UPDATE sharika_rocket_launches SET '+
      'ends_at_ms=MIN(closes_at_ms,MAX(starts_at_ms+12000,?+3000))+3000,'+
      'closes_at_ms=MIN(closes_at_ms,MAX(starts_at_ms+12000,?+3000)) '+
      'WHERE id=? AND settled_at_ms IS NULL '+
      'AND (SELECT COUNT(*) FROM sharika_rocket_claims WHERE launch_id=?) >= '+
      '(SELECT min_claims FROM sharika_rocket_settings WHERE id=1)'
    ).bind(now,now,id,id).run();
    return reply({claimed:true,duplicate:false,launch_id:id,virtual_coins_only:true},201,cors);
  }
  return fail('rocket_route_not_found',404,cors);
}

export async function handleRocketAdmin({request,env,uid,cors,reply,fail,operation}){
  if(!['rocket','rocket/campaign'].includes(operation))return null;
  // Super Admin can configure a dormant Rocket campaign before enabling the
  // separate Worker feature flag. Never allow production settings mutation.
  if(env.SHARIKA_ENV!=='staging'||env.SHARIKA_COINS_CASH_REDEEMABLE!=='false')
    return fail('rocket_staging_only',403,cors);
  const db=env.DB;
  const role=await db.prepare(
    "SELECT role FROM sharika_admin_roles WHERE auth_uid=? AND role='super'"
  ).bind(uid).first();
  if(!role)return fail('admin_permission_denied',403,cors);
  const settings=await config(db);
  if(!settings)return fail('rocket_migration_required',503,cors);
  if(request.method==='GET'&&operation==='rocket')
    return reply({settings,staging_only:true,virtual_coins_only:true},200,cors);
  if(request.method==='POST'&&operation==='rocket/campaign'){
    await settleExpiredRocketLaunches(db,Date.now(),5);
    const open=await db.prepare(
      'SELECT 1 AS ok FROM sharika_rocket_launches WHERE settled_at_ms IS NULL LIMIT 1'
    ).first();
    if(open)return fail('settle_existing_launches_first',409,cors);
    await db.batch([
      db.prepare("UPDATE sharika_rocket_settings SET campaign_id=campaign_id+1,enabled=0,"+
        "updated_at=datetime('now') WHERE id=1"),
      db.prepare("INSERT INTO sharika_admin_audit(actor_id,action,details_json) VALUES(?,'rocket_new_campaign',?)")
        .bind(uid,JSON.stringify({previous_campaign:settings.campaign_id}))
    ]);
    return reply({campaign_id:Number(settings.campaign_id)+1,enabled:false},200,cors);
  }
  if(request.method!=='PATCH'||operation!=='rocket')
    return fail('rocket_method_not_allowed',405,cors);
  let body;
  try{
    const raw=await request.text();
    if(raw.length>4096)throw Error('too_large');
    body=JSON.parse(raw||'{}');
  }catch(_){return fail('invalid_rocket_settings',400,cors);}
  if(!body||typeof body!=='object'||Array.isArray(body))return fail('invalid_rocket_settings',400,cors);
  const fields={};
  if(body.enabled!==undefined){
    if(typeof body.enabled!=='boolean')return fail('invalid_rocket_enabled',400,cors);
    fields.enabled=body.enabled?1:0;
  }
  if(body.targets!==undefined){
    const t=body.targets;
    if(!Array.isArray(t)||t.length!==5||t.some((v,i)=>
      !Number.isSafeInteger(v)||v<100000||v>100000000000||
      (i>0&&v<=t[i-1])))return fail('invalid_rocket_targets',400,cors);
    for(let i=0;i<5;i++)fields['target_'+(i+1)]=t[i];
  }
  if(body.rewards!==undefined){
    const a=body.rewards;
    if(!Array.isArray(a)||a.length!==5||a.some(n=>
      !Number.isSafeInteger(n)||n<0||n>1000000))
      return fail('invalid_rocket_rewards',400,cors);
    for(let i=0;i<5;i++)fields['reward_'+(i+1)]=a[i];
  }
  if(body.hold_seconds!==undefined){
    if(!Number.isSafeInteger(body.hold_seconds)||body.hold_seconds<10||
      body.hold_seconds>90)return fail('invalid_rocket_hold',400,cors);
    fields.hold_seconds=body.hold_seconds;
  }
  if(body.min_claims!==undefined){
    if(!Number.isSafeInteger(body.min_claims)||body.min_claims<2||
      body.min_claims>100)return fail('invalid_rocket_min_claims',400,cors);
    fields.min_claims=body.min_claims;
  }
  const keys=Object.keys(fields);
  if(!keys.length)return fail('no_rocket_changes',400,cors);
  if(keys.some(k=>k!=='enabled')){
    const started=await db.prepare(
      'SELECT 1 AS ok FROM sharika_rocket_room_progress WHERE campaign_id=? LIMIT 1'
    ).bind(settings.campaign_id).first();
    if(started)return fail('rocket_campaign_already_started',409,cors);
  }
  await db.batch([
    db.prepare('UPDATE sharika_rocket_settings SET '+
      keys.map(k=>k+'=?').join(',')+",updated_at=datetime('now') WHERE id=1")
      .bind(...keys.map(k=>fields[k])),
    db.prepare('INSERT INTO sharika_admin_audit(actor_id,action,details_json) VALUES(?,?,?)')
      .bind(uid,'rocket_settings_updated',JSON.stringify(fields))
  ]);
  return reply({updated:true,settings:await config(db)},200,cors);
}
