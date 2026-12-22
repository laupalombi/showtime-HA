import { css } from "lit";

export type ThemeMode = "auto" | "light" | "dark";

export const resolveDark = (mode: ThemeMode | undefined, hassDark: boolean): boolean =>
  mode === "dark" || (mode !== "light" && hassDark);

/** Glow card tokens from the design. Set `dark` on the host to switch. */
export const glowTokens = css`
  :host {
    --st-font: "Geist", system-ui, sans-serif;
    --st-mono: "Geist Mono", ui-monospace, monospace;
    /* Light: white, high contrast, violet accent ("Light v2"). */
    --st-accent: #5b2ee0;
    --st-on-accent: #ffffff;
    --st-accent-glow: 0 12px 30px -14px rgba(91, 46, 224, 0.55);
    --st-focus: #03a9f4;
    --st-base: #ffffff;
    --st-text: #1c1917;
    --st-text-2: #57534e;
    --st-surface: #f5f5f4;
    --st-line: rgba(28, 25, 23, 0.14);
    --st-fader-track: #f5f5f4;
    --st-ring: #1c1917;
    --st-edge: inset 0 0 0 1px rgba(28, 25, 23, 0.12);
    --st-shadow: 0 1px 2px rgba(28, 25, 23, 0.06), 0 12px 32px -16px rgba(28, 25, 23, 0.18);
  }
  :host([dark]) {
    --st-accent: #d0ff00;
    --st-on-accent: #090909;
    --st-accent-glow: 0 0 30px -6px rgba(208, 255, 0, 0.55);
    --st-base: #141414;
    --st-text: #f5f5f5;
    --st-text-2: rgba(255, 255, 255, 0.68);
    --st-surface: rgba(255, 255, 255, 0.08);
    --st-line: rgba(255, 255, 255, 0.16);
    --st-fader-track: rgba(255, 255, 255, 0.08);
    --st-ring: #ffffff;
    --st-edge: inset 0 0 0 1px rgba(255, 255, 255, 0.12);
  }
`;

/** Grey glow for a card whose light is off. On light cards it means no glow at all. */
export const OFF_GLOW: [string, string, string] = ["#3a3a3a", "#2a2a2a", "#3a3a3a"];

/**
 * Card background: three radial glows in the playing preset's colors over the base.
 * Alphas follow the design: .55/.42/.30 on dark, .16/.12/.08 on light.
 * A light card with nothing playing (`off`) is plain white.
 */
export const glowBackground = (colors: [string, string, string], dark: boolean, off = false): string => {
  if (!dark && off) return "var(--st-base)";
  const [a1, a2, a3] = dark ? [0.55, 0.42, 0.3] : [0.16, 0.12, 0.08];
  const glow = (c: string, a: number, at: string, size: string) =>
    `radial-gradient(${size} at ${at}, ${withAlpha(c, a)}, ${withAlpha(c, 0)} 60%)`;
  return [
    glow(colors[0], a1, "0% 0%", "120% 70%"),
    glow(colors[1], a2, "100% 25%", "90% 60%"),
    glow(colors[2], a3, "25% 100%", "110% 55%"),
    "var(--st-base)",
  ].join(", ");
};

/** `#RRGGBB` plus alpha as `rgba()`. */
export const withAlpha = (hex: string, alpha: number): string => {
  const n = parseInt(hex.replace("#", ""), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
};
