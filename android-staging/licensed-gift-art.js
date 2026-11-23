/* Sharika Android staging: licensed Game Icons in the existing room gift sheet.
 * Purely visual. Gift IDs/prices, entitlements, wallet and sending remain owned by
 * the verified staging connection adapter. Never fabricate or submit gifts here.
 */
(function () {
  'use strict';
  const artwork = Object.freeze({
    Rose: 'rose.svg',
    Heart: 'heart.svg',
    Ring: 'ring.svg',
    Diamond: 'diamond.svg',
    Rocket: 'rocket.svg',
    Crown: 'crown.svg'
  });
  const prefix = './sharika-licensed-gifts/';

  function decorate(doc, room) {
    if (!room || !Array.isArray(room.G)) return;
    const gifts = room.G;
    gifts.forEach(gift => {
      if (!Array.isArray(gift) || !artwork[gift[2]]) return;
      // Preserve images supplied by the authenticated gift catalog.
      if (!gift[4]) gift[4] = prefix + artwork[gift[2]];
    });

    const sheet = doc.getElementById('sheet');
    if (!sheet) return;
    sheet.querySelectorAll('.gf[data-k]').forEach(card => {
      const gift = gifts[Number(card.dataset.k)];
      if (!gift || !artwork[gift[2]]) return;
      if (gift[4] !== prefix + artwork[gift[2]]) return;
      const holder = card.querySelector('span');
      if (!holder || holder.querySelector('img')) return;
      const img = doc.createElement('img');
      img.src = prefix + artwork[gift[2]];
      img.alt = '';
      img.width = 46;
      img.height = 46;
      img.style.cssText = 'width:46px;height:46px;object-fit:contain;display:inline-block';
      holder.replaceChildren(img);
    });
  }

  function mount(frame) {
    let doc;
    try { doc = frame.contentDocument; } catch (_) { return; }
    if (!doc || !doc.documentElement || doc.documentElement.dataset.sharikaGiftArt) return;
    doc.documentElement.dataset.sharikaGiftArt = 'true';
    const sync = () => {
      try { decorate(doc, frame.contentWindow); } catch (_) {
        // Cross-origin/third-party room frames retain their existing artwork.
      }
    };
    let pending = false;
    const observer = new MutationObserver(() => {
      if (pending) return;
      pending = true;
      queueMicrotask(() => { pending = false; sync(); });
    });
    observer.observe(doc.documentElement, {childList: true, subtree: true});
    sync();
  }

  function ready() {
    const frame = document.getElementById('rf');
    if (!frame) return;
    frame.addEventListener('load', () => mount(frame));
    mount(frame);
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', ready, {once: true});
  } else {
    ready();
  }
})();
