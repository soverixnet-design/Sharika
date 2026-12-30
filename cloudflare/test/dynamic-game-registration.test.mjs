import test from 'node:test';
import assert from 'node:assert/strict';
import {handleGameCatalogAdmin} from '../src/game-catalog.mjs';

function mockDb(existing=null){
  const statements=[];
  const db={
    prepare(sql){
      const statement={sql,args:[],bind(...args){this.args=args;return this;},
        async first(){return existing;}};
      statements.push(statement);
      return statement;
    },
    async batch(items){return items.map(()=>({meta:{changes:1}}));}
  };
  return {db,statements};
}
const reply=(body,status=200)=>({body,status});
const fail=(error,status=400)=>({error,status});

test('only Super Admin can register a new dynamic game',async()=>{
  const {db,statements}=mockDb();
  const result=await handleGameCatalogAdmin({
    request:new Request('https://staging.example/api/v1/admin/game-catalog',{
      method:'PATCH',body:JSON.stringify({action:'register_dynamic_game',id:'new-game',name:'নতুন গেম'})
    }),
    db,uid:'admin-1',role:'finance',reply,fail,cors:{}
  });
  assert.equal(result.error,'admin_permission_denied');
  assert.equal(statements.length,0);
});

test('registration creates an audited disabled draft without wallet writes',async()=>{
  const {db,statements}=mockDb();
  const result=await handleGameCatalogAdmin({
    request:new Request('https://staging.example/api/v1/admin/game-catalog',{
      method:'PATCH',body:JSON.stringify({action:'register_dynamic_game',id:'new-game',name:'নতুন গেম'})
    }),
    db,uid:'admin-1',role:'super',reply,fail,cors:{}
  });
  assert.equal(result.status,201);
  assert.equal(result.body.registered,true);
  assert.equal(result.body.enabled,false);
  assert.equal(result.body.published,false);
  assert.equal(result.body.wallet_changed,false);
  assert.equal(statements.length,5); // duplicate lookup plus four atomic writes
  const sql=statements.map(x=>x.sql).join('\n').toLowerCase();
  assert.match(sql,/insert into sharika_game_catalog/);
  assert.match(sql,/insert into sharika_center_publishing/);
  assert.match(sql,/insert into sharika_game_integrations/);
  assert.match(sql,/insert into sharika_admin_audit/);
  assert.doesNotMatch(sql,/sharika_users|sharika_wallet_ledger|wallet_intent|settlement/);
});

test('registration rejects malformed IDs and duplicate IDs',async()=>{
  const invalid=mockDb();
  const bad=await handleGameCatalogAdmin({
    request:new Request('https://staging.example/api/v1/admin/game-catalog',{
      method:'PATCH',body:JSON.stringify({action:'register_dynamic_game',id:'../evil',name:'Bad'})
    }),
    db:invalid.db,uid:'admin-1',role:'super',reply,fail,cors:{}
  });
  assert.equal(bad.error,'invalid_dynamic_game_registration');
  assert.equal(invalid.statements.length,0);

  const duplicate=mockDb({game_slug:'new-game'});
  const repeated=await handleGameCatalogAdmin({
    request:new Request('https://staging.example/api/v1/admin/game-catalog',{
      method:'PATCH',body:JSON.stringify({action:'register_dynamic_game',id:'new-game',name:'New Game'})
    }),
    db:duplicate.db,uid:'admin-1',role:'super',reply,fail,cors:{}
  });
  assert.equal(repeated.error,'dynamic_game_already_registered');
  assert.equal(duplicate.statements.length,1);
});
