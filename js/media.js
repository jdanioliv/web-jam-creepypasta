/* ==========================================================================
   media.js — baked photos + the "haunted VHS" wobble.

   assets/img/manifest.js (written by the image bake script) sets
     window.DESCENT_ASSETS = { "fog": "assets/img/fog.webp", ... }
   Every element with data-img="<slot>" gets that photo if the slot is listed.
   Slots with no file are left alone, so their CSS fallback keeps showing
   (see the :not(.has-img) rules in world.css).

   The wobble: .fx-wonk planes are drawn through the SVG filter #f-wonk.
   Re-rolling its noise seed 8 times a second makes the photos twitch like
   stop-motion footage. It only runs when a wobbly photo is actually on screen.

   API: D.media.has(key), D.media.url(key), D.media.setWonk(scale)
   ========================================================================== */
(function (D) {
  'use strict';

  // manifest.js loads before core.js, so it is already here (or missing: no photos yet).
  const ASSETS = (window.DESCENT_ASSETS && typeof window.DESCENT_ASSETS === 'object') ? window.DESCENT_ASSETS : {};
  const FPS = 8; // low on purpose: stop-motion, not smooth video

  let noise = null; // <feTurbulence id="f-wonk-noise">
  let warp = null;  // the <feDisplacementMap> inside #f-wonk
  let timer = null;

  function has(key) {
    // hasOwnProperty so keys like "constructor" never count as photos
    return Object.prototype.hasOwnProperty.call(ASSETS, key) &&
      typeof ASSETS[key] === 'string' && ASSETS[key] !== '';
  }

  function url(key) {
    return has(key) ? ASSETS[key] : null;
  }

  // Inline-style URLs resolve against index.html, which is where the manifest paths start.
  function cssUrl(path) {
    // Windows backslashes become URL slashes; an encoded quote can't close url("...") early.
    return 'url("' + path.replace(/\\/g, '/').replace(/"/g, '%22') + '")';
  }

  function applyImages() {
    D.$$('[data-img]').forEach(el => {
      const key = el.dataset.img;
      if (!has(key)) return;
      el.style.backgroundImage = cssUrl(ASSETS[key]);
      el.classList.add('has-img');
    });
  }

  function reroll() {
    noise.setAttribute('seed', String(1 + Math.floor(Math.random() * 999))); // 1..999
  }

  // Start or stop the wobble timer. No photos on screen, hidden tab or reduced motion = no work.
  function updateWonk() {
    const want = !D.RM && noise !== null && !document.hidden &&
      D.$('.set.on .fx-wonk.has-img') !== null;
    if (want && timer === null) {
      timer = setInterval(reroll, 1000 / FPS);
    } else if (!want && timer !== null) {
      clearInterval(timer);
      timer = null;
    }
  }

  // How far the filter bends the photo, in px (index.html starts it at 16).
  // Number.isFinite does not coerce, so null / '' / true are ignored instead of becoming 0 or 1.
  function setWonk(scale) {
    warp = warp || D.$('#f-wonk feDisplacementMap');
    if (warp && Number.isFinite(scale)) warp.setAttribute('scale', String(scale));
  }

  D.module('media', {
    init() {
      applyImages();
      noise = D.$('#f-wonk-noise');
      // core.js toggles .set.on right before 'stage', so re-check which photos are visible.
      D.on('stage', updateWonk);
      document.addEventListener('visibilitychange', updateWonk);
      updateWonk();
    },
    has,
    url,
    setWonk
  });
})(window.DESCENT);
