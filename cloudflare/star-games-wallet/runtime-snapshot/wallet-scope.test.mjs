import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ROOM_ROUND_GAME_SLUGS, roomRoundConfig } from './sharika-room-round.mjs';

const read = name => readFileSync(fileURLToPath(new URL(name, import.meta.url)), 'utf8');
const freeBoardGames = [
  'star-ludo-1','star-ludo-2','star-ludo-3',
  'star-domino-1','star-domino-2','star-domino-3',
  'star-jackaroo-1','star-jackaroo-2','star-jackaroo-3'
];
const coinRoundGames = [
  'star-77','star-tp','star-tpjp','lantern','star-food','star-fruit','star-lion',
  'star-monkey-1','star-monkey-2','star-monkey-3',
  'star-football-1','star-football-2','star-football-3',
  'star-racing-1','star-racing-2','star-racing-3',
  'star-forest-1','star-forest-2','star-forest-3',
  'star-royal-1','star-royal-2','star-royal-3',
  'star-orbit-1','star-orbit-2','star-orbit-3'
];

test('Ludo, Domino and Jackaroo remain outside every coin round handler', () => {
  for (const slug of freeBoardGames) {
    assert.equal(ROOM_ROUND_GAME_SLUGS.includes(slug), false, slug);
  }
  assert.equal(ROOM_ROUND_GAME_SLUGS.length, 25);
  const lobby = read('sharika-board-match.mjs');
  const gameplay = read('sharika-board-match-gameplay.mjs');
  for (const source of [lobby, gameplay]) {
    assert.doesNotMatch(source, /sharika-wallet-saga|transactSharikaGameCoins|executeHostedGameWalletIntent/);
  }
});

test('all 25 coin round games have a validated server-side game configuration', () => {
  assert.deepEqual([...ROOM_ROUND_GAME_SLUGS].sort(), [...coinRoundGames].sort());
  for (const slug of coinRoundGames) assert.ok(roomRoundConfig(slug), slug);
});

test('Star 777 and Star 777 Pro are assigned to the separate coin slot adapter', () => {
  const source = read('sharika-slot-api.mjs');
  assert.match(source, /star-777/);
  assert.match(source, /star-777-pro/);
  assert.match(source, /createHostedGameWalletIntent/);
  assert.match(source, /executeHostedGameWalletIntent/);
});

test('Star Rocket is assigned to its separate coin bet/cashout adapter', () => {
  const source = read('sharika-rocket-api.mjs');
  assert.match(source, /const SLUG='star-rocket'/);
  assert.match(source, /createHostedGameWalletIntent/);
  assert.match(source, /executeHostedGameWalletIntent/);
});

test('coin-enabled runtime contains no client-side Sharika balance mutation path', () => {
  for (const name of ['sharika-room-round-api.mjs','sharika-slot-api.mjs','sharika-rocket-api.mjs']) {
    const source = read(name);
    assert.doesNotMatch(source, /localStorage\.setItem\([^\n]*(?:balance|coins)/i);
    assert.doesNotMatch(source, /session\.coins\s*[-+]=/);
  }
});
