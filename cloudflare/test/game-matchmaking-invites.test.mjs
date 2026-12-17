import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const root=new URL('../../',import.meta.url);
const api=readFileSync(new URL('cloudflare/src/game-invites.mjs',root),'utf8');
const index=readFileSync(new URL('cloudflare/src/index.mjs',root),'utf8');
const center=readFileSync(new URL('cloudflare/src/private-center.mjs',root),'utf8');
const engine=readFileSync(new URL('cloudflare/src/game-engine-bridge.mjs',root),'utf8');
const messages=readFileSync(new URL('android-staging/staging-connection.js',root),'utf8');
const gameUi=readFileSync(new URL('hosted-game-center/web/app.js',root),'utf8');
const activity=readFileSync(new URL('android-staging/app/src/main/java/com/soverixnet/sharika/SharikaActivity.java',root),'utf8');
const allowlist=readFileSync(new URL('android-staging/app/src/main/java/com/soverixnet/sharika/SharikaGameCenterActivity.java',root),'utf8');

test('game invitations are persisted as structured private messages and respect blocks',()=>{
  assert.match(api,/type:'sharika_game_invite',version:1/);
  assert.match(api,/INSERT INTO sharika_private_messages\(sender_uid,recipient_uid,body,request_id\)/);
  assert.match(api,/sharika_private_message_blocks/);
  assert.match(api,/pushMessage\(env,/);
  assert.match(messages,/parsed\.type==='sharika_game_invite'/);
  assert.match(messages,/Invitation sent to/);
});

test('friend and room invitations use explicit membership permissions',()=>{
  assert.match(api,/mutual_follow_required/);
  assert.match(api,/room_membership_required/);
  assert.match(api,/cannot_invite_self/);
  assert.match(api,/private_message_unavailable/);
});

test('accept and decline update the original match using guarded state transitions',()=>{
  assert.match(api,/SET status='accepted',responded_at=\? WHERE invite_id=\? AND status='pending'/);
  assert.match(api,/SET state='joined',joined_at=\?,updated_at=\? WHERE match_id=\? AND user_id=\? AND state='invited'/);
  assert.match(api,/same_match:true/);
  assert.match(api,/ensureGameEngineMatch\(db,matchRow\.match_id\)/);
  assert.match(api,/matchRow\.table_id/);
  assert.match(api,/SET status='declined',responded_at=\? WHERE invite_id=\? AND status='pending'/);
});

test('random matchmaking has queue, poll, cancel and timeout states',()=>{
  assert.match(api,/handleGameMatchmakingApp/);
  assert.match(api,/status='searching'/);
  assert.match(api,/status='matched'/);
  assert.match(api,/status='cancelled'/);
  assert.match(api,/status='timed_out'/);
  assert.match(api,/pairRandomQueue/);
  assert.match(api,/ensureGameEngineMatch\(db,matchId\)/);
  assert.match(index,/handleGameMatchmakingApp/);
});

test('leaving a shared table releases the seat and finishes an empty match',()=>{
  assert.match(api,/leaveMatch/);
  assert.match(api,/SET state='left',updated_at=\?/);
  assert.match(api,/SET status='finished',finished_at=\?/);
  assert.match(api,/p\.state IN \('invited','accepted','joined'\)/);
  assert.match(gameUi,/api\/v1\/game-matches\//);
  assert.match(allowlist,/game-matches\//);
});

test('same match and table are passed through the authenticated launch session',()=>{
  assert.match(center,/body\.match_id/);
  assert.match(center,/match_membership_required/);
  assert.match(center,/match_table_mismatch/);
  assert.match(center,/ensureGameEngineMatch\(db,matchId\)/);
  assert.match(center,/engine_ticket:engineTicket/);
  assert.match(gameUi,/call\('POST','\/api\/v1\/center\/game-launch-session'/);
  assert.match(gameUi,/match_id:String\(matchContext\.match_id\)/);
  assert.match(gameUi,/target\.searchParams\.set\('match_id'/);
  assert.match(gameUi,/target\.searchParams\.set\('ticket'/);
  assert.match(gameUi,/target\.searchParams\.set\('match',String\(launch\.engine_match_id\)\)/);
  assert.match(engine,/\/api\/new-games\/dev-ticket/);
  assert.match(engine,/sharika_game_engine_accounts/);
  assert.match(engine,/\/api\/matches/);
  assert.match(engine,/engine_status='ready'/);
  assert.match(messages,/native\('openHostedGameCenter'/);
  assert.match(activity,/SharikaRoomGameDialog\.show\(this,gameId,roomId,\s*matchId,tableId,sourceType\)/);
  assert.match(allowlist,/\/api\/v1\/game-matchmaking\/queue/);
  assert.match(allowlist,/\/api\/v1\/game-invites/);
});
