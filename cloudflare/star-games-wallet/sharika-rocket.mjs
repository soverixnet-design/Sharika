const assert=(ok,code)=>{if(!ok)throw new Error(code)};
export const ROCKET_RATE=0.06;
export const ROCKET_MAX_CRASH_POINT=1000;
export const ROCKET_MAX_SLOT_STAKE=100000;
export const ROCKET_MAX_ROUND_STAKE=200000;
export function validateRocketBet({roundId,slot,amount,idempotencyKey,phase}){
 assert(typeof roundId==="string"&&/^rocket-[A-Za-z0-9-]{8,100}$/.test(roundId),"invalid_rocket_round");
 assert(Number.isInteger(slot)&&[0,1].includes(slot),"invalid_rocket_slot");
 assert(Number.isSafeInteger(amount)&&amount>0&&amount<=ROCKET_MAX_SLOT_STAKE,"rocket_stake_limit");
 assert(typeof idempotencyKey==="string"&&/^[A-Za-z0-9:_-]{8,200}$/.test(idempotencyKey),"invalid_rocket_idempotency_key");
 assert(phase==="bet","rocket_round_locked");
 return Object.freeze({roundId,slot,amount,idempotencyKey});
}
export function rocketMultiplier(rate,elapsedMs){
 assert(Number.isFinite(rate)&&rate>0&&rate<=1,"invalid_rocket_rate");
 assert(Number.isFinite(elapsedMs)&&elapsedMs>=0&&elapsedMs<=86400000,"invalid_rocket_elapsed");
 return Math.floor(Math.exp(rate*elapsedMs/1000)*100)/100;
}
export function rocketCashout({amount,rate,elapsedMs,crashPoint,phase}){
 assert(Number.isSafeInteger(amount)&&amount>0&&amount<=ROCKET_MAX_SLOT_STAKE,"rocket_stake_limit");
 assert(Number.isFinite(crashPoint)&&crashPoint>=1.01&&crashPoint<=ROCKET_MAX_CRASH_POINT,"invalid_rocket_crash_point");
 assert(phase==="run","rocket_round_locked");
 const point=rocketMultiplier(rate,ela --- TRUNCATED --- 3,094 chars