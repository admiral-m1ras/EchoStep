import { getSettings } from '../state/settings.js';
import { isTypingTarget } from './accessibility.js';

/**
 * Scoped single-key shortcuts.
 *
 * - Ignored while typing in a text field, and whenever Ctrl, Alt or Meta is
 *   held, so browser and screen-reader commands keep working.
 * - Only active while focus is inside the scope element (or on the page body),
 *   so they never fire from the navigation or settings.
 * - Can be switched off entirely in Accessibility settings, except for
 *   modes that are explicitly keyboard applications (Blackout Mode), which
 *   pass { force: true }.
 */
export function bindShortcuts(scope, handlers, { force = false } = {}) {
  function onKeyDown(event) {
    if (event.defaultPrevented) return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (!force && !getSettings().shortcuts) return;
    if (isTypingTarget(event.target)) return;
    const active = document.activeElement;
    const inScope = !active || active === document.body || scope.contains(active);
    if (!inScope) return;
    if (document.querySelector('dialog[open]') && !scope.closest('dialog[open]')) return;

    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    const handler = handlers[key] ?? (event.key === '?' ? handlers['?'] : null);
    if (!handler) return;
    // Buttons and links handle Enter and Space themselves.
    if ((key === 'Enter' || key === ' ') && active?.closest?.('button, a, [role="button"], summary')) return;
    const result = handler(event);
    if (result !== false) event.preventDefault();
  }
  document.addEventListener('keydown', onKeyDown);
  return () => document.removeEventListener('keydown', onKeyDown);
}
