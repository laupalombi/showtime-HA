import type { BaseConfig } from "../shared/base-card";

/** The setlist's data: cues, the config, and how a cue reads on the card. */

export interface Cue {
  preset: string;
  /** Shown instead of the preset's name. */
  name?: string;
  /** Seconds. 0 is instant. Defaults to 1. */
  fade?: number;
  /** Seconds before moving on by itself. Absent means wait for Go. */
  next_after?: number;
}

export type AfterLast = "loop" | "stay" | "off" | { preset: string };

export const cueName = (cue: Cue) => cue.name || cue.preset;
export const two = (n: number) => String(n).padStart(2, "0");
export const cueMeta = (cue: Cue) => {
  const fade = cue.fade ?? 1;
  const fadeText = fade === 0 ? "Instant" : `Fade ${fade} s`;
  const then = cue.next_after ? `Next after ${cue.next_after} s` : "Wait for Go";
  return `${fadeText} · ${then}`;
};

export interface SetlistConfig extends BaseConfig {
  type: "custom:showtime-setlist-card";
  /** input_number helper that stores the live cue (1 = first, 0 = not started), shared by every screen. */
  live_cue_helper?: string;
  cues?: Cue[];
  /** What Go does after the last cue. Defaults to loop. */
  after_last?: AfterLast;
}
