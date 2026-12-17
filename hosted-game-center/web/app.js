/* Sharika hosted Game Center. Site JS has NO Firebase token. Only the
 * main-frame, origin-scoped Android message bridge can invoke Sharika APIs.
 * Recovered games run on a separate first-party origin in a sandboxed iframe;
 * they receive only a host-only HttpOnly session cookie, never the native bridge. */
(()=>{'use strict';
 const $=id=>document.getElementById(id);
 const bridge=window.SharikaGameBridge||null;
 const params=new URLSearchParams(location.search);
 const inRoom=params.get('view')==='room';
 // surface=app affects presentation only. It never grants server or wallet
 // access: the authenticated origin-scoped Android bridge remains mandatory.
 const appSurface=params.get('surface')==='app';
 if(inRoom)document.documentElement.classList.add('room-mode');
 if(appSurface)document.documentElement.classList.add('app-surface');
 if(!inRoom&&!appSurface)document.documentElement.classList.add('premium-browser');
 if(appSurface&&bridge)document.documentElement.classList.add('native-verified');
 const all=$('games'),landing=$('landing'),player=$('player'),frame=$('game-frame');
 const status=$('status'),banner=$('error'),browserNote=$('browser-note');
 const hot=$('hot-section'),hotGames=$('hot-games'),search=$('game-search');
 const hero=$('royal-hero'),toolbarCount=$('toolbar-count');
 const IS_PROD_HOST=location.hostname.includes('-production');
const API_ORIGIN=IS_PROD_HOST?'https://sharika-api-production.soverixnet.workers.dev':'https://sharika-api-staging.soverixnet.workers.dev';
 const isPrivateCenter=location.hostname.startsWith('sharika-private-center-');
 const GAME_ASSET_ORIGIN=isPrivateCenter?'https://games.sharika.app':
  (IS_PROD_HOST?'https://sharika-games-web-production.soverixnet.workers.dev':'https://sharika-games-web-staging.soverixnet.workers.dev');
 // The recovered first-party game host is a real origin inside the private
 // center WebView. It remains cross-origin from the parent page.
 if(isPrivateCenter)frame.setAttribute('sandbox','allow-scripts allow-modals allow-same-origin');
 const SHARIKA_HOSTED_GAMES=new Set([
  'lantern','star-77','star-777','star-777-pro','star-domino-1','star-domino-2','star-domino-3',
  'star-food','star-football-1','star-football-2','star-football-3',
  'star-forest-1','star-forest-2','star-forest-3','star-fruit',
  'star-jackaroo-1','star-jackaroo-2','star-jackaroo-3','star-lion',
  'star-ludo-1','star-ludo-2','star-ludo-3','star-monkey-1','star-monkey-2','star-monkey-3',
  'star-orbit-1','star-orbit-2','star-orbit-3','star-racing-1','star-racing-2','star-racing-3',
  'star-rocket','star-royal-1','star-royal-2','star-royal-3','star-tp','star-tpjp'
 ]);
 const artworks={
  'royal-slots':'/cards/royal-slots.webp',
  'royal-ace':'/cards/superace.svg','cleopatra':'/cards/cleopatra.jpg',
  'greedybaby':'/cards/greedybaby.webp','greedy-classic':'/cards/greedy.jpg','food-deluxe':'/cards/fruit-machine.jpg',
  'sovera-gaddy':'/cards/gaddy-royal.svg','sovera-food':'/cards/sovera-food-royal.svg',
  'night-food':'/cards/night-food-royal.svg','greedy-wheel':'/cards/greedy-wheel-royal.svg',
  'fruit-royale':'/cards/fruit-machine.jpg','jackpot-fruit':'/cards/jackpot-fruit.png'
 };
 const shortNames={
  'royal-slots':'Royal Slots',
  'royal-ace':'SuperAce Deluxe','cleopatra':'Cleopatra Gold',
  'greedy-classic':'Greedy Game','food-deluxe':'Fruit Machine',
  'sovera-gaddy':'Sovera Gaddy','sovera-food':'Sovera Food',
  'night-food':'Night Food','greedy-wheel':'Greedy Wheel',
  'fruit-royale':'Fruit Royale','jackpot-fruit':'Fruit Jackpot'
 };
 const variants={
  'sovera-gaddy':{className:'theme-gaddy',label:'SOVERA GADDY'},
  'sovera-food':{className:'theme-sovera-food',label:'SOVERA FOOD'},
  'night-food':{className:'theme-night-food',label:'NIGHT FOOD'}
 };
 const badges={'royal-slots':'NEW','royal-ace':'HOT','food-deluxe':'HOT','sovera-gaddy':'NEW',
  'greedy-classic':'NEW','jackpot-fruit':'NEW'};
 let games=[],active=null,number=0,gameVersion=0,practice=null,verifiedProfile=null;
 let winnerTimer=null, winnerShowing=false;
 const winnerQueue=[];
 const seenWinners=new Set(),pending=new Map();
 let globalWinnerFeedInitialized=false,globalWinnerLastId=0,globalWinnerBusy=false;
 // A top-level ticker survives opening/closing games and is not clipped by
 // the game's own full-height iframe. It works in room and outside-room modes.
 document.body.append($('verified-winner'));

 function notify(message){banner.textContent=message;banner.hidden=!message;}
 function call(method,path,body){
  if(!bridge)return practice?practice.request(method,path,body):
    Promise.reject(Error('Open a free demo first.'));
  return new Promise((resolve,reject)=>{
   const id=String(++number);
   const timer=setTimeout(()=>{
    pending.delete(id);
    reject(Error('Game server timed out. Check the wallet before trying again.'));
   },19000);
   pending.set(id,{resolve,reject,timer});
   bridge.postMessage(JSON.stringify({id,method,path,body:body||null}));
  });
 }
 if(bridge){
  bridge.onmessage=e=>{
   let reply;try{reply=JSON.parse(e.data)}catch{return;}
   if(!reply||typeof reply.id!=='string')return;
   const p=pending.get(reply.id);if(!p)return;
   clearTimeout(p.timer);pending.delete(reply.id);
   if(reply.ok)p.resolve(reply.data);else p.reject(Error(String(reply.error||'Server unavailable')));
  };
 }
 // Only public, expected profile image hosts; never allow file:, javascript:,
 // arbitrary tracking domains, query-based auth tokens or remote HTML.
 function safeAvatar(raw){
  if(typeof raw!=='string'||raw.length>2048)return '';
  try{
   const url=new URL(raw,API_ORIGIN);
   if(url.protocol!=='https:'||url.username||url.password)return '';
   const host=url.hostname.toLowerCase();
   if(host===new URL(API_ORIGIN).hostname){
    if(!/^\/api\/v1\/users\/[0-9]{6,12}\/avatar$/.test(url.pathname))return '';
   }else if(!['lh3.googleusercontent.com','firebasestorage.googleapis.com',
     'storage.googleapis.com'].includes(host))return '';
   return url.href;
  }catch{return ''}
 }
 function cleanProfile(data){
  if(!data||typeof data!=='object'||Array.isArray(data))return null;
  const id=String(data.display_id||data.public_id||'');
  const name=typeof data.name==='string'?data.name.trim().slice(0,80):'';
  if(!name||!/^[0-9]{1,12}$/.test(id))return null;
  const specialId=String(data.special_id||'').trim();
  return {id,publicId:String(data.public_id||id),specialId,name,
    pic:safeAvatar(data.pic),coins:Number.isSafeInteger(data.coins)?data.coins:null};
 }
 function displayProfile(target,p){
  if(!target||!p)return;
  target.hidden=false;
  const name=target.querySelector('.profile-name'),id=target.querySelector('.profile-id');
  if(name)name.textContent=p.name;
  if(id)id.textContent='ID: '+p.id;
  const initial=target.querySelector('.avatar-initial'),image=target.querySelector('img');
  if(initial)initial.textContent=p.name.charAt(0).toUpperCase();
  if(image){
   image.hidden=!p.pic;
   image.removeAttribute('src');
   if(p.pic){
    image.onerror=()=>{image.hidden=true;};
    image.onload=()=>{image.hidden=false;};
    image.src=p.pic;
   }
  }
 }
 async function refreshProfile(){
  if(!bridge)return;
  const raw=await call('GET','/api/v1/me');
  const p=cleanProfile(raw);
  if(!p)throw Error('Sharika verified profile unavailable');
  verifiedProfile=p;
  displayProfile($('catalog-profile'),p);
  displayProfile($('game-profile'),p);
 }

 // Real all-game leaderboard (settled D1 ledger, never game demos).
 const leaderboard=$('game-top-three');
 const rankingPeriodTabs=$('game-ranking-period');
 const rankingPeriodNames={daily:'Daily',weekly:'Weekly',monthly:'Monthly'};
 let rankingPeriod='weekly',rankLoadVersion=0,rankLastLoadedAt=0;
 if(rankingPeriodTabs){
   rankingPeriodTabs.hidden=!bridge;
   for(const tab of rankingPeriodTabs.querySelectorAll('[data-ranking-period]')){
     tab.onclick=()=>{
       const period=tab.dataset.rankingPeriod;
       if(!bridge||!rankingPeriodNames[period]||period===rankingPeriod)return;
       rankingPeriod=period;
       for(const button of rankingPeriodTabs.querySelectorAll('[data-ranking-period]'))
         button.setAttribute('aria-pressed',String(button.dataset.rankingPeriod===period));
       leaderboard.textContent='Loading '+rankingPeriodNames[period].toLowerCase()+' verified winners…';
       void loadTopThree();
     };
   }
 }
 const rankMoney=v=>Number.isSafeInteger(Number(v))&&Number(v)>=0?Number(v).toLocaleString('en-US'):'';
 function rankFlag(value){
   const names={BANGLADESH:'BD',OMAN:'OM',INDIA:'IN',PAKISTAN:'PK',TURKEY:'TR',USA:'US',
     UNITED_STATES:'US',UNITED_KINGDOM:'GB',SAUDI_ARABIA:'SA',UNITED_ARAB_EMIRATES:'AE'};
   const raw=String(value||'').trim().toUpperCase().replace(/\s+/g,'_');
   const cc=/^[A-Z]{2}$/.test(raw)?raw:names[raw];
   return cc?String.fromCodePoint(...[...cc].map(x=>x.charCodeAt(0)+127397)):'';
 }
 // Server-selected equipment, mapped ONLY to shipped first-party artwork.
 function rankFrame(style){
   const key=String(style||'');
   if(/^club-(bronze|silver|gold|diamond)$/.test(key))
     return '/frames/club-lux-'+key.slice(5)+'-frame.svg';
   if(/^(svip-frame-0[1-8]|vip-royal-frame-0[2-5]|svip-royal-frame-0[45]|vip5-animated|noble-gold-microphone|cs-royal-wings|coin-seller-royal)$/.test(key)||
      /^role-frame-(0[1-9]|[1-5][0-9]|6[0-4])$/.test(key))
     return '/frames/sharika-premium/'+key+'.webp';
   if(/^(official-manager-royal-gold-v1|bd-admin-blue-diamond-v1|official-host-rose-gold-v1)$/.test(key))
     return '/frames/sharika-premium/'+key+'.svg';
   return '';
 }
 function rankCard(index,leader,person,period='weekly'){
   const node=document.createElement(leader?'button':'div');
   node.className='hero-rank-card'+(index===1?' first':'')+(!leader?' empty':'');
   if(leader){node.type='button';node.setAttribute('aria-label','Open profile of '+String(person?.name||leader.name||'member').slice(0,60));}
   const no=document.createElement('span');no.className='hero-rank-number';no.textContent='#'+index;
   const avatar=document.createElement('span');avatar.className='hero-rank-photo';
   if(!leader){const label=document.createElement('span');label.className='hero-rank-empty-label';
     label.textContent='No ranked player';node.append(no,avatar,label);return node;}
   const name=String(person?.name||leader.name||'Member').trim().slice(0,48);
   const url=safeAvatar(person?.pic||leader.pic);
   if(url){const img=document.createElement('img');img.className='hero-rank-avatar';
     img.alt='';img.referrerPolicy='no-referrer';img.loading='lazy';
     img.onerror=()=>{img.remove();avatar.classList.add('missing-photo')};
     img.src=url;avatar.append(img);}else avatar.classList.add('missing-photo');
   const art=rankFrame(person?.frame_style||leader.frame_style);
   if(art){const frame=document.createElement('img');frame.className='hero-rank-frame';
     frame.alt='';frame.setAttribute('aria-hidden','true');frame.src=art;
     frame.onerror=()=>frame.remove();avatar.append(frame);}
   const title=document.createElement('span');title.className='hero-rank-name';
   const who=document.createElement('span');who.className='hero-rank-username';who.textContent=name;
   title.append(who);
   const flag=rankFlag(person?.country);
   if(flag){const f=document.createElement('span');f.className='hero-rank-flag';
     f.textContent=flag;title.append(f);}
   const score=document.createElement('span');score.className='hero-rank-total';
   // The rank badge already carries the trophy; reserve all card width for
   // the complete, verified amount, never an ellipsized score.
   score.textContent=rankMoney(leader.total);
   const description=document.createElement('span');description.className='hero-rank-unit';
   description.textContent='All Games · '+rankingPeriodNames[period];
   node.append(no,avatar,title,score,description);
   node.onclick=()=>{
     // Navigation ID is NOT rendered as card text or accessibility label.
     const id=String(leader.public_id||'');
     if(bridge&&appSurface&&/^[0-9]{8}$/.test(id))
       location.href='sharika-app://profile/'+id;
   };
   return node;
 }
 function renderTopThree(users,people,period){
   if(!leaderboard)return;
   const frag=document.createDocumentFragment();
   for(let rank=1;rank<=3;rank++)
     frag.append(rankCard(rank,users[rank-1],people[rank-1],period));
   leaderboard.replaceChildren(frag);
 }
 async function loadTopThree(){
   if(!leaderboard||inRoom)return;
   if(!bridge){leaderboard.textContent='Verified rankings in Sharika app only.';return;}
   const period=rankingPeriod,version=++rankLoadVersion;
   try{
     const board=await call('GET','/api/v1/rankings?kind=games&period='+period).catch(async error=>{
       // Previously distributed APKs allowed only Weekly through the bridge.
       // The private site's session still checks publication and viewer access.
       if(!isPrivateCenter||error?.message!=='game_route_not_allowed')throw error;
       const reply=await fetch('/api/center/rankings?kind=games&period='+period,{
         credentials:'same-origin',cache:'no-store'
       });
       if(!reply.ok)throw error;
       return reply.json();
     });
     if(version!==rankLoadVersion)return; // Ignore a previous tab's slow response.
     if(board?.kind!=='games'||board?.period!==period||
       board?.source!=='verified_game_win_ledger'||
       board?.read_only!==true||!Array.isArray(board.leaders))
       throw Error('unverified_ranking');
     const users=board.leaders.filter(x=>/^[0-9]{8}$/.test(String(x.public_id||''))&&
       Number.isSafeInteger(Number(x.total))&&Number(x.total)>0).slice(0,3);
     // Paint the verified winners immediately; profile enrichment must not
     // delay a complete leaderboard while three individual requests finish.
     renderTopThree(users,[],period);
     rankLastLoadedAt=Date.now();
     if(!users.length)return;
     const people=await Promise.all(users.map(x=>
       call('GET','/api/v1/users/'+x.public_id).catch(()=>null)));
     if(version===rankLoadVersion)renderTopThree(users,people,period);
   }catch(error){
     if(version!==rankLoadVersion)return;
     // Never substitute fake winners or show an obsolete period's scores.
     const retry=document.createElement('button');
     retry.type='button';retry.className='hero-ranking-retry';
     retry.textContent='Rankings could not load · Retry';
     retry.onclick=()=>void loadTopThree();
     leaderboard.replaceChildren(retry);
     console.warn('Verified game leaderboard request failed:',String(error?.message||error));
   }
 }
 // Refresh an already-open screen after gameplay or a temporary disconnect.
 document.addEventListener('visibilitychange',()=>{
   if(document.visibilityState==='visible'&&bridge&&!inRoom&&
      !document.body.classList.contains('is-playing')&&
      Date.now()-rankLastLoadedAt>45000)void loadTopThree();
 });

 function verifiedUser(){
  if(!verifiedProfile)return null;
  const displayId=verifiedProfile.specialId||verifiedProfile.id;
  return {id:displayId,public_id:verifiedProfile.publicId,
    special_id:verifiedProfile.specialId||null,display_id:displayId,
    name:verifiedProfile.name,avatar:verifiedProfile.pic,pic:verifiedProfile.pic};
 }
 function addUserToGameState(data){
  if(!bridge||!verifiedProfile||!data||typeof data!=='object'||Array.isArray(data))
    return data;
  const u=verifiedUser();
  return {...data,
    user:{...(data.user&&typeof data.user==='object'?data.user:{}),...u},
    profile:u};
 }
 const compact=(name,id)=>id==='food-deluxe'?'Fruit Machine':inRoom?(shortNames[id]||name):name;
 function renderFeatured(catalog,enabled){
  hotGames.replaceChildren();
  if(inRoom){hot.hidden=true;hero.hidden=true;return;}
  hero.hidden=false;
  const order=['royal-slots','royal-ace','cleopatra','greedy-classic','food-deluxe'];
  let count=0;
  for(const id of order){
   const g=catalog.find(item=>item.id===id);
   if(!g||!(enabled.has(id)||!bridge))continue;
   const button=document.createElement('button');
   button.type='button';button.className='featured-game';
   // Use a distinct accessible name to avoid duplicate game-card actions.
   button.setAttribute('aria-label','Play featured game '+(++count)+': '+(shortNames[id]||g.name));
   const art=document.createElement('span');art.className='featured-art';
   const picture=document.createElement('img');
   picture.src=artworks[id]||'/cards/food-wheel.png';picture.alt='';
   picture.onerror=()=>{
    if(picture.dataset.fallback==='1'){picture.style.visibility='hidden';return;}
    picture.dataset.fallback='1';picture.src='/cards/food-wheel.png';
   };
   picture.loading='eager';picture.decoding='async';
   art.append(picture);
   const name=document.createElement('b');name.textContent=shortNames[id]||g.name;
   button.append(art,name);
   button.addEventListener('click',()=>openGame(g));
   hotGames.append(button);
   if(count===3)break;
  }
  hot.hidden=count===0;
 }
 const catalogFilters=$('catalog-filters');
 let selectedBadge='';
 catalogFilters.onclick=event=>{
  const button=event.target.closest('button[data-filter]');
  if(!button)return;
  selectedBadge=button.dataset.filter;
  for(const item of catalogFilters.children)item.setAttribute('aria-pressed',String(item===button));
  filterCatalog();
 };
 function filterCatalog(){
  const query=(search?.value||'').trim().toLocaleLowerCase('en');
  let visible=0;
  for(const tile of all.querySelectorAll('.tile')){
   const match=(!query||tile.dataset.search?.includes(query))&&(!selectedBadge||tile.dataset.badge===selectedBadge);
   tile.hidden=!match;
   if(match)visible++;
  }
  $('no-games').hidden=visible>0;
  if(!inRoom){
   hot.hidden=Boolean(query||selectedBadge)||hotGames.childElementCount===0;
   hero.hidden=Boolean(query||selectedBadge);
  }
 }
 function displayCards(catalog,enabled,comingSoon=new Set()){
  all.replaceChildren();
  for(const g of catalog){
   if(!/^[a-z-]+$/.test(g.id)||!/^\/games\/[a-z0-9/_?=.&-]+$/.test(g.asset))continue;
   const isComingSoon=comingSoon.has(g.id);
   const usable=bridge?enabled.has(g.id):!isPrivateCenter;
   const button=document.createElement('button');
   button.type='button';button.className='tile';button.disabled=!usable;
   button.dataset.badge=badges[g.id]||'';
   button.dataset.search=[g.name,shortNames[g.id]||'',g.category||''].join(' ').toLocaleLowerCase('en');
   const visibleName=compact(g.name,g.id);
   button.setAttribute('aria-label',visibleName+(isComingSoon?' · Coming Soon':usable?' · Play':' · Unavailable'));
   button.title=visibleName;
   const art=document.createElement('span');
   art.className='art'+(variants[g.id]?' '+variants[g.id].className:'');
   const image=document.createElement('img');
   image.src=artworks[g.id]||'/cards/food-wheel.png';
   image.onerror=()=>{
    if(image.dataset.fallback==='1'){image.style.visibility='hidden';return;}
    image.dataset.fallback='1';
    image.src='/cards/food-wheel.png';
    art.style.setProperty('--art-url','url("'+image.src+'")');
   };
   image.alt=visibleName+' game artwork';image.loading=inRoom?'eager':'lazy';
   image.decoding='async';art.append(image);
   // The same original artwork supplies a subtle square backdrop for the
   // few landscape cards. Foreground artwork stays uncropped.
   art.style.setProperty('--art-url','url("'+image.src+'")');
   if(variants[g.id]){
    const label=document.createElement('span');
    label.className='theme-title';label.textContent=variants[g.id].label;
    art.append(label);
   }
   if(badges[g.id]){
    const ribbon=document.createElement('span');
    ribbon.className='badge-ribbon'+(isComingSoon?' coming-soon':badges[g.id]==='HOT'?' hot':'');
    ribbon.textContent=isComingSoon?'COMING SOON':badges[g.id];art.append(ribbon);
   }
   const meta=document.createElement('span');meta.className='meta';
   const title=document.createElement('b');title.textContent=visibleName;
   const subtitle=document.createElement('small');
   subtitle.textContent=bridge
    ?isComingSoon?'Coming Soon · Testing':usable?g.category+' · Server Game':'Unavailable in this build'
    :g.category+' · Free Demo';
   meta.append(title,subtitle);button.append(art,meta);
   button.addEventListener('click',()=>openGame(g));
   all.append(button);
  }
  catalogFilters.hidden=inRoom||!all.childElementCount;
  renderFeatured(catalog,enabled);
  filterCatalog();
 }
 function clearWinner(){
  if(winnerTimer!==null)clearTimeout(winnerTimer);
  winnerTimer=null;winnerShowing=false;winnerQueue.length=0;
  $('verified-winner').hidden=true;
 }
 function showNextWinner(){
  if(winnerShowing||!winnerQueue.length)return;
  const {winner,name,id,win,gameId}=winnerQueue.shift();
  winnerShowing=true;
  $('winner-name').textContent=name;
  $('winner-id').textContent='ID: '+id;
  $('winner-amount').textContent='+'+win.toLocaleString('en-US')+' COINS';
  const logo=$('winner-game-icon'),asset=artworks[gameId]||'';
  logo.hidden=!asset;
  if(asset)logo.src=asset;else logo.removeAttribute('src');
  const image=$('winner-avatar'),first=$('winner-initial');
  first.textContent=name[0].toUpperCase();first.hidden=false;
  image.removeAttribute('src');image.hidden=true;
  const src=safeAvatar(winner.pic||winner.avatar||'');
  if(src){
   image.onerror=()=>{image.hidden=true;first.hidden=false;};
   image.onload=()=>{image.hidden=false;first.hidden=true;};
   image.src=src;
  }
  const ticker=$('verified-winner');
  ticker.hidden=false;
  ticker.style.animation='none';
  void ticker.offsetWidth;
  ticker.style.animation='';
  winnerTimer=setTimeout(()=>{
   winnerTimer=null;winnerShowing=false;ticker.hidden=true;
   showNextWinner();
  },10000);
 }
 function showWinner(winner,key,gameId=active?.id||'greedy-classic'){
  // Room mode uses the Activity's native ticker at the true top of screen.
  // Do not overlay a second winner banner inside the bottom-sheet WebView.
  if(inRoom||appSurface||!bridge||!winner||typeof winner!=='object'||!key||seenWinners.has(key))return;
  const win=Number(winner.win??winner.total_win??winner.totalWin??0);
  const name=typeof winner.name==='string'?winner.name.trim().slice(0,80):'';
  const id=String(winner.public_id||winner.userId||winner.id||'');
  if(!name||!Number.isSafeInteger(win)||win<=0||!/^[0-9]{1,12}$/.test(id))return;
  seenWinners.add(key);
  if(seenWinners.size>500)seenWinners.clear();
  winnerQueue.push({winner,name,id,win,gameId});
  showNextWinner();
 }
 async function pollGlobalFoodWinners(){
  if(inRoom||appSurface||!bridge||globalWinnerBusy||document.visibilityState==='hidden')return;
  globalWinnerBusy=true;
  try{
   const result=await call('GET','/api/v1/original-games/greedy-classic/winners');
   const list=Array.isArray(result?.winners)?result.winners:[];
   const fresh=list.filter(x=>Number.isSafeInteger(Number(x.id))&&Number(x.id)>globalWinnerLastId);
   for(const x of fresh)globalWinnerLastId=Math.max(globalWinnerLastId,Number(x.id));
   if(globalWinnerFeedInitialized){
    for(const x of fresh.sort((a,b)=>Number(a.id)-Number(b.id))){
     const publicId=String(x.userId||x.public_id||'');
     showWinner(x,'greedy-classic:'+String(x.round||'')+':'+publicId+':'+x.win,'greedy-classic');
    }
   }
   globalWinnerFeedInitialized=true;
  }catch{/* A network or authentication failure must not fabricate a winner. */}
  finally{globalWinnerBusy=false}
 }
 function showServerWinners(game,data){
  if(!bridge||!game||!data||typeof data!=='object')return;
  const candidates=[data.previous_result,data.current_result,data.result,data];
  for(const candidate of candidates){
   if(!candidate||typeof candidate!=='object')continue;
   const list=Array.isArray(candidate.top_winners)?candidate.top_winners:
    Array.isArray(candidate.top)?candidate.top:
    Array.isArray(candidate.winners)?candidate.winners:null;
   if(!list||!list.length)continue;
   const round=String(candidate.round_no||candidate.round||data.round?.round_no||'');
   const winner=list[0];
   const id=String(winner?.public_id||winner?.userId||winner?.id||'');
   if(id&&round){
    showWinner(winner,game.id+':'+round+':'+id+':'+(winner.win||0),game.id);
    return;
   }
  }
 }
 function showSoloSpinWinner(game,receipt,requestId){
  if(!bridge||!verifiedProfile||!receipt||!game||!requestId)return;
  // Only an accepted, authenticated, settled POST /spin response qualifies.
  if(receipt.requestId!==requestId||!Number.isSafeInteger(receipt.balance)||
    !Number.isSafeInteger(receipt.win)||receipt.win<=0)return;
  showWinner({name:verifiedProfile.name,pic:verifiedProfile.pic,
    public_id:verifiedProfile.id,win:receipt.win},
    game.id+':confirmed-spin:'+requestId,game.id);
 }
 let deferredCatalog=null;
 function closeGame(){
  gameVersion++;active=null;practice=null;clearWinner();frame.removeAttribute('src');
  if(deferredCatalog){
   displayCards(games,deferredCatalog);
   deferredCatalog=null;
  }
  player.hidden=true;landing.hidden=false;
  document.body.classList.remove('is-playing');
  if(bridge&&!inRoom)loadTopThree().catch(()=>{});
  $('back').hidden=true;notify('');window.scrollTo(0,0);
 }
 function openGame(game){
  if(isPrivateCenter&&bridge&&SHARIKA_HOSTED_GAMES.has(game.id)){
   const roomId=inRoom?(params.get('roomId')||''):'';
   const tableId=params.get('tableId')||'main';
   if(inRoom&&(!/^[A-Za-z0-9_-]{8}$/.test(roomId)||!/^[A-Za-z0-9_-]{1,40}$/.test(tableId))){
    notify('Room session context is missing. Reopen the game from its Sharika room.');return;
   }
   notify('Verifying Sharika account and preparing game…');
   call('POST','/api/v1/center/game-launch-session',{
    game_slug:game.id,...(inRoom?{room_id:roomId,table_id:tableId,game_mode:'room'}:{game_mode:'center'})
   }).then(result=>{
    const legacyTicket=typeof result?.ticket==='string'&&/^[A-Za-z0-9_-]{43}$/.test(result.ticket);
    if(result?.game_slug!==game.id||result?.settlement_enabled!==false||
       !(result?.launch_allowed===true&&result?.play_mode==='preview')&&!legacyTicket)
     throw Error('game_preview_not_authorized');
    openGameFrame(game,result.identity||null);
   }).catch(error=>{
    notify('Game launch verification failed: '+String(error?.message||error).slice(0,120));
   });
   return;
  }
  openGameFrame(game);
 }
 function openGameFrame(game,launchIdentity=null){
  if(game.id==='greedybaby'&&!bridge){location.assign(game.asset);return;}
  gameVersion++;active=game;
  practice=bridge?null:window.createSharikaPractice(game.id);
  landing.hidden=true;player.hidden=false;$('back').hidden=false;
  document.body.classList.add('is-playing');
  $('game-name').textContent=game.name;
  const roomPreview=isPrivateCenter&&inRoom&&SHARIKA_HOSTED_GAMES.has(game.id);
  $('play-label').textContent=roomPreview?'Sharika room preview · No coin settlement':
    bridge?'Cloudflare server · Verified virtual coins':
    'Free browser practice · No wallet or real server settlement';
  $('demo-banner').hidden=!(roomPreview||!bridge);
  if(roomPreview)$('demo-banner').textContent='ROOM PREVIEW · No Sharika Coin bets, debits or payouts';
  $('game-profile').hidden=!verifiedProfile;
  notify('');
  // In-room games use only the existing 65%-tall Android Dialog. The voice
  // room is still visible above it; NEVER start an expanded Android Activity.
  const hostedSlot=game.id==='royal-ace'||game.id==='cleopatra'||game.id==='royal-slots';
  const serverMode=!!bridge||game.id==='royal-ace';
  const params=game.id==='royal-slots'?'mode='+(bridge?'production':'demo'):
    hostedSlot?'mode='+(inRoom?'room':'full')+'&host='+(serverMode?'1':'0'):
    game.id==='greedy-wheel'&&inRoom?'sheet=1':'';
  const separator=params?(game.asset.includes('?')?'&':'?'):'';
  // Recovered game files remain cross-origin and sandboxed from the parent.
  // The first-party games.sharika.app origin receives only its HttpOnly game
  // session cookie; the Firebase token and native bridge stay in this frame.
  const gameAsset=game.id==='greedybaby'?'/games/original-games/greedybaby.html':game.asset;
  // All recovered private-center game assets live on the R2-backed first-party
  // games origin. The separate games-web staging shell is not the legacy asset host.
  const asset=isPrivateCenter?GAME_ASSET_ORIGIN+gameAsset:gameAsset;
  const roomContext=isPrivateCenter&&inRoom?
    (params?'&':'?')+'roomId='+encodeURIComponent(new URLSearchParams(location.search).get('roomId')||'')+
      '&tableId='+encodeURIComponent(new URLSearchParams(location.search).get('tableId')||''):'';
  const identityParams=new URLSearchParams();
  if(isPrivateCenter&&launchIdentity&&typeof launchIdentity==='object'){
   if(launchIdentity.special_id)identityParams.set('special_id',String(launchIdentity.special_id));
   if(launchIdentity.display_id)identityParams.set('display_id',String(launchIdentity.display_id));
   if(launchIdentity.public_id)identityParams.set('public_id',String(launchIdentity.public_id));
   if(launchIdentity.name)identityParams.set('user_name',String(launchIdentity.name));
  }
  const identityContext=identityParams.size?
    ((params||roomContext)?'&':'?')+identityParams.toString():'';
  frame.src=asset+separator+params+roomContext+identityContext+((game.id==='sovera-gaddy'||game.id==='greedy-classic')&&inRoom?
    '#sharika-room':'');
  if(isPrivateCenter&&launchIdentity){
   frame.addEventListener('load',()=>{
    if(active===game&&frame.contentWindow)frame.contentWindow.postMessage({
     source:'sharika-host',type:'sharika:verified-profile',
     profile:{...verifiedUser(),...launchIdentity}
    },GAME_ASSET_ORIGIN);
   },{once:true});
  }
 }
 // System Back first closes the game, then the native Activity.
 window.sharikaPremiumBack=()=>{if(!active)return false;closeGame();return true;};
 $('exit').addEventListener('click',closeGame);
 $('back').addEventListener('click',closeGame);
 search.addEventListener('input',filterCatalog);
 $('app-return').addEventListener('click',()=>{
  if(!bridge){window.history.back();return;}
  // Close only this native Activity. The secure WebViewClient checks the
  // exact app-only scheme and main frame before closing.
  location.href='sharika-app://close';
 });
 window.addEventListener('message',async e=>{
  const game=active;
  // Verify the child iframe's exact expected origin and source window; never
  // trust a child-supplied profile or settlement result.
  if(!game||(isPrivateCenter?e.origin!==GAME_ASSET_ORIGIN:e.origin!=='null')||e.source!==frame.contentWindow)return;
  const m=e.data,version=gameVersion;
  if(!m||typeof m!=='object')return;
  const send=data=>{if(active===game&&version===gameVersion)
    frame.contentWindow?.postMessage(data,'*')};
  if(m.type==='sharika:original-exit'||m.type==='close'&&game.id==='royal-ace'){
   closeGame();return;
  }
  // Ignore iframe-driven full-screen requests. Half-screen mode is native.
  if(m.type==='expand')return;
  if(game.id==='royal-slots'){
   if(m.source!=='sharika-royal-slots')return;
   if(m.type==='close'){closeGame();return;}
   if(!bridge)return; // browser practice runs entirely inside the iframe
   if(m.type==='ready'){
    try{
     const state=await call('GET','/api/v1/royal-slots/state');
     send({source:'sharika-royal-slots-server',type:'init',
       ...addUserToGameState(state),profile:verifiedUser()});
    }catch(error){
     const reason=String(error?.message||error).slice(0,180);
     notify('Royal Slots unavailable: '+reason);
     send({source:'sharika-royal-slots-server',type:'initError',error:reason});
    }
   }else if(m.type==='spin'&&typeof m.id==='string'&&
     /^[A-Za-z0-9_-]{12,100}$/.test(m.id)&&
     Number.isSafeInteger(m.bet)&&m.bet>0&&
     typeof m.freeSpin==='boolean'){
    try{
     // Retry only unknown-commit network errors, with the ORIGINAL idempotent
     // requestId. Reusing this exact ID prevents double wallet deductions.
     const payload={bet:m.bet,requestId:m.id,freeSpin:m.freeSpin};
     const attempt=()=>call('POST','/api/v1/royal-slots/spin',payload);
     let result;
     try{result=await attempt()}
     catch(error){
      const reason=String(error?.message||error);
      const uncertain=/timed out|network_unavailable|firebase_token_unavailable|http_(502|503|504)|temporarily unavailable/i.test(reason);
      if(!uncertain||active!==game||version!==gameVersion)throw error;
      result=await attempt();
     }
     send({source:'sharika-royal-slots-server',type:'spinResult',id:m.id,result});
     if(active===game&&version===gameVersion)
       showSoloSpinWinner(game,{...result,win:result.totalWin},m.id);
    }catch(error){send({source:'sharika-royal-slots-server',
      type:'spinResult',id:m.id,error:String(error?.message||error).slice(0,180)});}
   }
   return;
  }
  const royal=game.id==='royal-ace',cleo=game.id==='cleopatra';
  if(royal||cleo){
   if(royal&&m.source!=='sharika-royal-ace')return;
   const prefix=royal?'/api/v1/royal-ace':'/api/v1/cleopatra';
   const source=royal?{source:'sharika-royal-ace-server'}:{};
   if(m.type==='ready'){
    try{
     const state=await call('GET',prefix+'/state');
     send({type:'init',...source,...addUserToGameState(state)});
    }catch(error){
     send({type:'gameError',...source,error:error.message});
     notify('Game unavailable: '+error.message);
    }
   }else if(m.type==='spin'&&typeof m.id==='string'&&/^[a-zA-Z0-9_-]{12,100}$/.test(m.id)&&
    Number.isSafeInteger(m.bet)&&m.bet>0&&(!royal||typeof m.buy==='boolean')){
    try{
     const result=await call('POST',prefix+'/spin',
      {bet:m.bet,requestId:m.id,...(royal?{buy:m.buy}:{})});
     send({type:'spinResult',id:m.id,...source,...result});
     if(active===game&&version===gameVersion)showSoloSpinWinner(game,result,m.id);
    }catch(error){
     send({type:'spinResult',id:m.id,...source,error:error.message});
    }
   }
   return;
  }
  if(game.id==='greedy-wheel'){
   if(m.source==='greedy-game'&&m.type==='close'){closeGame();return;}
   if(m.type!=='sharika:greedy-request'||!Number.isSafeInteger(m.id)||m.id<1||
    !['state','bet','records'].includes(m.action))return;
   const method=m.action==='bet'?'POST':'GET';
   try{
    const data=await call(method,'/api/v1/greedy-wheel/'+m.action,
     m.action==='bet'?m.body:null);
    send({type:'sharika:greedy-response',id:m.id,ok:true,
     value:m.action==='state'?addUserToGameState(data):data});
    if(m.action==='state'&&active===game&&version===gameVersion)
     showServerWinners(game,data);
   }catch(error){
    send({type:'sharika:greedy-response',id:m.id,ok:false,error:error.message});
   }
   return;
  }
  if(m.type!=='sharika:original-request'||m.game!==game.id||
    !Number.isSafeInteger(m.id)||m.id<1||
    !['state','history','stats','rankings','bet','winners'].includes(m.action))return;
  const method=m.action==='bet'?'POST':'GET';
  if(m.method!==method)return;
  let query='';
  if(m.action==='rankings'&&m.query&&['daily','weekly','monthly'].includes(m.query.period)&&
   ['totalWin','totalBet','profitLoss','winCount'].includes(m.query.metric))
   query='?period='+m.query.period+'&metric='+m.query.metric;
  try{
   const result=await call(method,'/api/v1/original-games/'+game.id+'/'+m.action+query,
    method==='POST'?m.body:null);
   const value=m.action==='state'?addUserToGameState(result):result;
   send({type:'sharika:original-response',id:m.id,ok:true,value});
   if(m.action==='state'&&active===game&&version===gameVersion)
    showServerWinners(game,result);
  }catch(error){
   send({type:'sharika:original-response',id:m.id,ok:false,error:error.message});
  }
 });
 // Poll only authenticated, verified wins; no local RNG or fake banners.
 if(bridge){
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')pollGlobalFoodWinners();});
  setInterval(pollGlobalFoodWinners,6500);
  pollGlobalFoodWinners();
 }
 async function start(){
  try{
   // Safe, independent read operations run concurrently. Game actions
   // still require the verified main-frame native bridge.
   // Profile is optional for DRAWING game cards; each real wager is still
   // authenticated by the native bridge and verified D1 API. An intermittent
   // profile request must not blank the entire Game Center catalogue.
   const profileTask=bridge?refreshProfile().catch(error=>{
     console.warn('Sharika game profile refresh delayed:',String(error?.message||error));
   }):Promise.resolve();
   // Start independent entitlement lookup in parallel with the public
   // catalog and optional profile. Wagers still require this authenticated
   // manifest, but avatars never hold up the game list.
   const manifestTask=bridge?call('GET','/api/v1/center/manifest')
     .then(value=>({ok:true,value}),error=>({ok:false,error})):null;
   const response=await fetch('/api/catalog',{cache:'no-store'});
   if(!response.ok)throw Error('Catalog unavailable');
   const data=await response.json();games=Array.isArray(data.games)?data.games:[];
   // Public free-practice hosting has no private member manifest endpoint.
   // Requesting it unconditionally made EVERY public game card disappear.
   // Private center visibility is still fail-closed and checked again by the
   // authenticated /api/v1/center/manifest before any real game is listed.
   const privateHost=isPrivateCenter;
   const centerLink=$('private-center-link');
   if(centerLink)centerLink.hidden=true;
   if(privateHost){
     // Optional website navigation is not allowed to delay main game cards.
     void (async()=>{
       try{
         const sectionResponse=await fetch('/api/center/manifest',{
           cache:'no-store',credentials:'same-origin'
         });
         if(sectionResponse.ok){
           const sections=await sectionResponse.json();
           if(centerLink)centerLink.hidden=!((
             (sections.rankings||[]).length||
             (sections.events||[]).length||(sections.modules||[]).length));
         }
       }catch(error){
         console.warn('Sharika member sections unavailable:',String(error?.message||error));
       }
     })();
   }
   if(!bridge){
    // The recovered 37 titles are private Sharika-room games only. Never
    // expose them through the public browser-practice catalogue or its demo wallet.
    games=games.filter(game=>game.requiresSharikaCoins!==true);
    // This authenticated PRIVATE site never offers unverified practice
    // results or a simulated wallet in place of actual Sharika gameplay.
    if(location.hostname.startsWith('sharika-private-center-')){
      // Keep the private catalog visible in a browser/WebView without the
      // native bridge, but never make any private game launchable there.
      displayCards(games,new Set());
      status.hidden=false;
      status.textContent='Games are listed. Open in the signed-in Sharika Android app to play.';
      const notice=$('notice');if(notice)notice.hidden=true;
      if(browserNote)browserNote.hidden=true;
      $('game-count').textContent=games.length+' games';
      toolbarCount.textContent='App required';
      return;
    }
    status.textContent='Free browser demo · virtual coins only';
    browserNote.hidden=true;
    displayCards(games,new Set(games.map(g=>g.id)));
    $('game-count').textContent=games.length+' games';
    toolbarCount.textContent=games.length+' Games';
    return;
   }
   // Only the native-bridge authenticated app manifest can authorize
   // games. Profile images and optional navigation never authorize wagers.
   // Games remain hidden until this manifest confirms publication.
   const manifestResult=await manifestTask;
   if(!manifestResult?.ok)throw manifestResult?.error||Error('game_manifest_unavailable');
   const result=manifestResult.value;
   const manifestGames=Array.isArray(result.games)?result.games:[];
   const visible=new Set(manifestGames.map(x=>x.id));
   const launchable=new Set(manifestGames.filter(x=>x.enabled===true&&!x.coming_soon).map(x=>x.id));
   const comingSoon=new Set(manifestGames.filter(x=>x.coming_soon===true).map(x=>x.id));
   games=games.filter(x=>visible.has(x.id));
   if(isPrivateCenter&&inRoom&&bridge&&params.has('game')){
    const requested=games.find(game=>game.id===params.get('game'));
    const url=new URL(location.href);
    url.searchParams.delete('game');
    history.replaceState(null,'',url);
    if(requested){
     deferredCatalog=visible;
     openGame(requested);
    }
   }
   if(!deferredCatalog)displayCards(games,launchable,comingSoon);
   loadTopThree().catch(()=>{});
   $('game-count').textContent=games.length+' games';
   toolbarCount.textContent=games.length+' Games';
   status.textContent=launchable.size+' games ready · '+comingSoon.size+' coming soon';
   // Do not show diagnostic text over the gameplay UI.
   status.hidden=appSurface&&games.length>0;
  }catch(error){
   status.hidden=false;
   status.textContent='Could not verify game access: '+error.message;
   $('game-count').textContent='Unavailable';
   toolbarCount.textContent='Unavailable';
   displayCards(games,new Set());
  }
 }
 start();
})();
