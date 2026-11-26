import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {once} from 'node:events';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {start} from './server.mjs';
import {database} from './sqlite.mjs';
import {mediaBucket} from './media.mjs';
import {handleGreedyBaby} from '../../cloudflare/src/food-wheel-deluxe.mjs';

test('independent API, media ranges, standby fence and wallet replay use only local storage',async t=>{
 const root=await mkdtemp(join(tmpdir(),'sharika-recovery-')),path=join(root,'staging.sqlite');
 t.after(()=>rm(root,{recursive:true,force:true}));
 const schema=new DatabaseSync(path);
 for(const name of ['0001_initial.sql','0046_admin_game_catalog.sql','0101_private_center_publishing.sql','0116_greedybaby.sql']){
   schema.exec(await readFile(new URL('../../cloudflare/migrations/'+name,import.meta.url),'utf8'));
 }
 schema.prepare('INSERT INTO sharika_users(public_no,auth_uid,name,birthdate,minor,coins) VALUES(?,?,?,?,?,?)')
   .run(10000001,'fixture','Test','1990-01-01',0,1000);
 schema.close();
 const db=database(path,{readOnly:false});
 const opts={db,uid:'fixture',cors:{},reply:(body,status)=>Response.json(body,{status:status||200}),
   fail:(error,status)=>Response.json({error},{status})};
 const now=Date.now(),round=Math.floor(now/36000);
 // Set wall-clock boundaries around the test even when invoked during the reveal phase.
 await db.prepare('INSERT INTO sharika_greedybaby_rounds(id,round_no,starts_ms,bet_closes_ms,result_ms,closes_ms,seed_hex,commit_sha256) VALUES(?,?,?,?,?,?,?,?)')
  .bind('greedybaby:'+round,round,now-1000,now+5000,now+7000,now+8000,'aa'.repeat(32),'bb'.repeat(32)).run();
 const payload={stakes:[100,0,0,0,0,0,0,0],round_no:round,request_id:'recovery-test-0001'};
 const bet=()=>handleGreedyBaby({...opts,action:'bet',request:new Request('http://localhost/bet',{method:'POST',body:JSON.stringify(payload)})});
 const clock=Date.now;
 try{
  Date.now=()=>round*36000+1000;
  assert.equal((await bet()).status,201);
  assert.equal((await (await bet()).json()).duplicate,true);
 }finally{Date.now=clock;}
 assert.equal((await db.prepare('SELECT coins FROM sharika_users WHERE auth_uid=?').bind('fixture').first()).coins,900);
 await assert.rejects(db.batch([db.prepare('UPDATE sharika_users SET coins=0'),db.prepare('INSERT INTO missing VALUES(1)')]));
 assert.equal((await db.prepare('SELECT coins FROM sharika_users').first()).coins,900);
 db.close();
 const key='studio/00000000-0000-0000-0000-000000000001.mp4';
 await mediaBucket(root,false).put(key,new Uint8Array([1,2,3,4]),{httpMetadata:{contentType:'video/mp4'}});
 const server=start({VPS_DATABASE:path,VPS_MEDIA_DIR:root,PUBLIC_ORIGIN:'http://localhost',PORT:0,FIREBASE_PROJECT_ID:'fixture'});
 await once(server,'listening');
 try{
  const url='http://127.0.0.1:'+server.address().port;
  assert.equal((await (await fetch(url+'/health')).json()).ok,true);
  const media=await fetch(url+'/api/v1/media/'+key.slice(7),{headers:{range:'bytes=1-2'}});
  assert.equal(media.status,206);
  assert.deepEqual([...new Uint8Array(await media.arrayBuffer())],[2,3]);
  assert.equal((await fetch(url+'/api/v1/me')).status,401);
  assert.equal((await fetch(url+'/api/v1/original-games/greedybaby/bet',{method:'POST'})).status,503);
 }finally{await new Promise(resolve=>server.close(resolve));}
});
