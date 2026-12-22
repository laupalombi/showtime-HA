import { css } from "lit";

export type ThemeMode = "auto" | "light" | "dark";

export const resolveDark = (mode: ThemeMode | undefined, hassDark: boolean): boolean =>
  mode === "dark" || (mode !== "light" && hassDark);

/** Glow card tokens from the design. Set `dark` on the host to switch. */
export const glowTokens = css`
  :host {
    --st-font: "Geist", system-ui, sans-serif;
    --st-mono: "Geist Mono", ui-monospace, monospace;
    /* Light: white, high contrast, violet accent ("Light v2"), HomeCore shape and type. */
    --st-accent: #5b2ee0;
    --st-on-accent: #ffffff;
    --st-accent-glow: 0 12px 30px -14px rgba(91, 46, 224, 0.55);
    --st-focus: #03a9f4;
    /* Selected options (run times, segments): HomeCore blue with white text. */
    --st-select: #03a9f4;
    --st-on-select: #ffffff;
    --st-base: #ffffff;
    --st-text: #1c1917;
    --st-text-2: #57534e;
    --st-surface: #f5f5f4;
    --st-line: rgba(28, 25, 23, 0.14);
    --st-fader-track: #f5f5f4;
    --st-ring: #1c1917;
    /* A hairline edge and no drop shadow. */
    --st-edge: inset 0 0 0 0.5px rgba(28, 25, 23, 0.16);
    --st-shadow: 0 0 0 transparent;
  }
  :host([dark]) {
    --st-accent: #d0ff00;
    --st-on-accent: #090909;
    --st-accent-glow: 0 0 30px -6px rgba(208, 255, 0, 0.55);
    /* HomeCore greys. */
    --st-base: #222222;
    --st-text: #f1f1f1;
    --st-text-2: #969696;
    --st-surface: rgba(255, 255, 255, 0.06);
    --st-line: rgba(255, 255, 255, 0.14);
    --st-fader-track: #2b2b2b;
    --st-ring: #ffffff;
    --st-edge: inset 0 0 0 0.5px rgba(255, 255, 255, 0.14);
  }
`;

/** Grey glow for a card whose light is off. On light cards it means no glow at all. */
export const OFF_GLOW: [string, string, string] = ["#3a3a3a", "#2a2a2a", "#3a3a3a"];

/**
 * Card background: three radial glows in the playing preset's colors over the base.
 * HomeCore pass: soft glows with a tight falloff, .30/.22/.14 on dark, .14/.10/.07 on light.
 * A light card with nothing playing (`off`) is plain white.
 */
export const glowBackground = (colors: [string, string, string], dark: boolean, off = false): string => {
  if (!dark && off) return "var(--st-base)";
  const [a1, a2, a3] = dark ? [0.3, 0.22, 0.14] : [0.14, 0.1, 0.07];
  const glow = (c: string, a: number, at: string, end: string) =>
    `radial-gradient(at ${at}, ${withAlpha(c, a)}, ${withAlpha(c, 0)} ${end})`;
  return [
    glow(colors[0], a1, "0% 0%", "55%"),
    glow(colors[1], a2, "100% 20%", "50%"),
    glow(colors[2], a3, "30% 100%", "50%"),
    "var(--st-base)",
  ].join(", ");
};

/** `#RRGGBB` plus alpha as `rgba()`. */
export const withAlpha = (hex: string, alpha: number): string => {
  const n = parseInt(hex.replace("#", ""), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
};
