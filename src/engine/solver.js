import { op, applyOperation, normalizeOperation } from './transformations.js';
import { Rational } from './rational.js';

/**
 * A deterministic step-by-step solver that mirrors how the strategy is
 * taught: rewrite → gather x terms on one side → remove the constant next to
 * x → divide (or multiply by the reciprocal) to isolate x.
 *
 * Used for hints, Echo Mode timelines, "replay solution" and to measure the
 * minimum number of steps for a challenge.
 */
export function nextStep(equation) {
  if (!equation.isCanonical()) {
    return equation.hasGroups() ? op('distribute') : op('combine');
  }
  if (equation.solve().type !== 'unique' || equation.isolated()) return null;

  const { a, b, c, d } = equation;

  if (!a.isZero() && !c.isZero()) {
    // Gather x terms on the side with the larger coefficient, which keeps
    // the remaining coefficient positive.
    const remove = a.compare(c) > 0 ? c : a;
    return normalizeOperation(op('subtract', remove, { term: 'x' }));
  }

  const xOnLeft = !a.isZero();
  const k = xOnLeft ? a : c;
  const m = xOnLeft ? b : d;

  if (!m.isZero()) return normalizeOperation(op('subtract', m));
  if (k.isInteger()) return op('divide', k);
  return op('multiply', new Rational(k.d, k.n));
}

export function solvePath(equation, maxSteps = 12) {
  const steps = [{ equation, op: null }];
  let current = equation;
  for (let i = 0; i < maxSteps; i++) {
    const step = nextStep(current);
    if (!step) break;
    current = applyOperation(current, step);
    steps.push({ equation: current, op: step });
  }
  return steps;
}

/** Number of transformations the reference solver needs. */
export function minimumSteps(equation) {
  return solvePath(equation).length - 1;
}
