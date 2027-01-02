import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { cameraDistance, createCamera, createCaseScene, createEnvironment, createRenderer } from "./scene";
import { loadGlbStage } from "./glb";
import type { CaseKind } from "./wallpapers";

const START_AZIMUTH = 0.5;

type Props = {
  label: string;
  onError: () => void;
  /** An uploaded .glb model. Without it, the built-in phone-in-clear-case scene is shown. */
  modelUrl?: string;
  wallpaper?: number;
  kind?: CaseKind;
};

/** Drag-to-rotate 3D view. Loaded lazily; calls onError if WebGL is unavailable, the model fails to load, or the context is lost. */
export default function Case3DViewer({ label, onError, modelUrl, wallpaper = 0, kind = "clear" }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const [touched, setTouched] = useState(false);
  const [loading, setLoading] = useState(Boolean(modelUrl));
  const errorRef = useRef(onError);
  errorRef.current = onError;

  useEffect(() => {
    const el = host.current!;
    const fail = () => errorRef.current();
    let renderer: THREE.WebGLRenderer;
    try { renderer = createRenderer(); } catch { fail(); return; }

    const canvas = renderer.domElement;
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", `${label}, interactive 3D view. Drag to rotate.`);
    el.appendChild(canvas);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

    const env = createEnvironment(renderer);
    const scene = new THREE.Scene();
    scene.environment = env.texture;

    let disposeStage = () => {};
    let cancelled = false;
    if (modelUrl) {
      setLoading(true);
      loadGlbStage(modelUrl).then((s) => {
        if (cancelled) return s.dispose();
        scene.add(s.stage);
        disposeStage = s.dispose;
        setLoading(false);
      }).catch(() => { if (!cancelled) fail(); });
    } else {
      const s = createCaseScene(wallpaper, kind);
      scene.add(s.stage);
      disposeStage = s.dispose;
    }

    const camera = createCamera();
    const setSize = () => {
      const w = el.clientWidth, h = el.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      camera.position.setLength(cameraDistance(camera.aspect));
    };
    const d = cameraDistance(1);
    camera.position.set(Math.sin(START_AZIMUTH) * d, 0.12 * d, Math.cos(START_AZIMUTH) * d);

    const controls = new OrbitControls(camera, canvas);
    controls.enablePan = false;
    controls.enableZoom = false;
    controls.enableDamping = true;
    controls.minPolarAngle = Math.PI * 0.36;
    controls.maxPolarAngle = Math.PI * 0.64;
    controls.autoRotate = !matchMedia("(prefers-reduced-motion: reduce)").matches;
    controls.autoRotateSpeed = 1.6;
    canvas.style.touchAction = "pan-y"; // let vertical swipes scroll the page; horizontal drags rotate
    controls.addEventListener("start", () => { controls.autoRotate = false; setTouched(true); });
    setSize();
    controls.update();

    let visible = true, raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      if (!visible || document.hidden) return;
      controls.update();
      renderer.render(scene, camera);
    };
    tick();

    const resize = new ResizeObserver(setSize);
    resize.observe(el);
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; });
    io.observe(el);
    canvas.addEventListener("webglcontextlost", fail);

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      resize.disconnect();
      io.disconnect();
      canvas.removeEventListener("webglcontextlost", fail);
      controls.dispose();
      disposeStage();
      env.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    };
  }, [label, modelUrl, wallpaper, kind]);

  return (
    <div className="viewer3d" ref={host}>
      {loading && <span className="viewer-hint" role="status">Loading 3D model…</span>}
      {!loading && !touched && <span className="viewer-hint" aria-hidden="true">Drag to rotate</span>}
    </div>
  );
}
