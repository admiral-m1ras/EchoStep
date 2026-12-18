import { DETECTIVE_CASES, MISTAKE_CATEGORIES, caseById } from '../data/detective.js';
import { equationToWords, sentence, sideWordsFromItems, operationLabel, operationInstructionWords } from '../engine/narration.js';
import { equationHtml, escapeHtml } from '../components/EquationDisplay.js';
import { icon } from '../components/icons.js';
import { celebrate } from '../components/Shell.js';
import { narrate } from '../audio/speechManager.js';
import { sfx } from '../audio/soundEffects.js';
import { bindShortcuts } from '../services/keyboard.js';
import { focusElement } from '../services/accessibility.js';
import { getProgress, recordDetective } from '../state/progress.js';
import { createRng } from '../engine/generator.js';
import { setUrl } from '../router.js';

/**
 * Neutral description of how one equation became the next — what changed on
 * each side, with no judgement, so listening never gives the answer away.
 */
function differenceWords(from, to) {
  const part = (side, name) => {
    const a = sideWordsFromItems(from[side]);
    const b = sideWordsFromItems(to[side]);
    return a === b ? `The ${name} side stayed ${a}.` : `The ${name} side changed from ${a} to ${b}.`;
  };
  return `${part('left', 'left')} ${part('right', 'right')}`;
}

export function mount(root, { params }) {
  root.innerHTML = `
    <section class="detective page" aria-labelledby="det-title">
      <header class="page-head">
        <h1 class="page-title" id="det-title">Find the broken step</h1>
        <p class="page-lede">Each worked solution below contains exactly one step that changes the answer. Find the first transition that breaks equality, then repair it.</p>
      </header>

      <nav class="casebar" aria-label="Cases">
        <ol class="casebar__list" data-cases></ol>
      </nav>

      <div class="det__grid">
        <article class="casefile panel" data-casefile aria-labelledby="case-heading"></article>
        <aside class="det__side panel" aria-label="Case notes">
          <h2 class="field-label">Case notes</h2>
          <div class="det__notes" data-notes>
            <p class="muted">Listen to each step, compare neighbours, and look for the first step whose equation no longer has the same solution.</p>
          </div>
          <div class="det__tools">
            <button class="btn btn--quiet" type="button" data-hint>${icon('hint')} Hint <kbd>H</kbd></button>
            <button class="btn btn--quiet" type="button" data-readall>${icon('play')} Read all steps</button>
          </div>
        </aside>
      </div>
    </section>`;

  const casesEl = root.querySelector('[data-cases]');
  const fileEl = root.querySelector('[data-casefile]');
  const notesEl = root.querySelector('[data-notes]');

  let current;
  let stage; // 'accuse' | 'fix' | 'closed'
  let firstTry;
  let hints;
  let wrongPicks;

  function drawCases() {
    const done = getProgress().detective;
    casesEl.innerHTML = DETECTIVE_CASES.map((c) => `
      <li><a class="casebar__item" href="/detective/${c.id}" ${c.id === current?.id ? 'aria-current="page"' : ''}>
        <span class="mono">${c.id.slice(1)}</span>
        <span class="casebar__lvl" aria-hidden="true">L${c.level}</span>
        ${done[c.id] ? `<span class="casebar__done">${icon('check', { size: 14 })}<span class="sr-only">, closed</span></span>` : ''}
        <span class="sr-only">Case ${Number(c.id.slice(1))}, level ${c.level}</span>
      </a></li>`).join('');
  }

  function load(c, { announce = true } = {}) {
    current = c;
    stage = 'accuse';
    firstTry = true;
    hints = 0;
    wrongPicks = new Set();
    drawCases();
    const steps = c.equations;
    fileEl.innerHTML = `
      <header class="casefile__head">
        <p class="eyebrow">Case ${c.id.slice(1)} · Level ${c.level}</p>
        <h2 class="casefile__title" id="case-heading" tabindex="-1">Which step breaks the equation?</h2>
      </header>
      <form class="evidence" data-accuse novalidate>
        <fieldset>
          <legend class="sr-only">Choose the first incorrect transition</legend>
          <ol class="evidence__list">
            ${steps.map((eq, i) => `
              <li class="evidence__step">
                <span class="evidence__n mono">Step ${i + 1}</span>
                <span class="evidence__eq">${equationHtml(eq, { label: `Step ${i + 1}: ${sentence(equationToWords(eq))}` })}</span>
                <button type="button" class="icon-btn icon-btn--sm" data-hear-step="${i}">${icon('play', { size: 16 })}<span class="sr-only">Hear step ${i + 1}</span></button>
              </li>
              ${i < steps.length - 1 ? `
              <li class="evidence__trans" data-trans="${i}">
                <label class="evidence__pick">
                  <input type="radio" name="transition" value="${i}">
                  <span class="evidence__pick-face">
                    <span class="evidence__arrow mono">Step ${i + 1} → ${i + 2}</span>
                    <span class="evidence__claim">Claimed: ${escapeHtml(operationLabel(c.ops[i]))}</span>
                    <span class="evidence__verdict" data-verdict="${i}"></span>
                  </span>
                </label>
                <button type="button" class="icon-btn icon-btn--sm" data-hear-diff="${i}">${icon('wave', { size: 16 })}<span class="sr-only">Hear only the difference between step ${i + 1} and step ${i + 2}</span></button>
              </li>` : ''}`).join('')}
          </ol>
        </fieldset>
        <div class="evidence__actions">
          <button class="btn btn--primary" type="submit">${icon('search')} Accuse this step</button>
          <p class="field-error" data-accuse-error></p>
        </div>
      </form>
      <section class="repair" data-repair hidden></section>`;

    notesEl.innerHTML = '<p class="muted">Listen to each step, compare neighbours, and look for the first step whose equation no longer has the same solution.</p>';
    fileEl.querySelector('[data-accuse]').addEventListener('submit', onAccuse);
    if (announce) {
      narrate(`Case ${Number(c.id.slice(1))}. ${steps.length} steps. ${steps.map((eq, i) => `Step ${i + 1}: ${sentence(equationToWords(eq))}`).join(' ')} Which transition is the first one that breaks the equation?`);
    }
  }

  function onAccuse(e) {
    e.preventDefault();
    if (stage !== 'accuse') return;
    const picked = fileEl.querySelector('input[name="transition"]:checked');
    const err = fileEl.querySelector('[data-accuse-error]');
    if (!picked) {
      err.textContent = 'Choose a transition first.';
      narrate('Choose a transition first.', { remember: false });
      return;
    }
    err.textContent = '';
    const i = Number(picked.value);
    const c = current;
    if (i === c.wrong) {
      stage = 'fix';
      sfx.success();
      const verdict = fileEl.querySelector(`[data-verdict="${i}"]`);
      verdict.innerHTML = `${icon('close', { size: 14 })} Broken step`;
      fileEl.querySelector(`[data-trans="${i}"]`).classList.add('is-broken');
      fileEl.querySelectorAll('input[name="transition"]').forEach((r) => { r.disabled = true; });
      fileEl.querySelector('.evidence__actions').hidden = true;
      notesEl.innerHTML = `
        <p class="det__category"><span class="mono">Mistake type</span> ${escapeHtml(MISTAKE_CATEGORIES[c.category])}</p>
        <p>${escapeHtml(c.explanation)}</p>`;
      showRepair();
      narrate(`Correct. The first broken step is step ${i + 1} to step ${i + 2}. ${c.explanation} Now repair it: choose what step ${i + 2} should be.`);
    } else {
      firstTry = false;
      wrongPicks.add(i);
      sfx.invalid('both');
      const verdict = fileEl.querySelector(`[data-verdict="${i}"]`);
      verdict.innerHTML = `${icon('check', { size: 14 })} Checked: valid`;
      fileEl.querySelector(`[data-trans="${i}"]`).classList.add('is-cleared');
      picked.checked = false;
      picked.disabled = true;
      const reason = i > c.wrong
        ? `Step ${i + 1} to step ${i + 2} follows correctly from step ${i + 1}, so it is not the first broken step. Look earlier.`
        : `Step ${i + 1} to step ${i + 2} is valid: to ${operationInstructionWords(c.ops[i])} keeps the same solution. Keep looking.`;
      notesEl.innerHTML = `<p>${escapeHtml(reason)}</p>`;
      narrate(`Not this one. ${reason}`);
    }
  }

  function showRepair() {
    const c = current;
    const repair = fileEl.querySelector('[data-repair]');
    const rng = createRng(c.index + 11);
    const options = [
      { eq: c.choices.correct, ok: true },
      { eq: c.choices.shown, ok: false },
      { eq: c.choices.distractor, ok: false },
    ].map((o) => ({ ...o, k: rng() })).sort((a, b) => a.k - b.k);
    repair._options = options;
    repair.hidden = false;
    repair.innerHTML = `
      <h3 class="repair__title" tabindex="-1">Repair step ${c.wrong + 2}</h3>
      <p class="muted">Starting from step ${c.wrong + 1}, ${escapeHtml(operationInstructionWords(c.ops[c.wrong]))}. What should the result be?</p>
      <form data-fix novalidate>
        <fieldset class="choices">
          <legend class="sr-only">Choose the corrected step ${c.wrong + 2}</legend>
          ${options.map((o, k) => `
            <label class="choice">
              <input type="radio" name="fix" value="${k}">
              <span class="choice__face">${equationHtml(o.eq)}</span>
            </label>`).join('')}
        </fieldset>
        <button class="btn btn--primary" type="submit">${icon('check')} Check repair</button>
        <p class="field-error" data-fix-error></p>
      </form>`;
    repair.querySelector('[data-fix]').addEventListener('submit', onFix);
    focusElement(repair.querySelector('.repair__title'));
  }

  function onFix(e) {
    e.preventDefault();
    const repair = fileEl.querySelector('[data-repair]');
    const picked = repair.querySelector('input[name="fix"]:checked');
    const err = repair.querySelector('[data-fix-error]');
    if (!picked) {
      err.textContent = 'Choose an equation first.';
      return;
    }
    const opt = repair._options[Number(picked.value)];
    if (!opt.ok) {
      firstTry = false;
      sfx.invalid('both');
      const msg = `Not quite. Apply the step to both sides of step ${current.wrong + 1} carefully, then compare.`;
      err.textContent = msg;
      narrate(msg);
      return;
    }
    stage = 'closed';
    err.textContent = '';
    const unlocked = recordDetective({ id: current.id, firstTry, hints });
    const idx = DETECTIVE_CASES.indexOf(current);
    const next = DETECTIVE_CASES[idx + 1];
    repair.innerHTML = `
      <div class="closed">
        <p class="eyebrow">Case closed</p>
        <h3 class="closed__title" tabindex="-1">${escapeHtml(current.title)}</h3>
        <div class="closed__eq"><span>The corrected step is</span> ${equationHtml(current.choices.correct)}</div>
        <p class="muted">${firstTry ? 'Solved on the first try.' : 'Solved after checking other steps — that is how detectives work.'} ${hints ? `Hints used: ${hints}.` : 'No hints used.'}</p>
        ${next ? `<a class="btn btn--primary" href="/detective/${next.id}">Next case ${icon('next')}</a>` : '<a class="btn btn--primary" href="/progress">See your progress</a>'}
      </div>`;
    drawCases();
    sfx.complete();
    narrate(`Case closed. The correct step is: ${equationToWords(current.choices.correct)}.${next ? ' The next case is ready.' : ''}`);
    celebrate(unlocked);
    focusElement(repair.querySelector('.closed__title'));
  }

  function hint() {
    if (stage !== 'accuse') {
      narrate(stage === 'fix' ? `Apply the claimed operation, ${operationInstructionWords(current.ops[current.wrong])}, to every term of step ${current.wrong + 1}.` : 'This case is closed.');
      return;
    }
    hints++;
    sfx.soft();
    notesEl.insertAdjacentHTML('beforeend', `<p class="det__hint">${icon('hint', { size: 16 })} ${escapeHtml(current.hint)}</p>`);
    narrate(`Hint. ${current.hint}`);
  }

  function readAll() {
    narrate(current.equations.map((eq, i) => `Step ${i + 1}: ${sentence(equationToWords(eq))}`).join(' '));
  }

  fileEl.addEventListener('click', (e) => {
    const step = e.target.closest('[data-hear-step]');
    if (step) {
      const i = Number(step.dataset.hearStep);
      sfx.navigate(i, current.equations.length);
      narrate(`Step ${i + 1}: ${sentence(equationToWords(current.equations[i]))}`);
    }
    const diff = e.target.closest('[data-hear-diff]');
    if (diff) {
      const i = Number(diff.dataset.hearDiff);
      sfx.navigate(i, current.equations.length);
      narrate(`From step ${i + 1} to step ${i + 2}. ${differenceWords(current.equations[i], current.equations[i + 1])}`);
    }
  });

  root.querySelector('[data-hint]').addEventListener('click', hint);
  root.querySelector('[data-readall]').addEventListener('click', readAll);

  const unbind = bindShortcuts(root, { h: hint });

  const start = (params.id && caseById(params.id)) || DETECTIVE_CASES.find((c) => !getProgress().detective[c.id]) || DETECTIVE_CASES[0];
  if (!params.id) setUrl(`/detective/${start.id}`);
  load(start, { announce: false });

  return () => unbind();
}
