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
  if(actor.role!=='super')return denial('super_admin_required',403);
  const method=request.method,db=env.DB,query=new URL(request.url).searchParams;
  if(operation==='clubs/list' && method==='GET'){
    const status=query.get('status')||'active';
    const limit=Number(query.get('limit')??25),offset=Number(query.get('offset')??0);
    if(!['all','active','dissolved'].includes(status)||!Number.isSafeInteger(limit)||limit<1||
        limit>100||!Number.isSafeInteger(offset)||offset<0)return denial('invalid_page',400);
    const {results}=await db.prepare("SELECT c.id,c.name,c.status,u.public_no AS owner_id,"+
      "(SELECT COUNT(*) FROM sharika_club_members m WHERE m.club=c.id) AS member_count "+
      "FROM sharika_clubs c JOIN sharika_users u ON u.auth_uid=c.owner "+
      "WHERE (?='all' OR c.status=?) ORDER BY c.id DESC LIMIT ? OFFSET ?")
      .bind(status,status,limit,offset).all();
    return reply({clubs:results},200,cors);
  }
  if(operation==='clubs/inspect' && method==='GET'){
    const id=Number(query.get('id'));
    if(!Number.isSafeInteger(id)||id<1)return denial('invalid_club',400);
    const club=await db.prepare("SELECT c.id,c.name,c.status,c.exp,c.announcement,u.public_no AS owner_id "+
      "FROM sharika_clubs c JOIN sharika_users u ON u.auth_uid=c.owner WHERE c.id=?").bind(id).first();
    if(!club)return denial('club_unavailable',404);
    const {results:members}=await db.prepare("SELECT u.public_no,u.name,m.role FROM sharika_club_members m "+
      "JOIN sharika_users u ON u.auth_uid=m.uid WHERE m.club=? ORDER BY m.joined,u.public_no LIMIT 200").bind(id).all();
    return reply({club,members},200,cors);
  }
  const action=operation.slice('clubs/'.length);
  if(method!=='POST'||!['avatar','dissolve'].includes(action))return denial('method_not_allowed',405);
  // Bound the JSON body before parsing; uploads contain compressed image data.
  const raw=await request.text();
  if(raw.length>190000)return denial('body_too_large',413);
  let body;
  try{body=JSON.parse(raw);}catch{return denial('invalid_input',400);}
  if(!body||typeof body!=='object'||Array.isArray(body))return denial('invalid_input',400);
  const id=body.club_id,reason=typeof body.reason==='string'?body.reason.trim():'';
  if(!Number.isSafeInteger(id)||id<1||reason.length<8||reason.length>200)return denial('invalid_input',400);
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
      db.prepare("INSERT INTO sharika_admin_audit(actor_id,action,details_json) SELECT ?,?,? WHERE changes()=1")
        .bind(uid,'club_avatar_update',JSON.stringify({club:id,reason}))
    ];
    const results=await db.batch(transactions);
    if(results[0]?.meta?.changes!==1)return denial('club_action_unavailable',409);
    return reply({updated:true,club:id,audited:true},200,cors);
  }
  if(action==='dissolve'){
    if(body.confirm_id!==id || body.confirm_name!==current.name)return denial('confirmation_required',400);
    if(current.status==='dissolved')return reply({dissolved:true,already_dissolved:true},200,cors);
    if(current.status!=='active')return denial('club_unavailable',409);
    // Deliberately leave sharika_club_gifts, terms, leaders, awards and wallet
    // ledger untouched. Removing membership closes existing open terms by trigger.
    const result=await db.batch([
      db.prepare("UPDATE sharika_clubs SET status='dissolved',dissolved_at=CURRENT_TIMESTAMP WHERE id=? AND status='active'").bind(id),
      db.prepare("INSERT INTO sharika_admin_audit(actor_id,action,details_json) SELECT ?,?,? WHERE changes()=1")
        .bind(uid,'club_dissolve',JSON.stringify({club:id,name:current.name,reason})),
      db.prepare("DELETE FROM sharika_club_transfers WHERE club=?").bind(id),
      db.prepare("DELETE FROM sharika_club_requests WHERE club=?").bind(id),
      db.prepare("DELETE FROM sharika_club_members WHERE club=?").bind(id)
    ]);
    if(result[0]?.meta?.changes!==1)return denial('club_action_unavailable',409);
    return reply({dissolved:true,club:id,audited:true},200,cors);
  }
  return denial('unknown_admin_club_route',404);
}
