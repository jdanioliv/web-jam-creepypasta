/* ==========================================================================
   camera.js — the scroll camera. PHASE 1: only checks that GSAP is loaded.

   How the rig works (world.css): #world has the perspective, .cam is the
   camera and reads --camZ / --tiltX / --tiltY from :root, and every .plane
   sits --d px behind the screen.

   PHASE 2 plan:
   - Dolly: one ScrollTrigger per .stage section with scrub, mapping that
     section's scroll progress to --camZ, so scrolling pushes the camera
     forward through the .plane depths (far trees slide past, the entity
     plane grows). Reset --camZ when a new set takes over.
   - Tilt: pointer position (desktop) or the gyroscope (D.state.motion,
     unlocked by the gate on iPhone) sets a target angle; each frame
     --tiltX / --tiltY ease toward it (damping, a few degrees at most) so
     the world leans with you instead of snapping.
   - Set crossfades: a GSAP timeline fades the outgoing and incoming .set
     tied to scroll, replacing the fixed 1.4 s CSS opacity transition.
   - Breathing: after a few seconds with no scroll, planes drift with a
     slow, slightly out-of-step scale/translate so the scene feels alive.
   - shake(ms): short jitter on .cam for jump scares.
   Reduced motion (D.RM): no dolly, tilt, breathing or shake. Sets just swap.
   ========================================================================== */
(function (D) {
  'use strict';

  D.module('camera', {
    ready: false, // true once GSAP + ScrollTrigger are registered

    init() {
      if (window.gsap && window.ScrollTrigger) {
        window.gsap.registerPlugin(window.ScrollTrigger);
        this.ready = true;
      } else {
        // The page still works without GSAP: the CSS rig just stays still.
        console.warn('[descent] GSAP / ScrollTrigger not found: the camera will not move.');
      }
    },

    // PHASE 2: shake the camera for ms milliseconds (does nothing when D.RM).
    shake(ms) {}
  });
})(window.DESCENT);
