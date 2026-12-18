import {validateRocketBet,rocketMultiplier,rocketCashout,rocketAutoCashout,validateRocketRoundTotal,rocketCrashPoint} from './sharika-rocket.mjs';
import {createHostedGameWalletIntent,executeHostedGameWalletIntent} from './sharika-wallet-saga.mjs';

const SLUG='star-rocket';
const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'};
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:JSON_HEADERS});
const sha=async value=>{const d=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));return [...new Uint8Array(d)].map(x=>x.toString(16).padStart(2,'0')).join('')};
const requestId=async(prefix,value)=>prefix+':'+await sha(value);
const validSession=s=>s&&s.gameSlug===SLUG&&s.gameMode==='room'&&typeof s.authUid==='string'&&typeof s.roomId==='string'&&typeof s.tableId==='string'&&typeof s.gameSessionToken==='string';
const token=()=>[...crypto.getRandomValues(new Uint8Array(32))].map(x=>x.toString(16).padStart(2,'0')).join('');
const crashAt=r=>Number(r.takeoff_at)+Math.ceil(Math.log(Number(r.crash_point))/Number(r.rate)*1000);
const phaseAt=(r,now)=>now<Number(r.takeoff_at)?'bet':now<crashAt(r)?'run':now<crashAt(r)+4000?'crashed':'settle';

async function ensureCurrentRound(db,now){
 await db.prepare("INSERT OR IGNORE INTO hosted_game_rocket_control(game_slug,round_id,updated_at) VALUES('star-rocket',NULL,?)").bind(now).run();
 let control=await db.prepare("SELECT ro --- TRUNCATED --- 31,447 chars