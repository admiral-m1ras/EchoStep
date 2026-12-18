import { describe, it, expect } from 'vitest';
import { R } from '../src/engine/rational.js';
import { Equation } from '../src/engine/equation.js';
import { op, applyOperation, evaluateStep, OperationError, normalizeOperation } from '../src/engine/transformations.js';
import { solvePath, minimumSteps, nextStep } from '../src/engine/solver.js';
import {
  describeOperation, equationToWords, rationalToWords, integerToWords, stepFeedback, conceptExplanation, operationLabel,
} from '../src/engine/narration.js';

const E = (s) => Equation.parse(s);

describe('applyOperation', () => {
  it('subtracts from both sides', () => {
    expect(applyOperation(E('2x + 6 = 14'), op('subtract', 6)).toString()).toBe('2x = 8');
  });

  it('divides both sides', () => {
    expect(applyOperation(E('2x = 8'), op('divide', 2)).toString()).toBe('x = 4');
  });

  it('multiplies both sides, producing fractions where needed', () => {
    expect(applyOperation(E('x/2 = 4'), op('multiply', 2)).toString()).toBe('x = 8');
    expect(applyOperation(E('3x = 2'), op('divide', 3)).toString()).toBe('x = 2/3');
  });

  it('adds and subtracts variable terms', () => {
    expect(applyOperation(E('3x + 4 = x + 12'), op('subtract', 1, { term: 'x' })).toString()).toBe('2x + 4 = 12');
    expect(applyOperation(E('2x + 15 = 5x + 3'), op('subtract', 2, { term: 'x' })).toString()).toBe('15 = 3x + 3');
  });

  it('applies one-sided operations only to that side', () => {
    expect(applyOperation(E('2x + 6 = 14'), op('subtract', 6, { side: 'left' })).toString()).toBe('2x = 14');
    expect(applyOperation(E('2x + 6 = 14'), op('add', 1, { side: 'right' })).toString()).toBe('2x + 6 = 15');
  });

  it('handles negative values and coefficients', () => {
    expect(applyOperation(E('4x - 7 = 13'), op('add', 7)).toString()).toBe('4x = 20');
    expect(applyOperation(E('-x = 5'), op('multiply', -1)).toString()).toBe('x = -5');
    expect(applyOperation(E('-3x = 12'), op('divide', -3)).toString()).toBe('x = -4');
  });

  it('prevents division by zero', () => {
    expect(() => applyOperation(E('2x = 8'), op('divide', 0))).toThrow(OperationError);
  });

  it('refuses multiplying by x', () => {
    expect(() => applyOperation(E('2x = 8'), op('multiply', 2, { term: 'x' }))).toThrow(OperationError);
  });

  it('distributes and combines as rewrites', () => {
    expect(applyOperation(E('3(x + 2) = 21'), op('distribute')).toString()).toBe('3x + 6 = 21');
    expect(applyOperation(E('4x + 2x + 3 = 27'), op('combine')).toString()).toBe('6x + 3 = 27');
  });
});

describe('evaluateStep', () => {
  const start = E('2x + 6 = 14');
  const solution = R(4);

  it('accepts equivalent both-side steps', () => {
    const r = evaluateStep(start, op('subtract', 6), { solution });
    expect(r.status).toBe('valid');
    expect(r.reason).toBe('ok');
    expect(r.balance.balanced).toBe(true);
  });

  it('accepts valid steps that do not make progress', () => {
    expect(evaluateStep(start, op('add', 5), { solution }).status).toBe('valid');
    expect(evaluateStep(start, op('multiply', 3), { solution }).status).toBe('valid');
  });

  it('rejects a one-sided subtraction and reports the imbalance', () => {
    const r = evaluateStep(start, op('subtract', 6, { side: 'left' }), { solution });
    expect(r.status).toBe('invalid');
    expect(r.reason).toBe('one-side');
    expect(r.after.toString()).toBe('2x = 14');
    expect(r.balance.left.toString()).toBe('8');
    expect(r.balance.right.toString()).toBe('14');
    const fb = stepFeedback(r);
    expect(fb.text).toContain('You subtracted six from the left side only');
    expect(fb.text).toContain('subtract six from the right side as well');
  });

  it('checks the mathematical effect of one-sided steps instead of rejecting them blindly', () => {
    // Both sides equal 0 at x = 3, so doubling one side keeps the solution.
    const e = E('2x - 6 = x - 3');
    const r = evaluateStep(e, op('multiply', 2, { side: 'left' }), { solution: R(3) });
    expect(r.status).toBe('valid');
    expect(r.reason).toBe('one-side-special');
    // Adding zero to one side changes nothing.
    expect(evaluateStep(start, op('add', 0, { side: 'right' }), { solution }).reason).toBe('no-change');
  });

  it('flags multiplying by zero as destroying information', () => {
    const r = evaluateStep(start, op('multiply', 0), { solution });
    expect(r.status).toBe('invalid');
    expect(r.reason).toBe('multiply-zero');
    expect(r.after.toString()).toBe('0 = 0');
    expect(r.balance.balanced).toBe(true); // level, but meaningless
  });

  it('blocks division by zero without producing an equation', () => {
    const r = evaluateStep(start, op('divide', 0), { solution });
    expect(r.status).toBe('blocked');
    expect(r.after).toBeNull();
  });

  it('marks the final step as isolated', () => {
    const r = evaluateStep(E('2x = 8'), op('divide', 2), { solution });
    expect(r.isolated.value.toString()).toBe('4');
    expect(stepFeedback(r).text).toBe('Both sides were divided by two. The equation remains balanced. The variable is isolated. X equals four.');
  });
});

describe('solver', () => {
  it.each([
    ['x + 3 = 8', 1, '5'],
    ['3x = 15', 1, '5'],
    ['2x + 6 = 14', 2, '4'],
    ['4x - 7 = 13', 2, '5'],
    ['3x + 4 = x + 12', 3, '4'],
    ['2x + 15 = 5x + 3', 3, '4'],
    ['3(x + 2) = 21', 3, '5'],
    ['x/2 + 3 = 7', 2, '8'],
    ['-x = 5', 1, '-5'],
  ])('solves %s in %i steps', (text, steps, answer) => {
    const path = solvePath(E(text));
    expect(path.length - 1).toBe(steps);
    expect(path.at(-1).equation.isolated().value.toString()).toBe(answer);
    expect(minimumSteps(E(text))).toBe(steps);
  });

  it('normalises negative constants into an addition', () => {
    expect(nextStep(E('4x - 7 = 13'))).toMatchObject({ type: 'add', term: 'const' });
    expect(normalizeOperation(op('add', -3)).type).toBe('subtract');
  });

  it('returns no step for solved or unsolvable equations', () => {
    expect(nextStep(E('x = 4'))).toBeNull();
    expect(nextStep(E('x + 1 = x + 2'))).toBeNull();
  });
});

describe('narration', () => {
  it('reads numbers', () => {
    expect(integerToWords(0)).toBe('zero');
    expect(integerToWords(42)).toBe('forty-two');
    expect(integerToWords(115)).toBe('one hundred fifteen');
    expect(integerToWords(-3)).toBe('negative three');
    expect(integerToWords(2026)).toBe('two thousand twenty-six');
  });

  it('reads fractions', () => {
    expect(rationalToWords(R(1, 2))).toBe('one half');
    expect(rationalToWords(R(3, 4))).toBe('three fourths');
    expect(rationalToWords(R(-2, 3))).toBe('negative two thirds');
    expect(rationalToWords(R(13, 2))).toBe('thirteen halves');
    expect(rationalToWords(R(1, 12))).toBe('one twelfth');
    expect(rationalToWords(R(5, 21))).toBe('five twenty-firsts');
  });

  it('reads equations', () => {
    expect(equationToWords(E('2x + 6 = 14'))).toBe('two x plus six equals fourteen');
    expect(equationToWords(E('-3x - 7 = x'))).toBe('negative three x minus seven equals x');
    expect(equationToWords(E('x/2 = 4'))).toBe('one half x equals four');
    expect(equationToWords(E('2(x + 3) = 14'))).toBe('two times the quantity x plus three equals fourteen');
  });

  it('describes changes only', () => {
    expect(describeOperation(op('subtract', 6))).toBe('Six was subtracted from both sides.');
    expect(describeOperation(op('divide', 2))).toBe('Both sides were divided by two.');
    expect(describeOperation(op('subtract', 3, { term: 'x' }))).toBe('Three x was subtracted from both sides.');
    expect(describeOperation(op('add', 7, { side: 'left' }))).toBe('Seven was added to the left side only.');
  });

  it('explains concepts from structure', () => {
    expect(conceptExplanation(op('subtract', 8), E('4x + 8 = 24'))).toContain('cancels the constant');
    expect(conceptExplanation(op('divide', 4), E('4x = 16'))).toContain('isolates the variable');
  });

  it('labels operations for buttons', () => {
    expect(operationLabel(op('subtract', 6))).toBe('Subtract 6 from both sides');
    expect(operationLabel(op('divide', 2), { short: true })).toBe('÷2 both sides');
  });
});
