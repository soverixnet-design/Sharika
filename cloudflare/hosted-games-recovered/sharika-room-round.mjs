const CONFIGS = Object.freeze({
  "star-77":{slots:3,results:3,mult:[2,2,8],kind:"super77",roundMs:32000,revealMs:16000,settleMs:26000},
  "star-tp":{slots:3,results:3,mult:[3,3,3],kind:"teenpatti",chips:[10,100,1000,10000],roundMs:30000,revealMs:20000,settleMs:26000},
  "star-tpjp":{slots:3,results:3,mult:[3,3,3],kind:"teenpatti",chips:[10,100,1000,10000],roundMs:30000,revealMs:20000,settleMs:26000},
  lantern:{slots:8,results:8,mult:[5,5,5,5,10,15,25,45],kind:"lantern",chips:[100,1000,10000,100000],roundMs:30000,revealMs:18000,settleMs:26000},
  "star-food":{slots:8,results:8,mult:[10,15,25,45,5,5,5,5],kind:"food",chips:[100,1000,10000,100000],roundMs:33000,revealMs:21000,settleMs:27000},
  "star-fruit":{slots:8,results:8,mult:[5,5,5,5,10,10,20,40],kind:"fruit",chips:[100,1000,10000,100000],roundMs:44000,revealMs:21000,settleMs:38000},
  "star-lion":{slots:8,results:8,mult:[5,5,5,5,10,15,25,45],kind:"lion",chips:[100,1000,10000,100000],roundMs:39000,revealMs:21000,settleMs:33000},
  "star-monkey-1":{slots:10,results:8,mult:[50,24,14,10,9,7,5,3,4.3,1.27],kind:"monkey"},
  "star-monkey-2":{slots:10,results:8,mult:[50,24,14,10,9,7,5,3,4.3,1.27],kind:"monkey"},
  "star-monkey-3":{slots:10,results:8,mult:[50,24,14,10,9,7,5,3,4.3,1.27],kind:"monkey"},
  "star-football-1":{slots:10,results:10,mult:[2,5,8,18,66,50,100,88,30,20],kind:"football"},
  "star-football-2":{slots:10,results:10,mult:[2,5,8,18,66,50,100,88,30,20],kind:"football"},
  "star-football-3":{slots:10,results:10,mult:[2,5,8,18,66,50,100,88,30,20],kind:"football"},
  "star-racing-1":{slots:10,results:10,mult:[2,5,8,18,66,50,100,88,30,20],kind:"racing"},
  "star-racing-2":{slots:10,results:10,mult:[2,5,8,18,66,50,100,88,30,20],kind:"racing"},
  "star-racing-3":{slots:10,results:10,mult:[2,5,8,18,66,50,100,88,30,20],kind:"racing"},
  "star-forest-1":{slots:10,results:8,mult:[5,5,5,5,10,15,25,45,9.7,9.7],kind:"forest"},
  "star-forest-2":{slots:10,results:8,mult:[5,5,5,5,10,15,25,45,9.7,9.7],kind:"forest"},
  "star-forest-3":{slots:10,results:8,mult:[5,5,5,5,10,15,25,45,9.7,9.7],kind:"forest"},
  "star-royal-1":{slots:8,results:37,mult:[36,3,3,3,2,2,2,2],kind:"roulette"},
  "star-royal-2":{slots:8,results:37,mult:[36,3,3,3,2,2,2,2],kind:"roulette"},
  "star-royal-3":{slots:8,results:37,mult:[36,3,3,3,2,2,2,2],kind:"roulette"},
  "star-orbit-1":{slots:8,results:37,mult:[36,3,3,3,2,2,2,2],kind:"roulette"},
  "star-orbit-2":{slots:8,results:37,mult:[36,3,3,3,2,2,2,2],kind:"roulette"},
  "star-orbit-3":{slots:8,results:37,mult:[36,3,3,3,2,2,2,2],kind:"roulette"}
});
const REDS=new Set([1,3,5,7,9,12,14,16,18,19,21,23,25,27,30,32,34,36]);
const assertInt=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;

export function roomRoundConfig(gameSlug){
  const c=CONFIGS[gameSlug];
  if(!c)throw new Error("unsupported_room_round_game");
  return c;
}
export function roomRoundPhase(gameSlug,now=Date.now()){
  const c=roomRoundConfig(gameSlug),duration=c.roundMs||30000,n=Math.floor(now/duration),elapsed=now-n*duration;
  const betEnd=c.revealMs||20000,revealEnd=c.settleMs||26000;
  const phase=elapsed<betEnd?"bet":elapsed<revealEnd?"reveal":"settle";
  const end=phase==="bet"?betEnd:phase==="reveal"?revealEnd:duration;
  return {roundNo:n,roundId:String(n),phase,msLeft:Math.max(0,end-elapsed),endsAt:n*duration+end,revealAt:n*duration+betEnd,settleAt:n*duration+revealEnd};
}
export function evaluateTeenPattiHand(cards){
  if(!Array.isArray(cards)||cards.length!==3||!cards.every(c=>Number.isInteger(c?.rank)&&c.rank>=0&&c.rank<=12&&Number.isInteger(c?.suit)&&c.suit>=0&&c.suit<=3)){
    throw new Error("invalid_teen_patti_hand");
  }
  const ranks=cards.map(c=>c.rank).sort((a,b)=>a-b);
  const flush=cards.every(c=>c.suit===cards[0].suit),trio=ranks[0]===ranks[2];
  // Rank 12 is Ace. A-2-3 is the highest sequence in Teen Patti.
  const aceLow=ranks[0]===0&&ranks[1]===1&&ranks[2]===12;
  const straight=aceLow||(ranks[1]===ranks[0]+1&&ranks[2]===ranks[1]+1);
  const category=trio?6:straight&&flush?5:flush?4:straight?3:(ranks[0]===ranks[1]||ranks[1]===ranks[2])?2:1;
  const pairRank=ranks[0]===ranks[1]?ranks[0]:ranks[2];
  const kicker=ranks[0]===ranks[1]?ranks[2]:ranks[0];
  const tie=trio?[ranks[0]]:category===5||category===3?[aceLow?13:ranks[2]]:category===2?[pairRank,kicker]:ranks.slice().reverse();
  return {category,tie};
}
const tpHand=evaluateTeenPattiHand;
function tpDeal(seed){
  let x=(seed>>>0)||1;const rnd=()=>{x^=x<<13;x^=x>>>17;x^=x<<5;return x>>>0};
  const deck=Array.from({length:52},(_,i)=>({rank:i%13,suit:Math.floor(i/13)}));
  for(let i=deck.length-1;i>0;i--){const j=rnd()%(i+1);[deck[i],deck[j]]=[deck[j],deck[i]]}
  const pokers=[0,1,2].map(i=>deck.slice(i*3,i*3+3)),hands=pokers.map(tpHand);
  let best=0;for(let i=1;i<3;i++){let cmp=hands[i].category-hands[best].category;if(!cmp){for(let j=0;j<Math.max(hands[i].tie.length,hands[best].tie.length);j++){cmp=(hands[i].tie[j]||0)-(hands[best].tie[j]||0);if(cmp)break}}if(cmp>0)best=i}
  const lit=hands.map((h,i)=>({h,i})).filter(x=>x.h.category===hands[best].category&&x.h.tie.join(",")===hands[best].tie.join(",")).map(x=>x.i);
  return {main:best,lit,pokers,hand:hands[best].category};
}
function pick(c,seed){
  if(c.kind==="roulette")return seed%c.results;
  const weights=c.mult.slice(0,c.results).map(x=>1/Number(x)),sum=weights.reduce((a,x)=>a+x,0);
  let target=(seed/4294967296)*sum;
  for(let i=0;i<weights.length;i++){target-=weights[i];if(target<0)return i}
  return weights.length-1;
}
export function roomRoundWinningSlots(gameSlug,resultIndex,extra=null){
  const c=roomRoundConfig(gameSlug),n=resultIndex;
  if(c.kind==="super77"||c.kind==="teenpatti")return extra?.lit||[n];
  if(c.kind==="food"||c.kind==="fruit"||c.kind==="lion"||c.kind==="lantern"||c.kind==="forest")return extra?.lit||[n];
  if(c.kind==="monkey")return n<4?[n,8]:[n,9];
  if(c.kind==="football"||c.kind==="racing")return [n];
  if(n===0)return [0];
  return [Math.floor((n-1)/12)+1,REDS.has(n)?4:5,n%2===0?6:7];
}
export function createRoomRoundResult(gameSlug,seedA,seedB=seedA){
  const c=roomRoundConfig(gameSlug);
  const deal=c.kind==="teenpatti"?tpDeal((seedA^seedB)>>>0):null;
  const main=deal?deal.main:pick(c,seedA>>>0);
  let extra=deal?{lit:deal.lit,pokers:deal.pokers,hand:deal.hand}:null;
  if(c.kind==="forest"&&seedB%10===0)extra={lit:[main,8+(seedB%2)]};
  if(c.kind==="lion")extra={slot:-1};
  return {main,extra,lit:roomRoundWinningSlots(gameSlug,main,extra)};
}
export function validateRoomRoundBets(gameSlug,bets){
  const c=roomRoundConfig(gameSlug);
  if(!Array.isArray(bets)||bets.length<1||bets.length>c.slots)throw new Error("invalid_bet_list");
  const normalized=bets.map(x=>({slot:Number(x?.slot),amount:Number(x?.amount)}));
  if(!normalized.every(x=>assertInt(x.slot,0,c.slots-1)&&assertInt(x.amount,1,200000)))throw new Error("invalid_bet_slot_or_amount");
  const total=normalized.reduce((sum,x)=>sum+x.amount,0);
  if(!assertInt(total,1,400000))throw new Error("round_bet_limit_exceeded");
  // Preserve individual entries: the original engine floors payout per wager row.
  // Combining equal slots changes payouts for fractional multipliers.
  return {bets:normalized,total};
}
export function calculateRoomRoundPayout(gameSlug,bets,result){
  const c=roomRoundConfig(gameSlug),winning=new Set(roomRoundWinningSlots(gameSlug,result.main,result.extra));
  let stake=0,payout=0;
  for(const b of bets){const amount=Number(b.amount),slot=Number(b.slot);if(!assertInt(slot,0,c.slots-1)||!assertInt(amount,1,400000))throw new Error("invalid_persisted_bet");stake+=amount;if(winning.has(slot))payout+=Math.floor(amount*c.mult[slot]);}
  if(!Number.isSafeInteger(stake)||!Number.isSafeInteger(payout))throw new Error("room_round_amount_overflow");
  return {stake,payout,net:payout-stake,winningSlots:[...winning]};
}
export const ROOM_ROUND_GAME_SLUGS=Object.freeze(Object.keys(CONFIGS));
