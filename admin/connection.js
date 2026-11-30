/* Sharika Cloudflare D1 staging admin connector.
 * Preserves the supplied 3D admin layout. Firebase verifies identity;
 * Cloudflare D1 checks the explicit admin role on EVERY request.
 * Only verified Super Admin user-status and gift catalog edits are enabled.
 * No money, betting, or live voice modifications.
 */
(function () {
  'use strict';
  const API = window.location.origin;
  const FIREBASE_KEY = "AIzaSyAuKw-SVccI_bN4GSC6tOEC1yUm6lkBxQA";
  const SESSION_KEY = 'sharika_admin_firebase_staging_v1';
  const FIREBASE_PROJECT='sharika-voice-chat-app';
  const STAFF_SCOPES={
    view_users:'View users',view_rooms:'View rooms',
    view_sellers:'View seller records',view_ledger:'View wallet ledger',
    support_reply:'Support inbox and reply',coin_recharge:'Credit user coins'
  };
  const NAV_ALL=(window.NAV||[]).slice();
  NAV_ALL.splice(NAV_ALL.findIndex(item=>item[0]==='rooms')+1,0,['clubControl','🏛️','Club Management']);
  if(!NAV_ALL.some(item=>item[0]==='privateCenter')){
    const idx=NAV_ALL.findIndex(item=>item[0]==='games');
    NAV_ALL.splice(idx<0?NAV_ALL.length:idx+1,0,
      ['privateCenter','🔐','Private Center · Publish / Hide']);
  }
  if(!NAV_ALL.some(item=>item[0]==='playTesters')){
    const idx=NAV_ALL.findIndex(item=>item[0]==='users');
    NAV_ALL.splice(idx<0?NAV_ALL.length:idx+1,0,
      ['playTesters','🧪','Play Closed-Test Users']);
  }
  if(!NAV_ALL.some(item=>item[0]==='countryManager')){
    const idx=NAV_ALL.findIndex(item=>item[0]==='rooms');
    NAV_ALL.splice(idx<0?NAV_ALL.length:idx+1,0,
      ['countryManager','🌍','Country Management']);
  }
  if(!NAV_ALL.some(item=>item[0]==='roomBanners')){
    const idx=NAV_ALL.findIndex(item=>item[0]==='banners');
    NAV_ALL.splice(idx<0?NAV_ALL.length:idx+1,0,
      ['roomBanners','🖼️','In-room Game & Event Banners']);
  }
  if(!NAV_ALL.some(item=>item[0]==='cosmetics')){
    const idx=NAV_ALL.findIndex(item=>item[0]==='gifts');
    NAV_ALL.splice(idx<0?NAV_ALL.length:idx+1,0,
      ['cosmetics','✨','Frames, Entry & Name Tags']);
  }
  if(!NAV_ALL.some(item=>item[0]==='luckyBox')){
    const idx=NAV_ALL.findIndex(item=>item[0]==='lucky');
    NAV_ALL.splice(idx<0?NAV_ALL.length:idx+1,0,
      ['luckyBox','🎁','Free Lucky Box · 2 Hours']);
  }
  if(!NAV_ALL.some(item=>item[0]==='coinEnvelope')){
    const idx=NAV_ALL.findIndex(item=>item[0]==='luckyBox');
    NAV_ALL.splice(idx<0?NAV_ALL.length:idx+1,0,
      ['coinEnvelope','🧧','Coin Lucky Bag · Staging']);
  }
  if(!NAV_ALL.some(item=>item[0]==='premium')){
    const idx=NAV_ALL.findIndex(item=>item[0]==='cosmetics');
    NAV_ALL.splice(idx<0?NAV_ALL.length:idx+1,0,
      ['premium','👑','VIP / SVIP / Noble']);
  }
  if(!NAV_ALL.some(item=>item[0]==='bonds')){
    const idx=NAV_ALL.findIndex(item=>item[0]==='premium');
    NAV_ALL.splice(idx<0?NAV_ALL.length:idx+1,0,
      ['bonds','💞','CP Ranking, Rewards & Gifts']);
  }
  if(!NAV_ALL.some(item=>item[0]==='specialIds')){
    const idx=NAV_ALL.findIndex(item=>item[0]==='premium');
    NAV_ALL.splice(idx<0?NAV_ALL.length:idx+1,0,
      ['specialIds','💎','Special IDs']);
  }
  if(!NAV_ALL.some(item=>item[0]==='opening')){
    const idx=NAV_ALL.findIndex(item=>item[0]==='rank');
    NAV_ALL.splice(idx<0?NAV_ALL.length:idx+1,0,
      ['opening','🏆','7 Day Opening Screen']);
  }
  if(!NAV_ALL.some(item=>item[0]==='profileDesigner')){
    const idx=NAV_ALL.findIndex(item=>item[0]==='specialIds');
    NAV_ALL.splice(idx<0?NAV_ALL.length:idx+1,0,
      ['profileDesigner','🖼️','Live Profile Designer']);
  }
  // Retire the Family navigation without deleting any historic Family data.
  const historicFamilyIndex=NAV_ALL.findIndex(item=>item[0]==='family');
  if(historicFamilyIndex>=0)NAV_ALL.splice(historicFamilyIndex,1);
  if(!NAV_ALL.some(item=>item[0]==='agency')){
    const idx=NAV_ALL.findIndex(item=>item[0]==='events');
    NAV_ALL.splice(idx<0?NAV_ALL.length:idx+1,0,
      ['agency','👑','BD · Agency · Host']);
  }
  if(!NAV_ALL.some(item=>item[0]==='musicLibrary')){
    const idx=NAV_ALL.findIndex(item=>item[0]==='rooms');
    NAV_ALL.splice(idx<0?NAV_ALL.length:idx+1,0,
      ['musicLibrary','🎵','Room Music Library']);
  }
  const menuGroups = [
    ['Overview', ['dash', 'analytics']],
    ['Users & Support', ['users', 'playTesters', 'support', 'mod']],
    ['Finance', ['rech', 'sellers', 'ledger', 'money', 'store', 'promo']],
    ['Rooms & Clubs', ['rooms', 'clubControl', 'countryManager', 'musicLibrary', 'themes', 'roomBanners', 'rr']],
    ['Gifts & VIP', ['gifts', 'lucky', 'cosmetics', 'premium', 'levels', 'md', 'specialIds', 'profileDesigner', 'bonds']],
    ['Games & Events', ['games', 'privateCenter', 'events', 'luckyBox', 'coinEnvelope', 'winb', 'rank']],
    ['Agency & Hosts', ['agency']],
    ['App Settings', ['config', 'push', 'banners', 'flags', 'daily', 'opening', 'legal']],
    ['System & Security', ['system', 'serverManager', 'operations', 'admins', 'audit']],
  ];
  function groupMenu(items) {
    const pages = new Map(items.filter(item => item[0]).map(item => [item[0], item]));
    const groups = menuGroups.flatMap(([label, ids]) => {
      const links = ids.filter(id => pages.has(id)).map(id => {
        const item = pages.get(id);
        pages.delete(id);
        return item;
      });
      return links.length ? [[0, 0, label], ...links] : [];
    });
    return [...groups, ...pages.values()];
  }
  const allowedStaffPage={
    dash:null,users:'view_users',rooms:'view_rooms',sellers:'view_sellers',
    ledger:'view_ledger',support:'support_reply',rech:'coin_recharge'
  };
  let pendingAdminCredit=null;
  let session = null;
  let role = null;
  let identity = null;
  const byId = id => document.getElementById(id);
  const esc = input => String(input == null ? '' : input).replace(/[&<>"']/g,
    c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fmt = n => Number(n || 0).toLocaleString('en-US');
  const card = (title, body) => '<div class="card"><h3>'+esc(title)+'</h3><p class="n">'+esc(body)+'</p></div>';
  function note(message) { if (window.toast) window.toast(message); }
  function save(next) {
    session = next;
    if (next) sessionStorage.setItem(SESSION_KEY,JSON.stringify(next));
    else sessionStorage.removeItem(SESSION_KEY);
  }
  try {
    const cached = JSON.parse(sessionStorage.getItem(SESSION_KEY) || 'null');
    if (cached && cached.idToken && cached.refreshToken) session = cached;
  } catch (_) { save(null); }
  async function firebase(path, body, form) {
    const response = await fetch('https://'+(form ? 'securetoken' : 'identitytoolkit')+
      '.googleapis.com/v1/'+path+'?key='+encodeURIComponent(FIREBASE_KEY), {
        method:'POST', headers:{'content-type':form ? 'application/x-www-form-urlencoded' : 'application/json'},
        body:form ? new URLSearchParams(body).toString() : JSON.stringify(body)
      });
    const data = await response.json().catch(()=>({}));
    if (!response.ok) throw new Error(data.error?.message || 'Firebase sign-in unavailable');
    return data;
  }
  async function idToken() {
    if (!session) throw new Error('Sign in first');
    if (session.expiresAt > Date.now() + 90_000) return session.idToken;
    const data = await firebase('token', {grant_type:'refresh_token',
      refresh_token:session.refreshToken}, true);
    save({ idToken:data.id_token,refreshToken:data.refresh_token,
      expiresAt:Date.now()+Math.max(300,Number(data.expires_in || 3600))*1000,
      email:session.email });
    return session.idToken;
  }
  async function api(method, path, body) {
    const jwt = await idToken();
    const response = await fetch(API+'/api/v1/admin/'+path,{
      method, headers:{authorization:'Bearer '+jwt,accept:'application/json',
        ...(body === undefined ? {} : {'content-type':'application/json'})},
      body:body === undefined ? undefined : JSON.stringify(body),
      cache:'no-store'
    });
    const data = await response.json().catch(()=>({}));
    if (!response.ok) throw new Error(data.error || 'Admin service unavailable');
    return data;
  }
  function mediaStudio(prefix){
    return '<div class="card"><h3>🎬 Media Studio · Video, Frame, Entry & Sound</h3>'+
      '<p class="n">Upload your own licensed MP4/WebM video, PNG/JPEG/WebP image or MP3/M4A/OGG sound (25 MB maximum). '+
      'Choose an optional destination or copy the HTTPS link into any catalogue item. '+
      'Videos may contain their own music.</p>'+
      '<div class="row"><input class="field" type="file" id="'+prefix+'-file" '+
      'accept="image/png,image/jpeg,image/webp,video/mp4,video/webm,audio/mpeg,audio/mp4,audio/ogg">'+
      '<select class="field" id="'+prefix+'-target" aria-label="Apply uploaded media to"></select>'+
      '<button type="button" class="btn s" id="'+prefix+'-upload">Upload Media</button></div>'+
      '<div id="'+prefix+'-preview" style="margin:10px 0;max-width:350px"></div>'+
      '<label>Uploaded HTTPS media URL<input class="field" id="'+prefix+'-result" '+
      'readonly aria-label="Uploaded media URL"></label>'+
      '<button class="btn s" type="button" id="'+prefix+'-copy">Copy URL</button>'+
      '<p class="n" id="'+prefix+'-status" role="status"></p></div>';
  }
  function removeMediaBackground(pixels, key, strength) {
    for(let i=0;i<pixels.length;i+=4){
      const red=pixels[i],green=pixels[i+1],blue=pixels[i+2];
      const score=key==='green'
        ? Math.min(green-60,green-Math.max(red,blue))
        : 64-Math.max(red,green,blue);
      const threshold=55-strength*.6;
      const removed=Math.max(0,Math.min(1,(score-threshold)/16));
      pixels[i+3]=Math.round(pixels[i+3]*(1-removed));
    }
  }

  function mediaImageEditor(preview,status) {
    const editor=document.createElement('fieldset');
    editor.hidden=true;
    editor.innerHTML='<legend>Image editing · exports a still PNG</legend>'+
      '<label><input type="checkbox" data-edit> Apply edits to upload</label>'+
      '<div class="row"><label>Remove background <select data-key>'+
      '<option value="">Keep original</option><option value="green">Green screen</option>'+
      '<option value="black">Black screen</option></select></label>'+
      '<label>Removal strength <input type="range" min="1" max="100" value="50" data-strength></label>'+
      '<label>Size preset <select data-size><option value="original">Original ratio</option>'+
      '<option value="512:512">Frame · 512 × 512</option><option value="256:256">Medal · 256 × 256</option>'+
      '<option value="512:512">Gift icon · 512 × 512</option><option value="720:1280">Room effect · 720 × 1280</option>'+
      '</select></label></div>'+
      '<div class="row"><label>Zoom <input type="range" min="50" max="160" value="100" data-zoom></label>'+
      '<label>Left / right <input type="range" min="-40" max="40" value="0" data-x></label>'+
      '<label>Up / down <input type="range" min="-40" max="40" value="0" data-y></label></div>'+
      '<p class="n">Compare the preview before uploading. Black removal also affects dark parts of the artwork.</p>';
    preview.before(editor);
    const field=name=>editor.querySelector('[data-'+name+']');
    const canvas=document.createElement('canvas');
    canvas.setAttribute('aria-label','Edited image preview');
    canvas.style.cssText='display:block;width:auto;max-width:100%;max-height:65vh;object-fit:contain';
    let image=null;
    function draw(){
      if(!image?.naturalWidth||!field('edit').checked)return;
      const preset=field('size').value;
      const scale=Math.min(1,1280/Math.max(image.naturalWidth,image.naturalHeight));
      const [width,height]=preset==='original'
        ? [Math.max(1,Math.round(image.naturalWidth*scale)),Math.max(1,Math.round(image.naturalHeight*scale))]
        : preset.split(':').map(Number);
      canvas.width=width;canvas.height=height;
      const ctx=canvas.getContext('2d',{willReadFrequently:true});
      if(!ctx)throw new Error('Image editing is unavailable on this device.');
      const fit=Math.min(width/image.naturalWidth,height/image.naturalHeight)*Number(field('zoom').value)/100;
      const w=image.naturalWidth*fit,h=image.naturalHeight*fit;
      ctx.drawImage(image,(width-w)/2+width*Number(field('x').value)/100,
        (height-h)/2+height*Number(field('y').value)/100,w,h);
      if(field('key').value){
        const data=ctx.getImageData(0,0,width,height);
        removeMediaBackground(data.data,field('key').value,Number(field('strength').value));
        ctx.putImageData(data,0,0);
      }
      preview.replaceChildren(canvas);
      status.textContent='Edited preview · '+width+' × '+height+' · transparent PNG on upload';
    }
    function redraw(){
      try{
        if(field('edit').checked)draw();
        else if(image)preview.replaceChildren(image);
      }catch(error){status.textContent=error.message;}
    }
    editor.addEventListener('input',redraw);
    return {
      select(player){
        image=player;
        field('edit').checked=false;
        editor.hidden=!player;
        if(!player)return;
        player.addEventListener('load',()=>{
          if(image!==player)return;
          status.textContent='Original image · '+player.naturalWidth+' × '+player.naturalHeight;
          redraw();
        },{once:true});
      },
      async prepare(original){
        if(!image||!field('edit').checked)return original;
        if(!image.naturalWidth)throw new Error('Wait for the image preview to load.');
        draw();
        const png=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
        if(!png)throw new Error('Could not export the edited PNG.');
        return png;
      },
    };
  }

  function wireMediaStudio(prefix,targets){
    const file=byId(prefix+'-file'),preview=byId(prefix+'-preview');
    const select=byId(prefix+'-target'),result=byId(prefix+'-result');
    const status=byId(prefix+'-status'),button=byId(prefix+'-upload');
    if(!file)return;
    select.innerHTML='<option value="">Copy link only</option>'+targets.map(([id,label])=>
      '<option value="'+esc(id)+'">'+esc(label)+'</option>').join('');
    const mode=document.createElement('select');
    mode.setAttribute('aria-label','Preview background');
    mode.innerHTML='<option value="check">Checkerboard</option><option value="dark">Dark room</option><option value="light">Light room</option>';
    preview.before(mode);
    preview.style.cssText='width:min(100%,350px);display:grid;place-items:center;overflow:hidden;border-radius:8px';
    mode.onchange=()=>{
      preview.style.background=mode.value==='check'
        ? 'repeating-conic-gradient(#aaa 0 25%, #eee 0 50%) 0/20px 20px'
        : mode.value==='dark'?'#171824':'#eee';
    };
    mode.onchange();
    const editor=mediaImageEditor(preview,status);
    const videoControls=document.createElement('fieldset');
    videoControls.hidden=true;
    videoControls.style.minWidth='0';
    videoControls.innerHTML='<legend>Video preview</legend>'+
      '<label>Preview size <output>100%</output><input type="range" min="25" max="100" value="100" aria-label="Video preview size"></label>'+
      '<button class="btn s" type="button">Play with sound</button>'+
      '<p class="n" role="status">Preview controls keep the original video and sound on upload.</p>';
    preview.before(videoControls);
    const videoSize=videoControls.querySelector('input');
    const videoSizeLabel=videoControls.querySelector('output');
    const playWithSound=videoControls.querySelector('button');
    const videoStatus=videoControls.querySelector('[role="status"]');
    let video=null;
    function resizeVideoPreview(){
      videoSizeLabel.textContent=videoSize.value+'%';
      if(video)video.style.width=videoSize.value+'%';
    }
    videoSize.oninput=resizeVideoPreview;
    playWithSound.onclick=async()=>{
      const selected=video;
      if(!selected)return;
      selected.defaultMuted=false;
      selected.muted=false;
      selected.volume=1;
      if(selected.ended)selected.currentTime=0;
      try{
        await selected.play();
        if(video===selected)videoStatus.textContent='Sound enabled. If it is quiet, check your phone volume and the source video.';
      }catch(error){
        if(video===selected)videoStatus.textContent='Could not play this clip. Try the player’s Play button or a supported format.';
      }
    };
    let localUrl='';
    file.onchange=()=>{
      if(video)video.pause();
      video=null;videoControls.hidden=true;videoSize.value='100';
      videoStatus.textContent='Preview controls keep the original video and sound on upload.';
      if(localUrl)URL.revokeObjectURL(localUrl);
      preview.replaceChildren();status.textContent='';editor.select(null);
      const item=file.files?.[0];if(!item)return;
      localUrl=URL.createObjectURL(item);
      const kind=item.type.split('/')[0];
      const player=document.createElement(kind==='image'?'img':kind==='audio'?'audio':'video');
      player.src=localUrl;player.style.maxWidth='100%';
      player.style.maxHeight='65vh';
      if(kind==='image'&&item.size<=25*1024*1024)editor.select(player);
      if(kind==='image')player.alt='Media preview';
      else{
        player.controls=true;player.preload='metadata';
        if(kind==='video'){
          player.playsInline=true;
          player.style.objectFit='contain';
          video=player;videoControls.hidden=false;resizeVideoPreview();
        }
      }
      preview.appendChild(player);
      status.textContent=item.name+' · '+(item.size/1024/1024).toFixed(2)+' MB';
    };
    button.onclick=async()=>{
      const item=file.files?.[0],category=item?.type?.split('/')[0];
      if(!item||!['image','video','audio'].includes(category)||item.size>25*1024*1024){
        status.textContent='Choose a supported media file under 25 MB.';return;
      }
      button.disabled=true;file.disabled=true;status.textContent='Preparing media…';
      try{
        const upload=await editor.prepare(item);
        if(upload.size>25*1024*1024)throw new Error('Edited media exceeds 25 MB.');
        status.textContent='Uploading media securely…';
        const jwt=await idToken();
        const response=await fetch(API+'/api/v1/admin/media/upload',{
          method:'POST',headers:{authorization:'Bearer '+jwt,
            'content-type':upload.type,'x-sharika-media-category':category,
            'x-sharika-media-size':String(upload.size)},
          body:upload,cache:'no-store'
        });
        const data=await response.json().catch(()=>({}));
        if(!response.ok)throw new Error(data.error||'Upload unavailable');
        result.value=data.url;
        const destination=byId(select.value);
        if(destination){destination.value=data.url;destination.dispatchEvent(new Event('change'));}
        status.textContent='Uploaded ✓ '+(destination?'URL applied to the selected form; save the item next.':'Copy the URL into an item and save.');
      }catch(error){status.textContent='Upload failed: '+error.message;}
      finally{button.disabled=false;file.disabled=false;}
    };
    byId(prefix+'-copy').onclick=async()=>{
      if(!result.value)return;
      try{await navigator.clipboard.writeText(result.value);status.textContent='URL copied ✓';}
      catch(_){result.focus();result.select();status.textContent='Select and copy the URL.';}
    };
  }
  async function verifyAdmin() {
    const status = await api('GET','status');
    if (!['super','support','finance','staff'].includes(status.role))
      throw new Error('Admin role not assigned');
    role = status.role;
    identity = status;
    const permitted = role==='staff'?NAV_ALL.filter(item=>
      !item[0]||Object.prototype.hasOwnProperty.call(allowedStaffPage,item[0])&&
      (!allowedStaffPage[item[0]]||status.permissions?.includes(allowedStaffPage[item[0]]))
    ):(role==='super'?[...NAV_ALL,['serverManager','🖥️','Universal Server Manager']]:NAV_ALL.filter(item=>
      !['specialIds','musicLibrary','clubControl'].includes(item[0])&&
      (role==='finance'||item[0]!=='family')));
    window.NAV = groupMenu(permitted);
    window.ME = session.email || status.name || 'Administrator';
    return status;
  }

  // Direct Google Identity Services token flow avoids the Firebase popup helper.
  // The returned OAuth access token is exchanged immediately for a Firebase
  // ID/refresh token. It is never saved or sent to our own backend.
  const GOOGLE_WEB_CLIENT_ID = "847262470616-qgorfnp05kl5qj8npldgo7gdop2kho6o.apps.googleusercontent.com";
  let googleClientPromise = null;
  let googlePending = null;
  function googleClient() {
    if (!googleClientPromise) googleClientPromise = new Promise((resolve,reject) => {
      function setup() {
        try {
          const oauth = window.google?.accounts?.oauth2;
          if (!oauth) throw new Error('Google sign-in library unavailable');
          resolve(oauth.initTokenClient({
            client_id: GOOGLE_WEB_CLIENT_ID,
            scope: 'openid email profile',
            callback: response => { if (googlePending) googlePending(response); },
            error_callback: error => {
              if (googlePending) googlePending({error:error?.type || 'google_popup_error'});
            }
          }));
        } catch (error) {reject(error);}
      }
      if (window.google?.accounts?.oauth2) {setup();return;}
      const script = document.createElement('script');
      script.src='https://accounts.google.com/gsi/client';
      script.async=true;
      script.onload=setup;
      script.onerror=()=>reject(new Error('Google sign-in library could not load'));
      document.head.appendChild(script);
    });
    return googleClientPromise;
  }
  // On Android Chrome, use Firebase's established popup handler. It does not
  // require this Cloudflare Worker origin to be added to the Google JS client.
  let firebasePopupPromise=null;
  function firebasePopupSdk() {
    if (!firebasePopupPromise) firebasePopupPromise=Promise.all([
      import('https://www.gstatic.com/firebasejs/12.19.0/firebase-app.js'),
      import('https://www.gstatic.com/firebasejs/12.19.0/firebase-auth.js')
    ]).then(async ([appModule,authModule])=>{
      let app;
      try {app=appModule.getApp('sharika-staging-admin');}
      catch(_) {app=appModule.initializeApp({
        apiKey:FIREBASE_KEY,
        authDomain:'sharika-voice-chat-app.firebaseapp.com',
        projectId:'sharika-voice-chat-app'
      },'sharika-staging-admin');}
      const auth=authModule.getAuth(app);
      await authModule.setPersistence(auth,authModule.browserSessionPersistence);
      auth.useDeviceLanguage();
      return {auth,authModule};
    });
    return firebasePopupPromise;
  }
  function googleError(error) {
    const message=String(error?.message || error?.error || 'Google sign-in failed');
    if (message.includes('origin_mismatch') || message.includes('Not a valid origin'))
      return 'Google OAuth Web client must allow this JavaScript origin: '+window.location.origin;
    if (message.includes('popup_closed') || message.includes('popup_failed_to_open'))
      return 'Google sign-in popup closed or blocked. Allow popups and try again.';
    if (message.includes('access_denied'))
      return 'Google sign-in was cancelled. Please choose your Sharika Google account.';
    if (message.includes('EMAIL_EXISTS'))
      return 'This email already has another sign-in provider. Ask an administrator to link it securely.';
    return message;
  }
  // Override the original demo login before anybody can enter the shell.
  const originalLogin = window.login;
  window.login = function () {
    role = null; identity = null;
    originalLogin();
    try { localStorage.removeItem('aa'); } catch (_) {}
    const email = byId('em'), password = byId('pw'), button = byId('go');
    const code = byId('tf');
    if (code) { code.disabled=true;code.value='';code.placeholder='Role checked securely by server'; }
    const p = document.querySelector('#lf p:last-child');
    if (p) p.textContent='Use a verified Sharika Firebase account with an assigned admin role. No demo password is accepted.';
    if (!button || !email || !password) return;
    const googleButton = document.createElement('button');
    googleButton.type = 'button';
    googleButton.id = 'google-signin';
    googleButton.className = 'btn o';
    googleButton.style.cssText = 'width:100%;margin-top:12px;min-height:48px';
    googleButton.textContent = 'Continue with Google';
    googleButton.disabled = true;
    button.insertAdjacentElement('afterend', googleButton);
    const googleHelp = document.createElement('p');
    googleHelp.style.cssText = 'margin:9px 0 0;font-size:12px;opacity:.8';
    googleHelp.textContent = 'Use the same Google account as your Sharika Android app. No extra password.';
    googleButton.insertAdjacentElement('afterend', googleHelp);
    let readyClient = null;
    let readyPopupSdk = null;
    const useChromePopup = /Android/i.test(navigator.userAgent) &&
      /Chrome\//i.test(navigator.userAgent) && !/EdgA|OPR/i.test(navigator.userAgent);
    function initializeGIS() {
      googleClient().then(client => {
        readyClient=client;
        if (googleButton.isConnected) googleButton.disabled=false;
      }).catch(error => {
        if (googleButton.isConnected) {
          googleButton.textContent='Google sign-in unavailable';
          const label=byId('le');
          if(label) label.textContent=googleError(error);
        }
      });
    }
    if (useChromePopup) {
      firebasePopupSdk().then(sdk=>{
        readyPopupSdk=sdk;
        if (googleButton.isConnected) googleButton.disabled=false;
      }).catch(()=>initializeGIS());
    } else initializeGIS();
    googleButton.onclick=function () {
      if (readyPopupSdk) {
        googleButton.disabled=true;
        const label=byId('le');
        if (label) label.textContent='Opening Google sign-in…';
        const provider=new readyPopupSdk.authModule.GoogleAuthProvider();
        provider.setCustomParameters({prompt:'select_account'});
        let operation;
        try {
          // Invoke popup synchronously in the user's click gesture.
          operation=readyPopupSdk.authModule.signInWithPopup(readyPopupSdk.auth,provider);
        } catch(error) {operation=Promise.reject(error);}
        Promise.resolve(operation).then(async signed=>{
          const jwt=await signed.user.getIdToken();
          const refresh=signed.user.refreshToken;
          if (!jwt || !refresh) throw new Error('Firebase did not establish a session');
          save({idToken:jwt,refreshToken:refresh,
            expiresAt:Date.now()+50*60*1000,email:signed.user.email || ''});
          await verifyAdmin();
          window.V='dash';window.shell();
        }).catch(async error=>{
          save(null);role=null;identity=null;
          await readyPopupSdk.authModule.signOut(readyPopupSdk.auth).catch(()=>{});
          const errorLabel=byId('le');
          if (errorLabel) errorLabel.textContent=googleError(error);
        }).finally(()=>{
          if (googleButton.isConnected) googleButton.disabled=false;
        });
        return;
      }
      // Google requires requestAccessToken to be called directly from a click.
      if (!readyClient || googlePending) return;
      googleButton.disabled=true;
      const label=byId('le');
      if (label) label.textContent='Choose your Google account…';
      const timeout=setTimeout(() => {
        if (googlePending === onGoogleResponse) {
          googlePending=null;
          if (googleButton.isConnected) googleButton.disabled=false;
          const status=byId('le');
          if(status) status.textContent='Google sign-in timed out. Please try again.';
        }
      },120000);
      async function onGoogleResponse(response) {
        if (googlePending !== onGoogleResponse) return;
        googlePending=null;
        clearTimeout(timeout);
        try {
          if (response?.error || !response?.access_token)
            throw new Error(response?.error || 'Google did not return a sign-in token');
          const data=await firebase('accounts:signInWithIdp',{
            requestUri:window.location.origin+'/admin/',
            postBody:new URLSearchParams({
              access_token:response.access_token,providerId:'google.com'
            }).toString(),
            returnSecureToken:true
          },false);
          if (!data.idToken || !data.refreshToken)
            throw new Error('Firebase did not establish a session');
          save({idToken:data.idToken,refreshToken:data.refreshToken,
            expiresAt:Date.now()+Math.max(300,Number(data.expiresIn || 3600))*1000,
            email:data.email || ''});
          await verifyAdmin();
          window.V='dash';
          window.shell();
        } catch (error) {
          save(null);role=null;identity=null;
          const errorLabel=byId('le');
          if (errorLabel) errorLabel.textContent=googleError(error);
        } finally {
          if (googleButton.isConnected) googleButton.disabled=false;
        }
      }
      googlePending=onGoogleResponse;
      try { readyClient.requestAccessToken({prompt:'select_account'}); }
      catch(error) {
        googlePending=null;
        clearTimeout(timeout);
        googleButton.disabled=false;
        if (label) label.textContent=googleError(error);
      }
    };
    async function submit() {
      if (!email.value.trim() || !password.value) { byId('le').textContent='Email and password required';return; }
      button.disabled=true;
      byId('le').textContent='Verifying Firebase and admin permission…';
      try {
        const data=await firebase('accounts:signInWithPassword',{
          email:email.value.trim(),password:password.value,returnSecureToken:true
        }, false);
        password.value='';
        save({idToken:data.idToken,refreshToken:data.refreshToken,
          expiresAt:Date.now()+Math.max(300,Number(data.expiresIn || 3600))*1000,
          email:data.email || email.value.trim()});
        await verifyAdmin();
        window.V='dash';
        window.shell();
      } catch(error) {
        save(null);role=null;identity=null;
        byId('le').textContent=error.message || 'Access denied';
      } finally {button.disabled=false;}
    }
    const loginForm=byId('sh-admin-login-form');
    if (loginForm) {
      // Native form semantics provide one Enter/submit path and password autofill.
      loginForm.onsubmit=event=>{event.preventDefault();submit();};
      email.onkeydown=null;
      password.onkeydown=null;
    } else {
      // Compatibility fallback if a legacy Admin template is still cached.
      button.onclick=submit;
      for (const field of [email,password]) field.onkeydown=e=>{
        if(e.key==='Enter'){e.preventDefault();submit();}
      };
    }
  };
  const originalShell = window.shell;
  let renderedPage;
  window.shell = function () {
    if (!session || !role) { window.login(); return; }
    const pageChanged = renderedPage !== window.V;
    originalShell();
    renderedPage = window.V;
    if (pageChanged) window.scrollTo(0, 0);
    const menu = byId('nv');
    const menuToggle = byId('bg');
    menuToggle.setAttribute('aria-controls', 'nv');
    menuToggle.setAttribute('aria-label', 'Toggle admin menu');
    menuToggle.setAttribute('aria-expanded', 'false');
    menuToggle.addEventListener('click', () => {
      const open = menu.classList.contains('open');
      menuToggle.setAttribute('aria-expanded', String(open));
      if (open) search.focus();
    });
    const search = document.createElement('input');
    search.type = 'search';
    search.className = 'menu-search';
    search.placeholder = 'Find a section';
    search.setAttribute('aria-label', search.placeholder);
    menu.querySelector('.br').after(search);
    menu.addEventListener('keydown', event => {
      if (event.key !== 'Escape' || !menu.classList.contains('open')) return;
      menuToggle.click();
      menuToggle.focus();
    });
    const empty = document.createElement('p');
    empty.textContent = 'No matching sections';
    empty.hidden = true;
    empty.setAttribute('role', 'status');
    menu.append(empty);
    search.oninput = () => {
      const query = search.value.trim().toLowerCase();
      let matches = 0;
      for (const link of menu.querySelectorAll('a[data-v]')) {
        link.hidden = !link.textContent.toLowerCase().includes(query);
        if (!link.hidden) matches++;
      }
      for (const group of menu.querySelectorAll('.gh')) group.hidden = Boolean(query);
      empty.hidden = matches > 0;
    };
    const who = document.querySelector('.top .who');
    if (who) who.innerHTML='Verified as<br><b>'+esc(window.ME)+'</b> · '+esc(role)+' (staging)';
    const exit = byId('lo');
    if (exit) exit.onclick=()=>{save(null);role=null;identity=null;window.login();};
  };

  // Replace the demo localStorage data. Never treat template rows as actual users.
  window.D.users=[];window.D.rc=[];window.D.audit=[];
  const P=window.P;
  const unavailable=label=>()=>{byId('pg').innerHTML=card(label,
    'This feature is locked until the server validates its permissions and transactions. No simulated changes are made.');};
  for(const name of Object.keys(P)) P[name]=unavailable(name);

  const lookupTargets={};
  function openRecord(page,id){
    lookupTargets[page]=String(id);window.V=page;window.shell();
  }
  function takeLookup(page){
    const value=lookupTargets[page]||'';delete lookupTargets[page];return value;
  }
  P.mod=async function(){
    const root=byId('pg');
    root.innerHTML='<div class="card"><h3>🚩 Verified user and room reports</h3>'+
      '<p class="n">Reports from signed-in Sharika users are stored in the Support Inbox. '+
      'Moderators can review them here. Account blocks require Super Admin permission.</p>'+
      '<div class="row" id="sh-mod-shortcuts"></div>'+
      '<div id="sh-mod-reports">Loading reported issues…</div></div>';
    const controls=byId('sh-mod-shortcuts');
    for(const [label,page] of [
      ['Open Support Inbox','support'],['Review Rooms','rooms'],['Find User','users']
    ]){
      const button=document.createElement('button');
      button.type='button';button.className='btn';
      button.textContent=label;
      button.onclick=()=>{window.V=page;window.shell();};
      controls?.appendChild(button);
    }
    const list=byId('sh-mod-reports');
    if(!list)return;
    try{
      const data=await api('GET','reports');
      if(!list.isConnected)return;
      list.textContent='';
      const reports=Array.isArray(data.reports)?data.reports:[];
      if(!reports.length){
        list.textContent='No verified reports submitted yet.';
        return;
      }
      for(const report of reports){
        const item=document.createElement('div');
        item.className='card';
        const header=document.createElement('b');
        header.textContent='Report #'+report.id+' · From ID '+
          String(report.reporter_public_id||'Unknown');
        const when=document.createElement('small');
        when.style.cssText='display:block;margin:5px 0;opacity:.7';
        when.textContent=String(report.created_at||'');
        const details=document.createElement('p');
        details.style.whiteSpace='pre-wrap';
        details.textContent=String(report.body||'');
        const open=document.createElement('button');
        open.type='button';open.className='btn';
        open.textContent='Review in Support Inbox';
        open.onclick=()=>openRecord('support',report.reporter_public_id);
        item.append(header,when,details,open);
        const target=/^\[Sharika report\] (room|user) ID ([0-9]{1,10})\b/i.exec(report.body);
        if(target){
          const jump=document.createElement('button');jump.type='button';jump.className='btn o';
          jump.textContent='Open '+target[1]+' '+target[2];
          jump.onclick=()=>openRecord(target[1].toLowerCase()==='room'?'rooms':'users',target[2]);
          item.append(jump);
        }
        list.appendChild(item);
      }
    }catch(error){
      if(list.isConnected)
        list.textContent='Report review unavailable: '+error.message;
    }
  };

  P.dash=async function () {
    const root=byId('pg');root.innerHTML=card('Dashboard','Loading verified totals…');
    try {
      const data=await api('GET','dashboard');
      const metrics=[['Registered users',data.users],['Rooms',data.rooms],
        ['Active gifts',data.active_gifts],['Ledger entries',data.ledger_entries],
        ['Online now',data.online_users==null?'Not tracked':data.online_users],
        ['Live rooms',data.live_rooms==null?'Not tracked':data.live_rooms]];
      if (data.coins_total!=null) {
        metrics.push(['Wallet coins (total)',fmt(data.coins_total)]);
        metrics.push(['Wallet diamonds (total)',fmt(data.diamonds_total)]);
      }
      root.innerHTML='<div class="kp">'+metrics.map(x=>
        '<div class="k"><small>'+esc(x[0])+'</small><b>'+esc(x[1])+'</b></div>'
      ).join('')+'</div>'+card('Verified staging data',
        'These counts come from the same D1 database used by the Android app. The panel is read-only.');
      const lookup=document.createElement('form');lookup.className='card sh-dashboard-lookup';
      const pages=[['users','User'],['rooms','Room'],['clubControl','Club']].filter(([page])=>window.NAV.some(item=>item[0]===page));
      if(pages.length){
        lookup.innerHTML='<label>Find by ID <select>'+pages.map(([page,label])=>'<option value="'+page+'">'+label+'</option>').join('')+
          '</select></label> <input required inputmode="numeric" pattern="[0-9]{1,13}" aria-label="Record ID" placeholder="ID"> <button class="btn">Search</button>';
        lookup.onsubmit=e=>{e.preventDefault();openRecord(lookup.querySelector('select').value,lookup.querySelector('input').value);};
        root.prepend(lookup);
      }
      const queue=document.createElement('section');
      queue.className='sh-dashboard-queue';
      queue.setAttribute('aria-label', 'Priority actions');
      for(const [label,page,count] of [['Pending recharges','rech',data.pending_recharges],['Unanswered reports','mod',data.unanswered_reports],['Live rooms','rooms',data.live_rooms]]){
        if(count==null||!window.NAV.some(item=>item[0]===page))continue;
        const button=document.createElement('button');
        button.type='button';
        button.className='btn o';
        button.textContent=label+' · '+fmt(count);
        button.onclick=()=>{window.V=page;window.shell();};queue.append(button);
      }
      if(queue.childElementCount)root.prepend(queue);
    } catch (error) { root.innerHTML=card('Dashboard unavailable',error.message); }
  };

  // Option 2: real verified Neon Special ID management with a live profile preview.
  const dashboardStyle = document.createElement('style');
  dashboardStyle.textContent = `
    .sh-dashboard-queue {display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,165px),1fr));gap:12px;margin:0 0 16px}
    .sh-dashboard-queue .btn {min-height:48px;text-align:left;white-space:normal}
    .sh-dashboard-lookup {display:flex;align-items:center;flex-wrap:wrap;gap:8px}
    .sh-dashboard-lookup input {flex:1;min-width:110px}
    .sh-dashboard-lookup .btn {min-height:44px}
  `;
  document.head.append(dashboardStyle);

  const sidStyle=document.createElement('style');
  sidStyle.textContent=`
    .sid-layout{display:grid;grid-template-columns:minmax(0,1.4fr) minmax(285px,.8fr);gap:18px}
    .sid-preview,.sid-editor{border:1px solid rgba(149,92,255,.45);border-radius:22px;
      background:#120d2b;padding:22px;min-width:0}
    .sid-preview{background:radial-gradient(circle at 30% 8%,#283e92 0,#170e43 45%,#100a28 100%);
      box-shadow:inset 0 0 42px #342074}
    .sid-eyebrow{color:#c7b8ff;font-size:12px;letter-spacing:.12em;text-transform:uppercase}
    .sid-face{width:128px;height:128px;border-radius:50%;margin:30px auto 12px;
      border:4px solid #8a78ff;box-shadow:0 0 0 5px #221653,0 0 28px #595cff;
      display:grid;place-items:center;background:#291e57;overflow:hidden;font-size:40px;font-weight:900}
    .sid-face img{width:100%;height:100%;object-fit:cover}
    .sid-name{text-align:center;font-size:30px;font-weight:800;color:white}
    .sid-plate{max-width:430px;margin:18px auto 8px;padding:16px 20px;border:2px solid #ac78ff;
      border-radius:18px;background:linear-gradient(90deg,#341058,#5725ae,#1647ba);
      box-shadow:0 0 20px #7f45ff,inset 0 0 24px #6c45cb;text-align:center}
    .sid-plate small{display:block;letter-spacing:.18em;color:#d8c6ff;font-size:12px}
    @keyframes sid-red-gold{0%,100%{color:#ff3650;text-shadow:0 0 8px #ff2f45,0 0 18px #9e0e34}
      50%{color:#ffd071;text-shadow:0 0 9px #ff762d,0 0 22px #f83857}}
    .sid-plate{border-color:#ff7668;background:linear-gradient(90deg,#44091c,#8b1739,#480d29)}
    .sid-plate strong{font-size:clamp(30px,4vw,55px);line-height:1.25;color:#ff3650;
      font-weight:1000;letter-spacing:.065em;overflow-wrap:anywhere;
      font-variant-numeric:tabular-nums;animation:sid-red-gold 2.8s ease-in-out infinite}
    .sid-seat-id{font-size:16px;font-weight:1000;animation:sid-red-gold 2.8s ease-in-out infinite}
    @media(prefers-reduced-motion:reduce){.sid-plate strong,.sid-seat-id{animation:none;color:#ff3650}}
    .sid-caption{text-align:center;color:#b5a7dc;font-size:12px;margin-top:12px}
    .sid-room{display:flex;gap:13px;align-items:center;margin-top:28px;border-top:1px solid #514181;
      padding-top:20px}
    .sid-seat{min-width:64px;display:grid;justify-items:center;gap:4px;color:#ddc7ff;font-size:12px}
    .sid-seat-ring{height:54px;width:54px;border-radius:50%;border:2px solid #a175ff;
      background:#231945;box-shadow:0 0 13px #6f4bcb;display:grid;place-items:center;overflow:hidden}
    .sid-seat-ring img{width:100%;height:100%;object-fit:cover}
    .sid-editor label{color:#d9d1ff;font-size:13px;font-weight:700}
    .sid-editor input,.sid-editor select{background:#0e102f;border:1px solid #574384;
      color:white;border-radius:12px;margin:7px 0 13px}
    .sid-editor input:focus,.sid-editor select:focus{border-color:#2adfff}
    .sid-edit-title{font-size:25px;font-weight:800;margin-bottom:8px}
    .sid-hint,.sid-status{color:#aeb1d5;font-size:13px;line-height:1.5}
    .sid-status{min-height:24px;margin:8px 0}
    .sid-action{border:0;border-radius:13px;padding:13px 18px;font-weight:800;color:white;
      background:linear-gradient(100deg,#bf39f4,#5a65ff,#19cce0);width:100%}
    .sid-action:disabled{opacity:.43;cursor:not-allowed}
    .sid-ghost{background:transparent;border:1px solid #8159cd;padding:11px;
      border-radius:12px;color:#d5c8ff;width:100%;margin:3px 0 10px}
    .sid-list{margin-top:18px;display:flex;gap:9px;flex-wrap:wrap}
    .sid-person{border:1px solid #423568;background:#1d173e;padding:8px 12px;
      border-radius:12px;color:#ece7ff;text-align:left}
    .sid-person[aria-pressed="true"]{border-color:#15cde7;box-shadow:0 0 0 1px #15cde7}
    .sid-special-label{font-size:10px;color:#c5a9ff}
    @media(max-width:1000px){.sid-layout{grid-template-columns:1fr}.sid-preview,.sid-editor{padding:16px}}
  `;
  document.head.appendChild(sidStyle);
  P.specialIds=async function(){
    const root=byId('pg');
    if(role!=='super'){root.innerHTML=card('Special IDs','Super Admin permission required.');return;}
    root.innerHTML='<div class="card"><h3>Find verified member</h3><div class="row"><label for="sid-environment">App environment</label><select id="sid-environment"><option value="play">Play closed test</option><option value="staging">Staging</option></select>'+
      '<input id="sid-search" placeholder="Account ID, Special ID or name" autocomplete="off">'+
      '<button class="btn s" id="sid-find">Search</button></div>'+
      '<div class="sid-hint" id="sid-list-note">Loading verified members…</div>'+
      '<div class="sid-list" id="sid-list"></div></div>'+
      '<div class="sid-layout"><section class="sid-preview" aria-label="Public profile preview">'+
      '<div class="sid-eyebrow">Public Profile Preview</div>'+
      '<div id="sid-avatar" class="sid-face">?</div>'+
      '<div id="sid-name" class="sid-name">Select a member</div>'+
      '<div class="sid-plate"><small>SPECIAL ID</small><strong id="sid-plate">—</strong></div>'+
      '<p class="sid-caption">Animated bold red ID on profiles; room seats keep names and SVIP badges</p>'+
      '<div class="sid-room"><div class="sid-seat"><div class="sid-seat-ring" id="sid-seat-face">?</div>'+
      '<span id="sid-seat-id" class="sid-seat-id">—</span></div>'+
      '<div class="sid-hint">Room seat preview · permanent account remains unchanged</div></div>'+
      '</section><section class="sid-editor"><h2 class="sid-edit-title">Assign Special ID</h2>'+
      '<p class="sid-hint">Only verified Sharika accounts can receive a unique ID.</p>'+
      '<label for="sid-account">Permanent Account ID</label>'+
      '<input id="sid-account" readonly placeholder="Select a verified member">'+
      '<label for="sid-value">Special ID (1–10 digits)</label>'+
      '<input id="sid-value" inputmode="numeric" maxlength="10" autocomplete="off" placeholder="777777">'+
      '<label for="sid-days">Duration</label><select id="sid-days">'+
      '<option value="30">30 days</option><option value="7">7 days</option>'+
      '<option value="90">90 days</option><option value="">Permanent</option></select>'+
      '<label>Frame</label><input readonly value="Animated Red–Gold">'+
      '<button type="button" class="sid-ghost" id="sid-check">Check availability</button>'+
      '<button type="button" class="sid-action" id="sid-save" disabled>Save Special ID</button>'+
      '<p class="sid-status" id="sid-status" role="status"></p>'+
      '<button type="button" class="sid-ghost" id="sid-revoke" disabled>Revoke Special ID</button>'+
      '</section></div>';
    let selected=null,searchRequest=0,working=false;
    const environment=byId('sid-environment');
    const endpoint=()=>environment.value==='play'?'play-testers/special-ids':'special-ids';
    const input=byId('sid-search'),list=byId('sid-list'),status=byId('sid-status');
    const value=byId('sid-value'),save=byId('sid-save'),revoke=byId('sid-revoke');
    const faceHtml=user=>{
      const pic=typeof user?.pic==='string'&&/^https:\/\//.test(user.pic)?user.pic:'';
      return pic?'<img src="'+esc(pic)+'" alt="">':esc((user?.name||'?').slice(0,1).toUpperCase());
    };
    function preview(){
      const display=value.value.trim()||selected?.special_id||'—';
      byId('sid-name').textContent=selected?.name||'Select a member';
      byId('sid-account').value=selected?.public_id||'';
      byId('sid-avatar').innerHTML=faceHtml(selected);
      byId('sid-seat-face').innerHTML=faceHtml(selected);
      byId('sid-plate').textContent=display;
      byId('sid-seat-id').textContent=display;
      save.disabled=working||!selected||selected.status!=='active'||!/^[0-9]{1,10}$/.test(value.value.trim());
      revoke.disabled=working||!selected||!selected.special_id;
    }
    async function search(){
      if(!list.isConnected)return;
      const requestNo=++searchRequest;
      list.replaceChildren();byId('sid-list-note').textContent='Loading verified members…';
      try{
        const data=await api('GET',endpoint()+'?q='+encodeURIComponent(input.value.trim()));
        if(!list.isConnected||requestNo!==searchRequest)return;
        const people=Array.isArray(data.users)?data.users:[];
        byId('sid-list-note').textContent=people.length?
          'Select the account that will own this Special ID.':'No verified members found.';
        for(const person of people){
          const button=document.createElement('button');button.type='button';
          button.className='sid-person';button.dataset.id=person.public_id;
          button.setAttribute('aria-pressed',String(selected?.public_id===person.public_id));
          button.textContent=person.name+' · '+person.public_id+
            (person.special_id?' · ★ '+person.special_id:'');
          button.onclick=()=>{
            if(working)return;
            selected=person;value.value=person.special_id||'';
            status.textContent='';
            for(const b of list.children)b.setAttribute('aria-pressed',
              String(b===button));
            preview();
          };
          list.appendChild(button);
        }
      }catch(error){
        if(list.isConnected&&requestNo===searchRequest)
          byId('sid-list-note').textContent='Search unavailable: '+error.message;
      }
    }
    environment.onchange=()=>{
      selected=null;value.value='';input.value='';status.textContent='';
      preview();search();
    };
    byId('sid-find').onclick=search;
    let timer;input.oninput=()=>{clearTimeout(timer);timer=setTimeout(search,300);};
    value.oninput=()=>{status.textContent='';preview();};
    byId('sid-check').onclick=async()=>{
      const proposed=value.value.trim();
      if(!/^[0-9]{1,10}$/.test(proposed)){status.textContent='Use 1–10 numeric digits.';return;}
      try{
        const path=endpoint();
        const response=await api('GET',path+'/availability?value='+encodeURIComponent(proposed));
        if(path!==endpoint()||value.value.trim()!==proposed)return;
        status.textContent=response.available?'Available ✓':
          selected?.special_id===proposed?'Assigned to this member.':'This ID is reserved.';
      }catch(error){status.textContent='Availability check failed: '+error.message;}
    };
    save.onclick=async()=>{
      if(save.disabled||!selected)return;
      const specialId=value.value.trim(),accountId=selected.public_id;
      if(!window.confirm('Assign Special ID '+specialId+' to '+accountId+
        ' in '+environment.selectedOptions[0].text+'?'))return;
      working=true;environment.disabled=true;preview();status.textContent='Saving on Sharika server…';
      try{
        const days=byId('sid-days').value;
        const result=await api('POST',endpoint(),{
          public_id:accountId,special_id:specialId,
          duration_days:days===''?null:Number(days),frame:'neon'
        });
        selected.special_id=result.special_id;selected.frame='neon';
        selected.expires_at=result.expires_at;
        status.textContent='Saved ✓ The public profile will show '+result.special_id;
        note('Special ID assigned successfully');
        await search();
      }catch(error){status.textContent='Not saved: '+error.message;}
      finally{working=false;environment.disabled=false;if(list.isConnected)preview();}
    };
    revoke.onclick=async()=>{
      if(working||!selected?.special_id)return;
      const accountId=selected.public_id;
      if(!window.confirm('Revoke Special ID from '+accountId+
        ' in '+environment.selectedOptions[0].text+'?'))return;
      working=true;environment.disabled=true;preview();
      try{
        await api('PATCH',endpoint()+'/'+accountId+'/revoke',{});
        selected.special_id=null;selected.expires_at=null;value.value='';
        status.textContent='Revoked. Permanent Account ID is unchanged.';
        await search();
      }catch(error){status.textContent='Revoke failed: '+error.message;}
      finally{working=false;environment.disabled=false;if(list.isConnected)preview();}
    };
    preview();await search();
  };

  let pendingStagingCreditTarget='',pendingPlayCreditTarget='';
  P.users=async function () {
    const root=byId('pg');
    root.innerHTML='<div class="card"><h3>Verified users · Staging</h3><div class="row">'+
      '<input id="q" type="search" placeholder="Member ID, Special ID or name" aria-label="Search users">'+
      '<select id="account-status" aria-label="Filter returned accounts by status"><option value="">All statuses</option><option value="active">Active</option><option value="blocked">Blocked</option><option value="deleted">Deleted</option></select></div>'+
      '<div id="ul">Loading…</div></div>'+
      (role==='super'?'<div class="card"><h3>Verified users · Play closed test</h3>'+
      '<p class="n">These are persistent Firebase accounts in a separate Play database. '+
      'Old and Play numbers may overlap until the verified UID-based migration is complete. '+
      'Play balances and roles are never combined with staging.</p>'+
      '<div id="playul">Loading Play accounts…</div></div>':'');
    const list=byId('ul'),input=byId('q'),playList=byId('playul');
    const statusFilter=byId('account-status');
    let generation=0;
    const matchesStatus=user=>!statusFilter.value||user.status===statusFilter.value;
    input.value=takeLookup('users');
    async function refresh() {
      const requestId=++generation;
      list.textContent='Loading verified users…';
      if(playList)playList.textContent='Loading verified Play accounts…';
      const q=input.value.trim(),suffix=q?'?q='+encodeURIComponent(q):'';
      // Run both reads in parallel. Admin actions below remain scoped ONLY to
      // the staging API to avoid acting on an unrelated overlapping Play ID.
      const [stagingResult,playResult]=await Promise.allSettled([
        api('GET','users'+suffix),
        playList?api('GET','play-testers'+suffix):Promise.resolve({users:[]})
      ]);
      if(requestId!==generation||!list.isConnected)return;
      if(stagingResult.status==='fulfilled'){
        const data=stagingResult.value;
        const users=(data.users||[]).filter(matchesStatus);
        list.innerHTML=window.T(['Account ID','Display / Special ID','Name','Country','Sent Lv.','Coins','Diamonds','Status','Admin action'],
          users.map(u=>{
            const action=role==='super'&&u.public_id!==identity?.public_id&&u.status!=='deleted'?
              '<button type="button" class="btn s" data-status-id="'+esc(u.public_id)+
              '" data-current-status="'+esc(u.status)+'">'+
              (u.status==='active'?'Block':'Unblock')+'</button>':'—';
            const credit=role==='super'&&u.status==='active'?
              ' <button type="button" class="btn s" data-credit-staging="'+
                esc(u.public_id)+'">🪙 Credit staging</button>':'';
            return [esc(u.public_id),esc(u.display_id||u.public_id),esc(u.name),esc(u.country),fmt(u.wealth_level),
              fmt(u.coins),fmt(u.diamonds),esc(u.status),action+credit];
          }));
      }else list.textContent=stagingResult.reason?.message||'Staging user list unavailable';
      if(playList){
        if(playResult.status==='fulfilled'){
          const users=(playResult.value.users||[]).filter(matchesStatus);
          playList.innerHTML='<p class="n">'+fmt(users.length)+
            ' Play accounts · view only until ID reconciliation</p>'+
            window.T(['Play ID','Staging ID (same Firebase UID)','Name','Country','Status','Test credit'],
              users.map(u=>[esc(u.public_id),esc(u.previous_staging_id||'New UID'),
                esc(u.name),esc(u.country),esc(u.status),u.status==='active'?
                  '<button type="button" class="btn s" data-credit-play="'+
                  esc(u.public_id)+'">🧪 Credit test coins</button>':'—']));
        }else playList.textContent='Play user list unavailable: '+
          (playResult.reason?.message||'Unknown error');
      }
    }
    list.onclick=async e=>{
      const credit=e.target.closest('button[data-credit-staging]');
      if(credit){
        pendingStagingCreditTarget=credit.dataset.creditStaging;
        window.V='rech';window.shell();return;
      }
      const button=e.target.closest('button[data-status-id]');
      if(!button||button.disabled)return;
      const publicId=button.dataset.statusId;
      const next=button.dataset.currentStatus==='active'?'blocked':'active';
      const reason=window.prompt('Reason for '+(next==='blocked'?'blocking':'unblocking')+' user '+publicId+':');
      if(reason===null)return;
      if(reason.trim().length<3){note('Please enter a reason (3 or more characters).');return;}
      if(!window.confirm('Confirm '+next+' for user '+publicId+'?'))return;
      button.disabled=true;
      try{
        await api('PATCH','users/'+encodeURIComponent(publicId)+'/status',{status:next,reason:reason.trim()});
        note('User '+publicId+' is now '+next);
        await refresh();
      }catch(error){note('Could not update: '+error.message);button.disabled=false;}
    };
    if(playList)playList.onclick=e=>{
      const credit=e.target.closest('button[data-credit-play]');
      if(!credit)return;
      pendingPlayCreditTarget=credit.dataset.creditPlay;
      window.V='playTesters';window.shell();
    };
    let timer;
    input.oninput=()=>{generation++;clearTimeout(timer);timer=setTimeout(refresh,250);};
    statusFilter.onchange=()=>{clearTimeout(timer);refresh();};
    await refresh();
  };
  P.playTesters=async function () {
    const root=byId('pg');
    if(role!=='super'){
      root.innerHTML=card('Play testers','Only verified Super Admin may see this view.');
      return;
    }
    root.innerHTML='<div class="card"><h3>🧪 Google Play Closed-Test Users</h3>'+
      '<p class="n">These IDs and balances belong ONLY to the isolated, non-redeemable Play test environment. '+
      'Staging IDs may overlap and must never be used for Play grants. No accounts, cash, roles '+
      'or wallets are transferred between databases.</p>'+
      '<div class="row"><input class="field" id="play-user-search" '+
      'placeholder="Search Play ID or name" autocomplete="off">'+
      '<button type="button" class="btn s" id="play-user-refresh">Refresh</button></div>'+
      '<div id="play-user-list" role="status">Loading closed-test users…</div></div>'+
      '<div class="card"><h3>7-day Play check-in rewards</h3>'+
      '<form id="play-daily-rewards"><div class="row" id="play-daily-fields">Loading…</div>'+
      '<button class="btn s" id="play-daily-save" disabled>Save Play rewards</button></form>'+
      '<p class="n" id="play-daily-status" role="status"></p></div>'+
      '<div class="card"><h3>🪙 Credit non-redeemable Play-test coins</h3>'+
      '<p class="n">Super Admin only · maximum 1,000,000 virtual coins per grant. '+
      'This never affects the live or staging economy. Each grant is recorded in the '+
      'Play wallet ledger and can be safely retried with the same receipt ID.</p>'+
      '<div class="row"><input class="field" id="play-credit-id" inputmode="numeric" maxlength="8" '+
      'placeholder="8-digit Play ID"><input class="field" id="play-credit-coins" inputmode="numeric" '+
      'placeholder="Virtual coins (1–1,000,000)"></div>'+
      '<div class="row"><input class="field" id="play-credit-reason" maxlength="200" '+
      'placeholder="Reason (8–200 characters)"><button class="btn s" type="button" '+
      'id="play-credit-submit">Credit Play-test coins</button></div>'+
      '<p class="n" id="play-credit-note" role="status"></p><div id="play-credit-history"></div></div>'+
      '<div class="card"><h3>🎁 Give a Play-test frame, medal or entry</h3>'+
      '<p class="n">Choose an item from the Play database catalogue. The item is granted '+
      'and equipped only on that Play account; the user can refresh Backpack/Profile.</p>'+
      '<div class="row"><input class="field" id="play-item-id" maxlength="8" inputmode="numeric" '+
      'placeholder="8-digit Play ID"><select class="field" id="play-item-catalog"></select></div>'+
      '<button class="btn s" type="button" id="play-item-submit">Give and equip in Play test</button>'+
      '<p class="n" id="play-item-note" role="status"></p></div>';
    const dailyForm=byId('play-daily-rewards'), dailySave=byId('play-daily-save');
    const dailyFields=byId('play-daily-fields'), dailyStatus=byId('play-daily-status');
    api('GET','play-testers/daily').then(({rewards})=>{
      dailyFields.innerHTML=rewards.map((amount,index)=>
        '<label>Day '+(index+1)+' <input class="field" type="number" required min="1" max="1000000" value="'+
        esc(amount)+'"></label>').join('');
      dailySave.disabled=false;
    }).catch(error=>{dailyFields.textContent='Play rewards unavailable: '+error.message;});
    dailyForm.onsubmit=async event=>{
      event.preventDefault();
      const rewards=Array.from(dailyFields.querySelectorAll('input'),field=>field.valueAsNumber);
      dailySave.disabled=true;
      try{
        await api('PATCH','play-testers/daily',{rewards});
        dailyStatus.textContent='Saved. Future Play check-ins use these rewards.';
      }catch(error){dailyStatus.textContent='Save failed: '+error.message;}
      finally{dailySave.disabled=false;}
    };
    const input=byId('play-user-search'),list=byId('play-user-list');
    if(pendingPlayCreditTarget){
      byId('play-credit-id').value=pendingPlayCreditTarget;
      byId('play-item-id').value=pendingPlayCreditTarget;
      pendingPlayCreditTarget='';
    }
    let pendingCredit=null,pendingItem=null;
    const newReceipt=prefix=>prefix+':'+window.crypto.randomUUID();
    async function refreshCredits(){
      const history=byId('play-credit-history');
      try{
        const data=await api('GET','play-testers/credits');
        history.innerHTML=window.T(['Play ID','Virtual coins','New balance','Reason','Time'],
          (data.grants||[]).map(x=>[esc(x.recipient_id),fmt(x.coins),
            fmt(x.balance_after),esc(x.reason),esc(x.created_at)]));
      }catch(error){history.textContent='Play credit history unavailable: '+error.message;}
    }
    async function refresh(){
      list.textContent='Loading verified Play users…';
      try {
        const q=input.value.trim();
        const data=await api('GET','play-testers'+(q?'?q='+encodeURIComponent(q):''));
        list.innerHTML='<p class="n">Found '+fmt((data.users||[]).length)+
          ' Play accounts (latest 100 maximum). Select an ID for an isolated test grant.</p>'+
          window.T(['Play ID','Old staging ID (same Google identity)','Name',
            'Country','Virtual coins','Diamonds','Status','Select'],(data.users||[]).map(u=>[
            esc(u.public_id),esc(u.previous_staging_id||'Not found'),
            esc(u.name),esc(u.country),fmt(u.coins),fmt(u.diamonds),esc(u.status),
            u.status==='active'?'<button type="button" class="btn s" data-play-select="'+
              esc(u.public_id)+'">Select Play ID</button>':'—'
          ]));
      }catch(error){list.textContent='Play tester list unavailable: '+error.message;}
    }
    list.onclick=event=>{
      const target=event.target.closest('button[data-play-select]');
      if(!target)return;
      byId('play-credit-id').value=target.dataset.playSelect;
      byId('play-item-id').value=target.dataset.playSelect;
      byId('play-credit-note').textContent='Selected isolated Play account '+target.dataset.playSelect;
    };
    try{
      const catalog=await api('GET','play-testers/catalog');
      const select=byId('play-item-catalog');
      select.innerHTML=(catalog.items||[]).map(item=>'<option value="'+esc(item.id)+'">'+
        esc(item.name+' · '+item.kind+' · '+item.id)+'</option>').join('')||
        '<option value="">No seeded Play cosmetic items</option>';
    }catch(error){byId('play-item-note').textContent='Play catalogue unavailable: '+error.message;}
    byId('play-credit-submit').onclick=async()=>{
      const button=byId('play-credit-submit'),id=byId('play-credit-id').value.trim();
      const raw=byId('play-credit-coins').value.trim();
      const coins=Number(raw),reason=byId('play-credit-reason').value.trim();
      const note=byId('play-credit-note');
      if(!/^[0-9]{8}$/.test(id)||!/^[0-9]+$/.test(raw)||
         !Number.isSafeInteger(coins)||coins<1||coins>1000000||
         reason.length<8||reason.length>200){
        note.textContent='Enter an 8-digit Play ID, 1–1,000,000 coins and an 8–200 character reason.';return;
      }
      if(!window.confirm('Give '+fmt(coins)+' NON-REDEEMABLE TEST coins to Play ID '+id+
        '? Staging and real wallets will remain unchanged.'))return;
      const fingerprint=id+':'+coins+':'+reason;
      if(pendingCredit?.fingerprint!==fingerprint)pendingCredit={fingerprint,request_id:newReceipt('play-credit')};
      button.disabled=true;
      try{
        const result=await api('POST','play-testers/coins',{
          target_public_id:id,coins,reason,request_id:pendingCredit.request_id
        });
        pendingCredit=null;
        note.textContent=(result.duplicate?'Already granted. ':'Credit confirmed. ')+
          'New Play balance: '+fmt(result.balance_after)+' virtual coins.';
        await Promise.all([refresh(),refreshCredits()]);
      }catch(error){note.textContent='Not confirmed; retry with the same ID, amount and reason. '+error.message;}
      finally{button.disabled=false;}
    };
    byId('play-item-submit').onclick=async()=>{
      const button=byId('play-item-submit'),id=byId('play-item-id').value.trim();
      const item_id=byId('play-item-catalog').value,note=byId('play-item-note');
      if(!/^[0-9]{8}$/.test(id)||!item_id){note.textContent='Select an 8-digit Play ID and item.';return;}
      if(!window.confirm('Give '+item_id+' to Play ID '+id+' ONLY in the virtual test?'))return;
      const fingerprint=id+':'+item_id;
      if(pendingItem?.fingerprint!==fingerprint)pendingItem={fingerprint,request_id:newReceipt('play-item')};
      button.disabled=true;
      try{
        const result=await api('POST','play-testers/cosmetics/grant',{
          target_public_id:id,item_id,request_id:pendingItem.request_id
        });
        pendingItem=null;
        note.textContent=(result.duplicate?'Already granted. ':'Granted and equipped. ')+
          'Ask the Play tester to refresh their Backpack/Profile.';
      }catch(error){note.textContent='Not confirmed; retry the same ID and item. '+error.message;}
      finally{button.disabled=false;}
    };
    byId('play-user-refresh').onclick=refresh;
    let timer;
    input.oninput=()=>{clearTimeout(timer);timer=setTimeout(refresh,300);};
    await Promise.all([refresh(),refreshCredits()]);
  };
  // All counts and country settings come from D1. Never show template data
  // or allow a support/finance account to change country configuration.
  P.countryManager=async function(){
    const root=byId('pg');
    if(role!=='super'){root.innerHTML=card('Country Management','Super Admin access required.');return;}
    root.innerHTML='<div class="card"><h3>🌍 Country Management · Staging</h3>'+
      '<p class="n">Separate country settings on the shared server. Counts are saved user/room totals, not live visitors. Per-country room banners are managed from Room Banners.</p>'+
      '<div id="sh-country-list">Loading verified country records…</div></div>'+
      '<div class="card"><h3>Edit country settings</h3>'+
      '<form id="sh-country-form">'+
      '<label>Two-letter country code<input class="field" id="sh-country-code" required maxlength="2" pattern="[A-Za-z]{2}" placeholder="BD"></label>'+
      '<label>Pinned country room ID (optional)<input class="field" id="sh-country-pin" maxlength="8" pattern="[0-9]{8}" placeholder="10000001"></label>'+
      '<label>Country notice (optional)<textarea class="field" id="sh-country-notice" maxlength="280" rows="3"></textarea></label>'+
      '<button class="btn" type="submit">Save country settings</button></form>'+
      '<p class="n" id="sh-country-status" role="status"></p></div>'+
      '<div class="card"><h3>Set user location or location-change price</h3>'+
      '<div id="sh-country-location">Loading verified location controls…</div></div>';
    const list=byId('sh-country-list'),form=byId('sh-country-form'),status=byId('sh-country-status');
    loadLocationSettings(byId('sh-country-location'),'staging');
    let data;
    try{data=await api('GET','countries');}
    catch(error){list.textContent='Country records unavailable: '+error.message;return;}
    if(!list.isConnected)return;
    const rows=data.countries||[];
    const versions=new Map(rows.map(row=>[row.country_code,row]));
    const names=typeof Intl.DisplayNames==='function'?new Intl.DisplayNames(['en'],{type:'region'}):null;
    list.innerHTML='<p class="n">Select a country to edit its notice or pinned room. Add an ISO country code manually for a new country.</p>'+
      window.T(['Country','Users','Rooms','Pinned Room','Edit'],
        rows.map(row=>[
          esc((names?.of(row.country_code)||row.country_code)+' ('+row.country_code+')'),
          fmt(row.user_count),fmt(row.room_count),
          esc(row.pinned_room_id||'—'),
          '<button type="button" class="btn s" data-country-code="'+esc(row.country_code)+'">Edit</button>'
        ]));
    const pick=code=>{
      const row=versions.get(code)||{country_code:code,pinned_room_id:'',notice:'',revision:0};
      byId('sh-country-code').value=code;
      byId('sh-country-pin').value=row.pinned_room_id||'';
      byId('sh-country-notice').value=row.notice||'';
      status.textContent='Editing '+code+' · revision '+row.revision;
    };
    list.onclick=e=>{const button=e.target.closest('button[data-country-code]');if(button)pick(button.dataset.countryCode);};
    if(rows.length)pick(rows[0].country_code);
    form.onsubmit=async e=>{
      e.preventDefault();
      const code=byId('sh-country-code').value.trim().toUpperCase();
      const pin=byId('sh-country-pin').value.trim();
      const notice=byId('sh-country-notice').value;
      if(!/^[A-Z]{2}$/.test(code)||pin&&!/^[0-9]{8}$/.test(pin)){
        status.textContent='Enter a valid ISO country code and optional 8-digit room ID.';return;
      }
      const old=versions.get(code);
      const button=form.querySelector('button[type=submit]');
      if(!window.confirm('Save country settings for '+code+'?'))return;
      button.disabled=true;status.textContent='Saving verified country settings…';
      try{
        const saved=await api('PUT','countries/'+code,{
          pinned_room_id:pin,notice,expected_revision:Number(old?.revision)||0
        });
        versions.set(code,{...old,...saved});
        status.textContent='Saved '+code+' · revision '+saved.revision+
          '. Country banners: use the Room Banners module.';
      }catch(error){status.textContent='Country update not saved: '+error.message;}
      finally{button.disabled=false;}
    };
  };

  P.rooms=async function () {
    const root=byId('pg');root.innerHTML=card('Rooms','Loading verified room and live presence…');
    try{
      const data=await api('GET','rooms');
      const tracked=data.live_presence_tracked===true;
      root.innerHTML='<div class="card"><h3>Verified rooms and active visitors</h3>'+
        '<p class="n">'+(tracked?
          'Live visitor counts include authenticated activity seen in the last 90 seconds.':
          'Live activity service is temporarily unavailable; saved members are not online counts.')+
        '</p><input id="room-id-search" inputmode="numeric" aria-label="Room ID" placeholder="Room ID"><button class="btn" id="room-find">Inspect room</button><button class="btn" type="button" id="room-refresh">Refresh live counts</button>'+
        window.T(['Room ID','Name','Owner ID','Online (90s)','Saved members','Seats','Inspect'],
        (data.rooms||[]).map(r=>[
          esc(r.id),esc(r.name),esc(r.owner_public_id||''),
          r.online_count==null?'Untracked':fmt(r.online_count),
          fmt(r.members),fmt(r.seat_count),
          '<button type="button" class="btn s" data-room-id="'+esc(r.id)+'">Members</button>'
        ]))+'<div id="room-members-detail"></div></div>';
      const roomDetail=byId('room-members-detail');
      roomDetail.tabIndex=-1;
      roomDetail.setAttribute('aria-live','polite');
      byId('room-refresh').after(roomDetail);
      root.onclick=async e=>{
        if(e.target.closest('#room-refresh')){await P.rooms();return;}
        const button=e.target.closest('button[data-room-id],#room-find');
        if(!button||button.disabled)return;
        const roomId=button.dataset.roomId||byId('room-id-search').value.trim();
        const detail=byId('room-members-detail');
        if(!/^[0-9]{8}$/.test(roomId)){detail.textContent='Enter an 8-digit Room ID.';return;}
        detail.dataset.request=roomId;
        button.disabled=true;
        detail.textContent='Loading saved membership…';
        detail.focus();
        try{
          const info=await api('GET','rooms/'+encodeURIComponent(roomId)+'/members');
          if(detail.dataset.request!==roomId)return;
          detail.innerHTML='<h3>Members of '+esc(info.room.name)+' ('+esc(info.room.id)+')</h3>'+
            '<p>Owner '+esc(info.room.owner_id??'Unknown')+' · '+fmt(info.room.seat_count)+' seats</p>'+
            T(['Seat','Member','Mic setting'],Array.from({length:info.room.seat_count},(_,i)=>{
              const occupant=info.members.find(m=>m.seat_no===i+1);
              return [fmt(i+1),occupant?esc(occupant.name):'Empty',occupant?(occupant.muted?'Muted':'Unmuted'):'—'];
            }))+
            T(['User ID','Name','Room role','Presence','Last voice heartbeat'],
              info.members.map(m=>[esc(m.public_id),esc(m.name),esc(m.role),esc(m.presence||'Unknown'),
                m.voice_seen_ms?esc(new Date(m.voice_seen_ms).toLocaleTimeString()):
                info.voice_tracked?'None in last 60s':'Unavailable']));
        }catch(error){if(detail.dataset.request===roomId)detail.textContent=error.message;}
        finally{button.disabled=false;}
      };
      const lookup=takeLookup('rooms');
      if(lookup){byId('room-id-search').value=lookup;byId('room-find').click();}
    }catch(error){root.innerHTML=card('Rooms unavailable',error.message);}
  };

  P.musicLibrary=async function(){
    const root=byId('pg');
    root.innerHTML=card('🎵 Room Music Library','Loading Super Admin music catalogue…');
    try{
      const data=await api('GET','music-library');
      const rows=Array.isArray(data.tracks)?data.tracks:[];
      root.innerHTML='<div class="card"><h3>🎵 Room Music Library</h3>'+
        '<p class="n">Add direct HTTPS audio-file links to music you own or are licensed to stream. '+
        'Room Owner and Room Admin can play these songs for every listener. '+
        'No MP3 bytes are uploaded into D1, and listener wallets are not affected.</p>'+
        '<label>Song title<input id="sh-music-title" class="field" maxlength="100" placeholder="Song title"></label>'+
        '<label>Direct HTTPS audio URL<input id="sh-music-url" class="field" type="url" '+
        'placeholder="https://example.com/music/song.mp3"></label>'+
        '<button type="button" id="sh-music-add" class="btn">Add to Music Library</button>'+
        '<div style="margin-top:16px">'+window.T(['ID','Title','Source','Status','Action'],rows.map(track=>[
          fmt(track.id),esc(track.title),
          '<a href="'+esc(track.url)+'" target="_blank" rel="noopener noreferrer">Play / Check</a>',
          track.active?'Active':'Disabled',
          '<button type="button" class="btn s" data-music-id="'+esc(track.id)+'">'+
          (track.active?'Disable':'Enable')+'</button>'
        ]))+'</div></div>';
      byId('sh-music-add').onclick=async()=>{
        const button=byId('sh-music-add');
        const title=byId('sh-music-title').value.trim();
        const url=byId('sh-music-url').value.trim();
        if(!title||!url){note('Enter a title and direct HTTPS MP3 link');return;}
        button.disabled=true;
        try{await api('POST','music-library',{title,url});note('Music Library updated ✓');await P.musicLibrary();}
        catch(error){note('Music not added: '+error.message);button.disabled=false;}
      };
      root.querySelectorAll('[data-music-id]').forEach(button=>{
        button.onclick=async()=>{
          const item=rows.find(row=>String(row.id)===button.dataset.musicId);
          if(!item)return;
          button.disabled=true;
          try{
            await api('PATCH','music-library',{id:Number(item.id),title:item.title,
              url:item.url,active:!item.active});
            note('Music track updated ✓');await P.musicLibrary();
          }catch(error){note('Music update failed: '+error.message);button.disabled=false;}
        };
      });
    }catch(error){root.innerHTML=card('Music Library unavailable',error.message);}
  };

  P.daily=async function(){
    const root=byId('pg');
    root.innerHTML='<div class="card"><h3>🎁 Verified Daily Check-in</h3>'+
      '<p class="n">Rewards are credited once per UTC day to the real wallet and immutable ledger.</p>'+
      '<div id="daily-stats">Loading server totals…</div></div>'+
      '<div class="card"><h3>7-day coin rewards</h3>'+
      '<div class="row" id="daily-config-fields">Loading…</div>'+
      (role==='super'?'<button class="btn s" id="daily-save" type="button">Save reward amounts</button>':'')+
      '<p class="n" id="daily-note">Only Super Admin may edit future rewards (1–1,000,000 coins per day). Previous claims never change.</p></div>'+
      '<div class="card"><h3>✨ Daily Task Coins</h3>'+
      '<p class="n">Each verified activity can be claimed once per UTC day. Tasks reset every UTC midnight; coin receipts never reset.</p>'+
      '<div class="row" id="daily-task-admin-fields">Loading…</div>'+
      (role==='super'?'<button class="btn s" id="daily-task-save" type="button">Save task coins</button>':'')+
      '<p class="n" id="daily-task-admin-note">Only Super Admin can edit future Follow/Gift task rewards.</p></div>'+
      '<div class="card"><h3>🤝 Verified invites</h3>'+
      '<p class="n">Current rates are shown below. Only future verified grants use updated settings; historical coin and USD receipts remain unchanged.</p>'+
      '<div id="daily-invite-report">Loading verified referrals…</div></div>'+
      '<div class="card"><h3>⚙️ Invitation, recharge & payout settings</h3>'+
      '<p class="n">Super Admin may edit all reward values. USD options are in cents (5000 = $50). Changes apply to future transactions only.</p>'+
      '<div class="row" id="daily-invite-rules-fields">Loading…</div>'+
      (role==='super'?'<button class="btn s" id="daily-invite-rules-save" type="button">Save all invite rules</button>':'')+
      '<p class="n" id="daily-invite-rules-status"></p></div>'+
      '<div class="card"><h3>💵 Invite USD review & withdrawals</h3>'+
      '<p class="n">Dollar earnings must be screened for fake accounts. Do NOT mark a withdrawal paid before external payout and identity verification. Coin balances do not convert to cash.</p>'+
      '<div id="daily-invite-cash">Loading pending USD entries…</div></div>';
    const stats=byId('daily-stats'),fields=byId('daily-config-fields'),note=byId('daily-note');
    try{
      const result=await api('GET','daily');
      stats.innerHTML=window.T(['UTC day','Claims today','Coins awarded today'],[
        [esc(result.utc_day),fmt(result.claims_today),fmt(result.coins_awarded_today)]
      ]);
      fields.innerHTML=(result.rewards||[]).map((reward,i)=>
        '<label style="display:inline-grid;gap:5px"><span>Day '+(i+1)+'</span>'+
        '<input type="number" class="field" min="1" max="1000000" id="daily-day-'+(i+1)+
        '" value="'+esc(reward)+'" '+(role==='super'?'':'disabled')+'></label>').join('');
      const taskPanel=byId('daily-task-admin-fields');
      const rewards=result.task_rewards||{};
      taskPanel.innerHTML=[['follow','🤝 Follow a friend'],['gift','🎁 Send a gift']]
        .map(([key,title])=>'<label style="display:inline-grid;gap:5px"><span>'+
        title+'</span><input type="number" class="field" min="1" max="1000" '+
        'id="daily-task-'+key+'" value="'+esc(rewards[key]||'')+'" '+
        (role==='super'?'':'disabled')+'></label>').join('')+
        '<p class="n">Task coins paid today: '+fmt(result.task_coins_awarded_today)+
        ' · Claims: '+fmt(result.task_claims_today)+'</p>';
    }catch(error){stats.textContent=error.message;fields.textContent='Rewards unavailable.';return;}
    try{
      const invites=await api('GET','invites');
      const table=window.T(['Inviter ID','New user ID','Joined'],(invites.referrals||[]).map(r=>[
        esc(r.inviter_public_id),esc(r.referred_public_id),esc(r.joined_at||'')
      ]));
      byId('daily-invite-report').innerHTML='<p class="n">Total verified invites: <b>'+
        fmt(invites.total_invites)+'</b></p>'+
        window.T(['Bonus type','Coin rewards credited','Transactions'],
          (invites.bonus_totals||[]).map(r=>[esc(r.reason),fmt(r.coins),fmt(r.count)]))+
        window.T(['Cash earning state','US cents','Referrals'],
          (invites.usd_earning_totals||[]).map(r=>[esc(r.status),fmt(r.cents),fmt(r.count)]))+table;
    }catch(error){byId('daily-invite-report').textContent=error.message;}
    const ruleSpecs=[
      ['inviter_coins','Inviter coins',0,1000000],
      ['invitee_coins','New member coins',2000,1000000],
      ['invite_usd_cents','Inviter USD cents',0,10000],
      ['inviter_recharge_percent','Referrer recharge %',0,50],
      ['first_recharge_percent','First recharge bonus %',0,100],
      ['recharge_coins_per_usd','Coins per $1',1000,1000000],
      ['withdrawal_option_1_cents','Withdrawal #1 cents',1000,1000000],
      ['withdrawal_option_2_cents','Withdrawal #2 cents',1000,1000000],
      ['claim_window_hours','Invitation claim hours',1,168]
    ];
    try{
      const loaded=await api('GET','invites/rules');
      const config=loaded.rules||{};
      byId('daily-invite-rules-fields').innerHTML=ruleSpecs.map(([key,label,min,max])=>
        '<label style="display:inline-grid;gap:5px"><span>'+esc(label)+'</span>'+
        '<input type="number" class="field" min="'+min+'" max="'+max+'" step="1" ' +
        'id="sh-invite-config-'+key+'" value="'+esc(config[key])+'" '+
        (role==='super'?'':'disabled')+'></label>').join('');
      byId('daily-invite-rules-status').textContent='Version '+fmt(config.version)+
        ' · Changes take effect after Save.';
      byId('daily-invite-rules-save')?.addEventListener('click',async event=>{
        const button=event.currentTarget;
        const next={};
        for(const [key] of ruleSpecs){
          const raw=byId('sh-invite-config-'+key)?.value.trim()||'';
          if(!/^\d+$/.test(raw)){note('Enter whole numbers for all invite settings');return;}
          next[key]=Number(raw);
        }
        if(next.withdrawal_option_1_cents>=next.withdrawal_option_2_cents){
          note('Withdrawal option #1 must be less than #2');return;
        }
        if(!window.confirm('Apply these rates to all FUTURE Sharika invitations, first recharges and withdrawal requests?'))return;
        button.disabled=true;
        try{
          await api('PATCH','invites/rules',{rules:next,expected_version:Number(config.version)});
          note('Reward settings saved for future verified transactions.');
          await P.daily();
        }catch(error){note('Invite rule save failed: '+error.message);button.disabled=false;}
      });
    }catch(error){byId('daily-invite-rules-fields').textContent='Settings unavailable: '+error.message;}
    const reviewPanel=byId('daily-invite-cash');
    try{
      const [earningData,withdrawData,inboxData]=await Promise.all([
        api('GET','invites/earnings'),api('GET','invites/withdrawals'),
        api('GET','invites/inbox')
      ]);
      const earn=(earningData.earnings||[]).filter(x=>x.status==='pending');
      const withdrawals=(withdrawData.withdrawals||[]).filter(x=>x.status==='pending');
      const unread=(inboxData.messages||[]).filter(x=>x.status==='pending');
      reviewPanel.innerHTML='<h4>🔔 Owner finance inbox · '+fmt(unread.length)+
        ' waiting bank withdrawal messages</h4>'+
        (unread.length?window.T(['Message','User ID','Requested'],unread.map(x=>[
          '🏦 Bank withdrawal #'+fmt(x.withdrawal_id)+' · $'+
          (Number(x.amount_cents)/100).toFixed(2),esc(x.user_id),
          esc(x.created_at||'')])):'<p class="n">No new bank withdrawal requests.</p>')+
        '<h4>Pending referral cash earnings</h4>'+
        window.T(['Inviter','New user','USD','Review'],earn.map(x=>[
          esc(x.inviter_id),esc(x.referred_id),'$'+(x.amount_cents/100).toFixed(2),
          '<button class="btn s" type="button" data-invite-verify="'+esc(x.referred_id)+
          '" data-approve="yes">Approve</button> '+
          '<button class="btn s" type="button" data-invite-verify="'+esc(x.referred_id)+
          '" data-approve="no">Reject</button>'
        ]))+'<h4>Pending withdrawal requests</h4>'+
        window.T(['Request','User ID','USD','Bank / finance review'],withdrawals.map(x=>[
          fmt(x.id),esc(x.public_id),'$'+(x.amount_cents/100).toFixed(2),
          '<span>🏦 •••• '+esc(x.bank_account_last4||'not supplied')+'</span> ' +
          '<button class="btn s" type="button" data-invite-bank="'+fmt(x.id)+'">View bank details</button> '+
          '<button class="btn s" type="button" data-invite-withdraw-review="'+fmt(x.id)+
          '" data-review-status="paid">Confirm paid</button> '+
          '<button class="btn s" type="button" data-invite-withdraw-review="'+fmt(x.id)+
          '" data-review-status="rejected">Reject</button>'
        ]))+'<p class="n">Only completed external payments may be marked paid. '+
        'This panel does not initiate a bank or mobile-money transfer.</p>'+
        '<div id="sh-invite-bank-detail" class="n" aria-live="polite"></div>';
      reviewPanel.onclick=async event=>{
        const earning=event.target.closest('[data-invite-verify]');
        const payout=event.target.closest('[data-invite-withdraw-review]');
        const bank=event.target.closest('[data-invite-bank]');
        if(!earning&&!payout&&!bank)return;
        const button=earning||payout||bank;if(button.disabled)return;
        button.disabled=true;
        try{
          if(bank){
            const detail=await api('GET','invites/withdrawals/'+bank.dataset.inviteBank);
            const record=detail.bank||{};
            byId('sh-invite-bank-detail').innerHTML='<div class="card">'+
              '<b>🔐 Restricted bank transfer instructions · #'+fmt(detail.id)+'</b>'+
              '<p>Name: '+esc(detail.name)+' · User '+esc(detail.user_id)+'</p>'+
              '<p>Bank: '+esc(record.bank_name)+'</p>'+
              '<p>Account holder: '+esc(record.account_holder)+'</p>'+
              '<p>Account number: '+esc(record.account_number)+'</p>'+
              '<p>Branch: '+esc(record.branch)+'</p>'+
              '<p>Amount: $'+(Number(detail.amount_cents)/100).toFixed(2)+'</p>'+
              '<p>Transfer manually outside Sharika, then record the payment reference.</p></div>';
          }else if(earning){
            const approved=earning.dataset.approve==='yes';
            if(!window.confirm((approved?'Approve':'Reject')+' USD earning from '+
              earning.dataset.inviteVerify+' after checking the real account?'))return;
            await api('POST','invites/earnings/verify',{
              referred_public_id:earning.dataset.inviteVerify,approved
            });
          }else{
            const paid=payout.dataset.reviewStatus==='paid';
            let reference='';
            if(paid){
              if(!window.confirm('Have you VERIFIED the identity and ALREADY PAID this '+
                'withdrawal outside Sharika? This will NOT transfer funds.'))return;
              reference=(window.prompt('Enter the confirmed external payment transaction ID')||'').trim();
              if(!/^[A-Za-z0-9:/._-]{8,120}$/.test(reference))throw Error('Valid payment reference required');
            }else if(!window.confirm('Reject this withdrawal and release its reserved USD?'))return;
            await api('POST','invites/withdrawals/review',{
              withdrawal_id:Number(payout.dataset.inviteWithdrawReview),
              status:paid?'paid':'rejected',payment_reference:reference,
              confirm_identity_verified:paid,confirm_external_payment:paid
            });
          }
          await P.daily();
        }catch(error){note('Cash review failed: '+error.message);}
        finally{button.disabled=false;}
      };
    }catch(error){reviewPanel.textContent='Cash review unavailable: '+error.message;}
    if(role!=='super')return;
    byId('daily-save')?.addEventListener('click',async event=>{
      const rewards=Array.from({length:7},(_,i)=>{
        const raw=byId('daily-day-'+(i+1))?.value.trim()||'';
        return /^\d+$/.test(raw)?Number(raw):NaN;
      });
      if(rewards.some(n=>!Number.isSafeInteger(n)||n<1||n>1000000)){
        note.textContent='Every reward must be a whole number from 1 to 1,000,000 coins.';return;
      }
      if(!window.confirm('Save these 7 daily reward values? Existing claims will stay unchanged.'))return;
      const button=event.currentTarget;button.disabled=true;
      try{
        await api('PATCH','daily',{rewards});
        note.textContent='Daily rewards saved and audited. Future claims use the new values.';
      }catch(error){note.textContent='Update failed: '+error.message;}
      finally{button.disabled=false;}
    });
    byId('daily-task-save')?.addEventListener('click',async event=>{
      const follow=byId('daily-task-follow')?.value.trim()||'';
      const gift=byId('daily-task-gift')?.value.trim()||'';
      const task_rewards={follow:Number(follow),gift:Number(gift)};
      const hint=byId('daily-task-admin-note');
      if(!/^\d+$/.test(follow)||!/^\d+$/.test(gift)||
        Object.values(task_rewards).some(n=>!Number.isSafeInteger(n)||n<1||n>1000)){
        hint.textContent='Use 1–1,000 whole coins for each task.';return;
      }
      if(!window.confirm('Save future task rewards? Existing receipts stay unchanged.'))return;
      const button=event.currentTarget;button.disabled=true;
      try{
        await api('PATCH','daily',{task_rewards});
        hint.textContent='Task coin amounts saved and audited. Tomorrow and unclaimed tasks use these amounts.';
      }catch(error){hint.textContent='Update failed: '+error.message;}
      finally{button.disabled=false;}
    });
  };

  async function loadLocationSettings(panel,environment){
    if(!panel)return;
    const endpoint=environment==='play'?'play-testers/location':'location';
    let current;
    try{current=await api('GET',endpoint);}
    catch(error){panel.textContent='Location settings unavailable: '+error.message;return;}
    if(!panel.isConnected)return;
    panel.innerHTML='<form id="sh-location-price-form">'+
      '<label>Location change price (coins)<input name="coins" class="field" type="number" min="0" max="1000000000" step="1" required></label>'+
      '<p class="n">Use 0 to make location changes free for everyone.</p>'+
      '<button class="btn" type="submit">Save price</button></form>'+
      '<form id="sh-location-user-form">'+
      '<label>Sharika user ID<input name="user" class="field" inputmode="numeric" pattern="[0-9]{8}" required></label>'+
      '<label>Two-letter country code<input name="country" class="field" placeholder="BD" pattern="[A-Za-z]{2}" maxlength="2" required></label>'+
      '<button class="btn" type="submit">Set location free for this user</button></form>'+
      '<p class="n" role="status"></p>';
    const priceForm=panel.querySelector('#sh-location-price-form');
    const userForm=panel.querySelector('#sh-location-user-form');
    const status=panel.querySelector('[role="status"]');
    priceForm.elements.coins.value=current.coins;
    async function save(form,method,body,message){
      const button=form.querySelector('button');
      button.disabled=true;
      try{
        const saved=await api(method,endpoint,body);
        if(method==='PATCH')current=saved;
        status.textContent=message;
      }catch(error){status.textContent='Location update failed: '+error.message;}
      finally{button.disabled=false;}
    }
    priceForm.onsubmit=event=>{
      event.preventDefault();
      const coins=Number(priceForm.elements.coins.value);
      save(priceForm,'PATCH',{coins,expected_coins:current.coins},'Location price saved.');
    };
    userForm.onsubmit=event=>{
      event.preventDefault();
      const target_public_id=userForm.elements.user.value;
      const country=userForm.elements.country.value.toUpperCase();
      if(!window.confirm('Set location to '+country+' for ID '+target_public_id+' at no coin cost?'))return;
      save(userForm,'POST',{target_public_id,country},'User location saved at no coin cost.');
    };
  }

  // Packages stay under the existing Finance workflow. The exchange rate
  // is a real D1 setting: only Super Admin may change it, with a server audit.
  P.money=async function(environment="play"){
    const endpoint=environment==="play"?"play-testers/exchange-rate":"exchange-rate";
    const root=byId('pg');
    root.innerHTML='<div class="card"><h3>💎 Diamond Exchange Percentage</h3>'+
      '<p class="n">Set the coins per 100 diamonds and the maximum diamonds in one exchange.</p>'+
      '<label>Environment <select id="sh-exchange-environment"><option value="play">Google Play</option>'+
      '<option value="staging">Staging</option></select></label>'+
      '<div id="sharika-exchange-admin">Loading verified exchange percentage…</div></div>'+
      (role==='super'?'<div class="card"><h3>Country / Location</h3>'+
        '<div id="sh-location-admin">Loading location settings…</div></div>':'')+
      card('Recharge packages','Verified payment packages are managed separately. No demo credits.');
    const picker=byId('sh-exchange-environment');
    picker.value=environment;
    picker.onchange=()=>P.money(picker.value);
    loadLocationSettings(byId('sh-location-admin'),environment);
    const panel=byId('sharika-exchange-admin');
    try{
      const current=await api('GET',endpoint);
      if(!panel?.isConnected)return;
      const currentPercent=Number((100*Number(current.coins_per_unit)/
        Number(current.diamonds_per_unit)).toFixed(2));
      const canEdit=role==='super'&&current.editable;
      panel.innerHTML='<p class="n"><b id="sharika-exchange-current"></b></p>'+
        (canEdit?'<label for="sharika-exchange-percent">Exchange Percentage (%)</label>'+
          '<div class="row">'+
          '<button class="btn s" type="button" id="sharika-percent-minus" aria-label="Decrease percentage">−</button>'+
          '<input id="sharika-exchange-percent" class="field" type="number" min="1" max="10000" step="1" inputmode="numeric" value="'+
          Math.round(currentPercent)+'" aria-label="Exchange percentage">'+
          '<span>%</span>'+
          '<button class="btn s" type="button" id="sharika-percent-plus" aria-label="Increase percentage">+</button></div>'+
          '<p class="n" id="sharika-percent-preview" aria-live="polite"></p>'+
          (current.limit_editable?'<label for="sharika-exchange-limit">Maximum diamonds per exchange</label>'+
            '<input id="sharika-exchange-limit" class="field" type="number" inputmode="numeric" min="100" max="100000000" step="1" value="'+
            Number(current.configured_max_diamonds)+'">':'')+
          '<button class="btn" id="sharika-rate-save" type="button">Save exchange settings</button>':
          '<p class="n">'+(current.editable?
          'Only Super Admin can change this percentage.':
          'Exchange settings migration is pending. The existing rate remains active.')+'</p>')+
        '<p id="sharika-exchange-status" class="n" role="status"></p>';
      byId('sharika-exchange-current').textContent=
        'Current: '+currentPercent+'% · Revision '+current.revision;
      const input=byId('sharika-exchange-percent');
      const status=byId('sharika-exchange-status');
      const preview=byId('sharika-percent-preview');
      const validPercent=value=>Number.isSafeInteger(value)&&value>=1&&value<=10000;
      const showPreview=()=>{
        if(!preview)return;
        const percent=Number(input?.value);
        preview.textContent=input?.value!==''&&validPercent(percent)
          ?'100 💎 = '+percent+' 🪙'
          :'Enter a whole percentage between 1 and 10,000.';
      };
      input?.addEventListener('input',showPreview);
      for(const [id,delta] of [['sharika-percent-minus',-1],['sharika-percent-plus',1]]){
        byId(id)?.addEventListener('click',()=>{
          const value=Number(input.value);
          input.value=String(Math.max(1,Math.min(10000,
            (validPercent(value)?value:70)+delta)));
          showPreview();
        });
      }
      showPreview();
      byId('sharika-rate-save')?.addEventListener('click',async event=>{
        const button=event.currentTarget;
        const percent=Number(input.value);
        if(input.value===''||!validPercent(percent)){
          status.textContent='Enter a whole percentage between 1 and 10,000.';return;
        }
        const limit=byId('sharika-exchange-limit');
        const maximum=Number(limit?.value);
        if(limit&&(!Number.isSafeInteger(maximum)||maximum<100||maximum>100000000)){
          status.textContent='Enter a maximum between 100 and 100,000,000 diamonds.';return;
        }
        if(percent===currentPercent&&(!limit||maximum===current.configured_max_diamonds)){
          status.textContent='These exchange settings are already active.';return;
        }
        if(!window.confirm('Save '+percent+'% on '+environment+(limit?' with a maximum of '+maximum+' diamonds':'')+'?'))return;
        button.disabled=true;
        try{
          // Keep the existing audited D1 exchange API. The admin edits only
          // the percentage; the server uses an exact 100-diamond denominator.
          await api('PATCH',endpoint,{
            diamonds_per_unit:100,coins_per_unit:percent,
            ...(limit?{max_diamonds_per_exchange:maximum}:{}),
            expected_revision:current.revision
          });
          note('Exchange settings saved ✓');
          await P.money(environment);
        }catch(error){
          status.textContent='Percentage not changed: '+error.message;
          button.disabled=false;
        }
      });
    }catch(error){if(panel?.isConnected)panel.textContent='Percentage unavailable: '+error.message;}
  };


  // This editor arranges global template slots, never a member's owned items.
  // Published layouts and server-owned cosmetic selections remain independent.
  P.profileDesigner=async function(){
    const root=byId('pg');
    if(role!=='super'){
      root.innerHTML=card('Live Profile Designer','Only Super Admin can publish global profile layouts.');
      return;
    }
    root.innerHTML=card('Live Profile Designer',
      'Drag rows (desktop), or use ↑ ↓ on your phone. This changes where items appear, not which item a member owns.')+
      '<div class="card" id="sh-layout-editor">Loading saved templates…</div>';
    const box=byId('sh-layout-editor');
    let data;
    try{data=await api('GET','profile-layout');}
    catch(error){box.textContent='Could not load profile templates: '+error.message;return;}
    if(!box.isConnected)return;
    const groups={
      main:{sections:['hero','stats','wallet','collection','account'],
        identity:['avatar','svip','name','id']},
      public:{sections:['cover','identity','levels','stats','actions'],
        identity:['avatar','name','id']}
    };
    const label={
      hero:'Profile photo and identity',stats:'Followers and statistics',
      wallet:'Wallet and Recharge',collection:'Shop / Backpack / Collection',
      account:'Account and Features',cover:'Cover / Background',
      identity:'User name and identity',levels:'Wealth and Charm levels',
      actions:'Follow / Message / Gift buttons',avatar:'🖼️ Avatar + user-owned frame',
      svip:'👑 SVIP badge',name:'✍️ User name',id:'🆔 User ID'
    };
    const defaults={
      main:{sections:[...groups.main.sections],identity:[...groups.main.identity],
        frame_scale:142,tag_position:'id',medal_position:'id',background:'original'},
      public:{sections:[...groups.public.sections],identity:[...groups.public.identity],
        frame_scale:142,tag_position:'name',medal_position:'name',background:'original'}
    };
    const copy=x=>JSON.parse(JSON.stringify(x));
    const draft={
      main:copy(data.screens?.main?.draft||defaults.main),
      public:copy(data.screens?.public?.draft||defaults.public)
    };
    let screen='main',message='',busy=false;
    const isDirty=()=>JSON.stringify(draft[screen])!==JSON.stringify(data.screens[screen].draft);
    const opts=(list,value)=>list.map(([v,t])=>
      '<option value="'+v+'"'+(v===value?' selected':'')+'>'+esc(t)+'</option>').join('');
    function paint(){
      if(!box.isConnected)return;
      const current=draft[screen],state=data.screens[screen],enabled=!busy;
      const sectionRows=(type,items)=>items.map((key,i)=>
        '<div draggable="true" data-layout-row="'+type+'" data-key="'+key+'" '+
        'style="display:flex;align-items:center;gap:7px;background:#302044;border:1px solid #bfa174;'+
        'border-radius:11px;margin:5px 0;padding:8px;color:#ffeed1;touch-action:pan-y">'+
        '<span aria-hidden="true">⠿</span><span style="flex:1">'+esc(label[key]||key)+'</span>'+
        '<button class="btn s" type="button" data-move="'+type+':'+i+':-1" aria-label="Move up">↑</button>'+
        '<button class="btn s" type="button" data-move="'+type+':'+i+':1" aria-label="Move down">↓</button></div>'
      ).join('');
      const identityPreview=current.identity.map(k=>
        '<div style="order:'+current.identity.indexOf(k)+';text-align:center;padding:3px">'+
        (k==='avatar'?'<div style="margin:auto;width:70px;height:70px;border-radius:50%;'+
          'border:6px double #ffd26e;box-shadow:0 0 0 5px #a353b8;font-size:33px">👤</div>':
          k==='name'?'✦ Soverix Net ✦':k==='svip'?'👑 SVIP 7':'🆔 ID 1000001')+'</div>'
      ).join('');
      const previewSection=key=>{
        if(key==='hero'||key==='identity')
          return '<div style="padding:12px;display:flex;flex-direction:column">'+identityPreview+
          '<small style="color:#f9d597">Frame '+current.frame_scale+
          '% · Tag by '+current.tag_position+' · Medal by '+current.medal_position+'</small></div>';
        return '<div style="padding:10px;margin:6px;border:1px solid #a882c8;'+
          'border-radius:12px;background:#ffffff0e">'+esc(label[key]||key)+'</div>';
      };
      const preview=current.sections.map(previewSection).join('');
      const title='<div class="row"><h3>👑 Global profile placement</h3>'+
        '<select class="field" id="sh-layout-screen">'+
        opts([['main','My Main Profile'],['public','Other User / Public Profile']],screen)+
        '</select></div>';
      box.innerHTML=title+
        '<p class="n">All accounts use the same placement. Each account keeps its own name, ID, purchased frame, equipped tag and medals.</p>'+
        '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:14px">'+
        '<div><h4>Screen sections</h4>'+sectionRows('sections',current.sections)+
        '<h4>Inside identity</h4>'+sectionRows('identity',current.identity)+
        '<label>Frame size (%) <input class="field" id="sh-layout-frame" type="number" min="110" max="165" value="'+current.frame_scale+'"></label>'+
        '<div class="row"><label>Tag location <select class="field" id="sh-layout-tag">'+
        opts([['name','Under name'],['id','Under ID'],['avatar','On avatar']],current.tag_position)+
        '</select></label><label>Medal location <select class="field" id="sh-layout-medal">'+
        opts([['name','Under name'],['id','Under ID'],['avatar','On avatar']],current.medal_position)+
        '</select></label></div>'+
        '<label>Default background <select class="field" id="sh-layout-background">'+
        opts([['original','Original profile artwork'],['gold','Golden premium']],current.background)+
        '</select></label></div>'+
        '<div><h4>Live mobile preview</h4><div style="margin:6px auto;width:min(100%,290px);'+
        'border:5px solid #e8bc69;border-radius:28px;overflow:hidden;min-height:340px;'+
        'color:#ffe8b4;text-align:center;background:'+
        (current.background==='gold'?'linear-gradient(145deg,#a36e27,#281a27 66%)':
        'linear-gradient(145deg,#562169,#140c2c 60%)')+'">'+
        '<div style="background:#110d24;padding:10px">✦ Sharika '+(screen==='main'?'Main':'User')+' Profile ✦</div>'+
        preview+'</div><p class="n">Phone sizes may differ. Check on staging before publishing.</p></div></div>'+
        '<p class="n"><b>Draft revision '+state.revision+'</b> · '+
        (isDirty()?'Unsaved changes':'Saved draft')+'</p>'+
        '<div class="row"><button class="btn s" id="sh-layout-save" '+(enabled?'':'disabled')+'>Save Draft</button>'+
        '<button class="btn s" id="sh-layout-publish" '+(enabled?'':'disabled')+'>Publish to All</button>'+
        '<button class="btn s" id="sh-layout-rollback" '+(state.can_rollback&&enabled?'':'disabled')+'>Restore Previous</button>'+
        '<button class="btn s" id="sh-layout-reset">Reset Draft</button></div>'+
        '<p class="n" role="status" id="sh-layout-status">'+esc(message)+'</p>';
      byId('sh-layout-screen').onchange=e=>{screen=e.target.value;message='';paint();};
      const update=(key,transform)=>byId(key).onchange=e=>{transform(e.target.value);paint();};
      update('sh-layout-frame',v=>{draft[screen].frame_scale=Math.max(110,Math.min(165,Number(v)||142));});
      update('sh-layout-tag',v=>{draft[screen].tag_position=v;});
      update('sh-layout-medal',v=>{draft[screen].medal_position=v;});
      update('sh-layout-background',v=>{draft[screen].background=v;});
      function shift(group,i,j){
        const array=draft[screen][group];
        if(j<0||j>=array.length)return;
        const [item]=array.splice(i,1);array.splice(j,0,item);paint();
      }
      box.querySelectorAll('[data-move]').forEach(button=>{
        button.onclick=()=>{const [group,i,delta]=button.dataset.move.split(':');
          shift(group,Number(i),Number(i)+Number(delta));};
      });
      let dragged=null;
      box.querySelectorAll('[data-layout-row]').forEach(row=>{
        row.ondragstart=e=>{dragged={group:row.dataset.layoutRow,key:row.dataset.key};
          e.dataTransfer.effectAllowed='move';};
        row.ondragover=e=>{if(dragged?.group===row.dataset.layoutRow)e.preventDefault();};
        row.ondrop=e=>{
          e.preventDefault();
          if(!dragged||dragged.group!==row.dataset.layoutRow)return;
          const array=draft[screen][dragged.group];
          const from=array.indexOf(dragged.key),to=array.indexOf(row.dataset.key);
          if(from>=0&&to>=0)shift(dragged.group,from,to);
          dragged=null;
        };
      });
      byId('sh-layout-reset').onclick=()=>{draft[screen]=copy(state.published);message='Reset to published design (not saved).';paint();};
      byId('sh-layout-save').onclick=async()=>{
        busy=true;message='Saving draft…';paint();
        try{
          const result=await api('PATCH','profile-layout',{
            screen,expected_revision:state.revision,layout:copy(draft[screen])
          });
          data=result;message='Draft saved ✓ Only preview changed; app is unchanged.';
        }catch(error){message='Draft not saved: '+error.message;}
        finally{busy=false;paint();}
      };
      byId('sh-layout-publish').onclick=async()=>{
        if(isDirty()){message='Save Draft first, then Publish.';paint();return;}
        if(!window.confirm('Publish the saved '+screen+' layout to ALL Sharika members? Their purchased items and balances stay unchanged.'))return;
        busy=true;message='Publishing…';paint();
        try{
          data=await api('POST','profile-layout',{
            screen,expected_revision:state.revision,action:'publish'
          });
          message='Published ✓ Members see the new layout after profile refresh.';
        }catch(error){message='Not published: '+error.message;}
        finally{busy=false;paint();}
      };
      byId('sh-layout-rollback').onclick=async()=>{
        if(!window.confirm('Restore the previous '+screen+' published layout for all members?'))return;
        busy=true;message='Restoring…';paint();
        try{
          data=await api('POST','profile-layout',{
            screen,expected_revision:state.revision,action:'rollback'
          });
          draft[screen]=copy(data.screens[screen].draft);
          message='Previous published layout restored ✓';
        }catch(error){message='Restore failed: '+error.message;}
        finally{busy=false;paint();}
      };
    }
    paint();
  };

  P.cosmetics=async function(environment="play"){
    const root=byId('pg');
    if(role!=='super'){
      root.innerHTML=card('Frames, entry and name tags','Only Super Admin can manage prices or grant free styles to an ID.');
      return;
    }
    const play=environment!=='staging';
    const catalogPath=play?'play-testers/cosmetics':'cosmetics';
    const environmentName=play?'Google Play':'Staging';
    const numbered=(prefix,count)=>Array.from({length:count},(_,i)=>
      prefix+'-'+String(i+1).padStart(2,'0'));
    const roleFrames=[...Array.from({length:51},(_,i)=>i+1),54,55,56,57,58,59,60,61,62,63,64]
      .map(n=>'role-frame-'+String(n).padStart(2,'0'));
    const art={
      frame_style:['phoenix-fire','ice-wings','royal-dragon','vip7','royal-gold','violet-love',
        'ice-admin','golden-dragon','ice-dragon','violet-phoenix','castle-flag','lion-queen','phoenix-queen','tiger-queen',
        'vip5-animated',...numbered('svip-frame',8),
        ...[2,3,4,5].map(n=>'vip-royal-frame-'+String(n).padStart(2,'0')),
        ...[4,5].map(n=>'svip-royal-frame-'+String(n).padStart(2,'0')),
        'noble-gold-microphone',...roleFrames],
      entry_style:['phoenix','dragon-queen','ice-king','castle-flag','lion-queen','phoenix-queen','tiger-queen'],
      medal_style:['bronze','silver','gold','top-host',...numbered('svip-medal',8),
        ...[2,3,4,5].map(n=>'vip-royal-badge-'+String(n).padStart(2,'0')),
        ...[1,2,3,4,5].map(n=>'svip-royal-badge-'+String(n).padStart(2,'0'))],
      name_tag_style:['legend',...numbered('svip-tag',17)]
    };
    const kinds=Object.keys(art);
    const options=(list,selected)=>list.map(v=>'<option value="'+esc(v)+'"'+
      (v===selected?' selected':'')+'>'+esc(v.replaceAll('_',' '))+'</option>').join('');
    root.innerHTML=mediaStudio('cos-media')+card('Verified cosmetic inventory',
      'Manage frames, entry effects, Noble / medals and name tags for the selected environment.')+
      '<div class="card"><label>Environment <select class="field" id="sh-cos-environment">'+
      '<option value="play">Google Play</option><option value="staging">Staging</option></select></label></div>'+
      '<div class="card"><h3>Give or revoke a cosmetic</h3>'+
      '<p class="n">Enter the user ID from '+environmentName+'. Giving an item also equips it. '+
      'Revoke removes a direct admin grant from Backpack and unequips it if selected.</p>'+
      '<input class="field" id="sh-cos-user" maxlength="8" inputmode="numeric" '+
      'placeholder="Recipient Sharika ID (8 digits)" aria-label="Recipient Sharika ID">'+
      '<div class="row"><select class="field" id="sh-cos-grant-kind" aria-label="Cosmetic category">'+
      '<option value="frame_style">Frames</option><option value="medal_style">Medals</option>'+
      '<option value="entry_style">Entry effects</option><option value="name_tag_style">Name tags</option></select>'+
      '<input class="field" id="sh-cos-grant-filter" type="search" '+
      'placeholder="Search e.g. Role Frame 28" aria-label="Search cosmetics"></div>'+
      '<select class="field" id="sh-cos-grant-item" aria-label="Choose a frame or medal"></select>'+
      '<div class="row"><button class="btn s" type="button" id="sh-cos-grant">Give selected item to ID · Free</button>'+
      '<button class="btn s" type="button" id="sh-cos-revoke">Revoke admin grant</button></div>'+
      '<p class="n" role="status" id="sh-cos-note"></p></div>'+
      '<div id="sh-cosmetic-list">Loading server catalogue…</div>'+
      '<div class="card"><h3>Add new catalog item</h3>'+
      '<div class="row"><select class="field" id="sh-cos-kind">'+options(kinds,'entry_style')+'</select>'+
      '<input class="field" id="sh-cos-slug" maxlength="39" placeholder="New item ID (e.g. royal-arrival)"></div>'+
      '<div class="row"><input class="field" id="sh-cos-name" maxlength="80" placeholder="Display name">'+
      '<input class="field" id="sh-cos-price" type="number" min="1" max="1000000" placeholder="Coin price"></div>'+
      '<div class="row"><label>Existing bundled artwork <select class="field" id="sh-cos-art"></select></label>'+
      '<button class="btn s" type="button" id="sh-cos-create">Add item</button></div>'+
      '<div class="row"><input class="field" id="sh-cos-image" maxlength="500" type="url" placeholder="Image / still URL">'+
      '<input class="field" id="sh-cos-animation" maxlength="500" type="url" placeholder="Animated frame / entry video URL"></div>'+
      '<input class="field" id="sh-cos-audio" maxlength="500" type="url" placeholder="Optional separate entry sound URL">'+
      '<p class="n">Uploaded media overrides bundled artwork. Keep bundled artwork as a fallback for older app builds.</p></div>';
    const picker=byId('sh-cos-environment');
    picker.value=play?'play':'staging';
    picker.onchange=()=>P.cosmetics(picker.value);
    let pendingGrant,pendingRevoke;
    const receipt=(action,id,itemId,previous)=>{
      const key=id+':'+itemId;
      return previous?.key===key?previous:{key,id:action+':'+window.crypto.randomUUID()};
    };
    wireMediaStudio('cos-media',[
      ['sh-cos-image','New item · image'],['sh-cos-animation','New item · video / animation'],
      ['sh-cos-audio','New item · entry sound']]);
    const status=byId('sh-cos-note'),kind=byId('sh-cos-kind'),artSelect=byId('sh-cos-art');
    function fillArt(){artSelect.innerHTML=options(art[kind.value]||[],'');}
    kind.onchange=fillArt;fillArt();
    try{
      const data=await api('GET',catalogPath);
      if(!picker.isConnected)return;
      const items=Array.isArray(data.items)?data.items:[];
      const grantKind=byId('sh-cos-grant-kind'),grantFilter=byId('sh-cos-grant-filter');
      const grantItem=byId('sh-cos-grant-item');
      function fillGrantItems(){
        const query=grantFilter.value.trim().toLowerCase();
        const matches=items.filter(item=>item.kind===grantKind.value&&
          (!query||(item.name+' '+item.id).toLowerCase().includes(query)));
        grantItem.innerHTML=matches.length?matches.map(item=>
          '<option value="'+esc(item.id)+'">'+esc(item.name+' · '+item.id+
          (item.active?'':' · Admin-only') )+'</option>').join(''):
          '<option value="">No matching items in server catalogue</option>';
        grantItem.disabled=matches.length===0;
      }
      grantKind.onchange=fillGrantItems;
      grantFilter.oninput=fillGrantItems;
      fillGrantItems();
      const list=byId('sh-cosmetic-list');
      list.innerHTML=items.map(item=>'<div class="card"><h4>'+esc(item.id)+'</h4>'+
        '<div class="row"><label>Name <input class="field" data-cos-field="name" data-id="'+esc(item.id)+'" value="'+esc(item.name)+'"></label>'+
        '<label>Price coins <input class="field" type="number" min="1" max="1000000" data-cos-field="price" data-id="'+esc(item.id)+'" value="'+Number(item.price_coins)+'"></label></div>'+
        '<div class="row"><label>Artwork <select class="field" data-cos-field="art" data-id="'+esc(item.id)+'">'+
        options([...new Set([...(art[item.kind]||[]),item.art_key])],item.art_key)+'</select></label>'+
        '<div class="row"><label>Image URL<input class="field" type="url" maxlength="500" data-cos-field="image" data-id="'+esc(item.id)+'" value="'+esc(item.image_url||'')+'"></label>'+
        '<label>Animation / video URL<input class="field" type="url" maxlength="500" data-cos-field="animation" data-id="'+esc(item.id)+'" value="'+esc(item.animation_url||'')+'"></label>'+
        '<label>Sound URL<input class="field" type="url" maxlength="500" data-cos-field="audio" data-id="'+esc(item.id)+'" value="'+esc(item.audio_url||'')+'"></label></div>'+
        '<label><input type="checkbox" data-cos-field="active" data-id="'+esc(item.id)+'"'+
        (item.active?' checked':'')+'> Show in shop</label>'+
        '<button class="btn s" type="button" data-cos-save="'+esc(item.id)+'">Save</button>'+
        '<button class="btn s" type="button" data-cos-shop="'+esc(item.id)+'">'+
        (item.active?'Remove from shop':'Restore to shop')+'</button></div></div>').join('')||
        card('No catalogue','No cosmetic items have been seeded yet.');
      const field=(id,name)=>Array.from(list.querySelectorAll('[data-cos-field]'))
        .find(x=>x.dataset.id===id&&x.dataset.cosField===name);
      list.querySelectorAll('[data-cos-save],[data-cos-shop]').forEach(button=>{
        button.onclick=async()=>{
          const id=button.dataset.cosSave||button.dataset.cosShop;
          const item=items.find(x=>x.id===id);
          const price=Number(field(id,'price')?.value);
          if(!item||!Number.isSafeInteger(price)||price<1||price>1000000){
            status.textContent='Enter a coin price from 1 to 1,000,000.';return;
          }
          const row=button.closest('.card');
          const buttons=Array.from(row.querySelectorAll('button'));
          const active=button.dataset.cosShop?!item.active:field(id,'active').checked;
          if(!active&&item.active&&!window.confirm('Remove '+item.name+' from the '+environmentName+' shop?'))return;
          buttons.forEach(control=>{control.disabled=true;});
          try{
            await api('PATCH',catalogPath,{
              item_id:id,kind:item.kind,name:field(id,'name').value.trim(),
              price_coins:price,art_key:field(id,'art').value,
              image_url:field(id,'image').value.trim(),
              animation_url:field(id,'animation').value.trim(),
              audio_url:field(id,'audio').value.trim(),
              active
            });
            item.active=active;
            field(id,'active').checked=active;
            buttons.find(control=>control.dataset.cosShop).textContent=active?'Remove from shop':'Restore to shop';
            fillGrantItems();
            status.textContent='Saved: '+id;
          }catch(error){status.textContent='Not saved: '+error.message;}
          finally{buttons.forEach(control=>{control.disabled=false;});}
        };
      });
      byId('sh-cos-create').onclick=async event=>{
        const button=event.currentTarget;
        const price=Number(byId('sh-cos-price').value);
        const payload={kind:kind.value,slug:byId('sh-cos-slug').value.trim(),
          name:byId('sh-cos-name').value.trim(),art_key:artSelect.value,
          image_url:byId('sh-cos-image').value.trim(),
          animation_url:byId('sh-cos-animation').value.trim(),
          audio_url:byId('sh-cos-audio').value.trim(),
          price_coins:price};
        if(!/^[a-z0-9][a-z0-9-]{2,39}$/.test(payload.slug)||!Number.isSafeInteger(price)||
           price<1||price>1000000){status.textContent='Enter a valid slug and positive coin price.';return;}
        button.disabled=true;
        try{await api('POST',catalogPath,payload);await P.cosmetics(environment);note('Cosmetic added');}
        catch(error){status.textContent='Not added: '+error.message;button.disabled=false;}
      };
      byId('sh-cos-grant').onclick=async event=>{
        const button=event.currentTarget;
        const id=byId('sh-cos-user').value.trim(),itemId=byId('sh-cos-grant-item').value;
        if(!/^[0-9]{8}$/.test(id)||!itemId){
          status.textContent='Enter a verified 8-digit ID and select one cosmetic.';return;
        }
        const selected=items.find(item=>item.id===itemId);
        if(!selected||!window.confirm('Give '+selected.name+' to user ID '+id+
          ' in '+environmentName+' and equip it now?'))return;
        button.disabled=true;
        try{
          pendingGrant=receipt('cosmetic-grant',id,itemId,pendingGrant);
          const given=await api('POST',catalogPath+'/grant',play?
            {target_public_id:id,item_id:itemId,request_id:pendingGrant.id}:{public_id:id,item_id:itemId});
          pendingGrant=null;
          status.textContent=(given.duplicate?'Already owned; re-equipped: ':'Granted and equipped: ')+id+' · '+itemId;
        }catch(error){status.textContent='Grant failed: '+error.message;}
        finally{button.disabled=false;}
      };
      byId('sh-cos-revoke').onclick=async event=>{
        const button=event.currentTarget;
        const id=byId('sh-cos-user').value.trim(),itemId=grantItem.value;
        if(!/^[0-9]{8}$/.test(id)||!itemId){status.textContent='Enter an 8-digit ID and select an item.';return;}
        const item=items.find(row=>row.id===itemId);
        if(!item||!window.confirm('Revoke the direct grant for '+item.name+' from '+environmentName+' user '+id+'?'))return;
        pendingRevoke=receipt('cosmetic-revoke',id,itemId,pendingRevoke);
        button.disabled=true;
        try{
          await api('POST',catalogPath+'/revoke',{
            target_public_id:id,item_id:itemId,request_id:pendingRevoke.id
          });
          pendingRevoke=null;
          status.textContent='Grant revoked: '+id+' · '+itemId;
        }catch(error){status.textContent=error.message==='direct_admin_grant_not_found'?
          'This account does not have a removable direct grant for the selected item.':
          'Revoke failed: '+error.message;}
        finally{button.disabled=false;}
      };
    }catch(error){status.textContent='Cosmetics unavailable: '+error.message;}
  };

  // Revive the former placeholder Store and Medals pages too.
  P.store=P.cosmetics;
  P.md=P.cosmetics;

  // Premium policies are stored in D1, not localStorage. Super Admin can
  // enable/disable all three acquisition routes and configure every tier.
  P.premium=async function(){
    const root=byId('pg');
    root.innerHTML='<div class="card"><h3>👑 VIP / SVIP / Noble</h3>'+
      '<p class="n">Automatic gift/level qualification, coin purchases and admin grants '+
      'have independent switches. Changes affect new eligibility immediately; '+
      'past wallet receipts remain unchanged.</p><div id="sh-premium-settings">Loading…</div></div>'+
      '<div class="card"><h3>🔎 Member lookup & admin grant</h3>'+
      '<p class="n">Use the real eight-digit Sharika ID. Only Super Admin can grant or revoke.</p>'+
      '<input class="field" id="sh-premium-id" inputmode="numeric" maxlength="8" placeholder="8-digit user ID">'+
      '<button class="btn" id="sh-premium-lookup" type="button">Check member</button>'+
      '<div id="sh-premium-member" class="n"></div>'+
      (role==='super'?'<div class="row"><label>Grant tier <select id="sh-premium-grant-tier">'+
        '<option value="vip">VIP</option><option value="svip">SVIP</option>'+
        '<option value="noble">Noble</option><option value="none">Revoke manual/purchased tier</option>'+
        '</select></label><label>SVIP level <select id="sh-premium-grant-level" class="field" aria-label="SVIP level 1 to 8">'+
        Array.from({length:8},(_,i)=>'<option value="'+(i+1)+'">SVIP '+(i+1)+'</option>').join('')+
        '</select></label><label>Days <input id="sh-premium-grant-days" class="field" '+
        'type="number" min="1" max="365" value="30"></label></div>'+
        '<button class="btn s" id="sh-premium-grant" type="button">Confirm admin assignment</button>':'')+
      '<div id="sh-premium-result" role="status" class="n"></div>'+ 
      '<p class="n">SVIP 1–8 uses the eight verified animated frames, medals and nameplates. '+
      'A free admin grant adds the matching frame, entry, medal and nameplate to My Backpack. '+
      'Paid SVIP passes last 30 days. Users can equip any other owned frame later.</p></div>';
    const settingsRoot=byId('sh-premium-settings'),result=byId('sh-premium-result');
    let data;
    try{data=await api('GET','premium');}
    catch(error){settingsRoot.textContent='Premium config unavailable: '+error.message;return;}
    if(!settingsRoot.isConnected)return;
    const controls=[
      ['purchase_enabled','Coin purchases'],['admin_grant_enabled','Admin grants'],
      ['auto_enabled','Automatic qualification'],['auto_by_level','Qualify by wealth level'],
      ['auto_by_gifts','Qualify by gifts sent'],['svip_recharge_enabled','Qualify for SVIP by verified recharge']
    ];
    settingsRoot.innerHTML='<div class="row" style="display:flex;flex-wrap:wrap;gap:15px">'+
      controls.map(([key,label])=>'<label><input type="checkbox" data-pr-policy="'+key+'" '+
        (data.config.policy[key]?'checked':'')+(role==='super'?'':' disabled')+'> '+label+'</label>').join('')+
      '</div><div style="overflow-x:auto"><table style="width:100%;min-width:630px;text-align:left">'+
      '<thead><tr><th>Tier</th><th>Wealth Lv.</th><th>Gift coins</th><th>Buy price</th>'+
      '<th>Days</th><th>Daily bonus</th></tr></thead><tbody>'+
      (data.config.tiers||[]).map(t=>'<tr data-premium-tier="'+esc(t.tier)+'"><td><b>'+esc(t.tier.toUpperCase())+'</b></td>'+
        [['min_wealth_level',t.min_wealth_level],['min_gift_coins',t.min_gift_coins],
          ['price_coins',t.price_coins],['duration_days',t.duration_days],
          ['daily_bonus_coins',t.daily_bonus_coins]].map(([key,value])=>
          '<td><input type="number" inputmode="numeric" class="field" '+
          'data-premium-field="'+key+'" style="width:95px" min="0" value="'+esc(value)+'" '+
          (role==='super'?'':'disabled')+'></td>').join('')+'</tr>').join('')+
      '</tbody></table></div>'+
      '<p class="n">SVIP uses the prices below, not the legacy SVIP tier price above. '+
      'Every user purchase lasts 30 days; daily bonuses reset each UTC day.</p>'+
      '<h3>♛ SVIP 1–8 · Prices, Recharge Targets & Daily Rewards</h3>'+
      '<div style="overflow-x:auto"><table style="width:100%;min-width:490px;text-align:left">'+
      '<thead><tr><th>Level</th><th>30-day coin price</th><th>Recharge USD</th><th>Daily reward</th><th>Enabled</th></tr></thead><tbody>'+
      (data.config.svip_levels||[]).map(level=>'<tr data-svip-level="'+level.level+'">'+
        '<td><b>SVIP '+level.level+'</b></td>'+
        '<td><input type="number" inputmode="numeric" min="1" max="1000000000" class="field" '+
        'data-svip-field="price_coins" value="'+esc(level.price_coins)+'" '+(role==='super'?'':'disabled')+'></td>'+
        '<td><input type="number" inputmode="numeric" min="1" max="1000000" class="field" '+
        'data-svip-field="recharge_usd" value="'+esc(level.recharge_usd)+'" '+(role==='super'?'':'disabled')+'></td>'+
        '<td><input type="number" inputmode="numeric" min="0" max="1000000" class="field" '+
        'data-svip-field="daily_bonus_coins" value="'+esc(level.daily_bonus_coins)+'" '+(role==='super'?'':'disabled')+'></td>'+
        '<td><input type="checkbox" data-svip-enabled '+(level.enabled?'checked':'')+
        (role==='super'?'':' disabled')+'></td></tr>').join('')+
      '</tbody></table></div>'+
      (role==='super'?'<button class="btn s" id="sh-premium-save" type="button">Save premium rules</button>':'')+
      '<p class="n" id="sh-premium-config-note">UTC day reset · bonus claims recorded in wallet ledger.</p>';
    byId('sh-premium-save')?.addEventListener('click',async event=>{
      const button=event.currentTarget;
      const policy=Object.fromEntries(controls.map(([key])=>
        [key,!!settingsRoot.querySelector('[data-pr-policy="'+key+'"]')?.checked]));
      const tiers=[...settingsRoot.querySelectorAll('[data-premium-tier]')].map(row=>{
        const entry={tier:row.dataset.premiumTier};
        row.querySelectorAll('[data-premium-field]').forEach(field=>{
          entry[field.dataset.premiumField]=Number(field.value);
        });
        return entry;
      });
      const svip_levels=[...settingsRoot.querySelectorAll('[data-svip-level]')].map(row=>({
        level:Number(row.dataset.svipLevel),
        price_coins:Number(row.querySelector('[data-svip-field="price_coins"]')?.value),
        recharge_usd:Number(row.querySelector('[data-svip-field="recharge_usd"]')?.value),
        daily_bonus_coins:Number(row.querySelector('[data-svip-field="daily_bonus_coins"]')?.value),
        enabled:!!row.querySelector('[data-svip-enabled]')?.checked
      }));
      if(svip_levels.length!==8){byId('sh-premium-config-note').textContent='SVIP table unavailable';return;}
      if(!window.confirm('Save eight SVIP prices, daily coins and membership rules?'))return;
      button.disabled=true;
      try{await api('PATCH','premium',{policy,tiers,svip_levels});
        byId('sh-premium-config-note').textContent='Premium configuration saved and audited ✓';
      }catch(error){byId('sh-premium-config-note').textContent='Not saved: '+error.message;}
      finally{button.disabled=false;}
    });
    async function lookup(){
      const id=byId('sh-premium-id')?.value.trim()||'';
      if(!/^[0-9]{8}$/.test(id)){result.textContent='Enter a verified 8-digit ID';return;}
      const member=byId('sh-premium-member');member.textContent='Checking…';
      try{
        const response=await api('GET','premium?public_id='+id);
        const person=response.member;
        member.textContent=person?'ID '+id+' · '+person.tier.toUpperCase()+
          (person.svip_level?' '+person.svip_level:'')+' · '+person.source+' · Wealth Lv.'+person.wealth_level+
          ' · Sent gifts '+fmt(person.gift_coins)+' coins':'Member unavailable';
      }catch(error){member.textContent='Member unavailable: '+error.message;}
    }
    byId('sh-premium-lookup').onclick=lookup;
    const levelSelect=byId('sh-premium-grant-level');
    const tierSelect=byId('sh-premium-grant-tier');
    if(levelSelect&&tierSelect){
      const updateLevel=()=>{levelSelect.disabled=tierSelect.value!=='svip';};
      tierSelect.addEventListener('change',updateLevel);updateLevel();
    }
    byId('sh-premium-grant')?.addEventListener('click',async event=>{
      const id=byId('sh-premium-id')?.value.trim()||'';
      const tier=byId('sh-premium-grant-tier')?.value;
      const days=Number(byId('sh-premium-grant-days')?.value);
      const svipLevel=Number(byId('sh-premium-grant-level')?.value||1);
      if(!/^[0-9]{8}$/.test(id)||!['vip','svip','noble','none'].includes(tier)||
        (tier!=='none'&&(!Number.isInteger(days)||days<1||days>365))||
        (tier==='svip'&&(!Number.isInteger(svipLevel)||svipLevel<1||svipLevel>8))){
        result.textContent='Check the ID and duration (1–365 days).';return;
      }
      if(!window.confirm(tier==='none'?'Revoke the assigned membership for '+id+'?':
        'Grant '+tier.toUpperCase()+(tier==='svip'?' '+svipLevel:'')+
        ' to '+id+' for '+days+' days?'))return;
      event.currentTarget.disabled=true;
      try{await api('POST','premium/grant',{public_id:id,tier,duration_days:days,
        ...(tier==='svip'?{svip_level:svipLevel}:{})});
        result.textContent='Membership updated and audited ✓';await lookup();
      }catch(error){result.textContent='Not changed: '+error.message;}
      finally{if(event.currentTarget.isConnected)event.currentTarget.disabled=false;}
    });
  };

  // CP/Friendship policy is independent of ordinary room gifts. Only the
  // verified Super Admin can change prices or enabled status; Finance reads.
  async function renderCpRewardAdmin(){
    const root=byId('sh-cp-reward-settings');if(!root)return;
    let data;
    try{data=await api('GET','bonds/rewards');}
    catch(error){root.textContent='CP rewards unavailable: '+error.message+
      ' (staging migration 0035 may be pending)';return;}
    if(!root.isConnected)return;
    const editable=role==='super';
    const items=data.assets||[];
    const options=(kind,selected)=>'<option value="">No '+(kind==='frame_style'?'frame':'medal')+'</option>'+
      items.filter(x=>x.kind===kind).map(x=>'<option value="'+esc(x.id)+'" '+
        (x.id===selected?'selected':'')+'>'+esc(x.name)+'</option>').join('');
    const rows=(data.rules||[]).map(rule=>'<div class="row" style="align-items:end;'+
      'border-bottom:1px solid #ffffff24;padding:10px 0;flex-wrap:wrap">'+
      '<strong style="min-width:65px">TOP '+rule.rank+'</strong>'+
      '<label>Coins each<input class="field" style="width:120px" type="number" min="0" max="1000000" '+
      'id="sh-cp-coins-'+rule.rank+'" value="'+esc(rule.coins_each)+'" '+(editable?'':'disabled')+'></label>'+
      '<label>Special frame<select class="field" id="sh-cp-frame-'+rule.rank+'" '+
      (editable?'':'disabled')+'>'+options('frame_style',rule.frame_item_id)+'</select></label>'+
      '<label>Medal<select class="field" id="sh-cp-medal-'+rule.rank+'" '+
      (editable?'':'disabled')+'>'+options('medal_style',rule.medal_item_id)+'</select></label></div>').join('');
    const last=data.last_week||{};
    root.innerHTML='<p class="n">Each partner receives the configured coins, special frame and medal. '+
      'Frames/medals are permanent Store entitlements, not replacements for purchased items. '+
      'Changes affect future settlement only; paid weeks are immutable.</p>'+
      '<label><input type="checkbox" id="sh-cp-enabled" '+(data.policy?.enabled?'checked ':'')+
      (editable?'':'disabled')+'> Enable weekly CP rewards</label><br>'+
      '<label><input type="checkbox" id="sh-cp-auto" '+(data.policy?.auto_award?'checked ':'')+
      (editable?'':'disabled')+'> Automatically settle after a full eligible week</label>'+
      '<p class="n">Automatic rewards begin with the next complete UTC Monday–Sunday week when first activated. '+
      'Previous weeks require an explicit Super Admin action.</p>'+rows+
      (editable?'<button class="btn s" type="button" id="sh-cp-rewards-save">Save TOP 1–7 prizes</button> ':'')+
      '<p class="n" id="sh-cp-rewards-note">'+(data.policy?.enabled?'Rewards enabled':'Rewards disabled')+'</p>'+
      '<div class="card"><h3>🏆 Last completed week</h3><p class="n">'+
      new Date(last.start_ms).toISOString().slice(0,10)+' · '+
      (last.awarded?'Awarded and locked':'Not yet awarded')+'</p>'+
      (last.leaders||[]).map(pair=>'<p class="n">#'+pair.rank+' · '+
        esc(pair.a.name)+' & '+esc(pair.b.name)+' · '+fmt(pair.total)+' verified CP coins</p>').join('')+
      (!(last.leaders||[]).length?'<p class="n">No eligible verified CP pairs.</p>':'')+
      (editable?'<button type="button" class="btn s" id="sh-cp-award-last" '+
        (!data.policy?.enabled||last.awarded?'disabled':'')+'>Award last completed week once</button>':'')+'</div>'+
      '<div class="card"><h3>📜 Weekly payout receipts</h3>'+
      (data.history||[]).map(batch=>'<p class="n">'+
        new Date(Number(batch.week_start_ms)).toISOString().slice(0,10)+' · '+
        Number(batch.winner_count)+' CP pairs · '+esc(batch.issued_by)+'</p>').join('')+
      (!(data.history||[]).length?'<p class="n">No paid weeks yet.</p>':'')+'</div>';
    byId('sh-cp-rewards-save')?.addEventListener('click',async event=>{
      const rules=[];
      for(let rank=1;rank<=7;rank++){
        const coins_each=Number(byId('sh-cp-coins-'+rank).value);
        if(!Number.isSafeInteger(coins_each)||coins_each<0||coins_each>1_000_000){
          byId('sh-cp-rewards-note').textContent='Coins must be 0–1,000,000 per partner.';return;}
        rules.push({rank,coins_each,frame_item_id:byId('sh-cp-frame-'+rank).value||null,
          medal_item_id:byId('sh-cp-medal-'+rank).value||null});
      }
      const enabled=byId('sh-cp-enabled').checked,auto_award=byId('sh-cp-auto').checked;
      if(!window.confirm('Save weekly CP TOP 1–7 reward rules?'))return;
      const button=event.currentTarget;button.disabled=true;
      try{await api('PATCH','bonds/rewards',{enabled,auto_award,rules});
        note('CP reward rules saved ✓');await renderCpRewardAdmin();}
      catch(error){byId('sh-cp-rewards-note').textContent='Not saved: '+error.message;
        button.disabled=false;}
    });
    byId('sh-cp-award-last')?.addEventListener('click',async event=>{
      if(!window.confirm('FINAL CONFIRMATION: Credit BOTH partners of each eligible TOP 1–7 CP pair '+
        'and grant configured frames/medals for the completed UTC week? This cannot be undone.'))return;
      const button=event.currentTarget;button.disabled=true;
      try{const result=await api('POST','bonds/rewards/settle',{confirm:true});
        note(result.duplicate?'This week was already awarded':
          'CP reward complete · '+result.winner_count+' pairs');await renderCpRewardAdmin();}
      catch(error){note('Not awarded: '+error.message);button.disabled=false;}
    });
  }

  P.bonds=async function(){
    const root=byId('pg');
    root.innerHTML='<div class="card"><h3>💞 Royal CP & Friendship Gifts</h3>'+
      '<p class="n">CP is one active partner per person. Friendship supports multiple partners. '+
      'Each initial gift holds coins until accepted; declined requests refund. Pending invitations do not expire by default.</p>'+
      '<div id="sh-admin-bond-policy">Loading verified bond rules…</div></div>'+
      '<div class="card"><h3>🎁 CP / Friendship Gift Catalog</h3>'+
      '<div id="sh-admin-bond-gifts">Loading gift prices…</div></div>'+
      '<div class="card"><h3>👑 CP TOP 1–7 Weekly Ranking Rewards</h3>'+
      '<div id="sh-cp-reward-settings">Loading reward rules…</div></div>'+
      '<div class="card"><h3>📜 Recent Relationship Audit</h3>'+
      '<div id="sh-admin-bond-audit">Loading…</div></div>';
    void renderCpRewardAdmin();
    const policyRoot=byId('sh-admin-bond-policy');
    const giftRoot=byId('sh-admin-bond-gifts');
    const auditRoot=byId('sh-admin-bond-audit');
    let data;
    try{data=await api('GET','bonds');}
    catch(error){policyRoot.textContent='Bond settings unavailable: '+error.message;
      giftRoot.textContent='Deployment and migration 0029 must be ready.';return;}
    if(!root.isConnected)return;
    const editable=role==='super';
    const policy=data.policy||{};
    const control=(field,label,checked)=>'<label style="display:flex;align-items:center;gap:10px;margin:12px 0">'+
      '<input type="checkbox" id="sh-bond-'+field+'" '+(checked?'checked ':'')+
      (editable?'':'disabled ')+'>'+esc(label)+'</label>';
    policyRoot.innerHTML=control('cp','Enable CP gifts',policy.cp_enabled)+
      control('friendship','Enable Friendship gifts',policy.friendship_enabled)+
      control('persistent','Keep requests Pending until accepted or declined',policy.persistent_invites)+
      '<label>Expiry hours (used only if persistent requests are disabled) '+
      '<input id="sh-bond-expiry" type="number" class="field" min="1" max="168" '+
      'value="'+esc(policy.expiry_hours)+'" '+(editable?'':'disabled')+'></label>'+
      (editable?'<button class="btn s" id="sh-bond-policy-save" type="button">Save CP & Friendship policy</button>':'')+
      '<p class="n" id="sh-bond-policy-note">Pending requests remain until a recipient responds. Previously pending requests are preserved.</p>';
    byId('sh-bond-policy-save')?.addEventListener('click',async event=>{
      const expiry_hours=Number(byId('sh-bond-expiry').value);
      if(!Number.isSafeInteger(expiry_hours)||expiry_hours<1||expiry_hours>168){
        byId('sh-bond-policy-note').textContent='Choose 1–168 hours.';return;}
      if(!window.confirm('Save relationship invitation rules?'))return;
      const button=event.currentTarget;button.disabled=true;
      try{await api('PATCH','bonds',{
        cp_enabled:byId('sh-bond-cp').checked,
        friendship_enabled:byId('sh-bond-friendship').checked,
        persistent_invites:byId('sh-bond-persistent').checked,expiry_hours});
        byId('sh-bond-policy-note').textContent='Saved and audited ✓';
      }catch(error){byId('sh-bond-policy-note').textContent='Not saved: '+error.message;}
      finally{if(button.isConnected)button.disabled=false;}
    });
    giftRoot.replaceChildren();
    for(const gift of data.gifts||[]){
      const row=document.createElement('div');
      row.className='row';row.style.cssText='padding:12px 0;border-bottom:1px solid #ffffff25;'+
        'display:flex;flex-wrap:wrap;gap:9px;align-items:center';
      const label=document.createElement('strong');
      label.textContent=(gift.type==='cp'?'💗 CP':'🤝 Friendship')+' · '+gift.emoji+' '+gift.name;
      const price=document.createElement('input');price.type='number';price.min='1';
      price.max='1000000000';price.className='field';price.value=gift.price_coins;
      price.style.width='125px';price.disabled=!editable;
      const active=document.createElement('input');active.type='checkbox';
      active.checked=gift.active;active.disabled=!editable;
      const activeLabel=document.createElement('label');activeLabel.textContent='Active ';
      activeLabel.appendChild(active);
      const mediaInputs={};
      for(const key of ['image_url','animation_url','audio_url']){
        const field=document.createElement('input');field.type='url';
        field.className='field';field.maxLength=1000;
        field.placeholder=key.replace('_url','').replace('_',' ')+' HTTPS URL';
        field.setAttribute('aria-label',gift.name+' '+key.replace('_',' '));
        field.value=gift[key]||'';field.disabled=!editable;field.style.maxWidth='240px';
        mediaInputs[key]=field;
      }
      row.append(label,price,activeLabel,mediaInputs.image_url,
        mediaInputs.animation_url,mediaInputs.audio_url);
      if(editable){const save=document.createElement('button');save.type='button';
        save.className='btn s';save.textContent='Save gift';
        save.onclick=async()=>{
          const value=Number(price.value);
          if(!Number.isSafeInteger(value)||value<1||value>1_000_000_000){
            note('Gift price must be between 1 and 1,000,000,000 coins');return;}
          if(!window.confirm('Save '+gift.name+' price, media and availability?'))return;
          save.disabled=true;
          try{await api('PATCH','bonds/gifts/'+gift.id,{price_coins:value,active:active.checked,
            image_url:mediaInputs.image_url.value.trim(),
            animation_url:mediaInputs.animation_url.value.trim(),
            audio_url:mediaInputs.audio_url.value.trim()});
            note('Bond gift saved and audited ✓');
          }catch(error){note('Not saved: '+error.message);}
          finally{save.disabled=false;}
        };row.appendChild(save);}
      giftRoot.appendChild(row);
    }
    const audit=data.audit||[];
    auditRoot.innerHTML=audit.length?audit.map(entry=>
      '<div class="n" style="padding:7px 0;border-bottom:1px solid #ffffff20">'+
      esc(entry.action)+' · ID '+esc(entry.actor_id)+' · '+
      esc(new Date(entry.created_at_ms).toLocaleString())+'</div>').join(''):
      '<p class="n">No relationship activity recorded yet.</p>';
  };

  P.sellers=async function(){
    const root=byId('pg');
    root.innerHTML='<div class="card"><h3>🪙 Verified coin sellers</h3>'+
      '<p class="n">Seller stock is separate from personal wallets. Allocations and transfers are permanently audited.</p>'+
      '<div id="seller-list">Loading…</div></div>'+
      '<div class="card"><h3>Seller Recharge Permission History</h3><p class="n">Permission does not enable purchases until Google Play Billing is verified.</p><div id="seller-recharge-audit">Loading…</div></div>'+
      '<div class="card"><h3>Coin transfer list · sender IDs</h3><div id="seller-transfers">Loading…</div></div>'+
      '<div class="card"><h3>Seller stock history</h3><div id="seller-allocations">Loading…</div></div>'+
      (role==='super'?'<div class="card"><h3>Seller management</h3>'+
        '<div class="row"><input id="seller-id" maxlength="8" inputmode="numeric" placeholder="Seller 8-digit user ID">'+
        '<button type="button" class="btn s" id="seller-approve">Approve</button>'+
        '<button type="button" class="btn s" id="seller-suspend">Suspend</button></div>'+
        '<div class="row"><input id="seller-coins" inputmode="numeric" placeholder="Coin amount (max 1,000,000,000)">'+
        '<button type="button" class="btn s" id="seller-allocate">Allocate stock</button>'+
        '<button type="button" class="btn s" id="seller-deduct">Deduct stock</button></div>'+
         '<div class="row"><button type="button" class="btn s" id="seller-unlimited-on">Enable ∞ stock</button>'+
         '<button type="button" class="btn s" id="seller-unlimited-off">Disable ∞ stock</button></div>'+
         '<p class="n">Unlimited mode is Super Admin-only. Every transfer is still logged. Maximum 1M coins per transfer.</p>'+
         '<div class="row"><button type="button" class="btn s" id="seller-play-on">Allow Play recharge</button>'+
         '<button type="button" class="btn s" id="seller-play-off">Revoke Play recharge</button></div>'+
         '<p class="n">Billing remains disabled until server-side verification is configured.</p>'+
        '<p class="n" id="seller-note">Only Super Admin can approve sellers and allocate inventory.</p></div>':'');
    const management=byId('seller-id')?.closest('.card');
    if(management)root.prepend(management);
    const table=byId('seller-list'),transfers=byId('seller-transfers'),
      allocations=byId('seller-allocations'),rechargeAudit=byId('seller-recharge-audit');
    async function refresh(){
      table.textContent='Loading approved seller records…';
      transfers.textContent='Loading verified transfers…';
      allocations.textContent='Loading verified seller stock credits…';
      rechargeAudit.textContent='Loading permission changes…';
      async function loadPanel(element,endpoint,render){
        try{render(await api('GET',endpoint));}
        catch(error){element.textContent='Unavailable: '+(error.message||'Please try again.');}
      }
      await Promise.all([
        loadPanel(table,'sellers',list=>{
          table.innerHTML=window.T(['ID','Name','Status','Play recharge permission','Available stock','Updated'],(list.sellers||[]).map(s=>
            [esc(s.public_id),esc(s.name),s.active?'Approved':'Suspended',
             s.admin_play_recharge_allowed?'Allowed · billing OFF':'Not allowed',
             s.unlimited_stock?'∞ Unlimited · reserve '+fmt(s.available_coins):fmt(s.available_coins),
             esc(s.updated_at||'')]));
          if(!list.sellers?.length)table.insertAdjacentHTML('beforeend','<p class="n">No approved sellers yet.</p>');
        }),
        loadPanel(transfers,'sellers/transfers',history=>{
          transfers.innerHTML=window.T(['#','Sender ID','Recipient ID','Coins','Stock after','Time'],
            (history.transfers||[]).map(t=>[
              esc(t.id),esc(t.sender_public_id),esc(t.recipient_public_id),
              fmt(t.coins),fmt(t.stock_after),esc(t.created_at||'')]));
        }),
        loadPanel(allocations,'sellers/allocations',credits=>{
          allocations.innerHTML=window.T(['#','Admin sender ID','Seller ID','Stock change','Stock after','Time'],
            (credits.allocations||[]).map(a=>[
              esc(a.id),esc(a.sender_public_id),esc(a.seller_public_id),
              fmt(a.coins),fmt(a.stock_after),esc(a.created_at||'')]));
        }),
        loadPanel(rechargeAudit,'sellers/play-recharge-permission-audit',permissions=>{
          rechargeAudit.innerHTML=window.T(['#','Admin ID','Seller ID','Allowed','Reason','Time'],
            (permissions.changes||[]).map(x=>[esc(x.id),esc(x.admin_public_id),esc(x.seller_public_id),
              x.allowed?'Yes':'No',esc(x.reason),esc(x.created_at||'')]));
        })
      ]);
    }
    await refresh();
    if(role!=='super')return;
    const note=byId('seller-note'),idInput=byId('seller-id'),coinsInput=byId('seller-coins');
    let busy=false,pendingStock=null;
    async function act(button,kind){
      if(busy)return;
      const sellerId=idInput.value.trim();
      const raw=coinsInput.value.trim();
      const coins=Number(raw);
      if(!/^[0-9]{8}$/.test(sellerId)){
        note.textContent='Enter an existing eight-digit user ID.';return;
      }
      const isStockChange=kind==='allocate'||kind==='deduct';
      if(isStockChange&&(!/^\d+$/.test(raw)||!Number.isSafeInteger(coins)||coins<1||coins>1000000000)){
        note.textContent='Enter 1–1,000,000,000 coins.';return;
      }
      const isStockMode=kind==='unlimited_on'||kind==='unlimited_off';
      const isPlayMode=kind==='play_on'||kind==='play_off';
      const reason=(isStockMode||isPlayMode)?window.prompt('Reason for permission change (8–200 characters):',''):null;
      if((isStockMode||isPlayMode)&&(!reason||reason.trim().length<8||reason.trim().length>200)){
        note.textContent='A reason of 8–200 characters is required.';return;
      }
      const message=isStockChange
        ?(kind==='allocate'?'Add ':'Deduct ')+fmt(coins)+' stock coins for seller '+sellerId+'?'
        :isPlayMode
          ?(kind==='play_on'?'ALLOW':'REVOKE')+' Play recharge permission for seller '+sellerId+'? Billing stays OFF.'
          :isStockMode
          ?(kind==='unlimited_on'?'ENABLE':'DISABLE')+' unlimited stock for seller '+sellerId+
            '? The change is audited and requires Super Admin authority.'
          :(kind==='approve'?'Approve':'Suspend')+' coin seller '+sellerId+'?';
      if(!window.confirm(message))return;
      busy=true;button.disabled=true;note.textContent='Submitting verified request…';
      try{
        const fingerprint=JSON.stringify([kind,sellerId,coins]);
        if(isStockChange&&pendingStock?.fingerprint!==fingerprint)
          pendingStock={fingerprint,id:'admin-seller:'+crypto.randomUUID()};
        const payload=isStockChange
          ?{seller_public_id:sellerId,coins,request_id:pendingStock.id}
          :isPlayMode
            ?{seller_public_id:sellerId,allowed:kind==='play_on',reason:reason.trim()}
            :isStockMode
            ?{seller_public_id:sellerId,unlimited_stock:kind==='unlimited_on',reason:reason.trim()}
            :{target_public_id:sellerId,active:kind==='approve'};
        const endpoint=isStockChange?'sellers/'+kind:isPlayMode?'sellers/play-recharge-permission':isStockMode?'sellers/stock-mode':'sellers';
        const result=await api('POST',endpoint,payload);
        if(isStockChange)pendingStock=null;
        note.textContent=isStockChange?(kind==='allocate'?'Allocated ':'Deducted ')+fmt(coins)+' stock coins. New stock '+fmt(result.available_coins)+'.':
          isPlayMode?'Seller '+sellerId+' Play recharge permission '+(result.admin_allowed?'allowed':'revoked')+'; billing remains OFF.':
          isStockMode?'Seller '+sellerId+' unlimited stock '+(result.unlimited_stock?'enabled':'disabled')+' and audited.':
          'Seller '+sellerId+' '+(kind==='approve'?'approved':'suspended')+'.';
        await refresh();
      }catch(error){note.textContent='Request rejected: '+error.message;}
      finally{busy=false;button.disabled=false;}
    }
    byId('seller-approve')?.addEventListener('click',e=>act(e.currentTarget,'approve'));
    byId('seller-suspend')?.addEventListener('click',e=>act(e.currentTarget,'suspend'));
    byId('seller-allocate')?.addEventListener('click',e=>act(e.currentTarget,'allocate'));
    byId('seller-deduct')?.addEventListener('click',e=>act(e.currentTarget,'deduct'));
    byId('seller-unlimited-on')?.addEventListener('click',e=>act(e.currentTarget,'unlimited_on'));
    byId('seller-unlimited-off')?.addEventListener('click',e=>act(e.currentTarget,'unlimited_off'));
    byId('seller-play-on')?.addEventListener('click',e=>act(e.currentTarget,'play_on'));
    byId('seller-play-off')?.addEventListener('click',e=>act(e.currentTarget,'play_off'));
  };

  P.ledger=async function () {
    const root=byId('pg');
    root.innerHTML='<div class="card"><h3>Wallet ledger</h3><div class="row"><input id="ledger-id" inputmode="numeric" placeholder="Optional 8-digit user ID"><button class="btn s" id="ledger-go">Search</button></div><div id="ledger-list">Loading…</div></div>';
    const output=byId('ledger-list'),field=byId('ledger-id');
    async function refresh() {
      output.textContent='Loading verified transaction history…';
      try {
        const id=field.value.trim();
        if(id&&!/^[0-9]{8}$/.test(id))throw new Error('Enter a valid eight-digit Sharika ID');
        const data=await api('GET','ledger'+(id?'?public_id='+id:''));
        output.innerHTML=window.T(['Entry','User','Currency','Change','Balance','Reason','Time'],
          (data.ledger||[]).map(x=>[fmt(x.id),esc(x.public_id),esc(x.currency),
            fmt(x.delta),fmt(x.balance_after),esc(x.reason),esc(x.created_at)]));
      } catch(error){output.textContent=error.message;}
    }
    byId('ledger-go').onclick=refresh;
    await refresh();
  };
  P.support=async function () {
    const root=byId('pg');
    root.innerHTML='<div class="card"><h3>Verified support inbox</h3>'+
      '<p class="n">Messages are stored in the Sharika D1 database. No demo tickets.</p>'+
      '<button type="button" class="btn s" id="support-refresh">Refresh</button>'+
      '<div id="support-list">Loading…</div></div><div id="support-thread"></div>'+
      '<div class="card"><h3>External account deletion requests</h3>'+
      '<p class="n">Users can request deletion even after uninstalling. Verify account ownership before acting; a request never changes wallet balances.</p>'+
      '<div id="account-deletion-list">Loading…</div></div>';
    const list=byId('support-list'),thread=byId('support-thread');
    thread.tabIndex=-1;
    root.prepend(thread);
    const deletionList=byId('account-deletion-list');
    let opened=takeLookup('support')||null;
    async function refreshList(){
      try {
        const data=await api('GET','support');
        list.innerHTML=window.T(['User ID','Name','Messages','Latest message','Open'],
          (data.conversations||[]).map(c=>[
            esc(c.public_id),esc(c.name),fmt(c.message_count),
            esc(String(c.last_body||'').slice(0,140)),
            '<button type="button" class="btn s" data-support-id="'+esc(c.public_id)+'">Open</button>'
          ]));
      }catch(error){list.textContent=error.message;}
    }
    async function refreshDeletionRequests(){
      try{
        const data=await api('GET','account-deletion-requests');
        const rows=(data.requests||[]).map(item=>[
          esc(item.id),esc(item.public_id),esc(item.contact_email),
          esc(item.reason||'—'),esc(item.status),esc(item.created_at)
        ]);
        deletionList.innerHTML=rows.length
          ?window.T(['Ticket','User ID','Contact email','Details','Status','Requested'],rows)
          :'<p class="n">No external deletion requests.</p>';
      }catch(error){deletionList.textContent='Deletion queue unavailable: '+error.message;}
    }
    async function refreshThread(){
      if(!opened)return;
      try{
        const data=await api('GET','support/'+encodeURIComponent(opened));
        const rows=(data.messages||[]).map(m=>[
          m.sender_role==='admin'?'Admin':'User',esc(m.body),esc(m.created_at)
        ]);
        thread.innerHTML='<div class="card"><h3>Support: '+esc(data.user.name)+
          ' (ID '+esc(data.user.public_id)+')</h3>'+
          window.T(['From','Message','Sent'],rows)+
          '<div class="row"><input id="support-reply-text" maxlength="1000" '+
          'placeholder="Reply to this user" aria-label="Support reply">'+
          '<button type="button" class="btn s" id="support-send">Send reply</button></div></div>';
        const reply=byId('support-reply-text').parentElement;
        thread.querySelector('h3').after(reply);
        byId('support-send').onclick=async()=>{
          const button=byId('support-send');
          const body=byId('support-reply-text').value.trim();
          if(!body){note('Write a reply first.');return;}
          button.disabled=true;
          try{
            const request_id='adm:'+Date.now().toString(36)+':'+Math.random().toString(36).slice(2);
            await api('POST','support/'+encodeURIComponent(opened)+'/reply',{body,request_id});
            note('Support reply sent');
            await refreshThread();await refreshList();
          }catch(error){note('Reply failed: '+error.message);button.disabled=false;}
        };
      }catch(error){thread.textContent='Conversation unavailable: '+error.message;}
    }
    list.onclick=e=>{
      const button=e.target.closest('button[data-support-id]');
      if(!button)return;
      opened=button.dataset.supportId;
      thread.textContent='Loading conversation…';
      thread.focus();
      refreshThread();
    };
    byId('support-refresh').onclick=async()=>{
      await Promise.all([refreshList(),refreshDeletionRequests()]);await refreshThread();
    };
    await Promise.all([refreshList(),refreshDeletionRequests(),refreshThread()]);
  };

  P.gifts=async function () {
    const root=byId('pg');
    const canEdit=role==='super';
    root.innerHTML=(canEdit?mediaStudio('gift-media')+'<div class="card"><h3>Add gift to real catalog</h3>'+
      '<p class="n">Regular gifts are settled through the verified wallet ledger. Lucky payouts are still disabled.</p>'+
      '<div class="row"><input id="gift-name" maxlength="80" placeholder="Gift name" aria-label="Gift name">'+
      '<input id="gift-emoji" maxlength="16" placeholder="🎁" aria-label="Gift emoji">'+
      '<input id="gift-price" type="number" min="1" step="1" placeholder="Coin price" aria-label="Coin price">'+
      '<select id="gift-category" aria-label="Gift category"><option value="0">Gifts</option>'+
      '<option value="1">Luxury</option><option value="2">Lucky</option>'+ 
      '<option value="flag">Flags</option><option value="special">Special</option></select>'+
      '<button type="button" id="gift-create" class="btn s">Add gift</button></div>'+
      '<div class="row"><input id="gift-image-url" type="url" maxlength="500" placeholder="HTTPS gift image link" aria-label="Gift image URL">'+
      '<input id="gift-animation-url" type="url" maxlength="500" placeholder="HTTPS animation link (optional)" aria-label="Gift animation URL"></div>'+
      '<input class="field" id="gift-audio-url" type="url" maxlength="500" placeholder="Optional separate gift sound URL">'+
      '<p class="n">Upload video with embedded music or add a separate sound. New gifts stay inactive until you review and enable them.</p></div>':'')+
      '<div class="card"><h3>Real gift catalog</h3><div id="gift-list">Loading…</div></div>'+
      '<div class="card"><h3>Verified gift transactions</h3><div id="gift-event-list">Loading…</div></div>'+
      '<div class="card"><h3>Gift wallet settlement audit</h3>'+
      '<p class="n">Read-only D1 transaction audit. Recipient diamonds may include fractional accrual; room shares are not credited to the owner wallet.</p>'+
      '<div id="gift-settlement-list">Loading…</div></div>';
    if(canEdit)root.prepend(byId('gift-create').closest('.card'));
    if(canEdit)wireMediaStudio('gift-media',[
      ['gift-image-url','New gift · image'],['gift-animation-url','New gift · video'],
      ['gift-audio-url','New gift · separate sound']]);
    if(canEdit){
      const price=byId('gift-price'),estimate=document.createElement('p');price.parentNode.after(estimate);
      api('GET','agency').then(({policy})=>{
        const render=()=>{
          const coins=Number(price.value);
          estimate.textContent=coins>0&&policy.enabled?'Estimated split · Host '+fmt(coins*policy.host_bps/10000)+
            ' · Agency '+fmt(coins*policy.agency_bps/10000)+' · BD '+fmt(coins*policy.bd_bps/10000)+
            ' · Remaining '+fmt(coins*(10000-policy.host_bps-policy.agency_bps-policy.bd_bps)/10000):'';
        };
        price.addEventListener('input',render);render();
      }).catch(()=>{estimate.textContent='Commission policy unavailable.';});
    }
    const list=byId('gift-list');
    async function refresh(){
      list.textContent='Loading verified gift catalog…';
      try{
        const data=await api('GET','gifts');
        list.innerHTML=window.T(['ID','Name','Emoji','Category','Coins','Media URLs','Active','Action'],
          (data.gifts||[]).map(g=>{
            if(!canEdit)return[fmt(g.id),esc(g.name),esc(g.emoji),
              (g.gift_group==='flag'?'Flags':g.gift_group==='special'?'Special':(['Gifts','Luxury','Lucky'][g.tab]||'Other')),fmt(g.price_coins),
              [g.image_url?'🖼️ Image':'',g.animation_url?'🎬 Video':'',g.audio_url?'🎵 Sound':''].filter(Boolean).join(' ')||'—',g.active?'Active':'Disabled','—'];
            const id=esc(g.id),input=(key,value,max=100)=>
              '<input class="field" data-gift-field="'+key+'" data-id="'+id+
              '" maxlength="'+max+'" value="'+esc(value??'')+'" style="min-width:100px;max-width:180px">';
            return[fmt(g.id),input('name',g.name,80),input('emoji',g.emoji,16),
              '<select class="field" data-gift-field="tab" data-id="'+id+'">'+
                [['0','Gifts'],['1','Luxury'],['2','Lucky'],['flag','Flags'],['special','Special']].map(([value,label])=>
                  '<option value="'+value+'"'+(((g.gift_group==='flag'||g.gift_group==='special')?g.gift_group:String(g.tab))===value?' selected':'')+
                  '>'+label+'</option>').join('')+'</select>',
              '<input class="field" type="number" min="1" max="1000000000" data-gift-field="price" data-id="'+id+
                '" value="'+Number(g.price_coins)+'" style="width:115px">',
              '<div>'+input('image',g.image_url||'',500)+input('animation',g.animation_url||'',500)+input('audio',g.audio_url||'',500)+'</div>',
              '<label><input type="checkbox" data-gift-field="active" data-id="'+id+'"'+
                (g.active?' checked':'')+'> Live</label>',
              '<button type="button" class="btn s" data-gift-save="'+id+'">Save</button>'];
          }));
      }catch(error){list.textContent='Gift catalog unavailable: '+error.message;}
    }
    if(canEdit){
      byId('gift-create').onclick=async()=>{
        const button=byId('gift-create'),name=byId('gift-name').value.trim();
        const price=Number(byId('gift-price').value);
        const emoji=byId('gift-emoji').value.trim()||'🎁';
        const choice=byId('gift-category').value;
        const gift_group=choice==='flag'||choice==='special'?choice:'standard';
        const tab=choice==='flag'?0:choice==='special'?1:Number(choice);
        const image_url=byId('gift-image-url').value.trim();
        const animation_url=byId('gift-animation-url').value.trim();
        const audio_url=byId('gift-audio-url').value.trim();
        if(!name||!Number.isSafeInteger(price)||price<1){note('Enter gift name and valid coin price');return;}
        button.disabled=true;
        try{
          await api('POST','gifts',{name,emoji,tab,gift_group,price_coins:price,active:false,image_url,animation_url,audio_url});
          ['gift-name','gift-price','gift-emoji','gift-image-url','gift-animation-url','gift-audio-url'].forEach(id=>byId(id).value='');
          note('Gift added; activate it when ready.');await refresh();
        }catch(error){note('Gift not created: '+error.message);}
        finally{button.disabled=false;}
      };
      list.onclick=async e=>{
        const button=e.target.closest('button[data-gift-save]');
        if(!button||button.disabled)return;
        const id=button.dataset.giftSave;
        const controls=Array.from(list.querySelectorAll('[data-gift-field]'));
        const field=name=>controls.find(el=>el.dataset.id===id&&el.dataset.giftField===name);
        const name=field('name')?.value.trim(),emoji=field('emoji')?.value.trim()||'🎁';
        const price=Number(field('price')?.value),choice=field('tab')?.value;
        const gift_group=choice==='flag'||choice==='special'?choice:'standard';
        const tab=choice==='flag'?0:choice==='special'?1:Number(choice);
        if(!name||name.length>80||emoji.length>16||!Number.isSafeInteger(price)||
          price<1||price>1000000000||!['0','1','2','flag','special'].includes(choice)){
          note('Enter valid gift name, emoji, category and coin price');return;
        }
        const payload={name,emoji,price_coins:price,tab,gift_group,
          image_url:field('image')?.value.trim()||'',
          animation_url:field('animation')?.value.trim()||'',
          audio_url:field('audio')?.value.trim()||'',
          active:!!field('active')?.checked};
        if(!window.confirm('Save gift #'+id+' on the server? This changes future sends.'))return;
        button.disabled=true;
        try{await api('PATCH','gifts/'+encodeURIComponent(id),payload);
          note('Gift updated and audited ✓');await refresh();}
        catch(error){note('Gift update failed: '+error.message);button.disabled=false;}
      };
    }
    await refresh();
    const giftHistory=byId('gift-event-list');
    if(role==='super'||role==='finance') {
      try {
        const history=await api('GET','gift-events');
        giftHistory.innerHTML=window.T(
          ['Time','Room','Sender','Recipient','Gift','Quantity','Coins'],
          (history.events||[]).map(e=>[
            esc(e.created_at),esc(e.room_id),esc(e.sender_id),
            esc(e.recipient_id),esc(e.emoji)+' '+esc(e.gift),
            fmt(e.quantity),fmt(e.coins)
          ]));
      }catch(error){giftHistory.textContent='Gift history unavailable: '+error.message;}
    }else giftHistory.textContent='Only Super Admin and Finance roles can view gift transactions.';
    const giftSettlements=byId('gift-settlement-list');
    if(role==='super'||role==='finance') {
      try {
        const data=await api('GET','gift-settlements');
        const diamondAmount=hundredths=>(Number(hundredths||0)/100).toFixed(2);
        giftSettlements.innerHTML=window.T(
          ['Time / #','Room','Sender','Gift','Recipients','Spent coins','Lucky payout','Recipient diamond accrual','Room share (coins)'],
          (data.settlements||[]).map(e=>[
            esc(e.created_at)+' / #'+fmt(e.transaction_id),
            esc(e.room_id),esc(e.sender_id),
            esc(e.emoji)+' '+esc(e.gift)+' ('+esc(e.kind)+')',
            fmt(e.recipient_count),fmt(e.spent_coins),
            e.lucky_payout_coins===null?'—':fmt(e.lucky_payout_coins),
            diamondAmount(e.recipient_diamond_hundredths),
            diamondAmount(e.room_reward_hundredths)
          ]));
      }catch(error){giftSettlements.textContent='Settlement audit unavailable: '+error.message;}
    }else giftSettlements.textContent='Only Super Admin and Finance roles can view wallet settlements.';
  };
  async function clubPhoto(file){
    if(!file||!['image/jpeg','image/webp','image/png'].includes(file.type)||file.size>10000000)
      throw Error('Select a JPG, PNG or WebP image under 10 MB.');
    const bitmap=await createImageBitmap(file);
    try{
      const canvas=document.createElement('canvas');
      const scale=Math.min(1,320/Math.max(bitmap.width,bitmap.height));
      canvas.width=Math.max(1,Math.round(bitmap.width*scale));
      canvas.height=Math.max(1,Math.round(bitmap.height*scale));
      canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);
      return canvas.toDataURL('image/webp',0.82);
    }finally{bitmap.close();}
  }
  P.clubControl=async function(){
    const root=byId('pg');
    root.innerHTML='<div class="card"><h3>Club Inspector · verified D1</h3>'+
      '<p class="n">Find a Club by ID to review its members, update its photo or close it.</p>'+
      '<div class="row"><input id="sh-club-id" type="number" min="1" step="1" placeholder="Club numeric ID" aria-label="Club ID">'+
      '<button id="sh-club-search" class="btn" type="button">Inspect Club</button></div>'+
      '<div id="sh-club-details" aria-live="polite"></div></div>';
    const directory=document.createElement('div');
    directory.className='card';
    directory.innerHTML='<h3>Verified Club Directory</h3>'+
      '<div class="row"><select id="sh-club-status" aria-label="Club status">'+
      '<option value="active">Active</option><option value="dissolved">Dissolved</option>'+
      '<option value="all">All</option></select>'+
      '<button id="sh-club-refresh" class="btn o" type="button">Refresh</button>'+
      '<button id="sh-club-next" class="btn o" type="button">Next page</button></div>'+
      '<div id="sh-club-list" aria-live="polite"></div>';
    root.appendChild(directory);
    let offset=0;
    const loadDirectory=async function(){
      const target=byId('sh-club-list'),status=byId('sh-club-status').value;
      target.textContent='Loading verified Club directory…';
      try{
        const result=await api('GET','clubs/list?status='+encodeURIComponent(status)+
          '&limit=25&offset='+offset);
        const rows=result.clubs||[];
        target.innerHTML='<p class="n">Showing '+rows.length+' Clubs · offset '+offset+
          ' · read-only verified D1 records</p>'+
          T(['Club ID','Name','Status','Owner ID','Members'],rows.map(function(x){
            return [x.id,x.name,x.status,x.owner_id||'',x.member_count||0].map(esc);
          }));
        byId('sh-club-next').disabled=rows.length<25;
      }catch(error){target.textContent='Directory unavailable: '+error.message;}
    };
    byId('sh-club-refresh').onclick=function(){offset=0;loadDirectory();};
    byId('sh-club-status').onchange=function(){offset=0;loadDirectory();};
    byId('sh-club-next').onclick=function(){offset+=25;loadDirectory();};
    loadDirectory();
    const button=byId('sh-club-search'),output=byId('sh-club-details');
    button.onclick=async function(){
      const id=byId('sh-club-id').value.trim();
      if(!/^[1-9][0-9]{0,12}$/.test(id)){output.textContent='Enter a valid numeric Club ID.';return;}
      button.disabled=true;output.textContent='Loading verified Club data…';
      try{
        const data=await api('GET','clubs/inspect?id='+encodeURIComponent(id));
        const club=data.club||{};
        output.innerHTML='<h3>'+esc(club.name||'Club')+'</h3>'+
          T(['ID','Owner ID','Status','EXP','Announcement'],
            [[club.id,club.owner_id||'',club.status||'',club.exp||0,club.announcement||''].map(esc)])+
          '<h3>Members (maximum 200)</h3>'+
          T(['User ID','Name','Role'],(data.members||[]).map(m=>[m.public_no,m.name,m.role].map(esc)));
        if(club.status==='active'&&role==='super'){
          const form=document.createElement('section');
          form.innerHTML='<label>Reason <input maxlength="200" data-reason></label>'+
            '<label>Club photo <input type="file" accept="image/png,image/jpeg,image/webp"></label>'+
            '<button type="button" class="btn" data-action="avatar">Save photo</button>'+
            '<label>Type Club name to close <input data-name></label>'+
            '<button type="button" class="btn o" data-action="dissolve">Close Club</button><p role="status"></p>';
          output.appendChild(form);
          form.onclick=async event=>{
            const action=event.target.closest('[data-action]')?.dataset.action;
            if(!action||form.dataset.busy)return;
            const message=form.querySelector('[role=status]');
            const payload={club_id:Number(club.id),reason:form.querySelector('[data-reason]').value.trim()};
            if(payload.reason.length<8){message.textContent='Enter a reason (8–200 characters).';return;}
            form.dataset.busy='1';
            try{
              if(action==='avatar')payload.avatar=await clubPhoto(form.querySelector('[type=file]').files[0]);
              else{
                payload.confirm_name=form.querySelector('[data-name]').value;
                if(payload.confirm_name!==club.name)throw Error('Club name does not match.');
                if(!window.confirm('Close '+club.name+' (#'+club.id+'), owner '+club.owner_id+'? This removes current memberships.')){message.textContent='Club closure cancelled.';return;}
                payload.confirm_id=payload.club_id;
              }
              await api('POST','clubs/'+action,payload);
              if(action==='dissolve')form.replaceChildren(document.createTextNode('Club closed.'));
              else message.textContent='Photo saved.';
              await loadDirectory();
            }catch(error){message.textContent=error.message;}
            finally{delete form.dataset.busy;}
          };
        }
      }catch(error){output.textContent='Inspection failed: '+error.message;}
      finally{button.disabled=false;}
    };
    const lookup=takeLookup('clubControl');
    if(lookup){byId('sh-club-id').value=lookup;button.click();}
  };
  // Integrated Operations Center: all existing verified admin modules in one
  // authenticated view. Mutations remain within their original RBAC-checked
  // modules; never duplicate sensitive actions in a client-only dashboard.
  P.serverManager = function () {
    const root = byId('pg');
    root.replaceChildren();
    if (role !== 'super') return;

    const panel = document.createElement('section');
    panel.className = 'card';
    panel.classList.add('vps-manager');
    panel.innerHTML = '<h2>আমার সার্ভার</h2>';
    const style=document.createElement('style');
    style.textContent=`
      .vps-manager {font-size:17px;line-height:1.6;overflow-wrap:anywhere}
      .vps-manager summary {cursor:pointer;padding:10px 2px;font-weight:650}
      .vps-manager button,.vps-manager .btn {min-height:46px;white-space:normal;margin:4px 4px 4px 0;padding:8px 14px;border-radius:10px;background:#332854;color:#fff;border:1px solid #ab9dca;font:inherit}
      .vps-manager .primary {background:#57349c;color:white}
      .vps-manager button:disabled {opacity:1;background:#302b3c;color:#d4cede;border-color:#746c80}
      .vps-manager .field {font-size:16px;color:#fff;background:#191326}
      .vps-manager .field::placeholder {color:#c3b8d3}
      .vps-manager pre {white-space:pre-wrap;font:inherit}
      .vps-manager details {margin:10px 0}
    `;
    panel.append(style);
    function disclosure(label){
      const details=document.createElement('details'),summary=document.createElement('summary');
      summary.textContent=label;details.append(summary);return details;
    }
    const status = document.createElement('p');
    status.setAttribute('role', 'status');
    panel.appendChild(status);
    root.appendChild(panel);

    const configuredOrigin = document.querySelector('meta[name="sharika-server-manager"]')?.content;
    let endpoint;
    try {
      const url = new URL(configuredOrigin);
      if (url.protocol === 'https:' && !url.username && !url.password) endpoint = url.origin;
    } catch (_) {
      // The independent manager URL is supplied by the deployment.
    }
    if (endpoint) {
      status.textContent = 'Open the independent manager to register and monitor your servers.';
      const link = document.createElement('a');
      link.href = endpoint;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.className = 'btn o';
      link.textContent = 'Open Server Manager';
      panel.appendChild(link);
    }
    async function checkHost(){
      status.textContent='অ্যাডমিন প্যানেল ও ব্যাকএন্ডের সংযোগ পরীক্ষা হচ্ছে…';
      try{
        const res=await fetch('/admin/service-health',{cache:'no-store',signal:AbortSignal.timeout(8000)});
        if(!res.ok)throw Error();
        const check=await res.json();
        const provider=check.host==='vps'?'ব্যাকআপ VPS':'Cloudflare';
        backup.textContent=check.host==='vps'?'তুমি এখন VPS-এর অ্যাডমিন প্যানেলে আছো।':
          !check.backup?'ব্যাকআপ অ্যাডমিন: আলাদা ঠিকানা এখনো যুক্ত হয়নি।':
          check.backup.online?'ব্যাকআপ অ্যাডমিন ও তার ব্যাকএন্ড সাড়া দিয়েছে। ':'ব্যাকআপ অ্যাডমিন ও তার ব্যাকএন্ডের সংযোগ নিশ্চিত হয়নি। ';
        if(check.backup?.url){
          const link=document.createElement('a');link.href=check.backup.url;link.textContent='ব্যাকআপ অ্যাডমিন খোলো';link.target='_blank';link.rel='noopener noreferrer';
          backup.append(link);
        }
        status.textContent='এই প্যানেল: '+provider+' · ব্যাকএন্ড ও ডেটাবেস: '+(check.apiOnline?'সাড়া দিয়েছে':'সংযোগ নিশ্চিত হয়নি')+
          ' · পরীক্ষা: '+new Date(check.checkedAt).toLocaleTimeString('bn-BD');
      }catch{backup.textContent='ব্যাকআপ অ্যাডমিনের অবস্থা যাচাই হয়নি।';status.textContent='বর্তমান সংযোগ যাচাই করা যায়নি। আবার “অবস্থা দেখো” চাপো।';}
    }
    const backup=document.createElement('p');
    backup.textContent='ব্যাকআপ অ্যাডমিন চালাতে VPS-এর নিজস্ব HTTPS ঠিকানা, ব্যাকএন্ড ও পুনরুদ্ধার করা ডেটা লাগে। VPS সংযুক্ত দেখালেই ব্যাকআপ অ্যাডমিন চালু হয়েছে ধরে নিও না।';
    panel.append(backup);
    function capacity(row,server,now){
      const m=server.metrics,box=document.createElement('section');
      if(!m){box.textContent='ক্ষমতার রিপোর্ট এখনও আসেনি। পুরোনো সেটআপ হলে নতুন সেটআপ চালাও।';row.append(box);return;}
      const fmt=x=>x.toLocaleString('bn-BD',{maximumFractionDigits:1});
      const gib=x=>fmt(x/1073741824)+' GiB';
      const heading=document.createElement('strong');
      heading.textContent='VPS-এর ক্ষমতা ও ব্যবহার';box.append(heading);
      const readings=[
        ['প্রসেসর',fmt(m.cores)+' vCPU · '+fmt(m.cpu)+'% ব্যস্ত',m.cpu],
        ['র‍্যাম',gib(m.ram)+' মোট · '+gib(m.ramUsed)+' ব্যবহৃত',100*m.ramUsed/m.ram],
        ['মূল ডিস্ক',gib(m.disk)+' মোট · '+gib(m.diskUsed)+' ব্যবহৃত',100*m.diskUsed/m.disk]
      ];
      for(const [name,value,pct] of readings){
        const line=document.createElement('p'),bar=document.createElement('progress');
        bar.max=100;bar.value=pct;bar.setAttribute('aria-label',name+' ব্যবহার');
        bar.style.cssText='display:block;width:100%;height:8px;accent-color:#3eae83';
        line.textContent=name+' — '+value;line.append(bar);box.append(line);
      }
      const when=document.createElement('small');
      when.textContent=(now-server.sampled_at>=180000?'পুরোনো রিপোর্ট · ':'রিপোর্ট · ')+new Date(server.sampled_at).toLocaleString('bn-BD');
      box.append(when);row.append(box);
    }
    function serviceControls(row,details,server,now){
      const box=document.createElement('section');
      details.append(box);
      const units=server.metrics?.units;
      if(!units){const pending=document.createElement('p');pending.textContent='সার্ভারের প্রথম রিপোর্টের অপেক্ষায়।';row.append(pending);return;}
      for(const [unit,state] of Object.entries(units)){
        const line=document.createElement('p');line.textContent=unit+' · '+state;box.append(line);
      }
      const actions={deploy:'পরীক্ষামূলক সার্ভিস বসাও',start:'পরীক্ষামূলক সার্ভিস চালু করো',stop:'পরীক্ষামূলক সার্ভিস বন্ধ করো',restart:'পরীক্ষামূলক সার্ভিস রিস্টার্ট করো','prepare-standby':'ব্যাকআপ অ্যাডমিন প্রস্তুত করুন'};
      const standby=server.metrics.standby;
      const note=document.createElement('p');
      note.textContent=standby ? [
        standby.config?'কনফিগারেশন আছে':'কনফিগারেশন প্রয়োজন',
        standby.database?'স্টেজিং ডেটাবেস আছে':standby.snapshot?'স্টেজিং স্ন্যাপশট পাওয়া গেছে':'স্টেজিং স্ন্যাপশট প্রয়োজন'
      ].join(' · ') : 'ব্যাকআপ প্রস্তুতির জন্য VPS এজেন্ট আপডেট প্রয়োজন।';
      const fresh=now-server.sampled_at<180000;
      if(!fresh)note.textContent='সাম্প্রতিক রিপোর্ট আসেনি। অবস্থা আবার দেখুন।';
      else if(units['sharika-backup-admin.service']==='active')note.textContent='এই সার্ভারে ব্যাকআপ অ্যাডমিন চলছে।';
      else if(!standby)note.textContent='ব্যাকআপের প্রস্তুতি দেখতে সার্ভারের সফটওয়্যার আপডেট প্রয়োজন।';
      else {
        const missing=[];
        if(!standby.config)missing.push('ব্যাকআপের সেটিংস');
        if(!standby.database && !standby.snapshot)missing.push('ডেটার কপি');
        note.textContent=missing.length?'ব্যাকআপ চালুর আগে '+missing.join(' ও ')+' যোগ করতে হবে।':'ব্যাকআপ অ্যাডমিন প্রস্তুত করার জন্য প্রয়োজনীয় ফাইল আছে।';
      }
      row.append(note);
      const log=document.createElement('pre');
      async function history(){
        const data=await api('GET','vps/'+server.id+'/jobs');
        log.textContent=data.jobs.map(j=>new Date(j.updated).toLocaleString()+' · '+j.action+' · '+j.state).join('\n')||'এখনও কোনো কাজ নেই।';
        return data.jobs;
      }
      for(const [action,label] of Object.entries(actions)){
        const button=document.createElement('button');button.type='button';button.textContent=label;
        const backup=action==='prepare-standby';
        button.disabled=now-server.sampled_at>=180000 || (backup && !(standby?.config && (standby.database || standby.snapshot)));
        button.onclick=async()=>{
          if(!confirm(server.name+' · '+label+'?'))return;
          button.disabled=true;
          try{
            const submitted=await api('POST','vps/'+server.id+'/jobs',{action,confirm:true});
            let jobs=await history();
            while(box.isConnected && jobs.some(j=>j.id===submitted.id && ['queued','running'].includes(j.state))){
              await new Promise(resolve=>setTimeout(resolve,5000));
              if(!box.isConnected)return;
              jobs=await history();
            }
          }
          catch(error){log.textContent=error.message;}finally{button.disabled=false;}
        };
        if(backup && !button.disabled && units['sharika-backup-admin.service']!=='active'){
          button.className='primary';
          row.append(button);
          button.addEventListener('click',()=>{details.open=true;});
        }else if(!backup){box.append(button);}
      }
      const logs=document.createElement('button');logs.textContent='কাজের লগ দেখো';
      logs.onclick=()=>history().catch(error=>{log.textContent=error.message;});box.append(logs,log);
    }
    const form=document.createElement('form');
    form.className='card';
    form.innerHTML='<h3>নতুন VPS যোগ করো</h3><label>সার্ভারের নাম<input class="field" name="name" placeholder="যেমন: আমার প্রথম সার্ভার" required maxlength="80"></label>'+
      '<label>কোম্পানি থেকে পাওয়া IP বা হোস্টনেম<input class="field" name="address" required maxlength="253"></label>'+
      '<label>কী কাজে লাগবে<select class="field" name="service"><option value="Multiple">Sharika · একাধিক কাজ</option><option value="Fuvy Web">Fuvy Voice Chat · ওয়েব ও ব্যাকএন্ড</option><option value="Sharika + Fuvy Web">Sharika + Fuvy Voice Chat · একই VPS</option><option value="API">ব্যাকএন্ড</option><option value="Voice">ভয়েস</option><option value="Games">গেমস</option><option value="Media">গিফট ও মিডিয়া</option><option value="Backup">ব্যাকআপ</option></select></label>'+
      '<button class="btn s" type="submit">VPS যোগ করো</button>';
    const guide=document.createElement('details');
    guide.innerHTML='<summary>প্রথমবার সার্ভার যোগ করার নিয়ম</summary><ol>'+
      '<li>হোস্টিং কোম্পানির প্যানেল থেকে নতুন Ubuntu VPS-এর IP বা আগে ঠিক করা হোস্টনেম নাও।</li>'+
      '<li>নিচে নাম আর ঠিকানা দিয়ে যোগ করো। সার্ভারের পাশে “সেটআপ নাও” চাপো।</li>'+
      '<li>নতুন VPS তৈরি করার সময় কোম্পানির User Data / Startup Script ঘরে সেটআপ পেস্ট করো। VPS তৈরি হয়ে গেলে তার Console পদ্ধতিটা বেছে নাও।</li>'+
      '<li>কয়েক মিনিট পরে “অবস্থা দেখো” চাপো। VPS সংযুক্ত হলে এবং ব্যাকআপ সফটওয়্যারের পরীক্ষা শেষ হলে আলাদা ফল দেখাবে।</li></ol>'+
      '<p>লাইভ করার আগে সর্বশেষ ডেটা ও মিডিয়া ফেরত আনা, ডোমেইন সংযোগ আর দুই ফোনে ভয়েস ও গেম পরীক্ষা বাকি থাকবে।</p>';
    const fuvy=document.createElement('p');
    fuvy.textContent='Fuvy বাছলে সেটআপ ওয়েব অ্যাপটি VPS-এর নিজস্ব 127.0.0.1:18765 পোর্টে চালাবে। ব্যাকএন্ডও প্রস্তুত থাকবে। Firebase ও ভয়েস সেটিং দিয়ে ব্যাকএন্ড চালু এবং HTTPS ডোমেইন যাচাই করার পর ট্রাফিক নেওয়া যাবে।';
    const app=document.createElement('a');app.href='https://earnbd.work/';app.textContent='Fuvy Voice Chat খোলো';app.target='_blank';app.rel='noopener noreferrer';fuvy.append(' ',app);
    guide.append(fuvy);
    const list=document.createElement('section'),feedback=document.createElement('p');
    feedback.setAttribute('role','status');
    const refresh=document.createElement('button');refresh.textContent='অবস্থা দেখো';refresh.className='btn o';
    const add=disclosure('নতুন সার্ভার যোগ করুন');
    add.append(form,guide);
    panel.append(list,feedback,refresh,add);
    async function load(){
      refresh.disabled=true;
      void checkHost();
      try{
        const data=await api('GET','vps');
        list.replaceChildren();
        add.open=data.servers.length===0;
        for(const server of data.servers){
          const row=document.createElement('article'),title=document.createElement('h3'),info=document.createElement('p');
          row.className='card';title.textContent=server.name;
          const seen=server.last_seen?new Date(server.last_seen).toLocaleString():'';
          const state=!seen?'সংযোগের অপেক্ষায়':data.now-server.last_seen<180000?'সংযুক্ত':'সিগন্যাল দেরি হচ্ছে';
          info.textContent=[server.address,server.service,state,seen].filter(Boolean).join(' · ');
          const stage=document.createElement('p');
          const stages={preparing:'VPS সফটওয়্যার বসাচ্ছে। কয়েক মিনিট পরে অবস্থা দেখো।',tested:'VPS জানিয়েছে: ব্যাকআপ সফটওয়্যারের স্থানীয় পরীক্ষা সফল।',failed:'সেটআপ শেষ হয়নি। VPS-এর Console-এ সেটআপ আবার চালাও।'};
          if(server.service.includes('Fuvy')){
            stages.preparing='Fuvy ওয়েব অ্যাপ বসানো হচ্ছে।';
            stages.tested='সেটআপের সময় VPS-এ Fuvy পেজের স্থানীয় পরীক্ষা সফল।';
            stages.failed='VPS সেটআপ সম্পূর্ণ হয়নি। Console-এ ফলাফল দেখো।';
          }
          stage.textContent=stages[server.stage]||'ব্যাকআপ সফটওয়্যারের পরীক্ষার ফল এখনও আসেনি।';
          const key=document.createElement('button');key.className='btn o';key.textContent='সেটআপ নাও';
          key.onclick=async()=>{
            if(!confirm(server.name+'-এর জন্য ব্যক্তিগত সেটআপ তৈরি করবে? নতুন সেটআপ ২৪ ঘণ্টার মধ্যে চালাও। VPS নতুন চাবি দিয়ে সংযোগ করলে আগের চাবি বন্ধ হবে।'))return;
            key.disabled=true;
            try{
              const result=await api('POST','vps/'+server.id+'/key',{});
              if(!result.setup)throw Error('সেটআপ ফাইল পাওয়া যায়নি।');
              row.querySelector('.setup-note')?.remove();
              const box=document.createElement('div');box.className='setup-note';
              const mode=document.createElement('select');mode.className='field';mode.setAttribute('aria-label','সেটআপ কোথায় দেবে');
              mode.add(new Option('কেনা VPS-এর Console','console'));
              mode.add(new Option('নতুন VPS-এর User Data / Startup Script','startup'));
              const setup=document.createElement('textarea');setup.className='field';setup.readOnly=true;setup.rows=4;
              setup.setAttribute('aria-label','ব্যক্তিগত VPS সেটআপ');
              const instructions=document.createElement('p');
              function show(){
                const consoleMode=mode.value==='console';
                instructions.textContent=consoleMode?'কোম্পানির Ubuntu VPS-এর Console খুলে অ্যাডমিন হিসেবে লগইন করো। নিচের সবটুকু কপি করে পেস্ট করো এবং Enter চাপো।':'কোম্পানির নতুন Ubuntu VPS তৈরির ফর্মে User Data বা Startup Script ঘরে নিচের সবটুকু পেস্ট করো।';
                setup.value=consoleMode?"sudo sh <<'SHARIKA_VPS_SETUP'\n"+result.setup+"\nSHARIKA_VPS_SETUP\n":result.setup;
              }
              mode.onchange=show;show();
              const copy=document.createElement('button');copy.type='button';copy.className='btn s';copy.textContent='সেটআপ কপি করো';
              copy.onclick=async()=>{try{await navigator.clipboard.writeText(setup.value);feedback.textContent='কপি হয়েছে। এখন কোম্পানির প্যানেলে পেস্ট করো।';}
                catch{setup.focus();setup.select();feedback.textContent='লেখা সিলেক্ট করা হয়েছে। ফোনের Copy চাপো।';}};
              const note=document.createElement('p');note.textContent='এই সেটআপে তোমার সার্ভারের ব্যক্তিগত সংযোগের চাবি আছে। এটি নিজের VPS-এই ব্যবহার করো।';
              box.append(mode,instructions,setup,copy,note);row.append(box);
            }catch(error){feedback.textContent=error.message;}finally{key.disabled=false;}
          };
          const details=disclosure('কারিগরি তথ্য ও পরীক্ষার বাটন');
          const connection=document.createElement('p');
          connection.textContent='সার্ভার '+state;
          row.append(title,connection);
          details.append(info);capacity(details,server,data.now);
          serviceControls(row,details,server,data.now);
          details.append(stage);
          if(seen)details.append(key);else row.append(key);
          row.append(details);list.append(row);
        }
        if(!data.servers.length)list.textContent='এখনও বাড়তি VPS যোগ করা হয়নি।';
      }catch(error){list.replaceChildren();feedback.textContent=error.message;}finally{refresh.disabled=false;}
    }
    refresh.onclick=load;
    form.onsubmit=async event=>{
      event.preventDefault();const button=form.querySelector('button');button.disabled=true;
      try{await api('POST','vps',Object.fromEntries(new FormData(form)));form.reset();feedback.textContent='সার্ভার যোগ হয়েছে। এখন সেটআপ নাও।';await load();}
      catch(error){feedback.textContent=error.message;}finally{button.disabled=false;}
    };
    load();
  };

  P.operations=async function(){
    const root=byId('pg');
    const groups=[
      ['Rooms & Clubs',[['Room inspector','rooms'],['Country controls','countryManager'],['Room banners','roomBanners'],['Club inspector (verified)','clubControl']]],
      ['Gifts & Cosmetics',[['Gift catalog & media','gifts'],['Frames / entry / tags','cosmetics'],['SVIP & membership','premium'],['Medals','md']]],
      ['Economy',[['Coin recharge','rech'],['Seller management','sellers'],['Wallet ledger','ledger'],['Exchange settings','money'],['Room reward','rr']]],
      ['BD / Agency / Host',[['Agency management','agency'],['Role management','admins']]],
      ['Events & Rankings',[['Events','events'],['Rankings','rank'],['Games','games'],['Lucky box','luckyBox']]],
      ['Security & Reports',[['Moderation','mod'],['Audit log','audit'],['Analytics','analytics'],['System status','system']]]
    ];
    root.replaceChildren();
    const intro=document.createElement('div');intro.className='card';
    intro.innerHTML='<h2>👑 Royal Operations Center</h2><p class="n">All existing Sharika management modules in one place. Every action opens the original authenticated panel and retains its server-side permissions. Missing APIs are never simulated.</p>';
    const preview=document.createElement('a');preview.href='./operations-center.html';preview.target='_blank';preview.rel='noopener noreferrer';preview.className='btn o';preview.textContent='Royal Design & Integration Checklist';intro.appendChild(preview);
    if (role === 'super') {
      const manager = document.createElement('button');
      manager.type = 'button';
      manager.className = 'btn o';
      manager.textContent = 'Universal Server Manager';
      manager.onclick = () => { window.V = 'serverManager'; window.shell(); };
      intro.appendChild(manager);
    }
    root.appendChild(intro);
    groups.forEach(function(group){
      const section=document.createElement('section');section.className='card';
      const heading=document.createElement('h3');heading.textContent=group[0];section.appendChild(heading);
      const links=document.createElement('div');links.className='row';
      group[1].forEach(function(entry){
        const btn=document.createElement('button');btn.type='button';btn.className='btn o s';btn.textContent=entry[0];
        btn.onclick=function(){
          if(typeof P[entry[1]]!=='function'){window.alert('This module is not available in this build.');return;}
          // Reuse the application's existing navigation and authenticated module.
          const item=(window.NAV||[]).find(function(x){return x[0]===entry[1]});
          if(item && typeof window.shell==='function'){window.V=entry[1];window.shell();}
          else if(item && typeof shell==='function'){V=entry[1];shell();}
          else {try{P[entry[1]]()}catch(error){window.alert('Module failed to open: '+error.message)}}
        };
        links.appendChild(btn);
      });section.appendChild(links);root.appendChild(section);
    });
    const cardEl=document.createElement('section');cardEl.className='card';
    const h=document.createElement('h3');h.textContent='Verified service availability';cardEl.appendChild(h);
    const refresh=document.createElement('button');refresh.type='button';refresh.className='btn';refresh.textContent='Refresh authenticated checks';cardEl.appendChild(refresh);
    const status=document.createElement('div');status.setAttribute('aria-live','polite');cardEl.appendChild(status);root.appendChild(cardEl);
    async function load(){
      refresh.disabled=true;status.textContent='Checking authorized endpoints…';
      const probes=[['Rooms','rooms'],['Gifts','gifts'],['Sellers','sellers'],['Audit','audit'],['Ledger','ledger']];
      const rows=await Promise.all(probes.map(async function(item){
        try{await api('GET',item[1]);return [item[0],'Authorized response'];}
        catch(e){return [item[0],'Unavailable or access denied: '+String(e.message||e).slice(0,100)];}
      }));
      if(!status.isConnected)return;
      status.innerHTML=window.T(['Module','API status'],rows.map(function(row){return row.map(esc)}));
      refresh.disabled=false;
    }
    refresh.onclick=load;await load();
  };
  P.audit=async function () {
    const root=byId('pg');root.innerHTML=card('Admin audit','Loading…');
    try {
      const data=await api('GET','audit');
      root.innerHTML='<div class="card">'+window.T(['Time','Admin ID','Action','Details'],
        (data.audit||[]).map(a=>[esc(a.created_at),esc(a.actor_public_id||''),
          esc(a.action),esc(a.details_json)]))+'</div>';
    }catch(error){root.innerHTML=card('Admin audit unavailable',error.message);}
  };
  P.admins=async function () {
    const root=byId('pg');root.innerHTML=card('Admin roles','Loading…');
    if(role!=='super'){root.innerHTML=card('Admin accounts','Super Admin permission required.');return;}
    try {
      const [data,team]=await Promise.all([api('GET','roles'),api('GET','staff')]);
      const scopeFields=(prefix,id,selected=[])=>Object.entries(STAFF_SCOPES).map(([key,label])=>
        '<label style="display:inline-flex;gap:6px;align-items:center;margin:6px 12px 6px 0">'+
        '<input type="checkbox" data-staff-scope="'+esc(key)+'" data-staff-group="'+esc(id)+
        '"'+(selected.includes(key)?' checked':'')+'> '+esc(label)+'</label>').join('');
      const localExpiry=ms=>{
        if(!ms)return '';
        const date=new Date(Number(ms));
        if(Number.isNaN(+date))return '';
        const local=new Date(+date-date.getTimezoneOffset()*60000);
        return local.toISOString().slice(0,16);
      };
      const accessExpiry=field=>{
        if(!field.value)return undefined; // Preserve legacy indefinite accounts.
        const time=new Date(field.value).getTime();
        if(!Number.isSafeInteger(time)||time<Date.now()+300000||
           time>Date.now()+365*86400000)
          throw new Error('Access expiry must be between 5 minutes and 365 days from now.');
        return time;
      };
      const staffList=(team.staff||[]).map(item=>
        '<div class="card" data-staff-card="'+item.id+'" style="margin:12px 0">'+
        '<h4>'+esc(item.name)+' · '+esc(item.email)+'</h4>'+
        '<p class="n">Staff #'+fmt(item.id)+' · Created '+esc(item.created_at)+
        ' · '+(!item.active?'Access disabled':item.expires_at_ms&&item.expires_at_ms<=Date.now()?
          'Access expired':item.expires_at_ms?'Access active until '+
          esc(new Date(item.expires_at_ms).toLocaleString()):'No expiry (legacy)')+'</p>'+
        '<div>'+scopeFields('edit',item.id,item.permissions||[])+'</div>'+
        '<div class="row"><label>Max staff coins/day <input inputmode="numeric" data-staff-limit="'+item.id+
        '" value="'+esc(item.daily_coin_limit)+'"></label>'+
        '<label>Access expires at <input type="datetime-local" data-staff-expiry="'+item.id+
        '" value="'+esc(localExpiry(item.expires_at_ms))+'"></label>'+
        '<label><input type="checkbox" data-staff-active="'+item.id+'"'+(item.active?' checked':'')+
        '> Login enabled</label>'+
        '<button class="btn s" type="button" data-staff-save="'+item.id+'">Save access & expiry</button>'+
        '<button class="btn" type="button" data-staff-revoke="'+item.id+'">Revoke Access</button></div>'+
        '</div>').join('');
      root.innerHTML='<div class="card"><h3>Protected application administrators</h3>'+
        '<p class="n">Existing Super, Finance and Support accounts are protected; staff users cannot promote themselves. Manage staff permissions with a fixed expiry and immediate revocation below.</p>'+
        window.T(['User ID','Name','Role','Assigned'],(data.admins||[]).map(a=>[
          esc(a.public_id),esc(a.name),esc(a.role),esc(a.assigned_at)]))+'</div>'+
        '<div class="card"><h3>➕ Create staff login</h3>'+
        '<p class="n">Uses Firebase email/password. Passwords never reach the Sharika server or D1. Staff must verify their email before signing in.</p>'+
        '<div class="row"><input id="staff-name" maxlength="80" placeholder="Staff display name" aria-label="Staff name">'+
        '<input id="staff-email" type="email" placeholder="Staff email" aria-label="Staff email">'+
        '<input id="staff-password" type="password" minlength="12" autocomplete="new-password" placeholder="Temporary password (12+ characters)" aria-label="Staff password"></div>'+
        '<div>'+scopeFields('new','new')+'</div>'+
        '<div class="row"><label>Access duration <select id="staff-duration">'+
        '<option value="1">1 day</option><option value="7">7 days</option>'+
        '<option value="30" selected>30 days</option><option value="90">90 days</option>'+
        '</select></label></div>'+
        '<div class="row"><label>Daily recharge limit <input id="staff-limit" inputmode="numeric" value="0"></label>'+
        '<button class="btn s" id="staff-create" type="button">Create account and invite</button></div>'+
        '<p class="n">Give each staff member a unique password privately. Revoke access at any time below.</p>'+
        '<p id="staff-note" class="n" aria-live="polite"></p></div>'+
        '<div class="card"><h3>Staff accounts and per-action permissions</h3>'+
        (staffList||'<p class="n">No staff accounts yet.</p>')+'</div>';
      // Recruitment inbox is read-only until the Super Admin explicitly
      // shortlists/rejects. This is NOT the permission-granting staff screen.
      const inbox=document.createElement('section');inbox.className='card';
      inbox.id='sh-role-applications-inbox';
      const inboxNote=document.createElement('p');inboxNote.className='n';
      inboxNote.id='sh-role-applications-status';inboxNote.setAttribute('role','status');
      inbox.innerHTML='<h3>📨 Official role applications</h3>'+
        '<p class="n">Review Manager, BD, Admin, Super Admin and Coin Seller applications. '+
        'Shortlisting does not grant admin access, seller status or any coins.</p>';
      inbox.appendChild(inboxNote);root.prepend(inbox);
      try{
        const applications=await api('GET','role-applications');
        const entries=applications.applications||[];
        if(!entries.length)inboxNote.textContent='No applications received yet.';
        for(const item of entries){
          const card=document.createElement('div');card.className='card';
          card.style.margin='10px 0';
          const title=document.createElement('h4');
          title.textContent=item.name+' · '+item.public_id+' · '+item.requested_role;
          const detail=document.createElement('p');detail.className='n';
          detail.textContent=item.country+' · '+item.created_at+' · '+item.status;
          const contact=document.createElement('p');contact.className='n';
          contact.textContent='Contact: '+item.contact;
          const explanation=document.createElement('p');explanation.className='n';
          explanation.textContent='Experience: '+item.experience;
          card.append(title,detail,contact,explanation);
          if(item.status==='pending'){
            const note=document.createElement('input');note.className='field';
            note.placeholder='Review note (optional)';note.maxLength=300;
            card.appendChild(note);
            for(const [status,label] of [['shortlisted','Shortlist'],['rejected','Reject']]){
              const button=document.createElement('button');button.className='btn s';
              button.type='button';button.textContent=label;button.style.margin='5px';
              button.onclick=async()=>{
                if(!window.confirm(label+' application #'+item.id+'? This never grants access.'))return;
                button.disabled=true;
                try{await api('PATCH','role-applications/'+item.id,{status,note:note.value.trim()});
                  await P.admins();}
                catch(error){inboxNote.textContent='Application review failed: '+error.message;
                  button.disabled=false;}
              };
              card.appendChild(button);
            }
          }
          inbox.appendChild(card);
        }
      }catch(error){inboxNote.textContent='Application inbox unavailable: '+error.message;}
      const note=byId('staff-note');
      function picked(group){
        return Array.from(root.querySelectorAll('[data-staff-group="'+group+'"]:checked'))
          .map(field=>field.dataset.staffScope);
      }
      function validateLimit(raw,permissions){
        const limit=Number(raw);
        if(!/^\d+$/.test(raw)||!Number.isSafeInteger(limit)||limit<0||limit>10000000||
           (permissions.includes('coin_recharge')&&limit<1))
          throw new Error('Set a daily limit of 1–10,000,000 coins when recharge permission is enabled.');
        return limit;
      }
      const create=byId('staff-create');
      create.onclick=async()=>{
        if(create.disabled)return;
        const name=byId('staff-name').value.trim();
        const email=byId('staff-email').value.trim().toLowerCase();
        const password=byId('staff-password').value;
        const permissions=picked('new');
        const duration=Number(byId('staff-duration').value);
        const expiresAt=Date.now()+duration*86400000;
        let limit;
        try{limit=validateLimit(byId('staff-limit').value.trim(),permissions);}
        catch(error){note.textContent=error.message;return;}
        if(name.length<1||name.length>80||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||
           password.length<12||password.length>128||![1,7,30,90].includes(duration)){
          note.textContent='Enter staff name, valid email and password of 12–128 characters.';return;
        }
        if(!window.confirm('Create '+duration+'-day Firebase staff login '+email+
          ' with ONLY the selected permissions?'))return;
        create.disabled=true;
        note.textContent='Creating Firebase account…';
        let created;
        try{
          created=await firebase('accounts:signUp',{email,password,returnSecureToken:true},false);
          byId('staff-password').value='';
          if(!created.idToken||!created.localId)throw new Error('Firebase did not return a verified account ID');
          note.textContent='Saving restricted staff permission…';
          await api('POST','staff',{
            name,email,new_staff_id_token:created.idToken,
            permissions,daily_coin_limit:limit,expires_at_ms:expiresAt
          });
          let emailSent=true;
          try{await firebase('accounts:sendOobCode',{
            requestType:'VERIFY_EMAIL',idToken:created.idToken
          },false);}catch(_){emailSent=false;}
          await P.admins();
          const feedback=byId('staff-note');
          if(feedback)feedback.textContent=emailSent?
            'Staff login created. Ask '+email+' to verify the email and then sign in.':
            'Staff created, but verification email failed. Ask them to request a new verification email.';
        }catch(error){
          note.textContent=(created?.localId?'Firebase account created; staff access may need an administrator review: ':
            'Staff not created: ')+error.message;
        }finally{if(create.isConnected)create.disabled=false;}
      };
      root.querySelectorAll('[data-staff-save]').forEach(button=>{
        button.onclick=async()=>{
          const id=button.dataset.staffSave;
          const permissions=picked(id);
          const raw=root.querySelector('[data-staff-limit="'+id+'"]').value.trim();
          let limit;
          try{limit=validateLimit(raw,permissions);}
          catch(error){note.textContent=error.message;return;}
          const active=root.querySelector('[data-staff-active="'+id+'"]').checked;
          let expiresAt;
          try{expiresAt=accessExpiry(root.querySelector('[data-staff-expiry="'+id+'"]'));}
          catch(error){note.textContent=error.message;return;}
          if(!window.confirm((active?'Enable':'Suspend')+' staff #'+id+
            ' with the selected permissions and expiry?'))return;
          button.disabled=true;
          try{await api('PATCH','staff/'+id,{permissions,daily_coin_limit:limit,active,
              ...(expiresAt===undefined?{}:{expires_at_ms:expiresAt})});
            await P.admins();
          }catch(error){note.textContent='Staff permissions not updated: '+error.message;}
          finally{if(button.isConnected)button.disabled=false;}
        };
      });
      root.querySelectorAll('[data-staff-revoke]').forEach(button=>{
        button.onclick=async()=>{
          const id=button.dataset.staffRevoke;
          const entry=(team.staff||[]).find(item=>String(item.id)===id);
          if(!window.confirm('Immediately revoke all Sharika staff access for '+
            (entry?.email||'staff #'+id)+'? Existing audit history will be kept.'))return;
          button.disabled=true;
          try{await api('DELETE','staff/'+id);await P.admins();}
          catch(error){note.textContent='Staff access not revoked: '+error.message;}
          finally{if(button.isConnected)button.disabled=false;}
        };
      });
    }catch(error){root.innerHTML=card('Admin staff management unavailable',error.message);}
  };
  async function renderRankingRewardAdminPanel(root){
    const panel=document.createElement('div');panel.className='card';
    panel.id='sh-rank-reward-admin';
    panel.innerHTML='<h3>🏆 Royal Weekly Top 1–7 Reward Display</h3>'+
      '<p class="n">Configure which coins, frame, medal and entry effect the app announces '+
      'for each weekly place. Display only: saving does not pay winners or grant items.</p>'+
      '<div class="row"><label>Ranking category <select class="field" id="sh-ra-kind">'+
      ['rich','charm','lucky','room','noble','games','recharge'].map(k=>'<option value="'+k+'">'+
        esc(k.toUpperCase())+'</option>').join('')+'</select></label></div>'+
      '<div id="sh-ra-content">Loading configured rules…</div>'+
      '<p class="n" id="sh-ra-status" role="status"></p>';
    root.appendChild(panel);
    let board;
    try{board=await api('GET','ranking-rewards');}
    catch(error){panel.querySelector('#sh-ra-content').textContent=
      'Royal reward settings unavailable: '+error.message;return;}
    if(!panel.isConnected)return;
    const kindSelect=panel.querySelector('#sh-ra-kind');
    const content=panel.querySelector('#sh-ra-content');
    const note=panel.querySelector('#sh-ra-status');
    const editable=role==='super';
    const opts=(type,value)=>'<option value="">None</option>'+
      (board.assets||[]).filter(x=>x.kind===type).map(x=>'<option value="'+esc(x.id)+
        '" '+(x.id===value?'selected':'')+'>'+esc(x.name)+'</option>').join('');
    function paint(){
      const kind=kindSelect.value,setting=board.kinds?.[kind];
      if(!setting){content.textContent='No verified settings for this category.';return;}
      const rows=(setting.rules||[]).map(rule=>'<div class="row" style="align-items:end;'+
        'flex-wrap:wrap;padding:11px 0;border-bottom:1px solid #ffffff30">'+
        '<strong style="min-width:60px">Top '+rule.rank+'</strong>'+
        '<label>Coins<input class="field" type="number" min="0" max="1000000" '+
        'id="sh-ra-coins-'+rule.rank+'" value="'+rule.coins+'" '+
        (editable?'':'disabled')+' style="width:110px"></label>'+
        '<label>Frame<select class="field" id="sh-ra-frame-'+rule.rank+'" '+
        (editable?'':'disabled')+'>'+opts('frame_style',rule.frame_item_id)+'</select></label>'+
        '<label>Medal<select class="field" id="sh-ra-medal-'+rule.rank+'" '+
        (editable?'':'disabled')+'>'+opts('medal_style',rule.medal_item_id)+'</select></label>'+
        '<label>Entry<select class="field" id="sh-ra-entry-'+rule.rank+'" '+
        (editable?'':'disabled')+'>'+opts('entry_style',rule.entry_item_id)+'</select></label>'+
        '<label>Display days<input class="field" type="number" min="1" max="30" '+
        'id="sh-ra-days-'+rule.rank+'" value="'+rule.display_days+'" '+
        (editable?'':'disabled')+' style="width:74px"></label></div>').join('');
      content.innerHTML='<label><input type="checkbox" id="sh-ra-enabled" '+
        (setting.policy?.enabled?'checked ':'')+(editable?'':'disabled')+
        '> Publish this category’s weekly prize preview</label>'+rows+
        (editable?'<div class="row" style="gap:9px;flex-wrap:wrap">'+
        '<button type="button" class="btn" id="sh-ra-preset">'+
        '🪙 Fill Testing Top 1–7 (20K → 1K)</button>'+
        '<button type="button" class="btn" id="sh-ra-top3">'+
        '🪙 Fill Testing Top 1–3 Only</button>'+
        '<button type="button" class="btn s" id="sh-ra-save">'+
        'Save Top 1–7 Reward Preview</button></div>':'')+
        '<p class="n">Revision '+Number(setting.policy?.revision||0)+
        ' · No automatic payout or entitlement changes</p>';
      const fillTesting=(amounts,label)=>{
        for(let index=0;index<amounts.length;index++)
          panel.querySelector('#sh-ra-coins-'+(index+1)).value=String(amounts[index]);
        note.textContent=label+' amounts filled for '+kind+
          '. Preview is not published until saved. No wallet deposits.';
      };
      const preset=panel.querySelector('#sh-ra-preset');
      if(preset)preset.onclick=()=>fillTesting([20000,15000,10000,7000,5000,3000,1000],
        'Top 7 testing');
      const top3=panel.querySelector('#sh-ra-top3');
      if(top3)top3.onclick=()=>fillTesting([20000,15000,10000,0,0,0,0],
        'Top 3 testing');
      const save=panel.querySelector('#sh-ra-save');
      if(save)save.onclick=async()=>{
        const rules=[];
        for(let rank=1;rank<=7;rank++){
          const coins=Number(panel.querySelector('#sh-ra-coins-'+rank).value);
          const display_days=Number(panel.querySelector('#sh-ra-days-'+rank).value);
          if(!Number.isSafeInteger(coins)||coins<0||coins>1000000||
            !Number.isInteger(display_days)||display_days<1||display_days>30){
            note.textContent='Coins must be 0–1M; days must be 1–30.';return;
          }
          rules.push({rank,coins,display_days,
            frame_item_id:panel.querySelector('#sh-ra-frame-'+rank).value||null,
            medal_item_id:panel.querySelector('#sh-ra-medal-'+rank).value||null,
            entry_item_id:panel.querySelector('#sh-ra-entry-'+rank).value||null});
        }
        if(!window.confirm('Publish '+kind+' weekly reward PREVIEW? This does not issue prizes.'))return;
        save.disabled=true;note.textContent='Saving verified display rules…';
        try{
          const updated=await api('PATCH','ranking-rewards',{
            kind,enabled:panel.querySelector('#sh-ra-enabled').checked,
            revision:setting.policy.revision,rules
          });
          board.kinds[kind]=updated;note.textContent='Saved · App users can now see this prize preview.';
          paint();
        }catch(error){note.textContent='Not saved: '+error.message;save.disabled=false;}
      };
    }
    kindSelect.onchange=()=>{note.textContent='';paint();};
    paint();
  }
  P.rank=async function () {
    const root=byId('pg');
    let kind='rich',period='weekly',requestNo=0;
    const kinds={rich:'Rich · sent',charm:'Charm · received',room:'Rooms',
      noble:'Active Noble',games:'Verified Game Wins',recharge:'Top Recharge'};
    const periods={daily:'Daily',weekly:'Weekly',monthly:'Monthly'};
    root.innerHTML='<div class="card"><h3>Verified wallet rankings</h3>'+
      '<p>Gift ranks reflect settled transfers; Top Recharge counts only approved seller or finance recharge coins. No simulated players or payouts.</p>'+
      '<div class="row" id="rank-kinds">'+Object.entries(kinds).map(([key,label])=>
        '<button class="btn" type="button" data-rkind="'+esc(key)+'">'+esc(label)+'</button>'
      ).join('')+'</div>'+
      '<div class="row" id="rank-periods">'+Object.entries(periods).map(([key,label])=>
        '<button class="btn" type="button" data-rperiod="'+esc(key)+'">'+esc(label)+'</button>'
      ).join('')+'</div><div id="rank-results">Loading verified rankings…</div></div>';
    const results=byId('rank-results');
    async function reload(){
      const current=++requestNo;
      root.querySelectorAll('[data-rkind]').forEach(b=>b.disabled=b.dataset.rkind===kind);
      root.querySelectorAll('[data-rperiod]').forEach(b=>b.disabled=b.dataset.rperiod===period);
      results.textContent='Loading verified rankings…';
      try{
        const data=await api('GET','rankings?kind='+kind+'&period='+period);
        if(current!==requestNo)return;
        const leaders=Array.isArray(data.leaders)?data.leaders:[];
        if(!leaders.length){
          results.textContent=kind==='recharge'?'No approved recharges recorded for this period.':'No settled gifts recorded for this period.';
          return;
        }
        const labels=kind==='room'?['Rank','Room ID','Room','Gift coins']:
          ['Rank','User ID','Name',kind==='recharge'?'Approved recharge coins':'Gift coins'];
        const rows=leaders.map(item=>kind==='room'
          ?[fmt(item.rank),esc(item.room_id),esc(item.name),fmt(item.total)]
          :[fmt(item.rank),esc(item.public_id),esc(item.name),fmt(item.total)]);
        results.innerHTML=window.T(labels,rows);
      }catch(error){if(current===requestNo)results.textContent='Rankings unavailable: '+error.message;}
    }
    root.onclick=e=>{
      const k=e.target.closest('button[data-rkind]');
      const p=e.target.closest('button[data-rperiod]');
      if(k){kind=k.dataset.rkind;reload();}
      if(p){period=p.dataset.rperiod;reload();}
    };
    await reload();
    await renderRankingRewardAdminPanel(root);
  };
  P.analytics=async function () {
    const root=byId('pg');root.innerHTML=card('Analytics','Loading verified statistics…');
    try{
      const data=await api('GET','analytics');
      const rows=[
        ['Active users',data.active_users],['Blocked users',data.blocked_users],
        ['Rooms created',data.total_rooms],['Saved room memberships',data.room_memberships],
        ['Occupied seats',data.occupied_seats],['Catalog gifts',data.catalog_gifts],
        ['Active gifts',data.active_gifts],['App administrators',data.admins]
      ];
      root.innerHTML='<div class="kp">'+rows.map(([name,num])=>
        '<div class="k"><small>'+esc(name)+'</small><b>'+fmt(num)+'</b></div>'
      ).join('')+'</div>'+card('Verified D1 analytics',
        'These are persisted counts, not live presence. No fake online-user figures.');
    }catch(error){root.innerHTML=card('Analytics unavailable',error.message);}
  };
  async function mountDirectRecharge(root, before = root.firstChild){
    const section=document.createElement('div');
    section.className='card';
    section.innerHTML='<h3>🪙 Direct verified user coin credit · STAGING</h3>'+
      '<p class="n"><strong>STAGING WALLET ONLY.</strong> This does NOT credit the Play Store/Closed-Test account, even when the same Member ID exists in both databases. Use Play Closed-Test Users for Play wallets. Credits the real staging user wallet exactly once. This is a manual admin grant, NOT a payment receipt or seller stock. Every credit has an immutable ledger entry and reason.</p>'+
      '<div class="row"><input id="direct-user" maxlength="10" inputmode="numeric" placeholder="Recipient 1–10 digit Member or Special ID" aria-label="User ID">'+
      '<button id="direct-find" class="btn s" type="button">Find user</button></div>'+
      '<p id="direct-recipient-preview" class="n" role="status">Find and verify the recipient before adding coins.</p>'+
      (role==='super'?'<label>Staging main wallet <select id="wallet-operation"><option value="credit">Add coins</option><option value="debit">Subtract coins</option></select></label>':'')+
      '<div class="row"><input id="direct-coins" inputmode="numeric" placeholder="Coins (Super Admin: up to 1 trillion)" aria-label="Coin amount"></div>'+
      '<div class="row"><input id="direct-reason" maxlength="200" placeholder="Reason (8–200 characters)" aria-label="Reason">'+
      '<button id="direct-submit" class="btn s" type="button" disabled>Credit STAGING wallet</button></div>'+
      '<label class="n" style="display:block;margin:10px 0"><input type="checkbox" id="direct-confirm-staging"> I confirmed this member uses the STAGING wallet, not the Google Play wallet.</label>'+
      '<p id="direct-note" class="n" aria-live="polite"></p>'+
      '<details><summary>Verified direct credit history</summary><div id="direct-history">Loading…</div></details>';
    root.insertBefore(section,before);
    if(pendingStagingCreditTarget){
      byId('direct-user').value=pendingStagingCreditTarget;
      pendingStagingCreditTarget='';
    }
    const note=byId('direct-note'),history=byId('direct-history');
    async function refreshHistory(){
      try{
        const response=await api('GET','recharge-user');
        history.innerHTML=window.T(['Transaction','Recipient','Coins','Balance','Reason','Time'],
          (response.grants||[]).map(item=>[
            fmt(item.id),esc(item.recipient_id),fmt(item.coins),
            fmt(item.balance_after),esc(item.reason),esc(item.created_at)]));
        if(role==='staff')note.textContent='Your daily allowed limit: '+
          fmt(response.daily_coin_limit)+' coins.';
      }catch(error){history.textContent='Credit history unavailable: '+error.message;}
    }
    const button=byId('direct-submit'),recipientInput=byId('direct-user');
    const recipientPreview=byId('direct-recipient-preview');
    const confirmedStaging=byId('direct-confirm-staging');
    let checkedRecipient=null,lookupSequence=0;
    const operation=byId('wallet-operation');
    if(operation)operation.onchange=()=>{
      confirmedStaging.checked=false;button.disabled=true;
      button.textContent=operation.value==='debit'?'Subtract STAGING coins':'Credit STAGING wallet';
    };
    confirmedStaging.onchange=()=>{button.disabled=!checkedRecipient||!confirmedStaging.checked;};
    recipientInput.oninput=()=>{
      lookupSequence++;checkedRecipient=null;confirmedStaging.checked=false;button.disabled=true;
      recipientPreview.textContent='Find and verify the recipient before adding coins.';
    };
    async function findRecipient(){
      const target=recipientInput.value.trim(),sequence=++lookupSequence;
      checkedRecipient=null;confirmedStaging.checked=false;button.disabled=true;
      if(!/^[0-9]{1,10}$/.test(target)){
        recipientPreview.textContent='Enter a valid 1–10 digit Member or Special ID.';return;
      }
      recipientPreview.textContent='Looking up the real wallet…';
      try{
        const result=await api('GET','recharge-user/recipient?id='+encodeURIComponent(target));
        if(sequence!==lookupSequence||target!==recipientInput.value.trim())return;
        const person=result.recipient;
        checkedRecipient={...person,lookupId:target};
        recipientPreview.textContent='Verified STAGING wallet: '+person.name+
          ' · Display ID '+person.display_id+' · Account '+person.public_id+
          ' · '+person.country+' · Current staging balance '+fmt(person.coins)+' coins.';
        if(person.pic&&/^(https:\/\/|data:image\/(png|jpeg|webp);base64,)/i.test(person.pic)){
          const image=document.createElement('img');image.src=person.pic;image.alt='Recipient';image.width=48;image.height=48;
          recipientPreview.prepend(image);
        }
        // Public numbers can overlap Play and staging. Warn on exact Play account
        // matches BEFORE offering to credit this staging wallet.
        if(role==='super'){
          try{
            const play=await api('GET','play-testers?q='+encodeURIComponent(person.public_id));
            if(sequence!==lookupSequence||target!==recipientInput.value.trim())return;
            const same=(play.users||[]).filter(row=>
              row.public_id===person.public_id||row.previous_staging_id===person.public_id);
            if(same.length){
              checkedRecipient.playOverlap=true;
              recipientPreview.textContent+=' WARNING: Play account also exists ('+
                same.map(row=>row.public_id+' · '+row.name).join(', ')+
                '). Credit here will NOT appear in the Play app. Choose Play Closed-Test Users for Play coins.';
            }
          }catch(error){
            if(sequence!==lookupSequence)return;
            recipientPreview.textContent+=' Play account cross-check unavailable. Verify the user app environment before crediting.';
          }
        }
        button.disabled=!confirmedStaging.checked;
      }catch(error){
        if(sequence===lookupSequence)recipientPreview.textContent='User not verified: '+error.message;
      }
    }
    byId('direct-find').onclick=findRecipient;
    button.onclick=async()=>{
      if(button.disabled)return;
      const target=byId('direct-user').value.trim();
      const raw=byId('direct-coins').value.trim();
      const amount=Number(raw);
      const reason=byId('direct-reason').value.trim();
      if(!checkedRecipient||checkedRecipient.lookupId!==target||!confirmedStaging.checked){
        note.textContent='Find the user and confirm the STAGING wallet first.';return;
      }
      if(!/^[0-9]{1,10}$/.test(target)||!/^[0-9]+$/.test(raw)||
         !Number.isSafeInteger(amount)||amount<1||amount>(role==='super'?1000000000000:1000000)||
         reason.length<8||reason.length>200){
        note.textContent='Enter 1–10 digit Member or Special ID, positive coins within the wallet cap and an 8–200 character reason.';return;
      }
      const debit=operation?.value==='debit';
      if(!window.confirm((debit?'Subtract ':'Credit ')+fmt(amount)+(debit?' STAGING coins from ':' STAGING coins to ')+checkedRecipient.name+
        ' (Account '+checkedRecipient.public_id+', entered ID '+target+')'+
        '? Reason: '+reason+'\nThis grant is permanently audited. STAGING ONLY; Play wallets are NOT affected.'+
        (checkedRecipient.playOverlap?'\nWARNING: a Play wallet also exists for this recipient.':'')))return;
      const fingerprint=(debit?'debit:':'credit:')+checkedRecipient.public_id+':'+target+':'+amount+':'+reason;
      const requestId=pendingAdminCredit?.fingerprint===fingerprint?
        pendingAdminCredit.requestId:
        'admin-credit:'+Date.now().toString(36)+':'+Math.random().toString(36).slice(2);
      pendingAdminCredit={fingerprint,requestId};
      button.disabled=true;note.textContent='Submitting one auditable coin credit…';
      try{
        const result=await api('POST',debit?'wallet/debit':'recharge-user',{
          target_public_id:target,expected_recipient_id:checkedRecipient.public_id,
          coins:amount,reason,request_id:requestId
        });
        pendingAdminCredit=null;
        confirmedStaging.checked=false;
        note.textContent=(result.duplicate?'Previously recorded. ':debit?'Debit confirmed. ':'Credit confirmed. ')+
          'STAGING Transaction #'+result.transaction_id+' · Balance '+fmt(result.balance_after-result.coins)+' → '+fmt(result.balance_after)+' coins. Play balance unchanged.';
        byId('direct-coins').value='';
        await refreshHistory();
        await findRecipient();
      }catch(error){
        note.textContent='Not confirmed; check credit history, then retry the SAME amount and reason. '+error.message;
        if(error.message.includes('ambiguous_recipient_id')){
          checkedRecipient=null;
          recipientPreview.textContent='Member ID conflicts with another active Special ID. Resolve the duplicate ID before granting coins.';
        }
        if(error.message.includes('recipient_changed')){
          checkedRecipient=null;
          recipientPreview.textContent='Special ID or account changed. Find the recipient again.';
        }
      }finally{button.disabled=!checkedRecipient||!confirmedStaging.checked;}
    };
    await refreshHistory();
  }

  P.rech=async function(){
    const root=byId('pg');
    if(role==='staff'&&identity?.permissions?.includes('coin_recharge')){
      root.innerHTML='';
      await mountDirectRecharge(root);
      return;
    }
    if(role!=='super'&&role!=='finance'){
      root.innerHTML=card('Recharge requests','Only verified Finance or Super Admin can approve payments.');
      return;
    }
    root.innerHTML='<div class="card"><h3>💳 Verified recharge requests</h3>'+
      '<p class="n">A support request is NOT proof of payment. Verify the transaction directly with the payment provider before approval. Only a verified Finance or Super Admin may credit coins.</p>'+
      '<div id="recharge-list">Loading genuine support requests…</div></div>'+
       '<div class="card" id="rc-review" tabindex="-1"><h3>Review selected request</h3>'+
      '<div class="row"><label>Support request # <input id="rc-request-id" class="field" inputmode="numeric" placeholder="Choose a pending request"></label>'+
      '<label>Coins to credit <input id="rc-amount" class="field" inputmode="numeric" placeholder="1–1,000,000,000,000"></label></div>'+
      '<div class="row"><label>Payment method <input id="rc-method" class="field" maxlength="40" placeholder="e.g. bKash or PayPal"></label>'+
      '<label>Verified receipt ID <input id="rc-reference" class="field" maxlength="120" placeholder="External transaction reference"></label></div>'+
      '<label style="display:block;margin:12px 0"><input type="checkbox" id="rc-verified"> I independently verified that this payment was received.</label>'+
      '<button id="rc-approve" class="btn s" type="button">Approve and credit once</button>'+
      '<p class="n">If payment was not received, enter a reason and reject. A rejected request cannot later be approved; ask the user to submit a new request.</p>'+
      '<textarea id="rc-reject-note" class="field" maxlength="250" placeholder="Reason for rejection (at least 8 characters)"></textarea>'+
      '<button id="rc-reject" class="btn s" type="button">Reject selected request</button>'+
      '<p id="rc-note" class="n" aria-live="polite"></p></div>';
    const list=byId('recharge-list'),note=byId('rc-note'),reviewPanel=byId('rc-review');
    root.prepend(reviewPanel);
    let busy=false;
    async function refresh(){
      list.textContent='Loading verified request records…';
      try{
        const result=await api('GET','recharges');
        const requests=result.requests||[];
        const items=[...requests.filter(r=>r.status==='pending'),...requests.filter(r=>r.status!=='pending')];
        if(!items.length){list.innerHTML='<p class="n">No recharge support requests have been submitted.</p>';return;}
        list.innerHTML=items.map(r=>
          '<div class="row" style="padding:12px 0;border-bottom:1px solid rgba(255,255,255,.08)">'+
          '<div style="flex:1;min-width:0"><b>#'+esc(r.request_id)+' · ID '+esc(r.public_id)+'</b>'+
          '<p class="n">'+esc(r.name)+' · '+esc(r.status)+' · '+esc(r.requested_at||'')+'</p>'+
          '<p class="n">'+esc(r.request_text||'')+'</p>'+
          (r.status==='approved'?'<p class="n">Verified: '+fmt(r.reviewed_coins)+' coins · '+esc(r.payment_method||'')+
            ' · '+esc(r.payment_reference||'')+'</p>':'')+'</div>'+
          (r.status==='pending'?'<button class="btn s" data-rc-select="'+esc(r.request_id)+'" type="button">Select</button>':'')+
          '</div>').join('');
        list.querySelectorAll('[data-rc-select]').forEach(button=>{
          button.onclick=()=>{
            byId('rc-request-id').value=button.dataset.rcSelect;
            byId('rc-amount').value='';
            byId('rc-method').value='';
            byId('rc-reference').value='';
            byId('rc-verified').checked=false;
            byId('rc-reject-note').value='';
            note.textContent='Selected request #'+button.dataset.rcSelect+
              '. Check external payment receipt before entering coins.';
            reviewPanel.focus();
          };
        });
      }catch(error){list.textContent='Recharge records unavailable: '+error.message;}
    }
    async function review(kind){
      if(busy)return;
      const idRaw=byId('rc-request-id').value.trim();
      const id=Number(idRaw);
      if(!/^\d+$/.test(idRaw)||!Number.isSafeInteger(id)||id<1){
        note.textContent='Select a genuine pending support request first.';return;
      }
      let data={support_message_id:id},question;
      if(kind==='approve'){
        const raw=byId('rc-amount').value.trim(),coins=Number(raw);
        const method=byId('rc-method').value.trim();
        const reference=byId('rc-reference').value.trim();
        if(!/^\d+$/.test(raw)||!Number.isSafeInteger(coins)||coins<1||coins>1000000000000||
            method.length<2||reference.length<6||!byId('rc-verified').checked){
          note.textContent='Enter a valid coin amount, payment method, receipt ID, and check verified payment.';return;
        }
        data={...data,coins,payment_method:method,payment_reference:reference,confirm_payment_verified:true};
        question='You independently verified payment '+reference+' via '+method+
          '. Credit '+fmt(coins)+' coins to request #'+id+'? This cannot be undone.';
      }else{
        const reason=byId('rc-reject-note').value.trim();
        if(reason.length<8||reason.length>250){
          note.textContent='Enter a rejection reason of 8–250 characters.';return;
        }
        data.note=reason;
        question='Reject recharge request #'+id+' without crediting coins?';
      }
      if(!window.confirm(question))return;
      busy=true;byId('rc-approve').disabled=true;byId('rc-reject').disabled=true;
      note.textContent='Submitting reviewed request…';
      try{
        const result=await api('POST','recharges/'+kind,data);
        note.textContent=kind==='approve'?
          (result.duplicate?'Already approved; no extra coins credited.':
            'Approved: +'+fmt(result.credited_coins)+' coins; first recharge bonus +'+
              fmt(result.first_recharge_bonus_coins)+'; inviter bonus +'+
              fmt(result.referral_bonus_coins)+' coins.') :
          'Request rejected; zero coins credited.';
        byId('rc-verified').checked=false;
        await refresh();
      }catch(error){note.textContent='Not completed: '+error.message;}
      finally{busy=false;byId('rc-approve').disabled=false;byId('rc-reject').disabled=false;}
    }
    byId('rc-approve').onclick=()=>review('approve');
    byId('rc-reject').onclick=()=>review('reject');
    await refresh();
    if(role==='super'&&root.isConnected)await mountDirectRecharge(root,
      pendingStagingCreditTarget ? reviewPanel : reviewPanel.nextElementSibling);
  };

  P.banners=async function(){
    const root=byId('pg');
    root.innerHTML=card('Home banners','Loading verified banner configuration…');
    // Keep the entire banner (including lettering close to the edges).
    // Convert locally to a bounded JPEG; EXIF and device paths never upload.
    async function bannerJpeg(file){
      if(!file||!file.type.startsWith('image/')||file.size>12*1024*1024)
        throw new Error('Select an image smaller than 12 MB.');
      const objectUrl=URL.createObjectURL(file);
      const picture=new Image();
      try{
        await new Promise((resolve,reject)=>{
          picture.onload=resolve;
          picture.onerror=()=>reject(new Error('The photo could not be opened.'));
          picture.src=objectUrl;
        });
        if(!picture.naturalWidth||!picture.naturalHeight)
          throw new Error('The photo has no usable dimensions.');
        const canvas=document.createElement('canvas');
        const context=canvas.getContext('2d');
        if(!context)throw new Error('Banner image conversion unavailable.');
        for(const width of [1600,1440,1280,1100,960,800]){
          const scale=Math.min(1,width/picture.naturalWidth,(width*9/16)/picture.naturalHeight);
          canvas.width=Math.max(1,Math.round(picture.naturalWidth*scale));
          canvas.height=Math.max(1,Math.round(picture.naturalHeight*scale));
          context.imageSmoothingQuality='high';
          context.fillStyle='#161029';
          context.fillRect(0,0,canvas.width,canvas.height);
          context.drawImage(picture,0,0,canvas.width,canvas.height);
          for(const quality of [.95,.90,.83,.75]){
            const data=canvas.toDataURL('image/jpeg',quality);
            if(data.startsWith('data:image/jpeg;base64,')&&data.length<=480023)
              return data;
          }
        }
        throw new Error('The image is too detailed; choose a smaller photo.');
      }finally{URL.revokeObjectURL(objectUrl);}
    }
    try{
      const data=await api('GET','banners');
      const rows=data.banners||[];
      const actions=[['none','No action'],['daily','Daily check-in'],['recharge','Recharge'],['rank','Rankings'],['invite','Invite friends'],['apply','Apply for a role']];
      const choices=selected=>actions.map(([key,label])=>
        '<option value="'+key+'"'+(selected===key?' selected':'')+'>'+label+'</option>').join('');
      const palette={
        purple:['#9b4dff','#ff3dc8'],ocean:['#0ea5e9','#075985'],
        gold:['#f59e0b','#ff3dc8'],green:['#10b981','#3b82f6']
      };
      const list=rows.map(row=>{
        const canEdit=role==='super';
        const image=typeof row.image_url==='string'&&
          /^https:\/\/sharika-api-staging\.soverixnet\.workers\.dev\/api\/v1\/banners\/[1-9][0-9]{0,8}\/image\?v=[1-9][0-9]*$/.test(row.image_url)&&
          row.image_url.includes('/banners/'+row.id+'/image?')
          ?row.image_url:null;
        return '<div class="card" style="margin:10px 0">'+
          (image
            ?'<div style="height:170px;overflow:hidden;border:2px solid #f3d49b;'+
              'border-radius:17px;box-shadow:0 8px 20px #0008;background:transparent">'+
              '<img src="'+esc(image)+'" alt="Banner #'+row.id+' — '+esc(row.title)+
              '" style="width:100%;height:100%;object-fit:contain;display:block"></div>'
            :'<div style="position:relative;overflow:hidden;min-height:110px;padding:15px;'+
              'border-radius:16px;background:linear-gradient(135deg,'+
              esc(row.color_a)+','+esc(row.color_b)+');color:#fff">'+
              '<div style="position:relative;text-shadow:0 2px 6px #000">'+
              '<b>'+esc(row.emoji)+' '+esc(row.title)+'</b><small style="display:block">'+
              esc(row.subtitle)+'</small></div></div>')+
          '<p class="n">Banner #'+esc(row.id)+' · '+(row.active?'Visible in app':'Hidden')+'</p>'+
          (canEdit?'<div class="row"><input data-bf="title" data-id="'+row.id+'" maxlength="80" value="'+esc(row.title)+'" aria-label="Banner title">'+
          '<input data-bf="subtitle" data-id="'+row.id+'" maxlength="160" value="'+esc(row.subtitle||'')+'" aria-label="Banner subtitle"></div>'+
          '<div class="row"><select data-bf="action" data-id="'+row.id+'">'+choices(row.action)+'</select>'+
          '<input type="number" min="0" max="100" data-bf="sort_order" data-id="'+row.id+'" value="'+Number(row.sort_order)+'" aria-label="Display order">'+
          '<label><input type="checkbox" data-bf="active" data-id="'+row.id+'"'+(row.active?' checked':'')+'> Active</label>'+
          '<button class="btn s" type="button" data-bsave="'+row.id+'">Save</button></div>'+
          '<div class="row"><label>🖼️ Add/replace photo from gallery'+
          '<input type="file" accept="image/jpeg,image/png,image/webp" data-bimage-id="'+row.id+'"></label>'+
          (image?'<button class="btn s" type="button" data-bremove="'+row.id+'">Remove photo</button>':'')+
          '</div>':'')+
          '</div>';
      }).join('');
      const create=role==='super'?'<div class="card"><h3>➕ Add home banner</h3>'+
        '<p class="n">Choose a gallery photo, or keep a color banner. The entire photo is kept; a wide image near 1100 × 480 looks best.</p>'+
        '<div class="row"><input id="new-banner-title" maxlength="80" placeholder="Banner headline">'+
        '<input id="new-banner-subtitle" maxlength="160" placeholder="Subtitle"></div>'+
        '<div class="row"><label>🖼️ Banner photo (optional)<input type="file" id="new-banner-image" accept="image/jpeg,image/png,image/webp"></label></div>'+
        '<div class="row"><input id="new-banner-emoji" maxlength="12" value="🎉" aria-label="Emoji">'+
        '<select id="new-banner-action">'+choices('none')+'</select>'+
        '<select id="new-banner-color"><option value="purple">Purple</option><option value="gold">Gold</option><option value="ocean">Ocean</option><option value="green">Green</option></select>'+
        '<label><input type="checkbox" id="new-banner-active"> Show now</label>'+
        '<button class="btn" id="new-banner-save" type="button">Add banner</button></div></div>':'';
      root.innerHTML=card('Verified home banners',
        'These are real D1 announcements used by the Sharika Android home carousel. No demo banners or wallet changes.')+
        (list||card('No banners','No active or inactive banners have been created.'))+create+
        '<p id="banner-note" class="n" aria-live="polite"></p>';
      const note=byId('banner-note');
      const add=byId('new-banner-save');
      if(add)add.onclick=async()=>{
        if(add.disabled)return;
        add.disabled=true;
        try{
          const picked=palette[byId('new-banner-color').value]||palette.purple;
          const selectedPhoto=byId('new-banner-image')?.files?.[0];
          const image_data=selectedPhoto?await bannerJpeg(selectedPhoto):null;
          const showNow=byId('new-banner-active').checked;
          const created=await api('POST','banners',{
            title:byId('new-banner-title').value.trim(),
            subtitle:byId('new-banner-subtitle').value.trim(),
            emoji:byId('new-banner-emoji').value.trim()||'🎉',
            action:byId('new-banner-action').value,
            color_a:picked[0],color_b:picked[1],
            active:image_data?false:showNow,sort_order:rows.length
          });
          if(image_data){
            const createdId=Number(created.id);
            if(!Number.isSafeInteger(createdId)||createdId<1)
              throw new Error('Banner saved but photo ID was not returned; refresh to retry.');
            await api('PUT','banners/'+createdId+'/image',{image_data});
            if(showNow)await api('PATCH','banners/'+createdId,{active:true});
          }
          await P.banners();
        }catch(error){if(note)note.textContent='Banner not fully saved: '+error.message+
          '. If a banner was created, reopen this page to finish the photo.';}
        finally{if(add.isConnected)add.disabled=false;}
      };
      root.querySelectorAll('[data-bimage-id]').forEach(input=>{
        input.onchange=async()=>{
          const file=input.files?.[0];
          if(!file)return;
          input.disabled=true;
          note.textContent='Preparing your gallery photo…';
          try{
            const image_data=await bannerJpeg(file);
            await api('PUT','banners/'+input.dataset.bimageId+'/image',{image_data});
            await P.banners();
          }catch(error){
            if(note)note.textContent='Photo not uploaded: '+error.message;
          }finally{if(input.isConnected)input.disabled=false;}
        };
      });
      root.querySelectorAll('[data-bremove]').forEach(button=>{
        button.onclick=async()=>{
          if(button.disabled)return;
          if(!window.confirm('Remove this banner photo? The banner text and settings will remain.'))return;
          button.disabled=true;
          try{
            await api('DELETE','banners/'+button.dataset.bremove+'/image');
            await P.banners();
          }catch(error){if(note)note.textContent='Photo not removed: '+error.message;}
          finally{if(button.isConnected)button.disabled=false;}
        };
      });
      root.querySelectorAll('[data-bsave]').forEach(button=>{
        button.onclick=async()=>{
          const id=button.dataset.bsave;
          const field=name=>root.querySelector('[data-bf="'+name+'"][data-id="'+id+'"]');
          const sort=Number(field('sort_order').value);
          if(!Number.isSafeInteger(sort)||sort<0||sort>100){
            note.textContent='Display order must be between 0 and 100.';return;
          }
          button.disabled=true;
          try{
            await api('PATCH','banners/'+id,{
              title:field('title').value.trim(),subtitle:field('subtitle').value.trim(),
              action:field('action').value,sort_order:sort,active:field('active').checked
            });
            await P.banners();
          }catch(error){if(note)note.textContent='Banner not saved: '+error.message;}
          finally{if(button.isConnected)button.disabled=false;}
        };
      });
    }catch(error){root.innerHTML=card('Banners unavailable',error.message);}
  };

  P.system=async function () {
    const root=byId('pg');
    root.innerHTML=card('Sharika staging','Firebase login and D1 role enforcement active. Only audited, authenticated wallet operations are permitted.');
  };


  // Real event manager: replaces the template's simulated Events and Prizes tables.
  // Event winners are paid only after the published event ends, by exact verified ID.
  const EVENT_KINDS={
    gift_race:'🎁 Gift race',room_battle:'🎙️ Room ranking battle',
    recharge_bonus:'🪙 Recharge campaign',game_tournament:'🎮 Game tournament',
    invite_campaign:'🤝 Invite campaign',checkin_festival:'📅 Check-in festival',
    festival:'🎊 Festival',custom:'✨ Custom event'
  };
  const ROYAL_EVENT_PRESETS={
    royal_gold:{label:'Royal Gold · Crowns',color:'#f6ce78',base:'#3c175a',symbol:'♛'},
    diamond_luxury:{label:'Diamond Luxury · Crystals',color:'#80e3ff',base:'#102d59',symbol:'◆'},
    game_tournament:{label:'Game Tournament · Arena',color:'#ffba79',base:'#571f2c',symbol:'⚔'},
    cp_love:{label:'CP Love · Hearts',color:'#ffc0d8',base:'#6b204f',symbol:'♥'},
    festival_special:{label:'Festival Special · Lights',color:'#bbffcb',base:'#285647',symbol:'✦'}
  };
  const EVENT_SCORE_MODES={
    gift_points:'Selected verified Gift Points',
    game_wins:'Settled Game Win Coins',
    cp_gifts:'Verified CP Gift Coins (couple ranking; no automatic prize payout)'
  };
  function eventLocal(iso){
    const time=new Date(iso);
    if(!Number.isFinite(+time))return '';
    return new Date(time.getTime()-time.getTimezoneOffset()*60000)
      .toISOString().slice(0,16);
  }
  P.opening=async function(){
    const root=byId('pg');
    root.innerHTML=card('7 Day Opening Screen','Loading live settings and last week’s verified winners…');
    let data;
    try{data=await api('GET','opening');}
    catch(error){root.innerHTML=card('Opening screen unavailable',error.message);return;}
    if(!root.isConnected)return;
    const c=data.settings||{};
    const readonly=role!=='super';
    const shown=data.next_week_winners||[];
    const preview=shown.length?shown.map((person,index)=>
      '<div class="card" style="flex:1;min-width:170px;border-color:#d9b055;'+
      'background:linear-gradient(150deg,#3f0a68,#160828)">'+
      '<div style="font-size:12px;color:#f5d77c">'+esc(person.title)+'</div>'+
      '<div style="display:flex;align-items:center;gap:12px;margin:10px 0">'+
      (person.pic&&/^https:\/\//i.test(person.pic)?
        '<img src="'+esc(person.pic)+'" alt="User" style="width:48px;height:48px;'+
        'border:3px solid #edc565;border-radius:50%;object-fit:cover">':
        '<span style="font-size:36px">👤</span>')+
      '<div><b>'+esc(person.name)+'</b><small style="display:block;color:#d8c6ff">ID '+
      esc(person.public_id)+'</small></div></div><b>🏆 '+fmt(person.total)+' coins</b></div>'
    ).join(''):'<p class="n">No verified previous-week winners yet. The app will skip this spotlight until there is a real result.</p>';
    root.innerHTML='<div class="card" style="border-color:#e7ba5c">'+
      '<h3>👑 7 Day Opening Screen — live server control</h3>'+
      '<p class="n">Each completed Monday–Sunday week selects the verified winners for the next week. '+
      'One user appears per app launch. Every viewer gets their own rotating order; no automatic slideshow during the 10-second screen.</p>'+
      '<div class="ft"><div><b>Enable opening screen</b><small>Turn off anytime, takes effect on the next app launch</small></div>'+
      '<input id="sh-opening-enabled" type="checkbox" style="width:24px;height:24px;margin:0" '+
      (c.enabled?'checked':'')+(readonly?' disabled':'')+'></div>'+
      '<div class="g2" style="margin-top:14px">'+
      '<div><label for="sh-opening-mode">Display mode</label><select id="sh-opening-mode" '+(readonly?'disabled':'')+'>'+
      '<option value="automatic" '+(c.mode==='automatic'?'selected':'')+'>Automatic weekly top users</option>'+
      '<option value="custom" '+(c.mode==='custom'?'selected':'')+'>Custom user or special banner</option></select></div>'+
      '<div><label for="sh-opening-duration">Duration (seconds)</label><input id="sh-opening-duration" '+
      'type="number" min="3" max="30" value="'+Number(c.duration_seconds||10)+'" '+
      (readonly?'disabled':'')+'></div></div>'+
      '<div id="sh-opening-custom"><div class="g2">'+
      '<div><label for="sh-opening-user">Featured user ID (optional, 8 digits)</label><input id="sh-opening-user" '+
      'inputmode="numeric" maxlength="8" placeholder="10000001" value="'+esc(c.custom_user_id||'')+'" '+(readonly?'disabled':'')+'></div>'+
      '<div><label for="sh-opening-title">Custom title</label><input id="sh-opening-title" maxlength="60" '+
      'placeholder="SHARIKA STAR" value="'+esc(c.custom_title||'')+'" '+(readonly?'disabled':'')+'></div>'+
      '<div><label for="sh-opening-subtitle">Custom subtitle</label><input id="sh-opening-subtitle" '+
      'maxlength="100" placeholder="Featured this week" value="'+esc(c.custom_subtitle||'')+'" '+(readonly?'disabled':'')+'></div>'+
      '<div><label for="sh-opening-image">Custom image HTTPS link</label><input id="sh-opening-image" '+
      'maxlength="500" placeholder="https://…/banner.jpg" value="'+esc(c.custom_image_url||'')+'" '+(readonly?'disabled':'')+'></div></div></div>'+
      (readonly?'<p class="n">Only Super Admin can change the opening screen.</p>':
        '<button id="sh-opening-save" class="btn" type="button">Save & publish opening settings</button>')+
      '<p class="n" style="margin-top:10px">Settings version '+Number(c.version||1)+
      ' · Changes apply to the next app opening; no reinstall needed.</p></div>'+
      '<h3 style="color:#f5d77c;margin:16px 0 10px">Previous week’s verified champions</h3>'+
      '<div class="row" style="align-items:stretch">'+preview+'</div>';
    const mode=byId('sh-opening-mode'),custom=byId('sh-opening-custom');
    const toggleCustom=()=>{custom.style.display=mode.value==='custom'?'':'none';};
    mode.onchange=toggleCustom;toggleCustom();
    if(readonly)return;
    byId('sh-opening-save').onclick=async function(){
      const button=this;
      const next={expected_version:Number(c.version),
        enabled:byId('sh-opening-enabled').checked,mode:mode.value,
        duration_seconds:Number(byId('sh-opening-duration').value),
        custom_user_id:byId('sh-opening-user').value.trim(),
        custom_title:byId('sh-opening-title').value.trim(),
        custom_subtitle:byId('sh-opening-subtitle').value.trim(),
        custom_image_url:byId('sh-opening-image').value.trim()};
      button.disabled=true;
      try{await api('PATCH','opening',next);note('Opening screen settings saved ✓');await P.opening();}
      catch(error){note(error.message||'Could not save settings');button.disabled=false;}
    };
  };

  P.events=async function(){
    const catalogs=await Promise.allSettled([api('GET','gifts'),api('GET','banners')]);
    const availableGifts=(catalogs[0].status==='fulfilled'?catalogs[0].value.gifts||[]:[])
      .filter(g=>Number(g.tab)<=1).slice(0,100);
    const availableBanners=catalogs[1].status==='fulfilled'?
      catalogs[1].value.banners||[]:[];
    const root=byId('pg');
    root.innerHTML='<div class="card"><h3>🎉 Verified Events & Rewards</h3>'+
      '<p class="n">Published, explicitly visible events appear in the member Event Center. '+
      'Each event opens its own verified leaderboard with Top 1–7 rewards; '+
      'the regular Rankings page stays separate. '+
      'Set UTC event dates and prize coins; select real winning user IDs only after the event ends. '+
      'Every winner is paid once through the server wallet and immutable ledger.</p>'+
      '<div id="sh-event-stats">Loading verified events…</div></div>'+
      (role==='super'?'<div class="card" style="border:1px solid #edc668;border-radius:19px;'+
      'box-shadow:0 8px 20px #553ba026"><h3 id="sh-event-form-title">✨ Create event</h3>'+
      '<div class="row">'+
      '<label>Title<input class="field" id="sh-ev-title" maxlength="100" placeholder="Weekend Gift Race"></label>'+
      '<label>Type<select class="field" id="sh-ev-kind">'+
      Object.entries(EVENT_KINDS).map(([key,label])=>'<option value="'+key+'">'+esc(label)+'</option>').join('')+
      '</select></label></div>'+
      '<div class="row"><label>👑 Event Design Template<select class="field" id="sh-ev-template">'+
      Object.entries(ROYAL_EVENT_PRESETS).map(([key,v])=>
        '<option value="'+key+'">'+esc(v.label)+'</option>').join('')+
      '</select></label>'+
      '<label>🏆 Event Ranking Rule<select class="field" id="sh-ev-scoring">'+
      Object.entries(EVENT_SCORE_MODES).map(([key,label])=>
        '<option value="'+key+'">'+esc(label)+'</option>').join('')+
      '</select></label></div>'+
      '<label>🌍 Event Audience<select class="field" id="sh-ev-country">'+
      '<option value="GLOBAL">Global · All countries</option>'+
      '<option value="BD">Bangladesh only</option><option value="IN">India only</option>'+
      '<option value="OM">Oman only</option><option value="AE">UAE only</option>'+
      '<option value="SA">Saudi Arabia only</option><option value="US">United States only</option>'+
      '<option value="GB">United Kingdom only</option><option value="DE">Germany only</option>'+
      '<option value="PK">Pakistan only</option><option value="NP">Nepal only</option>'+
      '</select></label>'+
      '<p class="n">Uses the member’s manually selected Sharika profile country. No GPS or IP detection.</p>'+
      '<div id="sh-ev-design-preview" role="img" aria-label="Selected royal event design preview" '+
      'style="padding:20px;text-align:center;border:2px solid #d9b369;border-radius:20px;'+
      'margin:10px 0;color:#ffe7b3;background:linear-gradient(145deg,#432460,#14092f)"></div>'+
      '<label>Description / rules<textarea class="field" id="sh-ev-desc" maxlength="1000" rows="3" '+
      'placeholder="Describe the ranking and how winners are chosen"></textarea></label>'+
      '<div class="row"><label>Starts (local time)<input class="field" id="sh-ev-start" type="datetime-local"></label>'+
      '<label>Ends (local time)<input class="field" id="sh-ev-end" type="datetime-local"></label>'+
      '<label>Status<select class="field" id="sh-ev-status">'+
      '<option value="draft">Draft (hidden)</option><option value="published">Ready for Event visibility (not live yet)</option>'+
      '<option value="cancelled">Cancelled</option></select></label></div>'+
      '<label>🖼️ Event home banner (upload artwork in Home banners first)'+
      '<select class="field" id="sh-ev-banner"><option value="0">Royal gradient / no uploaded image</option>'+
      availableBanners.map(b=>'<option value="'+Number(b.id)+'">#'+Number(b.id)+' · '+
        esc(b.title)+(b.image_url?' · 🖼️':' · no photo')+'</option>').join('')+
      '</select></label>'+
      '<div class="card" style="border:2px solid #e8b86f;background:linear-gradient(125deg,#36134e,#200c32);color:#ffe6b5">'+
      '<h4>🎬 Animated Event Video & Motion</h4>'+
      '<p style="color:#f5d9d0">Each Event has its own video. Upload a short silent loop, then save the Event. Video is muted inside voice rooms and the Royal Event screen.</p>'+
      '<label>Verified first-party MP4 / WebM URL<input class="field" type="url" id="sh-ev-video" maxlength="500" placeholder="Upload a video below, then save"></label>'+
      '<label>Animation Style<select class="field" id="sh-ev-motion">'+
      '<option value="cinematic">Cinematic — shimmer, particles & moving art</option>'+
      '<option value="subtle">Subtle — soft slow movement</option>'+
      '<option value="off">Static — motion disabled</option>'+
      '</select></label>'+
      mediaStudio('sh-ev-media')+'</div>'+
      '<div style="margin:13px 0;border:1px solid #d8b363;border-radius:16px;padding:12px">'+
      '<h4>🎁 Only these gifts earn event points</h4>'+
      '<p class="n">Select up to 12 regular/luxury gifts. Points count only from real settled gifts sent during the event. Other gifts earn zero event points.</p>'+
      '<div id="sh-ev-gift-options" style="max-height:245px;overflow-y:auto;display:grid;'+
      'grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:7px">'+
      (availableGifts.length?availableGifts.map(g=>'<label style="display:flex;'+
        'align-items:center;gap:6px;border:1px solid #c1a57a;border-radius:10px;padding:8px">'+
        '<input type="checkbox" data-sh-ev-gift="'+Number(g.id)+'">'+esc(g.emoji||'🎁')+' '+
        esc(g.name)+(g.active?'':' (inactive)')+' <input class="field" type="number" data-sh-ev-points="'+Number(g.id)+'" '+
        'min="1" max="1000000" value="1" aria-label="Event points for '+esc(g.name)+'" '+
        'style="width:70px;min-width:70px;padding:5px"></label>').join(''):
        '<p class="n">No active regular/luxury gifts available. Add gifts in Gift Catalog first.</p>')+
      '</div></div>'+
      '<div class="row"><label>🥇 Rank 1 coins<input class="field" type="number" id="sh-ev-p1" min="0" max="1000000" value="10000"></label>'+
      '<label>🥈 Rank 2 coins<input class="field" type="number" id="sh-ev-p2" min="0" max="1000000" value="5000"></label>'+
      '<label>🥉 Rank 3 coins<input class="field" type="number" id="sh-ev-p3" min="0" max="1000000" value="2500"></label></div>'+
      '<h4>🏅 Top 1–7 reward descriptions (visible in Event Details)</h4>'+
      '<p class="n">These labels explain prizes in the event page. They never grant frames, medals or coins automatically. Coin awards for ranks 1–3 are manually verified above.</p>'+
      '<div class="row" style="flex-wrap:wrap">'+Array.from({length:7},(_,i)=>
        '<label>#'+(i+1)+'<input class="field" id="sh-ev-label-'+(i+1)+'" '+
        'maxlength="80" placeholder="e.g. Royal medal + frame" style="min-width:130px"></label>').join('')+'</div>'+
      '<label style="display:block;margin:12px 0;color:#644613;font-weight:700">'+
       '<input type="checkbox" id="sh-ev-auto-publish" checked> Publish to Event Center when saving status Published</label>'+
       '<button class="btn s" type="button" id="sh-event-save">Create event</button>'+
      ' <button class="btn" type="button" id="sh-event-clear">Clear form</button>'+
      '<p class="n" id="sh-event-note">Use 0 to disable coins. With Publish selected, Save also enables Event Center visibility. Frames and medals in reward labels require separate Admin grants.</p>'+
      '</div>':'')+
      '<div id="sh-event-list">Loading…</div>';
    if(role==='super')wireMediaStudio('sh-ev-media',[['sh-ev-video','This Event · video (save event afterwards)']]);
    let data;
    try{data=await api('GET','events');}
    catch(error){
      byId('sh-event-list').textContent='Events unavailable: '+error.message;
      byId('sh-event-stats').textContent='Could not read event records.';
      return;
    }
    const all=data.events||[];
    // This is the owner's SAME Super Admin console: event creation and
    // final member publication are intentionally separate audited actions.
    let centerState={items:[]};
    if(role==='super')try{centerState=await api('GET','private-center/state');}
      catch(error){console.warn('event_publication_unavailable',error.message);}
    const publishedItems=new Map((centerState.items||[]).map(i=>[i.kind+':'+i.id,!!i.published]));
    const eventsModuleOn=publishedItems.get('module:events')===true;
    byId('sh-event-stats').innerHTML='<b>'+fmt(all.length)+'</b> real events · '+
      '<b>'+fmt(all.filter(e=>e.status==='live').length)+'</b> live · '+
      '<b>'+fmt(all.reduce((sum,e)=>sum+(e.awards||[]).length,0))+'</b> paid prizes';
    const list=byId('sh-event-list');
    if(role==='super'){
      const moduleBar=document.createElement('div');moduleBar.className='card';
      moduleBar.style.cssText='border:1px solid #d5ad63;background:#241741;color:#ffe8af';
      const heading=document.createElement('h3');heading.textContent='Event Center · Master Visibility';
      const label=document.createElement('p');
      label.textContent=eventsModuleOn?
        'Event Center is enabled. Each event still needs its own Publish switch.':
        'Event Center is hidden. No event can appear in Sharika until you enable this section.';
      const button=document.createElement('button');button.className='btn s';button.type='button';
      button.textContent=eventsModuleOn?'Hide Entire Event Center':'Enable Event Center';
      button.onclick=async()=>{
        if(!confirm((eventsModuleOn?'Hide all Event pages':'Enable Event Center')+
          ' for every signed-in Sharika member?'))return;
        button.disabled=true;
        try{
          await api('PATCH','private-center/visibility',{
            kind:'module',id:'events',published:!eventsModuleOn});
          note('Event Center visibility saved ✓');await P.events();
        }catch(error){note(error.message);button.disabled=false;}
      };
      moduleBar.append(heading,label,button);
      list.before(moduleBar);
    }
    if(!all.length)list.innerHTML=card('No events yet',
      'Create an event above. No demo competitions or prize payments are enabled.');
    else list.innerHTML=all.map(e=>{
      const awarded=e.awards||[];
      const labels=['🥇','🥈','🥉'];
      const schedule=esc(new Date(e.starts_at).toLocaleString())+' — '+
        esc(new Date(e.ends_at).toLocaleString());
      const prizes=labels.map((medal,i)=>{
        const receipt=awarded.find(a=>a.rank===i+1);
        const coins=Number(e.prizes?.[i]||0);
        if(!coins)return '<span class="n">'+medal+' No coin prize configured</span>';
        return '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:8px 0">'+
          '<b>'+medal+' '+fmt(coins)+' 🪙</b> '+
          (receipt?'<span class="n">✓ Paid to '+esc(receipt.public_id)+
             ' ('+esc(receipt.name)+')</span>':
           role==='super'&&e.status==='ended'&&e.scoring_mode!=='cp_gifts'?
             '<input class="field" style="max-width:145px" inputmode="numeric" maxlength="8" '+
             'placeholder="8-digit user ID" id="sh-ev-recipient-'+e.id+'-'+(i+1)+'">'+
             '<button type="button" class="btn s" data-sh-event-award="'+e.id+'" '+
             'data-sh-event-rank="'+(i+1)+'">Pay verified winner</button>':
             '<span class="n">Pending · ends first</span>')+'</div>';
      }).join('');
      const rewardTiers=Array.from({length:7},(_,i)=>{
        const coins=i<3?Number(e.prizes?.[i]||0):0;
        const label=String(e.reward_labels?.[i]||'').trim();
        const safeLabel=/^(preview only|showcase only)/i.test(label)?'':label;
        const rewards=[coins>0?fmt(coins)+' coins':'',safeLabel].filter(Boolean);
        return '<div style="border:1px solid #c5a66977;border-radius:10px;padding:8px;min-width:0">'+
          '<b>TOP '+(i+1)+'</b><div style="font-size:12px">'+
          esc(rewards.length?rewards.join(' + '):'Reward not configured')+'</div></div>';
      }).join('');
      return '<div class="card" style="border:1px solid #9d7be4;border-radius:22px;'+
        'background:linear-gradient(140deg,#fff,#f6f0ff);box-shadow:0 7px 0 #d2c2ef">'+
        '<h3>🏆 '+esc(e.title)+' <small>#'+e.id+'</small></h3>'+
        '<p class="n">'+esc(EVENT_KINDS[e.kind]||e.kind)+' · <b>'+esc(e.status.toUpperCase())+'</b></p>'+
        '<p class="n">'+schedule+'</p><p>'+esc(e.description||'No rules entered')+'</p>'+
        '<p class="n">Design: '+esc(ROYAL_EVENT_PRESETS[e.template_id]?.label||'Royal Gold')+
          ' · Ranking: '+esc(EVENT_SCORE_MODES[e.scoring_mode]||EVENT_SCORE_MODES.gift_points)+
          ' · Audience: '+esc(e.country_code==='GLOBAL'?'Global':e.country_code||'Global')+'</p>'+
        '<p class="n">Animation: '+esc(e.animation_style||'cinematic')+
          (e.video_url?' · MP4/WebM media configured':' · original animated Royal artwork')+'</p>'+
        '<p class="n">Home banner: '+(e.banner_id?'#'+Number(e.banner_id):'Royal gradient')+
          ' · Scoring gifts: '+(e.gift_rules||[]).map(g=>
            '#'+Number(g.gift_id)+' × '+Number(g.points)).join(', ')+(e.gift_rules?.length?'':'none')+'</p>'+
        '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(128px,1fr));gap:8px;margin:12px 0">'+
          rewardTiers+'</div><div>'+prizes+'</div>'+
        '<p class="n">App visibility: <b>'+(
          publishedItems.get('event:event:'+e.id)?'PUBLISHED':'HIDDEN')+
          '</b> · Global Event Center: '+(eventsModuleOn?'ON':'OFF')+'</p>'+
        (role==='super'&&e.published&&!e.locked?
          '<button type="button" class="btn s" data-sh-event-publication="'+e.id+'">'+
          (publishedItems.get('event:event:'+e.id)?'Hide this Event':'Publish this Event')+
          '</button>':role==='super'&&e.published?
          '<span class="n">Paid Event · visibility locked to protect receipts</span>':'')+
        (role==='super'&&!e.locked?
          '<button class="btn" type="button" data-sh-event-edit="'+e.id+'">Edit event / prizes</button>':
          e.locked?'<p class="n">🔒 Paid event cannot be edited.</p>':'')+
        '</div>';
    }).join('');
    let editing=null;
    const now=new Date(),tomorrow=new Date(now.getTime()+86400000);
    function previewEventDesign(){
      const id=byId('sh-ev-template')?.value||'royal_gold';
      const theme=ROYAL_EVENT_PRESETS[id]||ROYAL_EVENT_PRESETS.royal_gold;
      const target=byId('sh-ev-design-preview');
      if(!target)return;
      if(!document.getElementById('sh-admin-event-motion-css')){
        const stylesheet=document.createElement('style');
        stylesheet.id='sh-admin-event-motion-css';
        stylesheet.textContent='@keyframes shAdminEventBreath {'+
          '0%,100%{box-shadow:0 0 14px #eeaf6970, inset 0 0 9px #fff2c31c;transform:scale(1)}'+
          '50%{box-shadow:0 0 32px #eeaf69a8, inset 0 0 21px #fff2c344;transform:scale(1.005)}}'+
          '@media(prefers-reduced-motion:reduce){#sh-ev-design-preview{animation:none!important}}';
        document.head.appendChild(stylesheet);
      }
      target.style.background='radial-gradient(circle at 50% 0, '+theme.color+'77, transparent 65%),'+
        'linear-gradient(145deg,'+theme.base+',#150b2a)';
      target.style.borderColor=theme.color;
      target.replaceChildren();
      target.style.animation=byId('sh-ev-motion')?.value==='off'?'none':'shAdminEventBreath 5s ease-in-out infinite';
      const uploadedVideo=String(byId('sh-ev-video')?.value||'').trim();
      if(/^https:\/\/sharika-api-staging\.soverixnet\.workers\.dev\/api\/v1\/media\/[a-f0-9-]{36}\.(mp4|webm)$/.test(uploadedVideo)){
        const clip=document.createElement('video');
        clip.src=uploadedVideo;clip.muted=true;clip.loop=true;clip.autoplay=true;
        clip.playsInline=true;clip.preload='metadata';clip.controls=true;
        clip.style.cssText='display:block;width:100%;max-height:170px;object-fit:cover;border-radius:14px;margin-bottom:12px';
        clip.onerror=()=>clip.remove();target.append(clip);
      }
      const selectedBanner=Number(byId('sh-ev-banner')?.value||0);
      const image=availableBanners.find(b=>Number(b.id)===selectedBanner);
      if(image?.image_url){
        try{
          const raw=new URL(String(image.image_url),location.href);
          // Preview only the official authenticated Banner API. No third-party
          // URLs, arbitrary HTML, or external tracking pixels in Admin Panel.
          if(raw.origin===location.origin&&
             /^\/api\/v1\/banners\/[0-9]+\/image$/.test(raw.pathname)){
            const photo=document.createElement('img');
            photo.src=raw.href;
            photo.alt='Selected event banner preview';
            photo.loading='lazy';photo.decoding='async';
            photo.style.cssText='display:block;max-width:100%;max-height:145px;'+
              'width:auto;object-fit:contain;border-radius:12px;margin:0 auto 12px';
            photo.onerror=()=>photo.remove();
            target.append(photo);
          }
        }catch(_){}
      }
      const sign=document.createElement('div');sign.textContent=theme.symbol;
      sign.style.cssText='font-size:43px;color:'+theme.color+';text-shadow:0 0 22px '+theme.color;
      const title=document.createElement('strong');
      title.textContent=byId('sh-ev-title')?.value.trim()||'YOUR EVENT TITLE';
      title.style.cssText='display:block;font-family:Georgia,serif;font-size:23px;color:'+theme.color;
      const note=document.createElement('p');note.textContent='Template preview · '+theme.label+
        ' · '+(EVENT_SCORE_MODES[byId('sh-ev-scoring')?.value]||EVENT_SCORE_MODES.gift_points);
      note.style.cssText='font-size:11px;color:#f9edda';
      const country=byId('sh-ev-country')?.value||'GLOBAL';
      const audience=document.createElement('p');
      audience.textContent=country==='GLOBAL'?'Worldwide audience':'Audience restricted to '+country;
      audience.style.cssText='font-size:12px;color:#f9edda';
      const dates=document.createElement('p');
      const start=byId('sh-ev-start')?.value,end=byId('sh-ev-end')?.value;
      dates.textContent='Schedule · '+(start||'Choose start time')+' — '+(end||'Choose end time');
      dates.style.cssText='font-size:12px;color:#f9edda';
      const amounts=[1,2,3].map(i=>byId('sh-ev-p'+i)?.value||'0');
      const prizes=document.createElement('p');
      prizes.textContent='Top 3 virtual coin prizes · '+amounts.join(' / ');
      prizes.style.cssText='font-size:14px;color:'+theme.color+';font-weight:700';
      const protectedNotice=document.createElement('small');
      protectedNotice.textContent='ADMIN PREVIEW ONLY · No event published · No ranking winners generated';
      protectedNotice.style.cssText='display:block;color:#e9d5aa';
      target.append(sign,title,note,audience,dates,prizes,protectedNotice);
    }
    function clear(){
      editing=null;
      byId('sh-event-form-title')?.replaceChildren(document.createTextNode('✨ Create event'));
      byId('sh-ev-title').value='';
      byId('sh-ev-kind').value='gift_race';
      byId('sh-ev-desc').value='';
      byId('sh-ev-start').value=eventLocal(now.toISOString());
      byId('sh-ev-end').value=eventLocal(tomorrow.toISOString());
      byId('sh-ev-status').value='draft';
      byId('sh-ev-auto-publish').checked=true;
      byId('sh-ev-banner').value='0';
      byId('sh-ev-video').value='';
      byId('sh-ev-motion').value='cinematic';
      byId('sh-ev-template').value='royal_gold';
      byId('sh-ev-scoring').value='gift_points';
      byId('sh-ev-country').value='GLOBAL';
      previewEventDesign();
      root.querySelectorAll('[data-sh-ev-gift]').forEach(input=>input.checked=false);
      root.querySelectorAll('[data-sh-ev-points]').forEach(input=>input.value='1');
      for(let i=1;i<=7;i++)byId('sh-ev-label-'+i).value='';
      ['10000','5000','2500'].forEach((v,i)=>byId('sh-ev-p'+(i+1)).value=v);
      byId('sh-event-save').textContent='Create event';
    }
    if(role==='super'){
      clear();
      byId('sh-event-clear').onclick=clear;
      for(const id of ['sh-ev-title','sh-ev-template','sh-ev-scoring',
        'sh-ev-country','sh-ev-banner','sh-ev-video','sh-ev-motion','sh-ev-start','sh-ev-end',
        'sh-ev-p1','sh-ev-p2','sh-ev-p3'])
        byId(id).addEventListener('input',previewEventDesign);
      list.querySelectorAll('[data-sh-event-edit]').forEach(button=>button.onclick=()=>{
        const e=all.find(row=>row.id===Number(button.dataset.shEventEdit));
        if(!e||e.locked)return;
        editing=e.id;
        byId('sh-event-form-title').textContent='✏️ Edit '+e.title;
        byId('sh-ev-title').value=e.title;
        byId('sh-ev-kind').value=e.kind;
        byId('sh-ev-desc').value=e.description||'';
        byId('sh-ev-start').value=eventLocal(e.starts_at);
        byId('sh-ev-end').value=eventLocal(e.ends_at);
        byId('sh-ev-status').value=e.published?'published':e.status;
        byId('sh-ev-auto-publish').checked=publishedItems.get('event:event:'+e.id)===true;
        byId('sh-ev-banner').value=String(e.banner_id||0);
        byId('sh-ev-video').value=e.video_url||'';
        byId('sh-ev-motion').value=e.animation_style||'cinematic';
        byId('sh-ev-template').value=e.template_id||'royal_gold';
        byId('sh-ev-scoring').value=e.scoring_mode||'gift_points';
        byId('sh-ev-country').value=e.country_code||'GLOBAL';
        previewEventDesign();
        root.querySelectorAll('[data-sh-ev-gift]').forEach(input=>{
          const found=(e.gift_rules||[]).find(rule=>Number(rule.gift_id)===Number(input.dataset.shEvGift));
          input.checked=!!found;
          const points=root.querySelector('[data-sh-ev-points="'+input.dataset.shEvGift+'"]');
          if(points)points.value=found?Number(found.points):1;
        });
        for(let i=1;i<=7;i++)byId('sh-ev-label-'+i).value=e.reward_labels?.[i-1]||'';
        (e.prizes||[]).forEach((n,i)=>byId('sh-ev-p'+(i+1)).value=n);
        previewEventDesign();
        byId('sh-event-save').textContent='Save event changes';
        byId('sh-event-form-title').scrollIntoView({behavior:'smooth',block:'start'});
      });
      byId('sh-event-save').onclick=async event=>{
        const hint=byId('sh-event-note');
        const p=[1,2,3].map(i=>{
          const raw=byId('sh-ev-p'+i).value.trim();
          return /^\d+$/.test(raw)?Number(raw):NaN;
        });
        const start=Date.parse(byId('sh-ev-start').value);
        const end=Date.parse(byId('sh-ev-end').value);
        const gift_rules=Array.from(root.querySelectorAll('[data-sh-ev-gift]:checked')).map(input=>{
          const id=Number(input.dataset.shEvGift);
          const value=root.querySelector('[data-sh-ev-points="'+id+'"]')?.value||'';
          return {gift_id:id,points:/^\d+$/.test(value)?Number(value):NaN};
        });
        if(gift_rules.length>12||gift_rules.some(g=>!Number.isSafeInteger(g.points)||
          g.points<1||g.points>1000000)){
          hint.textContent='Select at most 12 gifts with integer points from 1 to 1,000,000.';return;
        }
        if(byId('sh-ev-kind').value==='gift_race'&&byId('sh-ev-status').value==='published'&&
          !gift_rules.length){hint.textContent='Pick at least one gift before publishing a Gift Race.';return;}
        const reward_labels=Array.from({length:7},(_,i)=>byId('sh-ev-label-'+(i+1)).value.trim());
        if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start||
          end-start>366*86400000||p.some(n=>!Number.isSafeInteger(n)||n<0||n>1000000)||
          !(p.some(n=>n>0)||reward_labels.some(Boolean))){
          hint.textContent='Use valid dates and configure either coin prizes or reward descriptions.';return;
        }
        const video_url=byId('sh-ev-video').value.trim();
        if(video_url&&!/^https:\/\/sharika-api-staging\.soverixnet\.workers\.dev\/api\/v1\/media\/[a-f0-9-]{36}\.(mp4|webm)$/.test(video_url))
          throw Error('Use only a video uploaded through the secure Sharika Media Studio');
        const animation_style=byId('sh-ev-motion').value;
        if(!['cinematic','subtle','off'].includes(animation_style))throw Error('Invalid animation');
        const payload={title:byId('sh-ev-title').value.trim(),kind:byId('sh-ev-kind').value,
          description:byId('sh-ev-desc').value.trim(),starts_at:new Date(start).toISOString(),
          ends_at:new Date(end).toISOString(),status:byId('sh-ev-status').value,prizes:p,
          banner_id:Number(byId('sh-ev-banner').value)||0,gift_rules,reward_labels,
          template_id:byId('sh-ev-template').value,scoring_mode:byId('sh-ev-scoring').value,
          country_code:byId('sh-ev-country').value,video_url,animation_style};
        if(payload.title.length<3){hint.textContent='Enter an event name of at least 3 characters.';return;}
        if(!window.confirm((editing?'Update event #'+editing:'Create this event')+
          ' with '+p.map(fmt).join(' / ')+' prize coins?'))return;
        const button=event.currentTarget;button.disabled=true;
        try{
          const saved=await api(editing?'PATCH':'POST',editing?'events/'+editing:'events',payload);
          const eventId=editing||Number(saved?.id);
          if(!Number.isSafeInteger(eventId)||eventId<1)
            throw new Error('Event saved; server did not provide an Event ID. Refresh Events before retrying.');
          const visible=payload.status==='published'&&byId('sh-ev-auto-publish').checked;
          if(visible)await api('PATCH','private-center/visibility',{kind:'module',id:'events',published:true});
          await api('PATCH','private-center/visibility',{kind:'event',id:'event:'+eventId,published:visible});
          note(visible?'Event saved and published to Event Center ✓':'Event saved with member visibility off ✓');
          await P.events();
        }catch(error){hint.textContent='Event save failed: '+error.message;}
        finally{button.disabled=false;}
      };
      list.querySelectorAll('[data-sh-event-publication]').forEach(button=>button.onclick=async()=>{
        const id=Number(button.dataset.shEventPublication);
        const entity=all.find(e=>e.id===id);
        if(!entity||!entity.published)return;
        const current=publishedItems.get('event:event:'+id)===true;
        const wanted=!current;
        if(!window.confirm((wanted?'Publish':'Hide')+' '+entity.title+' for Sharika users?'))return;
        button.disabled=true;
        try{
          await api('PATCH','private-center/visibility',{
            id:'event:'+id,kind:'event',published:wanted});
          note(entity.title+(wanted?' published':' hidden')+' ✓');
          await P.events();
        }catch(error){note(error.message);button.disabled=false;}
      });
      list.querySelectorAll('[data-sh-event-award]').forEach(button=>button.onclick=async event=>{
        const id=Number(button.dataset.shEventAward),rank=Number(button.dataset.shEventRank);
        const input=byId('sh-ev-recipient-'+id+'-'+rank);
        const public_id=input?.value.trim()||'';
        if(!/^\d{8}$/.test(public_id)){note('Enter the exact 8-digit winning user ID');return;}
        const prize=Number(all.find(e=>e.id===id)?.prizes?.[rank-1]||0);
        if(!window.confirm('Pay '+fmt(prize)+' real wallet coins to user '+public_id+
          ' for event #'+id+' rank '+rank+'? This cannot be undone.'))return;
        // Preserve request ID across a network retry so one tap cannot double credit.
        button.dataset.requestId=button.dataset.requestId||
          'event-award:'+id+':'+rank+':'+crypto.randomUUID();
        button.disabled=true;
        try{
          const result=await api('POST','events/'+id+'/award',{
            rank,public_id,request_id:button.dataset.requestId});
          note(result.duplicate?'Already credited ✓':fmt(result.coins)+' coins paid ✓');
          await P.events();
        }catch(error){note('Prize not paid: '+error.message);button.disabled=false;}
      });
    }
  };

  const verifiedDashboard=P.dash;
  P.dash=async function(){
    if(role!=='staff')return verifiedDashboard();
    const granted=(identity?.permissions||[]).map(p=>STAFF_SCOPES[p]).filter(Boolean);
    byId('pg').innerHTML='<div class="card"><h3>Restricted staff dashboard</h3>'+
      '<p class="n">Verified Firebase staff login. Only your assigned modules are available. Financial actions are audited.</p>'+
      '<p>'+esc(granted.join(' · ')||'No permissions assigned')+'</p></div>';
  };

  // Recover operational menu pages from the old visual-only template.
  // Pages that cannot safely mutate the backend remain explicitly read-only.
  const openVerifiedPage=page=>{window.V=page;window.shell();};
  function verifiedHub(title,body,links){
    const root=byId('pg');
    root.innerHTML=card(title,body);
    const actions=document.createElement('div');
    actions.className='card';
    for(const [label,page] of links){
      const b=document.createElement('button');
      b.type='button';b.className='btn s';b.textContent=label;
      b.style.margin='4px';
      b.onclick=()=>openVerifiedPage(page);
      actions.appendChild(b);
    }
    root.appendChild(actions);
  }
  P.legal=function(){
    verifiedHub('Legal & Help',
      'Review account deletion requests in Support Inbox. Public links open the published Sharika policies.',
      [['Open Support Inbox','support']]);
    const actions=byId('pg').lastElementChild;
    const policyOrigin='https://sharika-play-policy.soverixnet.workers.dev';
    for(const [label,path] of [['Privacy Policy','/privacy-policy'],['Account deletion request page','/account-deletion']]){
      const link=document.createElement('a');
      link.className='btn o';
      link.textContent=label;
      link.href=policyOrigin+path;
      link.target='_blank';
      link.rel='noopener noreferrer';
      actions.appendChild(link);
    }
  };
  P.config=function(){
    verifiedHub('App Config','Open the staging settings you want to manage.',[
      ['Country and location','countryManager'],
      ['Home banners','banners'],
      ['Room banners','roomBanners'],
      ['Room themes','themes'],
      ['Notifications','push'],
      ['Feature status','flags'],
    ].filter(([,page])=>window.NAV.some(item=>item[0]===page)));
  };
  P.levels=P.premium;
  P.promo=function(){
    verifiedHub('Invite codes & promotions',
      'Real invite links and referral rewards are managed under Check-in, Tasks & Invites. Generic coupon redemption is not yet connected; no simulated promo codes are issued.',
      [['Open verified Invite settings','daily'],['Create event campaign','events']]);
  };
  // Room banners are independent of the home carousel and room wallpaper.
  // Only a verified Super Admin can publish an image; no demo banners.
  P.roomBanners=async function(){
    const root=byId('pg');
    root.innerHTML=card('In-room banners','Loading server-published game and event artwork…');
    const validImage=(value,id)=>typeof value==='string'&&
      /^https:\/\/sharika-api-staging\.soverixnet\.workers\.dev\/api\/v1\/room-banners\/[1-9][0-9]{0,8}\/image\?v=[1-9][0-9]*$/.test(value)&&
      value.includes('/room-banners/'+id+'/image?');
    async function compressPhoto(file){
      if(!file||!file.type.startsWith('image/')||file.size>12*1024*1024)
        throw Error('Choose a JPEG/PNG/WebP under 12 MB');
      const object=URL.createObjectURL(file),img=new Image();
      try{
        await new Promise((resolve,reject)=>{
          img.onload=resolve;img.onerror=()=>reject(Error('Cannot open picture'));img.src=object;
        });
        if(!img.naturalWidth||!img.naturalHeight)throw Error('Empty image');
        const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
        if(!ctx)throw Error('Canvas unavailable');
        for(const target of [1200,960,800,640,480]){
          const scale=Math.min(1,target/Math.max(img.naturalWidth,img.naturalHeight));
          canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));
          canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
          ctx.fillStyle='#10211b';ctx.fillRect(0,0,canvas.width,canvas.height);
          ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
          ctx.drawImage(img,0,0,canvas.width,canvas.height);
          for(const quality of [.91,.82,.70,.58]){
            const result=canvas.toDataURL('image/jpeg',quality);
            if(result.startsWith('data:image/jpeg;base64,')&&result.length<480023)
              return result;
          }
        }
        throw Error('Picture cannot fit the 360 KB limit');
      }finally{URL.revokeObjectURL(object);}
    }
    try{
      const [result,eventsData]=await Promise.all([api('GET','room-banners'),api('GET','events')]);
      const items=Array.isArray(result.banners)?result.banners:[];
      const availableEvents=(eventsData.events||[]).filter(e=>e.published&&e.status!=='ended');
      const eventOptions=selected=>'<option value="0">Decorative banner (no event link)</option>'+
        availableEvents.map(e=>'<option value="'+Number(e.id)+'" '+
          (Number(e.id)===Number(selected)?'selected':'')+'>'+
          esc(e.title)+' (#'+Number(e.id)+')</option>').join('');
      const writable=role==='super';
      root.innerHTML='<div class="card"><h3>Room Game & Event Banners</h3>'+
        '<p class="n">Each linked Event appears as its OWN clickable Royal banner above room chat, and opens only that Event ranking and rewards. '+
        'Choose GLOBAL (all countries) or an ISO two-letter country. '+
        'Linked Events have a unique built-in design even without a photo; upload an optional JPEG to replace its artwork. '+ 
        'You can hide the Event from the Events tab, or turn off this room banner here.</p>'+
        (writable?'<div class="row"><label>Banner title<input id="rb-new-title" maxlength="70" placeholder="Weekly Games"></label>'+
          '<label>Placement<select id="rb-new-position"><option value="game">Game icon/right side</option>'+
          '<option value="event">Room event/chat</option></select></label>'+
          '<label>Linked Event<select id="rb-new-event">'+eventOptions(0)+'</select></label></div>'+
          '<div class="row"><label>Country (blank = global)<input id="rb-new-country" maxlength="2" placeholder="BD" style="text-transform:uppercase"></label>'+
          '<label>Image from gallery<input id="rb-new-image" type="file" accept="image/jpeg,image/png,image/webp"></label>'+
          '<button class="btn" type="button" id="rb-create">Upload & publish</button></div>':'')+
        '<p id="rb-status" class="n" role="status"></p></div>'+
        '<div id="rb-existing"></div>';
      const note=byId('rb-status'),list=byId('rb-existing');
      function showError(error){note.textContent='Not saved: '+String(error?.message||error);}
      const create=byId('rb-create');
      if(create)create.onclick=async()=>{
        create.disabled=true;note.textContent='Preparing room banner…';
        try{
          const title=byId('rb-new-title').value.trim();
          const placement=byId('rb-new-position').value;
          const country_code=byId('rb-new-country').value.trim().toUpperCase();
          const photo=byId('rb-new-image').files?.[0];
          const event_id=placement==='event'?Number(byId('rb-new-event').value)||null:null;
          if(!title||title.length>70||!/^(|[A-Z]{2})$/.test(country_code)||
             (!photo&&!event_id))
            throw Error('Enter a title, country, and either a linked Event or artwork');
          const image_data=photo?await compressPhoto(photo):null;
          const created=await api('POST','room-banners',{title,placement,country_code,event_id});
          if(!Number.isSafeInteger(Number(created.id))||Number(created.id)<=0)
            throw Error('Created banner ID not confirmed; refresh before retrying');
          if(image_data)await api('PUT','room-banners/'+created.id+'/image',{image_data});
          await api('PATCH','room-banners/'+created.id,{active:true});
          await P.roomBanners();
        }catch(error){showError(error);}finally{if(create.isConnected)create.disabled=false;}
      };
      for(const item of items){
        const cardNode=document.createElement('div');
        cardNode.className='card';cardNode.style.margin='10px 0';
        const image=validImage(item.image_url,item.id)?item.image_url:null;
        const header=document.createElement('h3');header.textContent='#'+item.id+' · '+item.title;
        cardNode.append(header);
        if(image){
          const img=document.createElement('img');img.src=image;img.alt=item.title;
          img.style.cssText='width:100%;max-height:220px;object-fit:contain;border-radius:14px;background:#13241b';
          cardNode.append(img);
        }
        const info=document.createElement('p');info.className='n';
        info.textContent=(item.placement==='game'?'Game side banner':'Room event banner')+
          ' · '+(item.country_code||'GLOBAL')+
          (item.event_id?' · Linked Event #'+item.event_id:' · Decorative only')+
          ' · '+(item.active?'Published':'Hidden');
        cardNode.append(info);
        if(writable){
          const controls=document.createElement('div');controls.className='row';
          const title=document.createElement('input');title.value=item.title;title.maxLength=70;
          title.setAttribute('aria-label','Banner title');
          const country=document.createElement('input');
          country.value=item.country_code||'';country.maxLength=2;country.placeholder='Global';
          country.setAttribute('aria-label','Country code');
          const placement=document.createElement('select');
          for(const [value,name] of [['game','Game side'],['event','Event/chat']]){
            const option=document.createElement('option');option.value=value;option.textContent=name;
            option.selected=item.placement===value;placement.append(option);
          }
          const eventSelect=document.createElement('select');
          eventSelect.setAttribute('aria-label','Linked Event');
          eventSelect.innerHTML=eventOptions(item.event_id);
          const save=document.createElement('button');save.className='btn s';save.textContent='Save';
          const toggle=document.createElement('button');toggle.className='btn s';
          toggle.textContent=item.active?'Unpublish':'Publish';
          toggle.disabled=(!image&&!item.event_id)&&!item.active;
          const upload=document.createElement('input');upload.type='file';
          upload.accept='image/jpeg,image/png,image/webp';
          upload.setAttribute('aria-label','Replace room banner image');
          controls.append(title,country,placement,eventSelect,save,toggle,upload);
          save.onclick=async()=>{
            save.disabled=true;
            try{
              const code=country.value.trim().toUpperCase();
              if(!/^(|[A-Z]{2})$/.test(code))throw Error('Country must be blank or two-letter ISO code');
              await api('PATCH','room-banners/'+item.id,{
                title:title.value.trim(),country_code:code,placement:placement.value,
                event_id:placement.value==='event'?Number(eventSelect.value)||null:null
              });
              await P.roomBanners();
            }catch(error){showError(error);}finally{if(save.isConnected)save.disabled=false;}
          };
          toggle.onclick=async()=>{
            toggle.disabled=true;
            try{await api('PATCH','room-banners/'+item.id,{active:!item.active});await P.roomBanners();}
            catch(error){showError(error);}finally{if(toggle.isConnected)toggle.disabled=false;}
          };
          upload.onchange=async()=>{
            if(!upload.files?.[0])return;
            upload.disabled=true;note.textContent='Uploading room banner…';
            try{
              await api('PUT','room-banners/'+item.id+'/image',{
                image_data:await compressPhoto(upload.files[0])
              });
              await P.roomBanners();
            }catch(error){showError(error);}finally{if(upload.isConnected)upload.disabled=false;}
          };
          cardNode.append(controls);
        }
        list.append(cardNode);
      }
      if(!items.length)list.textContent='No room banners published yet.';
    }catch(error){
      root.innerHTML=card('Room banners unavailable',
        String(error?.message||error)+'. Apply isolated staging migration 0093 before enabling.');
    }
  };
  P.themes=async function(){
    const root=byId('pg');root.innerHTML=card('Room Theme Gallery','Loading official themes…');
    async function themeJpeg(file){
      if(!file||!file.type.startsWith('image/')||file.size>15*1024*1024)
        throw Error('Select an image under 15 MB');
      const url=URL.createObjectURL(file),image=new Image();
      try{
        await new Promise((resolve,reject)=>{
          image.onload=resolve;
          image.onerror=()=>reject(Error('Cannot read this image'));
          image.src=url;
        });
        const w=image.naturalWidth,h=image.naturalHeight;
        if(Math.min(w,h)<720)throw Error('Select an HD theme (at least 720 px wide and tall)');
        const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
        if(!ctx)throw Error('Image editor is unavailable');
        for(const longest of [1600,1440,1280,1080,900]){
          const scale=Math.min(1,longest/Math.max(w,h));
          canvas.width=Math.round(w*scale);canvas.height=Math.round(h*scale);
          ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
          ctx.drawImage(image,0,0,canvas.width,canvas.height);
          for(const q of [.86,.76,.66,.54]){
            const result=canvas.toDataURL('image/jpeg',q);
            if(result.startsWith('data:image/jpeg;base64,')&&result.length<480000)
              return result;
          }
        }
        throw Error('This theme is too detailed; choose a smaller photo');
      }finally{URL.revokeObjectURL(url);}
    }
    try{
      const [catalog,usage]=await Promise.all([
        api('GET','room-themes'),api('GET','theme-usage')
      ]);
      const items=catalog.themes||[];
      const edit=role==='super';
      const validImage=url=>typeof url==='string'&&
        /^https:\/\/sharika-api-staging\.soverixnet\.workers\.dev\/api\/v1\/room-themes\/[1-9][0-9]{0,8}\/image\?v=[1-9][0-9]*$/.test(url);
      root.innerHTML='<div class="card"><h3>🎨 Official Room Theme Gallery</h3>'+
        '<p class="n">Uploaded themes are shown in the dedicated Room Theme Gallery. Only the room owner can apply them. Room-card photos and member profile photos do not change.</p>'+
        (edit?'<div class="row"><label>Theme name<input id="sh-new-theme-name" maxlength="60" placeholder="Royal Palace"></label>'+
          '<label>Order<input id="sh-new-theme-order" type="number" min="0" max="10000" value="0"></label></div>'+
          '<div class="row"><label>HD wallpaper<input id="sh-new-theme-file" type="file" accept="image/*"></label>'+
          '<button class="btn" id="sh-new-theme-create" type="button">Add official theme</button></div>':'')+
        '<div id="sh-theme-feedback" role="status" class="n"></div>'+
        '<div id="sh-theme-list" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:12px"></div></div>'+
        '<div class="card"><h3>Actual room theme usage</h3>'+
        window.T(['Theme','Rooms using'],(usage.themes||[]).map(t=>[
          esc(t.theme),fmt(t.rooms)
        ]))+'<button class="btn s" id="theme-rooms" type="button">Open rooms</button></div>';
      byId('theme-rooms').onclick=()=>openVerifiedPage('rooms');
      const note=byId('sh-theme-feedback');
      const list=byId('sh-theme-list');
      async function applyAction(action){
        note.textContent='Saving changes…';
        try{await action();await P.themes();}
        catch(error){note.textContent='Not saved: '+error.message;}
      }
      for(const item of items){
        const wrap=document.createElement('div');wrap.className='card';
        wrap.style.cssText='margin:0;padding:10px;border-radius:12px';
        const preview=document.createElement('div');
        preview.style.cssText='height:135px;border-radius:10px;background:#203527 center/cover;'+
          'border:1px solid #ac9159';
        if(validImage(item.image_url))preview.style.backgroundImage='url("'+item.image_url+'")';
        const caption=document.createElement('strong');
        caption.textContent=item.name+' · #'+item.id;
        const state=document.createElement('div');state.className='n';
        state.textContent=(item.active?'● Published':'○ Hidden')+
          (item.image_url?'':' · Needs image');
        wrap.append(preview,caption,state);
        if(edit){
          const controls=document.createElement('div');
          controls.style.cssText='display:grid;gap:7px;margin-top:9px';
          const newName=document.createElement('input');newName.value=item.name;
          newName.maxLength=60;newName.setAttribute('aria-label','Theme name');
          const order=document.createElement('input');order.type='number';
          order.min=0;order.max=10000;order.value=String(item.sort_order||0);
          order.setAttribute('aria-label','Theme order');
          const save=document.createElement('button');save.className='btn s';
          save.type='button';save.textContent='Save title and order';
          save.onclick=()=>applyAction(()=>api('PATCH','room-themes/'+item.id,{
            name:newName.value.trim(),sort_order:Number(order.value)
          }));
          const upload=document.createElement('input');upload.type='file';
          upload.accept='image/*';upload.setAttribute('aria-label','Upload theme image');
          upload.onchange=()=>{const file=upload.files?.[0];if(file)applyAction(async()=>{
            const image_data=await themeJpeg(file);
            await api('PUT','room-themes/'+item.id+'/image',{image_data});
          });};
          const toggle=document.createElement('button');toggle.className='btn s';
          toggle.type='button';toggle.disabled=!item.image_url&&!item.active;
          toggle.textContent=item.active?'Hide from users':'Publish to users';
          toggle.onclick=()=>applyAction(()=>api('PATCH','room-themes/'+item.id,
            {active:!item.active}));
          controls.append(newName,order,save,upload,toggle);wrap.append(controls);
        }
        list.appendChild(wrap);
      }
      if(!items.length)list.textContent='No uploaded official themes yet.';
      if(edit)byId('sh-new-theme-create').onclick=()=>applyAction(async()=>{
        const name=byId('sh-new-theme-name').value.trim();
        const sort_order=Number(byId('sh-new-theme-order').value);
        const file=byId('sh-new-theme-file').files?.[0];
        if(!file)throw Error('Select the wallpaper image first');
        // Decode and validate the image before reserving a database entry.
        const image_data=await themeJpeg(file);
        const created=await api('POST','room-themes',{name,sort_order});
        if(!Number.isSafeInteger(created.id))throw Error('Theme ID unavailable');
        await api('PUT','room-themes/'+created.id+'/image',{image_data});
        await api('PATCH','room-themes/'+created.id,{active:true});
      });
    }catch(error){root.innerHTML=card('Theme usage unavailable',error.message);}
  };
  P.rr=async function(){
    const root=byId('pg');
    if(role!=='super'&&role!=='finance'){
      root.innerHTML=card('Room Reward','Finance or Super Admin access is required.');return;
    }
    root.innerHTML=card('Room Reward','Loading audited room gift shares…');
    try{
      const data=await api('GET','gift-settlements');
      root.innerHTML='<div class="card"><h3>Verified room gift accruals</h3>'+
        '<p class="n">The figures below are room accrual units, not payments to the owner’s wallet. No claim or owner payout is enabled here.</p>'+
        window.T(['Transaction','Room','Sender','Gift','Spent coins','Room share (1/100 units)','Date'],
          (data.settlements||[]).map(x=>[
            fmt(x.transaction_id),esc(x.room_id||'—'),esc(x.sender_id),
            esc(x.gift),fmt(x.spent_coins),fmt(x.room_reward_hundredths),
            esc(x.created_at)
          ]))+'</div>';
    }catch(error){root.innerHTML=card('Room rewards unavailable',error.message);}
  };
  async function readGameMonitor(){
    if(role!=='super'&&role!=='finance')
      throw Error('Finance or Super Admin permission is required');
    return await api('GET','game-monitor');
  }
  P.games=async function(){
    const root=byId('pg');
    root.innerHTML=card('🎮 Real game catalog','Loading server settings…');
    if(!['super','finance'].includes(role)){
      root.innerHTML=card('Games','Only Super Admin can manage games; Finance may view.');
      return;
    }
    try{
      const result=await api('GET','game-catalog');
      const games=Array.isArray(result.games)?result.games:[];
      root.innerHTML='<div class="card"><h3>🎮 Published game engines</h3>'+
        '<p class="n">Switch off a bundled game to hide it in the app and reject NEW bets. Existing bets still settle and historical records stay intact. '+
        'Activate a game to add it back to the room and Home. New HTML game engines need an audited app/server release.</p>'+
        window.T(['Game','Engine','Available','Action'],
          games.map(g=>[
            esc(g.name),esc(g.engine),
            '<label><input type="checkbox" data-game-flag="'+esc(g.id)+'"'+
              (g.enabled?' checked':'')+(role==='super'?'':' disabled')+'> '+
              (g.enabled?'On':'Off')+'</label>',
            role==='super'?'<button class="btn s" type="button" data-game-save="'+esc(g.id)+'">Save</button>':'Read-only'
          ]))+
        '<p class="n" id="sh-game-status" role="status"></p></div>'+
        '<div class="card"><h3>Verified game activity</h3>'+
        '<div id="sh-game-activity">Loading settled games…</div>'+
        '<button type="button" id="game-winners" class="btn s">Show settled winners</button></div>'+
        '<div class="card"><h3>Cleopatra Gold Deluxe · Verified server rates</h3>'+
        '<div id="sh-cleopatra-admin-rates" role="region" aria-label="Cleopatra rate settings">'+
        'Loading protected settings…</div></div>';
      byId('game-winners').onclick=()=>openVerifiedPage('winb');
      const cleopatraPanel=byId('sh-cleopatra-admin-rates');
      try{
        const game=await api('GET','cleopatra');
        const cfg=game.settings||{};
        const weights=JSON.parse(cfg.weights_json||'{}');
        const betList=JSON.parse(cfg.bets_json||'[]');
        const symbols=['H','E','L','A','K','Q','J','T','N','W','B','P'];
        const field=(id,label,value,step,min,max)=>
          '<label style="display:flex;flex-direction:column;gap:4px;min-width:90px;flex:1">'+
          '<span>'+esc(label)+'</span>'+
          '<input type="number" class="field" id="cp-'+esc(id)+'" value="'+
          esc(String(value))+'" step="'+esc(step)+'" min="'+esc(min)+'" max="'+esc(max)+'"'+
          (role==='super'?'':' disabled')+'></label>';
        cleopatraPanel.innerHTML=
          '<p class="n">All balances and spin outcomes are verified by D1. No simulated coins. '+
          'Changing weights or payout takes effect only on new paid spins; existing Free Spin settings remain locked.</p>'+
          '<p>Jackpot pool (read-only): <b>'+fmt(game.jackpot||0)+' coins</b></p>'+
          '<div style="display:flex;flex-wrap:wrap;gap:9px;margin:12px 0">'+
          field('scale','Payout scale',cfg.payout_scale||1,'0.01','0.1','2')+
          field('contribution','Jackpot contribution (basis points)',cfg.contribution_bps,'1','0','1000')+
          field('maxwin','Max win per spin',cfg.max_win,'1','1','1000000000')+'</div>'+
          '<label>Allowed bets, comma separated<input class="field" id="cp-bets" '+
          'value="'+esc(betList.join(','))+'"'+(role==='super'?'':' disabled')+'></label>'+
          '<div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));'+
          'gap:8px;margin:12px 0">'+
          symbols.map(k=>field('w-'+k,k+' weight',weights[k]||1,'0.1','0.1','100')).join('')+
          '</div>'+
          '<label><input type="checkbox" id="cp-engine-on"'+
          (cfg.enabled?' checked':'')+(role==='super'?'':' disabled')+
          '> Enable server rate engine (catalog availability must also be ON)</label>'+
          '<div style="display:flex;gap:10px;align-items:center;margin-top:12px">'+
          (role==='super'?'<button class="btn s" id="cp-rates-save" type="button">Save server rates</button>':'Read only')+
          '<span id="cp-rates-status" role="status"></span></div>';
        const save=byId('cp-rates-save');
        if(save)save.onclick=async()=>{
          const num=id=>Number(byId('cp-'+id)?.value);
          const nextWeights=Object.fromEntries(symbols.map(k=>[k,num('w-'+k)]));
          const bets=byId('cp-bets').value.split(',').map(n=>Number(n.trim()));
          if(bets.some(n=>!Number.isSafeInteger(n)||n<100||n>10000000)||
            new Set(bets).size!==bets.length||bets.length<1||bets.length>20||
            Object.values(nextWeights).some(n=>!Number.isFinite(n)||n<0.1||n>100)){
            byId('cp-rates-status').textContent='Invalid bet list or symbol weights.';
            return;
          }
          if(!window.confirm('Publish Cleopatra rates for future paid spins?'))return;
          save.disabled=true;
          try{
            await api('PATCH','cleopatra',{
              enabled:byId('cp-engine-on').checked,
              bets,weights:nextWeights,payout_scale:num('scale'),
              contribution_bps:num('contribution'),max_win:num('maxwin')
            });
            byId('cp-rates-status').textContent='Rates saved and audited on server.';
          }catch(error){
            byId('cp-rates-status').textContent='Save rejected: '+error.message;
          }finally{save.disabled=false;}
        };
      }catch(error){
        cleopatraPanel.textContent='Cleopatra rates not available: '+error.message;
      }
      root.querySelectorAll('button[data-game-save]').forEach(button=>button.onclick=async ()=>{
        const id=button.dataset.gameSave;
        const input=Array.from(root.querySelectorAll('[data-game-flag]')).find(x=>x.dataset.gameFlag===id);
        const enabled=!!input?.checked;
        const current=games.find(g=>g.id===id);
        if(!current)return;
        if(enabled===current.enabled){byId('sh-game-status').textContent='No changes for '+current.name;return;}
        if(!window.confirm((enabled?'Enable':'Disable')+' '+current.name+
            '? Existing accepted bets remain eligible for settlement.'))return;
        button.disabled=true;
        try{
          await api('PATCH','game-catalog',{id,enabled});
          byId('sh-game-status').textContent=current.name+(enabled?' enabled':' disabled')+' on the verified server ✓';
          await P.games();
        }catch(error){byId('sh-game-status').textContent='Not saved: '+error.message;button.disabled=false;}
      });
      try{
        const data=await readGameMonitor();
        byId('sh-game-activity').innerHTML=window.T(
          ['Engine','Game','Bets','Settled','Winning bets'],
          (data.games||[]).map(g=>[
            esc(g.source),esc(g.game),fmt(g.bets),fmt(g.settled),fmt(g.winning_bets)
          ]));
      }catch(error){byId('sh-game-activity').textContent='Monitoring unavailable: '+error.message;}
    }catch(error){root.innerHTML=card('Game catalog unavailable',error.message);}
  };
  P.winb=async function(){
    const root=byId('pg');root.innerHTML=card('Win announcements','Loading verified winners…');
    try{
      const data=await readGameMonitor();
      root.innerHTML='<div class="card"><h3>Recent confirmed game wins</h3>'+
        '<p class="n">This is a verified read-only settlement history. Game win banners are generated inside the app; this page does not issue fake announcements.</p>'+
        window.T(['User ID','Game','Round','Win coins','Settled UTC'],
          (data.wins||[]).map(w=>[
            esc(w.public_id),esc(w.game),fmt(w.round_no),
            fmt(w.payout_coins),esc(w.settled_at)
          ]))+'</div>';
    }catch(error){root.innerHTML=card('Win history unavailable',error.message);}
  };
  async function featureHealth(){
    return await api('GET','feature-health');
  }
  // Wallet-backed Coin Lucky Bag is distinct from the free two-hour Lucky Box.
  P.coinEnvelope=async function(){
    const root=byId('pg');
    if(role!=='super'){
      root.innerHTML=card('Coin Lucky Bag','Only Super Admin may change packet settings.');
      return;
    }
    root.innerHTML=card('Coin Lucky Bag','Loading staging-only wallet controls…');
    try{
      const data=await api('GET','coin-envelope'),cfg=data.settings||{};
      if(!root.isConnected)return;
      root.innerHTML='<div class="card"><h3>🧧 Coin Lucky Bag · Staging</h3>'+
        '<p class="n">Wallet-backed virtual coins, distinct from the FREE PRACTICE Red Envelope and the two-hour Lucky Box. Each verified packet uses an atomic escrow, recipient ledger credit and one-time expiry refund. No cash value or withdrawal.</p>'+
        '<label><input id="sh-ce-enabled" type="checkbox"'+(cfg.enabled?' checked':'')+'> Enable virtual-coin packets in Staging</label>'+
        '<div class="row"><label>Maximum coins per packet <input id="sh-ce-max" class="field" type="number" min="500" max="1000000" value="'+Number(cfg.max_amount||1000000)+'"></label>'+
        '<label>Maximum recipients <input id="sh-ce-count" class="field" type="number" min="1" max="20" value="'+Number(cfg.max_recipients||20)+'"></label></div>'+
        '<p class="n">5-second opening delay · 60-minute expiry · Random / Ordinary · one claim per member.</p>'+
        '<p class="n">Recorded packets: '+fmt(data.summary?.packets)+' · Outstanding escrow: '+fmt(data.summary?.outstanding_coins)+' coins</p>'+
        '<button id="sh-ce-save" class="btn s" type="button">Save staging settings</button>'+
        '<p id="sh-ce-status" class="n" role="status"></p></div>';
      const save=byId('sh-ce-save'),status=byId('sh-ce-status');
      save.onclick=async()=>{
        const enabled=byId('sh-ce-enabled').checked;
        const max_amount=Number(byId('sh-ce-max').value);
        const max_recipients=Number(byId('sh-ce-count').value);
        if(!Number.isSafeInteger(max_amount)||max_amount<500||max_amount>1000000||
           !Number.isSafeInteger(max_recipients)||max_recipients<1||max_recipients>20){
          status.textContent='Enter 500–1,000,000 coins and 1–20 recipients.';return;
        }
        if(enabled&&!cfg.enabled&&!window.confirm(
          'Activate wallet-backed virtual coin transfers in Staging? Confirm migrations, two-device testing and rollback readiness first.'))return;
        save.disabled=true;status.textContent='Saving settings…';
        try{
          await api('POST','coin-envelope',{enabled,max_amount,max_recipients});
          status.textContent='Staging settings saved. Production is unchanged.';
        }catch(error){status.textContent='Save failed: '+error.message;}
        finally{save.disabled=false;}
      };
    }catch(error){root.innerHTML=card('Coin Lucky Bag unavailable',error.message);}
  };
  // Free two-hour Lucky Box is deliberately separate from paid Lucky Gifts.
  P.luckyBox=async function(){
    const root=byId('pg');
    if(role!=='super'){
      root.innerHTML=card('Lucky Box','Only Super Admin may change free-box rewards.');
      return;
    }
    root.innerHTML=card('🎁 Free Lucky Box','Loading server-controlled rewards…');
    try{
      const data=await api('GET','lucky-box');
      if(!root.isConnected)return;
      const cfg=data.settings||{};
      const items=Array.isArray(data.items)?data.items.filter(i=>i.active):[];
      const number=(key,unit='')=>'<label>'+esc(key.replaceAll('_',' '))+
        '<input class="field" type="number" min="0" max="100" data-sh-box-weight="'+esc(key)+
        '" value="'+Number(cfg[key]||0)+'">'+unit+'</label>';
      root.innerHTML='<div class="card" style="border:1.5px solid #e8b45d;background:linear-gradient(145deg,#351447,#1c0a35);color:#ffecc2">'+
        '<h3>🎁 Lucky Box · Free every 2 hours</h3>'+
        '<p class="n">One server-verified opening per user every 2 hours. Frames and entry effects expire after 24 hours. An empty box awards nothing. Paid Lucky Gifts are a separate feature.</p>'+
        '<label><input id="sh-box-enabled" type="checkbox"'+(cfg.enabled?' checked':'')+'> Enable free Lucky Box</label>'+
        '<div class="row"><label>Coin prize <input class="field" id="sh-box-coins" type="number" min="1" max="1000000" value="'+Number(cfg.coin_reward||200)+'"></label>'+
        '<label>Cooldown <input class="field" value="2 hours" disabled></label>'+
        '<label>Temporary items <input class="field" value="24 hours" disabled></label></div>'+
        '<h4>Prize probabilities (must total 100%)</h4><div class="row">'+
        number('coin_weight')+number('frame_weight')+
        number('entry_weight')+number('empty_weight')+'</div>'+
        '<h4>Choose frames and entry effects in the prize pool</h4>'+
        '<p class="n">Add as many of the existing verified artworks as needed. Add new artwork first through Frames, Entry & Name Tags.</p>'+
        '<div id="sh-box-items" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:6px;max-height:320px;overflow:auto">'+
        items.map(item=>'<label style="display:flex;gap:7px;align-items:center;padding:6px;border:1px solid #9b6b9b;border-radius:9px">'+
          '<input type="checkbox" data-box-item="'+esc(item.id)+'"'+(item.in_box?' checked':'')+'>'+
          esc(item.kind==='frame_style'?'🖼️ ':'✨ ')+esc(item.name)+'</label>').join('')+
        '</div><button class="btn s" id="sh-box-save" type="button" style="margin-top:13px">Save Lucky Box settings</button>'+
        '<p id="sh-box-result" class="n" role="status"></p></div>';
      byId('sh-box-save').onclick=async event=>{
        const button=event.currentTarget,status=byId('sh-box-result');
        const keys=['coin_weight','frame_weight','entry_weight','empty_weight'];
        const payload={enabled:byId('sh-box-enabled').checked,
          coin_reward:Number(byId('sh-box-coins').value),
          item_ids:Array.from(root.querySelectorAll('[data-box-item]:checked')).map(x=>x.dataset.boxItem)};
        for(const key of keys)payload[key]=Number(root.querySelector('[data-sh-box-weight="'+key+'"]').value);
        if(keys.reduce((sum,key)=>sum+payload[key],0)!==100||
          !Number.isSafeInteger(payload.coin_reward)||payload.coin_reward<1){
          status.textContent='Prize weights must add to 100%, and coin amount must be positive.';return;
        }
        button.disabled=true;status.textContent='Saving and auditing…';
        try{
          const result=await api('POST','lucky-box',payload);
          status.textContent='Saved! '+result.item_count+' items available in the Lucky Box.';
        }catch(error){status.textContent='Could not save: '+error.message;}
        finally{button.disabled=false;}
      };
    }catch(error){root.innerHTML=card('Lucky Box unavailable',error.message);}
  };

  P.lucky=async function(){
    const root=byId('pg');root.innerHTML=card('Lucky gifts','Checking server switch…');
    try{
      const state=await featureHealth();
      verifiedHub('Lucky gifts · '+(state.lucky_gifts_enabled?'Enabled':'Disabled'),
        state.lucky_gifts_enabled?
          'The staging API reports Lucky gifts enabled. Use the verified gift catalogue to inspect items.':
          'The server’s Lucky-gift switch is off. No admin demo toggle can bypass the server safety gate.',
        [['Open gift catalogue','gifts']]);
    }catch(error){root.innerHTML=card('Lucky gift status unavailable',error.message);}
  };
  P.system=async function(){
    const root=byId('pg');root.innerHTML=card('Staging services','Checking verified service bindings…');
    try{
      const st=await featureHealth();
      root.innerHTML='<div class="card"><h3>Verified Sharika staging system</h3>'+
        window.T(['Service','Observed state'],[
          ['Environment',esc(st.environment)],
          ['D1 database',st.d1_bound?'Bound':'Unavailable'],
          ['Voice room coordinator',st.voice_rooms_bound?'Bound':'Unavailable'],
          ['Server time (UTC)',esc(st.server_time)]
        ])+'<p class="n">Service bindings are server-reported. External provider health and end-to-end voice calls need their own tests.</p></div>';
    }catch(error){root.innerHTML=card('System status unavailable',error.message);}
  };
  P.flags=async function(){
    const root=byId('pg');root.innerHTML=card('Feature switches','Reading protected staging flags…');
    try{
      const st=await featureHealth();
      root.innerHTML='<div class="card"><h3>Server-enforced feature switches</h3>'+
        window.T(['Feature','Verified state'],[
          ['Lucky gifts',st.lucky_gifts_enabled?'Enabled':'Disabled'],
          ['Cash-redeemable coins',st.cash_redeemable_coins?'Enabled':'Disabled']
        ])+'<p class="n">These are read-only safety switches. Editing requires a separately reviewed server deployment; no fake on/off controls are shown.</p></div>';
    }catch(error){root.innerHTML=card('Feature status unavailable',error.message);}
  };

  // Verified Super Admin notice publisher. Rewards and gifts are automatic
  // from committed server transactions; admins cannot fabricate coin grants here.
  P.push=async function(){
    const root=byId('pg');
    if(role!=='super'){
      root.innerHTML=card('Notifications','Only Super Admin can publish official notices.');return;
    }
    root.innerHTML='<div class="card" style="background:linear-gradient(125deg,#251247,#42256c);'+
      'border:1px solid #be88f3;border-radius:18px;color:#fff">'+
      '<h3>🔔 Official Notifications</h3><p>Send a real in-app notification to verified '+
      'Sharika accounts. Rewards and gifts are announced automatically after a server transaction.</p>'+
      '<p id="sh-push-status">Checking push configuration…</p></div>'+
      '<div class="card" style="border:1px solid #c2a4ef;border-radius:18px">'+
      '<h3>📣 Publish new notice</h3><div class="row" style="gap:10px;flex-wrap:wrap">'+
      '<label>Type <select id="sh-push-kind"><option value="official">Official notice</option>'+
      '<option value="event">Event announcement</option><option value="system">System update</option></select></label>'+
      '<label>Recipients <select id="sh-push-audience"><option value="all">All active members</option>'+
      '<option value="user">One member ID</option></select></label></div>'+
      '<input id="sh-push-id" class="field" maxlength="8" inputmode="numeric" '+
      'placeholder="8-digit member ID" style="display:none;margin:9px 0">'+
      '<input id="sh-push-title" class="field" maxlength="100" '+
      'placeholder="Notice title (up to 100 characters)" style="margin:9px 0">'+
      '<textarea id="sh-push-body" maxlength="1000" rows="5" '+
      'placeholder="Write a clear official notice for members…" '+
      'style="width:100%;min-height:115px;padding:12px;border-radius:12px"></textarea>'+
      '<div class="row" style="gap:10px;align-items:center;margin-top:12px">'+
      '<button type="button" class="btn" id="sh-push-send">Send verified notice</button>'+
      '<small id="sh-push-feedback"></small></div></div>'+
      '<div class="card"><h3>Recent verified notices</h3><div id="sh-push-history">Loading…</div></div>';
    const status=byId('sh-push-status'),history=byId('sh-push-history'),
      audience=byId('sh-push-audience'),target=byId('sh-push-id'),
      submit=byId('sh-push-send'),feedback=byId('sh-push-feedback');
    audience.onchange=()=>{target.style.display=audience.value==='user'?'block':'none';};
    async function refresh(){
      try{
        const data=await api('GET','notifications');
        status.textContent=data.push_configured?
          '✅ FCM configured. Android delivery is attempted to registered devices. Registered devices: '+data.registered_devices:
          '⚠️ Firebase FCM sender not configured on the Worker. In-app inbox delivery works; phone push is not active yet.';
        const rows=(data.campaigns||[]).map(n=>[
          esc(n.title),esc(n.kind),esc(n.body),
          Number(n.recipients)+' member(s)',
          Number(n.read_count)+' read',
          Number(n.push_sent_count)+' pushed',esc(n.created_at)
        ]);
        history.innerHTML=rows.length?window.T(['Title','Type','Message','Audience','Read','Push','Created'],rows):
          '<p class="n">No verified notices published yet.</p>';
      }catch(error){status.textContent='Unable to read status: '+error.message;history.textContent='History unavailable';}
    }
    submit.onclick=async()=>{
      const kind=byId('sh-push-kind').value,title=byId('sh-push-title').value.trim(),
        body=byId('sh-push-body').value.trim(),targetId=target.value.trim();
      if(!title||title.length>100||!body||body.length>1000){
        feedback.textContent='Enter a title and message within the limits.';return;
      }
      if(audience.value==='user'&&!/^[0-9]{8}$/.test(targetId)){
        feedback.textContent='A verified 8-digit member ID is required.';return;
      }
      const who=audience.value==='all'?'ALL active members':'member '+targetId;
      if(!window.confirm('Send this '+kind+' notice to '+who+'?'))return;
      submit.disabled=true;feedback.textContent='Publishing…';
      try{
        const requestId='notification:'+Date.now().toString(36)+':'+
          Math.random().toString(36).slice(2,14);
        const result=await api('POST','notifications',{
          kind,title,body,audience:audience.value,
          public_id:audience.value==='user'?targetId:null,request_id:requestId
        });
        feedback.textContent='Saved for '+result.recipients+' member(s). '+
          (result.push_configured?
            'Device pushes succeeded for '+result.push_sent_to_users+' member(s).':
            'Phone push awaits Firebase configuration.');
        byId('sh-push-title').value='';byId('sh-push-body').value='';
        await refresh();
      }catch(error){feedback.textContent='Not sent: '+error.message;}
      finally{submit.disabled=false;}
    };
    await refresh();
  };

  // The original visual-only dashboard includes demo pages. Replace every
  // unconnected page with an honest staging status while retaining its card
  // layout and menu. No fake sellers, payouts, or active games are displayed.

  // Family/BD administration: only verified Cloudflare D1 results are shown.
  const familyAdminCss=document.createElement('style');
  familyAdminCss.textContent=[
    '#sh-family-admin .sh-fam-cols{display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:14px}',
    '#sh-family-admin .sh-fam-card{border:1px solid #d4ad59;background:linear-gradient(145deg,#362620,#1a1525);',
    'border-radius:18px;padding:16px;margin-bottom:14px;box-shadow:inset 0 2px 2px #fff2,0 8px 20px #0004}',
    '#sh-family-admin .sh-fam-card h3{color:#fce09c}',
    '#sh-family-admin input,#sh-family-admin select{padding:10px;border-radius:9px;max-width:100%;margin:5px 0 10px}',
    '#sh-family-admin table{width:100%;border-collapse:collapse;font-size:13px}',
    '#sh-family-admin th,#sh-family-admin td{text-align:left;padding:8px;border-bottom:1px solid #ffffff22}',
    '#sh-family-admin .sh-fam-scroll{overflow:auto;max-height:360px}',
    '#sh-family-admin .sh-fam-pill{display:inline-block;border-radius:20px;padding:4px 10px;',
    'border:1px solid #dab673;background:#604321;color:#ffeab3;font-weight:bold}',
    '#sh-family-admin small{opacity:.85}'
  ].join('');
  document.head.appendChild(familyAdminCss);
  P.agency=async function(){
    const root=byId('pg');
    root.innerHTML='<div id="sh-family-admin"><h2>👑 BD · Agency · Host Center</h2>'+
      '<p class="n">Loading verified D1 policy and salary targets…</p></div>';
    const parent=root.querySelector('#sh-family-admin');
    let data,legacy,applications;
    try{
      [data,legacy,applications]=await Promise.all([api('GET','agency'),
        api('GET','family').catch(()=>({agents:[],families:[]})),
        role==='super'?api('GET','family/creation/requests').catch(error=>({
          requests:[],error:String(error?.message||error)})):
          Promise.resolve({requests:[]})]);
    }catch(error){parent.innerHTML=card('Agency service unavailable',error.message);return;}
    if(!parent.isConnected)return;
    const p=data.policy||{},s=data.salary_config||{},superAdmin=role==='super';
    const control=(label,id,value,min,max)=>'<label>'+esc(label)+'<input id="'+id+
      '" type="number" min="'+min+'" max="'+max+'" value="'+esc(value)+'"></label>';
    const rows=(columns,records)=>'<div class="sh-fam-scroll"><table><thead><tr>'+
      columns.map(x=>'<th>'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+
      (records.map(cols=>'<tr>'+cols.map(c=>'<td>'+c+'</td>').join('')+'</tr>').join('')||
        '<tr><td colspan="'+columns.length+'">No verified records yet</td></tr>')+
      '</tbody></table></div>';
    const section=(name,html)=>'<section class="sh-fam-card"><h3>'+esc(name)+'</h3>'+html+'</section>';
    parent.innerHTML='<h2>👑 BD · Agency · Host Center</h2>'+
      '<p class="n">Family has been removed from navigation; existing Agency membership and '+
      'historic financial records are preserved. All values below come from Cloudflare D1.</p>'+
      section('Verified gift policy • same recipient gift base',
        '<div class="sh-fam-cols">'+
        control('Host salary (4000 = 40%)','ag2-host',p.host_bps,0,8000)+
        control('Agency commission (1000 = 10%)','ag2-agency',p.agency_bps,0,5000)+
        control('BD commission (500 = 5%)','ag2-bd',p.bd_bps,0,3000)+
        '<label>Salary settlement period<select id="ag2-mode">'+
        '<option value="daily">Daily</option><option value="weekly">Weekly</option>'+
        '<option value="monthly">Monthly</option></select></label>'+
        '<label><input type="checkbox" id="ag2-enabled" '+(p.enabled?'checked':'')+
        '> Verified Agency earnings enabled</label></div>'+
        '<p class="n">Changes apply to future settled gifts only. Existing salary entries '+
        'retain their earning percentage.</p>'+
        (superAdmin?'<button class="btn" id="ag2-policy-save">Save Gift Commission Policy</button>':''))+
      section('Salary Wallet • targets, exchange & seller transfer permission',
        '<div class="sh-fam-cols">'+
        control('Coins for $1 reference','ag2-usd',s.coins_per_usd||500000,1,1000000000)+
        '<label>Target tiers, comma-separated coins<input id="ag2-targets" value="'+
        esc((data.targets||[]).join(', '))+'" placeholder="5000000, 10000000, 20000000"></label>'+
        '<label><input type="checkbox" id="ag2-salary-enabled" '+
        (s.exchange_enabled?'checked':'')+'> Allow completed-period Salary Exchange and Salary → Coin Seller transfer</label></div>'+
        '<p class="n">Initial first target: 5M gift coins. Admin may change any target. '+
        'Salary Exchange credits the user’s Main Coin Wallet. Salary Seller Transfer instead '+
        'credits an approved Seller stock, without touching Main Wallet coins. Both debit '+
        'the same matured Salary balance exactly once; separate permissions start OFF. '+
        'Main Wallet Diamond Exchange is separate.</p>'+
        (superAdmin?'<button class="btn" id="ag2-salary-save">Save Targets & Salary Permission</button>':''))+
      section('Salary → Seller audited transfers',
        rows(['Transfer #','Salary User','Coin Seller','Stock Coins'],
          (data.salary_seller_transfers||[]).map(t=>[
            esc(t.id),esc(t.sender_public_id),esc(t.seller_public_id),
            esc(t.credited_coins)
          ])))+
      section('Assigned Hosts',rows(['Agency #','Host ID','Name','State'],
        (data.hosts||[]).map(h=>[esc(h.family_id),esc(h.public_id),esc(h.name),
          h.active?'Active':'Inactive']))+
        (superAdmin?'<div class="sh-fam-cols"><label>Agency #'+
          '<input id="ag2-agency-id" type="number" min="1"></label><label>Approved Host ID'+
          '<input id="ag2-host-id" maxlength="8" inputmode="numeric"></label></div>'+
          '<button class="btn" id="ag2-host-save">Assign Host</button>':''))+
      section('BD Management',rows(['BD ID','Name','Active','Can Grant Agency'],
        (legacy.agents||[]).map(a=>[esc(a.public_id),esc(a.name),
          a.active?'Yes':'No',a.can_grant?'Yes':'No']))+
        (superAdmin?'<div class="sh-fam-cols"><label>BD User ID'+
          '<input id="ag2-bd-id" maxlength="8" inputmode="numeric"></label>'+
          '<label><input type="checkbox" id="ag2-bd-active" checked> Active BD</label>'+
          '<label><input type="checkbox" id="ag2-bd-can-grant" checked> Can grant Agency</label></div>'+
          '<button class="btn" id="ag2-bd-save">Save BD Role</button>':''))+
      section('Create Agency',superAdmin?'<div class="sh-fam-cols">'+
        '<label>Owner ID<input id="ag2-owner-id" maxlength="8" inputmode="numeric"></label>'+
        '<label>Active BD ID<input id="ag2-owner-bd-id" maxlength="8" inputmode="numeric"></label>'+
        '<label>Agency name<input id="ag2-name" maxlength="40"></label></div>'+
        '<button class="btn" id="ag2-create">Create Verified Agency</button>':
        '<p class="n">Super Admin controls Agency creation.</p>')+
      (superAdmin?section('Pending Agency Creation Applications',
        (applications.error?'<p class="n">Could not load applications: '+esc(applications.error)+'</p>':'')+
        rows(['Request #','Applicant','Agency','Country','Review'],
          (applications.requests||[]).map(req=>[
            esc(req.id),esc(req.requester_name)+' ('+esc(req.requester_id)+')',
            esc(req.name),esc(req.country||'—'),
            '<button type="button" class="btn" data-ag2-approve="'+esc(req.id)+'">Approve</button> '+
            '<button type="button" class="btn" data-ag2-reject="'+esc(req.id)+'">Reject</button>'
          ]))+
        '<p class="n">Approval requires an active BD ID and creates an audited Agency record. '+
        'Rejecting an application does not delete any existing account or earnings.</p>'):'')+
      '<p id="ag2-status" role="status" aria-live="polite"></p>';
    byId('ag2-mode').value=p.settlement_mode||'weekly';
    const notice=message=>{const status=byId('ag2-status');if(status)status.textContent=message;};
    const save=async(method,path,payload)=>{
      notice('Saving to verified D1…');
      try{await api(method,path,payload);notice('Saved ✓');await P.agency();}
      catch(error){notice('Not saved: '+String(error?.message||error));}
    };
    byId('ag2-policy-save')?.addEventListener('click',()=>{
      const h=Number(byId('ag2-host').value),a=Number(byId('ag2-agency').value),
        b=Number(byId('ag2-bd').value);
      if(![h,a,b].every(Number.isSafeInteger)||h<0||a<0||b<0||h+a+b>10000)
        return notice('Invalid commission percentage.');
      save('PATCH','agency/policy',{enabled:byId('ag2-enabled').checked,
        host_bps:h,agency_bps:a,bd_bps:b,settlement_mode:byId('ag2-mode').value});
    });
    const weekly=document.createElement('section');weekly.className='sh-fam-card';
    weekly.innerHTML='<h3>Agency weekly report · UTC</h3><input inputmode="numeric" placeholder="Agency ID" aria-label="Agency ID"><button class="btn">Open report</button><div role="status"></div>';
    parent.prepend(weekly);
    weekly.querySelector('button').onclick=async function(){
      const id=weekly.querySelector('input').value.trim(),out=weekly.querySelector('[role=status]');
      if(!/^[1-9][0-9]{0,12}$/.test(id)){out.textContent='Enter an Agency ID.';return;}
      this.disabled=true;
      try{
        const report=await api('GET','agency/weekly?id='+id);
        out.innerHTML='<h4>'+esc(report.agency.name)+' · BD '+esc(report.agency.bd_id??'Unassigned')+'</h4>'+
          T(['Host ID','Name','Room minutes','Gift coins','Next target'],report.hosts.map(h=>[esc(h.public_no),esc(h.name),fmt(Math.floor(h.seconds/60)),fmt(h.gift_coins),esc(report.targets.find(t=>t>h.gift_coins)??'—')]))+
          '<h4>Latest 100 commission entries</h4>'+T(['Gift event','Gift','Beneficiary','Role','Estimated coins','UTC'],report.entries.map(e=>[esc(e.gift_event_id),esc(e.name),esc(e.public_no),esc(e.kind),esc(e.amount_units/10000),esc(e.created_at)]));
      }catch(error){out.textContent=error.message;}finally{this.disabled=false;}
    };
    byId('ag2-salary-save')?.addEventListener('click',()=>{
      const usd=Number(byId('ag2-usd').value);
      const targets=byId('ag2-targets').value.split(',').map(x=>Number(x.trim()));
      if(!Number.isSafeInteger(usd)||usd<1||targets.length<1||targets.length>12||
        targets.some((x,i)=>!Number.isSafeInteger(x)||x<1||x>1000000000000||
          (i>0&&x<=targets[i-1])))return notice('Targets must be unique, ascending whole coin amounts.');
      save('PATCH','agency/salary/policy',{expected_version:s.version,coins_per_usd:usd,
        exchange_enabled:byId('ag2-salary-enabled').checked,targets});
    });
    byId('ag2-host-save')?.addEventListener('click',()=>{
      const id=byId('ag2-host-id').value.trim(),agencyId=Number(byId('ag2-agency-id').value);
      if(!/^[0-9]{8}$/.test(id)||!Number.isSafeInteger(agencyId)||agencyId<1)
        return notice('Enter a verified 8-digit Host ID and Agency number.');
      save('POST','agency/hosts/assign',{agency_id:agencyId,host_public_id:id,active:true});
    });
    byId('ag2-bd-save')?.addEventListener('click',()=>{
      const id=byId('ag2-bd-id').value.trim();
      if(!/^[0-9]{8}$/.test(id))return notice('Enter a verified 8-digit BD ID.');
      save('POST','family/bd',{public_id:id,active:byId('ag2-bd-active').checked,
        can_grant:byId('ag2-bd-can-grant').checked});
    });
    byId('ag2-create')?.addEventListener('click',()=>{
      const owner=byId('ag2-owner-id').value.trim(),bd=byId('ag2-owner-bd-id').value.trim(),
        name=byId('ag2-name').value.trim();
      if(!/^[0-9]{8}$/.test(owner)||!/^[0-9]{8}$/.test(bd)||name.length<3)
        return notice('Enter the Agency name, Owner ID and active BD ID.');
      save('POST','family/create',{owner_public_id:owner,bd_public_id:bd,name,
        request_id:'admin:'+crypto.randomUUID()});
    });
    parent.querySelectorAll('[data-ag2-approve]').forEach(button=>button.onclick=()=>{
      const id=Number(button.dataset.ag2Approve);
      if(!Number.isSafeInteger(id)||id<1)return notice('Invalid Agency application.');
      const bd=window.prompt('Enter the verified active BD 8-digit ID for this Agency:');
      if(bd===null)return;
      if(!/^[0-9]{8}$/.test(bd.trim()))return notice('Enter a valid active BD ID.');
      if(!window.confirm('Approve this Agency application under BD '+bd.trim()+'?'))return;
      button.disabled=true;
      save('POST','family/creation/requests/'+id+'/approve',{bd_public_id:bd.trim()});
    });
    parent.querySelectorAll('[data-ag2-reject]').forEach(button=>button.onclick=()=>{
      const id=Number(button.dataset.ag2Reject);
      if(!Number.isSafeInteger(id)||id<1)return notice('Invalid Agency application.');
      const reason=window.prompt('Reason for declining this Agency application (optional):','');
      if(reason===null)return;
      if(!window.confirm('Reject Agency application #'+id+'?'))return;
      button.disabled=true;
      save('POST','family/creation/requests/'+id+'/reject',{reason:reason.trim().slice(0,240)});
    });
  };
  P.family=async function(){
    const root=byId('pg');
    root.innerHTML='<div id="sh-family-admin"><h2>👑 BD · Agency · Host</h2>'+
      '<p class="n">Verified Agency grants, BD commission, Host gift performance and Crystal settlement. '+
      'Existing Room Gift rewards and original recipient diamonds are unchanged.</p>'+
      '<div class="sh-fam-card">Loading verified records…</div></div>';
    const parent=root.querySelector('#sh-family-admin');
    const notice=t=>{const el=parent?.querySelector('#sh-fam-admin-status');if(el)el.textContent=t;};
    let data, sheets, creationQueue;
    try{
      [data,sheets,creationQueue]=await Promise.all([
        api('GET','family'),api('GET','family/sheets/status'),
        role==='super'?api('GET','family/creation/requests'):Promise.resolve({requests:[]})
      ]);
    }catch(error){
      parent.innerHTML=card('Family service unavailable',error.message+
        '. Apply the new staging migration and Worker before using this panel.');
      return;
    }
    if(!parent.isConnected)return;
    const p=data.policy||{};
    const isSuper=role==='super';
    let agencyData=null,agencyError='';
    try{agencyData=await api('GET','agency');}
    catch(error){agencyError=error.message||'Migration required';}
    const table=(columns,entries)=>'<div class="sh-fam-scroll"><table><thead><tr>'+
      columns.map(c=>'<th>'+esc(c)+'</th>').join('')+'</tr></thead><tbody>'+
      (entries.length?entries.map(items=>'<tr>'+items.map(cell=>'<td>'+cell+'</td>').join('')+'</tr>').join(''):
        '<tr><td colspan="'+columns.length+'">No verified records</td></tr>')+
      '</tbody></table></div>';
    const box=(title,contents)=>'<section class="sh-fam-card"><h3>'+esc(title)+'</h3>'+contents+'</section>';
    parent.innerHTML='<h2>👑 BD · Agency · Host Control Center</h2>'+
      '<p class="n">Existing Family records are preserved as Agencies. Host gift rankings and personal statements are available inside the app; no salary has been credited.</p>'+
      '<div class="sh-fam-cols">'+
      box('🏰 Registered Agencies','<span class="sh-fam-pill">'+
        esc((data.families||[]).length)+'</span><p>Approved Agency records shown below.</p>')+
      box('👥 Hosts & Members','<span class="sh-fam-pill">'+
        esc((data.families||[]).reduce((total,f)=>total+Number(f.member_count||0),0))+
        '</span><p>Members in listed Agencies.</p>')+
      box('💼 Host Salary Policy','<span class="sh-fam-pill">Not configured</span>'+
        '<p>No Host salary is auto-paid. A future payout policy must define targets, rates, and Admin approval first.</p>')+
      box('💼 BD Commission','<span class="sh-fam-pill">'+
        esc(Number(p.bd_bps||0)/100)+'%</span><p>Family Owner: '+
        esc(Number(p.owner_bps||0)/100)+'% · Mode: '+esc(p.settlement_mode||'monthly')+'</p>')+
      box('💎 Crystal Conversion','<span class="sh-fam-pill">'+
        (p.conversion_enabled?'Enabled':'Disabled')+'</span><p>'+
        esc(p.coins_per_crystal||1)+' coins per whole Crystal. Admin approval required.</p>')+
      box('📊 Google Sheets','<span class="sh-fam-pill">'+
        (sheets.last_synced_at?'Synced':'Authorization / first sync pending')+'</span><p>Last sync: '+
        esc(sheets.last_synced_at||'Never')+'</p>'+
        '<p class="n">Automatic Google Apps Script mirror every 5 minutes; no service-account key needed.</p>'+
        '<button class="btn" id="sh-fam-report-day">Daily Statement</button>'+
        '<button class="btn" id="sh-fam-report-week">Weekly Statement</button>'+
        '<button class="btn" id="sh-fam-report-month">Monthly Statement</button>'+
        (isSuper?'<button class="btn" id="sh-fam-sync" '+
          (sheets.configured?'':'disabled')+'>Sync Google Sheet</button>':''))+
      '</div>'+
      (isSuper?box('⚙️ Commission & Family Policy',
        '<div class="sh-fam-cols"><label>BD commission (basis points; 500 = 5%)'+
        '<input id="sh-fam-bd-bps" type="number" min="0" max="1000" value="'+esc(p.bd_bps)+'"></label>'+
        '<label>Owner commission (1000 = 10%)'+
        '<input id="sh-fam-owner-bps" type="number" min="0" max="2000" value="'+esc(p.owner_bps)+'"></label>'+
        '<label>Settlement period<select id="sh-fam-period"><option value="daily">Daily</option>'+
        '<option value="weekly">Weekly</option><option value="monthly">Monthly</option></select></label>'+
        '<label>Max family members<input type="number" id="sh-fam-max-members" min="2" max="200" value="'+
        esc(p.max_members)+'"></label>'+
        '<label>Coins per Crystal<input type="number" id="sh-fam-rate" min="1" max="10000" value="'+
        esc(p.coins_per_crystal)+'"></label>'+
        '<label><input type="checkbox" id="sh-fam-enabled" '+(p.enabled?'checked':'')+
        '> Family active</label><label><input type="checkbox" id="sh-fam-conversion" '+
        (p.conversion_enabled?'checked':'')+'> Permit seller conversion</label></div>'+
        '<p class="n">Rates affect only future gifts. Turning on conversion allows audited seller-stock credits.</p>'+
        '<button class="btn" id="sh-fam-policy-save">Save Future Policy</button>')+
        box('🗝️ Assign BD Permission',
          '<label>User 8-digit ID<input id="sh-fam-bd-id" maxlength="8" inputmode="numeric" placeholder="12345678"></label>'+
          '<label><input type="checkbox" id="sh-fam-bd-active" checked> BD active</label>'+
          '<label><input type="checkbox" id="sh-fam-bd-grant" checked> Can grant Families</label>'+
          '<button class="btn" id="sh-fam-bd-save">Save BD Permission</button>'+
          '<p class="n">Removing BD immediately stops FUTURE BD commissions. Existing Families, members, Family Owner commissions and Crystal ledger stay unchanged.</p>')+
        box('👑 Pending Family Applications',
          '<p class="n">A user submits a Family name; only Super Admin approval creates it on their own ID. Assign a verified active BD for future commissions.</p>'+
          table(['Request','Applicant','Proposed Family','Country','Assigned BD','Decision'],
          (creationQueue.requests||[]).map(x=>[
            '#'+esc(x.id),esc(x.requester_name)+' · '+esc(x.requester_id),
            esc(x.name)+'<small style="display:block">'+esc(x.description||'')+'</small>',
            esc(x.country||'—'),
            '<input aria-label="Active BD ID for request '+esc(x.id)+'" inputmode="numeric" maxlength="8" data-fam-assign-bd="'+esc(x.id)+'" value="'+
              esc(((data.agents||[]).find(b=>b.active)||{}).public_id||'')+'">',
            '<button class="btn s" data-fam-approve-creation="'+esc(x.id)+'">Approve</button>'+
            '<button class="btn s" data-fam-reject-creation="'+esc(x.id)+'">Reject</button>'
          ])))+
        box('🏰 Admin Create Family',
          '<label>Owner 8-digit ID<input id="sh-fam-create-owner" maxlength="8" inputmode="numeric"></label>'+
          '<label>Active BD 8-digit ID<input id="sh-fam-create-bd" maxlength="8" inputmode="numeric"></label>'+
          '<label>Unique Family Name<input id="sh-fam-create-name" maxlength="40"></label>'+
          '<button class="btn" id="sh-fam-create">Create Family</button>')+
        box('👥 Family Member & Leadership Control',
          '<label>Family ID<input id="sh-fam-manage-id" type="number" min="1" placeholder="Family #"></label>'+
          '<button class="btn" id="sh-fam-load-members">View Members</button>'+
          '<div id="sh-fam-roster"></div>'+
          '<label>User 8-digit ID<input id="sh-fam-manage-user" maxlength="8" inputmode="numeric"></label>'+
          '<button class="btn" id="sh-fam-member-add">Add Member (Admin)</button>'+
          '<button class="btn" id="sh-fam-member-remove">Remove Member</button>'+
          '<button class="btn" id="sh-fam-owner-transfer">Make User Family Owner</button>'+
          '<label>New Active BD 8-digit ID<input id="sh-fam-manage-bd" maxlength="8" inputmode="numeric"></label>'+
          '<button class="btn" id="sh-fam-bd-transfer">Reassign Family BD</button>'+
          '<p class="n">Only Super Admin may directly manage members. BD accounts cannot remove Family members. Transfer Family ownership before removing its current owner.</p>'):'')+
      box('👑 Registered Families',table(['Family','Owner','BD','Members','State','Action'],
        (data.families||[]).map(x=>[
          esc(x.name)+' · #'+esc(x.id),esc(x.owner_id),esc(x.bd_id),
          esc(x.member_count),esc(x.status)+' · BD '+(x.bd_active?'active':'inactive'),
          isSuper?'<button class="btn s" data-sh-fam-status="'+esc(x.id)+
            '" data-next="'+(x.status==='active'?'suspended':'active')+'">'+
            (x.status==='active'?'Suspend':'Reactivate')+'</button>'+
            '<button class="btn s" data-sh-fam-manage="'+esc(x.id)+'">Manage</button>':'—'])))+
      box('💼 BD Accounts',table(['BD ID','Name','Active','Can Grant','Admin Action'],
        (data.agents||[]).map(x=>[esc(x.public_id),esc(x.name),
          x.active?'Yes':'No',x.can_grant?'Yes':'No',
          isSuper?'<button class="btn s" data-sh-fam-bd-toggle="'+esc(x.public_id)+'" data-next="'+(x.active?'off':'on')+'">'+(x.active?'Remove BD':'Restore BD')+'</button>':'—'])))+
      box('💎 Crystal → Seller Transfer Requests',table(
        ['ID','From','Seller','Crystals','Status','Action'],
        (data.transfers||[]).map(x=>[
          esc(x.id),esc(x.sender_id),esc(x.seller_id),
          esc((Number(x.crystal_units||0)/10000).toLocaleString('en-US')),
          esc(x.status),
          isSuper&&x.status==='pending'?
            '<button class="btn s" data-sh-fam-approve="'+esc(x.id)+'">Approve</button>'+
            '<button class="btn s" data-sh-fam-reject="'+esc(x.id)+'">Reject</button>':'—'
        ])))+
      '<p id="sh-fam-admin-status" role="status" aria-live="polite"></p>'+
      '<div id="sh-fam-report-results"></div>';
    const ap=agencyData?.policy||{};
    const agencyBox=box('🏆 Agency / BD / Host Earnings Policy',
      !agencyData?'<p class="n">Agency service not connected: '+esc(agencyError)+
        '. Deploy migration 0059 with the Worker to enable live controls.</p>':
      '<p class="n">Real Host gifts → 100% diamonds. The separate Diamond Exchange editor is ' +
        'set to 100 diamonds → 40 coins by the new migration only if the old 100:70 rate was unchanged. ' +
        'Host salary, Agency and BD amounts are pending estimates, not wallet payments.</p>'+
      '<div class="sh-fam-cols">'+
      '<label>Host salary (4000 = 40%)<input id="sh-ag-host" type="number" min="0" max="8000" value="'+esc(ap.host_bps)+'"></label>'+
      '<label>Agency share (1000 = 10%)<input id="sh-ag-agency" type="number" min="0" max="5000" value="'+esc(ap.agency_bps)+'"></label>'+
      '<label>BD share (500 = 5%)<input id="sh-ag-bd" type="number" min="0" max="3000" value="'+esc(ap.bd_bps)+'"></label>'+
      '<label>Salary statement period<select id="sh-ag-period"><option value="daily">Daily</option>'+
      '<option value="weekly">Weekly</option><option value="monthly">Monthly</option></select></label>'+
      '<label><input id="sh-ag-enabled" type="checkbox" '+(ap.enabled?'checked':'')+'> Agency earnings active</label></div>'+
      '<p class="n">New policy applies only to future verified regular gifts. ' +
      'Current Room Reward and legacy Family Crystal ledgers stay separate. ' +
      'Admin verification is required before any real salary payout.</p>'+
      (isSuper?'<button class="btn" id="sh-ag-policy-save">Save Agency Policy</button>':'')+
      '<h4>Host role assignment</h4>'+table(['Agency ID','Host ID','Name','State'],
        (agencyData.hosts||[]).map(h=>[esc(h.family_id),esc(h.public_id),
          esc(h.name),h.active?'Active':'Inactive']))+
      (isSuper?'<div class="sh-fam-cols"><label>Agency / Family ID'+
        '<input id="sh-ag-family-id" type="number" min="1" placeholder="Family #"></label>'+
        '<label>Approved adult Host ID<input id="sh-ag-host-id" maxlength="8" inputmode="numeric"></label>'+
        '<label>Host status<select id="sh-ag-host-state"><option value="on">Active</option>'+
        '<option value="off">Deactivate</option></select></label></div>'+
        '<button class="btn" id="sh-ag-host-save">Save Host Role</button>':''));
    parent.querySelector('.sh-fam-cols')?.insertAdjacentHTML('beforeend',agencyBox);
    const selected=byId('sh-fam-period');
    if(selected)selected.value=p.settlement_mode||'monthly';
    if(agencyData&&byId('sh-ag-period'))byId('sh-ag-period').value=ap.settlement_mode||'weekly';
    const reload=()=>P.family();
    const trySave=async(method,route,payload,confirmation)=>{
      if(confirmation&&!window.confirm(confirmation))return;
      notice('Saving to verified D1…');
      try{await api(method,route,payload);notice('Saved ✓');await reload();}
      catch(error){notice('Not saved: '+error.message);}
    };
    byId('sh-ag-policy-save')?.addEventListener('click',()=>{
      const host=Number(byId('sh-ag-host').value),agency=Number(byId('sh-ag-agency').value),
        bd=Number(byId('sh-ag-bd').value);
      if(![host,agency,bd].every(Number.isSafeInteger)||host<0||agency<0||bd<0||
        host+agency+bd>10000)return notice('Agency shares must be whole basis points, total maximum 100%.');
      trySave('PATCH','agency/policy',{enabled:byId('sh-ag-enabled').checked,
        host_bps:host,agency_bps:agency,bd_bps:bd,
        settlement_mode:byId('sh-ag-period').value},
      'Apply Host / Agency / BD percentages to FUTURE gifts only?');
    });
    byId('sh-ag-host-save')?.addEventListener('click',()=>{
      const family=Number(byId('sh-ag-family-id').value),id=byId('sh-ag-host-id').value.trim(),
        active=byId('sh-ag-host-state').value==='on';
      if(!Number.isSafeInteger(family)||family<1||!/^[0-9]{8}$/.test(id))
        return notice('Enter a valid Agency ID and 8-digit Host ID.');
      trySave('POST','agency/hosts/assign',{agency_id:family,host_public_id:id,active},
        'Change Host role for '+id+'? They must already be an approved adult Agency member.');
    });
    parent.querySelectorAll('[data-fam-approve-creation]').forEach(button=>{
      button.onclick=()=>{
        const id=button.dataset.famApproveCreation;
        const bd=parent.querySelector('[data-fam-assign-bd="'+id+'"]')?.value?.trim()||'';
        if(!/^[0-9]{8}$/.test(bd))return notice('Enter an active BD 8-digit ID first.');
        trySave('POST','family/creation/requests/'+id+'/approve',{bd_public_id:bd},
          'Approve Family application #'+id+' and create the Family under its applicant?');
      };
    });
    parent.querySelectorAll('[data-fam-reject-creation]').forEach(button=>{
      button.onclick=()=>{
        const id=button.dataset.famRejectCreation;
        const reason=window.prompt('Optional reason for declining Family application #'+id,'');
        if(reason===null)return;
        trySave('POST','family/creation/requests/'+id+'/reject',{reason:reason.trim()},
          'Reject Family application #'+id+'?');
      };
    });
    byId('sh-fam-bd-save')?.addEventListener('click',()=>{
      const id=byId('sh-fam-bd-id').value.trim();
      if(!/^[0-9]{8}$/.test(id))return notice('Enter a verified 8-digit user ID');
      trySave('POST','family/bd',{
        public_id:id,active:byId('sh-fam-bd-active').checked,
        can_grant:byId('sh-fam-bd-grant').checked
      },'Update BD permission for '+id+'?');
    });
    byId('sh-fam-create')?.addEventListener('click',()=>{
      const owner=byId('sh-fam-create-owner').value.trim(),bd=byId('sh-fam-create-bd').value.trim();
      const name=byId('sh-fam-create-name').value.trim();
      if(!/^[0-9]{8}$/.test(owner)||!/^[0-9]{8}$/.test(bd)||name.length<3)
        return notice('Enter valid Owner ID, active BD ID and Family Name.');
      trySave('POST','family/create',{owner_public_id:owner,bd_public_id:bd,name,
        request_id:'admin:'+crypto.randomUUID()},'Create '+name+' for '+owner+'?');
    });
    const familySelection=()=>String(byId('sh-fam-manage-id')?.value||'').trim();
    const familyMember=()=>String(byId('sh-fam-manage-user')?.value||'').trim();
    const validFamily=()=>/^[1-9][0-9]{0,9}$/.test(familySelection());
    const validMember=()=>/^[0-9]{8}$/.test(familyMember());
    const viewFamilyRoster=async()=>{
      if(!validFamily())return notice('Enter a valid Family ID.');
      notice('Loading Family members…');
      try{
        const r=await api('GET','family/'+familySelection()+'/members');
        const list=r.members||[];
        byId('sh-fam-roster').innerHTML='<h4>'+esc(r.family.name)+' · '+list.length+' members</h4>'+
          table(['ID','Name','Role','Action'],list.map(m=>[
            esc(m.public_id),esc(m.name),esc(m.role),
            '<button class="btn s" data-sh-fam-select-member="'+esc(m.public_id)+'">Select</button>']));
        byId('sh-fam-roster').querySelectorAll('[data-sh-fam-select-member]').forEach(b=>
          b.onclick=()=>{byId('sh-fam-manage-user').value=b.dataset.shFamSelectMember;});
        notice('Member list loaded ✓');
      }catch(error){notice('Members unavailable: '+error.message);}
    };
    byId('sh-fam-load-members')?.addEventListener('click',viewFamilyRoster);
    const chosenMember=()=>validFamily()&&validMember();
    byId('sh-fam-member-add')?.addEventListener('click',()=>{
      if(!chosenMember())return notice('Enter Family ID and 8-digit User ID.');
      trySave('POST','family/'+familySelection()+'/members/add',{public_id:familyMember()},
        'Admin add user '+familyMember()+' directly to Family #'+familySelection()+'?');
    });
    byId('sh-fam-member-remove')?.addEventListener('click',()=>{
      if(!chosenMember())return notice('Enter Family ID and 8-digit User ID.');
      trySave('POST','family/'+familySelection()+'/members/'+familyMember()+'/remove',{},
        'Remove member '+familyMember()+' from Family #'+familySelection()+'? Historical earnings remain.');
    });
    byId('sh-fam-owner-transfer')?.addEventListener('click',()=>{
      if(!chosenMember())return notice('Select an existing Family member.');
      trySave('POST','family/'+familySelection()+'/owner',{owner_public_id:familyMember()},
        'Transfer Family ownership to '+familyMember()+'? This changes future Owner commissions.');
    });
    byId('sh-fam-bd-transfer')?.addEventListener('click',()=>{
      const bd=byId('sh-fam-manage-bd').value.trim();
      if(!validFamily()||!/^[0-9]{8}$/.test(bd))return notice('Enter Family ID and new active BD ID.');
      trySave('POST','family/'+familySelection()+'/bd',{bd_public_id:bd},
        'Change assigned BD for Family #'+familySelection()+'? Historical earnings remain.');
    });
    parent.querySelectorAll('[data-sh-fam-manage]').forEach(btn=>{
      btn.onclick=()=>{
        byId('sh-fam-manage-id').value=btn.dataset.shFamManage;
        viewFamilyRoster();
        byId('sh-fam-manage-id').scrollIntoView({behavior:'smooth',block:'center'});
      };
    });
    parent.querySelectorAll('[data-sh-fam-bd-toggle]').forEach(btn=>{
      btn.onclick=()=>{
        const id=btn.dataset.shFamBdToggle,active=btn.dataset.next==='on';
        trySave('POST','family/bd',{public_id:id,active,can_grant:active},
          (active?'Restore':'Remove')+' BD status for '+id+'? Family ownership and old commissions remain.');
      };
    });
    byId('sh-fam-policy-save')?.addEventListener('click',()=>{
      const bd=Number(byId('sh-fam-bd-bps').value),owner=Number(byId('sh-fam-owner-bps').value);
      if(!Number.isSafeInteger(bd)||!Number.isSafeInteger(owner)||bd+owner>2500)
        return notice('Commission values must be integers with a combined maximum 25%.');
      trySave('PATCH','family/policy',{
        enabled:byId('sh-fam-enabled').checked,
        conversion_enabled:byId('sh-fam-conversion').checked,
        bd_bps:bd,owner_bps:owner,settlement_mode:byId('sh-fam-period').value,
        max_members:Number(byId('sh-fam-max-members').value),
        coins_per_crystal:Number(byId('sh-fam-rate').value)
      },'Save these rules for FUTURE gifts? Existing Crystal entries do not change.');
    });
    parent.querySelectorAll('[data-sh-fam-approve],[data-sh-fam-reject]').forEach(btn=>{
      btn.onclick=()=>{
        const yes=btn.dataset.shFamApprove;
        const id=yes||btn.dataset.shFamReject;
        trySave('POST','family/transfers/'+id+'/'+(yes?'approve':'reject'),{},
          yes?'Approve conversion of verified Crystal to seller coin stock?':
              'Reject this Crystal transfer and release the reserved balance?');
      };
    });
    parent.querySelectorAll('[data-sh-fam-status]').forEach(button=>{
      button.onclick=()=>{
        const id=button.dataset.shFamStatus,status=button.dataset.next;
        trySave('POST','family/'+id+'/status',{status},
          (status==='suspended'?'Suspend':'Reactivate')+' Family #'+id+
          '? Suspended Families receive no new Gift commissions.');
      };
    });
    byId('sh-fam-sync')?.addEventListener('click',()=>trySave('POST','family/sheets/sync',{},
      'Sync the verified staging ledger to the linked Google Sheet now?'));
    for(const [id,period] of [['sh-fam-report-day','day'],['sh-fam-report-week','week'],['sh-fam-report-month','month']]){
      byId(id)?.addEventListener('click',async()=>{
        notice('Loading verified '+period+' entries…');
        try{
          const result=await api('GET','family/report?period='+period);
          const view=byId('sh-fam-report-results');
          if(!view)return;
          const list=result.rows||[];
          view.innerHTML=box(period==='day'?'Daily Commission Statement':period==='week'?'Weekly Commission Statement':'Monthly Commission Statement',
            '<p class="n">'+esc(result.activity?.gift_events||0)+' Family gift events ('+
            esc(result.activity?.gift_coins||0)+' coins of gifts). '+
            list.length+' earned Crystal commission entries. '+
            (result.truncated?'Result capped at 1000; export paginated data before final accounting.':'')+'</p>'+
            table(['Date','Family','Sender ID','Beneficiary ID','Type','Crystal'],
              list.slice(-100).reverse().map(x=>[
                esc(x.created_at),esc(x.family_name),esc(x.sender_id),
                esc(x.beneficiary_id),esc(x.kind),esc(x.crystal_units/10000)]))+
            '<button class="btn" id="sh-fam-csv">Download CSV Evidence</button>');
          byId('sh-fam-csv').onclick=()=>{
            const header=['ledger_id','timestamp_utc','family_id','family_name','gift_tx_id',
              'sender_id','beneficiary_id','kind','rate_bps','crystal_units'];
            const cell=v=>'"'+String(v==null?'':v).replace(/"/g,'""')+'"';
            const csv=[header.join(',')].concat(list.map(x=>[
              x.id,x.created_at,x.family_id,x.family_name,x.transaction_id,x.sender_id,
              x.beneficiary_id,x.kind,x.rate_bps,x.crystal_units].map(cell).join(','))).join('\r\n');
            const blob=new Blob([csv],{type:'text/csv;charset=utf-8'});
            const link=document.createElement('a');const url=URL.createObjectURL(blob);
            link.href=url;link.download='Sharika-Family-'+period+'-'+
              new Date().toISOString().slice(0,10)+'.csv';
            document.body.appendChild(link);link.click();link.remove();
            setTimeout(()=>URL.revokeObjectURL(url),1000);
          };
          notice('Report loaded ✓');
        }catch(error){notice('Report unavailable: '+error.message);}
      });
    }
  };

  // A permission-aware shortcut to the existing Family & BD module.
  // Sensitive Family and Google Sheets operations still require server-side roles.
  const verifiedFamilyDashboard=P.dash;
  P.dash=async function(){
    await verifiedFamilyDashboard();
    if(window.V!=='dash')return;
    const root=byId('pg');
    if(!root)return;
    if(role==='super'||role==='finance'){
      const shortcut=document.createElement('section');
      shortcut.className='card';
      shortcut.style.cssText='border:1px solid #d4ad59;background:linear-gradient(120deg,#35241a,#1b1526);margin-bottom:16px';
      shortcut.innerHTML='<h3>👑 BD · Agency · Host System</h3>'+
        '<p class="n">Family grants, 5% BD commission, Crystal ledger, weekly/monthly reports and Google Sheets Sync.</p>'+
        '<button type="button" class="btn" id="sh-open-family-admin">Open Family & BD System</button>';
      root.appendChild(shortcut);
      shortcut.querySelector('button').onclick=()=>{
        window.V='family';window.shell();
      };
    }
  };

  // The owner's existing standalone Admin Panel is the SINGLE control surface.
  // It calls the same Firebase-protected staging Worker, never the game website.
  P.privateCenter=async function(){
    const root=byId('pg');
    if(role!=='super'){
      root.innerHTML=card('Private Center','Only verified Super Admin may publish games or events.');
      return;
    }
    root.innerHTML=card('Private Center','Loading real publication permissions from Sharika staging…');
    let state;
    try{state=await api('GET','private-center/state');}
    catch(e){root.innerHTML=card('Private Center unavailable',e.message);return;}
    root.replaceChildren();
    const notice=document.createElement('section');notice.className='card';
    notice.innerHTML='<h3>🔐 Sharika Private Center</h3>'+
      '<p class="n">Users sign in ONCE through Sharika. Published games appear automatically; hidden items cannot be launched, even with a direct link. Existing games, account balances and accepted bets are preserved.</p>'+
      '<p class="n">This is your existing Admin Panel, not another admin website. Win Rate and RTP below save as DRAFTS ONLY; they never secretly change a running round.</p>';
    root.appendChild(notice);
    const current=new Map((state.items||[]).map(item=>[item.kind+':'+item.id,item]));
    function renderSection(kind,label,list){
      const panel=document.createElement('section');panel.className='card';
      const title=document.createElement('h3');title.textContent=label;panel.appendChild(title);
      const info=document.createElement('p');info.className='n';
      info.textContent='Published means visible to signed-in members. Hidden means unavailable in the app and private website.';
      panel.appendChild(info);
      const message=document.createElement('p');message.className='n';
      message.setAttribute('role','status');
      for(const item of list){
        const row=document.createElement('div');row.className='row';
        row.style.cssText='display:flex;gap:9px;align-items:center;justify-content:space-between;padding:8px 0;border-bottom:1px solid #ffffff25';
        const info=document.createElement('span');info.textContent=item.title+' · '+item.id;
        info.style.flex='1';
        const checkbox=document.createElement('input');checkbox.type='checkbox';
        checkbox.checked=!!item.published;
        checkbox.setAttribute('aria-label','Show '+item.title+' in Sharika app');
        const save=document.createElement('button');save.type='button';save.className='btn s';
        const ineligibleEvent=item.kind==='event'&&item.can_publish===false&&!item.published;
        const verifiedRankingIds=new Set(['rich','charm','room','games','recharge',
          'noble','lucky','cp','bd','agency','host']);
        const ineligibleRanking=item.kind==='ranking'&&!verifiedRankingIds.has(item.id)&&!item.published;
        const notReady=ineligibleEvent||ineligibleRanking;
        checkbox.disabled=notReady;
        save.disabled=notReady;
        save.textContent=notReady?'Not ready':'Save';
        if(ineligibleEvent)save.title='Publish the event status with a future end date before enabling member visibility.';
        if(ineligibleRanking)save.title='This leaderboard has no approved verified scoring source yet.';
        save.onclick=async()=>{
          const wanted=checkbox.checked;
          if(wanted===!!item.published){message.textContent='No change for '+item.title;return;}
          if(!window.confirm((wanted?'Publish ':'Hide ')+item.title+
              ' for Sharika users? This controls the private website and server APIs.')){
            checkbox.checked=!!item.published;return;
          }
          save.disabled=true;message.textContent='Saving to verified Cloudflare staging…';
          try{
            await api('PATCH','private-center/visibility',{
              kind:item.kind,id:item.id,published:wanted
            });
            item.published=wanted;
            current.set(item.kind+':'+item.id,item);
            message.textContent=item.title+(wanted?' published':' hidden')+' ✓';
          }catch(error){
            checkbox.checked=!!item.published;
            message.textContent='Change rejected: '+error.message;
          }finally{save.disabled=false;}
        };
        row.append(info,checkbox,save);panel.append(row);
      }
      if(!list.length){const empty=document.createElement('p');empty.className='n';
        empty.textContent='No items configured.';panel.append(empty);}
      panel.append(message);root.append(panel);
    }
    for(const [kind,title] of [['game','🎮 Game Visibility'],['ranking','🏆 Ranking Visibility'],
      ['module','✨ Events, Wallet, Gifts & Assets']]){
      renderSection(kind,title,(state.items||[]).filter(x=>x.kind===kind));
    }
    // Event-specific publish controls are independent of the event draft/published
    // lifecycle. An event is visible only when BOTH conditions allow it.
    const events=(state.events||[]).map(x=>({
      id:'event:'+x.id,kind:'event',title:x.title+' · '+x.status,
      published:!!current.get('event:event:'+x.id)?.published,
      can_publish:x.status==='published'&&Date.parse(x.ends_at)>Date.now()
    }));
    renderSection('event','🎊 Individual Event Visibility',events);
    const panel=document.createElement('section');panel.className='card';
    panel.innerHTML='<h3>🎲 Game Win Probability & RTP Proposals</h3>'+
      '<p class="n">Saving a draft does NOT apply it to live bets or previously accepted rounds. Each engine needs a reviewed rule version, accurate player disclosures and payout verification before activation.</p>'+
      '<label>Game<select id="sh-pc-odds-game" class="field"></select></label>'+
      '<div class="row">'+
      '<label>Win probability (%)<input id="sh-pc-odds-win" class="field" type="number" min="0" max="100" step="0.01" value="35"></label>'+
      '<label>Target RTP (%)<input id="sh-pc-odds-rtp" class="field" type="number" min="0" max="100" step="0.01" value="90"></label>'+
      '</div><button type="button" class="btn s" id="sh-pc-odds-save">Save Proposed Settings</button>'+
      '<p class="n" id="sh-pc-odds-message" role="status"></p>';
    root.append(panel);
    const select=byId('sh-pc-odds-game');
    for(const item of (state.items||[]).filter(x=>x.kind==='game')){
      const opt=document.createElement('option');opt.value=item.id;
      opt.textContent=item.title;select.append(opt);
    }
    const drafts=new Map((state.odds_drafts||[]).map(d=>[d.game_id,d]));
    function showSaved(){
      const draft=drafts.get(select.value);
      byId('sh-pc-odds-win').value=draft?String(draft.win_rate_basis_points/100):'35';
      byId('sh-pc-odds-rtp').value=draft?String(draft.target_rtp_basis_points/100):'90';
    }
    select.onchange=showSaved;showSaved();
    byId('sh-pc-odds-save').onclick=async()=>{
      const w=Number(byId('sh-pc-odds-win').value);
      const r=Number(byId('sh-pc-odds-rtp').value);
      const message=byId('sh-pc-odds-message');
      if(!Number.isFinite(w)||!Number.isFinite(r)||w<0||r<0||w>100||r>100){
        message.textContent='Win rate and RTP must be between 0 and 100 percent.';return;
      }
      const button=byId('sh-pc-odds-save');button.disabled=true;
      try{
        const body={game_id:select.value,win_rate_basis_points:Math.round(w*100),
          target_rtp_basis_points:Math.round(r*100),notes:'Awaiting verified engine integration'};
        const result=await api('PATCH','private-center/odds-draft',body);
        drafts.set(select.value,body);
        message.textContent=result.notice||'Draft saved. Not applied to running games.';
      }catch(e){message.textContent='Not saved: '+e.message;}
      finally{button.disabled=false;}
    };
  };

  const verifiedPages=new Set([
    'mod','operations','legal','family','dash','analytics','users','support','rooms','ledger','sellers','daily','events','premium','bonds','rech','money','store','md','gifts','cosmetics','luckyBox','coinEnvelope','profileDesigner','rank','audit','admins','system','banners','opening','levels','promo','themes','rr','games','privateCenter','winb','lucky','config','flags','push'
  ]);
  for(const entry of window.NAV||[]) {
    const key=entry[0];
    if(!key||verifiedPages.has(key))continue;
    P[key]=function(){
      const root=byId('pg');
      const label=entry[2]||key;
      const message=key==='rech'
        ?'Recharge requests are sent to the verified Support Inbox for manual checking. No automatic coins are credited.'
        :key==='money'
        ?'Verified diamond exchange rate: 100 diamonds = 70 coins. Package and rate editing are not yet enabled.'
        :'This module is not connected to the verified staging backend yet. Demo data and fake actions are disabled.';
      root.innerHTML=card(label,message);
      if(key==='rech'){
        const open=document.createElement('button');
        open.type='button';open.className='btn';open.textContent='Open verified Support Inbox';
        open.onclick=()=>openRecord('support',report.reporter_public_id);
        root.querySelector('.card')?.appendChild(open);
      }
    };
  }
  async function restore() {
    if (!session) {window.login();return;}
    try {await verifyAdmin();window.V='dash';window.shell();}
    catch (_) {save(null);window.login();}
  }
  restore();
})();
