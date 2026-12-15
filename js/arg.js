/* ==========================================================================
   arg.js — the alternate-reality layer.
   Phase 1: the surveillance log in #survlog. It replaces D.log, stays silent
   until the gate opens, then prints its backlog one line at a time.
   Phase 2: empty stubs at the bottom (typed words, fake alerts, mimic text).
   ========================================================================== */
(function (D) {
  'use strict';

  const MAX_LINES = 5;     // older lines are removed
  const LIFE_MS = 16000;   // each line fades out after this
  const FADE_MS = 1300;    // a little longer than the 1.2 s opacity transition in ui.css
  const GAP_MS = 1100;     // pause between queued lines, so they read like a live feed

  const queue = [];        // [text, level] pairs waiting to be printed
  const seen = new Set();  // stage indexes already announced this visit
  let box = null;
  let open = false;        // true once the gate has opened
  let busy = false;        // true while waiting GAP_MS after a line
  let batteryWarned = false;

  /* ---------- printing ---------- */
  function print(text, level) {
    if (!box) return;
    const line = document.createElement('div');
    line.className = level === 'warn' ? 'line warn' : 'line';
    const ts = document.createElement('span');
    ts.className = 'ts';
    ts.textContent = '[' + D.util.hhmmss(new Date()) + ']';
    // append() with a string adds plain text, never HTML (names and device info end up here).
    line.append(ts, ' ' + String(text).toUpperCase());

    D.$$('.line', box).forEach(l => l.classList.add('old'));
    box.appendChild(line);
    while (box.children.length > MAX_LINES) box.firstElementChild.remove();

    setTimeout(() => {
      line.classList.add('gone');
      setTimeout(() => line.remove(), FADE_MS);
    }, LIFE_MS);
  }

  // Prints the next queued line, then waits GAP_MS before the one after it.
  function pump() {
    if (!open || busy) return;
    if (D.RM) {                                   // reduced motion: no drip-feed, show it all now
      while (queue.length) print(...queue.shift());
      return;
    }
    const next = queue.shift();
    if (!next) return;
    print(...next);
    busy = true;
    setTimeout(() => { busy = false; pump(); }, GAP_MS);
  }

  // The real D.log.
  function log(text, level = 'info') {
    queue.push([text, level]);
    pump();
  }

  /* ---------- helpers ---------- */
  function hourLine(h) {
    if (h <= 4) return 'YOU SHOULD BE ASLEEP.';
    if (h <= 11) return 'DAYLIGHT WILL NOT HELP DOWN HERE.';
    if (h <= 18) return 'IT IS DARKER BELOW.';
    return 'GOOD. IT IS ALMOST DARK.';
  }

  // 93000 -> "1 MINUTE", 7200000 -> "2 HOURS"
  function ago(ms) {
    const s = Math.max(1, Math.round(ms / 1000));
    const units = [['DAY', 86400], ['HOUR', 3600], ['MINUTE', 60], ['SECOND', 1]];
    const [unit, size] = units.find(u => s >= u[1]);
    const n = Math.floor(s / size);
    return n + ' ' + unit + (n === 1 ? '' : 'S');
  }

  // 'slender' -> 'The Tall Man' (names come from D.STAGES so there is one source of truth)
  function entityName(id) {
    const st = D.STAGES.find(s => s.entity === id);
    return st ? st.code : id;
  }

  /* ---------- what the log reacts to ---------- */
  function greet(s) {
    const lines = [];
    const add = (text, level = 'info') => lines.push([text, level]);
    if (!s.isReturn) {
      add(`NEW SUBJECT DETECTED. ${s.os} / ${s.browser} / ${s.screen}.`);
      add(`LOCAL TIME ${s.time}. ${hourLine(s.hour)}`);
    } else {
      add(`SUBJECT RETURNED. VISIT #${s.visits}. LOCAL TIME ${s.time}.`);
      if (s.sinceLastMs !== null) add(`LAST SEEN ${ago(s.sinceLastMs)} AGO.`);
      if (s.name) add(`WELCOME BACK, ${s.name}.`);
      if (s.topEntity) add(`YOU SPENT A LONG TIME LOOKING AT ${entityName(s.topEntity)}. IT NOTICED.`);
      add('DO NOT LOOK BEHIND YOU.', 'warn');
    }
    // The greeting goes first, ahead of anything other modules logged while starting up.
    queue.unshift(...lines);
    pump();
  }

  function onGateOpen() {
    if (open) return;
    open = true;
    seen.add(D.state.stage);   // the page starts on this file, so don't announce it
    pump();
  }

  function onStage(e) {
    if (!open || seen.has(e.index)) return;
    seen.add(e.index);
    const st = e.stage;
    const depth = st.depth === null ? '????' : D.util.pad(st.depth, 4);
    log(`FILE ${st.no} OPENED · DEPTH ${depth} M`);
    if (st.id === 'visitors') log('SOMETHING IS WRONG.', 'warn');
  }

  function onBattery(b) {
    if (batteryWarned || !b || b.charging || b.level > 30) return;
    batteryWarned = true;
    log(`BATTERY ${b.level}%. THE LIGHT WILL NOT LAST.`, 'warn');
  }

  function onReport(r) {
    log(`REPORT #${D.util.pad((r && r.number) || 0, 4)} RECEIVED.`);
  }

  function onWipe() {
    log('MEMORY WIPED. SUBJECT UNKNOWN.');
    setTimeout(() => log('WE STILL REMEMBER.', 'warn'), 4000);
  }

  /* ---------- Phase 2 (empty on purpose) ---------- */

  // Phase 2: listen for words typed anywhere on the page (HUMAN, VISITOR, RUN, EYE, HELP and
  // the creature names), remember them with D.memory.addWord() and answer in the log.
  function listenForWords() {}

  // Phase 2: fake system alerts ("CAMERA ACCESS GRANTED") that pop into #alerts.
  // Build them with createElement + textContent; no shaking when D.RM is true.
  function systemAlert(text) {}

  // Phase 2: the .mimic-text .w words scramble on hover, then "correct" themselves into their
  // data-alt version ({os}, {name}, {time}, {screen} filled in from D.memory.summary()).
  function mimicText() {}

  D.module('arg', {
    init() {
      box = D.$('#survlog');
      // Lines core.js buffered before we loaded join the queue; they print once the gate opens.
      queue.push(...D._logBuffer.splice(0));
      D.log = log;

      D.on('gate:open', onGateOpen);
      D.on('memory:ready', greet);
      D.on('memory:battery', onBattery);
      D.on('stage', onStage);
      D.on('report', onReport);
      D.on('wipe', onWipe);

      listenForWords();
      mimicText();
    },
    log,
    systemAlert
  });
})(window.DESCENT);
