/* ==========================================================================
   memory.js — "the website remembers you".
   Everything lives in this browser's localStorage and never leaves it.

   API (D.memory):
     summary()            snapshot of the visitor (see summary() below)
     get(key) / set(key, value) / bump(key, n)
     addWord(word)        remember a typed word once
     addReport(report)    store a sighting report, returns its number
     wipe()               forget everything (emits 'wipe')
   Events: 'memory:ready' summary, 'memory:battery' {level, charging}
   ========================================================================== */
(function (D) {
  'use strict';

  const KEY = 'descent.memory.v1';
  const TICK_MS = 5000;        // time-on-page is counted in 5 s steps
  const SAVE_DELAY = 3000;     // hover/depth changes are written at most this often
  const TOP_ENTITY_MS = 4000;  // hover time before an entity "notices" you

  const fresh = () => ({
    v: 1, visits: 0, firstSeen: null, lastSeen: null, totalMs: 0, deepest: 0,
    hover: {}, words: [], eyes: 0, sweeps: 0, reports: [], name: null
  });

  let rec = fresh();       // the record for this browser
  let prevSeen = null;     // lastSeen from the previous visit (null on the first one)
  let battery = null;      // {level, charging} once the Battery API answers
  let saveTimer = 0;
  const watches = [];      // every hover/focus stopwatch, so leaving the page can stop them all

  /* ---------- storage (localStorage can throw in private mode or on file://) ---------- */
  function load() {
    try {
      const data = JSON.parse(localStorage.getItem(KEY));
      if (!data || data.v !== 1) return fresh();
      const r = Object.assign(fresh(), data);
      // Repair anything a half-written or hand-edited record broke.
      ['visits', 'totalMs', 'deepest', 'eyes', 'sweeps'].forEach(k => { r[k] = Number(r[k]) || 0; });
      if (!r.hover || typeof r.hover !== 'object' || Array.isArray(r.hover)) r.hover = {};
      Object.keys(r.hover).forEach(k => { r.hover[k] = Number(r.hover[k]) || 0; }); // "5000" + 10 would glue strings
      if (typeof r.name !== 'string' || !r.name) r.name = null;
      if (!Array.isArray(r.words)) r.words = [];
      if (!Array.isArray(r.reports)) r.reports = [];
      return r;
    } catch (e) {
      return fresh();
    }
  }

  function save() {
    clearTimeout(saveTimer);
    saveTimer = 0;
    try { localStorage.setItem(KEY, JSON.stringify(rec)); }
    catch (e) { /* storage blocked: the record just lives in memory for this visit */ }
  }

  // Batches frequent changes (hover, depth) into a single write.
  function saveSoon() {
    if (!saveTimer) saveTimer = setTimeout(save, SAVE_DELAY);
  }

  /* ---------- device snapshot (read here, shown in the log, never sent anywhere) ---------- */
  function detectOS() {
    const p = (navigator.userAgentData && navigator.userAgentData.platform) || navigator.userAgent || '';
    if (/iPhone|iPad|iPod|iOS/.test(p)) return 'IOS';
    if (/Mac/i.test(p) && navigator.maxTouchPoints > 1) return 'IOS'; // iPadOS pretends to be a Mac
    if (/Android/.test(p)) return 'ANDROID';                          // before Linux: Android UAs say Linux too
    if (/CrOS|Chrome ?OS|Chromium ?OS/i.test(p)) return 'CHROMEOS';
    if (/Win/.test(p)) return 'WINDOWS';
    if (/Mac/i.test(p)) return 'MACOS';
    if (/Linux|X11/.test(p)) return 'LINUX';
    return 'UNKNOWN OS';
  }

  function detectBrowser() {
    const ua = navigator.userAgent || '';
    if (/Edg(e|A|iOS)?\//.test(ua)) return 'EDGE';
    if (/OPR\/|Opera/.test(ua)) return 'OPERA';
    if (/Chrome\/|CriOS\//.test(ua)) return 'CHROME';  // after Edge/Opera: they also say "Chrome"
    if (/Firefox\/|FxiOS\//.test(ua)) return 'FIREFOX';
    if (/Safari\//.test(ua)) return 'SAFARI';          // last: almost every UA says "Safari"
    return 'UNKNOWN BROWSER';
  }

  function detectDevice() {
    let tz = 'UNKNOWN';
    try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || tz; } catch (e) { /* very old browser */ }
    return {
      os: detectOS(),
      browser: detectBrowser(),
      screen: `${screen.width}×${screen.height}`,
      tz,
      lang: navigator.language || 'unknown'
    };
  }

  const device = detectDevice();

  // Chrome/Edge only. Read once; the promise resolves after 'ready', so listeners exist.
  function readBattery() {
    if (typeof navigator.getBattery !== 'function') return;
    try {
      navigator.getBattery().then(b => {
        battery = { level: Math.round(b.level * 100), charging: b.charging };
        D.emit('memory:battery', Object.assign({}, battery));
      }).catch(() => { /* blocked or unsupported: no battery line */ });
    } catch (e) { /* blocked by a permissions policy */ }
  }

  /* ---------- time on page ---------- */
  function trackTime() {
    setInterval(() => { if (!document.hidden) rec.totalMs += TICK_MS; }, TICK_MS);
    // Hiding or closing the tab is the last moment we are sure to get, so write then.
    // Running hover watches stop first: their time is kept, and a hidden tab is not "looking".
    const leave = () => {
      watches.forEach(w => w.stop());
      rec.lastSeen = Date.now();
      save();
    };
    document.addEventListener('visibilitychange', () => { if (document.hidden) leave(); });
    window.addEventListener('pagehide', leave);
  }

  /* ---------- hover time per entity (the dossiers carry data-entity) ---------- */
  // A tiny stopwatch that adds its time to hover[entity] when stopped.
  function stopwatch(entity) {
    let since = 0;
    const w = {
      start() { if (!since) since = performance.now(); },
      stop() {
        if (!since) return;
        rec.hover[entity] = (rec.hover[entity] || 0) + Math.round(performance.now() - since);
        since = 0;
        saveSoon();
      }
    };
    watches.push(w);
    return w;
  }

  function trackHover() {
    D.$$('[data-entity]').forEach(el => {
      const entity = el.dataset.entity;
      // Separate watches so mouse and keyboard reading are both counted.
      const pointer = stopwatch(entity);
      const focus = stopwatch(entity);
      el.addEventListener('pointerenter', pointer.start);
      el.addEventListener('pointerleave', pointer.stop);
      el.addEventListener('focusin', focus.start);
      el.addEventListener('focusout', focus.stop);
    });
  }

  // The entity looked at the longest, if it was looked at for at least TOP_ENTITY_MS.
  function topEntity() {
    let best = null;
    Object.keys(rec.hover).forEach(k => {
      if (rec.hover[k] >= TOP_ENTITY_MS && (!best || rec.hover[k] > rec.hover[best])) best = k;
    });
    return best;
  }

  /* ---------- public ---------- */
  function summary() {
    const now = new Date();
    return {
      visits: rec.visits,
      isReturn: rec.visits > 1,
      sinceLastMs: prevSeen === null ? null : Math.max(0, now.getTime() - prevSeen),
      firstSeen: rec.firstSeen,
      name: rec.name,
      time: D.util.hhmm(now),
      clock: D.util.hhmmss(now),
      hour: now.getHours(),
      os: device.os,
      browser: device.browser,
      screen: device.screen,
      tz: device.tz,
      lang: device.lang,
      battery: battery ? Object.assign({}, battery) : null,
      deepest: rec.deepest,
      totalMs: rec.totalMs,
      reports: rec.reports.length,
      hover: Object.assign({}, rec.hover),
      topEntity: topEntity()
    };
  }

  D.module('memory', {
    init() {
      rec = load();
      prevSeen = typeof rec.lastSeen === 'number' ? rec.lastSeen : null;
      const now = Date.now();
      rec.visits += 1;
      if (!rec.firstSeen) rec.firstSeen = now;
      rec.lastSeen = now;
      save();

      trackTime();
      trackHover();
      D.on('stage', e => {
        if (e.index > rec.deepest) { rec.deepest = e.index; saveSoon(); }
      });
      // Fired from 'ready' so every module has subscribed by then.
      D.on('ready', () => {
        D.emit('memory:ready', summary());
        readBattery();
      });
    },

    summary,

    // Objects and arrays come back as copies, so callers can't edit the record by accident.
    get(key) {
      const v = rec[key];
      if (Array.isArray(v)) return v.slice();
      return v && typeof v === 'object' ? Object.assign({}, v) : v;
    },

    set(key, value) {
      rec[key] = value;
      save();
    },

    bump(key, n = 1) {
      rec[key] = (Number(rec[key]) || 0) + n;
      save();
      return rec[key];
    },

    // Returns true the first time a word is seen.
    addWord(word) {
      const w = String(word).toUpperCase();
      if (rec.words.includes(w)) return false;
      rec.words.push(w);
      save();
      return true;
    },

    // Returns the new count, used as the report number.
    addReport(report) {
      rec.reports.push(Object.assign({ at: Date.now() }, report));
      save();
      return rec.reports.length;
    },

    wipe() {
      try { localStorage.removeItem(KEY); } catch (e) { /* nothing stored anyway */ }
      const now = Date.now();
      rec = Object.assign(fresh(), { visits: 1, firstSeen: now, lastSeen: now });
      prevSeen = null;
      save();
      D.emit('wipe');
    }
  });
})(window.DESCENT);
