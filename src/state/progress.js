import { load, save, remove } from '../services/storage.js';

/**
 * Local learning record. Only real activity is stored — nothing is
 * pre-filled — and it never leaves the browser.
 */
const EMPTY = {
  solved: {}, // challengeId → { steps, minSteps, invalid, hints, level, at }
  detective: {}, // caseId → { firstTry, hints, at }
  blackout: { completed: 0, bestSteps: null, solvedIds: [] },
  echo: { correct: 0, answered: 0 },
  attempts: { valid: 0, invalid: 0 },
  concepts: [],
  achievements: {}, // id → timestamp
  last: null, // { path, label } of the last trial played
  // Evidence from real attempts only (see engine/misconceptions.js).
  insights: { counts: {}, offered: {}, trials: [], practice: {} },
};

export const ACHIEVEMENTS = [
  { id: 'first-balance', name: 'First Balance', description: 'Solve your first equation on the balance.' },
  { id: 'perfect', name: 'Perfect Transformation', description: 'Solve an equation in the fewest steps with no hints and no unbalanced attempts.' },
  { id: 'detective', name: 'Equation Detective', description: 'Close five Detective cases.' },
  { id: 'sound-solver', name: 'Sound Solver', description: 'Solve an equation in Blackout Mode.' },
  { id: 'echo-ear', name: 'Sharp Ear', description: 'Identify five transformations by ear in Echo Mode.' },
  { id: 'explorer', name: 'Algebra Explorer', description: 'Solve at least one equation at every level, 1 to 5.' },
];

export const CONCEPTS = {
  'inverse-add': 'Undo addition with subtraction',
  'inverse-subtract': 'Undo subtraction with addition',
  'inverse-multiply': 'Undo multiplication with division',
  'reciprocal': 'Multiply by a reciprocal',
  'collect-x': 'Collect variable terms',
  'one-side': 'Why one-sided changes break equality',
  'find-error': 'Find the first incorrect step',
  'distribute': 'Distribute a factor',
  'combine': 'Combine like terms',
};

let state = load('progress', EMPTY);
const listeners = new Set();

function commit() {
  save('progress', state);
  listeners.forEach((fn) => fn(state));
}

export function getProgress() {
  return state;
}

export function onProgressChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function unlock(id) {
  if (state.achievements[id]) return null;
  state.achievements[id] = Date.now();
  return ACHIEVEMENTS.find((a) => a.id === id);
}

/** Remember where to "Continue" from. */
export function setLastPlayed(path, label) {
  state.last = { path, label };
  save('progress', state);
}

/* ---- misconception evidence ---- */

export function recordTag(tag) {
  const ins = state.insights;
  ins.counts[tag] = (ins.counts[tag] ?? 0) + 1;
  commit();
}

/** Remember which mistake types occurred in a completed trial (last 40 kept). */
export function recordTrialTags(id, tags) {
  const ins = state.insights;
  ins.trials = [...ins.trials, { id, tags: [...tags] }].slice(-40);
  commit();
}

export function markOffered(tag) {
  const ins = state.insights;
  ins.offered[tag] = ins.counts[tag] ?? 0;
  commit();
}

/** A targeted practice trial finished; `clean` = the mistake did not occur in it. */
export function recordPractice(tag, clean) {
  const p = (state.insights.practice[tag] ??= { done: 0, clean: 0 });
  p.done++;
  if (clean) p.clean++;
  commit();
}

export function getInsights() {
  return state.insights;
}

export function learnConcept(id) {
  if (!CONCEPTS[id] || state.concepts.includes(id)) return;
  state.concepts = [...state.concepts, id];
  commit();
}

/** Concept learned from a valid operation, based on what it did. */
export function conceptForOperation(operation, before) {
  if (!operation) return null;
  if (operation.type === 'distribute') return 'distribute';
  if (operation.type === 'combine') return 'combine';
  if (operation.term === 'x') return 'collect-x';
  const xSideConst = !before.a.isZero() ? before.b : before.d;
  if (operation.type === 'subtract' && !xSideConst.isZero() && xSideConst.sign() > 0) return 'inverse-add';
  if (operation.type === 'add' && !xSideConst.isZero() && xSideConst.sign() < 0) return 'inverse-subtract';
  if (operation.type === 'divide') return 'inverse-multiply';
  if (operation.type === 'multiply' && !operation.value.isInteger()) return 'reciprocal';
  if (operation.type === 'multiply') {
    const coef = !before.a.isZero() ? before.a : before.c;
    if (coef.mul(operation.value).isOne()) return 'reciprocal';
  }
  return null;
}

export function recordAttempt(valid) {
  if (valid) state.attempts.valid++;
  else state.attempts.invalid++;
  commit();
}

/** Returns newly unlocked achievements. */
export function recordSolved({ id, level, steps, minSteps, invalid, hints }) {
  const prev = state.solved[id];
  const entry = { steps, minSteps, invalid, hints, level, at: Date.now() };
  if (!prev || steps < prev.steps || (steps === prev.steps && invalid < prev.invalid)) {
    state.solved[id] = entry;
  }
  const unlocked = [unlock('first-balance')];
  if (steps <= minSteps && invalid === 0 && hints === 0) unlocked.push(unlock('perfect'));
  const levels = new Set(Object.values(state.solved).map((s) => s.level));
  if ([1, 2, 3, 4, 5].every((l) => levels.has(l))) unlocked.push(unlock('explorer'));
  commit();
  return unlocked.filter(Boolean);
}

export function recordDetective({ id, firstTry, hints }) {
  if (!state.detective[id]) state.detective[id] = { firstTry, hints, at: Date.now() };
  if (!state.concepts.includes('find-error')) state.concepts = [...state.concepts, 'find-error'];
  const unlocked = [];
  if (Object.keys(state.detective).length >= 5) unlocked.push(unlock('detective'));
  commit();
  return unlocked.filter(Boolean);
}

export function recordBlackout({ id, steps }) {
  state.blackout.completed++;
  if (state.blackout.bestSteps == null || steps < state.blackout.bestSteps) state.blackout.bestSteps = steps;
  if (!state.blackout.solvedIds.includes(id)) state.blackout.solvedIds = [...state.blackout.solvedIds, id];
  const unlocked = [unlock('sound-solver')];
  commit();
  return unlocked.filter(Boolean);
}

export function recordEchoAnswer(correct) {
  state.echo.answered++;
  if (correct) state.echo.correct++;
  const unlocked = [];
  if (state.echo.correct >= 5) unlocked.push(unlock('echo-ear'));
  commit();
  return unlocked.filter(Boolean);
}

export function resetProgress() {
  remove('progress');
  state = structuredClone(EMPTY);
  commit();
}

/** Derived figures for the Progress page. */
export function summary() {
  const solvedList = Object.values(state.solved);
  const totalAttempts = state.attempts.valid + state.attempts.invalid;
  const levels = solvedList.map((s) => s.level);
  return {
    solved: solvedList.length,
    detective: Object.keys(state.detective).length,
    detectiveFirstTry: Object.values(state.detective).filter((d) => d.firstTry).length,
    blackout: state.blackout.completed,
    blackoutBest: state.blackout.bestSteps,
    echoCorrect: state.echo.correct,
    echoAnswered: state.echo.answered,
    accuracy: totalAttempts ? Math.round((state.attempts.valid / totalAttempts) * 100) : null,
    totalAttempts,
    // Highest level the learner has solved at least one equation in.
    currentLevel: levels.length ? Math.max(...levels) : 1,
    levelsSolved: [1, 2, 3, 4, 5].map((l) => levels.filter((x) => x === l).length),
    perfect: solvedList.filter((s) => s.steps <= s.minSteps && s.invalid === 0 && s.hints === 0).length,
  };
}
