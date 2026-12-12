import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {handleVirtualLuckyBoxApp} from '../src/lucky-box.mjs';

function fixture(){
  const sqlite=new DatabaseSync(':memory:');
  const folder=new URL('../migrations/',import.meta.url);
  for(const name of readdirSync(folder).filter(file=>file.endsWith('.sql')).sort())
    sqlite.exec(readFileSync(new URL(name,folder),'utf8'));
  sqlite.prepare('INSERT INTO sharika_users'+
    '(public_no,auth_uid,name,birthdate,minor,coins) VALUES(?,?,?,?,?,?)')
    .run(10000001,'person-0','Person 0','2000-01-01',0,5000);
  const db={
    prepare(sql){let params=[];
      const stmt={bind(...values){params=values;return stmt;},
        async first(){return sqlite.prepare(sql).get(...params)||null;},
        async all(){return {results:sqlite.prepare(sql).all(...params)};},
        async run(){const result=sqlite.prepare(sql).run(...params);
          return {meta:{changes:result.changes,last_row_id:Number(result.lastInsertRowid)}};}};
      return stmt;
    },
    async batch(statements){sqlite.exec('BEGIN IMMEDIATE');
      try{const list=[];for(const stmt of statements)list.push(await stmt.run());
        sqlite.exec('COMMIT');return list;}
      catch(error){sqlite.exec('ROLLBACK');throw error;}}
  };
  const reply=(value,status=200)=>Response.json(value,{status});
  const fail=(code,status)=>reply({error:code},status);
  const readBody=async request=>await request.json();
  const call=async(path,method='GET',payload=null)=>{
    const request=new Request('https://play.example/api/v1'+path,{
      method,...(payload===null?{}:{body:JSON.stringify(payload)})});
    const response=await handleVirtualLuckyBoxApp({request,db,uid:'person-0',
      path:'/api/v1'+path,readBody,reply,fail,cors:{}});
    return {status:response.status,data:await response.json()};
  };
  return {sqlite,db,call};
}

test('virtual Lucky Box state is practice points only, never coins',async()=>{
  const {sqlite,call}=fixture();
  try{
    const state=await call('/lucky-box');
    assert.equal(state.status,200);
    assert.equal(state.data.virtual_only,true);
    assert.equal(state.data.enabled,true);
    assert.equal(state.data.ready,true);
    assert.equal(state.data.practice_points,100);
    assert.equal(state.data.cooldown_ms,2*60*60*1000);
    assert.equal('coin_reward' in state.data,false);
    assert.deepEqual(state.data.history,[]);
  }finally{sqlite.close();}
});

test('virtual Lucky Box open awards practice points and never touches the wallet',async()=>{
  const {sqlite,call}=fixture();
  try{
    const open=await call('/lucky-box/open','POST',{request_id:'virtual-box-open-1'});
    assert.equal(open.status,201);
    assert.equal(open.data.virtual_only,true);
    assert.equal(open.data.opened,true);
    assert.equal(open.data.duplicate,false);
    assert.equal(open.data.practice_points,100);
    assert.equal('coins' in open.data,false);
    assert.equal('reward' in open.data,false);
    // No wallet movement, no coin claim rows, no ledger rows.
    assert.equal(sqlite.prepare('SELECT coins FROM sharika_users WHERE auth_uid=?')
      .get('person-0').coins,5000);
    assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM sharika_wallet_ledger').get().n,0);
    assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM sharika_lucky_box_claims').get().n,0);
    assert.equal(sqlite.prepare(
      'SELECT practice_points FROM sharika_virtual_lucky_box_claims WHERE request_id=?')
      .get('virtual-box-open-1').practice_points,100);
    // Second open inside the 2-hour cooldown is refused.
    const again=await call('/lucky-box/open','POST',{request_id:'virtual-box-open-2'});
    assert.equal(again.status,429);
    assert.equal(again.data.virtual_only,true);
    assert.equal(again.data.error,'lucky_box_cooldown');
    // Replaying the first request_id is a duplicate, not a second award.
    const replay=await call('/lucky-box/open','POST',{request_id:'virtual-box-open-1'});
    assert.equal(replay.status,200);
    assert.equal(replay.data.duplicate,true);
    assert.equal(replay.data.practice_points,100);
    assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM sharika_virtual_lucky_box_claims')
      .get().n,1);
  }finally{sqlite.close();}
});

test('virtual Lucky Box rejects a malformed request id',async()=>{
  const {sqlite,call}=fixture();
  try{
    const bad=await call('/lucky-box/open','POST',{request_id:'short'});
    assert.equal(bad.status,400);
    assert.equal(bad.data.virtual_only,true);
    assert.equal(bad.data.error,'invalid_lucky_box_request');
  }finally{sqlite.close();}
});
