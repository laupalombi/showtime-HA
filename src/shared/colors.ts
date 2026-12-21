/** The ten color keys from the design, in order. */
export const COLOR_KEYS = [
  { name: "Red", hex: "#FF1E1E" },
  { name: "Orange", hex: "#FF7A00" },
  { name: "Yellow", hex: "#FFD60A" },
  { name: "Green", hex: "#39D353" },
  { name: "Teal", hex: "#00C9A7" },
  { name: "Sky", hex: "#03A9F4" },
  { name: "Blue", hex: "#2F6BFF" },
  { name: "Purple", hex: "#7B2FF7" },
  { name: "Pink", hex: "#FF5CD6" },
  { name: "White", hex: "#FFFFFF" },
] as const;

export type Triad = [string, string, string];

export const hexToRgb = (hex: string): [number, number, number] => {
  const n = parseInt(hex.replace("#", ""), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

export const rgbToHex = (rgb: readonly number[]): string =>
  `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`.toUpperCase();

/** The color key closest to an RGB color, if it is close enough to call it by that name. */
export const nearestColorKey = (rgb: readonly number[] | undefined) => {
  if (!rgb) return undefined;
  let best: (typeof COLOR_KEYS)[number] | undefined;
  let bestDist = Infinity;
  for (const key of COLOR_KEYS) {
    const [r, g, b] = hexToRgb(key.hex);
    const d = (r - rgb[0]) ** 2 + (g - rgb[1]) ** 2 + (b - rgb[2]) ** 2;
    if (d < bestDist) {
      bestDist = d;
      best = key;
    }
  }
  return bestDist < 60 ** 2 ? best : undefined;
};

// Presets don't tell Home Assistant their colors, so the orbs take colors from the name
// when it suggests some, and otherwise from a fixed set picked by the name.
const BY_WORD: [RegExp, Triad][] = [
  [/fire|flame|candle|ember|lava|fireplace/i, ["#7A1A00", "#FF4D00", "#FFB000"]],
  [/ocean|sea|water|pacifica|wave|ice/i, ["#0077B6", "#00B4D8", "#90E0EF"]],
  [/aurora|northern/i, ["#00C9A7", "#4D7CFE", "#B14EFF"]],
  [/rainbow|pride|colorloop|colour ?loop|color ?loop/i, ["#FF3B30", "#FFCC00", "#0A84FF"]],
  [/lightning|storm|thunder/i, ["#E8F1FF", "#5B8CFF", "#1B1F3B"]],
  [/candy|cane|christmas|xmas/i, ["#E5202E", "#FFFFFF", "#E5202E"]],
  [/strobe|red|alarm|police/i, ["#FF1E1E", "#3A0000", "#FF1E1E"]],
  [/forest|green|jungle|grass/i, ["#1B5E20", "#39D353", "#C6F68D"]],
  [/sunset|dusk|sunrise/i, ["#FF5E3A", "#FF9F1C", "#7B2FF7"]],
  [/halloween|haunt|spooky|flicker/i, ["#7B2FF7", "#FF7A00", "#39D353"]],
  [/twinkle|sparkle|glitter|star/i, ["#FF5CA8", "#FFD60A", "#4CC9F0"]],
  [/warm|cozy|relax|reading|candlelight/i, ["#FF9F1C", "#FFD98C", "#FFB000"]],
];

const FALLBACK: Triad[] = [
  ["#7B2FF7", "#FF7A00", "#39D353"],
  ["#00C9A7", "#4D7CFE", "#B14EFF"],
  ["#FF5CD6", "#7B2FF7", "#03A9F4"],
  ["#FFD60A", "#FF7A00", "#E5202E"],
  ["#03A9F4", "#00C9A7", "#39D353"],
  ["#FF1E1E", "#FF5CD6", "#FFD60A"],
];

export const colorsForName = (name: string): Triad => {
  for (const [re, triad] of BY_WORD) if (re.test(name)) return triad;
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return FALLBACK[h % FALLBACK.length];
};
