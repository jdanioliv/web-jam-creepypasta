/* THE DESCENT — scroll-driven horror.
   One idea: scrolling is walking. Each scene is a set of numbers (palette + how much
   forest / water / fog / monster is visible). We blend between neighbouring scenes
   as you scroll and write the result into CSS variables. */
(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const root = document.documentElement;
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const mix = (a, b, t) => {
    const A = hex(a), B = hex(b);
    return '#' + A.map((v, i) => Math.round(lerp(v, B[i], t)).toString(16).padStart(2, '0')).join('');
  };

  /* ---------- the scenes ---------- */
  const D = { forest: 0, water: 0, fog: .3, slender: 0, storm: 0, hut: 0, eyes: 0, kraken: 0, eye: 0,
              house: 0, dark: .6, moonO: 0, moonS: 14, moonY: 14, moon: '#dfe6d6' };
  const S = [
    // 0 Threshold — a quiet house at night, someone in the window
    { c1: '#16201f', c2: '#050707', ac: '#f0c872', tx: '#e8e5da', house: 1, fog: .3, dark: .55, moonO: .55, moonS: 13, moonY: 12, moon: '#cfe3d0' },
    // 1 Slenderman — the treeline, blood moon rises
    { c1: '#2a0a0e', c2: '#050202', ac: '#d8c9bd', tx: '#e8dede', forest: 1, fog: .45, slender: .55, dark: .66, moonO: .95, moonS: 24, moonY: 7, moon: '#b3121a' },
    // 2 Bigfoot — fog
    { c1: '#222a24', c2: '#070a08', ac: '#d4c49c', tx: '#e8e6da', forest: 1, fog: .9, slender: .25, dark: .62, moonO: .5, moonS: 18, moonY: 10, moon: '#8d6a63' },
    // 3 Skinwalkers — dry desert road, dim
    { c1: '#2a1408', c2: '#0a0402', ac: '#ff7a2f', tx: '#f0e2d2', forest: .22, fog: .15, dark: .8, moonO: .8, moonS: 11, moonY: 18, moon: '#d8561f' },
    // 4 Baba Yaga — swamp green
    { c1: '#10261a', c2: '#030a06', ac: '#9be04c', tx: '#e3ecd8', forest: .9, fog: .6, hut: 1, dark: .66, moonO: .35, moonS: 16, moonY: 8, moon: '#9bd45a' },
    // 5 Chupacabra — red night, eyes
    { c1: '#2b0707', c2: '#080000', ac: '#ff3a3a', tx: '#f2dede', forest: .45, fog: .2, eyes: 1, dark: .86, moonO: .9, moonS: 20, moonY: 9, moon: '#c4161c' },
    // 6 Nessie — loch mist
    { c1: '#34484c', c2: '#0a1518', ac: '#9fd6d0', tx: '#e4eeee', water: .65, fog: .8, dark: .55, moonO: .7, moonS: 12, moonY: 12, moon: '#e7eef0' },
    // 7 Kraken — deep sea, the eye opens
    { c1: '#04283a', c2: '#010810', ac: '#4fd1c5', tx: '#d9eeee', water: 1, fog: .18, kraken: 1, eye: 1, dark: .9, moonO: 0 },
    // 8 Frankenstein — storm and lightning
    { c1: '#1a222e', c2: '#06080b', ac: '#9ad7ff', tx: '#e2eaf2', forest: .1, storm: 1, fog: .35, dark: .66, moonO: 0 },
    // 9 The Visitors — back to the house, but wrong
    { c1: '#1d1d1d', c2: '#000000', ac: '#f2f2f2', tx: '#efefef', house: 1, fog: .5, slender: .12, eyes: .25, dark: .88, moonO: .55, moonS: 13, moonY: 12, moon: '#e5e5dc' }
  ].map(s => ({ ...D, ...s }));
  const NUM = ['forest', 'water', 'fog', 'slender', 'storm', 'hut', 'eyes', 'kraken', 'eye', 'house', 'dark', 'moonO', 'moonS', 'moonY'];

  const scenes = $$('.scene');
  const state = { f: 0, active: 0, v: { ...S[0] } };
  let centers = [];
  const measure = () => { centers = scenes.map(el => el.offsetTop + el.offsetHeight / 2); };

  /* ---------- procedural forest (3 depth layers of black silhouettes) ---------- */
  function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  const R = rng(1313);
  const rr = (a, b) => a + R() * (b - a);
  const pine = (x, h, w) => {
    const y = 900, tiers = 6;
    let d = `M${x - w * .03} ${y}L${x - w * .03} ${y - h * .2}L${x + w * .03} ${y - h * .2}L${x + w * .03} ${y}Z`;
    for (let k = 0; k < tiers; k++) {
      const base = y - h * (.12 + .14 * k), tip = base - h * .26, half = w * .5 * (1 - k * .15);
      const j = rr(-.06, .06) * w;
      d += `M${x + j} ${tip}L${x + half} ${base}L${x + half * .2} ${base - 6}L${x - half * .2} ${base - 6}L${x - half} ${base}Z`;
    }
    return d;
  };
  const trunk = (x, w) => {
    const lean = rr(-30, 30);
    let d = `M${x - w / 2} 900L${x - w * .32 + lean} -60L${x + w * .32 + lean} -60L${x + w / 2} 900Z`;
    for (let i = 0; i < 3; i++) { // bare branches
      const by = rr(80, 620), dir = R() < .5 ? -1 : 1, len = rr(90, 220);
      d += `M${x + lean * (1 - by / 900)} ${by}l${dir * len} ${-rr(40, 120)}l${-dir * 4} 12l${-dir * (len - 6)} ${rr(40, 100)}Z`;
    }
    return d;
  };
  const put = (id, d) => { const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', d); $(id).appendChild(p); };
  { let d = ''; for (let i = 0; i < 34; i++) d += pine(rr(-40, 1640), rr(300, 460), rr(90, 140)); put('#L1', d); }
  { let d = ''; for (let i = 0; i < 17; i++) d += pine(rr(-60, 1660), rr(560, 780), rr(150, 220)); put('#L2', d); }
  { let d = ''; [-10, 120, 330, 1270, 1480, 1610].forEach(x => d += trunk(x + rr(-30, 30), rr(70, 120))); put('#L3', d); }

  /* waves */
  const wave = (amp) => { let d = 'M0 90 Q100 ' + (90 - amp) + ' 200 90'; for (let i = 1; i < 16; i++) d += ' T' + (200 * (i + 1)) + ' 90'; return d + ' L3200 200 L0 200Z'; };
  $('#wave1').setAttribute('d', wave(55));
  $('#wave2').setAttribute('d', wave(38));
  $$('.waves').forEach(w => w.setAttribute('viewBox', '0 0 3200 200'));

  /* ---------- nav ---------- */
  const navUl = $('#nav ul');
  scenes.forEach((s, i) => {
    const li = document.createElement('li');
    li.innerHTML = `<a href="#${s.id}" data-i="${i}"><span>${s.dataset.name}</span></a>`;
    navUl.appendChild(li);
  });
  const navLinks = $$('#nav a');

  /* ---------- scroll → world ---------- */
  const setVar = (k, v) => root.style.setProperty(k, v);
  let lastJumpY = 0;
  const jumpSpots = [58, 18, 78, 36, 88, 8, 66];
  let spot = 0;

  function update() {
    const y = scrollY + innerHeight * .5;
    let i = 0;
    while (i < centers.length - 1 && y > centers[i + 1]) i++;
    let t = 0;
    if (y > centers[0] && i < centers.length - 1) t = clamp((y - centers[i]) / (centers[i + 1] - centers[i]));
    const e = t * t * (3 - 2 * t);
    const A = S[i], B = S[Math.min(i + 1, S.length - 1)];
    const v = state.v;
    NUM.forEach(k => { v[k] = lerp(A[k], B[k], e); });
    v.c1 = mix(A.c1, B.c1, e); v.c2 = mix(A.c2, B.c2, e); v.ac = mix(A.ac, B.ac, e);
    v.tx = mix(A.tx, B.tx, e); v.moon = mix(A.moon, B.moon, e);
    state.f = i + e;
    state.active = Math.round(state.f);

    const max = document.documentElement.scrollHeight - innerHeight;
    const p = max > 0 ? clamp(scrollY / max) : 0;
    setVar('--p', p.toFixed(4));
    setVar('--c1', v.c1); setVar('--c2', v.c2); setVar('--ac', v.ac); setVar('--tx', v.tx); setVar('--moon', v.moon);
    setVar('--moonO', v.moonO.toFixed(3)); setVar('--moonS', v.moonS.toFixed(2) + 'vmin'); setVar('--moonY', (v.moonY - p * 6).toFixed(2) + 'vh');
    setVar('--house', v.house.toFixed(3)); setVar('--forest', v.forest.toFixed(3)); setVar('--water', v.water.toFixed(3));
    setVar('--fog', v.fog.toFixed(3)); setVar('--slender', v.slender.toFixed(3)); setVar('--sl', v.slender.toFixed(3));
    setVar('--hut', v.hut.toFixed(3)); setVar('--kraken', v.kraken.toFixed(3)); setVar('--eye', v.eye.toFixed(3));
    setVar('--dark', v.dark.toFixed(3));
    // the kraken's eye opens between chapter VII's arrival and its middle
    setVar('--open', clamp((state.f - 6.8) / .55).toFixed(3));

    navLinks.forEach((a, k) => a.classList.toggle('on', k === state.active));

    // Slenderman is never where you left him
    if (!RM && v.slender > .1 && Math.abs(scrollY - lastJumpY) > 520) {
      lastJumpY = scrollY;
      const el = $('#slender');
      el.style.visibility = 'hidden';
      setTimeout(() => { spot = (spot + 1) % jumpSpots.length; el.style.left = jumpSpots[spot] + '%'; el.style.visibility = ''; }, 110);
    }
    audioUpdate();
  }
  let ticking = false;
  addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(() => { ticking = false; update(); }); } }, { passive: true });
  addEventListener('resize', () => { measure(); sizeCanvas(); update(); });

  /* ---------- reveal on scroll ---------- */
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); } }), { threshold: .25 });
  $$('.reveal').forEach(el => io.observe(el));

  /* ---------- flashlight + kraken eye follow the pointer ---------- */
  let tx = innerWidth / 2, ty = innerHeight / 2, mx = tx, my = ty, havePointer = false;
  addEventListener('pointermove', e => { havePointer = true; tx = e.clientX; ty = e.clientY; }, { passive: true });
  const iris = $('#keye .iris');

  /* ---------- particles: fog motes / bubbles / rain ---------- */
  const cv = $('#motes'), cx = cv.getContext('2d');
  let W = 0, H = 0, dpr = 1;
  function sizeCanvas() { dpr = Math.min(devicePixelRatio || 1, 2); W = cv.width = innerWidth * dpr; H = cv.height = innerHeight * dpr; }
  const N = innerWidth < 700 ? 55 : 120;
  const motes = Array.from({ length: N }, () => ({ x: Math.random(), y: Math.random(), r: .6 + Math.random() * 2, s: .3 + Math.random() * .9, ph: Math.random() * 6.28 }));
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(50, now - last); last = now;
    // smooth flashlight
    if (!havePointer) { tx = innerWidth * (.5 + .22 * Math.sin(now / 2600)); ty = innerHeight * (.5 + .18 * Math.cos(now / 3300)); }
    mx += (tx - mx) * .12; my += (ty - my) * .12;
    setVar('--mx', mx.toFixed(1) + 'px'); setVar('--my', my.toFixed(1) + 'px');
    if (iris && state.v.eye > .05) {
      const dx = clamp((tx / innerWidth - .5) * 2, -1, 1), dy = clamp((ty / innerHeight - .5) * 2, -1, 1);
      iris.style.transform = `translate(${dx * 38}px,${dy * 18}px)`;
    }
    // draw
    const v = state.v, w = v.water;
    cx.clearRect(0, 0, W, H);
    if (!RM) {
      cx.lineWidth = 1.2 * dpr;
      for (const m of motes) {
        m.y += lerp(.12, -1, w) * m.s * 6e-5 * dt;
        m.x += (Math.sin(now * .0004 + m.ph) * 3e-5 + (1 - w) * 2e-5) * dt;
        if (m.y < -.05) m.y = 1.05; if (m.y > 1.05) m.y = -.05;
        if (m.x > 1.05) m.x = -.05; if (m.x < -.05) m.x = 1.05;
        const X = m.x * W, Y = m.y * H;
        if (w > .4) { cx.strokeStyle = 'rgba(190,240,240,.35)'; cx.beginPath(); cx.arc(X, Y, m.r * 2.4 * dpr, 0, 6.3); cx.stroke(); }
        else { cx.fillStyle = 'rgba(230,238,232,.26)'; cx.beginPath(); cx.arc(X, Y, m.r * dpr, 0, 6.3); cx.fill(); }
      }
      if (v.storm > .25) { // rain
        cx.strokeStyle = `rgba(190,215,245,${.32 * v.storm})`; cx.lineWidth = 1 * dpr; cx.beginPath();
        for (let k = 0; k < 70; k++) {
          const m = motes[k % motes.length];
          const X = ((m.x * 3.7 + k * .137 + now * 2e-5 * 0) % 1) * W, Y = ((m.y * 5 + now * (.0008 + m.s * .0004) + k * .09) % 1) * H;
          cx.moveTo(X, Y); cx.lineTo(X - 9 * dpr, Y + 28 * dpr);
        }
        cx.stroke();
      }
    }
    requestAnimationFrame(frame);
  }

  /* ---------- lightning ---------- */
  const flashEl = $('#flash');
  function flashOnce() {
    flashEl.style.transition = 'none'; flashEl.style.opacity = .8;
    requestAnimationFrame(() => requestAnimationFrame(() => { flashEl.style.transition = 'opacity .7s ease-out'; flashEl.style.opacity = 0; }));
  }
  function bolt() {
    if (!RM && state.v.storm > .55 && !document.hidden) { flashOnce(); setTimeout(flashOnce, 130 + Math.random() * 120); setTimeout(thunder, 250); }
    setTimeout(bolt, 2200 + Math.random() * 4200);
  }

  /* ---------- skinwalker text: words swap for a moment ---------- */
  const words = $$('.mimic .w');
  words.forEach(w => { w.dataset.o = w.textContent; });
  setInterval(() => {
    if (RM || state.active !== 3 || document.hidden) return;
    const w = words[Math.floor(Math.random() * words.length)];
    w.textContent = w.dataset.alt; w.classList.add('bad');
    setTimeout(() => { w.textContent = w.dataset.o; w.classList.remove('bad'); }, 650);
  }, 2100);

  /* ---------- eyes in the dark + the easter egg ---------- */
  const eyesBox = $('#eyes');
  let found = 0;
  const toastEl = $('#toast'); let toastT;
  function toast(msg) { toastEl.textContent = msg; toastEl.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => toastEl.classList.remove('show'), 2600); }
  function spawnEye() {
    if (document.hidden || state.v.eyes < .2 || eyesBox.children.length > 2) return;
    const el = document.createElement('div');
    el.className = 'eye';
    el.style.left = (6 + Math.random() * 82) + '%'; el.style.top = (12 + Math.random() * 72) + '%';
    el.setAttribute('role', 'button'); el.setAttribute('aria-label', 'A pair of eyes in the dark');
    el.addEventListener('click', () => {
      el.remove(); found++;
      if (found >= 3) { openEgg(); found = 0; }
      else toast(found === 1 ? 'Something blinked back. 2 more.' : 'It knows you are looking. 1 more.');
    });
    eyesBox.appendChild(el);
    setTimeout(() => el.remove(), 4300);
  }
  setInterval(spawnEye, 2300);
  const egg = $('#egg');
  function openEgg() { egg.hidden = false; sting(); $('#eggClose').focus(); }
  $('#eggClose').addEventListener('click', () => { egg.hidden = true; });
  addEventListener('keydown', e => { if (e.key === 'Escape') egg.hidden = true; });

  /* ---------- sound: all synthesised, so there is nothing to license ---------- */
  let ac, master, lp, bp, nGain, on = false, noiseBuf;
  function startAudio() {
    ac = new (window.AudioContext || window.webkitAudioContext)();
    master = ac.createGain(); master.gain.value = 0; master.connect(ac.destination);
    lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420; lp.connect(master);
    [55, 55.8, 82.4, 110.9].forEach((f, i) => {
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = i < 2 ? 'sawtooth' : 'sine'; o.frequency.value = f; g.gain.value = i < 2 ? .1 : .06;
      o.connect(g); g.connect(lp); o.start();
      if (i === 1) { const l = ac.createOscillator(), lg = ac.createGain(); l.frequency.value = .07; lg.gain.value = 1.6; l.connect(lg); lg.connect(o.frequency); l.start(); }
    });
    noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const n = ac.createBufferSource(); n.buffer = noiseBuf; n.loop = true;
    bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 700; bp.Q.value = .7;
    nGain = ac.createGain(); nGain.gain.value = .05;
    n.connect(bp); bp.connect(nGain); nGain.connect(master); n.start();
  }
  function audioUpdate() {
    if (!ac || !on) return;
    const v = state.v, t = ac.currentTime;
    lp.frequency.setTargetAtTime(lerp(520, 170, v.water) - v.eye * 40, t, .3);
    bp.frequency.setTargetAtTime(lerp(900, 260, v.water), t, .3);
    nGain.gain.setTargetAtTime(.03 + v.fog * .05 + v.storm * .06, t, .3);
  }
  function burst(len, freq, gain) {
    if (!ac || !on) return;
    const n = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(), t = ac.currentTime;
    n.buffer = noiseBuf; f.type = 'lowpass'; f.frequency.value = freq;
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(.001, t + len);
    n.connect(f); f.connect(g); g.connect(master); n.start(t); n.stop(t + len);
  }
  function thunder() { burst(2.2, 220, .9); }
  function sting() {
    if (!ac || !on) return;
    const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime;
    o.type = 'sawtooth'; o.frequency.setValueAtTime(420, t); o.frequency.exponentialRampToValueAtTime(40, t + 1.2);
    g.gain.setValueAtTime(.5, t); g.gain.exponentialRampToValueAtTime(.001, t + 1.3);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + 1.4); burst(.6, 3000, .6);
  }
  const sndBtn = $('#snd');
  sndBtn.addEventListener('click', () => {
    if (!ac) startAudio();
    on = !on;
    ac.resume();
    master.gain.setTargetAtTime(on ? .5 : 0, ac.currentTime, .5);
    sndBtn.textContent = 'Sound: ' + (on ? 'on' : 'off');
    sndBtn.setAttribute('aria-pressed', on);
    audioUpdate();
  });

  /* ---------- the report form (a tiny game: who is hunting you?) ---------- */
  const NAMES = { slender: 'Slenderman', bigfoot: 'Bigfoot', skin: 'a Skinwalker', baba: 'Baba Yaga', chupa: 'the Chupacabra', frank: "Frankenstein's creature", visitor: 'one of the Visitors' };
  const LINES = {
    slender: 'He stands at the edge of every photo you have taken this week. Check the background.',
    bigfoot: 'It is not hostile. It is only curious, and enormous, and it has been walking beside you for hours.',
    skin: 'The next time somebody you love calls from outside, ask them a question only they would know.',
    baba: 'Keep a kind word ready. She likes a polite guest, and you will not like her alternative.',
    chupa: 'Lock the animals in tonight. Then lock yourself in too.',
    frank: 'Be gentle. It only wants somebody to say it is not a monster.',
    visitor: 'They are already inside. They will be perfectly polite. Do not ask them what they are.',
    kraken: 'It has seen you from below. Stay off the water and away from boats, bridges and bathtubs.',
    nessie: 'It is shy. It is also very large, and it is exactly as old as the loch.'
  };
  const form = $('#report'), result = $('#result'), close = $('#close'), dist = $('#dist');
  close.addEventListener('input', () => { dist.textContent = close.value; });
  form.addEventListener('submit', e => {
    e.preventDefault();
    const d = new FormData(form);
    const name = (d.get('who') || '').toString().trim().slice(0, 30) || 'Stranger';
    let saw = d.get('saw'), place = d.get('where');
    let key = saw, label = NAMES[saw];
    if (saw === 'water') { key = place === 'lake' ? 'nessie' : 'kraken'; label = place === 'lake' ? 'the Loch Ness Monster' : 'the Kraken'; }
    const nights = Math.max(1, 11 - Number(d.get('close')));
    result.hidden = false;
    result.textContent = '';
    const strong = document.createElement('strong'); strong.textContent = `It was ${label}.`;
    const p1 = document.createElement('p'); p1.textContent = `${name}, your report has been filed. It was ${d.get('close')}/10 close, which means it will be back in ${nights} night${nights > 1 ? 's' : ''}.`;
    const p2 = document.createElement('p'); p2.textContent = LINES[key];
    result.append(strong, p1, p2);
    result.scrollIntoView({ behavior: RM ? 'auto' : 'smooth', block: 'center' });
    if (!RM) flashOnce();
    sting();
  });

  /* ---------- go ---------- */
  sizeCanvas(); measure(); update();
  addEventListener('load', () => { measure(); update(); });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { measure(); update(); });
  requestAnimationFrame(frame);
  bolt();
})();
