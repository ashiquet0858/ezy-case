import { useEffect } from "react";

/**
 * Liquid Glass plumbing, mounted once:
 *  - an SVG displacement filter so Chromium can truly bend (refract) what's behind glass
 *  - a pointer-tracking specular highlight on every .glass surface
 *  - header "tab bar" that shrinks on scroll down and expands on scroll up
 */
export default function LiquidGlass() {
  useEffect(() => {
    if (/Chrome\//.test(navigator.userAgent)) document.documentElement.classList.add("refract");

    const onMove = (e: PointerEvent) => {
      const el = (e.target as HTMLElement | null)?.closest<HTMLElement>("[data-lg], .glass, .glass-panel, .gbtn, .qv, .picker, .card, .brand-chip, .brand-tile, .style-tile, .perks div, .stats div, .btn");
      if (!el) return;
      const r = el.getBoundingClientRect();
      el.style.setProperty("--mx", `${((e.clientX - r.left) / r.width) * 100}%`);
      el.style.setProperty("--my", `${((e.clientY - r.top) / r.height) * 100}%`);
    };
    document.addEventListener("pointermove", onMove);

    let last = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      document.documentElement.classList.toggle("compact", y > last && y > 120);
      last = y;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => { document.removeEventListener("pointermove", onMove); window.removeEventListener("scroll", onScroll); };
  }, []);

  return (
    <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden>
      <filter id="liquid" x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
        <feTurbulence type="fractalNoise" baseFrequency="0.008 0.012" numOctaves="2" seed="7" result="noise" />
        <feGaussianBlur in="noise" stdDeviation="2" result="smooth" />
        <feDisplacementMap in="SourceGraphic" in2="smooth" scale="38" xChannelSelector="R" yChannelSelector="G" />
      </filter>
    </svg>
  );
}
