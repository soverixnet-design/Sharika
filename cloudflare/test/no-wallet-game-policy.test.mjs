import test from 'node:test';
import assert from 'node:assert/strict';
import {NO_WALLET_GAME_IDS,HOSTED_MATCH_GAME_IDS} from '../src/private-center.mjs';

test('Kurdistan Bridge is a score-only game and never inherits a Sharika coin wallet',()=>{
  assert.equal(NO_WALLET_GAME_IDS.has('kurdistanbridge'),true);
  assert.equal(HOSTED_MATCH_GAME_IDS.has('kurdistanbridge'),false);
});

test('free hosted Ludo, Domino and Jackaroo retain their no-wallet policy',()=>{
  for(let n=1;n<=3;n++){
    for(const kind of ['ludo','domino','jackaroo']){
      const id='star-'+kind+'-'+n;
      assert.equal(NO_WALLET_GAME_IDS.has(id),true,id);
      assert.equal(HOSTED_MATCH_GAME_IDS.has(id),true,id);
    }
  }
});
