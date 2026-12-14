import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
const src=read('../src/voice-room.mjs');
const Room=Function('return class Room {'+src.slice(src.indexOf('  roomToolRead(kind) {'),src.indexOf('\n  }',src.indexOf('  roomChatClear() {'))+4)+'}')();
function room(){
 const db=new DatabaseSync(':memory:');
 db.exec("CREATE TABLE room_tool_events(kind TEXT PRIMARY KEY,revision INTEGER,payload TEXT,updated_at_ms INTEGER);CREATE TABLE room_tool_throttle(uid TEXT,kind TEXT,last_at_ms INTEGER,PRIMARY KEY(uid,kind));CREATE TABLE room_chat(id INTEGER);INSERT INTO room_chat VALUES(1);CREATE TABLE room_chat_meta(id INTEGER,revision INTEGER);INSERT INTO room_chat_meta VALUES(1,0)");
 const r=new Room();
 r.ctx={storage:{sql:{exec(q,...args){const rows=db.prepare(q).all(...args);return {toArray:()=>rows}}}}};
 return r;
}
for(const k of ['wheel','dice','number','counter'])test(k+' persists in room and throttles repeats',()=>{
 const r=room(),act=()=>r.roomToolAct(k,'a','1','A',{action:'increase'});
 const data=act();
 assert.equal(data.revision,1);
 assert.deepEqual(r.roomToolRead(k).state,data.state);
 const v=data.state.value;
 if(k==='counter')assert.equal(data.state.count,1);
 else if(k==='wheel')assert.ok(['Rose','Crown','Star','Heart','Diamond','Sun'].includes(v));
 else assert.ok(v>=1&&v<=(k==='dice'?6:100));
 assert.equal(act().error,'room_tool_rate_limited');
});
test('RPS hides first hand then resolves',()=>{
 const r=room();
 assert.ok(!JSON.stringify(r.roomToolAct('rps','a','1','A',{choice:'paper'})).includes('paper'));
 assert.equal(r.roomToolAct('rps','b','2','B',{choice:'rock'}).state.result.winner_public_id,'1');
});
for(const k of ['pk','mic-pk'])test(k+' cannot overwrite active round',()=>{
 const r=room(),start=()=>r.roomToolPkStart(k,{id:'1'},{id:'2'});
 assert.equal(start().revision,1);
 assert.equal(start().error,'pk_already_active');
});
test('clean text advances chat revision',()=>assert.deepEqual(room().roomChatClear(),{cleared:true,revision:1}));
test('Sound controls incoming tracks for current room only',()=>{
 const b=read('../../android-staging/staging-connection.js');
 const audio={muted:false};
 const toggle=Function('sfuState','wantedVoiceRoom',b.slice(b.indexOf('  let mutedVoiceRoom='),b.indexOf('  function releaseVoice()'))+';return toggleVoiceOutput')({roomId:1,audioElements:[audio]},1);
 assert.equal(toggle(2),null);assert.equal(toggle(1),false);assert.equal(audio.muted,true);
 assert.equal(toggle(1),true);assert.equal(audio.muted,false);
});
test('unique interaction icons',()=>{
 const ui=read('../../app/royal-room-ui.js');
 const icons=[...ui.matchAll(/item\(interactions, '(?:Counter|Red Envelope|Coin Lucky Bag)', '([^']+)'/g)];
 assert.equal(new Set(icons.map(m=>m[1])).size,3);
});
import {roomEffects} from '../src/room-effects.mjs';
test('entry and gift choices persist separately per authenticated user',async()=>{
 const sql=new DatabaseSync(':memory:');
 sql.exec("CREATE TABLE sharika_users(auth_uid TEXT PRIMARY KEY);INSERT INTO sharika_users VALUES('a'),('b');"+read('../migrations/0143_room_effect_preferences.sql'));
 const db={prepare:q=>({bind:(...args)=>({run:()=>sql.prepare(q).run(...args),first:()=>sql.prepare(q).get(...args)})})};
 for(const kind of ['entry','gift'])await roomEffects(db,'a',{kind,enabled:false});
 assert.deepEqual(await roomEffects(db,'a'),{gift:false,entry:false});
 assert.deepEqual(await roomEffects(db,'b'),{gift:true,entry:true});
 assert.deepEqual(await roomEffects(db,'a',{kind:'gift',enabled:true}),{gift:true,entry:false});
 assert.ok((await roomEffects(db,'a',{kind:'auth_uid',enabled:true})).error);
});
