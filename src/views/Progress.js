import { getProgress, summary, ACHIEVEMENTS, CONCEPTS, resetProgress, onProgressChange, getInsights } from '../state/progress.js';
import { TAGS, trend } from '../engine/misconceptions.js';
import { CHALLENGES, LEVEL_NAMES } from '../data/challenges.js';
import { DETECTIVE_CASES } from '../data/detective.js';
import { icon } from '../components/icons.js';
import { openDialog } from '../components/Shell.js';
import { narrate } from '../audio/speechManager.js';
import { escapeHtml } from '../components/EquationDisplay.js';
import { persistent } from '../services/storage.js';

const dateFmt = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' });

/**
 * Learning insights: only what the player's own attempts show. Counts are
 * real tallies; a trend appears only when there are enough completed trials,
 * and is never presented as proof of learning.
 */
function insightsHtml() {
  const ins = getInsights();
  const seen = Object.entries(ins.counts).filter(([tag, n]) => n > 0 && TAGS[tag]);
  if (!seen.length) {
    return `<section class="panel insights" aria-labelledby="ins-title"><h2 class="section-title" id="ins-title">Learning insights</h2>
      <p class="muted">Nothing to report yet. If the same kind of mistake shows up several times, it will be listed here with a short practice offer. These notes come only from your own attempts, and a handful of attempts is not a measure of what you know.</p></section>`;
  }
  const rows = seen.sort((a, b) => b[1] - a[1]).map(([tag, n]) => {
    const t = trend(ins, tag);
    const practice = ins.practice[tag];
    const trendText = t.enough
      ? `In your first ${t.window} recorded trials it appeared in ${t.early}; in your latest ${t.window}, in ${t.late}.`
      : `Not enough completed trials yet to compare (${t.trials} of ${t.need}).`;
    return `<li class="insight">
      <p class="insight__name">${escapeHtml(TAGS[tag].name)}</p>
      <p class="insight__meta mono">Seen ${n} time${n === 1 ? '' : 's'}${practice ? ` · practice trials: ${practice.done}, without it: ${practice.clean}` : ''}</p>
      <p class="muted">${escapeHtml(TAGS[tag].concept)}</p>
      <p class="muted">${escapeHtml(trendText)}</p>
    </li>`;
  }).join('');
  return `<section class="panel insights" aria-labelledby="ins-title"><h2 class="section-title" id="ins-title">Learning insights</h2>
    <p class="muted">Based only on steps you actually took. A single step is weak evidence, so practice is offered only after repeated mistakes. Small samples show a pattern, not proven learning.</p>
    <ul class="insights__list">${rows}</ul></section>`;
}

export function mount(root) {
  function draw() {
    const p = getProgress();
    const s = summary();
    const nothingYet = s.solved === 0 && s.detective === 0 && s.blackout === 0 && s.echoAnswered === 0;
    const levelTotals = [1, 2, 3, 4, 5].map((l) => CHALLENGES.filter((c) => c.level === l).length);
    const levelSolved = [1, 2, 3, 4, 5].map((l) => CHALLENGES.filter((c) => c.level === l && p.solved[c.id]).length);

    root.innerHTML = `
      <section class="progress page" aria-labelledby="prog-title">
        <header class="page-head">
          <h1 class="page-title" id="prog-title">Records</h1>
          <p class="page-lede">Everything here comes from what you have done on this device. Nothing is sent anywhere${persistent ? '' : ' — and storage is unavailable in this browser session, so it will reset when you close the tab'}.</p>
        </header>

        ${nothingYet ? `<div class="empty panel">
          <p class="empty__title">No activity yet.</p>
          <p class="muted">Solve your first equation and this page starts filling in.</p>
          <a class="btn btn--primary" href="/play/L1-01">Begin Chapter I ${icon('next')}</a>
        </div>` : ''}

        <dl class="readouts">
          <div class="readout"><dt>Equations solved</dt><dd>${s.solved}<small> / ${CHALLENGES.length}</small></dd></div>
          <div class="readout"><dt>Detective cases closed</dt><dd>${s.detective}<small> / ${DETECTIVE_CASES.length}</small></dd></div>
          <div class="readout"><dt>Solved in Blackout Mode</dt><dd>${s.blackout}</dd></div>
          <div class="readout"><dt>Step accuracy</dt><dd>${s.accuracy == null ? '—' : `${s.accuracy}<small>%</small>`}</dd><p class="readout__note">${s.totalAttempts ? `${s.totalAttempts} steps attempted` : 'No steps attempted yet'}</p></div>
          <div class="readout"><dt>Highest level reached</dt><dd>${s.solved ? s.currentLevel : '—'}</dd></div>
          <div class="readout"><dt>Perfect transformations</dt><dd>${s.perfect}</dd><p class="readout__note">Fewest steps, no hints, no unbalanced tries</p></div>
          <div class="readout"><dt>Echo ear training</dt><dd>${s.echoAnswered ? `${s.echoCorrect}<small> / ${s.echoAnswered}</small>` : '—'}</dd></div>
          <div class="readout"><dt>Fewest Blackout steps</dt><dd>${s.blackoutBest ?? '—'}</dd></div>
        </dl>

        <div class="progress__grid">
          <section class="panel" aria-labelledby="levels-title">
            <h2 class="section-title" id="levels-title">Levels</h2>
            <ol class="levels">
              ${[1, 2, 3, 4, 5].map((l, i) => `
                <li class="level">
                  <span class="level__n mono">L${l}</span>
                  <span class="level__name">${LEVEL_NAMES[l]}</span>
                  <span class="meter" aria-hidden="true"><span style="width:${(levelSolved[i] / levelTotals[i]) * 100}%"></span></span>
                  <span class="level__count mono">${levelSolved[i]} of ${levelTotals[i]}<span class="sr-only"> solved</span></span>
                </li>`).join('')}
            </ol>
          </section>

          <section class="panel" aria-labelledby="ach-title">
            <h2 class="section-title" id="ach-title">Achievements</h2>
            <ul class="achievements">
              ${ACHIEVEMENTS.map((a) => {
                const at = p.achievements[a.id];
                return `<li class="achievement ${at ? 'is-unlocked' : ''}">
                  <span class="achievement__icon" aria-hidden="true">${icon(at ? 'award' : 'lock', { size: 22 })}</span>
                  <span class="achievement__body">
                    <span class="achievement__name">${a.name}</span>
                    <span class="achievement__desc">${a.description}</span>
                  </span>
                  <span class="achievement__state mono">${at ? `Unlocked ${dateFmt.format(at)}` : 'Locked'}</span>
                </li>`;
              }).join('')}
            </ul>
          </section>

          <section class="panel" aria-labelledby="concepts-title">
            <h2 class="section-title" id="concepts-title">Concepts you have used</h2>
            ${p.concepts.length ? `<ul class="concepts">${p.concepts.map((c) => `<li>${icon('check', { size: 16 })}${escapeHtml(CONCEPTS[c] ?? c)}</li>`).join('')}</ul>`
              : '<p class="muted">Concepts appear here as you use them: undoing addition, dividing by a coefficient, collecting x terms and more.</p>'}
          </section>
        </div>

        ${insightsHtml()}

        <section class="danger panel" aria-labelledby="reset-title">
          <h2 class="section-title" id="reset-title">Start over</h2>
          <p class="muted">Erase all progress, achievements and statistics on this device. Settings are kept.</p>
          <button class="btn btn--danger" type="button" data-reset>Reset progress…</button>
        </section>
      </section>`;

    root.querySelector('[data-reset]').addEventListener('click', () => {
      openDialog({
        title: 'Reset all progress?',
        body: '<p>This permanently erases your solved equations, closed cases, achievements and statistics on this device. It cannot be undone.</p>',
        actions: [
          { label: 'Cancel', className: 'btn--ghost' },
          {
            label: 'Erase progress',
            className: 'btn--danger',
            onClick: () => {
              resetProgress();
              narrate('Progress erased.');
            },
          },
        ],
      });
    });
  }

  draw();
  const off = onProgressChange(() => {
    draw();
    root.querySelector('#prog-title')?.focus();
  });
  return () => off();
}
