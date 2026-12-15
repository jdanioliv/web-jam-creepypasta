/* ==========================================================================
   form.js — the sighting report terminal at the bottom of the archive.

   - Reacts while it is filled in: a note per entity, the frame reddens at threat IV / V.
   - Validates on submit with its own messages. The HTML keeps `required` etc. for when
     JS is off, so native validation is switched off here instead.
   - A valid report is stored by memory.js, announced on the bus ('report') and
     "transmitted" line by line into #transmit. Nothing leaves this browser.
   - #wipe clears the terminal's memory after a second, confirming click.
   ========================================================================== */
(function (D) {
  'use strict';

  // Everything the terminal says about each entity: its label in the transmission,
  // the note shown when it is picked, and the last line of the transmission.
  const ENTITIES = {
    slender:    { label: 'THE TALL MAN',          note: 'Don\'t count the trees between you. There is one more every time.',
                  last: 'HE IS IN THE BACKGROUND OF YOUR LAST PHOTO TOO.' },
    bigfoot:    { label: 'THE SASQUATCH',         note: 'Check the footprints. Were they there before you sat down?',
                  last: 'THE PRINTS LEAD TO YOUR DOOR. NONE LEAD AWAY.' },
    skinwalker: { label: 'A MIMIC',               note: 'If it used a voice you know, don\'t answer it.',
                  last: 'SOMEONE WITH YOUR VOICE FILED THIS REPORT AN HOUR AGO.' },
    babayaga:   { label: 'THE WITCH OF THE BOG',  note: 'Did you knock politely? She remembers who didn\'t.',
                  last: 'THE HOUSE HAS TURNED AROUND TO FACE YOU.' },
    chupacabra: { label: 'THE LIVESTOCK STALKER', note: 'Count your animals. Then count them again.',
                  last: 'THE BARN IS EMPTY. THE RED EYES ARE AT YOUR WINDOW NOW.' },
    nessie:     { label: 'SOMETHING IN THE LAKE', note: 'The water was very calm. Lakes are not supposed to be that calm.',
                  last: 'THE WATER IN YOUR GLASS JUST RIPPLED.' },
    kraken:     { label: 'SOMETHING IN THE SEA',  note: 'It was not an island. Islands do not blink.',
                  last: 'THE EYE HAS NOT CLOSED SINCE YOU LOOKED AT IT.' },
    reanimated: { label: 'THE REANIMATED',        note: 'It asked you for a name. Did you give it yours?',
                  last: 'IT HAS LEARNED YOUR NAME. IT WANTS ONE TOO.' },
    visitor:    { label: 'A VISITOR',             note: 'It smiled at you for too long. Did you smile back?',
                  last: 'YOU ALREADY LET IT IN.' },
    unknown:    { label: 'UNIDENTIFIED',          note: 'That\'s alright. It knows what you are.',
                  last: 'WE DON\'T KNOW WHAT IT IS EITHER. IT IS STILL THERE.' }
  };
  const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V'];
  const LEVELS = ['', 'OBSERVED', 'FOLLOWED', 'APPROACHED', 'CONTACT', 'BREACH'];
  // A letter (any alphabet, accents allowed) first, then letters, spaces, . ' and -
  const NAME_RE = /^[\p{L}\p{M}][\p{L}\p{M} .'-]*$/u;
  const LINE_MS = 600;      // pause between transmitted lines
  const WIPE_CONFIRM = 'Click again to wipe — this can\'t be undone';

  let form, nameIn, entitySel, locIn, radios, noteEl, out, wipeBtn;
  let fields;               // key -> its controls; the error text for key lives in #e-<key>
  let busy = false;         // true from a valid submit until "File another report"
  let tearTimer = 0, wipeTimer = 0;
  let wipeArmed = false, wipeLabel = '';

  function threatLevel() {
    const picked = radios.find(r => r.checked);
    return picked ? Number(picked.value) : 0;
  }

  // Each rule returns its error message, or '' when the field is valid.
  // Keys are in page order, so the first failing key is the first invalid control.
  const RULES = {
    name: () => {
      const v = nameIn.value.trim();
      return v.length >= 2 && v.length <= 30 && NAME_RE.test(v) ? '' : 'Enter a name: 2 to 30 letters.';
    },
    entity: () => entitySel.value ? '' : 'Choose what you saw, or "I don\'t know".',
    loc: () => locIn.value.trim().length >= 3 ? '' : 'Enter coordinates or a place, at least 3 characters.',
    threat: () => threatLevel() ? '' : 'Choose a threat level.'
  };

  /* ---------- validation ---------- */

  // Show (or clear, when msg is '') one field's error: aria-invalid, red border, message.
  function show(key, msg) {
    const controls = fields[key];
    controls.forEach(c => {
      if (msg) c.setAttribute('aria-invalid', 'true');
      else c.removeAttribute('aria-invalid');
    });
    controls[0].closest('.field').classList.toggle('invalid', !!msg);
    D.$('#e-' + key).textContent = msg;
  }

  function check(key) {
    const msg = RULES[key]();
    show(key, msg);
    return !msg;
  }

  // While typing we only ever clear an error (as soon as the field becomes valid);
  // new errors wait for the next submit, so nobody gets scolded mid-word.
  function recheck(key) {
    if (fields[key][0].hasAttribute('aria-invalid') && !RULES[key]()) show(key, '');
  }

  /* ---------- reactive feedback ---------- */

  function onEntity() {
    const info = ENTITIES[entitySel.value];
    noteEl.textContent = info ? info.note : '';
    recheck('entity');
  }

  function onThreat() {
    const level = threatLevel();
    form.dataset.threat = String(level);   // ui.css reddens the frame at 4 and shakes it at 5
    if (level === 4) D.log('CONTACT LOGGED. DO NOT OPEN THE DOOR.');
    if (level === 5) {
      D.log('CONTAINMENT BREACH FLAGGED. STAY ON THE LINE.', 'warn');
      if (!D.RM) tear();
    }
    recheck('threat');
  }

  // A 300 ms screen tear (the animation lives in crt.css).
  function tear() {
    clearTimeout(tearTimer);
    document.body.classList.add('tear');
    tearTimer = setTimeout(() => document.body.classList.remove('tear'), 300);
  }

  /* ---------- submit + transmission ---------- */

  function setLocked(locked) {
    busy = locked;
    Array.prototype.forEach.call(form.elements, el => { el.disabled = locked; });
  }

  // textContent only: the witness name and location were typed by the visitor.
  // <div>, not <p>: ui.css spaces out `.dossier p+p`, and a terminal prints lines tight.
  function printLine([text, cls]) {
    const line = document.createElement('div');
    line.textContent = text;
    if (cls) line.className = cls;
    out.appendChild(line);
  }

  // Print the lines one at a time (all at once with reduced motion), then call done().
  function transmit(lines, done) {
    out.textContent = '';
    out.hidden = false;
    if (D.RM) {
      lines.forEach(printLine);
      done();
      return;
    }
    let i = 0;
    (function next() {
      printLine(lines[i++]);
      if (i < lines.length) setTimeout(next, LINE_MS);
      else done();
    })();
  }

  function onSubmit(e) {
    e.preventDefault();
    if (busy) return;

    // Check every field (not just until the first failure) so all the errors show at once.
    const bad = Object.keys(RULES).filter(key => !check(key));
    if (bad.length) {
      fields[bad[0]][0].focus();
      return;
    }

    const name = nameIn.value.trim();
    const entity = entitySel.value;
    const loc = locIn.value.trim();
    const threat = threatLevel();
    const info = ENTITIES[entity] || ENTITIES.unknown;

    setLocked(true);
    const number = D.memory.addReport({ entity, threat, at: Date.now() });
    D.memory.set('name', name);
    D.emit('report', { name, entity, loc, threat, number });

    const lines = [
      ['> ENCRYPTING WITNESS STATEMENT...'],
      ['> UPLINK ESTABLISHED.'],
      ['> REPORT #' + D.util.pad(number, 4) + ' FILED.'],
      ['> WITNESS: ' + name.toUpperCase()],
      ['> ENTITY: ' + info.label],
      ['> LOCATION: ' + loc.toUpperCase()],
      ['> THREAT: ' + ROMAN[threat] + ' — ' + LEVELS[threat]],
      [info.last, 'final-line']
    ];
    if (threat >= 4) lines.push(['IT HAS READ YOUR REPORT TOO.', 'final-line']);

    transmit(lines, () => {
      if (D.audio) D.audio.oneShot('sting');
      const again = document.createElement('button');
      again.type = 'button';            // inside the form, so it must not submit it
      again.className = 'btn btn-ghost';
      again.textContent = 'File another report';
      again.addEventListener('click', fileAnother);
      out.appendChild(again);
      again.focus();                    // the submit button is disabled, so give focus a home
    });
  }

  function fileAnother() {
    out.textContent = '';               // also removes this button, before the form unlocks
    out.hidden = true;
    form.reset();
    delete form.dataset.threat;
    noteEl.textContent = '';
    Object.keys(RULES).forEach(key => show(key, ''));
    setLocked(false);
    nameIn.focus();
  }

  /* ---------- wipe (two clicks, so it can't happen by accident) ---------- */

  function restoreWipe() {
    wipeArmed = false;
    wipeBtn.textContent = wipeLabel;
  }

  function onWipe() {
    clearTimeout(wipeTimer);
    if (!wipeArmed) {
      wipeArmed = true;
      wipeBtn.textContent = WIPE_CONFIRM;
      wipeTimer = setTimeout(restoreWipe, 4000);
      return;
    }
    wipeArmed = false;
    D.memory.wipe();                    // emits 'wipe'; arg.js writes it to the log
    wipeBtn.textContent = 'Memory wiped';
    wipeTimer = setTimeout(restoreWipe, 3000);
  }

  D.module('form', {
    init() {
      form = D.$('#report');
      if (!form) return;
      form.noValidate = true;

      nameIn = D.$('#f-name');
      entitySel = D.$('#f-entity');
      locIn = D.$('#f-loc');
      radios = D.$$('input[name="threat"]', form);
      noteEl = D.$('#n-entity');
      out = D.$('#transmit');
      fields = { name: [nameIn], entity: [entitySel], loc: [locIn], threat: radios };

      nameIn.addEventListener('input', () => recheck('name'));
      locIn.addEventListener('input', () => recheck('loc'));
      entitySel.addEventListener('change', onEntity);
      radios.forEach(r => r.addEventListener('change', onThreat));
      form.addEventListener('submit', onSubmit);

      wipeBtn = D.$('#wipe');
      if (wipeBtn) {
        wipeLabel = wipeBtn.textContent;
        wipeBtn.addEventListener('click', onWipe);
      }
    }
  });
})(window.DESCENT);
