import { getSettings, onSettingsChange } from '../state/settings.js';

/**
 * One AudioContext, created on the first user gesture (autoplay policies).
 *
 *   sfx ──────────────┐
 *   music ──┐         ├─▶ compressor ─▶ analyser ─▶ output
 *   ambience┴▶ bed ───┘
 *
 * The "bed" (music + ambience) is ducked while narration is speaking so
 * speech always stays intelligible.
 */
let ctx = null;
let buses = null;
let analyser = null;
let reverb = null;
let unlocked = false;
const unlockListeners = new Set();

export function getContext() { return ctx; }
export function getAnalyser() { return analyser; }
export function isUnlocked() { return unlocked; }
export function bus(name) { return buses?.[name] ?? null; }
export function reverbSend() { return reverb; }

export function onUnlock(fn) {
  if (unlocked) fn(ctx);
  else unlockListeners.add(fn);
}

function impulse(seconds = 3.2, decay = 2.6) {
  const rate = ctx.sampleRate;
  const len = Math.floor(rate * seconds);
  const buf = ctx.createBuffer(2, len, rate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** decay;
  }
  return buf;
}

function create() {
  const Ctor = window.AudioContext || window.webkitAudioContext;
  if (!Ctor) return;
  ctx = new Ctor({ latencyHint: 'interactive' });
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -16;
  comp.ratio.value = 3;
  analyser = ctx.createAnalyser();
  analyser.fftSize = 512;
  analyser.smoothingTimeConstant = 0.82;
  comp.connect(analyser);
  analyser.connect(ctx.destination);

  const sfx = ctx.createGain();
  const bed = ctx.createGain();
  const music = ctx.createGain();
  const ambience = ctx.createGain();
  music.connect(bed);
  ambience.connect(bed);
  sfx.connect(comp);
  bed.connect(comp);

  // Shared hall reverb for pads, distant resonance and effect tails.
  const conv = ctx.createConvolver();
  conv.buffer = impulse();
  const wet = ctx.createGain();
  wet.gain.value = 0.55;
  conv.connect(wet);
  wet.connect(bed);
  reverb = conv;

  buses = { sfx, music, ambience, bed };
  applyVolume();
}

function applyVolume() {
  if (!buses) return;
  const s = getSettings();
  const t = ctx.currentTime;
  buses.sfx.gain.setTargetAtTime(s.sfx ? s.sfxVolume * 0.9 : 0, t, 0.05);
  buses.music.gain.setTargetAtTime(s.sfx && s.music ? s.musicVolume * 0.7 : 0, t, 0.3);
  buses.ambience.gain.setTargetAtTime(s.sfx ? s.ambienceVolume * 0.8 : 0, t, 0.3);
}

/** Lower music and ambience while narration speaks. */
export function duck(on) {
  if (!buses) return;
  buses.bed.gain.setTargetAtTime(on ? 0.32 : 1, ctx.currentTime, on ? 0.08 : 0.6);
}

export function unlockAudio() {
  if (!ctx) create();
  if (ctx && ctx.state === 'suspended') ctx.resume();
  if (ctx && !unlocked) {
    unlocked = true;
    unlockListeners.forEach((fn) => fn(ctx));
    unlockListeners.clear();
  }
}

export function initAudio() {
  const unlock = () => {
    unlockAudio();
    if (unlocked) {
      window.removeEventListener('pointerdown', unlock, true);
      window.removeEventListener('keydown', unlock, true);
    }
  };
  window.addEventListener('pointerdown', unlock, true);
  window.addEventListener('keydown', unlock, true);
  onSettingsChange(applyVolume);
}

/** Destination for an effect, optionally panned (-1 left … 1 right). */
export function output(pan = 0) {
  if (!ctx || !buses) return null;
  if (!getSettings().spatial || !pan || !ctx.createStereoPanner) return buses.sfx;
  const p = ctx.createStereoPanner();
  p.pan.value = Math.max(-1, Math.min(1, pan));
  p.connect(buses.sfx);
  return p;
}

export function canPlay() {
  return !!ctx && ctx.state === 'running' && getSettings().sfx;
}
