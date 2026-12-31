import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { cameraDistance, createCamera, createCaseScene, createEnvironment, createRenderer } from "./scene";
import { caseKind, wallpaperIndex } from "./wallpapers";
import type { Product } from "../lib";

const START_AZIMUTH = 0.5;

/** Drag-to-rotate 3D view of the case. Loaded lazily; calls onError if WebGL is unavailable or lost. */
export default function Case3DViewer({ p, onError }: { p: Product; onError: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    const el = host.current!;
    let renderer: THREE.WebGLRenderer;
    try { renderer = createRenderer(); } catch { onError(); return; }

    const canvas = renderer.domElement;
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", `${p.name}, interactive 3D view. Drag to rotate.`);
    el.appendChild(canvas);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

    const env = createEnvironment(renderer);
    const scene = new THREE.Scene();
    scene.environment = env.texture;
    const { stage, dispose } = createCaseScene(wallpaperIndex(p.id), caseKind(p.style));
    scene.add(stage);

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
    canvas.addEventListener("webglcontextlost", onError);

    return () => {
      cancelAnimationFrame(raf);
      resize.disconnect();
      io.disconnect();
      canvas.removeEventListener("webglcontextlost", onError);
      controls.dispose();
      dispose();
      env.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.id, p.style, p.name]);

  return (
    <div className="viewer3d" ref={host}>
      {!touched && <span className="viewer-hint" aria-hidden="true">Drag to rotate</span>}
    </div>
  );
}
