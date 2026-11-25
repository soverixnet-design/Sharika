/* CC BY 3.0 artwork mapping for existing, server-verified Sharika gift items.
 * This module NEVER adds catalog items or changes prices, recipients, purchases,
 * coins, entitlements, permissions, animation URLs, or live events.
 * Source attribution: app/src/main/assets/sharika-licensed-gifts/LICENSE-ATTRIBUTION.md
 */
(function (root) {
  'use strict';
  const posters = Object.freeze({
    'rose': 'rose.svg',
    'red rose': 'rose.svg',
    'heart': 'heart.svg',
    'pink heart': 'heart.svg',
    'ring': 'ring.svg',
    'engagement ring': 'ring.svg',
    'diamond': 'diamond.svg',
    'blue diamond': 'diamond.svg',
    'rocket': 'rocket.svg',
    'firework rocket': 'rocket.svg',
    'crown': 'crown.svg',
    'royal crown': 'crown.svg'
  });
  function posterFor(gift) {
    if (!gift || typeof gift.name !== 'string') return '';
    // Admin-supplied visual/animation assets always take precedence.
    if (String(gift.image_url || '').trim() ||
        String(gift.animation_url || '').trim()) return '';
    const name = gift.name.trim().toLowerCase().replace(/\s+/g, ' ');
    return posters[name] ? './sharika-licensed-gifts/' + posters[name] : '';
  }
  const api = Object.freeze({posterFor});
  root.SharikaLicensedGiftArt = api;
  // Expose for isolated no-network tests; no user input is interpolated.
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window === 'object' ? window : this);
