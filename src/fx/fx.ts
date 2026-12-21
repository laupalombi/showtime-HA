import type { Triad } from "../shared/colors";
import type { BaseConfig } from "../shared/base-card";
import type { HassEntity, HomeAssistant } from "../shared/ha-types";

export type Glow = "fog" | "fire" | "bubbles" | "snow" | "confetti";
export type StartMode = "tap_hold" | "tap" | "hold";

export interface FxConfig extends BaseConfig {
  size?: "large" | "small";
  glow?: Glow;
  start_mode?: StartMode;
  /** Run times offered on the large card, in seconds, in order. */
  run_times?: number[];
  /** The run time the card starts with; the small card's only one. */
  default_run_time?: number;
  /** Shows an Arm button first. */
  arm?: boolean;
  /** Stops it after this many seconds, even while held. 0 turns it off. */
  max_run_time?: number;
  /** Seconds to wait before it can start again. 0 turns it off. */
  cooldown?: number;
  /** A binary sensor that is on when the machine is ready, such as a fog machine that has heated up. */
  ready_sensor?: string;
}

export const DEFAULT_RUN_TIMES = [3, 8, 15, 30];
export const DEFAULT_MAX = 30;
export const ARM_SECONDS = 30;
/** Pressing shorter than this is a tap, longer is a hold. */
export const HOLD_MS = 400;

/** Domains the card can run: anything that turns on and off, plus buttons and scripts. */
export const FX_DOMAINS = ["switch", "input_boolean", "light", "fan", "siren", "script", "button", "input_button"];

export const GLOWS: { key: Glow; label: string; gradient: [string, string]; glow: Triad }[] = [
  { key: "fog", label: "Fog", gradient: ["#7FD1C7", "#B9C6F0"], glow: ["#7FD1C7", "#B9C6F0", "#7FD1C7"] },
  { key: "fire", label: "Fire", gradient: ["#FF7A00", "#FF2E2E"], glow: ["#FF7A00", "#FF2E2E", "#FF7A00"] },
  { key: "bubbles", label: "Bubbles", gradient: ["#7DE3FF", "#FF8FE0"], glow: ["#7DE3FF", "#FF8FE0", "#7DE3FF"] },
  // White would vanish on the light card, so the snow glow is a pale blue.
  { key: "snow", label: "Snow", gradient: ["#FFFFFF", "#CFE6FF"], glow: ["#CFE6FF", "#9CC8FF", "#CFE6FF"] },
  { key: "confetti", label: "Confetti", gradient: ["#FFD60A", "#FF5CD6"], glow: ["#FFD60A", "#FF5CD6", "#FFD60A"] },
];

export const glowOf = (config: FxConfig) => GLOWS.find((g) => g.key === config.glow) ?? GLOWS[0];

export const runTimes = (config: FxConfig): number[] =>
  config.run_times?.length ? config.run_times : DEFAULT_RUN_TIMES;

export const defaultRunTime = (config: FxConfig): number => {
  const times = runTimes(config);
  return config.default_run_time !== undefined && times.includes(config.default_run_time)
    ? config.default_run_time
    : times.includes(8)
      ? 8
      : times[0];
};

export const maxRunTime = (config: FxConfig): number => config.max_run_time ?? DEFAULT_MAX;

/** Buttons are pressed, not switched: they have no on or off for the card to follow. */
export const isMomentary = (entityId: string) => ["button", "input_button"].includes(entityId.split(".")[0]);

export const turnOn = (hass: HomeAssistant, entityId: string) => {
  const domain = entityId.split(".")[0];
  if (isMomentary(entityId)) return hass.callService(domain, "press", undefined, { entity_id: entityId });
  if (domain === "script") return hass.callService("script", "turn_on", undefined, { entity_id: entityId });
  return hass.callService("homeassistant", "turn_on", undefined, { entity_id: entityId });
};

export const turnOff = (hass: HomeAssistant, entityId: string) => {
  if (isMomentary(entityId)) return Promise.resolve();
  return hass.callService("homeassistant", "turn_off", undefined, { entity_id: entityId });
};

export const isUnavailable = (stateObj: HassEntity) => ["unavailable", "unknown"].includes(stateObj.state) && !isMomentary(stateObj.entity_id);

/** "8 s", "1.5 min". */
export const seconds = (s: number) => (s >= 120 && s % 60 === 0 ? `${s / 60} min` : `${s} s`);
