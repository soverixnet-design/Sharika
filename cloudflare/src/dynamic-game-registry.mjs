// Server-side resolver for games registered through Super Admin.
// This module is deliberately read-only: it never changes publication or wallet state.
const SLUG=/^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/;
const SAFE_SEGMENT=/^[A-Za-z0-9._-]{1,120}$/;

export function normalizeGameAssetPath(value,slug){
  if(typeof value!=='string'||!SLUG.test(String(slug||'')))return null;
  if(value.length>512||!value.startsWith('/games/'+slug+'/'))return null;
  if(value.includes('\\')||value.includes('%')||value.includes('?')||value.includes('#')||
     value.startsWith('//')||value.includes('://'))return null;
  const parts=value.split('/');
  if(parts[0]!==''||parts[1]!=='games'||parts[2]!==slug||
     parts.slice(3).some(part=>!part||part==='.'||part==='..'||!SAFE_SEGMENT.test(part)))return null;
  return value;
}

export async function resolvePublishedDynamicGame(db,slug){
  if(typeof slug!=='string'||!SLUG.test(slug))return null;
  const row=await db.prepare(
    "SELECT i.game_slug AS id,i.game_name AS name,i.launch_path,i.multiplayer,i.wallet_mode,"+
    "c.enabled,p.published FROM sharika_game_integrations i "+
    "JOIN sharika_game_catalog c ON c.id=i.game_slug "+
    "JOIN sharika_center_publishing p ON p.id=i.game_slug AND p.kind='game' "+
    "WHERE i.game_slug=? AND i.enabled=1 AND c.enabled=1 AND p.published=1 LIMIT 1"
  ).bind(slug).first();
  if(!row)return null;
  const launchPath=normalizeGameAssetPath(row.launch_path,slug);
  if(!launchPath)return null;
  if(typeof row.name!=='string'||!row.name.trim()||row.name.length>100)return null;
  if(!['sharika-coins','free'].includes(row.wallet_mode))return null;
  return {id:slug,name:row.name.trim(),asset:launchPath,
    multiplayer:Number(row.multiplayer)===1,wallet_mode:row.wallet_mode};
}

// Read-only catalogue projection. Existing static entries remain authoritative;
// dynamic entries are appended only when their D1 publication gates all pass.
export async function appendPublishedDynamicGames(db,staticGames){
  const rows=await db.prepare(
    "SELECT i.game_slug FROM sharika_game_integrations i "+
    "JOIN sharika_game_catalog c ON c.id=i.game_slug AND c.enabled=1 "+
    "JOIN sharika_center_publishing p ON p.id=i.game_slug AND p.kind='game' AND p.published=1 "+
    "WHERE i.enabled=1 ORDER BY i.game_slug"
  ).all();
  const known=new Set((Array.isArray(staticGames)?staticGames:[]).map(game=>game?.id));
  const dynamic=[];
  for(const row of rows.results||[]){
    if(known.has(row.game_slug))continue;
    const game=await resolvePublishedDynamicGame(db,row.game_slug);
    if(game)dynamic.push({...game,category:'Games',dynamic:true});
  }
  return [...(Array.isArray(staticGames)?staticGames:[]),...dynamic];
}
