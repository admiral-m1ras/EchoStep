import { getSettings, onSettingsChange, prefersReducedMotion, resolvedTheme, highContrast } from '../state/settings.js';

/**
 * Live regions, document-level preferences and focus helpers.
 */
let polite;
let assertive;

export function initAccessibility() {
  polite = document.getElementById('live-polite');
  assertive = document.getElementById('live-assertive');
  applyPreferences();
  onSettingsChange(applyPreferences);
}

/**
 * Screen-reader announcement. Clearing first and writing on the next frame
 * makes repeated identical messages announce again.
 */
export function announce(text, { assertive: urgent = false } = {}) {
  const region = urgent ? assertive : polite;
  if (!region) return;
  region.textContent = '';
  setTimeout(() => {
    region.textContent = text;
  }, 60);
}

export function applyPreferences() {
  const s = getSettings();
  const root = document.documentElement;
  root.dataset.theme = resolvedTheme();
  root.dataset.contrast = highContrast() ? 'high' : 'normal';
  root.dataset.motion = prefersReducedMotion() ? 'reduce' : 'full';
  root.style.setProperty('--text-scale', String(s.textScale));
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', resolvedTheme() === 'dark' ? '#121411' : '#F5F4EE');
}

/** Move focus to an element without scrolling surprises. */
export function focusElement(el, { preventScroll = false } = {}) {
  if (!el) return;
  if (!el.hasAttribute('tabindex') && !/^(A|BUTTON|INPUT|SELECT|TEXTAREA)$/.test(el.tagName)) {
    el.setAttribute('tabindex', '-1');
  }
  el.focus({ preventScroll });
}

/** Is the event target a place where typing must not trigger shortcuts? */
export function isTypingTarget(target) {
  if (!target || !(target instanceof Element)) return false;
  if (target.isContentEditable) return true;
  if (target.tagName === 'TEXTAREA' || target.tagName === 'SELECT') return true;
  if (target.tagName === 'INPUT') {
    const type = (target.getAttribute('type') || 'text').toLowerCase();
    return !['button', 'checkbox', 'radio', 'range', 'submit', 'reset'].includes(type);
  }
  return false;
}
