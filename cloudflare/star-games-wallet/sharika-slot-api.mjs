import {validateSlotSpin,evaluateSlotSpin} from './sharika-slot.mjs';
import {createHostedGameWalletIntent,executeHostedGameWalletIntent} from './sharika-wallet-saga.mjs';

const SLUGS=new Set(['star-777','star-777-pro']);
const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'};
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:JSON_HEADERS});
const sha=async value=>{const d=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));return [...new Uint8Array(d)].map(x=>x.toString(16).padStart(2,'0')).join('')};
const requestId=async(prefix,value)=>prefix+':'+await sha(value);
const intentId=async(slug,uid,rid)=>sha([slug,uid,rid].join(':'));
const parseDetail=value=>{try{return JSON.parse(value)}catch{throw new Error('slot_spin_record_invalid')}};
function slotSlug(path){if(path.startsWith('/v1/games/slot777pro/'))return 'star-777-pro';if(path.startsWith('/v1/games/slot777/'))return 'star-777';return null}
function validSession(s,slug){return s&&s.gameSlug===slug&&SLUGS.has(s.gameSlug)&&['room','center'].includes(s.gameMode)&&typeof s.authUid==='string'&&typeof s.roomId==='string'&&s.roomId.length>0&&typeof s.tableId==='string'&&typeof s.gameSessionToken==='string'}
async function readSpin(db,slug,uid,roundId){return db.prepare('SELECT * FROM hosted_game_slot_spins WHERE game_slug=? AND auth_uid=? AND round_id=?').bind(slug,uid,roundId).first()}
export function slotSpi --- TRUNCATED --- 11,836 chars