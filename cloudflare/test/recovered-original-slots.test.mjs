import test from 'node:test';
import assert from 'node:assert/strict';
import {createRecoveredOriginalSlotRound,recoveredOriginalSlotGames} from '../src/recovered-original-slots.mjs';

const games=['blackbeard','egyptianqueen','gateszagros','kawayasngar','zeustreasures'];
test('all five recovered slot engines are registered',()=>{
 assert.deepEqual([...recoveredOriginalSlotGames()].sort(),games.slice().sort());
});
for(const game of games){
 test(game+' returns a deterministic server-owned round for the same committed seed',async()=>{
  const seed='0123456789abcdef'.repeat(4);
  const bet=['gateszagros','kawayasngar'].includes(game)?100:200;
  const a=await createRecoveredOriginalSlotRound(game,bet,seed);
  const b=await createRecoveredOriginalSlotRound(game,bet,seed);
  assert.deepEqual(a,b);
  assert.equal(a.round.bet,bet);
  assert.equal(a.round.total,Math.min(a.round.total,5000*bet));
  assert.ok(a.round.total>=0);
  assert.equal(a.commit_sha256.length,64);
  assert.equal(a.round.base.bet,bet);
  assert.ok(Array.isArray(a.round.free));
  if(game==='gateszagros'||game==='kawayasngar'){
   assert.equal(a.round.base.first.length,6);
   assert.equal(a.round.base.first[0].length,5);
   assert.ok(Array.isArray(a.round.base.steps));
  }else{
   assert.equal(a.round.base.grid.length,5);
   assert.equal(a.round.base.grid[0].length,3);
   assert.ok(Array.isArray(a.round.base.lines));
  }
 });
}
test('slot engines reject unknown games and non-configured stakes',async()=>{
 await assert.rejects(()=>createRecoveredOriginalSlotRound('not-a-game',100,'a'.repeat(64)),/slot_game_not_supported/);
 await assert.rejects(()=>createRecoveredOriginalSlotRound('blackbeard',150,'a'.repeat(64)),/invalid_bet/);
 await assert.rejects(()=>createRecoveredOriginalSlotRound('gateszagros',200,'a'.repeat(64)),/invalid_bet/);
});
test('a seed commitment changes when the seed changes',async()=>{
 const a=await createRecoveredOriginalSlotRound('blackbeard',200,'a'.repeat(64));
 const b=await createRecoveredOriginalSlotRound('blackbeard',200,'b'.repeat(64));
 assert.notEqual(a.commit_sha256,b.commit_sha256);
});
