
const clubTierNames=['bronze','silver','gold','diamond'];
const monthKey=now=>now.toISOString().slice(0,7);
const tierFromExp=exp=>exp>=1000000000?4:exp>=100000000?3:exp>=20000000?2:1;
const monthlyEnd=now=>Date.UTC(now.getUTCFullYear(),now.getUTCMonth()+1,1);

/**
 * Server-authoritative, non-cash Club membership cosmetics. A pending
 * application is not a membership. The current Club's EXP determines tier.
 * Grants expire at the next UTC calendar-month boundary and are replaced
 * only while the user is still an active Club member.
 */
export async function grantClubMonthlyRewards(db,uid,now=new Date()){
  const member=await db.prepare(
    "SELECT c.id AS club,c.exp FROM sharika_club_members m "+
    "JOIN sharika_clubs c ON c.id=m.club WHERE m.uid=? AND c.status='active'"
  ).bind(uid).first();
  if(!member)return null;
  const level=tierFromExp(Number(member.exp||0));
  const name=clubTierNames[level-1];
  const month=monthKey(now),expires_at_ms=monthlyEnd(now);
  const medal='medal_style:club-'+name,frame='frame_style:club-'+name;
  const current=await db.prepare(
    "SELECT level,club FROM sharika_club_monthly_rewards WHERE uid=? AND month_key=?"
  ).bind(uid,month).first();
  const inventory=await db.prepare(
    "SELECT COUNT(*) AS n FROM sharika_cosmetic_inventory "+
    "WHERE auth_uid=? AND item_id IN (?,?) AND expires_at_ms>=?"
  ).bind(uid,medal,frame,expires_at_ms).first();
  const result={club:member.club,level,tier:name,month,expires_at_ms,
    medal_id:medal,frame_id:frame};
  if(current && Number(current.club)===Number(member.club) &&
     Number(current.level)===level && Number(inventory?.n)===2)return result;

  const prep=(sql,...values)=>db.prepare(sql).bind(...values);
  // Remove previous Club-only assets; other VIP/SVIP/shop items are untouched.
  const writes=[
    // Keep an already-equipped Club ornament across a monthly renewal when
    // its tier has not changed; never override an unrelated chosen cosmetic.
    prep("DELETE FROM sharika_cosmetic_equipped WHERE auth_uid=? AND "+
      "((item_id LIKE 'medal_style:club-%' AND item_id<>?) OR "+
      "(item_id LIKE 'frame_style:club-%' AND item_id<>?))",uid,medal,frame),
    prep("DELETE FROM sharika_cosmetic_inventory WHERE auth_uid=? AND source='admin_grant' AND "+
      "(item_id LIKE 'medal_style:club-%' OR item_id LIKE 'frame_style:club-%')",uid)
  ];
  for(const id of [medal,frame])writes.push(prep(
    "INSERT INTO sharika_cosmetic_inventory(auth_uid,item_id,source,request_id,expires_at_ms) "+
    "SELECT ?,id,'admin_grant',?,? FROM sharika_cosmetics_catalog WHERE id=? "+
    "ON CONFLICT(auth_uid,item_id) DO UPDATE SET "+
    "expires_at_ms=excluded.expires_at_ms,request_id=excluded.request_id",
    uid,'club-monthly:'+member.club+':'+month+':'+id,expires_at_ms,id
  ));
  writes.push(prep(
    "INSERT INTO sharika_club_monthly_rewards(uid,club,month_key,level,expires_at_ms) "+
    "VALUES(?,?,?,?,?) ON CONFLICT(uid,month_key) DO UPDATE SET "+
    "club=excluded.club,level=excluded.level,expires_at_ms=excluded.expires_at_ms",
    uid,member.club,month,level,expires_at_ms
  ));
  await db.batch(writes);
  return result;
}

// The Worker already has a five-minute cron. Process bounded batches so
// membership renewals continue even for users not opening the Club page.
export async function settleClubMonthlyRewards(db,now=new Date(),limit=60){
  const month=monthKey(now),expires=monthlyEnd(now);
  const rows=await db.prepare(
    "SELECT m.uid FROM sharika_club_members m "+
    "JOIN sharika_clubs c ON c.id=m.club "+
    "LEFT JOIN sharika_club_monthly_rewards r ON r.uid=m.uid AND r.month_key=? "+
    "WHERE c.status='active' AND (r.uid IS NULL OR r.club<>c.id OR "+
    "r.level<>CASE WHEN c.exp>=1000000000 THEN 4 WHEN c.exp>=100000000 THEN 3 "+
    "WHEN c.exp>=20000000 THEN 2 ELSE 1 END OR r.expires_at_ms<?) "+
    "LIMIT ?"
  ).bind(month,expires,limit).all();
  for(const row of rows.results||[])await grantClubMonthlyRewards(db,row.uid,now);
  return (rows.results||[]).length;
}

export async function handleClub({request,env,uid,path,cors,reply,fail}){
  const db=env.DB;
  const stmt=(sql,...args)=>db.prepare(sql).bind(...args);
  const one=(sql,...args)=>stmt(sql,...args).first();
  const all=async(sql,...args)=>(await stmt(sql,...args).all()).results;
  const action=path.slice('/api/v1/clubs/'.length);
  const ok=data=>reply(data,200,cors);
  const error=(reason,status=409)=>fail(reason,status,cors);
  // Accept only bounded binary image data. Disallow SVG, remote URLs and scripts.
  const avatarLimit=180000;
  const validAvatar=v=>typeof v==='string' && v.length<=avatarLimit &&
    (/^data:image\/webp;base64,UklGR[A-Za-z0-9+/]+=*$/.test(v) ||
     /^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+=*$/.test(v) ||
     /^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]+=*$/.test(v));
  if(action==='sbf' && request.method==='GET'){
    const requested=new URL(request.url).searchParams.get('user');
    const publicNo=Number(requested);
    if(!Number.isSafeInteger(publicNo)||publicNo<=0)return error('invalid_user',400);
    const user=await one("SELECT u.public_no,coalesce(g.level,0) AS sbf_level "+
      "FROM sharika_users u LEFT JOIN sharika_sbf_grants g ON g.auth_uid=u.auth_uid "+
      "AND g.expires_at_ms>unixepoch('now')*1000 "+
      "WHERE u.public_no=? AND u.status='active'",publicNo);
    return user?ok(user):error('user_not_found',404);
  }
  if(action==='home' && request.method==='GET'){
    const mine=await one('SELECT c.id,c.name,c.medal,c.exp,c.announcement,c.avatar,m.role FROM sharika_club_members m JOIN sharika_clubs c ON c.id=m.club WHERE m.uid=? AND c.status=\'active\'',uid);
    const monthly_reward=mine?await grantClubMonthlyRewards(db,uid):null;
    const clubs=await all("SELECT c.id,c.name,c.exp,count(m.uid) AS members FROM sharika_clubs c LEFT JOIN sharika_club_members m ON m.club=c.id WHERE c.status='active' GROUP BY c.id ORDER BY c.exp DESC,c.id LIMIT 100");
    const invites=await all("SELECT c.id,c.name FROM sharika_club_requests r JOIN sharika_clubs c ON c.id=r.club WHERE r.uid=? AND kind='invite' AND c.status='active'",uid);
    const my_applications=await all("SELECT r.club FROM sharika_club_requests r JOIN sharika_clubs c ON c.id=r.club "+
      "WHERE r.uid=? AND r.kind='apply' AND c.status='active'",uid);
    const members=mine?await all(
      "SELECT u.public_no,u.name,u.pic,u.country,u.wealth_level,u.charm_level,m.role,"+
      "coalesce(g.level,0) AS sbf_level "+
      "FROM sharika_club_members m JOIN sharika_users u ON u.auth_uid=m.uid "+
      "LEFT JOIN sharika_sbf_grants g ON g.auth_uid=u.auth_uid "+
      "AND g.expires_at_ms>unixepoch('now')*1000 "+
      "WHERE m.club=? ORDER BY CASE m.role WHEN 'Owner' THEN 0 WHEN 'Admin' THEN 1 ELSE 2 END,u.name",mine.id):[];
    const pending=mine && mine.role!=='Member'?await all("SELECT u.name,u.public_no FROM sharika_club_requests r JOIN sharika_users u ON u.auth_uid=r.uid WHERE club=? AND kind='apply'",mine.id):[];
    const transfer=mine?await one('SELECT u.public_no,u.auth_uid=? AS to_me FROM sharika_club_transfers t JOIN sharika_users u ON t.target=u.auth_uid WHERE t.club=?',uid,mine.id):null;
    const progress=mine?await one("SELECT coalesce(sum(fifths),0)/5.0 AS club_score,coalesce(sum(CASE WHEN uid=? AND term=(SELECT id FROM sharika_club_terms WHERE uid=? AND end_at IS NULL) THEN fifths ELSE 0 END),0)/5.0 AS my_score FROM sharika_club_gifts WHERE club=? AND sent>=date('now','-6 days','weekday 1')",uid,uid,mine.id):null;
    const close_at=await one("SELECT strftime('%Y-%m-%dT00:00:00Z','now','-6 days','weekday 1','+7 days') AS utc");
    const ranking=mine?await all("SELECT u.name,u.public_no,u.pic,u.country,sum(g.fifths)/5.0 AS score FROM sharika_club_gifts g JOIN sharika_club_terms t ON g.term=t.id JOIN sharika_users u ON u.auth_uid=g.uid WHERE g.club=? AND t.end_at IS NULL AND g.sent>=date('now','-6 days','weekday 1') GROUP BY g.uid ORDER BY score DESC,max(g.event_id) LIMIT 20",mine.id):[];
    const daily=mine?await all("SELECT u.name,u.public_no,u.pic,u.country,sum(g.fifths)/5.0 AS score FROM sharika_club_gifts g JOIN sharika_users u ON u.auth_uid=g.uid WHERE g.club=? AND g.sent>=date('now','start of day') GROUP BY g.uid ORDER BY score DESC,max(g.event_id),g.uid LIMIT 100",mine.id):[];
    const monthly=mine?await all("SELECT u.name,u.public_no,u.pic,u.country,sum(g.fifths)/5.0 AS score FROM sharika_club_gifts g JOIN sharika_users u ON u.auth_uid=g.uid WHERE g.club=? AND g.sent>=date('now','start of month') GROUP BY g.uid ORDER BY score DESC,max(g.event_id),g.uid LIMIT 100",mine.id):[];
    const awards=mine?await all("SELECT u.name,u.public_no,u.pic,u.country,a.place,a.coins FROM sharika_club_awards a JOIN sharika_users u ON u.auth_uid=a.uid WHERE a.club=? AND a.week=date('now','-6 days','weekday 1','-7 days') ORDER BY a.place",mine.id):[];
    // Club-vs-Club standings use actual period gift coins (1 gift coin = 1 Club EXP).
    // This is deliberately separate from the member leaderboard above.
    const clubPeriods={daily:"date('now','start of day')",
      weekly:"date('now','-6 days','weekday 1')",monthly:"date('now','start of month')"};
    const club_rankings={};
    const podiumPhotos=new Map();
    for(const [period,since] of Object.entries(clubPeriods)){
      club_rankings[period]=await all(
        "SELECT c.id,c.name,c.medal,c.exp,owner.name AS owner_name,owner.pic AS owner_pic,"+
        "owner.public_no AS owner_no,coalesce(sbf.level,0) AS owner_sbf_level,"+
        "coalesce(m.members,0) AS members,coalesce(g.score,0) AS score "+
        "FROM sharika_clubs c "+
        "LEFT JOIN sharika_users owner ON owner.auth_uid=c.owner "+
        "LEFT JOIN sharika_sbf_grants sbf ON sbf.auth_uid=owner.auth_uid "+
        "AND sbf.expires_at_ms>unixepoch('now')*1000 "+
        "LEFT JOIN (SELECT club,count(*) AS members FROM sharika_club_members GROUP BY club) m ON m.club=c.id "+
        "LEFT JOIN (SELECT club,sum(coins) AS score FROM sharika_club_gifts "+
        "WHERE sent>="+since+" GROUP BY club) g ON g.club=c.id "+
        "WHERE c.status='active' ORDER BY score DESC,c.exp DESC,c.id ASC LIMIT 100");
      // Images are large data URIs. Fetch them only for podium positions;
      // do not return 100 avatars in each of the three period lists.
      for(const club of club_rankings[period].slice(0,3)){
        if(!podiumPhotos.has(club.id)){
          const row=await one("SELECT avatar FROM sharika_clubs WHERE id=?",club.id);
          podiumPhotos.set(club.id,row?.avatar||'');
        }
        club.avatar=podiumPhotos.get(club.id);
      }
    }
    return ok({mine,clubs,invites,my_applications,members,pending,transfer,ranking,
      rankings:{daily,weekly:ranking,monthly},club_rankings,
      awards,progress,monthly_reward,week_end:close_at.utc});
  }
  if(request.method!=='POST')return error('method_not_allowed',405);
  let body;try{body=await request.json();}catch{return error('invalid_input',400);}
  if(!body||typeof body!=='object')return error('invalid_input',400);
  const clean=(v,max)=>typeof v==='string' && [...v.trim()].length<=max?v.trim():'';
  try{
    if(action==='create'){
      const name=clean(body.name,8),medal=clean(body.medal,8),note=clean(body.announcement,50);
      if(!name||!medal||!/^[-\w]{12,80}$/.test(String(body.key))||(!note&&body.announcement?.trim?.()))return error('invalid_input',400);
      if(await one('SELECT id FROM sharika_clubs WHERE creator=? AND creation_key=?',uid,body.key))return ok({created:true});
      const avatar=body.avatar||'';
      if(avatar && !validAvatar(avatar))return error('invalid_avatar',400);
      await stmt('INSERT INTO sharika_clubs(name,medal,announcement,owner,creator,creation_key,avatar) VALUES(?,?,?,?,?,?,?)',name,medal,note,uid,uid,body.key,avatar).run();
      return ok({created:true});
    }
    // SBF is admin-assigned, distinct from the ZIP's VIP artwork.
    // Never accept a user-supplied badge tier without server-side super-admin authorization.
    if(action==='sbf/grant'||action==='sbf/revoke'){
      const admin=await one("SELECT role FROM sharika_admin_roles WHERE auth_uid=?",uid);
      if(!admin||admin.role!=='super')return error('admin_required',403);
      const publicNo=Number(body.user);
      if(!Number.isSafeInteger(publicNo)||publicNo<=0)return error('invalid_user',400);
      const target=await one("SELECT auth_uid FROM sharika_users WHERE public_no=? AND status='active'",publicNo);
      if(!target)return error('user_not_found',404);
      const grant=action==='sbf/grant';
      let level=0,days=0,expires=0;
      if(grant){
        level=Number(body.level);
        days=body.days==null?30:Number(body.days);
        if(!Number.isInteger(level)||level<1||level>8 ||
          !Number.isInteger(days)||days<1||days>30)return error('invalid_sbf_grant',400);
        expires=Date.now()+days*86400000;
      }
      const actions=grant?[
        stmt("INSERT INTO sharika_sbf_grants(auth_uid,level,expires_at_ms,granted_by) "+
          "VALUES(?,?,?,?) ON CONFLICT(auth_uid) DO UPDATE SET "+
          "level=excluded.level,expires_at_ms=excluded.expires_at_ms,"+
          "granted_by=excluded.granted_by,granted_at_ms=unixepoch('now')*1000",
          target.auth_uid,level,expires,uid)
      ]:[stmt("DELETE FROM sharika_sbf_grants WHERE auth_uid=?",target.auth_uid)];
      const audit={user:publicNo,action:grant?'grant':'revoke',level,days};
      actions.push(stmt("INSERT INTO sharika_admin_audit(actor_id,action,details_json) VALUES(?,?,?)",
        uid,'club_sbf_'+audit.action,JSON.stringify(audit)));
      await db.batch(actions);
      return ok({updated:true,user:publicNo,sbf_level:level});
    }
    const id=Number(body.club);if(!Number.isSafeInteger(id)||id<=0)return error('invalid_club',400);
    // Avatar changes require the active Club owner; source is validated binary image data.
    if(action==='avatar'){
      const avatar=body.avatar;
      if(!validAvatar(avatar))
        return error('invalid_avatar',400);
      const result=await stmt("UPDATE sharika_clubs SET avatar=? WHERE id=? AND owner=? AND status='active'",
        avatar,id,uid).run();
      return result.meta.changes===1?ok({updated:true}):error('owner_required',403);
    }
    if(action==='dissolve'){
      // Require both the matching Club name and numeric ID, not just a button tap.
      const club=await one("SELECT name,owner,status FROM sharika_clubs WHERE id=?",id);
      if(!club)return error('club_unavailable',404);
      if(club.owner!==uid)return error('owner_required',403);
      if(typeof body.confirm_name!=='string' || body.confirm_name!==club.name ||
        Number(body.confirm_id)!==id)return error('confirmation_required',400);
      // Mobile WebViews may lose the response after the transaction commits.
      // Let the same verified owner safely retry without ever replaying
      // member cleanup, altering wallets, or deleting historical ledgers.
      if(club.status==='dissolved')return ok({dissolved:true,already_dissolved:true});
      if(club.status!=='active')return error('club_unavailable',404);
      // D1 batch executes in a single SQLite transaction. Historical gifts,
      // coin ledgers, settled awards, leaders and terms remain intact.
      const operations=[
        stmt("UPDATE sharika_clubs SET status='dissolved',dissolved_at=CURRENT_TIMESTAMP WHERE id=? AND owner=? AND status='active'",id,uid),
        stmt("DELETE FROM sharika_club_transfers WHERE club=?",id),
        stmt("DELETE FROM sharika_club_requests WHERE club=?",id),
        stmt("DELETE FROM sharika_club_members WHERE club=?",id)
      ];
      const results=await db.batch(operations);
      if(results && results[0] && results[0].meta && results[0].meta.changes!==1)
        return error('club_action_unavailable');
      return ok({dissolved:true});
    }
    const officer="EXISTS(SELECT 1 FROM sharika_club_members m JOIN sharika_clubs c ON c.id=m.club WHERE m.uid=? AND m.club=? AND m.role IN ('Owner','Admin') AND c.status='active')";
    if(action==='apply'||action==='accept'){
      const active=await one("SELECT id FROM sharika_clubs WHERE id=? AND status='active'",id);
      if(!active)return error('club_unavailable',404);
      const current=await one("SELECT c.id,c.name,m.role FROM sharika_club_members m "+
        "JOIN sharika_clubs c ON c.id=m.club WHERE m.uid=? AND c.status='active'",uid);
      if(current)return error('already_in_club',409);
      if(action==='apply'){
        const pending=await one("SELECT 1 AS pending FROM sharika_club_requests "+
          "WHERE club=? AND uid=? AND kind='apply'",id,uid);
        if(pending)return ok({pending:true,club:id});
      }
    }
    let q;
    if(action==='apply'){
      // A join is a pending approval request. Verify its actual persistence,
      // rather than relying on D1 affected-row metadata or duplicate retries.
      await stmt("INSERT OR IGNORE INTO sharika_club_requests(club,uid,kind) VALUES(?,?,'apply')",id,uid).run();
      const saved=await one("SELECT 1 AS pending FROM sharika_club_requests WHERE club=? AND uid=? AND kind='apply'",id,uid);
      return saved ? ok({pending:true,club:id}) : error('application_not_saved',500);
    }
    if(action==='accept')q=stmt("INSERT INTO sharika_club_members(uid,club,role) SELECT uid,club,'Member' FROM sharika_club_requests WHERE kind='invite' AND uid=? AND club=? AND EXISTS(SELECT 1 FROM sharika_clubs WHERE id=? AND status='active')",uid,id,id);
    if(action==='decline')q=stmt("DELETE FROM sharika_club_requests WHERE kind='invite' AND uid=? AND club=?",uid,id);
    if(action==='leave')q=stmt("DELETE FROM sharika_club_members WHERE uid=? AND club=? AND role<>'Owner'",uid,id);
    if(['invite','approve','reject','promote','demote','remove'].includes(action)){
      const target=await one("SELECT auth_uid FROM sharika_users WHERE public_no=? AND status='active'",Number(body.user));
      if(!target)return error('user_not_found',404);
      const other=target.auth_uid;
      if(action==='invite')q=stmt("INSERT INTO sharika_club_requests SELECT ?,?,'invite' WHERE "+officer+" AND NOT EXISTS(SELECT 1 FROM sharika_club_members WHERE uid=?) ON CONFLICT DO NOTHING",id,other,uid,id,other);
      if(action==='approve')q=stmt("INSERT INTO sharika_club_members(uid,club,role) SELECT uid,club,'Member' FROM sharika_club_requests WHERE kind='apply' AND uid=? AND club=? AND "+officer,other,id,uid,id);
      if(action==='reject')q=stmt("DELETE FROM sharika_club_requests WHERE kind='apply' AND uid=? AND club=? AND "+officer,other,id,uid,id);
      if(action==='remove')q=stmt("DELETE FROM sharika_club_members WHERE uid=? AND club=? AND role='Member' AND "+officer,other,id,uid,id);
      if(action==='promote'||action==='demote'){
        const promote=action==='promote';
        q=stmt("UPDATE sharika_club_members SET role=? WHERE uid=? AND club=? AND role=? AND EXISTS(SELECT 1 FROM sharika_clubs WHERE id=? AND owner=? AND (?=0 OR (SELECT COUNT(*) FROM sharika_club_members WHERE club=? AND role='Admin')<CASE WHEN exp>=1000000000 THEN 25 WHEN exp>=100000000 THEN 20 WHEN exp>=20000000 THEN 15 ELSE 10 END))",promote?'Admin':'Member',other,id,promote?'Member':'Admin',id,uid,Number(promote),id);
      }
    }
    if(action==='offer')q=stmt("INSERT INTO sharika_club_transfers SELECT c.id,m.uid FROM sharika_clubs c JOIN sharika_club_members m ON m.club=c.id JOIN sharika_users u ON u.auth_uid=m.uid WHERE c.owner=? AND c.id=? AND u.public_no=? AND m.uid<>c.owner ON CONFLICT(club) DO UPDATE SET target=excluded.target",uid,id,Number(body.user));
    if(action==='take')q=stmt("UPDATE sharika_clubs SET owner=? WHERE id=? AND status='active' AND EXISTS(SELECT 1 FROM sharika_club_transfers t JOIN sharika_club_members m ON m.club=t.club AND m.uid=t.target WHERE t.club=? AND t.target=?)",uid,id,id,uid);
    if(action==='announce'){
      if(typeof body.announcement!=='string'||[...body.announcement].length>50)return error('invalid_input',400);
      q=stmt('UPDATE sharika_clubs SET announcement=? WHERE id=? AND '+officer,body.announcement.trim(),id,uid,id);
    }
    if(!q)return error('unknown_action',404);
    const result=await q.run();
    return result.meta.changes?ok({updated:true}):error('club_action_unavailable');
  }catch(e){
    if(String(e).includes('insufficient_coins'))return error('insufficient_coins');
    if(/constraint|club_full/i.test(String(e)))return error('club_conflict');
    throw e;
  }
}

// Targets are in millions. Pool and leader amounts are in thousands of coins.
const rewards=[[96,6720,480],[180,12600,900],[360,28800,2160],[600,52800,4080],[900,79200,6120],[1320,116160,8976],[1800,158400,12240],[3000,264000,20400],[6000,528000,40800],[12000,1056000,81600]];
export function weeklyCoins(fifths){
  const tier=rewards.filter(([threshold])=>fifths>=threshold*5000000).pop();
  if(!tier)return [];
  const owner=tier[2]*1000,remaining=tier[1]*1000-owner*10;
  return [owner,owner*4,owner*3,owner*2,...[100,100,70,70,70,70,70,45,45,45,45,45,45,45,45,45,45].map(weight=>remaining*weight/1000)];
}
export async function settleClubWeeks(db){
  const groups=await db.prepare("SELECT g.club,date(g.sent,'-6 days','weekday 1') AS week,sum(g.fifths) AS total FROM sharika_club_gifts g WHERE g.sent<date('now','-6 days','weekday 1') AND NOT EXISTS(SELECT 1 FROM sharika_club_weeks w WHERE w.club=g.club AND w.week=date(g.sent,'-6 days','weekday 1')) GROUP BY g.club,week ORDER BY week,g.club LIMIT 12").all();
  for(const group of groups.results){
    const {club,week,total}=group,coins=weeklyCoins(total);
    const writes=[];
    if(coins.length){
      const ranked=await db.prepare("SELECT g.uid,sum(g.fifths) AS score FROM sharika_club_gifts g JOIN sharika_club_terms t ON g.term=t.id WHERE g.club=? AND g.sent>=? AND g.sent<date(?,'+7 days') AND (t.end_at IS NULL OR t.end_at>=date(?,'+7 days')) GROUP BY g.uid HAVING score>6000000 ORDER BY score DESC,max(g.event_id),g.uid LIMIT 20").bind(club,week,week,week).all();
      const leader=await db.prepare("SELECT uid FROM sharika_club_leaders WHERE club=? AND since<date(?,'+7 days') ORDER BY id DESC LIMIT 1").bind(club,week).first();
      const recipients=[leader,...ranked.results];
      recipients.forEach((person,place)=>{
        if(person)writes.push(db.prepare("INSERT INTO sharika_club_awards VALUES(?,?,?,?,?) ON CONFLICT(club,week,place) DO NOTHING").bind(club,week,place,person.uid,coins[place]));
      });
    }
    writes.push(db.prepare("INSERT INTO sharika_club_weeks VALUES(?,?,?) ON CONFLICT DO NOTHING").bind(club,week,total));
    await db.batch(writes);
  }
}
