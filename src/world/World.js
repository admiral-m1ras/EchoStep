import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { buildEnvironment, PRESETS } from './environment.js';
import { Artifact, PIVOT_Y } from './artifact.js';
import { gradeShader } from './shaders.js';
import * as TX from './textures.js';
import { addSurfaceDetail, DETAIL } from './surface.js';

/**
 * The living world behind every screen. One renderer, one scene, a camera
 * director that moves between composed shots, and hooks the game calls to
 * make the chamber react to mathematics.
 */

export const QUALITY = {
  low: { mountainSegments: 40, mountainRings: 10, pixelRatio: 1, shadows: false, shadowSize: 1024, post: false, dust: 160, cloudOctaves: 3, textureSize: 512, sparks: 240, sparksPerObject: 8 },
  medium: { mountainSegments: 64, mountainRings: 20, pixelRatio: 1.25, shadows: true, shadowSize: 1024, post: true, dust: 420, cloudOctaves: 4, textureSize: 1024, sparks: 500, sparksPerObject: 14 },
  high: { mountainSegments: 80, mountainRings: 26, pixelRatio: 2, shadows: true, shadowSize: 2048, post: true, dust: 800, cloudOctaves: 5, textureSize: 1024, sparks: 800, sparksPerObject: 20 },
};

export function detectQuality() {
  const coarse = matchMedia('(pointer: coarse)').matches;
  const cores = navigator.hardwareConcurrency || 4;
  if (coarse || cores <= 4) return 'low';
  return 'medium';
}

const SHOTS = {
  // Gameplay: straight on, so a balanced beam is horizontal on screen.
  gameplay: { pos: [0, 4.7, 13.4], target: [0, 3.95, 0], fov: 34 },
  complete: { pos: [0, 8.5, 30], target: [0, 8.2, -10], fov: 40 },
};

const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

export class World {
  constructor(host, { quality = 'medium', reducedMotion = () => false, onLand } = {}) {
    this.host = host;
    this.qualityName = quality;
    this.q = QUALITY[quality];
    this.reducedMotion = reducedMotion;
    this.onLand = onLand;
    this.frameListeners = new Set();
    this.mode = 'menu';
    this.time = 0;
    this.paused = false;
    this.mouse = new THREE.Vector2();
    this.mouseSmooth = new THREE.Vector2();
    this.shake = 0;
    this.illumination = 0;
    this.presetKey = 'menu';
    this.presetBlend = 1;
    this.fps = { frames: 0, time: 0, checked: false };

    this.initRenderer();
    this.initScene();
    this.camPos = new THREE.Vector3();
    this.camTarget = new THREE.Vector3();
    this.transition = null;
    this.setMode('menu', { instant: true });
    this.resize();
    window.addEventListener('resize', this.onResize = () => this.resize());
    window.addEventListener('pointermove', this.onPointer = (e) => {
      this.mouse.set((e.clientX / window.innerWidth) * 2 - 1, (e.clientY / window.innerHeight) * 2 - 1);
    });
    this.lastFrame = performance.now();
    this.loop = this.loop.bind(this);
    this.raf = requestAnimationFrame(this.loop);
  }

  initRenderer() {
    const r = new THREE.WebGLRenderer({ antialias: !this.q.post, powerPreference: 'high-performance', stencil: false });
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.q.pixelRatio));
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.0;
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.shadowMap.enabled = this.q.shadows;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.domElement.className = 'world-canvas';
    r.domElement.setAttribute('aria-hidden', 'true');
    r.domElement.addEventListener('webglcontextlost', (e) => e.preventDefault());
    this.host.appendChild(r.domElement);
    this.renderer = r;
  }

  initScene() {
    const scene = new THREE.Scene();
    this.scene = scene;
    this.camera = new THREE.PerspectiveCamera(38, 1, 0.1, 2000);

    const brushed = TX.brushedTexture(this.q.textureSize / 2);
    const stoneTex = TX.stoneTextures(this.q.textureSize);
    stoneTex.map.repeat.set(3, 3);
    stoneTex.roughness.repeat.set(3, 3);
    this.textures = [brushed, stoneTex.map, stoneTex.roughness];
    this.materials = {
      stone: new THREE.MeshStandardMaterial({ map: stoneTex.map, roughnessMap: stoneTex.roughness, roughness: 0.9, metalness: 0, color: '#E4DACB' }),
      ceramic: new THREE.MeshPhysicalMaterial({ color: '#F4EEDF', roughness: 0.38, metalness: 0, clearcoat: 0.6, clearcoatRoughness: 0.25 }),
      darkMetal: new THREE.MeshStandardMaterial({ color: '#2B2E33', metalness: 0.9, roughness: 0.42, roughnessMap: brushed }),
      gold: new THREE.MeshStandardMaterial({ color: '#C9A04E', metalness: 1, roughness: 0.28 }),
      energy: new THREE.MeshBasicMaterial({ color: new THREE.Color('#5FF2E2').multiplyScalar(2.1) }),
    };

    addSurfaceDetail(this.materials.stone, DETAIL.stone);
    addSurfaceDetail(this.materials.ceramic, DETAIL.ceramic);
    addSurfaceDetail(this.materials.darkMetal, DETAIL.metal);
    addSurfaceDetail(this.materials.gold, DETAIL.gold);
    this.env = buildEnvironment(scene, { quality: this.q, materials: this.materials, renderer: this.renderer });
    this.artifact = new Artifact(scene, { materials: this.materials, quality: this.q, onLand: (s, i) => this.onLand?.(s, i) });
    this.loadModels();

    this.hemi = new THREE.HemisphereLight('#BFD3F0', '#8A6F58', 0.7);
    scene.add(this.hemi);
    const sun = new THREE.DirectionalLight('#FFD3A2', 3.4);
    sun.castShadow = this.q.shadows;
    sun.shadow.mapSize.set(this.q.shadowSize, this.q.shadowSize);
    sun.shadow.radius = 4;
    sun.shadow.blurSamples = 10;
    sun.shadow.bias = -0.0003;
    sun.shadow.normalBias = 0.03;
    Object.assign(sun.shadow.camera, { left: -20, right: 20, top: 20, bottom: -20, near: 1, far: 140 });
    scene.add(sun, sun.target);
    this.sun = sun;
    // Soft frontal fill so the faces of the artifacts stay readable when the
    // sun is behind the great ring. No shadows: cheap.
    const fill = new THREE.DirectionalLight('#FFE6CC', 0.9);
    fill.position.set(2, 6, 20);
    scene.add(fill);

    scene.fog = new THREE.FogExp2(this.env.fogColor, 0.0042);
    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.applyPreset(PRESETS.menu, 1);
    this.refreshEnvironmentMap();

    if (this.q.post) this.initPost();
  }

  /** GLB models replace procedural geometry when (and if) they load. */
  async loadModels() {
    try {
      const { loadModels } = await import('./models.js');
      const models = await loadModels({ energy: this.materials.energy, gold: this.materials.gold });
      if (this.disposed) return;
      this.artifact.attachModels(models);
      this.env.attachModels(models);
      this.modelsReady = true;
    } catch (err) {
      console.warn('GLB models unavailable; keeping procedural geometry.', err);
    }
  }

  initPost() {
    const r = this.renderer;
    const size = r.getDrawingBufferSize(new THREE.Vector2());
    const target = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4 });
    const composer = new EffectComposer(r, target);
    composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.36, 0.5, 0.95);
    composer.addPass(this.bloom);
    this.grade = new ShaderPass({ ...gradeShader, uniforms: THREE.UniformsUtils.clone(gradeShader.uniforms) });
    this.grade.uniforms.uWarm.value = new THREE.Vector3(1.05, 1, 0.94);
    this.grade.uniforms.uCool.value = new THREE.Vector3(0.94, 0.98, 1.06);
    composer.addPass(this.grade);
    composer.addPass(new OutputPass());
    this.composer = composer;
  }

  refreshEnvironmentMap() {
    const skyScene = this.env.skyScene();
    const rt = this.pmrem.fromScene(skyScene, 0.04);
    this.envRT?.dispose();
    this.envRT = rt;
    this.scene.environment = rt.texture;
    this.scene.environmentIntensity = 0.45;
  }

  applyPreset(p, k) {
    this.env.applyPreset(p, k);
    const lc = (c, hex) => c.lerp(new THREE.Color(hex), k);
    this.sun.color.copy(this.env.sunColor);
    this.sun.intensity += (p.sunI - this.sun.intensity) * k;
    this.sun.position.copy(this.env.sunDir).multiplyScalar(60);
    lc(this.hemi.color, p.hemiSky);
    lc(this.hemi.groundColor, p.hemiGround);
    this.hemi.intensity += (p.hemiI - this.hemi.intensity) * k;
    if (this.scene.fog) {
      this.scene.fog.color.copy(this.env.fogColor);
      this.scene.fog.density += (p.fogD - this.scene.fog.density) * k;
    }
    this.materials.energy.color.copy(this.env.energyColor).multiplyScalar(2.1);
    this.artifact?.coreMat.color.copy(this.env.energyColor).multiplyScalar(3);
    this.artifact?.coreLight.color.copy(this.env.energyColor);
    this.artifact?.bandMat.emissive.copy(this.env.energyColor);
    this.exposureTarget = p.exposure;
    if (this.grade) {
      this.grade.uniforms.uWarm.value.lerp(new THREE.Vector3(...p.warm), k);
      this.grade.uniforms.uCool.value.lerp(new THREE.Vector3(...p.cool), k);
    }
    // Shafts follow the sun through the great ring.
    const up = new THREE.Vector3(0, 1, 0);
    this.env.shafts.children.forEach((s) => s.quaternion.setFromUnitVectors(up, this.env.sunDir));
  }

  /* -------------------------------------------------------------- API */

  /** 'menu' | 'gameplay' | 'complete' | 'codex' | 'blackout' */
  setMode(mode, { instant = false, duration = 2.6 } = {}) {
    this.mode = mode;
    const shot = this.shotFor(mode, this.time);
    if (instant || this.reducedMotion() || !this.camPos.lengthSq()) {
      this.camPos.copy(shot.pos);
      this.camTarget.copy(shot.target);
      this.camera.fov = shot.fov;
      this.transition = null;
    } else {
      this.transition = {
        t: 0, dur: duration,
        fromPos: this.camPos.clone(), fromTarget: this.camTarget.clone(), fromFov: this.camera.fov,
      };
    }
    this.env.state.gather = mode === 'complete' ? 1 : 0;
    if (mode !== 'complete') this.env.state.portal = 0;
  }

  skipTransition() {
    if (this.transition) this.transition.t = this.transition.dur;
  }

  isTransitioning() {
    return !!this.transition;
  }

  setChapter(key, { instant = false } = {}) {
    const k = PRESETS[key] ? key : 'menu';
    if (k === this.presetKey) return;
    this.presetKey = k;
    this.presetBlend = 0;
    this.envDirty = true;
    if (instant || this.reducedMotion()) {
      this.applyPreset(PRESETS[k], 1);
      this.presetBlend = 1;
      this.refreshEnvironmentMap();
      this.envDirty = false;
    }
  }

  setPuzzle(model, { angle = 0, animate = true } = {}) {
    this.artifact.update(model, { angle, instant: !animate || this.reducedMotion() });
  }

  /** Pulse the given objects: { left: Set<id>, right: Set<id> }. */
  highlightObjects(bySide) {
    this.artifact.setHighlight(bySide);
  }

  clearPuzzle() {
    this.artifact.clear();
  }

  /** Environmental reactions to the mathematics. */
  react(kind) {
    const env = this.env.state;
    const a = this.artifact;
    const motion = !this.reducedMotion();
    if (kind === 'valid') {
      env.pulse = 0;
      env.ringSpeed = motion ? 5 : 1;
      a.flare(0.8);
    } else if (kind === 'invalid') {
      env.unstable = 1;
      a.destabilize();
      if (motion) this.shake = 0.35;
    } else if (kind === 'complete') {
      env.pulse = 0;
      this.energyBoost = 1; // a wave of light passes through the architecture
      env.ringSpeed = motion ? 10 : 1;
      env.portal = 1;
      env.gather = 1;
      a.flare(1.4);
      const core = new THREE.Vector3(0, PIVOT_Y - 2.7, 0);
      for (const side of ['left', 'right']) {
        a.platformWorld(side, new THREE.Vector3());
        a.emit(a.platformWorld(side, new THREE.Vector3()).add(new THREE.Vector3(0, 0.4, 0)), core, this.q.sparksPerObject * 3, '#FFE7B0', 1.2, 1.4);
      }
    } else if (kind === 'reset') {
      env.portal = 0;
      env.gather = 0;
    }
  }

  /** 0…1 progress through the current level: the chamber brightens. */
  setIllumination(k) {
    this.illumination = THREE.MathUtils.clamp(k, 0, 1);
  }

  setPaused(paused) {
    this.paused = paused;
    if (!paused && !this.raf) {
      this.lastFrame = performance.now();
      this.raf = requestAnimationFrame(this.loop);
    }
  }

  onFrame(fn) {
    this.frameListeners.add(fn);
    return () => this.frameListeners.delete(fn);
  }

  /** Screen position (CSS px) of each platform's underside. */
  platePositions() {
    const out = {};
    for (const side of ['left', 'right']) {
      const v = this.artifact.platformWorld(side, new THREE.Vector3());
      v.y -= 0.35;
      v.project(this.camera);
      out[side] = { x: (v.x + 1) / 2 * this.size.w, y: (1 - v.y) / 2 * this.size.h, visible: v.z < 1 };
    }
    return out;
  }

  /* ------------------------------------------------------------ camera */

  shotFor(mode, t) {
    const aspect = this.size ? this.size.w / this.size.h : 16 / 9;
    if (mode === 'gameplay' || mode === 'blackout') {
      const s = SHOTS.gameplay;
      // Keep both platforms in frame on narrow screens.
      const portrait = aspect < 0.8;
      const halfW = portrait ? 5.0 : 5.6;
      const dist = Math.max(s.pos[2], halfW / (Math.tan(THREE.MathUtils.degToRad(s.fov / 2)) * aspect));
      // On tall phone screens the controller covers the lower half: move the
      // whole view down so the platforms sit in the free band above it.
      const lift = portrait ? dist * 0.115 : 0;
      return {
        pos: new THREE.Vector3(0, s.pos[1] + (dist - s.pos[2]) * 0.05 - lift, dist),
        target: new THREE.Vector3(s.target[0], s.target[1] - lift, s.target[2]),
        fov: s.fov,
      };
    }
    if (mode === 'complete') {
      const s = SHOTS.complete;
      return { pos: new THREE.Vector3(...s.pos), target: new THREE.Vector3(...s.target), fov: s.fov };
    }
    const slow = this.reducedMotion() ? 0 : t;
    if (mode === 'codex') {
      const a = 0.55 + Math.sin(slow * 0.025) * 0.08;
      const pos = new THREE.Vector3(Math.sin(a) * 26, 7 + Math.sin(slow * 0.04) * 0.6, Math.cos(a) * 26);
      return { pos, target: new THREE.Vector3(-2, 7, -6), fov: 40 };
    }
    // Menu: a slow establishing orbit; the composition is panned so the
    // artifact and the great ring sit in the right two thirds of the frame.
    const a = -0.38 + Math.sin(slow * 0.02) * 0.14;
    const r = 23 + Math.sin(slow * 0.013) * 1.5;
    const pos = new THREE.Vector3(Math.sin(a) * r, 4.6 + Math.sin(slow * 0.03) * 0.5, Math.cos(a) * r);
    const center = new THREE.Vector3(0, 5.2, -3.5);
    const forward = center.clone().sub(pos).normalize();
    const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
    const panned = aspect > 1.1 ? center.clone().addScaledVector(right, -5.2) : center;
    return { pos, target: panned, fov: 42 };
  }

  updateCamera(dt) {
    const shot = this.shotFor(this.mode, this.time);
    if (this.transition) {
      const tr = this.transition;
      tr.t += dt;
      const k = ease(Math.min(1, tr.t / tr.dur));
      this.camPos.lerpVectors(tr.fromPos, shot.pos, k);
      this.camTarget.lerpVectors(tr.fromTarget, shot.target, k);
      this.camera.fov = tr.fromFov + (shot.fov - tr.fromFov) * k;
      if (tr.t >= tr.dur) this.transition = null;
    } else {
      // Continuous drift shots follow smoothly; fixed shots stay locked.
      this.camPos.lerp(shot.pos, Math.min(1, dt * 2));
      this.camTarget.lerp(shot.target, Math.min(1, dt * 2));
      this.camera.fov += (shot.fov - this.camera.fov) * Math.min(1, dt * 2);
    }
    const motion = !this.reducedMotion();
    this.mouseSmooth.lerp(this.mouse, Math.min(1, dt * 2));
    const parallax = this.mode === 'gameplay' || this.mode === 'blackout' ? 0.08 : 0.9;
    this.camera.position.copy(this.camPos);
    if (motion) {
      this.camera.position.x += this.mouseSmooth.x * parallax;
      this.camera.position.y -= this.mouseSmooth.y * parallax * 0.5;
      if (this.shake > 0) {
        this.shake = Math.max(0, this.shake - dt);
        this.camera.position.x += (Math.random() - 0.5) * this.shake * 0.12;
        this.camera.position.y += (Math.random() - 0.5) * this.shake * 0.08;
      }
    }
    this.camera.lookAt(this.camTarget);
    this.camera.updateProjectionMatrix();
  }

  /* ------------------------------------------------------------- loop */

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.size = { w, h };
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.composer?.setSize(w, h);
    this.bloom?.setSize(w / 2, h / 2);
  }

  loop() {
    this.raf = null;
    if (this.disposed) return;
    const now = performance.now();
    const dt = Math.min(0.05, (now - this.lastFrame) / 1000);
    this.lastFrame = now;
    if (this.paused) return;
    this.raf = requestAnimationFrame(this.loop);
    this.time += dt;
    const motion = !this.reducedMotion();

    if (this.presetBlend < 1) {
      this.presetBlend = Math.min(1, this.presetBlend + dt / 2.5);
      this.applyPreset(PRESETS[this.presetKey], Math.min(1, dt * 1.6));
      if (this.presetBlend >= 1) {
        this.applyPreset(PRESETS[this.presetKey], 1);
        if (this.envDirty) { this.refreshEnvironmentMap(); this.envDirty = false; }
      }
    }
    this.env.energyMat.uniforms.uLevel.value += ((0.35 + this.illumination * 0.65) - this.env.energyMat.uniforms.uLevel.value) * Math.min(1, dt * 2);
    const exp = (this.exposureTarget ?? 1) * (1 + this.illumination * 0.12 + this.env.state.portal * 0.1);
    this.renderer.toneMappingExposure += (exp - this.renderer.toneMappingExposure) * Math.min(1, dt * 2);

    // Completion wave: all energy strips flare, then settle.
    const boost = this.energyBoost ?? 0;
    if (boost > 0) {
      this.energyBoost = Math.max(0, boost - dt * (motion ? 0.3 : 1.2));
      const k = 1 + this.energyBoost * 1.1;
      this.materials.energy.color.copy(this.env.energyColor).multiplyScalar(2.1 * k);
      if (this.bloom) this.bloom.strength = 0.36 + this.energyBoost * 0.28;
    }
    this.env.update(this.time, dt, motion);
    this.artifact.step(dt, motion);
    this.updateCamera(dt);

    if (this.composer) {
      this.grade.uniforms.uTime.value = this.time;
      this.composer.render(dt);
    } else {
      this.renderer.render(this.scene, this.camera);
    }
    this.frameListeners.forEach((fn) => fn(this));
    this.adaptQuality(dt);
  }

  /** If the first seconds run slowly, lower the pixel ratio step by step. */
  adaptQuality(dt) {
    const f = this.fps;
    if (f.checked) return;
    f.frames++;
    f.time += dt;
    if (f.time > 4) {
      const avg = f.frames / f.time;
      const pr = this.renderer.getPixelRatio();
      if (avg < 40 && pr > 0.75) {
        this.renderer.setPixelRatio(Math.max(0.75, pr - 0.25));
        this.resize();
        f.frames = 0;
        f.time = 0;
      } else {
        f.checked = true;
      }
    }
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('pointermove', this.onPointer);
    this.artifact.dispose();
    this.env.dispose();
    this.textures.forEach((t) => t.dispose());
    this.envRT?.dispose();
    this.pmrem.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
