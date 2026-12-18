(()=>{'use strict';
const $=id=>document.getElementById(id);
const chests=[...document.querySelectorAll('.chest')],chips=[...document.querySelectorAll('[data-stake]')];
let pick=0,stake=500,busy=false,pendingRound=null;
const money=n=>Number(n||0).toLocaleString('en-US');
function hint(v){$('hint').textContent=v}
function busyState(v){busy=v;$('open').disabled=v;chests.forEach(x=>x.disabled=v);chips.forEach(x=>x.disabled=v);$('round-status').textContent=v?'PROCESSING':'READY';}
async function api(path,method='GET',body,requestId){
 const headers={'Accept':'application/json'};
 if(body)headers['Content-Type']='application/json';
 if(requestId)headers['Idempotency-Key']=requestId;
 const response=await fetch(path,{method,headers,credentials:'include',cache:'no-store',body:body?JSON.stringify(body):undefined});
 const data=await response.json().catch(()=>({code:'invalid_server_response'}));
 if(!response.ok)throw new Error(data.code||data.error||'wallet_request_failed');
 return data;
}
function setBalance(v){if(Number.isSafeInteger(Number(v))) $('balance').textContent=money(v)}
function chooseChest(index){
 if(busy)return;pick=index;
 chests.forEach((b,i)=>{const selected=i===index;b.classList.toggle('selected',selected);b.setAttribute('aria-pressed',String(selected))});
}
function chooseStake(value){
 if(busy)return;stake=value;$('stake-value').textContent=money(value);
 chips.forEach(b=>b.classList.toggle('active',Number(b.dataset.stake)===value));
}
chests.forEach(b=>b.addEventListener('click',()=>chooseChest(Number(b.dataset.pick))));
chips.forEach(b=>b.addEventListener('click',()=>chooseStake(Number(b.dataset.stake))));
async function refresh(){
 const data=await api('/v1/games/starbox/state');
 setBalance(data.balance);
 if(data.pending&&data.pending.roundId){pendingRound=data.pending;hint('Recovering your previous chest result safely…');if(data.pending.status==='debit_pending'||data.pending.debitReceiptCoins===null){const resumed=await api('/v1/games/starbox/recover','POST',{round_id:data.pending.roundId});setBalance(resumed.balance);await settle(resumed.roundId,resumed.win,resumed.bet);}else{await settle(data.pending.roundId,data.pending.win,data.pending.bet);}}
}
async function settle(roundId,win,bet){
 const result=await api('/v1/games/starbox/stop','POST',{round_id:roundId});
 setBalance(result.balance);
 pendingRound=null;
 showResult(Number(result.win||0),Number(result.bet||bet||0),result.detail||{});
 return result;
}
function showResult(win,bet,detail){
 const won=win>0;
 $('result-kicker').textContent=won?'TREASURE FOUND':'CHEST OPENED';
 $('result-title').textContent=won?'A royal treasure!':'The chest was empty';
 $('result-amount').textContent=(won?'+':'')+money(win);
 $('result-detail').textContent=won?money(bet)+' stake · '+String(detail.multiplier||0)+'× prize':'Try another chest when ready.';
 $('result').hidden=false;
}
$('continue').addEventListener('click',()=>{$('result').hidden=true;hint('Choose another chest and stake to play again.')});
$('open').addEventListener('click',async()=>{
 if(busy)return;
 busyState(true);hint('Opening your chest securely…');
 try{
  const requestId='starbox-'+crypto.randomUUID();
  const spin=await api('/v1/games/starbox/spin','POST',{amount:stake,pick},requestId);
  pendingRound=spin;setBalance(spin.balance);
  hint('Treasure revealed. Confirming wallet settlement…');
  await settle(spin.roundId,spin.win,stake);
  hint('Wallet updated successfully.');
 }catch(error){
  try{await refresh()}catch(_){/* keep the original wallet error visible */}
  hint('Could not confirm the result: '+String(error.message||'Refresh before placing another bet.'));
 }finally{busyState(false)}
});
$('result').addEventListener('click',event=>{if(event.target===$('result'))$('result').hidden=true});
refresh().catch(error=>hint('Wallet connection unavailable: '+String(error.message||'Please reopen the game.')));
})();
