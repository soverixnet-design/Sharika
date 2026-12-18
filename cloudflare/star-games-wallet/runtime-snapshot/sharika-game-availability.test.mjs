import test from 'node:test';
import assert from 'node:assert/strict';
import {readGameAvailability,requireGameEnabled} from './sharika-game-availability.mjs';

function dbFor(rows){
  return {prepare(sql){return {bind(id){this.id=id;return this;},async first(){
    assert.match(sql,/SELECT enabled FROM sharika_game_catalog/);
    return rows[this.id]===undefined?null:{enabled:rows[this.id]};
  }};}};
}

test('admin-disabled game is denied before any engine operation',async()=>{
  const db=dbFor({'star-lion':0});
  assert.deepEqual(await readGameAvailability(db,'star-lion'),{
    ok:true,enabled:false,managed:true
  });
  await assert.rejects(requireGameEnabled(db,'star-lion'),/game_disabled/);
});

test('admin-enabled game stays playable and unknown IDs remain dispatcher-controlled',async()=>{
  const db=dbFor({'star-tpjp':1});
  assert.equal((await requireGameEnabled(db,'star-tpjp')).enabled,true);
  assert.deepEqual(await readGameAvailability(db,'star-not-in-catalog'),{
    ok:true,enabled:true,managed:false
  });
});

test('missing catalogue binding and malformed game IDs fail closed',async()=>{
  assert.deepEqual(await readGameAvailability(null,'star-lion'),{
    ok:false,enabled:false,error:'game_catalog_binding_unavailable'
  });
  assert.deepEqual(await readGameAvailability(dbFor({}),'../admin'),{
    ok:false,enabled:false,error:'invalid_game_id'
  });
});
