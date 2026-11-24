import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {handleStaffAdmin} from '../src/staff.mjs';

test('only Super Admin can debit the staging main wallet, once, within available funds',async()=>{
  const sql=new DatabaseSync(':memory:');
  sql.exec(readFileSync(new URL('../migrations/0001_initial.sql',import.meta.url),'utf8'));
  sql.exec("INSERT INTO sharika_users(public_no,auth_uid,name,birthdate,minor,coins) VALUES(10000001,'admin','Admin','2000',0,0),(10000002,'member','Member','2000',0,100);"+
    "CREATE TABLE sharika_special_ids(auth_uid TEXT,special_id TEXT,expires_at TEXT)");
  const DB={
    prepare(query){return {bind(...args){return {query,args,first:()=>sql.prepare(query).get(...args)};}};},
    batch(statements){
      sql.exec('BEGIN');
      try{
        const results=statements.map(({query,args})=>query.startsWith('SELECT')?
          {results:sql.prepare(query).all(...args)}:{meta:sql.prepare(query).run(...args)});
        sql.exec('COMMIT');return results;
      }catch(error){sql.exec('ROLLBACK');throw error;}
    }
  };
  const run=(coins,role='super',request_id='staging-debit-test-1')=>handleStaffAdmin({
    actor:{role},uid:'admin',operation:'wallet/debit',env:{DB},
    request:new Request('https://example.test',{method:'POST',body:JSON.stringify({
      coins,request_id,reason:'QA correction',target_public_id:'10000002',expected_recipient_id:'10000002'
    })}),reply:(data,status)=>({data,status}),fail:(error,status)=>({error,status})
  });
  assert.equal((await run(25,'staff')).status,403);
  assert.equal((await run(25)).data.balance_after,75);
  assert.equal((await run(25)).data.duplicate,true);
  assert.equal((await run(30)).error,'idempotency_conflict');
  assert.equal((await run(200,'super','staging-debit-test-2')).status,409);
  assert.equal(sql.prepare("SELECT coins FROM sharika_users WHERE auth_uid='member'").get().coins,75);
  assert.equal(sql.prepare('SELECT count(*) AS count FROM sharika_admin_audit').get().count,1);
  sql.close();
});
