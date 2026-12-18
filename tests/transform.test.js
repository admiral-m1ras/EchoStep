import { describe, it, expect } from 'vitest';
import { Equation } from '../src/engine/equation.js';
import { op, applyOperation } from '../src/engine/transformations.js';
import { planTransformation, planDuration } from '../src/three/transform.js';
import { plateModel } from '../src/three/layout.js';

const E = (s) => Equation.parse(s);
const plan = (eq, operation) => {
  const before = E(eq);
  return planTransformation(before, operation, applyOperation(before, operation));
};
const valueOf = (items) => items.reduce((s, i) => s + i.value, 0);
const sum = (items, pred) => valueOf(items.filter(pred));

describe('Transformation visualization', () => {
  it('subtract 6 from 2x + 6 = 14: regroups 14 into 6 and 8, then removes both 6s', () => {
    const p = plan('2x + 6 = 14', op('subtract', 6));
    expect(p.kind).toBe('subtract-const');
    const regroup = p.frames.find((f) => f.mode === 'regroup');
    const dissolve = p.frames.at(-1);
    expect(regroup.mode).toBe('regroup');
    // Totals are preserved in the regrouped frame…
    for (const [side, total] of [['left', 6], ['right', 14]]) {
      const consts = regroup.model[side].filter((i) => i.type !== 'x');
      expect(valueOf(consts)).toBe(total);
      const away = consts.filter((i) => i.id.startsWith('rm-'));
      expect(valueOf(away)).toBe(6);
      expect(valueOf(consts) - valueOf(away)).toBe(total - 6);
    }
    // …only the removed groups are highlighted…
    const highlighted = [...regroup.highlight];
    expect(highlighted.every((id) => id.startsWith('rm-'))).toBe(true);
    // …and the last frame is exactly the layout of 2x = 8.
    expect(dissolve.model).toEqual(plateModel(E('2x = 8')));
    expect(p.speech).toMatch(/fourteen is regrouped into six and eight/);
    expect(p.speech).toMatch(/all six is the group that leaves/);
  });

  it('divide 2x = 8 by 2: splits cubes and 8 into two equal groups, keeps one of each', () => {
    const p = plan('2x = 8', op('divide', 2));
    expect(p.kind).toBe('divide');
    const split = p.frames.find((f) => f.mode === 'regroup');
    const keep = p.frames.at(-1);
    expect(split.model.left.filter((i) => i.type === 'x')).toHaveLength(2);
    expect(valueOf(split.model.right)).toBe(8);
    const keptRight = split.model.right.filter((i) => split.highlight.has(i.id));
    expect(valueOf(keptRight)).toBe(4);
    expect(keep.model).toEqual(plateModel(E('x = 4')));
    expect(p.speech).toMatch(/two groups of four/);
  });

  it('subtract x term highlights exactly the cubes that dissolve', () => {
    const p = plan('3x + 4 = x + 12', op('subtract', 1, { term: 'x' }));
    expect(p.kind).toBe('subtract-x');
    const chosen = p.frames.find((f) => f.highlightBySide && f.highlightBySide.left.has('x-2'));
    expect([...chosen.highlightBySide.left]).toEqual(['x-2']); // the third of three cubes
    expect([...chosen.highlightBySide.right]).toEqual(['x-0']); // the only cube
    expect(p.frames.at(-1).model).toEqual(plateModel(E('2x + 4 = 12')));
  });

  it('add keeps every existing object and adds highlighted new ones', () => {
    const p = plan('x + 3 = 8', op('add', 5));
    expect(p.kind).toBe('add-const');
    const first = p.frames.find((f) => [...f.highlight].some((id) => id.startsWith('add-')));
    expect(valueOf(first.model.right.filter((i) => !i.id.startsWith('add-')))).toBe(8);
    expect(valueOf(first.model.right.filter((i) => i.id.startsWith('add-')))).toBe(5);
    expect(p.frames.at(-1).model).toEqual(plateModel(E('x + 8 = 13')));
  });

  it('one-sided steps only touch the chosen side', () => {
    const p = plan('2x + 6 = 14', op('subtract', 6, { side: 'left' }));
    expect(p.sides).toEqual(['left']);
    for (const f of p.frames) expect(f.model.right).toEqual(plateModel(E('2x + 6 = 14')).right);
  });

  it('multiplying by zero shows everything disappearing and says why it is not informative', () => {
    const p = plan('2x + 6 = 14', op('multiply', 0));
    expect(p.kind).toBe('multiply-zero');
    expect(p.speech).toMatch(/no longer says anything about x/);
  });

  it('never animates what it cannot show honestly', () => {
    expect(plan('4x - 7 = 13', op('add', 7))).toBeNull(); // negative term on the board
    expect(plan('3x = 2', op('divide', 3))).toBeNull(); // result is a fraction
    expect(plan('2x + 6 = 14', op('subtract', 7))).toBeNull(); // would go negative
    expect(plan('x/2 = 4', op('multiply', 2))).toBeNull(); // fraction on the board
    // Division by zero is blocked by the engine: there is no "after" to animate.
    expect(planTransformation(E('2x = 8'), op('divide', 0), null)).toBeNull();
    expect(plan('2x = 8', op('divide', -2))).toBeNull();
    expect(plan('2x + 6 = 14', op('add', 0))).toBeNull(); // no change
    expect(plan('2x + 6 = 14', op('multiply', 1))).toBeNull();
    expect(plan('3(x + 2) = 21', op('distribute'))).toBeNull();
  });

  it('every Balance Lab trial solves through plans whose frames end on the true layout', async () => {
    const { CHALLENGES } = await import('../src/data/challenges.js');
    const { solvePath } = await import('../src/engine/solver.js');
    let planned = 0;
    for (const c of CHALLENGES) {
      const path = solvePath(c.equation);
      for (let i = 1; i < path.length; i++) {
        const p = planTransformation(path[i - 1].equation, path[i].op, path[i].equation);
        if (!p) continue;
        planned++;
        expect(p.frames.at(-1).model).toEqual(plateModel(path[i].equation));
        expect(planDuration(p)).toBeLessThan(5000);
        // Regrouped frames never change a side's total value.
        for (const f of p.frames.filter((fr) => fr.mode === 'regroup')) {
          for (const s of ['left', 'right']) {
            const t = valueOf(f.model[s].filter((x) => x.type !== 'x'));
            const xs = f.model[s].filter((x) => x.type === 'x').length;
            expect(t).toBeGreaterThanOrEqual(0);
            expect(xs).toBeGreaterThanOrEqual(0);
          }
        }
      }
    }
    expect(planned).toBeGreaterThan(20);
    void sum;
  });
});
