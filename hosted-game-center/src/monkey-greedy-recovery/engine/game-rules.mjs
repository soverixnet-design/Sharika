/**
 * Clean-room, server-authoritative game rules.
 * These are original baseline rules, not a claim of exact parity with any third-party game.
 * Production integration must persist rounds and use the hosted-wallet service adapter.
 */
const secureRandom = () => {
  const bytes = new Uint32Array(1);
  globalThis.crypto.getRandomValues(bytes);
  return bytes[0] / 0x1_0000_0000;
};

const integer = (value, name, min = 1, max = 1_000_000) => {
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new RangeError(name + "_out_of_range");
  }
  return value;
};

const pick = (rng, maxExclusive) => {
  const value = rng();
  if (!Number.isFinite(value) || value < 0 || value >= 1) throw new RangeError("rng_out_of_range");
  return Math.floor(value * maxExclusive);
};

export function crashRound({ stake, autoCashoutX = 2, rng = secureRandom }) {
  integer(stake, "stake");
  if (!Number.isFinite(autoCashoutX) || autoCashoutX < 1.01 || autoCashoutX > 100) {
    throw new RangeError("auto_cashout_out_of_range");
  }
  // Heavy-tailed crash distribution; house edge is applied before rounding.
  const u = Math.max(Number.EPSILON, rng());
  const crashX = Math.max(1, Math.floor((0.99 / u) * 100) / 100);
  const won = crashX >= autoCashoutX;
  return { game: "crash", stake, crashX, autoCashoutX, won,
    payout: won ? Math.floor(stake * autoCashoutX) : 0 };
}

export function rouletteRound({ stake, pocket, rng = secureRandom }) {
  integer(stake, "stake");
  if (!Number.isInteger(pocket) || pocket < 0 || pocket > 36) throw new RangeError("pocket_out_of_range");
  const result = pick(rng, 37);
  const won = result === pocket;
  return { game: "roulette", stake, pocket, result, won, payout: won ? stake * 36 : 0 };
}


const MONKEY_FOODS = Object.freeze([
 {id:"steak",symbol:"ð¥©",multiplier:50},{id:"drumstick",symbol:"ð",multiplier:24},
 {id:"pizza",symbol:"ð",multiplier:14},{id:"shrimp",symbol:"ð¦",multiplier:10},
 {id:"tomato",symbol:"ð",multiplier:9},{id:"lime",symbol:"ð",multiplier:7},
 {id:"lettuce",symbol:"ð¥¬",multiplier:5},{id:"mangosteen",symbol:"ð",multiplier:3}
]);
const MONKEY_GROUPS={veg:{multiplier:1.27,linked:"lime"},meat:{multiplier:4.3,linked:"shrimp"}};
const MONKEY_CHIPS = new Set([1000,5000,10000,20000]);
export function monkeyGreedyRound({bets,rng=secureRandom}) {
 if(!Array.isArray(bets)||bets.length<1||bets.length>50) throw new TypeError("invalid_bets");
 const counts=new Map();
 const clean=bets.map(b=>{
  if(!b||typeof b!=="object"||Array.isArray(b)||!["steak","drumstick","pizza","shrimp","tomato","lime","lettuce","mangosteen","veg","meat"].includes(b.target)) throw new TypeError("invalid_bet_target");
  integer(b.amount,"bet_amount");
  if(!MONKEY_CHIPS.has(b.amount)) throw new RangeError("invalid_chip_value");
  const count=(counts.get(b.target)||0)+1; if(count>9) throw new RangeError("basket_chip_limit"); counts.set(b.target,count);
  return {target:b.target,amount:b.amount};
 });
 const stake=clean.reduce((s,b)=>s+b.amount,0); integer(stake,"stake",1,1_000_000);
 const result=MONKEY_FOODS[pick(rng,MONKEY_FOODS.length)]; let payout=0; const wins=[];
 for(const bet of clean){
  const food=MONKEY_FOODS.find(x=>x.id===bet.target),group=MONKEY_GROUPS[bet.target];
  const mult=food?(food.id===result.id?food.multiplier:0):(group.linked===result.id?group.multiplier:0);
  const amount=Math.floor(bet.amount*mult);
  if(amount>0){payout+=amount;wins.push({target:bet.target,amount:bet.amount,multiplier:mult,payout:amount});}
 }
 return {game:"monkey-greedy",stake,result:result.id,symbol:result.symbol,multiplier:result.multiplier,won:payout>0,bets:clean,wins,payout};
}
const FRUITS = Object.freeze(["ð", "ð", "ð", "ð", "ð", "â­"]);
export function greedyBabyRound({ stake, choice, rng = secureRandom }) {
  integer(stake, "stake");
  if (!Number.isInteger(choice) || choice < 0 || choice >= FRUITS.length) throw new RangeError("choice_out_of_range");
  const result = pick(rng, FRUITS.length);
  const won = result === choice;
  return { game: "greedy-baby", stake, choice: FRUITS[choice], result: FRUITS[result], won,
    payout: won ? stake * 5 : 0 };
}

export function fruitMachineRound({ stake, lineBet = 1, rng = secureRandom }) {
  integer(stake, "stake");
  integer(lineBet, "line_bet", 1, 5);
  const reels = Array.from({ length: 3 }, () => FRUITS[pick(rng, FRUITS.length)]);
  const [a, b, c] = reels;
  const multiplier = a === b && b === c ? (a === "â­" ? 20 : 8) : a === b || b === c || a === c ? 2 : 0;
  return { game: "fruit-machine", stake, lineBet, reels, multiplier,
    won: multiplier > 0, payout: stake * lineBet * multiplier };
}

export const GAME_RULES = Object.freeze({
  crash: crashRound,
  roulette: rouletteRound,
  "greedy-baby": greedyBabyRound,
    "fruit-machine": fruitMachineRound,
  "monkey-greedy": monkeyGreedyRound
});
