import { Equation } from '../engine/equation.js';
import { solvePath } from '../engine/solver.js';
import { op, REWRITES } from '../engine/transformations.js';
import { operationLabel } from '../engine/narration.js';
import { createRng } from '../engine/generator.js';

/**
 * Echo Mode tracks. Every timeline is produced by the solver, so each step
 * carries real operation metadata rather than hand-written descriptions.
 */
const SOURCES = [
  '4x + 8 = 24',
  '2x + 6 = 14',
  '3x - 5 = 16',
  '5x + 2 = 2x + 14',
  '3(x + 2) = 21',
  'x/2 + 3 = 7',
  '2x + 15 = 5x + 3',
  '4x + 2x + 3 = 27',
];

export const ECHO_TRACKS = SOURCES.map((text, index) => {
  const equation = Equation.parse(text);
  return { id: `E${String(index + 1).padStart(2, '0')}`, text, steps: solvePath(equation) };
});

/**
 * Multiple-choice options for "which operation happened?". The distractors
 * reuse the same amount with the other three operations, so the student has
 * to listen to how the equation changed, not just which number was used.
 */
export function quizOptions(operation, seed) {
  if (REWRITES.includes(operation.type)) return null;
  const types = ['add', 'subtract', 'multiply', 'divide'];
  const options = types
    .filter((t) => operation.term !== 'x' || t === 'add' || t === 'subtract' || t === operation.type)
    .map((type) => op(type, operation.value, { term: operation.term, side: 'both' }));
  if (operation.term === 'x') {
    options.push(op(operation.type, operation.value, { side: 'both' }));
    options.push(op(operation.type === 'add' ? 'subtract' : 'add', operation.value, { side: 'both' }));
  }
  const rng = createRng(seed);
  const shuffled = options
    .map((o) => ({ o, k: rng() }))
    .sort((p, q) => p.k - q.k)
    .map(({ o }) => o);
  return shuffled.map((o) => ({
    op: o,
    label: operationLabel(o),
    correct: o.type === operation.type && o.term === operation.term && o.value.equals(operation.value),
  }));
}

/** All quiz-able transitions across tracks, flattened. */
export const ECHO_QUIZ = ECHO_TRACKS.flatMap((track) =>
  track.steps.slice(1)
    .map((step, i) => ({ track, from: track.steps[i].equation, to: step.equation, op: step.op }))
    .filter((q) => !REWRITES.includes(q.op.type)),
);
