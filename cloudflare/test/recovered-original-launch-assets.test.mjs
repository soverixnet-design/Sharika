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

test('Star and legacy catalog entries also expose concrete launch assets', async () => {
  const db = {
    prepare() {
      return {async all() { return {results: []}; }};
    }
  };
  const catalog = await readGameCatalog(db);
  for (const game of catalog) {
    assert.equal(typeof game.asset, 'string', game.id + ' must expose a launch asset');
    assert.ok(game.asset.startsWith('/games/'), game.id + ' must use the private game route');
  }
  const starIds = [
    'star-royal-1','star-royal-2','star-royal-3',
    'star-orbit-1','star-orbit-2','star-orbit-3',
    'star-football-1','star-football-2','star-football-3',
    'star-racing-1','star-racing-2','star-racing-3',
    'star-monkey-1','star-monkey-2','star-monkey-3',
    'star-forest-1','star-forest-2','star-forest-3',
    'star-77','star-777','star-777-pro','star-rocket','star-food',
    'lantern','star-fruit','star-tp','star-tpjp','star-lion',
    'star-ludo-1','star-ludo-2','star-ludo-3',
    'star-domino-1','star-domino-2','star-domino-3',
    'star-jackaroo-1','star-jackaroo-2','star-jackaroo-3'
  ];
  for (const id of starIds) {
    const game = catalog.find(item => item.id === id);
    assert.ok(game, 'Star catalog entry missing: ' + id);
    assert.equal(game.asset, '/games/' + id + '/index.html', id + ' must have a concrete launch path');
  }
  for (const [id,path] of [
    ['royal-ace','/games/original-games/royal-ace-deluxe.html'],
    ['cleopatra','/games/original-games/cleopatra-slot.html'],
    ['greedy-classic','/games/original-games/greedy-classic.html'],
    ['food-deluxe','/games/original-games/food-wheel-deluxe.html']
  ]) {
    const game = catalog.find(item => item.id === id);
    assert.ok(game, 'legacy catalog entry missing: ' + id);
    assert.equal(game.asset,path,id + ' must retain its legacy entry path');
  }
});
