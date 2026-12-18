import { Equation } from '../engine/equation.js';
import { Rational } from '../engine/rational.js';

/**
 * Balance Lab challenges. Each one lists its intended solution; the unit
 * tests check that every equation really has exactly that solution.
 */
const RAW = [
  // Level 1 — one step, add or subtract
  ['L1-01', 1, 'x + 3 = 8', 5],
  ['L1-02', 1, 'x + 5 = 12', 7],
  ['L1-03', 1, 'x + 9 = 15', 6],
  ['L1-04', 1, 'x + 4 = 11', 7],
  ['L1-05', 1, 'x + 12 = 20', 8],
  // Level 2 — one step, divide
  ['L2-01', 2, '3x = 15', 5],
  ['L2-02', 2, '2x = 12', 6],
  ['L2-03', 2, '4x = 20', 5],
  ['L2-04', 2, '5x = 35', 7],
  // Level 3 — two steps
  ['L3-01', 3, '2x + 6 = 14', 4],
  ['L3-02', 3, '3x + 4 = 19', 5],
  ['L3-03', 3, '4x + 2 = 18', 4],
  ['L3-04', 3, '2x + 9 = 21', 6],
  ['L3-05', 3, '5x + 3 = 23', 4],
  // Level 4 — two steps with subtraction (symbolic view for negatives)
  ['L4-01', 4, '4x - 7 = 13', 5],
  ['L4-02', 4, '3x - 5 = 10', 5],
  ['L4-03', 4, '2x - 9 = 3', 6],
  ['L4-04', 4, '6x - 4 = 20', 4],
  // Level 5 — variables on both sides
  ['L5-01', 5, '3x + 4 = x + 12', 4],
  ['L5-02', 5, '5x + 2 = 2x + 14', 4],
  ['L5-03', 5, '4x + 1 = x + 16', 5],
  ['L5-04', 5, '6x + 3 = 2x + 19', 4],
  ['L5-05', 5, '7x - 5 = 3x + 11', 4],
  ['L5-06', 5, '2x + 15 = 5x + 3', 4],
];

export const CHALLENGES = RAW.map(([id, level, text, solution], index) => ({
  id,
  index,
  level,
  text,
  equation: Equation.parse(text),
  solution: new Rational(solution),
}));

export const LEVEL_NAMES = {
  1: 'Add & subtract',
  2: 'Divide',
  3: 'Two steps',
  4: 'Negatives',
  5: 'Both sides',
};

export function challengeById(id) {
  return CHALLENGES.find((c) => c.id === id) ?? null;
}

export function nextChallenge(id) {
  const i = CHALLENGES.findIndex((c) => c.id === id);
  return i >= 0 && i < CHALLENGES.length - 1 ? CHALLENGES[i + 1] : null;
}

/** The equation shown on the home screen hero. */
export const HERO = {
  equation: Equation.parse('2x + 6 = 14'),
  solution: new Rational(4),
};
