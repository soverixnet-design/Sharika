// Original Sharika Star Box game rules. The player chooses a chest for the
// reveal animation; the server independently draws the prize tier so a client
// cannot select or predict a payout. The fixed eight-outcome table has an
// expected gross return of 87.5% before any promotional adjustments.
export const STAR_BOX_MULTIPLIERS=Object.freeze([0,0,0,0,0,1,2,4]);
export const STAR_BOX_CHIPS=Object.freeze([50,500,5000,50000]);
export const STAR_BOX_MAX_STAKE=100000;

export function validateStarBoxPick(pick){
  if(!Number.isSafeInteger(pick)||pick<0||pick>7)
    throw new Error('star_box_invalid_chest');
  return pick;
}

export function evaluateStarBox(amount,randomValues,pick){
  if(!Number.isSafeInteger(amount)||amount<50||amount>STAR_BOX_MAX_STAKE)
    throw new Error('star_box_stake_limit');
  validateStarBoxPick(pick);
  if(!Array.isArray(randomValues)||randomValues.length<1||
     !Number.isSafeInteger(randomValues[0])||randomValues[0]<0||
     randomValues[0]>0xffffffff)
    throw new Error('star_box_random_source_invalid');
  const prizeIndex=randomValues[0]%STAR_BOX_MULTIPLIERS.length;
  const multiplier=STAR_BOX_MULTIPLIERS[prizeIndex];
  const win=amount*multiplier;
  if(!Number.isSafeInteger(win)||win<0)throw new Error('star_box_payout_overflow');
  return Object.freeze({
    gameSlug:'star-box',bet:amount,win,odds:multiplier,
    detail:Object.freeze({
      selectedChest:pick,prizeIndex,multiplier,
      prize:win,won:win>0,
      outcome:multiplier===0?'empty':'treasure'
    })
  });
}
