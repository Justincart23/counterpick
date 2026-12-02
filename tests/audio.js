// Plays every sound effect into a mock Web Audio graph and checks each one schedules sound
// with valid parameters (exponential ramps to positive values, finite frequencies and gains).
//   node tests/audio.js
const fs = require('fs');
const { load, SOURCE, advance } = require('./env');

const problems = [];
let started = 0;
class Param {
  setValueAtTime(v) { if (!Number.isFinite(v)) problems.push(`setValueAtTime(${v})`); return this }
  exponentialRampToValueAtTime(v, t) { if (!(v > 0) || !Number.isFinite(t)) problems.push(`exponentialRamp(${v}, ${t})`); return this }
  linearRampToValueAtTime(v, t) { if (!Number.isFinite(v) || !Number.isFinite(t)) problems.push(`linearRamp(${v}, ${t})`); return this }
  setTargetAtTime(v, t, k) { if (!Number.isFinite(v) || !Number.isFinite(t) || !(k > 0)) problems.push(`setTarget(${v}, ${t}, ${k})`); return this }
  set value(v) { if (!Number.isFinite(v)) problems.push(`value=${v}`) }
  get value() { return 1 }
}
class Node {
  constructor() { for (const k of ['frequency', 'gain', 'Q', 'threshold', 'ratio', 'attack', 'release', 'detune']) this[k] = new Param() }
  connect(n) { return n }
  start() { started++ }
  stop() {}
}
class MockAudioContext {
  static now = 0; // shared clock the test advances between effects
  constructor() { this.sampleRate = 44100; this.destination = new Node() }
  get currentTime() { return MockAudioContext.now }
  createOscillator() { return new Node() } createGain() { return new Node() } createBiquadFilter() { return new Node() }
  createDynamicsCompressor() { return new Node() } createWaveShaper() { return new Node() } createBufferSource() { return new Node() } createConvolver() { return new Node() }
  createBuffer(c, n) { return { getChannelData: () => new Float32Array(n) } }
}

(async () => {
  const { api: A } = await load();
  globalThis.AudioContext = MockAudioContext;
  A.initAudio();
  A.game.bg = false;
  const keys = [...new Set([...fs.readFileSync(SOURCE, 'utf8').matchAll(/case'([a-z]+)':/g)].map((m) => m[1]))];
  const silent = [];
  for (const k of keys) {
    const before = started;
    MockAudioContext.now += 0.2; // step past the game's per-window voice cap before each effect
    A.sfx(k);
    if (started === before) silent.push(k);
  }
  // the music is three songs: every file must exist, menus take the theme, and a match keeps one song from start to finish
  const files = Object.values(A.MUSIC).map(m => m.f);
  for (const f of files) if (!fs.existsSync(require('path').join(__dirname, '..', f))) silent.push('music file ' + f);
  for (const k in A.MUSIC) A.musicTr[k] = { buf: null, src: null, g: null, off: 0 };
  const want = (state, bg) => { A.game.state = state; A.game.bg = bg; return A.musicWant() };
  if (want('ready', true) !== 'menu' || want('over', false) !== 'menu') problems.push('music: menus and results should play the Cuud theme');
  A.musicNext(); const song = want('pick', false);
  if (song === 'menu') problems.push('music: a match should have its own song');
  for (const s of ['ready', 'play', 'pointEnd', 'pick', 'shop', 'wait', 'play']) if (want(s, false) !== song) problems.push('music: the song changed mid-match at ' + s);
  const run = []; for (let i = 0; i < 200; i++) { A.musicNext(); run.push(want('play', false)) }
  if (!run.includes('a') || !run.includes('b') || !run.some((s, i) => i && s === run[i - 1])) problems.push('music: each match should pick a song at random');
  for (const k in A.MUSIC) delete A.musicTr[k];
  A.game.bg = false; A.game.state = 'pick';
  const pickLevel = A.musicLevel(); A.game.state = 'play'; const playLevel = A.musicLevel();
  if (!(pickLevel > 0 && pickLevel < playLevel)) problems.push(`music: picks should be quieter than play (${pickLevel} vs ${playLevel})`);
  A.settings.music = false; if (A.musicLevel() !== 0) problems.push('music: off should be silent'); A.settings.music = true;
  for (let i = 0; i < 20; i++) { MockAudioContext.now += 0.1; advance(100) }   // the tick runs (no tracks decode in the mock) without errors
  const musicNotes = files.length, fills = [];
  console.log(JSON.stringify({ effects: keys.length, tracks: musicNotes, silent, invalidParams: problems.length }));
  if (problems.length) console.error(problems.slice(0, 10).join('\n'));
  process.exit(silent.length || problems.length ? 1 : 0);
})();
