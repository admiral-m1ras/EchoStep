import { getSettings, onSettingsChange } from '../state/settings.js';
import { announce } from '../services/accessibility.js';

/**
 * Speech output with a real queue.
 *
 * - interrupt: true (default) cancels whatever is speaking and clears the
 *   queue, so narration never overlaps or lags behind the interface.
 * - interrupt: false appends to the queue (used for multi-part narration).
 * - In Screen Reader Mode, or when speech is off or unavailable, text goes to
 *   an ARIA live region instead, so the user's own screen reader speaks it —
 *   never both at once.
 * - Every narration is also sent to caption listeners (visible captions and
 *   the Blackout transcript).
 */
const synth = typeof window !== 'undefined' ? window.speechSynthesis : undefined;
export const speechSupported = !!synth && typeof SpeechSynthesisUtterance !== 'undefined';

let voices = [];
let queue = [];
let current = null;
let generation = 0;
let watchdog = null;
let lastText = '';
let level = 0; // 0..1, speech activity for the waveform
const captionListeners = new Set();
const voiceListeners = new Set();
const stateListeners = new Set();

function loadVoices() {
  if (!speechSupported) return;
  const list = synth.getVoices();
  if (list.length) {
    voices = list;
    voiceListeners.forEach((fn) => fn(voices));
  }
}

export function initSpeech() {
  if (!speechSupported) return;
  loadVoices();
  synth.addEventListener?.('voiceschanged', loadVoices);
  // Some engines load voices late and never fire the event.
  let tries = 0;
  const poll = setInterval(() => {
    loadVoices();
    if (voices.length || ++tries > 20) clearInterval(poll);
  }, 250);
  onSettingsChange((s, patch) => {
    if ('speech' in patch && !s.speech) stop();
    if ('screenReaderMode' in patch && s.screenReaderMode) stop();
  });
}

export function getVoices() {
  return voices.filter((v) => /^en(-|_|$)/i.test(v.lang)).concat(voices.filter((v) => !/^en(-|_|$)/i.test(v.lang)));
}

export function onVoicesChanged(fn) {
  voiceListeners.add(fn);
  return () => voiceListeners.delete(fn);
}

export function selectedVoice() {
  const { voiceURI } = getSettings();
  if (voiceURI) {
    const v = voices.find((x) => x.voiceURI === voiceURI);
    if (v) return v;
  }
  const en = voices.filter((v) => /^en(-|_|$)/i.test(v.lang));
  // Only English voices are chosen automatically: an English sentence read
  // by, say, a Russian voice is hard to follow. With none installed, the
  // engine's default is used with lang = en-US.
  // Natural (neural) browser voices sound far more alive than classic
  // on-device voices, so they come first. They are network voices: the
  // Accessibility page says so, and an on-device voice can be chosen there.
  const natural = en.find((v) => /natural|neural/i.test(v.name) && /en-(US|GB)/i.test(v.lang))
    ?? en.find((v) => /natural|neural/i.test(v.name))
    ?? en.find((v) => /^Google (US|UK) English/i.test(v.name));
  if (natural) return natural;
  return en.find((v) => v.localService && v.default)
    ?? en.find((v) => v.localService && /en-(US|GB)/i.test(v.lang))
    ?? en.find((v) => v.localService)
    ?? en[0]
    ?? null;
}

export function hasEnglishVoice() {
  return voices.some((v) => /^en(-|_|$)/i.test(v.lang));
}

export function onCaption(fn) {
  captionListeners.add(fn);
  return () => captionListeners.delete(fn);
}

export function onSpeechState(fn) {
  stateListeners.add(fn);
  return () => stateListeners.delete(fn);
}

function setSpeaking(on) {
  stateListeners.forEach((fn) => fn(on));
}

export function speechLevel() {
  level *= 0.92;
  return current ? Math.max(level, 0.18) : level;
}

export function isSpeaking() {
  return !!current;
}

/**
 * True when no usable English voice exists: voices have loaded, none is
 * English, and the user has not picked one. An English sentence read by a
 * foreign voice is worse than no speech, so narration then goes to the
 * subtitles and the live region instead.
 */
export function noUsableVoice() {
  return speechSupported && voices.length > 0 && !hasEnglishVoice() && !getSettings().voiceURI;
}

let warnedNoVoice = false;

function usingSynth() {
  const s = getSettings();
  return speechSupported && s.speech && !s.screenReaderMode && !noUsableVoice();
}

/** Stop speaking and clear the queue. */
export function stop() {
  generation++;
  queue = [];
  current = null;
  clearTimeout(watchdog);
  if (speechSupported) synth.cancel();
  setSpeaking(false);
}

function next(gen) {
  if (gen !== generation) return;
  clearTimeout(watchdog);
  current = null;
  const item = queue.shift();
  if (!item) {
    setSpeaking(false);
    return;
  }
  const u = new SpeechSynthesisUtterance(item.text);
  const voice = selectedVoice();
  if (voice) {
    u.voice = voice;
    u.lang = voice.lang;
  } else {
    u.lang = 'en-US';
  }
  u.rate = getSettings().speechRate;
  u.volume = getSettings().narrationVolume ?? 1;
  u.pitch = 1;
  u.onstart = () => { level = 0.7; };
  u.onboundary = () => { level = 0.55 + Math.random() * 0.45; };
  u.onend = () => next(gen);
  u.onerror = (event) => {
    if (gen !== generation || current !== u) return;
    if (event.error !== 'canceled' && event.error !== 'interrupted') {
      announce(item.text, { assertive: item.urgent });
    }
    next(gen);
  };
  current = u;
  setSpeaking(true);
  synth.speak(u);
  // Watchdog: some engines occasionally never fire `end`.
  const words = item.text.split(/\s+/).length;
  const expected = (words / 2.6 / getSettings().speechRate) * 1000 + 2500;
  watchdog = setTimeout(() => { if (gen === generation && current === u) next(gen); }, expected);
}

/**
 * Narrate text through the right channel.
 *   interrupt — cancel current speech first (default true)
 *   urgent    — use the assertive live region in Screen Reader Mode
 *   caption   — show in captions/transcript (default true)
 */
export function narrate(text, { interrupt = true, urgent = false, caption = true, remember = true } = {}) {
  if (!text) return;
  if (remember) lastText = text;
  if (caption) captionListeners.forEach((fn) => fn(text, { interrupt }));

  if (!usingSynth()) {
    if (noUsableVoice() && getSettings().speech && !getSettings().screenReaderMode && !warnedNoVoice) {
      warnedNoVoice = true;
      captionListeners.forEach((fn) => fn('No English voice is installed on this device, so narration appears as subtitles. You can add an English voice in your system’s speech settings.', { interrupt: false }));
    }
    announce(text, { assertive: urgent });
    return;
  }

  if (interrupt) {
    generation++;
    queue = [];
    clearTimeout(watchdog);
    const wasSpeaking = synth.speaking || synth.pending || current;
    synth.cancel();
    current = null;
    queue.push({ text, urgent });
    const gen = generation;
    // Chrome drops an utterance queued in the same tick as cancel().
    if (wasSpeaking) setTimeout(() => next(gen), 70);
    else next(gen);
  } else {
    queue.push({ text, urgent });
    if (!current) next(generation);
  }
}

export function repeatLast() {
  if (lastText) narrate(lastText, { remember: false });
}

export function lastNarration() {
  return lastText;
}

/**
 * Narrate and resolve when finished (or after an estimate when the text goes
 * to a live region). Used for sequential playback such as "replay solution".
 */
export function narrateAndWait(text, { signal } = {}) {
  narrate(text);
  const estimate = 900 + text.split(/\s+/).length * (380 / getSettings().speechRate);
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      off();
      clearTimeout(timer);
      resolve();
    };
    const off = onSpeechState((speaking) => { if (!speaking) setTimeout(finish, 350); });
    const timer = setTimeout(finish, usingSynth() ? estimate + 4000 : estimate);
    signal?.addEventListener('abort', finish);
  });
}

/** Short preview of the selected voice for the settings page. */
export function previewVoice() {
  narrate('Two x plus six equals fourteen. Six was subtracted from both sides.', { remember: false, caption: false });
}
