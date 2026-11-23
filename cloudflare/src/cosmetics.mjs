import {publicSvipSelect} from './premium.mjs';
import {recordUserEvent} from './transaction-notices.mjs';
import {safeMediaUrl} from './admin-media.mjs';
// Server-owned paid cosmetics. Never trust client-side "owned" style flags.
const KINDS=new Set(['frame_style','entry_style','medal_style','name_tag_style']);
const OFFICIAL_ROLE_FRAME_SKUS=new Set([
 'frame_style:cs-royal-wings','frame_style:coin-seller-royal',
 'frame_style:official-manager-royal-gold-v1',
 'frame_style:bd-admin-blue-diamond-v1',
 'frame_style:official-host-rose-gold-v1'
]);
// Identity artwork never grants a real staff/agency/room role.
const IDENTITY_ROLES=Object.freeze([
 'official-manager','bd-admin','vip-user','svip-user','super-admin',
 'room-admin','agency-owner','official-host','coin-seller','club-leader'
]);
const IDENTITY_ART_KEYS=IDENTITY_ROLES.map(role=>'identity-'+role);
const IDENTITY_SKUS=new Set(['frame_style','entry_style','medal_style','name_tag_style']
 .flatMap(kind=>IDENTITY_ART_KEYS.map(art=>kind+':'+art)));
const WELCOME_SKUS=new Set(['frame_style','entry_style','medal_style','name_tag_style']
 .map(kind=>kind+':new-user-welcome').concat(['frame_style:new-user-amethyst']));
export async function canGrantIdentityCosmetic(db,uid,itemId,now=Date.now()){
 if(!IDENTITY_SKUS.has(itemId))return true;
 const role=itemId.slice(itemId.indexOf(':identity-')+10);
 // Official Manager currently has no dedicated role column. Super Admin's
 // audited, manual grant is the required credential for that design only.
 if(role==='official-manager')return true;
 let sql;
 switch(role){
  case 'bd-admin':sql="SELECT 1 AS eligible FROM sharika_bd_agents WHERE bd_uid=? AND active=1";break;
  case 'vip-user':sql="SELECT 1 AS eligible FROM sharika_premium_memberships WHERE auth_uid=? AND tier IN ('vip','svip','noble') AND expires_at_ms>?";break;
  case 'svip-user':sql="SELECT 1 AS eligible FROM sharika_premium_memberships WHERE auth_uid=? AND tier IN ('svip','noble') AND expires_at_ms>?";break;
  case 'super-admin':sql="SELECT 1 AS eligible FROM sharika_admin_roles WHERE auth_uid=? AND role='super'";break;
  case 'room-admin':sql="SELECT 1 AS eligible FROM sharika_room_admins WHERE user_id=? LIMIT 1";break;
  case 'agency-owner':sql="SELECT 1 AS eligible FROM sharika_families WHERE owner_uid=? AND status='active' LIMIT 1";break;
  case 'official-host':sql="SELECT 1 AS eligible FROM sharika_agency_hosts WHERE host_uid=? AND active=1";break;
  case 'coin-seller':sql="SELECT 1 AS eligible FROM sharika_coin_sellers WHERE seller_uid=? AND active=1";break;
  case 'club-leader':sql="SELECT 1 AS eligible FROM sharika_club_members WHERE uid=? AND role='Owner' LIMIT 1";break;
  default:return false;
 }
 const row=await db.prepare(sql).bind(...(sql.includes('expires_at_ms>?')?[uid,now]:[uid])).first();
 return !!row?.eligible;
}
const COIN_FRAME_KEYS=Object.freeze(['coin-royal-gold','coin-diamond-glow','coin-emerald-wing','coin-rose-magic','coin-fire-phoenix','coin-ice-queen','coin-midnight-star','coin-golden-butterfly','coin-ocean-pearl','coin-crimson-rose','coin-royal-lotus','coin-celestial-dragon']);
const numbered=(prefix,count)=>Array.from({length:count},(_,i)=>
 prefix+'-'+String(i+1).padStart(2,'0'));
// Role names printed on the artwork are purely decorative; this catalogue
// never changes an account's actual staff permissions.
const roleArt=[...Array.from({length:51},(_,i)=>i+1),54,55,56,57,58,59,60,61,62,63,64]
 .map(number=>'role-frame-'+String(number).padStart(2,'0'));
const KEYS={
 frame_style:new Set(['phoenix-fire','ice-wings','royal-dragon','vip7','royal-gold','violet-love','ice-admin','golden-dragon','ice-dragon','violet-phoenix','castle-flag','lion-queen','phoenix-queen','tiger-queen',
  'vip5-animated','noble-gold-microphone','cs-royal-wings','coin-seller-royal',
  'official-manager-royal-gold-v1','bd-admin-blue-diamond-v1','official-host-rose-gold-v1',...numbered('svip-frame',8),
  ...[2,3,4,5].map(n=>'vip-royal-frame-'+String(n).padStart(2,'0')),
  ...[4,5].map(n=>'svip-royal-frame-'+String(n).padStart(2,'0')),...roleArt,...IDENTITY_ART_KEYS,...COIN_FRAME_KEYS,'new-user-welcome','new-user-amethyst']),
 entry_style:new Set(['phoenix','dragon-queen','ice-king','castle-flag','lion-queen','phoenix-queen','tiger-queen',...numbered('svip-entry',8),...IDENTITY_ART_KEYS,'new-user-welcome']),
 medal_style:new Set(['bronze','silver','gold','top-host',...numbered('svip-medal',8),...IDENTITY_ART_KEYS,'new-user-welcome',
  ...[2,3,4,5].map(n=>'vip-royal-badge-'+String(n).padStart(2,'0')),
  ...[1,2,3,4,5].map(n=>'svip-royal-badge-'+String(n).padStart(2,'0'))]),
 name_tag_style:new Set(['legend',...numbered('svip-tag',17),...IDENTITY_ART_KEYS,'new-user-welcome'])
};
const ID=/^[a-z0-9][a-z0-9-]{2,39}$/;
const TX=/^[a-zA-Z0-9:_-]{12,80}$/;
const PUBLIC=/^[0-9]{8}$/;
const safeAmount=x=>Number.isSafeInteger(x)&&x>=1&&x<=1000000;
const values=x=>x?.results||[];
const invalid=(fail,cors)=>fail('invalid_cosmetic_request',400,cors);
// Reuse the exact same equipped-style resolution in room/profile, ranking,
// follower and message cards. Only fixed, known column names reach SQL.
// Public equipment is valid only while the corresponding inventory entitlement
// remains active. Explicit unequip is an empty string; expired grants never leak.
export function publicAppearanceSelect(){
 return 'u.frame_style,u.medal_style,u.name_tag_style,'+publicSvipSelect('u')+','+
  ['frame_style','medal_style','name_tag_style'].map(kind=>
   "COALESCE((SELECT CASE WHEN x.item_id IS NULL THEN '' "+
   "ELSE substr(x.item_id,instr(x.item_id,':')+1) END "+
   "FROM sharika_cosmetic_equipped x WHERE x.auth_uid=u.auth_uid "+
   "AND x.kind='"+kind+"' AND (x.item_id IS NULL OR EXISTS(SELECT 1 "+
   "FROM sharika_cosmetic_inventory i WHERE i.auth_uid=x.auth_uid "+
   "AND i.item_id=x.item_id AND (i.expires_at_ms IS NULL OR "+
   "i.expires_at_ms>CAST(unixepoch('now') AS INTEGER)*1000)))),u."+kind+",'') AS equipped_"+kind
  ).join(',');
}
export async function readEquipped(db,uid){
 let result;
 try{result=values(await db.prepare(
   'SELECT e.kind,CASE WHEN e.item_id IS NULL OR i.item_id IS NOT NULL '+
   'THEN e.item_id ELSE NULL END AS item_id FROM sharika_cosmetic_equipped e '+
   'LEFT JOIN sharika_cosmetic_inventory i ON i.auth_uid=e.auth_uid '+
   'AND i.item_id=e.item_id AND (i.expires_at_ms IS NULL OR i.expires_at_ms>?) '+
   'WHERE e.auth_uid=?').bind(Date.now(),uid).all());}
 catch(error){if(/no such table:\s*sharika_cosmetic_equipped/i.test(String(error?.message||error)))
   return {};throw error;}
 return Object.fromEntries(result.filter(row=>KINDS.has(row.kind))
   .map(row=>[row.kind,row.item_id?row.item_id.split(':').slice(1).join(':'):'']));
}
export async function readRoomEquipped(db,roomId){
 let result;
 try{result=values(await db.prepare(
  'SELECT e.auth_uid,e.kind,CASE WHEN e.item_id IS NULL OR i.item_id IS NOT NULL '+
  'THEN e.item_id ELSE NULL END AS item_id FROM sharika_cosmetic_equipped e '+
  'JOIN sharika_room_members m ON m.user_id=e.auth_uid '+
  'LEFT JOIN sharika_cosmetic_inventory i ON i.auth_uid=e.auth_uid AND i.item_id=e.item_id '+
  'AND (i.expires_at_ms IS NULL OR i.expires_at_ms>?) WHERE m.room_id=?'
 ).bind(Date.now(),roomId).all());}
 catch(error){if(/no such table:\s*sharika_cosmetic_equipped/i.test(String(error?.message||error)))
   return new Map();throw error;}
 const map=new Map();
 for(const row of result){
  if(!KINDS.has(row.kind))continue;
  if(!map.has(row.auth_uid))map.set(row.auth_uid,{});
  map.get(row.auth_uid)[row.kind]=row.item_id?row.item_id.split(':').slice(1).join(':'):'';
 }
 return map;
}
async function stock(db,uid,all=false){
 const list=values(await db.prepare(
  'SELECT c.id,c.kind,c.name,c.art_key,c.price_coins,c.active,'+
  'c.image_url,c.animation_url,c.audio_url,'+
  'CASE WHEN i.item_id IS NULL THEN 0 ELSE 1 END AS owned,'+
  'CASE WHEN e.item_id=c.id AND i.item_id IS NOT NULL THEN 1 ELSE 0 END AS equipped,'+
  'i.expires_at_ms AS expires_at_ms FROM sharika_cosmetics_catalog c '+
  'LEFT JOIN sharika_cosmetic_inventory i ON i.item_id=c.id AND i.auth_uid=? '+
  'AND (i.expires_at_ms IS NULL OR i.expires_at_ms>?) '+
  'LEFT JOIN sharika_cosmetic_equipped e ON e.auth_uid=? AND e.kind=c.kind '+
  (all?'':'WHERE c.active=1 OR i.item_id IS NOT NULL ')+
  'ORDER BY c.kind,c.name'
 ).bind(uid,Date.now(),uid).all());
 return list.map(x=>({...x,owned:!!x.owned,equipped:!!x.equipped,active:!!x.active}));
}
export async function handleCosmeticApp({request,db,uid,path,readBody,reply,fail,cors,env,ctx}){
 if(path==='/api/v1/cosmetics'&&request.method==='GET')
  return reply({items:await stock(db,uid,true)},200,cors);
 if(path==='/api/v1/cosmetics/purchase'&&request.method==='POST'){
  const body=await readBody(request);
  const itemId=body.item_id,requestId=body.request_id;
  const purchaseFailed=async(error,status)=>{
    if(typeof requestId==='string'&&TX.test(requestId)){
      const reason={official_role_frame_admin_grant_only:'This official-role frame is only available from an administrator.',
        cosmetic_unavailable:'The selected item is not currently available.',
        profile_unavailable:'Your profile is not active.',
        insufficient_coins:'Your wallet does not have enough coins.',
        cosmetic_purchase_conflict_or_balance_changed:'The purchase could not be completed because your balance or purchase state changed.'}[error]||'The purchase could not be completed.';
      await recordUserEvent({db,env,ctx,recipientUid:uid,title:'Shop purchase unsuccessful',
        body:'Item '+String(itemId||'').slice(0,70)+': '+reason,
        dedupeKey:'cosmetic_purchase_failed:'+requestId});
    }
    return fail(error,status,cors);
  };
  // These designs visibly claim an official CS/Seller role. They may be
  // granted and equipped through the audited Super Admin flow, never purchased.
  if(WELCOME_SKUS.has(itemId))return fail('welcome_reward_claim_only',403,cors);
  if(IDENTITY_SKUS.has(itemId))return fail('identity_cosmetic_admin_grant_only',403,cors);
  if(OFFICIAL_ROLE_FRAME_SKUS.has(itemId))
    return fail('official_role_frame_admin_grant_only',403,cors);
  if(typeof itemId!=='string'||itemId.length>70||
     typeof requestId!=='string'||!TX.test(requestId))return invalid(fail,cors);
  const prior=await db.prepare(
   'SELECT item_id,request_id,expires_at_ms FROM sharika_cosmetic_inventory WHERE auth_uid=? AND (item_id=? OR request_id=?)'
  ).bind(uid,itemId,'purchase:'+requestId).first();
  if(prior&&prior.item_id!==itemId)return fail('idempotency_conflict',409,cors);
  if(prior&&(prior.request_id==='purchase:'+requestId||prior.expires_at_ms===null))
   return reply({owned:true,duplicate:true,item_id:itemId},200,cors);
  // A temporary Lucky Box frame may be upgraded to a permanent paid item.
  const item=await db.prepare('SELECT id,name,kind,price_coins,active FROM sharika_cosmetics_catalog WHERE id=?')
   .bind(itemId).first();
  if(!item||!item.active)return purchaseFailed('cosmetic_unavailable',404);
  const user=await db.prepare('SELECT coins,status FROM sharika_users WHERE auth_uid=?').bind(uid).first();
  if(!user||user.status!=='active')return purchaseFailed('profile_unavailable',403);
  if(user.coins<item.price_coins)return purchaseFailed('insufficient_coins',409);
  const debit=Number(item.price_coins);
  try{
   await db.batch([
    db.prepare("UPDATE sharika_users SET coins=CASE WHEN status='active' AND coins>=? THEN coins-? ELSE -1 END,updated_at=datetime('now') WHERE auth_uid=?")
     .bind(debit,debit,uid),
    db.prepare("INSERT INTO sharika_cosmetic_inventory(auth_uid,item_id,source,request_id,expires_at_ms) "+
      "VALUES(?,?,'purchase',?,NULL) ON CONFLICT(auth_uid,item_id) DO UPDATE SET "+
      "source='purchase',request_id=excluded.request_id,expires_at_ms=NULL "+
      "WHERE sharika_cosmetic_inventory.expires_at_ms IS NOT NULL")
     .bind(uid,itemId,'purchase:'+requestId),
    db.prepare("INSERT INTO sharika_wallet_ledger(auth_uid,currency,delta,balance_after,reason,request_id) VALUES(?,'coins',?,(SELECT coins FROM sharika_users WHERE auth_uid=?),'cosmetic_purchase',?)")
     .bind(uid,-debit,uid,'cosmetic:'+requestId)
   ]);
  }catch(error){
   if(/CONSTRAINT|constraint/i.test(String(error?.message||error)))
    return purchaseFailed('cosmetic_purchase_conflict_or_balance_changed',409);
   throw error;
  }
  const wallet=await db.prepare('SELECT coins FROM sharika_users WHERE auth_uid=?').bind(uid).first();
  await recordUserEvent({db,env,ctx,recipientUid:uid,kind:'reward',
    title:'Shop purchase successful',body:'You bought '+String(item.name||item.id).slice(0,90)+
      ' for '+debit.toLocaleString('en-US')+' coins. Find it in My Backpack.',
    dedupeKey:'cosmetic_purchase_success:'+requestId});
  return reply({owned:true,duplicate:false,item_id:itemId,spent_coins:debit,coins:wallet.coins},201,cors);
 }
 if(path==='/api/v1/cosmetics/equip'&&request.method==='POST'){
  const body=await readBody(request);
  const kind=body.kind,itemId=body.item_id;
  if(!KINDS.has(kind)||typeof itemId!=='string'||itemId.length>70)
   return invalid(fail,cors);
  if(itemId){
   const owns=await db.prepare(
    'SELECT c.id FROM sharika_cosmetics_catalog c '+
    'JOIN sharika_cosmetic_inventory i ON i.item_id=c.id '+
    'WHERE c.id=? AND c.kind=? AND i.auth_uid=? '+
    'AND (i.expires_at_ms IS NULL OR i.expires_at_ms>?)'
   ).bind(itemId,kind,uid,Date.now()).first();
   if(!owns)return fail('cosmetic_not_owned',403,cors);
   if(IDENTITY_SKUS.has(itemId)&&!(await canGrantIdentityCosmetic(db,uid,itemId)))
     return fail('identity_role_not_verified',403,cors);
  }
  await db.prepare(
   'INSERT INTO sharika_cosmetic_equipped(auth_uid,kind,item_id) VALUES(?,?,?) '+
   "ON CONFLICT(auth_uid,kind) DO UPDATE SET item_id=excluded.item_id,equipped_at=datetime('now')"
  ).bind(uid,kind,itemId||null).run();
  return reply({equipped:await readEquipped(db,uid),item_id:itemId},200,cors);
 }
 return null;
}
export async function handleCosmeticAdmin({request,db,uid,role,path,readBody,reply,fail,cors,env,ctx,catalogAudit}){
 if(path!=='/api/v1/admin/cosmetics'&&path!=='/api/v1/admin/cosmetics/grant')return null;
 if(role!=='super')return fail('admin_permission_denied',403,cors);
 if(path.endsWith('/grant')&&request.method==='POST'){
  const body=await readBody(request);
  if(typeof body.public_id!=='string'||!PUBLIC.test(body.public_id)||
     typeof body.item_id!=='string'||body.item_id.length>70)return invalid(fail,cors);
  const target=await db.prepare(
   "SELECT auth_uid FROM sharika_users WHERE public_no=? AND status='active'"
  ).bind(Number(body.public_id)).first();
  if(!target)return fail('target_user_not_found',404,cors);
  const item=await db.prepare('SELECT id,name,kind,art_key FROM sharika_cosmetics_catalog WHERE id=?')
   .bind(body.item_id).first();
  if(!item)return fail('cosmetic_unavailable',404,cors);
  if(WELCOME_SKUS.has(item.id))return fail('welcome_reward_claim_only',403,cors);
  if(!(await canGrantIdentityCosmetic(db,target.auth_uid,item.id)))
    return fail('identity_role_not_verified',403,cors);
  const existing=await db.prepare(
   'SELECT 1 AS found FROM sharika_cosmetic_inventory WHERE auth_uid=? AND item_id=?'
  ).bind(target.auth_uid,item.id).first();
  // VIP/SVIP identity art expires when the verified premium membership expires.
  // Other privileged identity ornaments remain manual, audited Admin grants.
  const memberBound=/^(?:frame_style|entry_style|medal_style|name_tag_style):identity-(?:vip-user|svip-user)$/.test(item.id);
  const member=memberBound?await db.prepare(
    'SELECT expires_at_ms FROM sharika_premium_memberships WHERE auth_uid=? AND expires_at_ms>?'
   ).bind(target.auth_uid,Date.now()).first():null;
  const expiresAtMs=memberBound?Number(member?.expires_at_ms)||null:null;
  if(memberBound&&!expiresAtMs)return fail('identity_role_not_verified',403,cors);
  const grantStatement=memberBound?db.prepare(
    "INSERT INTO sharika_cosmetic_inventory(auth_uid,item_id,source,request_id,expires_at_ms) "+
    "VALUES(?,?,'admin_grant',?,?) "+
    "ON CONFLICT(auth_uid,item_id) DO UPDATE SET "+
    "expires_at_ms=excluded.expires_at_ms,source='admin_grant',request_id=excluded.request_id"
   ).bind(target.auth_uid,item.id,'grant:'+item.id,expiresAtMs):db.prepare(
    "INSERT INTO sharika_cosmetic_inventory(auth_uid,item_id,source,request_id) "+
    "VALUES(?,?,'admin_grant',?) ON CONFLICT(auth_uid,item_id) DO NOTHING"
   ).bind(target.auth_uid,item.id,'grant:'+item.id);
  await db.batch([
   grantStatement,
   db.prepare('INSERT INTO sharika_cosmetic_equipped(auth_uid,kind,item_id) VALUES(?,?,?) '+
     "ON CONFLICT(auth_uid,kind) DO UPDATE SET item_id=excluded.item_id,equipped_at=datetime('now')")
    .bind(target.auth_uid,item.kind,item.id),
   db.prepare('INSERT INTO sharika_admin_audit(actor_id,action,details_json) VALUES(?,?,?)')
    .bind(uid,existing?'cosmetic_grant_re_equip':'cosmetic_grant',
      JSON.stringify({public_id:body.public_id,item_id:item.id,kind:item.kind,auto_equipped:true}))
  ]);
  await recordUserEvent({db,env,ctx,recipientUid:target.auth_uid,kind:'reward',
    title:existing?'Admin equipped your item':'Admin granted you an item',
    body:'Your '+item.kind.replaceAll('_',' ')+' '+String(item.name||item.id).slice(0,80)+
      (existing?' was equipped.':' was added and equipped. Check My Backpack.'),
    dedupeKey:'cosmetic_admin_grant:'+body.public_id+':'+item.id+':'+Date.now(),createdBy:uid});
  return reply({granted:true,duplicate:!!existing,equipped:true,
    public_id:body.public_id,item_id:item.id,kind:item.kind,art_key:item.art_key},existing?200:201,cors);
 }
 if(path.endsWith('/grant'))return fail('admin_method_not_allowed',405,cors);
 if(request.method==='GET')return reply({items:await stock(db,uid,true)},200,cors);
 if(!['POST','PATCH'].includes(request.method))return fail('admin_method_not_allowed',405,cors);
 let body;
 try{body=await readBody(request);}catch{return invalid(fail,cors);}
 if(!body||typeof body!=='object'||Array.isArray(body))return invalid(fail,cors);
 const audit=catalogAudit||((action,details)=>db.prepare(
  'INSERT INTO sharika_admin_audit(actor_id,action,details_json) VALUES(?,?,?)'
 ).bind(uid,action,JSON.stringify(details)));
 const kind=body.kind,art=body.art_key,name=body.name,price=body.price_coins;
 const media={};
 for(const field of ['image_url','animation_url','audio_url']){
  if(request.method==='PATCH'&&body[field]===undefined)continue;
  const value=safeMediaUrl(body[field]??'');
  if(value===null)return invalid(fail,cors);
  media[field]=value;
 }
 if(!KINDS.has(kind)||!KEYS[kind].has(art)||typeof name!=='string'||
    !name.trim()||name.trim().length>80||!safeAmount(price))
  return invalid(fail,cors);
 if(request.method==='POST'){
  if(typeof body.slug!=='string'||!ID.test(body.slug))return invalid(fail,cors);
  const itemId=kind+':'+body.slug;
  try{
   await db.batch([
    db.prepare("INSERT INTO sharika_cosmetics_catalog(id,kind,name,art_key,price_coins,active,image_url,animation_url,audio_url) VALUES(?,?,?,?,?,1,?,?,?)")
     .bind(itemId,kind,name.trim(),art,price,media.image_url,media.animation_url,media.audio_url),
    audit('cosmetic_catalog_add',{item_id:itemId,price_coins:price,art_key:art})
   ]);
  }catch(error){if(/CONSTRAINT|constraint/i.test(String(error?.message||error)))
    return fail('cosmetic_id_exists',409,cors);throw error;}
  return reply({item_id:itemId,created:true},201,cors);
 }
 if(typeof body.item_id!=='string'||body.item_id.length>70||typeof body.active!=='boolean')
  return invalid(fail,cors);
 const old=await db.prepare('SELECT * FROM sharika_cosmetics_catalog WHERE id=? AND kind=?')
  .bind(body.item_id,kind).first();
 if(!old)return fail('cosmetic_unavailable',404,cors);
 await db.batch([
  db.prepare("UPDATE sharika_cosmetics_catalog SET name=?,art_key=?,price_coins=?,active=?,image_url=?,animation_url=?,audio_url=?,updated_at=datetime('now') WHERE id=?")
   .bind(name.trim(),art,price,body.active?1:0,
     media.image_url??old.image_url??'',media.animation_url??old.animation_url??'',
     media.audio_url??old.audio_url??'',old.id),
  audit('cosmetic_catalog_update',{
    item_id:old.id,old_price:old.price_coins,new_price:price,active:body.active,art_key:art
   })
 ]);
 return reply({item_id:old.id,updated:true},200,cors);
}
