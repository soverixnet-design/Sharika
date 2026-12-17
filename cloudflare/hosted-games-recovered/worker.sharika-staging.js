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
async function R(env,now=Date.now()){const n=Math.floor(now/30000),e=now-n*30000,a=new Uint32Array(1);crypto.getRandomValues(a);const ix=a[0]%8;await env.DB.prepare("INSERT OR IGNORE INTO star_monkey_demo_global_rounds(round_no,result_index,result_hash) VALUES(?,?,?)").bind(n,ix,await H("sm2-demo:"+n+":"+ix)).run();const row=await env.DB.prepare("SELECT result_index FROM star_monkey_demo_global_rounds WHERE round_no=?").bind(n).first();const phase=e<20000?"bet":e<26000?"reveal":"settle";return {n,id:String(n),start:n*30000,phase,msLeft:Math.max(0,(phase==="bet"?20000:phase==="reveal"?26000:30000)-e),endsAt:n*30000+(phase==="bet"?20000:phase==="reveal"?26000:30000),revealAt:n*30000+20000,settleAt:n*30000+26000,main:Number(row.result_index)}}
async function P(req,env){const h=req.headers.get("Authorization")||"";if(!h.startsWith("Bearer "))return null;return env.DB.prepare("SELECT s.id sid,s.player_id uid,p.display_name name,w.balance FROM game_sessions s JOIN players p ON p.id=s.player_id JOIN wallets w ON w.player_id=p.id WHERE s.launch_code_hash=? AND s.status='active' AND s.expires_at>CURRENT_TIMESTAMP AND s.game_slug='star-monkey-2'").bind(await H(h.slice(7))).first()}
async function settle(env,p,r){let old=await env.DB.prepare("SELECT id,stake,payout,net,balance_after FROM star_monkey_demo_settlements WHERE player_id=? AND round_no=?").bind(p.uid,r.n).first();if(old)return old;const q=await env.DB.prepare("SELECT slot_index,amount FROM star_monkey_demo_wagers WHERE player_id=? AND round_no=?").bind(p.uid,r.n).all();if(!q.results?.length)return null;let stake=0,pay=0;const combo=r.main<4?8:9;for(const b of q.results){stake+=Number(b.amount);if(Number(b.slot_index)===r.main||Number(b.slot_index)===combo)pay+=Math.floor(Number(b.amount)*S[Number(b.slot_index)].m)}await env.DB.batch([env.DB.prepare("INSERT OR IGNORE INTO star_monkey_demo_settlements(id,player_id,round_no,stake,payout,net,balance_after) SELECT ?,?,?,?, ?, ?, balance+? FROM wallets WHERE player_id=?").bind(crypto.randomUUID(),p.uid,r.n,stake,pay,pay-stake,pay,p.uid),env.DB.prepare("UPDATE wallets SET balance=balance+?,updated_at=CURRENT_TIMESTAMP WHERE player_id=? AND changes()=1").bind(pay,p.uid),env.DB.prepare("INSERT OR IGNORE INTO wallet_ledger(id,player_id,request_id,entry_type,amount,balance_after,reference_type,reference_id,note) SELECT ?,?,?, 'credit',?,balance,'round_settlement',?,'Virtual demo settlement' FROM wallets WHERE player_id=? AND changes()=1").bind(crypto.randomUUID(),p.uid,"settle:"+r.n,pay,String(r.n),p.uid)]);return env.DB.prepare("SELECT id,stake,payout,net,balance_after FROM star_monkey_demo_settlements WHERE player_id=? AND round_no=?").bind(p.uid,r.n).first()}

async function BP(req,env){const h=req.headers.get("Authorization")||"";if(!h.startsWith("Bearer "))return null;return env.DB.prepare("SELECT s.id sid,s.player_id uid,p.display_name name,s.game_slug FROM game_sessions s JOIN players p ON p.id=s.player_id WHERE s.launch_code_hash=? AND s.status='active' AND s.expires_at>CURRENT_TIMESTAMP AND (s.game_slug LIKE 'star-ludo-%' OR s.game_slug LIKE 'star-domino-%' OR s.game_slug LIKE 'star-jackaroo-%')").bind(await H(h.slice(7))).first()}
const SAFE=[0,8,13,21,26,34,39,47];
function legal(p,d,mode){return p.tokens.map((v,i)=>i).filter(i=>{const v=p.tokens[i];if(v>=57)return false;if(v<0)return d===6;if(mode==="master"&&!p.captures&&v<52)return true;return v+d<=57})}
function bview(m,ps,p){if(m.game_slug.startsWith("star-jackaroo-"))return jkView(m,ps,p);if(m.game_slug.startsWith("star-domino-"))return dominoView(m,ps,p);return {id:m.id,gameId:m.game_slug,phase:m.phase==="running"?"active":m.phase,players:ps.map(x=>({uid:x.player_id,name:x.display_name,color:x.seat,seat:x.seat,ready:true})),state:m.state_json&&m.state_json!=="{}"?JSON.parse(m.state_json):null,version:Number(m.version),viewerUID:p.uid,ownerUID:m.created_by,mode:m.mode}}
async function bload(env,id){const m=await env.DB.prepare("SELECT * FROM board_matches WHERE id=?").bind(id).first();if(!m)return null;const q=await env.DB.prepare("SELECT mp.player_id,mp.seat,p.display_name FROM board_match_players mp JOIN players p ON p.id=mp.player_id WHERE mp.match_id=? ORDER BY mp.seat").bind(id).all();return {m,ps:q.results||[]}}
async function bsave(env,id,phase,st,version){return env.DB.prepare("UPDATE board_matches SET phase=?,state_json=?,version=version+1,updated_at=CURRENT_TIMESTAMP WHERE id=? AND version=?").bind(phase,JSON.stringify(st),id,version).run()}

function bmove(st,idx,token){
 const player=st.players[idx],from=player.tokens[token],d=Number(st.dice);
 let to=(st.mode==="master"&&!player.captures&&from>=0&&from<52)?(from+d)%52:(from<0?0:from+d);
 if(to>57)throw new Error("Cannot overshoot home");
 player.tokens[token]=to;
 const track=(player.color*13+to)%52;let capture=false;
 if(to<52&&!SAFE.includes(track)){for(const enemy of st.players){if(enemy.uid===player.uid)continue;enemy.tokens.forEach((v,j)=>{if(v>=0&&v<52&&(enemy.color*13+v)%52===track){enemy.tokens[j]=-1;capture=true}})}}
 if(capture)player.captures++;
 if(player.tokens.filter(v=>v===57).length>=(st.mode==="classic"?4:1)){st.phase="finished";st.winner=player.uid;st.message="Winner"}
 else if(d===6||capture||to===57){st.phase="roll";st.dice=null;st.message="Bonus turn — roll again"}
 else{st.phase="roll";st.dice=null;st.message="";st.turn=(st.turn+1)%st.players.length}
 st.turnEndsAt=Date.now()+30000;
}
async function bauto(env,id,x){
 if(!x||x.m.phase!=="running")return x;
 let st;try{st=JSON.parse(x.m.state_json)}catch{return x}
 if(st.turnEndsAt===undefined||st.turnEndsAt===null||Date.now()<Number(st.turnEndsAt))return x;
 const idx=Number(st.turn);if(!st.players?.[idx])return x;
 if(st.phase==="roll"){
  const a=new Uint32Array(1);crypto.getRandomValues(a);const d=1+a[0]%6;
  st.dice=d;st.sixes=d===6?Number(st.sixes||0)+1:0;
  if(st.sixes>=3){st.dice=null;st.sixes=0;st.message="Three consecutive sixes; turn lost";st.turn=(idx+1)%st.players.length;st.phase="roll";st.turnEndsAt=Date.now()+30000}
  else{const opts=legal(st.players[idx],d,st.mode);if(opts.length){st.phase="move";st.message="";bmove(st,idx,opts[0])}else{st.dice=null;if(d!==6){st.turn=(idx+1)%st.players.length;st.message="No legal move; turn passed"}else st.message="Bonus turn — roll again";st.phase="roll";st.turnEndsAt=Date.now()+30000}}
 }else if(st.phase==="move"){const opts=legal(st.players[idx],Number(st.dice),st.mode);if(opts.length)bmove(st,idx,opts[0]);else{st.phase="roll";st.dice=null;st.turn=(idx+1)%st.players.length;st.message="No legal move; turn passed";st.turnEndsAt=Date.now()+30000}}
 else return x;
 const phase=st.phase==="finished"?"finished":"running";
 const saved=await env.DB.prepare("UPDATE board_matches SET phase=?,state_json=?,version=version+1,updated_at=CURRENT_TIMESTAMP WHERE id=? AND version=?").bind(phase,JSON.stringify(st),id,x.m.version).run();
 if(Number(saved.meta?.changes??saved.changes??0)!==1)return await bload(env,id);
 return await bload(env,id);
}

async function dominoCommand(env,x,p,id,b){const cid=String(b.id||"");if(!/^[a-zA-Z0-9-]{8,100}$/.test(cid))return AJ({error:"Invalid command id"},400);const old=await env.DB.prepare("SELECT response_json FROM board_match_commands WHERE player_id=? AND command_id=?").bind(p.uid,cid).first();if(old)return AJ(JSON.parse(old.response_json));if(x.m.phase!=="running")return AJ({error:"Match not running"},409);if(Number(b.version)!==Number(x.m.version))return AJ({error:"Match version changed"},409);const st=JSON.parse(x.m.state_json),type=String(b.type||""),pl=b.payload||{};if(st.roundFinished&&!st.finished&&type==="next"){const next=dominoNewRound(x.ps,st.totals||{},Number(st.round)+1);const res=await env.DB.prepare("UPDATE board_matches SET state_json=?,version=version+1,updated_at=CURRENT_TIMESTAMP WHERE id=? AND version=?").bind(JSON.stringify(next),id,x.m.version).run();if(Number(res.meta?.changes??res.changes??0)!==1)return AJ({error:"Match version changed"},409);const y=await bload(env,id);return AJ(dominoView(y.m,y.ps,p))}if(st.finished||st.roundFinished)return AJ({error:"Round is over"},409);if(st.turn!==p.uid)return AJ({error:"Not your turn"},409);try{if(type==="play")dominoPlay(st,p.uid,String(pl.tile||""),String(pl.side||""),false);else if(type==="draw"){if(dominoLegal(st,p.uid).length||!st.stock.length)throw new Error("Cannot draw now");st.hands[p.uid].push(st.stock.pop());st.lastAction={type:"draw",by:p.uid,count:1};st.turnEndsAt=Date.now()+30000;dominoRefreshCounts(st)}else if(type==="pass"){if(dominoLegal(st,p.uid).length||st.stock.length)throw new Error("Cannot pass now");dominoPass(st,p.uid)}else return AJ({error:"Unknown command"},400)}catch(e){return AJ({error:e.message||"Invalid move"},422)}const saved=await env.DB.prepare("UPDATE board_matches SET phase=?,state_json=?,version=version+1,updated_at=CURRENT_TIMESTAMP WHERE id=? AND version=?").bind(st.finished?"finished":"running",JSON.stringify(st),id,x.m.version).run();if(Number(saved.meta?.changes??saved.changes??0)!==1)return AJ({error:"Match version changed"},409);const y=await bload(env,id),view=dominoView(y.m,y.ps,p);await env.DB.prepare("INSERT OR IGNORE INTO board_match_commands(player_id,command_id,match_id,response_json) VALUES(?,?,?,?)").bind(p.uid,cid,id,JSON.stringify(view)).run();return AJ(view)}
async function dominoAuto(env,id,x){if(!x||!x.m.game_slug.startsWith("star-domino-")||x.m.phase!=="running")return x;let st;try{st=JSON.parse(x.m.state_json)}catch{return x}if(!dominoAutoState(st))return x;const res=await env.DB.prepare("UPDATE board_matches SET phase=?,state_json=?,version=version+1,updated_at=CURRENT_TIMESTAMP WHERE id=? AND version=?").bind(st.finished?"finished":"running",JSON.stringify(st),id,x.m.version).run();if(Number(res.meta?.changes??res.changes??0)!==1)return await bload(env,id);return await bload(env,id)}


function dominoNewRound(ps,totals,round){const deck=dominoDeck(),n=ps.length,per=n===2?7:5,hands={};for(const p of ps)hands[p.player_id]=deck.splice(0,per);let opener=null,opening=null;for(const p of ps)for(const t of hands[p.player_id])if(t.a===t.b&&(!opening||t.a>opening.a)){opening=t;opener=p.player_id}if(!opening){for(const p of ps)for(const t of hands[p.player_id])if(!opening||t.a+t.b>opening.a+opening.b){opening=t;opener=p.player_id}}hands[opener]=hands[opener].filter(t=>t.id!==opening.id);const players=ps.map((p,i)=>({uid:p.player_id,name:p.display_name,color:i,count:hands[p.player_id].length,pips:dominoPips(hands[p.player_id])}));return {round,target:50,turn:opener,players,totals:{...totals},hands,stock:deck,board:[{...opening}],roundFinished:false,finished:false,winners:[],reason:"",passes:0,turnEndsAt:Date.now()+30000,lastAction:{type:"deal",by:opener}}}
function dominoFinishRound(st,reason,winnerIds){st.roundFinished=true;st.reason=reason;st.winners=winnerIds;st.turnEndsAt=null;if(winnerIds.length===1){const winner=winnerIds[0],gain=st.players.filter(p=>p.uid!==winner).reduce((n,p)=>n+(st.hands[p.uid]||[]).reduce((a,t)=>a+t.a+t.b,0),0);st.totals[winner]=(st.totals[winner]||0)+gain}const high=Math.max(...st.players.map(p=>st.totals[p.uid]||0));if(high>=50){st.finished=true;st.winners=st.players.filter(p=>(st.totals[p.uid]||0)===high).map(p=>p.uid)}dominoRefreshCounts(st)}
function dominoPass(st,uid){st.passes=(st.passes||0)+1;st.lastAction={type:"pass",by:uid};if(st.passes>=st.players.length){const scores=st.players.map(p=>({uid:p.uid,pips:(st.hands[p.uid]||[]).reduce((a,t)=>a+t.a+t.b,0)})),low=Math.min(...scores.map(x=>x.pips)),winners=scores.filter(x=>x.pips===low).map(x=>x.uid);dominoFinishRound(st,"blocked",winners);return}const i=st.players.findIndex(p=>p.uid===uid);st.turn=st.players[(i+1)%st.players.length].uid;st.turnEndsAt=Date.now()+30000}
function dominoPlay(st,uid,tileId,side,automatic=false){if(st.roundFinished||st.finished||st.turn!==uid)throw new Error("Not your turn");const legal=dominoLegal(st,uid).find(x=>x.tile===tileId);if(!legal||!legal[side])throw new Error("Illegal tile or side");const hand=st.hands[uid],at=hand.findIndex(t=>t.id===tileId);if(at<0)throw new Error("Tile not in hand");let t=hand.splice(at,1)[0];if(!st.board.length)st.board.push(t);else if(side==="right"){const end=st.board[st.board.length-1].b;if(t.a!==end)t={...t,a:t.b,b:t.a};st.board.push(t)}else{const end=st.board[0].a;if(t.b!==end)t={...t,a:t.b,b:t.a};st.board.unshift(t)}st.passes=0;st.lastAction={type:"play",by:uid,tile:tileId,side,automatic};dominoRefreshCounts(st);if(!hand.length){dominoFinishRound(st,"empty",[uid]);return}st.turnEndsAt=Date.now()+30000;const i=st.players.findIndex(p=>p.uid===uid);st.turn=st.players[(i+1)%st.players.length].uid}
function dominoAutoState(st){if(st.roundFinished||st.finished||!st.turnEndsAt||Date.now()<st.turnEndsAt)return false;const uid=st.turn;let legal=dominoLegal(st,uid);while(!legal.length&&st.stock.length){st.hands[uid].push(st.stock.pop());legal=dominoLegal(st,uid);st.lastAction={type:"draw",by:uid,count:1}}if(legal.length){const m=legal[0];dominoPlay(st,uid,m.tile,m.right?"right":"left",true)}else dominoPass(st,uid);return true}


function dominoPips(hand){return hand.reduce((n,t)=>n+t.a+t.b,0)}
function dominoShuffle(a){for(let i=a.length-1;i>0;i--){const r=new Uint32Array(1);crypto.getRandomValues(r);const j=r[0]%(i+1);[a[i],a[j]]=[a[j],a[i]]}return a}

function jkShuffle(a){for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a}
function jkRank(c){return c%13+1}
function jkSeatCell(st,seat,pos){return (Number(st.boardSeats[seat])*19+pos)%76}
function jkOccupied(st,seat,token,pos){if(pos<0||pos>=76)return [];const cell=jkSeatCell(st,seat,pos),out=[];for(let s=0;s<st.tokens.length;s++)for(let t=0;t<4;t++){if(s===seat&&t===token)continue;const q=st.tokens[s][t];if(q>=0&&q<76&&jkSeatCell(st,s,q)===cell)out.push({seat:s,token:t,pos:q,safe:q===0})}return out}
function jkMoveTokens(st,active,seat,token,distance,outer){const ts=st.tokens.map(x=>x.slice()),from=ts[seat][token];if(from<0)return null;if(seat!==active&&(from===0||from>=76))return null;if(distance===0)return null;if(distance<0&&from>=76)return null;let cur=from;for(let step=0;step<Math.abs(distance);step++){let next;if(distance<0){if(cur>=76)return null;next=(cur+75)%76}else if(cur>=76){next=cur+1;if(next>79)return null}else if(outer||seat!==active){next=(cur+1)%76}else if(cur===74){next=76}else if(cur===75){next=0}else next=cur+1;
if(next<76){const occ=jkOccupied({ ...st,tokens:ts },seat,token,next);for(const o of occ){if(o.safe)return null;if(step<Math.abs(distance)-1&&o.seat===seat)return null;if(step===Math.abs(distance)-1){ts[o.seat][o.token]=-1}}}else{for(let s=0;s<ts.length;s++)for(let t=0;t<4;t++)if(!(s===seat&&t===token)&&s===seat&&ts[s][t]===next)return null}
cur=next}
ts[seat][token]=cur;return ts}
function jkSpawnTokens(st,seat,token){const ts=st.tokens.map(x=>x.slice());if(ts[seat][token]!==-1)return null;const cell=Number(st.boardSeats[seat])*19;for(let s=0;s<ts.length;s++)for(let t=0;t<4;t++){if(s===seat&&t===token)continue;const q=ts[s][t];if(q>=0&&q<76&&jkSeatCell(st,s,q)===cell){if(q===0)return null;ts[s][t]=-1}}ts[seat][token]=0;return ts}
function jkClone(st,tokens){return {...st,tokens:tokens.map(x=>x.slice())}}
function jkLegal(st,seat){const hand=st.hands[st.players[seat].uid]||[],out=[];const addMove=(card,s,t,d,outer)=>{const nt=jkMoveTokens(st,seat,s,t,d,Boolean(outer));if(nt)out.push({card,action:"move",seat:s,token:t,distance:d})};for(const card of hand){const r=jkRank(card);if(r===1||r===13){for(let t=0;t<4;t++){const nt=jkSpawnTokens(st,seat,t);if(nt)out.push({card,action:"spawn",seat,token:t})}}
if(r===1){for(let t=0;t<4;t++)for(const d of [1,11])addMove(card,seat,t,d,false)}
else if(r===4){for(let t=0;t<4;t++)addMove(card,seat,t,-4,false)}
else if(r===5){for(let s=0;s<st.tokens.length;s++)for(let t=0;t<4;t++)addMove(card,s,t,5,s!==seat)}
else if(r===7){for(let t=0;t<4;t++)addMove(card,seat,t,7,false);for(let t1=0;t1<4;t1++)for(let t2=0;t2<4;t2++){if(t1===t2)continue;for(let d=1;d<=6;d++){const first=jkMoveTokens(st,seat,seat,t1,d,false);if(!first)continue;const mid=jkClone(st,first),second=jkMoveTokens(mid,seat,seat,t2,7-d,false);if(second)out.push({card,action:"split",seat,steps:[{token:t1,distance:d},{token:t2,distance:7-d}]})}}}
else if(r===10){for(let t=0;t<4;t++)addMove(card,seat,t,10,false);out.push({card,action:"ban",seat})}
else if(r===11){for(let t=0;t<4;t++){const own=st.tokens[seat][t];if(own<0||own>=76||own===0)continue;for(let s=0;s<st.tokens.length;s++){if(s===seat)continue;for(let u=0;u<4;u++){const pos=st.tokens[s][u];if(pos<0||pos>=76||pos===0)continue;out.push({card,action:"swap",seat,token:t,other:{seat:s,token:u}})}}}}
else if(r===12){for(let t=0;t<4;t++)addMove(card,seat,t,12,false)}
else if([2,3,6,8,9].includes(r)){for(let t=0;t<4;t++)addMove(card,seat,t,r,false)}
}return out}
function jkRefresh(st){st.handCount=st.players.map(p=>(st.hands[p.uid]||[]).length);st.deckCount=st.deck.length;st.discardTop=st.discard.length?st.discard[st.discard.length-1]:null}
function jkDeal(st){const all=jkShuffle(st.deck.concat(st.discard));st.deck=all;st.discard=[];for(const p of st.players){st.hands[p.uid]=[];for(let i=0;i<4;i++)st.hands[p.uid].push(st.deck.pop())}st.round=(st.round||1)+1;st.lastPlay=null;st.turnEndsAt=Date.now()+45000;jkRefresh(st)}
function jkNext(st,from,skip){const n=st.players.length;let next=(from+1)%n;if(skip){const uid=st.players[next].uid,h=st.hands[uid]||[];if(h.length){const ix=Math.floor(Math.random()*h.length),card=h.splice(ix,1)[0];st.discard.push(card);st.lastPlay.burned={seat:next,card}}next=(next+1)%n}if(st.players.every(p=>(st.hands[p.uid]||[]).length===0)){jkDeal(st);st.turn=next;st.turnEndsAt=Date.now()+45000;return}let tries=0;while(!(st.hands[st.players[next].uid]||[]).length&&tries<n){next=(next+1)%n;tries++}st.turn=next;st.turnEndsAt=Date.now()+45000;jkRefresh(st)}
function jkNew(ps,round){const n=ps.length,deck=jkShuffle(Array.from({length:52},(_,i)=>i)),boardSeats=n===2?[0,2]:n===3?[0,1,2]:[0,1,2,3],hands={};const players=ps.map((p,i)=>({uid:p.player_id,name:p.display_name}));for(const p of players){hands[p.uid]=[];for(let i=0;i<4;i++)hands[p.uid].push(deck.pop())}const st={round:round||1,players,boardSeats,tokens:players.map(()=>[-1,-1,-1,-1]),hands,deck,discard:[],discardTop:null,handCount:players.map(()=>4),deckCount:deck.length,turn:0,turnEndsAt:Date.now()+45000,winner:-1,lastPlay:null,layoutUnsupported:false};jkRefresh(st);return st}
function jkView(m,ps,p){const raw=JSON.parse(m.state_json||"{}"),uid=p.uid;if(!raw.players)return {id:m.id,gameId:m.game_slug,phase:m.phase==="running"?"active":m.phase,players:ps.map(x=>({uid:x.player_id,name:x.display_name,color:x.seat,seat:x.seat,ready:true})),state:null,version:Number(m.version),viewerUID:p.uid,ownerUID:m.created_by,mode:"standard"};const seat=raw.players.findIndex(x=>x.uid===uid),state={round:raw.round,players:raw.players,boardSeats:raw.boardSeats,tokens:raw.tokens,hand:raw.hands?.[uid]||[],handCount:raw.handCount,deckCount:raw.deckCount,discardTop:raw.discardTop,turn:raw.turn,turnEndsAt:raw.turnEndsAt,winner:raw.winner,lastPlay:raw.lastPlay,layoutUnsupported:Boolean(raw.layoutUnsupported),legal:seat>=0&&raw.turn===seat&&raw.winner<0?jkLegal(raw,seat):[]};return {id:m.id,gameId:m.game_slug,phase:m.phase==="running"?"active":m.phase,players:ps.map(x=>({uid:x.player_id,name:x.display_name,color:x.seat,seat:x.seat,ready:true})),state,version:Number(m.version),viewerUID:p.uid,ownerUID:m.created_by,mode:"standard"}}
function jkApplyAction(st,seat,a){const uid=st.players[seat].uid,h=st.hands[uid],ix=h.indexOf(Number(a.card));if(ix<0)throw new Error("Card not in hand");const legal=jkLegal(st,seat);if(!legal.some(x=>JSON.stringify(x)===JSON.stringify(a)))throw new Error("Illegal card action");h.splice(ix,1);let burned=null;if(a.action==="spawn"){const ts=jkSpawnTokens(st,seat,a.token);if(!ts)throw new Error("Cannot spawn");st.tokens=ts}
else if(a.action==="move"){const ts=jkMoveTokens(st,seat,a.seat,a.token,a.distance,a.seat!==seat);if(!ts)throw new Error("Illegal path");st.tokens=ts}
else if(a.action==="split"){for(const step of a.steps){const ts=jkMoveTokens(st,seat,seat,step.token,step.distance,false);if(!ts)throw new Error("Illegal split");st.tokens=ts}}
else if(a.action==="swap"){const x=st.tokens[a.seat][a.token],y=st.tokens[a.other.seat][a.other.token];if(x<0||x>=76||y<0||y>=76||x===0||y===0)throw new Error("Invalid swap");const gx=jkSeatCell(st,a.seat,x),gy=jkSeatCell(st,a.other.seat,y);st.tokens[a.seat][a.token]=(gy-Number(st.boardSeats[a.seat])*19+76)%76;st.tokens[a.other.seat][a.other.token]=(gx-Number(st.boardSeats[a.other.seat])*19+76)%76}
else if(a.action!=="ban")throw new Error("Unknown action");
st.discard.push(Number(a.card));st.lastPlay={n:(st.lastPlay?.n||0)+1,seat,type:"play",play:a};
if(st.tokens[seat].every(x=>x>=76)){st.winner=seat;st.turnEndsAt=null;jkRefresh(st);return}
jkNext(st,seat,a.action==="ban");jkRefresh(st)}
function jkDiscard(st,seat,card){const uid=st.players[seat].uid,h=st.hands[uid],ix=h.indexOf(Number(card));if(ix<0)throw new Error("Card not in hand");if(jkLegal(st,seat).some(x=>x.card===Number(card)))throw new Error("This card has a legal move");h.splice(ix,1);st.discard.push(Number(card));st.lastPlay={n:(st.lastPlay?.n||0)+1,seat,type:"discard",play:{card:Number(card)}};jkNext(st,seat,false);jkRefresh(st)}
async function jackarooCommand(env,x,p,id,b){const cid=String(b.id||"");if(!/^[a-zA-Z0-9-]{8,100}$/.test(cid))return AJ({error:"Invalid command id"},400);const old=await env.DB.prepare("SELECT response_json FROM board_match_commands WHERE player_id=? AND command_id=?").bind(p.uid,cid).first();if(old)return AJ(JSON.parse(old.response_json));if(x.m.phase!=="running")return AJ({error:"Match not running"},409);if(Number(b.version)!==Number(x.m.version))return AJ({error:"Match version changed"},409);const st=JSON.parse(x.m.state_json),seat=st.players.findIndex(z=>z.uid===p.uid);if(seat<0||st.turn!==seat)return AJ({error:"Not your turn"},409);if(st.winner>=0)return AJ({error:"Game finished"},409);try{if(b.type==="play")jkApplyAction(st,seat,b.payload||{});else if(b.type==="discard")jkDiscard(st,seat,b.payload?.card);else return AJ({error:"Unknown command"},400)}catch(e){return AJ({error:e.message||"Invalid move"},422)}const phase=st.winner>=0?"finished":"running",saved=await env.DB.prepare("UPDATE board_matches SET phase=?,state_json=?,version=version+1,updated_at=CURRENT_TIMESTAMP WHERE id=? AND version=?").bind(phase,JSON.stringify(st),id,x.m.version).run();if(Number(saved.meta?.changes??saved.changes??0)!==1)return AJ({error:"Match version changed"},409);const y=await bload(env,id),view=jkView(y.m,y.ps,p);await env.DB.prepare("INSERT OR IGNORE INTO board_match_commands(player_id,command_id,match_id,response_json) VALUES(?,?,?,?)").bind(p.uid,cid,id,JSON.stringify(view)).run();return AJ(view)}
async function jackarooAuto(env,id,x){if(!x||!x.m.game_slug.startsWith("star-jackaroo-")||x.m.phase!=="running")return x;let st;try{st=JSON.parse(x.m.state_json)}catch{return x}if(!st.turnEndsAt||Date.now()<st.turnEndsAt||st.winner>=0)return x;const seat=st.turn,uid=st.players[seat].uid,legal=jkLegal(st,seat),hand=st.hands[uid]||[];try{if(legal.length)jkApplyAction(st,seat,legal[0]);else if(hand.length)jkDiscard(st,seat,hand[0]);else jkNext(st,seat,false)}catch{return x}const phase=st.winner>=0?"finished":"running",res=await env.DB.prepare("UPDATE board_matches SET phase=?,state_json=?,version=version+1,updated_at=CURRENT_TIMESTAMP WHERE id=? AND version=?").bind(phase,JSON.stringify(st),id,x.m.version).run();if(Number(res.meta?.changes??res.changes??0)!==1)return await bload(env,id);return await bload(env,id)}

function dominoDeck(){const a=[];for(let i=0;i<=6;i++)for(let j=i;j<=6;j++)a.push({id:"d"+i+j,a:i,b:j});return dominoShuffle(a)}
function dominoLegal(st,uid){const hand=st.hands[uid]||[],board=st.board||[];if(!board.length)return [];const left=board[0].a,right=board[board.length-1].b;return hand.map(t=>({tile:t.id,left:t.a===left||t.b===left,right:t.a===right||t.b===right})).filter(x=>x.left||x.right)}
function dominoRefreshCounts(st){st.players=st.players.map(p=>{const h=st.hands[p.uid]||[];return {...p,count:h.length,pips:dominoPips(h)}});st.totals=st.totals||{};for(const p of st.players)if(st.totals[p.uid]===undefined)st.totals[p.uid]=0}
function dominoView(m,ps,p){const raw=JSON.parse(m.state_json||"{}"),uid=p.uid,hand=raw.hands?.[uid]||[],legal=raw.turn===uid&&!raw.roundFinished&&!raw.finished?dominoLegal(raw,uid):[];const state={round:raw.round,target:50,turn:raw.turn,viewer:uid,players:raw.players,totals:raw.totals,board:raw.board,anchor:0,left:raw.board?.length?raw.board[0].a:null,right:raw.board?.length?raw.board[raw.board.length-1].b:null,hand,legal,stockCount:raw.stock?.length||0,canDraw:raw.turn===uid&&!raw.roundFinished&&!raw.finished&&legal.length===0&&(raw.stock?.length||0)>0,canPass:raw.turn===uid&&!raw.roundFinished&&!raw.finished&&legal.length===0&&(raw.stock?.length||0)===0,canNext:Boolean(raw.roundFinished&&!raw.finished),roundFinished:Boolean(raw.roundFinished),finished:Boolean(raw.finished),winners:raw.winners||[],reason:raw.reason||"",turnEndsAt:raw.turnEndsAt||null};return {id:m.id,gameId:m.game_slug,phase:m.phase==="running"?"active":m.phase,players:ps.map(x=>({uid:x.player_id,name:x.display_name,color:x.seat,seat:x.seat,ready:true})),state,version:Number(m.version),viewerUID:p.uid,ownerUID:m.created_by,mode:"standard"}}

async function boardAPI(req,env,u,p){const path=u.pathname,parts=path.split("/").filter(Boolean);
 if(path==="/api/matches"&&req.method==="GET"){const game=u.searchParams.get("gameId")||p.game_slug;if(game!==p.game_slug)return AJ({error:"Wrong game"},403);const q=await env.DB.prepare("SELECT m.id,m.game_slug,m.phase,m.mode,m.max_players,m.created_at,COUNT(mp.player_id) n FROM board_matches m LEFT JOIN board_match_players mp ON mp.match_id=m.id WHERE m.game_slug=? AND m.phase IN ('lobby','running') GROUP BY m.id ORDER BY m.created_at DESC LIMIT 30").bind(game).all();return AJ({matches:(q.results||[]).map(x=>({id:x.id,gameId:x.game_slug,phase:x.phase==="running"?"active":x.phase,mode:x.mode,players:Number(x.n),maxPlayers:Number(x.max_players),createdAt:x.created_at}))})}
 if(path==="/api/matches"&&req.method==="POST"){let b={};try{b=await req.json()}catch{}if(b.gameId!==p.game_slug)return AJ({error:"Wrong game"},403);const id=crypto.randomUUID(),isDomino=p.game_slug.startsWith("star-domino-"),isJackaroo=p.game_slug.startsWith("star-jackaroo-"),mode=(isDomino||isJackaroo)?"standard":String(b.mode||"quick");if(!isDomino&&!isJackaroo&&!["quick","classic","master"].includes(mode))return AJ({error:"Invalid mode"},400);await env.DB.batch([env.DB.prepare("INSERT INTO board_matches(id,game_slug,phase,mode,max_players,state_json,created_by,room_id,table_id) VALUES(?,?,'lobby',?,4,'{}',?,?,?)").bind(id,p.game_slug,mode,p.uid,String(b.roomId||"friends"),String(b.tableId||"main")),env.DB.prepare("INSERT INTO board_match_players(match_id,player_id,seat) VALUES(?,?,0)").bind(id,p.uid)]);const x=await bload(env,id);return AJ(bview(x.m,x.ps,p),201)}
 if(parts[0]==="api"&&parts[1]==="matches"&&parts[2]){const id=parts[2],act=parts[3]||"";let x=await bload(env,id);if(!x)return AJ({error:"Match not found"},404);if(x.m.game_slug!==p.game_slug)return AJ({error:"Wrong game"},403);x=x.m.game_slug.startsWith("star-jackaroo-")?await jackarooAuto(env,id,x):x.m.game_slug.startsWith("star-domino-")?await dominoAuto(env,id,x):await bauto(env,id,x);
  if(req.method==="POST"&&act==="join"){if(!x.ps.some(z=>z.player_id===p.uid)){if(x.m.phase!=="lobby")return AJ({error:"Match already started"},409);if(x.ps.length>=Number(x.m.max_players))return AJ({error:"Match full"},409);let seat=0;while(x.ps.some(z=>Number(z.seat)===seat))seat++;await env.DB.prepare("INSERT INTO board_match_players(match_id,player_id,seat) VALUES(?,?,?)").bind(id,p.uid,seat).run()}const y=await bload(env,id);return AJ(bview(y.m,y.ps,p))}
  if(req.method==="GET"&&!act)return AJ(bview(x.m,x.ps,p));
  if(req.method==="POST"&&act==="start"){let b={};try{b=await req.json()}catch{}if(x.m.phase!=="lobby")return AJ({error:"Not in lobby"},409);if(x.m.created_by!==p.uid)return AJ({error:"Host only"},403);if(Number(b.version)!==Number(x.m.version))return AJ({error:"Match version changed"},409);if(x.ps.length<2)return AJ({error:"At least two players required"},409);if(x.m.game_slug.startsWith("star-jackaroo-")){const st=jkNew(x.ps,1);await env.DB.prepare("UPDATE board_matches SET phase=?,mode=?,state_json=?,version=version+1,updated_at=CURRENT_TIMESTAMP WHERE id=? AND version=?").bind("running","standard",JSON.stringify(st),id,x.m.version).run();const y=await bload(env,id);return AJ(bview(y.m,y.ps,p))}if(x.m.game_slug.startsWith("star-domino-")){const st=dominoNewRound(x.ps,{},1);await env.DB.prepare("UPDATE board_matches SET phase=?,mode=?,state_json=?,version=version+1,updated_at=CURRENT_TIMESTAMP WHERE id=? AND version=?").bind("running","standard",JSON.stringify(st),id,x.m.version).run();const y=await bload(env,id);return AJ(bview(y.m,y.ps,p))}const mode=String(b.options?.mode||x.m.mode);if(!["quick","classic","master"].includes(mode))return AJ({error:"Invalid mode"},400);const st={phase:"roll",mode,players:x.ps.map(z=>({uid:z.player_id,name:z.display_name,color:Number(z.seat),tokens:mode==="master"?[0,-1,-1,-1]:[-1,-1,-1,-1],captures:0})),turn:0,dice:null,sixes:0,message:"",winner:null,turnEndsAt:Date.now()+30000};await env.DB.prepare("UPDATE board_matches SET phase=?,mode=?,state_json=?,version=version+1,updated_at=CURRENT_TIMESTAMP WHERE id=? AND version=?").bind("running",mode,JSON.stringify(st),id,x.m.version).run();const y=await bload(env,id);return AJ(bview(y.m,y.ps,p))}
  if(req.method==="POST"&&act==="commands"){let b={};try{b=await req.json()}catch{}if(x.m.game_slug.startsWith("star-jackaroo-"))return await jackarooCommand(env,x,p,id,b);if(x.m.game_slug.startsWith("star-domino-"))return await dominoCommand(env,x,p,id,b);const cid=String(b.id||"");if(!/^[a-zA-Z0-9-]{8,100}$/.test(cid))return AJ({error:"Invalid command id"},400);const old=await env.DB.prepare("SELECT response_json FROM board_match_commands WHERE player_id=? AND command_id=?").bind(p.uid,cid).first();if(old)return AJ(JSON.parse(old.response_json));if(x.m.phase!=="running")return AJ({error:"Match not running"},409);if(Number(b.version)!==Number(x.m.version))return AJ({error:"Match version changed"},409);const st=JSON.parse(x.m.state_json),idx=st.players.findIndex(z=>z.uid===p.uid);if(idx<0)return AJ({error:"Not seated"},403);if(idx!==st.turn)return AJ({error:"Not your turn"},409);const type=String(b.type||""),pl=b.payload||{};let phase="running";
   if(type==="roll"){if(st.phase!=="roll")return AJ({error:"Move first"},409);const d=1+crypto.getRandomValues(new Uint32Array(1))[0]%6;st.dice=d;st.sixes=d===6?st.sixes+1:0;if(st.sixes>=3){st.dice=null;st.sixes=0;st.message="Three consecutive sixes; turn lost";st.turn=(st.turn+1)%st.players.length}else if(legal(st.players[idx],d,st.mode).length){st.phase="move";st.message=""}else{st.dice=null;if(d!==6){st.turn=(st.turn+1)%st.players.length;st.message="No legal move; turn passed"}else st.message="Bonus turn — roll again"}st.turnEndsAt=Date.now()+30000}
   else if(type==="move"){if(st.phase!=="move"||!Number.isInteger(pl.token)||pl.token<0||pl.token>3)return AJ({error:"Invalid token"},400);const token=pl.token;if(!legal(st.players[idx],Number(st.dice),st.mode).includes(token))return AJ({error:"Illegal move"},422);bmove(st,idx,token);if(st.phase==="finished")phase="finished"}
   else return AJ({error:"Unknown command"},400);
   const response={id,gameId:x.m.game_slug,phase,players:x.ps.map(z=>({uid:z.player_id,name:z.display_name,color:z.seat,seat:z.seat,ready:true})),state:st,version:Number(x.m.version)+1,viewerUID:p.uid,ownerUID:x.m.created_by,mode:st.mode};
   await env.DB.batch([env.DB.prepare("UPDATE board_matches SET phase=?,state_json=?,version=version+1,updated_at=CURRENT_TIMESTAMP WHERE id=? AND version=?").bind(phase,JSON.stringify(st),id,x.m.version),env.DB.prepare("INSERT INTO board_match_commands(player_id,command_id,match_id,response_json) SELECT ?,?,?,? WHERE changes()=1").bind(p.uid,cid,id,JSON.stringify(response))]);const saved=await env.DB.prepare("SELECT command_id FROM board_match_commands WHERE player_id=? AND command_id=?").bind(p.uid,cid).first();if(!saved){const latest=await bload(env,id);return AJ(bview(latest.m,latest.ps,p),409)}const y=await bload(env,id);return AJ(bview(y.m,y.ps,p))}
  return AJ({error:"Not found"},404)}
 return AJ({error:"Not found"},404)}



function roomConfig(gameId){
 if(gameId==="super77"||gameId==="star-77")return {slots:3,results:3,mult:[2,2,8],kind:"super77",roundMs:32000,revealMs:16000,settleMs:26000};
 if(gameId==="star-tp")return {slots:3,results:3,mult:[3,3,3],kind:"teenpatti",chips:[10,100,1000,10000],roundMs:30000,revealMs:20000,settleMs:26000};
 if(gameId==="star-tpjp")return {slots:3,results:3,mult:[2.99,2.99,2.99],kind:"teenpattijp",chips:[10,100,1000,10000],roundMs:27000,revealMs:20000,settleMs:23000};
 if(gameId==="lantern")return {slots:8,results:8,mult:[5,5,5,5,10,15,25,45],kind:"lantern",chips:[100,1000,10000,100000],roundMs:30000,revealMs:18000,settleMs:26000};
 if(/^star-food$/.test(gameId))return {slots:8,results:8,mult:[10,15,25,45,5,5,5,5],kind:"food",chips:[100,1000,10000,100000],roundMs:33000,revealMs:21000,settleMs:27000};
 if(/^star-fruit$/.test(gameId))return {slots:8,results:8,mult:[5,5,5,5,10,10,20,40],kind:"fruit",chips:[100,1000,10000,100000],roundMs:44000,revealMs:21000,settleMs:38000};
 if(/^star-lion$/.test(gameId))return {slots:8,results:8,mult:[5,5,5,5,10,15,25,45],kind:"lion",chips:[100,1000,10000,100000],roundMs:39000,revealMs:21000,settleMs:33000};
 if(/^star-monkey-[123]$/.test(gameId))return {slots:10,results:8,mult:[50,24,14,10,9,7,5,3,4.3,1.27],kind:"monkey"};
 if(/^star-football-[123]$/.test(gameId))return {slots:10,results:10,mult:[2,5,8,18,66,50,100,88,30,20],kind:"football"};
 if(/^star-racing-[123]$/.test(gameId))return {slots:10,results:10,mult:[2,5,8,18,66,50,100,88,30,20],kind:"racing"};
 if(/^star-forest-[123]$/.test(gameId))return {slots:10,results:8,mult:[5,5,5,5,10,15,25,45,9.7,9.7],kind:"forest"};
 if(/^star-royal-[123]$/.test(gameId)||/^star-orbit-[123]$/.test(gameId))return {slots:8,results:37,mult:[36,3,3,3,2,2,2,2],kind:"roulette"};
 return {slots:8,results:37,mult:[36,3,3,3,2,2,2,2],kind:"roulette",roundMs:30000,revealMs:20000,settleMs:26000};
}

function tpHand(cards){const ranks=cards.map(c=>c.rank).sort((a,b)=>a-b),flush=cards.every(c=>c.suit===cards[0].suit),trio=ranks[0]===ranks[2];let straight=(ranks[1]===ranks[0]+1&&ranks[2]===ranks[1]+1)||(ranks[0]===0&&ranks[1]===11&&ranks[2]===12);let category=trio?6:straight&&flush?5:flush?4:straight?3:(ranks[0]===ranks[1]||ranks[1]===ranks[2])?2:1;const tie=trio?[ranks[0]]:category===2?[ranks[0]===ranks[1]?ranks[0]:ranks[2],ranks[0]===ranks[1]?ranks[2]:ranks[0]]:ranks.slice().reverse();return {category,tie}}
function tpDeal(seed){let x=(seed>>>0)||1;const rnd=()=>{x^=x<<13;x^=x>>>17;x^=x<<5;return x>>>0};const deck=Array.from({length:52},(_,i)=>({rank:i%13,suit:Math.floor(i/13)}));for(let i=deck.length-1;i>0;i--){const j=rnd()%(i+1);[deck[i],deck[j]]=[deck[j],deck[i]]}const pokers=[0,1,2].map(i=>deck.slice(i*3,i*3+3)),hands=pokers.map(tpHand);let best=0;for(let i=1;i<3;i++){const a=hands[i],b=hands[best];let cmp=a.category-b.category;if(!cmp){for(let j=0;j<Math.max(a.tie.length,b.tie.length);j++){cmp=(a.tie[j]||0)-(b.tie[j]||0);if(cmp)break}}if(cmp>0)best=i}const lit=hands.map((h,i)=>({h,i})).filter(x=>x.h.category===hands[best].category&&x.h.tie.join(",")===hands[best].tie.join(",")).map(x=>x.i);return {main:best,lit,pokers,hand:hands[best].category}}
function roomPickResult(gameId,seed){const c=roomConfig(gameId);if(c.kind==="roulette")return seed%c.results;const weights=c.mult.slice(0,c.results).map(x=>1/Number(x)),sum=weights.reduce((a,x)=>a+x,0);let target=(seed/4294967296)*sum;for(let i=0;i<weights.length;i++){target-=weights[i];if(target<0)return i}return weights.length-1}
async function roomRoundResult(env,gameId,now=Date.now()){const c=roomConfig(gameId),dur=c.roundMs||30000,n=Math.floor(now/dur),elapsed=now-n*dur,rnd=new Uint32Array(2);crypto.getRandomValues(rnd);const deal=(c.kind==="teenpatti"||c.kind==="teenpattijp")?tpDeal(rnd[0]^rnd[1]):null,main=deal?deal.main:roomPickResult(gameId,rnd[0]);let extraObj=deal?{lit:deal.lit,pokers:deal.pokers,hand:deal.hand}:null;if(c.kind==="teenpattijp"&&extraObj)extraObj={...extraObj,slot:-1,slotShow:[]};if(c.kind==="forest"&&rnd[1]%10===0)extraObj={lit:[main,8+(rnd[1]%2)]};if(c.kind==="lion")extraObj={slot:-1};const extra=extraObj?JSON.stringify(extraObj):null;await env.DB.prepare("INSERT OR IGNORE INTO star_room_demo_rounds(game_id,round_no,result_index,result_hash,result_extra) VALUES(?,?,?,?,?)").bind(gameId,n,main,await H(gameId+":"+n+":"+rnd[0]),extra).run();const row=await env.DB.prepare("SELECT result_index,result_extra FROM star_room_demo_rounds WHERE game_id=? AND round_no=?").bind(gameId,n).first(),betMs=c.revealMs||20000,settleMs=c.settleMs||26000,phase=elapsed<betMs?"bet":elapsed<settleMs?"reveal":"settle",end=phase==="bet"?betMs:phase==="reveal"?settleMs:dur;let ex=null;try{ex=row.result_extra?JSON.parse(row.result_extra):null}catch{}const lit=roomWinningSlots(Number(row.result_index),gameId,ex);return {n,id:String(n),phase,msLeft:Math.max(0,end-elapsed),endsAt:n*dur+end,revealAt:n*dur+betMs,settleAt:n*dur+settleMs,main:Number(row.result_index),extra:ex,lit}}
async function roomRoundPlayer(req,env){const h=req.headers.get("Authorization")||"";if(!h.startsWith("Bearer "))return null;return env.DB.prepare("SELECT s.id sid,s.player_id uid,p.display_name name,w.balance,s.game_slug FROM game_sessions s JOIN players p ON p.id=s.player_id JOIN wallets w ON w.player_id=p.id WHERE s.launch_code_hash=? AND s.status='active' AND s.expires_at>CURRENT_TIMESTAMP AND (s.game_slug LIKE 'star-royal-%' OR s.game_slug LIKE 'star-orbit-%' OR s.game_slug LIKE 'star-monkey-%' OR s.game_slug LIKE 'star-football-%' OR s.game_slug LIKE 'star-racing-%' OR s.game_slug LIKE 'star-forest-%' OR s.game_slug IN ('star-food','star-fruit','star-lion','lantern','star-77','star-tp','star-tpjp'))").bind(await H(h.slice(7))).first()}
function roomWinningSlots(n,gameId,extra){const c=roomConfig(gameId);if(c.kind==="super77"||c.kind==="teenpatti"||c.kind==="teenpattijp")return extra?.lit||[n];if(c.kind==="food"||c.kind==="fruit"||c.kind==="lion"||c.kind==="lantern")return extra?.lit||[n];if(c.kind==="monkey")return n<4?[n,8]:[n,9];if(c.kind==="football"||c.kind==="racing")return [n];if(c.kind==="forest")return extra?.lit||[n];if(n===0)return [0];const out=[Math.floor((n-1)/12)+1],reds=new Set([1,3,5,7,9,12,14,16,18,19,21,23,25,27,30,32,34,36]);out.push(reds.has(n)?4:5,n%2===0?6:7);return out}
async function roomJackpotSettle(env,r){
 const old=await env.DB.prepare("SELECT * FROM star_room_jackpot_runs WHERE game_id='star-tpjp' AND round_no=?").bind(r.n).first();
 if(old){if(Number(old.event))r.extra={...(r.extra||{}),slot:4,slotShow:[Number(r.main)],event:"jp"};return old}
 const rows=await env.DB.prepare("SELECT player_id,SUM(amount) amount FROM star_room_demo_wagers WHERE game_id='star-tpjp' AND round_no=? AND slot_index=? GROUP BY player_id").bind(r.n,Number(r.main)).all();
 const mainTotal=(rows.results||[]).reduce((a,x)=>a+Number(x.amount),0);
 const state=await env.DB.prepare("SELECT pool,grade_json,pct_json FROM star_room_jackpot_state WHERE game_id='star-tpjp'").first();
 const pool=Number(state?.pool||0),grades=JSON.parse(state?.grade_json||"[10001,100000,1000000]"),pcts=JSON.parse(state?.pct_json||"[0.1,0.3,0.5]");
 let grade=0,pct=0;
 if(Number(r.extra?.hand)===6)for(let i=0;i<grades.length;i++)if(mainTotal>=Number(grades[i])){grade=Number(grades[i]);pct=Number(pcts[i])}
 const event=grade>0&&mainTotal>0,distributable=event?Math.floor(pool*pct):0;
 const shares=event?(rows.results||[]).map(x=>({player_id:x.player_id,main_stake:Number(x.amount),share:Math.floor(distributable*Number(x.amount)/mainTotal)})).filter(x=>x.share>0):[];
 const paid=shares.reduce((a,x)=>a+x.share,0),after=Math.max(0,pool-paid),winnerCount=shares.length;
 const sharesJson=JSON.stringify(shares.map(x=>({mainStake:x.main_stake,share:x.share})));
 await env.DB.batch([
  env.DB.prepare("INSERT OR IGNORE INTO star_room_jackpot_runs(game_id,round_no,event,pool_before,paid,pool_after,main_slot,main_total,grade,pct,winners,shares_json) VALUES('star-tpjp',?,?,?,?,?,?,?,?,?,?,?)").bind(r.n,event?1:0,pool,paid,after,Number(r.main),mainTotal,grade,pct,winnerCount,sharesJson),
  env.DB.prepare("UPDATE star_room_jackpot_state SET pool=?,updated_at=CURRENT_TIMESTAMP WHERE game_id='star-tpjp' AND changes()=1").bind(after),
  ...shares.map(x=>env.DB.prepare("INSERT OR IGNORE INTO star_room_jackpot_shares(game_id,round_no,player_id,main_stake,share) VALUES('star-tpjp',?,?,?,?)").bind(r.n,x.player_id,x.main_stake,x.share)),
  env.DB.prepare("UPDATE star_room_demo_rounds SET result_extra=? WHERE game_id='star-tpjp' AND round_no=? AND EXISTS(SELECT 1 FROM star_room_jackpot_runs WHERE game_id='star-tpjp' AND round_no=? AND event=1)").bind(JSON.stringify({...r.extra,slot:4,slotShow:[Number(r.main)],event:"jp"}),r.n,r.n)
 ]);
 const run=await env.DB.prepare("SELECT * FROM star_room_jackpot_runs WHERE game_id='star-tpjp' AND round_no=?").bind(r.n).first();
 if(Number(run?.event))r.extra={...(r.extra||{}),slot:4,slotShow:[Number(r.main)],event:"jp"};
 return run;
}
async function roomSettle(env,p,r){
 const old=await env.DB.prepare("SELECT id,stake,payout,jackpot,net,balance_after FROM star_room_demo_settlements WHERE game_id=? AND player_id=? AND round_no=?").bind(p.game_slug,p.uid,r.n).first();
 if(old)return old;
 const jackpotRun=p.game_slug==="star-tpjp"?await roomJackpotSettle(env,r):null;
 const q=await env.DB.prepare("SELECT slot_index,amount FROM star_room_demo_wagers WHERE game_id=? AND player_id=? AND round_no=?").bind(p.game_slug,p.uid,r.n).all();
 if(!q.results?.length)return null;
 const wins=new Set(roomWinningSlots(r.main,p.game_slug,r.extra)),mult=roomConfig(p.game_slug).mult;
 let stake=0,payout=0;
 for(const x of q.results){stake+=Number(x.amount);if(wins.has(Number(x.slot_index)))payout+=Math.floor(Number(x.amount)*mult[Number(x.slot_index)])}
 const shareRow=p.game_slug==="star-tpjp"?await env.DB.prepare("SELECT share FROM star_room_jackpot_shares WHERE game_id=? AND player_id=? AND round_no=?").bind(p.game_slug,p.uid,r.n).first():null;
 const jackpot=Number(shareRow?.share||0),credit=payout+jackpot,net=credit-stake;
 await env.DB.batch([
  env.DB.prepare("INSERT OR IGNORE INTO star_room_demo_settlements(id,game_id,player_id,round_no,stake,payout,jackpot,net,balance_after) SELECT ?,?,?,?,?,?,?,?,balance+? FROM wallets WHERE player_id=?").bind(crypto.randomUUID(),p.game_slug,p.uid,r.n,stake,payout,jackpot,net,credit,p.uid),
  env.DB.prepare("UPDATE wallets SET balance=balance+?,updated_at=CURRENT_TIMESTAMP WHERE player_id=? AND changes()=1").bind(credit,p.uid),
  env.DB.prepare("INSERT OR IGNORE INTO wallet_ledger(id,player_id,request_id,entry_type,amount,balance_after,reference_type,reference_id,note) SELECT ?,?,?, 'credit',?,balance,'round_settlement',?,'Virtual room demo settlement' FROM wallets WHERE player_id=? AND changes()=1").bind(crypto.randomUUID(),p.uid,"room-settle:"+p.game_slug+":"+r.n,credit,String(r.n),p.uid)
 ]);
 return env.DB.prepare("SELECT id,stake,payout,jackpot,net,balance_after FROM star_room_demo_settlements WHERE game_id=? AND player_id=? AND round_no=?").bind(p.game_slug,p.uid,r.n).first()
}
async function roomRoundAPI(req,env,path){const p=await roomRoundPlayer(req,env);if(!p)return AJ({error:"Invalid or expired demo ticket"},401);
if(path==="/api/room-round/state"&&req.method==="GET"){const state=await roomEngineState(env,p);return AJ({scope:{operator:"star-games-demo",hostRoomId:"demo-friends",gameId:p.game_slug,tableId:"main"},state})}
if(path==="/api/room-round/bets"&&req.method==="POST"){let b;try{b=await req.json()}catch{return AJ({error:"Invalid JSON"},400)}const cid=String(b.command_id||""),rid=String(b.round_id||"");if(!/^[a-zA-Z0-9-]{8,80}$/.test(cid)||!Array.isArray(b.bets)||b.bets.length<1||b.bets.length>roomConfig(p.game_slug).slots)return AJ({error:"Invalid bet command"},400);const old=await env.DB.prepare("SELECT round_no,stake FROM star_room_demo_commands WHERE player_id=? AND game_id=? AND command_id=?").bind(p.uid,p.game_slug,cid).first();if(old){const w=await env.DB.prepare("SELECT balance FROM wallets WHERE player_id=?").bind(p.uid).first(),q=await env.DB.prepare("SELECT slot_index,SUM(amount) amount FROM star_room_demo_wagers WHERE game_id=? AND player_id=? AND round_no=? GROUP BY slot_index").bind(p.game_slug,p.uid,old.round_no).all(),obj={};for(const x of q.results||[])obj[x.slot_index]=Number(x.amount);return AJ({roundId:String(old.round_no),bets:obj,total:Number(old.stake),balance:Number(w.balance),replayed:true})}const r=await roomRoundResult(env,p.game_slug);if(r.phase!=="bet"||r.id!==rid)return AJ({error:"This round has closed",code:1030},409);const bets=b.bets.map(x=>({slot:Number(x.slot),amount:Number(x.amount)}));if(!bets.every(x=>Number.isInteger(x.slot)&&x.slot>=0&&x.slot<roomConfig(p.game_slug).slots&&Number.isSafeInteger(x.amount)&&x.amount>0&&x.amount<=200000))return AJ({error:"Invalid slot or amount"},400);const stake=bets.reduce((a,x)=>a+x.amount,0);if(stake>400000)return AJ({error:"Round coin limit reached",code:1031},422);await env.DB.batch([env.DB.prepare("UPDATE wallets SET balance=balance-?,updated_at=CURRENT_TIMESTAMP WHERE player_id=? AND balance>=?").bind(stake,p.uid,stake),env.DB.prepare("INSERT INTO star_room_demo_commands(player_id,game_id,command_id,round_no,stake,bets_json) SELECT ?,?,?,?,?,? WHERE changes()=1").bind(p.uid,p.game_slug,cid,r.n,stake,JSON.stringify(bets)),...bets.map(x=>env.DB.prepare("INSERT INTO star_room_demo_wagers(id,game_id,player_id,round_no,command_id,slot_index,amount) SELECT ?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM star_room_demo_commands WHERE player_id=? AND game_id=? AND command_id=?)").bind(crypto.randomUUID(),p.game_slug,p.uid,r.n,cid,x.slot,x.amount,p.uid,p.game_slug,cid)),env.DB.prepare("INSERT OR IGNORE INTO wallet_ledger(id,player_id,request_id,entry_type,amount,balance_after,reference_type,reference_id,note) SELECT ?,?,?, 'debit',?,balance,'bet',?,'Virtual room demo bet' FROM wallets WHERE player_id=? AND changes()=1").bind(crypto.randomUUID(),p.uid,"room-bet:"+p.game_slug+":"+cid,stake,String(r.n),p.uid),...(p.game_slug==="star-tpjp"?[env.DB.prepare("UPDATE star_room_jackpot_state SET pool=pool+?,updated_at=CURRENT_TIMESTAMP WHERE game_id='star-tpjp' AND EXISTS(SELECT 1 FROM star_room_demo_commands WHERE player_id=? AND game_id=? AND command_id=?)").bind(Math.floor(stake*0.01),p.uid,p.game_slug,cid)]:[])]);const saved=await env.DB.prepare("SELECT stake FROM star_room_demo_commands WHERE player_id=? AND game_id=? AND command_id=?").bind(p.uid,p.game_slug,cid).first();if(!saved)return AJ({error:"Insufficient demo coins"},422);const q=await env.DB.prepare("SELECT slot_index,SUM(amount) amount FROM star_room_demo_wagers WHERE game_id=? AND player_id=? AND round_no=? GROUP BY slot_index").bind(p.game_slug,p.uid,r.n).all(),obj={};for(const x of q.results||[])obj[x.slot_index]=Number(x.amount);const w=await env.DB.prepare("SELECT balance FROM wallets WHERE player_id=?").bind(p.uid).first();return AJ({roundId:String(r.n),bets:obj,total:Number(saved.stake),balance:Number(w.balance)})}
if(path==="/api/room-round/records"&&req.method==="GET"){const q=await env.DB.prepare("SELECT CAST(round_no AS TEXT) roundId,stake,payout,jackpot,net,balance_after balance FROM star_room_demo_settlements WHERE game_id=? AND player_id=? ORDER BY round_no DESC LIMIT 20").bind(p.game_slug,p.uid).all();return AJ({records:q.results||[]})}
if(path==="/api/room-round/history"&&req.method==="GET"){const dur=roomConfig(p.game_slug).roundMs||30000,current=Math.floor(Date.now()/dur),start=Math.max(0,current-19);for(let n=start;n<=current;n++){const rnd=new Uint32Array(1);crypto.getRandomValues(rnd);const deal=(p.game_slug==="star-tp"||p.game_slug==="star-tpjp")?tpDeal(rnd[0]):null;await env.DB.prepare("INSERT OR IGNORE INTO star_room_demo_rounds(game_id,round_no,result_index,result_hash,result_extra) VALUES(?,?,?,?,?)").bind(p.game_slug,n,deal?deal.main:roomPickResult(p.game_slug,rnd[0]),await H(p.game_slug+":"+n+":"+rnd[0]),deal?JSON.stringify({lit:deal.lit,pokers:deal.pokers,hand:deal.hand}):null).run()}const q=await env.DB.prepare("SELECT round_no,result_index,result_extra FROM star_room_demo_rounds WHERE game_id=? AND round_no BETWEEN ? AND ? ORDER BY round_no DESC LIMIT 20").bind(p.game_slug,start,current).all();return AJ({results:(q.results||[]).map(x=>({roundId:String(x.round_no),result:{main:Number(x.result_index),lit:roomWinningSlots(Number(x.result_index),p.game_slug,x.result_extra?JSON.parse(x.result_extra):null),...((p.game_slug==="star-tp"||p.game_slug==="star-tpjp")&&x.result_extra?{extra:{pokers:JSON.parse(x.result_extra).pokers||[],hand:JSON.parse(x.result_extra).hand||0,slot:p.game_slug==="star-tpjp"?(JSON.parse(x.result_extra||"{}").slot??-1):undefined,slotShow:JSON.parse(x.result_extra||"{}").slotShow||[]}}:{}),...((p.game_slug.startsWith("star-orbit-")||p.game_slug.startsWith("star-royal-"))?{extra:{number:Number(x.result_index)}}:{})}}))})}
if(path==="/api/room-round/stream-ticket"&&req.method==="POST")return AJ({error:"Polling mode"},404);return AJ({error:"Not found"},404)}

async function API(req,env,u){const path=u.pathname;
 if((path==="/api/new-games/bootstrap"||path==="/api/new-games/session-ticket")&&req.method==="POST"){let b={};try{b=await req.json()}catch{return AJ({code:"malformed_request"},400)}const isBoot=path.endsWith("/bootstrap"),auth=String(req.headers.get("Authorization")||"").replace(/^Bearer\s+/i,""),gameId=String(isBoot?(b.game_id||""):(b.gameId||""));const allowed=/^(star-(royal|orbit|monkey|football|racing|forest)-[123])$/.test(gameId)||["star-food","star-fruit","star-lion","lantern","star-77","star-tp","star-tpjp"].includes(gameId);if(!allowed)return AJ({code:"unknown_game"},400);let launch=String(isBoot?(b.launch_code||""):auth);if(!launch&&isBoot){const uid=crypto.randomUUID(),sid=crypto.randomUUID(),ticket=T(),expires=new Date(Date.now()+86400000).toISOString().slice(0,19).replace("T"," "),name=String(b.playerName||"Web Demo").replace(/[<>]/g,"").trim().slice(0,24)||"Web Demo";launch=ticket;await env.DB.batch([env.DB.prepare("INSERT INTO players(id,display_name) VALUES(?,?)").bind(uid,name),env.DB.prepare("INSERT INTO wallets(player_id,currency,balance) VALUES(?,'VCOIN',1000000)").bind(uid),env.DB.prepare("INSERT INTO game_sessions(id,player_id,game_slug,launch_code_hash,status,expires_at) VALUES(?,?,?,?,'active',?)").bind(sid,uid,gameId,await H(launch),expires),env.DB.prepare("INSERT INTO wallet_ledger(id,player_id,request_id,entry_type,amount,balance_after,reference_type,reference_id,note) VALUES(?,?,?,'credit',1000000,1000000,'demo',?,'Free virtual game demo coins')").bind(crypto.randomUUID(),uid,"web-demo:"+sid,sid)]);}const authReq=new Request(req.url,{method:"GET",headers:{Authorization:"Bearer "+launch}});const p=await roomRoundPlayer(authReq,env);if(!p||p.game_slug!==gameId)return AJ({code:"invalid_session"},401);const result=isBoot?{session:{session_token:launch,player:{id:p.uid,name:p.name},balance:Number(p.balance),currency:"VCOIN"},ticket:{ticket:launch}}:{ticket:launch};if(b.withState!==false){const sr=await roomRoundAPI(authReq,env,"/api/room-round/state");if(!sr.ok)return sr;result.state=await sr.json()}return AJ(result,isBoot?201:200)}
 if(path.startsWith("/api/room-round/")){const rp=await roomRoundPlayer(req,env);if(rp)return await roomRoundAPI(req,env,path);}
 if(path==="/api/new-games/demo-ticket"||path==="/api/new-games/dev-ticket"){if(req.method!=="POST")return AJ({error:"Method not allowed"},405);let b={};try{b=await req.json()}catch{}if(b.gameId!=="star-monkey-2"&&!/^star-ludo-[123]$/.test(String(b.gameId||""))&&!/^star-domino-[123]$/.test(String(b.gameId||""))&&!/^star-jackaroo-[123]$/.test(String(b.gameId||""))&&!/^star-royal-[123]$/.test(String(b.gameId||""))&&!/^star-orbit-[123]$/.test(String(b.gameId||""))&&!/^star-monkey-[13]$/.test(String(b.gameId||""))&&!/^star-football-[123]$/.test(String(b.gameId||""))&&!/^star-racing-[123]$/.test(String(b.gameId||""))&&!/^star-forest-[123]$/.test(String(b.gameId||""))&&!["star-food","star-fruit","star-lion","lantern","star-tp"].includes(String(b.gameId||""))&&!/^star-tpjp$/.test(String(b.gameId||"")))return AJ({error:"Unknown game"},400);const uid=crypto.randomUUID(),sid=crypto.randomUUID(),ticket=T(),expires=new Date(Date.now()+86400000).toISOString().slice(0,19).replace("T"," "),name=String(b.playerName||"Local player").replace(/[<>]/g,"").trim().slice(0,24)||"Local player";if(String(b.gameId||"").startsWith("star-ludo-")||String(b.gameId||"").startsWith("star-domino-")||String(b.gameId||"").startsWith("star-jackaroo-")){await env.DB.batch([env.DB.prepare("INSERT INTO players(id,display_name) VALUES(?,?)").bind(uid,name),env.DB.prepare("INSERT INTO wallets(player_id,currency,balance) VALUES(?,'VCOIN',0)").bind(uid),env.DB.prepare("INSERT INTO game_sessions(id,player_id,game_slug,launch_code_hash,status,expires_at) VALUES(?,?,?,?,'active',?)").bind(sid,uid,b.gameId,await H(ticket),expires)]);return AJ({ticket,expiresAt:expires,demoOnly:true,virtualOnly:true},201)}await env.DB.batch([env.DB.prepare("INSERT INTO players(id,display_name) VALUES(?,?)").bind(uid,name),env.DB.prepare("INSERT INTO wallets(player_id,currency,balance) VALUES(?,'VCOIN',1000000)").bind(uid),env.DB.prepare("INSERT INTO game_sessions(id,player_id,game_slug,launch_code_hash,status,expires_at) VALUES(?,?,?,?,'active',?)").bind(sid,uid,b.gameId,await H(ticket),expires),env.DB.prepare("INSERT INTO wallet_ledger(id,player_id,request_id,entry_type,amount,balance_after,reference_type,reference_id,note) VALUES(?,?,?,'credit',1000000,1000000,'demo',?,'Free virtual demo coins')").bind(crypto.randomUUID(),uid,"demo-start:"+sid,sid)]);return AJ({ticket,expiresAt:expires,demoOnly:true,virtualOnly:true},201)}
 if(path==="/api/room-round/state"&&req.method==="GET"){const p=await P(req,env);if(!p)return AJ({error:"Invalid or expired demo ticket"},401);const r=await R(env),mine=await env.DB.prepare("SELECT slot_index,SUM(amount) amount FROM star_monkey_demo_wagers WHERE player_id=? AND round_no=? GROUP BY slot_index").bind(p.uid,r.n).all(),all=await env.DB.prepare("SELECT slot_index,SUM(amount) amount,COUNT(DISTINCT player_id) players FROM star_monkey_demo_wagers WHERE round_no=? GROUP BY slot_index").bind(r.n).all();const myBets={},tot=Array(10).fill(0),players=Array(10).fill(0);for(const x of mine.results||[])myBets[x.slot_index]=Number(x.amount);for(const x of all.results||[]){tot[x.slot_index]=Number(x.amount);players[x.slot_index]=Number(x.players)}const st=r.phase==="settle"?await settle(env,p,r):null,bal=await env.DB.prepare("SELECT balance FROM wallets WHERE player_id=?").bind(p.uid).first(),combo=r.main<4?8:9,result=r.phase==="bet"?null:{main:r.main,lit:[r.main,combo]},total=Object.values(myBets).reduce((a,x)=>a+x,0);const state={serverTime:Date.now(),round:{id:r.id,phase:r.phase,msLeft:r.msLeft,endsAt:r.endsAt,revealAt:r.revealAt,settleAt:r.settleAt},result,profile:{userId:p.uid,displayName:p.name},balance:Number(bal.balance),myBets,myTotal:total,slotTotals:tot,slotPlayers:players,slotCaps:Array(10).fill(200000),online:1,jackpot:0,mySettlement:st?{roundId:r.id,stake:Number(st.stake),payout:Number(st.payout),net:Number(st.net),balance:Number(st.balance_after),settled:true}:null,settlementRecords:[]};return AJ({scope:{operator:"star-games-demo",hostRoomId:"demo-friends",gameId:"star-monkey-2",tableId:"main"},state})}
 if(path==="/api/room-round/bets"&&req.method==="POST"){const p=await P(req,env);if(!p)return AJ({error:"Invalid or expired demo ticket"},401);let b;try{b=await req.json()}catch{return AJ({error:"Invalid JSON"},400)}const cid=String(b.command_id||""),rid=String(b.round_id||"");if(!/^[a-zA-Z0-9-]{8,80}$/.test(cid)||!Array.isArray(b.bets)||b.bets.length<1||b.bets.length>8)return AJ({error:"Invalid bet command"},400);const old=await env.DB.prepare("SELECT round_no,stake FROM star_monkey_demo_commands WHERE player_id=? AND command_id=?").bind(p.uid,cid).first();if(old){const w=await env.DB.prepare("SELECT balance FROM wallets WHERE player_id=?").bind(p.uid).first(),q=await env.DB.prepare("SELECT slot_index,SUM(amount) amount FROM star_monkey_demo_wagers WHERE player_id=? AND round_no=? GROUP BY slot_index").bind(p.uid,old.round_no).all(),obj={};for(const x of q.results||[])obj[x.slot_index]=Number(x.amount);return AJ({roundId:String(old.round_no),bets:obj,total:Number(old.stake),balance:Number(w.balance),replayed:true})}const r=await R(env);if(r.phase!=="bet"||r.id!==rid)return AJ({error:"This round has closed",code:1030},409);const bets=b.bets.map(x=>({slot:Number(x.slot),amount:Number(x.amount)}));if(!bets.every(x=>Number.isInteger(x.slot)&&x.slot>=0&&x.slot<10&&Number.isSafeInteger(x.amount)&&x.amount>0&&x.amount<=200000))return AJ({error:"Invalid slot or amount"},400);const stake=bets.reduce((a,x)=>a+x.amount,0);if(stake>400000)return AJ({error:"Round coin limit reached",code:1031},422);try{await env.DB.batch([env.DB.prepare("UPDATE wallets SET balance=balance-?,updated_at=CURRENT_TIMESTAMP WHERE player_id=? AND balance>=?").bind(stake,p.uid,stake),env.DB.prepare("INSERT INTO star_monkey_demo_commands(id,player_id,round_no,command_id,stake,bets_json) SELECT ?,?,?,?,?,? WHERE changes()=1").bind(crypto.randomUUID(),p.uid,r.n,cid,stake,JSON.stringify(bets)),...bets.map(x=>env.DB.prepare("INSERT INTO star_monkey_demo_wagers(id,player_id,round_no,command_id,slot_index,amount) SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM star_monkey_demo_commands WHERE player_id=? AND command_id=?)").bind(crypto.randomUUID(),p.uid,r.n,cid,x.slot,x.amount,p.uid,cid)),env.DB.prepare("INSERT OR IGNORE INTO wallet_ledger(id,player_id,request_id,entry_type,amount,balance_after,reference_type,reference_id,note) SELECT ?,?,?, 'debit',?,balance,'bet',?,'Virtual demo bet' FROM wallets WHERE player_id=? AND EXISTS(SELECT 1 FROM star_monkey_demo_commands WHERE player_id=? AND command_id=?)").bind(crypto.randomUUID(),p.uid,"bet:"+cid,stake,String(r.n),p.uid,p.uid,cid)])}catch(e){const check=await env.DB.prepare("SELECT id FROM star_monkey_demo_commands WHERE player_id=? AND command_id=?").bind(p.uid,cid).first();if(!check)throw e}const saved=await env.DB.prepare("SELECT round_no,stake FROM star_monkey_demo_commands WHERE player_id=? AND command_id=?").bind(p.uid,cid).first();if(!saved)return AJ({error:"Insufficient virtual coins",code:1008},409);const q=await env.DB.prepare("SELECT slot_index,SUM(amount) amount FROM star_monkey_demo_wagers WHERE player_id=? AND round_no=? GROUP BY slot_index").bind(p.uid,r.n).all(),obj={};for(const x of q.results||[])obj[x.slot_index]=Number(x.amount);const w=await env.DB.prepare("SELECT balance FROM wallets WHERE player_id=?").bind(p.uid).first();return AJ({roundId:String(r.n),bets:obj,total:Number(saved.stake),balance:Number(w.balance)})}
 if(path==="/api/room-round/records"&&req.method==="GET"){const p=await P(req,env);if(!p)return AJ({error:"Unauthorized"},401);const q=await env.DB.prepare("SELECT CAST(round_no AS TEXT) roundId,stake,payout,net,balance_after balance FROM star_monkey_demo_settlements WHERE player_id=? ORDER BY round_no DESC LIMIT 20").bind(p.uid).all();return AJ({records:q.results||[]})}
 if(path==="/api/room-round/history"&&req.method==="GET"){const p=await P(req,env);if(!p)return AJ({error:"Unauthorized"},401);const q=await env.DB.prepare("SELECT round_no,result_index FROM star_monkey_demo_global_rounds ORDER BY round_no DESC LIMIT 20").all();return AJ({results:(q.results||[]).map(x=>({roundId:String(x.round_no),result:{main:Number(x.result_index),lit:[Number(x.result_index),Number(x.result_index)<4?8:9]}}))})}
 if(path==="/api/room-round/stream-ticket"&&req.method==="POST")return AJ({error:"Polling mode"},404);
 return AJ({error:"Not found"},404)}


async function star77State(env,p,roundNo){
 const dur=32000,now=Date.now(),n=roundNo==null?Math.floor(now/dur):Number(roundNo);
 const r=await roomRoundResult(env,"star-77",n*dur+Math.min(31999,now-n*dur));
 const mine=await env.DB.prepare("SELECT slot_index,SUM(amount) amount FROM star_room_demo_wagers WHERE game_id='star-77' AND player_id=? AND round_no=? GROUP BY slot_index").bind(p.uid,n).all();
 const all=await env.DB.prepare("SELECT slot_index,SUM(amount) amount FROM star_room_demo_wagers WHERE game_id='star-77' AND round_no=? GROUP BY slot_index").bind(n).all();
 const my=Array(3).fill(0),tot=Array(3).fill(0);
 for(const x of mine.results||[])my[Number(x.slot_index)]=Number(x.amount);
 for(const x of all.results||[])tot[Number(x.slot_index)]=Number(x.amount);
 const bal=await env.DB.prepare("SELECT balance FROM wallets WHERE player_id=?").bind(p.uid).first();
 const settlement=r.phase==="settle"?await roomSettle(env,p,r):null;
 const result=r.phase==="bet"?null:{main:r.main,lit:[r.main],extra:{slot:-1}};
 return {serverTime:Date.now(),round:{id:r.n,phase:r.phase,endsAt:r.endsAt,roundMs:32000,revealAt:r.revealAt,settleAt:r.settleAt,timing:{startedAt:r.start,betMs:16000,revealAt:16000,settleAt:26000,roundMs:32000}},balance:Number(bal?.balance||0),myBets:my,slotTotals:tot,slotCaps:[200000,200000,200000],chips:[50,500,5000,50000],last20:[],online:1,jackpot:0,jackpotRule:null,result,mySettlement:settlement?{roundId:String(n),stake:Number(settlement.stake),payout:Number(settlement.payout),net:Number(settlement.net),balance:Number(settlement.balance_after),settled:true}:null};
}

function slotSlugFromRequest(req){
 const ref=req.headers.get("Referer")||"";
 const m=ref.match(/\/games\/(star-777-pro|star-777)\//);
 return m?m[1]:"";
}
function slotEngineSlug(engine){return engine==="slot777"?"star-777":engine==="slot777pro"?"star-777-pro":engine==="crash"?"star-rocket":""}
async function slotGamePlayer(req,env,slug){
 const h=req.headers.get("Authorization")||"";
 if(!h.startsWith("Bearer "))return null;
 const row=await env.DB.prepare("SELECT s.id sid,s.player_id uid,p.display_name name,w.balance,s.game_slug FROM game_sessions s JOIN players p ON p.id=s.player_id JOIN wallets w ON w.player_id=s.player_id WHERE s.launch_code_hash=? AND s.status='active' AND s.expires_at>CURRENT_TIMESTAMP").bind(await H(h.slice(7))).first();
 return row&&(!slug||row.game_slug===slug)?row:null;
}
function slotRand(n){const a=new Uint32Array(n);crypto.getRandomValues(a);return [...a]}
function slot777Result(a){
 const sym=[0,1,2,3,4,5,6,7], grid=Array.from({length:9},(_,i)=>sym[a[i]%sym.length]), row=[grid[3],grid[4],grid[5]];
 let lineOdds=0;
 if(row[0]===row[1]&&row[1]===row[2]&&row[0]!==7) lineOdds=[2,4,6,8,15,25,50][row[0]];
 else if(row.every(x=>[4,5,6].includes(x))) lineOdds=5;
 else if(row.every(x=>[1,2,3].includes(x))) lineOdds=1;
 const bonus=[];
 let chain=false,cum=0;
 for(let i=0;i<3;i++){
  const v=(a[9+i]%100);
  const mid=v<22?8:v<44?9:v<60?10:v<72?11:v<80?12:13;
  if(i===0){chain=mid===13;cum=chain?1:[0,1,2,3,4,5,6,7,1,2,3,5,10,0][mid]||0}
  else if(chain)cum=Math.min(50,cum+([0,1,2,3,4,5,6,7,1,2,3,5,10,0][mid]||0));
  bonus.push([7,mid,7]);
 }
 const multiple=lineOdds>0?Math.min(50,lineOdds*cum):0;
 return {win:Math.floor(0),odds:multiple,multiple,detail:{grid,bonusReel:bonus,lineOdds,lit:lineOdds>0?[3,4,5]:[]}};
}
function slotProResult(a){
 const grid=Array.from({length:9},(_,i)=>a[i]%7), lines=[[0,1,2],[0,4,8],[3,4,5],[6,7,8],[6,4,2]], lineDetails=[];
 for(let li=0;li<lines.length;li++){
  const [x,y,z]=lines[li].map(i=>grid[i]);
  if(x===y&&y===z)lineDetails.push({lineIndex:li,symbolIndex:x,matchCount:3,mult:[1,3,6,10,20,60,100][x]});
  else if(x===y&&x===0)lineDetails.push({lineIndex:li,symbolIndex:0,matchCount:2,mult:0.6});
 }
 const odds=Math.round(lineDetails.reduce((s,x)=>s+x.mult,0)*1e6)/1e6;
 const lit=[...new Set(lineDetails.flatMap(x=>lines[x.lineIndex].slice(0,x.matchCount)))].sort((x,y)=>x-y);
 return {odds,detail:{grid,lineDetails,lit}};
}


async function crashPlayer(req,env){
 const h=req.headers.get("Authorization")||"";
 if(!h.startsWith("Bearer "))return null;
 return env.DB.prepare("SELECT s.player_id uid,p.display_name name,w.balance FROM game_sessions s JOIN players p ON p.id=s.player_id JOIN wallets w ON w.player_id=p.id WHERE s.launch_code_hash=? AND s.status='active' AND s.expires_at>CURRENT_TIMESTAMP AND s.game_slug='star-rocket'").bind(await H(h.slice(7))).first();
}
function crashPoint(){const a=new Uint32Array(1);crypto.getRandomValues(a);const u=(a[0]+1)/4294967297;return Math.max(1.01,Math.min(1000,Math.floor((1/(1-u))*100)/100))}
async function crashFinalize(env,r){
 const autos=await env.DB.prepare("SELECT p.player_id,p.slot,p.amount,CASE p.slot WHEN 0 THEN a.target_a ELSE a.target_b END target FROM crash_positions p JOIN crash_auto_settings a ON a.player_id=p.player_id AND a.game_id='star-rocket' WHERE p.round_id=? AND p.status='joined' AND ((p.slot=0 AND a.enabled_a=1) OR (p.slot=1 AND a.enabled_b=1))").bind(r.round_id).all();
 for(const q of autos.results||[]){
  const target=Number(q.target);if(!Number.isFinite(target)||target<1.01||target>=Number(r.crash_point))continue;
  const reward=Math.floor(Number(q.amount)*target),key="rocket-auto:"+r.round_id+":"+q.player_id+":"+q.slot;
  await env.DB.batch([
   env.DB.prepare("UPDATE crash_positions SET status='cashed',cashout_point=?,reward=? WHERE round_id=? AND player_id=? AND slot=? AND status='joined'").bind(target,reward,r.round_id,q.player_id,q.slot),
   env.DB.prepare("UPDATE wallets SET balance=balance+?,updated_at=CURRENT_TIMESTAMP WHERE player_id=? AND changes()=1").bind(reward,q.player_id),
   env.DB.prepare("INSERT OR IGNORE INTO wallet_ledger(id,player_id,request_id,entry_type,amount,balance_after,reference_type,reference_id,note) SELECT ?,?,?, 'credit',?,balance,'crash_auto',?,'Star Rocket auto cash out' FROM wallets WHERE player_id=? AND changes()=1").bind(crypto.randomUUID(),q.player_id,key,reward,r.round_id,q.player_id)
  ]);
 }
 await env.DB.prepare("UPDATE crash_positions SET status='lost' WHERE round_id=? AND status='joined'").bind(r.round_id).run();
}
async function crashRound(env,now=Date.now()){
 let ctl=await env.DB.prepare("SELECT round_id FROM crash_round_control WHERE game_id='star-rocket'").first();
 if(!ctl){await env.DB.prepare("INSERT OR IGNORE INTO crash_round_control(game_id,round_id,updated_at) VALUES('star-rocket',NULL,0)").run();ctl=await env.DB.prepare("SELECT round_id FROM crash_round_control WHERE game_id='star-rocket'").first()}
 let r=ctl?.round_id?await env.DB.prepare("SELECT * FROM crash_rounds WHERE round_id=?").bind(ctl.round_id).first():null;
 let expired=!r;
 if(r){const end=Number(r.takeoff_at)+Math.ceil(Math.log(Number(r.crash_point))/Number(r.rate)*1000)+4000;expired=now>end}
 if(expired){
  if(r){await crashFinalize(env,r);await env.DB.prepare("UPDATE crash_rounds SET phase='settle' WHERE round_id=?").bind(r.round_id).run()}
  const id="rocket-"+crypto.randomUUID(),point=crashPoint(),takeoff=now+8000;
  await env.DB.batch([
   env.DB.prepare("INSERT INTO crash_rounds(round_id,game_id,phase,rate,takeoff_at,crash_point) VALUES(? ,'star-rocket','bet',0.06,?,?)").bind(id,takeoff,point),
   env.DB.prepare("UPDATE crash_round_control SET round_id=?,updated_at=? WHERE game_id='star-rocket' AND round_id IS ?").bind(id,now,ctl?.round_id??null)
  ]);
  ctl=await env.DB.prepare("SELECT round_id FROM crash_round_control WHERE game_id='star-rocket'").first();
  if(ctl?.round_id!==id){await env.DB.prepare("DELETE FROM crash_positions WHERE round_id=?").bind(id).run();await env.DB.prepare("DELETE FROM crash_rounds WHERE round_id=? AND NOT EXISTS(SELECT 1 FROM crash_round_control WHERE game_id='star-rocket' AND round_id=?)").bind(id,id).run();}
  r=await env.DB.prepare("SELECT * FROM crash_rounds WHERE round_id=?").bind(ctl.round_id).first();
 }
 const start=Number(r.takeoff_at),end=start+Math.ceil(Math.log(Number(r.crash_point))/Number(r.rate)*1000),phase=now<start?"bet":now<end?"run":now<end+4000?"crashed":"settle";
 await env.DB.prepare("UPDATE crash_rounds SET phase=? WHERE round_id=?").bind(phase,r.round_id).run();
 if(phase==="run"){
  const mult=Math.floor(Math.exp(Number(r.rate)*Math.max(0,now-start)/1000)*100)/100;
  const autos=await env.DB.prepare("SELECT p.player_id,p.slot,p.amount,CASE p.slot WHEN 0 THEN a.target_a ELSE a.target_b END target FROM crash_positions p JOIN crash_auto_settings a ON a.player_id=p.player_id AND a.game_id='star-rocket' WHERE p.round_id=? AND p.status='joined' AND ((p.slot=0 AND a.enabled_a=1) OR (p.slot=1 AND a.enabled_b=1))").bind(r.round_id).all();
  for(const q of autos.results||[]){if(mult<Number(q.target)||mult>=Number(r.crash_point))continue;const reward=Math.floor(Number(q.amount)*Number(q.target)),key="rocket-auto:"+r.round_id+":"+q.player_id+":"+q.slot;await env.DB.batch([
   env.DB.prepare("UPDATE crash_positions SET status='cashed',cashout_point=?,reward=? WHERE round_id=? AND player_id=? AND slot=? AND status='joined'").bind(Number(q.target),reward,r.round_id,q.player_id,q.slot),
   env.DB.prepare("UPDATE wallets SET balance=balance+?,updated_at=CURRENT_TIMESTAMP WHERE player_id=? AND changes()=1").bind(reward,q.player_id),
   env.DB.prepare("INSERT OR IGNORE INTO wallet_ledger(id,player_id,request_id,entry_type,amount,balance_after,reference_type,reference_id,note) SELECT ?,?,?, 'credit',?,balance,'crash_auto',?,'Star Rocket auto cash out' FROM wallets WHERE player_id=? AND changes()=1").bind(crypto.randomUUID(),q.player_id,key,reward,r.round_id,q.player_id)
  ])}
 }
 if(phase==="crashed"||phase==="settle")await crashFinalize(env,r);
 return {...r,phase,crashAt:end};
}
async function crashState(env,p){
 const now=Date.now(),r=await crashRound(env,now),w=await env.DB.prepare("SELECT balance FROM wallets WHERE player_id=?").bind(p.uid).first();
 const rows=await env.DB.prepare("SELECT slot,amount,status,cashout_point,reward FROM crash_positions WHERE round_id=? AND player_id=? ORDER BY slot").bind(r.round_id,p.uid).all();
 const hist=await env.DB.prepare("SELECT round_id,crash_point FROM crash_rounds WHERE game_id='star-rocket' AND phase IN ('crashed','settle') ORDER BY created_at DESC LIMIT 12").all();
 const auto=await env.DB.prepare("SELECT enabled_a,enabled_b,target_a,target_b FROM crash_auto_settings WHERE player_id=? AND game_id='star-rocket'").bind(p.uid).first();
 const positions=[0,1].map(i=>{const x=(rows.results||[]).find(z=>Number(z.slot)===i);return x?{amount:Number(x.amount),status:x.status==="joined"?"open":x.status==="cashed"?"cashed":"lost",point:x.cashout_point==null?null:Number(x.cashout_point),reward:Number(x.reward)||0,type:x.status==="cashed"?"manual":null}:{amount:0,status:"none",point:null,reward:null,type:null}});
 return {server_time:now,round_id:r.round_id,phase:r.phase,take_off_at:Number(r.takeoff_at),countdown:Math.max(0,Math.ceil((Number(r.takeoff_at)-now)/1000)),rate:Number(r.rate),crash_point:r.phase==="crashed"||r.phase==="settle"?Number(r.crash_point):null,balance:Number(w?.balance||0),currency:"VCOIN",chips:[10,100,1000,10000],limits:{min_target:1.01,max_target:1000000},positions,bettors:0,auto:{enabled:[!!auto?.enabled_a,!!auto?.enabled_b],targets:[Number(auto?.target_a)||2,Number(auto?.target_b)||2]},history:(hist.results||[]).map(x=>({round_id:x.round_id,point:Number(x.crash_point)}))};
}
async function crashGameV1(req,env,url){
 const path=url.pathname;
 const rocketReferer=req.headers.get("Referer")||"",rocketOrigin=req.headers.get("Origin")||"";
 if(path==="/v1/dev/launch-codes"&&req.method==="POST"){
  let b={};try{b=await req.json()}catch{}
  if(!(b.game_id==="crash"||b.game_id==="star-rocket"||rocketReferer.includes("/games/star-rocket/")))return null;
  const uid=crypto.randomUUID(),sid=crypto.randomUUID(),code=T(),exp=new Date(Date.now()+86400000).toISOString().slice(0,19).replace("T"," "),name=String(b.nickname||"Star Rocket Demo").replace(/[<>]/g,"").trim().slice(0,24)||"Star Rocket Demo";
  await env.DB.batch([env.DB.prepare("INSERT INTO players(id,display_name) VALUES(?,?)").bind(uid,name),env.DB.prepare("INSERT INTO wallets(player_id,currency,balance) VALUES(?,'VCOIN',1000000)").bind(uid),env.DB.prepare("INSERT INTO game_sessions(id,player_id,game_slug,launch_code_hash,status,expires_at) VALUES(?,?,'star-rocket',?,'active',?)").bind(sid,uid,await H(code),exp),env.DB.prepare("INSERT INTO wallet_ledger(id,player_id,request_id,entry_type,amount,balance_after,reference_type,reference_id,note) VALUES(?,?,?,'credit',1000000,1000000,'demo',?,'Star Rocket virtual demo coins')").bind(crypto.randomUUID(),uid,"rocket-demo:"+sid,sid)]);
  return AJ({launch_code:code,expires_at:exp},201);
 }
 if(path==="/v1/sessions"&&req.method==="POST"){
  let b={};try{b=await req.json()}catch{}
  if(!b.launch_code||!["crash","star-rocket","sg"].includes(String(b.game_id||"")))return null;
  const row=await env.DB.prepare("SELECT s.player_id,p.display_name,w.balance FROM game_sessions s JOIN players p ON p.id=s.player_id JOIN wallets w ON w.player_id=p.id WHERE s.launch_code_hash=? AND s.game_slug='star-rocket' AND s.status='active' AND s.expires_at>CURRENT_TIMESTAMP").bind(await H(String(b.launch_code))).first();
  if(!row)return null;
  return AJ({session_token:String(b.launch_code),player:{id:row.player_id,name:row.display_name},balance:Number(row.balance),currency:"VCOIN"});
 }
 if(path==="/v1/games/crash/bootstrap"&&req.method==="POST"){
  let b={};try{b=await req.json()}catch{return AJ({code:"malformed_request"},400)}
  const row=await env.DB.prepare("SELECT s.player_id,p.display_name,w.balance FROM game_sessions s JOIN players p ON p.id=s.player_id JOIN wallets w ON w.player_id=p.id WHERE s.launch_code_hash=? AND s.game_slug='star-rocket' AND s.status='active' AND s.expires_at>CURRENT_TIMESTAMP").bind(await H(String(b.launch_code||""))).first();
  if(!row)return AJ({code:"invalid_launch_code"},401);
  const now=Date.now(),life=T(),exp=now+86400000,ticket=T(),ticketExp=now+60000;
  await env.DB.batch([env.DB.prepare("INSERT INTO crash_visits(lifecycle,player_id,game_id,last_seen_at,expires_at) VALUES(?,?,'star-rocket',?,?)").bind(life,row.player_id,now,exp),env.DB.prepare("INSERT INTO crash_stream_tickets(ticket_hash,player_id,lifecycle,expires_at) VALUES(?,?,?,?)").bind(await H(ticket),row.player_id,life,ticketExp)]);
  const state=await crashState(env,{uid:row.player_id});
  return AJ({session:{session_token:String(b.launch_code),player:{id:row.player_id,name:row.display_name},balance:Number(row.balance),currency:"VCOIN"},lifecycle:life,state,stream_ticket:{ticket,expires_at:new Date(ticketExp).toISOString()}});
 }
 if(path==="/v1/sessions"&&req.method==="POST")return null;
 if(path==="/v1/stream-tickets"&&req.method==="POST"){const sp=await crashPlayer(req,env);if(!sp)return null;const v=await env.DB.prepare("SELECT lifecycle FROM crash_visits WHERE player_id=? AND game_id='star-rocket' AND status='active' AND expires_at>? ORDER BY last_seen_at DESC LIMIT 1").bind(sp.uid,Date.now()).first();if(!v)return AJ({code:"lifecycle_closed"},409);const ticket=T(),exp=Date.now()+60000;await env.DB.prepare("INSERT INTO crash_stream_tickets(ticket_hash,player_id,lifecycle,expires_at) VALUES(?,?,?,?)").bind(await H(ticket),sp.uid,v.lifecycle,exp).run();return AJ({ticket,expires_at:new Date(exp).toISOString()});}
 if(!path.startsWith("/v1/games/crash/"))return null;
 const streamOnly=path==="/v1/games/crash/stream"&&req.method==="GET"; const p=streamOnly?null:await crashPlayer(req,env); if(!streamOnly&&!p)return AJ({code:"invalid_session"},401);
 if(path==="/v1/games/crash/enter"&&req.method==="POST"){
  const life=T(),now=Date.now();await env.DB.prepare("INSERT INTO crash_visits(lifecycle,player_id,game_id,last_seen_at,expires_at) VALUES(?,?,'star-rocket',?,?)").bind(life,p.uid,now,now+86400000).run();return AJ({lifecycle:life});
 }
 if(path==="/v1/games/crash/leave"&&req.method==="POST"){
  const life=req.headers.get("X-Crash-Lifecycle")||"";await env.DB.prepare("UPDATE crash_visits SET status='closed' WHERE lifecycle=? AND player_id=?").bind(life,p.uid).run();return AJ({left:true});
 }
 if(path==="/v1/games/crash/state"&&req.method==="GET"){
  const life=req.headers.get("X-Crash-Lifecycle");if(life){const v=await env.DB.prepare("SELECT lifecycle FROM crash_visits WHERE lifecycle=? AND player_id=? AND status='active' AND expires_at>?").bind(life,p.uid,Date.now()).first();if(!v)return AJ({code:"lifecycle_closed"},409)}
  return AJ(await crashState(env,p));
 }
 if(path==="/v1/stream-tickets"&&req.method==="POST"){
  const v=await env.DB.prepare("SELECT lifecycle FROM crash_visits WHERE player_id=? AND game_id='star-rocket' AND status='active' AND expires_at>? ORDER BY last_seen_at DESC LIMIT 1").bind(p.uid,Date.now()).first();if(!v)return AJ({code:"lifecycle_closed"},409);
  const ticket=T(),exp=Date.now()+60000;await env.DB.prepare("INSERT INTO crash_stream_tickets(ticket_hash,player_id,lifecycle,expires_at) VALUES(?,?,?,?)").bind(await H(ticket),p.uid,v.lifecycle,exp).run();return AJ({ticket,expires_at:new Date(exp).toISOString()});
 }
 if(path==="/v1/games/crash/stream"&&req.method==="GET"){
  const ticket=String(url.searchParams.get("ticket")||""),th=await H(ticket),v=await env.DB.prepare("SELECT player_id,lifecycle FROM crash_stream_tickets WHERE ticket_hash=? AND used_at IS NULL AND expires_at>?").bind(th,Date.now()).first();if(!v)return new Response("invalid stream ticket",{status:401});
  await env.DB.prepare("UPDATE crash_stream_tickets SET used_at=? WHERE ticket_hash=? AND used_at IS NULL").bind(Date.now(),th).run();
  let streamClosed=false;const stream=new ReadableStream({start(controller){const enc=new TextEncoder();let lastRound="",lastPhase="",seq=0;const send=async()=>{if(streamClosed)return;try{const valid=await env.DB.prepare("SELECT lifecycle FROM crash_visits WHERE lifecycle=? AND player_id=? AND status='active' AND expires_at>?").bind(v.lifecycle,v.player_id,Date.now()).first();if(!valid){streamClosed=true;controller.close();return}const state=await crashState(env,{uid:v.player_id});const name=state.round_id!==lastRound||state.phase!==lastPhase?"state":"tick";const data=name==="state"?state:{server_time:Date.now()};controller.enqueue(enc.encode("id: "+(++seq)+"\nevent: "+name+"\ndata: "+JSON.stringify(data)+"\n\n"));lastRound=state.round_id;lastPhase=state.phase;}catch(e){streamClosed=true;try{controller.close()}catch{}}};const pump=async()=>{if(streamClosed)return;await send();if(!streamClosed)setTimeout(pump,1000)};pump();},cancel(){streamClosed=true;}});return new Response(stream,{headers:{...AC,"Content-Type":"text/event-stream","Cache-Control":"no-cache, no-transform","Connection":"keep-alive"}});
 }
 if(path==="/v1/games/crash/auto"&&req.method==="PUT"){
  let b={};try{b=await req.json()}catch{return AJ({code:"malformed_request"},400)}
  const en=Array.isArray(b.enabled)?b.enabled:[false,false],tg=Array.isArray(b.targets)?b.targets:[2,2],a=Number(tg[0]),c=Number(tg[1]);if(![a,c].every(x=>Number.isFinite(x)&&x>=1.01&&x<=1000000))return AJ({code:"stake_limit"},422);
  await env.DB.prepare("INSERT INTO crash_auto_settings(player_id,game_id,enabled_a,enabled_b,target_a,target_b) VALUES(?,'star-rocket',?,?,?,?) ON CONFLICT(player_id,game_id) DO UPDATE SET enabled_a=excluded.enabled_a,enabled_b=excluded.enabled_b,target_a=excluded.target_a,target_b=excluded.target_b,updated_at=CURRENT_TIMESTAMP").bind(p.uid,en[0]?1:0,en[1]?1:0,a,c).run();return AJ({saved:true});
 }
 if(path==="/v1/games/crash/bets"&&req.method==="POST"){
  let b={};try{b=await req.json()}catch{return AJ({code:"malformed_request"},400)}
  const rid=String(b.round_id||""),slot=Number(b.slot),amount=Number(b.amount),key=String(req.headers.get("Idempotency-Key")||"");if(!rid||![0,1].includes(slot)||!Number.isSafeInteger(amount)||amount<=0||amount>100000||key.length<8)return AJ({code:"stake_limit"},422);
  const old=await env.DB.prepare("SELECT round_id,slot,amount FROM crash_positions WHERE player_id=? AND idempotency_key=?").bind(p.uid,key).first();if(old){const st=await crashState(env,p);return AJ({round_id:old.round_id,slot:Number(old.slot),amount:Number(old.amount),balance:st.balance,replayed:true})}
  const r=await crashRound(env);if(r.round_id!==rid||r.phase!=="bet")return AJ({code:"round_locked"},409);
  const occupied=await env.DB.prepare("SELECT 1 FROM crash_positions WHERE player_id=? AND round_id=? AND slot=?").bind(p.uid,rid,slot).first();if(occupied)return AJ({code:"position_already_joined"},409);const sum=await env.DB.prepare("SELECT COALESCE(SUM(amount),0) total FROM crash_positions WHERE player_id=? AND round_id=?").bind(p.uid,rid).first();if(Number(sum.total)+amount>200000)return AJ({code:"stake_limit"},422);
  const bid=crypto.randomUUID();await env.DB.batch([env.DB.prepare("UPDATE wallets SET balance=balance-?,updated_at=CURRENT_TIMESTAMP WHERE player_id=? AND balance>=?").bind(amount,p.uid,amount),env.DB.prepare("INSERT INTO crash_positions(round_id,player_id,slot,amount,status,idempotency_key) SELECT ?,?,?,?,'joined',? WHERE changes()=1").bind(rid,p.uid,slot,amount,key),env.DB.prepare("INSERT INTO wallet_ledger(id,player_id,request_id,entry_type,amount,balance_after,reference_type,reference_id,note) SELECT ?,?,?, 'debit',?,balance,'crash_bet',?,'Star Rocket virtual demo bet' FROM wallets WHERE player_id=? AND changes()=1").bind(bid,p.uid,"rocket-bet:"+key,amount,rid,p.uid)]);
  const saved=await env.DB.prepare("SELECT amount FROM crash_positions WHERE round_id=? AND player_id=? AND slot=?").bind(rid,p.uid,slot).first();if(!saved)return AJ({code:"insufficient_funds"},422);return AJ({round_id:rid,slot,amount,balance:(await crashState(env,p)).balance});
 }
 if(path==="/v1/games/crash/cashouts"&&req.method==="POST"){
  let b={};try{b=await req.json()}catch{return AJ({code:"malformed_request"},400)}
  const rid=String(b.round_id||""),slot=Number(b.slot),key=String(req.headers.get("Idempotency-Key")||"");if(!rid||![0,1].includes(slot)||key.length<8)return AJ({code:"malformed_request"},400);
  const old=await env.DB.prepare("SELECT amount,status,cashout_point,reward FROM crash_positions WHERE round_id=? AND player_id=? AND slot=?").bind(rid,p.uid,slot).first();if(!old)return AJ({code:"not_found"},404);
  if(old.status==="cashed")return AJ({round_id:rid,slot,point:Number(old.cashout_point),reward:Number(old.reward),balance:(await crashState(env,p)).balance,replayed:true});
  const r=await crashRound(env),now=Date.now(),mult=Math.floor(Math.exp(Number(r.rate)*Math.max(0,now-Number(r.takeoff_at))/1000)*100)/100;if(r.round_id!==rid||r.phase!=="run"||mult>=Number(r.crash_point))return AJ({code:"round_locked"},409);
  const reward=Math.floor(Number(old.amount)*mult),reqid="rocket-cashout:"+rid+":"+slot+":"+p.uid;const upd=await env.DB.batch([env.DB.prepare("UPDATE crash_positions SET status='cashed',cashout_point=?,reward=? WHERE round_id=? AND player_id=? AND slot=? AND status='joined'").bind(mult,reward,rid,p.uid,slot),env.DB.prepare("UPDATE wallets SET balance=balance+?,updated_at=CURRENT_TIMESTAMP WHERE player_id=? AND changes()=1").bind(reward,p.uid),env.DB.prepare("INSERT OR IGNORE INTO wallet_ledger(id,player_id,request_id,entry_type,amount,balance_after,reference_type,reference_id,note) SELECT ?,?,?, 'credit',?,balance,'crash_cashout',?,'Star Rocket virtual demo cash out' FROM wallets WHERE player_id=? AND changes()=1").bind(crypto.randomUUID(),p.uid,reqid,reward,rid,p.uid)]);if(!upd[0]?.meta?.changes)return AJ({code:"round_locked"},409);
  return AJ({round_id:rid,slot,point:mult,reward,balance:(await crashState(env,p)).balance});
 }
 if(path==="/v1/games/crash/history"&&req.method==="GET"){const rows=await env.DB.prepare("SELECT round_id,crash_point,created_at FROM crash_rounds WHERE game_id='star-rocket' AND phase IN ('crashed','settle') ORDER BY created_at DESC LIMIT 50").all();return AJ({history:(rows.results||[]).map(x=>({round_id:x.round_id,point:Number(x.crash_point),time:x.created_at}))})}
 if(path==="/v1/games/crash/records"&&req.method==="GET"){const rows=await env.DB.prepare("SELECT p.round_id,p.amount,p.reward,p.cashout_point,r.crash_point FROM crash_positions p JOIN crash_rounds r ON r.round_id=p.round_id WHERE p.player_id=? AND r.phase IN ('crashed','settle') ORDER BY r.created_at DESC LIMIT 50").bind(p.uid).all();return AJ({records:(rows.results||[]).map(x=>({round_id:x.round_id,amount:Number(x.amount),reward:Number(x.reward)||0,point:x.cashout_point==null?null:Number(x.cashout_point),crash_point:Number(x.crash_point)}))})}
 return AJ({code:"not_found"},404);
}
async function slotGameV1(req,env,url){
 const path=url.pathname;
 if(path==="/v1/dev/launch-codes"&&req.method==="POST"){
  let b={};try{b=await req.json()}catch{}
  const slug=b.game_id==="slot777"?"star-777":b.game_id==="slot777pro"?"star-777-pro":slotSlugFromRequest(req);
  if(!["star-777","star-777-pro"].includes(slug))return null;
  const uid=crypto.randomUUID(),sid=crypto.randomUUID(),code=T(),expires=new Date(Date.now()+86400000).toISOString().slice(0,19).replace("T"," "),name=String(b.nickname||"Local Demo").replace(/[<>]/g,"").trim().slice(0,24)||"Local Demo";
  await env.DB.batch([
   env.DB.prepare("INSERT INTO players(id,display_name) VALUES(?,?)").bind(uid,name),
   env.DB.prepare("INSERT INTO wallets(player_id,currency,balance) VALUES(?,'VCOIN',1000000)").bind(uid),
   env.DB.prepare("INSERT INTO game_sessions(id,player_id,game_slug,launch_code_hash,status,expires_at) VALUES(?,?,?,?, 'active',?)").bind(sid,uid,slug,await H(code),expires),
   env.DB.prepare("INSERT INTO wallet_ledger(id,player_id,request_id,entry_type,amount,balance_after,reference_type,reference_id,note) VALUES(?,?,?,'credit',1000000,1000000,'demo',?,'Free virtual game demo coins')").bind(crypto.randomUUID(),uid,"slot-demo:"+sid,sid)
  ]);
  return AJ({launch_code:code,expires_at:expires},201);
 }
 if(path==="/v1/sessions"&&req.method==="POST"){
  let b={};try{b=await req.json()}catch{}
  const code=String(b.launch_code||"");
  const row=await env.DB.prepare("SELECT s.player_id,p.display_name,w.balance,s.game_slug FROM game_sessions s JOIN players p ON p.id=s.player_id JOIN wallets w ON w.player_id=s.player_id WHERE s.launch_code_hash=? AND s.status='active' AND s.expires_at>CURRENT_TIMESTAMP").bind(await H(code)).first();
  if(!row||!["star-777","star-777-pro"].includes(row.game_slug)||!["sg","star-777","star-777-pro","star-rocket"].includes(String(b.game_id||"")))return null;
  return AJ({session_token:code,player:{id:row.player_id,name:row.display_name},balance:Number(row.balance),currency:"VCOIN"});
 }
 const m=path.match(/^\/v1\/games\/(slot777|slot777pro|crash)\/(bootstrap|state|spin|stop|history|records)(?:\/(batch))?$/);
 if(!m)return null;
 const engine=m[1],action=m[2],slug=slotEngineSlug(engine);
 if(engine==="crash")return AJ({code:"operator_unavailable",detail:"Star Rocket crash engine is not enabled yet"},501);
 if(action==="bootstrap"&&req.method==="POST"){
  let b={};try{b=await req.json()}catch{return AJ({code:"malformed_request"},400)}
  const code=String(b.launch_code||"");
  const p=await env.DB.prepare("SELECT s.player_id,p.display_name,w.balance FROM game_sessions s JOIN players p ON p.id=s.player_id JOIN wallets w ON w.player_id=s.player_id WHERE s.launch_code_hash=? AND s.game_slug=? AND s.status='active' AND s.expires_at>CURRENT_TIMESTAMP").bind(await H(code),slug).first();
  if(!p)return AJ({code:"invalid_launch_code"},401);
  const state=await slotState(env,p,slug);
  return AJ({session:{session_token:code,player:{id:p.player_id,name:p.display_name},balance:Number(p.balance),currency:"VCOIN"},state,stream_ticket:null});
 }
 const p=await slotGamePlayer(req,env,slug);
 if(!p)return AJ({code:"invalid_session"},401);
 if(action==="state"&&req.method==="GET")return AJ(await slotState(env,p,slug));
 if(action==="history"&&req.method==="GET")return AJ(await slotHistory(env,p,slug));
 if(action==="records"&&req.method==="GET")return AJ({records:await slotHistory(env,p,slug).then(x=>x.recent||[])});
 if(action==="spin"&&req.method==="POST"){
  let b={};try{b=await req.json()}catch{return AJ({code:"malformed_request"},400)}
  const amount=Number(b.amount),key=String(req.headers.get("Idempotency-Key")||"");
  if(!Number.isSafeInteger(amount)||amount<=0||amount>100000||key.length<8||key.length>200)return AJ({code:"stake_limit"},422);
  const old=await env.DB.prepare("SELECT round_id,bet,balance_after_bet FROM slot_spin_rounds WHERE game_id=? AND player_id=? AND idempotency_key=?").bind(slug,p.uid,key).first();
  if(old)return AJ({roundId:old.round_id,bet:Number(old.bet),balance:Number(old.balance_after_bet),replayed:true});
  const rand=slotRand(20),res=engine==="slot777"?slot777Result(rand):slotProResult(rand),win=Math.floor(amount*res.odds+0.5),roundId=crypto.randomUUID(),now=Date.now(),detail=JSON.stringify(res.detail);
  await env.DB.batch([
   env.DB.prepare("UPDATE wallets SET balance=balance-?,updated_at=CURRENT_TIMESTAMP WHERE player_id=? AND balance>=?").bind(amount,p.uid,amount),
   env.DB.prepare("INSERT INTO slot_spin_rounds(round_id,game_id,player_id,idempotency_key,bet,win,odds,detail_json,balance_after_bet,settled,created_at) SELECT ?,?,?,?,?,?,?,?,balance,0,CURRENT_TIMESTAMP FROM wallets WHERE player_id=? AND changes()=1").bind(roundId,slug,p.uid,key,amount,win,res.odds,detail,p.uid),
   env.DB.prepare("INSERT INTO wallet_ledger(id,player_id,request_id,entry_type,amount,balance_after,reference_type,reference_id,note) SELECT ?,?,?, 'debit',?,balance,'spin_bet',?,'Virtual slot demo bet' FROM wallets WHERE player_id=? AND changes()=1").bind(crypto.randomUUID(),p.uid,"slot-spin:"+key,amount,roundId,p.uid)
  ]);
  const saved=await env.DB.prepare("SELECT round_id,bet,balance_after_bet FROM slot_spin_rounds WHERE game_id=? AND player_id=? AND idempotency_key=?").bind(slug,p.uid,key).first();
  if(!saved)return AJ({code:"insufficient_funds",detail:"Insufficient virtual coins"},422);
  return AJ({roundId:saved.round_id,bet:Number(saved.bet),balance:Number(saved.balance_after_bet)});
 }
 if(action==="stop"&&req.method==="POST"){
  let b={};try{b=await req.json()}catch{return AJ({code:"malformed_request"},400)}
  const rid=String(b.round_id||"");
  const round=await env.DB.prepare("SELECT * FROM slot_spin_rounds WHERE round_id=? AND game_id=? AND player_id=?").bind(rid,slug,p.uid).first();
  if(!round)return AJ({code:"not_found"},404);
  if(!Number(round.settled)){
   await env.DB.batch([
    env.DB.prepare("UPDATE slot_spin_rounds SET settled=1,balance_after=(SELECT balance FROM wallets WHERE player_id=?) WHERE round_id=? AND player_id=? AND settled=0").bind(p.uid,rid,p.uid),
    env.DB.prepare("UPDATE wallets SET balance=balance+?,updated_at=CURRENT_TIMESTAMP WHERE player_id=? AND changes()=1").bind(Number(round.win),p.uid),
    env.DB.prepare("UPDATE slot_spin_rounds SET balance_after=(SELECT balance FROM wallets WHERE player_id=?) WHERE round_id=? AND player_id=? AND settled=1").bind(p.uid,rid,p.uid),
    env.DB.prepare("INSERT OR IGNORE INTO wallet_ledger(id,player_id,request_id,entry_type,amount,balance_after,reference_type,reference_id,note) SELECT ?,?,?, 'credit',?,balance,'spin_payout',?,'Virtual slot demo payout' FROM wallets WHERE player_id=? AND changes()=1").bind(crypto.randomUUID(),p.uid,"slot-payout:"+rid,Number(round.win),rid,p.uid)
   ]);
  }
  const final=await env.DB.prepare("SELECT * FROM slot_spin_rounds WHERE round_id=? AND player_id=?").bind(rid,p.uid).first();
  const bal=await env.DB.prepare("SELECT balance FROM wallets WHERE player_id=?").bind(p.uid).first();
  let detail={};try{detail=JSON.parse(final.detail_json)}catch{}
  return AJ({roundId:rid,bet:Number(final.bet),win:Number(final.win),odds:Number(final.odds),multiple:Number(final.odds),settled:true,detail,at:Date.parse(final.created_at+" UTC")||Date.now(),balance:Number(bal.balance)});
 }
 return AJ({code:"not_found"},404);
}
async function slotState(env,p,slug){
 const uid=p.player_id||p.uid;
 const rows=await env.DB.prepare("SELECT round_id,bet,win,odds,detail_json,settled,created_at FROM slot_spin_rounds WHERE game_id=? AND player_id=? ORDER BY created_at DESC LIMIT 12").bind(slug,uid).all();
 const bal=await env.DB.prepare("SELECT balance FROM wallets WHERE player_id=?").bind(uid).first();
 const recent=(rows.results||[]).filter(x=>Number(x.settled)).map(x=>slotRecord(x));
 const pending=(rows.results||[]).find(x=>!Number(x.settled));
 return {serverTime:Date.now(),balance:Number(bal?.balance||0),bets:slug==="star-777"?[10,50,100,500]:[10,50,100,500],recent,pending:pending?slotRecord(pending):null,last:recent[0]||null,rank:0,cooldown:0};
}
function slotRecord(x){let detail={};try{detail=JSON.parse(x.detail_json)}catch{}return {roundId:x.round_id,bet:Number(x.bet),win:Number(x.win),odds:Number(x.odds),multiple:Number(x.odds),settled:!!Number(x.settled),detail,at:Date.parse(x.created_at+" UTC")||Date.now()}}
async function slotHistory(env,p,slug){const uid=p.player_id||p.uid;const rows=await env.DB.prepare("SELECT round_id,bet,win,odds,detail_json,settled,created_at FROM slot_spin_rounds WHERE game_id=? AND player_id=? ORDER BY created_at DESC LIMIT 50").bind(slug,uid).all();return {recent:(rows.results||[]).map(slotRecord)}}

const ROOM_GAME_ENGINES={delicious:"star-food",superfruit:"star-fruit",superlion:"star-lion",teenpatti:"star-tp",teenpattijp:"star-tpjp",lantern:"lantern"};
async function roomEngineState(env,p){
 const r=await roomRoundResult(env,p.game_slug),cfg=roomConfig(p.game_slug);
 const mine=await env.DB.prepare("SELECT slot_index,SUM(amount) amount FROM star_room_demo_wagers WHERE game_id=? AND player_id=? AND round_no=? GROUP BY slot_index").bind(p.game_slug,p.uid,r.n).all();
 const all=await env.DB.prepare("SELECT slot_index,SUM(amount) amount,COUNT(DISTINCT player_id) players FROM star_room_demo_wagers WHERE game_id=? AND round_no=? GROUP BY slot_index").bind(p.game_slug,r.n).all();
 const myBets=Array(cfg.slots).fill(0),slotTotals=Array(cfg.slots).fill(0),slotPlayers=Array(cfg.slots).fill(0);
 for(const x of mine.results||[])myBets[Number(x.slot_index)]=Number(x.amount);
 for(const x of all.results||[]){slotTotals[Number(x.slot_index)]=Number(x.amount);slotPlayers[Number(x.slot_index)]=Number(x.players)}
 const settlement=r.phase==="settle"?await roomSettle(env,p,r):null;
 const bal=await env.DB.prepare("SELECT balance FROM wallets WHERE player_id=?").bind(p.uid).first();
 const wins=r.phase==="bet"?null:roomWinningSlots(r.main,p.game_slug,r.extra);
 let jpState=null,jpRun=null,jpShare=null;
 if(p.game_slug==="star-tpjp"){
  jpState=await env.DB.prepare("SELECT pool,seed,accrual_pct,grade_json,pct_json FROM star_room_jackpot_state WHERE game_id='star-tpjp'").first();
  jpRun=await env.DB.prepare("SELECT * FROM star_room_jackpot_runs WHERE game_id='star-tpjp' AND round_no=?").bind(r.n).first();
  jpShare=await env.DB.prepare("SELECT share FROM star_room_jackpot_shares WHERE game_id='star-tpjp' AND player_id=? AND round_no=?").bind(p.uid,r.n).first();
 }
 let jackpotRule=null,jackpotPaid=null;
 if(jpState)jackpotRule={accrualAt:"bet",accrualPct:Number(jpState.accrual_pct),grade:JSON.parse(jpState.grade_json),pct:JSON.parse(jpState.pct_json),shareBasis:"main",tierBasis:"slotTotal"};
 if(jpRun&&Number(jpRun.paid)>0)jackpotPaid={pool:Number(jpRun.pool_before),paid:Number(jpRun.paid),after:Number(jpRun.pool_after),winners:Number(jpRun.winners),grade:Number(jpRun.grade),pct:Number(jpRun.pct),shareAmount:Number(jpShare?.share||0),shares:JSON.parse(jpRun.shares_json||"[]")};
 const result=wins?{main:r.main,lit:r.lit,...(r.extra||{}),...((p.game_slug==="star-tp"||p.game_slug==="star-tpjp")?{extra:{pokers:r.extra?.pokers||[],hand:r.extra?.hand||0,slot:p.game_slug==="star-tpjp"?Number(r.extra?.slot??-1):undefined,slotShow:r.extra?.slotShow||[]}}:{}),...((p.game_slug.startsWith("star-orbit-")||p.game_slug.startsWith("star-royal-"))?{extra:{number:r.main}}:{})}:null;
 return {serverTime:Date.now(),round:{id:r.id,phase:r.phase,msLeft:r.msLeft,endsAt:r.endsAt,revealAt:r.revealAt,settleAt:r.settleAt,roundMs:cfg.roundMs||30000},result,profile:{userId:p.uid,displayName:p.name},balance:Number(bal?.balance||0),myBets,myTotal:myBets.reduce((a,x)=>a+x,0),slotTotals,slotPlayers,slotCaps:Array(cfg.slots).fill(200000),chips:cfg.chips||[50,500,5000,50000],chipValues:cfg.chips||[50,500,5000,50000],online:1,jackpot:Number(jpState?.pool||0),jackpotSeed:Number(jpState?.seed||0),jackpotRule,jackpotPaid,mySettlement:settlement?{roundId:r.id,stake:Number(settlement.stake),payout:Number(settlement.payout),jackpot:Number(settlement.jackpot||0),net:Number(settlement.net),balance:Number(settlement.balance_after),settled:true}:null,settlementRecords:[]};
}
async function roomGamesV1(req,env,url){const path=url.pathname,map=ROOM_GAME_ENGINES,slugs=Object.values(map);
 if(path==="/v1/stream-tickets"&&req.method==="POST"){const p=await roomRoundPlayer(req,env);if(!p||!slugs.includes(p.game_slug))return null;const engine=Object.keys(map).find(k=>map[k]===p.game_slug);if(!engine)return null;const ticket=T(),exp=Date.now()+60000;await env.DB.prepare("INSERT INTO room_game_stream_tickets(ticket_hash,player_id,game_id,expires_at) VALUES(?,?,?,?)").bind(await H(ticket),p.uid,engine,exp).run();return AJ({ticket,expires_at:new Date(exp).toISOString()})}
 if(path==="/v1/dev/launch-codes"&&req.method==="POST"){let b={};try{b=await req.json()}catch{}const gameId=String(b.game_id||"");const ref=String(req.headers.get("Referer")||"");const slug=map[gameId]||(ref.includes("/games/lantern/")?"lantern":ref.includes("/games/star-tp/")?"star-tp":ref.includes("/games/star-tpjp/")?"star-tpjp":ref.includes("/games/star-fruit/")?"star-fruit":ref.includes("/games/star-lion/")?"star-lion":null);if(!slug)return null;const uid=crypto.randomUUID(),sid=crypto.randomUUID(),code=T(),expires=new Date(Date.now()+86400000).toISOString().slice(0,19).replace("T"," "),name=String(b.nickname||"Game Demo").replace(/[<>]/g,"").trim().slice(0,24)||"Game Demo";await env.DB.batch([env.DB.prepare("INSERT INTO players(id,display_name) VALUES(?,?)").bind(uid,name),env.DB.prepare("INSERT INTO wallets(player_id,currency,balance) VALUES(?,'VCOIN',1000000)").bind(uid),env.DB.prepare("INSERT INTO game_sessions(id,player_id,game_slug,launch_code_hash,status,expires_at) VALUES(?,?,?,?,'active',?)").bind(sid,uid,slug,await H(code),expires),env.DB.prepare("INSERT INTO wallet_ledger(id,player_id,request_id,entry_type,amount,balance_after,reference_type,reference_id,note) VALUES(?,?,?,'credit',1000000,1000000,'demo',?,'Free virtual game demo coins')").bind(crypto.randomUUID(),uid,"room-game-demo:"+sid,sid)]);return AJ({launch_code:code,expires_at:expires},201)}
 if(path==="/v1/sessions"&&req.method==="POST"){let b={};try{b=await req.json()}catch{}const gid=String(b.game_id||"");if(gid!=="sg"&&!slugs.includes(gid)&&!Object.keys(map).includes(gid))return null;const hash=await H(String(b.launch_code||""));const row=await env.DB.prepare("SELECT s.player_id,p.display_name,w.balance,s.game_slug FROM game_sessions s JOIN players p ON p.id=s.player_id JOIN wallets w ON w.player_id=s.player_id WHERE s.launch_code_hash=? AND s.status='active' AND s.expires_at>CURRENT_TIMESTAMP AND s.game_slug IN ('star-food','star-fruit','star-lion','lantern','star-tp','star-tpjp','star-77')").bind(hash).first();if(!row)return null;if(gid==="sg"&&row.game_slug!=="star-77"&&row.game_slug!=="star-food"&&row.game_slug!=="star-fruit"&&row.game_slug!=="star-lion"&&row.game_slug!=="lantern"&&row.game_slug!=="star-tp"&&row.game_slug!=="star-tpjp")return AJ({code:"invalid_launch_code"},401);if(gid!=="sg"&&map[gid]!==row.game_slug&&gid!==row.game_slug)return AJ({code:"invalid_launch_code"},401);return AJ({session_token:String(b.launch_code),player:{id:row.player_id,name:row.display_name},balance:Number(row.balance),currency:"VCOIN"})}
const rp=path.split("/");
if(req.method==="GET"&&rp.length===6&&rp[1]==="v1"&&rp[2]==="games"&&["delicious","superfruit","superlion","teenpatti","teenpattijp","lantern"].includes(rp[3])&&rp[4]==="rounds"&&Number.isSafeInteger(Number(rp[5]))&&String(Number(rp[5]))===rp[5]){
 const engine=rp[3],slug=map[engine],p=await roomRoundPlayer(req,env);if(!p||p.game_slug!==slug)return AJ({code:"invalid_session"},401);
 const n=Number(rp[5]),cfg=roomConfig(slug);let row=await env.DB.prepare("SELECT result_index,result_extra FROM star_room_demo_rounds WHERE game_id=? AND round_no=?").bind(slug,n).first();if(!row)return AJ({code:"not_found"},404);
 if(slug==="star-tpjp"&&Date.now()>=(n+1)*(cfg.roundMs||30000)){const rr=await roomRoundResult(env,slug,n*(cfg.roundMs||30000)+(cfg.roundMs||30000)-1);await roomSettle(env,p,rr);row=await env.DB.prepare("SELECT result_index,result_extra FROM star_room_demo_rounds WHERE game_id=? AND round_no=?").bind(slug,n).first();}
 let extra=null;try{extra=row.result_extra?JSON.parse(row.result_extra):null}catch{}
 const main=Number(row.result_index),lit=roomWinningSlots(main,slug,extra);
 const betRows=await env.DB.prepare("SELECT slot_index,SUM(amount) amount FROM star_room_demo_wagers WHERE game_id=? AND player_id=? AND round_no=? GROUP BY slot_index").bind(slug,p.uid,n).all();const bets=Array(cfg.slots).fill(0);for(const x of betRows.results||[])bets[Number(x.slot_index)]=Number(x.amount);
 const st=await env.DB.prepare("SELECT stake,payout,jackpot,net,balance_after FROM star_room_demo_settlements WHERE game_id=? AND player_id=? AND round_no=?").bind(slug,p.uid,n).first();const wallet=await env.DB.prepare("SELECT balance FROM wallets WHERE player_id=?").bind(p.uid).first();const pc=await env.DB.prepare("SELECT COUNT(DISTINCT player_id) n FROM star_room_demo_wagers WHERE game_id=? AND round_no=?").bind(slug,n).first();
 const run=slug==="star-tpjp"?await env.DB.prepare("SELECT * FROM star_room_jackpot_runs WHERE game_id=? AND round_no=?").bind(slug,n).first():null;
 const shareRow=slug==="star-tpjp"?await env.DB.prepare("SELECT share FROM star_room_jackpot_shares WHERE game_id=? AND player_id=? AND round_no=?").bind(slug,p.uid,n).first():null;
 const stake=Number(st?.stake??bets.reduce((a,v)=>a+v,0)),payout=Number(st?.payout??0),myJackpot=Number(shareRow?.share??st?.jackpot??0),balance=Number(st?.balance_after??wallet?.balance??0);
 const result={main,lit,...(extra||{})};if(slug==="star-tp"||slug==="star-tpjp")result.extra={pokers:extra?.pokers||[],hand:extra?.hand||0,slot:slug==="star-tpjp"?Number(extra?.slot??-1):undefined,slotShow:extra?.slotShow||[]};
 if(run&&Number(run.event))result.event="jp";
 const jackpot=run&&Number(run.paid)>0?{pool:Number(run.pool_before),paid:Number(run.paid),after:Number(run.pool_after),winners:Number(run.winners),grade:Number(run.grade),pct:Number(run.pct),shareAmount:myJackpot,shares:JSON.parse(run.shares_json||"[]")}:null;
 return AJ({roundId:n,result,jackpot,me:{participated:stake>0,bets,stake,payout,jackpot:myJackpot,net:Number(st?.net??(payout+myJackpot-stake)),rank:null,balance},winners:lit.length,players:Number(pc?.n||0)});
}
if(req.method==="POST"&&rp.length===5&&rp[1]==="v1"&&rp[2]==="games"&&["delicious","superfruit","superlion","teenpatti","teenpattijp","lantern"].includes(rp[3])&&rp[4]==="rebets"){
 const engine=rp[3],slug=map[engine],p=await roomRoundPlayer(req,env);if(!p||p.game_slug!==slug)return AJ({code:"invalid_session"},401);
 const r=await roomRoundResult(env,slug);if(r.phase!=="bet")return AJ({code:"round_locked"},409);const prev=await env.DB.prepare("SELECT round_no FROM star_room_demo_wagers WHERE game_id=? AND player_id=? AND round_no<? ORDER BY round_no DESC LIMIT 1").bind(slug,p.uid,r.n).first();if(!prev)return AJ({code:"no_previous_bet"},409);
 const old=await env.DB.prepare("SELECT slot_index,SUM(amount) amount FROM star_room_demo_wagers WHERE game_id=? AND player_id=? AND round_no=? GROUP BY slot_index").bind(slug,p.uid,prev.round_no).all();if(!old.results?.length)return AJ({code:"no_previous_bet"},409);
 const command=String(req.headers.get("Idempotency-Key")||crypto.randomUUID()).slice(0,80),fake=new Request(new URL("/api/room-round/bets",req.url),{method:"POST",headers:{Authorization:"Bearer "+String(req.headers.get("Authorization")||"").replace(/^Bearer\s+/i,""),"Content-Type":"application/json"},body:JSON.stringify({command_id:command,round_id:r.id,bets:old.results.map(x=>({slot:Number(x.slot_index),amount:Number(x.amount)}))})});const placed=await roomRoundAPI(fake,env,"/api/room-round/bets"),data=await placed.json();if(!placed.ok)return AJ({code:data.code===1030?"round_locked":data.code===1031?"stake_limit":"insufficient_funds",detail:data.error||"Rebet rejected"},placed.status);const state=await roomEngineState(env,p);return AJ({...data,roundId:String(data.roundId||r.id),balance:state.balance,myBets:state.myBets});
}
 const m=path.match(/^\/v1\/games\/(delicious|superfruit|superlion|teenpatti|teenpattijp|lantern)\/(bootstrap|state|bets|history|records|settings|stream-tickets|stream|leaderboard\/daily)(?:\/(batch))?$/);if(!m)return null;const engine=m[1],slug=map[engine],action=m[2],token=String(req.headers.get("Authorization")||"").replace(/^Bearer\s+/i,"");
 if(action==="bootstrap"&&req.method==="POST"){let b={};try{b=await req.json()}catch{return AJ({code:"malformed_request"},400)}const code=String(b.launch_code||""),row=await env.DB.prepare("SELECT s.player_id,p.display_name,w.balance FROM game_sessions s JOIN players p ON p.id=s.player_id JOIN wallets w ON w.player_id=s.player_id WHERE s.launch_code_hash=? AND s.game_slug=? AND s.status='active' AND s.expires_at>CURRENT_TIMESTAMP").bind(await H(code),slug).first();if(!row)return AJ({code:"invalid_launch_code"},401);const p={uid:row.player_id,name:row.display_name,game_slug:slug},state=await roomEngineState(env,p),ticket=T(),exp=Date.now()+60000;await env.DB.prepare("INSERT INTO room_game_stream_tickets(ticket_hash,player_id,game_id,expires_at) VALUES(?,?,?,?)").bind(await H(ticket),p.uid,engine,exp).run();return AJ({session:{session_token:code,player:{id:p.uid,name:p.name},balance:Number(row.balance),currency:"VCOIN"},state,stream_ticket:{ticket,expires_at:new Date(exp).toISOString()}})}
 if(action==="stream"&&req.method==="GET"){const ticket=String(url.searchParams.get("ticket")||""),th=await H(ticket),t=await env.DB.prepare("SELECT player_id FROM room_game_stream_tickets WHERE ticket_hash=? AND game_id=? AND used_at IS NULL AND expires_at>?").bind(th,engine,Date.now()).first();if(!t)return new Response("invalid stream ticket",{status:401,headers:AC});await env.DB.prepare("UPDATE room_game_stream_tickets SET used_at=? WHERE ticket_hash=? AND used_at IS NULL").bind(Date.now(),th).run();let closed=false;const stream=new ReadableStream({start(controller){const enc=new TextEncoder();let lastRound="",lastPhase="",lastResult="",lastSettle="";const emit=(name,data)=>controller.enqueue(enc.encode("event: "+name+"\ndata: "+JSON.stringify(data)+"\n\n"));const pump=async()=>{if(closed)return;try{const row=await env.DB.prepare("SELECT p.id uid,p.display_name name,s.game_slug FROM game_sessions s JOIN players p ON p.id=s.player_id WHERE s.player_id=? AND s.game_slug=? AND s.status='active' AND s.expires_at>CURRENT_TIMESTAMP ORDER BY s.created_at DESC LIMIT 1").bind(t.player_id,slug).first();if(!row){closed=true;controller.close();return}const state=await roomEngineState(env,row),rid=String(state.round.id);if(rid!==lastRound||state.round.phase!==lastPhase){emit("phase",state.round);lastRound=rid;lastPhase=state.round.phase}else emit("tick",{serverTime:state.serverTime,round:state.round,jackpot:state.jackpot});if(state.result&&lastResult!==rid){emit("result",state.result);lastResult=rid}if(state.mySettlement&&lastSettle!==rid){emit("settle",{roundId:rid,jackpot:Number(state.jackpot||0),jackpotPaid:state.jackpotPaid||null,me:{participated:true,bets:state.myBets,stake:state.mySettlement.stake,payout:state.mySettlement.payout,jackpot:Number(state.mySettlement.jackpot||0),net:state.mySettlement.net,balance:state.mySettlement.balance},balance:state.balance});lastSettle=rid}if(!closed)setTimeout(pump,1000)}catch(e){closed=true;try{controller.close()}catch{}}};emit("resync",{});pump()},cancel(){closed=true}});return new Response(stream,{headers:{...AC,"Content-Type":"text/event-stream","Cache-Control":"no-cache, no-transform","Connection":"keep-alive"}})}
 const p=await roomRoundPlayer(req,env);if(!p||p.game_slug!==slug)return AJ({code:"invalid_session"},401);
 if(action==="state"&&req.method==="GET")return AJ(await roomEngineState(env,p));
 if(action==="bets"&&req.method==="POST"){let b={};try{b=await req.json()}catch{return AJ({code:"malformed_request"},400)}const command=String(req.headers.get("Idempotency-Key")||crypto.randomUUID()),bets=m[3]?b.bets:[{slot:b.slot,amount:b.amount}];if(!Array.isArray(bets))return AJ({code:"malformed_request"},400);const payload={command_id:command,round_id:String(b.round_id||""),bets:bets.map(x=>({slot:Number(x.slot),amount:Number(x.amount)}))},fake=new Request(new URL("/api/room-round/bets",req.url),{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify(payload)}),placed=await roomRoundAPI(fake,env,"/api/room-round/bets"),data=await placed.json();if(!placed.ok){const code=data.code===1030?"round_locked":data.code===1031?"stake_limit":String(data.error||"").toLowerCase().includes("insufficient")?"insufficient_funds":"malformed_request";return AJ({code,detail:data.error||"Bet rejected"},placed.status)}const state=await roomEngineState(env,p);return AJ({...data,roundId:String(data.roundId||b.round_id||""),balance:state.balance,myBets:state.myBets,bet:bets.reduce((a,x)=>a+Number(x.amount||0),0)})}
 if(action==="history"&&req.method==="GET"){const fake=new Request(new URL("/api/room-round/history",req.url),{method:"GET",headers:{Authorization:"Bearer "+token}});return await roomRoundAPI(fake,env,"/api/room-round/history")}
 if(action==="records"&&req.method==="GET"){const fake=new Request(new URL("/api/room-round/records",req.url),{method:"GET",headers:{Authorization:"Bearer "+token}});return await roomRoundAPI(fake,env,"/api/room-round/records")}
 if(action==="stream-tickets"&&req.method==="POST"){const ticket=T(),exp=Date.now()+60000;await env.DB.prepare("INSERT INTO room_game_stream_tickets(ticket_hash,player_id,game_id,expires_at) VALUES(?,?,?,?)").bind(await H(ticket),p.uid,engine,exp).run();return AJ({ticket,expires_at:new Date(exp).toISOString()})}
 if(action==="settings"&&req.method==="GET"){const x=await env.DB.prepare("SELECT settings_json FROM room_game_settings WHERE player_id=? AND game_id=?").bind(p.uid,engine).first();let settings={musicVolume:0.7,sfxVolume:0.7,muted:false,vibration:true,lowFx:false};try{if(x?.settings_json)settings={...settings,...JSON.parse(x.settings_json)}}catch{}return AJ({settings})}
 if(action==="settings"&&req.method==="PUT"){let b={};try{b=await req.json()}catch{return AJ({code:"malformed_request"},400)}const settings={musicVolume:Math.max(0,Math.min(1,Number(b.musicVolume??0.7))),sfxVolume:Math.max(0,Math.min(1,Number(b.sfxVolume??0.7))),muted:!!b.muted,vibration:b.vibration!==false,lowFx:!!b.lowFx,lang:b.lang?String(b.lang).slice(0,12):undefined};await env.DB.prepare("INSERT INTO room_game_settings(player_id,game_id,settings_json,updated_at) VALUES(?,?,?,CURRENT_TIMESTAMP) ON CONFLICT(player_id,game_id) DO UPDATE SET settings_json=excluded.settings_json,updated_at=CURRENT_TIMESTAMP").bind(p.uid,engine,JSON.stringify(settings)).run();return AJ({settings})}
 if(action==="leaderboard/daily"&&req.method==="GET")return AJ({rows:[]});
 return AJ({code:"not_found"},404)
}

async function star77V1(req,env,url){
 const path=url.pathname;
 if(path==="/v1/sessions"&&req.method==="POST"){let b={};try{b=await req.json()}catch{}const gid=String(b.game_id||"");const allowed=/^(star-(royal|orbit|monkey|football|racing|forest)-[123])$/.test(gid)||["star-food","star-fruit","star-lion","lantern","star-77","star-tp","star-tpjp"].includes(gid);if(allowed){const code=String(b.launch_code||"");const row=await env.DB.prepare("SELECT s.player_id,p.display_name,w.balance FROM game_sessions s JOIN players p ON p.id=s.player_id JOIN wallets w ON w.player_id=s.player_id WHERE s.launch_code_hash=? AND s.game_slug=? AND s.status='active' AND s.expires_at>CURRENT_TIMESTAMP").bind(await H(code),gid).first();if(!row)return AJ({code:"invalid_launch_code"},401);return AJ({session_token:code,player:{id:row.player_id,name:row.display_name},balance:Number(row.balance),currency:"VCOIN"})}}
 if(path==="/v1/dev/launch-codes"&&req.method==="POST"){
  let b={};try{b=await req.json()}catch{}
  const ref=req.headers.get("Referer")||"";
  if(!(b.game_id==="super77"||b.game_id==="star-77"||ref.includes("/games/star-77/")))return null;
  const uid=crypto.randomUUID(),sid=crypto.randomUUID(),code=T(),expires=new Date(Date.now()+86400000).toISOString().slice(0,19).replace("T"," "),name=String(b.nickname||"Star 77 Demo").replace(/[<>]/g,"").trim().slice(0,24)||"Star 77 Demo";
  await env.DB.batch([
   env.DB.prepare("INSERT INTO players(id,display_name) VALUES(?,?)").bind(uid,name),
   env.DB.prepare("INSERT INTO wallets(player_id,currency,balance) VALUES(?,'VCOIN',1000000)").bind(uid),
   env.DB.prepare("INSERT INTO game_sessions(id,player_id,game_slug,launch_code_hash,status,expires_at) VALUES(?,?, 'star-77',?,'active',?)").bind(sid,uid,await H(code),expires),
   env.DB.prepare("INSERT INTO wallet_ledger(id,player_id,request_id,entry_type,amount,balance_after,reference_type,reference_id,note) VALUES(?,?,?,'credit',1000000,1000000,'demo',?,'Star 77 virtual demo coins')").bind(crypto.randomUUID(),uid,"star77-demo:"+sid,sid)
  ]);
  return AJ({launch_code:code,expires_at:expires},201);
 }
 if(path==="/v1/sessions"&&req.method==="POST"){
  let b={};try{b=await req.json()}catch{}
  if(!b.launch_code||!(b.game_id==="sg"||b.game_id==="super77"||b.game_id==="star-77"))return AJ({code:"invalid_launch_code",detail:"Invalid launch code or game id"},401);
  const row=await env.DB.prepare("SELECT s.player_id,p.display_name,w.balance FROM game_sessions s JOIN players p ON p.id=s.player_id JOIN wallets w ON w.player_id=p.id WHERE s.launch_code_hash=? AND s.game_slug='star-77' AND s.status='active' AND s.expires_at>CURRENT_TIMESTAMP").bind(await H(String(b.launch_code))).first();
  if(!row)return null;
  return AJ({session_token:String(b.launch_code),player:{id:row.player_id,name:row.display_name},balance:Number(row.balance),currency:"VCOIN"});
 }
 if(path==="/v1/stream-tickets"&&req.method==="POST"){
  const p=await roomRoundPlayer(req,env);if(!p||p.game_slug!=="star-77")return AJ({code:"invalid_session"},401);
  const ticket=T(),expires=new Date(Date.now()+60000).toISOString().slice(0,19).replace("T"," ");
  await env.DB.prepare("INSERT INTO star77_stream_tickets(ticket_hash,player_id,expires_at) VALUES(?,?,?)").bind(await H(ticket),p.uid,expires).run();
  return AJ({ticket,expires_at:expires});
 }
 if(path==="/v1/games/super77/state"&&req.method==="GET"){
  const p=await roomRoundPlayer(req,env);if(!p||p.game_slug!=="star-77")return AJ({code:"invalid_session"},401);
  return AJ(await star77State(env,p));
 }
 if(path==="/v1/games/super77/bets"||path==="/v1/games/super77/bets/batch"){
  if(req.method!=="POST")return AJ({code:"not_found"},404);
  const p=await roomRoundPlayer(req,env);if(!p||p.game_slug!=="star-77")return AJ({code:"invalid_session"},401);
  let b={};try{b=await req.json()}catch{return AJ({code:"malformed_request"},400)}
  const rid=String(b.round_id||""),key=String(req.headers.get("Idempotency-Key")||"");
  if(!/^[0-9]+$/.test(rid)||key.length<8||key.length>200)return AJ({code:"malformed_request"},400);
  const old=await env.DB.prepare("SELECT round_no,stake FROM star_room_demo_commands WHERE player_id=? AND game_id='star-77' AND command_id=?").bind(p.uid,key).first();
  if(old){
   const st=await star77State(env,p,Number(old.round_no));
   return AJ({roundId:String(old.round_no),balance:st.balance,myBets:st.myBets,placed:[{roundId:String(old.round_no)}],failed:[]});
  }
  const r=await roomRoundResult(env,"star-77");
  if(r.phase!=="bet"||String(r.n)!==rid)return AJ({code:"round_locked",detail:"Betting is closed"},409);
  let bets=path.endsWith("/batch")?b.bets:[{slot:b.slot,amount:b.amount}];
  if(!Array.isArray(bets)||!bets.length||bets.length>3)return AJ({code:"malformed_request"},400);
  bets=bets.map(x=>({slot:Number(x.slot),amount:Number(x.amount)}));
  if(!bets.every(x=>Number.isInteger(x.slot)&&x.slot>=0&&x.slot<3&&Number.isSafeInteger(x.amount)&&x.amount>0&&x.amount<=200000))return AJ({code:"stake_limit"},422);
  const stake=bets.reduce((n,x)=>n+x.amount,0);
  if(stake>400000)return AJ({code:"stake_limit"},422);
  await env.DB.batch([
   env.DB.prepare("UPDATE wallets SET balance=balance-?,updated_at=CURRENT_TIMESTAMP WHERE player_id=? AND balance>=?").bind(stake,p.uid,stake),
   env.DB.prepare("INSERT INTO star_room_demo_commands(player_id,game_id,command_id,round_no,stake,bets_json) SELECT ?,'star-77',?,?,?,? WHERE changes()=1").bind(p.uid,key,r.n,stake,JSON.stringify(bets)),
   ...bets.map(x=>env.DB.prepare("INSERT INTO star_room_demo_wagers(id,game_id,player_id,round_no,command_id,slot_index,amount) SELECT ?,'star-77',?,?,?,?,? WHERE EXISTS(SELECT 1 FROM star_room_demo_commands WHERE player_id=? AND game_id='star-77' AND command_id=?)").bind(crypto.randomUUID(),p.uid,r.n,key,x.slot,x.amount,p.uid,key)),
   env.DB.prepare("INSERT OR IGNORE INTO wallet_ledger(id,player_id,request_id,entry_type,amount,balance_after,reference_type,reference_id,note) SELECT ?,?,?, 'debit',?,balance,'bet',?,'Star 77 virtual demo bet' FROM wallets WHERE player_id=? AND changes()=1").bind(crypto.randomUUID(),p.uid,"star77-bet:"+key,stake,rid,p.uid)
  ]);
  const saved=await env.DB.prepare("SELECT stake FROM star_room_demo_commands WHERE player_id=? AND game_id='star-77' AND command_id=?").bind(p.uid,key).first();
  if(!saved)return AJ({code:"insufficient_funds",detail:"Insufficient virtual coins"},422);
  const st=await star77State(env,p,r.n);
  return AJ({roundId:rid,balance:st.balance,myBets:st.myBets,placed:bets.map(x=>({slot:x.slot,amount:x.amount})),failed:[]});
 }
 if(path==="/v1/games/super77/history"&&req.method==="GET"){
  const p=await roomRoundPlayer(req,env);if(!p||p.game_slug!=="star-77")return AJ({code:"invalid_session"},401);
  const limit=Math.max(1,Math.min(50,Number(url.searchParams.get("limit")||30))),cur=Math.floor(Date.now()/32000),start=Math.max(0,cur-limit+1),results=[];
  for(let n=start;n<=cur;n++){const r=await roomRoundResult(env,"star-77",n*32000+20000);results.push({roundId:String(n),main:r.main,lit:[r.main],extra:{slot:-1}})}
  return AJ({results:results.reverse()});
 }
 if(path==="/v1/games/super77/records"&&req.method==="GET"){
  const p=await roomRoundPlayer(req,env);if(!p||p.game_slug!=="star-77")return AJ({code:"invalid_session"},401);
  const q=await env.DB.prepare("SELECT CAST(round_no AS TEXT) roundId,stake,payout,0 jackpot,net FROM star_room_demo_settlements WHERE game_id='star-77' AND player_id=? ORDER BY round_no DESC LIMIT 50").bind(p.uid).all();
  return AJ({records:q.results||[]});
 }
 if(path==="/v1/games/super77/rounds/"&&req.method==="GET")return AJ({code:"not_found"},404);
 const rm=path.match(/^\/v1\/games\/super77\/rounds\/(\d+)$/);
 if(rm&&req.method==="GET"){
  const p=await roomRoundPlayer(req,env);if(!p||p.game_slug!=="star-77")return AJ({code:"invalid_session"},401);
  const n=Number(rm[1]),r=await roomRoundResult(env,"star-77",n*32000+30000),st=await roomSettle(env,p,r),bal=await env.DB.prepare("SELECT balance FROM wallets WHERE player_id=?").bind(p.uid).first();
  const q=await env.DB.prepare("SELECT COALESCE(SUM(amount),0) stake FROM star_room_demo_wagers WHERE game_id='star-77' AND player_id=? AND round_no=?").bind(p.uid,n).first();
  return AJ({settled:true,roundId:String(n),endsAt:n*32000+32000,result:{main:r.main,lit:[r.main],extra:{slot:-1}},me:{stake:Number(q.stake),payout:Number(st?.payout||0),net:Number(st?.net||-Number(q.stake)),balance:Number(bal?.balance||0),jackpot:0}});
 }
 if(path==="/v1/games/super77/leaderboard/daily"&&req.method==="GET"){
  const p=await roomRoundPlayer(req,env);if(!p||p.game_slug!=="star-77")return AJ({code:"invalid_session"},401);
  return AJ({board:[],me:{rank:0,payout:0}});
 }
 if(path==="/v1/games/super77/settings"&&req.method==="GET"){
  const p=await roomRoundPlayer(req,env);if(!p||p.game_slug!=="star-77")return AJ({code:"invalid_session"},401);
  return AJ({settings:{muted:false,vibration:true,lowFx:false,musicVolume:70,sfxVolume:70,lang:"en"}});
 }
 if(path==="/v1/games/super77/settings"&&req.method==="PUT"){
  const p=await roomRoundPlayer(req,env);if(!p||p.game_slug!=="star-77")return AJ({code:"invalid_session"},401);
  return AJ({ok:true});
 }
 if(path==="/v1/games/super77/bootstrap"&&req.method==="POST"){
  let b={};try{b=await req.json()}catch{return AJ({code:"malformed_request"},400)}
  const launch=String(b.launch_code||"");
  if(!launch||!(b.game_id==="super77"||b.game_id==="star-77"||b.game_id==="sg"))return AJ({code:"invalid_launch_code",detail:"Invalid launch code or game id"},401);
  const p=await env.DB.prepare("SELECT s.id sid,s.player_id uid,p.display_name name,w.balance,s.game_slug FROM game_sessions s JOIN players p ON p.id=s.player_id JOIN wallets w ON w.player_id=p.id WHERE s.launch_code_hash=? AND s.game_slug='star-77' AND s.status='active' AND s.expires_at>CURRENT_TIMESTAMP").bind(await H(launch)).first();
  if(!p)return AJ({code:"invalid_launch_code",detail:"Invalid or expired launch code"},401);
  const state=await star77State(env,p);
  const ticket=T(),expires=new Date(Date.now()+60000).toISOString();
  await env.DB.prepare("INSERT INTO star77_stream_tickets(ticket_hash,player_id,expires_at) VALUES(?,?,?)").bind(await H(ticket),p.uid,expires.slice(0,19).replace("T"," ")).run();
  const session={session_token:launch,player:{id:p.uid,name:p.name},balance:Number(p.balance),currency:"VCOIN"};
  return AJ({session,state,stream_ticket:{ticket,expires_at:expires}});
 }
 if(path==="/v1/games/super77/stream"&&req.method==="GET"){
  const token=url.searchParams.get("ticket")||"",tk=await env.DB.prepare("SELECT player_id FROM star77_stream_tickets WHERE ticket_hash=? AND used=0 AND expires_at>CURRENT_TIMESTAMP").bind(await H(token)).first();
  if(!tk)return AJ({code:"invalid_session"},401);
  await env.DB.prepare("UPDATE star77_stream_tickets SET used=1 WHERE ticket_hash=? AND used=0").bind(await H(token)).run();
  const p=await env.DB.prepare("SELECT s.id sid,s.player_id uid,p.display_name name,w.balance,s.game_slug FROM game_sessions s JOIN players p ON p.id=s.player_id JOIN wallets w ON w.player_id=p.id WHERE s.player_id=? AND s.game_slug='star-77' AND s.status='active' AND s.expires_at>CURRENT_TIMESTAMP LIMIT 1").bind(tk.player_id).first();
  if(!p)return AJ({code:"invalid_session"},401);
  let lastRound=-1,lastPhase="",lastPing=Date.now(),closed=false;
  const enc=new TextEncoder();
  const stream=new ReadableStream({start(controller){
   const send=(event,data)=>{try{controller.enqueue(enc.encode("event: "+event+"\ndata: "+JSON.stringify(data)+"\n\n"))}catch(e){closed=true}};
   const timer=setInterval(async()=>{
    if(closed){clearInterval(timer);return}
    try{
     const st=await star77State(env,p),r=st.round,roundId=Number(r.id);
     if(roundId!==lastRound){lastRound=roundId;lastPhase="";send("phase",{roundId,phase:r.phase,endsAt:r.endsAt});}
     if(r.phase!==lastPhase){
      lastPhase=r.phase;send("phase",{roundId,phase:r.phase,endsAt:r.endsAt});
      if(r.phase==="reveal"&&st.result)send("result",{roundId,...st.result,endsAt:r.endsAt,timing:r.timing});
      if(r.phase==="settle"){
       const me=st.mySettlement||{stake:st.myBets.reduce((a,x)=>a+x,0),payout:0,net:0,balance:st.balance,jackpot:0};
       send("settle",{roundId,endsAt:r.endsAt,result:st.result||{main:0,lit:[0],extra:{slot:-1}},me:{stake:me.stake,payout:me.payout,net:me.net,balance:me.balance,jackpot:0}});
      }
     }
     send("tick",{roundId,phase:r.phase,endsAt:r.endsAt,slotTotals:st.slotTotals,slotCaps:st.slotCaps,online:1,jackpot:0});
     if(Date.now()-lastPing>10000){send("ping",{});lastPing=Date.now()}
    }catch(e){}
   },1000);
   req.signal.addEventListener("abort",()=>{closed=true;clearInterval(timer);try{controller.close()}catch(e){}});
  }});
  return new Response(stream,{headers:{...AC,"Content-Type":"text/event-stream","Cache-Control":"no-cache, no-transform","Connection":"keep-alive"}});
 }
 return AJ({code:"not_found",detail:"Star 77 endpoint not found"},404);
}

export default {
 async fetch(request, env) {
  const url = new URL(request.url);
  const path = decodeURIComponent(url.pathname || "/");
  const cors = {"Access-Control-Allow-Origin":"*","Cross-Origin-Resource-Policy":"cross-origin","X-Content-Type-Options":"nosniff"};
  if(path==="/internal/v1/hosted-games/reconciliation/reviews")return await handleWalletReconciliationReview({request,env});
  if(path==="/api/sharika/session/redeem")return await redeemSharikaAppSession({request,env});
  if(path==="/api/sharika/session/status")return await handleSharikaAppSessionStatus({request,env});
  if(path==="/api/sharika/session/revoke")return await handleSharikaAppSessionRevoke({request,env});
  if(isRecoveredGameEngineApi(path)){
   if(!isTrustedGameEngineRequest(request,env))
    return AJ({code:"sharika_game_origin_not_allowed"},403);
   if(!(request.headers.get("cookie")||"").includes("__Host-sharika_game_session="))
    return AJ({code:"sharika_app_session_required"},401);
   const appSession=await resolveSharikaAppSession({request,env});
   if(!appSession.ok)return AJ({code:appSession.error},appSession.status);
   // Star 77 retains its original API contract while using the same durable Sharika Coin room-round ledger.
   if(appSession.session.gameSlug==="star-77"&&(path==="/v1/sessions"||path.startsWith("/v1/games/super77/")))
    return await handleSharikaStar77({request,env,session:appSession.session});
   // Room-round APIs use Sharika wallet intents and isolated game state; never fall through to demo VCOIN.
   if(path==="/api/room-round"||path.startsWith("/api/room-round/")||
      path==="/api/new-games"||path.startsWith("/api/new-games/"))
    return await handleSharikaRoomRound({request,env,session:appSession.session});
   // Slot spins and payouts use durable intents and Sharika Coins; never reach demo VCOIN handlers.
   if(path.startsWith("/v1/games/slot777/")||path.startsWith("/v1/games/slot777pro/")||
      (["star-777","star-777-pro"].includes(appSession.session.gameSlug)&&
       ["/v1/sessions","/v1/dev/launch-codes"].includes(path)))
    return await handleSharikaSlot({request,env,session:appSession.session});
   // Star Rocket uses isolated state and durable Sharika Coin intents; legacy VCOIN endpoints are unreachable.
   if(path.startsWith("/v1/games/crash/")||
      (appSession.session.gameSlug==="star-rocket"&&["/v1/stream-tickets","/v1/sessions","/v1/dev/launch-codes"].includes(path)))
    return await handleSharikaRocket({request,env,session:appSession.session});
   // Board-match uses isolated Sharika match state and never the demo VCOIN tables.
   // Ludo, Domino and Jackaroo gameplay commands are now session-bound and free-play.
   if(path==="/api/matches"||path.startsWith("/api/matches/")){
    if(/^\/api\/matches\/[A-Za-z0-9-]+(?:\/(?:start|commands))?$/.test(path))
     return await handleSharikaBoardMatchGameplay({request,env,session:appSession.session});
    return await handleSharikaBoardMatchLobby({request,env,session:appSession.session});
   }
   // Other recovered engine families remain fail-closed until their adapters are ready.
   return AJ({code:"sharika_game_engine_adapter_not_ready"},503);
  }
  if (request.method === "OPTIONS") return new Response(null,{headers:{...cors,"Access-Control-Allow-Methods":"GET,HEAD,POST,PUT,DELETE,OPTIONS","Access-Control-Allow-Headers":"Content-Type,Authorization,Idempotency-Key,X-Crash-Lifecycle","Access-Control-Max-Age":"600"}});







  if(path==="/v1/perf/load"&&request.method==="POST")return AJ({ok:true});
  if (path.startsWith("/v1/")) { const rg=await roomGamesV1(request.clone(),env,url); if(rg)return rg; const cr=await crashGameV1(request.clone(),env,url); if(cr)return cr; const sg=await slotGameV1(request.clone(),env,url); if(sg)return sg; const sw=await star77V1(request.clone(),env,url); if(sw)return sw; return AJ({code:"not_found"},404); }
  if (path.startsWith("/api/matches")) { const bp=await BP(request,env); if(!bp)return AJ({error:"Invalid or expired board demo ticket"},401); return await boardAPI(request,env,url,bp); }
  if (path.startsWith("/api/")) return await API(request,env,url);
  if (request.method !== "GET" && request.method !== "HEAD") return new Response("Method not allowed",{status:405,headers:cors});
  if (path === "/health") return Response.json({ok:true,worker:"star-games-recovered-site",storage:"cloudflare-r2",catalog:"43 titles",recoveredGamePages:42,backendGameIds:38},{headers:cors});
  if (path === "/catalog.json") {
   const obj = await env.ASSETS.get("recovered/site/catalog.json");
   if (!obj) return new Response("Catalog missing",{status:404,headers:cors});
   return new Response(request.method==="HEAD"?null:obj.body,{headers:{...cors,"Content-Type":"application/json; charset=utf-8","Cache-Control":"public, max-age=300"}});
  }
  if (path === "/" || path === "/index.html") {
   const obj = await env.ASSETS.get("recovered/site/catalog.json");
   if (!obj) return new Response("Catalog missing",{status:404,headers:cors});
   const data = await obj.json();
   const cards = (data.game_titles||[]).map(g => {
    const isSkyAura = g.provider === "SkyAura Games";
    const isOrbixa = g.provider === "Orbixa Technology";
    const playable = !!g.demo_url || isSkyAura;
    const localThumb = "/games/"+encodeURIComponent(g.slug)+"/icon-128.webp";
    const thumb = (isSkyAura || isOrbixa) && typeof g.thumbnail === "string" && g.thumbnail.startsWith("https://") ? g.thumbnail : localThumb;
    const href = isOrbixa ? (g.demo_url || g.info_url || "#") : (isSkyAura?('/playable-demo.html?game='+encodeURIComponent(g.slug)):(playable?('/games/'+encodeURIComponent(g.slug)+'/index.html?roomId=demo-friends&tableId=main&lang=en'):'#'));
    const enabled = playable || (isOrbixa && !!(g.demo_url || g.info_url));
    const external = isOrbixa ? ' target="_blank" rel="noopener noreferrer"' : '';
    const status = isOrbixa ? (g.demo_url ? 'Public demo · virtual points' : 'Game info · private demo needed') : (isSkyAura?'Playable original demo':(playable?'Demo available':'Demo not recovered'));
    const action = isOrbixa ? (g.demo_url?'PLAY DEMO ↗':'VIEW GAME ↗') : (isSkyAura?'PLAY DEMO ↗':(playable?'PLAY ↗':'SOON'));
    return '<a class="card '+(enabled?'':'disabled')+'" href="'+href+'"'+external+' '+(enabled?'':'aria-disabled="true" onclick="return false"')+'><div class="art"><img loading="lazy" src="'+thumb+'" onerror="this.onerror=null;this.src=\'/games/'+encodeURIComponent(g.slug)+'/assets/art/title.webp\';"></div><div class="meta"><div><h2>'+String(g.title).replace(/[<>&"]/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;'}[c]))+'</h2><p>'+status+'</p></div><span class="play">'+action+'</span></div></a>';
   }).join("");
   const html = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#09130f"><title>SHARIKA GAME CENTER</title><style>*{box-sizing:border-box}body{margin:0;background:radial-gradient(ellipse at 50% -20%,#204b3b 0,#101d18 42%,#080d0b 100%);color:#f3f5ef;font-family:Inter,system-ui,-apple-system,Segoe UI,sans-serif;min-height:100vh}.wrap{max-width:1240px;margin:auto;padding:32px 24px 72px}.top{display:flex;align-items:center;justify-content:space-between;gap:16px;border-bottom:1px solid #ffffff1a;padding-bottom:22px}.brand{font-size:14px;font-weight:900;letter-spacing:.2em;color:#f2d58a;display:flex;align-items:center;gap:10px}.brand:before{content:"S";display:grid;place-items:center;width:42px;height:42px;border-radius:13px 13px 17px 17px;background:linear-gradient(135deg,#fff0a8,#d7a83d 55%,#4c91e8);color:#102033;font-size:25px;font-weight:1000;font-style:italic;box-shadow:0 4px 16px #0008,inset 0 1px #fff9}.brand:after{content:"GAME CENTER";font-size:9px;letter-spacing:.28em;color:#8bb8ed;align-self:flex-end;margin:0 0 4px -8px}.pill{border:1px solid #ffffff25;border-radius:30px;padding:8px 14px;color:#cbd5ce;font-size:12px}.hero{padding:58px 0 34px}.eyebrow{color:#d9bd74;font-size:11px;font-weight:800;letter-spacing:.24em}.hero h1{font-size:clamp(34px,6vw,64px);line-height:1.02;letter-spacing:-.045em;margin:12px 0}.hero p{color:#aab8af;margin:0;max-width:560px}.tools{display:flex;gap:12px;margin:30px 0 24px}.tools input{width:min(100%,420px);background:#ffffff0c;border:1px solid #ffffff24;border-radius:12px;padding:14px 16px;color:#fff;font-size:14px;outline:none}.tools input:focus{border-color:#d9bd74}.count{align-self:center;color:#8f9e94;font-size:12px}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:16px}.card{display:block;text-decoration:none;color:inherit;border:1px solid #ffffff18;background:linear-gradient(150deg,#1c3027,#101a15);border-radius:17px;overflow:hidden;transition:transform .2s,border-color .2s}.card:hover{transform:translateY(-4px);border-color:#c9ad68}.card.disabled{opacity:.78;cursor:not-allowed}.card.disabled .play{color:#7dd3fc}.card.disabled .meta p{color:#9bdcf5}.art{height:150px;display:grid;place-items:center;background:radial-gradient(circle at 50% 60%,#3b664f,#13231a 68%);overflow:hidden}.art img{width:100%;height:100%;object-fit:contain;padding:12px}.meta{display:flex;align-items:center;justify-content:space-between;padding:14px;gap:8px}.meta h2{font-size:15px;margin:0 0 5px}.meta p{font-size:11px;color:#8fa096;margin:0}.play{font-size:10px;font-weight:800;letter-spacing:.08em;color:#e2c77e;white-space:nowrap}.disabled .play{color:#87948b}footer{border-top:1px solid #ffffff17;margin-top:42px;padding-top:18px;color:#74837a;font-size:11px;display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap}@media(max-width:560px){.wrap{padding:20px 14px 48px}.hero{padding:42px 0 24px}.grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.art{height:120px}.meta{padding:11px}.meta h2{font-size:13px}.play{font-size:9px}}</style></head><body><main class="wrap"><header class="top"><div class="brand">SHARIKA</div><div class="pill">GAME COLLECTION</div></header><section class="hero"><div class="eyebrow">THE ARCADE COLLECTION</div><h1>Choose your<br>next game.</h1><p>A recovered collection of classic board, arcade and casual game demos.</p></section><div class="tools"><input id="search" type="search" placeholder="Search games..." aria-label="Search games"><span class="count" id="count"></span></div><section class="grid" id="games">'+cards+'</section><footer><span>SHARIKA GAME CENTER</span><span>Recovered public demo assets</span></footer></main><script>const q=document.getElementById("search"),cards=[...document.querySelectorAll(".card")],count=document.getElementById("count");function filter(){let n=0;for(const c of cards){const ok=c.innerText.toLowerCase().includes(q.value.toLowerCase());c.hidden=!ok;if(ok)n++}count.textContent=n+" games"}q.addEventListener("input",filter);filter();</script></body></html>';
   return new Response(request.method==="HEAD"?null:html,{headers:{...cors,"Content-Type":"text/html; charset=utf-8","Cache-Control":"public, max-age=60"}});
  }
  const clean = path.replace(/\\/g,"/").replace(/\/{2,}/g,"/");
  if (clean.includes("..")) return new Response("Bad path",{status:400,headers:cors});
  const candidates = [
   "recovered/source/demo.sentosatower.com"+clean,
   "recovered/source/www.sentosatower.com"+clean,
   clean.replace(/^\//,""),
   clean.startsWith("/web/") ? "recovered/source/demo.sentosatower.com/"+clean.slice(5) : null,
   clean.startsWith("/games/") ? "games/"+clean.slice(7) : null
  ].filter(Boolean);
  let object = null, selected = null;
  for (const key of candidates) { object = await env.ASSETS.get(key); if (object) { selected=key; break; } }
  if (!object) return new Response("Recovered asset not found",{status:404,headers:{...cors,"Content-Type":"text/plain; charset=utf-8"}});
  const hasWalletCookie=/(?:^|;\\s*)__Host-sharika_game_session=[A-Za-z0-9_-]{43}(?:;|$)/.test(request.headers.get("cookie")||"");
  if (selected.endsWith("/games/shared/esm/chunk-SOJCJAM4.js")) {
   let js = await object.text();
   const before = 'var PUBLIC_DEMO_HOSTS = ["demo.sentosatower.com"];';
   const gameOrigin = new URL(env.GAME_ORIGIN || "https://games.sharika.app").origin;
   const after = 'var PUBLIC_DEMO_HOSTS = '+JSON.stringify(["demo.sentosatower.com",new URL(gameOrigin).host])+';';
   if (!js.includes(before)) return new Response("Public demo host patch target not found",{status:500,headers:cors});
   js = js.replace(before,after);
   if(hasWalletCookie)js=js.replace(/Demo\\s+coins/gi,"Sharika Coins").replace(/\\bVCOIN\\b/g,"COIN");
   return new Response(request.method==="HEAD"?null:js,{headers:{...cors,"Content-Type":"application/javascript; charset=utf-8","Cache-Control":"no-store","X-Recovered-Host-Patch":"enabled",...(hasWalletCookie?{"X-Sharika-Wallet-Mode":"sharika-coins"}:{})}});
  }
  const headers = new Headers(cors);
  object.writeHttpMetadata(headers);
  headers.set("Cache-Control","public, max-age=3600");
  headers.set("X-Recovered-Object",selected);
  if (selected.endsWith("/games/sw.js")) headers.set("Service-Worker-Allowed","/");
  if(hasWalletCookie&&/\\.(?:html|js)$/.test(clean)){
   // Presentation follows the authenticated server session. The actual
   // balance and all wager/payout mutations still come only from the wallet
   // adapter; this rewrite removes stale demo-currency labels from recovered UI.
   const source=await object.text();
   const branded=source.replace(/Demo\\s+coins/gi,"Sharika Coins")
     .replace(/Virtual\\s+coins/gi,"Sharika Coins")
     .replace(/\\bVCOIN\\b/g,"COIN");
   headers.set("Cache-Control","private, no-store");
   headers.set("X-Sharika-Wallet-Mode","sharika-coins");
   if(clean.startsWith("/games/")){
    headers.delete("X-Frame-Options");
    const parents="'self' https://sharika-private-center-staging.soverixnet.workers.dev https://sharika-private-center-production.soverixnet.workers.dev";
    let policy=headers.get("Content-Security-Policy")||"";
    if(/frame-ancestors\\s+[^;]*/i.test(policy))policy=policy.replace(/frame-ancestors\\s+[^;]*/i,"frame-ancestors "+parents);
    else policy+=(policy?"; ":"")+"frame-ancestors "+parents;
    headers.set("Content-Security-Policy",policy);
   }
   return new Response(request.method==="HEAD"?null:branded,{headers});
  }
  if(clean.startsWith("/games/")){
   // Recovered HTML is framed only by the authenticated Sharika shell.
   // Strip stale object metadata that could otherwise block the private frame.
   headers.delete("X-Frame-Options");
   const parents="'self' https://sharika-private-center-staging.soverixnet.workers.dev https://sharika-private-center-production.soverixnet.workers.dev";
   let policy=headers.get("Content-Security-Policy")||"";
   if(/frame-ancestors\s+[^;]*/i.test(policy))
    policy=policy.replace(/frame-ancestors\s+[^;]*/i,"frame-ancestors "+parents);
   else policy+=(policy?"; ":"")+"frame-ancestors "+parents;
   headers.set("Content-Security-Policy",policy);
  }
  return new Response(request.method==="HEAD"?null:object.body,{headers});
 },
 async scheduled(controller,env,ctx){
  if(!env.DB)throw new Error("hosted_game_reconciliation_db_unavailable");
  const work=scanStaleHostedGameWalletIntents(env.DB,{olderThanMinutes:5,limit:100});
  if(ctx?.waitUntil)ctx.waitUntil(work);else await work;
 }
};