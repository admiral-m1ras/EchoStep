import { load, save } from '../services/storage.js';

export const DEFAULT_SETTINGS = {
  theme: 'system', // system | light | dark
  contrast: 'normal', // normal | high
  textScale: 1, // 1 | 1.125 | 1.25 | 1.5
  motion: 'system', // system | reduce | full
  speech: true,
  speechRate: 1,
  voiceURI: '',
  sfx: true,
  sfxVolume: 0.7,
  music: true,
  musicVolume: 0.45,
  ambienceVolume: 0.55,
  narrationVolume: 1,
  quality: 'auto', // auto | low | medium | high
  spatial: true,
  screenReaderMode: false,
  shortcuts: true,
  captions: true,
  narrationMode: 'full', // full | changes | minimal
  heardControls: false, // the spoken how-to-play is given once, then on I
};

let settings = load('settings', DEFAULT_SETTINGS);
const listeners = new Set();

export function getSettings() {
  return settings;
}

export function updateSettings(patch) {
  settings = { ...settings, ...patch };
  save('settings', settings);
  listeners.forEach((fn) => fn(settings, patch));
}

export function onSettingsChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

const reduceQuery = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
const contrastQuery = typeof matchMedia === 'function' ? matchMedia('(prefers-contrast: more)') : null;

export function prefersReducedMotion() {
  if (settings.motion === 'reduce') return true;
  if (settings.motion === 'full') return false;
  return !!reduceQuery?.matches;
}

/** The game is staged at dusk-like contrast: the interface is always dark. */
export function resolvedTheme() {
  return 'dark';
}

export function highContrast() {
  return settings.contrast === 'high' || (settings.contrast === 'system' && !!contrastQuery?.matches);
}

for (const q of [reduceQuery, contrastQuery]) {
  q?.addEventListener?.('change', () => listeners.forEach((fn) => fn(settings, {})));
}
