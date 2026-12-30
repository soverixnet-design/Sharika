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
  // A pending placeholder must never replace a playable/verified entry.
  // Conversely, a verified entry always replaces an earlier pending one.
  const previousPending=previous.original_integration_pending===true;
  const nextPending=game.original_integration_pending===true;
  if(previousPending&&!nextPending){
   byId.set(game.id,game);
   continue;
  }
  if(!previousPending&&nextPending)continue;
  // Prefer a published entry over a catalog-only duplicate, regardless of
  // which source supplied it. Preserve the first entry when visibility ties.
  const previousCatalogOnly=previous.catalog_only===true;
  const nextCatalogOnly=game.catalog_only===true;
  if(previousCatalogOnly&&!nextCatalogOnly)byId.set(game.id,game);
 }
 return [...byId.values()];
}
