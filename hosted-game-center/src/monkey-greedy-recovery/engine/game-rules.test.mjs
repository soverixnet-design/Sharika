import test from "node:test";
import assert from "node:assert/strict";
import { crashRound, rouletteRound, greedyBabyRound, fruitMachineRound } from "./game-rules.mjs";

const seq = (...values) => { let i = 0; return () => values[i++ % values.length]; };

test("Crash pays only when the server outcome reaches auto cashout", () => {
  assert.deepEqual(crashRound({ stake: 100, autoCashoutX: 2, rng: () => 0.2 }),
    { game: "crash", stake: 100, crashX: 4.95, autoCashoutX: 2, won: true, payout: 200 });
  assert.equal(crashRound({ stake: 100, autoCashoutX: 3, rng: () => 0.5 }).payout, 0);
});

test("roulette uses European pockets 0 through 36 and a 36:1 gross return", () => {
  const result = rouletteRound({ stake: 10, pocket: 12, rng: () => 12 / 37 });
  assert.equal(result.result, 12);
  assert.equal(result.payout, 360);
  assert.throws(() => rouletteRound({ stake: 10, pocket: 37 }), /pocket_out_of_range/);
});

test("Greedy Baby returns a server-selected symbol and fixed gross payout", () => {
  const result = greedyBabyRound({ stake: 20, choice: 2, rng: () => 2 / 6 });
  assert.equal(result.result, "ð");
  assert.equal(result.payout, 100);
});

test("Fruit Machine pays matching symbols and supports a bounded line bet", () => {
  const result = fruitMachineRound({ stake: 10, lineBet: 2, rng: seq(0.01, 0.02, 0.03) });
  assert.deepEqual(result.reels, ["ð", "ð", "ð"]);
  assert.equal(result.payout, 160);
  assert.throws(() => fruitMachineRound({ stake: 10, lineBet: 6 }), /line_bet_out_of_range/);
});

test("all games reject invalid stakes", () => {
  for (const run of [
    () => crashRound({ stake: 0 }),
    () => rouletteRound({ stake: -1, pocket: 1 }),
    () => greedyBabyRound({ stake: 1.5, choice: 0 }),
    () => fruitMachineRound({ stake: 0 })
  ]) assert.throws(run, /stake_out_of_range/);
});

test("Fruit Machine returns zero for non-matching reels", () => {
  const result = fruitMachineRound({ stake: 15, lineBet: 1, rng: seq(0.01, 0.36, 0.70) });
  assert.equal(result.won, false);
  assert.equal(result.payout, 0);
});
