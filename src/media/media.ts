import type { BaseConfig } from "../shared/base-card";
import type { HassEntity } from "../shared/ha-types";

export type Spinner = "record" | "cd" | "disco" | "cassette";
export type MediaColor = "cover" | "pumpkin" | "neon_pink" | "toxic_green" | "ice_blue";

/** Something the card's playlist picker can play, picked in the media browser. */
export interface MediaItem {
  media_content_id: string;
  media_content_type: string;
  title: string;
  /** What it is (playlist, album, directory…), for the second line. */
  media_class?: string;
}

export interface MediaConfig extends BaseConfig {
  size?: "large" | "small";
  spinner?: Spinner;
  color?: MediaColor;
  /** Previous and next buttons. Default on. */
  show_skip?: boolean;
  /** Volume slider and mute button. Default on. */
  show_volume?: boolean;
  /** Playlist picker. Default on, shown once there is something to pick. */
  show_playlist?: boolean;
  playlists?: MediaItem[];
}

export const SPINNERS: [Spinner, string][] = [
  ["record", "Record"],
  ["cd", "CD"],
  ["disco", "Disco ball"],
  ["cassette", "Cassette"],
];

/** Two colors per option: the glow, the equalizer and the spinner use them. */
export const COLORS: [MediaColor, string, [string, string]][] = [
  ["cover", "From the cover", ["#7B2FF7", "#FF7A00"]],
  ["pumpkin", "Pumpkin", ["#FF7A00", "#FFD60A"]],
  ["neon_pink", "Neon pink", ["#7B2FF7", "#FF5CD6"]],
  ["toxic_green", "Toxic green", ["#39D353", "#D0FF00"]],
  ["ice_blue", "Ice blue", ["#2F6BFF", "#7DE3FF"]],
];

export const MAX_PLAYLISTS = 8;

/** media_player supported_features bits. */
export const FEATURE = { PAUSE: 1, VOLUME_SET: 4, VOLUME_MUTE: 8, PREVIOUS: 16, NEXT: 32, PLAY_MEDIA: 512, PLAY: 16384 };

export const supports = (stateObj: HassEntity, feature: number): boolean =>
  ((stateObj.attributes.supported_features as number | undefined) ?? 0) & feature ? true : false;

export const isUnavailable = (stateObj: HassEntity) => stateObj.state === "unavailable" || stateObj.state === "unknown";

/** "playlist" → "Playlist", "directory" → "Folder". */
export const kindLabel = (mediaClass?: string): string => {
  if (!mediaClass) return "Media";
  if (mediaClass === "directory") return "Folder";
  return mediaClass.charAt(0).toUpperCase() + mediaClass.slice(1).replace(/_/g, " ");
};

/* Colors from the cover art */

const coverCache = new Map<string, Promise<[string, string] | undefined>>();

const hex = (r: number, g: number, b: number) =>
  "#" + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("").toUpperCase();

/**
 * Two strong colors from an image: its pixels go into 12 hue buckets, weighted by how saturated
 * and bright they are, and the two heaviest buckets that are apart win. Undefined when the
 * image can't be read (a cover from another site without CORS) or is grey.
 */
export const coverColors = (url: string): Promise<[string, string] | undefined> => {
  let found = coverCache.get(url);
  if (!found) {
    found = new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onerror = () => resolve(undefined);
      img.onload = () => {
        try {
          const size = 24;
          const canvas = document.createElement("canvas");
          canvas.width = canvas.height = size;
          const ctx = canvas.getContext("2d")!;
          ctx.drawImage(img, 0, 0, size, size);
          const data = ctx.getImageData(0, 0, size, size).data;
          const buckets = Array.from({ length: 12 }, () => ({ w: 0, r: 0, g: 0, b: 0 }));
          for (let i = 0; i < data.length; i += 4) {
            const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
            const max = Math.max(r, g, b);
            const min = Math.min(r, g, b);
            const sat = max ? (max - min) / max : 0;
            const w = sat * sat * (max / 255);
            if (w < 0.05) continue;
            let h = 0;
            const d = max - min;
            if (max === r) h = ((g - b) / d) % 6;
            else if (max === g) h = (b - r) / d + 2;
            else h = (r - g) / d + 4;
            const k = Math.floor((((h * 60 + 360) % 360) / 360) * 12) % 12;
            const bucket = buckets[k];
            bucket.w += w;
            bucket.r += r * w;
            bucket.g += g * w;
            bucket.b += b * w;
          }
          const ranked = buckets.map((b, k) => ({ ...b, k })).filter((b) => b.w > 0).sort((a, b) => b.w - a.w);
          if (!ranked.length) return resolve(undefined);
          const first = ranked[0];
          const second = ranked.find((b) => Math.min(Math.abs(b.k - first.k), 12 - Math.abs(b.k - first.k)) >= 2) ?? first;
          // Brighten a little so the glow reads on dark cards.
          const color = (b: typeof first) => {
            const [r, g, bl] = [b.r / b.w, b.g / b.w, b.b / b.w];
            const lift = 255 / Math.max(r, g, bl, 1);
            const f = Math.min(lift, 1.4);
            return hex(Math.min(255, r * f), Math.min(255, g * f), Math.min(255, bl * f));
          };
          resolve([color(first), color(second)]);
        } catch {
          resolve(undefined); // A tainted canvas: the cover came from another site.
        }
      };
      img.src = url;
    });
    coverCache.set(url, found);
  }
  return found;
};
