// Server-owned game visibility. Only bundled, verified game engines may be enabled.
// Turning a game off rejects NEW bets but never interrupts historical settlement.
export const GAME_DEFINITIONS=Object.freeze([
  {id:'royal-slots',name:'Royal Slots',engine:'royal-slots-d1'},
  {id:'star-lion',name:'Star Lion',engine:'room-round wallet adapter'},
  {id:'star-tpjp',name:'Star TPJP',engine:'room-round wallet adapter'},
  {id:'star-domino-3',name:'Star Domino 3',engine:'free board-match'},
  {id:'star-77',name:'Star 77',engine:'room-round wallet adapter'},
  {id:'star-tp',name:'Star TP',engine:'room-round wallet adapter'},
  {id:'lantern',name:'Star Light',engine:'room-round wallet adapter'},
  {id:'star-food',name:'Star Food',engine:'room-round wallet adapter'},
  {id:'star-fruit',name:'Star Fruit',engine:'room-round wallet adapter'},
  {id:'star-monkey-1',name:'Star Monkey 1',engine:'room-round wallet adapter'},
  {id:'star-monkey-2',name:'Star Monkey 2',engine:'room-round wallet adapter'},
  {id:'star-monkey-3',name:'Star Monkey 3',engine:'room-round wallet adapter'},
  {id:'star-football-1',name:'Star Football 1',engine:'room-round wallet adapter'},
  {id:'star-football-2',name:'Star Football 2',engine:'room-round wallet adapter'},
  {id:'star-football-3',name:'Star Football 3',engine:'room-round wallet adapter'},
  {id:'star-racing-1',name:'Star Racing 1',engine:'room-round wallet adapter'},
  {id:'star-racing-2',name:'Star Racing 2',engine:'room-round wallet adapter'},
  {id:'star-racing-3',name:'Star Racing 3',engine:'room-round wallet adapter'},
  {id:'star-forest-1',name:'Star Forest 1',engine:'room-round wallet adapter'},
  {id:'star-forest-2',name:'Star Forest 2',engine:'room-round wallet adapter'},
  {id:'star-forest-3',name:'Star Forest 3',engine:'room-round wallet adapter'},
  {id:'star-royal-1',name:'Star Royal 1',engine:'room-round wallet adapter'},
  {id:'star-royal-2',name:'Star Royal 2',engine:'room-round wallet adapter'},
  {id:'star-royal-3',name:'Star Royal 3',engine:'room-round wallet adapter'},
  {id:'star-orbit-1',name:'Star Orbit 1',engine:'room-round wallet adapter'},
  {id:'star-orbit-2',name:'Star Orbit 2',engine:'room-round wallet adapter'},
  {id:'star-orbit-3',name:'Star Orbit 3',engine:'room-round wallet adapter'},
  {id:'star-777',name:'Star 777',engine:'slot wallet adapter'},
  {id:'star-777-pro',name:'Star 777 Pro',engine:'slot wallet adapter'},
  {id:'star-box',name:'Star Box',engine:'slot wallet adapter'},
  {id:'star-rocket',name:'Star Rocket',engine:'crash wallet adapter'},
  {id:'star-ludo-1',name:'Star Ludo 1',engine:'free board-match'},
  {id:'star-ludo-2',name:'Star Ludo 2',engine:'free board-match'},
  {id:'star-ludo-3',name:'Star Ludo 3',engine:'free board-match'},
  {id:'star-domino-1',name:'Star Domino 1',engine:'free board-match'},
  {id:'star-domino-2',name:'Star Domino 2',engine:'free board-match'},
  {id:'star-jackaroo-1',name:'Star Jackaroo 1',engine:'free board-match'},
  {id:'star-jackaroo-2',name:'Star Jackaroo 2',engine:'free board-match'},
  {id:'star-jackaroo-3',name:'Star Jackaroo 3',engine:'free board-match'},
  {id:'sovera-food',name:'Sovera Food Wheel',engine:'original'},
  {id:'greedybaby',name:'GreedyBaby',engine:'food-wheel-d1'},
  {id:'food-deluxe',name:'Food Wheel Deluxe',engine:'food-wheel-d1'},
  {id:'sovera-gaddy',name:'Sovera Gaddy Game',engine:'gaddy-d1'},
  {id:'night-food',name:'Night Food Wheel',engine:'original'},
  {id:'jackpot-fruit',name:'Jackpot Fruit',engine:'original/legacy'},
  {id:'fruit-royale',name:'Fruit Royale V2',engine:'fruit-royale'},
  {id:'greedy-wheel',name:'Greedy Wheel',engine:'greedy'},
  {id:'greedy-classic',name:'Greedy Game',engine:'greedy-classic-d1'},
  {id:'cleopatra',name:"Cleopatra's Gold Deluxe",engine:'slot-d1'},
  {id:'royal-ace',name:'SuperAce Deluxe',engine:'royal-ace-d1'},
  {id:'food-wheel',name:'Food Wheel (legacy)',engine:'legacy'},
  {id:'arabnations',name:'Arab Nations',asset:'/games/arabnations/index.html',engine:'recovered-original-d1'},
  {id:'geyzargreedy',name:'Geyzar Greedy',asset:'/games/geyzargreedy/index.html',engine:'recovered-original-d1'},
  {id:'kurdishwolf',name:'Kurdish Wolf',asset:'/games/kurdishwolf/index.html',engine:'recovered-original-d1'},
  {id:'lucky77',name:'Lucky 77 Pro',asset:'/games/lucky77/index.html',engine:'recovered-original-d1'},
  {id:'luckywheel',name:'Lucky Wheel',asset:'/games/luckywheel/index.html',engine:'recovered-original-d1'},
  {id:'roulette',name:'Roulette',asset:'/games/roulette/index.html',engine:'recovered-original-d1'},
  {id:'teenpatti',name:'Teen Patti',asset:'/games/teenpatti/index.html',engine:'recovered-original-d1'},
  {id:'b45',name:'B45',asset:'/games/b45/index.html',engine:'recovered-b45-d1'},
  {id:'blackbeard',name:'Black Beard',asset:'/games/blackbeard/index.html',engine:'recovered-original-slot-d1'},
  {id:'crashrocket',name:'Crash Rocket',asset:'/games/crashrocket/index.html',engine:'crash-rocket-d1'},
  {id:'egyptianqueen',name:'Ancient Egyptian Queen',asset:'/games/egyptianqueen/index.html',engine:'recovered-original-slot-d1'},
  {id:'gateszagros',name:'Gates of Zagros',asset:'/games/gateszagros/index.html',engine:'recovered-original-slot-d1'},
  {id:'kawayasngar',name:'Kaway Asngar',asset:'/games/kawayasngar/index.html',engine:'recovered-original-slot-d1'},
  {id:'kurdistanbridge',name:'Kurdistan Bridge',engine:'pending-server-adapter'},
  {id:'mrmar',name:'Mr. Mar',engine:'mrmar-durable-object-wallet'},
  {id:'oceanhunter',name:'Ocean Hunter',asset:'/games/oceanhunter/index.html',engine:'ocean-hunter-d1'},
  {id:'zeustreasures',name:'Zeus Treasures',asset:'/games/zeustreasures/index.html',engine:'recovered-original-slot-d1'},
  {id:'greedy',name:'Monkey Greedy',engine:'greedy'}
]);

// Recovered Original titles with complete authenticated D1 wallet adapters.
// The existing Super Admin game switch creates/updates their integration row
// and publication state atomically; unsupported titles are deliberately absent.
const RECOVERED_ORIGINAL_BULK_READY=[
  'arabnations','geyzargreedy','kurdishwolf','lucky77','luckywheel','roulette','teenpatti',
  'b45','blackbeard','crashrocket','egyptianqueen','gateszagros','kawayasngar',
  'oceanhunter','zeustreasures'
];
const RECOVERED_ORIGINAL_INTEGRATIONS=new Set([
  'arabnations','geyzargreedy','kurdishwolf','lucky77','luckywheel','roulette','teenpatti',
  'b45','blackbeard','crashrocket','egyptianqueen','gateszagros','kawayasngar',
  'oceanhunter','zeustreasures','mrmar'
]);

// Every catalog item sent to the Android Game Center must include the exact
// HTML entry path consumed by web/app.js. Most recovered and Star titles use
// the canonical /games/<slug>/index.html route; legacy bundles keep their
// historical filenames. This value is part of the authenticated Android API
// contract, not just the website's separate static catalogue.
const GAME_ASSET_PATHS=Object.freeze({
  'royal-ace':'/games/original-games/royal-ace-deluxe.html',
  'cleopatra':'/games/original-games/cleopatra-slot.html',
  'greedybaby':'/games/original-games/greedybaby.html',
  'greedy-classic':'/games/original-games/greedy-classic.html',
  'food-deluxe':'/games/original-games/food-wheel-deluxe.html',
  'sovera-gaddy':'/games/original-games/sovera-gaddy-game.html',
  'sovera-food':'/games/original-games/sovera-food-wheel.html',
  'night-food':'/games/original-games/night-food-wheel.html',
  'jackpot-fruit':'/games/original-games/jackpot-fruit.html',
  'greedy-wheel':'/games/greedy-wheel/index.html?sheet=1&lang=en',
  'food-wheel':'/games/legacy-pending/food-wheel.html'
});

const GAME_IDS=new Set(GAME_DEFINITIONS.map(game=>game.id));
const NEW_GAMES_REQUIRING_MIGRATION=new Set(['greedybaby','cleopatra','food-deluxe','greedy-classic','royal-ace','royal-slots','arabnations','geyzargreedy','kurdishwolf','lucky77','luckywheel','roulette','teenpatti','b45','blackbeard','crashrocket','egyptianqueen','gateszagros','kawayasngar','oceanhunter','zeustreasures','mrmar','food-wheel']);
const NON_LAUNCHABLE_GAMES=new Set(['kurdistanbridge','sovera-food','night-food','jackpot-fruit','food-wheel']);

export async function readGameCatalog(db){
  const result=await db.prepare(
    'SELECT id,enabled FROM sharika_game_catalog ORDER BY id'
  ).all();
  const state=new Map((result?.results||[]).map(row=>[row.id,Number(row.enabled)===1]));
  return GAME_DEFINITIONS.map(game=>({...game,
    asset:game.asset||GAME_ASSET_PATHS[game.id]||('/games/'+game.id+'/index.html'),
    enabled:!NON_LAUNCHABLE_GAMES.has(game.id)&&(state.has(game.id)?state.get(game.id):!NEW_GAMES_REQUIRING_MIGRATION.has(game.id))}));
}

export async function gameAcceptsBets(db,id){
  if(!GAME_IDS.has(id)||NON_LAUNCHABLE_GAMES.has(id))return false;
  const state=await db.prepare(
    'SELECT enabled FROM sharika_game_catalog WHERE id=?'
  ).bind(id).first();
  if(!state||state.enabled===undefined)
    return !NEW_GAMES_REQUIRING_MIGRATION.has(id);
  return Number(state.enabled)===1;
}

export async function handleGameCatalogAdmin({request,db,uid,role,reply,fail,cors}){
  if(!['super','finance'].includes(role))return fail('admin_permission_denied',403,cors);
  if(request.method==='GET')
    return reply({games:await readGameCatalog(db),read_only:role!=='super'},200,cors);
  if(request.method!=='PATCH')return fail('game_catalog_method_not_allowed',405,cors);
  if(role!=='super')return fail('admin_permission_denied',403,cors);
  let body;
  try{
    const raw=await request.text();
    if(raw.length>512)return fail('game_catalog_body_too_large',413,cors);
    body=JSON.parse(raw||'{}');
  }catch{return fail('invalid_game_catalog_json',400,cors);}
  if(!body||typeof body!=='object'||Array.isArray(body))
    return fail('invalid_game_catalog_update',400,cors);
  if(body.action==='enable_recovered_originals'){
    const statements=[];
    for(const id of RECOVERED_ORIGINAL_BULK_READY){
      const game=GAME_DEFINITIONS.find(item=>item.id===id);
      if(!game)throw new Error('recovered_game_definition_missing:'+id);
      statements.push(
        db.prepare("INSERT INTO sharika_game_catalog(id,enabled) VALUES(?,1) "+
          "ON CONFLICT(id) DO UPDATE SET enabled=1,updated_at=datetime('now')").bind(id),
        db.prepare("INSERT INTO sharika_center_publishing(id,kind,title,published,updated_by,updated_at) "+
          "VALUES(?,'game',?,1,?,datetime('now')) ON CONFLICT(id) DO UPDATE SET "+
          "kind='game',title=excluded.title,published=1,updated_by=excluded.updated_by,updated_at=datetime('now')")
          .bind(id,game.name,uid),
        db.prepare("INSERT INTO sharika_game_integrations(game_slug,game_name,launch_path,multiplayer,enabled,wallet_mode) "+
          "VALUES(?,?,?,0,1,'sharika-coins') ON CONFLICT(game_slug) DO UPDATE SET "+
          "game_name=excluded.game_name,launch_path=excluded.launch_path,multiplayer=0,"+
          "enabled=1,wallet_mode='sharika-coins',updated_at=datetime('now')")
          .bind(id,game.name,'/games/'+id+'/index.html')
      );
    }
    statements.push(db.prepare(
      'INSERT INTO sharika_admin_audit(actor_id,action,details_json) VALUES(?,?,?)'
    ).bind(uid,'recovered_games_bulk_enable',JSON.stringify({
      game_ids:RECOVERED_ORIGINAL_BULK_READY,enabled:true,environment:'staging'
    })));
    const changed=await db.batch(statements);
    return reply({updated:true,action:body.action,enabled_count:RECOVERED_ORIGINAL_BULK_READY.length,
      game_ids:RECOVERED_ORIGINAL_BULK_READY,audited:true,
      changes:changed?.reduce((sum,item)=>sum+(Number(item?.meta?.changes)||0),0)??null},200,cors);
  }
  if(!GAME_IDS.has(body.id)||typeof body.enabled!=='boolean'||
      (NON_LAUNCHABLE_GAMES.has(body.id)&&body.enabled))
    return fail('invalid_game_catalog_update',400,cors);
  const changed=await db.batch([
    db.prepare("UPDATE sharika_game_catalog SET enabled=?,updated_at=datetime('now') WHERE id=?")
      .bind(body.enabled?1:0,body.id),
    db.prepare("UPDATE sharika_center_publishing SET published=?,updated_by=?,updated_at=datetime('now') "+
      "WHERE kind='game' AND id=?")
      .bind(body.enabled?1:0,uid,body.id),
    db.prepare('INSERT INTO sharika_admin_audit(actor_id,action,details_json) VALUES(?,?,?)')
      .bind(uid,'game_catalog_toggle',JSON.stringify({game_id:body.id,enabled:body.enabled})),
    ...(RECOVERED_ORIGINAL_INTEGRATIONS.has(body.id)?[
      db.prepare("INSERT INTO sharika_game_integrations(game_slug,game_name,launch_path,multiplayer,enabled,wallet_mode) "+
        "VALUES(?,?,?,0,?,'sharika-coins') ON CONFLICT(game_slug) DO UPDATE SET "+
        "game_name=excluded.game_name,launch_path=excluded.launch_path,multiplayer=0,"+
        "enabled=excluded.enabled,wallet_mode='sharika-coins',updated_at=datetime('now')")
        .bind(body.id,GAME_DEFINITIONS.find(game=>game.id===body.id).name,
          '/games/'+body.id+'/index.html',body.enabled?1:0)
    ]:[])
  ]);
  return reply({updated:true,id:body.id,enabled:body.enabled,
    audited:true,changes:changed?.[0]?.meta?.changes??null},200,cors);
}
