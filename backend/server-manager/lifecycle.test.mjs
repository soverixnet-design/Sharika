import test from 'node:test';
import assert from 'node:assert/strict';
import {registerServer,transition} from './lifecycle.mjs';
const start=()=>registerServer({id:'node1',host:'192.0.2.1',services:['api','voice']});
const step=(s,n,o={})=>transition(s,n,{expectedRevision:s.revision,...o});
test('registration rejects invalid roles and host',()=>{
 assert.throws(()=>registerServer({id:'x',host:'bad host',services:['api']}));
 assert.throws(()=>registerServer({id:'x',host:'example.com',services:['unknown']}));
});
test('activation requires verification and ordered transitions',()=>{
 let s=start();assert.throws(()=>step(s,'ACTIVE'));
 s=step(s,'PROVISIONING');s=step(s,'VERIFYING');
 assert.throws(()=>step(s,'READY'));
 s=step(s,'READY',{verified:true});s=step(s,'ACTIVE',{verified:true});
 assert.equal(s.state,'ACTIVE');
 assert.throws(()=>step(s,'DRAINING'));
 const peers=[{id:'node2',state:'ACTIVE',verified:true,services:['api','voice']}];
 s=step(s,'DRAINING',{healthyPeers:peers});
 assert.throws(()=>step(s,'DISABLED',{healthyPeers:peers}));
 assert.equal(step(s,'DISABLED',{healthyPeers:peers,drained:true}).state,'DISABLED');
});
test('stale revision rejected',()=>assert.throws(()=>transition(start(),'PROVISIONING',{expectedRevision:99})));
