const SLUGS=new Set(["star-777","star-777-pro"]);
const LINES=[[0,1,2],[0,4,8],[3,4,5],[6,7,8],[6,4,2]];
const assert=(ok,code)=>{if(!ok)throw new Error(code)};
export function validateSlotSpin(gameSlug,amount,idempotencyKey){
  assert(SLUGS.has(gameSlug),"unsupported_slot_game");
  assert(Number.isSafeInteger(amount)&&amount>0&&amount<=100000,"slot_stake_limit");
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
  ret --- TRUNCATED --- 2,857 chars