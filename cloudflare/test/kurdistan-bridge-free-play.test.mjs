import assert from 'node:assert/strict';
import test from 'node:test';
import {gameAcceptsBets,readGameCatalog} from '../src/game-catalog.mjs';

test('Kurdistan Bridge can be published as a free server-replayed game but never accepts wallet bets',async()=>{
  const db={
    prepare(sql){
      return {
        all:async()=>({results:[{id:'kurdistanbridge',enabled:1}]}),
        bind:()=>({first:async()=>({enabled:1})})
      };
    }
  };
  const catalog=await readGameCatalog(db);
  assert.equal(catalog.find(game=>game.id==='kurdistanbridge').enabled,true);
  assert.equal(await gameAcceptsBets(db,'kurdistanbridge'),false);
});
