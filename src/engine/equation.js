import { Rational, ZERO, ONE } from './rational.js';

/**
 * A linear equation in one variable, x.
 *
 * Each side is a list of items:
 *   { kind: 'x', coef: Rational }          e.g. 3x
 *   { kind: 'const', value: Rational }     e.g. -7
 *   { kind: 'group', factor: Rational, items: [x/const items] }   e.g. 2(x + 3)
 *
 * The item list is what students see. Mathematically every side reduces to
 * a·x + b, so the whole equation is ax + b = cx + d. Transformations always
 * produce the simplified (canonical) form; unsimplified forms only appear in
 * authored content such as Detective cases ("4x + 2x + 3 = 15").
 */

export const xTerm = (coef) => ({ kind: 'x', coef: Rational.from(coef) });
export const constTerm = (value) => ({ kind: 'const', value: Rational.from(value) });

/** Reduce a list of items to { a, b } meaning a·x + b. */
export function reduceSide(items) {
  let a = ZERO;
  let b = ZERO;
  for (const item of items) {
    if (item.kind === 'x') a = a.add(item.coef);
    else if (item.kind === 'const') b = b.add(item.value);
    else if (item.kind === 'group') {
      const inner = reduceSide(item.items);
      a = a.add(inner.a.mul(item.factor));
      b = b.add(inner.b.mul(item.factor));
    }
  }
  return { a, b };
}

/** Canonical item list for a·x + b. An empty side is written as 0. */
export function canonicalSide(a, b) {
  const items = [];
  if (!a.isZero()) items.push(xTerm(a));
  if (!b.isZero()) items.push(constTerm(b));
  if (items.length === 0) items.push(constTerm(ZERO));
  return items;
}

export class Equation {
  constructor(left, right) {
    this.left = left;
    this.right = right;
    const l = reduceSide(left);
    const r = reduceSide(right);
    this.a = l.a;
    this.b = l.b;
    this.c = r.a;
    this.d = r.b;
    Object.freeze(this);
  }

  /** ax + b = cx + d, in canonical form. */
  static fromCoefficients(a, b, c, d) {
    return new Equation(
      canonicalSide(Rational.from(a), Rational.from(b)),
      canonicalSide(Rational.from(c), Rational.from(d)),
    );
  }

  static parse(text) {
    return parseEquation(text);
  }

  side(name) {
    return name === 'left' ? { a: this.a, b: this.b } : { a: this.c, b: this.d };
  }

  /** The same equation written in simplified form. */
  simplified() {
    return Equation.fromCoefficients(this.a, this.b, this.c, this.d);
  }

  /** True when the displayed items already are the simplified form. */
  isCanonical() {
    return sameItems(this.left, canonicalSide(this.a, this.b))
      && sameItems(this.right, canonicalSide(this.c, this.d));
  }

  hasGroups() {
    return [...this.left, ...this.right].some((i) => i.kind === 'group');
  }

  /** Value of each side when x takes the given value. */
  evaluate(x) {
    x = Rational.from(x);
    return {
      left: this.a.mul(x).add(this.b),
      right: this.c.mul(x).add(this.d),
    };
  }

  /** Is the equation true for this value of x? */
  isSatisfiedBy(x) {
    const { left, right } = this.evaluate(x);
    return left.equals(right);
  }

  /**
   * Solution set. ax + b = cx + d  ⇔  (a − c)x = d − b.
   *   unique: exactly one x;  none: contradiction;  all: identity.
   */
  solve() {
    const A = this.a.sub(this.c);
    const B = this.d.sub(this.b);
    if (!A.isZero()) return { type: 'unique', value: B.div(A) };
    return B.isZero() ? { type: 'all' } : { type: 'none' };
  }

  /**
   * Is the variable isolated? True for "x = k" or "k = x" written in
   * simplified form, which is what a finished solution looks like.
   */
  isolated() {
    if (!this.isCanonical()) return null;
    if (this.a.isOne() && this.b.isZero() && this.c.isZero()) {
      return { side: 'left', value: this.d };
    }
    if (this.c.isOne() && this.d.isZero() && this.a.isZero()) {
      return { side: 'right', value: this.b };
    }
    return null;
  }

  /** Same displayed form (not just equivalent). */
  sameForm(other) {
    return sameItems(this.left, other.left) && sameItems(this.right, other.right);
  }

  /** Same simplified coefficients. */
  sameCoefficients(other) {
    return this.a.equals(other.a) && this.b.equals(other.b)
      && this.c.equals(other.c) && this.d.equals(other.d);
  }

  toString() {
    return `${sideToPlain(this.left)} = ${sideToPlain(this.right)}`;
  }

  toLatex() {
    return `${sideToLatex(this.left)} = ${sideToLatex(this.right)}`;
  }

  /** Display tokens for a side, used to render and highlight single terms. */
  tokens(sideName) {
    return sideTokens(sideName === 'left' ? this.left : this.right);
  }
}

function sameItem(p, q) {
  if (p.kind !== q.kind) return false;
  if (p.kind === 'x') return p.coef.equals(q.coef);
  if (p.kind === 'const') return p.value.equals(q.value);
  return p.factor.equals(q.factor) && sameItems(p.items, q.items);
}

function sameItems(p, q) {
  return p.length === q.length && p.every((item, i) => sameItem(item, q[i]));
}

/* ------------------------------------------------------------------ */
/* Formatting                                                           */
/* ------------------------------------------------------------------ */

function coefLatex(coef) {
  if (coef.isOne()) return 'x';
  if (coef.equals(ONE.neg())) return '-x';
  return `${coef.toLatex()}x`;
}

function coefPlain(coef) {
  if (coef.isOne()) return 'x';
  if (coef.equals(ONE.neg())) return '-x';
  if (!coef.isInteger()) return `(${coef.toString()})x`;
  return `${coef.toString()}x`;
}

function itemValue(item) {
  return item.kind === 'x' ? item.coef : item.kind === 'const' ? item.value : item.factor;
}

function withValue(item, value) {
  if (item.kind === 'x') return { ...item, coef: value };
  if (item.kind === 'const') return { ...item, value };
  return { ...item, factor: value };
}

function groupLatex(item) {
  const inner = sideToLatex(item.items);
  const f = item.factor;
  const prefix = f.isOne() ? '' : f.equals(ONE.neg()) ? '-' : f.toLatex();
  return `${prefix}\\left(${inner}\\right)`;
}

function groupPlain(item) {
  const inner = sideToPlain(item.items);
  const f = item.factor;
  const prefix = f.isOne() ? '' : f.equals(ONE.neg()) ? '-' : f.isInteger() ? f.toString() : `(${f})`;
  return `${prefix}(${inner})`;
}

function itemLatex(item) {
  if (item.kind === 'x') return coefLatex(item.coef);
  if (item.kind === 'const') return item.value.toLatex();
  return groupLatex(item);
}

function itemPlain(item) {
  if (item.kind === 'x') return coefPlain(item.coef);
  if (item.kind === 'const') return item.value.toString();
  return groupPlain(item);
}

/**
 * Tokens: [{ index, kind, op, latex, plain }]. The first token carries its
 * own sign; later tokens show "+" or "−" and the absolute value.
 */
export function sideTokens(items) {
  return items.map((item, index) => {
    const value = itemValue(item);
    if (index === 0) {
      return { index, kind: item.kind, op: null, latex: itemLatex(item), plain: itemPlain(item), item };
    }
    const negative = value.isNegative();
    const shown = negative ? withValue(item, value.neg()) : item;
    return {
      index,
      kind: item.kind,
      op: negative ? '-' : '+',
      latex: itemLatex(shown),
      plain: itemPlain(shown),
      item,
    };
  });
}

export function sideToLatex(items) {
  return sideTokens(items)
    .map((t) => (t.op ? ` ${t.op} ${t.latex}` : t.latex))
    .join('');
}

export function sideToPlain(items) {
  return sideTokens(items)
    .map((t) => (t.op ? ` ${t.op} ${t.plain}` : t.plain))
    .join('');
}

/** Short text for a·x + b, e.g. "2x + 6". */
export function expressionToPlain(a, b) {
  return sideToPlain(canonicalSide(Rational.from(a), Rational.from(b)));
}

/* ------------------------------------------------------------------ */
/* Parser (recursive descent, no eval)                                 */
/* ------------------------------------------------------------------ */

function tokenize(text) {
  const src = text.replace(/−/g, '-').replace(/\s+/g, '');
  const tokens = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (/\d/.test(ch)) {
      let j = i;
      while (j < src.length && /\d/.test(src[j])) j++;
      tokens.push({ t: 'num', v: Number(src.slice(i, j)) });
      i = j;
    } else if (ch === 'x' || ch === 'X') {
      tokens.push({ t: 'x' });
      i++;
    } else if ('+-()/='.includes(ch)) {
      tokens.push({ t: ch });
      i++;
    } else {
      throw new SyntaxError(`Unexpected character "${ch}".`);
    }
  }
  return tokens;
}

class Parser {
  constructor(tokens) {
    this.tokens = tokens;
    this.pos = 0;
  }

  peek(offset = 0) {
    return this.tokens[this.pos + offset];
  }

  is(type, offset = 0) {
    return this.peek(offset)?.t === type;
  }

  take(type) {
    const tok = this.peek();
    if (!tok || tok.t !== type) throw new SyntaxError(`Expected ${type}.`);
    this.pos++;
    return tok;
  }

  /** number ('/' number)?  — a fraction only binds tightly between numbers. */
  number() {
    const n = this.take('num').v;
    if (this.is('/') && this.is('num', 1)) {
      this.pos++;
      const d = this.take('num').v;
      if (d === 0) throw new SyntaxError('Division by zero.');
      return new Rational(n, d);
    }
    return new Rational(n, 1);
  }

  side(allowGroups = true) {
    const items = [];
    let first = true;
    while (true) {
      let sign = ONE;
      if (this.is('+') || this.is('-')) {
        if (this.take(this.peek().t).t === '-') sign = sign.neg();
      } else if (!first) {
        break;
      }
      items.push(this.term(sign, allowGroups));
      first = false;
      if (!this.is('+') && !this.is('-')) break;
    }
    return items;
  }

  term(sign, allowGroups) {
    let coef = null;
    if (this.is('num')) coef = this.number();
    if (this.is('x')) {
      this.pos++;
      let k = coef ?? ONE;
      if (this.is('/') && this.is('num', 1)) {
        this.pos++;
        const d = this.take('num').v;
        if (d === 0) throw new SyntaxError('Division by zero.');
        k = k.div(new Rational(d));
      }
      return xTerm(k.mul(sign));
    }
    if (this.is('(')) {
      if (!allowGroups) throw new SyntaxError('Nested parentheses are not supported.');
      this.pos++;
      const items = this.side(false);
      this.take(')');
      return { kind: 'group', factor: (coef ?? ONE).mul(sign), items };
    }
    if (coef === null) throw new SyntaxError('Expected a number or x.');
    return constTerm(coef.mul(sign));
  }
}

export function parseEquation(text) {
  const tokens = tokenize(text);
  const eqAt = tokens.findIndex((t) => t.t === '=');
  if (eqAt < 0 || tokens.filter((t) => t.t === '=').length !== 1) {
    throw new SyntaxError('An equation needs exactly one equals sign.');
  }
  const leftP = new Parser(tokens.slice(0, eqAt));
  const left = leftP.side();
  if (leftP.pos !== leftP.tokens.length) throw new SyntaxError('Could not read the left side.');
  const rightP = new Parser(tokens.slice(eqAt + 1));
  const right = rightP.side();
  if (rightP.pos !== rightP.tokens.length) throw new SyntaxError('Could not read the right side.');
  return new Equation(left, right);
}
