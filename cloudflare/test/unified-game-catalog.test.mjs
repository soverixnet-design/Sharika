import test from 'node:test';
import assert from 'node:assert/strict';
import {GAME_DEFINITIONS,readGameCatalog,gameAcceptsBets,handleGameCatalogAdmin} from '../src/game-catalog.mjs';

test('Super Admin catalog contains all 69 unique games across all generations',()=>{
 assert.equal(GAME_DEFINITIONS.length,69);
 assert.equal(new Set(GAME_DEFINITIONS.map(game=>game.id)).size,69);
 const ids=new Set(GAME_DEFINITIONS.map(game=>game.id));
 for(const id of [
  'star-ludo-1','star-domino-3','star-jackaroo-3','star-royal-1','star-orbit-3',
  'star-football-2','star-racing-1','star-monkey-3','star-forest-2','star-box',
  'royal-slots','sovera-food','greedybaby','food-deluxe','sovera-gaddy','night-food',
  'jackpot-fruit','fruit-royale','greedy-wheel','greedy-classic','cleopatra',
  'royal-ace','food-wheel','arabnations','b45','blackbeard','crashrocket',
  'egyptianqueen','gateszagros','geyzargreedy','greedy','kawayasngar',
  'kurdishwolf','kurdistanbridge','lucky77','luckywheel','mrmar','oceanhunter',
  'roulette','teenpatti','zeustreasures'
 ])assert.ok(ids.has(id),id+' is in the unified catalog');
});

test('Kurdistan Bridge is free-play and non-wagering while Mr. Mar uses its staging D1 switch',async()=>{
 const db={prepare:()=>({
  all:async()=>({results:GAME_DEFINITIONS.map(game=>({id:game.id,enabled:1}))}),
  bind:()=>({first:async()=>({enabled:1})})
 })};
 const catalog=await readGameCatalog(db);
 for(const id of ['sovera-food','night-food','jackpot-fruit','food-wheel'])
  assert.equal(catalog.find(game=>game.id===id).enabled,false);
 assert.equal(catalog.find(game=>game.id==='kurdistanbridge').enabled,true);
 assert.equal(await gameAcceptsBets(db,'kurdistanbridge'),false);
 assert.equal(catalog.find(game=>game.id==='mrmar').enabled,true);
 assert.equal(await gameAcceptsBets(db,'mrmar'),true);
});

test('new recovered games remain locked when their staging catalog rows are not yet applied',async()=>{
 const db={prepare:()=>({all:async()=>({results:[]}),bind:()=>({first:async()=>null})})};
 const catalog=await readGameCatalog(db);
 for(const id of [
  'arabnations','geyzargreedy','kurdishwolf','lucky77','luckywheel','roulette',
  'teenpatti','b45','blackbeard','crashrocket','egyptianqueen','gateszagros',
  'kawayasngar','oceanhunter','zeustreasures','mrmar','kurdistanbridge','food-wheel'
 ])assert.equal(catalog.find(game=>game.id===id).enabled,false,id+' remains locked');
 assert.equal(await gameAcceptsBets(db,'b45'),false);
});


test('bulk recovered-game enable is Super Admin only and excludes pending engines',async()=>{
 const statements=[];
 const db={
  prepare(sql){return {bind(...args){const statement={sql,args};statements.push(statement);return statement;}}},
  async batch(items){assert.equal(items.length,46);return items.map(()=>({meta:{changes:1}}));}
 };
 const request=new Request('https://staging.invalid/game-catalog',{
  method:'PATCH',headers:{'content-type':'application/json'},
  body:JSON.stringify({action:'enable_recovered_originals'})
 });
 let replyValue=null;
 const reply=(value,status)=>{replyValue={value,status};return replyValue;};
 const fail=(error,status)=>({error,status});
 const denied=await handleGameCatalogAdmin({request:request.clone(),db,uid:'user-1',role:'finance',reply,fail,cors:{}});
 assert.equal(denied.status,403);
 assert.equal(statements.length,0);
 const result=await handleGameCatalogAdmin({request,db,uid:'super-1',role:'super',reply,fail,cors:{}});
 assert.equal(result.status,200);
 assert.equal(replyValue.value.enabled_count,15);
 assert.equal(replyValue.value.audited,true);
 const integrationRows=statements.filter(x=>x.sql.includes('INSERT INTO sharika_game_integrations'));
 assert.equal(integrationRows.length,15);
 const enabledIds=integrationRows.map(x=>x.args[0]);
 assert.equal(new Set(enabledIds).size,15);
 for(const blocked of ['mrmar','kurdistanbridge','greedy'])
  assert.ok(!enabledIds.includes(blocked),blocked+' must not be bulk-enabled');
 assert.ok(statements.some(x=>x.sql.includes('INSERT INTO sharika_admin_audit')&&
  x.args[1]==='recovered_games_bulk_enable'));
});
