import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { addSurfaceDetail, detailForName } from './surface.js';

/**
 * Loads the GLB models from /models. They replace procedural geometry once
 * they arrive; if any file fails, the caller keeps the procedural versions.
 *
 * Shared materials: every "energy" material is swapped for the world's
 * energy material so chapter colours, bloom and reactions still apply, and
 * gold is unified with the rest of the chamber.
 */
export const MODEL_NAMES = ['balance', 'cube-x', 'weight-1', 'weight-5', 'weight-10', 'weight-50', 'column', 'island'];

export async function loadModels({ energy, gold }) {
  const loader = new GLTFLoader();
  const base = `${import.meta.env.BASE_URL}models/`;
  const entries = await Promise.all(MODEL_NAMES.map(async (name) => [name, await loader.loadAsync(`${base}${name}.glb`)]));
  const models = {};
  for (const [name, gltf] of entries) {
    gltf.scene.traverse((o) => {
      if (!o.isMesh) return;
      const mname = o.material?.name;
      if (mname === 'energy') o.material = energy;
      else if (mname === 'brushed_gold') o.material = gold;
      else if (detailForName(mname)) addSurfaceDetail(o.material, detailForName(mname));
      o.castShadow = true;
      o.receiveShadow = true;
      // Suspension chains must never hide the numbers or cubes behind them:
      // draw them as slightly translucent, non-occluding links.
      let n = o.parent;
      while (n && !/^hanger_/.test(n.name)) n = n.parent;
      if (n && !/^platform_/.test(o.parent?.name ?? '')) {
        o.material = o.material.clone();
        Object.assign(o.material, { transparent: true, opacity: 0.55, depthWrite: false });
        o.material.userData.surfaceDetail = false;
        if (detailForName(mname)) addSurfaceDetail(o.material, detailForName(mname));
        o.castShadow = false;
        o.renderOrder = -1;
      }
    });
    models[name] = gltf;
  }
  return models;
}
