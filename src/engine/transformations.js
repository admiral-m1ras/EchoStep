import { Rational } from './rational.js';
import { Equation } from './equation.js';
import { areEquivalent, balanceAt } from './validator.js';

/**
 * A transformation is plain structured data, never a string:
 *   { type: 'add' | 'subtract' | 'multiply' | 'divide', value: Rational,
 *     term: 'const' | 'x', side: 'both' | 'left' | 'right' }
 *   { type: 'distribute' } / { type: 'combine' }   (rewrite, same value)
 *
 * Narration, Echo Mode and Detective Mode all read this metadata, so the
 * explanation of a step is generated from what actually happened instead of
 * being guessed from text.
 */

export const OPERATIONS = ['add', 'subtract', 'multiply', 'divide'];
export const REWRITES = ['distribute', 'combine'];

export function op(type, value, { term = 'const', side = 'both' } = {}) {
  if (REWRITES.includes(type)) return { type };
  return { type, value: Rational.from(value), term, side };
}

export class OperationError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

function applyToSide(a, b, operation) {
  const { type, value, term } = operation;
  switch (type) {
    case 'add':
      return term === 'x' ? { a: a.add(value), b } : { a, b: b.add(value) };
    case 'subtract':
      return term === 'x' ? { a: a.sub(value), b } : { a, b: b.sub(value) };
    case 'multiply':
      return { a: a.mul(value), b: b.mul(value) };
    case 'divide':
      return { a: a.div(value), b: b.div(value) };
    default:
      throw new OperationError('unknown', `Unknown operation "${type}".`);
  }
}

/**
 * Apply a transformation and return the new (simplified) equation.
 * Throws OperationError for operations that are undefined.
 */
export function applyOperation(equation, operation) {
  if (REWRITES.includes(operation.type)) return equation.simplified();

  if (!OPERATIONS.includes(operation.type)) {
    throw new OperationError('unknown', `Unknown operation "${operation.type}".`);
  }
  if (!(operation.value instanceof Rational)) {
    throw new OperationError('missing-value', 'Enter a number first.');
  }
  if ((operation.type === 'multiply' || operation.type === 'divide') && operation.term === 'x') {
    throw new OperationError('x-multiply', 'Multiplying or dividing by x is not supported here.');
  }
  if (operation.type === 'divide' && operation.value.isZero()) {
    throw new OperationError('divide-zero', 'Division by zero is undefined.');
  }

  const side = operation.side ?? 'both';
  let { a, b } = equation.side('left');
  let { a: c, b: d } = equation.side('right');
  if (side === 'both' || side === 'left') ({ a, b } = applyToSide(a, b, operation));
  if (side === 'both' || side === 'right') ({ a: c, b: d } = applyToSide(c, d, operation));
  return Equation.fromCoefficients(a, b, c, d);
}

/** True when the operation leaves every side unchanged (add 0, multiply by 1, …). */
export function isIdentityOperation(operation) {
  if (REWRITES.includes(operation.type)) return false;
  const { type, value } = operation;
  if (type === 'add' || type === 'subtract') return value.isZero();
  return value.isOne();
}

/**
 * Evaluate a proposed step against the current equation and the known
 * solution. Nothing here mutates state: the caller decides whether to commit.
 *
 * status:
 *   valid    — equivalent equation; safe to commit
 *   invalid  — computable, but the solution set changed (preview only)
 *   blocked  — undefined operation (e.g. division by zero)
 *
 * reason:
 *   ok, no-change, rewrite, one-side-special, one-side, multiply-zero,
 *   divide-zero, missing-value, x-multiply, broken
 */
export function evaluateStep(equation, operation, { solution } = {}) {
  try {
    return evaluateExact(equation, operation, solution);
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    return { status: 'blocked', reason: 'range', op: operation, before: equation, after: null,
      message: 'That step exceeds the exact number range. Try smaller numbers or undo the previous step.' };
  }
}

function evaluateExact(equation, operation, solution) {
  const known = solution ?? equation.solve().value;
  let after;
  try {
    after = applyOperation(equation, operation);
  } catch (err) {
    if (err instanceof OperationError) {
      return { status: 'blocked', reason: err.code, op: operation, before: equation, after: null, message: err.message };
    }
    throw err;
  }

  const equivalent = areEquivalent(equation, after);
  const balance = known ? balanceAt(after, known) : null;
  const side = operation.side ?? 'both';
  const base = { op: operation, before: equation, after, equivalent, balance, isolated: after.isolated() };

  if (REWRITES.includes(operation.type)) {
    return { ...base, status: equivalent ? 'valid' : 'invalid', reason: equivalent ? 'rewrite' : 'broken' };
  }
  if (operation.type === 'multiply' && operation.value.isZero()) {
    // 0 = 0 is "balanced" but erases all information about x.
    return { ...base, status: equivalent ? 'valid' : 'invalid', reason: equivalent ? 'ok' : 'multiply-zero' };
  }
  if (isIdentityOperation(operation)) {
    return { ...base, status: 'valid', reason: 'no-change' };
  }
  if (equivalent) {
    return { ...base, status: 'valid', reason: side === 'both' ? 'ok' : 'one-side-special' };
  }
  return { ...base, status: 'invalid', reason: side === 'both' ? 'broken' : 'one-side' };
}

/** The operation that undoes a both-sides operation. */
export function inverseOperation(operation) {
  const inverse = { add: 'subtract', subtract: 'add', multiply: 'divide', divide: 'multiply' };
  return { ...operation, type: inverse[operation.type] };
}

/** Same operation with the value written positively, e.g. "add −3" → "subtract 3". */
export function normalizeOperation(operation) {
  if (REWRITES.includes(operation.type) || !operation.value.isNegative()) return operation;
  if (operation.type === 'add') return { ...operation, type: 'subtract', value: operation.value.neg() };
  if (operation.type === 'subtract') return { ...operation, type: 'add', value: operation.value.neg() };
  return operation;
}

export function operationsEqual(p, q) {
  if (!p || !q || p.type !== q.type) return false;
  if (REWRITES.includes(p.type)) return true;
  return p.value.equals(q.value) && (p.term ?? 'const') === (q.term ?? 'const') && (p.side ?? 'both') === (q.side ?? 'both');
}

