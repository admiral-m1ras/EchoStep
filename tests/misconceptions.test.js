import { describe, it, expect } from 'vitest';
import { Equation } from '../src/engine/equation.js';
import { op, evaluateStep } from '../src/engine/transformations.js';
import { classifyStep, pendingOffer, trend, OFFER_THRESHOLD, TAGS } from '../src/engine/misconceptions.js';

const E = (s) => Equation.parse(s);
const tagOf = (eq, operation) => {
  const before = E(eq);
  return classifyStep(before, operation, evaluateStep(before, operation, { solution: before.solve().value }));
};

describe('classifyStep', () => {
  it('flags a one-sided change that breaks equality', () => {
    expect(tagOf('2x + 6 = 14', op('subtract', 6, { side: 'left' }))).toBe('one-side');
  });

  it('does not flag correct steps', () => {
    expect(tagOf('2x + 6 = 14', op('subtract', 6))).toBeNull();
    expect(tagOf('2x = 8', op('divide', 2))).toBeNull();
    expect(tagOf('3x + 4 = x + 12', op('subtract', 1, { term: 'x' }))).toBeNull();
  });

  it('flags adding the constant it meant to remove (same operation, not the inverse)', () => {
    expect(tagOf('2x + 6 = 14', op('add', 6))).toBe('wrong-inverse');
    expect(tagOf('4x - 7 = 13', op('subtract', 7))).toBe('wrong-inverse');
  });

  it('does not flag unrelated valid steps as wrong-inverse', () => {
    expect(tagOf('2x + 6 = 14', op('add', 5))).toBeNull(); // not the amount beside x
  });

  it('flags multiplying by the coefficient instead of dividing', () => {
    expect(tagOf('2x = 8', op('multiply', 2))).toBe('wrong-inverse');
  });

  it('flags zero operations', () => {
    expect(tagOf('2x = 8', op('multiply', 0))).toBe('multiply-zero');
    const before = E('2x = 8');
    expect(classifyStep(before, op('divide', 0), evaluateStep(before, op('divide', 0), { solution: before.solve().value }))).toBe('divide-zero');
  });

  it('flags growing x terms when they should be gathered', () => {
    expect(tagOf('3x + 4 = x + 12', op('add', 1, { term: 'x' }))).toBe('variable-terms');
  });

  it('gives no evidence when the situation is ambiguous', () => {
    expect(tagOf('2x + 6 = 3x + 14', op('add', 6))).toBeNull(); // x on both sides: unclear intent
  });

  it('every tag has an offer, a concept explanation and a practice level', () => {
    for (const t of Object.values(TAGS)) {
      expect(t.offer.length).toBeGreaterThan(20);
      expect(t.concept.length).toBeGreaterThan(20);
      expect(t.level).toBeGreaterThanOrEqual(1);
    }
  });
});

describe('pendingOffer and trend', () => {
  it('offers practice only after repeated evidence, and not again immediately', () => {
    expect(pendingOffer({ counts: { 'one-side': OFFER_THRESHOLD - 1 } })).toBeNull();
    expect(pendingOffer({ counts: { 'one-side': OFFER_THRESHOLD } })).toBe('one-side');
    expect(pendingOffer({ counts: { 'one-side': OFFER_THRESHOLD }, offered: { 'one-side': OFFER_THRESHOLD } })).toBeNull();
    expect(pendingOffer({ counts: { 'one-side': OFFER_THRESHOLD * 2 }, offered: { 'one-side': OFFER_THRESHOLD } })).toBe('one-side');
  });

  it('refuses to describe a trend from too few trials', () => {
    const few = { trials: [{ id: 'a', tags: ['one-side'] }] };
    expect(trend(few, 'one-side').enough).toBe(false);
  });

  it('compares earlier and later completed trials', () => {
    const t = (tags) => ({ id: 'x', tags });
    const records = { trials: [t(['one-side']), t(['one-side']), t([]), t(['one-side']), t([]), t([]), t([]), t([])] };
    expect(trend(records, 'one-side')).toEqual({ enough: true, window: 4, early: 3, late: 0 });
  });
});
