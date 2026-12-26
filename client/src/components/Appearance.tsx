import { useEffect, useState } from "react";
import { GlassModal } from "./Modal";

type Theme = "auto" | "light" | "dark";
const read = <T,>(k: string, d: T): T => { try { return (JSON.parse(localStorage.getItem(k) ?? "null") as T) ?? d; } catch { return d; } };

export function applyAppearance(theme: Theme, glass: number) {
  const dark = theme === "dark" || (theme === "auto" && matchMedia("(prefers-color-scheme: dark)").matches);
  const root = document.documentElement;
  root.dataset.theme = dark ? "dark" : "light";
  // glass: 0 = clearest, 100 = most frosted
  root.style.setProperty("--ga", String(0.22 + (glass / 100) * 0.55));
  root.style.setProperty("--gblur", `${10 + (glass / 100) * 22}px`);
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#14142b" : "#ffe27a");
}

/** Call once at startup. Re-applies when the OS theme changes while in "auto". */
export function useAppearanceInit() {
  useEffect(() => {
    const go = () => applyAppearance(read<Theme>("theme", "auto"), read<number>("glass", 55));
    go();
    const mq = matchMedia("(prefers-color-scheme: dark)");
    mq.addEventListener("change", go);
    return () => mq.removeEventListener("change", go);
  }, []);
}

export default function Appearance({ onClose }: { onClose: () => void }) {
  const [theme, setTheme] = useState<Theme>(() => read<Theme>("theme", "auto"));
  const [glass, setGlass] = useState<number>(() => read<number>("glass", 55));
  useEffect(() => {
    localStorage.setItem("theme", JSON.stringify(theme));
    localStorage.setItem("glass", JSON.stringify(glass));
    applyAppearance(theme, glass);
  }, [theme, glass]);

  return (
    <GlassModal onClose={onClose} title="Appearance">
      <h2>Appearance</h2>
      <h4>Theme</h4>
      <div className="seg" role="radiogroup">
        {(["auto", "light", "dark"] as Theme[]).map((t) => (
          <button key={t} role="radio" aria-checked={theme === t} className={theme === t ? "on" : ""} onClick={() => setTheme(t)}>
            {t === "auto" ? "Auto" : t === "light" ? "Light" : "Dark"}
          </button>
        ))}
      </div>
      <h4>Glass transparency</h4>
      <input className="range" type="range" min={0} max={100} value={glass} onChange={(e) => setGlass(Number(e.target.value))} aria-label="Glass transparency" />
      <div className="range-labels"><span>Clear</span><span>Frosted</span></div>
      <button className="gbtn solid block" onClick={onClose}>Done</button>
    </GlassModal>
  );
}
