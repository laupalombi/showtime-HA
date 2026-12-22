import type { BaseConfig } from "../shared/base-card";
import type { Triad } from "../shared/colors";
import type { HassEntity, HomeAssistant } from "../shared/ha-types";
import { MDI_PALETTE, MDI_ROBOT, MDI_SCRIPT_TEXT } from "../shared/icons";

export type TriggerGlow = "storm" | "pumpkin" | "toxic" | "blood" | "ghost";

export interface TriggerConfig extends BaseConfig {
  size?: "large" | "small";
  glow?: TriggerGlow;
  /** Seconds to wait before it can run again. 0: no cooldown. Default 30. */
  cooldown?: number;
  /** The key sinks flat with a lock and can't be pressed. */
  blocked?: boolean;
}

export const TRIGGER_DOMAINS = ["automation", "script", "scene"];

export const DEFAULT_COOLDOWN = 30;
export const COOLDOWN_STEP = 5;
export const COOLDOWN_MAX = 600;

export const GLOWS: { key: TriggerGlow; label: string; gradient: [string, string]; glow: Triad }[] = [
  { key: "storm", label: "Storm", gradient: ["#7DA8FF", "#C9A3FF"], glow: ["#7DA8FF", "#C9A3FF", "#7DA8FF"] },
  { key: "pumpkin", label: "Pumpkin", gradient: ["#FF7A00", "#FF2E6E"], glow: ["#FF7A00", "#FF2E6E", "#FF7A00"] },
  { key: "toxic", label: "Toxic", gradient: ["#39D353", "#D0FF00"], glow: ["#39D353", "#D0FF00", "#39D353"] },
  { key: "blood", label: "Blood", gradient: ["#FF1E1E", "#7A0010"], glow: ["#FF1E1E", "#7A0010", "#FF1E1E"] },
  // White would vanish on the light card, so the ghost glow is a pale blue.
  { key: "ghost", label: "Ghost", gradient: ["#FFFFFF", "#CFE6FF"], glow: ["#CFE6FF", "#9CC8FF", "#CFE6FF"] },
];

/** The blocked card's glow: warm greys. */
export const BLOCKED_GLOW: Triad = ["#9A8C7E", "#5E564F", "#9A8C7E"];

export const glowOf = (config: TriggerConfig) => GLOWS.find((g) => g.key === config.glow) ?? GLOWS[0];

export const cooldownOf = (config: TriggerConfig) => config.cooldown ?? DEFAULT_COOLDOWN;

type Kind = "automation" | "script" | "scene";

export const KINDS: Record<Kind, { label: string; icon: string; verb: string }> = {
  automation: { label: "Automation", icon: MDI_ROBOT, verb: "Tap to run" },
  script: { label: "Script", icon: MDI_SCRIPT_TEXT, verb: "Tap to run" },
  scene: { label: "Scene", icon: MDI_PALETTE, verb: "Tap to apply" },
};

export const kindOf = (entityId: string): Kind => {
  const domain = entityId.split(".")[0];
  return domain === "script" || domain === "scene" ? domain : "automation";
};

/**
 * When it last ran: an automation's or script's last_triggered, or a scene's state,
 * which is the time it was last applied.
 */
export const lastRun = (stateObj: HassEntity): number | undefined => {
  const raw =
    kindOf(stateObj.entity_id) === "scene"
      ? stateObj.state
      : (stateObj.attributes.last_triggered as string | null | undefined);
  if (!raw) return undefined;
  const t = Date.parse(raw);
  return Number.isNaN(t) ? undefined : t;
};

/** "42 s ago" up to a minute, then "3 min ago", "2 h ago", "4 d ago". */
export const ago = (ms: number): { value: string; unit: string } => {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 60) return { value: String(s), unit: "s ago" };
  const m = Math.floor(s / 60);
  if (m < 60) return { value: String(m), unit: "min ago" };
  const h = Math.floor(m / 60);
  if (h < 24) return { value: String(h), unit: "h ago" };
  return { value: String(Math.floor(h / 24)), unit: "d ago" };
};

export const seconds = (s: number) => (s >= 120 && s % 60 === 0 ? `${s / 60} min` : `${s} s`);

export const fire = (hass: HomeAssistant, entityId: string) => {
  switch (kindOf(entityId)) {
    case "scene":
      return hass.callService("scene", "turn_on", undefined, { entity_id: entityId });
    case "script":
      // turn_on starts the script without waiting for it to finish.
      return hass.callService("script", "turn_on", undefined, { entity_id: entityId });
    default:
      return hass.callService("automation", "trigger", undefined, { entity_id: entityId });
  }
};

/** A scene's state is "unknown" until it is first applied, which is fine. */
export const isUnavailable = (stateObj: HassEntity) =>
  stateObj.state === "unavailable" || (stateObj.state === "unknown" && kindOf(stateObj.entity_id) !== "scene");
