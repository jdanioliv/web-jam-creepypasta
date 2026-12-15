/* ==========================================================================
   core.js — the shared contract every other file builds on.

   window.DESCENT (alias D in the other files) provides:
     D.RM, D.touch            reduced-motion / coarse-pointer flags
     D.$, D.$$                querySelector helpers
     D.util                   clamp, lerp, smooth, mixHex, rand, pick, pad, hhmm, hhmmss
     D.on(ev, fn) / D.emit(ev, data)   tiny event bus (errors are caught per handler)
     D.module(name, obj)      register a module; obj.init() runs in D.start(), in script order
     D.STAGES                 the 9 stages (data table below)
     D.state                  { stage, sound, gateOpen }
     D.log(text, level)       surveillance log; buffered here until arg.js takes over

   Events:
     'ready'                  all modules initialised
     'stage'   {index, stage, prev}      the stage crossing the middle of the screen changed
     'gate:open' {sound}      emitted synchronously inside the gate button's click
                              (still a user gesture, so audio may start here)
     'memory:ready' summary   see memory.js; fired from memory's 'ready' handler so every
                              module has subscribed. D.memory.summary() is also synchronous.
     'memory:battery' {level, charging}
     'sound'   {on}           HUD sound toggle changed
     'report'  {name, entity, loc, threat, number}
     'wipe'                   memory wiped
   ========================================================================== */
window.DESCENT = (function () {
  'use strict';
  const D = {};
  D.RM = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  D.touch = window.matchMedia('(pointer: coarse)').matches;
  D.$ = (s, r) => (r || document).querySelector(s);
  D.$$ = (s, r) => Array.prototype.slice.call((r || document).querySelectorAll(s));

  /* ---------- helpers ---------- */
  const clamp = (v, a, b) => Math.min(b === undefined ? 1 : b, Math.max(a === undefined ? 0 : a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  D.util = {
    clamp, lerp,
    smooth: t => t * t * (3 - 2 * t),
    mixHex(a, b, t) {
      const A = hex(a), B = hex(b);
      return '#' + A.map((v, i) => Math.round(lerp(v, B[i], t)).toString(16).padStart(2, '0')).join('');
    },
    rand: (a, b) => a + Math.random() * (b - a),
    pick: arr => arr[Math.floor(Math.random() * arr.length)],
    pad: (n, len) => String(n).padStart(len || 2, '0'),
    hhmm: d => String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'),
    hhmmss: d => D.util.hhmm(d) + ':' + String(d.getSeconds()).padStart(2, '0')
  };

  /* ---------- event bus ---------- */
  const handlers = {};
  D.on = (ev, fn) => { (handlers[ev] = handlers[ev] || []).push(fn); };
  D.emit = (ev, data) => {
    (handlers[ev] || []).slice().forEach(fn => {
      try { fn(data); } catch (e) { console.error('[descent] handler for "' + ev + '" failed', e); }
    });
  };

  /* ---------- log buffer (arg.js replaces D.log and flushes this) ---------- */
  D._logBuffer = [];
  D.log = (text, level) => { D._logBuffer.push([text, level || 'info']); };

  /* ---------- the descent ---------- */
  // set: which .set[data-set] environment is shown. depth: metres for the depth meter (null = ????).
  D.STAGES = [
    { id: 'threshold',  no: '00', code: 'The Threshold',         entity: null,         set: 'forest', depth: 0,    sky: ['#141f17', '#050605'], accent: '#4a7c59' },
    { id: 'slender',    no: '01', code: 'The Tall Man',          entity: 'slender',    set: 'forest', depth: 40,   sky: ['#0f1711', '#030403'], accent: '#8fc49b' },
    { id: 'bigfoot',    no: '02', code: 'The Sasquatch',         entity: 'bigfoot',    set: 'forest', depth: 95,   sky: ['#2a0505', '#050202'], accent: '#a31616' },
    { id: 'skinwalker', no: '03', code: 'The Mimics',            entity: 'skinwalker', set: 'road',   depth: 170,  sky: ['#16130e', '#050403'], accent: '#c2b59b' },
    { id: 'babayaga',   no: '04', code: 'The Witch of the Bog',  entity: 'babayaga',   set: 'swamp',  depth: 260,  sky: ['#13261a', '#030805'], accent: '#6fae5e' },
    { id: 'chupacabra', no: '05', code: 'The Livestock Stalker', entity: 'chupacabra', set: 'farm',   depth: 410,  sky: ['#120303', '#000000'], accent: '#d11a1a' },
    { id: 'abyss',      no: '06', code: 'The Abyssal Trench',    entity: 'kraken',     set: 'abyss',  depth: 1800, sky: ['#03161c', '#000304'], accent: '#4a9c8c' },
    { id: 'reanimated', no: '07', code: 'The Reanimated',        entity: 'reanimated', set: 'lab',    depth: 2650, sky: ['#10140f', '#030403'], accent: '#b8d8c0' },
    { id: 'visitors',   no: '08', code: 'The Visitors',          entity: 'visitor',    set: 'house',  depth: null, sky: ['#1a2b1c', '#050605'], accent: '#a31616' }
  ];
  D.state = { stage: 0, sound: false, gateOpen: false };

  /* ---------- modules ---------- */
  const modules = [];
  D.module = (name, obj) => { modules.push([name, obj]); D[name] = obj; return obj; };

  /* ---------- stage watcher: whichever stage crosses the middle of the viewport is active ---------- */
  function watchStages() {
    const sections = D.$$('.stage');
    const links = D.$$('#depth a');
    const readout = D.$('#depth-m');
    const meter = D.$('#depth');
    const root = document.documentElement;

    let started = false;
    function activate(index) {
      if (index < 0 || (started && index === D.state.stage)) return;
      started = true;
      const prev = D.state.stage;
      const st = D.STAGES[index];
      D.state.stage = index;
      document.body.dataset.stage = st.id;
      root.style.setProperty('--sky-top', st.sky[0]);
      root.style.setProperty('--sky-bottom', st.sky[1]);
      root.style.setProperty('--accent', st.accent);
      D.$$('.set').forEach(s => s.classList.toggle('on', s.dataset.set === st.set));
      links.forEach((a, i) => { if (i === index) a.setAttribute('aria-current', 'step'); else a.removeAttribute('aria-current'); });
      if (readout) readout.textContent = st.depth === null ? '????' : D.util.pad(st.depth, 4);
      D.emit('stage', { index, stage: st, prev });
    }

    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver(entries => {
        entries.forEach(e => { if (e.isIntersecting) activate(sections.indexOf(e.target)); });
      }, { rootMargin: '-50% 0px -50% 0px', threshold: 0 });
      sections.forEach(s => io.observe(s));
    }
    activate(0);

    const showMeter = () => { if (meter) meter.classList.toggle('shown', window.scrollY > window.innerHeight * 0.3); };
    window.addEventListener('scroll', showMeter, { passive: true });
    showMeter();
  }

  D.start = function () {
    modules.forEach(([name, m]) => {
      try { if (m && typeof m.init === 'function') m.init(); }
      catch (e) { console.error('[descent] module "' + name + '" failed to start', e); }
    });
    watchStages();
    D.emit('ready');
  };

  return D;
})();
