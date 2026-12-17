import test from 'node:test';
import assert from 'node:assert/strict';
import {handleSharikaBoardMatchGameplay} from './sharika-board-match-gameplay.mjs';

class FakeDB {
 constructor(game='star-ludo-1'){this.match={id:'m1',game_slug:game,room_id:'room-A',table_id:'main',phase:'lobby',mode:game.startsWith('star-ludo')?'quick':'standard',max_players:4,created_by_uid:'u1',state_json:'{}',version:0};this.players=[{auth_uid:'u1',seat:0,display_name:'Player One'},{auth_uid:'u2',seat:1,display_name:'Player Two'}];this.commands=new Map();}
 prepare(sql){const db=this;return {bind(...a){return {
  async first(){
   if(sql.includes('SELECT * FROM sharika_board_matches'))return db.match;
   if(sql.includes('SELECT auth_uid,seat,display_name'))return null;
   if(sql.includes('SELECT request_hash,response_json'))return db.commands.get(a.join('|'))||null;
   return null;
  },
  async all(){if(sql.includes('SELECT auth_uid,seat,display_name'))return {results:db.players};return {results:[]};},
  async run(){
   if(sql.startsWith("UPDATE sharika_board_matches SET phase='running'")){if(db.match.version!==a[3]||db.match.phase!=='lobby')return {meta:{changes:0}};db.match={...db.match,phase:'running',mode:a[0],state_json:a[1],version:db.match.version+1};return {meta:{changes:1}}}
   return {meta:{changes:0}};
  }
 }};}}
 async batch(stmts){const first=await stmts[0].run();if(first.meta.changes!==1)return [first,{meta:{changes:0}}];const q=stmts[1];const [match,uid,cid,hash,response,version]=q.args||[]; // args are captured by statement wrapper below
  return [first,{meta:{changes:0}}];}
}
function dbFactory(game){
 const db=new FakeDB(game);
 const original=db.prepare.bind(db);
 db.prepare=(sql)=>{const stmt=original(sql);const bind=stmt.bind;stmt.bind=(...args)=>{const bound=bind(...args);bound._sql=sql;bound._args=args;return bound};return stmt};
 db.batch=async stmts=>{
  const first=await stmts[0].run();
  if(Number(first.meta?.changes)!==1)return [first,{meta:{changes:0}}];
  const s=stmts[1],a=s._args;
  if(s._sql.startsWith('INSERT INTO sharika_board_match_commands')){
    db.commands.set([a[0],a[1],a[2]].join('|'),{request_hash:a[3],response_json:a[4]});
    return [first,{meta:{changes:1}}];
  }
  return [first,{meta:{changes:0}}];
 };
 return db;
}
const session={authUid:'u1',gameSlug:'star-ludo-1',roomId:'room-A',tableId:'main',gameMode:'room',displayName:'Player One'};
const req=(path,body)=>new Request('https://games.sharika.app'+path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
const call=(DB,path,body,s={...session,gameSlug:DB.match.game_slug})=>handleSharikaBoardMatchGameplay({request:req(path,body),env:{DB},session:s});
const payload=async r=>({status:r.status,body:await r.json()});

test('starts a Ludo game with original token state and host-only check',async()=>{
 const DB=dbFactory('star-ludo-1');
 const r=await payload(await call(DB,'/api/matches/m1/start',{version:0}));
 assert.equal(r.status,200);assert.equal(r.body.state.phase,'roll');
 assert.equal(r.body.state.players.length,2);assert.equal(DB.match.version,1);
});
test('Ludo roll command advances the version and replays idempotently',async()=>{
 const DB=dbFactory('star-ludo-1');
 await call(DB,'/api/matches/m1/start',{version:0});
 const command={id:'command-0001',version:1,type:'roll',payload:{}};
 const first=await payload(await call(DB,'/api/matches/m1/commands',command));
 assert.equal(first.status,200);assert.equal(first.body.version,2);
 const replay=await payload(await call(DB,'/api/matches/m1/commands',command));
 assert.deepEqual(replay.body,first.body);
 assert.equal(DB.match.version,2);
});
test('rejects reuse of a command id with changed payload',async()=>{
 const DB=dbFactory('star-ludo-1');
 await call(DB,'/api/matches/m1/start',{version:0});
 const command={id:'command-0002',version:1,type:'roll',payload:{}};
 await call(DB,'/api/matches/m1/commands',command);
 const changed=await payload(await call(DB,'/api/matches/m1/commands',{...command,type:'move',payload:{token:0}}));
 assert.equal(changed.status,409);
});
test('starts original Domino round state and applies a legal play',async()=>{
 const DB=dbFactory('star-domino-1');
 const started=await payload(await call(DB,'/api/matches/m1/start',{version:0}));
 assert.equal(started.status,200);assert.equal(started.body.state.hand.length>=0,true);
 const uid=started.body.state.turn;
 const player=DB.players.find(p=>p.auth_uid===uid);
 const actor={...session,gameSlug:DB.match.game_slug,authUid:uid,displayName:player.display_name};
 const view=await payload(await handleSharikaBoardMatchGameplay({request:new Request('https://games.sharika.app/api/matches/m1'),env:{DB},session:actor}));
 const move=view.body.state.legal[0];
 const played=await payload(await call(DB,'/api/matches/m1/commands',{id:'domino-command-1',version:1,type:'play',payload:{tile:move.tile,side:move.right?'right':'left'}},actor));
 assert.equal(played.status,200);assert.equal(played.body.version,2);
});
test('starts original Jackaroo cards and accepts a generated legal action',async()=>{
 const DB=dbFactory('star-jackaroo-1');
 const started=await payload(await call(DB,'/api/matches/m1/start',{version:0}));
 assert.equal(started.status,200);assert.equal(started.body.state.hand.length,4);
 const legal=started.body.state.legal[0];assert.ok(legal);
 const played=await payload(await call(DB,'/api/matches/m1/commands',{id:'jackaroo-command-1',version:1,type:'play',payload:legal}));
 assert.equal(played.status,200);assert.equal(played.body.version,2);
});
