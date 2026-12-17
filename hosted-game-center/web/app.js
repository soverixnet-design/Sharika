/* Sharika hosted Game Center. Site JS has NO Firebase token. Only the
 * main-frame, origin-scoped Android message bridge can invoke D1 APIs.
 * Game iframes have opaque origins and cannot access that bridge. */
(()=>{'use strict';
 const $=id=>document.getElementById(id);
 const bridge=window.SharikaGameBridge||null;
 const params=new URLSearchParams(location.search);
 const inRoom=params.get('view')==='room';
 const roomId=params.get('room_id')||'';
 const hasRoomContext=inRoom&&/^[A-Za-z0-9_-]{8}$/.test(roomId);
 const multiplayerGames=new Set(['star-ludo-1','star-ludo-2','star-ludo-3','star-domino-1','star-domino-2','star-domino-3','star-jackaroo-1','star-jackaroo-2','star-jackaroo-3']);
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
 const GAME_ASSET_ORIGIN=IS_PROD_HOST?'https://sharika-games-web-production.soverixnet.workers.dev':'https://sharika-games-web-staging.soverixnet.workers.dev';
 const isPrivateCenter=location.hostname.startsWith('sharika-private-center-');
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
  'greedy-classic':'NEW','jackpot-fruit':'NEW',
  'star-ludo-1':'NEW','star-domino-1':'NEW','star-jackaroo-1':'NEW'};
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
  return {id,publicId:String(data.public_id||id),name,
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
  return {id:verifiedProfile.publicId,public_id:verifiedProfile.publicId,
    display_id:verifiedProfile.id,name:verifiedProfile.name,
    avatar:verifiedProfile.pic,pic:verifiedProfile.pic};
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
 function displayCards(catalog,enabled){
  all.replaceChildren();
  for(const g of catalog){
   if(!/^[a-z-]+$/.test(g.id)||!/^\/games\/[a-z0-9/_?=.&-]+$/.test(g.asset))continue;
   const usable=!bridge||enabled.has(g.id);
   const button=document.createElement('button');
   button.type='button';button.className='tile';button.disabled=!usable;
   button.dataset.badge=badges[g.id]||'';
   button.dataset.search=[g.name,shortNames[g.id]||'',g.category||''].join(' ').toLocaleLowerCase('en');
   const visibleName=compact(g.name,g.id);
   button.setAttribute('aria-label',visibleName+(usable?' · Play':' · Unavailable'));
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
    ribbon.className='badge-ribbon'+(badges[g.id]==='HOT'?' hot':'');
    ribbon.textContent=badges[g.id];art.append(ribbon);
   }
   const meta=document.createElement('span');meta.className='meta';
   const title=document.createElement('b');title.textContent=visibleName;
   const subtitle=document.createElement('small');
   subtitle.textContent=bridge
    ?usable?g.category+' · Server Game':'Unavailable in this build'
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
 async function openGame(game,matchContext){
  if(multiplayerGames.has(game.id)&&!matchContext){showBoardGameActions(game);return;}
  if(game.id==='greedybaby'&&!bridge){location.assign(game.asset);return;}
  gameVersion++;const version=gameVersion;active=game;
  practice=bridge?null:window.createSharikaPractice(game.id);
  landing.hidden=true;player.hidden=false;$('back').hidden=false;
  document.body.classList.add('is-playing');
  $('game-name').textContent=game.name;
  $('play-label').textContent=bridge?'Cloudflare server · Verified virtual coins':
    'Free browser practice · No wallet or real server settlement';
  $('demo-banner').hidden=!!bridge;
  $('game-profile').hidden=!verifiedProfile;
  notify('');
  const hostedSlot=game.id==='royal-ace'||game.id==='cleopatra'||game.id==='royal-slots';
  const serverMode=!!bridge||game.id==='royal-ace';
  const params=game.id==='royal-slots'?'mode='+(bridge?'production':'demo'):
    hostedSlot?'mode='+(inRoom?'room':'full')+'&host='+(serverMode?'1':'0'):
    game.id==='greedy-wheel'&&inRoom?'sheet=1':'';
  const separator=params?(game.asset.includes('?')?'&':'?'):'';
  if(matchContext){
   try{
    if(!bridge||!matchContext.match_id)throw Error('Shared match details unavailable');
    const sourceType=String(matchContext.source_type||'');
    const launch=await call('POST','/api/v1/center/game-launch-session',{
     game_slug:game.id,room_id:sourceType==='room'?roomId:'',
     table_id:String(matchContext.table_id||''),game_mode:sourceType==='room'?'room':'center',
     match_id:String(matchContext.match_id)
    });
    if(active!==game||version!==gameVersion)return;
    if(!launch?.launch_allowed||launch.launch_path!=='/games/'+game.id+'/index.html')
      throw Error('Game table launch was not authorized');
    const target=new URL(launch.launch_path,location.origin);
    target.searchParams.set('match_id',String(launch.match_id));
    target.searchParams.set('table_id',String(launch.table_id));
    target.searchParams.set('game_mode',String(launch.game_mode));
    if(launch.room_id)target.searchParams.set('room_id',String(launch.room_id));
    frame.src=target.href;
   }catch(error){
    if(active===game&&version===gameVersion){
     notify('Could not join the shared table: '+String(error?.message||error).slice(0,160));
     closeGame();
    }
   }
   return;
  }
  const gameAsset=game.id==='greedybaby'?'/games/original-games/greedybaby.html':game.asset;
  const asset=isPrivateCenter?GAME_ASSET_ORIGIN+gameAsset:gameAsset;
  frame.src=asset+separator+params+((game.id==='sovera-gaddy'||game.id==='greedy-classic')&&inRoom?
    '#sharika-room':'');
 }
 function showBoardGameActions(game){
  if(!bridge){notify('Open Sharika Game Center in the app to play multiplayer.');return;}
  $('sh-board-match-modal')?.remove();
  const overlay=document.createElement('div');overlay.id='sh-board-match-modal';
  overlay.setAttribute('role','dialog');overlay.setAttribute('aria-modal','true');
  overlay.setAttribute('aria-label',game.name+' multiplayer options');
  overlay.style.cssText='position:fixed;inset:0;z-index:10000;display:grid;place-items:center;padding:18px;background:#020b09dd';
  const panel=document.createElement('section');
  panel.style.cssText='width:min(440px,100%);max-height:82dvh;overflow:auto;border:1px solid #c9a45f;border-radius:20px;padding:18px;background:linear-gradient(155deg,#123c31,#061c17);color:#fff;box-shadow:0 18px 55px #000b';
  const heading=document.createElement('h2');heading.textContent='🎮 '+game.name;
  heading.style.cssText='margin:0 0 8px;color:#ffe4a0;font-size:20px';
  const intro=document.createElement('p');intro.textContent='Play against another Sharika member or send an invitation to a friend.';
  intro.style.cssText='font-size:13px;line-height:1.5;opacity:.9';
  const status=document.createElement('p');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
  status.style.cssText='font-size:13px;min-height:20px;color:#ffe4a0';
  const actions=document.createElement('div');actions.style.cssText='display:grid;grid-template-columns:1fr 1fr;gap:8px';
  const makeButton=(label)=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.style.cssText='padding:12px 8px;border:1px solid #d5b16b;border-radius:12px;background:#214c3d;color:#fff;font-weight:800';return b;};
  const random=makeButton('🎲 Play Random'),invite=makeButton(hasRoomContext?'👥 Invite Room Member':'💌 Invite Friend');
  const close=makeButton('Close');close.style.gridColumn='1/-1';close.style.background='#142a24';
  const people=document.createElement('div');people.style.cssText='display:grid;gap:7px;margin-top:12px';
  actions.append(random,invite,close);panel.append(heading,intro,status,actions,people);overlay.append(panel);document.body.append(overlay);
  let queueId='',pollTimer=null,searching=false,disposed=false;
  const clean=()=>{disposed=true;if(pollTimer!==null)clearTimeout(pollTimer);overlay.remove();};
  const cancel=async()=>{
   if(!queueId||!searching)return;
   searching=false;if(pollTimer!==null)clearTimeout(pollTimer);
   try{await call('DELETE','/api/v1/game-matchmaking/queue/'+encodeURIComponent(queueId));}catch(_){}
  };
  const finishMatch=async state=>{
   searching=false;if(pollTimer!==null)clearTimeout(pollTimer);
   clean();
   await openGame(game,{match_id:state.match_id,table_id:state.table_id,source_type:'random'});
  };
  const poll=async()=>{
   if(disposed||!searching||!queueId)return;
   try{
    const state=await call('GET','/api/v1/game-matchmaking/queue/'+encodeURIComponent(queueId));
    if(disposed||!searching)return;
    if(state.status==='matched'&&state.match_id){await finishMatch(state);return;}
    if(state.status==='timed_out'||state.status==='cancelled'){
     searching=false;status.textContent=state.status==='timed_out'?'No opponent found. Search timed out.':'Search cancelled.';
     random.disabled=false;invite.disabled=false;return;
    }
    status.textContent='Searching for an opponent…';
   }catch(error){status.textContent='Search connection issue: '+String(error?.message||error).slice(0,120);}
   if(searching&&!disposed)pollTimer=setTimeout(poll,1400);
  };
  random.onclick=async()=>{
   random.disabled=true;invite.disabled=true;status.textContent='Connecting to matchmaking…';
   try{
    const result=await call('POST','/api/v1/game-matchmaking/queue',{
     game_slug:game.id,request_id:crypto.randomUUID().replace(/-/g,''),timeout_seconds:60
    });
    queueId=String(result.queue_id||'');
    if(result.status==='matched'&&result.match_id){await finishMatch(result);return;}
    if(!queueId)throw Error('Queue ID missing');
    searching=true;status.textContent='Searching for an opponent…';
    invite.hidden=true;random.textContent='Searching…';close.textContent='Cancel search';
    pollTimer=setTimeout(poll,700);
   }catch(error){random.disabled=false;invite.disabled=false;status.textContent='Could not start search: '+String(error?.message||error).slice(0,150);}
  };
  close.onclick=async()=>{await cancel();clean();};
  invite.onclick=async()=>{
   invite.disabled=true;random.disabled=true;people.replaceChildren();status.textContent='Loading invite recipients…';
   try{
    let recipients=[];
    if(hasRoomContext){
     const result=await call('GET','/api/v1/rooms/'+roomId+'/members');
     recipients=(result.members||[]).map(item=>({
      public_id:item.sharika_users?.public_id,name:item.sharika_users?.name||'Room member'
     }));
    }else{
     const result=await call('GET','/api/v1/follows');
     recipients=(result.following||[]).filter(item=>item.follows_me).map(item=>({
      public_id:item.public_id,name:item.name||'Friend'
     }));
    }
    const unique=new Map();
    for(const person of recipients){
     if(!/^[0-9]{8}$/.test(String(person.public_id||'')))continue;
     if(verifiedProfile?.publicId===person.public_id)continue;
     unique.set(person.public_id,person);
    }
    people.replaceChildren();
    if(!unique.size){status.textContent=hasRoomContext?'No other active room members found.':'No mutual-follow friends available.';}
    for(const person of unique.values()){
     const button=makeButton('Invite '+person.name+' · '+person.public_id);
     button.style.textAlign='left';button.onclick=async()=>{
      button.disabled=true;status.textContent='Sending invitation to Messages…';
      try{
       await call('POST','/api/v1/game-invites',{
        game_slug:game.id,source_type:hasRoomContext?'room':'friend',
        target_public_id:person.public_id,room_id:hasRoomContext?roomId:'',
        table_id:'main',request_id:crypto.randomUUID().replace(/-/g,'')
       });
       status.textContent='Invitation sent to '+person.name+' in Messages.';
       button.textContent='Sent ✓';
      }catch(error){status.textContent='Could not send invite: '+String(error?.message||error).slice(0,150);button.disabled=false;}
     };
     people.append(button);
    }
    invite.hidden=true;status.textContent=unique.size?'Select a member to send the invitation.':status.textContent;
   }catch(error){status.textContent='Could not load invite recipients: '+String(error?.message||error).slice(0,150);invite.disabled=false;random.disabled=false;}
  };
  overlay.addEventListener('click',event=>{if(event.target===overlay)void cancel().then(clean);});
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
  // Each child iframe has a sandboxed, opaque origin. Verify actual message
  // source window and never interpret untrusted child-supplied profile/win.
  if(!game||e.origin!=='null'||e.source!==frame.contentWindow)return;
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
    // This authenticated PRIVATE site never offers unverified practice
    // results or a simulated wallet in place of actual Sharika gameplay.
    if(location.hostname.startsWith('sharika-private-center-')){
      games=[];
      displayCards(games,new Set());
      status.hidden=false;
      status.textContent='Open games inside the signed-in Sharika Android app.';
      const notice=$('notice');if(notice)notice.hidden=true;
      if(browserNote)browserNote.hidden=true;
      $('game-count').textContent='0 games';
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
   const visible=new Set((result.games||[]).map(x=>x.id));
   games=games.filter(x=>visible.has(x.id));
   if(isPrivateCenter&&bridge&&params.has('game')){
    const requested=games.find(game=>game.id===params.get('game'));
    const matchId=params.get('match_id')||'';
    const tableId=params.get('table_id')||'';
    const sourceType=params.get('source_type')||'';
    const matchContext=/^[A-Za-z0-9_-]{12,120}$/.test(matchId)&&
      /^[A-Za-z0-9_-]{1,40}$/.test(tableId)&&['friend','random','room'].includes(sourceType)
      ?{match_id:matchId,table_id:tableId,source_type:sourceType}:null;
    const url=new URL(location.href);
    for(const key of ['game','match_id','table_id','source_type'])url.searchParams.delete(key);
    history.replaceState(null,'',url);
    if(requested){
     deferredCatalog=visible;
     if(matchContext)openGame(requested,matchContext);
     else if(inRoom)openGame(requested);
    }
   }
   if(!deferredCatalog)displayCards(games,visible);
   loadTopThree().catch(()=>{});
   $('game-count').textContent=games.length+' games';
   toolbarCount.textContent=games.length+' Games';
   status.textContent=games.length?'Published games ready':'No games are published for this account.';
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
).test(launch.launch_path))
      throw Error('Game table launch was not authorized');
    const target=new URL(launch.launch_path,location.origin);
    target.searchParams.set('match_id',String(launch.match_id));
    target.searchParams.set('table_id',String(launch.table_id));
    target.searchParams.set('game_mode',String(launch.game_mode));
    if(launch.room_id)target.searchParams.set('room_id',String(launch.room_id));
    frame.src=target.href;
   }catch(error){
    if(active===game&&version===gameVersion){
     notify('Could not join the shared table: '+String(error?.message||error).slice(0,160));
     closeGame();
    }
   }
   return;
  }
  const gameAsset=game.id==='greedybaby'?'/games/original-games/greedybaby.html':game.asset;
  const asset=isPrivateCenter?GAME_ASSET_ORIGIN+gameAsset:gameAsset;
  frame.src=asset+separator+params+((game.id==='sovera-gaddy'||game.id==='greedy-classic')&&inRoom?
    '#sharika-room':'');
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
  // Each child iframe has a sandboxed, opaque origin. Verify actual message
  // source window and never interpret untrusted child-supplied profile/win.
  if(!game||e.origin!=='null'||e.source!==frame.contentWindow)return;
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
    // This authenticated PRIVATE site never offers unverified practice
    // results or a simulated wallet in place of actual Sharika gameplay.
    if(location.hostname.startsWith('sharika-private-center-')){
      games=[];
      displayCards(games,new Set());
      status.hidden=false;
      status.textContent='Open games inside the signed-in Sharika Android app.';
      const notice=$('notice');if(notice)notice.hidden=true;
      if(browserNote)browserNote.hidden=true;
      $('game-count').textContent='0 games';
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
   const visible=new Set((result.games||[]).map(x=>x.id));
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
   if(!deferredCatalog)displayCards(games,visible);
   loadTopThree().catch(()=>{});
   $('game-count').textContent=games.length+' games';
   toolbarCount.textContent=games.length+' Games';
   status.textContent=games.length?'Published games ready':'No games are published for this account.';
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
