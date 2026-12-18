import { describe, it, expect } from 'vitest';
import { Equation } from '../src/engine/equation.js';
import { StepHistory } from '../src/engine/history.js';
import { op, applyOperation, evaluateStep } from '../src/engine/transformations.js';
import { plateModel, tiltFor, arrange, MAX_TILT } from '../src/three/layout.js';

const E = (s) => Equation.parse(s);

describe('plate layout for the 3D scale', () => {
  it('uses physical blocks and grouped weights for whole positive numbers', () => {
    const m = plateModel(E('2x + 6 = 14'));
    expect(m.mode).toBe('physical');
    expect(m.left.filter((i) => i.type === 'x')).toHaveLength(2);
    expect(m.left.filter((i) => i.type !== 'x').reduce((s, i) => s + i.value, 0)).toBe(6);
    expect(m.right.reduce((s, i) => s + i.value, 0)).toBe(14);
    expect(m.right.map((i) => i.type)).toEqual(['w10', 'w1', 'w1', 'w1', 'w1']);
  });

  it('switches to a labelled symbolic view for negatives and fractions', () => {
    const neg = plateModel(E('4x - 7 = 13'));
    expect(neg.mode).toBe('symbolic');
    expect(neg.left.map((t) => t.label)).toEqual(['4x', '−7']);
    expect(neg.left[1].negative).toBe(true);
    expect(plateModel(E('x/2 = 4')).mode).toBe('symbolic');
  });

  it('keeps the original equation when a multiplier exceeds exact arithmetic', () => {
    const original = E('2x + 6 = 14');
    const result = evaluateStep(original, op('multiply', Number.MAX_SAFE_INTEGER));
    expect(result.status).toBe('blocked');
    expect(result.before).toBe(original);
    expect(result.after).toBeNull();
  });

  it('renders large constants as a single label', () => {
    const m = plateModel(E('x + 1 = 1000000'));
    expect(m.mode).toBe('symbolic');
    expect(m.right.map(t => t.label)).toEqual(['1000000']);
  });

  it('keeps every placed object on the plate', () => {
    for (const text of ['5x = 35', '8x = 4x + 16', 'x + 59 = 66', '2x + 15 = 5x + 3']) {
      const m = plateModel(E(text));
      for (const side of ['left', 'right']) {
        for (const item of m[side]) {
          if (item.type === 'token') continue;
          expect(Math.hypot(item.x, item.z)).toBeLessThan(1.42);
        }
      }
    }
  });

  it('falls back to symbolic when too many objects would not fit', () => {
    expect(arrange(Array.from({ length: 40 }, (_, i) => ({ id: `w1-${i}`, type: 'w1', value: 1 })))).toBeNull();
    expect(plateModel(E('9x = 18')).mode).toBe('symbolic'); // more than 8 x blocks
  });

  it('tilts toward the heavier side and stays level when balanced', () => {
    expect(tiltFor(8, 8)).toBe(0);
    expect(tiltFor(8, 14)).toBeLessThan(0); // right heavier
    expect(tiltFor(14, 8)).toBeGreaterThan(0); // left heavier
    expect(Math.abs(tiltFor(1000, 0))).toBeLessThanOrEqual(MAX_TILT);
  });
});

describe('step history', () => {
  it('supports undo, redo and branching', () => {
    const h = new StepHistory(E('2x + 6 = 14'));
    h.push(applyOperation(h.equation, op('subtract', 6)), op('subtract', 6));
    h.push(applyOperation(h.equation, op('divide', 2)), op('divide', 2));
    expect(h.equation.toString()).toBe('x = 4');
    expect(h.undo().equation.toString()).toBe('x = 4');
    expect(h.equation.toString()).toBe('2x = 8');
    expect(h.canRedo()).toBe(true);
    expect(h.redo().equation.toString()).toBe('x = 4');
    h.undo();
    h.push(applyOperation(h.equation, op('add', 1)), op('add', 1));
    expect(h.canRedo()).toBe(false);
    expect(h.length).toBe(2);
    h.reset();
    expect(h.equation.toString()).toBe('2x + 6 = 14');
    expect(h.canUndo()).toBe(false);
  });
});
