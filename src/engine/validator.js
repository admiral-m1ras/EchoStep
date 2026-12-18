import { Rational } from './rational.js';

/**
 * Two equations are equivalent when they have exactly the same solution set.
 * For linear equations the set is one value, no value, or every value, so
 * comparing the sets is exact — no sampling, no floating point.
 */
export function solutionSetsEqual(e1, e2) {
  const s1 = e1.solve();
  const s2 = e2.solve();
  if (s1.type !== s2.type) return false;
  if (s1.type === 'unique') return s1.value.equals(s2.value);
  return true;
}

export function areEquivalent(e1, e2) {
  return solutionSetsEqual(e1, e2);
}

/**
 * Physical balance of a scale for a known value of x: what each plate
 * "weighs" when every x block weighs the solution. Used to tilt the beam
 * when a proposed step breaks equality.
 */
export function balanceAt(equation, x) {
  const { left, right } = equation.evaluate(Rational.from(x));
  const diff = left.sub(right);
  return { left, right, diff, balanced: diff.isZero() };
}

/**
 * Index of the first transition (step i → step i+1) that is not an
 * equivalence, or -1 when every step is equivalent to the one before.
 */
export function firstBrokenTransition(equations) {
  for (let i = 0; i < equations.length - 1; i++) {
    if (!areEquivalent(equations[i], equations[i + 1])) return i;
  }
  return -1;
}

/** Every transition that is not an equivalence. */
export function brokenTransitions(equations) {
  const broken = [];
  for (let i = 0; i < equations.length - 1; i++) {
    if (!areEquivalent(equations[i], equations[i + 1])) broken.push(i);
  }
  return broken;
}
