// Authenticated partner API for Fruit Royale. All balances and outcomes remain server-authoritative.
import {verifyCommercialGameToken} from "./commercial-game-tokens.mjs";
import {createCommercialGameWallet} from "./commercial-game-wallet.mjs";
import {createCommercialFruitRepository,createCommercialFruitRound} from "./commercial-fruit-royale-repository.mjs";
import {placeCommercialFruitBet} from "./commercial-fruit-royale.mjs";

const ROUND_MS=40000,BET_MS=28000;
const GAME="fruit-royale";
const JSON_HEADERS={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const fail=(code,status=400)=>Object.assign(new Error(code),{code,status});
const reply=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:JSON_HEADERS});
async function readBody(request,maxBytes=2048){
 const reader=request.body?.getReader?.();let raw="",size=0;
 if(reader){const decoder=new TextDecoder();try{while(true){const part=await reader.read();if(part.done)break;size+=part.value?.byteLength||0;if(size>maxBytes){await reader.cancel();throw fail("request_body_too_large",413);}raw+=decoder.decode(part.value,{stream:true});}raw+=decoder.decode();}finally{reader.releaseLock();}}
 else raw=await request.text();
 if(raw.length>maxBytes)throw fail("request_body_too_large",413);
 try{return JSON.parse(raw||"{}");}catch{throw fail("invalid_json",400);}
}
function bearer(request){const value=request.headers.get("authorization")||"";if(!value.startsWith("Bearer "))throw fail("game_token_required",401);const token=value.slice(7);if(!token||token.length>4096)throw fail("game_token_invalid",401);return token;}
export async function handleCommercialFruitRoyaleApiRequest({request,path,env,now=Date.now,fetchImpl=fetch,verifyToken=verifyCommercialGameToken,walletFactory=createCommercialGameWallet,repositoryFactory=createCommercialFruitRepository,roundFactory=createCommercialFruitRound,placeBet=placeCommercialFruitBet}={}){
 const statusMatch=typeof path==="string"?path.match(/^\/api\/v1\/partner\/fruit-royale\/bet\/([A-Za-z0-9][A-Za-z0-9._:-]{11,127})$/):null;
 const route=path==="/api/v1/partner/fruit-royale/round"||path==="/api/v1/partner/fruit-royale/bet"||Boolean(statusMatch);
 if(!route)return null;
 if(!["GET","POST"].includes(request.method))return reply({error:"method_not_allowed"},405);
 const origin=request.headers.get("origin"),fetchSite=request.headers.get("sec-fetch-site");
 if((origin&&origin!==new URL(request.url).origin)||(fetchSite&&fetchSite!=="same-origin"))return reply({error:"same_origin_required"},403);
 if(!env?.DB)return reply({error:"database_unavailable"},503);
 try{
  const token=bearer(request);
  const claims=await verifyToken({token,env,expectedGameId:GAME,now:Math.floor(now()/1000)});
  const wallet=await walletFactory({db:env.DB,env,claims,fetchImpl,now});
  const repo=repositoryFactory(env.DB,{merchantId:claims.merchantId});
  if(statusMatch){
   if(request.method!=="GET")throw fail("method_not_allowed",405);
   const bet=await repo.getBetByRequest(claims.merchantId,claims.playerRef,statusMatch[1]);
   if(!bet)return reply({error:"bet_not_found"},404);
   return reply({ok:true,bet:{bet_id:bet.id,request_id:bet.requestId,round_id:bet.roundId,fruit_id:bet.fruitId,amount:bet.amount,status:bet.status,payout:bet.status==="settled"?bet.payout:null,outcome:bet.status==="settled"?bet.outcome:null,settled_at:bet.status==="settled"?(bet.settledAt||null):null}});
  }
  if(path.endsWith("/round")){
   if(request.method!=="GET")throw fail("method_not_allowed",405);
   const elapsed=now()%ROUND_MS;
   const roundNo=Math.floor(now()/ROUND_MS)+(elapsed>=BET_MS?1:0);
   const round=await roundFactory(env.DB,{merchantId:claims.merchantId,roundNo});
   const balance=await wallet.balance({roundId:round.id,idempotencyKey:"balance:"+crypto.randomUUID()});
   return reply({ok:true,game_id:GAME,round:{round_id:round.id,round_no:round.roundNo,starts_at:round.startsAt,bet_closes_at:round.betClosesAt,closes_at:round.closesAt,seed_commitment:round.commitment,status:round.status},balance:{amount:balance.balance,currency:balance.currency}});
  }
  if(request.method!=="POST")throw fail("method_not_allowed",405);
  const body=await readBody(request);
  const roundId=typeof body.round_id==="string"?body.round_id:"";
  const bet=await placeBet({wallet,repo,roundId,fruitId:body.fruit_id,amount:body.amount,requestId:body.request_id,now});
  return reply({ok:true,bet:{bet_id:bet.id,round_id:bet.roundId,fruit_id:bet.fruitId,amount:bet.amount,status:bet.status,accepted_at:bet.acceptedAt||null},balance:bet.debitReceipt?{amount:bet.debitReceipt.balance,currency:bet.debitReceipt.currency}:null});
 }catch(error){const status=Number.isInteger(error?.status)?error.status:(error?.code==="game_token_signing_unavailable"?503:401);return reply({error:error?.code||"fruit_royale_request_failed"},status);}
}
