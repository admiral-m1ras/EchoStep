/**
 * Custom GLSL for the Chamber of Balance: sky, cloud sea, light shafts,
 * floor energy channels, dust motes, portal and the final colour grade.
 */

const NOISE = /* glsl */ `
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
  float noise(vec2 p) {
    vec2 i = floor(p); vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
               mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  float fbm(vec2 p, int oct) {
    float v = 0.0; float a = 0.5;
    for (int i = 0; i < 6; i++) {
      if (i >= oct) break;
      v += a * noise(p); p = p * 2.03 + vec2(17.1, 9.2); a *= 0.5;
    }
    return v;
  }
`;

export const skyShader = {
  uniforms: {
    uZenith: { value: null },
    uHorizon: { value: null },
    uGround: { value: null },
    uSunDir: { value: null },
    uSunColor: { value: null },
    uStars: { value: 0 },
    uTime: { value: 0 },
  },
  vertexShader: /* glsl */ `
    varying vec3 vDir;
    void main() {
      vDir = normalize((modelMatrix * vec4(position, 0.0)).xyz);
      vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      gl_Position = p.xyww;
    }`,
  fragmentShader: /* glsl */ `
    uniform vec3 uZenith, uHorizon, uGround, uSunDir, uSunColor;
    uniform float uStars, uTime;
    varying vec3 vDir;
    ${NOISE}
    void main() {
      vec3 d = normalize(vDir);
      float h = d.y;
      vec3 col = mix(uHorizon, uZenith, pow(clamp(h, 0.0, 1.0), 0.55));
      col = mix(col, uGround, smoothstep(0.0, -0.25, h));
      float s = max(dot(d, normalize(uSunDir)), 0.0);
      col += uSunColor * (pow(s, 900.0) * 18.0 + pow(s, 32.0) * 0.55 + pow(s, 5.0) * 0.22);
      // Horizon haze band
      col += uHorizon * 0.18 * exp(-abs(h) * 14.0);
      if (uStars > 0.001) {
        vec2 sp = d.xz / (abs(d.y) + 0.25) * 140.0;
        float st = step(0.996, hash(floor(sp))) * smoothstep(0.05, 0.4, h);
        st *= 0.6 + 0.4 * sin(uTime * 2.0 + hash(floor(sp)) * 40.0);
        col += vec3(st) * uStars;
      }
      gl_FragColor = vec4(col, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
};

export const cloudShader = {
  uniforms: {
    uTime: { value: 0 },
    uSunDir: { value: null },
    uSunColor: { value: null },
    uLit: { value: null },
    uShade: { value: null },
    uFog: { value: null },
    uOctaves: { value: 5 },
  },
  vertexShader: /* glsl */ `
    varying vec3 vWorld;
    void main() {
      vec4 w = modelMatrix * vec4(position, 1.0);
      vWorld = w.xyz;
      gl_Position = projectionMatrix * viewMatrix * w;
    }`,
  fragmentShader: /* glsl */ `
    uniform float uTime; uniform int uOctaves;
    uniform vec3 uSunDir, uSunColor, uLit, uShade, uFog;
    varying vec3 vWorld;
    ${NOISE}
    void main() {
      vec2 p = vWorld.xz * 0.006 + vec2(uTime * 0.004, uTime * 0.0015);
      float n = fbm(p, uOctaves);
      float n2 = fbm(p * 2.7 - vec2(uTime * 0.006, 0.0), uOctaves);
      float density = smoothstep(0.28, 0.75, n * 0.75 + n2 * 0.35);
      // Fake lighting from the gradient of the density field
      float e = 0.6;
      float nx = fbm(p + vec2(e * 0.02, 0.0), uOctaves) - n;
      float nz = fbm(p + vec2(0.0, e * 0.02), uOctaves) - n;
      vec3 nrm = normalize(vec3(-nx * 30.0, 1.0, -nz * 30.0));
      float light = clamp(dot(nrm, normalize(uSunDir)) * 0.6 + 0.55, 0.0, 1.3);
      vec3 col = mix(uShade, uLit, light * density + (1.0 - density) * 0.35);
      col += uSunColor * pow(density, 3.0) * 0.12;
      float dist = length(vWorld.xz - cameraPosition.xz);
      float fogF = 1.0 - exp(-pow(dist * 0.0022, 1.6));
      col = mix(col, uFog, clamp(fogF, 0.0, 1.0));
      gl_FragColor = vec4(col, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
};

/** Soft volumetric-looking light shaft (additive cone). */
export const shaftShader = {
  uniforms: {
    uColor: { value: null },
    uIntensity: { value: 0.35 },
    uTime: { value: 0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv; varying vec3 vN; varying vec3 vView;
    void main() {
      vUv = uv;
      vN = normalize(normalMatrix * normal);
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      vView = normalize(-mv.xyz);
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: /* glsl */ `
    uniform vec3 uColor; uniform float uIntensity, uTime;
    varying vec2 vUv; varying vec3 vN; varying vec3 vView;
    ${NOISE}
    void main() {
      float edge = pow(abs(dot(normalize(vN), normalize(vView))), 1.6);
      float along = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.55, vUv.y);
      float flick = 0.75 + 0.25 * noise(vec2(vUv.x * 12.0 + uTime * 0.15, vUv.y * 3.0 - uTime * 0.05));
      float a = edge * along * flick * uIntensity;
      gl_FragColor = vec4(uColor * a, a);
    }`,
};

/**
 * Energy channels inlaid in the floor: concentric rings + radial spokes.
 * uPulse travels outward from the centre after a valid step.
 */
export const energyShader = {
  uniforms: {
    uTime: { value: 0 },
    uColor: { value: null },
    uPulse: { value: -1 },
    uLevel: { value: 0.4 },
    uUnstable: { value: 0 },
    uRadius: { value: 15 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vP;
    void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform float uTime, uPulse, uLevel, uUnstable, uRadius;
    uniform vec3 uColor;
    varying vec2 vP;
    ${NOISE}
    float line(float d, float w) { return smoothstep(w, 0.0, abs(d)); }
    void main() {
      float r = length(vP);
      float ang = atan(vP.y, vP.x);
      float g = 0.0;
      g += line(r - 3.15, 0.035) * 0.9;
      g += line(r - 5.6, 0.03) * 0.7;
      g += line(r - 9.4, 0.04) * 0.8;
      g += line(r - 13.2, 0.03) * 0.5;
      float spokes = line(sin(ang * 6.0), 0.02 * (8.0 / max(r, 1.0))) * step(3.2, r) * step(r, 13.2);
      g += spokes * 0.7;
      float travel = sin(r * 1.2 - uTime * 1.4) * 0.5 + 0.5;
      float base = g * (uLevel * (0.55 + 0.45 * travel));
      float pulse = 0.0;
      if (uPulse >= 0.0) pulse = g * exp(-pow((r - uPulse) * 0.9, 2.0)) * 3.0;
      float flicker = 1.0 - uUnstable * (0.6 + 0.4 * noise(vec2(uTime * 20.0, r)));
      float a = (base + pulse) * flicker * smoothstep(uRadius, uRadius - 1.5, r);
      gl_FragColor = vec4(uColor * a, a);
    }`,
};

export const dustShader = {
  uniforms: {
    uTime: { value: 0 },
    uColor: { value: null },
    uSize: { value: 22 },
    uPixelRatio: { value: 1 },
    uGather: { value: 0 },
  },
  vertexShader: /* glsl */ `
    attribute float aSeed;
    uniform float uTime, uSize, uPixelRatio, uGather;
    varying float vAlpha;
    void main() {
      vec3 p = position;
      float t = uTime * (0.04 + aSeed * 0.05);
      p.x += sin(t + aSeed * 30.0) * 1.6;
      p.y += mod(t * 1.5 + aSeed * 13.0, 9.0) - 1.0;
      p.z += cos(t * 0.8 + aSeed * 21.0) * 1.6;
      vec3 target = vec3(0.0, 3.1, 0.0) + normalize(p - vec3(0.0, 3.1, 0.0)) * (1.2 + aSeed * 1.6);
      p = mix(p, target, uGather);
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      gl_PointSize = uSize * uPixelRatio * (0.4 + aSeed) / -mv.z;
      vAlpha = 0.35 + 0.65 * fract(aSeed * 7.13);
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: /* glsl */ `
    uniform vec3 uColor; varying float vAlpha;
    void main() {
      float d = length(gl_PointCoord - 0.5);
      float a = smoothstep(0.5, 0.0, d) * vAlpha;
      gl_FragColor = vec4(uColor * a, a);
    }`,
};

/** Transient particles: removal bursts and energy flowing to the core. */
export const sparkShader = {
  uniforms: { uPixelRatio: { value: 1 } },
  vertexShader: /* glsl */ `
    attribute float aLife; attribute vec3 aColor;
    uniform float uPixelRatio;
    varying float vLife; varying vec3 vColor;
    void main() {
      vLife = aLife; vColor = aColor;
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      gl_PointSize = (aLife > 0.0 ? 34.0 : 0.0) * uPixelRatio * (0.35 + 0.65 * aLife) / -mv.z;
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: /* glsl */ `
    varying float vLife; varying vec3 vColor;
    void main() {
      float d = length(gl_PointCoord - 0.5);
      float a = smoothstep(0.5, 0.0, d) * clamp(vLife, 0.0, 1.0);
      gl_FragColor = vec4(vColor * a * 1.6, a);
    }`,
};

/** The gateway surface inside the great ring. */
export const portalShader = {
  uniforms: { uTime: { value: 0 }, uOpen: { value: 0 }, uColor: { value: null } },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform float uTime, uOpen; uniform vec3 uColor;
    varying vec2 vUv;
    ${NOISE}
    void main() {
      vec2 c = vUv - 0.5;
      float r = length(c) * 2.0;
      float ang = atan(c.y, c.x);
      float swirl = fbm(vec2(ang * 1.5 + uTime * 0.1, r * 3.0 - uTime * 0.4), 4);
      float rim = smoothstep(1.0, 0.86, r) * smoothstep(0.6, 0.98, r);
      float core = smoothstep(1.0, 0.0, r) * swirl;
      float a = (rim * 0.9 + core * 0.55) * uOpen * smoothstep(1.0, 0.97, r);
      gl_FragColor = vec4(uColor * a * 1.4, a);
    }`,
};

/** Final grade: gentle split toning, vignette and film grain. */
export const gradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uVignette: { value: 0.32 },
    uWarm: { value: null },
    uCool: { value: null },
    uExposure: { value: 1 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float uTime, uVignette, uExposure;
    uniform vec3 uWarm, uCool;
    varying vec2 vUv;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      vec3 col = c.rgb * uExposure;
      col = 0.18 * pow(max(col, vec3(0.0)) / 0.18, vec3(1.12));
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(col * uCool, col * uWarm, smoothstep(0.05, 0.75, l));
      vec2 q = vUv - 0.5;
      col *= 1.0 - uVignette * smoothstep(0.25, 0.85, length(q * vec2(1.15, 1.0)));
      col += (hash(vUv * 731.0 + uTime) - 0.5) * 0.018;
      gl_FragColor = vec4(col, c.a);
    }`,
};
