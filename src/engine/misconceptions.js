/**
 * Deterministic misconception detection.
 *
 * Every tag is derived from what the player actually did in one attempted
 * step; nothing is inferred about their reasoning beyond that. A tag means
 * "this step is evidence of X", and a single tag is weak evidence: the app
 * only reacts after the same tag has appeared several times.
 */

export const TAGS = {
  'one-side': {
    name: 'Changing only one side',
    offer: 'You have changed only one side of the equation several times. Would you like to practice preserving equality?',
    concept: 'An equation is a balance. Whatever you do to one side, you must do to the other, or the scale tips and the two sides are no longer equal.',
    level: 3,
  },
  'wrong-inverse': {
    name: 'Using the same operation instead of its inverse',
    offer: 'Several times you used the same operation again instead of undoing it. Would you like to practice inverse operations?',
    concept: 'To undo adding, subtract. To undo subtracting, add. To undo multiplying, divide. Repeating the operation makes the number bigger instead of cancelling it.',
    level: 3,
  },
  'divide-zero': {
    name: 'Dividing by zero',
    offer: 'You have tried to divide by zero more than once. Would you like a short practice on division?',
    concept: 'Division by zero is undefined: no number multiplied by zero gives anything except zero, so there is nothing to divide into.',
    level: 2,
  },
  'multiply-zero': {
    name: 'Multiplying by zero',
    offer: 'You have multiplied by zero more than once. Would you like a short practice on multiplying and dividing?',
    concept: 'Multiplying both sides by zero makes both sides zero. The scale stays level, but the equation no longer tells you anything about x.',
    level: 2,
  },
  'variable-terms': {
    name: 'Working with x terms',
    offer: 'Moving x terms has been tricky a few times. Would you like to practice equations with x on both sides?',
    concept: 'x terms can be added or subtracted just like numbers. To gather them, subtract the smaller x term from both sides.',
    level: 5,
  },
};

/** Occurrences of one tag before the app offers practice. */
export const OFFER_THRESHOLD = 3;

const abs = (r) => r.abs();

/**
 * Tag for one attempted step, or null when the step gives no evidence.
 *   before    the Equation before the step
 *   operation the structured operation
 *   result    evaluateStep(...)
 */
export function classifyStep(before, operation, result) {
  if (!result) return null;
  if (result.status === 'blocked') return result.reason === 'divide-zero' ? 'divide-zero' : null;
  if (result.reason === 'multiply-zero') return 'multiply-zero';
  if (result.reason === 'one-side') return 'one-side';
  if (result.status !== 'valid' || (operation.side ?? 'both') !== 'both' || !result.after) return null;

  const after = result.after;
  const { type, value, term = 'const' } = operation;
  const xOnLeft = !before.a.isZero() && before.c.isZero();
  const xOnRight = before.a.isZero() && !before.c.isZero();

  // Constant step that grows the constant beside x by the very amount the
  // player was presumably trying to remove.
  if (term === 'const' && (type === 'add' || type === 'subtract') && (xOnLeft || xOnRight)) {
    const b0 = xOnLeft ? before.b : before.d;
    const b1 = xOnLeft ? after.b : after.d;
    if (!b0.isZero() && abs(value).equals(abs(b0)) && abs(b1).compare(abs(b0)) > 0) return 'wrong-inverse';
  }
  // Multiplying by the coefficient of x instead of dividing by it.
  if (type === 'multiply' && (xOnLeft || xOnRight)) {
    const a0 = xOnLeft ? before.a : before.c;
    const a1 = xOnLeft ? after.a : after.c;
    if (!a0.isOne() && !a0.isZero() && value.equals(a0) && abs(a1).compare(abs(a0)) > 0) return 'wrong-inverse';
  }
  // Adding an x term when x terms are on both sides: they grow instead of gathering.
  if (term === 'x' && type === 'add' && !before.a.isZero() && !before.c.isZero()) {
    const smaller = abs(before.a).compare(abs(before.c)) < 0 ? abs(before.a) : abs(before.c);
    if (abs(value).equals(smaller)) return 'variable-terms';
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Aggregation over stored records                                      */
/* ------------------------------------------------------------------ */

/**
 * records: { counts: {tag: n}, offered: {tag: countWhenOffered}, trials: [{ id, tags: [] }] }
 * Returns the tag to offer practice for, or null.
 */
export function pendingOffer(records) {
  let best = null;
  for (const [tag, n] of Object.entries(records.counts ?? {})) {
    if (!TAGS[tag]) continue;
    const last = records.offered?.[tag] ?? 0;
    const due = n >= OFFER_THRESHOLD && n - last >= OFFER_THRESHOLD;
    if (due && (!best || n > records.counts[best])) best = tag;
  }
  return best;
}

/**
 * Honest change over completed trials: how many of the earlier trials versus
 * the later trials contained the tag. Needs at least 2×window trials; a
 * smaller sample is reported as "not enough trials yet", never as a trend.
 */
export function trend(records, tag, window = 4) {
  const trials = records.trials ?? [];
  if (trials.length < window * 2) return { enough: false, trials: trials.length, need: window * 2 };
  const early = trials.slice(0, window);
  const late = trials.slice(-window);
  const has = (t) => t.tags.includes(tag);
  return { enough: true, window, early: early.filter(has).length, late: late.filter(has).length };
}
