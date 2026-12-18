import { getContext, output, canPlay } from './audioManager.js';

/**
 * Procedural sound design. Every effect is synthesised on the fly from
 * oscillators, envelopes and filtered noise — no audio files.
 *
 * Palette: soft mallet tones tuned to a pentatonic scale over C, so any
 * combination of effects stays consonant. Errors use a low, muted "thunk"
 * rather than an alarm. Pitch and stereo are supporting cues only; every
 * event is also spoken and written.
 */
const NOTE = { C4: 261.63, D4: 293.66, E4: 329.63, G4: 392, A4: 440, C5: 523.25, D5: 587.33, E5: 659.25, G5: 783.99, A5: 880, C6: 1046.5 };

function tone(freq, { start = 0, dur = 0.35, gain = 0.18, type = 'sine', pan = 0, attack = 0.006, bend = 0, harmonics = true } = {}) {
  const ctx = getContext();
  const dest = output(pan);
  if (!ctx || !dest) return;
  const t0 = ctx.currentTime + start;
  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, t0);
  env.gain.exponentialRampToValueAtTime(gain, t0 + attack);
  env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  env.connect(dest);

  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = Math.min(9000, freq * 6);
  lp.Q.value = 0.4;
  lp.connect(env);

  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (bend) osc.frequency.exponentialRampToValueAtTime(freq * bend, t0 + dur);
  osc.connect(lp);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);

  if (harmonics) {
    // A quiet inharmonic partial gives a struck-metal / mallet character.
    const partial = ctx.createOscillator();
    const pg = ctx.createGain();
    partial.type = 'sine';
    partial.frequency.setValueAtTime(freq * 2.76, t0);
    pg.gain.setValueAtTime(0.0001, t0);
    pg.gain.exponentialRampToValueAtTime(gain * 0.22, t0 + attack);
    pg.gain.exponentialRampToValueAtTime(0.0001, t0 + dur * 0.35);
    partial.connect(pg);
    pg.connect(dest);
    partial.start(t0);
    partial.stop(t0 + dur);
  }
}

function noise({ start = 0, dur = 0.12, gain = 0.06, freq = 1800, q = 0.8, pan = 0 } = {}) {
  const ctx = getContext();
  const dest = output(pan);
  if (!ctx || !dest) return;
  const t0 = ctx.currentTime + start;
  const length = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 2;
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = freq;
  bp.Q.value = q;
  const g = ctx.createGain();
  g.gain.value = gain;
  src.connect(bp);
  bp.connect(g);
  g.connect(dest);
  src.start(t0);
}

const sidePan = (side) => (side === 'left' ? -0.45 : side === 'right' ? 0.45 : 0);

export const sfx = {
  /** Choosing an operation: short, bright click-tone. Pitch differs per operation. */
  select(type = 'add') {
    if (!canPlay()) return;
    const f = { add: NOTE.E5, subtract: NOTE.D5, multiply: NOTE.G5, divide: NOTE.A5 }[type] ?? NOTE.E5;
    tone(f, { dur: 0.12, gain: 0.09, type: 'triangle', harmonics: false });
  },

  /** Typing a digit. */
  key() {
    if (!canPlay()) return;
    noise({ dur: 0.035, gain: 0.05, freq: 3200, q: 2 });
  },

  /** An object lands on a plate. */
  place(side = 'both', type = null) {
    if (!canPlay()) return;
    const play = (s) => {
      const pan = sidePan(s);
      if (type === 'x') {
        // Variable cube: a glassy chime, bright and ringing.
        tone(NOTE.E5, { dur: 0.7, gain: 0.07, pan });
        tone(NOTE.A5 * 1.5, { start: 0.015, dur: 0.45, gain: 0.03, pan, harmonics: false });
      } else if (type) {
        // Number weights: a metallic clunk whose pitch falls as the value grows.
        const f = { w1: NOTE.A4, w5: NOTE.E4, w10: NOTE.C4, w50: NOTE.C4 / 2 }[type] ?? NOTE.C4;
        noise({ dur: 0.07, gain: 0.08, freq: 1400, q: 2, pan });
        tone(f, { dur: type === 'w50' ? 0.5 : 0.3, gain: 0.1, pan, bend: 0.9, type: 'triangle' });
        tone(f * 2.76, { dur: 0.12, gain: 0.025, pan, harmonics: false });
      } else {
        noise({ dur: 0.08, gain: 0.07, freq: 900, q: 1.2, pan });
        tone(NOTE.C4, { dur: 0.22, gain: 0.08, pan, bend: 0.94 });
      }
    };
    if (side === 'both') { play('left'); play('right'); } else play(side);
  },

  /** Cancellation: a left and a right tone glide together into one pitch. */
  cancel() {
    if (!canPlay()) return;
    tone(NOTE.G5, { dur: 0.6, gain: 0.07, pan: -0.45, bend: 0.84, harmonics: false });
    tone(NOTE.C5, { dur: 0.6, gain: 0.07, pan: 0.45, bend: 1.26, harmonics: false });
    tone(NOTE.E5, { start: 0.5, dur: 0.7, gain: 0.08 });
  },

  /** Multiplication: a quick rising arpeggio — more of everything. */
  multiply() {
    if (!canPlay()) return;
    [NOTE.C5, NOTE.E5, NOTE.G5, NOTE.C6].forEach((f, i) => tone(f, { start: i * 0.07, dur: 0.35, gain: 0.07 }));
  },

  /** Division: one tone splits into two that part left and right. */
  divide() {
    if (!canPlay()) return;
    tone(NOTE.E5, { dur: 0.2, gain: 0.08, harmonics: false });
    tone(NOTE.E5, { start: 0.2, dur: 0.6, gain: 0.07, pan: -0.45, bend: 0.8, harmonics: false });
    tone(NOTE.E5, { start: 0.2, dur: 0.6, gain: 0.07, pan: 0.45, bend: 1.25, harmonics: false });
  },

  /** Objects lift off a plate. */
  remove(side = 'both') {
    if (!canPlay()) return;
    const play = (s) => tone(NOTE.G4, { dur: 0.28, gain: 0.07, pan: sidePan(s), bend: 1.5, type: 'sine', harmonics: false });
    if (side === 'both') { play('left'); play('right'); } else play(side);
  },

  /** Equivalent transformation: two-note rising interval, centred. */
  success() {
    if (!canPlay()) return;
    tone(NOTE.C5, { dur: 0.4, gain: 0.12 });
    tone(NOTE.G5, { start: 0.09, dur: 0.55, gain: 0.1 });
  },

  /** Step that breaks equality: soft low thunk, panned toward the heavier side. */
  invalid(heavier = 'both') {
    if (!canPlay()) return;
    const pan = sidePan(heavier);
    tone(NOTE.E4 / 2, { dur: 0.45, gain: 0.16, type: 'triangle', pan, bend: 0.85, harmonics: false });
    tone(NOTE.C4 / 2, { start: 0.12, dur: 0.5, gain: 0.12, type: 'sine', pan, harmonics: false });
  },

  /** Moving through steps in history / Echo timeline. Pitch rises with position. */
  navigate(position = 0, total = 1) {
    if (!canPlay()) return;
    const scale = [NOTE.C5, NOTE.D5, NOTE.E5, NOTE.G5, NOTE.A5, NOTE.C6];
    const i = Math.round((position / Math.max(1, total - 1)) * (scale.length - 1));
    tone(scale[i] ?? NOTE.C5, { dur: 0.16, gain: 0.07, type: 'sine' });
  },

  /** The variable is isolated. */
  solved() {
    if (!canPlay()) return;
    [NOTE.C5, NOTE.E5, NOTE.G5, NOTE.C6].forEach((f, i) => tone(f, { start: i * 0.085, dur: 0.7, gain: 0.1 }));
  },

  /** A whole challenge or case is complete: a slower, warmer chord. */
  complete() {
    if (!canPlay()) return;
    [NOTE.C4, NOTE.G4, NOTE.E5, NOTE.A5, NOTE.D5].forEach((f, i) =>
      tone(f, { start: i * 0.11, dur: 1.4, gain: 0.08, type: i % 2 ? 'sine' : 'triangle', pan: (i - 2) * 0.15 }));
  },

  /** Neutral notification (hint, mode change). */
  soft() {
    if (!canPlay()) return;
    tone(NOTE.A4, { dur: 0.3, gain: 0.07, harmonics: false });
  },

  /** An artifact materialises: a quick rising shimmer. */
  materialize(side = 'both') {
    if (!canPlay()) return;
    const pan = sidePan(side);
    tone(NOTE.E5, { dur: 0.5, gain: 0.05, pan, bend: 1.5, harmonics: false });
    tone(NOTE.A5, { start: 0.05, dur: 0.45, gain: 0.035, pan, bend: 1.3, harmonics: false });
    noise({ dur: 0.35, gain: 0.03, freq: 6000, q: 0.6, pan });
  },

  /** Artifacts dissolve into energy: falling glassy sparkle. */
  dissolve(side = 'both') {
    if (!canPlay()) return;
    const play = (s) => {
      tone(NOTE.C6, { dur: 0.4, gain: 0.035, pan: sidePan(s), bend: 0.5, harmonics: false });
      noise({ start: 0.02, dur: 0.3, gain: 0.03, freq: 4200, q: 1.5, pan: sidePan(s) });
    };
    if (side === 'both') { play('left'); play('right'); } else play(side);
  },

  /** Energy flowing through the floor channels. */
  energy() {
    if (!canPlay()) return;
    tone(NOTE.C4 / 2, { dur: 1.4, gain: 0.08, type: 'sine', bend: 2, harmonics: false });
    noise({ start: 0.05, dur: 0.9, gain: 0.04, freq: 900, q: 0.5 });
  },

  /** Heavy mechanism turning. */
  mechanism() {
    if (!canPlay()) return;
    noise({ dur: 0.6, gain: 0.06, freq: 260, q: 4 });
    tone(73.42, { dur: 0.7, gain: 0.08, type: 'triangle', harmonics: false });
  },

  /** Menu focus movement. */
  menuMove() {
    if (!canPlay()) return;
    tone(NOTE.G5, { dur: 0.12, gain: 0.025, harmonics: false });
  },

  /** Menu choice confirmed. */
  menuSelect() {
    if (!canPlay()) return;
    tone(NOTE.D5, { dur: 0.6, gain: 0.06 });
    tone(NOTE.A5, { start: 0.06, dur: 0.8, gain: 0.045 });
    noise({ dur: 0.5, gain: 0.025, freq: 5000, q: 0.7 });
  },

  /** Mechanical tick when the beam settles. */
  tick() {
    if (!canPlay()) return;
    noise({ dur: 0.025, gain: 0.04, freq: 5200, q: 3 });
  },
};
