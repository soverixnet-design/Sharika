import test from 'node:test';
import assert from 'node:assert/strict';
import {handleSharikaSlot} from './sharika-slot-api.mjs';

function dbMock(){
 const calls=[];
 return {calls,prepare(sql){return {sql,args:[],bind(...args){this.args=args;return this;},
  async all(){calls.push({kind:'all',sql,args:this.args});return {results:[]};},
  async first(){calls.push({kind:'first',sql,args:this.args});return null;}
 };}};
}

test('slot state uses the current Sharika session balance, not an old slot receipt',async()=>{
 const DB=dbMock();
 const response=await handleSharikaSlot({
  request:new Request('https://games.sharika.app/v1/games/slot777/state',{method:'GET'}),
  env:{DB},
  session:{gameSlug:'star-777',gameMode:'room',authUid:'firebase:user-1',roomId:'room12345',tableId:'main',gameSessionToken:'T'.repeat(43),coins:4321}
 });
 assert.equal(response.status,200);
 const body=await response.json();
 assert.equal(body.balance,4321);
 assert.equal(DB.calls.some(x=>/credit_receipt_coins|debit_receipt_coins/.test(x.sql)),false);
});

test('slot state remains bound to the authenticated slot game slug',async()=>{
 const response=await handleSharikaSlot({
  request:new Request('https://games.sharika.app/v1/games/slot777/state',{method:'GET'}),
  env:{DB:dbMock()},
  session:{gameSlug:'star-777-pro',gameMode:'room',authUid:'firebase:user-1',roomId:'room12345',tableId:'main',gameSessionToken:'T'.repeat(43),coins:4321}
 });
 assert.equal(response.status,401);
});

test('Star 777 Pro uses its own authenticated Sharika slot route',async()=>{
 const DB=dbMock();
 const response=await handleSharikaSlot({
  request:new Request('https://games.sharika.app/v1/games/slot777pro/state',{method:'GET'}),
  env:{DB},
  session:{gameSlug:'star-777-pro',gameMode:'center',authUid:'qa-user',roomId:'center',tableId:'main',gameSessionToken:'P'.repeat(43),coins:9876}
 });
 assert.equal(response.status,200);
 const body=await response.json();
 assert.equal(body.balance,9876);
});
