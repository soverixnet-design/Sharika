const actions = new Set(['deploy','restart','stop','start','prepare-standby']);
export const units = ['sharika-staging-probe.service','sharika-backup-admin.service','fuvy-web.service','fuvy-api.service','docker.service','sharika-node-heartbeat.timer'];
const states = new Set(['active','inactive','failed','activating','deactivating','missing','unknown']);
export function serviceReport(entries) {
  if (!entries || !units.every(name => states.has(entries[name]))) return undefined;
  return Object.fromEntries(units.map(name => [name,entries[name]]));
}
const reply = (body,status=200) => Response.json(body,{status,headers:{'cache-control':'no-store'}});
async function expireJobs(db,node,now) {
  await db.prepare(`UPDATE sharika_vps_jobs SET state=CASE state WHEN 'queued' THEN 'expired' ELSE 'unknown' END,updated=?
    WHERE node_id=? AND state IN ('queued','running') AND updated<?`).bind(now,node,now-180000).run();
}
export async function adminJobs(request,db,node,actor) {
  const now = Date.now();
  await expireJobs(db,node,now);
  if (request.method==='GET') {
    const rows=await db.prepare('SELECT id,action,actor,created,updated,state FROM sharika_vps_jobs WHERE node_id=? ORDER BY created DESC LIMIT 20').bind(node).all();
    return reply({jobs:rows.results});
  }
  if (request.method!=='POST') return reply({error:'method_not_allowed'},405);
  const input=await request.json().catch(()=>null);
  if (!actions.has(input?.action)||input.confirm!==true) return reply({error:'confirmed_probe_action_required'},400);
  const record=await db.prepare('SELECT sample,sampled_at FROM sharika_vps_metrics WHERE id=?').bind(node).first();
  if (!record || record.sampled_at<now-180000 || !serviceReport(JSON.parse(record.sample).units)) return reply({error:'Current service agent report required'},409);
  if(input.action==='prepare-standby'){
    const readiness=JSON.parse(record.sample).standby;
    if(!readiness?.config || !(readiness.database || readiness.snapshot))
      return reply({error:'ব্যাকআপ কনফিগারেশন এবং স্টেজিং ডেটাবেস বা স্ন্যাপশট প্রয়োজন।'},409);
  }
  const id=crypto.randomUUID();
  const result=await db.prepare("INSERT INTO sharika_vps_jobs(id,node_id,action,actor,created,updated,state) VALUES(?,?,?,?,?,?,'queued') ON CONFLICT DO NOTHING").bind(id,node,input.action,actor,now,now).run();
  return result.meta.changes ? reply({id,state:'queued'},202) : reply({error:'A job is already in progress'},409);
}
export async function pollJob(request,db,node) {
  const now=Date.now();
  await expireJobs(db,node,now);
  const id=request.headers.get('x-sharika-job-id'),state=request.headers.get('x-sharika-job-result');
  if(id && ['succeeded','failed'].includes(state)) {
    await db.prepare("UPDATE sharika_vps_jobs SET state=?,updated=? WHERE id=? AND node_id=? AND state='running'").bind(state,now,id,node).run();
  }
  const job=await db.prepare("UPDATE sharika_vps_jobs SET state='running',updated=? WHERE node_id=? AND state='queued' RETURNING id,action").bind(now,node).first();
  return reply({ok:true,job:job||null});
}
