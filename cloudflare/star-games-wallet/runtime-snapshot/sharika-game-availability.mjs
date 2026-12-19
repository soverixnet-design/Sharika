const GAME_ID=/^[a-z0-9][a-z0-9-]{1,78}[a-z0-9]$/;

export async function readGameAvailability(db,gameId){
  if(!GAME_ID.test(String(gameId||'')))return {ok:false,enabled:false,error:'invalid_game_id'};
  if(!db?.prepare)return {ok:false,enabled:false,error:'game_catalog_binding_unavailable'};
  const row=await db.prepare('SELECT enabled FROM sharika_game_catalog WHERE id=?')
    .bind(gameId).first();
  // Only catalogue-managed game IDs are gated here. Unknown IDs are left to
  // the existing allow-listed engine dispatcher, never to a client-supplied URL.
  if(!row)return {ok:true,enabled:true,managed:false};
  return {ok:true,enabled:Number(row.enabled)===1,managed:true};
}

export async function requireGameEnabled(db,gameId){
  const result=await readGameAvailability(db,gameId);
  if(!result.ok)throw new Error(result.error);
  if(!result.enabled)throw new Error('game_disabled');
  return result;
}
