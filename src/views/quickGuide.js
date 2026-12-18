import { narrate } from '../audio/speechManager.js';
import { icon } from '../components/icons.js';

/**
 * Quick Experience: a 60–90 second guided walk-through that runs on the real
 * game. The game announces what the player actually did (events below); the
 * guide only reacts to those, it never performs steps for the player and
 * never invents results.
 *
 *   echostep:state    { equation }                      after every change
 *   echostep:step     { status, reason, side, type }    after every attempted step
 *   echostep:complete { steps, invalid, hints }         when x is isolated
 */
const GOAL = '2x = 8';
const START = '2x + 6 = 14';

const STAGES = {
  oneside: {
    n: 1,
    title: 'Try a shortcut',
    text: 'Subtract 6 from the left side only.',
    keys: ['S', 'T', '6', 'Enter'],
    speech: 'Welcome. This balance holds the equation two x plus six equals fourteen. Both sides must always stay equal. Try something: subtract six from the left side only. Press S, then T, then 6, then Enter.',
  },
  subtract: {
    n: 2,
    title: 'Now keep it fair',
    text: 'Subtract 6 from both sides. Both is selected for you.',
    keys: ['S', '6', 'Enter'],
    speech: 'Now do it fairly. Subtract six from both sides. Press S, 6, Enter. Both sides is selected for you.',
  },
  divide: {
    n: 3,
    title: 'Split it evenly',
    text: 'Divide both sides by 2 to leave x alone.',
    keys: ['D', '2', 'Enter'],
    speech: 'Two x equals eight. Now divide both sides by two. Press D, 2, Enter.',
  },
  done: {
    n: 4,
    title: 'Solved with the real engine',
    text: 'Next: the same kind of equation, by ear alone.',
    keys: [],
    speech: 'You just used the real math engine, not a recording. Next, try an equation by ear, with the screen dark.',
  },
};

export function attachGuide(root) {
  const card = document.createElement('aside');
  card.className = 'guide';
  card.setAttribute('aria-label', 'Quick experience guide');
  // On narrow screens the card joins the bottom HUD instead of floating over the scene.
  const inline = matchMedia('(max-width: 760px)').matches && root.querySelector('.hud-bottom');
  if (inline) { card.classList.add('guide--inline'); root.querySelector('.hud-bottom').prepend(card); } else root.append(card);

  let stage = null;
  let triedOneSide = false;
  let finished = false;

  function render() {
    const s = STAGES[stage];
    card.innerHTML = `
      <p class="guide__kicker">Quick experience · ${s.n} of 4</p>
      <h2 class="guide__title">${s.title}</h2>
      <p class="guide__text">${s.text}</p>
      ${s.keys.length ? `<p class="guide__keys" aria-hidden="true">${s.keys.map((k) => `<kbd>${k}</kbd>`).join(`<span>${icon('next', { size: 12 })}</span>`)}</p>` : ''}
      <p class="guide__foot"><a href="/play/L1-01">Skip tutorial</a></p>`;
  }

  function go(next, { speak = true, queue = false } = {}) {
    if (stage === next) return;
    stage = next;
    render();
    if (next === 'subtract') {
      // The one-sided try leaves "Left" selected; put it back to "Both" so the next step is the fair one.
      root.querySelector('input[name="side"][value="both"]')?.click();
    }
    if (speak) narrate(STAGES[next].speech, { interrupt: !queue, remember: false, caption: false });
  }

  function onState(e) {
    if (finished) return;
    const eq = e.detail.equation.toString();
    if (eq === 'x = 4') return; // the game's finale takes over
    if (eq === GOAL) go('divide', { queue: true });
    else if (eq === START) go(triedOneSide ? 'subtract' : 'oneside', { speak: stage !== null, queue: true });
  }

  function onStep(e) {
    const { status, reason } = e.detail;
    if (status === 'invalid' && reason === 'one-side') {
      triedOneSide = true;
      // The game explains why the scale tips; the next prompt is queued behind it.
      setTimeout(() => go('subtract', { queue: true }), 600);
    }
  }

  function onComplete() {
    finished = true;
    stage = 'done';
    render();
    narrate(STAGES.done.speech, { interrupt: false, remember: false, caption: false });
  }

  root.addEventListener('echostep:state', onState);
  root.addEventListener('echostep:step', onStep);
  root.addEventListener('echostep:complete', onComplete);
  go('oneside', { speak: false });

  return {
    /** Spoken once the game is ready. */
    start() { narrate(STAGES[stage].speech, { remember: false, caption: false }); },
    dispose() {
      root.removeEventListener('echostep:state', onState);
      root.removeEventListener('echostep:step', onStep);
      root.removeEventListener('echostep:complete', onComplete);
      card.remove();
    },
  };
}
