// Publish twelve *original* alpha-transparent Special Gift videos to isolated staging.
// Guard: media first, D1 activation last. Existing gifts, balances and production are untouched.
import {readFileSync,existsSync,statSync,writeFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';

const REPO='sovereixnet-design/Sharika'; // label only; no account permissions from this string
const ACCOUNT='d81cf7c48fb9b36d468cb0a08720cd74';
const DB='b2c62252-12a5-4740-90c7-01a536d9a39a';
const BRANCH='refs/heads/integration/sharika-current-profile-plus-cosmetics-20261123';
const PREFIX='https://sharika-api-staging.soverixnet.workers.dev/api/v1/media/';
const FILE_ROOT=resolve(process.argv[3]||'/tmp/sharika-original-special-gifts');
const ACTION=process.argv[2]||'manifest';
const root=JSON.parse(readFileSync(resolve('android-staging/special-gifts-half-screen-manifest.json'),'utf8'));
const gifts=root.items;
if(gifts.length!==12 || new Set(gifts.map(x=>x.slug)).size!==12 ||
    gifts.some((g,i)=>g.slug!==`sh-special-${String(i+1).padStart(2,'0')}` ||
      g.gift_group!=='special' || g.tab!==1 ||g.screen_mode!=='half'||
      g.max_video_height_vh!==70 || !Number.isSafeInteger(g.price_coins) || g.price_coins<100000))
  throw Error('Gift plan incomplete or unsafe');
function uuidFor(slug,ext){
  const digest=createHash('sha256').update('Sharika original Special Gift 2026-11-24 v1 | '+slug+' | '+ext).digest();
  digest[6]=(digest[6]&0x0f)|0x40; digest[8]=(digest[8]&0x3f)|0x80;
  const x=digest.toString('hex');
  return [x.slice(0,8),x.slice(8,12),x.slice(12,16),x.slice(16,20),x.slice(20,32)].join('-');
}
const entries=gifts.map((g,i)=>{
  const posterUUID=uuidFor(g.slug,'png'), videoUUID=uuidFor(g.slug,'webm');
  return {id:200001+i,...g,
    poster:{uuid:posterUUID,key:`studio/${posterUUID}.png`,file:join(FILE_ROOT,g.slug+'.png'),url:PREFIX+posterUUID+'.png',mime:'image/png'},
    video:{uuid:videoUUID,key:`studio/${videoUUID}.webm`,file:join(FILE_ROOT,g.slug+'.webm'),url:PREFIX+videoUUID+'.webm',mime:'video/webm'}};
});
if(new Set(entries.flatMap(e=>[e.poster.key,e.video.key])).size!==24)throw Error('Duplicate media keys');
for(const item of entries)for(const media of [item.poster,item.video]){
  if(!existsSync(media.file))throw Error('Missing original media: '+media.file);
  const bytes=statSync(media.file).size;
  if(bytes<10000||bytes>25*1024*1024)throw Error('Unsafe media file size: '+media.file+' '+bytes);
}
writeFileSync(join(FILE_ROOT,'publication-manifest.json'),JSON.stringify(entries,null,2)+'\n');
if(ACTION==='manifest'){
  for(const item of entries)for(const media of [item.poster,item.video])
    console.log([media.key,media.file,media.mime].join('\t'));
  process.exit(0);
}
if(ACTION!=='publish')throw Error('Expected manifest or publish');
if(process.env.GITHUB_REF!==BRANCH||process.env.CLOUDFLARE_ACCOUNT_ID!==ACCOUNT||
    !process.env.CLOUDFLARE_API_TOKEN ||process.env.SHARIKA_SPECIAL_STAGING_ONLY!=='yes')
    throw Error('Refusing non-staging or unauthenticated Special Gift publication');
const endpoint=`https://api.cloudflare.com/client/v4/accounts/${ACCOUNT}/d1/database/${DB}/query`;
async function query(sql,params=[]){
  const response=await fetch(endpoint,{method:'POST',headers:{
    authorization:'Bearer '+process.env.CLOUDFLARE_API_TOKEN,'content-type':'application/json'},
    body:JSON.stringify({sql,params}),signal:AbortSignal.timeout(25000)});
  const data=await response.json();
  if(!response.ok||!data.success||data.errors?.length)throw Error('Staging D1 query failed: '+JSON.stringify(data.errors||response.status));
  return data.result?.[0]||{results:[],meta:{}};
}
const prev=(await query("SELECT gift_group,COUNT(*) AS n, SUM(active) AS active FROM sharika_gifts GROUP BY gift_group")).results;
const prevStandard=prev.find(v=>v.gift_group==='standard');
const prevFlags=prev.find(v=>v.gift_group==='flag');
if(!prevStandard||Number(prevStandard.n)<29||!prevFlags||Number(prevFlags.n)!==249)throw Error('Expected original staging gifts missing');
const ids=entries.map(e=>e.id);
const existing=(await query('SELECT id,name,price_coins,tab,gift_group,active,image_url,animation_url FROM sharika_gifts WHERE id BETWEEN 200001 AND 200012 ORDER BY id')).results;
for(const row of existing){
  const e=entries.find(z=>z.id===row.id);
  if(!e||row.name!==e.name||row.price_coins!==e.price_coins||row.tab!==1||row.gift_group!=='special'||
    row.image_url!==e.poster.url||row.animation_url!==e.video.url)
    throw Error('Existing ID conflict or different gift price; refusing overwrite '+row.id);
}
for(const item of entries)for(const media of [item.poster,item.video]){
  const response=await fetch(media.url,{method:'HEAD',signal:AbortSignal.timeout(20000)});
  const type=(response.headers.get('content-type')||'').toLowerCase();
  const length=Number(response.headers.get('content-length')||0);
  if(response.status!==200||!type.includes(media.mime)||length<10000||length>25*1024*1024)
    throw Error('Uploaded media not publicly verified: '+media.url+' '+response.status+' '+type+' '+length);
}
const actor=(await query("SELECT auth_uid FROM sharika_admin_roles WHERE role='super' ORDER BY auth_uid LIMIT 1")).results?.[0]?.auth_uid;
if(!actor)throw Error('No verified staging Super Admin audit actor');
for(const item of entries){
  // Exclusive fixed IDs and guarded metadata: never overwrite historic gift or its price.
  const result=await query(
    "INSERT INTO sharika_gifts(id,name,emoji,tab,price_coins,image_url,animation_url,active,audio_url,gift_group) "+
    "VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET active=1 "+
    "WHERE sharika_gifts.name=excluded.name AND sharika_gifts.price_coins=excluded.price_coins "+
    "AND sharika_gifts.tab=1 AND sharika_gifts.gift_group='special' "+
    "AND sharika_gifts.image_url=excluded.image_url AND sharika_gifts.animation_url=excluded.animation_url",
    [item.id,item.name,item.emoji,1,item.price_coins,item.poster.url,item.video.url,1,'','special']);
  if(![0,1].includes(Number(result.meta?.changes)))throw Error('Unexpected gift mutation for '+item.id);
}
const after=(await query('SELECT id,name,price_coins,active,image_url,animation_url,gift_group,tab FROM sharika_gifts WHERE id BETWEEN 200001 AND 200012 ORDER BY id')).results;
if(after.length!==12 || after.some((r,i)=>r.id!==entries[i].id||r.name!==entries[i].name||
    r.price_coins!==entries[i].price_coins||r.active!==1||r.gift_group!=='special'||r.tab!==1||
    r.image_url!==entries[i].poster.url||r.animation_url!==entries[i].video.url))
  throw Error('Special Gift staging publication incomplete');
const current=(await query("SELECT gift_group,COUNT(*) AS n,SUM(active) AS active FROM sharika_gifts GROUP BY gift_group")).results;
for(const baseline of [prevStandard,prevFlags]){
  const updated=current.find(v=>v.gift_group===baseline.gift_group);
  if(!updated||updated.n!==baseline.n||updated.active!==baseline.active)
    throw Error('Legacy gift count or activation changed: '+baseline.gift_group);
}
await query('INSERT INTO sharika_admin_audit(actor_id,action,details_json) VALUES(?,?,?)',[
  actor,'special_original_alpha_gifts_staging',JSON.stringify({source:'original_sharika_vector_renderer_v1',
    gift_ids:ids,gift_group:'special',screen_mode:'half',video_format:'alpha VP9 WebM',count:12,
    coins_added:0,production_changes:0,environment:'staging'})]);
console.log('SHARIKA_STAGING_SPECIAL_HALF_SCREEN_GIFTS_PUBLISHED_12');