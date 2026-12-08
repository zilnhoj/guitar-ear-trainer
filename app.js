// ================= Ear Trainer: intervals, chords, melody and riffs =================
const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const OPEN_STRINGS = [64, 59, 55, 50, 45, 40]; // string 1 (high E) ... string 6 (low E), as MIDI numbers
const STRING_LABELS = ['e', 'B', 'G', 'D', 'A', 'E'];
const FRETS = 12;
const MAJOR_SCALE = [0, 2, 4, 5, 7, 9, 11, 12]; // semitones above the key note

const INTERVALS = [
  { name: 'Minor 2nd', notes: [0, 1] },  { name: 'Major 2nd', notes: [0, 2] },
  { name: 'Minor 3rd', notes: [0, 3] },  { name: 'Major 3rd', notes: [0, 4] },
  { name: 'Perfect 4th', notes: [0, 5] },{ name: 'Tritone', notes: [0, 6] },
  { name: 'Perfect 5th', notes: [0, 7] },{ name: 'Minor 6th', notes: [0, 8] },
  { name: 'Major 6th', notes: [0, 9] },  { name: 'Minor 7th', notes: [0, 10] },
  { name: 'Major 7th', notes: [0, 11] }, { name: 'Octave', notes: [0, 12] }
];

const CHORDS = [
  { name: 'Major', notes: [0, 4, 7, 12] },      { name: 'Minor', notes: [0, 3, 7, 12] },
  { name: 'Dominant 7', notes: [0, 4, 7, 10] }, { name: 'Major 7', notes: [0, 4, 7, 11] },
  { name: 'Minor 7', notes: [0, 3, 7, 10] },    { name: 'Diminished', notes: [0, 3, 6, 12] }
];

// Riffs: each note is [string, fret, beats]. String 1 = high E, string 6 = low E.
const RIFFS = [
  { name: 'Pentatonic climb (A minor)', bpm: 100, notes: [
    [6, 5, 0.5], [6, 8, 0.5], [5, 5, 0.5], [5, 7, 0.5], [4, 5, 0.5], [4, 7, 0.5], [3, 5, 1] ] },
  { name: 'Low E gallop', bpm: 110, notes: [
    [6, 0, 0.5], [6, 0, 0.25], [6, 0, 0.25], [6, 3, 0.5], [6, 5, 0.5], [6, 3, 0.5], [6, 0, 1] ] },
  { name: 'A blues walk', bpm: 120, notes: [
    [5, 0, 0.5], [4, 2, 0.5], [5, 0, 0.5], [4, 4, 0.5], [5, 0, 0.5], [4, 5, 0.5], [5, 0, 0.5], [4, 4, 0.5] ] },
  { name: 'G major scale run', bpm: 100, notes: [
    [6, 3, 0.5], [5, 0, 0.5], [5, 2, 0.5], [5, 3, 0.5], [4, 0, 0.5], [4, 2, 0.5], [4, 4, 0.5], [4, 5, 1] ] },
  { name: 'Descending A minor lick', bpm: 100, notes: [
    [1, 8, 0.5], [1, 5, 0.5], [2, 8, 0.5], [2, 5, 0.5], [3, 7, 0.5], [3, 5, 0.5], [4, 7, 1] ] },
  { name: 'D root-note riff', bpm: 115, notes: [
    [5, 5, 0.5], [5, 5, 0.5], [5, 3, 0.5], [5, 5, 0.5], [6, 3, 0.5], [6, 5, 1.5] ] }
];

// ================= State and helpers =================
const $ = (id) => document.getElementById(id);
const rand = (n) => Math.floor(Math.random() * n);
const pick = (arr) => arr[rand(arr.length)];
const noteName = (midi) => NOTE_NAMES[midi % 12];
const say = (text) => { $('feedback').textContent = text; };

const state = { mode: 'intervals', q: null, answered: false, entry: [], lastRiff: -1 };

const settings = Object.assign(
  { direction: 'up', melodyLength: '4', slow: false },
  JSON.parse(localStorage.getItem('settings') || '{}')
);
function saveSettings() { localStorage.setItem('settings', JSON.stringify(settings)); }

// ================= Audio =================
let ctx = null;
const bufferCache = new Map(); // one plucked-string sound per note, reused
let active = [];               // currently playing sounds, so Play can stop the last question

// iOS only allows audio to start after a tap, so the context is created lazily
function audio() {
  if (!ctx) {
    if (navigator.audioSession) navigator.audioSession.type = 'playback';
    ctx = new (window.AudioContext || window.webkitAudioContext)();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

const midiToFreq = (m) => 440 * Math.pow(2, (m - 69) / 12);

// Karplus-Strong: a burst of noise fed round a short delay loop sounds like a plucked string
function stringBuffer(midi) {
  if (bufferCache.has(midi)) return bufferCache.get(midi);
  const c = audio();
  const sr = c.sampleRate;
  const length = Math.floor(sr * 2.5);
  const buffer = c.createBuffer(1, length, sr);
  const out = buffer.getChannelData(0);
  const period = Math.max(2, Math.round(sr / midiToFreq(midi)));
  const ring = new Float32Array(period);
  for (let i = 0; i < period; i++) ring[i] = Math.random() * 2 - 1;
  let idx = 0;
  for (let i = 0; i < length; i++) {
    const next = (idx + 1) % period;
    const v = ring[idx];
    out[i] = v;
    ring[idx] = 0.498 * (v + ring[next]);
    idx = next;
  }
  bufferCache.set(midi, buffer);
  return buffer;
}

// Play one note at time `when`, letting it ring for `dur` seconds (max 2.4)
function pluck(midi, when, dur = 2.4) {
  const c = audio();
  const src = c.createBufferSource();
  src.buffer = stringBuffer(midi);
  const gain = c.createGain();
  gain.gain.setValueAtTime(0.35, when);
  gain.gain.setValueAtTime(0.35, when + dur);
  gain.gain.linearRampToValueAtTime(0.0001, when + dur + 0.08); // quick fade = stop the string
  src.connect(gain);
  gain.connect(c.destination);
  src.start(when);
  src.stop(when + dur + 0.1);
  active.push(src);
  src.onended = () => { active = active.filter(s => s !== src); };
}

function stopAll() {
  active.forEach(s => { try { s.stop(); } catch (e) {} });
  active = [];
}

// ================= Questions =================
function newQuestion() {
  state.answered = false;
  state.entry = [];
  const m = state.mode;

  if (m === 'intervals') {
    const dir = settings.direction === 'mixed' ? pick(['up', 'down', 'harmonic']) : settings.direction;
    state.q = { option: pick(INTERVALS), root: 40 + rand(17), dir };
    const label = { up: 'ascending', down: 'descending', harmonic: 'together' }[dir];
    say(`What interval did you hear? (${label})`);

  } else if (m === 'chords') {
    state.q = { option: pick(CHORDS), root: 40 + rand(13) };
    say('What chord did you hear?');

  } else if (m === 'melody') {
    const root = 45 + rand(8);          // key note between A2 and E3
    let d = rand(5);                    // start on scale degree 1-5
    const degrees = [d];
    while (degrees.length < Number(settings.melodyLength)) {
      let step;
      do { step = pick([-2, -1, 1, 2]); } while (d + step < 0 || d + step > 7);
      d += step;
      degrees.push(d);
    }
    const notes = degrees.map(x => root + MAJOR_SCALE[x]);
    state.q = { root, notes };
    say(`Key: ${noteName(root)} major. First note: ${noteName(notes[0])}. Tap the notes on the fretboard, then Check.`);
    updateEntry();

  } else { // riffs
    let i;
    do { i = rand(RIFFS.length); } while (RIFFS.length > 1 && i === state.lastRiff);
    state.lastRiff = i;
    state.q = { riff: RIFFS[i] };
    $('riff-name').textContent = `${RIFFS[i].name} (${RIFFS[i].bpm} bpm)`;
    $('riff-tab').hidden = true;
    say('Listen, work it out on your guitar, then tap Show tab.');
  }
  clearAnswerColours();
}

function playQuestion() {
  if (!state.q) newQuestion();
  stopAll();
  const c = audio();
  let t = c.currentTime + 0.05;
  const q = state.q;

  if (state.mode === 'intervals') {
    const notes = q.option.notes.map(n => q.root + n);
    if (q.dir === 'down') notes.reverse();
    const gap = q.dir === 'harmonic' ? 0 : 0.7;
    notes.forEach((n, i) => pluck(n, t + i * gap));

  } else if (state.mode === 'chords') {
    q.option.notes.forEach((n, i) => pluck(q.root + n, t + i * 0.04)); // small gap = strum

  } else if (state.mode === 'melody') {
    [0, 4, 7].forEach((n, i) => pluck(q.root + n, t + i * 0.04, 1.2)); // key chord first, as a reference
    t += 1.6;
    q.notes.forEach((n, i) => pluck(n, t + i * 0.6, 0.55));

  } else {
    const secPerBeat = (60 / q.riff.bpm) * (settings.slow ? 2 : 1);
    q.riff.notes.forEach(([string, fret, beats]) => {
      pluck(OPEN_STRINGS[string - 1] + fret, t, Math.min(beats * secPerBeat * 0.95, 2.4));
      t += beats * secPerBeat;
    });
  }
}

// ================= Scores =================
function loadScore() { return JSON.parse(localStorage.getItem('score-' + state.mode) || '{"correct":0,"total":0}'); }
function saveScore(s) { localStorage.setItem('score-' + state.mode, JSON.stringify(s)); }
function showScore() {
  const s = loadScore();
  const pct = s.total ? Math.round(100 * s.correct / s.total) : 0;
  $('score').textContent = `Score: ${s.correct}/${s.total} (${pct}%)`;
}
function record(ok) {
  const s = loadScore();
  s.total++;
  if (ok) s.correct++;
  saveScore(s);
  showScore();
}

// ================= Intervals and chords (multiple choice) =================
function renderAnswers() {
  const box = $('answers');
  box.innerHTML = '';
  const opts = state.mode === 'chords' ? CHORDS : INTERVALS;
  opts.forEach(opt => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'answer';
    b.textContent = opt.name;
    b.addEventListener('click', () => checkChoice(opt, b));
    box.appendChild(b);
  });
}

function clearAnswerColours() {
  document.querySelectorAll('.answer').forEach(b => { b.className = 'answer'; });
}

function checkChoice(opt, button) {
  if (!state.q) { say('Tap Play first'); return; }
  if (state.answered) return;
  state.answered = true;
  const ok = opt === state.q.option;
  button.classList.add(ok ? 'correct' : 'wrong');
  if (ok) {
    say('✅ Correct! Tap Next.');
  } else {
    say(`❌ It was ${state.q.option.name}. Tap Play to hear it again.`);
    [...document.querySelectorAll('.answer')]
      .find(b => b.textContent === state.q.option.name)
      .classList.add('correct');
  }
  record(ok);
}

// ================= Melody (fretboard entry) =================
function buildFretboard() {
  const fb = $('fretboard');
  const addLabel = (text, extra = '') => {
    const d = document.createElement('div');
    d.className = 'fb-label ' + extra;
    d.textContent = text;
    fb.appendChild(d);
  };
  addLabel('');
  for (let f = 0; f <= FRETS; f++) addLabel(String(f), [3, 5, 7, 9, 12].includes(f) ? 'marker' : '');

  OPEN_STRINGS.forEach((open, s) => {
    addLabel(STRING_LABELS[s]);
    for (let f = 0; f <= FRETS; f++) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'fret' + (f === 0 ? ' open' : '');
      b.setAttribute('aria-label', `String ${s + 1}, fret ${f}, ${noteName(open + f)}`);
      b.addEventListener('click', () => tapFret(open + f, b));
      fb.appendChild(b);
    }
  });
}

function tapFret(midi, button) {
  pluck(midi, audio().currentTime + 0.01, 1.2);
  button.classList.add('hit');
  setTimeout(() => button.classList.remove('hit'), 200);
  const q = state.q;
  if (state.mode === 'melody' && q && !state.answered && state.entry.length < q.notes.length) {
    state.entry.push(midi);
    updateEntry();
  }
}

function updateEntry() {
  $('melody-answer').textContent = 'Your notes: ' + (state.entry.length ? state.entry.map(noteName).join(' ') : '–');
}

function checkMelody() {
  const q = state.q;
  if (!q) { say('Tap Play first'); return; }
  if (state.answered) return;
  if (state.entry.length < q.notes.length) {
    say(`Enter ${q.notes.length} notes (you have ${state.entry.length}).`);
    return;
  }
  state.answered = true;
  // Compare note names, so any octave or string position counts
  const ok = q.notes.every((n, i) => n % 12 === state.entry[i] % 12);
  say(ok ? '✅ Correct! Tap Next.'
         : `❌ It was: ${q.notes.map(noteName).join(' ')}. Tap Play to hear it again.`);
  record(ok);
}

// ================= Riffs =================
function renderTab(notes) {
  const lines = STRING_LABELS.map(l => l + '|-');
  notes.forEach(([string, fret]) => {
    const w = String(fret).length;
    lines.forEach((_, i) => {
      lines[i] += (i === string - 1 ? String(fret) : '-'.repeat(w)) + '--';
    });
  });
  return lines.map(l => l + '|').join('\n');
}

function revealTab() {
  if (!state.q) { say('Tap Play first'); return; }
  $('riff-tab').textContent = renderTab(state.q.riff.notes);
  $('riff-tab').hidden = false;
}

function markRiff(ok) {
  if (!state.q) { say('Tap Play first'); return; }
  if (state.answered) return;
  state.answered = true;
  say(ok ? '✅ Nice. Tap Next for another riff.' : 'Keep at it. Try Half speed, then tap Next when ready.');
  record(ok);
}

// ================= Modes and settings =================
function setMode(mode) {
  state.mode = mode;
  state.q = null;
  state.answered = false;
  state.entry = [];
  stopAll();
  document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t.dataset.mode === mode));
  document.querySelectorAll('[data-for]').forEach(el => {
    el.hidden = !el.dataset.for.split(' ').includes(mode);
  });
  if (mode === 'intervals' || mode === 'chords') renderAnswers();
  if (mode === 'melody') updateEntry();
  if (mode === 'riffs') { $('riff-name').textContent = ''; $('riff-tab').hidden = true; }
  showScore();
  say('Tap Play to hear a question');
}

function bindSetting(id, key, prop, resetQuestion) {
  const el = $(id);
  el[prop] = settings[key];
  el.addEventListener('change', () => {
    settings[key] = el[prop];
    saveSettings();
    if (resetQuestion) { state.q = null; say('Setting changed. Tap Play.'); }
  });
}

// ================= Start up =================
buildFretboard();
bindSetting('direction', 'direction', 'value', true);
bindSetting('melody-length', 'melodyLength', 'value', true);
bindSetting('slow', 'slow', 'checked', false);

document.querySelectorAll('.tab').forEach(tab => tab.addEventListener('click', () => setMode(tab.dataset.mode)));
$('play').addEventListener('click', playQuestion);
$('next').addEventListener('click', () => { newQuestion(); playQuestion(); });
$('undo').addEventListener('click', () => { if (!state.answered) { state.entry.pop(); updateEntry(); } });
$('check').addEventListener('click', checkMelody);
$('reveal').addEventListener('click', revealTab);
$('got-it').addEventListener('click', () => markRiff(true));
$('not-yet').addEventListener('click', () => markRiff(false));

setMode('intervals');

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
