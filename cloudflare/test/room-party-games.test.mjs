import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {transitionRoomParty,publicRoomParty,PARTY_KINDS} from '../src/room-party-games.mjs';

const source=path=>readFileSync(new URL(path,import.meta.url),'utf8');
const coordinator=source('../src/voice-room.mjs');
const worker=source('../src/index.mjs');
const ui=source('../../app/royal-room-ui.js');
const native=source('../../android-staging/app/src/main/java/com/soverixnet/sharika/SharikaActivity.java');
const bridge=source('../../android-staging/staging-connection.js');
const actor=n=>({id:String(10000000+n),name:'Test member '+n,pic:'https://example.test/avatar.png'});
let seq=0;
const cmd=(action,extra={})=>({action,request_id:'party:'+action+':'+(++seq).toString().padStart(12,'0'),...extra});
const rand=()=>0;
const move=(kind,state,who,mod,action,now,extra={})=>
  transitionRoomParty(kind,state,who,mod,cmd(action,extra),now,rand);

test('all three party tools are routed by authenticated Worker/Android bridge',()=>{
  assert.deepEqual(PARTY_KINDS,['jackpot','smash-eggs','red-envelope']);
  assert.match(worker,/if\(!member\)return fail\('join_room_first',403,cors\)/);
  assert.match(worker,/if\(\['jackpot','smash-eggs','red-envelope'\]\.includes\(kind\)\)/);
  assert.match(worker,/coordinator\.roomPartyRead\(kind,actorId\)/);
  assert.match(worker,/coordinator\.roomPartyAct\(kind,uid,actorId,/);
  assert.match(coordinator,/transitionRoomParty\(kind,previous,actor,moderator,input,Date\.now\(\)\)/);
  assert.match(coordinator,/SELECT payload FROM room_tool_events WHERE kind=\?/);
  assert.match(native,/\/tools\/\(counter\|wheel\|smash-eggs\|dice\|number\|rps\|pk\|mic-pk\|jackpot\|red-envelope\)/);
  assert.match(bridge,/selfPublicId:String\(profile\?\.public_id\|\|''\)/);
  for(const kind of PARTY_KINDS)assert.ok(ui.includes("openRoomParty('"+kind+"'"),kind);
  assert.match(ui,/FREE PRACTICE · No wallet debit or cash prizes/);
});

test('jackpot requires a moderator plus two authenticated participants before start',()=>{
  const a=actor(1),b=actor(2),c=actor(3);
  assert.equal(move('jackpot',null,b,false,'create',1000).error,'room_moderator_only');
  let next=move('jackpot',null,a,true,'create',1000);
  assert.equal(next.state.players.length,1);
  assert.equal(move('jackpot',next.state,a,true,'start',2000).error,'at_least_two_players');
  assert.equal(move('jackpot',next.state,b,false,'throw',2500).error,'round_not_running');
  next=move('jackpot',next.state,b,false,'join',2800);
  assert.equal(next.state.players.length,2);
  next=move('jackpot',next.state,a,true,'start',3000);
  assert.equal(next.state.phase,'running');
  assert.equal(move('jackpot',next.state,c,false,'join',3100).error,'join_closed');
  assert.equal(move('jackpot',next.state,c,false,'throw',3200).error,'join_game_first');
  const result=move('jackpot',next.state,b,false,'throw',5000);
  assert.equal(result.state.players.find(p=>p.id===b.id).points,100);
  assert.equal(move('jackpot',result.state,b,false,'throw',6000).error,'throw_cooldown');
  const rankings=publicRoomParty('jackpot',result.state,6000,b.id);
  assert.equal(rankings.throw_ranking[0].id,b.id);
  assert.equal(rankings.frequency_ranking[0].plays,1);
  assert.equal(publicRoomParty('jackpot',result.state,300000,b.id).state.phase,'finished');
});

test('Jackpot roster caps at nine, prevents duplicate join and replayed throws',()=>{
  const host=actor(1);
  let state=move('jackpot',null,host,true,'create',1000).state;
  for(let n=2;n<=9;n++)state=move('jackpot',state,actor(n),false,'join',1000+n).state;
  assert.equal(state.players.length,9);
  assert.equal(move('jackpot',state,actor(10),false,'join',2000).error,'game_full');
  state=move('jackpot',state,host,true,'start',3000).state;
  const request=cmd('throw');
  const first=transitionRoomParty('jackpot',state,host,false,request,5000,rand);
  const retry=transitionRoomParty('jackpot',first.state,host,false,request,5100,rand);
  assert.equal(retry.duplicate,true);
  assert.equal(retry.state.players[0].points,first.state.players[0].points);
});

test('Smash Eggs has only free creation and earns visible practice loot',()=>{
  const host=actor(1),friend=actor(2);
  assert.equal(move('smash-eggs',null,host,true,'create',1000,
    {entry_fee_coins:50}).error,'paid_entry_not_enabled');
  assert.equal(move('smash-eggs',null,friend,false,'create',1000,
    {entry_fee_coins:0}).error,'room_moderator_only');
  let session=move('smash-eggs',null,host,true,'create',1000,
    {entry_fee_coins:0}).state;
  session=move('smash-eggs',session,friend,false,'join',1200).state;
  session=move('smash-eggs',session,friend,false,'smash',3200).state;
  const viewer=publicRoomParty('smash-eggs',session,4000,friend.id);
  const spectator=publicRoomParty('smash-eggs',session,4000,host.id);
  assert.equal(viewer.self.points,10);
  assert.equal(viewer.self.loot[0].label,'Rose');
  assert.equal(spectator.state.players.find(p=>p.id===friend.id).loot,undefined);
  assert.equal(session.coins_debited,0);
});

test('ordinary red envelope distributes exact free points without duplicate claims',()=>{
  const sender=actor(1),guests=[actor(2),actor(3),actor(4)];
  let result=move('red-envelope',null,sender,false,'send',1000,
    {amount:1500,recipient_count:3,mode:'ordinary',message:'Have fun!'});
  assert.equal(result.state.owner.id,sender.id);
  assert.equal(result.state.coins_debited,0);
  assert.equal(move('red-envelope',result.state,sender,false,'claim',1500).error,
    'sender_cannot_claim_own_packet');
  for(let i=0;i<guests.length;i++)result=move('red-envelope',result.state,
    guests[i],false,'claim',6000+i*200);
  assert.equal(result.state.players.reduce((sum,p)=>sum+p.points,0),1500);
  assert.equal(result.state.phase,'finished');
  assert.equal(move('red-envelope',result.state,guests[0],false,'claim',9000).error,
    'already_claimed');
});

test('packet opening waits five seconds on the server, not just in the UI',()=>{
  const sender=actor(1),guest=actor(2);
  const state=move('red-envelope',null,sender,false,'send',1000,
    {amount:1500,recipient_count:2,mode:'ordinary'}).state;
  assert.equal(state.opens_at_ms,6000);
  assert.equal(move('red-envelope',state,guest,false,'claim',5999).error,
    'packet_not_open_yet');
  assert.equal(move('red-envelope',state,guest,false,'claim',6000).state.players.length,1);
  // Legacy active practice rounds remain claimable without a migration.
  const legacy={...state};delete legacy.opens_at_ms;
  assert.equal(move('red-envelope',legacy,guest,false,'claim',1001).state.players.length,1);
});

test('random packet cannot exceed practice pool, expiry or slots',()=>{
  let result=move('red-envelope',null,actor(1),false,'send',1000,
    {amount:500,recipient_count:20,mode:'random'});
  for(let i=2;i<=21;i++)result=move('red-envelope',result.state,actor(i),false,'claim',
    6500+i*5);
  assert.equal(result.state.players.length,20);
  assert.equal(result.state.players.reduce((s,p)=>s+p.points,0),500);
  assert.ok(result.state.players.every(p=>p.points>=1));
  const state=move('red-envelope',null,actor(1),false,'send',1000,
    {amount:500,recipient_count:2,mode:'ordinary'}).state;
  assert.equal(move('red-envelope',state,actor(2),false,'claim',3601001).error,
    'packet_expired');
  assert.equal(publicRoomParty('red-envelope',state,3601001,actor(1).id).state.phase,
    'finished');
});

test('input validation rejects excessive points, forged entry and huge messages',()=>{
  assert.equal(move('red-envelope',null,actor(1),false,'send',1000,
    {amount:1000001,recipient_count:10,mode:'ordinary'}).error,
    'invalid_practice_packet');
  assert.equal(move('red-envelope',null,actor(1),false,'send',1000,
    {amount:1500,recipient_count:30,mode:'random'}).error,
    'invalid_practice_packet');
  assert.equal(move('red-envelope',null,actor(1),false,'send',1000,
    {amount:1500,recipient_count:10,mode:'ordinary',message:'x'.repeat(81)}).error,
    'invalid_practice_packet');
  assert.equal(move('smash-eggs',null,actor(1),true,'create',1000,
    {}).error,'paid_entry_not_enabled');
});

test('all simulated game state is separate from actual virtual wallets and gifts',()=>{
  const parties=source('../src/room-party-games.mjs');
  assert.doesNotMatch(parties,/sharika_wallet|wallet_ledger|sharika_gift_events|purchase|withdrawal/i);
  assert.match(worker,/These endpoints never perform virtual-coin debits or payouts/);
  assert.match(ui,/No transferable gifts, coins, or paid entry/);
});
