import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {handleClubAdmin} from '../src/admin-clubs.mjs';

const reply=(data,status=200)=>Response.json(data,{status});
const fail=(reason,status)=>Response.json({error:reason},{status});
function setup(){
  const executed=[],state={name:'Banglade',status:'active',avatar:'',members:3};
  const db={
    prepare(sql){
      return {sql,args:[],bind(...a){this.args=a;return this;},
        async first(){
          if(sql.includes('FROM sharika_clubs WHERE id=?'))
            return {id:7,name:state.name,status:state.status};
          if(sql.includes('FROM sharika_clubs c JOIN sharika_users u ON u.auth_uid=c.owner WHERE c.id=?'))
            return {id:7,name:state.name,status:state.status,avatar:state.avatar,owner_public_id:10000001};
          return null;
        },
        async all(){
          return {results:[{id:7,name:state.name,status:state.status,member_count:state.members,owner_public_id:10000001}]};
        }
      };
    },
    async batch(operations){
      for(const operation of operations){
        executed.push({sql:operation.sql,args:operation.args});
        if(operation.sql.startsWith('UPDATE sharika_clubs SET status'))state.status='dissolved';
        if(operation.sql.startsWith('UPDATE sharika_clubs SET avatar'))state.avatar=operation.args[0];
        if(operation.sql.startsWith('DELETE FROM sharika_club_members'))state.members=0;
      }
      return operations.map(()=>({meta:{changes:1}}));
    }
  };
  return {db,executed,state};
}
async function invoke(f,role,operation,method='GET',body){
  const request=new Request('https://example.test/api/v1/admin/'+operation,{
    method,headers:body===undefined?undefined:{'content-type':'application/json'},
    body:body===undefined?undefined:JSON.stringify({club_id:7,reason:'fixture test',...body})
  });
  const response=await handleClubAdmin({
    request,env:{DB:f.db},uid:'verified_admin_uid',actor:{role},operation,
    cors:{},reply,fail
  });
  return {status:response.status,data:await response.json()};
}
test('Only Super Admin may inspect or modify clubs',async()=>{
  const f=setup();
  assert.equal((await invoke(f,'support','clubs/list')).status,403);
  const list=await invoke(f,'super','clubs/list');
  assert.equal(list.status,200);
  assert.equal(list.data.clubs[0].name,'Banglade');
  assert.equal((await invoke(f,'support','clubs/dissolve','POST',{
    confirm_id:7,confirm_name:'Banglade',confirm:'DISSOLVE'
  })).status,403);
  assert.equal(f.executed.length,0);
});
test('Super Admin must type exact club name and ID before permanent close',async()=>{
  const f=setup();
  for(const body of [
    {confirm_id:7,confirm_name:'Bangladesh',confirm:'DISSOLVE'},
    {confirm_id:8,confirm_name:'Banglade',confirm:'DISSOLVE'},
    {confirm_id:7,confirm_name:'Banglade',club_id:0}
  ])assert.equal((await invoke(f,'super','clubs/dissolve','POST',body)).status,400);
  assert.equal(f.executed.length,0);
  const req={confirm_id:7,confirm_name:'Banglade',confirm:'DISSOLVE'};
  const result=await invoke(f,'super','clubs/dissolve','POST',req);
  assert.equal(result.status,200);
  assert.equal(result.data.audited,true);
  assert.equal(f.state.status,'dissolved');
  assert.equal(f.state.members,0);
  const sql=f.executed.map(e=>e.sql).join(';');
  assert.match(sql,/INSERT INTO sharika_admin_audit/);
  assert.match(sql,/club/i);
  assert.doesNotMatch(sql,/DELETE FROM sharika_wallet_ledger|DELETE FROM sharika_club_gifts|DELETE FROM sharika_club_awards/);
  const again=await invoke(f,'super','clubs/dissolve','POST',req);
  assert.equal(again.data.already_dissolved,true);
  assert.equal(f.executed.filter(e=>e.sql.startsWith('DELETE')).length,3);
});
test('Super Admin photo must be compressed image, never arbitrary URL or SVG',async()=>{
  const f=setup();
  for(const value of ['https://untrusted.test/img.png','data:image/svg+xml;base64,PHN2Zz4=','data:image/png;base64,abc'])
    assert.equal((await invoke(f,'super','clubs/avatar','POST',{avatar:value})).status,400);
  const img='data:image/png;base64,iVBORw0KGgoAAAABJRU5ErkJggg==';
  const result=await invoke(f,'super','clubs/avatar','POST',{avatar:img});
  assert.equal(result.status,200);
  assert.equal(f.state.avatar,img);
  assert.ok(f.executed.some(e=>e.args[1]==='club_avatar_update'));
});
test('Native signed-in allowlist includes Club avatar and dissolve with no broad wildcard',()=>{
  const java=readFileSync(new URL('../../android-staging/app/src/main/java/com/soverixnet/sharika/SharikaActivity.java',import.meta.url),'utf8');
  assert.match(java,/offer\|take\|announce\|avatar\|dissolve/);
  assert.match(java,/if \(path\.startsWith\("\/api\/v1\/clubs\/"\)\)/);
  assert.match(java,/return method\.equals\("POST"\) && path\.matches/);
  const ui=readFileSync(new URL('../../admin/connection.js',import.meta.url),'utf8');
  assert.ok(ui.includes("api('GET','clubs/inspect?id='"));
  assert.ok(ui.includes("api('POST','clubs/'+action,payload)"));
});
