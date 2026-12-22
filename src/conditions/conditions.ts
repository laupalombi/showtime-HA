import type { BaseConfig } from "../shared/base-card";
import type { HassEntity } from "../shared/ha-types";

export type Condition = "sunset" | "wind" | "rain";

export const ALL_CONDITIONS: Condition[] = ["sunset", "wind", "rain"];

export const CONDITION_INFO: Record<Condition, { label: string; sub: string }> = {
  sunset: { label: "Sunset", sub: "Time and the show window" },
  wind: { label: "Wind", sub: "Speed from the forecast" },
  rain: { label: "Rain", sub: "Chance of rain today" },
};

/** Whether the show needs daylight, darkness, or neither. */
export type Daylight = "day" | "night" | "any";

export interface ConditionsConfig extends BaseConfig {
  size?: "large" | "small";
  /** The conditions shown, in order. Default: all three. */
  conditions?: Condition[];
  /** When the show starts and ends, "HH:MM" in 24 h format. Drives the countdown chip. */
  show_start?: string;
  show_end?: string;
  /** The good wind range, in km/h. */
  wind_min?: number;
  wind_max?: number;
  /** The good chance-of-rain range, in percent. */
  rain_min?: number;
  rain_max?: number;
  /** Checked against sunrise and sunset during the show window. Default: any. */
  daylight?: Daylight;
}

export const RANGES = { wind_min: 0, wind_max: 20, rain_min: 0, rain_max: 30 };

export type RangeKey = keyof typeof RANGES;

/** A wind speed in the weather entity's unit, in km/h. */
export const toKmh = (speed: number, unit: string | undefined): number => {
  switch ((unit ?? "km/h").toLowerCase()) {
    case "mph":
      return speed * 1.609;
    case "m/s":
      return speed * 3.6;
    case "kn":
    case "kt":
      return speed * 1.852;
    case "ft/s":
      return speed * 1.097;
    default:
      return speed;
  }
};

export const toCelsius = (temp: number, unit: string | undefined): number =>
  unit && unit.includes("F") ? ((temp - 32) * 5) / 9 : temp;

export interface ForecastItem {
  datetime: string;
  precipitation_probability?: number;
}

/**
 * The chance of rain for the rest of today: the highest hourly chance until midnight,
 * or today's daily chance.
 */
export const rainChance = (hourly?: ForecastItem[], daily?: ForecastItem[], now = new Date()): number | undefined => {
  const midnight = new Date(now);
  midnight.setHours(24, 0, 0, 0);
  const today = (hourly ?? []).filter((f) => {
    const t = new Date(f.datetime);
    return t <= midnight && t.getTime() >= now.getTime() - 3600_000 && f.precipitation_probability !== undefined;
  });
  if (today.length) return Math.max(...today.map((f) => f.precipitation_probability!));
  const first = daily?.find((f) => f.precipitation_probability !== undefined);
  return first?.precipitation_probability;
};

/** A countdown: "2 h 14 m", "45 m". */
export const until = (ms: number): string => {
  const minutes = Math.max(0, Math.round(ms / 60000));
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h ? `${h} h ${m} m` : `${m} m`;
};

/** A length of time in a sentence: "12 min", "3 h", "1 h 20 min". */
export const duration = (ms: number): string => {
  const minutes = Math.max(1, Math.round(ms / 60000));
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return `${m} min`;
  return m ? `${h} h ${m} min` : `${h} h`;
};

/** "17:30" → minutes after midnight, or undefined when not a valid time. */
export const parseTime = (value: string | undefined): number | undefined => {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value ?? "");
  if (!match) return undefined;
  const h = Number(match[1]);
  const m = Number(match[2]);
  return h < 24 && m < 60 ? h * 60 + m : undefined;
};

const atMinutes = (day: Date, minutes: number): Date => {
  const d = new Date(day);
  d.setHours(0, 0, 0, 0);
  d.setMinutes(minutes);
  return d;
};

/**
 * The show window that matters now: tonight's, or last night's while it is still running.
 * An end at or before the start means the show ends after midnight.
 */
export const showWindow = (config: ConditionsConfig, now: Date): { start: Date; end: Date } | undefined => {
  const start = parseTime(config.show_start);
  const end = parseTime(config.show_end);
  if (start === undefined || end === undefined) return undefined;
  const make = (day: Date) => {
    const s = atMinutes(day, start);
    const e = atMinutes(day, end);
    if (e <= s) e.setDate(e.getDate() + 1);
    return { start: s, end: e };
  };
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  const last = make(yesterday);
  return now < last.end ? last : make(now);
};

/** The same time of day as `time`, on the calendar day of `day`. */
export const onDay = (time: Date, day: Date): Date => {
  const d = new Date(day);
  d.setHours(time.getHours(), time.getMinutes(), time.getSeconds(), 0);
  return d;
};

export const isUnavailable = (stateObj?: HassEntity) =>
  !stateObj || stateObj.state === "unavailable" || stateObj.state === "unknown";
