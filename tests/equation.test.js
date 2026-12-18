import { describe, it, expect } from 'vitest';
import { Rational, R } from '../src/engine/rational.js';
import { Equation } from '../src/engine/equation.js';
import { areEquivalent, balanceAt, firstBrokenTransition } from '../src/engine/validator.js';

describe('Rational', () => {
  it('reduces fractions and normalises the sign', () => {
    expect(R(6, 4).toString()).toBe('3/2');
    expect(R(3, -6).toString()).toBe('-1/2');
    expect(R(0, -5).toString()).toBe('0');
    expect(R(-0, 3).n).toBe(0);
  });

  it('does exact arithmetic', () => {
    expect(R(1, 3).add(R(1, 6)).toString()).toBe('1/2');
    expect(R(1, 2).sub(R(3, 4)).toString()).toBe('-1/4');
    expect(R(2, 3).mul(R(9, 4)).toString()).toBe('3/2');
    expect(R(2, 3).div(R(4, 9)).toString()).toBe('3/2');
  });

  it('refuses division by zero', () => {
    expect(() => R(1).div(R(0))).toThrow(RangeError);
    expect(() => new Rational(1, 0)).toThrow(RangeError);
  });

  it('parses integers, fractions, mixed numbers and decimals without eval', () => {
    expect(Rational.parse('7').toString()).toBe('7');
    expect(Rational.parse('-3').toString()).toBe('-3');
    expect(Rational.parse('−3').toString()).toBe('-3');
    expect(Rational.parse('3/4').toString()).toBe('3/4');
    expect(Rational.parse('-6/8').toString()).toBe('-3/4');
    expect(Rational.parse('1 1/2').toString()).toBe('3/2');
    expect(Rational.parse('2.5').toString()).toBe('5/2');
    expect(Rational.parse('1/0')).toBeNull();
    expect(Rational.parse('abc')).toBeNull();
    expect(Rational.parse('9007199254740992')).toBeNull();
    expect(Rational.parse('2+2')).toBeNull();
    expect(Rational.parse('')).toBeNull();
  });

  it('formats LaTeX', () => {
    expect(R(-3, 4).toLatex()).toBe('-\\frac{3}{4}');
    expect(R(5).toLatex()).toBe('5');
  });
});

describe('Equation parsing and formatting', () => {
  it('parses ax + b = cx + d', () => {
    const e = Equation.parse('3x + 4 = x + 12');
    expect([e.a, e.b, e.c, e.d].map(String)).toEqual(['3', '4', '1', '12']);
    expect(e.toString()).toBe('3x + 4 = x + 12');
  });

  it('parses negatives, fractions and x/2', () => {
    const e = Equation.parse('-x - 7 = x/2 + 1/3');
    expect([e.a, e.b, e.c, e.d].map(String)).toEqual(['-1', '-7', '1/2', '1/3']);
    expect(Equation.parse('1/2x = 3').a.toString()).toBe('1/2');
  });

  it('parses parentheses and keeps the displayed form', () => {
    const e = Equation.parse('3(x - 2) = 12');
    expect([e.a, e.b].map(String)).toEqual(['3', '-6']);
    expect(e.isCanonical()).toBe(false);
    expect(e.hasGroups()).toBe(true);
    expect(e.toString()).toBe('3(x - 2) = 12');
    expect(e.simplified().toString()).toBe('3x - 6 = 12');
  });

  it('keeps unsimplified like terms for display', () => {
    const e = Equation.parse('4x + 2x + 3 = 15');
    expect(e.a.toString()).toBe('6');
    expect(e.isCanonical()).toBe(false);
    expect(e.toString()).toBe('4x + 2x + 3 = 15');
  });

  it('rejects malformed input', () => {
    expect(() => Equation.parse('2x + 3')).toThrow();
    expect(() => Equation.parse('x = = 2')).toThrow();
    expect(() => Equation.parse('2y = 4')).toThrow();
    expect(() => Equation.parse('x = 4/0')).toThrow();
    expect(() => Equation.parse('2((x)) = 4')).toThrow();
  });

  it('writes an empty side as zero', () => {
    expect(Equation.fromCoefficients(2, 0, 2, 0).toString()).toBe('2x = 2x');
    expect(Equation.fromCoefficients(0, 0, 0, 0).toString()).toBe('0 = 0');
  });

  it('renders LaTeX with fractions and signs', () => {
    expect(Equation.parse('x/2 - 3 = 7').toLatex()).toBe('\\frac{1}{2}x - 3 = 7');
  });
});

describe('Solving and isolation', () => {
  it('finds a unique solution', () => {
    expect(Equation.parse('2x + 6 = 14').solve()).toEqual({ type: 'unique', value: R(4) });
    expect(Equation.parse('2x + 15 = 5x + 3').solve().value.toString()).toBe('4');
    expect(Equation.parse('3x = 2').solve().value.toString()).toBe('2/3');
  });

  it('detects contradictions and identities', () => {
    expect(Equation.parse('x + 1 = x + 2').solve().type).toBe('none');
    expect(Equation.parse('2x + 2 = 2x + 2').solve().type).toBe('all');
    expect(Equation.parse('0 = 0').solve().type).toBe('all');
  });

  it('recognises an isolated variable on either side', () => {
    expect(Equation.parse('x = 4').isolated().value.toString()).toBe('4');
    expect(Equation.parse('4 = x').isolated()).toEqual({ side: 'right', value: R(4) });
    expect(Equation.parse('2x = 8').isolated()).toBeNull();
    expect(Equation.parse('x + 0 = 4').isolated()).toBeNull(); // not simplified
  });
});

describe('Equivalence', () => {
  it('treats equations with the same solution set as equivalent', () => {
    expect(areEquivalent(Equation.parse('2x + 6 = 14'), Equation.parse('x = 4'))).toBe(true);
    expect(areEquivalent(Equation.parse('2x + 6 = 14'), Equation.parse('2x = 6'))).toBe(false);
    expect(areEquivalent(Equation.parse('x = x + 1'), Equation.parse('0 = 1'))).toBe(true);
    expect(areEquivalent(Equation.parse('0 = 0'), Equation.parse('x = 4'))).toBe(false);
  });

  it('measures balance at the known solution', () => {
    const b = balanceAt(Equation.parse('2x = 14'), 4);
    expect(b.left.toString()).toBe('8');
    expect(b.right.toString()).toBe('14');
    expect(b.balanced).toBe(false);
    expect(balanceAt(Equation.parse('2x = 8'), 4).balanced).toBe(true);
  });

  it('finds the first broken transition', () => {
    const steps = ['3x + 6 = 18', '3x = 12', 'x = 6'].map((s) => Equation.parse(s));
    expect(firstBrokenTransition(steps)).toBe(1);
  });
});
