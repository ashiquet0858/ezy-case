import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { WALLPAPERS, type CaseKind } from "./wallpapers";

// Units: 1 ≈ 10 cm. The phone's back faces +z (towards the camera), its screen faces -z.
const W = 0.72, H = 1.5, D = 0.08, R = 0.11;
const FOV = 28;

function roundedRect(w: number, h: number, r: number, cx = 0, cy = 0) {
  r = Math.max(0.001, r);
  const x = cx - w / 2, y = cy - h / 2;
  const s = new THREE.Shape();
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y); s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0, false);
  s.lineTo(x + w, y + h - r); s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2, false);
  s.lineTo(x + r, y + h); s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(x, y + r); s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5, false);
  return s;
}

/** A rounded slab spanning z0..z1 with optional cut-outs. Bevels grow the outline, so it is inset to compensate. */
function slab(outer: [number, number, number], holes: THREE.Shape[], z0: number, z1: number, bevel: number) {
  const shape = roundedRect(outer[0] - 2 * bevel, outer[1] - 2 * bevel, outer[2] - bevel);
  holes.forEach((h) => shape.holes.push(h));
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: z1 - z0 - 2 * bevel, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 28,
  });
  geo.translate(0, 0, z0 + bevel);
  return geo;
}

function canvasTexture(size: [number, number], draw: (g: CanvasRenderingContext2D) => void, srgb = true) {
  const c = document.createElement("canvas");
  c.width = size[0]; c.height = size[1];
  draw(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function wallpaperTexture(index: number) {
  const [c1, c2] = WALLPAPERS[index];
  const t = canvasTexture([256, 512], (g) => {
    const grad = g.createLinearGradient(0, 0, 256, 512);
    grad.addColorStop(0, c1); grad.addColorStop(1, c2);
    g.fillStyle = grad; g.fillRect(0, 0, 256, 512);
    const bloom = g.createRadialGradient(80, 120, 10, 80, 120, 280);
    bloom.addColorStop(0, "rgba(255,255,255,.35)"); bloom.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = bloom; g.fillRect(0, 0, 256, 512);
  });
  // The extruded caps use raw shape coordinates as UVs, so map the phone's footprint onto 0..1.
  t.repeat.set(1 / W, 1 / H);
  t.offset.set(0.5, 0.5);
  return t;
}

const starTexture = () => canvasTexture([128, 128], (g) => {
  g.translate(64, 64);
  g.fillStyle = "#fff"; g.shadowColor = "rgba(255,255,255,.9)"; g.shadowBlur = 12;
  g.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4 - Math.PI / 2, r = i % 2 === 0 ? 52 : 10;
    g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  g.closePath(); g.fill();
});

const shadowTexture = () => canvasTexture([128, 128], (g) => {
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, "rgba(20,10,60,.55)"); grad.addColorStop(1, "rgba(20,10,60,0)");
  g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
}, false);

export function createCaseScene(wallpaper: number, kind: CaseKind) {
  const disposables: { dispose(): void }[] = [];
  const track = <T extends { dispose(): void }>(o: T) => (disposables.push(o), o);
  const mesh = (g: THREE.BufferGeometry, m: THREE.Material) => new THREE.Mesh(track(g), track(m));

  const stage = new THREE.Group();
  const model = new THREE.Group();
  stage.add(model);

  // ---- the phone ----
  const b = 0.018;
  const body = mesh(
    new THREE.ExtrudeGeometry(roundedRect(W - 2 * b, H - 2 * b, R - b), {
      depth: D - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 4, curveSegments: 28,
    }).translate(0, 0, b - D / 2),
    new THREE.MeshStandardMaterial({ map: track(wallpaperTexture(wallpaper)), roughness: 0.35, metalness: 0.1 }),
  );
  model.add(body);

  const screenGeo = new THREE.ShapeGeometry(roundedRect(W - 0.035, H - 0.035, R - 0.018), 24).rotateY(Math.PI);
  const screen = mesh(screenGeo, new THREE.MeshStandardMaterial({ color: 0x07080c, roughness: 0.12, metalness: 0.6 }));
  screen.position.z = -D / 2 - 0.0008;
  model.add(screen);

  // camera module, upper left of the back
  const camX = -W / 2 + 0.21, camY = H / 2 - 0.23, bumpH = 0.022;
  const bump = mesh(
    new THREE.ExtrudeGeometry(roundedRect(0.34, 0.34, 0.08), { depth: bumpH, bevelEnabled: false, curveSegments: 16 }),
    new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.35, metalness: 0.6 }),
  );
  bump.position.set(camX, camY, D / 2);
  model.add(bump);

  const ringGeo = track(new THREE.TorusGeometry(0.062, 0.009, 12, 36));
  const ringMat = track(new THREE.MeshStandardMaterial({ color: 0x9a9a9a, roughness: 0.25, metalness: 1 }));
  const lensGeo = track(new THREE.CircleGeometry(0.055, 36));
  const lensMat = track(new THREE.MeshPhysicalMaterial({ color: 0x05070d, roughness: 0.08, metalness: 0.2, clearcoat: 1 }));
  for (const [dx, dy] of [[-0.068, 0.068], [0.068, 0.068], [0, -0.077]]) {
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.set(camX + dx, camY + dy, D / 2 + bumpH);
    const lens = new THREE.Mesh(lensGeo, lensMat);
    lens.position.set(camX + dx, camY + dy, D / 2 + bumpH + 0.001);
    model.add(ring, lens);
  }

  // ---- the clear case ----
  const wall = kind === "shockproof" ? 0.05 : 0.032;
  const outer: [number, number, number] = [W + 2 * wall, H + 2 * wall, R + wall];
  const bv = 0.006;
  const hole = (w: number, h: number, r: number, cx = 0, cy = 0) => roundedRect(w + 2 * bv, h + 2 * bv, r + bv, cx, cy);

  const glass = track(new THREE.MeshPhysicalMaterial({
    color: 0xffffff, transmission: 1, roughness: 0.04, thickness: 0.05, ior: 1.45, clearcoat: 1, clearcoatRoughness: 0.03,
    envMapIntensity: 1.4, attenuationColor: new THREE.Color(kind === "antiyellow" ? 0xd6f3ff : 0xffffff), attenuationDistance: 1.5,
  }));
  const rimMat = track(new THREE.MeshPhysicalMaterial({
    color: kind === "shockproof" ? 0xeaf1ff : 0xffffff, transmission: 0.85, roughness: kind === "shockproof" ? 0.32 : 0.12,
    thickness: 0.08, ior: 1.45, clearcoat: 1, envMapIntensity: 1.6,
  }));

  const plate = new THREE.Mesh(
    track(slab(outer, [hole(0.4, 0.4, 0.1, camX, camY)], D / 2 + 0.004, D / 2 + bumpH, bv)), glass);
  const rim = new THREE.Mesh(
    track(slab(outer, [hole(W + 0.004, H + 0.004, R + 0.002)], -D / 2 - 0.012, D / 2 + 0.028, bv)), rimMat);
  const lip = new THREE.Mesh(
    track(slab(outer, [hole(W - 0.08, H - 0.08, R - 0.04)], -D / 2 - 0.012, -D / 2 + 0.002, bv)), rimMat);
  model.add(plate, rim, lip);

  const backZ = D / 2 + bumpH + 0.0015;
  if (kind === "magsafe") {
    const ring = mesh(new THREE.TorusGeometry(0.21, 0.006, 10, 72),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4, transparent: true, opacity: 0.8 }));
    ring.position.set(0, -0.05, backZ);
    model.add(ring);
  }
  if (kind === "antiyellow") {
    const star = mesh(new THREE.PlaneGeometry(0.17, 0.17),
      new THREE.MeshBasicMaterial({ map: track(starTexture()), transparent: true, depthWrite: false }));
    star.position.set(W / 2 - 0.2, -H / 2 + 0.28, backZ);
    model.add(star);
  }
  if (kind === "shockproof") {
    const padGeo = track(new THREE.SphereGeometry(0.085, 24, 16));
    const padMat = track(new THREE.MeshPhysicalMaterial({ color: 0xf4f7ff, transmission: 0.6, roughness: 0.35, thickness: 0.1, ior: 1.4, clearcoat: 0.6 }));
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      const pad = new THREE.Mesh(padGeo, padMat);
      pad.position.set(sx * (W / 2 + wall - 0.05), sy * (H / 2 + wall - 0.05), 0.008);
      pad.scale.set(1, 1, 0.9);
      model.add(pad);
    }
  }

  // ---- lights and a soft floor shadow (not part of the rotating model) ----
  const key = new THREE.DirectionalLight(0xffffff, 1.4);
  key.position.set(-1.5, 2.5, 3);
  const fill = new THREE.DirectionalLight(0xbcd0ff, 0.5);
  fill.position.set(2, -1, 2);
  const floor = mesh(new THREE.PlaneGeometry(1.2, 0.5),
    new THREE.MeshBasicMaterial({ map: track(shadowTexture()), transparent: true, depthWrite: false, opacity: 0.7 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -(H / 2 + wall) - 0.02;
  stage.add(key, fill, floor);

  return { stage, model, dispose: () => disposables.forEach((d) => d.dispose()) };
}

export function createRenderer(opts: { canvas?: HTMLCanvasElement; preserveDrawingBuffer?: boolean } = {}) {
  const renderer = new THREE.WebGLRenderer({ ...opts, antialias: true, alpha: true });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.setClearColor(0x000000, 0);
  return renderer;
}

/** Image-based lighting: this is what gives the clear plastic its reflections. */
export function createEnvironment(renderer: THREE.WebGLRenderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const target = pmrem.fromScene(room, 0.04);
  room.dispose();
  pmrem.dispose();
  return { texture: target.texture, dispose: () => target.dispose() };
}

/** Distance at which the whole case (plus its shadow) fits for the given aspect ratio. */
export function cameraDistance(aspect: number) {
  const half = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
  return Math.max(1.95 / 2 / half, 1.15 / 2 / aspect / half);
}

export const createCamera = () => new THREE.PerspectiveCamera(FOV, 1, 0.1, 30);
