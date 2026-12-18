// Scheduled, server-only settlement runner for licensed partner Fruit Royale bets.
// The merchant wallet remains authoritative; this worker never stores player balances.
import {createCommercialGameWallet} from "./commercial-game-wallet.mjs";
import {createCommercialFruitRepository} from "./commercial-fruit-royale-repository.mjs";
import {settleCommercialFruitBet} from "./commercial-fruit-royale.mjs";

const MAX_BATCH=50;
export async function settleCommercialFruitDueBets({db,env,now=Date.now,fetchImpl=fetch,limit=MAX_BATCH,walletFactory=createCommercialGameWallet,repositoryFactory=createCommercialFruitRepository,settleBet=settleCommercialFruitBet}={}){
 if(!db||typeof db.prepare!=="function")throw new Error("commercial_fruit_scheduler_database_unavailable");
 const boundedLimit=Number.isSafeInteger(limit)?Math.max(1,Math.min(MAX_BATCH,limit)):MAX_BATCH;
 const nowMs=now();
 const due=await db.prepare(
  "SELECT b.id,b.merchant_id,b.player_ref,b.game_id,b.round_id,b.fruit_id,b.amount,b.request_id,b.status "+
  "FROM sharika_commercial_fruit_bets b "+
  "JOIN sharika_commercial_fruit_rounds r ON r.merchant_id=b.merchant_id AND r.game_id=b.game_id AND r.round_id=b.round_id "+
  "JOIN sharika_commercial_merchants m ON m.merchant_id=b.merchant_id "+
  "JOIN sharika_commercial_game_licenses l ON l.merchant_id=b.merchant_id AND l.game_id=b.game_id "+
  "WHERE r.closes_ms<=? AND m.status='active' AND l.status='active' "+
  "AND (b.status='accepted' OR (b.status='settling' AND b.settlement_lease_expires_ms<=?)) "+
  "ORDER BY r.closes_ms,b.created_at,b.id LIMIT ?"
 ).bind(nowMs,nowMs,boundedLimit).all();
 const rows=due.results||[];
 let settled=0,claimed=0,failed=0;
 for(const row of rows){
  try{
   const claims={merchantId:row.merchant_id,playerRef:row.player_ref,gameId:row.game_id};
   const wallet=await walletFactory({db,env,claims,fetchImpl,now});
   const repo=repositoryFactory(db,{merchantId:row.merchant_id});
   const result=await settleBet({wallet,repo,bet:{
    id:row.id,merchantId:row.merchant_id,playerRef:row.player_ref,gameId:row.game_id,
    roundId:row.round_id,fruitId:row.fruit_id,amount:row.amount,requestId:row.request_id,status:row.status
   },now});
   if(result?.status==="settled")settled++;
   else claimed++;
  }catch(error){
   failed++;
   console.error("commercial_fruit_settlement_item_failed",{
    betId:row.id,merchantId:row.merchant_id,code:error?.code||"unknown",
    message:String(error?.message||error).slice(0,160)
   });
  }
 }
 return {scanned:rows.length,settled,claimed,failed,hasMore:rows.length===boundedLimit};
}
