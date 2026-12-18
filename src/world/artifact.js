import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { sparkShader } from './shaders.js';
import * as TX from './textures.js';

/**
 * The Balance — an ancient-future instrument at the centre of the chamber.
 *
 * It never decides anything mathematical: it is told what rests on each
 * platform (layout.js) and the angle the beam must settle at, and it makes
 * that physical — damped torsion spring on the beam, pendulum platforms
 * driven by the suspension's real acceleration, gears that turn with the
 * beam, materialising and dissolving artifacts.
 */

const BASE_Y = 0.62; // top of the dais
export const PIVOT_Y = BASE_Y + 4.65;
export const ARM = 3.3;
const HANG = 2.25;
const SURFACE = 0.09; // platform-local top surface
const CORE_Y = BASE_Y + 1.95;

const NUM = {
  w1: { w: 0.42, h: 0.44, d: 0.34 },
  w5: { w: 0.52, h: 0.5, d: 0.4 },
  w10: { w: 0.64, h: 0.58, d: 0.46 },
  w50: { w: 0.78, h: 0.66, d: 0.54 },
};
const WEIGHT_SCALE = 1.35; // GLB weights are smaller than the plate layout's slots
const MASS = { x: 0.8, w1: 0.45, w5: 0.7, w10: 1, w50: 1.4, token: 0.6 };

function gearGeometry(radius, teeth, depth) {
  const shape = new THREE.Shape();
  const inner = radius * 0.82;
  for (let i = 0; i < teeth * 2; i++) {
    const a0 = (i / (teeth * 2)) * Math.PI * 2;
    const a1 = ((i + 1) / (teeth * 2)) * Math.PI * 2;
    const r = i % 2 === 0 ? radius : inner;
    if (i === 0) shape.moveTo(Math.cos(a0) * r, Math.sin(a0) * r);
    else shape.lineTo(Math.cos(a0) * r, Math.sin(a0) * r);
    shape.lineTo(Math.cos(a1) * r, Math.sin(a1) * r);
  }
  const hole = new THREE.Path();
  hole.absarc(0, 0, radius * 0.25, 0, Math.PI * 2, true);
  shape.holes.push(hole);
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.015, bevelSegments: 1 });
  g.translate(0, 0, -depth / 2);
  return g;
}

function rod(a, b, radius, material) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, dir.length(), 10), material);
  mesh.position.copy(a).addScaledVector(dir, 0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  mesh.castShadow = true;
  return mesh;
}

const tmp = new THREE.Vector3();

export class Artifact {
  constructor(scene, { materials, quality, onLand }) {
    this.scene = scene;
    this.mat = materials;
    this.quality = quality;
    this.onLand = onLand;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.objects = { left: new Map(), right: new Map() };
    this.exiting = new Set();
    this.mode = null;
    this.angle = 0;
    this.omega = 0;
    this.targetAngle = 0;
    this.pend = { left: { phi: 0, w: 0 }, right: { phi: 0, w: 0 } };
    this.bob = { left: { s: 0, v: 0 }, right: { s: 0, v: 0 } };
    this.prevX = { left: -ARM, right: ARM };
    this.prevV = { left: 0, right: 0 };
    this.coreFlare = 0;
    this.corePoint = new THREE.Vector3(0, CORE_Y, 0);
    this.model = null;
    this.unstable = 0;
    this.time = 0;
    this.disposables = [];
    this.buildTextures();
    this.build();
    this.buildSparks();
    this.place();
  }

  buildTextures() {
    this.glow = TX.radialTexture([[0, 1], [0.25, 0.55], [1, 0]]);
    this.aoTex = TX.radialTexture();
    this.xTex = TX.xGlyphTexture();
    this.numerals = {};
    for (const k of Object.keys(NUM)) this.numerals[k] = TX.numeralTexture(k.slice(1));
    this.badges = Object.fromEntries(Object.keys(NUM).map((k) => [k, TX.valueBadgeTexture(k.slice(1))]));
    this.badgeMats = Object.fromEntries(Object.entries(this.badges).map(([k, t]) => [k, new THREE.MeshBasicMaterial({
      map: t, transparent: true, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2,
    })]));
    const band = TX.symbolBandTextures();
    this.band = band;
    this.disposables.push(this.glow, this.aoTex, this.xTex, band.map, band.emissive, ...Object.values(this.numerals), ...Object.values(this.badges));

    const m = this.mat;
    this.cubeMat = new THREE.MeshPhysicalMaterial({
      color: '#46E6D4', transparent: true, opacity: 0.42, roughness: 0.06, metalness: 0, clearcoat: 1,
      emissive: '#0C6A62', emissiveIntensity: 0.9, depthWrite: false, side: THREE.DoubleSide,
    });
    this.cubeEdgeMat = new THREE.LineBasicMaterial({ color: new THREE.Color('#8FFFF2').multiplyScalar(2.2), toneMapped: true });
    this.glyphMat = new THREE.MeshBasicMaterial({
      map: this.xTex, transparent: true, toneMapped: false, depthWrite: false,
    });
    this.numeralMats = Object.fromEntries(Object.entries(this.numerals).map(([k, t]) => [k, new THREE.MeshStandardMaterial({
      map: t, transparent: true, roughness: 0.35, metalness: 0.6, polygonOffset: true, polygonOffsetFactor: -2,
    })]));
    this.aoMat = new THREE.MeshBasicMaterial({ color: 0x000000, alphaMap: this.aoTex, transparent: true, opacity: 0.55, depthWrite: false });
    this.gatherMat = new THREE.SpriteMaterial({ map: this.glow, color: new THREE.Color('#5FF2E2').multiplyScalar(2), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    this.tokenCache = new Map();
    this.geo = {
      cube: new RoundedBoxGeometry(0.56, 0.56, 0.56, 3, 0.07),
      cubeEdges: new THREE.EdgesGeometry(new THREE.BoxGeometry(0.52, 0.52, 0.52)),
      inner: new THREE.OctahedronGeometry(0.17, 0),
      glyph: new THREE.PlaneGeometry(0.46, 0.46),
      ao: new THREE.PlaneGeometry(1, 1),
      nums: Object.fromEntries(Object.entries(NUM).map(([k, d]) => [k, {
        body: new RoundedBoxGeometry(d.w, d.h, d.d, 3, 0.05),
        plinth: new RoundedBoxGeometry(d.w + 0.05, 0.05, d.d + 0.05, 2, 0.02),
        face: new THREE.PlaneGeometry(d.w * 0.92, d.h * 0.92),
      }])),
      numFace: new THREE.PlaneGeometry(1, 1),
    };
    void m;
  }

  build() {
    const { mat } = this;
    const g = this.group;
    let host = g;
    const add = (mesh, parent = host, cast = true) => { mesh.castShadow = cast; mesh.receiveShadow = true; parent.add(mesh); return mesh; };

    // Foundation: stepped drum of metal and ceramic with an engraved band.
    const steps = [
      [2.5, 2.55, 0.22, mat.darkMetal, 0],
      [2.2, 2.3, 0.26, mat.ceramic, 0.22],
    ];
    for (const [rt, rb, h, m, y] of steps) add(new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, 96), m)).position.y = BASE_Y + y + h / 2;
    const bandMat = new THREE.MeshStandardMaterial({
      map: this.band.map, emissiveMap: this.band.emissive, emissive: new THREE.Color('#5FF2E2'), emissiveIntensity: 1.6,
      metalness: 0.8, roughness: 0.35,
    });
    this.bandMat = bandMat;
    this.band.map.wrapS = this.band.emissive.wrapS = THREE.RepeatWrapping;
    add(new THREE.Mesh(new THREE.CylinderGeometry(1.82, 1.9, 0.38, 96, 1, true), bandMat)).position.y = BASE_Y + 0.67;
    add(new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.82, 0.16, 96), mat.darkMetal)).position.y = BASE_Y + 0.94;
    for (const [r, y] of [[2.21, 0.48], [1.84, 0.86], [2.52, 0.22]]) {
      const t = add(new THREE.Mesh(new THREE.TorusGeometry(r, 0.025, 6, 140), mat.gold), g, false);
      t.rotation.x = Math.PI / 2;
      t.position.y = BASE_Y + y;
    }

    // Layered rings orbiting the foundation.
    this.baseRings = [];
    for (const [r, tube, y, m, tilt] of [[2.85, 0.05, 0.6, mat.darkMetal, 0], [3.05, 0.025, 0.85, mat.gold, 0.04], [2.7, 0.03, 1.1, mat.energy, -0.05]]) {
      const ring = add(new THREE.Mesh(new THREE.TorusGeometry(r, tube, 8, 160), m), g, false);
      ring.rotation.x = Math.PI / 2 + tilt;
      ring.position.y = BASE_Y + y;
      this.baseRings.push(ring);
    }
    const nodes = new THREE.InstancedMesh(new THREE.BoxGeometry(0.12, 0.12, 0.2), mat.gold, 12);
    const m4 = new THREE.Matrix4();
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      m4.makeTranslation(Math.cos(a) * 2.85, Math.sin(a) * 2.85, 0);
      nodes.setMatrixAt(i, m4);
    }
    this.baseRings[0].add(nodes);

    // Everything above the foundation is the procedural mechanism. When the
    // GLB balance loads, this group is hidden and the model takes over.
    this.mech = new THREE.Group();
    g.add(this.mech);
    host = this.mech;

    // Column in two segments around the energy core.
    add(new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.46, 0.8, 32), mat.darkMetal)).position.y = BASE_Y + 1.4;
    add(new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 2.0, 32), mat.darkMetal)).position.y = BASE_Y + 3.35;
    for (const y of [1.02, 1.78, 2.4, 3.3, 4.25]) {
      const c = add(new THREE.Mesh(new THREE.TorusGeometry(y < 2 ? 0.4 : 0.33, 0.04, 8, 48), mat.gold), g, false);
      c.rotation.x = Math.PI / 2;
      c.position.y = BASE_Y + y;
    }
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + Math.PI / 2;
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.7, 0.05), mat.energy);
      strip.position.set(Math.cos(a) * 0.3, BASE_Y + 3.35, Math.sin(a) * 0.3);
      host.add(strip);
    }

    // Energy core: luminous crystal inside a gyroscopic cage.
    this.coreMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#7FFFF0').multiplyScalar(2.4) });
    this.core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.3, 1), this.coreMat);
    this.core.position.y = CORE_Y;
    host.add(this.core);
    const shell = new THREE.Mesh(new THREE.SphereGeometry(0.52, 32, 16), new THREE.MeshPhysicalMaterial({
      color: '#BFFFF7', transparent: true, opacity: 0.16, roughness: 0, clearcoat: 1, depthWrite: false,
    }));
    shell.position.y = CORE_Y;
    host.add(shell);
    this.cage = [];
    for (const [r, rx] of [[0.66, 0.3], [0.74, -0.9]]) {
      const c = new THREE.Mesh(new THREE.TorusGeometry(r, 0.03, 8, 64), mat.gold);
      c.position.y = CORE_Y;
      c.rotation.x = rx;
      c.castShadow = true;
      host.add(c);
      this.cage.push(c);
    }
    this.coreLight = new THREE.PointLight('#5FF2E2', 6, 9, 2);
    this.coreLight.position.y = CORE_Y;
    g.add(this.coreLight);
    const halo = new THREE.Sprite(this.gatherMat.clone());
    halo.material.opacity = 0.35;
    halo.scale.setScalar(2.2);
    halo.position.y = CORE_Y;
    g.add(halo);
    this.halo = halo;

    // Pivot hub with gears and a dial.
    const hub = add(new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.56, 48), mat.darkMetal));
    hub.rotation.x = Math.PI / 2;
    hub.position.set(0, PIVOT_Y, 0);
    const hubRing = add(new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.05, 10, 64), mat.gold), g, false);
    hubRing.position.set(0, PIVOT_Y, 0.29);
    const eye = new THREE.Mesh(new THREE.CircleGeometry(0.2, 40), mat.energy);
    eye.position.set(0, PIVOT_Y, 0.295);
    host.add(eye);
    this.gearA = add(new THREE.Mesh(gearGeometry(0.42, 16, 0.08), mat.gold));
    this.gearA.position.set(0, PIVOT_Y, -0.32);
    this.gearB = add(new THREE.Mesh(gearGeometry(0.26, 10, 0.07), mat.gold));
    this.gearB.position.set(0.62, PIVOT_Y + 0.28, -0.34);
    this.gearC = add(new THREE.Mesh(gearGeometry(0.22, 9, 0.07), mat.darkMetal));
    this.gearC.position.set(-0.58, PIVOT_Y + 0.32, -0.34);
    const arc = Math.PI * 0.32;
    const dial = new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.018, 6, 96, arc), mat.gold);
    dial.rotation.z = Math.PI / 2 - arc / 2;
    dial.position.set(0, PIVOT_Y, -0.2);
    host.add(dial);
    for (let k = -6; k <= 6; k++) {
      const a = Math.PI / 2 + (k / 6) * (arc / 2);
      const tick = new THREE.Mesh(new THREE.BoxGeometry(0.025, k === 0 ? 0.2 : 0.1, 0.02), k === 0 ? mat.energy : mat.gold);
      tick.position.set(Math.cos(a) * 1.32, PIVOT_Y + Math.sin(a) * 1.32, -0.2);
      tick.rotation.z = a - Math.PI / 2;
      host.add(tick);
    }

    // Beam: tapered extrusion pivoting at the hub.
    this.beam = new THREE.Group();
    this.beam.position.set(0, PIVOT_Y, 0);
    host.add(this.beam);
    const L = ARM + 0.22;
    const s = new THREE.Shape();
    s.moveTo(-L, -0.08); s.lineTo(-0.7, -0.2); s.lineTo(0.7, -0.2); s.lineTo(L, -0.08);
    s.lineTo(L, 0.08); s.lineTo(0.7, 0.18); s.lineTo(-0.7, 0.18); s.lineTo(-L, 0.08); s.closePath();
    const beamGeo = new THREE.ExtrudeGeometry(s, { depth: 0.24, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 3 });
    beamGeo.translate(0, 0, -0.12);
    add(new THREE.Mesh(beamGeo, mat.darkMetal), this.beam);
    const inlay = new THREE.Mesh(new THREE.BoxGeometry(2 * L - 1.0, 0.035, 0.02), mat.energy);
    inlay.position.z = 0.165;
    this.beam.add(inlay);
    for (let i = -6; i <= 6; i++) {
      if (Math.abs(i) < 2) continue;
      const t = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.09, 0.02), mat.gold);
      t.position.set(i * 0.5, 0.06, 0.17);
      this.beam.add(t);
    }
    for (const sx of [-1, 1]) {
      const joint = add(new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.42, 24), mat.gold), this.beam);
      joint.rotation.x = Math.PI / 2;
      joint.position.x = sx * ARM;
    }
    const needle = add(new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.035, 1.15, 12), mat.gold), this.beam);
    needle.position.set(0, 0.62, -0.2);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.05, 16, 10), mat.energy);
    tip.position.set(0, 1.22, -0.2);
    this.beam.add(tip);

    // Suspended platforms.
    this.hangers = {};
    this.platforms = {};
    for (const side of ['left', 'right']) {
      const hanger = new THREE.Group();
      host.add(hanger);
      const hook = add(new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.03, 8, 24), mat.gold), hanger);
      hook.position.y = -0.1;
      const top = new THREE.Vector3(0, -0.18, 0);
      for (const [x, z] of [[-1.25, 0.1], [1.25, 0.1], [0, -1.25]]) {
        hanger.add(rod(top, new THREE.Vector3(x, -HANG + 0.16, z), 0.022, mat.darkMetal));
      }
      const plat = new THREE.Group();
      plat.position.y = -HANG;
      hanger.add(plat);
      const prof = [
        [0.001, SURFACE], [1.25, SURFACE], [1.38, 0.07], [1.44, 0.02], [1.42, -0.06],
        [1.25, -0.12], [0.5, -0.2], [0.001, -0.22],
      ].map(([r, y]) => new THREE.Vector2(r, y));
      add(new THREE.Mesh(new THREE.LatheGeometry(prof, 72), mat.ceramic), plat);
      const rim = add(new THREE.Mesh(new THREE.TorusGeometry(1.39, 0.03, 8, 96), mat.gold), plat, false);
      rim.rotation.x = Math.PI / 2;
      rim.position.y = 0.08;
      const under = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.03, 6, 96), mat.energy);
      under.rotation.x = Math.PI / 2;
      under.position.y = -0.16;
      plat.add(under);
      const holder = new THREE.Group();
      holder.position.y = SURFACE;
      plat.add(holder);
      this.hangers[side] = hanger;
      this.platforms[side] = { group: plat, holder };
    }
  }

  buildSparks() {
    const N = this.quality.sparks;
    this.sparkN = N;
    const geo = new THREE.BufferGeometry();
    this.sparkPos = new Float32Array(N * 3);
    this.sparkLife = new Float32Array(N);
    this.sparkCol = new Float32Array(N * 3);
    this.sparkData = Array.from({ length: N }, () => ({ from: new THREE.Vector3(), to: new THREE.Vector3(), ctrl: new THREE.Vector3(), t: 1, dur: 1 }));
    geo.setAttribute('position', new THREE.BufferAttribute(this.sparkPos, 3));
    geo.setAttribute('aLife', new THREE.BufferAttribute(this.sparkLife, 1));
    geo.setAttribute('aColor', new THREE.BufferAttribute(this.sparkCol, 3));
    const m = new THREE.ShaderMaterial({ ...sparkShader, uniforms: THREE.UniformsUtils.clone(sparkShader.uniforms), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    m.uniforms.uPixelRatio.value = Math.min(2, window.devicePixelRatio || 1);
    this.sparks = new THREE.Points(geo, m);
    this.sparks.frustumCulled = false;
    this.scene.add(this.sparks);
    this.sparkCursor = 0;
  }

  /** Emit particles from a world position toward a target along a curve. */
  emit(from, to, count, color = '#7FFFF0', spread = 0.3, dur = 0.9) {
    const c = new THREE.Color(color);
    for (let i = 0; i < count; i++) {
      const k = this.sparkCursor;
      this.sparkCursor = (this.sparkCursor + 1) % this.sparkN;
      const d = this.sparkData[k];
      d.from.copy(from).add(new THREE.Vector3((Math.random() - 0.5) * spread, (Math.random() - 0.5) * spread, (Math.random() - 0.5) * spread));
      d.to.copy(to);
      d.ctrl.copy(d.from).lerp(to, 0.5).add(new THREE.Vector3((Math.random() - 0.5) * 2, 1 + Math.random() * 1.5, (Math.random() - 0.5) * 2));
      d.t = -Math.random() * 0.25;
      d.dur = dur * (0.75 + Math.random() * 0.5);
      this.sparkCol[k * 3] = c.r; this.sparkCol[k * 3 + 1] = c.g; this.sparkCol[k * 3 + 2] = c.b;
    }
    this.sparks.geometry.attributes.aColor.needsUpdate = true;
  }

  stepSparks(dt) {
    let alive = false;
    for (let k = 0; k < this.sparkN; k++) {
      const d = this.sparkData[k];
      if (d.t >= 1) { this.sparkLife[k] = 0; continue; }
      d.t += dt / d.dur;
      const t = Math.max(0, Math.min(1, d.t));
      const a = 1 - t;
      const x = a * a * d.from.x + 2 * a * t * d.ctrl.x + t * t * d.to.x;
      const y = a * a * d.from.y + 2 * a * t * d.ctrl.y + t * t * d.to.y;
      const z = a * a * d.from.z + 2 * a * t * d.ctrl.z + t * t * d.to.z;
      this.sparkPos[k * 3] = x; this.sparkPos[k * 3 + 1] = y; this.sparkPos[k * 3 + 2] = z;
      this.sparkLife[k] = d.t < 0 ? 0 : Math.sin(Math.PI * t);
      alive = true;
    }
    this.sparks.geometry.attributes.position.needsUpdate = true;
    this.sparks.geometry.attributes.aLife.needsUpdate = true;
    return alive;
  }

  /* ---------------------------------------------------------------- */

  keyFor(item) {
    return item.type === 'token' ? `${item.id}:${item.label}` : item.id;
  }

  tokenMaterial(item) {
    const key = `${item.kind}:${item.negative}:${item.label}`;
    if (!this.tokenCache.has(key)) {
      const texture = TX.tokenTexture(item.label, item);
      const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, color: new THREE.Color(1.4, 1.4, 1.4) });
      this.tokenCache.set(key, { texture, material });
    }
    return this.tokenCache.get(key).material;
  }

  createObject(item, side) {
    const group = new THREE.Group();
    const body = new THREE.Group();
    group.add(body);
    let footprint = 0.5;
    let float = 0;
    const models = this.objectModels;
    if (item.type === 'x' && models?.x) {
      const cube = models.x.clone(true);
      body.add(cube);
      // Readable x on the face toward the camera.
      const glyph = new THREE.Mesh(this.geo.glyph, this.glyphMat);
      glyph.renderOrder = 3;
      glyph.position.set(0, 0.28, 0.284);
      glyph.scale.setScalar(0.82);
      body.add(glyph);
      body.userData.spin = ['core', 'ring_1', 'ring_2'].map((n) => cube.getObjectByName(n)).filter(Boolean);
      float = 0.07;
      footprint = 0.6;
    } else if (item.type !== 'token' && item.type !== 'x' && models?.[item.type]) {
      const k = WEIGHT_SCALE;
      const weight = models[item.type].clone(true);
      weight.scale.setScalar(k);
      body.add(weight);
      const h = models.heights[item.type] * k;
      const w = models.widths[item.type] * k;
      // Value badge on the front, so numbers stay readable from the camera.
      const face = new THREE.Mesh(this.geo.numFace, this.badgeMats[item.type]);
      face.position.set(0, h * 0.48, models.depths[item.type] * k + 0.01);
      face.scale.setScalar(THREE.MathUtils.clamp(w * 1.4, 0.26, 0.38));
      body.add(face);
      footprint = w * 2 + 0.1;
    } else if (item.type === 'x') {
      const cube = new THREE.Mesh(this.geo.cube, this.cubeMat);
      cube.renderOrder = 2;
      const edges = new THREE.LineSegments(this.geo.cubeEdges, this.cubeEdgeMat);
      const inner = new THREE.Mesh(this.geo.inner, this.mat.energy);
      const glyphF = new THREE.Mesh(this.geo.glyph, this.glyphMat);
      glyphF.renderOrder = 3;
      glyphF.position.z = 0.282;
      const glyphT = new THREE.Mesh(this.geo.glyph, this.glyphMat);
      glyphT.renderOrder = 3;
      glyphT.position.y = 0.282;
      glyphT.rotation.x = -Math.PI / 2;
      body.add(cube, edges, inner, glyphF, glyphT);
      body.position.y = 0.28;
      body.userData.inner = inner;
      float = 0.07;
    } else if (item.type === 'token') {
      const card = new THREE.Mesh(new RoundedBoxGeometry(item.width, 0.46, 0.06, 2, 0.02), [this.mat.darkMetal]);
      const face = new THREE.Mesh(new THREE.PlaneGeometry(item.width * 0.96, 0.44), this.tokenMaterial(item));
      face.position.z = 0.032;
      body.add(card, face);
      body.position.y = 0.26;
      body.rotation.x = -0.12;
      footprint = item.width;
    } else {
      const d = NUM[item.type];
      const geo = this.geo.nums[item.type];
      const plinth = new THREE.Mesh(geo.plinth, this.mat.gold);
      plinth.position.y = 0.025;
      const block = new THREE.Mesh(geo.body, this.mat.ceramic);
      block.position.y = 0.05 + d.h / 2;
      const face = new THREE.Mesh(geo.face, this.numeralMats[item.type]);
      face.position.set(0, 0.05 + d.h / 2, d.d / 2 + 0.002);
      body.add(plinth, block, face);
      footprint = d.w + 0.1;
    }
    body.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    const ao = new THREE.Mesh(this.geo.ao, this.aoMat.clone());
    ao.rotation.x = -Math.PI / 2;
    ao.position.y = 0.003;
    ao.scale.setScalar(footprint * 1.7);
    group.add(ao);
    this.platforms[side].holder.add(group);
    return { item, side, group, body, ao, float, mass: MASS[item.type] ?? 0.6 };
  }

  removeObject(obj) {
    if (obj.hlSprite) { obj.hlSprite.material.dispose(); obj.hlSprite = null; }
    obj.group.parent?.remove(obj.group);
    obj.group.traverse((o) => {
      if (o.geometry && o.geometry.type === 'RoundedBoxGeometry' && obj.item.type === 'token') o.geometry.dispose();
      if (o.geometry && o.geometry.type === 'PlaneGeometry' && obj.item.type === 'token') o.geometry.dispose();
    });
    obj.ao.material.dispose();
  }

  /** Apply a plate model (layout.js) with a target beam angle. */
  update(model, { angle = 0, instant = false } = {}) {
    const modeChanged = this.mode !== null && this.mode !== model.mode;
    this.mode = model.mode;
    const core = this.corePoint;
    for (const side of ['left', 'right']) {
      const current = this.objects[side];
      const wanted = new Map(model[side].map((item) => [this.keyFor(item), item]));
      for (const [key, obj] of current) {
        if (!wanted.has(key) || modeChanged) {
          current.delete(key);
          if (instant) this.removeObject(obj);
          else {
            obj.phase = 'leave';
            obj.t = 0;
            this.exiting.add(obj);
            obj.group.getWorldPosition(tmp);
            tmp.y += 0.25;
            this.emit(tmp, core, this.quality.sparksPerObject, '#7FFFF0', 0.35, 0.85);
          }
        }
      }
      let arriving = 0;
      for (const item of model[side]) {
        const key = this.keyFor(item);
        let obj = current.get(key);
        if (!obj) {
          obj = this.createObject(item, side);
          current.set(key, obj);
          if (instant) Object.assign(obj, { phase: 'rest', cx: item.x, cz: item.z, y: 0, vy: 0 });
          else {
            Object.assign(obj, {
              phase: 'gather', cx: item.x, cz: item.z, y: 1.1, vy: 0, t: 0,
              delay: (modeChanged ? 0.3 : 0.12) + arriving * 0.06, landed: false,
            });
            obj.group.visible = false;
            arriving++;
          }
        }
        obj.x = item.x;
        obj.z = item.z;
        if (instant) { obj.cx = item.x; obj.cz = item.z; }
      }
    }
    this.targetAngle = angle;
    if (instant) {
      this.exiting.forEach((o) => this.removeObject(o));
      this.exiting.clear();
      this.angle = angle;
      this.omega = 0;
      for (const s of ['left', 'right']) { this.pend[s] = { phi: 0, w: 0 }; this.bob[s] = { s: 0, v: 0 }; }
      for (const s of ['left', 'right']) for (const o of this.objects[s].values()) { o.group.visible = true; o.group.position.set(o.cx, 0, o.cz); o.body.scale.setScalar(1); }
      this.place();
    }
  }

  clear() {
    for (const s of ['left', 'right']) {
      for (const o of this.objects[s].values()) this.removeObject(o);
      this.objects[s].clear();
    }
    this.exiting.forEach((o) => this.removeObject(o));
    this.exiting.clear();
    this.mode = null;
    this.targetAngle = 0;
  }

  /**
   * Highlight objects by id on each platform: { left: Set, right: Set }.
   * Highlighted objects pulse and carry a soft light, so a transformation
   * can show exactly which quantities it is talking about.
   */
  setHighlight(bySide = {}) {
    for (const side of ['left', 'right']) {
      const ids = bySide[side];
      for (const obj of this.objects[side].values()) {
        const on = !!ids?.has(obj.item.id);
        obj.hl = on;
        if (on && !obj.hlSprite) {
          const sp = new THREE.Sprite(this.gatherMat.clone());
          sp.material.opacity = 0.55;
          sp.scale.setScalar((obj.item.type === 'x' ? 0.9 : 0.8) * (obj.group.userData.scale ?? 1));
          sp.position.y = 0.3;
          obj.group.add(sp);
          obj.hlSprite = sp;
        } else if (!on && obj.hlSprite) {
          obj.hlSprite.parent?.remove(obj.hlSprite);
          obj.hlSprite.material.dispose();
          obj.hlSprite = null;
        }
      }
    }
  }

  flare(amount = 1) { this.coreFlare = Math.max(this.coreFlare, amount); }
  destabilize() { this.unstable = 1; this.omega += (Math.random() > 0.5 ? 1 : -1) * 0.08; }

  beamEnd(side, angle) {
    const sx = side === 'left' ? -ARM : ARM;
    return { x: sx * Math.cos(angle), y: PIVOT_Y + sx * Math.sin(angle) };
  }

  place() {
    if (this.model) {
      const m = this.model;
      m.beam.rotation.z = this.angle;
      for (const side of ['left', 'right']) {
        // Hangers are children of the beam: counter-rotate so the platforms
        // hang vertically, then add the pendulum swing.
        const h = m.hangers[side];
        h.rotation.z = -this.angle + this.pend[side].phi;
        h.position.y = m.hangerY + this.bob[side].s / m.scale;
      }
      m.gear1.rotation.z = this.angle * 3;
      m.gear2.rotation.z = -this.angle * 3 * (0.37 / 0.27);
      return;
    }
    this.beam.rotation.z = this.angle;
    // Gears turn with the beam (meshing ratios), so the mechanism reads as one machine.
    this.gearA.rotation.z = this.angle * 3;
    this.gearB.rotation.z = -this.angle * 3 * (0.42 / 0.26) + 0.2;
    this.gearC.rotation.z = -this.angle * 3 * (0.42 / 0.22) + 0.1;
    for (const side of ['left', 'right']) {
      const e = this.beamEnd(side, this.angle);
      const h = this.hangers[side];
      h.position.set(e.x, e.y + this.bob[side].s, 0);
      h.rotation.z = this.pend[side].phi;
    }
  }

  platformWorld(side, target) {
    return this.platforms[side].group.getWorldPosition(target);
  }

  step(dt, motion) {
    this.time += dt;
    const k = 24;
    const c = 4.6;
    if (!motion) {
      this.angle = this.targetAngle;
      this.omega = 0;
    } else {
      this.omega += (-k * (this.angle - this.targetAngle) - c * this.omega) * dt;
      this.angle += this.omega * dt;
    }
    for (const side of ['left', 'right']) {
      const e = this.beamEnd(side, this.angle);
      const vx = (e.x - this.prevX[side]) / Math.max(dt, 1e-4);
      const ax = (vx - this.prevV[side]) / Math.max(dt, 1e-4);
      this.prevX[side] = e.x;
      this.prevV[side] = vx;
      const p = this.pend[side];
      const b = this.bob[side];
      if (motion) {
        p.w += (-(9.8 / HANG) * Math.sin(p.phi) - 1.6 * p.w - THREE.MathUtils.clamp(ax, -30, 30) / HANG * Math.cos(p.phi)) * dt;
        p.phi += p.w * dt;
        b.v += (-90 * b.s - 11 * b.v) * dt;
        b.s += b.v * dt;
      } else {
        p.phi = 0; p.w = 0; b.s = 0; b.v = 0;
      }
      for (const obj of this.objects[side].values()) this.stepObject(obj, dt, side, motion);
    }
    for (const obj of [...this.exiting]) this.stepObject(obj, dt, obj.side, motion);
    this.place();
    this.stepSparks(dt);

    // Core, cage and orbiting rings.
    const t = this.time;
    this.coreFlare = Math.max(0, this.coreFlare - dt * 1.2);
    this.unstable = Math.max(0, this.unstable - dt * 1.4);
    const flick = this.unstable > 0 ? (Math.random() * 0.8 + 0.2) : 1;
    const pulse = 1 + Math.sin(t * 1.6) * 0.08 + this.coreFlare * 0.45;
    this.core.scale.setScalar(pulse * (1 - this.unstable * 0.2));
    if (this.model) this.model.core.scale.setScalar(pulse * (1 - this.unstable * 0.2));
    this.coreLight.intensity = ((this.coreLightBase ?? 5) + this.coreFlare * 9) * flick;
    this.halo.material.opacity = (0.3 + this.coreFlare * 0.3) * flick;
    const spin = motion ? 1 : 0.1;
    this.core.rotation.y += dt * 0.6 * spin;
    this.cage[0].rotation.y += dt * (0.5 + this.coreFlare * 3) * spin;
    this.cage[1].rotation.z += dt * (0.35 + this.coreFlare * 2) * spin;
    this.baseRings[0].rotation.z += dt * 0.06 * spin * (1 + this.coreFlare * 6);
    this.baseRings[1].rotation.z -= dt * 0.09 * spin * (1 + this.coreFlare * 6);
    this.baseRings[2].rotation.z += dt * 0.12 * spin;
    this.band.map.offset.x = this.band.emissive.offset.x = (t * 0.004 * spin) % 1;
    this.bandMat.emissiveIntensity = 1.3 + this.coreFlare * 2.5;
  }

  stepObject(obj, dt, side, motion) {
    const g = obj.group;
    if (obj.phase === 'leave') {
      obj.t += dt;
      const u = Math.min(1, obj.t / (motion ? 0.38 : 0.01));
      obj.body.scale.setScalar(Math.max(0.001, 1 - u * u));
      obj.ao.material.opacity = 0.55 * (1 - u);
      if (u >= 1) { this.exiting.delete(obj); this.removeObject(obj); }
      return;
    }
    const lx = motion ? 1 - Math.exp(-12 * dt) : 1;
    obj.cx += (obj.x - obj.cx) * lx;
    obj.cz += (obj.z - obj.cz) * lx;

    if (obj.phase === 'gather') {
      obj.t += dt;
      if (obj.t >= obj.delay) {
        obj.phase = 'drop';
        g.visible = true;
        obj.body.scale.setScalar(0.2);
        // Energy gathers where the artifact will appear.
        const s = new THREE.Sprite(this.gatherMat.clone());
        s.scale.setScalar(1.3);
        s.position.set(obj.cx, obj.y + 0.25, obj.cz);
        this.platforms[side].holder.add(s);
        s.userData.life = 0;
        obj.flash = s;
      }
    }
    if (obj.phase === 'drop') {
      obj.vy -= 15 * dt;
      obj.y += obj.vy * dt;
      const grow = Math.min(1, obj.body.scale.x + dt * 4);
      obj.body.scale.setScalar(grow);
      if (obj.y <= 0) {
        obj.y = 0;
        const impact = Math.abs(obj.vy);
        if (!obj.landed) { obj.landed = true; this.onLand?.(side, obj.item); }
        this.bob[side].v -= impact * 0.05 * obj.mass;
        this.omega += (side === 'left' ? 1 : -1) * impact * 0.0035 * obj.mass;
        if (impact > 1.3) obj.vy = impact * 0.25;
        else { obj.vy = 0; obj.phase = 'rest'; obj.body.scale.setScalar(1); }
      }
      obj.ao.material.opacity = 0.55 * THREE.MathUtils.clamp(1 - obj.y / 1.2, 0, 1);
    }
    if (obj.flash) {
      obj.flash.userData.life += dt;
      const l = obj.flash.userData.life / 0.45;
      obj.flash.scale.setScalar(1.3 * (1 - l * 0.7));
      obj.flash.material.opacity = Math.max(0, 1 - l);
      if (l >= 1) { obj.flash.parent?.remove(obj.flash); obj.flash.material.dispose(); obj.flash = null; }
    }
    if (obj.phase === 'rest') {
      const k = obj.hl && motion ? 1 + 0.07 * Math.sin(this.time * 9) : 1;
      obj.body.scale.setScalar(k);
    }
    if (obj.hlSprite) obj.hlSprite.material.opacity = 0.35 + (motion ? 0.25 * Math.sin(this.time * 9) : 0.2);
    const bobY = obj.float && motion ? Math.sin(this.time * 2 + obj.cx * 3) * 0.025 + obj.float : obj.float;
    g.position.set(obj.cx, obj.y + bobY, obj.cz);
    if (obj.body.userData.spin && motion) {
      const [core, r1, r2] = obj.body.userData.spin;
      if (core) { core.rotation.y += dt * 1.4; core.rotation.x += dt * 0.6; }
      if (r1) r1.rotation.y += dt * 0.9;
      if (r2) r2.rotation.x += dt * 1.3;
    }
    if (obj.body.userData.inner && motion) {
      obj.body.userData.inner.rotation.y += dt * 1.2;
      obj.body.userData.inner.rotation.x += dt * 0.7;
    }
  }

  /**
   * Swap in GLB models. The balance is placed at 1.4× (its proportions are
   * 1/1.4 of the procedural one), with platforms widened horizontally so the
   * same plate layout fits. Existing objects move to the new platforms.
   */
  attachModels(gltfs) {
    const box = new THREE.Box3();
    const size = new THREE.Vector3();
    const dims = (obj) => { box.setFromObject(obj); box.getSize(size); return size.clone(); };

    const heights = {};
    const widths = {};
    const depths = {};
    const objectModels = { heights, widths, depths };
    for (const type of ['w1', 'w5', 'w10', 'w50']) {
      const g = gltfs[`weight-${type.slice(1)}`]?.scene;
      if (!g) continue;
      const d = dims(g);
      objectModels[type] = g;
      heights[type] = d.y;
      widths[type] = d.x / 2;
      depths[type] = box.max.z;
    }
    if (gltfs['cube-x']) objectModels.x = gltfs['cube-x'].scene;
    this.objectModels = objectModels;

    const balance = gltfs.balance?.scene;
    if (!balance) {
      this.rebuildObjects();
      return;
    }
    const scale = 1.4;
    const widen = 1.3;
    const root = balance.clone(true);
    root.scale.setScalar(scale);
    root.position.y = BASE_Y;
    const node = (n) => root.getObjectByName(n);
    const beam = node('beam');
    const hangers = { left: node('hanger_left'), right: node('hanger_right') };
    const platforms = { left: node('platform_left'), right: node('platform_right') };
    const parts = [beam, hangers.left, hangers.right, platforms.left, platforms.right, node('gear_1'), node('gear_2'), node('core')];
    if (parts.some((p) => !p)) {
      console.warn('balance.glb is missing expected nodes; keeping the procedural balance.');
      this.rebuildObjects();
      return;
    }
    this.group.add(root);
    this.mech.visible = false;
    for (const side of ['left', 'right']) {
      hangers[side].scale.set(widen, 1, widen);
      // The model's single front chain hangs toward +z, in front of the
      // numbers. Turn only the chain meshes (not the platform, whose
      // contents must keep facing the camera) around the hanger's axis.
      for (const child of hangers[side].children) {
        if (child.isMesh && !/^platform_/.test(child.name)) child.rotation.y = Math.PI;
      }
      const holder = new THREE.Group();
      box.setFromObject(platforms[side]);
      holder.position.y = 0.1;
      holder.scale.set(1 / (scale * widen), 1 / scale, 1 / (scale * widen));
      platforms[side].add(holder);
      for (const obj of this.objects[side].values()) holder.add(obj.group);
      this.platforms[side] = { group: platforms[side], holder };
    }
    for (const obj of this.exiting) obj.group.parent?.remove(obj.group);
    this.model = {
      root, beam, hangers, scale, hangerY: hangers.left.position.y,
      gear1: node('gear_1'), gear2: node('gear_2'), core: node('core'),
    };
    root.updateMatrixWorld(true);
    this.model.core.getWorldPosition(this.corePoint);
    this.coreLight.position.copy(this.corePoint).add(new THREE.Vector3(0, 0, 0.3));
    // The model's core already glows; a softer light avoids blowing it out.
    this.halo.visible = false;
    this.coreLightBase = 2.5;
    this.place();
    this.rebuildObjects();
  }

  /** Recreate resting objects so ones made before the models loaded use them too. */
  rebuildObjects() {
    for (const side of ['left', 'right']) {
      for (const [key, old] of this.objects[side]) {
        const obj = this.createObject(old.item, side);
        for (const k of ['phase', 'cx', 'cz', 'x', 'z', 'y', 'vy', 't', 'delay', 'landed']) obj[k] = old[k];
        obj.group.visible = old.group.visible;
        obj.group.position.copy(old.group.position);
        obj.body.scale.copy(old.body.scale);
        this.removeObject(old);
        this.objects[side].set(key, obj);
      }
    }
  }

  dispose() {
    this.clear();
    this.disposables.forEach((d) => d.dispose());
    this.tokenCache.forEach(({ texture, material }) => { texture.dispose(); material.dispose(); });
    Object.values(this.badgeMats).forEach((m) => m.dispose());
  }
}
