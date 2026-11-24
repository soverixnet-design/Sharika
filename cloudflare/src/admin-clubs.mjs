/* Staging Club management: verified read, owner-safe avatar and audited Super Admin dissolve.
 * This is NOT the legacy Family/Agency system. Gifts, awards and coin ledgers stay intact.
 */
const clubImageLimit = 180000;
const validClubAvatar = value => typeof value === 'string' &&
  value.length <= clubImageLimit &&
  (/^data:image\/webp;base64,UklGR[A-Za-z0-9+/]+=*$/.test(value) ||
   /^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+=*$/.test(value) ||
   /^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]+=*$/.test(value));

export async function handleClubAdmin({request,env,uid,actor,operation,cors,reply,fail}) {
  const denial=(reason,status)=>fail(reason,status,cors);
  if(!['super','support'].includes(actor.role))return denial('admin_forbidden',403);
  const method=request.method;
  const tail=operation.slice('clubs'.length);
  const match=/^\/([1-9][0-9]{0,9})(?:\/(avatar|dissolve))?$/.exec(tail);
  if(operation!=='clubs'&&!match)return denial('unknown_admin_club_route',404);
  const db=env.DB;
  if(operation==='clubs' && method==='GET'){
    const q=(new URL(request.url).searchParams.get('q')||'').trim();
    if(q.length>50)return denial('invalid_search',400);
    const like='%'+q.replace(/[%_]/g,'')+'%';
    const rows=(await db.prepare(
      "SELECT c.id,c.name,c.exp,c.status,c.medal,c.dissolved_at, "+
      "u.public_no AS owner_public_id,u.name AS owner_name, "+
      "COUNT(m.uid) AS member_count,CASE WHEN LENGTH(c.avatar)>0 THEN 1 ELSE 0 END AS has_avatar "+
      "FROM sharika_clubs c JOIN sharika_users u ON u.auth_uid=c.owner "+
      "LEFT JOIN sharika_club_members m ON m.club=c.id "+
      "WHERE (?='' OR CAST(c.id AS TEXT)=? OR CAST(u.public_no AS TEXT)=? OR c.name LIKE ?) "+
      "GROUP BY c.id ORDER BY CASE c.status WHEN 'active' THEN 0 ELSE 1 END,c.id DESC LIMIT 100"
    ).bind(q,q,q,like).all()).results||[];
    return reply({clubs:rows,source:'verified_staging_d1',read_only:actor.role!=='super'},200,cors);
  }
  if(!match)return denial('method_not_allowed',405);
  const id=Number(match[1]),action=match[2];
  if(!Number.isSafeInteger(id)||id<=0)return denial('invalid_club',400);
  if(!action && method==='GET'){
    const club=await db.prepare(
      "SELECT c.id,c.name,c.exp,c.status,c.avatar,c.announcement,c.dissolved_at, "+
      "u.public_no AS owner_public_id,u.name AS owner_name "+
      "FROM sharika_clubs c JOIN sharika_users u ON u.auth_uid=c.owner WHERE c.id=?"
    ).bind(id).first();
    return club?reply({club},200,cors):denial('club_unavailable',404);
  }
  if(method!=='POST'||!action)return denial('method_not_allowed',405);
  if(actor.role!=='super')return denial('super_admin_required',403);
  // Bound the JSON body before parsing; uploads contain compressed image data.
  const raw=await request.text();
  if(raw.length>190000)return denial('body_too_large',413);
  let body;
  try{body=JSON.parse(raw);}catch{return denial('invalid_input',400);}
  if(!body||typeof body!=='object'||Array.isArray(body))return denial('invalid_input',400);
  const current=await db.prepare(
    "SELECT id,name,status FROM sharika_clubs WHERE id=?"
  ).bind(id).first();
  if(!current)return denial('club_unavailable',404);
  if(action==='avatar'){
    if(current.status!=='active')return denial('club_unavailable',409);
    if(!validClubAvatar(body.avatar))return denial('invalid_avatar',400);
    const transactions=[
      db.prepare("UPDATE sharika_clubs SET avatar=? WHERE id=? AND status='active'")
        .bind(body.avatar,id),
      db.prepare("INSERT INTO sharika_admin_audit(actor_id,action,details_json) VALUES(?,?,?)")
        .bind(uid,'club_avatar_update',JSON.stringify({club:id}))
    ];
    const results=await db.batch(transactions);
    if(results[0]?.meta?.changes!==1)return denial('club_action_unavailable',409);
    return reply({updated:true,club:id,audited:true},200,cors);
  }
  if(action==='dissolve'){
    if(Number(body.confirm_id)!==id || body.confirm_name!==current.name ||
       body.confirm!=='DISSOLVE')return denial('confirmation_required',400);
    if(current.status==='dissolved')return reply({dissolved:true,already_dissolved:true},200,cors);
    if(current.status!=='active')return denial('club_unavailable',409);
    // Deliberately leave sharika_club_gifts, terms, leaders, awards and wallet
    // ledger untouched. Removing membership closes existing open terms by trigger.
    const result=await db.batch([
      db.prepare("UPDATE sharika_clubs SET status='dissolved',dissolved_at=CURRENT_TIMESTAMP WHERE id=? AND status='active'").bind(id),
      db.prepare("DELETE FROM sharika_club_transfers WHERE club=?").bind(id),
      db.prepare("DELETE FROM sharika_club_requests WHERE club=?").bind(id),
      db.prepare("DELETE FROM sharika_club_members WHERE club=?").bind(id),
      db.prepare("INSERT INTO sharika_admin_audit(actor_id,action,details_json) VALUES(?,?,?)")
        .bind(uid,'club_dissolve',JSON.stringify({club:id,name:current.name}))
    ]);
    if(result[0]?.meta?.changes!==1)return denial('club_action_unavailable',409);
    return reply({dissolved:true,club:id,audited:true},200,cors);
  }
  return denial('unknown_admin_club_route',404);
}
