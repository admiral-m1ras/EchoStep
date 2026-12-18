import { getProgress } from '../state/progress.js';
import { sfx } from '../audio/soundEffects.js';
import { narrate } from '../audio/speechManager.js';
import { isUnlocked } from '../audio/audioManager.js';
import { escapeHtml } from '../components/EquationDisplay.js';

/**
 * Title screen over the living observatory. The menu sits on the left; the
 * camera holds a slow establishing orbit on the right.
 */
export function animatedLogo() {
  return `<svg class="mark" viewBox="0 0 120 120" aria-hidden="true" focusable="false">
    <circle class="mark__ring" cx="60" cy="60" r="54"/>
    <circle class="mark__ring mark__ring--inner" cx="60" cy="60" r="44"/>
    <path class="mark__wave" d="M24 50 H40 L45 38 L52 62 L59 30 L66 62 L72 44 L76 50 H96"/>
    <path class="mark__bar" d="M24 74 H96"/>
    <circle class="mark__pivot" cx="60" cy="88" r="3"/>
  </svg>`;
}

export function mount(root) {
  const last = getProgress().last;
  root.innerHTML = `
    <section class="menu" aria-labelledby="menu-title">
      <div class="menu__brand">
        ${animatedLogo()}
        <h1 class="menu__title" id="menu-title"><span class="sr-only">EchoStep</span><span aria-hidden="true">${'ECHOSTEP'.split('').map((c, i) => `<span style="--i:${i}">${c}</span>`).join('')}</span></h1>
        <p class="menu__subtitle">The Chamber of Balance</p>
      </div>
      <nav class="menu__nav" aria-label="Main menu">
        <ul class="menu__list">
          <li><a class="menu__item" href="/play/L1-01"><span class="menu__mark" aria-hidden="true"></span>Begin</a></li>
          <li><a class="menu__item menu__item--quick" href="/play/quick"><span class="menu__mark" aria-hidden="true"></span>Quick experience<span class="menu__meta">90 seconds</span></a></li>
          <li><a class="menu__item" href="${last ? escapeHtml(last.path) : '/play/L1-01'}" ${last ? '' : 'aria-disabled="true"'}><span class="menu__mark" aria-hidden="true"></span>Continue${last ? `<span class="menu__meta">${escapeHtml(last.label)}</span>` : '<span class="menu__meta">No journey yet</span>'}</a></li>
          <li><a class="menu__item" href="/chapters"><span class="menu__mark" aria-hidden="true"></span>Chapters</a></li>
          <li><a class="menu__item" href="/accessibility"><span class="menu__mark" aria-hidden="true"></span>Accessibility</a></li>
          <li><a class="menu__item" href="/settings"><span class="menu__mark" aria-hidden="true"></span>Settings</a></li>
        </ul>
      </nav>
      <footer class="menu__foot">
        <p><kbd>↑</kbd><kbd>↓</kbd> choose · <kbd>Enter</kbd> select · <kbd>?</kbd> keys</p>
        <p data-sound-hint>${isUnlocked() ? 'Headphones recommended' : 'Sound begins with your first key press or click'}</p>
      </footer>
    </section>`;

  const items = [...root.querySelectorAll('.menu__item')];
  const nav = root.querySelector('.menu__list');
  nav.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const i = items.indexOf(document.activeElement);
    const next = items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length];
    next.focus();
  });
  items.forEach((a) => {
    a.addEventListener('focus', () => sfx.menuMove());
    a.addEventListener('mouseenter', () => sfx.menuMove());
    a.addEventListener('click', () => { if (a.getAttribute('aria-disabled') !== 'true') sfx.menuSelect(); });
  });

  // Pressing Enter on the bare page begins; the first key also unlocks sound.
  const onKey = (e) => {
    const hint = root.querySelector('[data-sound-hint]');
    if (hint) hint.textContent = 'Headphones recommended';
    if (document.activeElement === document.body || document.activeElement?.id === 'menu-title') {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || document.querySelector('dialog[open]')) return;
      if (e.key === 'Enter' && !e.repeat) { e.preventDefault(); items[0].click(); }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { items[0].focus(); e.preventDefault(); }
    }
  };
  document.addEventListener('keydown', onKey);
  const welcome = setTimeout(() => {
    narrate('EchoStep. The Chamber of Balance. Use the arrow keys to choose: Begin, Quick experience, Continue, Chapters, Accessibility or Settings.', { remember: true });
  }, 600);

  return () => {
    clearTimeout(welcome);
    document.removeEventListener('keydown', onKey);
  };
}
