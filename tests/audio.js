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
  // the music is three tracks (music/*.mp3) crossfaded by what is happening: every file must exist, and the choice must follow the game
  const files = Object.values(A.MUSIC_FILES);
  for (const f of files) if (!fs.existsSync(require('path').join(__dirname, '..', f))) silent.push('music file ' + f);
  const want = (state, bg) => { A.game.state = state; A.game.bg = bg; return A.musicWant() };
  if (want('ready', true) !== 'menu' || want('pick', false) !== 'menu' || want('shop', false) !== 'menu' || want('over', false) !== 'menu') problems.push('music: menus, picks and results should play the Cuud theme');
  if (want('play', false) !== 'menu' && want('play', false) !== 'play' && want('play', false) !== 'hot') problems.push('music: a match should pick a track');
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
