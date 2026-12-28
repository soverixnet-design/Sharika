import {stripOriginalGameDemoMarkup} from './recovered-original-bridges.mjs';
// Public static game assets only. Never handles coins, credentials or winning outcomes.
const games=Object.freeze([
{id:'royal-slots',name:'Royal Slots',category:'Slots',asset:'/games/royal-slots/index.html'},
{id:'royal-ace',name:'SuperAce Deluxe',category:'Slots',asset:'/games/original-games/royal-ace-deluxe.html'},
{id:'cleopatra',name:"Cleopatra's Gold Deluxe",category:'Slots',asset:'/games/original-games/cleopatra-slot.html'},
{id:'greedybaby',name:'GreedyBaby',category:'Food Wheels',asset:'/games/greedybaby.html'},
{id:'greedy-classic',name:'Greedy Game',category:'Food Wheels',asset:'/games/original-games/greedy-classic.html'},
{id:'food-deluxe',name:'Food Wheel Deluxe',category:'Food Wheels',asset:'/games/original-games/food-wheel-deluxe.html'},
{id:'sovera-gaddy',name:'Sovera Gaddy',category:'Food Wheels',asset:'/games/original-games/sovera-gaddy-game.html'},
{id:'sovera-food',name:'Sovera Food Wheel',category:'Food Wheels',asset:'/games/original-games/sovera-food-wheel.html'},
{id:'night-food',name:'Night Food Wheel',category:'Food Wheels',asset:'/games/original-games/night-food-wheel.html'},
{id:'greedy-wheel',name:'Greedy Wheel',category:'Food Wheels',asset:'/games/greedy-wheel/index.html?sheet=1&lang=en'},
{id:'fruit-royale',name:'Fruit Royale',category:'Fruit',asset:'/games/fruit-royale/index.html'},
{id:'jackpot-fruit',name:'Fruit Jackpot',category:'Fruit',asset:'/games/original-games/jackpot-fruit.html'}
,
// Star-engine games are served by the isolated Star Games Worker. Their real
// launch tickets and wallet settlement are authorized by the private-center API.
{id:'star-royal-1',name:'Star Royal 1',category:'Star Games',asset:'/games/star-royal-1/index.html'},
{id:'star-royal-2',name:'Star Royal 2',category:'Star Games',asset:'/games/star-royal-2/index.html'},
{id:'star-royal-3',name:'Star Royal 3',category:'Star Games',asset:'/games/star-royal-3/index.html'},
{id:'star-orbit-1',name:'Star Orbit 1',category:'Star Games',asset:'/games/star-orbit-1/index.html'},
{id:'star-orbit-2',name:'Star Orbit 2',category:'Star Games',asset:'/games/star-orbit-2/index.html'},
{id:'star-orbit-3',name:'Star Orbit 3',category:'Star Games',asset:'/games/star-orbit-3/index.html'},
{id:'star-football-1',name:'Star Football 1',category:'Star Games',asset:'/games/star-football-1/index.html'},
{id:'star-football-2',name:'Star Football 2',category:'Star Games',asset:'/games/star-football-2/index.html'},
{id:'star-football-3',name:'Star Football 3',category:'Star Games',asset:'/games/star-football-3/index.html'},
{id:'star-racing-1',name:'Star Racing 1',category:'Star Games',asset:'/games/star-racing-1/index.html'},
{id:'star-racing-2',name:'Star Racing 2',category:'Star Games',asset:'/games/star-racing-2/index.html'},
{id:'star-racing-3',name:'Star Racing 3',category:'Star Games',asset:'/games/star-racing-3/index.html'},
{id:'star-monkey-1',name:'Star Monkey 1',category:'Star Games',asset:'/games/star-monkey-1/index.html'},
{id:'star-monkey-2',name:'Star Monkey 2',category:'Star Games',asset:'/games/star-monkey-2/index.html'},
{id:'star-monkey-3',name:'Star Monkey 3',category:'Star Games',asset:'/games/star-monkey-3/index.html'},
{id:'star-forest-1',name:'Star Forest 1',category:'Star Games',asset:'/games/star-forest-1/index.html'},
{id:'star-forest-2',name:'Star Forest 2',category:'Star Games',asset:'/games/star-forest-2/index.html'},
{id:'star-forest-3',name:'Star Forest 3',category:'Star Games',asset:'/games/star-forest-3/index.html'},
{id:'star-77',name:'Star 77',category:'Star Games',asset:'/games/star-77/index.html'},
{id:'star-777',name:'Star 777',category:'Star Games',asset:'/games/star-777/index.html'},
{id:'star-777-pro',name:'Star 777 Pro',category:'Star Games',asset:'/games/star-777-pro/index.html'},
{id:'star-rocket',name:'Star Rocket',category:'Star Games',asset:'/games/star-rocket/index.html'},
{id:'star-food',name:'Star Food',category:'Star Games',asset:'/games/star-food/index.html'},
{id:'lantern',name:'Star Light',category:'Star Games',asset:'/games/lantern/index.html'},
{id:'star-fruit',name:'Star Fruit',category:'Star Games',asset:'/games/star-fruit/index.html'},
{id:'star-tp',name:'Star TP',category:'Star Games',asset:'/games/star-tp/index.html'},
{id:'star-tpjp',name:'Star TPJP',category:'Star Games',asset:'/games/star-tpjp/index.html'},
{id:'star-lion',name:'Star Lion',category:'Star Games',asset:'/games/star-lion/index.html'},
{id:'star-ludo-1',name:'Star Ludo 1',category:'Star Games',asset:'/games/star-ludo-1/index.html'},
{id:'star-ludo-2',name:'Star Ludo 2',category:'Star Games',asset:'/games/star-ludo-2/index.html'},
{id:'star-ludo-3',name:'Star Ludo 3',category:'Star Games',asset:'/games/star-ludo-3/index.html'},
{id:'star-domino-1',name:'Star Domino 1',category:'Star Games',asset:'/games/star-domino-1/index.html'},
{id:'star-domino-2',name:'Star Domino 2',category:'Star Games',asset:'/games/star-domino-2/index.html'},
{id:'star-domino-3',name:'Star Domino 3',category:'Star Games',asset:'/games/star-domino-3/index.html'},
{id:'star-jackaroo-1',name:'Star Jackaroo 1',category:'Star Games',asset:'/games/star-jackaroo-1/index.html'},
{id:'star-jackaroo-2',name:'Star Jackaroo 2',category:'Star Games',asset:'/games/star-jackaroo-2/index.html'},
{id:'star-jackaroo-3',name:'Star Jackaroo 3',category:'Star Games',asset:'/games/star-jackaroo-3/index.html'},
{id:'star-box',name:'Star Box',category:'Star Games',asset:'/games/star-box/index.html'}
]);
const security={
'x-content-type-options':'nosniff','referrer-policy':'no-referrer',
'permissions-policy':'camera=(),microphone=(),geolocation=(),payment=()',
'x-frame-options':'SAMEORIGIN'};
const json=(v,status=200)=>new Response(JSON.stringify(v),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store',...security}});
// These rounds use browser practice coins only. Results are independent of bets
// and the UTC round number makes the schedule identical across Worker instances.
const roundMs=36000;
const revealAfterMs=33000;
const options=[['chicken',45],['apple',5],['lemon',5],['slice',25],
 ['straw',5],['burger',15],['fish',10],['mango',5]];
const weights=options.map(([, multiplier])=>36000/multiplier);
const totalWeight=weights.reduce((sum,weight)=>sum+weight,0);

async function greedyBabyResult(round){
 const input=new TextEncoder().encode('sharika-greedybaby-practice-v1:'+round);
 const hash=await crypto.subtle.digest('SHA-256',input);
 let position=new DataView(hash).getUint32(0)%totalWeight;
 const index=weights.findIndex(weight=>(position-=weight)<0);
 return {round,winner:options[index][0],revealedAt:round*roundMs+revealAfterMs};
}

export async function greedyBabyState(serverTime){
 const round=Math.floor(serverTime/roundMs);
 const startsAt=round*roundMs;
 const lastRevealed=serverTime>=startsAt+revealAfterMs?round:round-1;
 const results=await Promise.all(Array.from({length:8},(_,index)=>greedyBabyResult(lastRevealed-index)));
 return {round,serverTime,betClosesAt:startsAt+30000,endsAt:startsAt+roundMs,results};
}

export function mrmarAssetUrl(path,search=''){
 const prefix='/games/mrmar/';
 if(typeof path!=='string'||!path.startsWith(prefix))return null;
 const relative=path.slice(prefix.length);
 if(!relative||relative.split('/').some(part=>!part||part==='.'||part==='..'||part.includes('\\')||/%2e|%2f|%5c/i.test(part)))return null;
 const target=new URL('https://original-game-assets.internal/play/mrmar/'+relative);
 target.search=String(search||'');
 return target;
}

export function stripMrMarDemoMarkup(html){
 return stripOriginalGameDemoMarkup(html).replace(
  /<section\b[^>]*\bid=["']login["'][^>]*>[\s\S]*?<\/section\s*>/i,
  '<section id="login" class="overlay" style="display:none" aria-hidden="true"></section>'
 );
}
export function gameCspForPath(path, requestOrigin='https://sharika-games-web-staging.soverixnet.workers.dev'){
 const host=new URL(requestOrigin).hostname;
 const production=host.includes('-production.')||host==='games.sharika.app'||host==='admin.sharika.app';
 const staticOrigin=requestOrigin;
 const apiOrigin=production?'https://sharika-api-production.soverixnet.workers.dev':'https://sharika-api-staging.soverixnet.workers.dev';
 const privateOrigin=production
  ?'https://sharika-private-center-production.soverixnet.workers.dev'
  :'https://sharika-private-center-staging.soverixnet.workers.dev';
 const profileImages=apiOrigin+' https://lh3.googleusercontent.com https://firebasestorage.googleapis.com https://storage.googleapis.com';
 if(path==='/games/greedybaby'||path==='/games/greedybaby.html')
  return "default-src 'none'; img-src data: blob:; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'";
 if(path.startsWith('/games/')){
  const connect=path.startsWith('/games/mrmar/')?
   "connect-src 'self' "+apiOrigin+" wss://"+new URL(apiOrigin).hostname:
   "connect-src 'none'";
  return "default-src 'none'; img-src 'self' "+staticOrigin+" "+profileImages+" data: blob:; script-src 'self' "+staticOrigin+" 'unsafe-inline'; style-src 'self' "+staticOrigin+" 'unsafe-inline'; font-src 'self' "+staticOrigin+" data:; frame-ancestors 'self' "+staticOrigin+" "+privateOrigin+"; "+connect+"; media-src 'self' "+staticOrigin+" data: blob:";
 }
 return "default-src 'self'; img-src 'self' "+profileImages+" data:; media-src 'self' https://sharika-api-staging.soverixnet.workers.dev; style-src 'self'; script-src 'self'; frame-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
}

export default {async fetch(request,env){
 const url=new URL(request.url);
 if(url.pathname==='/api/greedybaby/round')return request.method==='GET'?
   json(await greedyBabyState(Date.now())):json({error:'method_not_allowed'},405);
 if(url.pathname==='/health')return json({ok:true,service:'sharika-hosted-game-center',environment:new URL(request.url).hostname.includes('-production.')?'production':'staging',wallet:'native-bridge-only'});
 if(url.pathname==='/api/catalog')return request.method==='GET'?json({games,virtual_only:true,browser_demo:true,requires_sharika_app:true}):json({error:'method_not_allowed'},405);
 if(!['GET','HEAD'].includes(request.method))return json({error:'method_not_allowed'},405);
 let result;
 const mrmarUrl=mrmarAssetUrl(url.pathname,url.search);
 if(mrmarUrl){
  if(!env.ORIGINAL_GAME_ASSETS)return json({error:'mrmar_asset_storage_unavailable'},503);
  result=await env.ORIGINAL_GAME_ASSETS.fetch(new Request(mrmarUrl,request));
 }else result=await env.ASSETS.fetch(request);
 const h=new Headers(result.headers);
 for(const [k,v] of Object.entries(security))h.set(k,v);
 // No authenticated data is embedded or cached on this origin.
 // Staging HTML and game logic must not remain stale after verified rollouts.
 h.set('cache-control',url.pathname.startsWith('/games/mrmar/')&&['.html','.js','.css'].some(ext=>url.pathname.endsWith(ext))||
   url.pathname.endsWith('.html')||url.pathname==='/'||url.pathname==='/app.js'?
   'no-store':'public,max-age=86400,stale-while-revalidate=604800');
 // A sandboxed iframe has an opaque origin, so CSP 'self' alone does not
 // permit its own hosted subresources. Explicitly allow ONLY this game host.
 const staticOrigin='https://sharika-games-web-staging.soverixnet.workers.dev';
 const privateOrigin='https://sharika-private-center-staging.soverixnet.workers.dev https://sharika-private-center-production.soverixnet.workers.dev';
 const profileImages='https://sharika-api-staging.soverixnet.workers.dev https://lh3.googleusercontent.com https://firebasestorage.googleapis.com https://storage.googleapis.com';
 // CSP frame-ancestors (not X-Frame-Options) lists the ONLY two trusted hosts.
 if(url.pathname.startsWith('/games/'))h.delete('x-frame-options');
 h.set('content-security-policy',gameCspForPath(url.pathname,url.origin));
 let body=request.method==='HEAD'?null:result.body;
 if(mrmarUrl&&result.ok&&request.method==='GET'&&
    (h.get('content-type')||'').toLowerCase().includes('text/html'))
  body=stripMrMarDemoMarkup(await result.text());
 return new Response(body,{status:result.status,headers:h});
}};