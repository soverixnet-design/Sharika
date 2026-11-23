/* SHARIKA: New-user welcome reward. Server is sole source of eligibility,
   entitlement, idempotency and expiration. No local client claims. */
(function () {
  'use strict';
  if (window.__sharikaNewUserWelcome) return;
  window.__sharikaNewUserWelcome = true;
  var closedForSession = false, inProgress = false, pending = new Map(), seq = 0;
  var nextCheck = 0, layer = null;
  var oldReply = window.SharikaNativeReply;
  // Bridge interoperability: forward every other callback unchanged.
  window.SharikaNativeReply = function (id, json) {
    var resolve = pending.get(String(id));
    if (!resolve) {
      if (typeof oldReply === 'function') oldReply(id, json);
      return;
    }
    pending.delete(String(id));
    try {
      var response = JSON.parse(json);
      response.ok ? resolve.resolve(response.data || {}) :
        resolve.reject(new Error(response.error || 'Request failed'));
    } catch (error) { resolve.reject(error); }
  };
  function api(method, path) {
    if (!window.SharikaNative || typeof window.SharikaNative.call !== 'function')
      return Promise.reject(new Error('Native API unavailable'));
    return new Promise(function (resolve, reject) {
      var id = '998' + String(Date.now()).slice(-10) + String((++seq) % 1000).padStart(3, '0');
      var timer = setTimeout(function () {
        if (!pending.has(id)) return;
        pending.delete(id);
        reject(new Error('Request timed out'));
      }, 12000);
      pending.set(id, {
        resolve: function (data) { clearTimeout(timer); resolve(data); },
        reject: function (err) { clearTimeout(timer); reject(err); }
      });
      try { window.SharikaNative.call(id, 'api', JSON.stringify({method:method,path:path})); }
      catch (error) { clearTimeout(timer); pending.delete(id); reject(error); }
    });
  }
  function dismiss() {
    closedForSession = true;
    if (layer) { layer.remove(); layer = null; }
  }
  function card(kind, src, label) {
    var wrap = document.createElement('div'); wrap.className = 'sh-welcome-item';
    var image = document.createElement('img');
    image.src = './welcome-new-user-' + src + '.gif';
    image.alt = label; image.loading = 'eager';
    var title = document.createElement('span'); title.textContent = label;
    wrap.append(image,title); return wrap;
  }
  function show(data) {
    if (layer || closedForSession) return;
    layer = document.createElement('div');
    layer.id = 'sh-new-user-welcome';
    layer.className = 'sh-welcome-layer';
    layer.setAttribute('role','dialog');
    layer.setAttribute('aria-modal','true');
    layer.setAttribute('aria-labelledby','sh-welcome-title');
    var dialog = document.createElement('section'); dialog.className = 'sh-welcome-dialog';
    var close = document.createElement('button'); close.className = 'sh-welcome-close';
    close.textContent = '×'; close.type = 'button'; close.setAttribute('aria-label','Claim later');
    close.onclick = dismiss;
    var title = document.createElement('h2'); title.id = 'sh-welcome-title'; title.textContent = 'WELCOME TO SHARIKA';
    var subtitle = document.createElement('p');
    subtitle.textContent = 'Your NEW USER gift pack is ready. Claim your five animated NEW USER rewards in one tap.';
    var art = document.createElement('div'); art.className = 'sh-welcome-grid';
    art.append(card('frame','frame','Gold Frame'),card('frame','amethyst-frame','Amethyst Frame'),card('entry','medal','Entry'),card('medal','medal','Medal'),card('tag','tag','Tag'));
    var lifetime = document.createElement('p'); lifetime.className = 'sh-welcome-lifetime';
    // Expiration is shown in the dialog, never baked into artwork.
    lifetime.textContent = 'These rewards are active for 7 days after you claim them.';
    var message = document.createElement('p'); message.className = 'sh-welcome-message';
    message.setAttribute('role','status');
    var claim = document.createElement('button'); claim.className = 'sh-welcome-claim';
    claim.type = 'button'; claim.textContent = 'CLAIM ALL';
    claim.onclick = async function () {
      if (inProgress) return;
      inProgress = true; claim.disabled = true;
      claim.textContent = 'CLAIMING…'; message.textContent = '';
      try {
        var result = await api('POST','/api/v1/welcome/claim');
        if (!result.claimed || !result.active) throw new Error('Reward could not be activated');
        claim.textContent = 'CLAIMED';
        message.textContent = 'Your NEW USER items were added to your Backpack.';
        window.dispatchEvent(new Event('sharika:welcome-claimed'));
        setTimeout(dismiss,1500);
      } catch (error) {
        message.textContent = 'Claim failed. Please try again.';
        claim.textContent = 'CLAIM ALL'; claim.disabled = false;
      } finally { inProgress = false; }
    };
    var later = document.createElement('button'); later.className = 'sh-welcome-later';
    later.textContent = 'Claim later'; later.type = 'button'; later.onclick = dismiss;
    dialog.append(close,title,subtitle,art,lifetime,claim,message,later);
    layer.append(dialog);
    document.body.appendChild(layer);
    claim.focus();
  }
  async function check() {
    if (closedForSession || layer || inProgress || Date.now() < nextCheck) return;
    nextCheck = Date.now() + 12000;
    try {
      var state = await api('GET','/api/v1/welcome');
      if (state && state.eligible && !state.claimed) show(state);
      else nextCheck = Date.now() + 20000;
    } catch (_) { nextCheck = Date.now() + 20000; }
  }
  var css = document.createElement('link'); css.rel='stylesheet';
  css.href='./welcome-new-user.css'; document.head.appendChild(css);
  // Check after first login and on resume. No reward shown without authenticated API approval.
  setTimeout(check,2000);
  setInterval(check,10000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) check(); });
  window.addEventListener('focus',check);
})();
