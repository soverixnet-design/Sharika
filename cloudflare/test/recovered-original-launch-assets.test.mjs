import test from 'node:test';
import assert from 'node:assert/strict';
import {readGameCatalog} from '../src/game-catalog.mjs';

const RECOVERED_ORIGINALS = [
  'arabnations','geyzargreedy','kurdishwolf','lucky77','luckywheel',
  'roulette','teenpatti','b45','blackbeard','crashrocket',
  'egyptianqueen','gateszagros','kawayasngar','oceanhunter','zeustreasures'
];

test('every recovered original game exposes the launch asset expected by Game Center', async () => {
  const db = {
    prepare() {
      return {
        async all() { return {results: RECOVERED_ORIGINALS.map(id => ({id, enabled: 1}))}; }
      };
    }
  };
  const catalog = await readGameCatalog(db);
  for (const id of RECOVERED_ORIGINALS) {
    const game = catalog.find(item => item.id === id);
    assert.ok(game, 'catalog entry missing: ' + id);
    assert.equal(game.asset, '/games/' + id + '/index.html', id + ' must have a concrete launch path');
    assert.equal(game.enabled, true, id + ' must remain enabled in this fixture');
  }
});
