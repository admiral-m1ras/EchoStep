import { icon } from './icons.js';
import { getSettings, updateSettings, onSettingsChange } from '../state/settings.js';
import { narrate } from '../audio/speechManager.js';
import { sfx } from '../audio/soundEffects.js';
import { openShortcuts } from './Shell.js';

/**
 * Top-right HUD cluster used on every in-game screen: audio, accessibility
 * and pause. The pause menu is a native <dialog> (focus trapped, Escape
 * closes, focus returns).
 */
export function hudControlsHtml() {
  return `<div class="hud-controls" role="group" aria-label="Game controls">
    <button class="hud-btn" type="button" data-hud="audio" aria-pressed="true">
      <span class="hud-btn__icon" data-audio-icon></span><span class="sr-only">Sound</span>
    </button>
    <a class="hud-btn" href="/accessibility" title="Accessibility">${icon('access')}<span class="sr-only">Accessibility</span></a>
    <button class="hud-btn" type="button" data-hud="pause" title="Pause (P)">${icon('pause')}<span class="sr-only">Pause menu</span></button>
  </div>`;
}

export function bindHudControls(root) {
  const audio = root.querySelector('[data-hud="audio"]');
  const sync = () => {
    if (!audio.isConnected) return;
    const s = getSettings();
    const on = s.speech || s.sfx;
    audio.setAttribute('aria-pressed', String(on));
    audio.title = on ? 'Mute all sound' : 'Turn sound on';
    audio.querySelector('[data-audio-icon]').innerHTML = icon(on ? 'soundOn' : 'soundOff');
  };
  audio.addEventListener('click', () => {
    const s = getSettings();
    const on = s.speech || s.sfx;
    updateSettings({ speech: !on, sfx: !on });
    if (!on) narrate('Sound on.', { remember: false });
  });
  root.querySelector('[data-hud="pause"]').addEventListener('click', openPause);
  const off = onSettingsChange(sync);
  sync();
  return off;
}

let pauseOpen = null;

export function openPause() {
  if (pauseOpen) return;
  const opener = document.activeElement;
  const dialog = document.createElement('dialog');
  dialog.className = 'pause';
  dialog.setAttribute('aria-labelledby', 'pause-title');
  dialog.innerHTML = `
    <div class="pause__inner">
      <p class="pause__kicker">EchoStep</p>
      <h2 class="pause__title" id="pause-title">Paused</h2>
      <ul class="menu__list pause__list">
        <li><button class="menu__item" type="button" data-p="resume"><span class="menu__mark" aria-hidden="true"></span>Resume</button></li>
        <li><a class="menu__item" href="/chapters"><span class="menu__mark" aria-hidden="true"></span>Chapters</a></li>
        <li><a class="menu__item" href="/accessibility"><span class="menu__mark" aria-hidden="true"></span>Accessibility</a></li>
        <li><a class="menu__item" href="/settings"><span class="menu__mark" aria-hidden="true"></span>Settings</a></li>
        <li><button class="menu__item" type="button" data-p="keys"><span class="menu__mark" aria-hidden="true"></span>Keyboard reference</button></li>
        <li><a class="menu__item" href="/"><span class="menu__mark" aria-hidden="true"></span>Main menu</a></li>
      </ul>
    </div>`;
  document.body.append(dialog);
  pauseOpen = dialog;
  sfx.menuSelect();
  const close = () => dialog.close();
  dialog.addEventListener('close', () => {
    dialog.remove();
    pauseOpen = null;
    if (opener && document.contains(opener)) opener.focus();
  });
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) close();
    const b = e.target.closest('[data-p]');
    if (b?.dataset.p === 'resume') close();
    if (b?.dataset.p === 'keys') { close(); openShortcuts(); }
    if (e.target.closest('a[href]')) close();
  });
  dialog.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const items = [...dialog.querySelectorAll('.menu__item')];
      const i = items.indexOf(document.activeElement);
      const next = items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length];
      next.focus();
      sfx.menuMove();
      e.preventDefault();
    }
  });
  dialog.showModal();
  dialog.querySelector('.menu__item').focus();
  narrate('Paused.', { remember: false });
}
