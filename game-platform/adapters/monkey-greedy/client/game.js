const GAME_CONFIG=window.GREEDY_CONFIG;
const TIMING=GAME_CONFIG.timing;
const foods=GAME_CONFIG.foods.map(({id,icon,basket,mult})=>[id,icon,basket,mult]);
const $=s=>document.querySelector(s),bets=[],recent=[];
window.GreedyUI={state:{phase:"opening",endsAt:0,countTotal:TIMING.betting}};
function fxPhase(p,endsAt=0){window.GreedyUI.state={phase:p,endsAt,countTotal:TIMING.betting};if(window.FX)FX.phase(p)}
let chip=1000,phase="opening",soundOn=true,musicOn=false,lastBets=[],timer=null,currentRoundId=null,currentBetVersion=0,currentDeadline=0,pendingRound=null,savingPromise=null,roundNumber=0,playerProfile=null;
const fmt=n=>Number(n||0).toLocaleString("en-US");
const cycleMs=(TIMING.draw+TIMING.result+TIMING.gap)*1000;
function notice(s){$("#notice").textContent=s}
async function refreshProfile(){
 const payload=await api("/api/new-games/monkey-greedy/profile",{});
 const p=payload.profile;
 if(!p||typeof p.display_name!=="string"||!Number.isSafeInteger(p.public_no)||!Number.isSafeInteger(p.coins)||p.coins<0)throw Error("invalid_player_profile");
 playerProfile=p;
 $("#player-name").textContent=p.display_name;
 $("#player-id").textContent="ID "+p.public_no;
 $("#player-coins").textContent=fmt(p.coins)+" COINS";
 $("#wallet-state").textContent="SHARIKA WALLET";
}
function sfx(name){if(soundOn&&window.SFX)SFX.play(name)}
async function api(path,body){
 const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),15000);
 try{
  const response=await fetch(path,{method:"POST",credentials:"same-origin",headers:{"content-type":"application/json","accept":"application/json"},body:JSON.stringify(body||{}),signal:controller.signal});
  const payload=await response.json().catch(()=>({error:"invalid_server_response"}));
  if(!response.ok||payload.ok!==true)throw Object.assign(new Error(payload.error||"hosted_game_request_failed"),{status:response.status,payload});
  return payload;
 }catch(error){
  if(error?.name==="AbortError")throw new Error("hosted_game_request_timeout");
  throw error;
 }finally{clearTimeout(timeout)}
}
function draw(){
 const root=$("#foods");root.innerHTML="";
 foods.forEach(([id,icon,basket,mult],i)=>{
  const angle=i*Math.PI/4-Math.PI/2,x=50+39*Math.cos(angle),y=50+39*Math.sin(angle),b=document.createElement("button");
  b.className="food basket";b.style.left=x+"%";b.style.top=y+"%";b.dataset.target=id;
  b.innerHTML='<img class="basket-art" src="assets/'+basket+'.webp" alt=""><img class="food-icon" src="assets/'+icon+'.webp" alt=""><b>'+id.toUpperCase()+'</b><strong>×'+mult+'</strong><em>0</em>';
  b.addEventListener("click",()=>place(id));root.append(b);
 });
 document.querySelectorAll(".groups button").forEach(b=>b.addEventListener("click",()=>place(b.dataset.target)));
}
function update(){
 $("#wallet-state").textContent=playerProfile?"SHARIKA WALLET":"WALLET UNAVAILABLE";
 const mine=bets.reduce((a,b)=>a+b.amount,0);
 $("#my-total").textContent=fmt(mine);$("#chip-count").textContent=String(bets.length);
 document.querySelectorAll(".food").forEach(el=>{
  const n=bets.filter(b=>b.target===el.dataset.target).reduce((a,b)=>a+b.amount,0);
  el.querySelector("em").textContent=fmt(n);el.querySelector("em").classList.toggle("show",n>0);el.classList.toggle("selected",n>0);
 });
 document.querySelectorAll(".groups button").forEach(el=>{
  const n=bets.filter(b=>b.target===el.dataset.target).reduce((a,b)=>a+b.amount,0);
  el.querySelector("em").textContent=fmt(n);el.querySelector("em").classList.toggle("show",n>0);
 });
}
function saveBets(candidate){
 if(!currentRoundId){notice("No authenticated server round is open.");return Promise.resolve(false)}
 if(savingPromise){notice("A bet update is still being saved.");return Promise.resolve(false)}
 const roundId=currentRoundId,version=currentBetVersion,copy=candidate.map(b=>({...b}));
 savingPromise=(async()=>{
  try{
   let payload;
   const send=()=>api("/api/new-games/monkey-greedy/bets",{round_id:roundId,bets:copy,version});
   try{payload=await send()}catch(first){if(["monkey_bet_window_closed","monkey_round_not_found"].includes(first.message))throw first;await new Promise(resolve=>setTimeout(resolve,250));payload=await send()}
   if(currentRoundId!==roundId)throw Error("round_changed");
   currentBetVersion=payload.version;bets.splice(0,bets.length,...payload.bets);update();notice("Bet accepted and saved by Sharika server.");return true;
  }catch(error){notice("Bet not accepted: "+error.message);return false}
  finally{savingPromise=null}
 })();
 return savingPromise;
}
async function place(target){
 if(phase!=="betting")return notice("Bets are locked for this round.");
 if(savingPromise)return notice("Wait for the current bet update.");
 if(!currentRoundId)return notice("Authenticated game session unavailable. Betting is locked.");
 const candidate=bets.concat([{target,amount:chip}]);
 if(candidate.length>50)return notice("Maximum 50 chips per round.");
 if(candidate.filter(b=>b.target===target).length>GAME_CONFIG.maxChipsPerBasket)return notice("Maximum "+GAME_CONFIG.maxChipsPerBasket+" chips allowed on this basket.");
 const candidateStake=candidate.reduce((sum,b)=>sum+b.amount,0);
 if(candidateStake>1000000)return notice("Round stake limit is 1,000,000 coins.");
 if(!playerProfile||candidateStake>playerProfile.coins)return notice("Insufficient Sharika wallet balance for this bet.");
 const saved=await saveBets(candidate);
 if(saved){sfx("chip");if(window.FX){const el=document.querySelector('[data-target="'+target+'"]'),rect=el.getBoundingClientRect();FX.bet(rect.left+rect.width/2,rect.top+rect.height/2,fmt(chip))}}
}
function scheduleNext(delay=cycleMs){setTimeout(()=>newRound(),delay)}
function showOutcome(out){
 $("#last-result").textContent=out.result+" "+out.symbol;$("#payout").textContent=fmt(out.payout);
 const banner=$("#result-banner");banner.hidden=false;banner.src=out.won?"assets/banner_win.webp":"assets/banner_lose.webp";
 const coins=$("#coin-burst");coins.hidden=!out.won;
 if(out.won){coins.classList.remove("coin-pop");void coins.offsetWidth;coins.classList.add("coin-pop");if(window.FX){const winner=document.querySelector('[data-target="'+out.result+'"]'),rect=winner?.getBoundingClientRect();if(rect){FX.winner(rect.left+rect.width/2,rect.top+rect.height/2);FX.confetti()}}}
 recent.unshift(out.symbol);recent.splice(8);$("#recent").innerHTML=recent.map(x=>"<span>"+x+"</span>").join("");
 lastBets=(out.bets||[]).map(b=>({...b}));$("#repeat").disabled=!lastBets.length;
 notice(out.won?"Winner! Sharika server confirmed the payout.":"Round settled by Sharika server.");sfx(out.won?"win":"lose");
}
async function settlePending(startedAt=Date.now()){
 if(!pendingRound)return;
 phase="drawing";$("#phase").textContent="SETTLEMENT PENDING";notice("Recovering the same server round. Do not place another bet.");
 const {roundId}=pendingRound;
 try{
  const send=()=>api("/api/new-games/round",{round_id:roundId});
  let payload;
  try{payload=await send()}catch(first){if(first.message==="monkey_round_not_locked"){await new Promise(resolve=>setTimeout(resolve,500));payload=await send()}else throw first}
  showOutcome(payload.result);
  await refreshProfile();
  pendingRound=null;$("#retry").hidden=true;const elapsed=Date.now()-startedAt;
  phase="gap";fxPhase("gap");$("#phase").textContent="NEXT ROUND";
  scheduleNext(Math.max(TIMING.gap*1000,cycleMs-elapsed));
 }catch(error){
  if(error.message==="monkey_round_no_bets"||error.message==="monkey_round_expired"){
   pendingRound=null;$("#retry").hidden=true;phase="gap";fxPhase("gap");$("#phase").textContent="NEXT ROUND";
   notice("Server closed the empty or expired round. No wallet settlement was made.");scheduleNext(TIMING.gap*1000);return;
  }
  phase="settlement-pending";$("#phase").textContent="SETTLEMENT PENDING";notice("Server settlement pending: "+error.message+". Retry the same round; do not submit new bets.");
  $("#retry").hidden=false;
 }
}
async function lock(){
 if(savingPromise)await savingPromise;
 if(!currentRoundId)return;
 phase="drawing";fxPhase("drawing");$("#phase").textContent="DRAWING · "+TIMING.draw+"s";$("#timer").textContent="LOCKED";$("#wheel").classList.add("spinning");sfx("wheel");
 const startedAt=Date.now(),roundId=currentRoundId;
 currentRoundId=null;
 if(!bets.length){bets.length=0;update();phase="gap";fxPhase("gap");$("#phase").textContent="NEXT ROUND";notice("No bets placed. No wallet transaction was made.");scheduleNext(TIMING.gap*1000);return}
 pendingRound={roundId};update();
 setTimeout(()=>{if(phase!=="settlement-pending"){$("#phase").textContent="RESULT · "+TIMING.result+"s";fxPhase("result")}},TIMING.draw*1000);
 await settlePending(startedAt);
}
async function newRound(){
 if(pendingRound){phase="settlement-pending";$("#phase").textContent="SETTLEMENT PENDING";$("#retry").hidden=false;notice("A previous server round still needs settlement. Retry it before opening another round.");return}
 bets.length=0;update();currentRoundId=null;currentBetVersion=0;phase="opening";$("#phase").textContent="CONNECTING TO SHARIKA";$("#wheel").classList.remove("spinning");
 try{
  const payload=await api("/api/new-games/monkey-greedy/open",{});
  roundNumber++;$("#round").textContent=String(roundNumber);
  if(payload.pending||payload.status==="locked"||payload.status==="settled"){
   pendingRound={roundId:payload.round_id};bets.splice(0,bets.length,...(payload.bets||[]));update();$("#retry").hidden=false;
   notice("Recovered an unfinished server round. Resuming its settlement.");await settlePending(Date.now()-cycleMs);return;
  }
  if(payload.status!=="open"||!payload.round_id||!Number.isFinite(Number(payload.betting_ends_at))||!Number.isFinite(Number(payload.server_now)))throw Error("invalid_server_round");
  currentRoundId=payload.round_id;currentBetVersion=Number(payload.version||0);bets.splice(0,bets.length,...(payload.bets||[]));update();
  const duration=Math.max(0,Number(payload.betting_ends_at)-Number(payload.server_now));
  phase="betting";$("#phase").textContent="BETTING OPEN";notice("Authenticated Sharika round open. Bets are saved by the server.");sfx("start");
  currentDeadline=Date.now()+duration;fxPhase("betting",currentDeadline);
  let lastLeft=-1;const tick=()=>{const left=Math.max(0,Math.ceil((currentDeadline-Date.now())/1000));if(left!==lastLeft){lastLeft=left;$("#timer").textContent=left+"s";if(left<=5&&left>0)sfx("tickHot");else if(left>0)sfx("tick")}if(left<=0){clearInterval(timer);lock()}};
  clearInterval(timer);tick();timer=setInterval(tick,200);
 }catch(error){
  currentRoundId=null;currentBetVersion=0;bets.length=0;update();phase="unavailable";$("#phase").textContent="GAME LOCKED";$("#timer").textContent="—";notice("Sharika game session unavailable ("+error.message+"). Betting is disabled; retry when the authenticated session is restored.");
  $("#retry").hidden=false;
 }
}
document.querySelectorAll(".chips button[data-value]").forEach(b=>b.addEventListener("click",()=>{chip=Number(b.dataset.value);document.querySelectorAll(".chips button[data-value]").forEach(x=>x.classList.toggle("selected",x===b));sfx("chip")}));
$("#clear").addEventListener("click",()=>{if(phase!=="betting"||savingPromise)return;saveBets([])});
$("#repeat").addEventListener("click",()=>{if(phase!=="betting"||savingPromise)return;const candidate=bets.concat(lastBets.map(b=>({...b})));const total=candidate.reduce((sum,b)=>sum+b.amount,0),counts={};candidate.forEach(b=>counts[b.target]=(counts[b.target]||0)+1);if(candidate.length>50||total>1000000||Object.values(counts).some(n=>n>GAME_CONFIG.maxChipsPerBasket))return notice("Previous bets exceed this round's limits.");if(!playerProfile||total>playerProfile.coins)return notice("Insufficient Sharika wallet balance for repeated bets.");saveBets(candidate)});
$("#retry").addEventListener("click",async()=>{if(pendingRound)settlePending(Date.now()-(TIMING.draw+TIMING.result)*1000);else{try{await refreshProfile();newRound()}catch(error){notice("Sharika wallet unavailable: "+error.message)}}});
$("#sound").addEventListener("click",()=>{soundOn=!soundOn;if(window.SFX){SFX.setMuted(!soundOn);SFX.unlock()}$("#sound span").textContent=soundOn?"SOUND ON":"SOUND OFF"});
$("#music").addEventListener("click",()=>{musicOn=!musicOn;if(window.SFX){SFX.unlock();SFX.setMusic(musicOn)}$("#music").textContent=musicOn?"♪ MUSIC ON":"♪ MUSIC OFF"});
$("#help").addEventListener("click",()=>$("#help-dialog").showModal());$("#close-help").addEventListener("click",()=>$("#help-dialog").close());
document.addEventListener("pointerdown",()=>{if(window.SFX)SFX.unlock()},{once:true});
if(window.SFX)SFX.load();
async function bootGame(){
 try{if(window.Preload)await Preload.run(progress=>{$("#loading-progress").style.width=Math.round(progress*100)+"%";$("#loading-label").textContent="Loading "+Math.round(progress*100)+"%"})}
 catch(error){notice("Some visual assets could not be preloaded: "+error.message)}
 $("#preloader").classList.add("done");setTimeout(()=>$("#preloader")?.remove(),550);
 draw();update();try{await refreshProfile();newRound()}catch(error){phase="unavailable";$("#phase").textContent="GAME LOCKED";notice("Sharika player wallet unavailable ("+error.message+"). Betting is disabled.");$("#retry").hidden=false}
}
bootGame();
