import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

/** The box the built-in phone scene occupies, so uploaded models frame the same way. */
const FIT_HEIGHT = 1.5, FIT_WIDTH = 0.9;

/** Loads an uploaded .glb, centres it and scales it to fit the viewer, with the same lights as the built-in scene. */
export async function loadGlbStage(url: string) {
  const gltf = await new GLTFLoader().loadAsync(url);
  const model = gltf.scene;

  const box = new THREE.Box3().setFromObject(model);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  if (!Number.isFinite(size.y) || size.y === 0) throw new Error("Empty model");
  const scale = Math.min(FIT_HEIGHT / size.y, FIT_WIDTH / Math.max(size.x, size.z, 1e-6));
  model.position.sub(center).multiplyScalar(scale);
  model.scale.setScalar(scale);

  const stage = new THREE.Group();
  stage.add(model);
  const key = new THREE.DirectionalLight(0xffffff, 1.4);
  key.position.set(-1.5, 2.5, 3);
  const fill = new THREE.DirectionalLight(0xbcd0ff, 0.5);
  fill.position.set(2, -1, 2);
  stage.add(key, fill);

  const dispose = () => {
    model.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.geometry.dispose();
      for (const m of ([] as THREE.Material[]).concat(mesh.material)) {
        for (const v of Object.values(m)) if (v instanceof THREE.Texture) v.dispose();
        m.dispose();
      }
    });
  };
  return { stage, dispose };
}
