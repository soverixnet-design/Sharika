import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {webcrypto} from 'node:crypto';
import {ORIGINAL_ROUND_MS,originalRoundClock,settleOriginalDueBets} from '../src/original-games.mjs';

globalThis.crypto ??= webcrypto;

test('Jackpot Fruit bets close exactly five seconds before verified results',()=>{
  const n=123456,starts=n*ORIGINAL_ROUND_MS;
  const jackpot=originalRoundClock(n,'jackpot-fruit');
  assert.equal(jackpot.starts_ms,starts);
  assert.equal(jackpot.bet_closes_ms,starts+35000);
  assert.equal(jackpot.closes_ms,starts+40000);
  assert.equal(jackpot.closes_ms-jackpot.bet_closes_ms,5000);
  for(const game of ['sovera-food','night-food']){
    const round=originalRoundClock(n,game);
    assert.equal(round.bet_closes_ms,starts+28000,'other game rules remain unchanged');
  }
});

test('settlement of many finished bets uses one D1 batch and conditional ledger-safe updates',async()=>{
  const seed='ab'.repeat(32),roundNo=123;
  const bets=[11,12,13,14].map(id=>({
    id,round_id:'sovera-food:'+roundNo,round_no:roundNo,
    game:'sovera-food',pick_index:id%8,amount:100,
    seed_hex:seed,commit_sha256:'ef'.repeat(32),
    closes_ms:Date.now()-1000
  }));
  let batches=0;
  const db={
    prepare(sql){
      return {
        sql,args:[],
        bind(...args){this.args=args;return this},
        async all(){
          assert.match(sql,/FROM sharika_original_game_bets b/);
          return {results:bets};
        },
        async run(){throw Error('Sequential D1 update should not be used when batch exists');}
      };
    },
    async batch(statements){
      batches++;
      assert.equal(statements.length,bets.length);
      for(const [i,statement] of statements.entries()){
        assert.match(statement.sql,/WHERE id=\? AND status='accepted'/);
        assert.equal(statement.args[2],bets[i].id);
        assert.ok(Number.isSafeInteger(statement.args[0]));
      }
      return statements.map(()=>({meta:{changes:1}}));
    }
  };
  assert.equal(await settleOriginalDueBets(db),bets.length);
  assert.equal(batches,1);
});

test('Jackpot Fruit inline UI code parses and never suppresses no-winner results',()=>{
  const path=new URL('../../android-staging/app/src/main/assets/original-games/jackpot-fruit.html',import.meta.url);
  const html=readFileSync(path,'utf8');
  assert.match(html,/id='jf-spin-panel'/);
  assert.match(html,/function showSpin\(d\)/);
  assert.match(html,/showRound\(d\)/);
  assert.doesNotMatch(html,/if\(!spent&&\!\(prev\.top_winners\|\|\[\]\)\.length\)return;/);
  assert.match(html,/touch-action:manipulation/);
  const scripts=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)]
    .map(m=>m[1]).filter(x=>x.trim());
  assert.ok(scripts.length>=1);
  for(const script of scripts)assert.doesNotThrow(()=>new Function(script));
});
