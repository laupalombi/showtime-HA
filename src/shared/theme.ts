import { css } from "lit";

export type ThemeMode = "auto" | "light" | "dark";

export const resolveDark = (mode: ThemeMode | undefined, hassDark: boolean): boolean =>
  mode === "dark" || (mode !== "light" && hassDark);

/** Glow card tokens from the design. Set `dark` on the host to switch. */
export const glowTokens = css`
  :host {
    --st-font: "Geist", system-ui, sans-serif;
    --st-mono: "Geist Mono", ui-monospace, monospace;
    --st-accent: #d0ff00;
    --st-on-accent: #090909;
    --st-focus: #03a9f4;
    --st-base: #fbf9f6;
    --st-text: #26221e;
    --st-text-2: #5e564f;
    --st-surface: rgba(38, 34, 30, 0.05);
    --st-line: rgba(38, 34, 30, 0.14);
    --st-fader-track: rgba(38, 34, 30, 0.07);
    --st-ring: #26221e;
    --st-edge: inset 0 0 0 1px rgba(38, 34, 30, 0.1);
    --st-shadow: 0 24px 60px -24px rgba(38, 34, 30, 0.3);
  }
  :host([dark]) {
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

/**
 * Card background: three radial glows in the playing preset's colors over the base.
 * Alphas follow the design: .55/.42/.30 on dark, .30/.26/.20 on light.
 */
export const glowBackground = (colors: [string, string, string], dark: boolean): string => {
  const [a1, a2, a3] = dark ? [0.55, 0.42, 0.3] : [0.3, 0.26, 0.2];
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
