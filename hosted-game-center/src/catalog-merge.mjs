// Pure helpers for the authenticated Game Center catalogue.
export function withCatalogVisibility(games,shown){
 return games.map(game=>shown.has(game.id)?game:{...game,catalog_only:true});
}
export function mergeUniqueGames(...groups){
 const byId=new Map();
 for(const game of groups.flat()){
  if(!game||typeof game.id!=='string'||!game.id)continue;
  const previous=byId.get(game.id);
  if(!previous){byId.set(game.id,game);continue;}
  // A pending placeholder must never replace a verified playable entry.
  // Prefer a ready entry over either a hidden catalogue stub or a pending one.
  if(game.original_integration_pending!==true&&game.catalog_only!==true&&
     (previous.catalog_only===true||previous.original_integration_pending===true))
   byId.set(game.id,game);
  else if(previous.original_integration_pending===true&&game.original_integration_pending!==true)
   byId.set(game.id,game);
 }
 return [...byId.values()];
}
