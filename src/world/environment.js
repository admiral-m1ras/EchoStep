import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { skyShader, cloudShader, shaftShader, energyShader, dustShader, portalShader } from './shaders.js';
import * as TX from './textures.js';

/**
 * The Chamber of Balance: a floating observatory above an ocean of clouds.
 *
 * Composition (gameplay camera looks toward −z):
 *   foreground — drifting stone fragments at the frame edges
 *   midground  — the circular floor, dais, colonnades, great ring gate,
 *                rotating mechanical rings, light shafts, dust
 *   background — floating islands, obelisks, a distant ring, mountains,
 *                cloud sea and sky
 */

export const PRESETS = {
  menu: {
    zenith: '#22355A', horizon: '#EFA676', ground: '#5E5360', sun: '#FFC98E', sunDir: [-0.85, 0.32, -0.55], sunI: 4.6,
    hemiSky: '#9DB4DA', hemiGround: '#6B5040', hemiI: 0.38, fog: '#C99B84', fogD: 0.0038,
    cloudLit: '#FFDDBC', cloudShade: '#6C6A92', energy: '#5FF2E2', stars: 0, exposure: 0.95,
    warm: [1.05, 1.0, 0.94], cool: [0.94, 0.98, 1.06],
  },
  1: { // Awakening — dawn
    zenith: '#2A4069', horizon: '#F2AE82', ground: '#62566A', sun: '#FFCB98', sunDir: [-0.8, 0.3, -0.6], sunI: 4.4,
    hemiSky: '#A9BEE0', hemiGround: '#70584A', hemiI: 0.42, fog: '#CDA48E', fogD: 0.0038,
    cloudLit: '#FFE1C8', cloudShade: '#7C7FA2', energy: '#5FF2E2', stars: 0, exposure: 1.0,
    warm: [1.05, 1.0, 0.94], cool: [0.94, 0.98, 1.06],
  },
  2: { // Resonance — clear day
    zenith: '#2D68B0', horizon: '#CFE2F0', ground: '#8796A8', sun: '#FFF2DA', sunDir: [-0.42, 0.72, -0.62], sunI: 3.7,
    hemiSky: '#C4DBF6', hemiGround: '#8A7A64', hemiI: 0.5, fog: '#BBD0E2', fogD: 0.0034,
    cloudLit: '#FFFFFF', cloudShade: '#9BAFC7', energy: '#5FF2E2', stars: 0, exposure: 0.95,
    warm: [1.02, 1.0, 0.97], cool: [0.97, 0.99, 1.04],
  },
  3: { // Equilibrium — golden hour
    zenith: '#243A66', horizon: '#FFA75A', ground: '#6A5246', sun: '#FFBE70', sunDir: [0.8, 0.28, -0.6], sunI: 4.6,
    hemiSky: '#AAB6D8', hemiGround: '#7A5638', hemiI: 0.4, fog: '#E2AF82', fogD: 0.0044,
    cloudLit: '#FFD9A6', cloudShade: '#8A788C', energy: '#5FF2E2', stars: 0, exposure: 1.0,
    warm: [1.07, 1.0, 0.9], cool: [0.92, 0.97, 1.08],
  },
  4: { // Fracture — storm dusk
    zenith: '#1C2230', horizon: '#6C6776', ground: '#2E3038', sun: '#D09A80', sunDir: [-0.2, 0.2, -1], sunI: 1.8,
    hemiSky: '#7D87A0', hemiGround: '#3A3230', hemiI: 0.45, fog: '#55566A', fogD: 0.0058,
    cloudLit: '#A3A1AE', cloudShade: '#383A48', energy: '#FFA070', stars: 0, exposure: 1.05,
    warm: [1.0, 0.98, 0.96], cool: [0.9, 0.96, 1.1],
  },
  5: { // Silence — night
    zenith: '#040915', horizon: '#1B2A47', ground: '#0C1220', sun: '#A8C2FF', sunDir: [0.3, 0.55, -1], sunI: 1.15,
    hemiSky: '#5D72A0', hemiGround: '#1A1A22', hemiI: 0.55, fog: '#18243C', fogD: 0.0048,
    cloudLit: '#6B7DA8', cloudShade: '#141B2C', energy: '#5FF2E2', stars: 1, exposure: 1.15,
    warm: [0.98, 1.0, 1.02], cool: [0.9, 0.97, 1.12],
  },
};

const C = (hex) => new THREE.Color(hex);

/** Deterministic 3D value noise for displacing mountain geometry. */
function noise3(x, y, z) {
  const h = (a, b, c) => {
    const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453;
    return s - Math.floor(s);
  };
  const xi = Math.floor(x); const yi = Math.floor(y); const zi = Math.floor(z);
  const xf = x - xi; const yf = y - yi; const zf = z - zi;
  const u = (t) => t * t * (3 - 2 * t);
  let v = 0;
  for (let dx = 0; dx < 2; dx++) for (let dy = 0; dy < 2; dy++) for (let dz = 0; dz < 2; dz++) {
    const w = (dx ? u(xf) : 1 - u(xf)) * (dy ? u(yf) : 1 - u(yf)) * (dz ? u(zf) : 1 - u(zf));
    v += w * h(xi + dx, yi + dy, zi + dz);
  }
  return v;
}

function latheIsland(radius, depth, steps = 4) {
  const pts = [new THREE.Vector2(0.001, -depth)];
  for (let i = steps; i >= 1; i--) {
    const t = i / steps;
    pts.push(new THREE.Vector2(radius * (1 - t * 0.82) + 0.001, -depth * t * 0.92));
    pts.push(new THREE.Vector2(radius * (1 - t * 0.82) + radius * 0.06, -depth * t * 0.92 + depth * 0.03));
  }
  pts.push(new THREE.Vector2(radius * 0.97, -0.5));
  pts.push(new THREE.Vector2(radius, -0.35));
  pts.push(new THREE.Vector2(radius, -0.06));
  pts.push(new THREE.Vector2(radius - 0.06, 0));
  pts.push(new THREE.Vector2(0.001, 0));
  return new THREE.LatheGeometry(pts, 96);
}

export function buildEnvironment(scene, { quality, materials, renderer }) {
  const disposables = [];
  const updaters = [];
  const q = quality;
  const root = new THREE.Group();
  root.name = 'environment';
  scene.add(root);

  const sunDir = new THREE.Vector3(-0.5, 0.2, -1).normalize();
  const sunColor = C('#FFD3A2');
  const fogColor = C('#D9B79B');
  const energyColor = C('#5FF2E2');

  /* ---------------------------------------------------------------- sky */
  const skyMat = new THREE.ShaderMaterial({
    ...skyShader,
    uniforms: THREE.UniformsUtils.clone(skyShader.uniforms),
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  Object.assign(skyMat.uniforms, {
    uZenith: { value: C('#36557F') }, uHorizon: { value: C('#F3BC8E') }, uGround: { value: C('#7B6E70') },
    uSunDir: { value: sunDir }, uSunColor: { value: sunColor }, uStars: { value: 0 }, uTime: { value: 0 },
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(900, 48, 24), skyMat);
  sky.frustumCulled = false;
  sky.renderOrder = -10;
  root.add(sky);

  /* --------------------------------------------------------- cloud sea */
  const cloudMat = new THREE.ShaderMaterial({ ...cloudShader, uniforms: THREE.UniformsUtils.clone(cloudShader.uniforms), fog: false });
  Object.assign(cloudMat.uniforms, {
    uTime: { value: 0 }, uSunDir: { value: sunDir }, uSunColor: { value: sunColor },
    uLit: { value: C('#FFE4C7') }, uShade: { value: C('#7E7FA2') }, uFog: { value: fogColor },
    uOctaves: { value: q.cloudOctaves },
  });
  const clouds = new THREE.Mesh(new THREE.PlaneGeometry(2400, 2400, 1, 1), cloudMat);
  clouds.rotation.x = -Math.PI / 2;
  clouds.position.y = -42;
  root.add(clouds);

  /* --------------------------------------------------------- mountains */
  const mountainMat = new THREE.MeshStandardMaterial({ color: '#6D6A7A', roughness: 1, flatShading: true });
  const mountains = new THREE.Group();
  const peaks = [
    [-0.55, 520, 110, 160], [-0.3, 640, 140, 210], [-0.12, 470, 80, 120], [0.18, 700, 170, 260],
    [0.42, 560, 120, 170], [0.7, 480, 90, 130], [-0.85, 600, 130, 150], [0.95, 650, 110, 190],
  ];
  peaks.forEach(([ang, dist, rad, height], i) => {
    // Distant and hazy: 4× fewer triangles than the first version, no visible difference.
    const geo = new THREE.ConeGeometry(rad, height, q.mountainSegments ?? 64, q.mountainRings ?? 20, true);
    const pos = geo.attributes.position;
    const v = new THREE.Vector3();
    for (let k = 0; k < pos.count; k++) {
      v.fromBufferAttribute(pos, k);
      const t = (v.y + height / 2) / height;
      let n = 0;
      let amp = 1;
      let fr = 0.02;
      for (let o = 0; o < 4; o++) {
        n += (noise3(v.x * fr + i * 9, v.y * fr, v.z * fr) - 0.5) * amp;
        amp *= 0.5;
        fr *= 2.3;
      }
      const ridge = 1 + n * 1.1 * (1 - t * 0.3);
      v.x *= ridge; v.z *= ridge;
      v.y += n * height * 0.22 * (1 - t * 0.6);
      pos.setXYZ(k, v.x, v.y, v.z);
    }
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mountainMat);
    const a = -Math.PI / 2 + ang * 1.4;
    m.position.set(Math.cos(a) * dist, -42 - height * 0.12, Math.sin(a) * dist);
    m.rotation.y = i * 1.3;
    mountains.add(m);
  });
  root.add(mountains);

  /* ------------------------------------------------- the floating island */
  const stone = materials.stone;
  const island = new THREE.Mesh(latheIsland(16, 15, 5), stone);
  island.receiveShadow = true;
  island.castShadow = q.shadows;
  root.add(island);

  const floorTex = TX.floorTextures(q.textureSize * 2);
  disposables.push(floorTex.map, floorTex.roughness);
  const floorMat = new THREE.MeshStandardMaterial({
    map: floorTex.map, roughnessMap: floorTex.roughness, roughness: 0.55, metalness: 0.0, envMapIntensity: 1.2,
  });
  const floor = new THREE.Mesh(new THREE.CircleGeometry(15.94, 128), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = 0.002;
  floor.receiveShadow = true;
  root.add(floor);

  // Gold edge band and the glowing rim beneath the island lip.
  const goldRim = new THREE.Mesh(new THREE.TorusGeometry(15.98, 0.07, 8, 200), materials.gold);
  goldRim.rotation.x = Math.PI / 2;
  goldRim.position.y = -0.04;
  root.add(goldRim);
  const underGlow = new THREE.Mesh(new THREE.TorusGeometry(15.3, 0.05, 6, 200), materials.energy);
  underGlow.rotation.x = Math.PI / 2;
  underGlow.position.y = -0.7;
  root.add(underGlow);
  for (const [r, y] of [[12.5, -3.2], [8.8, -7.4], [5.2, -11]]) {
    const band = new THREE.Mesh(new THREE.TorusGeometry(r, 0.22, 10, 160), materials.darkMetal);
    band.rotation.x = Math.PI / 2;
    band.position.y = y;
    root.add(band);
  }

  // Energy channels inlaid in the floor (custom shader, additive).
  const energyMat = new THREE.ShaderMaterial({
    ...energyShader,
    uniforms: THREE.UniformsUtils.clone(energyShader.uniforms),
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  energyMat.uniforms.uColor.value = energyColor;
  const energy = new THREE.Mesh(new THREE.CircleGeometry(15.5, 128), energyMat);
  energy.rotation.x = -Math.PI / 2;
  energy.position.y = 0.012;
  root.add(energy);

  // Dais under the artifact.
  for (const [r, y, h] of [[5.0, 0, 0.32], [3.9, 0.32, 0.3]]) {
    const step = new THREE.Mesh(new THREE.CylinderGeometry(r, r + 0.08, h, 96), stone);
    step.position.y = y + h / 2;
    step.castShadow = step.receiveShadow = true;
    root.add(step);
    const inlay = new THREE.Mesh(new THREE.TorusGeometry(r - 0.02, 0.03, 6, 120), materials.gold);
    inlay.rotation.x = Math.PI / 2;
    inlay.position.y = y + h + 0.005;
    root.add(inlay);
  }

  /* ---------------------------------------------------- the great gate */
  const gate = new THREE.Group();
  gate.position.set(0, 10.2, -16);
  root.add(gate);
  const ringShape = new THREE.Shape();
  ringShape.absarc(0, 0, 11.6, 0, Math.PI * 2, false);
  const hole = new THREE.Path();
  hole.absarc(0, 0, 8.9, 0, Math.PI * 2, true);
  ringShape.holes.push(hole);
  const gateGeo = new THREE.ExtrudeGeometry(ringShape, { depth: 2.2, bevelEnabled: true, bevelThickness: 0.35, bevelSize: 0.3, bevelSegments: 3, curveSegments: 128 });
  gateGeo.translate(0, 0, -1.1);
  const gateMesh = new THREE.Mesh(gateGeo, stone);
  gateMesh.castShadow = q.shadows;
  gateMesh.receiveShadow = true;
  gate.add(gateMesh);
  // Gold studs around the face, instanced.
  const studCount = 36;
  const studs = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.22, 0.22, 0.2, 16), materials.gold, studCount);
  const m4 = new THREE.Matrix4();
  const quat = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0));
  for (let i = 0; i < studCount; i++) {
    const a = (i / studCount) * Math.PI * 2;
    m4.compose(new THREE.Vector3(Math.cos(a) * 10.25, Math.sin(a) * 10.25, 1.48), quat, new THREE.Vector3(1, 1, 1));
    studs.setMatrixAt(i, m4);
  }
  gate.add(studs);
  const innerGlow = new THREE.Mesh(new THREE.TorusGeometry(8.95, 0.06, 8, 200), materials.energy);
  innerGlow.position.z = 1.2;
  gate.add(innerGlow);
  // Buttresses
  for (const sx of [-1, 1]) {
    const b = new THREE.Mesh(new RoundedBoxGeometry(3.2, 7, 4.2, 4, 0.3), stone);
    b.position.set(sx * 10.4, -7.2, 0);
    b.castShadow = q.shadows;
    b.receiveShadow = true;
    gate.add(b);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 5.6, 0.08), materials.energy);
    strip.position.set(sx * 10.4, -7.2, 2.14);
    gate.add(strip);
  }
  // Portal surface — lights up when a level is completed.
  const portalMat = new THREE.ShaderMaterial({
    ...portalShader, uniforms: THREE.UniformsUtils.clone(portalShader.uniforms),
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  portalMat.uniforms.uColor.value = energyColor;
  const portal = new THREE.Mesh(new THREE.CircleGeometry(8.9, 96), portalMat);
  gate.add(portal);

  // Mechanical rings turning inside the gate.
  const rings = new THREE.Group();
  gate.add(rings);
  const ringA = new THREE.Mesh(new THREE.TorusGeometry(8.1, 0.17, 12, 200), materials.darkMetal);
  const ringB = new THREE.Mesh(new THREE.TorusGeometry(7.3, 0.07, 8, 200), materials.gold);
  const ringC = new THREE.Mesh(new THREE.TorusGeometry(6.5, 0.05, 8, 200), materials.gold);
  ringC.rotation.x = 1.1;
  const ticks = new THREE.InstancedMesh(new THREE.BoxGeometry(0.08, 0.5, 0.2), materials.gold, 72);
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * Math.PI * 2;
    m4.compose(new THREE.Vector3(Math.cos(a) * 8.1, Math.sin(a) * 8.1, 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, a + Math.PI / 2)), new THREE.Vector3(1, i % 6 === 0 ? 1.8 : 1, 1));
    ticks.setMatrixAt(i, m4);
  }
  ringA.add(ticks);
  const ringGlow = new THREE.Mesh(new THREE.TorusGeometry(6.5, 0.035, 6, 200), materials.energy);
  ringC.add(ringGlow);
  rings.add(ringA, ringB, ringC);

  /* ------------------------------------------------------- colonnades */
  const pillarGeo = new RoundedBoxGeometry(1.5, 17, 1.5, 4, 0.18);
  const capGeo = new RoundedBoxGeometry(2.2, 0.9, 2.2, 3, 0.15);
  const pillarAngles = [150, 165, 180, 195, 345, 360, 15, 30].map((d) => THREE.MathUtils.degToRad(d));
  const pillarCount = pillarAngles.length;
  const pillars = new THREE.InstancedMesh(pillarGeo, stone, pillarCount);
  const caps = new THREE.InstancedMesh(capGeo, stone, pillarCount * 2);
  const strips = new THREE.InstancedMesh(new THREE.BoxGeometry(0.07, 13, 0.07), materials.energy, pillarCount);
  pillars.castShadow = q.shadows;
  pillars.receiveShadow = caps.receiveShadow = true;
  const ident = new THREE.Quaternion();
  const pillarSpots = [];
  pillarAngles.forEach((a, i) => {
    const x = Math.cos(a) * 14.2;
    const z = Math.sin(a) * 14.2 * 0.85 - 2;
    const rot = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -a + Math.PI / 2, 0));
    pillarSpots.push({ x, z, yaw: -a + Math.PI / 2 + Math.PI });
    m4.compose(new THREE.Vector3(x, 8.5, z), rot, new THREE.Vector3(1, 1, 1));
    pillars.setMatrixAt(i, m4);
    m4.compose(new THREE.Vector3(x, 17.3, z), rot, new THREE.Vector3(1, 1, 1));
    caps.setMatrixAt(i * 2, m4);
    m4.compose(new THREE.Vector3(x, 0.45, z), rot, new THREE.Vector3(1, 1, 1));
    caps.setMatrixAt(i * 2 + 1, m4);
    const inward = new THREE.Vector3(-x, 0, -z).normalize().multiplyScalar(0.78);
    m4.compose(new THREE.Vector3(x + inward.x, 8.5, z + inward.z), ident, new THREE.Vector3(1, 1, 1));
    strips.setMatrixAt(i, m4);
  });
  root.add(pillars, caps, strips);
  // Lintels spanning neighbouring pillars.
  const lintelGeo = new RoundedBoxGeometry(1, 1.1, 1.8, 3, 0.15);
  const lintels = [];
  for (const [i, j] of [[0, 1], [1, 2], [2, 3], [4, 5], [5, 6], [6, 7]]) {
    const a = pillarAngles[i]; const b = pillarAngles[j];
    const pa = new THREE.Vector3(Math.cos(a) * 14.2, 18.2, Math.sin(a) * 14.2 * 0.85 - 2);
    const pb = new THREE.Vector3(Math.cos(b) * 14.2, 18.2, Math.sin(b) * 14.2 * 0.85 - 2);
    const lintel = new THREE.Mesh(lintelGeo, stone);
    lintel.position.copy(pa).lerp(pb, 0.5);
    lintel.scale.x = pa.distanceTo(pb) + 1.6;
    lintel.lookAt(pb.x, 18.2, pb.z);
    lintel.rotateY(Math.PI / 2);
    lintel.castShadow = q.shadows;
    root.add(lintel);
    lintels.push(lintel);
  }

  /* -------------------------------------------- floating islands, far */
  const floaters = [];
  const islandSpecs = [
    [-34, 6, -30, 4.5, 6], [38, 2, -38, 5.5, 7], [-58, 14, -80, 7, 9], [62, 18, -96, 8, 10],
    [-22, -9, 24, 3, 4], [30, -7, 18, 3.5, 4.5], [8, 26, -120, 6, 8],
  ];
  islandSpecs.forEach(([x, y, z, r, d], i) => {
    const g = new THREE.Group();
    const isl = new THREE.Mesh(latheIsland(r, d, 3), stone);
    isl.castShadow = false;
    g.add(isl);
    if (i % 2 === 0) {
      const ob = new THREE.Mesh(new RoundedBoxGeometry(r * 0.28, r * 2.2, r * 0.28, 2, 0.1), stone);
      ob.position.y = r * 1.1;
      g.add(ob);
      const glow = new THREE.Mesh(new THREE.BoxGeometry(0.06, r * 1.6, 0.06), materials.energy);
      glow.position.set(0, r * 1.1, r * 0.15);
      g.add(glow);
    } else {
      const arch = new THREE.Mesh(new THREE.TorusGeometry(r * 0.7, r * 0.1, 8, 48, Math.PI), stone);
      arch.position.y = 0;
      g.add(arch);
    }
    g.position.set(x, y, z);
    g.userData = { base: y, phase: i * 1.7, amp: 0.4 + (i % 3) * 0.25, r };
    root.add(g);
    floaters.push(g);
  });
  // Distant monumental ring and obelisks
  const farRing = new THREE.Mesh(new THREE.TorusGeometry(46, 3.2, 16, 160), stone);
  farRing.position.set(-120, 40, -320);
  farRing.rotation.set(0.2, 0.7, 0.1);
  root.add(farRing);
  for (const [x, z, h] of [[110, -260, 90], [150, -210, 60], [-200, -180, 70]]) {
    const ob = new THREE.Mesh(new THREE.BoxGeometry(6, h, 6), stone);
    ob.position.set(x, h / 2 - 50, z);
    root.add(ob);
  }

  /* ------------------------------------------------ foreground shards */
  const shardGeo = new THREE.DodecahedronGeometry(1, 0);
  const shards = [];
  for (const [x, y, z, s] of [[-10.5, 8.6, 7.5, 0.7], [10.8, 9.4, 6.5, 0.5], [-12.5, 3.2, 4, 0.45], [12.2, 2.2, 3.5, 0.6]]) {
    const sh = new THREE.Mesh(shardGeo, stone);
    sh.position.set(x, y, z);
    sh.scale.set(s, s * 1.5, s);
    sh.userData = { base: y, phase: x };
    root.add(sh);
    shards.push(sh);
  }

  /* ---------------------------------------------------- light shafts */
  const shaftMat = new THREE.ShaderMaterial({
    ...shaftShader, uniforms: THREE.UniformsUtils.clone(shaftShader.uniforms),
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  shaftMat.uniforms.uColor.value = sunColor;
  const shafts = new THREE.Group();
  for (const [x, w, int] of [[-4, 4.5, 0.32], [3, 3.2, 0.22], [7, 2.2, 0.18]]) {
    const geo = new THREE.CylinderGeometry(w * 0.6, w, 34, 24, 1, true);
    const m = shaftMat.clone();
    m.uniforms.uColor.value = sunColor;
    m.uniforms.uIntensity.value = int;
    const s = new THREE.Mesh(geo, m);
    s.position.set(x, 8, -6);
    s.userData.base = int;
    shafts.add(s);
  }
  root.add(shafts);

  /* ------------------------------------------------------------ dust */
  const dustCount = q.dust;
  const dustGeo = new THREE.BufferGeometry();
  const dp = new Float32Array(dustCount * 3);
  const ds = new Float32Array(dustCount);
  for (let i = 0; i < dustCount; i++) {
    dp[i * 3] = (Math.random() - 0.5) * 30;
    dp[i * 3 + 1] = Math.random() * 12;
    dp[i * 3 + 2] = (Math.random() - 0.5) * 26 - 2;
    ds[i] = Math.random();
  }
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dp, 3));
  dustGeo.setAttribute('aSeed', new THREE.BufferAttribute(ds, 1));
  const dustMat = new THREE.ShaderMaterial({
    ...dustShader, uniforms: THREE.UniformsUtils.clone(dustShader.uniforms),
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  dustMat.uniforms.uColor.value = C('#FFE2B8');
  dustMat.uniforms.uPixelRatio.value = renderer.getPixelRatio();
  const dust = new THREE.Points(dustGeo, dustMat);
  dust.frustumCulled = false;
  root.add(dust);

  /* --------------------------------------------------- instancing */
  /**
   * Turns a loaded model into InstancedMeshes (one per part). set(i, matrix)
   * places instance i; the part's own transform inside the model is kept.
   */
  function instanceModel(model, count, { cast }) {
    model.updateMatrixWorld(true);
    const group = new THREE.Group();
    const parts = [];
    model.traverse((o) => {
      if (!o.isMesh) return;
      const im = new THREE.InstancedMesh(o.geometry, o.material, count);
      im.castShadow = cast;
      im.receiveShadow = true;
      im.frustumCulled = false;
      group.add(im);
      parts.push({ im, local: o.matrixWorld.clone() });
    });
    const tmp = new THREE.Matrix4();
    return {
      group,
      set(i, m) {
        for (const p of parts) { tmp.multiplyMatrices(m, p.local); p.im.setMatrixAt(i, tmp); p.im.instanceMatrix.needsUpdate = true; }
      },
    };
  }
  let islandInst = null;
  let islandPlacement = [];
  const islandM = new THREE.Matrix4();
  function placeIslands() {
    islandPlacement.forEach(({ g, k, dy }, i) => {
      islandM.compose(
        new THREE.Vector3(g.position.x, g.position.y + dy, g.position.z),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0, g.userData.phase, 0)),
        new THREE.Vector3(k, k, k),
      );
      islandInst.set(i, islandM);
    });
  }

  /* --------------------------------------------------------- update */
  const state = { ringSpeed: 1, pulse: -1, gather: 0, portal: 0, unstable: 0 };

  function update(t, dt, motion) {
    const m = motion ? 1 : 0;
    skyMat.uniforms.uTime.value = t;
    cloudMat.uniforms.uTime.value = t * (motion ? 1 : 0.2);
    energyMat.uniforms.uTime.value = t;
    dustMat.uniforms.uTime.value = motion ? t : 0;
    portalMat.uniforms.uTime.value = t;
    shafts.children.forEach((s, i) => { s.material.uniforms.uTime.value = t + i * 3; });
    const rs = state.ringSpeed * (motion ? 1 : 0.15);
    ringA.rotation.z += dt * 0.05 * rs;
    ringB.rotation.z -= dt * 0.08 * rs;
    ringC.rotation.y += dt * 0.11 * rs;
    floaters.forEach((g) => { g.position.y = g.userData.base + Math.sin(t * 0.25 + g.userData.phase) * g.userData.amp * m; });
    if (islandInst && motion) placeIslands();
    shards.forEach((s) => {
      s.position.y = s.userData.base + Math.sin(t * 0.3 + s.userData.phase) * 0.25 * m;
      s.rotation.y += dt * 0.05 * m;
      s.rotation.x += dt * 0.03 * m;
    });
    // Ring speed relaxes back to idle after an activation.
    state.ringSpeed += (1 - state.ringSpeed) * Math.min(1, dt * 0.8);
    if (state.pulse >= 0) {
      state.pulse += dt * 9;
      if (state.pulse > 18) state.pulse = -1;
    }
    energyMat.uniforms.uPulse.value = state.pulse;
    state.unstable = Math.max(0, state.unstable - dt * 1.6);
    energyMat.uniforms.uUnstable.value = state.unstable;
    dustMat.uniforms.uGather.value += (state.gather - dustMat.uniforms.uGather.value) * Math.min(1, dt * 1.5);
    portalMat.uniforms.uOpen.value += (state.portal - portalMat.uniforms.uOpen.value) * Math.min(1, dt * 1.2);
  }

  function applyPreset(p, k = 1) {
    const lerpC = (col, hex) => col.lerp(C(hex), k);
    lerpC(skyMat.uniforms.uZenith.value, p.zenith);
    lerpC(skyMat.uniforms.uHorizon.value, p.horizon);
    lerpC(skyMat.uniforms.uGround.value, p.ground);
    lerpC(sunColor, p.sun);
    sunDir.lerp(new THREE.Vector3(...p.sunDir).normalize(), k).normalize();
    lerpC(fogColor, p.fog);
    lerpC(cloudMat.uniforms.uLit.value, p.cloudLit);
    lerpC(cloudMat.uniforms.uShade.value, p.cloudShade);
    lerpC(energyColor, p.energy);
    skyMat.uniforms.uStars.value += (p.stars - skyMat.uniforms.uStars.value) * k;
    mountainMat.color.lerp(C(p.fog).multiplyScalar(0.45), k);
  }

  return {
    root, update, applyPreset, state, sunDir, sunColor, fogColor, energyColor, energyMat, shafts, portal,
    /** Replace procedural pillars and floating islands with GLB models. */
    attachModels(gltfs) {
      const column = gltfs.column?.scene;
      if (column) {
        // One instanced draw per material instead of one per pillar and part.
        const k = 0.88; // keeps the base inside the island rim
        const inst = instanceModel(column, pillarSpots.length, { cast: q.shadows });
        const M = new THREE.Matrix4();
        pillarSpots.forEach((spot, i) => {
          M.compose(new THREE.Vector3(spot.x, 0, spot.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, spot.yaw, 0)), new THREE.Vector3(k, k, k));
          inst.set(i, M);
        });
        root.add(inst.group);
        pillars.visible = caps.visible = strips.visible = false;
        for (const l of lintels) l.position.y = 17 * k + 0.5;
      }
      const island = gltfs.island?.scene;
      if (island) {
        const box = new THREE.Box3().setFromObject(island);
        const h = box.max.y - box.min.y;
        islandInst = instanceModel(island, floaters.length, { cast: false });
        islandInst.group.matrixAutoUpdate = false;
        root.add(islandInst.group);
        islandPlacement = floaters.map((g) => {
          const k = (g.userData.r / 5) * 1.15;
          g.children.forEach((child) => { child.visible = false; });
          // The rock top sits near the group origin, where the old island top was.
          return { g, k, dy: -h * 0.52 * k };
        });
        placeIslands();
      }
    },
    skyScene() {
      const s = new THREE.Scene();
      s.add(new THREE.Mesh(sky.geometry, skyMat));
      return s;
    },
    dispose() {
      disposables.forEach((d) => d.dispose());
    },
  };
}
