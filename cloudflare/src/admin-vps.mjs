import {superActor} from './play-tester-admin.mjs';
const roles=['API','Voice','Games','Media','Backup','Multiple','Fuvy Web','Sharika + Fuvy Web'];
const reply=(body,status=200)=>Response.json(body,{status,headers:{'cache-control':'no-store'}});
const hex=bytes=>Array.from(bytes,c=>c.toString(16).padStart(2,'0')).join('');
const digest=async token=>hex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))));
function metricSample(raw){
 if(!raw||raw.length>512)return null;
 try{
  const {cores,cpu,ram,ramUsed,disk,diskUsed}=JSON.parse(raw);
  if(![cores,ram,ramUsed,disk,diskUsed].every(Number.isSafeInteger)||cores<=0||ram<=0||disk<=0||
     ramUsed<0||ramUsed>ram||diskUsed<0||diskUsed>disk||!Number.isFinite(cpu)||cpu<0||cpu>100)return null;
  return {cores,cpu,ram,ramUsed,disk,diskUsed};
 }catch{return null;}
}
function host(value){
 if(typeof value!=='string'||value.length>253||!value.trim()||/[^a-zA-Z0-9.:\[\]-]/.test(value))return '';
 try{
  const raw=value.includes(':')&&!value.startsWith('[')?'['+value+']':value;
  const parsed=new URL('https://'+raw);
  if(parsed.host!==parsed.hostname||!parsed.hostname)return '';
  return parsed.hostname.toLowerCase();
 }catch{return '';}
}
export async function vpsRegistry(request,env,onboarding){
 const path=new URL(request.url).pathname;
 const db=env.STAGING_DB;
 if(path==='/api/v1/vps/pool'){
  const secret=env.SHARIKA_POOL_READ_TOKEN;
  const supplied=(request.headers.get('authorization')||'').match(/^Bearer ([A-Za-z0-9_-]{32,128})$/)?.[1];
  if(!supplied||typeof secret!=='string'||secret.length<32||await digest(supplied)!==await digest(secret))
   return reply({error:'gateway_auth_required'},401);
  if(request.method!=='GET')return reply({error:'method_not_allowed'},405);
  const rows=await db.prepare('SELECT address,service FROM sharika_admin_vps WHERE service <> ? ORDER BY address').bind('Fuvy Web').all();
  return reply({servers:rows.results.map(node=>node.service==='Sharika + Fuvy Web'?{...node,service:'Multiple'}:node)});
 }
 if(path==='/api/v1/vps/heartbeat'){
  if(request.method!=='POST')return reply({error:'method_not_allowed'},405);
  const token=/^Bearer ([0-9a-f]{64})$/.exec(request.headers.get('authorization')||'')?.[1];
  if(!token)return reply({error:'invalid_node_key'},401);
  const result=await db.prepare('UPDATE sharika_admin_vps SET last_seen=? WHERE heartbeat_hash=?')
   .bind(Date.now(),await digest(token)).run();
  if(!result.meta.changes)return reply({error:'invalid_node_key'},401);
  const sample=metricSample(request.headers.get('x-sharika-metrics'));
  if(sample){
   await db.prepare('INSERT INTO sharika_vps_metrics(id,sampled_at,sample) SELECT id,?,? FROM sharika_admin_vps WHERE heartbeat_hash=? ON CONFLICT(id) DO UPDATE SET sampled_at=excluded.sampled_at,sample=excluded.sample')
    .bind(Date.now(),JSON.stringify(sample),await digest(token)).run();
  }
  const stage=request.headers.get('x-sharika-setup');
  if(['preparing','tested','failed'].includes(stage)){
   await db.prepare('INSERT INTO sharika_vps_setup(id,stage) SELECT id,? FROM sharika_admin_vps WHERE heartbeat_hash=? ON CONFLICT(id) DO UPDATE SET stage=excluded.stage')
    .bind(stage,await digest(token)).run();
  }
  return reply({ok:true});
 }
 const auth=await superActor(request,env,false);
 if(auth.error)return auth.error;
 const base='/api/v1/admin/vps';
 if(path===base&&request.method==='GET'){
  const rows=await db.prepare('SELECT v.id,v.name,v.address,v.service,v.last_seen,s.stage,m.sample,m.sampled_at FROM sharika_admin_vps v LEFT JOIN sharika_vps_setup s ON s.id=v.id LEFT JOIN sharika_vps_metrics m ON m.id=v.id ORDER BY v.name,v.address').all();
  return reply({servers:rows.results.map(({sample,...row})=>({...row,metrics:metricSample(sample)})),now:Date.now()});
 }
 if(path===base&&request.method==='POST'){
  const data=await request.json().catch(()=>null);
  const name=typeof data?.name==='string'?data.name.trim():'';
  const address=host(data?.address);
  if(!address||!name||name.length>80||!roles.includes(data?.service))return reply({error:'Enter a server name, IP or hostname, and service.'},400);
  const id=crypto.randomUUID();
  const insert=await db.prepare('INSERT INTO sharika_admin_vps(id,name,address,service,registered_by,registered_at) VALUES(?,?,?,?,?,?) ON CONFLICT(address) DO NOTHING')
   .bind(id,name,address,data.service,auth.actorId,Date.now()).run();
  return insert.meta.changes?reply({id},201):reply({error:'This VPS address is already registered.'},409);
 }
 const match=/^\/api\/v1\/admin\/vps\/([a-f0-9-]{36})\/key$/.exec(path);
 if(match&&request.method==='POST'){
  const key=hex(crypto.getRandomValues(new Uint8Array(32)));
  const update=await db.prepare('UPDATE sharika_admin_vps SET heartbeat_hash=?,last_seen=NULL WHERE id=? RETURNING service')
   .bind(await digest(key),match[1]).first();
  const mode=update?.service==='Fuvy Web'?'web':update?.service==='Sharika + Fuvy Web'?'both':'off';
  return update?reply({key,setup:onboarding?.replace('__NODE_KEY__',key).replace('fuvy_mode=off','fuvy_mode='+mode)}):reply({error:'Unknown VPS'},404);
 }
 return reply({error:'method_or_route_not_supported'},404);
}
