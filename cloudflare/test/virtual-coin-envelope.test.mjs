import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {handleVirtualCoinEnvelope,settleExpiredVirtualCoinPackets}
  from '../src/coin-envelope.mjs';

function fixture(){
  const sqlite=new DatabaseSync(':memory:');
  const folder=new URL('../migrations/',import.meta.url);
  for(const name of readdirSync(folder).filter(file=>file.endsWith('.sql')).sort())
    sqlite.exec(readFileSync(new URL(name,folder),'utf8'));
  const users=[['person-0',10000001,'Sender',10000],
    ['person-1',10000002,'Guest One',0],['person-2',10000003,'Guest Two',0]];
  for(const [uid,no,name,coins] of users)
    sqlite.prepare('INSERT INTO sharika_users'+
      '(public_no,auth_uid,name,birthdate,minor,coins) VALUES(?,?,?,?,?,?)')
      .run(no,uid,name,'2000-01-01',0,coins);
  sqlite.prepare("INSERT INTO sharika_rooms(id,owner_id,name) VALUES('10000001','person-0','Test Room')").run();
  for(const [uid] of users)
    sqlite.prepare("INSERT INTO sharika_room_members(room_id,user_id) VALUES('10000001',?)")
      .run(uid);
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
  const call=async(uid,method='GET',payload=null,actor={minor:false})=>{
    const request=new Request(
      'https://play.example/api/v1/rooms/10000001/tools/coin-envelope',{
        method,...(payload===null?{}:{body:JSON.stringify(payload)})});
    const response=await handleVirtualCoinEnvelope({request,db,uid,
      roomId:'10000001',actor,readBody,reply,fail,cors:{}});
    return {status:response.status,data:await response.json()};
  };
  const balance=uid=>sqlite.prepare(
    'SELECT practice_coins FROM sharika_virtual_balances WHERE auth_uid=?')
    .get(uid)?.practice_coins||0;
  const walletSum=()=>sqlite.prepare('SELECT SUM(coins) AS n FROM sharika_users').get().n;
  const ledgerCount=()=>sqlite.prepare('SELECT COUNT(*) AS n FROM sharika_wallet_ledger').get().n;
  return {sqlite,db,call,balance,walletSum,ledgerCount};
}

test('virtual Coin Lucky Bag state is practice-only with no packet',async()=>{
  const {sqlite,call}=fixture();
  try{
    const state=await call('person-0');
    assert.equal(state.status,200);
    assert.equal(state.data.virtual_only,true);
    assert.equal(state.data.enabled,true);
    assert.equal(state.data.practice_only,true);
    assert.equal(state.data.state,null);
    assert.equal(state.data.practice_balance,0);
  }finally{sqlite.close();}
});

test('virtual packet send debits practice balance, claims credit it, wallet untouched',async()=>{
  const {sqlite,call,balance,walletSum,ledgerCount}=fixture();
  try{
    const send=await call('person-0','POST',{action:'send',request_id:'virtual-packet-0001',
      amount:500,recipient_count:2,mode:'ordinary',message:'Good luck!'});
    assert.equal(send.status,201);
    assert.equal(send.data.virtual_only,true);
    assert.equal(send.data.action,'send');
    assert.equal(send.data.state.amount,500);
    assert.equal(send.data.state.practice_only,true);
    // One-time 1,000 practice-coin grant minus the 500 packet.
    assert.equal(balance('person-0'),500);
    assert.equal(send.data.practice_balance,500);
    assert.equal(walletSum(),10000);
    assert.equal(ledgerCount(),0);
    // Claims open 5 s after send; backdate the packet so it can be claimed.
    const now=Date.now();
    sqlite.prepare('UPDATE sharika_virtual_packets SET created_at_ms=?,opens_at_ms=?,expires_at_ms=? WHERE packet_id=?')
      .run(now-60000,now-55000,now+3540000,'virtual-packet-0001');
    const claim1=await call('person-1','POST',{action:'claim',request_id:'virtual-claim-00001',
      packet_id:'virtual-packet-0001'});
    assert.equal(claim1.status,201);
    assert.equal(claim1.data.virtual_only,true);
    assert.equal(claim1.data.self.points,250);
    assert.equal(balance('person-1'),250);
    const claim2=await call('person-2','POST',{action:'claim',request_id:'virtual-claim-00002',
      packet_id:'virtual-packet-0001'});
    assert.equal(claim2.status,201);
    assert.equal(claim2.data.self.points,250);
    assert.equal(balance('person-2'),250);
    assert.equal(balance('person-0'),500);
    assert.equal(walletSum(),10000);
    assert.equal(ledgerCount(),0);
    // Sender cannot claim their own packet.
    const own=await call('person-0','POST',{action:'claim',request_id:'virtual-claim-00003',
      packet_id:'virtual-packet-0001'});
    assert.equal(own.status,403);
    // Replaying a claim request_id is a duplicate, not a second credit.
    const replay=await call('person-1','POST',{action:'claim',request_id:'virtual-claim-00001',
      packet_id:'virtual-packet-0001'});
    assert.equal(replay.status,200);
    assert.equal(replay.data.duplicate,true);
    assert.equal(balance('person-1'),250);
  }finally{sqlite.close();}
});

test('virtual packet caps amount at 1,000 and enforces the practice balance',async()=>{
  const {sqlite,call}=fixture();
  try{
    const over=await call('person-0','POST',{action:'send',request_id:'virtual-packet-0002',
      amount:1001,recipient_count:1,mode:'ordinary'});
    assert.equal(over.status,400);
    assert.equal(over.data.virtual_only,true);
    const send=await call('person-0','POST',{action:'send',request_id:'virtual-packet-0003',
      amount:1000,recipient_count:1,mode:'ordinary'});
    assert.equal(send.status,201);
    // Claim the packet so it completes (sender balance stays 0) and a second
    // send reaches the balance check instead of the active-packet check.
    const now=Date.now();
    sqlite.prepare('UPDATE sharika_virtual_packets SET created_at_ms=?,opens_at_ms=?,expires_at_ms=? WHERE packet_id=?')
      .run(now-60000,now-55000,now+3540000,'virtual-packet-0003');
    const claimed=await call('person-1','POST',{action:'claim',request_id:'virtual-claim-00004',
      packet_id:'virtual-packet-0003'});
    assert.equal(claimed.status,201);
    assert.equal(claimed.data.self.points,1000);
    // Balance is now 0; a second packet exceeds the practice balance.
    const broke=await call('person-0','POST',{action:'send',request_id:'virtual-packet-0004',
      amount:10,recipient_count:1,mode:'ordinary'});
    assert.equal(broke.status,409);
    assert.equal(broke.data.virtual_only,true);
    assert.equal(broke.data.error,'virtual_packet_insufficient_balance');
  }finally{sqlite.close();}
});

test('expired virtual packet refunds unclaimed practice coins to the sender',async()=>{
  const {sqlite,db,call,balance}=fixture();
  try{
    const send=await call('person-0','POST',{action:'send',request_id:'virtual-packet-0005',
      amount:400,recipient_count:2,mode:'ordinary'});
    assert.equal(send.status,201);
    assert.equal(balance('person-0'),600);
    const now=Date.now();
    sqlite.prepare('UPDATE sharika_virtual_packets SET created_at_ms=?,opens_at_ms=?,expires_at_ms=? WHERE packet_id=?')
      .run(now-3600001,now-3595001,now-1,'virtual-packet-0005');
    const settled=await settleExpiredVirtualCoinPackets(db,Date.now(),60);
    assert.deepEqual(settled,{attempted:1,refunded:1,errors:[]});
    assert.equal(balance('person-0'),1000);
    assert.equal(sqlite.prepare("SELECT status FROM sharika_virtual_packets WHERE packet_id=?")
      .get('virtual-packet-0005').status,'expired');
    // A second settle is a no-op: the refund is recorded exactly once.
    const again=await settleExpiredVirtualCoinPackets(db,Date.now(),60);
    assert.deepEqual(again,{attempted:0,refunded:0,errors:[]});
    assert.equal(balance('person-0'),1000);
  }finally{sqlite.close();}
});

test('virtual Coin Lucky Bag rejects minors like the real packet flow',async()=>{
  const {sqlite,call}=fixture();
  try{
    const minor=await call('person-0','POST',{action:'send',request_id:'virtual-packet-0006',
      amount:100,recipient_count:1,mode:'ordinary'},{minor:true});
    assert.equal(minor.status,403);
    assert.equal(minor.data.virtual_only,true);
    assert.equal(minor.data.error,'coin_packet_age_restricted');
  }finally{sqlite.close();}
});
