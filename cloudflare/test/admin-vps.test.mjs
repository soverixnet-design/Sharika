import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {vpsRegistry} from '../src/admin-vps.mjs';

test('super admin registers VPS nodes and each heartbeat key updates only its own node',async()=>{
 const sql=new DatabaseSync(':memory:');
 sql.exec(readFileSync(new URL('../migrations/0120_admin_vps_registry.sql',import.meta.url),'utf8'));
 sql.exec(readFileSync(new URL('../migrations/0122_vps_setup.sql',import.meta.url),'utf8'));
 sql.exec(readFileSync(new URL('../migrations/0123_vps_metrics.sql',import.meta.url),'utf8'));
 sql.exec(readFileSync(new URL('../migrations/0124_vps_service_jobs.sql',import.meta.url),'utf8'));
 const db={prepare(query){
  const stmt=sql.prepare(query);
  return {all:()=>({results:stmt.all()}),bind:(...args)=>({first:()=>stmt.get(...args),all:()=>({results:stmt.all(...args)}),run:()=>({meta:stmt.run(...args)})})};
 }};
 const env={STAGING_DB:db,PLAY_DB:{},SHARIKA_API:{fetch:req=>Response.json({
  role:req.headers.get('authorization')==='Bearer privileged'?'super':'staff',public_id:'12345678'})}};
 const call=(path,method='GET',body,token='privileged')=>vpsRegistry(new Request('https://admin.example/api/v1/'+path,{
  method,headers:{authorization:'Bearer '+token},body:body&&JSON.stringify(body)}),env);
 const base='admin/vps',beat='vps/heartbeat',node={name:'Voice A',address:'voice.example.org',service:'Voice'};
 assert.equal((await call(base,'POST',node,'staff')).status,403);
 const saved=await call(base,'POST',node);assert.equal(saved.status,201);
 const {id}=await saved.json();
 assert.equal((await call(base,'POST',node)).status,409);
 assert.equal((await call(base,'POST',{...node,address:'backup.example.org'})).status,201);
 const keyRoute=base+'/'+id+'/key';
 const first=(await (await call(keyRoute,'POST')).json()).key;
 assert.equal((await call(beat,'POST',null,first)).status,200);
 const second=(await (await call(keyRoute,'POST')).json()).key;
 assert.equal((await call(beat,'POST',null,first)).status,200);
 assert.equal((await call(beat,'POST',null,second)).status,200);
 assert.equal((await call(beat,'POST',null,first)).status,401);
 const setupResponse=await vpsRegistry(new Request('https://admin.example/api/v1/vps/heartbeat',{method:'POST',
  headers:{authorization:'Bearer '+second,'x-sharika-setup':'tested','x-sharika-metrics':JSON.stringify({cores:2,cpu:32.5,ram:4000,ramUsed:1500,disk:400000,diskUsed:5000})}}),env);
 assert.equal(setupResponse.status,200);
 const list=await (await call(base)).json();
 assert.equal(list.servers.find(n=>n.id===id).stage,'tested');
 assert.equal(list.servers.length,2);
 assert.equal(list.servers.find(n=>n.id===id).metrics.cpu,32.5);
 assert.equal(list.servers.find(n=>n.id!==id).metrics,null);
 assert.ok(list.servers.find(n=>n.id===id).last_seen);
 assert.equal(list.servers.find(n=>n.id!==id).last_seen,null);
 assert.ok(!JSON.stringify(list).includes(second));
 const extra=await (await call(base,'POST',{name:'Fuvy',address:'fuvy.example.org',service:'Fuvy Web'})).json();
 const setup=await vpsRegistry(new Request('https://admin.example/api/v1/'+base+'/'+extra.id+'/key',{method:'POST',headers:{authorization:'Bearer privileged'}}),env,'fuvy_mode=off');
 assert.equal((await setup.json()).setup,'fuvy_mode=web');
 await call(base,'POST',{name:'Shared',address:'shared.example.org',service:'Sharika + Fuvy Web'});
 env.SHARIKA_POOL_READ_TOKEN='k'.repeat(48);
 const pool=(await (await call('vps/pool','GET',null,env.SHARIKA_POOL_READ_TOKEN)).json()).servers;
 assert.ok(!pool.some(node=>node.address==='fuvy.example.org'));
 assert.equal(pool.find(node=>node.address==='shared.example.org').service,'Multiple');
 const jobRoute=base+'/'+id+'/jobs';
 const action={action:'deploy',confirm:true};
 assert.equal((await call(jobRoute,'POST',action)).status,409);
 const {units}=await import('../src/vps-service-jobs.mjs');
 const metrics={cores:1,cpu:1,ram:4000,ramUsed:1000,disk:40000,diskUsed:1000,units:Object.fromEntries(units.map(u=>[u,'missing']))};
 const poll=headers=>vpsRegistry(new Request('https://admin.example/api/v1/vps/heartbeat',{method:'POST',
  headers:{authorization:'Bearer '+second,'x-sharika-metrics':JSON.stringify(metrics),...headers}}),env);
 await poll({});
 assert.equal((await call(jobRoute,'POST',action,'staff')).status,403);
 assert.equal((await call(jobRoute,'POST',{action:'shell',confirm:true})).status,400);
 assert.equal((await call(jobRoute,'POST',action)).status,202);
 assert.equal((await call(jobRoute,'POST',action)).status,409);
 const {job}=await (await poll({})).json();
 assert.equal(job.action,'deploy');
 assert.equal((await (await poll({})).json()).job,null);
 await poll({'x-sharika-job-id':job.id,'x-sharika-job-result':'failed'});
 assert.equal((await (await call(jobRoute)).json()).jobs[0].state,'failed');
 const prepare={action:'prepare-standby',confirm:true};
 assert.equal((await call(jobRoute,'POST',prepare)).status,409);
 metrics.standby={config:true,snapshot:false,database:false};
 await poll({});
 assert.equal((await call(jobRoute,'POST',prepare)).status,409);
 metrics.standby.snapshot=true;
 await poll({});
 assert.equal((await call(jobRoute,'POST',prepare,'staff')).status,403);
 assert.equal((await call(jobRoute,'POST',prepare)).status,202);
 assert.equal((await (await poll({})).json()).job.action,'prepare-standby');
 sql.close();
});

test('gateway inventory returns only addresses and roles with its dedicated key',async()=>{
 const key='k'.repeat(48);
 const make=token=>new Request('https://admin.example/api/v1/vps/pool',{headers:{Authorization:'Bearer '+token}});
 const env={SHARIKA_POOL_READ_TOKEN:key,STAGING_DB:{prepare(query){
  assert.match(query,/^SELECT address,service FROM sharika_admin_vps/);
  return {bind:()=>({all:async()=>({results:[{address:'n.example.org',service:'Multiple'}]})})};
 }}};
 assert.equal((await vpsRegistry(make('wrong'),env)).status,401);
 assert.equal((await vpsRegistry(make(key),{...env,SHARIKA_POOL_READ_TOKEN:undefined})).status,401);
 const response=await vpsRegistry(make(key),env);
 assert.deepEqual(await response.json(),{servers:[{address:'n.example.org',service:'Multiple'}]});
});
