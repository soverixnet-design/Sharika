import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {handleClub,settleClubWeeks,weeklyCoins,grantClubMonthlyRewards,settleClubMonthlyRewards} from '../src/clubs.mjs';
const d=new DatabaseSync(':memory:');
d.exec("CREATE TABLE sharika_users(auth_uid TEXT PRIMARY KEY,status,coins INTEGER,public_no INTEGER,name,pic TEXT,country TEXT,wealth_level INTEGER DEFAULT 0,charm_level INTEGER DEFAULT 0);CREATE TABLE sharika_wallet_ledger(auth_uid,currency,delta,balance_after,reason,request_id);CREATE TABLE sharika_gift_events(id INTEGER PRIMARY KEY,sender_uid,recipient_uid,gift_id,quantity,price_coins);CREATE TABLE sharika_gifts(id,tab);");
d.exec("CREATE TABLE sharika_cosmetics_catalog(id TEXT PRIMARY KEY,kind,name,art_key,price_coins,active);CREATE TABLE sharika_cosmetic_inventory(auth_uid,item_id,source,request_id,expires_at_ms,PRIMARY KEY(auth_uid,item_id));CREATE TABLE sharika_cosmetic_equipped(auth_uid,kind,item_id,equipped_at TEXT DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(auth_uid,kind));");
d.exec("CREATE TABLE sharika_admin_roles(auth_uid TEXT PRIMARY KEY,role TEXT);CREATE TABLE sharika_admin_audit(actor_id TEXT,action TEXT,details_json TEXT);");
d.exec(readFileSync(new URL('../migrations/0111_sharika_clubs.sql',import.meta.url),'utf8'));
d.exec(readFileSync(new URL('../migrations/0112_club_photo_and_soft_dissolve.sql',import.meta.url),'utf8'));
d.exec(readFileSync(new URL('../migrations/0113_sbf_verified_tag_grants.sql',import.meta.url),'utf8'));
d.exec(readFileSync(new URL('../migrations/0114_club_monthly_animated_cosmetics.sql',import.meta.url),'utf8'));
d.exec(readFileSync(new URL('../migrations/0115_club_monthly_auto_equip.sql',import.meta.url),'utf8'));

const db={prepare(sql){const make=(args)=>({bind:(...values)=>make(values),all:()=>({results:d.prepare(sql).all(...args)}),first:()=>d.prepare(sql).get(...args),run:()=>({meta:d.prepare(sql).run(...args)})});return make([]);},async batch(stmts){d.exec('BEGIN');try{const results=stmts.map(s=>s.run());d.exec('COMMIT');return results;}catch(e){d.exec('ROLLBACK');throw e;}}};
const call=(uid,action,body={})=>handleClub({uid,env:{DB:db},
  path:'/api/v1/clubs/'+action,
  request:{method:['home','sbf'].includes(action)?'GET':'POST',
    url:'https://sharika.example/api/v1/clubs/'+action+
      (action==='sbf'?'?user='+encodeURIComponent(String(body.user)):''),
    json:()=>body},
  reply:x=>x,fail:(reason,status)=>({reason,status})});
for(let i=1;i<=5;i++)d.prepare("insert into sharika_users(auth_uid,status,coins,public_no,name) values(?,'active',10000000,?,?)").run('u'+i,i,'name'+i);
const create={name:'Test',medal:'AA',announcement:'',key:'123456789012'};
assert((await call('u1','create',create)).created);
assert((await call('u1','create',create)).created);
assert.equal(d.prepare("SELECT COUNT(*) AS n FROM sharika_cosmetic_inventory WHERE auth_uid='u1' AND item_id LIKE '%:club-%'").get().n,2,
  'Club owner receives exactly two Bronze cosmetics');
assert.equal((await call('u1','home')).monthly_reward.tier,'bronze');
assert.equal(d.prepare("SELECT COUNT(*) AS n FROM sharika_cosmetic_equipped WHERE auth_uid='u1' AND item_id LIKE '%:club-%'").get().n,2,'Owner defaults to Club medal and frame');
assert((await call('u2','apply',{club:1})).pending);
assert.equal(d.prepare("SELECT COUNT(*) AS n FROM sharika_cosmetic_inventory WHERE auth_uid='u2'").get().n,0,
  'An application does not grant cosmetics');
assert((await call('u1','approve',{club:1,user:2})).updated);
assert.equal(d.prepare("SELECT COUNT(*) AS n FROM sharika_cosmetic_inventory WHERE auth_uid='u2'").get().n,2,
  'Approved member receives both Club cosmetics');
assert.equal(d.prepare("SELECT COUNT(*) AS n FROM sharika_cosmetic_equipped WHERE auth_uid='u2' AND item_id LIKE '%:club-%'").get().n,2,'New member sees Club cosmetics by default');
assert((await call('u1','promote',{club:1,user:2})).updated);
assert((await call('u2','invite',{club:1,user:3})).updated);
assert((await call('u3','accept',{club:1})).updated);
assert((await call('u3','demote',{club:1,user:2})).status===409);
assert((await call('u1','offer',{club:1,user:2})).updated);
assert((await call('u2','take',{club:1})).updated);
// Two real Clubs: a member already belonging to one Club cannot apply to another.
assert((await call('u4','create',{...create,name:'Other',key:'456789012345'})).created);
assert.equal((await call('u3','apply',{club:2})).reason,'already_in_club');
assert.equal((await call('u3','accept',{club:2})).reason,'already_in_club');
assert((await call('u5','apply',{club:2})).pending);
assert((await call('u5','apply',{club:2})).pending,'Repeated application must be idempotent');
assert.equal((await call('u5','home')).my_applications[0].club,2);
d.prepare("INSERT INTO sharika_sbf_grants(auth_uid,level,expires_at_ms,granted_by) VALUES(?,?,?,?)")
  .run('u2',7,Date.now()+86400000,'admin');
d.prepare("INSERT INTO sharika_sbf_grants(auth_uid,level,expires_at_ms,granted_by) VALUES(?,?,?,?)")
  .run('u3',8,Date.now()-86400000,'admin');
assert.equal((await call('u1','sbf',{user:2})).sbf_level,7);
assert.equal((await call('u3','sbf',{user:3})).sbf_level,0,'Expired SBF must not display');
assert.equal((await call('u3','sbf',{user:5})).sbf_level,0,'No unearned SBF badge');
assert.equal((await call('u3','sbf',{user:'x'})).status,400);
assert.equal((await call('u3','sbf/grant',{user:4,level:1})).status,403,
  'A normal user must never self-award SBF');
d.prepare("INSERT INTO sharika_admin_roles(auth_uid,role) VALUES(?,?)").run('u1','super');
assert.equal((await call('u1','sbf/grant',{user:4,level:9})).status,400);
const granted=await call('u1','sbf/grant',{user:4,level:6,days:30});
assert(granted.updated && granted.sbf_level===6);
assert.equal((await call('u4','sbf',{user:4})).sbf_level,6);
assert((await call('u1','sbf/revoke',{user:4})).updated);
assert.equal((await call('u4','sbf',{user:4})).sbf_level,0);
assert.equal(d.prepare("SELECT COUNT(*) AS n FROM sharika_admin_audit WHERE action LIKE 'club_sbf_%'").get().n,2,
  'SBF grants and revocations must be audited');
assert.equal(d.prepare("SELECT COUNT(*) AS n FROM sharika_club_requests WHERE uid='u5' AND kind='apply'").get().n,1,
  'Repeated requests must produce one saved application');
assert((await call('u4','approve',{club:2,user:5})).updated);
const home=await call('u2','home');
assert.equal(home.monthly_reward.tier,'bronze');
assert.equal(home.monthly_reward.expires_at_ms,
  Date.UTC(new Date().getUTCFullYear(),new Date().getUTCMonth()+1,1));
assert.equal(home.members.find(m=>m.public_no===2).sbf_level,7);
assert.equal(home.members.find(m=>m.public_no===3).sbf_level,0);
assert.equal(home.club_rankings.weekly[0].owner_sbf_level,7);
assert.equal(home.mine.role,'Owner');assert.equal(home.members.length,3);assert.equal(home.rankings.daily.length,0);assert.equal(home.rankings.weekly.length,0);assert.equal(home.rankings.monthly.length,0);
for(const period of ['daily','weekly','monthly']){
  assert.equal(home.club_rankings[period].length,2);
  assert.equal(home.club_rankings[period][0].score,0);
  assert.equal(home.club_rankings[period][0].name,'Test');
  assert.equal(home.club_rankings[period][1].name,'Other');
}
d.exec("INSERT INTO sharika_gifts VALUES(1,0); INSERT INTO sharika_gift_events VALUES(1,'u3','u1',1,1,96000000);UPDATE sharika_club_gifts SET sent='2020-01-07'; UPDATE sharika_club_terms SET start_at='2020-01-01';UPDATE sharika_club_leaders SET since='2020-01-01';");
await settleClubWeeks(db);await settleClubWeeks(db);
assert.equal(d.prepare("select sum(coins) as n from sharika_club_awards").get().n,2400000);
assert.equal(d.prepare("SELECT COUNT(*) AS n FROM sharika_cosmetic_inventory WHERE auth_uid='u3'").get().n,5,
  'Existing weekly awards remain separate from 2 monthly Club cosmetics');
for(const [m,total] of [[96,6720000],[180,12600000],[360,28800000],[600,52800000],[900,79200000],[1320,116160000],[1800,158400000],[3000,264000000],[6000,528000000],[12000,1056000000]]){const shares=weeklyCoins(m*5000000);assert.equal(shares.length,21);assert.equal(shares.reduce((a,b)=>a+b),total);}
// Owner may change photo without modifying the owner profile or spending coins.
const smallWebp='data:image/webp;base64,UklGR'+ 'A'.repeat(50);
assert.equal((await call('u1','avatar',{club:1,avatar:smallWebp})).status,403);
assert.equal((await call('u2','avatar',{club:1,avatar:'https://not-allowed.example/photo'})).status,400);
assert((await call('u2','avatar',{club:1,avatar:smallWebp})).updated);
const largeJpeg='data:image/jpeg;base64,/9j/'+ 'A'.repeat(85000);
assert((await call('u2','avatar',{club:1,avatar:largeJpeg})).updated,
  'Modern phones can upload a higher quality JPEG avatar');
assert.equal((await call('u2','home')).mine.avatar,largeJpeg);
assert.equal((await call('u2','avatar',{club:1,avatar:'data:image/svg+xml;base64,AAAA'})).status,400);
assert.equal((await call('u2','avatar',{club:1,avatar:'data:image/jpeg;base64,/9j/'+'A'.repeat(181000)})).status,400);
assert((await call('u2','avatar',{club:1,avatar:smallWebp})).updated);
assert.equal((await call('u2','home')).mine.avatar,smallWebp);

// Soft dissolution must preserve financial history and require explicit owner consent.
const awardsBefore=d.prepare('SELECT count(*) AS n FROM sharika_club_awards').get().n;
const ledgerBefore=d.prepare('SELECT count(*) AS n FROM sharika_wallet_ledger').get().n;
const giftsBefore=d.prepare('SELECT count(*) AS n FROM sharika_club_gifts').get().n;
const coinsBefore=d.prepare("SELECT coins FROM sharika_users WHERE auth_uid='u2'").get().coins;
assert.equal((await call('u1','dissolve',{club:1,confirm_id:1,confirm_name:'Test'})).status,403);
assert.equal((await call('u2','dissolve',{club:1,confirm_id:1,confirm_name:'WRONG'})).status,400);
assert((await call('u2','dissolve',{club:1,confirm_id:1,confirm_name:'Test'})).dissolved);
const repeatedDismiss=await call('u2','dissolve',{club:1,confirm_id:1,confirm_name:'Test'});
assert.equal(repeatedDismiss.dissolved,true,'A lost response must be safe to retry');
assert.equal(repeatedDismiss.already_dissolved,true,'No second cleanup transaction is run');
assert.equal((await call('u1','dissolve',{club:1,confirm_id:1,confirm_name:'Test'})).status,403,
  'Other users must never learn about or dismiss another owner\'s club');
assert.equal(d.prepare('SELECT status FROM sharika_clubs WHERE id=1').get().status,'dissolved');
assert.equal(d.prepare('SELECT count(*) AS n FROM sharika_club_members WHERE club=1').get().n,0);
assert.equal(d.prepare('SELECT count(*) AS n FROM sharika_club_requests WHERE club=1').get().n,0);
assert.equal(d.prepare('SELECT count(*) AS n FROM sharika_club_awards').get().n,awardsBefore);
assert.equal(d.prepare('SELECT count(*) AS n FROM sharika_wallet_ledger').get().n,ledgerBefore);
assert.equal(d.prepare('SELECT count(*) AS n FROM sharika_club_gifts').get().n,giftsBefore);
assert.equal(d.prepare("SELECT count(*) AS n FROM sharika_cosmetic_inventory WHERE auth_uid='u2' AND item_id LIKE '%:club-%'").get().n,0,
  'Dissolving a Club revokes monthly cosmetics but not settled awards');
assert.equal(d.prepare("SELECT COUNT(*) AS n FROM sharika_cosmetic_equipped WHERE auth_uid='u2' AND item_id LIKE '%:club-%'").get().n,0,'Leaving a Club removes only Club equipment');
assert.equal(d.prepare("SELECT coins FROM sharika_users WHERE auth_uid='u2'").get().coins,coinsBefore);
assert((await call('u2','home')).mine==null);
assert.equal((await call('u2','home')).clubs.length,1,'Other Club must remain active');
assert.equal((await call('u3','apply',{club:1})).status,404);
assert.equal((await call('u2','dissolve',{club:1,confirm_id:1,confirm_name:'Test'})).already_dissolved,true,'Replaying a confirmed owner Dismiss is harmless');
assert((await call('u2','apply',{club:2})).pending,
  'After dismissing the owned Club, joining another must be possible');
assert.equal((await call('u2','home')).my_applications[0].club,2);
assert((await call('u4','approve',{club:2,user:2})).updated);
assert.equal((await call('u2','home')).mine.id,2);
assert.equal(d.prepare("SELECT count(*) AS n FROM sharika_cosmetic_inventory WHERE auth_uid='u2' AND item_id LIKE '%:club-%'").get().n,2,
  'New approved Club grants cosmetics again');
assert.equal(d.prepare("SELECT COUNT(*) AS n FROM sharika_cosmetic_equipped WHERE auth_uid='u2' AND item_id LIKE '%:club-%'").get().n,2,'Rejoining equips Club medal and frame');
// Tier upgrades remove the previous equipped Club tier.
d.prepare("UPDATE sharika_cosmetic_equipped SET item_id='frame_style:club-bronze' "+
  "WHERE auth_uid='u2' AND kind='frame_style'").run();
d.exec("UPDATE sharika_clubs SET exp=1000000000 WHERE id=2");
const diamond=await grantClubMonthlyRewards(db,'u2');
assert.equal(diamond.tier,'diamond');
assert.equal(d.prepare("SELECT count(*) AS n FROM sharika_cosmetic_inventory WHERE auth_uid='u2' AND item_id LIKE '%:club-%'").get().n,2);
assert.equal(d.prepare("SELECT count(*) AS n FROM sharika_cosmetic_inventory WHERE auth_uid='u2' AND item_id='medal_style:club-diamond'").get().n,1);
assert.equal(d.prepare("SELECT COUNT(*) AS n FROM sharika_cosmetic_equipped WHERE auth_uid='u2' AND item_id='frame_style:club-bronze'").get().n,0,
  'Tier change clears previously equipped Club Bronze frame');
d.prepare("UPDATE sharika_cosmetic_equipped SET item_id='frame_style:club-diamond' "+
  "WHERE auth_uid='u2' AND kind='frame_style'").run();
const next=new Date(Date.UTC(new Date().getUTCFullYear(),new Date().getUTCMonth()+1,2));
await settleClubMonthlyRewards(db,next,60);
const nextPeriod=next.toISOString().slice(0,7);
assert.equal(d.prepare("SELECT COUNT(*) AS n FROM sharika_club_monthly_rewards WHERE uid='u2' AND month_key=?").get(nextPeriod).n,1,
  'Calendar-month renewal creates one idempotent record');
await settleClubMonthlyRewards(db,next,60);
assert.equal(d.prepare("SELECT COUNT(*) AS n FROM sharika_club_monthly_rewards WHERE uid='u2' AND month_key=?").get(nextPeriod).n,1);
assert.equal(d.prepare("SELECT COUNT(*) AS n FROM sharika_cosmetic_equipped WHERE auth_uid='u2' AND item_id='frame_style:club-diamond'").get().n,1,
  'Same-tier monthly renewal must preserve the chosen Club frame');
console.log('Passed Club monthly cosmetics, renewal, preserved equipment, tier upgrades and revocation; original Club QA.');
