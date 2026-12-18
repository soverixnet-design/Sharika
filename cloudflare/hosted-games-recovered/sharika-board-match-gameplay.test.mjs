import test from 'node:test';
import assert from 'node:assert/strict';
import {handleSharikaBoardMatchGameplay} from './sharika-board-match-gameplay.mjs';

class FakeDB {
  constructor(game='star-ludo-1') {
    this.match={id:'m1',game_slug:game,room_id:'room-A',table_id:'main',phase:'lobby',
      mode:game.startsWith('star-ludo')?'quick':'standard',max_players:4,created_by_uid:'u1',
      state_json:'{}',version:0};
    this.players=[{auth_uid:'u1',seat:0,display_name:'Player One'},
      {auth_uid:'u2',seat:1,display_name:'Player Two'}];
    this.commands=new Map();
  }
  prepare(sql) {
    const db=this;
    return {
      bind(...args) {
        const bound={
          _sql:sql,_args:args,
          async first() {
            if(sql.includes('SELECT * FROM sharika_board_matches'))return db.match;
            if(sql.includes('SELECT request_hash,response_json'))
              return db.commands.get(args.join('|'))||null;
            return null;
          },
          async all() {
            if(sql.includes('SELECT auth_uid,seat,display_name'))return {results:db.players};
            return {results:[]};
          },
          async run() {
            if(sql.startsWith('UPDATE sharika_board_matches SET phase=')) {
              if(db.match.version!==args[3])return {meta:{changes:0}};
              if(sql.includes("SET phase='running'")) {
                if(db.match.phase!=='lobby')return {meta:{changes:0}};
                db.match={...db.match,phase:'running',mode:args[0],state_json:args[1],version:db.match.version+1};
              } else {
                db.match={...db.match,phase:args[0],state_json:args[1],version:db.match.version+1};
              }
              return {meta:{changes:1}};
            }
            return {meta:{changes:0}};
          }
        };
        return bound;
      }
    };
  }
  async batch(stmts) {
    const first=await stmts[0].run();
    if(Number(first.meta?.changes)!==1)return [first,{meta:{changes:0}}];
    const s=stmts[1],a=s._args;
    if(s._sql.startsWith('INSERT INTO sharika_board_match_commands')) {
      this.commands.set([a[0],a[1],a[2]].join('|'),{request_hash:a[3],response_json:a[4]});
      return [first,{meta:{changes:1}}];
    }
    return [first,{meta:{changes:0}}];
  }
}
const baseSession={authUid:'u1',gameSlug:'star-ludo-1',roomId:'room-A',tableId:'main',gameMode:'room',displayName:'Player One'};
const request=(path,body)=>new Request('https://games.sharika.app'+path,{
  method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)
});
const call=(DB,path,body,session={...baseSession,gameSlug:DB.match.game_slug})=>
  handleSharikaBoardMatchGameplay({request:request(path,body),env:{DB},session});
const payload=async response=>({status:response.status,body:await response.json()});

test('starts Ludo with the original token state',async()=>{
  const DB=new FakeDB('star-ludo-1');
  const result=await payload(await call(DB,'/api/matches/m1/start',{version:0}));
  assert.equal(result.status,200);
  assert.equal(result.body.state.phase,'roll');
  assert.equal(result.body.state.players.length,2);
  assert.equal(DB.match.version,1);
});
test('advances an expired Ludo turn using the original timeout rule',async()=>{
  const DB=new FakeDB('star-ludo-1');
  await call(DB,'/api/matches/m1/start',{version:0});
  const state=JSON.parse(DB.match.state_json);
  state.turnEndsAt=Date.now()-1;
  DB.match.state_json=JSON.stringify(state);
  const result=await payload(await handleSharikaBoardMatchGameplay({
    request:new Request('https://games.sharika.app/api/matches/m1'),env:{DB},session:baseSession
  }));
  assert.equal(result.status,200);
  assert.equal(result.body.version,2);
  assert.ok(result.body.state.turnEndsAt>Date.now()-100);
});
test('Ludo roll advances the version and identical command replays the same result',async()=>{
  const DB=new FakeDB('star-ludo-1');
  await call(DB,'/api/matches/m1/start',{version:0});
  const command={id:'command-0001',version:1,type:'roll',payload:{}};
  const first=await payload(await call(DB,'/api/matches/m1/commands',command));
  assert.equal(first.status,200);
  assert.equal(first.body.version,2);
  const replay=await payload(await call(DB,'/api/matches/m1/commands',command));
  assert.deepEqual(replay.body,first.body);
  assert.equal(DB.match.version,2);
});
test('rejects reusing a command id with a different payload',async()=>{
  const DB=new FakeDB('star-ludo-1');
  await call(DB,'/api/matches/m1/start',{version:0});
  const command={id:'command-0002',version:1,type:'roll',payload:{}};
  await call(DB,'/api/matches/m1/commands',command);
  const changed=await payload(await call(DB,'/api/matches/m1/commands',
    {...command,type:'move',payload:{token:0}}));
  assert.equal(changed.status,409);
});
test('starts Domino and applies a legal tile play',async()=>{
  const DB=new FakeDB('star-domino-1');
  const started=await payload(await call(DB,'/api/matches/m1/start',{version:0}));
  assert.equal(started.status,200);
  const uid=started.body.state.turn;
  const player=DB.players.find(p=>p.auth_uid===uid);
  const actor={...baseSession,gameSlug:DB.match.game_slug,authUid:uid,displayName:player.display_name};
  const raw=JSON.parse(DB.match.state_json);
  const hand=raw.hands[uid];
  const endpoint=raw.board[0].a;
  hand[0]={id:'d-test',a:endpoint,b:(endpoint+1)%7};
  DB.match.state_json=JSON.stringify(raw);
  const view=await payload(await handleSharikaBoardMatchGameplay({
    request:new Request('https://games.sharika.app/api/matches/m1'),env:{DB},session:actor
  }));
  const move=view.body.state.legal[0];
  assert.ok(move);
  const played=await payload(await call(DB,'/api/matches/m1/commands',{
    id:'domino-command-1',version:1,type:'play',
    payload:{tile:move.tile,side:move.right?'right':'left'}
  },actor));
  assert.equal(played.status,200);
  assert.equal(played.body.version,2);
});
test('starts Jackaroo and accepts a generated legal card action',async()=>{
  const DB=new FakeDB('star-jackaroo-1');
  const started=await payload(await call(DB,'/api/matches/m1/start',{version:0}));
  assert.equal(started.status,200);
  assert.equal(started.body.state.hand.length,4);
  const raw=JSON.parse(DB.match.state_json);
  raw.hands.u1=[0,1,2,3];
  DB.match.state_json=JSON.stringify(raw);
  const refreshed=await payload(await handleSharikaBoardMatchGameplay({
    request:new Request('https://games.sharika.app/api/matches/m1'),env:{DB},session:{...baseSession,gameSlug:'star-jackaroo-1'}
  }));
  const legal=refreshed.body.state.legal[0];
  assert.ok(legal);
  const played=await payload(await call(DB,'/api/matches/m1/commands',{
    id:'jackaroo-command-1',version:1,type:'play',payload:legal
  }));
  assert.equal(played.status,200);
  assert.equal(played.body.version,2);
});


test('two-player Ludo seats are opposite and expose per-player move progress',async()=>{
  const DB=new FakeDB('star-ludo-1');
  await call(DB,'/api/matches/m1/start',{version:0});
  let raw=JSON.parse(DB.match.state_json);
  assert.deepEqual(raw.players.map(p=>p.color),[0,2]);
  assert.deepEqual(raw.players.map(p=>p.boardSeat),[0,2]);
  raw.phase='move';raw.dice=6;raw.turn=0;
  DB.match.state_json=JSON.stringify(raw);
  const view=await payload(await handleSharikaBoardMatchGameplay({
    request:new Request('https://games.sharika.app/api/matches/m1'),env:{DB},session:baseSession
  }));
  assert.equal(view.status,200);
  assert.equal(view.body.state.turnPlayer,'u1');
  assert.deepEqual(view.body.state.legal,[0,1,2,3]);
  const moved=await payload(await call(DB,'/api/matches/m1/commands',{
    id:'ludo-move-0001',version:1,type:'move',payload:{token:0}
  }));
  assert.equal(moved.status,200);
  assert.equal(moved.body.state.players[0].moves,1);
  assert.equal(moved.body.state.players[0].progress,1);
  assert.equal(moved.body.state.players[0].tokens[0],0);
});

test('Ludo board asset and build publish one UI for all three variants',async()=>{
  const {readFileSync}=await import('node:fs');
  const root=new URL('../../',import.meta.url);
  const html=readFileSync(new URL('android-staging/app/src/main/assets/star-ludo/index.html',root),'utf8');
  const build=readFileSync(new URL('hosted-game-center/scripts/build.mjs',root),'utf8');
  assert.match(html,/id="p0"/);
  assert.match(html,/id="p2"/);
  assert.match(html,/YOUR TURN/);
  assert.match(html,/চাল /);
  assert.match(html,/এগিয়েছে /);
  assert.match(html,/state\.legal\.includes\(i\)/);
  assert.ok(html.includes('/api/sharika/session/redeem'));
  assert.match(html,/launch_ticket:launchTicket/);
  assert.match(html,/credentials:'include'/);
  assert.match(build,/star-ludo-1','star-ludo-2','star-ludo-3/);
  assert.match(build,/star-ludo','index\.html/);
});


test('Ludo pages are isolated from the R2 bucket shared with games.sharika.app',async()=>{
  const {readFileSync}=await import('node:fs');
  const root=new URL('../../',import.meta.url);
  const worker=readFileSync(new URL('cloudflare/hosted-games-recovered/worker.sharika-staging.js',root),'utf8');
  const config=readFileSync(new URL('cloudflare/hosted-games-recovered/wrangler.wallet-staging.jsonc',root),'utf8');
  assert.match(worker,/env\.LUDO_ASSETS\.get\(key\)/);
  assert.match(worker,/star-ludo-\[123\]/);
  assert.match(config,/"binding": "ASSETS",[\s\S]*?"bucket_name": "star-monkey-2-recovery"/);
  assert.match(config,/"binding": "LUDO_ASSETS",[\s\S]*?"bucket_name": "sharika-ludo-staging-assets"/);
});
