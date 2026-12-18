import { Rational } from './rational.js';
import { Equation } from './equation.js';

/**
 * Deterministic equation generator. The same (level, seed) pair always
 * produces the same equation, and every equation is built backwards from a
 * chosen solution, so the answer is known exactly.
 */

/** mulberry32: small, fast, deterministic PRNG. */
export function createRng(seed) {
  let t = seed >>> 0;
  return function next() {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function int(rng, min, max) {
  return min + Math.floor(rng() * (max - min + 1));
}

export const LEVELS = [
  { level: 1, name: 'One step: add or subtract', pattern: 'x + b = d' },
  { level: 2, name: 'One step: divide', pattern: 'ax = d' },
  { level: 3, name: 'Two steps', pattern: 'ax + b = d' },
  { level: 4, name: 'Two steps with subtraction', pattern: 'ax − b = d' },
  { level: 5, name: 'Variables on both sides', pattern: 'ax + b = cx + d' },
];

function build(level, rng) {
  const s = int(rng, 2, 10);
  switch (level) {
    case 1: {
      const b = int(rng, 1, 12);
      return { eq: Equation.fromCoefficients(1, b, 0, s + b), s };
    }
    case 2: {
      const a = int(rng, 2, 9);
      return { eq: Equation.fromCoefficients(a, 0, 0, a * s), s };
    }
    case 3: {
      const a = int(rng, 2, 6);
      const b = int(rng, 1, 12);
      return { eq: Equation.fromCoefficients(a, b, 0, a * s + b), s };
    }
    case 4: {
      const a = int(rng, 2, 7);
      const b = int(rng, 1, Math.min(12, a * s - 1));
      return { eq: Equation.fromCoefficients(a, -b, 0, a * s - b), s };
    }
    case 5: {
      for (let tries = 0; tries < 50; tries++) {
        const a = int(rng, 2, 7);
        const c = int(rng, 1, 6);
        if (a === c) continue;
        const b = int(rng, 0, 12);
        const d = a * s + b - c * s;
        if (d < 1 || d > 40) continue;
        return { eq: Equation.fromCoefficients(a, b, c, d), s };
      }
      return { eq: Equation.fromCoefficients(3, 4, 1, 12), s: 4 };
    }
    default:
      throw new RangeError(`Unknown level ${level}.`);
  }
}

export function generateEquation(level, seed) {
  const rng = createRng(seed * 7919 + level * 104729);
  const { eq, s } = build(level, rng);
  return {
    id: `gen-${level}-${seed}`,
    level,
    equation: eq,
    solution: new Rational(s),
    generated: true,
  };
}
