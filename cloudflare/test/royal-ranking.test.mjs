import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync,existsSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {readGiftRankings} from '../src/admin.mjs';

function stagedRankDB(){
  // Use the actual migration chain and SQLite SQL engine, not fabricated
  // leaderboard rows; cosmetic joins/constraints must genuinely work.
  const sqlite=new DatabaseSync(':memory:');
  sqlite.exec('CREATE TABLE d1_migrations(id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT UNIQUE,applied_at TEXT)');
  const folder=new URL('../migrations/',import.meta.url);
  for(const name of readdirSync(folder).filter(x=>x.endsWith('.sql')).sort())
    sqlite.exec(readFileSync(new URL(name,folder),'utf8'));
  sqlite.prepare(
    'INSERT INTO sharika_users(public_no,auth_uid,name,birthdate,minor,coins,frame_style,medal_style) '+
    "VALUES(10000008,'royal-user','Real rank user','2000-01-01',0,9000,'vip7','bronze')"
  ).run();
  // Verified equipment must also have a corresponding ownership record.
  sqlite.prepare("INSERT INTO sharika_cosmetic_inventory(auth_uid,item_id,source,request_id) "+
    "VALUES('royal-user','frame_style:royal-gold','admin_grant','ranking-frame-001')").run();
  sqlite.prepare("INSERT INTO sharika_cosmetic_inventory(auth_uid,item_id,source,request_id) "+
    "VALUES('royal-user','medal_style:gold','admin_grant','ranking-medal-001')").run();
  sqlite.prepare(
    "INSERT INTO sharika_cosmetic_equipped(auth_uid,kind,item_id) "+
    "VALUES('royal-user','frame_style','frame_style:royal-gold')"
  ).run();
  sqlite.prepare(
    "INSERT INTO sharika_cosmetic_equipped(auth_uid,kind,item_id) "+
    "VALUES('royal-user','medal_style','medal_style:gold')"
  ).run();
  const d1={
    prepare(sql){
      return {bind(...args){
        return {async all(){return {results:sqlite.prepare(sql).all(...args)}}};
      }};
    }
  };
  return {sqlite,d1};
}

test('actual D1 recharge leader returns server-equipped gold frame and medal',async()=>{
  const {sqlite,d1}=stagedRankDB();
  try{
    sqlite.prepare(
      "INSERT INTO sharika_wallet_ledger(auth_uid,currency,delta,balance_after,reason,request_id) "+
      "VALUES('royal-user','coins',9000,9000,'seller_recharge','ranking-recharge-001')"
    ).run();
    const data=await readGiftRankings(d1,'daily','recharge');
    assert.equal(data.leaders.length,1);
    assert.deepEqual(data.leaders[0].public_id,'10000008');
    assert.equal(data.leaders[0].total,9000);
    assert.equal(data.leaders[0].frame_style,'royal-gold');
    assert.equal(data.leaders[0].medal_style,'gold');
    assert.equal(data.source,'verified_recharge_ledger');
    // Explicit unequip must not resurrect an older legacy frame/medal.
    sqlite.prepare("UPDATE sharika_cosmetic_equipped SET item_id=NULL "+
      "WHERE auth_uid='royal-user' AND kind IN ('frame_style','medal_style')").run();
    const removed=await readGiftRankings(d1,'daily','recharge');
    assert.equal(removed.leaders[0].frame_style,'');
    assert.equal(removed.leaders[0].medal_style,'');
  }finally{sqlite.close();}
});

test('Lucky leaderboard uses settled gift outcomes, never Recharge wallet totals',async()=>{
  const {sqlite,d1}=stagedRankDB();
  try{
    sqlite.prepare(
      "INSERT INTO sharika_rooms(id,owner_id,name) "+
      "VALUES('10000008','royal-user','Royal room')"
    ).run();
    const gift=sqlite.prepare(
      "INSERT INTO sharika_gifts(name,tab,price_coins,active) "+
      "VALUES('Lucky star',2,300,1)"
    ).run();
    const transaction=sqlite.prepare(
      "INSERT INTO sharika_gift_transactions(sender_uid,room_id,gift_id,quantity,"+
      "recipient_ids_json,total_coins,request_id) VALUES(?,?,?,?,?,?,?)"
    ).run('royal-user','10000008',gift.lastInsertRowid,1,'["10000008"]',
      300,'rank-lucky-test-0001');
    sqlite.prepare(
      "INSERT INTO sharika_lucky_gift_outcomes(transaction_id,sender_uid,payout_coins,"+
      "max_multiplier,rolls_json) VALUES(?,?,?,?,?)"
    ).run(transaction.lastInsertRowid,'royal-user',1500,5,'[5]');
    const lucky=await readGiftRankings(d1,'daily','lucky');
    assert.equal(lucky.kind,'lucky');
    assert.equal(lucky.source,'verified_lucky_gift_payouts');
    assert.equal(lucky.leaders[0].total,1500);
    assert.equal(lucky.leaders[0].frame_style,'royal-gold');
    assert.equal(lucky.leaders[0].medal_style,'gold');
    const recharge=await readGiftRankings(d1,'daily','recharge');
    assert.equal(recharge.leaders.length,0,'Lucky payout must never appear as recharge');
  }finally{sqlite.close();}
});

test('Games leaderboard totals only verified game-win ledger credits',async()=>{
  const {sqlite,d1}=stagedRankDB();
  try{
    sqlite.prepare("INSERT INTO sharika_wallet_ledger(auth_uid,currency,delta,balance_after,reason,request_id) "+
      "VALUES('royal-user','coins',4300,4300,'game_win','rank-games-won-001')").run();
    sqlite.prepare("INSERT INTO sharika_wallet_ledger(auth_uid,currency,delta,balance_after,reason,request_id) "+
      "VALUES('royal-user','coins',2000,6300,'fruit_royale_win','rank-games-won-002')").run();
    sqlite.prepare("INSERT INTO sharika_wallet_ledger(auth_uid,currency,delta,balance_after,reason,request_id) "+
      "VALUES('royal-user','coins',9000,15300,'seller_recharge','rank-games-not-win')").run();
    sqlite.prepare("INSERT INTO sharika_wallet_ledger(auth_uid,currency,delta,balance_after,reason,request_id) "+
      "VALUES('royal-user','coins',700,16000,'greedybaby_win','rank-games-baby-001')").run();
    const games=await readGiftRankings(d1,'daily','games');
    assert.equal(games.leaders[0].total,7000);
    assert.equal(games.source,'verified_game_win_ledger');
  }finally{sqlite.close();}
});

test('Noble leaderboard excludes non-Noble gifts and expired Noble memberships',async()=>{
  const {sqlite,d1}=stagedRankDB();
  try{
    sqlite.prepare("INSERT INTO sharika_rooms(id,owner_id,name) VALUES('10000008','royal-user','Royal room')").run();
    sqlite.prepare("INSERT INTO sharika_room_members(room_id,user_id,role) VALUES('10000008','royal-user','owner')").run();
    const gift=sqlite.prepare("INSERT INTO sharika_gifts(name,tab,price_coins,active) "+
      "VALUES('Royal rose',0,120,1)").run();
    const transaction=sqlite.prepare("INSERT INTO sharika_gift_transactions("+
      "sender_uid,room_id,gift_id,quantity,recipient_ids_json,total_coins,request_id) "+
      "VALUES(?,?,?,?,?,?,?)").run('royal-user','10000008',gift.lastInsertRowid,1,
      '["10000008"]',120,'noble-ranking-transaction');
    sqlite.prepare("INSERT INTO sharika_gift_events("+
      "transaction_id,room_id,sender_uid,recipient_uid,gift_id,quantity,price_coins) "+
      "VALUES(?,?,?,?,?,?,?)").run(transaction.lastInsertRowid,'10000008','royal-user',
      'royal-user',gift.lastInsertRowid,1,120);
    assert.equal((await readGiftRankings(d1,'daily','noble')).leaders.length,0);
    const now=Date.now();
    sqlite.prepare('INSERT INTO sharika_premium_memberships(auth_uid,tier,source,starts_at_ms,expires_at_ms) '+
      "VALUES('royal-user','noble','admin',?,?)").run(now-1000,now+86400000);
    const active=await readGiftRankings(d1,'daily','noble');
    assert.equal(active.leaders[0].total,120);
    assert.equal(active.source,'active_noble_settled_gifts');
    sqlite.prepare("UPDATE sharika_premium_memberships SET expires_at_ms=? WHERE auth_uid='royal-user'").run(now-1);
    assert.equal((await readGiftRankings(d1,'daily','noble')).leaders.length,0);
  }finally{sqlite.close();}
});

test('previous UTC week champions are read-only verified ledger results',async()=>{
  const {sqlite,d1}=stagedRankDB();
  try{
    const now=new Date();
    const monday=Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate()-
      (now.getUTCDay()+6)%7);
    const prior=new Date(monday-6*86400000).toISOString().slice(0,19).replace('T',' ');
    sqlite.prepare('INSERT INTO sharika_wallet_ledger '+
      '(auth_uid,currency,delta,balance_after,reason,request_id,created_at) '+
      'VALUES(?,?,?,?,?,?,?)').run('royal-user','coins',1200,10200,
      'seller_recharge','previous-week-champions-001',prior);
    const previous=await readGiftRankings(d1,'weekly','recharge',1);
    assert.equal(previous.leaders.length,1);
    assert.equal(previous.leaders[0].total,1200);
    assert.equal(new Date(previous.end_at).getTime(),monday);
    const current=await readGiftRankings(d1,'weekly','recharge');
    assert.equal(current.leaders.length,0,'last week never leaks into current week');
    assert.equal(await readGiftRankings(d1,'daily','recharge',1),null);
    assert.equal(await readGiftRankings(d1,'weekly','recharge',2),null);
  }finally{sqlite.close();}
});

test('selected Royal Champions design has real assets, server prizes and historical view',()=>{
  const root=new URL('../../',import.meta.url);
  const ui=readFileSync(new URL('android-staging/staging-connection.js',root),'utf8');
  const css=readFileSync(new URL('app/royal-ranking-v2.css',root),'utf8');
  const java=readFileSync(new URL(
    'android-staging/app/src/main/java/com/soverixnet/sharika/SharikaActivity.java',root),'utf8');
  const gradle=readFileSync(new URL('android-staging/app/build.gradle',root),'utf8');
  assert.ok(existsSync(new URL('app/royal-ranking-podium.webp',root)));
  assert.match(gradle,/from\(rootProject\.file\('\.\.\/app\/royal-ranking-podium\.webp'\)\)/);
  assert.match(gradle,/royal-ranking-v2\.css/);
  assert.match(css,/royal-ranking-podium\.webp/);
  assert.match(ui,/ensureRoyalRankNavigation\(rankView\)/);
  assert.match(ui,/openRoyalRankingRewardCenter\(\)/);
  assert.match(ui,/sh-rank-reward-box/);
  assert.match(ui,/api\('GET','\/rankings\/rewards\?kind='/);
  assert.match(ui,/api\('GET','\/bonds\/rewards'\)/);
  assert.match(ui,/week_offset=1/);
  assert.match(ui,/Previous-week ranking period could not be verified/);
  assert.match(ui,/Prize previews are not payout receipts/);
  assert.match(java,/week_offset=1/);
  // Only a completed CP award batch may create a paid-prize badge. A
  // verified previous-week position alone is not a payout receipt.
  assert.match(ui,/const paid=!!board\.last_week\?\.awarded&&!!pair\.reward/);
  assert.match(ui,/Awarded · /);
  assert.match(ui,/No prize awarded/);
  assert.match(ui,/Ranking position only · Not a payment receipt/);
  assert.match(ui,/Frame: /);
  assert.match(ui,/Medal: /);
  assert.doesNotMatch(ui,/Royal Champions fake users/);
});

test('original ranking UI uses a real 3-place podium and equipped profile media',()=>{
  const source=readFileSync(new URL('../../android-staging/staging-connection.js',import.meta.url),'utf8');
  const bridge=readFileSync(new URL(
    '../../android-staging/app/src/main/java/com/soverixnet/sharika/SharikaActivity.java',import.meta.url),'utf8');
  assert.match(source,/0:\{kind:'lucky'/);
  assert.match(source,/6:\{kind:'recharge'/);
  assert.match(bridge,/kind=\(lucky\|rich\|charm\|room\|noble\|games\|recharge\)/);
  assert.match(source,/leaders\.slice\(0,3\)/);
  assert.match(source,/leaders\.slice\(3\)/);
  assert.match(source,/sh-royal-podium-card/);
  assert.match(source,/const frame=frameArt\(leader\.frame_style\)/);
  assert.match(source,/const medal=medalArt\(leader\.medal_style\)/);
  assert.match(source,/function decorateVerifiedPublicProfile\(root,person\)/);
  assert.match(source,/paintVerifiedProfileFrame\(root\.querySelector\('\.pfh \.pavw'\),person\)/);
  assert.match(source,/decorateVerifiedPublicProfile\(root,person\)/);
  assert.match(source,/inboxPeople=new Map/);
  assert.match(source,/No demo users or/);
});
