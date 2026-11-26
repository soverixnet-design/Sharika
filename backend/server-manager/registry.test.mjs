import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createRegistry} from './registry.mjs';
test('registry persists changes and audit in the same transaction',()=>{
 const db=new DatabaseSync(':memory:');
 try{
 db.exec(readFileSync(new URL('./schema.sql',import.meta.url),'utf8'));
 const r=createRegistry(db);
 const s=r.register({id:'node1',host:'192.0.2.1',services:['api','voice']},'admin');
 assert.equal(r.list().length,1);
 assert.deepEqual(r.get(s.id),s);
 assert.throws(()=>r.register({id:'node1',host:'192.0.2.2',services:['api']},'admin'));
 assert.throws(()=>r.change(s.id,'ACTIVE',{expectedRevision:0},'admin'));
 assert.equal(r.get(s.id).state,'REGISTERED');
 const n=r.change(s.id,'PROVISIONING',{expectedRevision:0},'admin');
 assert.equal(n.revision,1);
 assert.throws(()=>r.change(s.id,'VERIFYING',{expectedRevision:0},'admin'));
 assert.equal(db.prepare('SELECT count(*) AS n FROM server_manager_audit').get().n,2);
 }finally{db.close();}
});
