import { CHAPTERS, trialsForChapter } from '../data/chapters.js';
import { DETECTIVE_CASES } from '../data/detective.js';
import { getProgress } from '../state/progress.js';
import { world } from '../world/index.js';
import { setChapterMood } from '../audio/soundscape.js';
import { sfx } from '../audio/soundEffects.js';
import { escapeHtml } from '../components/EquationDisplay.js';

/**
 * Chapter select. Moving focus between chapters relights the chamber with
 * that chapter's atmosphere, so the choice is felt before it is made.
 */
export function mount(root) {
  const p = getProgress();
  const status = (ch) => {
    if (ch.kind === 'balance') {
      const trials = trialsForChapter(ch);
      const done = trials.filter((t) => p.solved[t.id]).length;
      const next = trials.find((t) => !p.solved[t.id]) ?? trials[0];
      return { done, total: trials.length, href: `/play/${next.id}`, trials };
    }
    if (ch.kind === 'detective') {
      const done = DETECTIVE_CASES.filter((c) => p.detective[c.id]).length;
      return { done, total: DETECTIVE_CASES.length, href: ch.href };
    }
    return { done: p.blackout.completed, total: null, href: ch.href };
  };

  root.innerHTML = `
    <section class="chapters" aria-labelledby="chapters-title">
      <h1 class="page-title" id="chapters-title">Chapters</h1>
      <ol class="chapters__list">
        ${CHAPTERS.map((ch) => {
          const s = status(ch);
          return `<li class="chapter" data-chapter="${ch.n}">
            <a class="chapter__link" href="${s.href}">
              <span class="chapter__numeral" aria-hidden="true">${ch.numeral}</span>
              <span class="chapter__name"><span class="sr-only">Chapter ${ch.n}: </span>${ch.name}</span>
              <span class="chapter__topic">${ch.topic}</span>
              <span class="chapter__blurb">${ch.blurb}</span>
              <span class="chapter__meter" aria-hidden="true"><span style="width:${s.total ? (s.done / s.total) * 100 : Math.min(100, s.done * 34)}%"></span></span>
              <span class="chapter__count">${s.total ? `${s.done} of ${s.total} complete` : `${s.done} solved by ear`}</span>
            </a>
            ${s.trials ? `<details class="chapter__trials"><summary>Trials</summary><ol>
              ${s.trials.map((t, i) => `<li><a href="/play/${t.id}" class="trial ${p.solved[t.id] ? 'is-done' : ''}">${String(i + 1).padStart(2, '0')}<span class="sr-only">: ${escapeHtml(t.text)}${p.solved[t.id] ? ', complete' : ''}</span></a></li>`).join('')}
            </ol></details>` : ''}
          </li>`;
        }).join('')}
      </ol>
      <div class="archives">
        <a class="archive" href="/echo"><span class="archive__kicker">Archive</span><span class="archive__name">Echoes</span><span class="archive__text">Hear how solutions change, step by step.</span></a>
        <a class="archive" href="/progress"><span class="archive__kicker">Archive</span><span class="archive__name">Records</span><span class="archive__text">Your progress, concepts and achievements.</span></a>
      </div>
    </section>`;

  const preview = (n) => {
    world.setChapter(n);
    setChapterMood(n);
  };
  root.querySelectorAll('.chapter').forEach((li) => {
    const n = Number(li.dataset.chapter);
    li.addEventListener('mouseenter', () => { preview(n); sfx.menuMove(); });
    li.addEventListener('focusin', () => { preview(n); sfx.menuMove(); });
  });
  const firstOpen = CHAPTERS.find((ch) => { const s = status(ch); return s.total && s.done < s.total; }) ?? CHAPTERS[0];
  preview(firstOpen.n);
  return () => {};
}
