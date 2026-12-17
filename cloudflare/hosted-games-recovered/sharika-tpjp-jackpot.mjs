const DEFAULT_GRADES=Object.freeze([10001,100000,1000000]);
const DEFAULT_PCTS=Object.freeze([0.1,0.3,0.5]);
const integer=(v)=>Number.isSafeInteger(v)&&v>=0;

export function tpjpContribution(stake){
 if(!Number.isSafeInteger(stake)||stake<1||stake>400000)throw new Error("invalid_tpjp_stake");
 return Math.floor(stake*0.01);
}

export function calculateTpjpJackpot({poolBefore,hand,mainSlot,bets,grades=DEFAULT_GRADES,pcts=DEFAULT_PCTS}){
 if(!integer(poolBefore))throw new Error("invalid_tpjp_pool");
 if(!Number.isInteger(hand)||hand<0||hand>6)throw new Error("invalid_tpjp_hand");
 if(!Number.isInteger(mainSlot)||mainSlot<0||mainSlot>2)throw new Error("invalid_tpjp_main_slot");
 if(!Array.isArray(bets))throw new Error("invalid_tpjp_bets");
 if(!Array.isArray(grades)||!Array.isArray(pcts)||grades.length!==3||pcts.length!==3)throw new Error("invalid_tpjp_grade_config");
 if(!grades.every((x,i)=>Number.isSafeInteger(x)&&x>0&&(i===0||x>grades[i-1]))||
    !pcts.every((x,i)=>typeof x==="number"&&Number.isFinite(x)&&x>0&&x<=1&&(i===0||x>=pcts[i-1])))
  throw new Error("invalid_tpjp_grade_config");
 const byPlayer=new Map();
 for(const bet of bets){
  if(!bet||typeof bet.authUid!=="string"||!bet.authUid||!Number.isInteger(bet.slot)||bet.slot<0||bet.slot>2||
     !Number.isSafeInteger(bet.amount)||bet.amount<1||bet.amount>400000)throw new Error("invalid_tpjp_bet");
  if(bet.slot===mainSlot)byPlayer.set(bet.authUid,(byPlayer.get(bet.authUid)||0)+bet.amount);
 }
 let mainTotal=0;
 for(const amount of byPlayer.values()){if(!Number.isSafeInteger(amount))throw new Error("tpjp_total_overflow");mainTotal+=amount;}
 if(!Number.isSafeInteger(mainTotal))throw new Error("tpjp_total_overflow");
 let grade=0,pct=0;
 if(hand===6)for(let i=0;i<grades.length;i++)if(mainTotal>=grades[i]){grade=grades[i];pct=pcts[i];}
 const event=grade>0&&mainTotal>0;
 const distributable=event?Math.floor(poolBefore*pct):0;
 const shares=event?[...byPlayer.entries()].map(([authUid,mainStake])=>({
  authUid,mainStake,share:Number((BigInt(distributable)*BigInt(mainStake))/BigInt(mainTotal))
 })).filter(x=>x.share>0):[];
 const paid=shares.reduce((sum,x)=>sum+x.share,0);
 if(!Number.isSafeInteger(paid)||paid>distributable||paid>poolBefore)throw new Error("tpjp_pool_overdraw");
 return {event,grade,pct,hand,mainSlot,mainTotal,poolBefore,distributable,paid,
  poolAfter:poolBefore-paid,winners:shares.length,shares};
}

export const TPJP_DEFAULT_GRADES=DEFAULT_GRADES;
export const TPJP_DEFAULT_PCTS=DEFAULT_PCTS;
