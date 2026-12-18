/**
 * Exact rational arithmetic. Every value is stored as a reduced fraction
 * n/d with d > 0, so 6/4 and 3/2 are the same object shape and equality is
 * a plain comparison of numerator and denominator.
 *
 * Integers are kept as JS numbers; values in this app stay far below 2^53,
 * and every operation checks for unsafe results before returning them.
 */

function gcd(a, b) {
  a = Math.abs(a);
  b = Math.abs(b);
  while (b) [a, b] = [b, a % b];
  return a || 1;
}

function assertSafe(n) {
  if (!Number.isSafeInteger(n)) {
    throw new RangeError('Number is too large for exact arithmetic.');
  }
}

export class Rational {
  constructor(n, d = 1) {
    if (!Number.isInteger(n) || !Number.isInteger(d)) {
      throw new TypeError('Rational parts must be integers.');
    }
    if (d === 0) throw new RangeError('Denominator cannot be zero.');
    assertSafe(n);
    assertSafe(d);
    if (d < 0) {
      n = -n;
      d = -d;
    }
    const g = gcd(n, d);
    this.n = n / g === 0 ? 0 : n / g; // normalise -0 to 0
    this.d = d / g;
    Object.freeze(this);
  }

  static from(value) {
    if (value instanceof Rational) return value;
    if (typeof value === 'number') {
      if (Number.isInteger(value)) return new Rational(value, 1);
      throw new TypeError('Use a fraction string for non-integer values.');
    }
    if (typeof value === 'string') return Rational.parse(value);
    throw new TypeError('Cannot convert value to Rational.');
  }

  /**
   * Parses "7", "-3", "3/4", "-1/2", "1 1/2" (mixed) and "2.5" (decimal).
   * Returns null for anything else. No eval anywhere.
   */
  static parse(text) {
    try {
      return Rational.parseExact(text);
    } catch (error) {
      if (error instanceof RangeError || error instanceof TypeError) return null;
      throw error;
    }
  }

  static parseExact(text) {
    if (typeof text !== 'string') return null;
    const s = text.trim().replace(/−/g, '-').replace(/\s+/g, ' ');
    if (s === '') return null;

    let m = s.match(/^([+-]?)(\d+)$/);
    if (m) return new Rational(Number(m[1] + m[2]), 1);

    m = s.match(/^([+-]?)(\d+)\s*\/\s*(\d+)$/);
    if (m) {
      const d = Number(m[3]);
      if (d === 0) return null;
      return new Rational(Number(m[1] + m[2]), d);
    }

    m = s.match(/^([+-]?)(\d+) (\d+)\/(\d+)$/);
    if (m) {
      const whole = Number(m[2]);
      const num = Number(m[3]);
      const den = Number(m[4]);
      if (den === 0) return null;
      const sign = m[1] === '-' ? -1 : 1;
      return new Rational(sign * (whole * den + num), den);
    }

    m = s.match(/^([+-]?)(\d*)\.(\d+)$/);
    if (m) {
      if (m[3].length > 6) return null;
      const den = 10 ** m[3].length;
      const num = Number((m[2] || '0') + m[3]);
      return new Rational((m[1] === '-' ? -1 : 1) * num, den);
    }
    return null;
  }

  add(o) {
    o = Rational.from(o);
    return new Rational(this.n * o.d + o.n * this.d, this.d * o.d);
  }

  sub(o) {
    o = Rational.from(o);
    return new Rational(this.n * o.d - o.n * this.d, this.d * o.d);
  }

  mul(o) {
    o = Rational.from(o);
    return new Rational(this.n * o.n, this.d * o.d);
  }

  div(o) {
    o = Rational.from(o);
    if (o.n === 0) throw new RangeError('Division by zero.');
    return new Rational(this.n * o.d, this.d * o.n);
  }

  neg() {
    return new Rational(-this.n, this.d);
  }

  abs() {
    return new Rational(Math.abs(this.n), this.d);
  }

  equals(o) {
    o = Rational.from(o);
    return this.n === o.n && this.d === o.d;
  }

  compare(o) {
    o = Rational.from(o);
    const diff = this.n * o.d - o.n * this.d;
    return diff === 0 ? 0 : diff > 0 ? 1 : -1;
  }

  isZero() {
    return this.n === 0;
  }

  isOne() {
    return this.n === 1 && this.d === 1;
  }

  isInteger() {
    return this.d === 1;
  }

  isNegative() {
    return this.n < 0;
  }

  sign() {
    return Math.sign(this.n);
  }

  valueOf() {
    return this.n / this.d;
  }

  toNumber() {
    return this.n / this.d;
  }

  /** Plain text: "3", "-3", "3/4". */
  toString() {
    return this.d === 1 ? String(this.n) : `${this.n}/${this.d}`;
  }

  /** Text with a typographic minus sign, for display. */
  toDisplay() {
    return this.toString().replace('-', '−');
  }

  /** LaTeX: "3", "-\\frac{3}{4}". */
  toLatex() {
    if (this.d === 1) return String(this.n);
    const sign = this.n < 0 ? '-' : '';
    return `${sign}\\frac{${Math.abs(this.n)}}{${this.d}}`;
  }
}

export const ZERO = new Rational(0);
export const ONE = new Rational(1);

export function R(n, d = 1) {
  return new Rational(n, d);
}
