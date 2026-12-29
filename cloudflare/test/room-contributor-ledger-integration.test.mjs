import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {activeSpecialSelect} from '../src/special-ids.mjs';
 
// Exercise the exact SQL expressions used by the authenticated room endpoint
// against the real migration schema; do not substitute a fake leaderboard.
const worker=readFileSync(new URL('../src/index.mjs',import.meta.url),'utf8');
function leaderboardSQL(kind){
  const endpoint=worker.indexOf("if (parts.length===5 && action==='contributors'");
  const begin=worker.indexOf("const fromSent=kind==='riches';",endpoint);
  const end=worker.indexOf('const [group,summary]=await Promise.all([',begin);
  assert.ok(endpoint>0&&begin>endpoint&&end>begin,
    'room contributor SQL must remain available inside verified endpoint');
  const expression=worker.slice(begin,end);
  // The extracted expression declares only fromSent, rowsQuery, totalQuery.
  return new Function('kind','activeSpecialSelect',
    expression+';return {rowsQuery,totalQuery};')(kind,activeSpecialSelect);
}
function realMigrationDB(){
  const db=new DatabaseSync(':memory:');
  db.exec('CREATE TABLE d1_migrations(id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT UNIQUE,applied_at TEXT)');
  const folder=new URL('../migrations/',import.meta.url);
  for(const name of readdirSync(folder).filter(x=>x.endsWith('.sql')).sort())
    db.exec(readFileSync(new URL(name,folder),'utf8'));
  for(const [public_no,uid,name] of [
    [10000031,'rank-sender','Actual sender'],
    [10000032,'rank-receiver','Actual receiver']]){
    db.prepare('INSERT INTO sharika_users '+
      '(public_no,auth_uid,name,birthdate,minor,coins) VALUES(?,?,?,?,0,?)')
      .run(public_no,uid,name,'2000-01-01',100000);
  }
  for(const [id,owner] of [
    ['10000031','rank-sender'],
    ['10000032','rank-receiver']]){
    db.prepare('INSERT INTO sharika_rooms(id,owner_id,name) VALUES(?,?,?)')
      .run(id,owner,'Verified QA room');
    // The real settled-gift trigger rejects a recipient who has not joined
    // this exact room. Recreate actual owner/listener membership before gifting.
    for(const uid of ['rank-sender','rank-receiver']){
      db.prepare('INSERT INTO sharika_room_members(room_id,user_id,role) VALUES(?,?,?)')
        .run(id,uid,uid===owner?'owner':'member');
    }
  }
  const gift=db.prepare('INSERT INTO sharika_gifts(name,tab,price_coins,active) '+
    "VALUES('Ranking QA Rose',0,250,1)").run();
  function record(roomId,cost,quantity,requestId){
    const transaction=db.prepare('INSERT INTO sharika_gift_transactions '+
      '(sender_uid,room_id,gift_id,quantity,recipient_ids_json,total_coins,request_id) '+
      'VALUES(?,?,?,?,?,?,?)')
      .run('rank-sender',roomId,gift.lastInsertRowid,quantity,
        '["10000032"]',cost,requestId);
    db.prepare('INSERT INTO sharika_gift_events '+
      '(transaction_id,room_id,sender_uid,recipient_uid,gift_id,quantity,price_coins) '+
      'VALUES(?,?,?,?,?,?,?)')
      .run(transaction.lastInsertRowid,roomId,'rank-sender','rank-receiver',
        gift.lastInsertRowid,quantity,cost/quantity);
  }
  record('10000031',500,2,'ranking-room-a-1');
  record('10000032',750,3,'ranking-room-b-2');
  return db;
}
test('Riches ranks actual gift transaction sender with canonical ID, isolated by room',()=>{
  const db=realMigrationDB();
  try{
    const {rowsQuery,totalQuery}=leaderboardSQL('riches');
    const leaders=db.prepare(rowsQuery).all('10000031','2000-01-01 00:00:00',0);
    assert.equal(leaders.length,1);
    assert.equal(leaders[0].sender_no,10000031);
    assert.equal(leaders[0].sender_name,'Actual sender');
    assert.equal(leaders[0].total,500);
    assert.equal(db.prepare(totalQuery).get('10000031','2000-01-01 00:00:00').total,500);
    assert.equal(db.prepare(rowsQuery).all('10000031','2000-01-01 00:00:00',30).length,0);
    assert.equal(db.prepare(rowsQuery).all('10000031','2999-01-01 00:00:00',0).length,0);
  }finally{db.close();}
});
test('Lucky room contributor mode ranks the verified gift recipient, never the sender',()=>{
  const db=realMigrationDB();
  try{
    const {rowsQuery,totalQuery}=leaderboardSQL('lucky');
    const leaders=db.prepare(rowsQuery).all('10000031','2000-01-01 00:00:00',0);
    assert.equal(leaders.length,1);
    assert.equal(leaders[0].sender_no,10000032);
    assert.equal(leaders[0].sender_name,'Actual receiver');
    assert.equal(leaders[0].total,500);
    assert.equal(db.prepare(totalQuery).get('10000031','2000-01-01 00:00:00').total,500);
    assert.equal(db.prepare(rowsQuery).all('10000032','2000-01-01 00:00:00',0)[0].total,750);
  }finally{db.close();}
});
test('room rank endpoints remain read-only with explicit user identity in results',()=>{
  assert.match(worker,/if\(!member\)return fail\('join_room_first',403,cors\)/);
  assert.match(worker,/rank:offset\+i\+1,name:row\.sender_name\|\|'Member'/);
  assert.match(worker,/public_id:publicId\(row\.sender_no\)/);
  assert.match(worker,/display_id:row\.special_id\|\|publicId\(row\.sender_no\)/);
  assert.match(worker,/const senderSpecialSelect=activeSpecialSelect\('u'\)/);
  assert.match(worker,/total_contribution_coins:Number\(summary\?\.total\)\|\|0/);
});
