/* Sharika Royal Golden room — layout-only enhancement for the existing room.
   Keep the original DOM IDs so Cloudflare/D1, LiveKit and staging adapters
   continue to own seat state, messaging, gifts, mic state and permissions. */
(function () {
  'use strict';
  const app = document.getElementById('app');
  if (!app || app.dataset.royalRoomMounted === 'true') return;
  app.dataset.royalRoomMounted = 'true';
  app.classList.add('sh-royal-room');

  const byId = id => document.getElementById(id);
  const sprite = name => {
    const element = document.createElement('span');
    element.className = 'sh-sprite sh-icon-' + name;
    element.setAttribute('aria-hidden', 'true');
    return element;
  };
  function refreshWallpaper() {
    const settings = window.S || {};
    // A room owner's custom background and HD remote theme take precedence.
    app.classList.toggle('sh-royal-wallpaper',
      !settings.bg && (settings.theme === 'mid' || settings.theme === 'gold'));
  }
  const oldApplyTheme = window.applyTheme;
  if (typeof oldApplyTheme === 'function') {
    window.applyTheme = function (...args) {
      const value = oldApplyTheme.apply(this, args);
      refreshWallpaper();
      return value;
    };
  }
  refreshWallpaper();

  // Seat zero remains an internal owner identity for the legacy transport.
  // It must never render as a dedicated microphone/"owner throne" seat.
  // Every visible seat is a normal, numbered mic seat (1..seat_count).
  byId('host')?.setAttribute('aria-hidden', 'true');

  const top = app.querySelector('.top');
  const roomInfo = byId('roomBtn');
  const oldSettingsEmoji = roomInfo?.querySelector(':scope > span:last-child');
  if (oldSettingsEmoji) oldSettingsEmoji.remove();
  // The room profile follows Exit, before the collapse control, giving its
  // verified cover/name a wide left-aligned touch target even on small phones.
  if (top && roomInfo && roomInfo.parentElement === top && top.children.length > 1)
    top.insertBefore(roomInfo, top.children[1]);
  const roomControls=document.createElement('div');
  roomControls.className='sh-room-live-controls';
  roomControls.hidden=true;
  const masthead=document.createElement('div');
  masthead.className='sh-room-masthead';
  const faces=document.createElement('div');
  faces.className='sh-room-faces';
  faces.setAttribute('aria-label','Members in this room');
  const count=document.createElement('button');
  count.className='sh-room-face-count';
  count.type='button';
  count.onclick=showMembers;
  masthead.append(faces,count);
  const rankRow=document.createElement('div');
  rankRow.className='sh-room-rank-row';
  const ranking=document.createElement('button');
  ranking.id='sh-room-rank-pill';
  ranking.className='sh-room-rank-button';
  ranking.type='button';
  ranking.textContent='🏆 Ranking ›';
  ranking.setAttribute('aria-label','Monthly room gift ranking');
  ranking.onclick=showRankings;
  rankRow.append(ranking);
  roomControls.append(masthead,rankRow);
  top?.after(roomControls);
  const settingsButton = document.createElement('button');
  settingsButton.type = 'button';
  settingsButton.className = 'sh-settings';
  settingsButton.setAttribute('aria-label', 'Room settings and themes');
  settingsButton.append(sprite('settings'));
  settingsButton.onclick = () => window.settings?.();
  top?.append(settingsButton);

  const stage = app.querySelector('.stage');
  const games = byId('bGame');
  if (games) {
    games.className = 'sh-games';
    games.setAttribute('aria-label', 'Open games');
  }

  // Move existing, wired controls. Do not clone buttons, as the staging
  // connection layer binds events by their original element IDs.
  const dock = app.querySelector('.dock');
  const input = dock?.querySelector('.inp');
  const row = dock?.querySelector('.irow');
  const inbox = byId('bMsg');
  const gifts = byId('bGift');
  const mic = byId('mic');
  const emoji = byId('emo');
  const photo = byId('imgBtn');
  if (!dock || !input || !row || !inbox || !gifts || !mic || !emoji || !games) return;

  const composer = document.createElement('div');
  composer.className = 'sh-composer';
  composer.append(input);
  composer.hidden = true;
  // The original .inp has just been moved into the detached composer.
  // document.getElementById cannot find descendants until it is reattached;
  // keeping the input reference here is required for Room Chat focus and IME.
  const text = input.querySelector('#txt');
  if (text) text.setAttribute('placeholder', 'Message in room…');
  const send = input.querySelector('#sendTxt');
  if (send) send.textContent = 'Send';
  // The original room still listens for visualViewport.resize and sets an
  // inline app height. CSS now overrides that legacy resize. Independently
  // keep the existing seat geometry and move ONLY the composer above Gboard.
  // Android WebViews differ in whether the parent iframe or its own visual
  // viewport shrinks, so listen to both and calculate the obscured bottom.
  if (text) {
    const seats = app.querySelector('.stage');
    // Freeze the actual pre-IME avatar geometry. Short Android WebViews can
    // cross a max-height breakpoint while Gboard opens, enlarging the owner
    // avatar and pushing the first seat downward.
    let pinnedAvatars = [];
    const releaseAvatarGeometry = () => {
      for (const pin of pinnedAvatars) {
        for (const prop of ['width', 'height']) {
          const previous = pin[prop];
          if (previous.value)
            pin.element.style.setProperty(prop, previous.value, previous.priority);
          else pin.element.style.removeProperty(prop);
        }
      }
      pinnedAvatars = [];
    };
    const pinAvatarGeometry = () => {
      releaseAvatarGeometry();
      for (const element of seats?.querySelectorAll('.av') || []) {
        const computed = window.getComputedStyle(element);
        const width = computed.width;
        const height = computed.height;
        if (!width || !height || width === 'auto' || height === 'auto') continue;
        const original = prop => ({ value:element.style.getPropertyValue(prop),
          priority:element.style.getPropertyPriority(prop) });
        pinnedAvatars.push({ element, width:original('width'), height:original('height') });
        element.style.setProperty('width',width,'important');
        element.style.setProperty('height',height,'important');
      }
    };
    let blurTask;
    let keyboardActive = false;
    let nativeImeOpen = false;
    let nativeImeInset = 0;
    let keepTopTask;
    let parentViewport;
    let parentWindow;
    try {
      parentWindow = window.parent !== window ? window.parent : null;
      parentViewport = parentWindow?.visualViewport;
    } catch (_) { /* Cross-origin preview: local viewport is sufficient. */ }

    const keyboardInset = () => {
      const view = window.visualViewport;
      const localBottom = view ? view.offsetTop + view.height : window.innerHeight;
      let inset = Math.max(0, window.innerHeight - localBottom);
      try {
        const frame = window.frameElement;
        if (frame && parentViewport) {
          const frameBottom = frame.getBoundingClientRect().bottom;
          const visibleBottom = parentViewport.offsetTop + parentViewport.height;
          inset = Math.max(inset, frameBottom - visibleBottom);
        }
      } catch (_) { /* The parent may be cross-origin outside Android. */ }
      // ADJUST_NOTHING does not shrink the WebView or visualViewport. Android
      // passes physical IME pixels; divide by the iframe's device pixel ratio
      // to get CSS pixels before positioning the fixed composer.
      return Math.max(nativeImeInset, 0, Math.round(inset));
    };

    const keepRoomAnchored = () => {
      if (!keyboardActive) return;
      // This restores legacy inline resizing without disturbing its handler
      // registration or the server-driven room state.
      app.style.removeProperty('height');
      app.style.setProperty('--sh-ime-inset', keyboardInset() + 'px');
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
      window.scrollTo(0, 0);
      try {
        parentWindow?.scrollTo(0, 0);
      } catch (_) { /* Room preview inside a foreign parent. */ }
    };
    const onFocus = () => {
      clearTimeout(blurTask);
      if (!keyboardActive && seats) {
        // Capture once *before* IME resize; the seat grid must not reflow to
        // fit the keyboard or jump when its input becomes visible.
        pinAvatarGeometry();
        const measured = Math.ceil(seats.getBoundingClientRect().height);
        if (measured > 0) app.style.setProperty('--sh-seat-height', measured + 'px');
      }
      keyboardActive = true;
      app.classList.add('sh-keyboard-open');
      keepRoomAnchored();
      requestAnimationFrame(keepRoomAnchored);
      clearTimeout(keepTopTask);
      keepTopTask = setTimeout(keepRoomAnchored, 220);
    };
    const onBlur = (forceClose = false) => {
      clearTimeout(blurTask);
      blurTask = setTimeout(() => {
        if (forceClose || (!nativeImeOpen &&
            document.activeElement?.id !== 'txt' && keyboardInset() < 90)) {
          keyboardActive = false;
          app.classList.remove('sh-keyboard-open');
          releaseAvatarGeometry();
          app.style.removeProperty('--sh-seat-height');
          app.style.removeProperty('--sh-ime-inset');
          app.style.removeProperty('height');
        }
      }, 180);
    };
    // Never relocate the composer on pointerdown. Moving its hitbox before
    // Android dispatches focus cancels the tap, so Gboard never opens.
    // Focusin fires on the live input even if the connection layer rebinds it.
    document.addEventListener('focusin', event => {
      if (event.target?.id === 'txt') onFocus();
    }, true);
    document.addEventListener('focusout', event => {
      if (event.target?.id === 'txt') onBlur();
    }, true);
    const onViewportResize = () => {
      if (document.activeElement?.id === 'txt' && !keyboardActive) onFocus();
      if (keyboardActive) {
        keepRoomAnchored();
        requestAnimationFrame(keepRoomAnchored);
      }
    };
    window.visualViewport?.addEventListener('resize', onViewportResize);
    parentViewport?.addEventListener('resize', onViewportResize);
    window.addEventListener('resize', onViewportResize);
    // Native Android WindowInsets is an independent keyboard visibility
    // signal. It also fires when a WebView inside srcdoc misses focusin.
    window.SharikaRoyalKeyboard = Object.freeze({
      setNativeIme(visible, physicalInsetPx = 0) {
        nativeImeOpen = !!visible;
        // Some Android keyboards draw a suggestions/voice toolbar above the
        // area reported by Type.ime(). Leave clearance for that toolbar so
        // the entire composer remains touchable, not hidden under Gboard.
        nativeImeInset = nativeImeOpen ? Math.max(0, Math.round(
          Number(physicalInsetPx || 0) / (window.devicePixelRatio || 1))) + 56 : 0;
        if (nativeImeOpen) onFocus();
        else onBlur(true);
      }
    });
  }

  const toolRow = document.createElement('div');
  toolRow.className = 'sh-tools';
  function addTool(button, icon, label) {
    const wrapper = document.createElement('div');
    wrapper.className = 'sh-tool';
    button.setAttribute('aria-label', label);
    button.replaceChildren(sprite(icon));
    const caption = document.createElement('span');
    caption.textContent = label;
    wrapper.append(button, caption);
    toolRow.append(wrapper);
    return button;
  }
  const chatToggle=document.createElement('button');
  chatToggle.type='button';chatToggle.id='sh-chat-toggle';
  chatToggle.setAttribute('aria-expanded','false');
  chatToggle.setAttribute('aria-controls','sh-room-composer');
  composer.id='sh-room-composer';
  chatToggle.onclick=()=>{
    const opening=composer.hidden;
    composer.hidden=!opening;
    chatToggle.setAttribute('aria-expanded',String(opening));
    if(opening)text?.focus();
    else text?.blur();
  };
  addTool(chatToggle,'chat','Room Chat');
  mic.classList.remove('sh-mic-floating');
  addTool(mic,'mic','Mic');
  addTool(emoji,'emoji','Emoji');
  addTool(inbox,'dm','Private DM');

  const box=document.createElement('button');
  box.type = 'button';
  box.id = 'sh-lucky-box';
  box.className='sh-room-side-box';
  box.setAttribute('aria-label','Open Lucky Box');
  box.append(sprite('box'));
  box.onclick = () => {
    const api=window.parent?.SharikaLuckyBox;
    if(typeof api?.open==='function')api.open();
    else window.toast?.('Free Lucky Box needs the latest Sharika app');
  };
  gifts.classList.add('sh-room-side-gift');
  gifts.setAttribute('aria-label','Send gift');
  gifts.replaceChildren(sprite('gift'));
  gifts.addEventListener('click', () => { window.gtab = 0; }, { capture: true });

  const menuButton = addTool(document.createElement('button'), 'menu', 'Menu');
  menuButton.type = 'button';
  menuButton.id = 'sh-room-menu';
  menuButton.setAttribute('aria-expanded', 'false');
  menuButton.setAttribute('aria-controls', 'sh-room-menu-panel');
  addTool(games,'games','Games');
  games.title='Games';

  // The microphone stays the original, externally managed mic button.
  mic.setAttribute('aria-label', 'Mute or unmute microphone');

  const menuPanel = document.createElement('section');
  menuPanel.className = 'sh-menu-panel';
  menuPanel.id = 'sh-room-menu-panel';
  menuPanel.setAttribute('aria-label', 'Room tools');
  const heading = document.createElement('h3');
  heading.textContent = 'Royal Room Tools';
  const menuGrid = document.createElement('div');
  menuGrid.className = 'sh-menu-grid';
  menuPanel.append(heading, menuGrid);
  function menuItem(label, handler) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.onclick = () => {
      closeMenu();
      handler();
    };
    menuGrid.append(button);
  }
  function closeMenu() {
    menuPanel.classList.remove('on');
    menuButton.setAttribute('aria-expanded', 'false');
  }
  menuButton.onclick = () => {
    const opening = !menuPanel.classList.contains('on');
    menuPanel.classList.toggle('on', opening);
    menuButton.setAttribute('aria-expanded', String(opening));
  };
  document.addEventListener('pointerdown', event => {
    if (!menuPanel.contains(event.target) && !menuButton.contains(event.target))
      closeMenu();
  });

  // The authenticated Android bridge owns shared playback and permissions.
  // Never claim a local-only <audio> element is audible to other members.
  function musicSheet() {
    const music=window.parent?.SharikaRoomMusic;
    if(music&&typeof music.open==='function')music.open();
    else window.toast?.('Update Sharika to use shared room music');
  }
  menuItem('🎵 Music', musicSheet);
  menuItem('🎮 Games', () => games?.click());
  menuItem('🔊 Audio', musicSheet);
  menuItem('✨ Effects', () => {
    window.toast?.('Voice effects need an enabled audio processing service');
  });
  menuItem('🎨 Theme', () => window.themeSheet?.());
  menuItem('🪑 Seats', () => window.seatSet?.());
  menuItem('🔒 Room Lock', () => window.roomLockSheet?.());
  menuItem('⚙️ Settings', () => window.settings?.());
  menuItem('👑 Owner tools', () => byId('bOwn')?.click());
  menuItem('🖼️ Photo', () => photo?.click());
  menuItem('📣 Announcement', () => editAnnouncement());

  // Reference-room tools: preserve original wired handlers; do not simulate
  // unimplemented money/PK/game transactions on the client.
  (function installReferenceRoomTools() {
    menuPanel.classList.add('sh-reference-room-tools');
    heading.textContent = 'Room Tools';
    const original = Array.from(menuGrid.querySelectorAll('button'));
    const originalAction = label => {
      const control = original.find(button => button.textContent.includes(label));
      if (control) control.click();
      else window.toast?.(label + ' is not available in this build');
    };
    menuGrid.replaceChildren();
    function section(name) {
      const node = document.createElement('section');
      node.className = 'sh-reference-tool-section';
      const heading = document.createElement('h4');
      heading.textContent = name;
      const grid = document.createElement('div');
      grid.className = 'sh-reference-tool-grid';
      node.append(heading, grid);
      menuGrid.append(node);
      return grid;
    }
    function item(grid, label, icon, handler, detail) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'sh-reference-tool';
      button.setAttribute('aria-label', label + (handler ? '' : ' — not available'));
      const picture = document.createElement('span');
      picture.className = 'sh-reference-tool-icon';
      picture.setAttribute('aria-hidden', 'true');
      picture.textContent = icon;
      const title = document.createElement('span');
      title.className = 'sh-reference-tool-title';
      title.textContent = label;
      button.append(picture, title);
      if (detail) {
        const hint = document.createElement('small');
        hint.textContent = detail;
        button.append(hint);
      }
      if (!handler) {
        button.disabled = true;
        button.classList.add('sh-reference-unavailable');
        button.title = label + ' needs a verified server-backed feature';
      } else {
        button.onclick = () => {
          closeMenu();
          handler();
        };
      }
      grid.append(button);
    }
    // These panels use authenticated, shared room state. A result seen here
    // was authored by the server, never simulated with Math.random().
    function openVerifiedRoomTool(kind,title){
      const v=premiumState.room;
      if(!v||!canShow()||typeof v.loadRoomTool!=='function'||
         typeof v.sendRoomTool!=='function'){
        window.toast?.('Update Sharika to use verified Room Tools');return;
      }
      window.open('<div class="sh-premium-sheet sh-room-tool-panel">'+
        '<h3 id="sh-rt-heading"></h3>'+
        '<p id="sh-rt-result" role="status">Loading verified room state…</p>'+
        '<div id="sh-rt-controls"></div>'+
        '<p class="sh-footnote">Shared room results · Virtual entertainment only · No coin stakes or cash prizes</p>'+
        '</div>');
      const root=document.querySelector('#sheet .sh-room-tool-panel');
      if(!root)return;
      root.querySelector('#sh-rt-heading').textContent=title;
      const result=root.querySelector('#sh-rt-result');
      const controls=root.querySelector('#sh-rt-controls');
      controls.style.cssText='display:flex;flex-wrap:wrap;justify-content:center;gap:9px;padding:14px 0';
      const readOnly=kind==='gift-count';
      const actionDefs=kind==='counter'?[
        ['Add +1',{action:'increase'}],['Subtract −1',{action:'decrease'}],
        ['Reset',{action:'reset'}]
      ]:kind==='dice'?[['Roll Dice',{}]]:
        kind==='number'?[['Draw Number',{}]]:
        kind==='wheel'?[['Spin Wheel',{}]]:
        kind==='smash-eggs'?[['Smash Egg',{}]]:
        kind==='rps'?[
          ['Rock',{choice:'rock'}],['Paper',{choice:'paper'}],
          ['Scissors',{choice:'scissors'}]
        ]:kind==='clean-text'?[['Clear Room Chat',{}]]:[];
      let busy=false,request=0,interval=null;
      function render(data){
        if(!root.isConnected||premiumState.room?.roomId!==v.roomId)return;
        if(kind==='gift-count'){
          result.textContent='Total gifts: '+Number(data.gifts||0).toLocaleString('en-US')+
            '\nGift events: '+Number(data.events||0).toLocaleString('en-US')+
            '\nCoins gifted: '+Number(data.coins||0).toLocaleString('en-US')+
            '\nGifts in last 7 days: '+Number(data.last_seven_days||0).toLocaleString('en-US');
          return;
        }
        if(kind==='clean-text'){
          result.textContent='Only the room Owner or Room Admin can clear the current room chat.';
          return;
        }
        const s=data.state;
        if(!s){result.textContent='No shared result yet.';return;}
        if(kind==='pk'||kind==='mic-pk'){
          const remaining=Math.max(0,Math.ceil((s.ends_at_ms-Number(data.server_time_ms||Date.now()))/1000));
          result.textContent=s.left.name+' (ID '+s.left.id+') · '+
            Number(s.left_score||0).toLocaleString('en-US')+' coins\nVS\n'+
            s.right.name+' (ID '+s.right.id+') · '+
            Number(s.right_score||0).toLocaleString('en-US')+' coins\n'+
            (s.ended?(s.winner_public_id==='draw'?'Tie game':
              'Winner ID '+s.winner_public_id):'Time remaining: '+remaining+' seconds')+
            '\nVerified gifts received during this PK.';
        }
        else if(kind==='counter')result.textContent='Room counter: '+String(s.count||0);
        else if(kind==='rps'){
          if(s.result){
            const p=s.result.players||[];
            result.textContent=p.map(x=>x.name+' chose '+x.choice).join('\n')+
              '\n'+(s.result.winner_public_id==='draw'?'Draw':
                'Winner ID '+s.result.winner_public_id);
          }else result.textContent=(s.players||[]).map(x=>x.name+' joined').join(', ')+
            '\nWaiting for another player to choose privately.';
        }else result.textContent=String(s.actor_name||'Member')+' · '+
          (kind==='dice'?'Dice: ':kind==='number'?'Number: ':
           kind==='wheel'?'Wheel: ':'Egg: ')+String(s.value);
      }
      async function refresh(){
        const token=++request;
        const data=await v.loadRoomTool(kind);
        if(token===request&&root.isConnected)render(data);
      }
      if(kind==='pk'||kind==='mic-pk'){
        const members=v.members.filter(p=>p.publicId&&
          (kind!=='mic-pk'||Number.isInteger(p.seatNo)&&p.seatNo>0));
        const selectors=[];
        for(const position of ['First player','Second player']){
          const group=document.createElement('label');
          group.style.cssText='display:flex;flex-direction:column;gap:6px;width:100%';
          group.textContent=position;
          const select=document.createElement('select');
          select.style.cssText='padding:10px;border-radius:9px;background:#26153f;color:white';
          for(const person of members){
            const opt=document.createElement('option');
            opt.value=String(person.publicId);opt.textContent=person.name+' · '+person.displayId;
            select.appendChild(opt);
          }
          selectors.push(select);group.append(select);controls.append(group);
        }
        if(selectors[1]&&selectors[1].options.length>1)selectors[1].selectedIndex=1;
        const start=document.createElement('button');
        start.type='button';start.className='big';
        start.textContent='Start 3-minute gift PK';
        start.hidden=!v.isModerator;
        start.disabled=members.length<2;
        start.onclick=async()=>{
          const left_id=selectors[0]?.value,right_id=selectors[1]?.value;
          if(!left_id||!right_id||left_id===right_id){
            result.textContent='Choose two different verified members';return;
          }
          start.disabled=true;
          try{render(await v.sendRoomTool(kind,{action:'start',left_id,right_id}));}
          catch(error){result.textContent='PK could not start: '+String(error?.message||error);}
          finally{start.disabled=members.length<2;}
        };
        controls.append(start);
      }
      const buttons=[];
      for(const [label,payload] of actionDefs){
        // The owner can modify a room-wide counter or clear the transcript.
        if((kind==='counter'||kind==='clean-text')&&!v.isModerator)continue;
        const b=document.createElement('button');
        b.type='button';b.textContent=label;b.className='big';
        b.style.cssText='flex:1 1 105px;min-width:90px;max-width:180px;font-size:14px';
        b.onclick=async()=>{
          if(busy||!canShow())return;
          if(kind==='clean-text'&&!window.confirm(
            'Clear this room chat for all connected members?'))return;
          busy=true;buttons.forEach(x=>x.disabled=true);
          try{
            const data=await v.sendRoomTool(kind,payload);
            if(kind==='clean-text'){
              result.textContent='Room chat cleared for connected members.';
            }else render(data);
          }catch(error){result.textContent='Room tool unavailable: '+
            String(error?.message||error);}
          finally{busy=false;buttons.forEach(x=>x.disabled=false);}
        };
        buttons.push(b);controls.append(b);
      }
      if(!readOnly&&kind!=='clean-text'&&kind!=='pk'&&kind!=='mic-pk'&&!buttons.length)
        result.textContent='Owner permission required.';
      if(kind==='clean-text'){
        // This action is POST-only: never fetch a GET endpoint that returns 405.
        result.textContent=v.isModerator?
          'Clear the shared chat for everyone in this room?':
          'Only the room Owner or Room Admin can clear the chat.';
      }else refresh().catch(error=>{if(root.isConnected)result.textContent=
        'Room tool unavailable: '+String(error?.message||error);});
      // A closed sheet or a switched room never continues polling.
      if(!['gift-count','clean-text'].includes(kind)){
        interval=setInterval(()=>{
          if(!root.isConnected||!canShow()||premiumState.room?.roomId!==v.roomId){
            clearInterval(interval);return;
          }
          refresh().catch(()=>{});
        },2500);
      }
    }

    function openVisualEffectTool(kind,title){
      const v=premiumState.room;
      if(!v||!canShow()||typeof v.setRoomVisualEffect!=='function'){
        window.toast?.('Update Sharika to use visual effect controls');return;
      }
      window.open('<div class="sh-premium-sheet">'+
        '<h3 id="sh-room-visual-title"></h3>'+
        '<p id="sh-room-visual-state" role="status"></p>'+
        '<button type="button" id="sh-room-visual-toggle" class="big"></button>'+
        '<p class="sh-footnote">This setting affects visual overlays on your device only. Verified gifts, coins, chat and room entry remain unchanged.</p></div>');
      const heading=document.getElementById('sh-room-visual-title');
      const state=document.getElementById('sh-room-visual-state');
      const button=document.getElementById('sh-room-visual-toggle');
      if(!heading||!state||!button)return;
      heading.textContent=title;
      let enabled=kind==='gift'?v.giftOverlayEnabled!==false:v.entryOverlayEnabled!==false;
      function draw(){
        state.textContent=enabled?'Visual effects are shown.':'Visual effects are hidden on this phone.';
        button.textContent=enabled?'Hide Effects':'Show Effects';
        button.setAttribute('aria-pressed',String(enabled));
      }
      button.onclick=()=>{
        enabled=v.setRoomVisualEffect(kind,!enabled);
        if(kind==='gift')v.giftOverlayEnabled=enabled;
        else v.entryOverlayEnabled=enabled;
        draw();
      };
      draw();
    }

    // Reference-inspired Red Envelope: pink/coral card, gold icon groups,
    // segmented mode, quantity chips and a separate, truthful help overlay.
    // The server remains the only source of packet claims and practice points.
    function openRoyalEnvelope(){
      const v=premiumState.room;
      if(!v||!canShow()||!v.loadRoomTool||!v.sendRoomTool)return;
      if(!document.getElementById('sh-packet-reference-css')){
        const style=document.createElement('style');
        style.id='sh-packet-reference-css';
        style.textContent=[
          '#sheet:has(.sh-envelope-page){height:min(78dvh,750px);max-height:78dvh;',
          'padding:0;border-radius:28px 28px 0 0;overflow:hidden}',
          '.sh-envelope-page{height:100%;overflow-y:auto;box-sizing:border-box;',
          'background:linear-gradient(180deg,#ff4c80 0%,#ffc5a0 40%,#ffaaaa 70%,#fb617a);',
          'color:#fff;font-family:system-ui,sans-serif;padding:14px 15px 22px;',
          'position:relative;font-size:14px;overscroll-behavior:contain}',
          '.sh-envelope-page *{box-sizing:border-box}',
          '.sh-envelope-top{display:flex;justify-content:space-between;align-items:center;',
          'font-size:17px;font-weight:800;gap:9px;position:relative;z-index:1}',
          '.sh-envelope-help{width:36px;height:36px;border-radius:50%;background:#fff;',
          'color:#e94787;border:2px solid #ffd7e4;font-size:22px;font-weight:900}',
          '.sh-envelope-art{text-align:center;font-size:66px;line-height:1.05;',
          'filter:drop-shadow(0 10px 9px #c83366a0);margin:2px 0 6px}',
          '.sh-envelope-policy{text-align:center;font-size:10px;font-weight:800;',
          'border-radius:20px;background:#ad2f64a8;padding:6px 10px;margin:5px 0 12px}',
          '.sh-envelope-mode{display:grid;grid-template-columns:1fr 1fr;',
          'border:2px solid #fff8f4;border-radius:28px;overflow:hidden;',
          'margin:9px 0 11px;background:#a92c67bb}',
          '.sh-envelope-page .sh-envelope-mode button{border:0;color:#fff;',
          'background:transparent;padding:11px 5px;font:700 17px system-ui}',
          '.sh-envelope-page .sh-envelope-mode button[aria-pressed=true]{',
          'background:linear-gradient(180deg,#ff7799,#fff1a2);color:#8b2258}',
          '.sh-envelope-values{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));',
          'gap:8px;margin:7px 0 12px}',
          '.sh-envelope-page .sh-envelope-value{border:2px solid #f0b8c4;',
          'border-radius:14px;background:#dda58fb0;color:white;',
          'padding:9px 2px;min-width:0;font-size:13px;font-weight:700}',
          '.sh-envelope-page .sh-envelope-value[aria-pressed=true]{',
          'border-color:white;background:#f68883e8;box-shadow:0 1px 7px #fff8}',
          '.sh-envelope-value .sh-envelope-coins{display:block;color:#ffd44c;',
          'text-shadow:0 1px 2px #a35c0d,0 2px 4px #6b331e;',
          'font-size:22px;height:31px;letter-spacing:-9px;padding-right:8px}',
          '.sh-envelope-field{display:block;min-width:0;position:relative}',
          '.sh-envelope-label{font-weight:800;font-size:15px;display:block;',
          'margin:11px 0 6px;text-shadow:0 1px 2px #9d4974}',
          '.sh-envelope-page input{width:100%;border:2px solid #fff8ed;',
          'background:#ffa5a0a3;border-radius:14px;padding:12px 13px;',
          'color:white;min-height:48px;font:600 15px system-ui}',
          '.sh-envelope-page input::placeholder{color:#fff4ed}',
          '.sh-envelope-recipients{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));',
          'gap:8px;margin:8px 0 10px}',
          '.sh-envelope-page .sh-envelope-recipient{border-radius:13px;',
          'border:2px solid #c9949c;background:#c99886a3;color:white;',
          'padding:11px 2px;font:700 14px system-ui}',
          '.sh-envelope-page .sh-envelope-recipient[aria-pressed=true]{',
          'border-color:#fff6ea;background:#f87f80}',
          '.sh-envelope-total{display:flex;gap:10px;align-items:center;',
          'justify-content:space-between;margin-top:13px}',
          '.sh-envelope-total div{font-size:13px;line-height:1.8}',
          '.sh-envelope-total b{font-size:16px;color:white}',
          '.sh-envelope-page .sh-envelope-send{border-radius:99px;',
          'border:2px solid #fff6e3;background:linear-gradient(#f4b1be,#fff1b4);',
          'color:#9f3262;font:900 16px system-ui;min-height:48px;',
          'padding:8px 22px;min-width:116px;box-shadow:0 3px 10px #e0628499}',
          '.sh-envelope-page .sh-envelope-send:disabled{opacity:.45;filter:grayscale(.5)}',
          '.sh-envelope-status{white-space:pre-line;text-align:center;',
          'padding:9px;border-radius:13px;background:#b52d66a6;',
          'font-size:12px;margin:8px 0;line-height:1.4}',
          '.sh-envelope-claimants{border-radius:16px;background:#d9437795;',
          'padding:10px;margin-top:10px;min-height:53px}',
          '.sh-envelope-claimants h4{margin:0 0 7px;color:#fff4b7}',
          '.sh-envelope-player{display:flex;align-items:center;gap:7px;',
          'border-bottom:1px solid #ffd2d477;padding:5px 2px;font-size:12px}',
          '.sh-envelope-player span{flex:1;min-width:0}',
          '.sh-envelope-page [hidden]{display:none!important}',
          '.sh-envelope-info{position:absolute;inset:0;background:#c52ceb;',
          'z-index:20;border-radius:25px;padding:18px 19px;',
          'min-height:100%;font-size:14px;line-height:1.65}',
          '.sh-envelope-info h3{text-align:center;margin:0 0 16px;font-size:23px}',
          '.sh-envelope-page .sh-envelope-info-close{float:right;border:1px solid white;',
          'background:transparent;color:white;border-radius:50%;font-size:20px;',
          'width:38px;height:38px}',
          '@media(max-width:360px){.sh-envelope-values{gap:4px}',
          '.sh-envelope-value .sh-envelope-coins{font-size:18px}}'
        ].join('');
        document.head.appendChild(style);
      }
      window.open('<div class="sh-envelope-page" role="dialog" aria-label="Red Envelope">'+
        '<header class="sh-envelope-top"><span>Red Envelope · Practice</span>'+
        '<button type="button" class="sh-envelope-help" aria-label="Instructions">?</button></header>'+
        '<div class="sh-envelope-art" aria-hidden="true">🧧</div>'+
        '<p class="sh-envelope-policy">FREE PRACTICE · No wallet debit or cash prizes</p>'+
        '<nav class="sh-envelope-mode" aria-label="Packet mode"></nav>'+
        '<div class="sh-envelope-values" aria-label="Practice point amounts"></div>'+
        '<label class="sh-envelope-field"><span class="sh-envelope-label">Custom quantity (500–1,000,000)</span>'+
        '<input id="sh-envelope-custom" type="number" inputmode="numeric" min="500" max="1000000" placeholder="Custom quantity, not less than 500"></label>'+
        '<span class="sh-envelope-label">Number of Recipients</span>'+
        '<div class="sh-envelope-recipients" aria-label="Recipient count"></div>'+
        '<label class="sh-envelope-field"><span class="sh-envelope-label">Say something</span>'+
        '<input id="sh-envelope-note" maxlength="80" placeholder="Good luck!"></label>'+
        '<section class="sh-envelope-total"><div><b id="sh-envelope-summary">Total Value: 1500</b>'+
        '<div>FREE practice points · No transfer</div></div>'+
        '<button class="sh-envelope-send" type="button">Send Packet</button></section>'+
        '<div class="sh-envelope-status" role="status">Loading verified room packet…</div>'+
        '<section class="sh-envelope-claimants"><h4>Packet Recipients</h4>'+
        '<div class="sh-envelope-player-list">No participants yet</div></section>'+
        '<div class="sh-envelope-info" hidden><button type="button" class="sh-envelope-info-close" '+
        'aria-label="Close instructions">×</button><h3>Instructions</h3>'+
        '<p>1. Send a free practice Red Envelope in this voice room. Other online rooms can tap the announcement to join this room.</p>'+
        '<p>2. Choose Random or Ordinary and up to 20 recipients. An authenticated member may claim once, except the sender.</p>'+
        '<p>3. A claim is shown to online users across Sharika with the verified member name and practice points.</p>'+
        '<p>4. Any unclaimed practice points expire after one hour. No wallet debit, coin refund or cash prize is involved.</p></div>'+
        '</div>');
      const root=document.querySelector('#sheet .sh-envelope-page');
      if(!root)return;
      const modePanel=root.querySelector('.sh-envelope-mode');
      const values=root.querySelector('.sh-envelope-values');
      const countPanel=root.querySelector('.sh-envelope-recipients');
      const custom=root.querySelector('#sh-envelope-custom');
      const note=root.querySelector('#sh-envelope-note');
      const total=root.querySelector('#sh-envelope-summary');
      const status=root.querySelector('.sh-envelope-status');
      const list=root.querySelector('.sh-envelope-player-list');
      const send=root.querySelector('.sh-envelope-send');
      const help=root.querySelector('.sh-envelope-info');
      root.querySelector('.sh-envelope-help').onclick=()=>{help.hidden=false;};
      root.querySelector('.sh-envelope-info-close').onclick=()=>{help.hidden=true;};
      let packetMode='random',amount=1500,recipients=10,latest=null;
      let pending=null,busy=false,requestNo=0;
      const coinChoices=[1500,5000,8000,15000];
      const counts=[10,15,20,'custom'];
      let amountButtons=[],countButtons=[],modeButtons=[];
      function updateValues(){
        const actual=custom.value.trim()?Number(custom.value):amount;
        const number=Number.isSafeInteger(actual)?actual:0;
        total.textContent='Total Value: '+number.toLocaleString('en-US');
        for(const [value,button] of amountButtons)
          button.setAttribute('aria-pressed',String(!custom.value&&amount===value));
        for(const [value,button] of countButtons)
          button.setAttribute('aria-pressed',String(recipients===value));
        for(const [value,button] of modeButtons)
          button.setAttribute('aria-pressed',String(packetMode===value));
      }
      for(const [value,label] of [['random','Random'],['ordinary','Ordinary']]){
        const button=document.createElement('button');button.type='button';button.textContent=label;
        button.onclick=()=>{packetMode=value;updateValues();};
        modePanel.append(button);modeButtons.push([value,button]);
      }
      for(let i=0;i<coinChoices.length;i++){
        const value=coinChoices[i];
        const button=document.createElement('button');button.type='button';
        button.className='sh-envelope-value';
        const icon=document.createElement('span');icon.className='sh-envelope-coins';
        icon.textContent=['🪙','🪙🪙','🪙🪙🪙','🪙🪙🪙🪙'][i];
        const name=document.createElement('span');name.textContent=value.toLocaleString('en-US');
        button.append(icon,name);
        button.onclick=()=>{amount=value;custom.value='';updateValues();};
        values.append(button);amountButtons.push([value,button]);
      }
      for(const value of counts){
        const button=document.createElement('button');button.type='button';
        button.className='sh-envelope-recipient';button.textContent=String(value);
        button.onclick=()=>{
          if(value==='custom'){
            const input=window.prompt('Recipients (1–20)',String(
              typeof recipients==='number'?recipients:10));
            if(input===null)return;
            const parsed=Number(input);
            if(!Number.isSafeInteger(parsed)||parsed<1||parsed>20){
              status.textContent='Recipients must be between 1 and 20.';return;
            }
            recipients=parsed;
          }else recipients=value;
          countButtons.forEach(([v,b])=>b.setAttribute('aria-pressed',
            String(v===value)));
          updateValues();
        };
        countPanel.append(button);countButtons.push([value,button]);
      }
      custom.addEventListener('input',updateValues);
      function render(){
        if(!root.isConnected||premiumState.room?.roomId!==v.roomId)return;
        const row=latest?.state;
        const clock=Number(latest?.server_time_ms)||Date.now();
        const active=!!row&&row.phase==='active'&&row.expires_at_ms>clock&&
          row.players.length<row.recipient_count;
        const claimed=row?.players?.reduce((n,p)=>n+Number(p.points||0),0)||0;
        status.textContent=row?('Red Envelope · '+(row.mode==='random'?'Random':'Ordinary')+
          ' · '+row.players.length+'/'+row.recipient_count+' claims\n'+
          claimed+'/'+row.amount+' practice points · '+
          (active?Math.ceil((row.expires_at_ms-clock)/60000)+' min remaining':'Closed')):
          'Send a free practice packet to this room.';
        list.replaceChildren();
        if(!row?.players?.length)list.textContent='No participants yet';
        else for(const person of row.players){
          const line=document.createElement('div');line.className='sh-envelope-player';
          const label=document.createElement('span');
          label.textContent=String(person.name||'Member')+' · ID '+person.id;
          const points=document.createElement('strong');
          points.textContent=Number(person.points||0).toLocaleString('en-US')+' pts';
          line.append(label,points);list.append(line);
        }
        const claimedByMe=!!row?.players?.some(p=>p.id===v.selfPublicId);
        const canClaim=active&&row.owner?.id!==v.selfPublicId&&!claimedByMe;
        send.textContent=canClaim?'Open Packet':active?'Packet Active':'Send Packet';
        send.disabled=busy||(active&&!canClaim);
        const editable=!active&&!busy;
        custom.disabled=!editable;note.disabled=!editable;
        [...modePanel.children,...values.children,...countPanel.children].forEach(
          button=>button.disabled=!editable);
      }
      async function transact(){
        if(busy)return;
        const row=latest?.state;
        const now=Number(latest?.server_time_ms)||Date.now();
        const active=row?.phase==='active'&&row.expires_at_ms>now&&
          row.players?.length<row.recipient_count;
        const claim=active&&row.owner?.id!==v.selfPublicId&&
          !row.players.some(person=>person.id===v.selfPublicId);
        const verb=claim?'claim':'send';
        if(active&&!claim)return;
        const value=custom.value.trim()?Number(custom.value):amount;
        if(verb==='send'&&(!Number.isSafeInteger(value)||value<500||
          value>1000000||!Number.isSafeInteger(recipients)||recipients<1||
          recipients>20||value<recipients)){
          status.textContent='Choose 500–1,000,000 practice points and 1–20 recipients.';
          return;
        }
        const payload=verb==='send'?{
          action:'send',mode:packetMode,amount:value,recipient_count:recipients,
          message:note.value.trim().slice(0,80)
        }:{action:'claim'};
        const signature=JSON.stringify(payload);
        if(!pending||pending.signature!==signature)pending={signature,
          request_id:'party:envelope:'+Date.now().toString(36)+':'+
            Math.random().toString(36).slice(2,13)};
        busy=true;send.disabled=true;
        try{
          latest=await v.sendRoomTool('red-envelope',{
            ...payload,request_id:pending.request_id
          });
          pending=null;
          render();
          window.SharikaRoomPremium?.refreshPacket?.();
        }catch(error){status.textContent=String(error?.message||error);}
        finally{busy=false;render();}
      }
      send.onclick=transact;
      updateValues();
      const refresh=async()=>{
        const id=++requestNo;
        const result=await v.loadRoomTool('red-envelope');
        if(id!==requestNo||!root.isConnected)return;
        latest=result;render();
      };
      refresh().catch(error=>{status.textContent='Packet unavailable: '+
        String(error?.message||error);});
      const timer=window.setInterval(()=>{
        if(!root.isConnected||premiumState.room?.roomId!==v.roomId||
          !canShow()){window.clearInterval(timer);return;}
        refresh().catch(()=>{});
      },3500);
    }

    // Royal in-room party experiences: inspired by the provided layouts.
    // All scores and packet shares are written by the room coordinator.
    // They are PRACTICE POINTS, never coins, inventory gifts or withdrawals.
    function openRoomParty(kind,title){
      const v=premiumState.room;
      if(!v||!canShow()||!v.loadRoomTool||!v.sendRoomTool){
        window.toast?.('Install the latest Sharika staging APK');return;
      }
      if(!['jackpot','smash-eggs','red-envelope'].includes(kind))return;
      if(kind==='red-envelope')return openRoyalEnvelope();
      if(!document.getElementById('sh-party-styles')){
        const style=document.createElement('style');
        style.id='sh-party-styles';
        style.textContent=[
          '.sh-room-party{box-sizing:border-box;background:linear-gradient(160deg,#4d1675,#a324ee 42%,#d132ef);color:#fff;',
          'max-height:79dvh;overflow-y:auto;border-radius:24px;border:2px solid #f8d67b;padding:19px 15px 23px;',
          'box-shadow:inset 0 1px 25px #d9a8ff55,0 14px 45px #0009;font-family:system-ui,sans-serif}',
          '.sh-room-party h3{font-size:24px;color:#ffe888;text-align:center;margin:2px 0 9px;font-weight:900}',
          '.sh-party-pill{text-align:center;margin:0 auto 12px;background:#330a62;color:#ffe5aa;border-radius:18px;',
          'padding:8px 13px;font-size:12px;font-weight:750;max-width:95%}',
          '.sh-party-status{padding:10px 12px;background:#57218e9e;border:1px solid #d9a6f7;',
          'border-radius:14px;text-align:center;white-space:pre-line;font-size:14px}',
          '.sh-party-stage{display:flex;flex-direction:column;align-items:center;gap:8px;padding:15px 2px}',
          '.sh-party-wheel{position:relative;width:min(57vw,245px);height:min(57vw,245px);border-radius:50%;',
          'border:10px solid #ffe079;box-shadow:0 0 0 5px #b8701a,0 0 20px #ffde7280;',
          'background:repeating-conic-gradient(#ffcd04 0deg 45deg,#e4a700 45deg 90deg);',
          'display:flex;align-items:center;justify-content:center;font:900 38px system-ui;',
          'color:#66300b;text-shadow:0 1px #fff6}',
          '.sh-party-wheel:before{content:"▼";position:absolute;top:-30px;left:calc(50% - 14px);',
          'font-size:29px;color:#ffeaa4;text-shadow:0 2px 4px #421}',
          '.sh-party-wheel.sh-turning{animation:sh-party-spin .9s ease-in-out}',
          '@keyframes sh-party-spin{to{transform:rotate(1080deg)}}',
          '.sh-party-egg{width:min(45vw,175px);height:min(51vw,195px);border-radius:48% 48% 45% 45%;',
          'background:linear-gradient(120deg,#fff1b4,#ffbc1f 50%,#a76b00);border:6px solid #ffe9a1;',
          'box-shadow:0 10px 30px #2400429e,inset -12px -10px 25px #b36b0a99;',
          'display:flex;justify-content:center;align-items:center;font-size:75px}',
          '.sh-party-packet{font-size:85px;text-align:center;filter:drop-shadow(0 8px 10px #34114e)}',
          '.sh-party-actions{display:flex;flex-wrap:wrap;gap:9px;justify-content:center;margin:10px 0}',
          '.sh-room-party button.sh-party-action{border:2px solid #ffe89a;border-radius:999px;',
          'background:linear-gradient(95deg,#ff9d00,#ffe279);color:#48205f;font:800 15px system-ui;',
          'padding:10px 18px;min-height:44px;min-width:105px}',
          '.sh-room-party button.sh-party-action:disabled{opacity:.48;filter:grayscale(.75)}',
          '.sh-party-config{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:12px 0}',
          '.sh-party-config label{font-size:12px;font-weight:700;display:flex;flex-direction:column;gap:5px}',
          '.sh-party-config select,.sh-party-config input{width:100%;box-sizing:border-box;color:#fff;',
          'background:#502078;border:1px solid #f4cf87;border-radius:10px;padding:10px 8px;font-size:14px}',
          '.sh-party-config [hidden]{display:none!important}',
          '.sh-party-ranks{background:#7421b6b0;border-radius:18px;padding:12px;margin-top:14px}',
          '.sh-party-tabs{display:flex;justify-content:center;gap:8px;margin:9px 0}',
          '.sh-room-party .sh-party-tabs button{border:1px solid #ffc761;border-radius:12px;',
          'padding:8px 13px;background:#7f3bb7;color:#fff;cursor:pointer}',
          '.sh-room-party .sh-party-tabs button[aria-pressed="true"]{background:#ffb421;color:#4f174f}',
          '.sh-party-row{display:flex;gap:10px;align-items:center;min-height:48px;border-radius:12px;',
          'background:#c348f19c;margin:7px 0;padding:8px 10px;font-size:13px}',
          '.sh-party-row img{width:32px;height:32px;border-radius:50%;object-fit:cover}',
          '.sh-party-row b{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
          '.sh-party-row strong{color:#ffe47e;font-variant-numeric:tabular-nums}',
          '.sh-party-note{color:#fff0b4;font-size:12px;text-align:center;margin:10px 5px}'
        ].join('');
        document.head.append(style);
      }
      window.open('<div class="sh-premium-sheet sh-room-party" role="dialog" aria-label="'+
        title+'"><h3 id="sh-party-title"></h3><p class="sh-party-pill">'+
        'FREE PRACTICE · No wallet debit or cash prizes</p>'+
        '<div class="sh-party-status" role="status" aria-live="polite">Loading room game…</div>'+
        '<div class="sh-party-stage"></div><div class="sh-party-config"></div>'+
        '<div class="sh-party-actions"></div><div class="sh-party-ranks">'+
        '<h4 style="text-align:center;margin:0;color:#ffeb9a">Ranking List</h4>'+
        '<div class="sh-party-tabs"></div><div class="sh-party-leaders"></div>'+
        '</div><p class="sh-party-note">Shared verified room play points only. No transferable gifts, coins, or paid entry.</p></div>');
      const root=document.querySelector('#sheet .sh-room-party');
      if(!root)return;
      root.querySelector('#sh-party-title').textContent=title;
      const status=root.querySelector('.sh-party-status');
      const stage=root.querySelector('.sh-party-stage');
      const config=root.querySelector('.sh-party-config');
      const actions=root.querySelector('.sh-party-actions');
      const ranks=root.querySelector('.sh-party-ranks');
      const tabs=root.querySelector('.sh-party-tabs');
      const leaders=root.querySelector('.sh-party-leaders');
      let latest=null,busy=false,req=0,rankMetric='throw',lastResultAt=0;
      function field(label,type,values){
        const wrap=document.createElement('label');
        wrap.textContent=label;
        const el=document.createElement(type);
        if(type==='select')for(const [value,text] of values){
          const option=document.createElement('option');
          option.value=value;option.textContent=text;el.append(option);
        }
        if(type==='input'){el.type='text';el.maxLength=80;el.autocomplete='off';}
        wrap.append(el);config.append(wrap);return el;
      }
      let mode,amount,recipients,message,customAmount,customRecipients;
      if(kind==='red-envelope'){
        mode=field('Packet mode','select',[
          ['random','Random'],['ordinary','Ordinary']]);
        amount=field('Practice points','select',[
          ['1500','1,500'],['5000','5,000'],['8000','8,000'],
          ['15000','15,000'],['custom','Custom']]);
        customAmount=field('Custom points (500–1,000,000)','input');
        customAmount.placeholder='Enter practice points';
        customAmount.inputMode='numeric';
        customAmount.parentElement.hidden=true;
        recipients=field('Recipients','select',[
          ['10','10'],['15','15'],['20','20'],['1','1'],
          ['custom','Custom']]);
        customRecipients=field('Custom recipients (1–20)','input');
        customRecipients.placeholder='Number of people';
        customRecipients.inputMode='numeric';
        customRecipients.parentElement.hidden=true;
        const redrawCustom=()=>{
          customAmount.parentElement.hidden=amount.value!=='custom';
          customRecipients.parentElement.hidden=recipients.value!=='custom';
        };
        amount.onchange=redrawCustom;
        recipients.onchange=redrawCustom;
        redrawCustom();
        message=field('Say something','input');
        message.placeholder='Good luck!';
      }
      if(kind==='smash-eggs'){
        const fee=field('Entry fee','select',[
          ['0','0 coins · FREE'],['50','50 coins · disabled'],
          ['100','100 coins · disabled'],['500','500 coins · disabled']]);
        fee.value='0';
        fee.onchange=()=>{if(fee.value!=='0'){
          fee.value='0';window.toast?.('Paid entry is disabled in this test build');
        }};
        fee.disabled=true;
      }
      const scene=document.createElement('div');
      scene.className=kind==='jackpot'?'sh-party-wheel':
        kind==='smash-eggs'?'sh-party-egg':'sh-party-packet';
      scene.textContent=kind==='jackpot'?'★':kind==='smash-eggs'?'🥚':'🧧';
      stage.append(scene);
      const last=document.createElement('small');
      last.style.textAlign='center';last.style.fontWeight='750';
      stage.append(last);
      function action(label,verb,readPayload){
        const b=document.createElement('button');
        b.className='sh-party-action';b.type='button';b.textContent=label;
        b.onclick=async()=>{
          if(busy||!canShow())return;
          busy=true;for(const x of buttons)x.button.disabled=true;
          const input={action:verb,
            request_id:'party:'+Date.now().toString(36)+':'+
              Math.random().toString(36).slice(2,13)};
          Object.assign(input,readPayload?.()||{});
          try{
            latest=await v.sendRoomTool(kind,input);
            render();
            if(verb==='throw'){scene.classList.remove('sh-turning');
              void scene.offsetWidth;scene.classList.add('sh-turning');}
          }catch(error){status.textContent=String(error?.message||error);}
          finally{busy=false;for(const x of buttons)x.button.disabled=!x.enabled;}
        };
        actions.append(b);
        buttons.push({verb,button:b,enabled:false});
      }
      const buttons=[];
      if(kind==='jackpot'){
        action('Create Game','create');
        action('Join','join');
        action('Start','start');
        action('Throw','throw');
      }else if(kind==='smash-eggs'){
        action('Create Game','create',()=>({entry_fee_coins:0}));
        action('Join','join');
        action('Smash Egg','smash');
      }else{
        action('Send Packet','send',()=>({
          mode:mode.value,
          amount:Number(amount.value==='custom'?customAmount.value:amount.value),
          recipient_count:Number(recipients.value==='custom'?
            customRecipients.value:recipients.value),
          message:message.value.trim().slice(0,80)
        }));
        action('Receive','claim');
      }
      if(kind==='jackpot'){
        for(const [key,label] of [['throw','Throw'],['frequency','Frequency']]){
          const b=document.createElement('button');b.type='button';b.textContent=label;
          b.setAttribute('aria-pressed',String(rankMetric===key));
          b.onclick=()=>{
            rankMetric=key;
            tabs.querySelectorAll('button').forEach(x=>
              x.setAttribute('aria-pressed',String(x===b)));
            if(latest)drawLeaders();
          };
          tabs.append(b);
        }
      }else ranks.querySelector('h4').textContent=kind==='smash-eggs'?
        'Egg Rewards Ranking':'Packet Recipients';
      function drawLeaders(){
        leaders.replaceChildren();
        const list=rankMetric==='frequency'?
          latest?.frequency_ranking:latest?.throw_ranking;
        if(!list?.length){leaders.textContent='No participants yet';return;}
        for(const row of list.slice(0,20)){
          const item=document.createElement('div');item.className='sh-party-row';
          const number=document.createElement('span');
          number.textContent=row.rank<=3?['🥇','🥈','🥉'][row.rank-1]:String(row.rank);
          item.append(number);
          if(row.pic?.startsWith('https://')){
            const img=document.createElement('img');img.src=row.pic;img.alt='';
            img.onerror=()=>img.remove();item.append(img);
          }
          const name=document.createElement('b');
          name.textContent=row.name+' · ID '+row.id;
          const score=document.createElement('strong');
          score.textContent=String(rankMetric==='frequency'?row.plays:row.points);
          item.append(name,score);leaders.append(item);
        }
      }
      function render(){
        if(!root.isConnected||premiumState.room?.roomId!==v.roomId)return;
        const s=latest?.state;
        const now=Number(latest?.server_time_ms)||Date.now();
        const seconds=s?Math.max(0,Math.ceil((s.expires_at_ms-now)/1000)):0;
        const running=s&&s.phase!=='finished'&&seconds>0;
        const joined=!!latest?.self;
        const owner=!!v.isModerator;
        const packetActive=running&&s.phase==='active';
        if(kind==='jackpot'){
          status.textContent=s?'Players '+s.players.length+'/9 · '+
            (s.phase==='lobby'?'Waiting for players':s.phase==='running'?
              'Round started · '+seconds+'s left':'Round completed'):
              'Waiting for room owner to create a Jackpot round';
          scene.textContent=s?.last_result?'★':'★';
          last.textContent=s?.last_result?
            s.last_result.name+' threw '+s.last_result.points+' practice points':'At least 2 people to start · New players cannot join after Start';
        }else if(kind==='smash-eggs'){
          status.textContent=s?'Smash Eggs · '+s.players.length+' players · '+
            (running?seconds+'s remaining':'Round finished'):
            'Room owner can create a free Smash Eggs game';
          last.textContent=s?.last_result?
            s.last_result.name+' received '+s.last_result.emoji+' '+
              s.last_result.label+' · '+s.last_result.points+' practice points':
            'Every smash earns a practice reward. Not an inventory item.';
          const ownLoot=latest?.self?.loot||[];
          if(ownLoot.length)last.textContent+='\nPractice backpack: '+
            ownLoot.slice(-5).map(x=>x.emoji).join(' ');
        }else{
          const claimed=s?.players?.reduce((n,p)=>n+p.points,0)||0;
          status.textContent=s?'Red Envelope · '+(s.mode==='random'?'Random':'Ordinary')+
            ' · '+s.players.length+'/'+s.recipient_count+' claims\n'+
            claimed+'/'+s.amount+' practice points · '+
            (packetActive?Math.ceil(seconds/60)+' min remaining':'Closed'):
            'Send a free practice Red Envelope to the room';
          last.textContent=s?.message||'Unclaimed practice points expire after 1 hour; no wallet changes.';
        }
        for(const x of buttons){
          const eligible=x.verb==='create'?
            owner&&(!running||s?.phase==='finished'):
            x.verb==='start'?owner&&s?.phase==='lobby'&&
              s.players.length>=2&&running:
            x.verb==='join'?running&&!joined&&
              (kind==='jackpot'?s.phase==='lobby':s.phase==='running'):
            x.verb==='throw'?running&&joined&&s.phase==='running':
            x.verb==='smash'?running&&joined&&s.phase==='running':
            x.verb==='send'?!packetActive:
            x.verb==='claim'?packetActive&&
              !joined&&s?.owner?.id!==v.selfPublicId:
              false;
          x.enabled=!!eligible;x.button.disabled=busy||!eligible;
        }
        if(kind==='red-envelope'){
          // Packet settings are editable only when there is no open packet.
          for(const input of [mode,amount,recipients,customAmount,customRecipients,message])
            input.disabled=packetActive;
        }
        if(s?.last_result?.at_ms!==lastResultAt){
          lastResultAt=s?.last_result?.at_ms||0;
          if(kind==='smash-eggs'&&lastResultAt){
            scene.style.transform='scale(.93)';
            setTimeout(()=>{if(scene.isConnected)scene.style.transform='';},230);
          }
        }
        drawLeaders();
      }
      async function refresh(){
        const token=++req;const data=await v.loadRoomTool(kind);
        if(token!==req||!root.isConnected)return;
        latest=data;render();
      }
      refresh().catch(error=>{if(root.isConnected)status.textContent=
        'Server unavailable: '+String(error?.message||error);});
      const poll=setInterval(()=>{
        if(!root.isConnected||!canShow()||premiumState.room?.roomId!==v.roomId){
          clearInterval(poll);return;
        }
        refresh().catch(()=>{});
      },2500);
    }

    const interactions = section('Interactive features');
    item(interactions, 'Counter', '🧧', () => openVerifiedRoomTool('counter','Room Counter'));
    item(interactions, 'Red Envelope', '🧧', () => openRoomParty('red-envelope','Red Envelope'));
    item(interactions, 'Jackpot', '🎰', () => openRoomParty('jackpot','Royal Jackpot'));
    item(interactions, 'PK', '⚔️', () => openVerifiedRoomTool('pk','Gift PK Battle'));
    item(interactions, 'Wheel', '🎡', () => openVerifiedRoomTool('wheel','Room Wheel'));
    item(interactions, 'Smash Eggs', '🥚', () => openRoomParty('smash-eggs','Smash Eggs'));

    const management = section('Management tool');
    item(management, 'Clean text', '🧹', () => openVerifiedRoomTool('clean-text','Clean Room Chat'));
    item(management, 'Music', '♫', () => originalAction('Music'));
    item(management, 'Mount effect', '✨', () => openVisualEffectTool('entry','Entry & Mount Effects'));
    item(management, 'Gift effect', '🎁', () => openVisualEffectTool('gift','Gift Visual Effects'));
    item(management, 'Sound', '🔊', () => originalAction('Audio'));
    item(management, 'Mic PK', '🎙️', () => openVerifiedRoomTool('mic-pk','Mic Gift PK'));
    item(management, 'Gift count', '🎨', () => openVerifiedRoomTool('gift-count','Verified Gift Count'));
    item(management, 'Mic mode', '🪑', () => {
      if (premiumState.room && !premiumState.room.isOwner) {
        window.toast?.('Only the room owner can change mic mode');
        return;
      }
      originalAction('Seats');
    });

    const others = section('Others');
    item(others, 'Dice', '🎲', () => openVerifiedRoomTool('dice','Room Dice'));
    item(others, 'RPS', '✌️', () => openVerifiedRoomTool('rps','Rock Paper Scissors'));
    item(others, 'Number', '7️⃣', () => openVerifiedRoomTool('number','Lucky Number'));

    const quick = section('Room management');
    item(quick, 'Games', '🎮', () => originalAction('Games'));
    item(quick, 'Theme', '🖼️', () => originalAction('Theme'));
    item(quick, 'Settings', '⚙️', () => originalAction('Settings'));
    item(quick, 'Lock', '🔒', () => originalAction('Room Lock'));
    item(quick, 'Notice', '📣', () => originalAction('Announcement'));
    item(quick, 'Owner', '👑', () => originalAction('Owner tools'));
    item(quick, 'Room photo', '📷', () => originalAction('Photo'));
    item(quick, 'Lucky Box', '🎁', () => box.click());

    const sideGame = document.createElement('button');
    sideGame.id = 'sh-reference-game-banner';
    sideGame.className = 'sh-reference-game-banner';
    sideGame.type = 'button';
    sideGame.setAttribute('aria-label', 'Open room games');
    sideGame.append(sprite('games'), document.createTextNode('Games'));
    sideGame.onclick = () => games.click();
    app.append(sideGame);
    // The packet belongs to its source room. Keep its real active status
    // above the Games banner, not in a decorative, fake room carousel.
    const packetBadge=document.createElement('button');
    packetBadge.id='sh-active-room-envelope';packetBadge.type='button';
    packetBadge.setAttribute('aria-label','Open active Red Envelope');
    packetBadge.style.cssText='position:absolute;z-index:80;display:none;'+
      'border:1.5px solid #ffe08b;border-radius:18px;padding:6px 10px;'+
      'color:#fff5c4;font:800 12px system-ui;'+
      'background:linear-gradient(110deg,#ec2564,#e74894,#8d23c4);'+
      'box-shadow:0 4px 13px #16052db0;min-width:98px;min-height:40px';
    packetBadge.textContent='🧧 Red Envelope';
    app.append(packetBadge);
    packetBadge.onclick=()=>openRoomParty('red-envelope','Red Envelope');
    const positionPacket=()=>{
      if(packetBadge.style.display==='none')return;
      const board=sideGame.getBoundingClientRect();
      const parent=app.getBoundingClientRect();
      const width=Math.min(parent.width-12,140);
      packetBadge.style.width=width+'px';
      packetBadge.style.left=Math.max(6,Math.min(parent.width-width-6,
        board.left-parent.left-(width-board.width)/2))+'px';
      packetBadge.style.top=Math.max(72,board.top-parent.top-51)+'px';
    };
    let lastPacketChecked=0,packetBusy=false,packetRoomId=null;
    const checkPacket=async()=>{
      const view=premiumState.room;
      if(!view||!canShow()||typeof view.loadRoomTool!=='function'){
        packetBadge.style.display='none';return;
      }
      if(packetBusy)return;
      const roomId=view.roomId;
      if(packetRoomId!==roomId){packetRoomId=roomId;lastPacketChecked=0;
        packetBadge.style.display='none';}
      if(Date.now()-lastPacketChecked<4500){positionPacket();return;}
      lastPacketChecked=Date.now();packetBusy=true;
      try{
        const data=await view.loadRoomTool('red-envelope');
        if(premiumState.room?.roomId!==roomId)return;
        const row=data?.state;
        const active=row&&row.phase==='active'&&
          Number(row.expires_at_ms)>Number(data.server_time_ms||Date.now())&&
          row.players?.length<row.recipient_count;
        packetBadge.style.display=active?'block':'none';
        if(active){
          packetBadge.textContent='🧧 Claim '+(row.recipient_count-row.players.length)+
            ' · FREE';
          positionPacket();
        }
      }catch(error){
        packetBadge.style.display='none';
      }finally{packetBusy=false;}
    };
    window.__sharikaRefreshRoomPacket=checkPacket;
    window.setInterval(()=>checkPacket().catch(()=>{}),5000);
    window.addEventListener('resize',positionPacket);

    menuButton.setAttribute('aria-label', 'Open interactive and management tools');
  })();


  // Photo remains reachable from the menu with its original permissions.
  if (photo) {
    photo.style.position = 'absolute';
    photo.style.left = '-10000px';
    photo.style.width = '1px';
    photo.style.height = '1px';
  }
  dock.replaceChildren(byId('tray'), toolRow, menuPanel);
  // These overlays are anchored to the room. IME insets affect only the
  // composer, so neither gift control moves with the keyboard.
  app.append(composer, gifts, box);

  // Keep the original seat IDs/click targets and verified state. The visual
  // grid now shows five seats per row without an owner-only slot.
  // CP/Friendship links are rendered only for verified D1 bond pairs.

  const premiumState={room:null,announcement:null,announcementAt:0,announcementPromise:null};
  const promoState={roomId:null,lastRefresh:0,promise:null,requestRoomId:null,generation:0};
  const promoImagePattern=/^https:\/\/sharika-api-staging\.soverixnet\.workers\.dev\/api\/v1\/room-banners\/([1-9][0-9]{0,8})\/image\?v=[1-9][0-9]*$/;
  const eventVideoPattern=/^https:\/\/sharika-api-staging\.soverixnet\.workers\.dev\/api\/v1\/media\/[a-f0-9-]{36}\.(mp4|webm)$/;
  let eventVideoObserver=null;
  const eventStrip=document.createElement('div');
  eventStrip.id='sh-reference-event-banner';
  eventStrip.className='sh-reference-event-banner';
  eventStrip.hidden=true;
  app.querySelector('.chatw')?.before(eventStrip);
  function bannerImage(row) {
    const match=typeof row?.image_url==='string'&&promoImagePattern.exec(row.image_url);
    return match&&Number(match[1])===Number(row.id)&&row.active
      ?row.image_url:null;
  }
  // Distinct, id-scoped, first-party event artwork. The same id is passed
  // to the authenticated Event Center; never open a generic list from a card.
  const eventPalettes=[
    ['#47172f','#c43e70','#ffdfad','♛'],  // Royal Gift Race
    ['#102b55','#357ce4','#f9d9a6','⚔'],  // Game Champions
    ['#541636','#db5797','#fff1d2','♥'],  // CP Love
    ['#51320d','#a87716','#fff0aa','✦'],  // Golden Gift Cup
    ['#452145','#e46988','#ffe9bf','❀'],  // Rose & Heart
    ['#13375e','#55bce3','#f7ffff','◆'],  // Diamond Masters
    ['#4c1419','#c95822','#ffe2a3','♜'],  // Royal Game League
    ['#112b38','#339d9f','#ffe3a0','★'],  // Weekend Champions
    ['#682333','#b93f5b','#fff0db','♡'],  // CP Hearts
    ['#32205b','#8363ce','#edddff','✧'],  // CP Stars
    ['#4f3a0c','#bca02a','#fff2bb','❖']   // Golden Gift Week
  ];
  const eventCaptions={gift_points:'GIFT RANKING',game_wins:'GAME CHAMPIONS',
    cp_gifts:'COUPLE RANKING'};
  function roomEventPalette(id){
    return eventPalettes[((id-3)%eventPalettes.length+eventPalettes.length)%eventPalettes.length];
  }
  function renderRoomBanners(entries){
    if(eventVideoObserver){eventVideoObserver.disconnect();eventVideoObserver=null;}
    // A hidden or switched room must never keep a background video decoder alive.
    for(const video of eventStrip.querySelectorAll('video'))video.pause();
    const sideGame=byId('sh-reference-game-banner');
    if(!sideGame)return;
    const rows=Array.isArray(entries)?entries:[];
    const game=rows.find(item=>item.placement==='game'&&bannerImage(item));
    const gameLabel=document.createElement('span');gameLabel.textContent='Games';
    if(game){
      const picture=document.createElement('img');picture.alt='';picture.loading='lazy';
      picture.src=bannerImage(game);
      picture.onerror=()=>sideGame.replaceChildren(sprite('games'),gameLabel);
      sideGame.replaceChildren(picture,gameLabel);
      sideGame.setAttribute('aria-label','Games · '+game.title);
    }else{
      sideGame.replaceChildren(sprite('games'),gameLabel);
      sideGame.setAttribute('aria-label','Open room games');
    }
    eventStrip.replaceChildren();
    const linked=rows.filter(item=>item.placement==='event'&&
      Number.isSafeInteger(item.event_id)&&item.event_id>0);
    // Generic legacy promotional art must not replace or obscure separately
    // published event cards. It remains available when no linked Events exist.
    const legacy=rows.find(item=>item.placement==='event'&&!item.event_id&&bannerImage(item));
    eventStrip.hidden=!linked.length&&!legacy;
    if(linked.length){
      eventStrip.classList.add('sh-room-event-carousel');
      const title=document.createElement('div');title.className='sh-room-event-heading';
      title.textContent='ROYAL EVENTS · '+linked.length+' LIVE';
      eventStrip.append(title);
      const rail=document.createElement('div');rail.className='sh-room-event-rail';
      rail.setAttribute('aria-label','Individual active room events');
      const mayAnimate=typeof IntersectionObserver==='function'&&
        !(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)&&
        !navigator.connection?.saveData;
      if(mayAnimate){
        eventVideoObserver=new IntersectionObserver(entries=>{
          for(const entry of entries){
            const video=entry.target;
            if(entry.isIntersecting&&!document.hidden&&canShow())
              video.play().catch(()=>{video.pause();});
            else video.pause();
          }
        },{root:rail,threshold:.55});
      }
      for(const item of linked){
        const id=Number(item.event_id),color=roomEventPalette(id);
        const card=document.createElement('button');
        card.type='button';
        card.className='sh-room-event-card';
        card.style.setProperty('--sh-ev-dark',color[0]);
        card.style.setProperty('--sh-ev-light',color[1]);
        card.style.setProperty('--sh-ev-gold',color[2]);
        card.setAttribute('aria-label','Open '+String(item.title||'Event')+' ranking and rewards');
        card.dataset.eventId=String(id);
        const art=document.createElement('span');art.className='sh-room-event-symbol';
        art.textContent=color[3];
        if(bannerImage(item)){
          const photo=document.createElement('img');photo.alt='';
          photo.className='sh-room-event-photo';photo.loading='lazy';
          photo.src=bannerImage(item);photo.onerror=()=>photo.remove();
          card.append(photo);
        }
        // Never start all eleven videos: only visible cards in the horizontal
        // rail are decoded. Data Saver/reduced-motion keep Royal fallback art.
        const url=String(item.video_url||'');
        if(mayAnimate&&eventVideoPattern.test(url)){
          const clip=document.createElement('video');
          clip.className='sh-room-event-video';
          clip.src=url;clip.muted=true;clip.defaultMuted=true;
          clip.autoplay=false;clip.loop=true;clip.playsInline=true;
          clip.setAttribute('playsinline','');clip.setAttribute('aria-hidden','true');
          clip.preload='none';clip.disablePictureInPicture=true;
          clip.onerror=()=>{eventVideoObserver?.unobserve(clip);clip.remove();};
          card.append(clip);eventVideoObserver.observe(clip);
        }
        const caption=document.createElement('span');caption.className='sh-room-event-info';
        const name=document.createElement('strong');
        name.textContent=String(item.title||'Sharika Event').slice(0,70);
        const type=document.createElement('small');
        type.textContent=eventCaptions[item.scoring_mode]||'OFFICIAL EVENT';
        caption.append(name,type);card.append(art,caption);
        card.onclick=()=>{
          const open=premiumState.room?.openEvent;
          if(typeof open!=='function'){
            window.toast?.('Open the Event Center from Sharika');
            return;
          }
          Promise.resolve(open(id)).catch(()=>window.toast?.('Event temporarily unavailable'));
        };
        rail.append(card);
      }
      eventStrip.append(rail);
    }else if(legacy){
      eventStrip.classList.remove('sh-room-event-carousel');
      const img=document.createElement('img');img.alt='';img.loading='lazy';img.src=bannerImage(legacy);
      img.onerror=()=>{eventStrip.hidden=true;};
      const caption=document.createElement('strong');
      caption.textContent=String(legacy.title||'Room event').slice(0,70);
      eventStrip.append(img,caption);
    }
  }
  async function refreshRoomBanners() {
    const view=premiumState.room;
    if(!view||!canShow()||typeof view.loadBanners!=='function')return;
    const roomId=view.roomId;
    const generation=promoState.generation;
    // A previous room's slow request must not block the newly entered room.
    if(promoState.promise&&promoState.requestRoomId===roomId)return promoState.promise;
    if(Date.now()-promoState.lastRefresh<60000)return;
    // Capture this visit's generation so A -> B -> A cannot display stale A artwork.
    const request=Promise.resolve().then(()=>view.loadBanners()).then(data=>{
      if(premiumState.room?.roomId!==roomId||
         promoState.generation!==generation||!canShow())return;
      renderRoomBanners(data?.banners);
      promoState.lastRefresh=Date.now();
    }).catch(()=>{
      if(premiumState.room?.roomId===roomId&&promoState.generation===generation){
        renderRoomBanners([]);
        promoState.lastRefresh=Date.now();
      }
    }).finally(()=>{
      // An old request must never clear the new room's in-flight reference.
      if(promoState.promise===request){
        promoState.promise=null;
        promoState.requestRoomId=null;
      }
    });
    promoState.promise=request;
    promoState.requestRoomId=roomId;
    return request;
  }
  function vipAvatar(member,cls){
    const el=document.createElement('span');
    el.className='sh-vip-avatar'+(cls?' '+cls:'');
    if(member?.pic){
      const img=document.createElement('img');
      img.src=member.pic;img.alt='';img.loading='lazy';
      img.onerror=()=>{img.remove();el.textContent=(member.name||'?').trim().slice(0,1).toUpperCase();};
      el.appendChild(img);
    }else el.textContent=(member?.name||'?').trim().slice(0,1).toUpperCase();
    return el;
  }
  function canShow(){
    const v=premiumState.room;
    return !!(v&&document.getElementById('app')&&window.parent?.cur?.id===v.roomId);
  }
  function showMembers(){
    const v=premiumState.room;
    if(!v||!canShow())return;
    window.open('<div class="sh-premium-sheet">'+
      '<h3>👥 Online Users <span id="sh-online-total"></span></h3>'+
      '<div class="sh-member-list" id="sh-live-members"></div>'+
      '<p class="sh-footnote">Only members currently confirmed in this room are shown.</p></div>');
    const list=document.getElementById('sh-live-members');
    document.getElementById('sh-online-total').textContent=String(v.members.length);
    if(!v.members.length){
      list.textContent='No connected members right now.';return;
    }
    for(const member of v.members){
      const row=document.createElement('button');
      row.type='button';row.className='sh-member-row';
      row.appendChild(vipAvatar(member));
      const info=document.createElement('span');info.className='sh-member-info';
      const name=document.createElement('b');
      name.textContent=member.name||'Member';
      const sub=document.createElement('small');
      sub.textContent='ID: '+(member.displayId||'—')+
        (member.role==='owner'?' · 👑 Owner':member.role==='admin'?' · 🛡 Admin':'');
      info.append(name,sub);row.appendChild(info);
      row.onclick=()=>Promise.resolve(v.openProfile(member)).catch(error=>
        window.toast?.('Profile: '+String(error?.message||error)));
      list.appendChild(row);
    }
  }
  let rosterSignature=null;
  function renderLiveMembers(view){
    const signature=JSON.stringify([view.roomId,view.members]);
    if(signature===rosterSignature)return;
    rosterSignature=signature;
    const items=view.members.map(member=>{
      const button=document.createElement('button');
      button.type='button';
      button.className='sh-room-member-chip';
      button.setAttribute('aria-label',member.name+' · ID '+member.displayId);
      const id=document.createElement('small');
      id.textContent=member.displayId;
      button.append(vipAvatar(member),id);
      button.onclick=()=>{
        const current=premiumState.room;
        if(!canShow())return;
        const person=current.members.find(item=>item.publicId===member.publicId);
        if(person)Promise.resolve(current.openProfile(person)).catch(error=>
          window.toast?.('Profile: '+String(error?.message||error)));
      };
      return button;
    });
    faces.replaceChildren(...items);
    count.textContent=String(view.members.length);
    count.setAttribute('aria-label','Online users: '+view.members.length);
  }
  async function showRankings(){
    const v=premiumState.room;
    if(!v||!canShow())return;
    window.open('<div class="sh-premium-sheet sh-reference-rankings">'+
      '<div class="sh-ranking-heading">'+
      '<button type="button" id="sh-ranking-back" aria-label="Back to room">‹</button>'+
      '<h3>Room Ranking</h3></div>'+
      '<div class="sh-ranking-kinds" id="sh-ranking-kinds"></div>'+
      '<div class="sh-ranking-periods" id="sh-ranking-periods"></div>'+
      '<p class="sh-ranking-explanation" id="sh-ranking-explanation"></p>'+
      '<div class="sh-ranking-podium" id="sh-ranking-podium"></div>'+
      '<div id="sh-ranking-list" class="sh-rank-list"></div>'+
      '<button type="button" id="sh-ranking-more" class="sh-wide-action" hidden>Show more</button>'+
      '<p id="sh-ranking-status" role="status"></p></div>');
    // The reference ranking is a real full-height page rather than another
    // cramped mic/dock sheet. Restore the shared sheet for all other controls.
    const rankingBackdrop=byId('bg'),rankingSheet=byId('sheet');
    if(rankingBackdrop&&rankingSheet){
      rankingBackdrop.classList.add('sh-rank-page-active');
      const cleanup=()=>{
        if(!rankingBackdrop.classList.contains('on')||
           !rankingSheet.querySelector('.sh-reference-rankings')){
          rankingBackdrop.classList.remove('sh-rank-page-active');
          observer.disconnect();
        }
      };
      const observer=new MutationObserver(cleanup);
      observer.observe(rankingBackdrop,{attributes:true,attributeFilter:['class']});
      observer.observe(rankingSheet,{childList:true});
      const back=document.getElementById('sh-ranking-back');
      if(back)back.onclick=()=>{
        rankingBackdrop.classList.remove('sh-rank-page-active');
        observer.disconnect();
        window.close();
      };
    }
    const list=document.getElementById('sh-ranking-list');
    const more=document.getElementById('sh-ranking-more');
    const status=document.getElementById('sh-ranking-status');
    const podium=document.getElementById('sh-ranking-podium');
    const periodButtons=document.getElementById('sh-ranking-periods');
    const kindButtons=document.getElementById('sh-ranking-kinds');
    const explanation=document.getElementById('sh-ranking-explanation');
    if(!list||!more||!status||!podium||!periodButtons||!kindButtons)return;
    const selected={kind:'riches',period:'weekly',offset:0,since:null,revision:0};
    function memberProfile(member){
      return {publicId:String(member.public_id||''),
        name:String(member.name||'Member'),pic:member.pic||null,
        displayId:String(member.display_id||member.public_id||''),seatNo:null};
    }
    function memberButton(member,card=false){
      const profile=memberProfile(member);
      const row=document.createElement('button');
      row.type='button';row.className=card?'sh-rank-podium-card':'sh-rank-row';
      const rank=document.createElement('span');
      rank.className=card?'sh-rank-podium-rank':'sh-rank-medal';
      rank.textContent=Number(member.rank)<=3?
        ['🥇','🥈','🥉'][Number(member.rank)-1]:'#'+String(member.rank||'—');
      const label=document.createElement('span');label.className='sh-rank-name';
      const title=document.createElement('strong');title.textContent=profile.name;
      const id=document.createElement('small');id.textContent='ID '+profile.displayId;
      label.append(title,id);
      const amount=document.createElement('b');
      amount.className='sh-rank-amount';
      amount.textContent=Number(member.total||0).toLocaleString('en-US')+' 🪙';
      row.append(rank,vipAvatar(profile),label,amount);
      if(card)row.dataset.place=String(member.rank);
      row.onclick=()=>Promise.resolve(v.openProfile(profile)).catch(error=>
        window.toast?.('Profile: '+String(error?.message||error)));
      return row;
    }
    function drawTabs(container,values,field){
      container.replaceChildren();
      for(const [value,label] of values){
        const button=document.createElement('button');
        button.type='button';button.textContent=label;
        button.setAttribute('aria-pressed',String(selected[field]===value));
        button.onclick=()=>{
          if(selected[field]===value)return;
          selected[field]=value;
          selected.offset=0;selected.since=null;
          renderTabs();load(false).catch(()=>{});
        };
        container.append(button);
      }
    }
    function renderTabs(){
      drawTabs(kindButtons,[['riches','Riches'],['lucky','Lucky']], 'kind');
      drawTabs(periodButtons,[['daily','Daily'],['weekly','Weekly'],['monthly','Monthly']], 'period');
      explanation.textContent=selected.kind==='riches'
        ?'Verified coins spent on gifts in this room. Periods reset in UTC.'
        :'Verified gift coins received by members in this room. This is not a random cash payout.';
    }
    async function load(morePage=false){
      const revision=++selected.revision;
      const period=selected.period,kind=selected.kind;
      const offset=morePage?selected.offset:0;
      if(!morePage){
        selected.offset=0;selected.since=null;
        list.replaceChildren();podium.replaceChildren();
      }
      more.disabled=true;more.hidden=true;
      status.textContent='Loading verified ranking…';
      try{
        const result=await v.loadRankings(period,offset,kind);
        if(!status.isConnected||!canShow()||revision!==selected.revision||
           premiumState.room?.roomId!==v.roomId)return;
        if(result.period!==period||result.kind!==kind)
          throw Error('Ranking response does not match selected filter');
        if(morePage&&selected.since!==result.since_utc)
          return await load(false);
        selected.since=result.since_utc;
        const leaders=Array.isArray(result.leaders)?result.leaders:[];
        if(!offset){
          podium.replaceChildren();
          const firstThree=leaders.filter(item=>Number(item.rank)<=3);
          for(const position of [2,1,3]){
            const member=firstThree.find(item=>Number(item.rank)===position);
            if(member)podium.append(memberButton(member,true));
          }
          podium.hidden=firstThree.length===0;
          if(!leaders.length)list.textContent='No verified gifts for this period.';
        }
        for(const member of leaders)
          list.append(memberButton(member,false));
        selected.offset=result.next_offset;
        more.hidden=result.next_offset==null;
        more.textContent='Show more';
        status.textContent='';
      }catch(error){
        if(!status.isConnected||revision!==selected.revision)return;
        status.textContent='Ranking unavailable: '+String(error?.message||error);
        more.hidden=false;more.textContent='Retry';
      }finally{more.disabled=false;}
    }
    more.onclick=()=>load(selected.offset!=null).catch(()=>{});
    renderTabs();
    await load(false);
  }
  function displayAnnouncement(text){
    let strip=document.getElementById('sh-room-announcement');
    if(!strip){
      const stats=app.querySelector('.stats');
      if(!stats)return;
      strip=document.createElement('div');
      strip.id='sh-room-announcement';
      strip.className='sh-room-announcement';
      strip.setAttribute('role','note');
      stats.after(strip);
    }
    const value=String(text||'').trim().slice(0,280);
    strip.hidden=!value;
    strip.replaceChildren();
    if(value){
      const pin=document.createElement('span');
      pin.textContent='📣';
      const label=document.createElement('span');
      label.textContent='Announcement · '+value;
      strip.append(pin,label);
    }
  }
  async function loadAnnouncement(force=false){
    const v=premiumState.room;
    if(!v||!canShow())return;
    if(!force&&premiumState.announcement!==null&&
       Date.now()-premiumState.announcementAt<60000){
      displayAnnouncement(premiumState.announcement);return;
    }
    if(premiumState.announcementPromise)return premiumState.announcementPromise;
    const roomId=v.roomId;
    premiumState.announcementPromise=Promise.resolve(v.loadAnnouncement()).then(result=>{
      if(premiumState.room?.roomId!==roomId)return;
      premiumState.announcement=String(result?.text||'');
      premiumState.announcementAt=Date.now();
      displayAnnouncement(premiumState.announcement);
    }).finally(()=>{premiumState.announcementPromise=null;});
    return premiumState.announcementPromise;
  }
  async function editAnnouncement(){
    const v=premiumState.room;
    if(!v||!canShow())return;
    if(!v.isOwner){window.toast?.('Only the room owner can edit announcements');return;}
    await loadAnnouncement().catch(()=>{});
    window.open('<div class="sh-premium-sheet"><h3>📣 Room Announcement</h3>'+
      '<p class="sh-footnote">Shown to every room member, including new arrivals.</p>'+
      '<textarea id="sh-room-notice-input" maxlength="280" rows="4" '+
      'placeholder="Write your room announcement…" '+
      'style="width:100%;padding:12px;border:1px solid #e9b965;'+
      'border-radius:14px;background:#1b0a32;color:#ffedc8"></textarea>'+
      '<button class="sh-wide-action" id="sh-room-notice-save">Save announcement</button>'+
      '<p id="sh-room-notice-status" class="sh-footnote"></p></div>');
    const input=document.getElementById('sh-room-notice-input');
    const save=document.getElementById('sh-room-notice-save');
    if(!input||!save)return;
    input.value=premiumState.announcement||'';
    save.onclick=async()=>{
      save.disabled=true;
      const status=document.getElementById('sh-room-notice-status');
      try{
        const result=await v.saveAnnouncement(input.value);
        if(premiumState.room?.roomId!==v.roomId)return;
        premiumState.announcement=String(result?.text||'');
        premiumState.announcementAt=Date.now();
        displayAnnouncement(premiumState.announcement);
        if(status?.isConnected)status.textContent='Saved for everyone in this room ✓';
      }catch(error){
        if(status?.isConnected)status.textContent='Save failed: '+String(error?.message||error);
      }finally{save.disabled=false;}
    };
  }
  window.SharikaRoomPremium={
    sync(view){
      if(premiumState.room?.roomId!==view.roomId){
        premiumState.announcement=null;premiumState.announcementAt=0;
      }
      if(promoState.roomId!==view.roomId){
        promoState.roomId=view.roomId;
        promoState.lastRefresh=0;
        promoState.generation++;
        renderRoomBanners([]);
      }
      premiumState.room=view;
      window.__sharikaRefreshRoomPacket?.().catch(()=>{});
      refreshRoomBanners().catch(()=>{});
      renderLiveMembers(view);
      roomControls.hidden=false;
      loadAnnouncement().catch(()=>{});
    },
    showMembers,showRankings,
    openEnvelope:()=>openRoomParty('red-envelope','Red Envelope'),
    refreshPacket:()=>window.__sharikaRefreshRoomPacket?.(),
    refreshAnnouncement:()=>loadAnnouncement(true)
  };

})();
