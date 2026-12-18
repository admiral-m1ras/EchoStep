import katex from 'katex';
import { equationToWords, sentence } from '../engine/narration.js';

/**
 * Renders an equation term by term with KaTeX so individual terms can be
 * highlighted. Assistive technology gets a plain spoken sentence instead of
 * KaTeX markup (the visual layer is aria-hidden), which avoids garbled
 * readings of math markup.
 */
function tex(latex) {
  return katex.renderToString(latex, { throwOnError: false, output: 'html', strict: 'ignore' });
}

export function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/**
 * Which terms changed between two equations?
 * Returns { added: Set('left:0', …) in `next`, removed: Set(…) in `prev` }.
 * Terms are matched by kind (x term, constant, group) on the same side.
 */
export function diffTerms(prev, next) {
  const added = new Set();
  const removed = new Set();
  if (!prev || !next) return { added, removed };
  for (const side of ['left', 'right']) {
    const p = prev[side];
    const n = next[side];
    const value = (it) => (it.kind === 'x' ? it.coef : it.kind === 'const' ? it.value : null);
    n.forEach((item, i) => {
      const match = p.find((q) => q.kind === item.kind);
      if (!match || item.kind === 'group' || !value(match).equals(value(item))) added.add(`${side}:${i}`);
    });
    p.forEach((item, i) => {
      const match = n.find((q) => q.kind === item.kind);
      if (!match || item.kind === 'group' || !value(match).equals(value(item))) removed.add(`${side}:${i}`);
    });
  }
  return { added, removed };
}

function sideHtml(equation, side, marks, markClass) {
  return equation.tokens(side).map((t) => {
    const key = `${side}:${t.index}`;
    const cls = marks?.has(key) ? ` term--${markClass}` : '';
    const opHtml = t.op ? `<span class="term__op">${tex(t.op === '-' ? '-' : '+')}</span>` : '';
    return `${opHtml}<span class="term${cls}" data-term="${key}">${tex(t.latex)}</span>`;
  }).join('');
}

/**
 * equation: Equation; options.marks: Set of term keys; options.markClass:
 * 'changed' | 'removed'; options.label: override for the spoken text.
 */
export function equationHtml(equation, { marks = null, markClass = 'changed', label = null, className = '' } = {}) {
  const spoken = label ?? sentence(equationToWords(equation));
  return `<div class="eq ${className}">
    <span class="sr-only">${escapeHtml(spoken)}</span>
    <span class="eq__visual" aria-hidden="true">
      <span class="eq__side eq__side--left">${sideHtml(equation, 'left', marks, markClass)}</span>
      <span class="eq__equals">${tex('=')}</span>
      <span class="eq__side eq__side--right">${sideHtml(equation, 'right', marks, markClass)}</span>
    </span>
  </div>`;
}

export function renderEquation(el, equation, options) {
  el.innerHTML = equationHtml(equation, options);
}

/** Inline KaTeX for small labels. */
export function inlineMath(latex) {
  return `<span aria-hidden="true">${tex(latex)}</span>`;
}
