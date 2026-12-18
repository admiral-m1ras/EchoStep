import * as THREE from 'three';

/**
 * Procedural surface detail for any MeshStandard/Physical material, with no
 * UVs and no textures: world-space value noise varies roughness (so metal is
 * brushed and uneven, stone is patchy) and nudges the albedo (weathering).
 * Cost: a few noise lookups per fragment.
 *
 *   rough — roughness variation, ±fraction (0.3 = ±30 %)
 *   tint  — albedo variation, ±fraction
 *   scale — feature size: larger = finer detail
 *   grain — extra fine-grain roughness (scratches, pores)
 */
const COMMON = /* glsl */ `
  varying vec3 vWPos;
  uniform vec4 uDetail;
  float h3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float vn(vec3 x) {
    vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(h3(i), h3(i + vec3(1, 0, 0)), f.x), mix(h3(i + vec3(0, 1, 0)), h3(i + vec3(1, 1, 0)), f.x), f.y),
               mix(mix(h3(i + vec3(0, 0, 1)), h3(i + vec3(1, 0, 1)), f.x), mix(h3(i + vec3(0, 1, 1)), h3(i + vec3(1, 1, 1)), f.x), f.y), f.z);
  }
`;

export function addSurfaceDetail(material, { rough = 0.25, tint = 0.08, scale = 6, grain = 0.15 } = {}) {
  if (!material || material.userData.surfaceDetail) return material;
  material.userData.surfaceDetail = true;
  const previous = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    previous?.(shader, renderer);
    shader.uniforms.uDetail = { value: new THREE.Vector4(rough, tint, scale, grain) };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec4 wp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          wp = instanceMatrix * wp;
        #endif
        vWPos = (modelMatrix * wp).xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${COMMON}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float dn = vn(vWPos * uDetail.z) * 0.65 + vn(vWPos * uDetail.z * 2.7) * 0.35;
        diffuseColor.rgb *= (1.0 - uDetail.y) + uDetail.y * 2.0 * dn;`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        float rn = dn * 0.6 + vn(vWPos * uDetail.z * 14.0) * uDetail.w * 2.0;
        roughnessFactor = clamp(roughnessFactor * (1.0 + uDetail.x * (2.0 * rn - 1.2)), 0.05, 1.0);`);
  };
  material.customProgramCacheKey = () => 'surface-detail';
  material.needsUpdate = true;
  return material;
}

/** Detail presets chosen by material name (GLB) or role (world materials). */
export const DETAIL = {
  metal: { rough: 0.38, tint: 0.07, scale: 7, grain: 0.3 },
  gold: { rough: 0.3, tint: 0.05, scale: 9, grain: 0.2 },
  stone: { rough: 0.3, tint: 0.14, scale: 1.6, grain: 0.18 },
  rock: { rough: 0.25, tint: 0.2, scale: 1.1, grain: 0.15 },
  ceramic: { rough: 0.18, tint: 0.05, scale: 3, grain: 0.08 },
  plant: { rough: 0.1, tint: 0.16, scale: 2.4, grain: 0.05 },
};

const BY_NAME = {
  graphite_iron: DETAIL.metal,
  aged_bronze: DETAIL.metal,
  blackened_steel: DETAIL.metal,
  brushed_gold: DETAIL.gold,
  carved_ivory: DETAIL.ceramic,
  honed_limestone: DETAIL.stone,
  basalt: DETAIL.rock,
  basalt_shadow: DETAIL.rock,
  weathered_shale: DETAIL.rock,
  lichen_earth: DETAIL.plant,
  silver_sage: DETAIL.plant,
  sage: DETAIL.plant,
};

export function detailForName(name) {
  return BY_NAME[name] ?? null;
}
