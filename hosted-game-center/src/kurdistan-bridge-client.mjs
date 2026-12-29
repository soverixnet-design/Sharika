const DEMO_API_PATCH = /;\(\(\)=>\{const K="sharika_demo_coins_v1"[\s\S]*?\}\)\(\);\s*$/;

export const KURDISTAN_BRIDGE_CLIENT = [
  '(function(){',
  "  var parentOrigin = (window.location.ancestorOrigins && window.location.ancestorOrigins[0]) || '*';",
  '  var pending = new Map();',
  '  var nextId = 0;',
  '  var profile = null;',
  '  function request(action, method, body, query) {',
  '    return new Promise(function(resolve){',
  '      var id = ++nextId;',
  "      var timer = setTimeout(function(){ pending.delete(id); resolve({ok:false,error:'timeout'}); }, 18000);",
  '      pending.set(id,{resolve:resolve,timer:timer});',
  "      var message = {type:'sharika:original-request',game:'kurdistanbridge',id:id,action:action,method:method};",
  '      if(body !== undefined && body !== null) message.body = body;',
  '      if(query) message.query = query;',
  "      try { window.parent.postMessage(message,parentOrigin); } catch(error) { clearTimeout(timer); pending.delete(id); resolve({ok:false,error:'bridge_unavailable'}); }",
  '    });',
  '  }',
  "  window.addEventListener('message',function(event){",
  '    if(event.source !== window.parent) return;',
  '    var message = event.data || {};',
  "    if(message.type !== 'sharika:original-response') return;",
  '    var item = pending.get(message.id);',
  '    if(!item) return;',
  '    clearTimeout(item.timer); pending.delete(message.id);',
  '    if(message.ok) item.resolve(message.value || {ok:true});',
  "    else item.resolve({ok:false,error:String(message.error || 'server_error')});",
  '  });',
  '  var api = {',
  "    build:'kb-1',",
  '    live:function(){ return true; },',
  '    needsName:function(){ return false; },',
  '    canChangeName:function(){ return false; },',
  '    player:function(){ return profile; },',
  "    signIn:function(){ return Promise.resolve({ok:true,name:profile && profile.name || 'Sharika Player'}); },",
  '    signOut:function(){ profile = null; },',
  "    me:function(){ return request('me','GET').then(function(result){ if(!result || result.ok === false || result.error) return {ok:false,error:result && result.error || 'profile_unavailable'}; profile={name:result.name || result.display_name || 'Sharika Player',pic:result.pic || result.avatar || '',public_id:result.public_id || result.publicId || ''}; return Object.assign({},result,{ok:true,name:profile.name,pic:profile.pic,public_id:profile.public_id,entryFee:0,rewardsEnabled:false,testCoins:false,coinsToday:0,dailyCoinCap:0}); }); },",
  "    startRun:function(){ return request('start','POST',{build:'kb-1'}); },",
  "    endRun:function(result){ return request('end','POST',{runId:result && result.runId,trace:result && Array.isArray(result.trace) ? result.trace : []}); },",
  "    board:function(period){ var value=String(period || 'day').toLowerCase(); var normalized=value === 'week' || value === 'weekly' ? 'week' : value === 'month' || value === 'monthly' ? 'month' : 'day'; return request('leaderboard','GET',null,{period:normalized}).then(function(result){ return result && result.ok === false ? result : Object.assign({ok:true},result || {}); }); }",
  '  };',
  '  window.API = api;',
  '})();'
].join('\n');

// The separate demo Worker injects a local-coin API bridge into the HTML page.
// In the authenticated Sharika shell that later script would overwrite the
// secure server API injected into js/server.js, so remove only that known demo
// script while preserving every original game script and asset reference.
export function stripKurdistanBridgeDemoHtml(source) {
  return String(source || '').replace(/<script\\b[^>]*>[\\s\\S]*?<\\/script>/gi, script =>
    script.includes('sharika_demo_coins_v1') && script.includes('kb-1-demo') ? '' : script
  );
}

export function injectKurdistanBridgeClient(source) {
  const original = String(source || '');
  const withoutDemoCoins = original.replace(DEMO_API_PATCH, '');
  return withoutDemoCoins + '\n' + KURDISTAN_BRIDGE_CLIENT;
}
