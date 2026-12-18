import { Rational } from './rational.js';
import { sideTokens, canonicalSide } from './equation.js';

/**
 * Spoken mathematics. Everything is generated from structured data:
 * numbers become words, terms become phrases, and operations become
 * sentences. Nothing is parsed back out of display strings.
 */

const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine',
  'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen',
  'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const SCALES = [[1e9, 'billion'], [1e6, 'million'], [1e3, 'thousand']];

/** 42 → "forty-two", -7 → "negative seven". */
export function integerToWords(n) {
  if (!Number.isInteger(n)) throw new TypeError('Expected an integer.');
  if (n < 0) return `negative ${integerToWords(-n)}`;
  if (n < 20) return ONES[n];
  if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? `-${ONES[n % 10]}` : '');
  if (n < 1000) {
    const rest = n % 100;
    return `${ONES[Math.floor(n / 100)]} hundred${rest ? ` ${integerToWords(rest)}` : ''}`;
  }
  for (const [size, word] of SCALES) {
    if (n >= size) {
      const rest = n % size;
      return `${integerToWords(Math.floor(n / size))} ${word}${rest ? ` ${integerToWords(rest)}` : ''}`;
    }
  }
  return String(n);
}

const ORDINAL_IRREGULAR = {
  one: 'first', two: 'second', three: 'third', five: 'fifth', eight: 'eighth',
  nine: 'ninth', twelve: 'twelfth',
};

/** 3 → "third", 20 → "twentieth", 21 → "twenty-first". */
export function ordinalWord(n) {
  const words = integerToWords(n);
  const parts = words.split(/([ -])/);
  const last = parts.pop();
  let ord;
  if (ORDINAL_IRREGULAR[last]) ord = ORDINAL_IRREGULAR[last];
  else if (last.endsWith('y')) ord = `${last.slice(0, -1)}ieth`;
  else ord = `${last}th`;
  return parts.join('') + ord;
}

function denominatorWord(d, plural) {
  if (d === 2) return plural ? 'halves' : 'half';
  if (d === 4) return plural ? 'fourths' : 'fourth';
  const ord = ordinalWord(d);
  return plural ? `${ord}s` : ord;
}

/** 1/2 → "one half", -3/4 → "negative three fourths", 5 → "five". */
export function rationalToWords(value) {
  const r = Rational.from(value);
  if (r.isInteger()) return integerToWords(r.n);
  const sign = r.isNegative() ? 'negative ' : '';
  const num = Math.abs(r.n);
  return `${sign}${integerToWords(num)} ${denominatorWord(r.d, num !== 1)}`;
}

/** Coefficient phrase for an x term: 1 → "x", -1 → "negative x", 2 → "two x". */
export function xTermWords(coef) {
  const c = Rational.from(coef);
  if (c.isOne()) return 'x';
  if (c.equals(new Rational(-1))) return 'negative x';
  return `${rationalToWords(c)} x`;
}

function itemWords(item) {
  if (item.kind === 'x') return xTermWords(item.coef);
  if (item.kind === 'const') return rationalToWords(item.value);
  const inner = sideWordsFromItems(item.items);
  const f = item.factor;
  if (f.isOne()) return `the quantity ${inner}`;
  if (f.equals(new Rational(-1))) return `the negative of the quantity ${inner}`;
  return `${rationalToWords(f)} times the quantity ${inner}`;
}

export function sideWordsFromItems(items) {
  return sideTokens(items)
    .map((t) => {
      if (!t.op) return itemWords(t.item);
      const value = t.item.kind === 'x' ? t.item.coef : t.item.kind === 'const' ? t.item.value : t.item.factor;
      const abs = value.abs();
      const shown = t.item.kind === 'x' ? { ...t.item, coef: abs }
        : t.item.kind === 'const' ? { ...t.item, value: abs } : { ...t.item, factor: abs };
      return `${t.op === '-' ? 'minus' : 'plus'} ${itemWords(shown)}`;
    })
    .join(' ');
}

export function expressionWords(a, b) {
  return sideWordsFromItems(canonicalSide(Rational.from(a), Rational.from(b)));
}

/** "Two x plus six equals fourteen." (no trailing period) */
export function equationToWords(equation) {
  return `${sideWordsFromItems(equation.left)} equals ${sideWordsFromItems(equation.right)}`;
}

export function capitalize(text) {
  return text ? text[0].toUpperCase() + text.slice(1) : text;
}

export function sentence(text) {
  const t = capitalize(text.trim());
  return /[.!?]$/.test(t) ? t : `${t}.`;
}

/* ------------------------------------------------------------------ */
/* Operations                                                           */
/* ------------------------------------------------------------------ */

/** The amount an operation uses, as words: "six", "three x". */
export function operandWords(operation) {
  return operation.term === 'x' ? xTermWords(operation.value) : rationalToWords(operation.value);
}

function sidePhrase(side) {
  if (side === 'left') return 'the left side only';
  if (side === 'right') return 'the right side only';
  return 'both sides';
}

/** What changed, in the past tense: "Six was subtracted from both sides." */
export function describeOperation(operation) {
  if (operation.type === 'distribute') return 'The factor was distributed across the parentheses.';
  if (operation.type === 'combine') return 'Like terms were combined.';
  const amount = operandWords(operation);
  const where = sidePhrase(operation.side ?? 'both');
  switch (operation.type) {
    case 'add': return sentence(`${amount} was added to ${where}`);
    case 'subtract': return sentence(`${amount} was subtracted from ${where}`);
    case 'multiply': return sentence(`${capitalize(where)} ${operation.side === 'both' || !operation.side ? 'were' : 'was'} multiplied by ${amount}`);
    case 'divide': return sentence(`${capitalize(where)} ${operation.side === 'both' || !operation.side ? 'were' : 'was'} divided by ${amount}`);
    default: return '';
  }
}

/** Imperative label for buttons and hints: "Subtract 6 from both sides". */
export function operationLabel(operation, { short = false } = {}) {
  if (operation.type === 'distribute') return 'Distribute';
  if (operation.type === 'combine') return 'Combine like terms';
  const v = operation.term === 'x'
    ? (operation.value.isOne() ? 'x' : `${operation.value.toDisplay()}x`)
    : operation.value.toDisplay();
  const where = operation.side === 'left' ? 'the left side' : operation.side === 'right' ? 'the right side' : 'both sides';
  if (short) {
    const sym = { add: '+', subtract: '−', multiply: '×', divide: '÷' }[operation.type];
    const suffix = operation.side === 'left' ? ' left' : operation.side === 'right' ? ' right' : ' both sides';
    return `${sym}${v}${suffix}`;
  }
  switch (operation.type) {
    case 'add': return `Add ${v} to ${where}`;
    case 'subtract': return `Subtract ${v} from ${where}`;
    case 'multiply': return `Multiply ${where} by ${v}`;
    case 'divide': return `Divide ${where} by ${v}`;
    default: return '';
  }
}

/** Spoken imperative: "subtract six from both sides". */
export function operationInstructionWords(operation) {
  if (operation.type === 'distribute') return 'distribute the factor across the parentheses';
  if (operation.type === 'combine') return 'combine like terms';
  const amount = operandWords(operation);
  const where = operation.side === 'left' ? 'the left side' : operation.side === 'right' ? 'the right side' : 'both sides';
  switch (operation.type) {
    case 'add': return `add ${amount} to ${where}`;
    case 'subtract': return `subtract ${amount} from ${where}`;
    case 'multiply': return `multiply ${where} by ${amount}`;
    case 'divide': return `divide ${where} by ${amount}`;
    default: return '';
  }
}

/**
 * Why the step works — the concept, generated from the operation and the
 * equation it was applied to.
 */
export function conceptExplanation(operation, before) {
  if (operation.type === 'distribute') {
    return 'Distributing multiplies every term inside the parentheses by the factor outside. The value of the side does not change, only how it is written.';
  }
  if (operation.type === 'combine') {
    return 'Combining like terms adds the coefficients of terms of the same kind. The side keeps the same value; it is just written more simply.';
  }
  const value = operation.value;
  const xOnLeft = before && !before.a.isZero() && before.c.isZero();
  const xOnRight = before && before.a.isZero() && !before.c.isZero();
  const xConst = xOnLeft ? before.b : xOnRight ? before.d : null;
  const xCoef = xOnLeft ? before.a : xOnRight ? before.c : null;

  if (operation.term === 'x') {
    return 'Adding or subtracting the same variable term on both sides keeps the equation balanced. It gathers all the x terms on one side so they can be combined.';
  }
  if (operation.type === 'add' || operation.type === 'subtract') {
    const signed = operation.type === 'add' ? value : value.neg();
    if (xConst && !xConst.isZero() && xConst.add(signed).isZero()) {
      return `${operation.type === 'add' ? 'Adding' : 'Subtracting'} the same number on both sides preserves equality. It cancels the constant ${operation.type === 'add' ? 'that was subtracted from' : 'next to'} the x term, so the variable is closer to being alone.`;
    }
    return `${operation.type === 'add' ? 'Adding' : 'Subtracting'} the same number on both sides preserves equality: both plates change by the same amount, so the scale stays level.`;
  }
  if (operation.type === 'divide') {
    if (xCoef && xCoef.equals(value)) {
      return 'Dividing both sides by the same nonzero number preserves equality. Dividing by the coefficient of x leaves exactly one x, which isolates the variable.';
    }
    return 'Dividing both sides by the same nonzero number preserves equality. Each side becomes the same fraction of what it was.';
  }
  if (operation.type === 'multiply') {
    if (xCoef && xCoef.mul(value).isOne()) {
      return 'Multiplying both sides by the reciprocal of the coefficient turns the coefficient into one, which isolates x. Any nonzero multiplier preserves equality.';
    }
    if (value.isZero()) {
      return 'Multiplying by zero makes both sides zero. The result is always true, so it erases the information about x.';
    }
    return 'Multiplying both sides by the same nonzero number preserves equality. Both plates are scaled by the same factor.';
  }
  return '';
}

/* ------------------------------------------------------------------ */
/* Step feedback                                                        */
/* ------------------------------------------------------------------ */

/**
 * Spoken and written feedback for an evaluated step (see evaluateStep).
 * Returns { title, text, speech }.
 */
export function stepFeedback(result) {
  const { op: operation, after, before } = result;

  if (result.status === 'blocked') {
    if (result.reason === 'divide-zero') {
      return {
        title: 'Division by zero',
        text: 'Division by zero is undefined, so this step cannot be performed. The equation was not changed.',
      };
    }
    if (result.reason === 'missing-value') {
      return { title: 'Enter a number', text: 'Type a number for the operation first.' };
    }
    return { title: 'Not available', text: result.message || 'That operation is not available.' };
  }

  const changed = describeOperation(operation);
  const now = sentence(equationToWords(after));

  if (result.status === 'valid') {
    if (result.reason === 'no-change') {
      return { title: 'No change', text: `${changed} That leaves every term exactly as it was. ${now}` };
    }
    if (result.reason === 'rewrite') {
      return { title: 'Rewritten', text: `${changed} ${now}` };
    }
    let text = `${changed} `;
    if (result.reason === 'one-side-special') {
      text += 'Changing only one side usually breaks equality, but here both sides equal zero at the solution, so the equation keeps the same solution. ';
    } else {
      text += 'The equation remains balanced. ';
    }
    if (result.isolated) {
      text += `The variable is isolated. X equals ${rationalToWords(result.isolated.value)}.`;
    } else {
      text += now;
    }
    return { title: result.isolated ? 'Solved' : 'Balanced', text };
  }

  // invalid
  if (result.reason === 'multiply-zero') {
    return {
      title: 'Information lost',
      text: `${changed} That turns the equation into ${equationToWords(after)}, which is true for every value of x. The scale still looks level, but the equation no longer tells us what x is. Try a nonzero number.`,
    };
  }
  if (result.reason === 'one-side') {
    const other = operation.side === 'left' ? 'right' : 'left';
    const verb = {
      add: `add ${operandWords(operation)} to the ${other} side as well`,
      subtract: `subtract ${operandWords(operation)} from the ${other} side as well`,
      multiply: `multiply the ${other} side by ${operandWords(operation)} as well`,
      divide: `divide the ${other} side by ${operandWords(operation)} as well`,
    }[operation.type];
    const verbPast = { add: 'added', subtract: 'subtracted', multiply: 'multiplied', divide: 'divided' }[operation.type];
    const prep = { add: `${operandWords(operation)} to`, subtract: `${operandWords(operation)} from`, multiply: '', divide: '' }[operation.type];
    const lead = operation.type === 'multiply' || operation.type === 'divide'
      ? `You ${verbPast} the ${operation.side} side only by ${operandWords(operation)}.`
      : `You ${verbPast} ${prep} the ${operation.side} side only.`;
    return {
      title: 'Out of balance',
      text: `${lead} The two sides are no longer equal, so the scale tips. To preserve equality, ${verb}.`,
      tilt: result.balance,
    };
  }
  return {
    title: 'Not equivalent',
    text: `${changed} The new equation, ${equationToWords(after)}, has a different solution than ${equationToWords(before)}. Try a different step.`,
  };
}

/** A short hint for the next step, from the reference solver's suggestion. */
export function hintText(suggestion, equation) {
  if (!suggestion) return 'The variable is already isolated.';
  if (suggestion.type === 'distribute') return 'Start by removing the parentheses: multiply each term inside by the factor outside.';
  if (suggestion.type === 'combine') return 'Combine like terms on each side first.';
  if (suggestion.term === 'x') {
    return 'There are x terms on both sides. Remove the smaller x term from both sides so all the x terms are together.';
  }
  if (suggestion.type === 'add' || suggestion.type === 'subtract') {
    return `The x term still has a constant next to it. Undo that constant on both sides: ${operationInstructionWords(suggestion)}.`;
  }
  if (suggestion.type === 'divide') {
    return `x is being multiplied by ${rationalToWords(suggestion.value)}. Undo the multiplication: divide both sides by ${rationalToWords(suggestion.value)}.`;
  }
  const coef = equation.a.isZero() ? equation.c : equation.a;
  return `x is being multiplied by ${rationalToWords(coef)}. Multiply both sides by its reciprocal, ${rationalToWords(suggestion.value)}.`;
}
