import { createCamera, createCaseScene, createEnvironment, createRenderer, cameraDistance } from "./scene";
import type { CaseKind } from "./wallpapers";
import * as THREE from "three";

const SIZE: [number, number] = [600, 750];

type Ctx = { renderer: THREE.WebGLRenderer; canvas: HTMLCanvasElement; env: ReturnType<typeof createEnvironment>; camera: THREE.PerspectiveCamera };
let ctx: Ctx | null | undefined;

function init(): Ctx | null {
  if (ctx !== undefined) return ctx;
  try {
    const canvas = document.createElement("canvas");
    const renderer = createRenderer({ canvas, preserveDrawingBuffer: true });
    renderer.setPixelRatio(1);
    renderer.setSize(SIZE[0], SIZE[1], false);
    const camera = createCamera();
    camera.aspect = SIZE[0] / SIZE[1];
    camera.position.set(0, 0.16, cameraDistance(camera.aspect));
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    ctx = { renderer, canvas, env: createEnvironment(renderer), camera };
  } catch {
    ctx = null;
  }
  return ctx;
}

async function render(wallpaper: number, kind: CaseKind): Promise<string | null> {
  const c = init();
  if (!c) return null;
  const { stage, model, dispose } = createCaseScene(wallpaper, kind);
  model.rotation.set(0.06, -0.5, 0);
  const scene = new THREE.Scene();
  scene.environment = c.env.texture;
  scene.add(stage);
  c.renderer.render(scene, c.camera);
  const blob = await new Promise<Blob | null>((resolve) => c.canvas.toBlob(resolve, "image/png"));
  dispose();
  return blob ? URL.createObjectURL(blob) : null;
}

const cache = new Map<string, Promise<string | null>>();
let queue: Promise<unknown> = Promise.resolve();

/** A 3D-rendered still of the case. Renders are queued one at a time and cached per wallpaper + style. */
export function getCaseStill(wallpaper: number, kind: CaseKind) {
  const key = `${wallpaper}:${kind}`;
  let hit = cache.get(key);
  if (!hit) {
    const job = queue.then(() => new Promise<void>((r) => setTimeout(r, 0))).then(() => render(wallpaper, kind));
    hit = job.catch(() => null);
    queue = hit;
    cache.set(key, hit);
  }
  return hit;
}
