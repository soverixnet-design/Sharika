const TEMPLATE = `(function(){
"use strict";
var game="__GAME__",globalName="__GLOBAL__",parentOrigin="https://sharika-private-center-staging.soverixnet.workers.dev";
var listeners={},seq=0,pending={},online=false,started=false,balance=0,pendingSpinId=null,pendingSpinBet=null,user={id:"",name:"Player",avatar:""};
function emit(m){if(!m||!m.type)return;(listeners[m.type]||[]).forEach(function(fn){try{fn(m);}catch(e){console.error(e);}});}
function setOnline(v){if(online!==v){online=v;emit({type:"net",state:v?"online":"offline"});}}
function api(action,method,body){return new Promise(function(resolve,reject){
 var id=++seq,timer=setTimeout(function(){delete pending[id];reject(new Error("timeout"));},25000);
 pending[id]={resolve:function(v){clearTimeout(timer);resolve(v||{});},reject:function(e){clearTimeout(timer);reject(e);}};
 window.parent.postMessage({type:"sharika:original-request",game:game,id:id,action:action,method:method,body:body||null},parentOrigin);
 });}
function receive(m){if(typeof m==="string"){try{m=JSON.parse(m);}catch(e){return;}}
 if(!m||m.type!=="sharika:original-response"||!Number.isSafeInteger(m.id))return;
 var p=pending[m.id];if(!p)return;delete pending[m.id];
 if(m.ok===true)p.resolve(m.value);else p.reject(new Error(String(m.error||"server_unavailable")));
}
window.addEventListener("message",function(e){if(e.source===window.parent&&e.origin===parentOrigin)receive(e.data);});
function init(){if(started)return;started=true;api("state","GET").then(function(s){
 balance=Number(s.balance)||0;user=s.user||user;setOnline(true);
 emit({type:"init",mode:"server",user:user,balance:balance,roundId:0});
}).catch(function(e){setOnline(false);emit({type:"init",mode:"server",user:user,balance:balance});emit({type:"game_error",error:String(e.message||e)});});}
function request(type,data){data=data||{};
 if(type!=="spin_request")return Promise.resolve({ok:false,error:"unsupported_request",balance:balance});
 var bet=Number(data.bet);
 if(pendingSpinId&&pendingSpinBet!==bet)
  return Promise.resolve({ok:false,error:"previous_spin_status_unknown",balance:balance});
 if(!pendingSpinId){pendingSpinId="slot_"+Date.now().toString(36)+"_"+(++seq).toString(36);pendingSpinBet=bet;}
 var requestId=pendingSpinId;
 return api("spin","POST",{bet:bet,requestId:requestId}).then(function(v){
  balance=Number(v.balance)||0;setOnline(true);pendingSpinId=null;pendingSpinBet=null;
  return {ok:true,requestId:requestId,round:v.round,balance:balance,roundId:v.roundId};
 }).catch(function(e){var reason=String(e.message||e);setOnline(false);
  if(["balance","invalid_bet","game_adult_only","game_disabled","invalid_spin"].includes(reason)){
   pendingSpinId=null;pendingSpinBet=null;
  }
  return {ok:false,requestId:requestId,error:reason,balance:balance};
 });
}
window.Net={mode:function(){return "server";},on:function(t,fn){(listeners[t]=listeners[t]||[]).push(fn);},
 send:function(t,d){d=d||{};if(t==="ready")init();
 else if(t==="topup_request")window.parent.postMessage({type:"sharika:hosted-game-recharge",game:game,need:Number(d.need||0)},parentOrigin);
 else if(t==="close"||t==="exit")window.parent.postMessage({type:"sharika:original-exit",game:game},parentOrigin);},
 request:request,receive:receive,online:function(){return online;}};
window[globalName]={receive:receive,version:"1.0.0"};
})();`;
function bridge(game,globalName){return TEMPLATE.replaceAll("__GAME__",game).replaceAll("__GLOBAL__",globalName);}
const MAP={
 "/games/blackbeard/js/bridge.js":bridge("blackbeard","BlackBeard"),
 "/games/egyptianqueen/js/bridge.js":bridge("egyptianqueen","EgyptianQueen"),
 "/games/gateszagros/js/bridge.js":bridge("gateszagros","Zagros"),
 "/games/kawayasngar/js/bridge.js":bridge("kawayasngar","Kaway"),
 "/games/zeustreasures/js/bridge.js":bridge("zeustreasures","ZeusTreasures")
};
export function recoveredOriginalSlotBridgeForPath(path){return MAP[path]||null;}
