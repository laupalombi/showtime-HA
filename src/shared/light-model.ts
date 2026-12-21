import { colorsForName, type Triad } from "./colors";
import type { HassEntity, HomeAssistant } from "./ha-types";

/** A preset from the card configuration: a name, or a name with its own colors. */
const NO_EFFECT = new Set(["", "off", "none", "solid"]);

export type PresetConfig = string | { name: string; colors?: Triad };

export interface Preset {
  name: string;
  colors: Triad;
}

export interface NumberControl {
  entityId: string;
  /** 0–100. */
  percent: number;
}

/**
 * What the card can do with a light, worked out from the light and the entities next to it.
 *
 * - WLED: presets come from its preset select, plus speed and intensity numbers.
 * - Any other light with effects (Philips Hue, and most others): presets are its effects.
 */
export interface LightModel {
  entityId: string;
  on: boolean;
  /** 0–100. */
  brightness: number;
  rgb?: [number, number, number];
  effect?: string;
  /** WLED preset select, when the light has one. */
  presetSelect?: string;
  presets: Preset[];
  activePreset?: string;
  speed?: NumberControl;
  intensity?: NumberControl;
}

const numberPercent = (stateObj: HassEntity | undefined): number | undefined => {
  if (!stateObj) return undefined;
  const value = Number(stateObj.state);
  if (Number.isNaN(value)) return undefined;
  const min = Number(stateObj.attributes.min ?? 0);
  const max = Number(stateObj.attributes.max ?? 255);
  return Math.round(((value - min) / (max - min)) * 100);
};

/** Entities on the same device as the light, by translation key. Main segment only. */
const siblings = (hass: HomeAssistant, entityId: string): Map<string, string> => {
  const found = new Map<string, string>();
  const deviceId = hass.entities?.[entityId]?.device_id;
  if (!deviceId) return found;
  for (const entry of Object.values(hass.entities)) {
    if (entry.device_id === deviceId && entry.translation_key && !found.has(entry.translation_key)) {
      found.set(entry.translation_key, entry.entity_id);
    }
  }
  return found;
};

const toPreset = (config: PresetConfig): Preset =>
  typeof config === "string"
    ? { name: config, colors: colorsForName(config) }
    : { name: config.name, colors: config.colors ?? colorsForName(config.name) };

export const buildLightModel = (
  hass: HomeAssistant,
  stateObj: HassEntity,
  pinned?: PresetConfig[],
): LightModel => {
  const attrs = stateObj.attributes;
  const on = stateObj.state === "on";
  const model: LightModel = {
    entityId: stateObj.entity_id,
    on,
    brightness: on ? Math.round(((attrs.brightness as number | undefined) ?? 255) / 2.55) : 0,
    rgb: attrs.rgb_color as [number, number, number] | undefined,
    effect: NO_EFFECT.has(String(attrs.effect ?? "").toLowerCase()) ? undefined : (attrs.effect as string),
    presets: [],
  };

  const related = siblings(hass, stateObj.entity_id);
  const presetSelect = related.get("preset");
  const presetState = presetSelect ? hass.states[presetSelect] : undefined;
  let available: string[];
  // A WLED light with no saved presets has an empty preset list: then its effects are the presets.
  if (presetState && ((presetState.attributes.options as string[] | undefined) ?? []).length) {
    model.presetSelect = presetSelect;
    available = (presetState.attributes.options as string[] | undefined) ?? [];
    model.activePreset = available.includes(presetState.state) ? presetState.state : undefined;
  } else {
    // Hue and others list "off"/"none" as an effect: that's "no effect", not a preset.
    available = ((attrs.effect_list as string[] | undefined) ?? []).filter((e) => !NO_EFFECT.has(e.toLowerCase()));
    model.activePreset = model.effect && available.includes(model.effect) ? model.effect : undefined;
  }

  // Only pinned presets show, in their order. Without a list, every preset shows.
  model.presets = pinned
    ? pinned.map(toPreset).filter((p) => available.includes(p.name))
    : available.map(toPreset);

  for (const key of ["speed", "intensity"] as const) {
    const id = related.get(key);
    const percent = numberPercent(id ? hass.states[id] : undefined);
    if (id && percent !== undefined) model[key] = { entityId: id, percent };
  }
  return model;
};

/* Actions. Each returns the service call's promise. */

/**
 * Plays a preset. `fade` (seconds) works on lights that take a transition with an effect; WLED
 * presets fade with the transition saved in WLED, so it doesn't apply there.
 */
export const applyPreset = (hass: HomeAssistant, model: LightModel, name: string, fade?: number) =>
  model.presetSelect
    ? hass.callService("select", "select_option", { option: name }, { entity_id: model.presetSelect })
    : hass.callService(
        "light",
        "turn_on",
        { effect: name, ...(fade !== undefined ? { transition: fade } : {}) },
        { entity_id: model.entityId },
      );

export const setBrightness = (hass: HomeAssistant, model: LightModel, percent: number) =>
  percent <= 0
    ? hass.callService("light", "turn_off", undefined, { entity_id: model.entityId })
    : hass.callService("light", "turn_on", { brightness_pct: percent }, { entity_id: model.entityId });

export const setNumberPercent = (hass: HomeAssistant, control: NumberControl, percent: number) => {
  const stateObj = hass.states[control.entityId];
  const min = Number(stateObj?.attributes.min ?? 0);
  const max = Number(stateObj?.attributes.max ?? 255);
  const value = Math.round(min + (percent / 100) * (max - min));
  return hass.callService("number", "set_value", { value }, { entity_id: control.entityId });
};

export const setColor = (hass: HomeAssistant, model: LightModel, rgb: [number, number, number]) =>
  hass.callService("light", "turn_on", { rgb_color: rgb }, { entity_id: model.entityId });

/** What Blackout and Hold flash put back afterwards. */
export interface Snapshot {
  on: boolean;
  preset?: string;
  brightness: number;
}

export const snapshot = (model: LightModel): Snapshot => ({
  on: model.on,
  preset: model.activePreset,
  brightness: model.brightness,
});

/**
 * Puts the light back as it was. A preset is re-applied as saved, so quick color or fader
 * changes made on top of it are dropped (decided in the design).
 */
export const restore = async (hass: HomeAssistant, model: LightModel, saved: Snapshot) => {
  if (!saved.on) {
    await hass.callService("light", "turn_off", undefined, { entity_id: model.entityId });
    return;
  }
  if (saved.preset) {
    await applyPreset(hass, model, saved.preset);
    if (model.presetSelect) return;
  }
  await hass.callService(
    "light",
    "turn_on",
    { brightness_pct: Math.max(1, saved.brightness) },
    { entity_id: model.entityId },
  );
};

export const flashOn = (hass: HomeAssistant, model: LightModel) =>
  hass.callService(
    "light",
    "turn_on",
    { brightness: 255, rgb_color: [255, 255, 255], transition: 0 },
    { entity_id: model.entityId },
  );
