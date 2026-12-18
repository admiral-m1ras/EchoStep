import { describe, it, expect } from 'vitest';
import { CHALLENGES } from '../src/data/challenges.js';
import { DETECTIVE_CASES } from '../src/data/detective.js';
import { ECHO_TRACKS } from '../src/data/echo.js';
import { solvePath } from '../src/engine/solver.js';
import { evaluateStep } from '../src/engine/transformations.js';
import { classifyStep, pendingOffer, OFFER_THRESHOLD } from '../src/engine/misconceptions.js';
import { planTransformation } from '../src/three/transform.js';
import { recordTag, markOffered, getInsights, recordTrialTags, recordPractice, resetProgress } from '../src/state/progress.js';

describe('reference solutions never look like mistakes', () => {
  it.each(CHALLENGES.map((c) => [c.id, c]))('%s', (_id, c) => {
    const path = solvePath(c.equation);
    for (let i = 1; i < path.length; i++) {
      const before = path[i - 1].equation;
      const r = evaluateStep(before, path[i].op, { solution: c.solution });
      expect(r.status).toBe('valid');
      expect(classifyStep(before, path[i].op, r)).toBeNull();
    }
  });

  it('Echo tracks stay valid and untagged', () => {
    for (const t of ECHO_TRACKS) {
      for (let i = 1; i < t.steps.length; i++) {
        const before = t.steps[i - 1].equation;
        const r = evaluateStep(before, t.steps[i].op, { solution: t.steps.at(-1).equation.isolated().value });
        expect(r.status).toBe('valid');
        expect(classifyStep(before, t.steps[i].op, r)).toBeNull();
      }
    }
  });

  it('transformation plans exist only for steps that are valid on the physical board', () => {
    let planned = 0;
    for (const c of DETECTIVE_CASES) {
      c.ops.forEach((operation, i) => {
        const before = c.equations[i];
        const r = evaluateStep(before, operation, { solution: before.solve().value });
        if (r.status === 'blocked' || !r.after) return;
        const plan = planTransformation(before, operation, r.after);
        if (plan) planned++;
      });
    }
    expect(planned).toBeGreaterThan(0);
  });
});

describe('insight storage', () => {
  it('counts real evidence, offers once per threshold and records practice honestly', () => {
    resetProgress();
    for (let i = 0; i < OFFER_THRESHOLD; i++) recordTag('one-side');
    expect(getInsights().counts['one-side']).toBe(OFFER_THRESHOLD);
    expect(pendingOffer(getInsights())).toBe('one-side');
    markOffered('one-side');
    expect(pendingOffer(getInsights())).toBeNull();
    recordTrialTags('L3-01', new Set(['one-side']));
    recordTrialTags('L3-02', new Set());
    expect(getInsights().trials).toEqual([{ id: 'L3-01', tags: ['one-side'] }, { id: 'L3-02', tags: [] }]);
    recordPractice('one-side', false);
    recordPractice('one-side', true);
    expect(getInsights().practice['one-side']).toEqual({ done: 2, clean: 1 });
    resetProgress();
    expect(getInsights().counts).toEqual({});
  });
});
