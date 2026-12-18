import { getContext, bus, reverbSend, onUnlock, duck } from './audioManager.js';
import { onSpeechState } from './speechManager.js';

/**
 * Procedural soundscape for the Chamber of Balance.
 *
 *  ambience — two slowly moving wind layers (filtered noise, panned apart)
 *             and a deep mechanical resonance with distant metallic tones
 *  music    — evolving harmonic pads; completing a level adds a shimmer layer
 *
 * Everything is synthesised; nothing is downloaded. Music and ambience are
 * ducked automatically while narration speaks.
 */
const CHORDS = [
  [146.83, 220.0, 329.63, 369.99], // D  A  E  F#
  [123.47, 185.0, 293.66, 440.0], //  B  F# D  A
  [98.0, 146.83, 246.94, 369.99], //  G  D  B  F#
  [110.0, 164.81, 277.18, 329.63], // A  E  C# E
];
const CHAPTER_TRANSPOSE = { menu: 1, 1: 1, 2: 1.122, 3: 0.944, 4: 0.891, 5: 1 };

let started = false;
let voices = [];
let shimmer = null;
let chordIndex = 0;
let chordTimer = null;
let transpose = 1;
let silence = false;
let ringTimer = null;

function noiseBuffer(ctx, seconds = 4) {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) {
    // Brown-ish noise: smoother than white, more like air.
    last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
    d[i] = last * 3.5;
  }
  return buf;
}

function lfo(ctx, rate, depth, target, offset = 0) {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.frequency.value = rate;
  o.type = 'sine';
  g.gain.value = depth;
  o.connect(g);
  g.connect(target);
  o.start(ctx.currentTime + offset);
  return o;
}

function startAmbience(ctx) {
  const amb = bus('ambience');
  const buf = noiseBuffer(ctx);
  for (const [pan, freq, rate] of [[-0.6, 380, 0.031], [0.6, 520, 0.043]]) {
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.playbackRate.value = pan < 0 ? 1 : 0.83;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = freq;
    bp.Q.value = 0.7;
    const g = ctx.createGain();
    g.gain.value = 0.35;
    const p = ctx.createStereoPanner();
    p.pan.value = pan;
    src.connect(bp).connect(g).connect(p).connect(amb);
    lfo(ctx, rate, freq * 0.45, bp.frequency);
    lfo(ctx, rate * 0.7, 0.18, g.gain, 2);
    src.start();
  }
  // Deep mechanical resonance of the observatory.
  const drone = ctx.createGain();
  drone.gain.value = 0.16;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 220;
  drone.connect(lp).connect(amb);
  for (const [f, type] of [[55, 'sine'], [82.41, 'sine'], [55.2, 'triangle']]) {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = f;
    o.connect(drone);
    o.start();
  }
  lfo(ctx, 0.07, 0.06, drone.gain);
  scheduleRing(ctx);
}

/** Distant metallic resonances, every 7–16 s. */
function scheduleRing(ctx) {
  clearTimeout(ringTimer);
  ringTimer = setTimeout(() => {
    const t = ctx.currentTime;
    const base = [587.33, 659.25, 880, 987.77][Math.floor(Math.random() * 4)] * transpose;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.03, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 5);
    const p = ctx.createStereoPanner();
    p.pan.value = Math.random() * 1.6 - 0.8;
    g.connect(p).connect(reverbSend());
    for (const m of [1, 2.76, 5.4]) {
      const o = ctx.createOscillator();
      o.frequency.value = base * m;
      o.connect(g);
      o.start(t);
      o.stop(t + 5);
    }
    scheduleRing(ctx);
  }, 7000 + Math.random() * 9000);
}

function startMusic(ctx) {
  const mus = bus('music');
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 1100;
  lp.Q.value = 0.3;
  const dry = ctx.createGain();
  dry.gain.value = 0.5;
  lp.connect(dry).connect(mus);
  lp.connect(reverbSend());
  lfo(ctx, 0.05, 350, lp.frequency);
  voices = CHORDS[0].map((f, i) => {
    const g = ctx.createGain();
    g.gain.value = 0;
    g.connect(lp);
    const oscs = [-6, 6].map((detune) => {
      const o = ctx.createOscillator();
      o.type = i === 0 ? 'sine' : 'triangle';
      o.frequency.value = f;
      o.detune.value = detune;
      o.connect(g);
      o.start();
      return o;
    });
    return { g, oscs };
  });
  // Shimmer: an octave-up layer added as the player completes levels.
  shimmer = ctx.createGain();
  shimmer.gain.value = 0;
  shimmer.connect(reverbSend());
  shimmer.connect(mus);
  shimmer.oscs = CHORDS[0].slice(1).map((f) => {
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.value = f * 2;
    o.connect(shimmer);
    o.start();
    return o;
  });
  nextChord(ctx);
}

function nextChord(ctx) {
  const t = ctx.currentTime;
  const chord = CHORDS[chordIndex % CHORDS.length];
  chordIndex++;
  voices.forEach((v, i) => {
    v.oscs.forEach((o) => o.frequency.setTargetAtTime(chord[i] * transpose, t, 1.2));
    v.g.gain.cancelScheduledValues(t);
    v.g.gain.setTargetAtTime(silence ? 0 : (i === 0 ? 0.09 : 0.05), t, 1.6);
  });
  shimmer.oscs.forEach((o, i) => o.frequency.setTargetAtTime(chord[i + 1] * transpose * 2, t, 1.2));
  chordTimer = setTimeout(() => nextChord(ctx), 9000);
}

export function initSoundscape() {
  onUnlock((ctx) => {
    if (started || !ctx) return;
    started = true;
    startAmbience(ctx);
    startMusic(ctx);
  });
  onSpeechState((speaking) => duck(speaking));
}

/** Chapter mood: transposition; Silence removes the music. */
export function setChapterMood(key) {
  transpose = CHAPTER_TRANSPOSE[key] ?? 1;
  silence = key === 5 || key === '5';
  const ctx = getContext();
  if (!ctx || !started) return;
  clearTimeout(chordTimer);
  nextChord(ctx);
}

/** Add (or remove) the harmonic shimmer layer. 0…1 */
export function setHarmonicLayer(level) {
  const ctx = getContext();
  if (!ctx || !shimmer) return;
  shimmer.gain.setTargetAtTime(silence ? 0 : level * 0.03, ctx.currentTime, 1.5);
}

export function stopSoundscapeTimers() {
  clearTimeout(chordTimer);
  clearTimeout(ringTimer);
}
