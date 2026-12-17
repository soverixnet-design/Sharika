import test from 'node:test';
import assert from 'node:assert/strict';
import {handleGameInviteApp,handleGameMatchmakingApp} from '../src/game-invites.mjs';

const actor={auth_uid:'auth-a',public_no:12345678,name:'Player A',status:'active'};
const target={auth_uid:'auth-b',public_no:87654321,name:'Player B',status:'active'};
const integration={game_slug:'star-ludo-1',enabled:1,multiplayer:1,wallet_mode:'sharika-coins'};
const publication={id:'star-ludo-1'};
const response=(data,status=200)=>({data,status});
const reply=(data,status)=>response(data,status);
const fail=(error,status)=>response({error},status);

function inviteDb(){
 const batches=[];
 const db={
  batches,
  prepare(sql){
   let params=[];
   const statement={sql,get params(){return params;},
    bind(...values){params=values;return statement;},
    async first(){
     if(sql.includes('SELECT auth_uid,public_no,name,status FROM sharika_users WHERE auth_uid=?'))return actor;
     if(sql.includes('SELECT game_slug,multiplayer,enabled,wallet_mode FROM sharika_game_integrations'))return integration;
     if(sql.includes('SELECT p.id FROM sharika_center_publishing'))return publication;
     if(sql.includes('SELECT auth_uid,public_no,name,status FROM sharika_users WHERE public_no=?'))return target;
     if(sql.includes('SELECT COUNT(*) AS n FROM sharika_follows'))return {n:2};
     if(sql.includes('sharika_private_message_blocks'))return null;
     if(sql.includes('SELECT invite_id,match_id,status FROM sharika_game_invites'))return null;
     if(sql.includes('SELECT 1 AS busy'))return null;
     if(sql.includes('SELECT id,body,created_at FROM sharika_private_messages'))return {id:91,body:params[0],created_at:'2026-12-17 00:00:00'};
     return null;
    },
    async all(){return {results:[]};},
    async run(){return {success:true};}
   };
   return statement;
  },
  async batch(statements){batches.push(statements.map(x=>({sql:x.sql,params:x.params})));return {success:true};}
 };
 return db;
}

test('friend game invite writes a structured message into the recipient inbox',async()=>{
 const db=inviteDb();let pushArgs=null;
 const req=new Request('https://api.example/api/v1/game-invites',{
  method:'POST',headers:{'content-type':'application/json'},
  body:JSON.stringify({game_slug:'star-ludo-1',source_type:'friend',target_public_id:'87654321',
   table_id:'main',request_id:'request-id-123456'})
 });
 const result=await handleGameInviteApp({request:req,path:'/api/v1/game-invites',db,uid:actor.auth_uid,
  reply,fail,cors:{},env:{SHARIKA_ENV:'staging'},
  pushMessage:async(env,args)=>{pushArgs={env,args};}});
 assert.equal(result.status,201);
 assert.equal(db.batches.length,1);
 const statements=db.batches[0];
 const message=statements.find(x=>x.sql.includes('INSERT INTO sharika_private_messages'));
 assert.ok(message,'private message insert is part of the invite transaction');
 const payload=JSON.parse(message.params[2]);
 assert.equal(payload.type,'sharika_game_invite');
 assert.equal(payload.game_slug,'star-ludo-1');
 assert.equal(payload.status,'pending');
 assert.equal(message.params[1],target.auth_uid);
 assert.equal(pushArgs.args.recipientUid,target.auth_uid);
 assert.equal(result.data.invite.message_id,91);
});

test('game invite refuses recipients without mutual-follow message permission',async()=>{
 const db=inviteDb();
 const original=db.prepare.bind(db);
 db.prepare=(sql)=>{
  const stmt=original(sql);
  if(sql.includes('SELECT COUNT(*) AS n FROM sharika_follows')){
   return {bind(){return {first:async()=>({n:1})};}};
  }
  return stmt;
 };
 const req=new Request('https://api.example/api/v1/game-invites',{
  method:'POST',headers:{'content-type':'application/json'},
  body:JSON.stringify({game_slug:'star-ludo-1',source_type:'friend',target_public_id:'87654321',
   request_id:'request-id-123456'})
 });
 const result=await handleGameInviteApp({request:req,path:'/api/v1/game-invites',db,uid:actor.auth_uid,reply,fail,cors:{}});
 assert.equal(result.status,403);
 assert.equal(result.data.error,'mutual_follow_required');
 assert.equal(db.batches.length,0);
});

test('random matchmaking rejects unsupported games before creating a queue',async()=>{
 let insertCalled=false;
 const db={
  prepare(sql){
   let params=[];
   const stmt={bind(...v){params=v;return stmt;},
    async first(){
     if(sql.includes('SELECT auth_uid,public_no,name,status FROM sharika_users'))return actor;
     if(sql.includes('SELECT game_slug,multiplayer,enabled FROM sharika_game_integrations'))return integration;
     if(sql.includes('SELECT p.id FROM sharika_center_publishing'))return publication;
     return null;
    },
    async run(){insertCalled=true;return {success:true};}};
   return stmt;
  }
 };
 const req=new Request('https://api.example/api/v1/game-matchmaking/queue',{
  method:'POST',headers:{'content-type':'application/json'},
  body:JSON.stringify({game_slug:'not-a-game',request_id:'request-id-123456'})
 });
 const result=await handleGameMatchmakingApp({request:req,path:'/api/v1/game-matchmaking/queue',db,uid:actor.auth_uid,reply,fail,cors:{}});
 assert.equal(result.status,400);
 assert.equal(result.data.error,'invalid_matchmaking_request');
 assert.equal(insertCalled,false);
});
