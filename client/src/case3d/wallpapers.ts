/** Wallpaper gradients shown through the clear case. Shared by the SVG fallback art and the 3D renders. */
export const WALLPAPERS: [string, string][] = [
  ["#ff7a59", "#ffd166"], ["#6a5cff", "#38c6ff"], ["#11998e", "#b8f27b"],
  ["#ff4e8b", "#ffb36b"], ["#1b1b2f", "#6b5bff"], ["#f6d365", "#fda085"],
];

export const wallpaperIndex = (seed: number) => Math.abs(seed) % WALLPAPERS.length;

export type CaseKind = "clear" | "antiyellow" | "magsafe" | "shockproof";

export const caseKind = (style: string): CaseKind =>
  style.includes("Shockproof") ? "shockproof"
    : style.includes("MagSafe") ? "magsafe"
    : style.includes("Anti-Yellow") ? "antiyellow"
    : "clear";
