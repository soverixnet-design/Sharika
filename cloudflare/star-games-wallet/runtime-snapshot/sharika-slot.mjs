import {evaluateStarBox,validateStarBoxPick} from './sharika-star-box.mjs';

const SLUGS=new Set(["star-777","star-777-pro","star-box"]);
const LINES=[[0,1,2],[0,4,8],[3,4,5],[6,7,8],[6,4,2]];
const assert=(ok,code)=>{if(!ok)throw new Error(code)};
export function validateSlotSpin(gameSlug,amount,idempotencyKey){
  assert(SLUGS.has(gameSlug),"unsupported_slot_game");
  assert(Number.isSafeInteger(amount)&&amount>0&&amount<=100000,"slot_stake_limit");
  if(gameSlug==="star-box")assert(amount>=50,"star_box_stake_limit");
  assert(typeof idempotencyKey==="string"&&idempotencyKey.length>=8&&idempotencyKey.length<=200&&/^[A-Za-z0-9:_-]+$/.test(idempotencyKey),"invalid_slot_idempotency_key");
  return Object.freeze({gameSlug,amount,idempotencyKey});
}
function slot777(random){
  assert(Array.isArray(random)&&random.length>=12&&random.slice(0,12).every(x=>Number.isSafeInteger(x)&&x>=0),"invalid_slot_random_source");
  const symbols=[0,1,2,3,4,5,6,7],grid=Array.from({length:9},(_,i)=>symbols[random[i]%symbols.length]),row=grid.slice(3,6);
  let lineOdds=0;
  if(row[0]===row[1]&&row[1]===row[2]&&row[0]!==7)lineOdds=[2,4,6,8,15,25,50][row[0]];
  else if(row.every(x=>[4,5,6].includes(x)))lineOdds=5;
  else if(row.every(x=>[1,2,3].includes(x)))lineOdds=1;
  const bonus=[];let chain=false,cum=0;const values=[0,1,2,3,4,5,6,7,1,2,3,5,10,0];
  for(let i=0;i<3;i++){const v=random[9+i]%100,mid=v<22?8:v<44?9:v<60?10:v<72?11:v<80?12:13;
    if(i===0){chain=mid===13;cum=chain?1:(values[mid]||0)}
    else if(chain)cum=Math.min(50,cum+(values[mid]||0));
    bonus.push([7,mid,7]);}
  const odds=lineOdds>0?Math.min(50,lineOdds*cum):0;
  return {odds,detail:{grid,bonusReel:bonus,lineOdds,lit:lineOdds>0?[3,4,5]:[]}};
}
function slotPro(random){
  assert(Array.isArray(random)&&random.length>=9&&random.slice(0,9).every(x=>Number.isSafeInteger(x)&&x>=0),"invalid_slot_random_source");
  const grid=Array.from({length:9},(_,i)=>random[i]%7),lineDetails=[];
  for(let i=0;i<LINES.length;i++){const [x,y,z]=LINES[i].map(n=>grid[n]);
    if(x===y&&y===z)lineDetails.push({lineIndex:i,symbolIndex:x,matchCount:3,mult:[1,3,6,10,20,60,100][x]});
    else if(x===y&&x===0)lineDetails.push({lineIndex:i,symbolIndex:0,matchCount:2,mult:0.6});}
  const odds=Math.round(lineDetails.reduce((s,x)=>s+x.mult,0)*1e6)/1e6;
  const lit=[...new Set(lineDetails.flatMap(x=>LINES[x.lineIndex].slice(0,x.matchCount)))].sort((a,b)=>a-b);
  return {odds,detail:{grid,lineDetails,lit}};
}
export function evaluateSlotSpin(gameSlug,amount,randomValues,options={}){
  assert(SLUGS.has(gameSlug),"unsupported_slot_game");
  assert(Number.isSafeInteger(amount)&&amount>0&&amount<=100000,"slot_stake_limit");
  if(gameSlug==="star-box"){
    const pick=validateStarBoxPick(options.pick);
    return evaluateStarBox(amount,randomValues,pick);
  }
  const result=gameSlug==="star-777"?slot777(randomValues):slotPro(randomValues);
  const win=Math.floor(amount*result.odds+0.5);
  assert(Number.isSafeInteger(win)&&win>=0,"slot_payout_overflow");
  return Object.freeze({gameSlug,bet:amount,win,odds:result.odds,detail:result.detail});
}
export const SLOT_GAME_SLUGS=Object.freeze([...SLUGS]);