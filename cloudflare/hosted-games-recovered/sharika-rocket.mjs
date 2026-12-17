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
 const point=rocketMultiplier(rate,elapsedMs);
 assert(point<crashPoint,"rocket_already_crashed");
 const reward=Math.floor(amount*point);
 assert(Number.isSafeInteger(reward)&&reward>=0,"rocket_payout_overflow");
 return Object.freeze({point,reward});
}
export function rocketAutoCashout({amount,target,rate,elapsedMs,crashPoint,phase}){
 assert(Number.isFinite(target)&&target>=1.01&&target<=1000000,"invalid_rocket_auto_target");
 assert(Number.isSafeInteger(amount)&&amount>0&&amount<=ROCKET_MAX_SLOT_STAKE,"rocket_stake_limit");
 assert(phase==="run"||phase==="crashed"||phase==="settle","rocket_round_locked");
 if(target>=crashPoint)return Object.freeze({triggered:false,reason:"target_at_or_above_crash"});
 const point=rocketMultiplier(rate,elapsedMs);
 if(point<target)return Object.freeze({triggered:false,reason:"target_not_reached"});
 const reward=Math.floor(amount*target);
 assert(Number.isSafeInteger(reward)&&reward>=0,"rocket_payout_overflow");
 return Object.freeze({triggered:true,point:target,reward});
}
export function validateRocketRoundTotal(existingTotal,amount){
 assert(Number.isSafeInteger(existingTotal)&&existingTotal>=0,"invalid_rocket_existing_total");
 assert(Number.isSafeInteger(amount)&&amount>0&&amount<=ROCKET_MAX_SLOT_STAKE,"rocket_stake_limit");
 assert(existingTotal+amount<=ROCKET_MAX_ROUND_STAKE,"rocket_round_stake_limit");
 return existingTotal+amount;
}

export function rocketCrashPoint(randomWord){
 assert(Number.isInteger(randomWord)&&randomWord>=0&&randomWord<=0xffffffff,"invalid_rocket_random_word");
 const u=(randomWord+1)/4294967297;
 return Math.max(1.01,Math.min(1000,Math.floor((1/(1-u))*100)/100));
}
