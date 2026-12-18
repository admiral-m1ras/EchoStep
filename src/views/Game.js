import { CHALLENGES, LEVEL_NAMES, challengeById } from '../data/challenges.js';
import { locate, nextTrial, trialsForChapter } from '../data/chapters.js';
import { generateEquation } from '../engine/generator.js';
import { Rational } from '../engine/rational.js';
import { op, evaluateStep } from '../engine/transformations.js';
import { StepHistory } from '../engine/history.js';
import { nextStep, minimumSteps } from '../engine/solver.js';
import { balanceAt } from '../engine/validator.js';
import { sideToPlain } from '../engine/equation.js';
import {
  stepFeedback, describeOperation, conceptExplanation, equationToWords, sentence, operationLabel,
  hintText, rationalToWords, xTermWords,
} from '../engine/narration.js';
import { plateModel, tiltFor } from '../three/layout.js';
import { planTransformation } from '../three/transform.js';
import { classifyStep, pendingOffer, TAGS } from '../engine/misconceptions.js';
import { attachGuide } from './quickGuide.js';
import { renderEquation, diffTerms, equationHtml, escapeHtml } from '../components/EquationDisplay.js';
import { icon } from '../components/icons.js';
import { celebrate } from '../components/Shell.js';
import { hudControlsHtml, bindHudControls, openPause } from '../components/Hud.js';
import { narrate, narrateAndWait, onCaption } from '../audio/speechManager.js';
import { sfx } from '../audio/soundEffects.js';
import { setChapterMood, setHarmonicLayer } from '../audio/soundscape.js';
import { bindShortcuts } from '../services/keyboard.js';
import { focusElement } from '../services/accessibility.js';
import { getSettings, updateSettings, prefersReducedMotion } from '../state/settings.js';
import {
  getProgress, recordAttempt, recordSolved, learnConcept, conceptForOperation, setLastPlayed,
  recordTag, recordTrialTags, markOffered, recordPractice, getInsights,
} from '../state/progress.js';
import { world, onWorldReady } from '../world/index.js';
import { setUrl } from '../router.js';

const OPS = [
  { type: 'add', label: 'Add', key: 'A' },
  { type: 'subtract', label: 'Subtract', key: 'S' },
  { type: 'multiply', label: 'Multiply', key: 'M' },
  { type: 'divide', label: 'Divide', key: 'D' },
];
const SIDES = [
  { value: 'both', label: 'Both' },
  { value: 'left', label: 'Left' },
  { value: 'right', label: 'Right' },
];

function resolveChallenge(id) {
  // The guided Quick Experience runs on a real trial without recording progress.
  if (id === 'quick') return { ...challengeById('L3-01'), id: 'quick', quick: true };
  if (id) {
    const found = challengeById(id);
    if (found) return found;
    const m = id.match(/^gen-([1-5])-(\d{1,6})$/);
    if (m) return generateEquation(Number(m[1]), Number(m[2]));
  }
  const solved = getProgress().solved;
  return CHALLENGES.find((c) => !solved[c.id]) ?? CHALLENGES[0];
}

function describeSide(items, mode) {
  if (mode === 'symbolic') return items.map((t) => t.label.replace('−', 'negative ')).join(' and ') || 'nothing';
  const xs = items.filter((i) => i.type === 'x').length;
  const units = items.filter((i) => i.type !== 'x').reduce((s, i) => s + i.value, 0);
  const parts = [];
  if (xs) parts.push(xs === 1 ? 'one x cube' : `${xTermWords(xs)} cubes`);
  if (units) parts.push(`numerals totaling ${rationalToWords(units)}`);
  return parts.join(' and ') || 'nothing';
}

export function mount(root, { params, query }) {
  root.innerHTML = `
    <section class="game" aria-labelledby="game-title">
      <header class="hud-top">
        <div class="hud-chapter">
          <p class="hud-kicker" data-kicker></p>
          <h1 class="hud-level" id="game-title" tabindex="-1"></h1>
          <div class="hud-pips" data-pips aria-hidden="true"></div>
        </div>
        <div class="hud-equation">
          <div class="hud-eq" data-eq></div>
          <p class="hud-balance" data-balance aria-hidden="true"></p>
        </div>
        ${hudControlsHtml()}
      </header>

      <div class="hud-stage" aria-hidden="true">
        <span class="plate-tag" data-tag="left"></span>
        <span class="plate-tag" data-tag="right"></span>
        <p class="hud-symbolic" data-symbolic hidden>Symbolic view · values shown as labels</p>
        <div class="flat-scale" data-flat></div>
      </div>
      <p class="sr-only" data-scene></p>

      <div class="hud-bottom">
        <div class="hud-subs" data-subs-box>
          <p class="hud-context" data-context></p>
          <p class="hud-subtitle" data-subtitle></p>
          <button class="hud-more" type="button" data-more aria-expanded="false" hidden>More</button>
          <div class="hud-preview" data-preview hidden></div>
          <button class="viz-skip" type="button" data-viz-skip hidden>Skip animation <kbd>Space</kbd></button>
        </div>

        <form class="hud-ops" data-form novalidate aria-label="Operation">
          <fieldset class="hud-opset">
            <legend class="sr-only">Operation</legend>
            ${OPS.map((o, i) => `
              <label class="opkey" title="${o.label} (${o.key})">
                <input type="radio" name="op" value="${o.type}" ${i === 1 ? 'checked' : ''}>
                <span class="opkey__face">${icon(o.type, { size: 22 })}<span class="opkey__label">${o.label}</span><kbd class="opkey__key" aria-hidden="true">${o.key}</kbd></span>
              </label>`).join('')}
          </fieldset>
          <div class="hud-value">
            <button class="hud-step" type="button" data-step="-1" tabindex="-1" aria-hidden="true">−</button>
            <label class="sr-only" for="op-value">Value</label>
            <input id="op-value" class="hud-input" type="text" inputmode="text" autocomplete="off" spellcheck="false" placeholder="0" aria-describedby="value-error">
            <button class="hud-term" type="button" data-term aria-pressed="false" title="Use an x term (X)">x</button>
            <button class="hud-step" type="button" data-step="1" tabindex="-1" aria-hidden="true">+</button>
          </div>
          <fieldset class="hud-sides">
            <legend class="sr-only">Apply to</legend>
            ${SIDES.map((s, i) => `<label class="sidekey" title="Apply to ${s.label.toLowerCase()} (T cycles)"><input type="radio" name="side" value="${s.value}" ${i === 0 ? 'checked' : ''}><span>${s.label}</span></label>`).join('')}
          </fieldset>
          <button class="hud-apply" type="submit" data-apply><span data-apply-label>Apply</span><kbd>Enter</kbd></button>
          <p class="hud-error" id="value-error" data-error></p>
        </form>

        <div class="hud-tools" role="group" aria-label="Step tools">
          <button class="tool-btn" type="button" data-tool="undo" title="Undo (U)">${icon('undo')}<span>Undo</span></button>
          <button class="tool-btn" type="button" data-tool="hint" title="Hint (H)">${icon('hint')}<span>Hint</span></button>
          <button class="tool-btn" type="button" data-tool="repeat" title="Repeat equation (R)">${icon('repeat')}<span>Repeat</span></button>
          <button class="tool-btn" type="button" data-tool="explain" title="Explain last change (C)">${icon('explain')}<span>Why</span></button>
          <button class="tool-btn" type="button" data-tool="steps" aria-expanded="false" aria-controls="steps-drawer" title="Step history">${icon('steps')}<span>Steps</span></button>
        </div>
      </div>

      <aside class="drawer" id="steps-drawer" aria-labelledby="steps-title" hidden>
        <div class="drawer__head">
          <h2 class="drawer__title" id="steps-title">Steps</h2>
          <div class="drawer__actions">
            <button class="tool-btn" type="button" data-tool="watch" title="Watch the last step again (W)">${icon('play')}<span>Again</span></button>
            <button class="tool-btn" type="button" data-tool="redo" title="Redo (Y)">${icon('redo')}<span>Redo</span></button>
            <button class="tool-btn" type="button" data-tool="reset" title="Reset">${icon('reset')}<span>Reset</span></button>
            <button class="tool-btn" type="button" data-tool="steps-close">${icon('close')}<span class="sr-only">Close steps</span></button>
          </div>
        </div>
        <ol class="drawer__list" data-history></ol>
      </aside>

      <section class="finale" data-complete hidden aria-labelledby="complete-title"></section>
      <p class="skip-hint" data-skip hidden>Press any key to skip</p>
    </section>`;

  const $ = (s) => root.querySelector(s);
  const form = $('[data-form]');
  const valueInput = $('#op-value');
  const errorEl = $('[data-error]');
  const eqEl = $('[data-eq]');
  const historyEl = $('[data-history]');
  const completeEl = $('[data-complete]');
  const drawer = $('#steps-drawer');
  const tags = { left: $('[data-tag="left"]'), right: $('[data-tag="right"]') };
  const offHud = bindHudControls(root);

  let challenge;
  let history;
  let stats;
  let lastStep = null;
  let previewTimer = null;
  let finishTimer;
  let materializeTimer;
  let successTimer;
  // Only the step that scheduled an effect may play it or finish the trial.
  function cancelStepEffects() {
    clearTimeout(finishTimer);
    clearTimeout(materializeTimer);
    clearTimeout(successTimer);
  }
  function scheduleFinish(ms) {
    clearTimeout(finishTimer);
    const step = history.current;
    finishTimer = setTimeout(() => {
      if (history.current === step) complete();
    }, ms);
  }
  let replayAbort = null;
  let solved = false;
  let term = 'const';

  /* ----------------------------- presentation ------------------------- */

  function setContext(text) { $('[data-context]').textContent = text; }
  // The subtitle shows the key sentence(s); the full explanation expands on
  // request. Narration is always complete, whatever the visible length.
  let subFull = '';
  let subExpanded = false;
  function shorten(text, tone) {
    const keep = tone === 'error' || tone === 'hint' ? 2 : 1;
    const sentences = text.match(/[^.!?]+[.!?]+(\s|$)/g) ?? [text];
    let out = sentences.slice(0, keep).join('').trim();
    if (out.length > 150) out = `${out.slice(0, 147).replace(/\s+\S*$/, '')}…`;
    return out || text;
  }
  function renderSubtitle() {
    const el = $('[data-subtitle]');
    const more = $('[data-more]');
    const short = shorten(subFull, el.dataset.tone);
    const collapsible = short !== subFull;
    el.textContent = subExpanded || !collapsible ? subFull : short;
    more.hidden = !collapsible;
    more.textContent = subExpanded ? 'Less' : 'More';
    more.setAttribute('aria-expanded', String(subExpanded));
  }
  function setSubtitle(text, tone = 'neutral') {
    const el = $('[data-subtitle]');
    el.dataset.tone = tone;
    subFull = text;
    subExpanded = false;
    renderSubtitle();
  }
  $('[data-more]').addEventListener('click', () => { subExpanded = !subExpanded; renderSubtitle(); });

  // Every narration also appears as a subtitle (visual only; screen readers
  // receive narration through speech or the live region, never twice).
  const offCaption = onCaption((text) => {
    if (getSettings().captions) setSubtitle(text, $('[data-subtitle]').dataset.tone);
  });

  function showScale(equation, { preview = false, animate = true } = {}) {
    const model = plateModel(equation);
    const bal = balanceAt(equation, challenge.solution);
    const angle = bal.balanced ? 0 : tiltFor(bal.left, bal.right);
    world.setPuzzle(model, { angle, animate });
    const simple = equation.simplified();
    const left = sideToPlain(simple.left).replace(/-/g, '−');
    const right = sideToPlain(simple.right).replace(/-/g, '−');
    tags.left.textContent = left;
    tags.right.textContent = right;
    $('[data-symbolic]').hidden = model.mode !== 'symbolic';
    const status = bal.balanced ? (preview ? 'Level — but see the note' : 'In balance') : `Out of balance · ${angle > 0 ? 'left' : 'right'} side heavier`;
    const balEl = $('[data-balance]');
    balEl.textContent = status;
    balEl.dataset.state = bal.balanced ? 'level' : 'tilt';
    $('[data-scene]').textContent = `The balance${model.mode === 'symbolic' ? ', symbolic view' : ''}. Left platform: ${describeSide(model.left, model.mode)}. Right platform: ${describeSide(model.right, model.mode)}. ${bal.balanced ? 'The beam is level.' : `The beam tips toward the ${angle > 0 ? 'left' : 'right'}.`}`;
    $('[data-flat]').innerHTML = `<span class="flat-scale__side">${escapeHtml(left)}</span><span class="flat-scale__beam" data-tilt="${angle > 0 ? 'left' : angle < 0 ? 'right' : 'level'}"></span><span class="flat-scale__side">${escapeHtml(right)}</span>`;
  }

  let unFrame = null;
  const attachFrame = (w) => {
    unFrame = w.onFrame(() => {
      const p = w.platePositions();
      for (const side of ['left', 'right']) {
        tags[side].style.transform = `translate(${p[side].x}px, ${p[side].y}px) translate(-50%, 0)`;
        tags[side].classList.toggle('is-placed', p[side].visible);
      }
    });
  };
  const offReady = onWorldReady(attachFrame);

  function drawPips() {
    const { chapter, index, total } = locate(challenge);
    const solvedMap = getProgress().solved;
    const trials = trialsForChapter(chapter);
    $('[data-pips]').innerHTML = challenge.generated || challenge.quick ? '' : trials.map((t, i) => `<span class="pip ${solvedMap[t.id] ? 'is-done' : ''} ${i === index ? 'is-current' : ''}"></span>`).join('');
    void total;
  }

  function drawEquation() {
    const prev = history.cursor > 0 ? history.entries[history.cursor - 1].equation : null;
    const { added } = lastStep ? diffTerms(prev, history.equation) : { added: null };
    renderEquation(eqEl, history.equation, { marks: added });
    eqEl.classList.remove('is-changing');
    void eqEl.offsetWidth;
    eqEl.classList.add('is-changing');
  }

  const emit = (name, detail) => root.dispatchEvent(new CustomEvent(name, { detail }));

  function draw({ deferEquation = false } = {}) {
    emit('echostep:state', { equation: history.equation });
    if (!deferEquation) drawEquation();
    historyEl.innerHTML = history.visible.map((entry, i) => `
      <li><button type="button" class="drawer__item" data-index="${i}" ${i === history.cursor ? 'aria-current="step"' : ''}>
        <span class="drawer__n">${String(i + 1).padStart(2, '0')}</span>
        <span class="drawer__eq">${equationHtml(entry.equation)}</span>
        <span class="drawer__op">${entry.op ? escapeHtml(operationLabel(entry.op, { short: true })) : 'start'}</span>
      </button></li>`).join('');
    root.querySelector('[data-tool="undo"]').disabled = !history.canUndo();
    root.querySelector('[data-tool="redo"]').disabled = !history.canRedo();
    root.querySelector('[data-tool="reset"]').disabled = !history.canUndo();
    world.setIllumination(stats.minSteps ? history.cursor / stats.minSteps : 0);
    updateApplyLabel();
  }

  /* --------------------------------- state ----------------------------- */

  function load(c, { announce = true } = {}) {
    cancelViz();
    clearTimeout(previewTimer);
    replayAbort?.abort();
    cancelStepEffects();
    challenge = c;
    history = new StepHistory(c.equation);
    stats = { invalid: 0, hints: 0, minSteps: minimumSteps(c.equation), tags: new Set() };
    lastStep = null;
    solved = false;
    const { chapter, index, total } = locate(c);
    world.setChapter(chapter.n);
    setChapterMood(chapter.n);
    setHarmonicLayer(0);
    world.react('reset');
    if (completeEl.hidden === false) world.setMode('gameplay');
    completeEl.hidden = true;
    root.classList.remove('is-complete');
    $('[data-kicker]').textContent = c.quick ? 'Guided tour' : `Chapter ${chapter.numeral} · ${chapter.name}`;
    $('#game-title').innerHTML = c.quick
      ? 'Quick experience'
      : c.generated
      ? 'Practice trial'
      : `Trial ${String(index + 1).padStart(2, '0')}<span class="hud-level__of"> / ${String(total).padStart(2, '0')}</span><span class="sr-only">. ${LEVEL_NAMES[c.level]}.</span>`;
    drawPips();
    valueInput.value = '';
    setPreview(null);
    setContext(`${LEVEL_NAMES[c.level]} · choose an operation, a value, then apply`);
    setSubtitle('');
    showScale(c.equation, { animate: announce });
    draw();
    if (!c.quick) setLastPlayed(`/play/${c.id}`, c.generated ? 'Practice' : `Chapter ${chapter.numeral} · Trial ${index + 1}`);
    if (announce && !c.quick) {
      const first = !getSettings().heardControls;
      narrate(`${c.generated ? 'Practice trial' : `Chapter ${chapter.n}, ${chapter.name}. Trial ${index + 1} of ${total}`}. ${sentence(equationToWords(c.equation))} Make x stand alone, and keep the balance level. ${first ? firstTimeSpeech() : 'Press I for instructions.'}`);
      if (first) updateSettings({ heardControls: true });
    }
  }

  function setPreview(eq) {
    const el = $('[data-preview]');
    if (!eq) { el.hidden = true; el.innerHTML = ''; return; }
    el.hidden = false;
    el.innerHTML = `<span class="hud-preview__label">Preview · not applied</span>${equationHtml(eq, { label: `Preview, not applied: ${sentence(equationToWords(eq))}` })}`;
  }

  /* -------------------------------- controls --------------------------- */

  const getOp = () => form.elements.op.value;
  const getSide = () => form.elements.side.value;

  function setTerm(next) {
    const scaling = getOp() === 'multiply' || getOp() === 'divide';
    term = scaling ? 'const' : next;
    const t = $('button[data-term]');
    t.setAttribute('aria-pressed', String(term === 'x'));
    t.disabled = scaling;
    updateApplyLabel();
  }

  function currentOperation() {
    const value = Rational.parse(valueInput.value);
    if (!value) return null;
    return op(getOp(), value, { term, side: getSide() });
  }

  function updateApplyLabel() {
    const o = currentOperation();
    const label = o ? operationLabel(o) : `${OPS.find((x) => x.type === getOp()).label}…`;
    $('[data-apply-label]').textContent = o ? operationLabel(o, { short: true }) : label;
    $('[data-apply]').setAttribute('aria-label', label);
    $('[data-apply]').title = label;
  }

  form.addEventListener('change', (e) => {
    if (e.target.name === 'op') {
      sfx.select(getOp());
      setTerm(term);
      narrate(`${OPS.find((x) => x.type === getOp()).label} selected.`, { remember: false });
    } else if (e.target.name === 'side') {
      narrate(`Apply to ${getSide() === 'both' ? 'both sides' : `the ${getSide()} side only`}.`, { remember: false });
    }
    updateApplyLabel();
  });
  $('button[data-term]').addEventListener('click', () => {
    setTerm(term === 'x' ? 'const' : 'x');
    narrate(term === 'x' ? 'x term selected.' : 'Number selected.', { remember: false });
  });
  valueInput.addEventListener('input', () => {
    errorEl.textContent = '';
    valueInput.removeAttribute('aria-invalid');
    updateApplyLabel();
  });
  root.querySelectorAll('[data-step]').forEach((btn) => btn.addEventListener('click', () => {
    const v = Rational.parse(valueInput.value) ?? new Rational(0);
    try {
      valueInput.value = v.add(new Rational(Number(btn.dataset.step))).toString();
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
      narrate('Try a smaller number.', { urgent: true });
      return;
    }
    sfx.key();
    updateApplyLabel();
  }));
  form.addEventListener('submit', (e) => { e.preventDefault(); apply(); });

  /* -------------------- transformation visualization ------------------- */

  const skipBtn = $('[data-viz-skip]');
  let vizToken = 0;
  let vizRunning = false;
  let vizSkipped = false;
  let vizWake = null;

  const angleOf = (eq) => {
    const bal = balanceAt(eq, challenge.solution);
    return bal.balanced ? 0 : tiltFor(bal.left, bal.right);
  };
  const wait = (ms) => new Promise((resolve) => {
    const t = setTimeout(resolve, ms);
    vizWake = () => { clearTimeout(t); resolve(); };
  });

  function cancelViz() {
    vizToken++;
    vizRunning = false;
    vizSkipped = false;
    vizWake?.();
    skipBtn.hidden = true;
    world.highlightObjects({});
  }

  function skipViz() {
    if (!vizRunning) return false;
    vizSkipped = true;
    vizWake?.();
    return true;
  }

  const vizEnabled = () => !prefersReducedMotion() && world.available?.();

  /** Plays a plan on the 3D balance. Resolves true if it ran to its end (or was skipped), false if cancelled. */
  async function runPlan(plan, beforeEq, afterEq, { preview = false } = {}) {
    const token = ++vizToken;
    vizRunning = true;
    vizSkipped = false;
    skipBtn.hidden = false;
    const startAngle = angleOf(beforeEq);
    const endAngle = angleOf(afterEq);
    for (let i = 0; i < plan.frames.length; i++) {
      if (token !== vizToken) return false;
      if (vizSkipped) break;
      const f = plan.frames[i];
      const last = i === plan.frames.length - 1;
      world.setPuzzle(f.model, { angle: last ? endAngle : startAngle, animate: f.mode === 'update' });
      const by = {};
      for (const s of plan.sides) by[s] = f.highlightBySide?.[s] ?? f.highlight;
      world.highlightObjects(by);
      if (f.caption) setContext(f.caption);
      if (f.mode === 'regroup' && !last) sfx.soft();
      if (last) {
        // Each kind of step has its own sound: cancelling converges, division
        // splits, multiplication climbs. None of it carries information alone.
        if (plan.kind === 'divide') sfx.divide();
        else if (plan.kind === 'multiply') sfx.multiply();
        else if (['subtract-const', 'subtract-x'].includes(plan.kind)) { sfx.dissolve('both'); sfx.cancel(); }
        else if (plan.kind === 'multiply-zero') sfx.dissolve('both');
        else sfx.materialize('both');
        world.react('valid');
      }
      if (last) { drawEquation(); }
      await wait(f.ms);
    }
    if (token !== vizToken) return false;
    vizRunning = false;
    skipBtn.hidden = true;
    world.highlightObjects({});
    drawEquation();
    showScale(afterEq, { preview, animate: !vizSkipped });
    vizSkipped = false;
    return true;
  }

  /** What is spoken after a valid step, following the narration preference. */
  function stepSpeech(result, plan, feedbackText) {
    const mode = getSettings().narrationMode ?? 'full';
    const done = result.isolated ? ` X equals ${rationalToWords(result.isolated.value)}.` : '';
    if (mode === 'minimal') return result.isolated ? `X equals ${rationalToWords(result.isolated.value)}.` : sentence(equationToWords(result.after));
    if (mode === 'changes') return `${describeOperation(result.op)}${done}`;
    return plan ? `${plan.speech} ${feedbackText}` : feedbackText;
  }

  function apply() {
    if (solved) return;
    const raw = valueInput.value.trim();
    const operation = currentOperation();
    if (!operation) {
      const msg = raw ? `"${raw}" is not a number this chamber understands. Try 6, −3 or 1/2.` : 'Type a value first.';
      errorEl.textContent = msg;
      valueInput.setAttribute('aria-invalid', 'true');
      narrate(msg, { urgent: true, remember: false });
      valueInput.focus();
      return;
    }
    replayAbort?.abort();
    clearTimeout(previewTimer);
    const before = history.equation;
    const result = evaluateStep(before, operation, { solution: challenge.solution });
    const feedback = stepFeedback(result);
    const tag = challenge.quick ? null : classifyStep(before, operation, result);
    if (tag) { stats.tags.add(tag); recordTag(tag); }

    emit('echostep:step', { status: result.status, reason: result.reason, side: operation.side ?? 'both', type: operation.type });
    if (result.status === 'blocked') {
      setContext(feedback.title);
      setSubtitle(feedback.text, 'warn');
      sfx.invalid('both');
      world.react('invalid');
      narrate(feedback.text, { urgent: true });
      return;
    }

    if (result.status === 'valid') {
      cancelStepEffects();
      recordAttempt(true);
      const concept = conceptForOperation(operation, before);
      if (concept) learnConcept(concept);
      if (result.reason === 'one-side-special') learnConcept('one-side');
      cancelViz();
      history.push(result.after, operation);
      lastStep = { op: operation, before, after: result.after };
      valueInput.value = '';
      setPreview(null);
      const plan = planTransformation(before, operation, result.after);
      setContext(feedback.title);
      setSubtitle(feedback.text, result.isolated ? 'success' : 'ok');
      narrate(stepSpeech(result, plan, feedback.text));
      sfx.energy();
      if (plan && vizEnabled()) {
        draw({ deferEquation: true });
        runPlan(plan, before, result.after).then((ran) => {
          if (!ran) return;
          setContext(feedback.title);
          successTimer = setTimeout(() => (result.isolated ? sfx.solved() : sfx.success()), 80);
          if (result.isolated) scheduleFinish(350);
        });
        return;
      }
      showScale(result.after);
      world.react('valid');
      sfx.dissolve(operation.side ?? 'both');
      materializeTimer = setTimeout(() => sfx.materialize(operation.side ?? 'both'), 220);
      successTimer = setTimeout(() => (result.isolated ? sfx.solved() : sfx.success()), 380);
      draw();
      if (result.isolated) scheduleFinish(prefersReducedMotion() ? 300 : 1100);
      return;
    }

    stats.invalid++;
    recordAttempt(false);
    if (result.reason === 'one-side') learnConcept('one-side');
    const heavier = result.balance && !result.balance.balanced ? (result.balance.diff.sign() > 0 ? 'left' : 'right') : 'both';
    cancelViz();
    const plan = planTransformation(before, operation, result.after);
    setSubtitle(feedback.text, 'error');
    setPreview(result.after);
    narrate(plan ? `${plan.speech} ${feedback.text}` : feedback.text, { urgent: true });
    const settle = () => {
      world.react('invalid');
      sfx.invalid(heavier);
      sfx.mechanism();
      setContext(feedback.title);
      previewTimer = setTimeout(() => showScale(history.equation), 3000);
    };
    if (plan && vizEnabled()) {
      // Show what the step does, ending in the tilted scale: the imbalance is the lesson.
      runPlan(plan, before, result.after, { preview: true }).then((ran) => { if (ran) settle(); });
      return;
    }
    showScale(result.after, { preview: true });
    settle();
  }

  /** Replays the last transformation from the start ("watch again"). */
  function watchAgain() {
    if (!lastStep) { narrate('No step to replay yet.', { remember: false }); return; }
    cancelViz();
    clearTimeout(previewTimer);
    const plan = planTransformation(lastStep.before, lastStep.op, lastStep.after);
    const text = `${plan ? `${plan.speech} ` : ''}${describeOperation(lastStep.op)} ${sentence(equationToWords(lastStep.after))}`;
    narrate(text);
    if (!plan || !vizEnabled()) { showScale(lastStep.after); setSubtitle(text); return; }
    showScale(lastStep.before, { animate: false });
    renderEquation(eqEl, lastStep.before);
    runPlan(plan, lastStep.before, lastStep.after);
  }

  /* --------------------------------- tools ----------------------------- */

  function undo() {
    if (!history.canUndo()) { narrate('Nothing to undo.', { remember: false }); return; }
    cancelViz();
    clearTimeout(previewTimer);
    cancelStepEffects();
    replayAbort?.abort();
    const undone = history.undo();
    lastStep = null;
    if (solved) uncomplete();
    showScale(history.equation);
    sfx.materialize('both');
    const text = `Undid: ${operationLabel(undone.op).toLowerCase()}. ${sentence(equationToWords(history.equation))}`;
    setContext('Undone');
    setSubtitle(text);
    setPreview(null);
    draw();
    narrate(text);
  }

  function redo() {
    if (!history.canRedo()) { narrate('Nothing to redo.', { remember: false }); return; }
    cancelViz();
    const before = history.equation;
    cancelStepEffects();
    clearTimeout(previewTimer);
    setPreview(null);
    const entry = history.redo();
    lastStep = { op: entry.op, before, after: entry.equation };
    showScale(entry.equation);
    world.react('valid');
    const text = `Redid: ${describeOperation(entry.op)} ${sentence(equationToWords(entry.equation))}`;
    setContext('Redone');
    setSubtitle(text, 'ok');
    draw();
    narrate(text);
    if (entry.equation.isolated()) scheduleFinish(900);
  }

  function reset() {
    cancelViz();
    clearTimeout(previewTimer);
    cancelStepEffects();
    replayAbort?.abort();
    history.reset();
    lastStep = null;
    if (solved) uncomplete();
    showScale(history.equation);
    const text = `Reset to the start. ${sentence(equationToWords(history.equation))}`;
    setContext('Reset');
    setSubtitle(text);
    setPreview(null);
    draw();
    narrate(text);
  }

  function repeat() {
    narrate(`${history.cursor ? `After ${history.cursor} step${history.cursor === 1 ? '' : 's'}: ` : ''}${sentence(equationToWords(history.equation))}`);
  }

  function explain() {
    if (!lastStep) { narrate('No change yet. Apply an operation, then ask why it works.'); return; }
    const text = `${describeOperation(lastStep.op)} ${conceptExplanation(lastStep.op, lastStep.before)}`;
    setContext('Why it works');
    narrate(text);
  }

  function hint() {
    if (solved) return;
    stats.hints++;
    const text = hintText(nextStep(history.equation), history.equation);
    setContext('Hint');
    setSubtitle(text, 'hint');
    sfx.soft();
    narrate(text);
  }

  function toggleSteps(force) {
    const open = force ?? drawer.hidden;
    drawer.hidden = !open;
    root.querySelector('[data-tool="steps"]').setAttribute('aria-expanded', String(open));
    if (open) drawer.querySelector('[aria-current="step"]')?.focus();
  }

  function onToolClick(e) {
    const t = e.target.closest('[data-tool]');
    if (!t) return;
    const name = t.dataset.tool;
    if (name === 'steps') toggleSteps();
    else if (name === 'steps-close') { toggleSteps(false); root.querySelector('[data-tool="steps"]').focus(); }
    else ({ undo, redo, reset, repeat, explain, hint, watch: watchAgain })[name]?.();
  }
  root.addEventListener('click', onToolClick);

  historyEl.addEventListener('click', (e) => {
    const item = e.target.closest('[data-index]');
    if (!item) return;
    const i = Number(item.dataset.index);
    const entry = history.entries[i];
    sfx.navigate(i, history.cursor + 1);
    narrate(i === 0
      ? `Step 1, the starting equation: ${sentence(equationToWords(entry.equation))}`
      : `Step ${i + 1}: ${describeOperation(entry.op)} ${sentence(equationToWords(entry.equation))}`);
  });

  /* ------------------------------- completion -------------------------- */

  function uncomplete() {
    solved = false;
    completeEl.hidden = true;
    root.classList.remove('is-complete');
    world.react('reset');
    world.setMode('gameplay', { duration: 1.6 });
    setHarmonicLayer(0);
  }

  function complete() {
    if (solved || !history.equation.isolated()) return;
    solved = true;
    const steps = history.cursor;
    const value = history.equation.isolated().value;
    const total = steps + stats.invalid;
    const accuracy = total ? Math.round((steps / total) * 100) : 100;
    const unlocked = challenge.generated || challenge.quick ? [] : recordSolved({
      id: challenge.id, level: challenge.level, steps, minSteps: stats.minSteps, invalid: stats.invalid, hints: stats.hints,
    });
    const next = challenge.generated || challenge.quick ? null : nextTrial(challenge);
    // Targeted practice: the result is what actually happened in this trial.
    let focusLine = '';
    if (challenge.focus && TAGS[challenge.focus]) {
      const clean = !stats.tags.has(challenge.focus);
      recordPractice(challenge.focus, clean);
      focusLine = clean
        ? `Practice result: no "${TAGS[challenge.focus].name.toLowerCase()}" in this trial.`
        : `Practice result: "${TAGS[challenge.focus].name.toLowerCase()}" happened again in this trial. That is useful to know; try once more.`;
    }
    if (!challenge.quick) recordTrialTags(challenge.id, stats.tags);
    const offerTag = challenge.quick || challenge.focus ? null : pendingOffer(getInsights());
    if (offerTag) markOffered(offerTag);
    const { chapter } = locate(challenge);
    const crossing = next && locate(next).chapter.n !== chapter.n;
    const perfect = steps <= stats.minSteps && stats.invalid === 0 && stats.hints === 0;
    drawPips();
    world.react('complete');
    world.setMode('complete', { duration: 4.5 });
    setHarmonicLayer(1);
    sfx.complete();
    toggleSteps(false);
    root.classList.add('is-complete');
    const nextHref = challenge.quick ? '/blackout?trial=L3-01' : next ? `/play/${next.id}` : '/detective';
    const nextLabel = challenge.quick ? 'Try it by ear' : next ? (crossing ? `Enter Chapter ${locate(next).chapter.numeral}` : 'Next trial') : 'Enter Chapter IV';
    completeEl.innerHTML = `
      <p class="finale__kicker">${perfect ? 'Perfect transformation' : 'Equilibrium restored'}</p>
      <h2 class="finale__title" id="complete-title" tabindex="-1"><span class="sr-only">Solved: </span>x = ${escapeHtml(value.toDisplay())}</h2>
      <div class="finale__from">${equationHtml(challenge.equation, { label: `Original equation: ${sentence(equationToWords(challenge.equation))}` })}</div>
      <dl class="finale__stats">
        <div><dt>Steps</dt><dd>${steps}<small>/${stats.minSteps}</small></dd></div>
        <div><dt>Accuracy</dt><dd>${accuracy}<small>%</small></dd></div>
        <div><dt>Unbalanced</dt><dd>${stats.invalid}</dd></div>
        <div><dt>Hints</dt><dd>${stats.hints}</dd></div>
      </dl>
      ${focusLine ? `<p class="finale__note">${escapeHtml(focusLine)}</p>` : ''}
      ${offerTag ? `<section class="finale__offer" aria-labelledby="offer-title">
        <h3 class="finale__offer-title" id="offer-title">${escapeHtml(TAGS[offerTag].name)}</h3>
        <p>${escapeHtml(TAGS[offerTag].offer)}</p>
        <p class="muted">${escapeHtml(TAGS[offerTag].concept)}</p>
        <div class="finale__offer-actions">
          <a class="hud-apply hud-apply--small" href="/play/${generateEquation(TAGS[offerTag].level, Math.floor(Math.random() * 99999)).id}?focus=${offerTag}">Practice this</a>
          <button class="tool-btn tool-btn--text" type="button" data-offer-dismiss>Not now</button>
        </div>
      </section>` : ''}
      <div class="finale__actions">
        ${challenge.generated
          ? '<button class="hud-apply" type="button" data-done="practice">Another practice trial</button>'
          : `<a class="hud-apply" href="${nextHref}" data-done="next">${nextLabel} <kbd>N</kbd></a>`}
        <button class="tool-btn tool-btn--text" type="button" data-done="replay">${icon('play')}<span>Replay solution</span></button>
        <button class="tool-btn tool-btn--text" type="button" data-done="again">${icon('reset')}<span>Try again</span></button>
        <a class="tool-btn tool-btn--text" href="/chapters">${icon('steps')}<span>Chapters</span></a>
      </div>`;
    completeEl.hidden = false;
    const text = `Equilibrium restored. X equals ${rationalToWords(value)}. ${steps} step${steps === 1 ? '' : 's'}, ${stats.invalid} unbalanced ${stats.invalid === 1 ? 'try' : 'tries'}, ${stats.hints} hint${stats.hints === 1 ? '' : 's'}.${perfect ? ' A perfect transformation.' : ''}${next || challenge.quick ? ' Press N to continue.' : ''}`;
    if (!challenge.quick) narrate(`${text}${focusLine ? ` ${focusLine}` : ''}${offerTag ? ` ${TAGS[offerTag].offer} The practice button is below.` : ''}`, { interrupt: false });
    emit('echostep:complete', { steps, invalid: stats.invalid, hints: stats.hints });
    celebrate(unlocked);
    focusElement(completeEl.querySelector('#complete-title'));
  }

  async function replay() {
    replayAbort?.abort();
    const ctrl = new AbortController();
    replayAbort = ctrl;
    world.setMode('gameplay', { duration: 1.4 });
    const entries = history.entries.slice(0, history.cursor + 1);
    for (let i = 0; i < entries.length; i++) {
      if (ctrl.signal.aborted) return;
      const e = entries[i];
      showScale(e.equation);
      renderEquation(eqEl, e.equation, { marks: i ? diffTerms(entries[i - 1].equation, e.equation).added : null });
      if (i) { world.react('valid'); sfx.dissolve('both'); }
      const text = i === 0 ? `Start: ${sentence(equationToWords(e.equation))}` : `${describeOperation(e.op)} ${sentence(equationToWords(e.equation))}`;
      await narrateAndWait(text, { signal: ctrl.signal });
    }
    if (!ctrl.signal.aborted) {
      sfx.solved();
      world.setMode('complete', { duration: 3 });
    }
  }

  completeEl.addEventListener('click', (e) => {
    if (e.target.closest('[data-offer-dismiss]')) {
      completeEl.querySelector('.finale__offer')?.remove();
      completeEl.querySelector('.finale__actions a, .finale__actions button')?.focus();
      return;
    }
    const b = e.target.closest('[data-done]');
    if (!b) return;
    const act = b.dataset.done;
    if (act === 'practice') { e.preventDefault(); practice(); }
    if (act === 'replay') replay();
    if (act === 'again') { reset(); valueInput.focus(); }
  });

  function practice() {
    const level = challenge.level;
    const c = generateEquation(level, Math.floor(Math.random() * 99999));
    if (challenge.focus) c.focus = challenge.focus;
    setUrl(`/play/${c.id}${c.focus ? `?focus=${c.focus}` : ''}`);
    load(c);
    valueInput.focus();
  }

  /** First visit: three simple actions, nothing more. */
  function firstTimeSpeech() {
    if (matchMedia('(pointer: coarse)').matches) {
      return 'Three actions: choose an operation, enter a number, tap Apply. Tap the speaker for instructions any time.';
    }
    return 'Three actions: choose an operation with A, S, M or D. Type a number. Press Enter. Press I at any time to hear more.';
  }

  /** How to play, spoken: keys for keyboard players, positions for touch. */
  function controlsSpeech() {
    if (matchMedia('(pointer: coarse)').matches) {
      return 'How to play: at the bottom of the screen, choose add, subtract, multiply or divide. Enter a number in the box below, then tap Apply. Undo, hint and repeat are in the bottom row. The pause button is at the top right.';
    }
    return 'How to play: press A, S, M or D to choose add, subtract, multiply or divide. Type a number, then press Enter. Press X to use an x term, and T to change which side. Press U to undo, H for a hint, R to repeat the equation, and I to hear these instructions again. Press question mark for every key.';
  }

  /* -------------------------------- keyboard --------------------------- */

  const selectOp = (type) => {
    const r = form.querySelector(`input[name="op"][value="${type}"]`);
    r.checked = true;
    r.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const handlers = {
    a: () => selectOp('add'),
    s: () => selectOp('subtract'),
    m: () => selectOp('multiply'),
    d: () => selectOp('divide'),
    x: () => {
      if (getOp() === 'multiply' || getOp() === 'divide') { narrate('Multiply and divide use numbers only.', { remember: false }); return; }
      $('button[data-term]').click();
    },
    t: () => {
      const order = ['both', 'left', 'right'];
      const nextSide = order[(order.indexOf(getSide()) + 1) % 3];
      const r = form.querySelector(`input[name="side"][value="${nextSide}"]`);
      r.checked = true;
      r.dispatchEvent(new Event('change', { bubbles: true }));
    },
    v: () => valueInput.focus(),
    u: undo,
    y: redo,
    r: repeat,
    c: explain,
    h: hint,
    w: watchAgain,
    l: () => {
      const order = ['full', 'changes', 'minimal'];
      const names = { full: 'Full explanation', changes: 'Changes only', minimal: 'Minimal feedback' };
      const next = order[(order.indexOf(getSettings().narrationMode ?? 'full') + 1) % 3];
      updateSettings({ narrationMode: next });
      setContext(names[next]);
      narrate(`${names[next]}.`, { remember: false });
    },
    ' ': () => { if (!skipViz()) return false; return undefined; },
    i: () => { setContext('How to play'); narrate(controlsSpeech()); },
    p: openPause,
    n: () => {
      if (!solved) return false;
      const a = completeEl.querySelector('[data-done="next"], [data-done="practice"]');
      a?.click();
      return undefined;
    },
    Escape: () => {
      if (!drawer.hidden) { toggleSteps(false); return undefined; }
      openPause();
      return undefined;
    },
    Enter: () => apply(),
    ...Object.fromEntries(['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '-', '/'].map((k) => [k, () => {
      if (solved) return;
      valueInput.focus();
      valueInput.value += k;
      valueInput.dispatchEvent(new Event('input'));
      sfx.key();
    }])),
  };
  const unbind = bindShortcuts(root, handlers);
  skipBtn.addEventListener('click', skipViz);
  // Any key press skips a running transformation; the key still does its normal job.
  const skipOnKey = (e) => { if (vizRunning && !e.ctrlKey && !e.metaKey && !e.altKey && e.key !== 'Tab' && e.key !== 'Shift') skipViz(); };
  window.addEventListener('keydown', skipOnKey, true);
  // Letters are never valid in the numeric field: route them to shortcuts.
  valueInput.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || !/^[a-z]$/i.test(e.key)) return;
    e.preventDefault();
    if (getSettings().shortcuts) handlers[e.key.toLowerCase()]?.(e);
  });

  // Skippable camera transition into the trial.
  const skipEl = $('[data-skip]');
  const skip = () => { world.skipTransition(); skipEl.hidden = true; };
  const skipWatch = setInterval(() => {
    const moving = world.isTransitioning?.();
    skipEl.hidden = !moving;
  }, 250);
  const onAnyKey = (e) => { if (world.isTransitioning?.() && e.key !== 'Tab') skip(); };
  window.addEventListener('keydown', onAnyKey, true);
  window.addEventListener('pointerdown', onAnyKey, true);

  const first = resolveChallenge(params.id);
  if (first.generated && query?.get('focus') && TAGS[query.get('focus')]) first.focus = query.get('focus');
  const guide = first.quick ? attachGuide(root) : null;
  load(first, { announce: true });
  if (!params.id) setUrl(`/play/${challenge.id}`);
  setTerm('const');
  guide?.start();

  return () => {
    guide?.dispose();
    clearTimeout(previewTimer);
    cancelStepEffects();
    root.removeEventListener('click', onToolClick);
    clearInterval(skipWatch);
    replayAbort?.abort();
    unbind();
    offHud?.();
    offCaption();
    offReady();
    unFrame?.();
    window.removeEventListener('keydown', onAnyKey, true);
    window.removeEventListener('keydown', skipOnKey, true);
    cancelViz();
    window.removeEventListener('pointerdown', onAnyKey, true);
    world.clearPuzzle();
    world.setIllumination(0);
    world.react('reset');
  };
}
