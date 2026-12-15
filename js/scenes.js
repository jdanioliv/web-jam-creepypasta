/* ==========================================================================
   scenes.js — one enter / leave pair per stage. PHASE 1: empty hooks.

   On every 'stage' event, leave() runs for the stage we just left and
   enter() for the new one. Each hook gets the D.STAGES entry for its stage.
   Rule for Phase 2: whatever enter() starts (timers, listeners, classes),
   leave() must stop, so effects never leak into the next stage.
   Reduced motion (D.RM): every effect shows its end state instead of
   animating (no flashing, shaking, typing or rapid stepping).
   ========================================================================== */
(function (D) {
  'use strict';

  const HOOKS = {
    threshold: {
      // The calm before. Forest set at rest, nothing hunting yet.
      // PHASE 2: maybe a single branch snap in the audio once the gate opens.
      enter(stage) {},
      leave(stage) {}
    },

    slender: {
      // PHASE 2: the Tall Man moves closer while the visitor STOPS scrolling.
      // A short idle timer (reset on each scroll) steps the tallman plane a
      // little nearer and more central every few seconds. He never moves
      // while you watch him move.
      enter(stage) {},
      leave(stage) {}
    },

    bigfoot: {
      // PHASE 2: under the blood moon (moon plane + .fx-blood), footprints are
      // stamped across the ground in step with scroll velocity: faster scroll,
      // faster stride. Prints fade out behind you.
      enter(stage) {},
      leave(stage) {}
    },

    skinwalker: {
      // PHASE 2: the words in .mimic-text .w rewrite themselves, one at a time,
      // into their data-alt value and get class .bad. Tokens {os} {time} {name}
      // {screen} {visits} are filled from D.memory.summary(). Always written
      // with textContent, never innerHTML (the values come from the browser).
      // leave() puts the original words back.
      enter(stage) {},
      leave(stage) {}
    },

    babayaga: {
      // PHASE 2: the hut on chicken legs sways in jerky stop-motion steps
      // (a few fixed poses, not a smooth tween) and the window's firelight
      // flickers irregularly.
      enter(stage) {},
      leave(stage) {}
    },

    chupacabra: {
      // PHASE 2: pairs of red eyes appear in #eyes out past the fence. They
      // blink, and dart away when the flashlight beam reaches them.
      // Easter egg: one pair is hidden; clicking it 3 times opens #egg
      // (#egg-close hides it again and returns focus).
      enter(stage) {},
      leave(stage) {}
    },

    abyss: {
      // PHASE 2: a Nessie silhouette rises and sinks in the lake, then the lake
      // becomes the sea and the Kraken turns over far below. Sonar pings
      // (atmos rings + audio), then the kraken-eye plane opens and its pupil
      // tracks the cursor.
      enter(stage) {},
      leave(stage) {}
    },

    reanimated: {
      // PHASE 2: lightning at random intervals: body.invert for 100 ms plus
      // D.audio.oneShot('thunder'). Under D.RM: thunder only, no flash.
      enter(stage) {},
      leave(stage) {}
    },

    visitors: {
      // PHASE 2: CRT tearing (body.tear for ~300 ms) at random moments, and the
      // .warning text ("SOMETHING IS WRONG...") glitches in. Under D.RM: no
      // tearing, the warning is simply shown.
      enter(stage) {},
      leave(stage) {}
    }
  };

  // Run one hook; a broken hook must not stop the other one from running.
  function run(stage, kind) {
    const hooks = HOOKS[stage.id];
    if (!hooks || typeof hooks[kind] !== 'function') return;
    try { hooks[kind](stage); }
    catch (e) { console.error('[descent] scenes: ' + kind + '(' + stage.id + ') failed', e); }
  }

  D.module('scenes', {
    init() {
      // Subscribe now: core.js emits the first 'stage' right after every init.
      D.on('stage', e => {
        // On the very first event prev === index (nothing to leave yet).
        if (e.prev !== e.index) run(D.STAGES[e.prev], 'leave');
        run(e.stage, 'enter');
      });
    }
  });
})(window.DESCENT);
