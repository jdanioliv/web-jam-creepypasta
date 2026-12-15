/* ==========================================================================
   gate.js — the boot screen in front of the archive.
   Browsers only allow sound (and, on iPhone, the motion sensor) after a click,
   so the visitor has to press a button here. That click emits 'gate:open'.
   ========================================================================== */
(function (D) {
  'use strict';

  const TYPE_MS = 18;     // per character
  const LINE_MS = 160;    // small extra pause after each boot line
  const CLOSE_MS = 550;   // the CRT switch-off (crtoff in ui.css) lasts .5 s

  let gate, boot, enter, quiet;
  let opened = false;

  function bootText(s) {
    const lines = [
      'ARCHIVE TERMINAL 7 — NIGHT SHIFT',
      'MOUNTING /DEV/DESCENT ........ OK',
      'LOADING ENTITY FILES (8) ...... OK',
      'CALIBRATING FLASHLIGHT ........ OK',
      `SUBJECT ${s.isReturn ? 'RECOGNISED' : 'UNKNOWN'} · VISIT #${s.visits}`
    ];
    if (!s.isReturn) lines.push('PROCEED WHEN READY.');
    else if (s.name) lines.push(`WELCOME BACK, ${String(s.name).toUpperCase()}.`);
    else lines.push('WE KEPT YOUR SEAT WARM.');
    return lines.join('\n');
  }

  // Types the boot text one character at a time (all at once with reduced motion).
  // textContent only: the stored name was typed by the visitor.
  function typeBoot(text) {
    if (!boot) return;
    if (D.RM) { boot.textContent = text; return; }
    let i = 0;
    (function tick() {
      if (opened) return;   // the visitor already went in, stop typing
      boot.textContent = text.slice(0, ++i);
      if (i < text.length) setTimeout(tick, text[i - 1] === '\n' ? LINE_MS : TYPE_MS);
    })();
  }

  // Only two buttons, so Tab and Shift+Tab both just swap between them.
  function trapTab(e) {
    if (e.key !== 'Tab') return;
    e.preventDefault();
    (document.activeElement === enter ? quiet : enter).focus();
  }

  // iPhone only: the motion sensor needs a permission prompt, asked from inside a click.
  function askMotion() {
    const DOE = window.DeviceOrientationEvent;
    if (!DOE || typeof DOE.requestPermission !== 'function') return;
    try {
      DOE.requestPermission()
        .then(result => { D.state.motion = result; })
        .catch(() => { D.state.motion = 'denied'; });
    } catch (e) {
      D.state.motion = 'denied';
    }
  }

  function openGate(sound) {
    if (opened) return;
    opened = true;

    // 1. Synchronously, still inside the click, so audio.js may start sound in its handler.
    D.state.sound = sound;
    D.state.gateOpen = true;
    D.emit('gate:open', { sound });

    // 2. The motion permission also has to be asked during the click.
    askMotion();

    // 3. Switch the screen off and give the page back.
    document.removeEventListener('keydown', trapTab);
    gate.classList.add('off');
    document.documentElement.classList.remove('gated');
    setTimeout(() => {
      gate.hidden = true;
      const h = D.$('#h-threshold');
      if (h) h.focus({ preventScroll: true });
    }, D.RM ? 0 : CLOSE_MS);
  }

  D.module('gate', {
    init() {
      gate = D.$('#gate');
      boot = D.$('#boot');
      enter = D.$('#enter');
      quiet = D.$('#enter-quiet');

      if (!gate || !enter || !quiet) {
        // No usable gate: open silently once everyone is listening, so the log still flushes.
        if (gate) gate.hidden = true;
        D.on('ready', () => {
          D.state.sound = false;
          D.state.gateOpen = true;
          D.emit('gate:open', { sound: false });
        });
        return;
      }

      // Lock scrolling and always start at the top, under the gate (no scroll restore on reload).
      document.documentElement.classList.add('gated');
      if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
      try { window.scrollTo({ top: 0, left: 0, behavior: 'instant' }); }
      catch (e) { window.scrollTo(0, 0); }   // older browsers don't know 'instant'

      // The buttons work straight away; nobody has to wait for the typing.
      enter.addEventListener('click', () => openGate(true));
      quiet.addEventListener('click', () => openGate(false));
      document.addEventListener('keydown', trapTab);
      enter.focus();

      const s = D.memory ? D.memory.summary() : { isReturn: false, visits: 1, name: null };
      typeBoot(bootText(s));
    }
  });
})(window.DESCENT);
