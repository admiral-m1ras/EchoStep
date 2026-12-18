import { ECHO_TRACKS, ECHO_QUIZ, quizOptions } from '../data/echo.js';
import { equationToWords, sentence, describeOperation, conceptExplanation, operationLabel } from '../engine/narration.js';
import { equationHtml, diffTerms, escapeHtml } from '../components/EquationDisplay.js';
import { icon } from '../components/icons.js';
import { celebrate } from '../components/Shell.js';
import { narrate, narrateAndWait } from '../audio/speechManager.js';
import { sfx } from '../audio/soundEffects.js';
import { bindShortcuts } from '../services/keyboard.js';
import { recordEchoAnswer } from '../state/progress.js';
import { createRng } from '../engine/generator.js';
import { setUrl } from '../router.js';

/**
 * Echo Mode: hear how an equation changes. Every sentence comes from the
 * operation metadata stored with each step.
 */
export function mount(root, { params }) {
  root.innerHTML = `
    <section class="echo page" aria-labelledby="echo-title">
      <header class="page-head">
        <h1 class="page-title" id="echo-title">Hear what changed</h1>
        <p class="page-lede">Move through a solution one step at a time. Listen to the whole equation, only the change, or the idea behind it.</p>
      </header>

      <div class="echo__tracks" role="group" aria-label="Equations">
        ${ECHO_TRACKS.map((t) => `<a class="chip" href="/echo/${t.id}" data-track="${t.id}">${equationHtml(t.steps[0].equation)}</a>`).join('')}
      </div>

      <div class="echo__grid">
        <section class="echo__deck panel" aria-labelledby="deck-title">
          <h2 class="sr-only" id="deck-title">Step explorer</h2>
          <ol class="timeline" data-timeline aria-label="Steps"></ol>
          <div class="echo__compare">
            <div class="echo__pane">
              <p class="echo__pane-label mono">Before</p>
              <div class="echo__eq echo__eq--prev" data-prev></div>
            </div>
            <div class="echo__op" data-op aria-hidden="true"></div>
            <div class="echo__pane echo__pane--now">
              <p class="echo__pane-label mono">Now</p>
              <div class="echo__eq" data-now></div>
            </div>
          </div>
          <p class="echo__desc" data-desc></p>
          <div class="listen" role="group" aria-label="Listen">
            <button class="listen__btn" type="button" data-listen="full"><span class="listen__k mono">1</span><span class="listen__t">Full equation</span><span class="listen__s">Read the whole step</span></button>
            <button class="listen__btn" type="button" data-listen="change"><span class="listen__k mono">2</span><span class="listen__t">Changes only</span><span class="listen__s">Just the difference</span></button>
            <button class="listen__btn" type="button" data-listen="concept"><span class="listen__k mono">3</span><span class="listen__t">Concept</span><span class="listen__s">Why the step works</span></button>
          </div>
          <div class="echo__nav">
            <button class="btn btn--ghost" type="button" data-move="-1">${icon('left')} Previous <kbd>←</kbd></button>
            <span class="mono echo__pos" data-pos aria-live="off"></span>
            <button class="btn btn--ghost" type="button" data-move="1">Next <kbd>→</kbd> ${icon('right')}</button>
          </div>
        </section>

        <section class="quiz panel" aria-labelledby="quiz-title">
          <p class="eyebrow">Ear training</p>
          <h2 class="section-title" id="quiz-title">Which operation happened?</h2>
          <p class="muted">Listen to two consecutive equations, then choose the operation that turns the first into the second.</p>
          <label class="switch"><input type="checkbox" data-quiz-show><span class="switch__track" aria-hidden="true"></span><span>Show the equations</span></label>
          <div class="quiz__pair" data-quiz-pair hidden></div>
          <div class="quiz__actions">
            <button class="btn btn--primary" type="button" data-quiz-play>${icon('play')} Play the pair</button>
            <span class="mono quiz__score" data-quiz-score></span>
          </div>
          <form data-quiz-form novalidate>
            <fieldset class="choices choices--ops" data-quiz-options></fieldset>
            <button class="btn btn--ghost" type="submit">${icon('check')} Check answer</button>
          </form>
          <p class="quiz__feedback" data-quiz-feedback></p>
          <button class="btn btn--quiet" type="button" data-quiz-next hidden>Next pair ${icon('next')}</button>
        </section>
      </div>
    </section>`;

  const $ = (s) => root.querySelector(s);
  let track;
  let index = 1;

  /* ------------------------------ explorer --------------------------- */

  function loadTrack(t) {
    track = t;
    index = Math.min(1, t.steps.length - 1);
    root.querySelectorAll('[data-track]').forEach((a) => {
      if (a.dataset.track === t.id) a.setAttribute('aria-current', 'true');
      else a.removeAttribute('aria-current');
    });
    drawTimeline();
    drawStep();
  }

  function drawTimeline() {
    $('[data-timeline]').innerHTML = track.steps.map((s, i) => `
      <li><button type="button" class="timeline__dot" data-goto="${i}" ${i === index ? 'aria-current="step"' : ''}>
        <span class="mono">${String(i + 1).padStart(2, '0')}</span>
        <span class="timeline__label">${i === 0 ? 'Start' : escapeHtml(operationLabel(s.op, { short: true }))}</span>
        <span class="sr-only">: ${escapeHtml(sentence(equationToWords(s.equation)))}</span>
      </button></li>`).join('');
  }

  function drawStep() {
    const step = track.steps[index];
    const prev = index > 0 ? track.steps[index - 1] : null;
    const { added, removed } = diffTerms(prev?.equation, step.equation);
    $('[data-prev]').innerHTML = prev
      ? equationHtml(prev.equation, { marks: removed, markClass: 'removed', label: `Before: ${sentence(equationToWords(prev.equation))}` })
      : '<p class="muted">This is the starting equation.</p>';
    $('[data-now]').innerHTML = equationHtml(step.equation, { marks: added, label: `Now: ${sentence(equationToWords(step.equation))}` });
    $('[data-op]').innerHTML = step.op ? `<span class="mono">${escapeHtml(operationLabel(step.op, { short: true }))}</span>${icon('next', { size: 18 })}` : '';
    $('[data-desc]').textContent = step.op ? `${describeOperation(step.op)} ${conceptExplanation(step.op, prev.equation)}` : 'Start of the solution. Step forward to hear the first change.';
    $('[data-pos]').textContent = `Step ${index + 1} of ${track.steps.length}`;
    root.querySelectorAll('[data-goto]').forEach((b) => {
      if (Number(b.dataset.goto) === index) b.setAttribute('aria-current', 'step');
      else b.removeAttribute('aria-current');
    });
    root.querySelector('[data-move="-1"]').disabled = index === 0;
    root.querySelector('[data-move="1"]').disabled = index === track.steps.length - 1;
  }

  function listen(mode) {
    const step = track.steps[index];
    const prev = index > 0 ? track.steps[index - 1] : null;
    if (mode === 'full') narrate(`Step ${index + 1}. ${sentence(equationToWords(step.equation))}`);
    if (mode === 'change') narrate(step.op ? describeOperation(step.op) : 'No change yet. This is the starting equation.');
    if (mode === 'concept') narrate(step.op ? conceptExplanation(step.op, prev.equation) : 'Step forward to hear the idea behind the first change.');
  }

  function move(delta) {
    const next = Math.max(0, Math.min(track.steps.length - 1, index + delta));
    if (next === index) {
      narrate(delta > 0 ? 'This is the last step. X is isolated.' : 'This is the first step.', { remember: false });
      return;
    }
    index = next;
    sfx.navigate(index, track.steps.length);
    drawStep();
    const step = track.steps[index];
    narrate(step.op ? `${describeOperation(step.op)} ${sentence(equationToWords(step.equation))}` : `Start. ${sentence(equationToWords(step.equation))}`);
  }

  root.querySelector('.listen').addEventListener('click', (e) => {
    const b = e.target.closest('[data-listen]');
    if (b) listen(b.dataset.listen);
  });
  root.querySelectorAll('[data-move]').forEach((b) => b.addEventListener('click', () => move(Number(b.dataset.move))));
  $('[data-timeline]').addEventListener('click', (e) => {
    const b = e.target.closest('[data-goto]');
    if (!b) return;
    move(Number(b.dataset.goto) - index);
  });
  root.querySelector('.echo__tracks').addEventListener('click', (e) => {
    const a = e.target.closest('[data-track]');
    if (!a) return;
    e.preventDefault();
    const t = ECHO_TRACKS.find((x) => x.id === a.dataset.track);
    setUrl(`/echo/${t.id}`);
    loadTrack(t);
    narrate(`${sentence(equationToWords(t.steps[0].equation))} ${t.steps.length - 1} steps. Use the arrow keys to move through them.`);
  });

  /* -------------------------------- quiz ------------------------------ */

  const rng = createRng(Date.now() % 100000);
  let quiz = null;
  let score = { right: 0, total: 0 };

  function newQuestion() {
    const q = ECHO_QUIZ[Math.floor(rng() * ECHO_QUIZ.length)];
    quiz = { q, options: quizOptions(q.op, Math.floor(rng() * 1e6)), answered: false };
    $('[data-quiz-options]').innerHTML = `<legend class="field-label">Your answer</legend>${quiz.options.map((o, k) => `
      <label class="choice choice--op"><input type="radio" name="quiz" value="${k}"><span class="choice__face">${escapeHtml(o.label)}</span></label>`).join('')}`;
    $('[data-quiz-feedback]').textContent = '';
    $('[data-quiz-next]').hidden = true;
    drawPair();
  }

  function drawPair() {
    const pair = $('[data-quiz-pair]');
    pair.hidden = !$('[data-quiz-show]').checked;
    pair.innerHTML = `<div>${equationHtml(quiz.q.from, { label: `First: ${sentence(equationToWords(quiz.q.from))}` })}</div><span aria-hidden="true">${icon('next')}</span><div>${equationHtml(quiz.q.to, { label: `Then: ${sentence(equationToWords(quiz.q.to))}` })}</div>`;
  }

  async function playPair() {
    sfx.navigate(0, 2);
    await narrateAndWait(`First: ${sentence(equationToWords(quiz.q.from))}`);
    sfx.navigate(1, 2);
    narrate(`Then: ${sentence(equationToWords(quiz.q.to))} Which operation happened?`, { interrupt: false });
  }

  $('[data-quiz-play]').addEventListener('click', playPair);
  $('[data-quiz-show]').addEventListener('change', drawPair);
  $('[data-quiz-next]').addEventListener('click', () => { newQuestion(); playPair(); });
  $('[data-quiz-form]').addEventListener('submit', (e) => {
    e.preventDefault();
    if (quiz.answered) return;
    const picked = root.querySelector('input[name="quiz"]:checked');
    const fbEl = $('[data-quiz-feedback]');
    if (!picked) { fbEl.textContent = 'Choose an operation first.'; return; }
    const option = quiz.options[Number(picked.value)];
    quiz.answered = true;
    score.total++;
    if (option.correct) score.right++;
    const unlocked = recordEchoAnswer(option.correct);
    $('[data-quiz-score]').textContent = `${score.right} / ${score.total} this session`;
    const text = option.correct
      ? `Correct. ${describeOperation(quiz.q.op)}`
      : `Not quite. ${describeOperation(quiz.q.op)} You chose: ${option.label.toLowerCase()}.`;
    fbEl.textContent = text;
    fbEl.dataset.tone = option.correct ? 'ok' : 'error';
    if (option.correct) sfx.success(); else sfx.invalid('both');
    narrate(text);
    celebrate(unlocked);
    $('[data-quiz-next]').hidden = false;
    $('[data-quiz-next]').focus();
  });

  /* ------------------------------ keyboard --------------------------- */

  const unbind = bindShortcuts(root.querySelector('.echo__deck'), {
    ArrowLeft: () => move(-1),
    ArrowRight: () => move(1),
    1: () => listen('full'),
    2: () => listen('change'),
    3: () => listen('concept'),
  });

  loadTrack(ECHO_TRACKS.find((t) => t.id === params.id) ?? ECHO_TRACKS[0]);
  newQuestion();

  return () => unbind();
}
