/**
 * Turns an equation into what sits on each plate — pure logic, no Three.js.
 *
 * Physical view: non-negative whole numbers only. x terms become X blocks;
 * constants become calibrated weights, grouped into 50 / 10 / 5 / 1 so large
 * values stay readable.
 *
 * Symbolic view: as soon as any amount is negative or fractional, a physical
 * weight would be a lie, so every term becomes a labelled token instead and
 * the interface says so.
 */
export const DENOMINATIONS = [50, 10, 5, 1];

export const FOOTPRINT = { x: 0.6, w50: 0.84, w10: 0.7, w5: 0.58, w1: 0.48 };

// Usable radius is smaller than the platform so the suspension chains never
// pass in front of an object near the rim.
const PLATE_RADIUS = 1.22;
export const MAX_OBJECTS = 12;
const GROUP_GAP = 0.3;
const GAP = 0.06;
const MAX_X_BLOCKS = 8;

function rowZs(count) {
  if (count === 1) return [0];
  if (count === 2) return [-0.3, 0.3];
  return [-0.5, 0, 0.5];
}

function rowCapacity(z) {
  return 2 * Math.sqrt(PLATE_RADIUS ** 2 - z ** 2) - 0.12;
}

function width(items) {
  return items.reduce((sum, it) => sum + FOOTPRINT[it.type], 0) + GAP * Math.max(0, items.length - 1);
}

/** Lay items out in 1–3 centred rows on the plate. Returns null if they do not fit. */
export function arrange(items) {
  if (items.length === 0) return [];
  for (let rows = 1; rows <= 3; rows++) {
    const zs = rowZs(rows);
    const buckets = zs.map(() => []);
    let r = 0;
    let ok = true;
    for (const item of items) {
      while (r < rows && width([...buckets[r], item]) > rowCapacity(zs[r])) r++;
      if (r >= rows) { ok = false; break; }
      buckets[r].push(item);
    }
    if (!ok) continue;
    const placed = [];
    buckets.forEach((bucket, i) => {
      let x = -width(bucket) / 2;
      for (const item of bucket) {
        const w = FOOTPRINT[item.type];
        placed.push({ ...item, x: x + w / 2, z: zs[i] });
        x += w + GAP;
      }
    });
    return placed;
  }
  return null;
}

/** Unplaced items for n x-cubes and a constant, with ids prefixed (greedy 50/10/5/1). */
export function itemsFor(xCount, constant, prefix = '') {
  const items = [];
  for (let i = 0; i < xCount; i++) items.push({ id: `${prefix}x-${i}`, type: 'x', value: 1 });
  items.push(...constantItems(constant, prefix));
  return items;
}

export function constantItems(value, prefix = '') {
  const items = [];
  let rest = value;
  for (const d of DENOMINATIONS) {
    let k = 0;
    while (rest >= d) {
      items.push({ id: `${prefix}w${d}-${k++}`, type: `w${d}`, value: d });
      rest -= d;
    }
  }
  return items;
}

function physicalItems(a, b) {
  if (!a.isInteger() || !b.isInteger() || a.isNegative() || b.isNegative()) return null;
  if (a.n > MAX_X_BLOCKS) return null;
  if (a.n + constantItems(b.n).length > MAX_OBJECTS) return null;
  return arrange(itemsFor(a.n, b.n));
}

/**
 * Lay out several groups side by side with a visible gap between them, so a
 * regrouping reads as "this part and that part". Returns null if it does not fit.
 */
export function arrangeGroups(groups) {
  const live = groups.filter((g) => g.length);
  if (live.length === 0) return [];
  for (let rows = 1; rows <= 3; rows++) {
    const zs = rowZs(rows);
    const buckets = zs.map(() => []);
    let r = 0;
    let ok = true;
    for (const g of live) {
      const w = width(g);
      const used = (b) => b.reduce((sum, gg, i) => sum + width(gg) + (i ? GROUP_GAP : 0), 0);
      while (r < rows && used([...buckets[r], g]) > rowCapacity(zs[r])) r++;
      if (r >= rows || w > rowCapacity(zs[r])) { ok = false; break; }
      buckets[r].push(g);
    }
    if (!ok) continue;
    const placed = [];
    buckets.forEach((bucket, i) => {
      const total = bucket.reduce((sum, gg, k) => sum + width(gg) + (k ? GROUP_GAP : 0), 0);
      let x = -total / 2;
      bucket.forEach((g, gi) => {
        for (const item of g) {
          const w = FOOTPRINT[item.type];
          placed.push({ ...item, x: x + w / 2, z: zs[i] });
          x += w + GAP;
        }
        x += GROUP_GAP - GAP;
        void gi;
      });
    });
    return placed;
  }
  return null;
}

function symbolicItems(items) {
  // One token per displayed term of the simplified side.
  return items.map((item, i) => {
    const value = item.kind === 'x' ? item.coef : item.value;
    const negative = value.isNegative();
    let label;
    if (item.kind === 'x') {
      if (value.isOne()) label = 'x';
      else if (value.n === -1 && value.d === 1) label = '−x';
      else label = `${value.toDisplay()}x`;
    } else {
      label = value.toDisplay();
    }
    return { id: `t-${item.kind}-${i}`, type: 'token', kind: item.kind, negative, label };
  });
}

function arrangeTokens(tokens) {
  const w = (t) => 0.32 + t.label.length * 0.13;
  const total = tokens.reduce((s, t) => s + w(t), 0) + GAP * (tokens.length - 1);
  let x = -total / 2;
  return tokens.map((t) => {
    const tw = w(t);
    const placed = { ...t, width: tw, x: x + tw / 2, z: 0.1 };
    x += tw + GAP;
    return placed;
  });
}

/**
 * { mode: 'physical' | 'symbolic', left: Placed[], right: Placed[] }
 */
export function plateModel(equation) {
  const simple = equation.simplified();
  const left = physicalItems(simple.a, simple.b);
  const right = physicalItems(simple.c, simple.d);
  if (left && right) return { mode: 'physical', left, right };
  return {
    mode: 'symbolic',
    left: arrangeTokens(symbolicItems(simple.left)),
    right: arrangeTokens(symbolicItems(simple.right)),
  };
}

/**
 * Beam target angle in radians from the plate values at the known solution.
 * Positive = left side down. Level when balanced; otherwise a clear tilt that
 * grows with the relative difference.
 */
export const MAX_TILT = 0.2;

export function tiltFor(leftValue, rightValue) {
  const l = Number(leftValue);
  const r = Number(rightValue);
  const diff = l - r;
  if (Math.abs(diff) < 1e-9) return 0;
  const scale = Math.max(Math.abs(l), Math.abs(r), 1);
  const rel = Math.max(-1, Math.min(1, diff / scale));
  return Math.sign(rel) * MAX_TILT * (0.35 + 0.65 * Math.abs(rel));
}
