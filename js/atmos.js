/* ==========================================================================
   atmos.js — atmosphere layer on canvas#atmos. PHASE 1: only checks
   whether WebGL2 is available. Nothing is drawn yet, so the canvas stays
   transparent and the CSS world shows through.

   PHASE 2 plan:
   - One fullscreen WebGL2 fragment shader (a single triangle covering the
     screen) that draws everything in one pass:
       fog       - layered noise drifting sideways over the forest sets
       caustics  - wavy light patterns for the lake / ocean (abyss stage)
       bubbles   - small bright dots rising and wobbling in the deep
       sonar     - expanding rings from the centre on each ping
   - Driven by uniforms: uTime (seconds), uStage (stage index, smoothed so
     one look blends into the next), uPointer (beam position, so fog thins
     where the light is) and uRes (canvas size in pixels).
   - Pause the render loop when the tab is hidden.
   - Fallback: if WebGL2 is missing, a small Canvas2D particle system
     (dust / bubbles only). A failed getContext('webgl2') leaves the canvas
     free, so getContext('2d') still works on the same element.
   Reduced motion (D.RM): draw a single still frame and stop.
   ========================================================================== */
(function (D) {
  'use strict';

  D.module('atmos', {
    supported: false, // true when WebGL2 is available
    gl: null,         // kept for the Phase 2 renderer

    init() {
      const canvas = D.$('#atmos');
      if (!canvas) return;
      try {
        this.gl = canvas.getContext('webgl2');
      } catch (e) {
        this.gl = null; // some browsers throw instead of returning null
      }
      this.supported = this.gl !== null;
    }
  });
})(window.DESCENT);
