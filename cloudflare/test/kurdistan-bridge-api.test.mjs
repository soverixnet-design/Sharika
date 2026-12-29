import test from 'node:test';
import assert from 'node:assert/strict';
import {GDCourse,GDEngine} from '../src/kurdistan-bridge-engine.mjs';
import {handleKurdistanBridgeRequest} from '../src/kurdistan-bridge-api.mjs';

class FakeDb{
  constructor(){this.runs=new Map();this.sql=[];}
  prepare(sql){
    const db=this;db.sql.push(sql);
    return {all:async()=>({results:[]}),bind(...args){
      return {
        first:async()=>{
          if(sql.includes('SELECT status,minor FROM sharika_users'))return {status:'active',minor:0};
          if(sql.includes('SELECT COUNT(*) AS n FROM sharika_kurdistan_bridge_runs'))return {n:0};
          if(sql.includes('SELECT * FROM sharika_kurdistan_bridge_runs WHERE run_id=?'))return db.runs.get(args[0])||null;
          if(sql.includes('SELECT server_score AS score'))return null;
          if(sql.includes('SELECT COUNT(*) AS n FROM ('))return {n:0};
          return null;
        },
        all:async()=>({results:[]}),
        run:async()=>{
          if(sql.startsWith('INSERT INTO sharika_kurdistan_bridge_runs')){
            const [runId,uid,build,seedHex]=args;
            db.runs.set(runId,{run_id:runId,user_uid:uid,build,seed_hex:seedHex,
              status:'started',expires_at:new Date(Date.now()+180000).toISOString().slice(0,19).replace('T',' ')});
            return {meta:{changes:1}};
          }
          if(sql.includes("SET status='rejected'")){
            const row=db.runs.get(args[0]);if(row)Object.assign(row,{status:'rejected'});
            return {meta:{changes:row?1:0}};
          }
          if(sql.includes("SET status='verified'")){
            const [trace,hash,distance,gems,score,runId,uid]=args;
            const row=db.runs.get(runId);
            if(!row||row.user_uid!==uid||row.status!=='started')return {meta:{changes:0}};
            Object.assign(row,{status:'verified',input_trace_json:trace,input_sha256:hash,
              server_distance:distance,server_gems:gems,server_score:score,reward_coins:0});
            return {meta:{changes:1}};
          }
          return {meta:{changes:0}};
        }
      };
    }};
  }
}
function responseHelpers(){
  return {
    reply:(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json'}}),
    fail:(error,status=400)=>new Response(JSON.stringify({ok:false,error}),{status,headers:{'content-type':'application/json'}})
  };
}
function completedTrace(seed){
  const game=GDEngine.create(GDCourse.create(seed)),trace=[];
  while(!game.done&&trace.length<10800){
    const sample={dt:1/60,u2:0,jump:false};
    trace.push(sample);
    game.update(sample.dt,{u:0,u2:sample.u2,jump:sample.jump});
  }
  assert.equal(game.done,true,'neutral deterministic run should reach a terminal state');
  return trace;
}

test('Kurdistan Bridge start issues a server seed and creates an owned expiring run',async()=>{
  const db=new FakeDb(),h=responseHelpers();
  const response=await handleKurdistanBridgeRequest({
    request:new Request('https://api.test/api/v1/original-games/kurdistanbridge/start',{
      method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({build:'kb-1'})
    }),db,uid:'firebase-user-1',action:'start',...h
  });
  const body=await response.json();
  assert.equal(response.status,201);
  assert.equal(body.ok,true);
  assert.match(body.runId,/^[0-9a-f-]{36}$/i);
  assert.ok(Number.isInteger(body.seed)&&body.seed>0);
  assert.equal(body.entry,0);
  assert.equal(db.runs.get(body.runId).status,'started');
});

test('Kurdistan Bridge end stores replayed server score, ignores client totals and is idempotent',async()=>{
  const db=new FakeDb(),h=responseHelpers(),seed=123456,trace=completedTrace(seed);
  const runId='12345678-1234-4234-8234-123456789abc';
  db.runs.set(runId,{run_id:runId,user_uid:'firebase-user-1',build:'kb-1',
    seed_hex:seed.toString(16).padStart(8,'0')+'0'.repeat(56),status:'started',
    expires_at:new Date(Date.now()+180000).toISOString().slice(0,19).replace('T',' ')});
  const invoke=()=>handleKurdistanBridgeRequest({
    request:new Request('https://api.test/api/v1/original-games/kurdistanbridge/end',{
      method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify({runId,trace,distance:999999,coins:999999,score:999999})
    }),db,uid:'firebase-user-1',action:'end',...h
  });
  const first=await invoke(),body=await first.json();
  assert.equal(first.status,200);
  assert.equal(body.accepted,true);
  assert.notEqual(body.score,999999);
  assert.equal(body.reward,0);
  assert.equal(db.runs.get(runId).status,'verified');
  assert.ok(db.runs.get(runId).input_sha256);
  assert.equal(db.sql.some(sql=>sql.includes('sharika_wallet_ledger')),false);
  const second=await invoke(),duplicate=await second.json();
  assert.equal(duplicate.duplicate,true);
  assert.equal(duplicate.score,body.score);
});

test('Kurdistan Bridge rejects incomplete runs and closes them without credit',async()=>{
  const db=new FakeDb(),h=responseHelpers(),seed=7,trace=completedTrace(seed).slice(0,30);
  const runId='abcdefab-cdef-4abc-8def-abcdefabcdef';
  db.runs.set(runId,{run_id:runId,user_uid:'firebase-user-2',build:'kb-1',
    seed_hex:seed.toString(16).padStart(8,'0')+'0'.repeat(56),status:'started',
    expires_at:new Date(Date.now()+180000).toISOString().slice(0,19).replace('T',' ')});
  const response=await handleKurdistanBridgeRequest({
    request:new Request('https://api.test/api/v1/original-games/kurdistanbridge/end',{
      method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({runId,trace})
    }),db,uid:'firebase-user-2',action:'end',...h
  });
  const body=await response.json();
  assert.equal(response.status,422);
  assert.equal(body.error,'run_not_finished');
  assert.equal(db.runs.get(runId).status,'rejected');
});
