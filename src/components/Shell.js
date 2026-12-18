import { onCaption, narrate } from '../audio/speechManager.js';
import { getSettings, onSettingsChange } from '../state/settings.js';
import { sfx } from '../audio/soundEffects.js';
import { icon } from './icons.js';
import { escapeHtml } from './EquationDisplay.js';

/**
 * App-wide pieces: visible captions of narration, achievement toasts and
 * the keyboard reference dialog.
 */
let captionEl;
let toastEl;
let captionTimer;

export function mountShell() {
  captionEl = document.getElementById('captions');
  toastEl = document.getElementById('toasts');

  onCaption((text) => {
    if (!getSettings().captions || document.body.classList.contains('is-blackout')) return;
    captionEl.innerHTML = `<span class="captions__tag">${icon('wave', { size: 16 })}Narration</span><span class="captions__text">${escapeHtml(text)}</span>`;
    captionEl.classList.add('is-visible');
    clearTimeout(captionTimer);
    const ms = Math.min(14000, 3500 + text.length * 55);
    captionTimer = setTimeout(() => captionEl.classList.remove('is-visible'), ms);
  });
  onSettingsChange((s) => { if (!s.captions) captionEl.classList.remove('is-visible'); });
}

/** Show (visually) and narrate (once) newly unlocked achievements. */
export function celebrate(achievements) {
  if (!achievements?.length) return;
  for (const a of achievements) {
    const el = document.createElement('div');
    el.className = 'toast';
    el.setAttribute('aria-hidden', 'true');
    el.innerHTML = `${icon('award', { size: 22 })}<div><p class="toast__kicker">Achievement unlocked</p><p class="toast__title">${escapeHtml(a.name)}</p></div>`;
    toastEl.append(el);
    setTimeout(() => el.classList.add('is-leaving'), 4200);
    setTimeout(() => el.remove(), 4800);
    narrate(`Achievement unlocked: ${a.name}.`, { interrupt: false, remember: false });
  }
  sfx.complete();
}

/**
 * Accessible modal using the native <dialog> element: focus moves inside,
 * Escape closes, focus returns to the opener.
 */
export function openDialog({ title, body, actions = [], className = '' }) {
  const opener = document.activeElement;
  const dialog = document.createElement('dialog');
  dialog.className = `dialog ${className}`;
  const id = `dlg-${Math.random().toString(36).slice(2, 8)}`;
  dialog.setAttribute('aria-labelledby', `${id}-title`);
  dialog.innerHTML = `
    <div class="dialog__head">
      <h2 class="dialog__title" id="${id}-title">${escapeHtml(title)}</h2>
      <button class="icon-btn dialog__close" type="button" data-close>${icon('close')}<span class="sr-only">Close</span></button>
    </div>
    <div class="dialog__body">${body}</div>
    ${actions.length ? `<div class="dialog__actions">${actions.map((a, i) => `<button type="button" class="btn ${a.className ?? 'btn--ghost'}" data-act="${i}">${escapeHtml(a.label)}</button>`).join('')}</div>` : ''}`;
  document.body.append(dialog);
  const close = () => dialog.close();
  dialog.addEventListener('close', () => {
    dialog.remove();
    if (opener && document.contains(opener)) opener.focus();
  });
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) close();
    if (e.target.closest('[data-close]')) close();
    const act = e.target.closest('[data-act]');
    if (act) {
      const a = actions[Number(act.dataset.act)];
      const keep = a.onClick?.() === false;
      if (!keep) close();
    }
  });
  dialog.showModal();
  return { dialog, close };
}

export const SHORTCUTS = [
  { area: 'Trials', keys: [
    ['A / S / M / D', 'Choose add, subtract, multiply or divide'],
    ['X', 'Switch between a number and an x term'],
    ['T', 'Cycle the target: both sides, left only, right only'],
    ['0–9, −, /', 'Type the value'],
    ['Enter', 'Apply the operation'],
    ['U / Y', 'Undo / redo'],
    ['R', 'Repeat the equation'],
    ['C', 'Explain the last change'],
    ['H', 'Hint'],
    ['I', 'Hear how to play'],
    ['L', 'Switch narration: full, changes only, minimal'],
    ['W', 'Watch the last step again'],
    ['Space', 'Skip an animation'],
    ['N', 'Next challenge (after solving)'],
  ] },
  { area: 'Echo Mode', keys: [
    ['← / →', 'Previous / next step'],
    ['1 / 2 / 3', 'Hear full equation / changes only / concept'],
  ] },
  { area: 'Detective Mode', keys: [
    ['↑ / ↓', 'Move between steps and transitions'],
    ['H', 'Hint'],
  ] },
  { area: 'Blackout Mode', keys: [
    ['A / S / M / D', 'Choose an operation'],
    ['X', 'Use an x term instead of a number'],
    ['0–9, −, /', 'Enter a value'],
    ['Backspace', 'Delete a digit'],
    ['Enter', 'Confirm'],
    ['R', 'Repeat the equation'],
    ['C', 'Repeat the last change'],
    ['H', 'Hint'],
    ['U', 'Undo'],
    ['T', 'Show or hide the transcript'],
    ['Space', 'Repeat instructions'],
    ['Escape', 'Exit Blackout Mode'],
  ] },
  { area: 'Everywhere', keys: [
    ['?', 'Open this keyboard reference'],
    ['Tab', 'Move between controls'],
  ] },
];

export function shortcutsHtml() {
  return SHORTCUTS.map((group) => `
    <section class="kbd-group">
      <h3>${group.area}</h3>
      <dl>${group.keys.map(([k, d]) => `<div><dt><kbd>${escapeHtml(k)}</kbd></dt><dd>${escapeHtml(d)}</dd></div>`).join('')}</dl>
    </section>`).join('');
}

export function openShortcuts() {
  const note = getSettings().shortcuts
    ? '<p class="muted">Single-key shortcuts work while focus is inside the activity, never while typing in a field. You can turn them off in Accessibility settings.</p>'
    : '<p class="muted"><strong>Single-key shortcuts are currently off.</strong> Turn them on in Accessibility settings. Blackout Mode always uses its keys.</p>';
  openDialog({ title: 'Keyboard reference', body: note + shortcutsHtml(), className: 'dialog--wide' });
}
