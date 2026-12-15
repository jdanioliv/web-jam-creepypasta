/* ==========================================================================
   minigame.js — "Flashlight Sweep / Anomaly Detection". PHASE 1: placeholder.

   PHASE 2 plan:
   - Opened from the [data-action="sweep"] button in the Chupacabra file.
     The button keeps its hidden attribute until the game exists.
   - Opens #sweep as a modal: a dark field with only the beam lit. An entity
     lurks somewhere in the dark and drifts away from the light.
   - Keep the beam on it to fill an exposure meter. Meanwhile static creeps
     over the screen; expose the entity before the static takes over to win.
   - Controls: pointer / touch drag, plus arrow keys for keyboard players.
     Esc closes and focus goes back to the button.
   - The result is stored on this device only: D.memory.bump('sweeps').
   - Reduced motion (D.RM): the static fades in smoothly instead of
     flickering, and the entity moves more slowly.
   ========================================================================== */
(function (D) {
  'use strict';

  D.module('minigame', {
    init() {
      // Wired now so Phase 2 only has to remove the hidden attribute.
      const btn = D.$('[data-action="sweep"]');
      if (btn) btn.addEventListener('click', () => this.open());
    },

    // PHASE 2: build and show the sweep game inside #sweep.
    open() {}
  });
})(window.DESCENT);
