// Deterministic Crash Rocket math ported from recovered crashrocket/js/localserver.js.
// This is an engine primitive only: no D1 round scheduler, live WebSocket room,
// or wallet mutation is enabled by this module.
const enc=new TextEncoder(),hex=b=>Array.from(b,x=>x.toString(16).padStart(2,'0')).join('');
async function digest(s){return new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(s)));}
async function uniform(seed,label){const d=await digest(seed+'|'+label);return Number(BigInt('0x'+hex(d).slice(0,13)))/0x10000000000000;}
export const CRASH_ROCKET_RULES=Object.freeze({
 chips:[100,400,1000,5000,10000,50000],maxBetPerRound:100000,
 bettingMs:12000,drawMs:3000,resultMs:5000,gapMs:1000,launchMs:1500,
 rate:0.1,maxMultiplier:100,jackpotAt:10,jackpotShare:0.1
});
export async function createCrashRocketRound(seedHex){
 const seed=seedHex||hex(crypto.getRandomValues(new Uint8Array(32)));
 if(!/^[a-f0-9]{64}$/i.test(seed))throw new Error('invalid_seed');
 const r=await uniform(seed,'crash-point');
 // Original game stores multiplier in hundredths and clamps to 1.00x–100.00x.
 const crashCents=Math.max(100,Math.min(10000,Math.floor(97/(1-r))));
 return {seed_hex:seed,commit_sha256:hex(await digest(seed)),crash_cents:crashCents,
  crash_multiplier:crashCents/100,launch_ms:CRASH_ROCKET_RULES.launchMs};
}
export function crashRocketJackpotEligible(crashCents){
 return Number.isSafeInteger(crashCents)&&crashCents>CRASH_ROCKET_RULES.jackpotAt*100&&crashCents<=10000;
}
export function crashRocketMultiplier(elapsedMs){
 if(!Number.isFinite(elapsedMs)||elapsedMs<0)throw new Error('invalid_elapsed_time');
 return Math.min(10000,Math.floor(100*Math.exp(CRASH_ROCKET_RULES.rate*elapsedMs/1000)+1e-6));
}
export function settleCrashRocketCashout({amount,elapsedMs,crashCents}){
 if(!Number.isSafeInteger(amount)||!CRASH_ROCKET_RULES.chips.includes(amount))throw new Error('invalid_bet');
 if(!Number.isSafeInteger(crashCents)||crashCents<100||crashCents>10000)throw new Error('invalid_crash_point');
 const multiplier=crashRocketMultiplier(elapsedMs);
 if(multiplier>=crashCents)return {ok:false,error:'crashed',multiplier:multiplier/100,payout:0};
 return {ok:true,multiplier:multiplier/100,payout:Math.floor(amount*multiplier/100)};
}
export function allocateCrashRocketJackpot(bets,jackpotBalance){
 if(!Array.isArray(bets)||!Number.isSafeInteger(jackpotBalance)||jackpotBalance<0)throw new Error('invalid_jackpot');
 const eligible=bets.filter(b=>!b.cashed&&Number.isSafeInteger(b.amount)&&b.amount>0);
 const total=eligible.reduce((n,b)=>n+b.amount,0);
 if(!total||!eligible.length)return {paid:0,remaining:jackpotBalance,winners:[]};
 const pool=Math.floor(jackpotBalance*CRASH_ROCKET_RULES.jackpotShare),winners=[];
 let paid=0;
 for(let i=0;i<eligible.length;i++){
  const amount=Math.floor(pool*eligible[i].amount/total);
  paid+=amount;winners.push({slot:eligible[i].slot,amount});
 }
 return {paid,remaining:jackpotBalance-paid,winners};
}
