/* ==========================================================================
   flashlight.js — the beam. PHASE 1: placeholder.

   The #beam overlay (crt.css) is a radial gradient centred on --mx / --my.
   Those default to the middle of the screen (base.css), so the page is
   already lit in the centre and dark at the edges without any JS.

   PHASE 2 plan:
   - Input: mouse position on desktop, finger drag on touch screens, and
     the gyroscope (D.state.motion) to aim by tilting the phone. Write the
     result to --mx / --my once per animation frame, not per event.
   - Beam size: the beam tightens when the cursor moves fast (a panicked
     sweep shows less) and slowly widens again when you hold still.
   - Flicker: irregular dips in brightness at random intervals, like a
     dying battery, never a regular rhythm.
   - The "fake safe zone": once per visit the beam dims as if it is safe to
     rest, and for a moment something is revealed just beside the cursor
     instead of under it.
   - setIntensity(v): 0..1, how strong the darkness around the beam is
     (scenes.js can dim or brighten it per stage).
   Reduced motion (D.RM): the beam still follows the pointer, but there is
   no flicker and no sudden size jumps.
   ========================================================================== */
(function (D) {
  'use strict';

  D.module('flashlight', {
    init() {
      // Nothing yet: the CSS default (beam in the centre) is the Phase 1 look.
    },

    // PHASE 2: 0 = no darkness, 1 = full darkness around the beam.
    setIntensity(v) {}
  });
})(window.DESCENT);
