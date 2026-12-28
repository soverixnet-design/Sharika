const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store'}});

export async function handleMrMarWebSocket(request,env){
  if(!['staging','production'].includes(env?.SHARIKA_ENV)||env?.SHARIKA_PLAY_ISOLATED_DATA==='true')
    return json({error:'mrmar_environment_disabled'},404);
  if(request.method!=='GET'||request.headers.get('Upgrade')?.toLowerCase()!=='websocket')
    return json({error:'websocket_required'},426);
  if(!env?.DB||!env?.MRMAR_ROOMS)return json({error:'mrmar_server_unavailable'},503);
  const origin=request.headers.get('origin');
  if(!origin||origin!==env.MRMAR_GAME_ORIGIN)return json({error:'origin_forbidden'},403);
  const url=new URL(request.url);
  const room=url.searchParams.get('roomId')||'center';
  const table=url.searchParams.get('tableId')||'main';
  if(!/^(center|[A-Za-z0-9_-]{8})$/.test(room)||!/^[A-Za-z0-9_-]{1,40}$/.test(table))
    return json({error:'invalid_game_table'},400);
  const id=env.MRMAR_ROOMS.idFromName('mrmar:'+room+':'+table);
  return env.MRMAR_ROOMS.get(id).fetch(request);
}
