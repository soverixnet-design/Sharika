const ARAB_NATIONS_BRIDGE = "(function(){\n\"use strict\";\nvar listeners={},parentSeq=0,requestSeq=0,parentPending={},online=false,started=false;\nvar startedPolling=false,polling=false,pollTimer=null,lastRound=null,lastPhase=null;\nvar lastTotals=\"\",lastBalance=null,lastPlayers=null;\nvar parentOrigin=\"https://sharika-private-center-staging.soverixnet.workers.dev\";\nfunction emit(message){\n if(!message||!message.type)return;\n (listeners[message.type]||[]).forEach(function(fn){try{fn(message);}catch(e){console.error(e);}});\n}\nfunction setOnline(value){\n if(online!==value){online=value;emit({type:\"net\",state:value?\"online\":\"offline\"});}\n}\nfunction api(action,method,body,query){\n return new Promise(function(resolve,reject){\n  var id=++parentSeq,timer=setTimeout(function(){delete parentPending[id];reject(new Error(\"timeout\"));},18000);\n  parentPending[id]={resolve:function(v){clearTimeout(timer);resolve(v||{});},\n   reject:function(e){clearTimeout(timer);reject(e);}};\n  try{\n   window.parent.postMessage({type:\"sharika:original-request\",game:\"arabnations\",id:id,\n    action:action,method:method||\"GET\",body:body||null,query:query||null},parentOrigin);\n  }catch(e){clearTimeout(timer);delete parentPending[id];reject(e);}\n });\n}\nfunction receive(message){\n if(typeof message===\"string\"){try{message=JSON.parse(message);}catch(e){return;}}\n if(!message||message.type!==\"sharika:original-response\"||!Number.isSafeInteger(message.id))return;\n var pending=parentPending[message.id];if(!pending)return;\n delete parentPending[message.id];\n if(message.ok===true)pending.resolve(message.value);\n else pending.reject(new Error(String(message.error||\"server_unavailable\")));\n}\nwindow.addEventListener(\"message\",function(event){\n if(event.source===window.parent&&event.origin===parentOrigin)receive(event.data);\n});\nfunction phaseEvent(data){\n var roundId=Number(data.roundId),phase=data.phase||\"betting\";\n var remaining=Math.max(0,Number(data.remaining||0));\n if(!started){\n  started=true;\n  emit({type:\"init\",mode:\"server\",user:data.user||{name:\"Player\",avatar:\"\"},\n   balance:Number(data.balance||0),winToday:Number(data.winToday||0),config:data.config||null});\n }\n if(lastRound!==roundId){\n  lastRound=roundId;lastPhase=\"betting\";lastTotals=\"\";\n  emit({type:\"round\",roundId:roundId,phase:\"betting\",\n   remaining:phase===\"betting\"?remaining:0,totals:data.totals||{},mine:data.mine||{},\n   recent:data.recent||[],date:data.date});\n }\n if(phase===\"drawing\"&&lastPhase!==\"drawing\")\n  emit({type:\"draw\",roundId:roundId,result:data.current_result,remaining:remaining});\n if(phase===\"result\"&&lastPhase!==\"result\"){\n  if(lastPhase!==\"drawing\")\n   emit({type:\"draw\",roundId:roundId,result:data.current_result,remaining:0});\n  var top=(data.top3||[]).map(function(w){\n   return {name:w.name||\"Sharika Player\",avatar:w.avatar||\"\",win:Number(w.amount||0),\n    bet:Number(w.bet||0),me:w.public_id===data.user.public_id};\n  });\n  emit({type:\"result\",roundId:roundId,result:data.current_result,\n   myBet:Number(data.myBet||0),myWin:Number(data.myWin||0),\n   balance:Number(data.balance||0),winToday:Number(data.winToday||0),top3:top});\n }\n var totalsSignature=JSON.stringify(data.totals||{});\n if(phase===\"betting\"&&totalsSignature!==lastTotals){\n  var bets=Object.keys(data.totals||{}).map(function(target){\n   return {target:target,amount:Number(data.totals[target]||0)};\n  });\n  emit({type:\"totals\",roundId:roundId,totals:data.totals||{},bets:bets});\n  lastTotals=totalsSignature;\n }\n if(lastBalance!==Number(data.balance||0)){\n  lastBalance=Number(data.balance||0);emit({type:\"balance\",balance:lastBalance});\n }\n if(lastPlayers!==Number(data.players||0)){\n  lastPlayers=Number(data.players||0);emit({type:\"players\",count:lastPlayers});\n }\n lastPhase=phase;\n}\nfunction poll(){\n if(!startedPolling||polling)return;\n polling=true;\n var startedAt=Date.now();\n api(\"state\",\"GET\").then(function(data){setOnline(true);emit({type:\"ping\",ms:Math.max(1,Date.now()-startedAt)});phaseEvent(data);})\n .catch(function(){setOnline(false);})\n .finally(function(){\n  polling=false;clearTimeout(pollTimer);\n  if(startedPolling)pollTimer=setTimeout(poll,850);\n });\n}\nfunction request(type,data){\n data=data||{};\n var requestId=\"req_\"+Date.now().toString(36)+\"_\"+(++requestSeq).toString(36);\n if(type===\"bet_request\"){\n  return api(\"bet\",\"POST\",{roundId:Number(data.roundId),target:String(data.target||\"\"),\n   amount:Number(data.amount),requestId:requestId})\n   .then(function(value){return Object.assign({ok:true,requestId:requestId},value);})\n   .catch(function(error){return {ok:false,requestId:requestId,\n    error:String(error.message||error),balance:lastBalance};});\n }\n if(type===\"history_request\")\n  return api(\"history\",\"GET\").then(function(value){return Object.assign({ok:true},value);})\n   .catch(function(error){return {ok:false,error:String(error.message||error),list:[]};});\n if(type===\"rank_request\"){\n  var period=String(data.period||\"daily\");\n  period=period===\"week\"||period===\"weekly\"?\"weekly\":period===\"lastweek\"?\"lastweek\":\n   period===\"month\"||period===\"monthly\"?\"monthly\":\"daily\";\n  return api(\"rankings\",\"GET\",null,{period:period,metric:\"totalWin\"})\n   .then(function(value){return Object.assign({ok:true},value);})\n   .catch(function(error){return {ok:false,error:String(error.message||error),list:[]};});\n }\n if(type===\"stats_request\")\n  return api(\"stats\",\"GET\").then(function(value){return Object.assign({ok:true},value);})\n   .catch(function(error){return {ok:false,error:String(error.message||error),list:[]};});\n if(type===\"players_request\")\n  return api(\"players\",\"GET\").then(function(value){return Object.assign({ok:true},value);})\n   .catch(function(error){return {ok:false,error:String(error.message||error),list:[],count:0};});\n return Promise.resolve({ok:false,error:\"unsupported_request\"});\n}\nwindow.Net={\n mode:function(){return \"server\";},\n on:function(type,fn){(listeners[type]=listeners[type]||[]).push(fn);},\n send:function(type,data){\n  data=data||{};\n  if(type===\"ready\"&&!startedPolling){startedPolling=true;poll();}\n  else if(type===\"topup_request\")\n   window.parent.postMessage({type:\"sharika:hosted-game-recharge\",game:\"arabnations\",need:Number(data.need||0)},parentOrigin);\n  else if(type===\"close\"||type===\"exit\")\n   window.parent.postMessage({type:\"sharika:original-exit\",game:\"arabnations\"},parentOrigin);\n },\n request:request,receive:receive,online:function(){return online;}\n};\nwindow.ArabNations={receive:receive,version:\"1.1.0\"};\ndocument.addEventListener(\"visibilitychange\",function(){\n if(document.visibilityState!==\"hidden\"&&startedPolling)poll();\n});\n})();";

const B45_BRIDGE = `(function(){
"use strict";
var listeners={},seq=0,pending={},online=false,started=false,initialized=false,polling=false,timer=null,lastRound=null,lastPhase=null,lastBonusStage=null,lastTotals="",lastBalance=null,lastPlayers=null;
var parentOrigin="https://sharika-private-center-staging.soverixnet.workers.dev";
function emit(m){(listeners[m.type]||[]).forEach(function(fn){try{fn(m)}catch(e){console.error(e)}})}
function api(action,method,body,query){return new Promise(function(resolve,reject){
 var id=++seq,t=setTimeout(function(){delete pending[id];reject(Error("timeout"))},18000);
 pending[id]={resolve:function(v){clearTimeout(t);resolve(v||{})},reject:function(e){clearTimeout(t);reject(e)}};
 window.parent.postMessage({type:"sharika:original-request",game:"b45",id:id,action:action,method:method||"GET",body:body||null,query:query||null},parentOrigin);
})}
function receive(m){if(typeof m==="string"){try{m=JSON.parse(m)}catch(e){return}}
 if(!m||m.type!=="sharika:original-response"||!Number.isSafeInteger(m.id))return;
 var p=pending[m.id];if(!p)return;delete pending[m.id];
 if(m.ok===true)p.resolve(m.value);else p.reject(Error(String(m.error||"server_unavailable")));
}
window.addEventListener("message",function(e){if(e.source===window.parent&&e.origin===parentOrigin)receive(e.data)});
function setOnline(v){if(online!==v){online=v;emit({type:"net",state:v?"online":"offline"})}}
function phaseEvent(d){
 var id=Number(d.roundId),phase=d.phase||"betting",remaining=Math.max(0,Number(d.remaining||0));
 if(!initialized){initialized=true;emit({type:"init",mode:"server",user:d.user||{name:"Player",avatar:""},balance:Number(d.balance||0),winToday:Number(d.winToday||0),config:d.config||null})}
 if(lastRound!==id){lastRound=id;lastPhase="betting";lastBonusStage=null;lastTotals="";
  emit({type:"round",roundId:id,phase:"betting",remaining:phase==="betting"?remaining:0,totals:d.totals||{},mine:d.mine||{},recent:d.recent||[]});
 }
 if(phase==="drawing"&&lastPhase!=="drawing"&&lastPhase!=="bonus"&&lastPhase!=="result"){
  emit({type:"draw",roundId:id,segment:d.segment,spot:d.spot,top:d.top,remaining:remaining});lastPhase="drawing";
 }
 if(phase==="bonus"){
  if(lastPhase==="betting")emit({type:"draw",roundId:id,segment:d.segment,spot:d.spot,top:d.top,remaining:0});
  var stage=d.bonusStage||"play";
  if(lastPhase!=="bonus"||lastBonusStage!==stage){
   var bonus=d.bonus||{},kind=bonus.kind||"";
   var message={type:"bonus",roundId:id,kind:kind,stage:stage,remaining:stage==="pick"?Math.max(0,(d.round.pick_closes_ms-Date.now())/1000):remaining,top:d.top,mult:d.top&&d.top.spot===d.spot?d.top.mult:1,canPick:!!d.canPick,bonus:bonus};
   if(kind==="chest")message.count=36;
   if(kind==="aurora")message.segs=bonus.segs;
   if(d.choice!=null)message.choice=d.choice;
   emit(message);lastPhase="bonus";lastBonusStage=stage;
  }
 }
 if(phase==="result"&&lastPhase!=="result"){
  if(lastPhase==="betting"||lastPhase==="drawing")emit({type:"draw",roundId:id,segment:d.segment,spot:d.spot,top:d.top,remaining:0});
  if(d.bonus&&["chest","aurora"].includes(d.bonus.kind)&&lastBonusStage!=="play"){
   emit({type:"bonus",roundId:id,kind:d.bonus.kind,stage:"play",remaining:0,top:d.top,mult:d.top&&d.top.spot===d.spot?d.top.mult:1,canPick:false,bonus:d.bonus,choice:d.choice});
  }
  emit({type:"result",roundId:id,result:d.result,myBet:Number(d.myBet||0),myWin:Number(d.myWin||0),balance:Number(d.balance||0),winToday:Number(d.winToday||0),top3:(d.top3||[]).map(function(w){return{name:w.name||'Sharika Player',avatar:w.avatar||'',win:Number(w.amount||0),bet:Number(w.bet||0),me:w.public_id===d.user.public_id}})});
  lastPhase="result";
 }
 var sig=JSON.stringify(d.totals||{});
 if(phase==="betting"&&sig!==lastTotals){emit({type:"totals",roundId:id,totals:d.totals||{}});lastTotals=sig}
 if(lastBalance!==Number(d.balance||0)){lastBalance=Number(d.balance||0);emit({type:"balance",balance:lastBalance})}
 if(lastPlayers!==Number(d.players||0)){lastPlayers=Number(d.players||0);emit({type:"players",count:lastPlayers})}
}
function poll(){if(!started||polling)return;polling=true;var t=Date.now();
 api("state","GET").then(function(d){setOnline(true);emit({type:"ping",ms:Math.max(1,Date.now()-t)});phaseEvent(d)}).catch(function(){setOnline(false)}).finally(function(){polling=false;clearTimeout(timer);if(started)timer=setTimeout(poll,700)})}
function request(type,d){d=d||{};var id="b45_"+Date.now().toString(36)+"_"+(++seq).toString(36);
 if(type==="bet_request")return api("bet","POST",{roundId:Number(d.roundId),target:String(d.target||""),amount:Number(d.amount),requestId:id}).then(function(v){return Object.assign({ok:true,requestId:id},v)}).catch(function(e){return{ok:false,requestId:id,error:String(e.message||e),balance:lastBalance}});
 if(type==="pick_request")return api("pick","POST",{roundId:Number(d.roundId),choice:Number(d.choice)}).then(function(v){return Object.assign({ok:true},v)}).catch(function(e){return{ok:false,error:String(e.message||e)}});
 if(type==="history_request")return api("history","GET").then(function(v){return Object.assign({ok:true},v)}).catch(function(e){return{ok:false,error:String(e.message||e),list:[]}});
 if(type==="rank_request"){var p=String(d.period||"daily");p=p==="week"||p==="weekly"?"weekly":p==="month"||p==="monthly"?"monthly":p==="lastweek"?"lastweek":"daily";return api("rankings","GET",null,{period:p,metric:"totalWin"}).then(function(v){return Object.assign({ok:true},v)}).catch(function(e){return{ok:false,error:String(e.message||e),list:[]}})}
 if(type==="stats_request")return api("stats","GET").then(function(v){return Object.assign({ok:true},v)}).catch(function(e){return{ok:false,error:String(e.message||e)}});
 if(type==="players_request")return api("players","GET").then(function(v){return Object.assign({ok:true},v)}).catch(function(e){return{ok:false,error:String(e.message||e),list:[],count:0}});
 if(type==="balance_request")return api("state","GET").then(function(v){return{ok:true,balance:v.balance}}).catch(function(e){return{ok:false,error:String(e.message||e)}});
 return Promise.resolve({ok:false,error:"unsupported_request"});
}
window.Net={mode:function(){return"server"},on:function(t,fn){(listeners[t]=listeners[t]||[]).push(fn)},send:function(t,d){d=d||{};if(t==="ready"&&!started){started=true;poll()}else if(t==="minimize"||t==="close"||t==="exit")window.parent.postMessage({type:"sharika:original-exit",game:"b45"},parentOrigin);else if(t==="topup_request")window.parent.postMessage({type:"sharika:hosted-game-recharge",game:"b45",need:Number(d.need||0)},parentOrigin)},request:request,receive:receive,online:function(){return online}};
window.B45={receive:receive,version:"1.1.0"};
document.addEventListener("visibilitychange",function(){if(document.visibilityState!=="hidden"&&started)poll()});
})();`;
const CRASH_ROCKET_BRIDGE = `(function(){
"use strict";
var listeners={},seq=0,pending={},online=false,started=false,initialized=false,polling=false,timer=null,lastRound=null,lastPhase=null,lastCashouts={},lastJackpot=false,lastTotals="",lastBalance=null,lastPlayers=null,lastResult=false;
var parentOrigin="https://sharika-private-center-staging.soverixnet.workers.dev";
function emit(m){(listeners[m.type]||[]).forEach(function(fn){try{fn(m)}catch(e){console.error(e)}})}
function api(action,method,body,query){return new Promise(function(resolve,reject){
 var id=++seq,t=setTimeout(function(){delete pending[id];reject(Error("timeout"))},18000);
 pending[id]={resolve:function(v){clearTimeout(t);resolve(v||{})},reject:function(e){clearTimeout(t);reject(e)}};
 window.parent.postMessage({type:"sharika:original-request",game:"crashrocket",id:id,action:action,method:method||"GET",body:body||null,query:query||null},parentOrigin);
})}
function receive(m){if(typeof m==="string"){try{m=JSON.parse(m)}catch(e){return}}
 if(!m||m.type!=="sharika:original-response"||!Number.isSafeInteger(m.id))return;
 var p=pending[m.id];if(!p)return;delete pending[m.id];
 if(m.ok===true)p.resolve(m.value);else p.reject(Error(String(m.error||"server_unavailable")));
}
window.addEventListener("message",function(e){if(e.source===window.parent&&e.origin===parentOrigin)receive(e.data)});
function setOnline(v){if(online!==v){online=v;emit({type:"net",state:v?"online":"offline"})}}
function roundEvent(d){
 var id=Number(d.roundId),fresh=lastRound!==id;
 if(fresh){lastRound=id;lastPhase=null;lastCashouts={};lastJackpot=false;lastTotals="";lastResult=false;}
 if(!initialized){initialized=true;emit({type:"init",mode:"server",user:d.user||{name:"Player",avatar:""},balance:Number(d.balance||0),config:d.config||null})}
 if(fresh){
  emit({type:"round",roundId:id,phase:d.phase==="betting"?"betting":d.phase==="crashed"?"crashed":d.phase==="flying"?"flying":d.phase==="drawing"?"locking":"idle",
   remaining:Number(d.remaining||0),elapsed:Number(d.elapsed||0),crash:Number(d.crash||0),
   mine:d.mine||[null,null],list:d.list||[],recent:d.recent||[],jackpot:Number(d.jackpot||0),total:Number(d.total||0),players:Number(d.players||0)});
  if(d.phase==="drawing")emit({type:"fly",roundId:id,startIn:Number(d.startIn||0),jackpot:Number(d.jackpot||0)});
  if(d.phase==="flying")emit({type:"fly",roundId:id,startIn:-Number(d.elapsed||0)*1000,jackpot:Number(d.jackpot||0)});
  if(d.phase==="crashed")emit({type:"crash",roundId:id,crash:Number(d.crash||0)});
  lastPhase=d.phase==="drawing"?"flying":d.phase;
 }
 if(d.phase==="drawing"&&lastPhase==="betting"){
  emit({type:"fly",roundId:id,startIn:Number(d.startIn||0),jackpot:Number(d.jackpot||0)});lastPhase="flying";
 }
 if(d.phase==="flying"&&lastPhase!=="flying"&&lastPhase!=="crashed"){
  emit({type:"fly",roundId:id,startIn:-Number(d.elapsed||0)*1000,jackpot:Number(d.jackpot||0)});lastPhase="flying";
 }
 if(d.phase==="crashed"&&lastPhase!=="crashed"){
  emit({type:"crash",roundId:id,crash:Number(d.crash||0)});lastPhase="crashed";
 }
 var totalSig=JSON.stringify([d.total,d.players,d.list]);
 if(totalSig!==lastTotals){emit({type:"totals",roundId:id,total:Number(d.total||0),players:Number(d.players||0),bets:(d.list||[]).map(function(b){return{name:b.name,avatar:b.avatar,slot:b.slot,bet:b.bet,mult:b.mult,win:b.win}})});lastTotals=totalSig}
 (d.list||[]).forEach(function(b){
  if(b.cashed&&!lastCashouts[b.id]){
   lastCashouts[b.id]=true;
   if(b.me)emit({type:"cashed",roundId:id,slot:Number(b.slot),mult:Number(b.mult||0),win:Number(b.win||0)});
   emit({type:"cashouts",roundId:id,list:[{name:b.name,avatar:b.avatar,slot:Number(b.slot),bet:Number(b.bet),mult:Number(b.mult||0),win:Number(b.win||0)}]});
  }
 });
 if(d.jackpot_awarded&&!lastJackpot){
  lastJackpot=true;
  emit({type:"jackpot",roundId:id,total:Number(d.jackpot_total||0),winners:Number(d.jackpot_winners||0),list:d.jackpot_list||[],jackpot:Number(d.jackpot||0)});
  (d.mine||[]).forEach(function(b,slot){if(b&&Number(b.jackpot)>0)emit({type:"jackpot_win",roundId:id,slot:slot,win:Number(b.jackpot)})});
 }
 if(d.result_ready&&!lastResult){
  lastResult=true;emit({type:"result",roundId:id,result:Number(d.crash||0).toFixed(2),crash:Number(d.crash||0),myBet:Number(d.myBet||0),myWin:Number(d.myWin||0),balance:Number(d.balance||0),jackpot:Number(d.jackpot||0),top3:d.top3||[]});
 }
 if(lastBalance!==Number(d.balance||0)){lastBalance=Number(d.balance||0);emit({type:"balance",balance:lastBalance})}
 if(lastPlayers!==Number(d.players||0)){lastPlayers=Number(d.players||0);emit({type:"players",count:lastPlayers})}
}
function poll(){if(!started||polling)return;polling=true;var t=Date.now();
 api("state","GET").then(function(d){setOnline(true);emit({type:"ping",ms:Math.max(1,Date.now()-t)});roundEvent(d)}).catch(function(){setOnline(false)}).finally(function(){polling=false;clearTimeout(timer);if(started)timer=setTimeout(poll,500)})}
function request(type,d){d=d||{};var id="crash_"+Date.now().toString(36)+"_"+(++seq).toString(36);
 if(type==="bet_request")return api("bet","POST",{roundId:Number(d.roundId),slot:Number(d.slot),amount:Number(d.amount),requestId:id}).then(function(v){return Object.assign({ok:true,requestId:id},v)}).catch(function(e){return{ok:false,requestId:id,error:String(e.message||e),balance:lastBalance}});
 if(type==="cashout_request")return api("cashout","POST",{roundId:Number(d.roundId),slot:Number(d.slot)}).then(function(v){return Object.assign({requestId:id},v)}).catch(function(e){return{ok:false,requestId:id,error:String(e.message||e)}});
 if(type==="history_request")return api("history","GET").then(function(v){return Object.assign({ok:true},v)}).catch(function(e){return{ok:false,error:String(e.message||e),list:[]}});
 if(type==="rank_request"){var period=d.period==="week"?"weekly":"daily";return api("rankings","GET",null,{period:period}).then(function(v){return Object.assign({ok:true},v)}).catch(function(e){return{ok:false,error:String(e.message||e),list:[]}})}
 return Promise.resolve({ok:false,error:"unsupported_request"});
}
window.Net={mode:function(){return"server"},isFallbackDemo:function(){return false},on:function(t,fn){(listeners[t]=listeners[t]||[]).push(fn)},send:function(t,d){d=d||{};if(t==="ready"&&!started){started=true;poll()}else if(t==="minimize"||t==="close"||t==="exit")window.parent.postMessage({type:"sharika:original-exit",game:"crashrocket"},parentOrigin);else if(t==="topup_request")window.parent.postMessage({type:"sharika:hosted-game-recharge",game:"crashrocket",need:Number(d.need||0)},parentOrigin)},request:request,receive:receive,online:function(){return online}};
window.CrashRocketBridge={receive:receive,version:"1.0.0"};
document.addEventListener("visibilitychange",function(){if(document.visibilityState!=="hidden"&&started)poll()});
})();`;

const OCEAN_HUNTER_BRIDGE = "(function(){\n\"use strict\";\nvar listeners={},seq=0,pending={},online=false,started=false,initialized=false,polling=false,timer=null,cursor=0,lastBalance=null;\nvar parentOrigin=\"https://sharika-private-center-staging.soverixnet.workers.dev\";\nfunction emit(m){(listeners[m.type]||[]).forEach(function(fn){try{fn(m)}catch(e){console.error(e)}})}\nfunction api(action,method,body,query){return new Promise(function(resolve,reject){\n var id=++seq,t=setTimeout(function(){delete pending[id];reject(Error(\"timeout\"))},18000);\n pending[id]={resolve:function(v){clearTimeout(t);resolve(v||{})},reject:function(e){clearTimeout(t);reject(e)}};\n window.parent.postMessage({type:\"sharika:original-request\",game:\"oceanhunter\",id:id,action:action,method:method||\"GET\",body:body||null,query:query||null},parentOrigin);\n})}\nfunction receive(m){if(typeof m===\"string\"){try{m=JSON.parse(m)}catch(e){return}}\n if(!m||m.type!==\"sharika:original-response\"||!Number.isSafeInteger(m.id))return;\n var p=pending[m.id];if(!p)return;delete pending[m.id];\n if(m.ok===true)p.resolve(m.value);else p.reject(Error(String(m.error||\"server_unavailable\")));\n}\nwindow.addEventListener(\"message\",function(e){if(e.source===window.parent&&e.origin===parentOrigin)receive(e.data)});\nfunction setOnline(v){if(online!==v){online=v;emit({type:\"net\",state:v?\"online\":\"offline\"})}}\nfunction poll(){if(!started||polling)return;polling=true;var t=Date.now();\n api(\"state\",\"GET\",null,{cursor:cursor}).then(function(d){\n  setOnline(true);emit({type:\"ping\",ms:Math.max(1,Date.now()-t)});\n  if(!initialized){initialized=true;emit({type:\"init\",mode:\"server\",user:d.user||{name:\"Player\"},balance:Number(d.balance||0),table:d.table||\"normal\",tables:d.tables||[],serverTime:Number(d.serverTime||Date.now())})}\n  if(Array.isArray(d.spawn)&&d.spawn.length)emit({type:\"spawn\",fish:d.spawn});\n  if(d.boss)emit({type:\"boss\",id:d.boss.id,in:Number(d.boss.in||3)});\n  if(Number.isSafeInteger(Number(d.cursor)))cursor=Math.max(cursor,Number(d.cursor));\n  if(lastBalance!==Number(d.balance||0)){lastBalance=Number(d.balance||0);emit({type:\"balance\",balance:lastBalance})}\n }).catch(function(){setOnline(false)}).finally(function(){polling=false;clearTimeout(timer);if(started)timer=setTimeout(poll,500)});\n}\nfunction request(type,d){d=d||{};var id=\"ocean_\"+Date.now().toString(36)+\"_\"+(++seq).toString(36);\n if(type===\"shot_request\")return api(\"shot\",\"POST\",{shotId:String(d.shotId||\"\"),bet:Number(d.bet),angle:Number(d.angle),table:String(d.table||\"\"),lock:d.lock==null?null:Number(d.lock),requestId:id})\n  .then(function(v){return Object.assign({ok:true},v)}).catch(function(e){return{ok:false,error:String(e.message||e)}});\n if(type===\"hit_request\")return api(\"hit\",\"POST\",{shotId:String(d.shotId||\"\"),uid:Number(d.uid),x:Number(d.x),y:Number(d.y),requestId:id})\n  .then(function(v){return Object.assign({ok:true},v)}).catch(function(e){return{ok:false,error:String(e.message||e)}});\n if(type===\"shot_expire\")return api(\"expire\",\"POST\",{shotId:String(d.shotId||\"\"),requestId:id})\n  .then(function(v){return Object.assign({ok:true},v)}).catch(function(e){return{ok:false,error:String(e.message||e)}});\n if(type===\"table_request\")return api(\"table\",\"POST\",{table:String(d.table||\"\"),requestId:id})\n  .then(function(v){return Object.assign({ok:true},v)}).catch(function(e){return{ok:false,error:String(e.message||e)}});\n if(type===\"record_request\")return api(\"records\",\"GET\").then(function(v){return Object.assign({ok:true},v)}).catch(function(e){return{ok:false,error:String(e.message||e),list:[]}});\n return Promise.resolve({ok:false,error:\"unsupported_request\"});\n}\nwindow.Net={mode:function(){return\"server\"},on:function(t,fn){(listeners[t]=listeners[t]||[]).push(fn)},send:function(t,d){d=d||{};if(t===\"ready\"&&!started){started=true;poll()}else if(t===\"minimize\"||t===\"close\"||t===\"exit\")window.parent.postMessage({type:\"sharika:original-exit\",game:\"oceanhunter\"},parentOrigin);else if(t===\"topup_request\")window.parent.postMessage({type:\"sharika:hosted-game-recharge\",game:\"oceanhunter\",need:Number(d.need||0)},parentOrigin)},request:request,receive:receive,online:function(){return online}};\nwindow.OceanHunter={receive:receive,version:\"1.1.0\"};\ndocument.addEventListener(\"visibilitychange\",function(){if(document.visibilityState!==\"hidden\"&&started)poll()});\n})();";

const GEYZAR_GREEDY_BRIDGE = ARAB_NATIONS_BRIDGE.replaceAll('arabnations','geyzargreedy').replaceAll('ArabNations','GeyzarGreedy');
const KURDISH_WOLF_BRIDGE = ARAB_NATIONS_BRIDGE.replaceAll('arabnations','kurdishwolf').replaceAll('ArabNations','KurdishWolf');
const LUCKY_77_BRIDGE = ARAB_NATIONS_BRIDGE.replaceAll('arabnations','lucky77').replaceAll('ArabNations','Lucky77');
const LUCKY_WHEEL_BRIDGE = ARAB_NATIONS_BRIDGE.replaceAll('arabnations','luckywheel').replaceAll('ArabNations','LuckyWheel');
const ROULETTE_BRIDGE = ARAB_NATIONS_BRIDGE.replaceAll('arabnations','roulette').replaceAll('ArabNations','Roulette');
const TEEN_PATTI_BRIDGE = ARAB_NATIONS_BRIDGE.replaceAll('arabnations','teenpatti').replaceAll('ArabNations','TeenPatti');

export const KURDISTAN_BRIDGE_SERVER = `(function(){
 'use strict';
 var BUILD='kb-1',sequence=0,pending=new Map(),net=window.Net;
 function request(action,method,body,query){
  if(!net||typeof net.send!=='function')return Promise.reject(new Error('authenticated_game_bridge_unavailable'));
  return new Promise(function(resolve,reject){
   var id=++sequence,timer=setTimeout(function(){
    pending.delete(String(id));reject(new Error('game_server_timeout'));
   },15000);
   pending.set(String(id),{resolve:resolve,reject:reject,timer:timer});
   net.send('sharika:original-request',{id:id,game:'kurdistanbridge',action:action,
    method:method,body:body||null,query:query||null});
  });
 }
 if(net&&typeof net.on==='function')net.on('sharika:original-response',function(message){
  var item=pending.get(String(message&&message.id||''));if(!item)return;
  pending.delete(String(message.id));clearTimeout(item.timer);
  if(message.ok)item.resolve(message.value);
  else item.reject(new Error(String(message.error||'game_server_unavailable')));
 });
 window.API={
  build:BUILD,
  live:function(){return !!(net&&typeof net.inApp==='function'&&net.inApp());},
  needsName:function(){return false;},
  canChangeName:function(){return false;},
  player:function(){return {name:'Sharika Player'};},
  signIn:function(){return Promise.resolve({ok:false,error:'name_login_off'});},
  signOut:function(){},
  startRun:function(){return request('start','POST',{build:BUILD});},
  endRun:function(payload){return request('end','POST',payload);},
  board:function(period){
   period=['day','week','month'].indexOf(period)>=0?period:'day';
   return request('leaderboard','GET',null,{period:period});
  },
  me:function(){return Promise.resolve({ok:true,name:'Sharika Player',entryFee:0,
   rewardsEnabled:false,coinsToday:0,dailyCoinCap:0,testCoins:false});}
 };
})();`;
export function recoveredOriginalBridgeForPath(path) {
  const bridges = {
    '/games/kurdistanbridge/js/server.js': KURDISTAN_BRIDGE_SERVER,
    '/games/oceanhunter/js/bridge.js': OCEAN_HUNTER_BRIDGE,
    '/games/crashrocket/js/bridge.js': CRASH_ROCKET_BRIDGE,
    '/games/b45/js/bridge.js': B45_BRIDGE,
    '/games/arabnations/js/bridge.js': ARAB_NATIONS_BRIDGE,
    '/games/geyzargreedy/js/bridge.js': GEYZAR_GREEDY_BRIDGE,
    '/games/kurdishwolf/js/bridge.js': KURDISH_WOLF_BRIDGE,
    '/games/lucky77/js/bridge.js': LUCKY_77_BRIDGE,
    '/games/luckywheel/js/bridge.js': LUCKY_WHEEL_BRIDGE,
    '/games/roulette/js/bridge.js': ROULETTE_BRIDGE,
    '/games/teenpatti/js/bridge.js': TEEN_PATTI_BRIDGE
  };
  return bridges[path] || null;
}

export {
  ARAB_NATIONS_BRIDGE, B45_BRIDGE, CRASH_ROCKET_BRIDGE, OCEAN_HUNTER_BRIDGE, GEYZAR_GREEDY_BRIDGE, KURDISH_WOLF_BRIDGE,
  KURDISTAN_BRIDGE_SERVER,
  LUCKY_77_BRIDGE, LUCKY_WHEEL_BRIDGE, ROULETTE_BRIDGE, TEEN_PATTI_BRIDGE
};


// Recovered game bundles include a local simulation fallback. In the private
// Sharika center the server bridge is authoritative: never load local demo
// servers or expose their demo labels/panels in the authenticated game frame.
export function stripOriginalGameDemoMarkup(html) {
  return String(html || '')
    .replace(/<script\b(?=[^>]*\bsrc=["'][^"']*\/?js\/(?:localserver|demo)\.js(?:[?#][^"']*)?["'])[^>]*>\s*<\/script\s*>/gi, '')
    .replace(/(<[a-z][\w:-]*\b(?=[^>]*\bid=["'](?:demoTag|demoPanel)["'])[^>]*)(>)/gi,
      '$1 hidden aria-hidden="true"$2');
}
