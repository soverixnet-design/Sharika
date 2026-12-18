import {redeemSharikaAppSession,resolveSharikaAppSession,handleSharikaAppSessionStatus,handleSharikaAppSessionRevoke,isRecoveredGameEngineApi,isTrustedGameEngineRequest} from './sharika-app-session.mjs';
import {handleSharikaBoardMatchLobby} from './sharika-board-match.mjs';
import {handleSharikaBoardMatchGameplay} from './sharika-board-match-gameplay.mjs';
import {handleSharikaRoomRound} from './sharika-room-round-api.mjs';
import {handleSharikaStar77} from './sharika-star77-api.mjs';
import {handleSharikaSlot} from './sharika-slot-api.mjs';
import {handleSharikaRocket} from './sharika-rocket-api.mjs';
import {scanStaleHostedGameWalletIntents,handleWalletReconciliationReview} from './sharika-wallet-reconciler.mjs';
const AC={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Methods":"GET,POST,OPTIONS","Access-Control-Allow-Headers":"Content-Type,Authorization","Cache-Control":"no-store"};
const AJ=(x,s=200)=>new Response(JSON.stringify(x),{status:s,headers:{...AC,"Content-Type":"application/json"}});
const H=async s=>{const b=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s));return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,"0")).join("")};
const T=()=>[...crypto.getRandomValues(new Uint8Array(32))].map(x=>x.toString(16).padStart(2,"0")).join("");
const S=[{i:0,m:50},{i:1,m:24},{i:2,m:14},{i:3,m:10},{i:4,m:9},{i:5,m:7},{i:6,m:5},{i:7,m:3},{i:8,m:4.3},{i:9,m:1.27}];
async function R(env,now=Date.now()){const n=Math.flo --- TRUNCATED --- 137,235 chars