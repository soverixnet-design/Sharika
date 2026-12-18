import {handleSharikaRoomRound} from './sharika-room-round-api.mjs';

const HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'};
const json=(body,status=200,headers={})=>new Response(JSON.stringify(body),{status,headers:{...HEADERS,...headers}});
const sha=async value=>{const d=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));return [...new Uint8Array(d)].map(x=>x.toString(16).padStart(2,'0')).join('')};

export function toStar77State(state){
 const round=state?.round||{},duration=Number(round.roundMs)||32000;
 return {
  serverTime:Number(state?.serverTime)||Date.now(),
  round:{
   id:Number(round.id),phase:round.phase,endsAt:Number(round.endsAt),
   roundMs:duration,revealAt:Number(round.revealAt),settleAt:Number(round.settleAt),
   timing:{startedAt:Number(round.endsAt)-duration,betMs:16000,revealAt:16000,settleAt:26000,roundMs:duration}
  },
  balance:Number(state?.balance)||0,
  myBets:Array.isArray(state?.myBets)?state.myBets:[0,0,0],
  slotTotals:Array.isArray(state?.slotTotals)?state.slotTotals:[0,0,0],
  slotCaps:Array.isArray(state?.slotCaps)?state.slotCaps:[200000,200000,200000],
  chips:Array.isArray(state?.chips)?state.chips:[50,500,5000,50000],
  last20:Array.isArray(state?.settlementRecords)?state.settlementRecords:[],
  online:1,jackpot:0,jackpotRule:null,
  result:state?.result?{main:Number(state.result.main),lit:Array.isArray(state.result.lit)?state.result.lit:[Number( --- TRUNCATED --- 9,972 chars