/* ==========================================================================
   audio.js — the soundtrack, synthesised live with the Web Audio API (no files).

   Mood: a slow, detuned analog drone that warbles like a stretched tape,
   with wind gusting underneath. Each stage re-balances the mix (STAGE_MIX).

   Graph (Phase 1):
     pad:  4 detuned oscillators -> lowpass (drifting cutoff) -> pad.out  --\
     wind: looping white noise   -> bandpass -> gust          -> wind.out -+-> master -> speakers
     one-shots (thunder, sting) are built when needed and go straight into master.

   API (D.audio): start(), setEnabled(on), oneShot(name), isOn()
   ========================================================================== */
(function (D) {
  'use strict';

  const MASTER = 0.55;   // master volume when sound is on
  const SWELL = 1.3;     // time constant of the master fade-in: ~4 s to arrive (3 time constants)
  const MIX_TC = 1.5;    // time constant of the crossfade between stages

  // Target mix per stage: layer volumes + the pad's lowpass cutoff in Hz.
  // Keep cutoff >= 160: the drift LFO swings it 120 Hz either way.
  // Phase 2: each new layer gets its own column here (a missing column means silent).
  const STAGE_MIX = {
    threshold:  { pad: 0.55, wind: 0.10, cutoff: 380 },
    slender:    { pad: 0.50, wind: 0.30, cutoff: 330 },  // Phase 2: twig snaps, far away
    bigfoot:    { pad: 0.60, wind: 0.35, cutoff: 280 },  // Phase 2: twig snaps, much closer
    skinwalker: { pad: 0.35, wind: 0.15, cutoff: 520 },  // Phase 2: tinnitus whine + reversed static
    babayaga:   { pad: 0.55, wind: 0.08, cutoff: 260 },  // Phase 2: swamp bubbling + fire crackle
    chupacabra: { pad: 0.45, wind: 0.40, cutoff: 360 },
    abyss:      { pad: 0.75, wind: 0.00, cutoff: 170 },  // Phase 2: pressure rumble + sonar pings
    reanimated: { pad: 0.45, wind: 0.20, cutoff: 440 },  // Phase 2: lab hum + thunder
    visitors:   { pad: 0.65, wind: 0.06, cutoff: 620 }
  };

  let ctx = null;        // the AudioContext, created on the first click that asks for sound
  let master = null;     // every sound ends here
  let noise = null;      // 2 s of white noise, shared by the wind and the one-shots
  const layers = {};     // name -> { out: GainNode, ... }, mixed by STAGE_MIX
  let on = false;
  let failed = false;    // no Web Audio in this browser: stay silent, say so once
  let btn = null;
  let sleepTimer = 0;

  /* ---------- small building blocks ---------- */

  // chain(a, b, c) connects a -> b -> c. (Old Safari's connect() returns nothing, so no a.connect(b).connect(c).)
  function chain(...nodes) {
    for (let i = 1; i < nodes.length; i++) nodes[i - 1].connect(nodes[i]);
  }

  function filter(type, freq, q) {
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    return f;
  }

  // A slow sine wave scaled to ±depth, ready to connect to any AudioParam.
  function lfo(rate, depth) {
    const osc = ctx.createOscillator();
    const amount = ctx.createGain();
    osc.frequency.value = rate;
    amount.gain.value = depth;
    osc.connect(amount);
    osc.start();
    return amount;
  }

  function makeNoise(seconds) {
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    return buf;
  }

  function noiseSource() {
    const src = ctx.createBufferSource();
    src.buffer = noise;
    src.loop = true;
    return src;
  }

  // A gain that rises to `peak` in `attack` seconds, then decays exponentially with time
  // constant `decay` (about -35 dB after 4 x decay, so stop the source around then).
  // The attack can't start from 0 (exponential ramps never leave 0), hence 0.0001.
  function envelope(t, peak, attack, decay) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.setTargetAtTime(0, t + attack, decay);
    return g;
  }

  // Glide an AudioParam toward v. setTargetAtTime starts from wherever the param is right now
  // (even halfway through an earlier glide), so changing direction mid-fade never clicks.
  // No cancelScheduledValues on purpose: it would also cancel the starting value set via .value.
  function glide(param, v, tc) {
    param.setTargetAtTime(v, ctx.currentTime, tc);
  }

  /* ---------- layers ---------- */

  function makePad() {
    const sum = ctx.createGain();
    sum.gain.value = 0.25;                      // four voices added together: leave headroom
    const lowpass = filter('lowpass', 380, 0.7);
    const out = ctx.createGain();
    out.gain.value = 0;
    chain(sum, lowpass, out, master);

    // Tape warble: the cutoff drifts slowly, and one shared wobble bends every voice's
    // pitch together, like a stretched cassette.
    lfo(0.05, 120).connect(lowpass.frequency); // ±120 Hz, one cycle every 20 s
    const wow = lfo(0.3, 10);                   // ±10 cents

    // Two saws 0.4 Hz apart beat slowly against each other; the triangles add a hollow fifth and octave.
    [['sawtooth', 55], ['sawtooth', 55.4], ['triangle', 82.6], ['triangle', 110.3]].forEach(([type, hz]) => {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.value = hz;
      wow.connect(osc.detune);
      osc.connect(sum);
      osc.start();
    });
    return { out, lowpass };
  }

  function makeWind() {
    const src = noiseSource();
    const band = filter('bandpass', 700, 0.6);
    // Filtering throws most of the noise away, so the gust stage runs above 1.
    const gust = ctx.createGain();
    gust.gain.value = 1.8;
    lfo(0.07, 1.2).connect(gust.gain);          // gusts swell and drop (0.6 to 3.0)
    lfo(0.11, 250).connect(band.frequency);     // and the whistle shifts pitch as they do
    const out = ctx.createGain();
    out.gain.value = 0;
    chain(src, band, gust, out, master);
    src.start();
    return { out };
  }

  function build() {
    master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);
    noise = makeNoise(2);
    layers.pad = makePad();
    layers.wind = makeWind();
    // Phase 2 layers plug in here the same way, e.g. layers.rumble = makeRumble();
    // then add a 'rumble' column to STAGE_MIX.
    applyMix(D.STAGES[D.state.stage].id, 0.01);   // start on the current stage's mix, no fade
  }

  function applyMix(id, tc) {
    const mix = STAGE_MIX[id] || STAGE_MIX.threshold;
    Object.keys(layers).forEach(name => glide(layers[name].out.gain, mix[name] || 0, tc));
    glide(layers.pad.lowpass.frequency, mix.cutoff, tc);
  }

  /* ---------- one-shots ---------- */

  const SHOTS = {
    // A noise burst low-passed into a rumble that rolls away over ~2.2 s.
    thunder(t) {
      const src = noiseSource();
      src.playbackRate.value = D.util.rand(0.6, 1);   // a slightly different roll every time
      // The lowpass keeps only ~1% of the noise's energy, so the peak gain is well above 1.
      const g = envelope(t, 4, 0.04, 0.55);
      chain(src, filter('lowpass', 220, 1), g, master);
      src.start(t);
      src.stop(t + 2.4);
      src.onended = () => g.disconnect();
    },

    // A sawtooth dropping 420 -> 40 Hz over 1.2 s, with a short bright crack of noise on top.
    sting(t) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(420, t);
      osc.frequency.exponentialRampToValueAtTime(40, t + 1.2);
      const og = envelope(t, 0.45, 0.02, 0.45);
      chain(osc, og, master);
      osc.start(t);
      osc.stop(t + 1.8);
      osc.onended = () => og.disconnect();

      const hiss = noiseSource();
      const ng = envelope(t, 0.5, 0.005, 0.06);
      chain(hiss, filter('highpass', 2500, 0.7), ng, master);
      hiss.start(t);
      hiss.stop(t + 0.35);
      hiss.onended = () => ng.disconnect();
    }
    // Phase 2: more one-shots go here (twig snap, sonar ping, bubble...).
  };

  function oneShot(name) {
    if (!ctx || !on || ctx.state !== 'running' || !SHOTS[name]) return;
    SHOTS[name](ctx.currentTime);
  }

  /* ---------- on / off ---------- */

  function fail(err) {
    if (failed) return;
    failed = true;
    if (btn) {
      btn.disabled = true;
      btn.title = 'Sound is not available in this browser';
    }
    D.log('NO AUDIO DEVICE FOUND. THE ARCHIVE WILL BE SILENT.', 'warn');
    if (err) console.warn('[descent] audio failed to start', err);
  }

  // Create the context on first use, or wake it up. Must run inside a click the first time.
  function boot() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (failed || !AC) { fail(); return false; }
      try {
        ctx = new AC();
        build();
      } catch (err) {
        ctx = null;
        fail(err);
        return false;
      }
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return true;
  }

  function syncButton() {
    if (!btn) return;
    btn.textContent = on ? 'SND ON' : 'SND OFF';
    btn.setAttribute('aria-pressed', String(on));
  }

  function setEnabled(want) {
    const next = !!want && boot();    // boot() only runs when turning on
    on = next;
    D.state.sound = next;
    clearTimeout(sleepTimer);
    if (ctx) {
      // Slow swell in, quick fade out.
      glide(master.gain, next ? MASTER : 0, next ? SWELL : 0.2);
      // Once the fade-out is done, suspend so a muted page costs no CPU.
      if (!next) sleepTimer = setTimeout(() => { if (!on) ctx.suspend().catch(() => {}); }, 1500);
    }
    syncButton();
    D.emit('sound', { on: next });
  }

  function start() {
    setEnabled(true);
    return on;
  }

  // Don't drone on in a background tab.
  function onVisibility() {
    if (!ctx) return;
    if (document.hidden) ctx.suspend().catch(() => {});
    else if (on) ctx.resume().catch(() => {});
  }

  D.module('audio', {
    init() {
      btn = D.$('#snd');
      if (!(window.AudioContext || window.webkitAudioContext)) fail();
      syncButton();
      // A click on the HUD button is a user gesture, so it can create the context
      // even for visitors who came in through "Enter without sound".
      if (btn) btn.addEventListener('click', () => setEnabled(!on));

      // gate:open fires inside the gate's click, so starting audio here is allowed.
      D.on('gate:open', e => { if (e && e.sound) start(); });
      D.on('stage', e => { if (ctx) applyMix(e.stage.id, MIX_TC); });
      document.addEventListener('visibilitychange', onVisibility);
    },
    start,
    setEnabled,
    oneShot,
    isOn: () => on
  });
})(window.DESCENT);
