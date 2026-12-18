import {
  ROOM_ROUND_GAME_SLUGS, roomRoundConfig, roomRoundPhase, createRoomRoundResult,
  validateRoomRoundBets, calculateRoomRoundPayout, roomRoundWinningSlots
} from './sharika-room-round.mjs';
import {createHostedGameWalletIntent,executeHostedGameWalletIntent} from './sharika-wallet-saga.mjs';
import {tpjpContribution,calculateTpjpJackpot} from './sharika-tpjp-jackpot.mjs';

const JSON_HEADERS={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:JSON_HEADERS});
const sha=async value=>{const d=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value));return [...new Uint8Array(d)].map(x=>x.toString(16).padStart(2,"0")).join("")};
const parseExtra=value=>{try{return value?JSON.parse(value):null}catch{return null}};
const commandPattern=/^[A-Za-z0-9:_-]{8,80}$/;
const validSession=s=>s&&ROOM_ROUND_GAME_SLUGS.includes(s.gameSlug)&&["room","center"].includes(s.gameMode)&&
  typeof s.authUid==="string"&&typeof s.roomId==="string"&&s.roomId.length>0&&typeof s.tableId==="string"&&
  typeof s.gameSessionToken==="string";

async function ensureRoundRecord(db,slug,roundNo){
  let row=await db.prepare("SELECT result_index,result_extra_json,result_hash FROM hosted_game_rounds WHERE game_slug=? AND round_no=?")
    .bind(slug,roundNo).first();
  if(!row){
    const seeds=crypto.getRandomValues(new Uint32 --- TRUNCATED --- 34,555 chars