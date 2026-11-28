/* Instrumented WebView fixture. Runs only in the isolated room-qa APK. */
(function () {
  'use strict';
  const bridge = window.RoomQaReporter;
  if (!bridge || window.__roomQaStarted) return;
  window.__roomQaStarted = true;
  const frame = document.getElementById('rf');
  if (!frame) { bridge.record('{"phase":"error","reason":"missing iframe"}'); return; }

  // Room Chat is now a deliberate separate action from Private DM. The text
  // composer begins hidden and has no tappable rectangle until Room Chat opens.
  // A layout snapshot taken immediately after iframe load is not an IME test.
  function waitForOpenComposer(attempt = 0) {
    const win = frame.contentWindow;
    const doc = frame.contentDocument;
    const input = doc?.getElementById('txt');
    const toggle = doc?.getElementById('sh-chat-toggle');
    const hasKeyboardApi = typeof win?.SharikaRoyalKeyboard?.setNativeIme === 'function';
    if (attempt === 20) {
      bridge.record(JSON.stringify({phase:'composer-probe',inputPresent:!!input,
        togglePresent:!!toggle,hasKeyboardApi,documentReadyState:doc?.readyState,
        composerPresent:!!doc?.querySelector('.sh-composer')}));
    }
    if (!input || !toggle) {
      if (attempt < 40) return setTimeout(() => waitForOpenComposer(attempt + 1), 250);
      bridge.record(JSON.stringify({phase:'error',reason:'room_chat_keyboard_not_ready',
        inputPresent:!!input,togglePresent:!!toggle,hasKeyboardApi}));
      report('before');
      return;
    }
    if (!doc.documentElement.dataset.qaComposerOpened) {
      doc.documentElement.dataset.qaComposerOpened = '1';
      const members = Array.from({length:6},(_,index)=>({
        name:'QA member '+(index+1),publicId:String(10000010+index),
        displayId:index===0?'1234567890':String(10000010+index)
      }));
      win.SharikaRoomPremium?.sync({roomId:'10000006',members,
        loadAnnouncement:async()=>({}),openProfile:member=>bridge.record(JSON.stringify({
          phase:'member-open',publicId:member.publicId
        }))});
      const memberRow=doc.querySelector('.sh-room-faces');
      if(memberRow){
        memberRow.querySelector('button')?.click();
        bridge.record(JSON.stringify({
          phase:'roster',
          ids:[...memberRow.querySelectorAll('button small')].map(id=>id.textContent),
          scrollable:memberRow.scrollWidth>memberRow.clientWidth,
          gamesIcon:win.getComputedStyle(doc.querySelector('#bGame .sh-sprite')).backgroundImage
        }));
      }
      doc.getElementById('sendTxt')?.addEventListener('click',()=>
        bridge.record(JSON.stringify({phase:'send-tap',body:input.value})),true);
      toggle.click();
      // toggle.click() is synthetic in this offline fixture. Its focus()
      // makes #txt active without a trusted Android gesture or visible IME.
      // Blur it so the later ADB tap tests a real focus transition instead
      // of tapping an already-focused input that WebView may ignore.
      input.blur();
    }
    const rect = input.getBoundingClientRect();
    if ((rect.width < 20 || rect.height < 8) && attempt < 40)
      return setTimeout(() => waitForOpenComposer(attempt + 1), 250);
    if (!hasKeyboardApi) {
      bridge.record(JSON.stringify({phase:'error',reason:'room_keyboard_api_missing',
        inputPresent:true,togglePresent:true,documentReadyState:doc?.readyState,
        scripts:[...doc.querySelectorAll('script[src]')].map(s=>s.getAttribute('src'))}));
    }
    // Let the room's focusout handler restore its pre-keyboard geometry before
    // recording the coordinates for the first physical tap.
    setTimeout(() => report('before'), 260);
  }

  function report(phase) {
    const frameRect = frame.getBoundingClientRect();
    const w = frame.contentWindow;
    const doc = frame.contentDocument;
    const app = doc?.getElementById('app');
    if (!app) {
      bridge.record(JSON.stringify({phase, ready:false}));
      return;
    }
    const get = selector => {
      const r = doc.querySelector(selector)?.getBoundingClientRect();
      return r ? {top:Math.round(r.top),left:Math.round(r.left),
        height:Math.round(r.height),width:Math.round(r.width)} : null;
    };
    const input = get('#txt');
    const send = get('#sendTxt');
    const inputStyle = w.getComputedStyle(doc.getElementById('txt'));
    const ratio = window.devicePixelRatio || 1;
    const nativeOffset = window.__roomQaOriginPx || [0, 0];
    const tapX = input ? Math.round(nativeOffset[0] +
      (frameRect.left + input.left + input.width / 2) * ratio) : 0;
    const tapY = input ? Math.round(nativeOffset[1] +
      (frameRect.top + input.top + input.height / 2) * ratio) : 0;
    bridge.record(JSON.stringify({phase,ready:true,
      keyboardClass:app.classList.contains('sh-keyboard-open'),
      hasKeyboardApi:typeof w?.SharikaRoyalKeyboard,
      focusTarget:doc?.activeElement?.id || doc?.activeElement?.tagName || '',
      iframeFocused:!!doc?.hasFocus(),
      owner:get('.host'),firstSeat:get('.grid .seat'),
      header:get('.top'),stage:get('.stage'),composer:get('.sh-composer'),
      dock:get('.dock'),input,send,tapX,tapY,
      gift:get('#bGift'),luckyBox:get('#sh-lucky-box'),
      inputBorder:inputStyle.borderTopWidth,inputOutline:inputStyle.outlineWidth,
      sendX:send?Math.round(nativeOffset[0]+(frameRect.left+send.left+send.width/2)*ratio):0,
      sendY:send?Math.round(nativeOffset[1]+(frameRect.top+send.top+send.height/2)*ratio):0,
      imeInset:app.style.getPropertyValue('--sh-ime-inset'),
      viewportHeight:Math.round(w?.visualViewport?.height || 0),
      frameHeight:Math.round(frameRect.height),
      singleExit:!!doc.querySelector('#exit') && !doc.querySelector('.sh-settings') &&
        w.getComputedStyle(doc.querySelector('#min')).display==='none'}));
  }
  window.SharikaRoomQa = Object.freeze({report});

  // Show the same room iframe from the packaged application without logging
  // into a server: only markup, style, and keyboard anchoring are measured.
  document.getElementById('sp')?.style.setProperty('display','none','important');
  document.querySelectorAll('.auth.on').forEach(el => el.classList.remove('on'));
  frame.addEventListener('load', function onRoomReady() {
    if (!frame.contentDocument?.getElementById('app')) return;
    frame.removeEventListener('load', onRoomReady);
    waitForOpenComposer();
  });
  if (typeof window.openRoom !== 'function') {
    bridge.record('{"phase":"error","reason":"missing openRoom"}');
    return;
  }
  const room={id:'10000006',name:'Sharika WebView Layout QA',emoji:'💎',th:'mid'};
  window.cur=room;
  window.openRoom(room);
})();
