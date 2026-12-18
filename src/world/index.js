import { getSettings, prefersReducedMotion } from '../state/settings.js';

/**
 * The world is optional. Views talk to `world`, a proxy that forwards to the
 * real Three.js World once it has loaded, remembers the latest call of each
 * kind until then, and silently does nothing if WebGL is unavailable — the
 * game itself never depends on the 3D view.
 */
let impl = null;
let failed = false;
const pending = new Map();
const readyListeners = new Set();
const ORDER = ['setChapter', 'setMode', 'setPuzzle', 'setIllumination'];

export const world = new Proxy({}, {
  get(_, name) {
    if (name === 'available') return () => !!impl;
    if (name === 'failed') return () => failed;
    return (...args) => {
      if (impl) return impl[name]?.(...args);
      if (ORDER.includes(name)) pending.set(name, args);
      return undefined;
    };
  },
});

export function onWorldReady(fn) {
  if (impl) fn(impl);
  else readyListeners.add(fn);
  return () => readyListeners.delete(fn);
}

function webglAvailable() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

export async function initWorld(host, { onLand } = {}) {
  if (!webglAvailable()) {
    failed = true;
    document.body.classList.add('no-webgl');
    return;
  }
  try {
    if (document.fonts?.ready) await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 1500))]);
    const mod = await import('./World.js');
    const setting = getSettings().quality;
    const quality = setting && setting !== 'auto' ? setting : mod.detectQuality();
    impl = new mod.World(host, { quality, reducedMotion: prefersReducedMotion, onLand });
    document.body.classList.add('world-ready');
    if (import.meta.env.DEV) window.__world = impl; // QA hook, never in production builds
    // Apply what the current view asked for, without animating in from nowhere.
    if (pending.has('setChapter')) impl.setChapter(pending.get('setChapter')[0], { instant: true });
    if (pending.has('setMode')) impl.setMode(pending.get('setMode')[0], { instant: true });
    if (pending.has('setPuzzle')) impl.setPuzzle(pending.get('setPuzzle')[0], { ...(pending.get('setPuzzle')[1] ?? {}), animate: false });
    if (pending.has('setIllumination')) impl.setIllumination(...pending.get('setIllumination'));
    pending.clear();
    readyListeners.forEach((fn) => fn(impl));
    readyListeners.clear();
  } catch (err) {
    console.error('3D world unavailable:', err);
    failed = true;
    document.body.classList.add('no-webgl');
  }
}
