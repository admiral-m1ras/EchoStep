import * as THREE from 'three';

/**
 * Procedural canvas textures. Everything is generated at start-up from
 * seeded noise; resolution scales with the quality preset.
 */
const FONT = '"Space Grotesk", "DM Sans", system-ui, sans-serif';
const MONO = '"IBM Plex Mono", ui-monospace, monospace';

function rng(seed) {
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function canvas(w, h = w) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}

function tex(c, { color = true, repeat = null, aniso = 8 } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat[0], repeat[1]);
  }
  t.anisotropy = aniso;
  return t;
}

/** Soft blotchy noise painted with many translucent ellipses. */
function blotches(g, w, h, r, count, colors, alpha) {
  for (let i = 0; i < count; i++) {
    const x = r() * w;
    const y = r() * h;
    const s = (0.02 + r() * 0.12) * w;
    g.fillStyle = colors[Math.floor(r() * colors.length)];
    g.globalAlpha = alpha * r();
    g.beginPath();
    g.ellipse(x, y, s, s * (0.4 + r()), r() * Math.PI, 0, Math.PI * 2);
    g.fill();
  }
  g.globalAlpha = 1;
}

/** Weathered ivory stone: colour + roughness. */
export function stoneTextures(size = 1024, seed = 7) {
  const r = rng(seed);
  const [c, g] = canvas(size);
  const [rc, rg] = canvas(size);
  g.fillStyle = '#E8DFCB';
  g.fillRect(0, 0, size, size);
  blotches(g, size, size, r, 420, ['#F3ECDD', '#D8CCB2', '#E2D6BE', '#CDBF9F'], 0.22);
  // Fine grain
  const img = g.getImageData(0, 0, size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (r() - 0.5) * 14;
    img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n * 0.9;
  }
  g.putImageData(img, 0, 0);
  // Hairline weathering cracks
  g.strokeStyle = 'rgba(120,100,70,0.22)';
  for (let i = 0; i < 26; i++) {
    g.lineWidth = 0.6 + r() * 1.2;
    g.beginPath();
    let x = r() * size; let y = r() * size;
    g.moveTo(x, y);
    for (let k = 0; k < 8; k++) { x += (r() - 0.5) * 60; y += (r() - 0.3) * 50; g.lineTo(x, y); }
    g.stroke();
  }
  // Roughness: mostly matte, a little variation
  rg.fillStyle = '#B4B4B4';
  rg.fillRect(0, 0, size, size);
  blotches(rg, size, size, r, 240, ['#8E8E8E', '#D0D0D0'], 0.3);
  return { map: tex(c, { repeat: [1, 1] }), roughness: tex(rc, { color: false, repeat: [1, 1] }) };
}

/**
 * The great floor: polished ivory stone laid in concentric rings with radial
 * joints, plus an engraved band of mathematical symbols.
 */
export function floorTextures(size = 2048) {
  const r = rng(11);
  const [c, g] = canvas(size);
  const [rc, rg] = canvas(size);
  const cx = size / 2;
  g.fillStyle = '#E4DAC4';
  g.fillRect(0, 0, size, size);
  blotches(g, size, size, r, 900, ['#EFE7D6', '#D6CAB0', '#E8DECA', '#CFC1A3'], 0.16);
  rg.fillStyle = '#4A4A4A'; // polished = low roughness
  rg.fillRect(0, 0, size, size);
  blotches(rg, size, size, r, 300, ['#3A3A3A', '#6A6A6A'], 0.35);

  const R = size / 2; // canvas radius ↔ world radius 16
  const toPx = (worldR) => (worldR / 16) * R;
  // Ring joints
  const rings = [2.6, 3.4, 4.4, 5.9, 7.4, 8.9, 10.6, 12.3, 14.0, 15.5];
  for (const wr of rings) {
    for (const [ctx, col, w] of [[g, 'rgba(90,72,45,0.35)', 2.2], [rg, '#B8B8B8', 3]]) {
      ctx.strokeStyle = col;
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.arc(cx, cx, toPx(wr), 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  // Radial joints, more of them further out
  for (let i = 0; i < rings.length - 1; i++) {
    const n = 8 + i * 6;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + i * 0.13;
      for (const [ctx, col] of [[g, 'rgba(90,72,45,0.3)'], [rg, '#B0B0B0']]) {
        ctx.strokeStyle = col;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * toPx(rings[i]), cx + Math.sin(a) * toPx(rings[i]));
        ctx.lineTo(cx + Math.cos(a) * toPx(rings[i + 1]), cx + Math.sin(a) * toPx(rings[i + 1]));
        ctx.stroke();
      }
    }
    // Slight tone variation per tile ring
    g.globalAlpha = 0.05 + r() * 0.05;
    g.fillStyle = r() > 0.5 ? '#FFF6E2' : '#C9B994';
    g.beginPath();
    g.arc(cx, cx, toPx(rings[i + 1]), 0, Math.PI * 2);
    g.arc(cx, cx, toPx(rings[i]), 0, Math.PI * 2, true);
    g.fill();
    g.globalAlpha = 1;
  }
  // Engraved symbol band between 10.6 and 12.3
  const symbols = ['=', '+', '−', '×', '÷', 'x', '½', '≡', '∑', 'Δ'];
  const band = (toPx(10.6) + toPx(12.3)) / 2;
  g.font = `600 ${Math.round(size * 0.02)}px ${FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (let k = 0; k < 72; k++) {
    const a = (k / 72) * Math.PI * 2;
    g.save();
    g.translate(cx + Math.cos(a) * band, cx + Math.sin(a) * band);
    g.rotate(a + Math.PI / 2);
    g.fillStyle = 'rgba(255,250,235,0.5)';
    g.fillText(symbols[k % symbols.length], 1, 2);
    g.fillStyle = 'rgba(96,74,40,0.55)';
    g.fillText(symbols[k % symbols.length], 0, 0);
    g.restore();
  }
  return { map: tex(c, { aniso: 16 }), roughness: tex(rc, { color: false, aniso: 16 }) };
}

/** Dark brushed metal roughness with directional streaks. */
export function brushedTexture(size = 512) {
  const r = rng(3);
  const [c, g] = canvas(size);
  g.fillStyle = '#8A8A8A';
  g.fillRect(0, 0, size, size);
  for (let i = 0; i < 2200; i++) {
    const y = r() * size;
    const v = 90 + r() * 110;
    g.strokeStyle = `rgba(${v},${v},${v},${0.2 + r() * 0.3})`;
    g.lineWidth = r() * 1.3 + 0.2;
    g.beginPath();
    const x = r() * size;
    g.moveTo(x - 120, y);
    g.lineTo(x + 120, y + (r() - 0.5));
    g.stroke();
  }
  return tex(c, { color: false, repeat: [2, 1] });
}

/** A band of engraved symbols for the artifact's foundation: colour + emissive. */
export function symbolBandTextures(w = 2048, h = 128) {
  const [c, g] = canvas(w, h);
  const [ec, eg] = canvas(w, h);
  g.fillStyle = '#2A2C2E';
  g.fillRect(0, 0, w, h);
  eg.fillStyle = '#000';
  eg.fillRect(0, 0, w, h);
  const glyphs = ['x', '=', '+', '−', '×', '÷', 'a', 'b', '=', '∑', '½', 'Δ'];
  const n = 36;
  for (const [ctx, fill] of [[g, '#121314'], [eg, '#FFFFFF']]) {
    ctx.font = `500 ${h * 0.58}px ${MONO}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = fill;
    for (let k = 0; k < n; k++) ctx.fillText(glyphs[k % glyphs.length], ((k + 0.5) / n) * w, h * 0.54);
    ctx.fillRect(0, h * 0.08, w, h * 0.03);
    ctx.fillRect(0, h * 0.89, w, h * 0.03);
  }
  return { map: tex(c), emissive: tex(ec) };
}

/** Gold numeral decal for a numeric artifact. */
export function numeralTexture(label) {
  const S = 256;
  const [c, g] = canvas(S);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const size = label.length > 1 ? S * 0.56 : S * 0.72;
  g.font = `700 ${size}px ${FONT}`;
  // Engraved: dark lower-right shadow, light upper-left highlight, gold fill
  g.fillStyle = 'rgba(255,248,226,0.9)';
  g.fillText(label, S / 2 - 3, S / 2 - 1);
  g.fillStyle = 'rgba(40,28,6,0.55)';
  g.fillText(label, S / 2 + 3, S / 2 + 5);
  const grad = g.createLinearGradient(0, S * 0.2, 0, S * 0.8);
  grad.addColorStop(0, '#B8862B');
  grad.addColorStop(0.5, '#8E6418');
  grad.addColorStop(1, '#6E4A0E');
  g.fillStyle = grad;
  g.fillText(label, S / 2, S / 2 + 2);
  return tex(c);
}

/**
 * Value badge for metal weights: a dark enamel disc with a bright numeral
 * and an energy-coloured rim, legible against dark bronze at game distance.
 */
export function valueBadgeTexture(label) {
  const S = 256;
  const [c, g] = canvas(S);
  g.fillStyle = 'rgba(6, 18, 22, 0.92)';
  g.beginPath();
  g.arc(S / 2, S / 2, S * 0.46, 0, Math.PI * 2);
  g.fill();
  g.lineWidth = S * 0.05;
  g.strokeStyle = '#5FF2E2';
  g.stroke();
  g.fillStyle = '#F7F1E1';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `700 ${label.length > 1 ? S * 0.44 : S * 0.56}px ${FONT}`;
  g.fillText(label, S / 2, S / 2 + S * 0.03);
  return tex(c);
}

/** Glowing engraved X for the energy cubes (white on black → additive). */
export function xGlyphTexture() {
  const S = 256;
  const [c, g] = canvas(S);
  // A dark enamel plate with a luminous x: high contrast against both the
  // bright glass cube and the scene behind it, like the value badges on weights.
  g.fillStyle = 'rgba(5, 20, 24, 0.94)';
  g.beginPath();
  g.roundRect(8, 8, S - 16, S - 16, 34);
  g.fill();
  g.lineWidth = 7;
  g.strokeStyle = '#5FF2E2';
  g.stroke();
  g.font = `italic 700 ${S * 0.9}px ${FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  const m = g.measureText('x');
  g.shadowColor = '#5FF2E2';
  g.shadowBlur = 14;
  g.fillStyle = '#EFFFFB';
  g.fillText('x', S / 2 - 6, (S + m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
  return tex(c);
}

/** Holographic token for the symbolic view. */
export function tokenTexture(label, { kind, negative }) {
  const W = 512;
  const H = 288;
  const [c, g] = canvas(W, H);
  const tone = kind === 'x' ? '#5FF2E2' : negative ? '#FF9C7A' : '#F2E6C9';
  g.fillStyle = 'rgba(8,20,24,0.92)';
  g.fillRect(0, 0, W, H);
  g.strokeStyle = tone;
  g.lineWidth = 8;
  g.strokeRect(10, 10, W - 20, H - 20);
  g.fillStyle = tone;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `700 ${label.length > 4 ? 120 : 156}px ${FONT}`;
  g.fillText(label, W / 2, H / 2 + 6);
  return tex(c);
}

/** Radial falloff for contact shadows / ambient occlusion and glows. */
export function radialTexture(stops = [[0, 1], [0.3, 0.62], [0.65, 0.18], [1, 0]]) {
  const S = 256;
  const [c, g] = canvas(S);
  const grad = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  for (const [o, a] of stops) grad.addColorStop(o, `rgba(255,255,255,${a})`);
  g.fillStyle = grad;
  g.fillRect(0, 0, S, S);
  return tex(c, { color: false });
}
