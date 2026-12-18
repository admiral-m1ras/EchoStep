import { describe, it, expect } from 'vitest';
import { generateEquation } from '../src/engine/generator.js';
import { CHALLENGES } from '../src/data/challenges.js';
import { DETECTIVE_CASES } from '../src/data/detective.js';
import { ECHO_TRACKS, ECHO_QUIZ, quizOptions } from '../src/data/echo.js';
import { applyOperation, REWRITES } from '../src/engine/transformations.js';
import { brokenTransitions, areEquivalent } from '../src/engine/validator.js';
import { solvePath } from '../src/engine/solver.js';

describe('generator', () => {
  it('is deterministic', () => {
    for (let level = 1; level <= 5; level++) {
      expect(generateEquation(level, 7).equation.toString()).toBe(generateEquation(level, 7).equation.toString());
    }
  });

  it('produces equations with the stated positive integer solution at every level', () => {
    for (let level = 1; level <= 5; level++) {
      for (let seed = 0; seed < 200; seed++) {
        const g = generateEquation(level, seed);
        const s = g.equation.solve();
        expect(s.type).toBe('unique');
        expect(s.value.equals(g.solution)).toBe(true);
        expect(g.solution.isInteger() && g.solution.n > 0).toBe(true);
        expect(g.equation.isolated()).toBeNull();
      }
    }
  });

  it('follows the level patterns', () => {
    const l1 = generateEquation(1, 3).equation;
    expect(l1.a.toString()).toBe('1');
    expect(l1.c.isZero()).toBe(true);
    const l2 = generateEquation(2, 3).equation;
    expect(l2.b.isZero()).toBe(true);
    const l4 = generateEquation(4, 3).equation;
    expect(l4.b.isNegative()).toBe(true);
    const l5 = generateEquation(5, 3).equation;
    expect(l5.c.isZero()).toBe(false);
  });
});

describe('Balance Lab challenges', () => {
  it('has at least 20 challenges across 5 levels', () => {
    expect(CHALLENGES.length).toBeGreaterThanOrEqual(20);
    expect(new Set(CHALLENGES.map((c) => c.level)).size).toBe(5);
  });

  it.each(CHALLENGES.map((c) => [c.id, c]))('%s has the stated solution', (_id, c) => {
    expect(c.equation.solve().value.equals(c.solution)).toBe(true);
    const path = solvePath(c.equation);
    expect(path.at(-1).equation.isolated().value.equals(c.solution)).toBe(true);
  });

  it('has unique ids', () => {
    expect(new Set(CHALLENGES.map((c) => c.id)).size).toBe(CHALLENGES.length);
  });
});

describe('Detective cases', () => {
  it('has at least 15 cases', () => {
    expect(DETECTIVE_CASES.length).toBeGreaterThanOrEqual(15);
  });

  it.each(DETECTIVE_CASES.map((c) => [c.id, c]))('%s has exactly one broken transition, at the declared step', (_id, c) => {
    expect(brokenTransitions(c.equations)).toEqual([c.wrong]);
  });

  it.each(DETECTIVE_CASES.map((c) => [c.id, c]))('%s: every other step follows from its claimed operation', (_id, c) => {
    c.ops.forEach((operation, t) => {
      const expected = applyOperation(c.equations[t], operation);
      const shown = c.equations[t + 1];
      if (t === c.wrong) {
        expect(expected.sameCoefficients(shown)).toBe(false);
      } else {
        expect(expected.sameCoefficients(shown)).toBe(true);
        if (!REWRITES.includes(operation.type)) expect(expected.sameForm(shown)).toBe(true);
      }
    });
  });

  it.each(DETECTIVE_CASES.map((c) => [c.id, c]))('%s: correction choices are distinct and only one is right', (_id, c) => {
    const { correct, shown, distractor } = c.choices;
    const before = c.equations[c.wrong];
    expect(areEquivalent(before, correct)).toBe(true);
    expect(areEquivalent(before, shown)).toBe(false);
    expect(areEquivalent(before, distractor)).toBe(false);
    expect(correct.sameCoefficients(shown)).toBe(false);
    expect(correct.sameCoefficients(distractor)).toBe(false);
    expect(shown.sameCoefficients(distractor)).toBe(false);
  });

  it('covers every mistake category', () => {
    const cats = new Set(DETECTIVE_CASES.map((c) => c.category));
    for (const cat of ['arithmetic', 'sign', 'division', 'one-side', 'simplification', 'distribution']) {
      expect(cats.has(cat)).toBe(true);
    }
  });
});

describe('Echo tracks', () => {
  it('every track ends with x isolated and stays equivalent throughout', () => {
    for (const track of ECHO_TRACKS) {
      const eqs = track.steps.map((s) => s.equation);
      expect(brokenTransitions(eqs)).toEqual([]);
      expect(eqs.at(-1).isolated()).not.toBeNull();
    }
  });

  it('quiz options include exactly one correct answer', () => {
    ECHO_QUIZ.forEach((q, i) => {
      const options = quizOptions(q.op, i);
      expect(options.length).toBe(4);
      expect(options.filter((o) => o.correct).length).toBe(1);
      expect(new Set(options.map((o) => o.label)).size).toBe(4);
    });
  });
});
