import test from 'node:test';
import assert from 'node:assert/strict';
import {handleSharikaBoardMatchLobby} from './sharika-board-match.mjs';

class FakeD1 {
  constructor(){this.matches=new Map();this.players=[];}
  prepare(sql){
    const db=this;
    return {bind(...args){return {
      async first(){
        if(sql.includes('SELECT * FROM sharika_board_matches'))return db.matches.get(args[0])||null;
        return null;
      },
      async all(){
        if(sql.includes('SELECT m.id,m.game_slug')) {
          return {results:[...db.matches.values()].filter(m=>
            m.game_slug===args[0]&&m.room_id===args[1]&&m.table_id===args[2]&&
            ['lobby','running'].includes(m.phase)).map(m=>({...m,players:db.players.filter(p=>p.match_id===m.id).length}))};
        }
        if(sql.includes('SELECT auth_uid,seat,display_name'))return {results:db.players.filter(p=>p.match_id===args[0]).sort((a,b)=>a.seat-b.seat)};
        return {results:[]};
      },
      async run(){
        if(sql.startsWith('INSERT INTO sharika_board_matches')) {
          const [id,game_slug,room_id,table_id,mode,created_by_uid]=args;
          db.matches.set(id,{id,game_slug,room_id,table_id,phase:'lobby',mode,max_players:4,created_by_uid,state_json:'{}',version:0,created_at:'now'});
          return {meta:{changes:1}};
        }
        if(sql.startsWith('INSERT INTO sharika_board_match_players')) {
          let match_id,auth_uid,seat,display_name,guardId;
          if(sql.includes('SELECT ?')){[match_id,auth_uid,seat,display_name,guardId]=args;}
          else {[match_id,auth_uid,display_name]=args;seat=0;guardId=match_id;}
          const match=db.matches.get(guardId||match_id);
          if(!match||match.phase!=='lobby')return {meta:{changes:0}};
          if(db.players.some(p=>p.match_id===match_id&&(p.auth_uid===auth_uid||p.seat===seat)))throw new Error('unique');
          db.players.push({match_id,auth_uid,seat,display_name});
          return {meta:{changes:1}};
        }
        if(sql.startsWith("UPDATE sharika_board_matches SET phase='running'")) {
          const [mode,state_json,id,version]=args,match=db.matches.get(id);
          if(!match||match.phase!=='lobby'||Number(match.version)!==Number(version))return {meta:{changes:0}};
          db.matches.set(id,{...match,phase:'running',mode,state_json,version:Number(version)+1});
          return {meta:{changes:1}};
        }
        return {meta:{changes:0}};
      }
    }}};
  }
  async batch(statements){for(const s of statements)await s.run();}
}
const session=(uid='u1',overrides={})=>({
  authUid:uid,gameSlug:'star-ludo-1',roomId:'room-A',tableId:'main',
  gameMode:'room',displayName:uid==='u1'?'Player One':'Player Two',...overrides
});
const req=(path,method='GET',body)=>new Request('https://games.sharika.app'+path,{
  method,headers:body?{'content-type':'application/json'}:{},
  body:body?JSON.stringify(body):undefined
});
const json=async response=>({status:response.status,body:await response.json()});

test('creates a room/table-scoped Sharika lobby and owner seat',async()=>{
  const DB=new FakeD1();
  const result=await json(await handleSharikaBoardMatchLobby({
    request:req('/api/matches','POST',{gameId:'star-ludo-1',mode:'classic'}),
    env:{DB},session:session()
  }));
  assert.equal(result.status,201);
  assert.equal(result.body.ownerUID,'u1');
  assert.equal(result.body.players.length,1);
  assert.equal(result.body.players[0].seat,0);
  assert.equal(DB.matches.get(result.body.id).room_id,'room-A');
  assert.equal(DB.matches.get(result.body.id).table_id,'main');
});

test('rejects a client-supplied room override',async()=>{
  const result=await json(await handleSharikaBoardMatchLobby({
    request:req('/api/matches','POST',{gameId:'star-ludo-1',roomId:'other-room'}),
    env:{DB:new FakeD1()},session:session()
  }));
  assert.equal(result.status,403);
  assert.equal(result.body.error,'wrong_room');
});

test('lists only matches in the authenticated room and table',async()=>{
  const DB=new FakeD1();
  DB.matches.set('m1',{id:'m1',game_slug:'star-ludo-1',room_id:'room-A',table_id:'main',phase:'lobby',mode:'quick',max_players:4,created_at:'now'});
  DB.matches.set('m2',{id:'m2',game_slug:'star-ludo-1',room_id:'room-B',table_id:'main',phase:'lobby',mode:'quick',max_players:4,created_at:'now'});
  const result=await json(await handleSharikaBoardMatchLobby({request:req('/api/matches'),env:{DB},session:session()}));
  assert.equal(result.status,200);
  assert.deepEqual(result.body.matches.map(x=>x.id),['m1']);
});

test('joins a match with a server-assigned seat inside the same room/table',async()=>{
  const DB=new FakeD1();
  DB.matches.set('m1',{id:'m1',game_slug:'star-ludo-1',room_id:'room-A',table_id:'main',phase:'lobby',mode:'quick',max_players:4,created_by_uid:'u1',state_json:'{}',version:0,created_at:'now'});
  DB.players.push({match_id:'m1',auth_uid:'u1',seat:0,display_name:'Player One'});
  const result=await json(await handleSharikaBoardMatchLobby({
    request:req('/api/matches/m1/join','POST'),env:{DB},session:session('u2')
  }));
  assert.equal(result.status,200);
  assert.equal(result.body.players.length,2);
  assert.equal(result.body.players[1].uid,'u2');
  assert.equal(result.body.players[1].seat,1);
});

test('starts Star Domino 3 through the gameplay adapter without wallet settlement',async()=>{
  const DB=new FakeD1();
  DB.matches.set('m1',{id:'m1',game_slug:'star-domino-3',room_id:'room-A',table_id:'main',phase:'lobby',mode:'standard',max_players:4,created_by_uid:'u1',state_json:'{}',version:0,created_at:'now'});
  DB.players.push(
    {match_id:'m1',auth_uid:'u1',seat:0,display_name:'Player One'},
    {match_id:'m1',auth_uid:'u2',seat:1,display_name:'Player Two'}
  );
  const result=await json(await handleSharikaBoardMatchLobby({
    request:req('/api/matches/m1/start','POST',{version:0}),env:{DB},
    session:session('u1',{gameSlug:'star-domino-3',publicNo:10000001})
  }));
  assert.equal(result.status,200);
  assert.equal(result.body.gameId,'star-domino-3');
  assert.equal(result.body.phase,'active');
  assert.equal(result.body.state.board.length,1);
  assert.ok(result.body.state.hand.length>=6);
  assert.equal(DB.matches.get('m1').phase,'running');
  assert.equal(DB.matches.get('m1').version,1);
});


test('accepts the recovered client name field but keeps the authenticated display name',async()=>{
  const DB=new FakeD1();
  const result=await json(await handleSharikaBoardMatchLobby({
    request:req('/api/matches','POST',{gameId:'star-domino-3',name:'Spoofed Client Name'}),
    env:{DB},session:session('u1',{gameSlug:'star-domino-3'})
  }));
  assert.equal(result.status,201);
  assert.equal(result.body.players[0].name,'Player One');
  assert.equal(DB.players[0].display_name,'Player One');
  assert.equal(DB.matches.get(result.body.id).mode,'standard');
});
