import { CHALLENGES, LEVEL_NAMES, challengeById } from '../data/challenges.js';
import { Rational } from '../engine/rational.js';
import { op, evaluateStep } from '../engine/transformations.js';
import { StepHistory } from '../engine/history.js';
import { nextStep } from '../engine/solver.js';
import {
  stepFeedback, equationToWords, sentence, describeOperation, hintText, rationalToWords, operationInstructionWords, integerToWords,
} from '../engine/narration.js';
import { equationHtml, escapeHtml } from '../components/EquationDisplay.js';
import { icon } from '../components/icons.js';
import { celebrate, SHORTCUTS } from '../components/Shell.js';
import { narrate, onCaption, speechLevel, speechSupported, stop as stopSpeech } from '../audio/speechManager.js';
import { getAnalyser, unlockAudio } from '../audio/audioManager.js';
import { sfx } from '../audio/soundEffects.js';
import { bindShortcuts } from '../services/keyboard.js';
import { focusElement } from '../services/accessibility.js';
import { getSettings, prefersReducedMotion } from '../state/settings.js';
import { recordBlackout, recordAttempt } from '../state/progress.js';
import { world } from '../world/index.js';

/**
 * Blackout Mode: an audio-only challenge. The screen fades to black, every
 * piece of information is spoken (or sent to the screen reader), and every
 * action is a key press. It is presented as a nonvisual interaction
 * challenge — not as a simulation of blindness.
 */
const OP_NAMES = { add: 'Add', subtract: 'Subtract', multiply: 'Multiply', divide: 'Divide' };
const OP_KEYS = { a: 'add', s: 'subtract', m: 'multiply', d: 'divide' };

const INSTRUCTIONS = 'Press A to add, S to subtract, M to multiply, or D to divide. Then type a number and press Enter. Press X to use an x term instead of a number. Press R to repeat the equation, C to repeat the last change, H for a hint, U to undo, T to show or hide the transcript, space to hear these instructions again, and Escape to exit.';

function valueWords(text) {
  if (text === '') return 'nothing yet';
  if (text === '-') return 'negative';
  const r = Rational.parse(text);
  if (r) return rationalToWords(r);
  return text.split('').map((ch) => (ch === '-' ? 'negative' : ch === '/' ? 'over' : integerToWords(Number(ch)))).join(' ');
}

export function mount(root, { query } = {}) {
  const pool = CHALLENGES.filter((c) => c.level <= 3);
  // A shareable trial link starts the same real challenge once, then resumes random play.
  let linkedTrial = challengeById(query?.get('trial'));
  let levelFilter = linkedTrial?.level ?? 3;

  root.innerHTML = `
    <section class="blackout-intro page" aria-labelledby="bo-title">
      <div class="bo-intro__grid">
        <div>
          <h1 class="page-title" id="bo-title">Solve it by ear.</h1>
          <p class="page-lede">The screen fades to black. You hear the equation, choose operations with single keys, type values, and hear exactly what changed after every step. No mouse needed at any point.</p>
          <p class="muted">This is an audio-only learning challenge and a demonstration of nonvisual interaction. It does not simulate any disability. Speech uses your browser’s voices${speechSupported ? '' : ' — speech is not available in this browser, so narration goes to the transcript and to screen readers'}.</p>
          <form class="bo-setup" data-setup>
            <fieldset class="seg">
              <legend class="field-label">Difficulty</legend>
              <div class="seg__row">
                ${[1, 2, 3, 4, 5].map((l) => `<label class="seg__opt"><input type="radio" name="lvl" value="${l}" ${l === levelFilter ? 'checked' : ''}><span class="seg__face">L${l}<span class="sr-only">: ${LEVEL_NAMES[l]}</span></span></label>`).join('')}
              </div>
            </fieldset>
            <label class="switch"><input type="checkbox" data-transcript ${getSettings().captions ? 'checked' : ''}><span class="switch__track" aria-hidden="true"></span><span>Show transcript (for deaf and hard-of-hearing players, testing and demos)</span></label>
            <button class="btn btn--primary btn--lg" type="submit">${icon('eyeOff')} Enter Blackout Mode</button>
          </form>
        </div>
        <aside class="bo-keys panel" aria-labelledby="bo-keys-title">
          <h2 class="field-label" id="bo-keys-title">Keys</h2>
          <dl class="kbd-list">${SHORTCUTS.find((g) => g.area === 'Blackout Mode').keys.map(([k, d]) => `<div><dt><kbd>${escapeHtml(k)}</kbd></dt><dd>${escapeHtml(d)}</dd></div>`).join('')}</dl>
        </aside>
      </div>
      <section class="bo-result" data-result hidden aria-labelledby="bo-result-title"></section>
    </section>`;

  const setup = root.querySelector('[data-setup]');
  const resultEl = root.querySelector('[data-result]');
  let session = null;

  setup.addEventListener('change', (e) => {
    if (e.target.name === 'lvl') { levelFilter = Number(e.target.value); linkedTrial = null; }
  });
  setup.addEventListener('submit', (e) => {
    e.preventDefault();
    unlockAudio();
    start(linkedTrial ?? pickChallenge());
    linkedTrial = null;
  });

  function pickChallenge() {
    const candidates = CHALLENGES.filter((c) => c.level === levelFilter);
    const list = candidates.length ? candidates : pool;
    return list[Math.floor(Math.random() * list.length)];
  }

  function start(challenge = pickChallenge()) {
    resultEl.hidden = true;
    session?.end(false);
    session = createSession(challenge, {
      transcript: root.querySelector('[data-transcript]').checked,
      onFinish: (summary) => showResult(summary),
      onExit: () => {
        session = null;
        focusElement(root.querySelector('#bo-title'));
      },
    });
  }

  function showResult({ challenge, steps, invalid, hints, value }) {
    session = null;
    resultEl.hidden = false;
    resultEl.innerHTML = `
      <div class="bo-result__card">
        <p class="eyebrow">Solved without looking</p>
        <h2 class="bo-result__title" id="bo-result-title" tabindex="-1">x = ${escapeHtml(value.toDisplay())}</h2>
        <div class="bo-result__eq">${equationHtml(challenge.equation, { label: `Equation: ${sentence(equationToWords(challenge.equation))}` })}</div>
        <dl class="complete__stats">
          <div><dt>Steps</dt><dd>${steps}</dd></div>
          <div><dt>Unbalanced tries</dt><dd>${invalid}</dd></div>
          <div><dt>Hints</dt><dd>${hints}</dd></div>
        </dl>
        <div class="complete__actions">
          <button class="btn btn--primary" type="button" data-again>${icon('eyeOff')} Another equation</button>
          <a class="btn btn--ghost" href="/progress">See progress</a>
        </div>
      </div>`;
    resultEl.querySelector('[data-again]').addEventListener('click', () => start());
    focusElement(resultEl.querySelector('#bo-result-title'));
  }

  return () => session?.end(false);
}

/* ------------------------------------------------------------------ */
/* The audio-only session                                              */
/* ------------------------------------------------------------------ */

function createSession(challenge, { transcript, onFinish, onExit }) {
  const opener = document.activeElement;
  const overlay = document.createElement('div');
  overlay.className = 'blackout';
  overlay.setAttribute('role', 'application');
  overlay.setAttribute('aria-roledescription', 'audio challenge');
  overlay.setAttribute('aria-label', 'Blackout Mode. Use the keyboard; press space for instructions, Escape to exit.');
  overlay.tabIndex = 0;
  overlay.innerHTML = `
    <div class="blackout__veil"></div>
    <canvas class="blackout__wave" aria-hidden="true"></canvas>
    <div class="blackout__hud" aria-hidden="true">
      <span class="blackout__state mono" data-state>Listening</span>
      <span class="blackout__entry mono" data-entry></span>
    </div>
    <button class="blackout__exit" type="button" data-exit>${icon('close', { size: 18 })} Exit <kbd>Esc</kbd></button>
    <div class="blackout__transcript" data-transcript ${transcript ? '' : 'hidden'} aria-hidden="true">
      <p class="blackout__transcript-label mono">Transcript</p>
      <ol data-lines></ol>
    </div>`;
  document.body.append(overlay);
  document.body.classList.add('is-blackout');
  // Hide the rest of the page from assistive technology while active.
  const hidden = [...document.body.children].filter((el) => el !== overlay && !el.matches('#live-polite, #live-assertive'));
  hidden.forEach((el) => el.setAttribute('inert', ''));
  overlay.getBoundingClientRect(); // commit initial styles so the fade runs
  overlay.classList.add('is-on');
  // The screen is black: stop rendering the world to save power.
  const pauseTimer = setTimeout(() => world.setPaused(true), prefersReducedMotion() ? 0 : 1000);
  focusElement(overlay);

  const lines = overlay.querySelector('[data-lines]');
  const transcriptEl = overlay.querySelector('[data-transcript]');
  const stateEl = overlay.querySelector('[data-state]');
  const entryEl = overlay.querySelector('[data-entry]');

  const history = new StepHistory(challenge.equation);
  let selected = null; // operation type
  let term = 'const';
  let entry = '';
  let lastChange = null;
  let invalid = 0;
  let hints = 0;
  let ended = false;
  let finished = false;
  let resultTimer;
  let introTimer;

  const offCaption = onCaption((text) => {
    const li = document.createElement('li');
    li.textContent = text;
    lines.append(li);
    while (lines.children.length > 6) lines.firstElementChild.remove();
  });

  function hud() {
    stateEl.textContent = selected ? `${OP_NAMES[selected]}${term === 'x' ? ' · x term' : ''}` : 'Choose A · S · M · D';
    entryEl.textContent = entry ? `${entry}${term === 'x' ? 'x' : ''}` : '';
  }

  const say = (text, opts) => narrate(text, opts);

  function equationSentence() {
    return sentence(equationToWords(history.equation));
  }

  function choose(type) {
    selected = type;
    entry = '';
    if (type === 'multiply' || type === 'divide') term = 'const';
    sfx.select(type);
    hud();
    say(`${OP_NAMES[type]} selected. ${term === 'x' ? 'Enter how many x.' : 'Enter a number.'}`);
  }

  function typeChar(ch) {
    if (!selected) {
      say('First choose an operation: A, S, M or D.');
      return;
    }
    if (ch === '-' && entry !== '') { say('The minus sign goes first.'); return; }
    if (ch === '/' && (entry === '' || entry.includes('/') || entry === '-')) { say('Type a number before the fraction bar.'); return; }
    if (entry.replace(/[-/]/g, '').length >= 4) { say('That number is long enough. Press Enter to confirm.'); return; }
    entry += ch;
    sfx.key();
    hud();
    say(ch === '-' ? 'Negative.' : ch === '/' ? 'Over.' : `${valueWords(entry)}.`, { remember: false });
  }

  function backspace() {
    if (!entry) { say('Nothing to delete.', { remember: false }); return; }
    entry = entry.slice(0, -1);
    hud();
    say(entry ? `${valueWords(entry)}.` : 'Cleared.', { remember: false });
  }

  function toggleTerm() {
    if (!selected) { say('First choose an operation: A, S, M or D.'); return; }
    if (selected === 'multiply' || selected === 'divide') { say('Multiply and divide use numbers only.'); return; }
    term = term === 'x' ? 'const' : 'x';
    hud();
    say(term === 'x' ? 'x term. Enter how many x.' : 'Number. Enter a number.');
  }

  function confirm() {
    if (!selected) { say('Choose an operation first: A, S, M or D.'); return; }
    const value = Rational.parse(entry);
    if (!value) { say(entry ? 'That is not a complete number. Keep typing or press Backspace.' : 'Enter a number first.'); return; }
    const operation = op(selected, value, { term, side: 'both' });
    const result = evaluateStep(history.equation, operation, { solution: challenge.solution });
    const fbk = stepFeedback(result);
    selected = null;
    entry = '';
    term = 'const';
    hud();
    if (result.status !== 'valid') {
      invalid++;
      recordAttempt(false);
      sfx.invalid('both');
      say(`${fbk.text} The equation is still: ${equationSentence()}`, { urgent: true });
      return;
    }
    recordAttempt(true);
    history.push(result.after, operation);
    lastChange = { op: operation, after: result.after };
    if (result.isolated) {
      finish(result.isolated.value);
      return;
    }
    sfx.success();
    say(`${describeOperation(operation)} ${equationSentence()}`);
  }

  function finish(value) {
    finished = true;
    clearTimeout(introTimer);
    sfx.solved();
    const steps = history.cursor;
    const unlocked = recordBlackout({ id: challenge.id, steps });
    stateEl.textContent = 'Solved';
    say(`${describeOperation(history.current.op)} Correct. X equals ${rationalToWords(value)}. You solved this equation in ${integerToWords(steps)} step${steps === 1 ? '' : 's'} without looking at the screen.`);
    celebrate(unlocked);
    overlay.classList.add('is-solved');
    resultTimer = setTimeout(() => {
      if (ended) return;
      end(true);
      onFinish({ challenge, steps, invalid, hints, value });
    }, prefersReducedMotion() ? 2200 : 4200);
  }

  const handlers = {
    a: () => choose('add'),
    s: () => choose('subtract'),
    m: () => choose('multiply'),
    d: () => choose('divide'),
    x: toggleTerm,
    Enter: confirm,
    Backspace: backspace,
    r: () => say(equationSentence()),
    c: () => say(lastChange ? `${describeOperation(lastChange.op)} ${sentence(equationToWords(lastChange.after))}` : 'No change yet.'),
    h: () => {
      hints++;
      sfx.soft();
      say(`Hint. ${hintText(nextStep(history.equation), history.equation)}`);
    },
    u: () => {
      if (!history.canUndo()) { say('Nothing to undo.'); return; }
      const undone = history.undo();
      lastChange = null;
      sfx.place('both');
      say(`Undid: ${operationInstructionWords(undone.op)}. ${equationSentence()}`);
    },
    t: () => {
      transcriptEl.hidden = !transcriptEl.hidden;
      say(transcriptEl.hidden ? 'Transcript hidden.' : 'Transcript shown.', { remember: false });
    },
    ' ': () => say(INSTRUCTIONS),
    Escape: () => {
      say('Leaving Blackout Mode.', { remember: false });
      end(false);
      onExit();
    },
  };
  for (const d of '0123456789') handlers[d] = () => typeChar(d);
  handlers['-'] = () => typeChar('-');
  handlers['/'] = () => typeChar('/');
  // Keys only act inside the overlay; force: they are the whole interface here.
  const guarded = Object.fromEntries(Object.entries(handlers).map(([key, fn]) => [key, (event) => {
    clearTimeout(introTimer);
    if (finished && !['Escape', 'r', 'c', 't'].includes(key)) return;
    fn(event);
  }]));
  const unbind = bindShortcuts(overlay, guarded, { force: true });

  overlay.querySelector('[data-exit]').addEventListener('click', handlers.Escape);
  // Keep focus inside the application while it is open.
  overlay.addEventListener('focusout', () => {
    setTimeout(() => { if (!ended && !overlay.contains(document.activeElement)) focusElement(overlay); }, 0);
  });

  /* Waveform: real effect audio from the analyser, plus speech activity
     (speech audio cannot be routed into Web Audio, so its envelope is
     approximated from word-boundary events). */
  const canvas = overlay.querySelector('.blackout__wave');
  const ctx2d = canvas.getContext('2d');
  const data = new Uint8Array(512);
  let raf;
  let phase = 0;
  function drawWave() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (canvas.width !== w * dpr) { canvas.width = w * dpr; canvas.height = h * dpr; }
    ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx2d.clearRect(0, 0, w, h);
    const analyser = getAnalyser();
    let fx = 0;
    if (analyser) {
      analyser.getByteTimeDomainData(data);
      for (let i = 0; i < data.length; i++) fx = Math.max(fx, Math.abs(data[i] - 128) / 128);
    }
    const level = Math.min(1, speechLevel() + fx * 1.5);
    const reduced = prefersReducedMotion();
    if (!reduced) phase += 0.06 + level * 0.12;
    ctx2d.lineWidth = 2;
    ctx2d.strokeStyle = 'rgba(185, 243, 106, 0.9)';
    ctx2d.beginPath();
    for (let x = 0; x <= w; x += 3) {
      const t = x / w;
      const env = Math.sin(Math.PI * t) ** 2;
      let y;
      if (analyser && fx > 0.02) {
        const v = (data[Math.floor(t * (data.length - 1))] - 128) / 128;
        y = h / 2 + v * h * 0.42 * env;
      } else {
        y = h / 2 + Math.sin(t * 22 + phase) * Math.sin(t * 7 - phase * 0.6) * level * h * 0.3 * env;
      }
      if (x === 0) ctx2d.moveTo(x, y); else ctx2d.lineTo(x, y);
    }
    ctx2d.stroke();
    raf = requestAnimationFrame(drawWave);
  }
  drawWave();

  function end(finished) {
    if (ended) return;
    ended = true;
    clearTimeout(pauseTimer);
    clearTimeout(introTimer);
    clearTimeout(resultTimer);
    world.setPaused(false);
    cancelAnimationFrame(raf);
    unbind();
    offCaption();
    if (!finished) stopSpeech();
    hidden.forEach((el) => el.removeAttribute('inert'));
    document.body.classList.remove('is-blackout');
    overlay.classList.remove('is-on');
    setTimeout(() => overlay.remove(), prefersReducedMotion() ? 0 : 500);
    if (!finished && opener && document.contains(opener)) opener.focus();
  }

  hud();
  introTimer = setTimeout(() => {
    say(`Welcome to Blackout Mode. You will solve an equation using sound and your keyboard. Press space at any time for instructions. Here is your equation: ${equationSentence()} Choose an operation: A for add, S for subtract, M for multiply, D for divide.`);
  }, 350);

  return { end };
}
