// Server-authoritative, no-spend, one-time NEW USER welcome claim.
// All timestamps are UTC milliseconds. The five cosmetic entitlements expire
// exactly seven days after first successful claim; appearance queries already
// exclude expired inventory. An unchanged account cannot reset that deadline.
const WEEK = 7 * 24 * 60 * 60 * 1000;
export const WELCOME_ITEMS = Object.freeze([
  'frame_style:new-user-welcome',
  'frame_style:new-user-amethyst',
  'entry_style:new-user-welcome',
  'medal_style:new-user-welcome',
  'name_tag_style:new-user-welcome'
]);

async function readWelcome(db, uid, now = Date.now()) {
  const [user, rollout, claim] = await Promise.all([
    db.prepare("SELECT created_at,status FROM sharika_users WHERE auth_uid=?").bind(uid).first(),
    db.prepare("SELECT started_at_ms,enabled FROM sharika_new_user_welcome_rollout WHERE id=1").first(),
    db.prepare("SELECT claimed_at_ms,expires_at_ms FROM sharika_new_user_welcome_claims WHERE auth_uid=?").bind(uid).first()
  ]);
  if (!user || user.status !== 'active') return {eligible:false,claimed:false,items:[]};
  const signedUp = Date.parse(user.created_at.endsWith('Z') ? user.created_at : user.created_at.replace(' ', 'T')+'Z');
  const claimed = !!claim;
  // Eligible for claim in the first 7 days after signup (only new accounts).
  const eligible = !!rollout?.enabled && Number.isFinite(signedUp) &&
    signedUp >= Number(rollout.started_at_ms) &&
    now >= signedUp && now < signedUp + WEEK && !claimed;
  const expiresAtMs = claim ? Number(claim.expires_at_ms) : null;
  return {
    eligible,
    claimed,
    active: claimed && expiresAtMs > now,
    expired: claimed && expiresAtMs <= now,
    claimed_at_ms: claim ? Number(claim.claimed_at_ms) : null,
    expires_at_ms: expiresAtMs,
    items: WELCOME_ITEMS.map(id=>({item_id:id,kind:id.split(':')[0],label:'NEW USER'}))
  };
}

export async function handleNewUserWelcome({request,db,uid,path,cors,reply,fail}) {
  if(path==='/api/v1/welcome' && request.method==='GET')
    return reply(await readWelcome(db,uid),200,cors);
  if(path!=='/api/v1/welcome/claim')return fail('welcome_route_not_found',404,cors);
  if(request.method!=='POST')return fail('method_not_allowed',405,cors);
  const now=Date.now(), state=await readWelcome(db,uid,now);
  if(state.claimed)return reply({...state,duplicate:true},200,cors);
  if(!state.eligible)return fail('welcome_not_eligible',403,cors);
  // D1 batch runs statements transactionally. INSERT OR IGNORE makes a
  // concurrent retry safe. The recorded timestamp never gets extended.
  const statements=[
    db.prepare("INSERT OR IGNORE INTO sharika_new_user_welcome_claims(auth_uid,claimed_at_ms,expires_at_ms) "+
      "SELECT u.auth_uid,?,? FROM sharika_users u "+
      "JOIN sharika_new_user_welcome_rollout r ON r.id=1 AND r.enabled=1 "+
      "WHERE u.auth_uid=? AND u.status='active' "+
      "AND unixepoch(u.created_at)*1000>=r.started_at_ms "+
      "AND unixepoch(u.created_at)*1000<=? "+
      "AND unixepoch(u.created_at)*1000>?")
      .bind(now,now+WEEK,uid,now,now-WEEK)
  ];
  for(const id of WELCOME_ITEMS) {
    const kind=id.split(':')[0];
    statements.push(db.prepare(
      "INSERT OR IGNORE INTO sharika_cosmetic_inventory(auth_uid,item_id,source,request_id,expires_at_ms) "+
      "SELECT c.auth_uid,?,'admin_grant',?,c.expires_at_ms "+
      "FROM sharika_new_user_welcome_claims c WHERE c.auth_uid=?")
      .bind(id,'new-user-welcome:'+id,uid));
    // Do not override existing equipment the user selected manually.
    statements.push(db.prepare(
      "INSERT INTO sharika_cosmetic_equipped(auth_uid,kind,item_id) "+
      "SELECT c.auth_uid,?,? FROM sharika_new_user_welcome_claims c WHERE c.auth_uid=? "+
      "AND EXISTS(SELECT 1 FROM sharika_cosmetic_inventory i "+
      "WHERE i.auth_uid=c.auth_uid AND i.item_id=? AND i.expires_at_ms>?) "+
      "ON CONFLICT(auth_uid,kind) DO UPDATE SET item_id=excluded.item_id,equipped_at=datetime('now') "+
      "WHERE sharika_cosmetic_equipped.item_id IS NULL")
      .bind(kind,id,uid,id,now));
  }
  await db.batch(statements);
  const result=await readWelcome(db,uid);
  if(!result.claimed)return fail('welcome_not_eligible',403,cors);
  return reply({...result,duplicate:result.claimed_at_ms!==now},201,cors);
}
