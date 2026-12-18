import { plateModel, itemsFor, constantItems, arrangeGroups } from './layout.js';
import { integerToWords } from '../engine/narration.js';

/**
 * Transformation Visualization: turns one algebra step into a short sequence
 * of frames on the physical balance, so the reasoning (not just the result)
 * can be seen and heard.
 *
 *   planTransformation(before, operation, after) → null | {
 *     frames: [{ mode, model, highlight, ms, caption }],
 *     speech: string            // the same reasoning in words
 *   }
 *
 * A frame is one of
 *   'update'  — move to this model; new objects materialise, missing ones dissolve
 *   'regroup' — swap objects for a regrouped set in place (same total value)
 *
 * It returns null whenever a physical animation could mislead: negative
 * amounts, fractions, anything that does not fit on the platforms, division
 * that does not split evenly, or operations this model does not cover. The
 * caller then uses the symbolic view and plain narration.
 */

const num = (r) => r.n; // whole, non-negative by the time we call it

function sidesOf(operation) {
  const side = operation.side ?? 'both';
  return side === 'both' ? ['left', 'right'] : [side];
}

const coef = (eq, side) => (side === 'left' ? { a: eq.a, b: eq.b } : { a: eq.c, b: eq.d });

function whole(r) {
  return r.isInteger() && !r.isNegative();
}

function sideWord(sides) {
  return sides.length === 2 ? 'both sides' : `the ${sides[0]} side only`;
}

/** "six", or "six and eight" style list of group values. */
function joinWords(values) {
  const words = values.map((v) => integerToWords(v));
  if (words.length <= 2) return words.join(' and ');
  return `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`;
}

function build(before, operation, after) {
  if (!before || !after || !operation?.type) return null;
  if (operation.type === 'distribute' || operation.type === 'combine') return null;
  const beforeModel = plateModel(before);
  const afterModel = plateModel(after);
  if (beforeModel.mode !== 'physical' || afterModel.mode !== 'physical') return null;
  const value = operation.value;
  if (!value || !whole(value)) return null;
  const k = num(value);
  const sides = sidesOf(operation);
  const term = operation.term ?? 'const';
  const type = operation.type;

  const frames = [];
  let speech = '';
  const base = { left: beforeModel.left, right: beforeModel.right };
  const modelWith = (overrides) => ({ mode: 'physical', left: overrides.left ?? base.left, right: overrides.right ?? base.right });
  const finalModel = afterModel;

  /* ---------------------------------------------------- add / subtract */
  if ((type === 'add' || type === 'subtract') && k === 0) return null;

  if (type === 'subtract' && term === 'const') {
    const m1 = {};
    const hl = new Set();
    const parts = [];
    for (const s of sides) {
      const { b } = coef(before, s);
      if (b.n < k) return null;
      const items = itemsFor(coef(before, s).a.n, 0);
      const keep = constantItems(b.n - k);
      const away = constantItems(k, 'rm-');
      const laid = arrangeGroups([items, keep, away]);
      if (!laid) return null;
      m1[s] = laid;
      away.forEach((i) => hl.add(i.id));
      parts.push(b.n === k
        ? `On the ${s} platform, all ${integerToWords(k)} is the group that leaves.`
        : `On the ${s} platform, ${integerToWords(b.n)} is regrouped into ${joinWords([k, b.n - k])}.`);
    }
    frames.push({ mode: 'regroup', model: modelWith(m1), highlight: hl, ms: 1500, caption: `Regroup, then remove ${k}` });
    frames.push({ mode: 'update', model: finalModel, highlight: new Set(), ms: 900, caption: `${k} leaves ${sideWord(sides)}` });
    speech = `${parts.join(' ')} ${sides.length === 2
      ? `The two groups of ${integerToWords(k)} leave together`
      : `Only the group of ${integerToWords(k)} on the ${sides[0]} leaves`}.`;
    return { kind: 'subtract-const', frames, speech };
  }

  if (type === 'add' && term === 'const') {
    const m1 = {};
    const hl = new Set();
    for (const s of sides) {
      const { a, b } = coef(before, s);
      const fresh = constantItems(k, 'add-');
      const laid = arrangeGroups([itemsFor(a.n, 0), constantItems(b.n), fresh]);
      if (!laid) return null;
      m1[s] = laid;
      fresh.forEach((i) => hl.add(i.id));
    }
    frames.push({ mode: 'update', model: modelWith(m1), highlight: hl, ms: 1300, caption: `${k} appears on ${sideWord(sides)}` });
    frames.push({ mode: 'regroup', model: finalModel, highlight: new Set(), ms: 800, caption: 'Weights merge into one total' });
    speech = `${integerToWords(k)} new weights appear on ${sides.length === 2 ? 'each platform' : `the ${sides[0]} platform`}, then merge with the weights already there.`;
    return { kind: 'add-const', frames, speech };
  }

  if (type === 'subtract' && term === 'x') {
    const hl = new Set();
    for (const s of sides) {
      const { a } = coef(before, s);
      if (a.n < k) return null;
      for (let i = a.n - k; i < a.n; i++) hl.add(`x-${i}`);
    }
    // Same ids on both platforms: highlight only the cubes that are removed on a side.
    const highlightFor = { left: new Set(), right: new Set() };
    for (const s of sides) {
      const { a } = coef(before, s);
      for (let i = a.n - k; i < a.n; i++) highlightFor[s].add(`x-${i}`);
    }
    frames.push({ mode: 'update', model: beforeModel, highlight: hl, highlightBySide: highlightFor, ms: 1300, caption: `${k} x cube${k === 1 ? '' : 's'} chosen on ${sideWord(sides)}` });
    frames.push({ mode: 'update', model: finalModel, highlight: new Set(), ms: 900, caption: 'The x cubes dissolve' });
    speech = `${integerToWords(k)} x cube${k === 1 ? ' is' : 's are'} chosen on ${sides.length === 2 ? 'each platform' : `the ${sides[0]} platform`} and dissolve together.`;
    return { kind: 'subtract-x', frames, speech };
  }

  if (type === 'add' && term === 'x') {
    const hl = new Set();
    const highlightFor = { left: new Set(), right: new Set() };
    for (const s of sides) {
      const { a } = coef(before, s);
      for (let i = a.n; i < a.n + k; i++) { hl.add(`x-${i}`); highlightFor[s].add(`x-${i}`); }
    }
    frames.push({ mode: 'update', model: finalModel, highlight: hl, highlightBySide: highlightFor, ms: 1400, caption: `${k} x cube${k === 1 ? '' : 's'} appear on ${sideWord(sides)}` });
    frames.push({ mode: 'update', model: finalModel, highlight: new Set(), ms: 400, caption: '' });
    speech = `${integerToWords(k)} x cube${k === 1 ? '' : 's'} materialise on ${sides.length === 2 ? 'each platform' : `the ${sides[0]} platform`}.`;
    return { kind: 'add-x', frames, speech };
  }

  /* ------------------------------------------------ multiply / divide */
  if (type === 'multiply' && k === 0) {
    const hl = new Set();
    for (const s of sides) base[s].forEach((i) => hl.add(i.id));
    const zero = modelWith({});
    frames.push({ mode: 'update', model: zero, highlight: hl, ms: 1100, caption: 'Everything is multiplied by zero' });
    frames.push({ mode: 'update', model: finalModel, highlight: new Set(), ms: 800, caption: 'Nothing is left' });
    speech = `Multiplying by zero makes everything disappear${sides.length === 2 ? ' from both platforms' : ''}. The scale looks level, but it no longer says anything about x.`;
    return { kind: 'multiply-zero', frames, speech };
  }

  if (k < 2 || term === 'x') return null;

  if (type === 'divide') {
    const m1 = {};
    const hl = new Set();
    const lines = [];
    for (const s of sides) {
      const { a, b } = coef(before, s);
      if (a.n % k !== 0 || b.n % k !== 0) return null;
      const groups = [];
      for (let g = 0; g < k; g += 1) {
        const prefix = g === 0 ? '' : `rm${g}-`;
        groups.push(itemsFor(a.n / k, b.n / k, prefix));
      }
      const laid = arrangeGroups(groups);
      if (!laid) return null;
      m1[s] = laid;
      groups[0].forEach((i) => hl.add(i.id));
      const xs = a.n / k;
      const cs = b.n / k;
      const bits = [];
      if (a.n) bits.push(`${integerToWords(a.n)} x cube${a.n === 1 ? '' : 's'} into ${integerToWords(k)} groups of ${integerToWords(xs)}`);
      if (b.n) bits.push(`${integerToWords(b.n)} into ${integerToWords(k)} groups of ${integerToWords(cs)}`);
      lines.push(`The ${s} platform: ${bits.join(', and ')}.`);
    }
    frames.push({ mode: 'regroup', model: modelWith(m1), highlight: hl, ms: 1700, caption: `Split into ${k} equal groups` });
    frames.push({ mode: 'update', model: finalModel, highlight: new Set(), ms: 1000, caption: 'One group from each side stays' });
    speech = `${lines.join(' ')} One matching group stays on ${sides.length === 2 ? 'each platform' : `the ${sides[0]} platform`}; the others dissolve.`;
    return { kind: 'divide', frames, speech };
  }

  if (type === 'multiply') {
    const m1 = {};
    const hl = new Set();
    for (const s of sides) {
      const { a, b } = coef(before, s);
      const groups = [itemsFor(a.n, b.n)];
      for (let g = 1; g < k; g += 1) groups.push(itemsFor(a.n, b.n, `add${g}-`));
      const laid = arrangeGroups(groups);
      if (!laid) return null;
      m1[s] = laid;
      groups.slice(1).forEach((gr) => gr.forEach((i) => hl.add(i.id)));
    }
    frames.push({ mode: 'update', model: modelWith(m1), highlight: hl, ms: 1600, caption: `${k} copies of each platform` });
    frames.push({ mode: 'regroup', model: finalModel, highlight: new Set(), ms: 800, caption: 'Copies merge into one total' });
    speech = `Each platform is copied until there are ${integerToWords(k)} identical groups, then the groups merge into one.`;
    return { kind: 'multiply', frames, speech };
  }

  return null;
}

/** Which of the "before" objects a plan talks about first (per side). */
function leadHighlight(kind, beforeModel, sides) {
  const by = { left: new Set(), right: new Set() };
  for (const s of sides) {
    for (const item of beforeModel[s]) {
      const constantOnly = kind === 'subtract-const';
      if (kind === 'subtract-x' || kind === 'add-x' || kind === 'add-const') continue;
      if (!constantOnly || item.type !== 'x') by[s].add(item.id);
    }
  }
  return by;
}

export function planTransformation(before, operation, after) {
  const plan = build(before, operation, after);
  if (!plan) return null;
  const sides = sidesOf(operation);
  const beforeModel = plateModel(before);
  const by = leadHighlight(plan.kind, beforeModel, sides);
  const frames = [...plan.frames];
  if (by.left.size || by.right.size) {
    // Step 1 of the reasoning: show which quantities are about to be used.
    frames.unshift({
      mode: 'update', model: beforeModel, highlight: new Set([...by.left, ...by.right]), highlightBySide: by,
      ms: 750, caption: 'These quantities change',
    });
  }
  return { ...plan, frames, sides };
}

/** Total duration of a plan in milliseconds. */
export function planDuration(plan) {
  return plan.frames.reduce((sum, f) => sum + f.ms, 0);
}
