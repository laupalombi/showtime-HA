import { css, html, nothing, type PropertyValues, type TemplateResult } from "lit";
import { state } from "lit/decorators.js";
import { ShowtimeBaseCard } from "../shared/base-card";
import type { Triad } from "../shared/colors";
import { defineOnce } from "../shared/define";
import type { HassEntity } from "../shared/ha-types";
import { icon } from "../shared/header";
import {
  MDI_ALERT_CIRCLE,
  MDI_CHECK_CIRCLE,
  MDI_THERMOMETER,
  MDI_TIMER_OUTLINE,
  MDI_WEATHER_NIGHT,
  MDI_WEATHER_RAINY,
  MDI_WEATHER_SUNSET,
  MDI_WEATHER_SUNSET_UP,
  MDI_WEATHER_WINDY,
  MDI_WHITE_BALANCE_SUNNY,
} from "../shared/icons";
import { OFF_GLOW } from "../shared/theme";
import {
  ALL_CONDITIONS,
  type Condition,
  type ConditionsConfig,
  duration,
  type ForecastItem,
  isUnavailable,
  onDay,
  rainChance,
  RANGES,
  showWindow,
  toCelsius,
  toKmh,
  until,
} from "./conditions";
import "./showtime-conditions-editor";

/** weather entity supported_features bits. */
const FORECAST_DAILY = 1;
const FORECAST_HOURLY = 2;

const HOUR = 3600_000;

interface Tile {
  key: Condition;
  label: string;
  icon: string;
  value: string;
  /** The line under the value, and a shorter one for narrow cards. */
  sub: string;
  short?: string;
  flagged: boolean;
}

interface Issue {
  /** For "Check wind and rain". */
  name: string;
  /** Said alone, the status title. */
  title: string;
  sub: string;
}

interface Status {
  ok: boolean;
  title: string;
  sub: string;
}

/**
 * The title card for the top of a show dashboard: date and temperature, show name, one big
 * status and a countdown to the show, over three tiles: the sun, wind and rain. Each tile is
 * checked against a good range; the show window is checked against sunrise and sunset.
 * A plain card, no glow.
 */
@defineOnce("showtime-conditions-card")
export class ShowtimeConditionsCard extends ShowtimeBaseCard<ConditionsConfig> {
  protected entityNoun = "weather forecast";
  protected plain = true;

  @state() private _hourly?: ForecastItem[];
  @state() private _daily?: ForecastItem[];
  @state() private _now = Date.now();
  private _unsubs: Promise<() => void>[] = [];
  private _subscribedTo?: string;
  private _tick?: number;

  static getConfigElement(): HTMLElement {
    return document.createElement("showtime-conditions-editor");
  }

  static getStubConfig(hass: { states: Record<string, unknown> }): Partial<ConditionsConfig> {
    return { entity: Object.keys(hass.states).find((id) => id.startsWith("weather.")) ?? "" };
  }

  getCardSize(): number {
    return this.config?.size === "small" ? 2 : 5;
  }

  /** Meant for the top of the dashboard, as wide as the section. */
  getGridOptions() {
    return { columns: 12, min_columns: 6, rows: "auto" };
  }

  setConfig(config: ConditionsConfig): void {
    if (config.entity && !config.entity.startsWith("weather.")) throw new Error("Choose a weather forecast");
    super.setConfig(config);
  }

  connectedCallback(): void {
    super.connectedCallback();
    // The countdowns move by the minute.
    this._tick = window.setInterval(() => (this._now = Date.now()), 30_000);
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    window.clearInterval(this._tick);
    this.unsubscribe();
  }

  protected updated(changed: PropertyValues): void {
    super.updated(changed);
    if (changed.has("hass") || changed.has("config")) this.subscribe();
  }

  /* Forecast, for the chance of rain */

  private subscribe(): void {
    const entity = this.config?.entity;
    const connection = this.hass?.connection;
    if (!entity || !connection || entity === this._subscribedTo || !this.hass!.states[entity]) return;
    this.unsubscribe();
    this._subscribedTo = entity;
    const features = (this.hass!.states[entity].attributes.supported_features as number | undefined) ?? 0;
    const sub = (type: "hourly" | "daily") =>
      connection
        .subscribeMessage<{ forecast?: ForecastItem[] }>(
          (msg) => {
            if (type === "hourly") this._hourly = msg.forecast ?? [];
            else this._daily = msg.forecast ?? [];
          },
          { type: "weather/subscribe_forecast", entity_id: entity, forecast_type: type },
        )
        .catch(() => () => undefined);
    if (features & FORECAST_HOURLY) this._unsubs.push(sub("hourly"));
    if (features & FORECAST_DAILY) this._unsubs.push(sub("daily"));
  }

  private unsubscribe(): void {
    for (const unsub of this._unsubs) unsub.then((fn) => fn()).catch(() => undefined);
    this._unsubs = [];
    this._subscribedTo = undefined;
    this._hourly = this._daily = undefined;
  }

  /* What the card says */

  protected glowColors(): Triad {
    return OFF_GLOW;
  }

  private get shown(): Condition[] {
    return (this.config?.conditions ?? ALL_CONDITIONS).filter((c) => ALL_CONDITIONS.includes(c));
  }

  private time(d: Date): string {
    const format = this.hass!.locale.time_format;
    return d.toLocaleTimeString(this.hass!.locale.language, {
      hour: "2-digit",
      minute: "2-digit",
      hour12: format === "12" ? true : format === "24" ? false : undefined,
    });
  }

  private get window() {
    return showWindow(this.config!, new Date(this._now));
  }

  /** The sun's next setting and rising, from sun.sun. */
  private get sun(): { setting: Date; rising: Date; up: boolean } | undefined {
    const sun = this.hass!.states["sun.sun"];
    const setting = sun?.attributes.next_setting as string | undefined;
    const rising = sun?.attributes.next_rising as string | undefined;
    if (!sun || !setting || !rising) return undefined;
    return { setting: new Date(setting), rising: new Date(rising), up: sun.state === "above_horizon" };
  }

  /**
   * The show window against sunrise and sunset: what to say on the status, and on the sun tile.
   * Only checked with show times set and a daylight requirement.
   */
  private daylightIssue(): (Issue & { tile: string }) | undefined {
    const need = this.config!.daylight ?? "any";
    const window = this.window;
    const sun = this.sun;
    if (need === "any" || !window || !sun) return undefined;
    const sunset = onDay(sun.setting, window.start);
    const sunrise = onDay(sun.rising, window.start);
    const nextSunrise = new Date(sunrise.getTime() + 24 * HOUR);
    const now = new Date(this._now);
    const darkFrom = `${now >= sunset ? "Dark since" : "Dark from"} ${this.time(sunset)}`;
    if (need === "night") {
      if (window.start >= sunrise && window.start < sunset)
        return {
          name: "daylight",
          title: "Not dark yet",
          sub: `Requires nighttime: the show starts ${duration(sunset.getTime() - window.start.getTime())} before sunset`,
          tile: darkFrom,
        };
      if (window.end > nextSunrise)
        return {
          name: "daylight",
          title: "Too light",
          sub: `Requires nighttime: the show ends ${duration(window.end.getTime() - nextSunrise.getTime())} after sunrise`,
          tile: `Light from ${this.time(nextSunrise)}`,
        };
      return undefined;
    }
    if (window.end > sunset)
      return {
        name: "daylight",
        title: "Too dark",
        sub: `Requires daylight: the show runs ${duration(window.end.getTime() - Math.max(sunset.getTime(), window.start.getTime()))} after sunset`,
        tile: darkFrom,
      };
    if (window.start < sunrise)
      return {
        name: "daylight",
        title: "Too dark",
        sub: `Requires daylight: the show starts ${duration(sunrise.getTime() - window.start.getTime())} before sunrise`,
        tile: `Light from ${this.time(sunrise)}`,
      };
    return undefined;
  }

  /** The sun tile follows the time of day: sunrise, daytime, sunset, nighttime. */
  private sunTile(daylight?: { tile: string }): Tile {
    const sun = this.sun;
    if (!sun) return { key: "sunset", label: "Sunset", icon: MDI_WEATHER_SUNSET, value: "—", sub: "No sun entity", flagged: false };
    const next = sun.up ? sun.setting : sun.rising;
    const left = next.getTime() - this._now;
    const soon = left <= 2 * HOUR;
    const tile: Tile = sun.up
      ? soon
        ? { key: "sunset", label: "Sunset", icon: MDI_WEATHER_SUNSET, value: this.time(next), sub: `Sunset in ${until(left)}`, short: `In ${until(left)}`, flagged: false }
        : { key: "sunset", label: "Daytime", icon: MDI_WHITE_BALANCE_SUNNY, value: this.time(next), sub: "Until sunset", flagged: false }
      : soon
        ? { key: "sunset", label: "Sunrise", icon: MDI_WEATHER_SUNSET_UP, value: this.time(next), sub: `Sunrise in ${until(left)}`, short: `In ${until(left)}`, flagged: false }
        : { key: "sunset", label: "Nighttime", icon: MDI_WEATHER_NIGHT, value: this.time(next), sub: "Until sunrise", flagged: false };
    return daylight ? { ...tile, sub: daylight.tile, short: undefined, flagged: true } : tile;
  }

  /** A value against its good range. */
  private ranged(value: number, min: number, max: number, unit: string): { sub: string; short?: string; flagged: boolean; dir?: "above" | "below" } {
    if (value > max) return { sub: `Above ${max}${unit}`, short: "Above range", flagged: true, dir: "above" };
    if (value < min) return { sub: `Below ${min}${unit}`, short: "Below range", flagged: true, dir: "below" };
    return { sub: "In range", flagged: false };
  }

  private evaluate(weather: HassEntity): { tiles: Tile[]; issues: Issue[] } {
    const config = this.config!;
    const attrs = weather.attributes;
    const issues: Issue[] = [];
    const daylight = this.daylightIssue();

    const speed = attrs.wind_speed as number | undefined;
    let wind: Tile = { key: "wind", label: "Wind", icon: MDI_WEATHER_WINDY, value: "—", sub: "No wind data", flagged: false };
    if (speed !== undefined && !isUnavailable(weather)) {
      const unit = (attrs.wind_speed_unit as string | undefined) ?? "km/h";
      const r = this.ranged(toKmh(speed, unit), config.wind_min ?? RANGES.wind_min, config.wind_max ?? RANGES.wind_max, " km/h");
      wind = { ...wind, value: `${Math.round(speed)} ${unit}`, ...r };
      if (r.dir) issues.push({ name: "wind", title: "Check wind", sub: `Wind is ${r.dir} your range` });
    }

    const chance = rainChance(this._hourly, this._daily, new Date(this._now));
    let rain: Tile = { key: "rain", label: "Rain", icon: MDI_WEATHER_RAINY, value: "—", sub: "No forecast", flagged: false };
    if (chance !== undefined) {
      const r = this.ranged(chance, config.rain_min ?? RANGES.rain_min, config.rain_max ?? RANGES.rain_max, "%");
      rain = { ...rain, value: `${Math.round(chance)}%`, ...r };
      if (r.dir) issues.push({ name: "rain", title: "Check rain", sub: `Rain is ${r.dir} your range` });
    }

    if (daylight) issues.push(daylight);
    const byKey: Record<Condition, Tile> = { sunset: this.sunTile(daylight), wind, rain };
    return { tiles: this.shown.map((key) => byKey[key]), issues };
  }

  private status(issues: Issue[]): Status {
    if (!issues.length) return { ok: true, title: "Good to go", sub: "All conditions are in range" };
    if (issues.length === 1) return { ok: false, ...issues[0] };
    const names = issues.map((i) => i.name);
    const list = `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
    return { ok: false, title: `Check ${list}`, sub: `${issues.length} conditions are outside your range` };
  }

  private get heading(): string {
    const hass = this.hass!;
    const panelTitle = hass.panelUrl ? hass.panels?.[hass.panelUrl]?.title : undefined;
    return this.config?.title || panelTitle || "Tonight's show";
  }

  private temperature(weather: HassEntity): string | undefined {
    const temp = weather.attributes.temperature as number | undefined;
    if (temp === undefined || isUnavailable(weather)) return undefined;
    return `${Math.round(toCelsius(temp, weather.attributes.temperature_unit as string | undefined))} °C`;
  }

  /* Rendering */

  protected renderContent(weather: HassEntity): TemplateResult {
    const { tiles, issues } = this.evaluate(weather);
    const status = this.status(issues);
    return this.config?.size === "small"
      ? this.renderSmall(weather, tiles, status)
      : this.renderLarge(weather, tiles, status);
  }

  private renderStatus(status: Status, small: boolean): TemplateResult {
    return html`<div class="status ${status.ok ? "ok" : "warn"} ${small ? "small" : ""}" role="status">
      <span class="status-icon">${icon(status.ok ? MDI_CHECK_CIRCLE : MDI_ALERT_CIRCLE, small ? 20 : 26)}</span>
      ${small
        ? html`<span class="status-title">${status.title}</span>`
        : html`<span class="status-text">
            <span class="status-title">${status.title}</span>
            <span class="status-sub">${status.sub}</span>
          </span>`}
    </div>`;
  }

  /** Time until the show starts, then until it ends; gone after the show. */
  private renderTimer(): TemplateResult | typeof nothing {
    const window = this.window;
    const now = this._now;
    if (!window || now >= window.end.getTime()) return nothing;
    const running = now >= window.start.getTime();
    const left = (running ? window.end : window.start).getTime() - now;
    return html`<span class="timer" role="timer">
      ${running ? html`<span class="live" aria-hidden="true"></span>` : html`<span class="timer-icon">${icon(MDI_TIMER_OUTLINE, 20)}</span>`}
      <span>${running ? "Show ends in" : "Show starts in"} <b>${until(left)}</b></span>
    </span>`;
  }

  private renderLarge(weather: HassEntity, tiles: Tile[], status: Status): TemplateResult {
    const date = new Date(this._now).toLocaleDateString(this.hass!.locale.language, {
      weekday: "long",
      day: "numeric",
      month: "long",
    });
    const temp = this.temperature(weather);
    return html`<div class="large" aria-label="${this.heading}, show conditions">
      <div class="intro">
        <span class="date"
          >${date}${temp
            ? html`<span aria-hidden="true">·</span><span class="temp">${icon(MDI_THERMOMETER, 18)}${temp}</span>`
            : nothing}</span
        >
        <h1>${this.heading}</h1>
        <div class="status-row">${this.renderStatus(status, false)} ${this.renderTimer()}</div>
      </div>
      ${tiles.length
        ? html`<div class="tiles count-${tiles.length}" role="list" aria-label="Show conditions">
            ${tiles.map(
              (t) => html`<div class="tile ${t.flagged ? "flagged" : ""}" role="listitem">
                <div class="tile-label">${icon(t.icon, 18)}${t.label}</div>
                <div class="tile-value">${t.value}</div>
                <div class="verdict">
                  <span class="dot"></span>
                  <span class="long">${t.sub}</span>
                  <span class="short">${t.short ?? t.sub}</span>
                </div>
              </div>`,
            )}
          </div>`
        : nothing}
    </div>`;
  }

  private renderSmall(weather: HassEntity, tiles: Tile[], status: Status): TemplateResult {
    const temp = this.temperature(weather);
    return html`<div class="small-row" aria-label="${this.heading}, show conditions">
      <h1 class="small-title">${this.heading}</h1>
      <div class="chips">
        ${tiles.map(
          (t) => html`<span class="chip ${t.flagged ? "flagged" : ""}" title="${t.label}: ${t.sub}">
            ${icon(t.icon, 18)}<span class="visually-hidden">${t.label}</span>${t.value}
          </span>`,
        )}
        ${temp
          ? html`<span class="chip">${icon(MDI_THERMOMETER, 18)}<span class="visually-hidden">Temperature</span>${temp}</span>`
          : nothing}
      </div>
      <div class="small-end">${this.renderTimer()} ${this.renderStatus(status, true)}</div>
    </div>`;
  }

  static styles = [
    ...ShowtimeBaseCard.baseStyles,
    css`
      svg { display: block; flex-shrink: 0; }
      ha-card { padding: 16px; }
      :host {
        --ok: #39d353;
        --ok-text: #39d353;
        --ok-bg: rgba(57, 211, 83, 0.14);
        --ok-line: rgba(57, 211, 83, 0.55);
        --warn: #ffb020;
        --warn-text: #ffb020;
        --warn-bg: rgba(255, 176, 32, 0.14);
        --warn-line: rgba(255, 176, 32, 0.55);
      }
      :host(:not([dark])) {
        --ok: #1f9d4a;
        --ok-text: #15803d;
        --ok-bg: rgba(31, 157, 74, 0.1);
        --ok-line: rgba(31, 157, 74, 0.55);
        --warn: #b45309;
        --warn-text: #92400e;
        --warn-bg: rgba(180, 83, 9, 0.1);
        --warn-line: rgba(180, 83, 9, 0.55);
      }
      .visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }

      .large { display: flex; flex-direction: column; gap: 16px; }
      .intro { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 8px; }
      .date { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; font-size: 14px; font-weight: 600; color: var(--st-text-2); }
      .temp { display: flex; align-items: center; gap: 4px; }
      h1 {
        margin: 0; font-size: 36px; line-height: 1.1; font-weight: 700; letter-spacing: -0.04em;
        overflow-wrap: anywhere;
      }

      .status-row { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
      .status {
        align-self: flex-start; display: flex; align-items: center; gap: 12px; max-width: 100%; box-sizing: border-box;
        padding: 10px 20px 10px 12px; border-radius: 99px;
      }
      .status.ok { background: var(--ok-bg); box-shadow: inset 0 0 0 1.5px var(--ok-line); }
      .status.warn { background: var(--warn-bg); box-shadow: inset 0 0 0 1.5px var(--warn-line); }
      .status.ok .status-icon { color: var(--ok); }
      .status.warn .status-icon { color: var(--warn); }
      .status-icon { display: flex; }
      .status-text { display: flex; flex-direction: column; min-width: 0; }
      .status-title { font-size: 18px; line-height: 24px; font-weight: 800; }
      .status.ok .status-title { color: var(--ok-text); }
      .status.warn .status-title { color: var(--warn-text); }
      .status-sub { font-size: 13px; line-height: 16px; font-weight: 600; color: var(--st-text-2); }

      .timer {
        height: 40px; box-sizing: border-box; padding: 0 18px 0 14px; border-radius: 99px;
        background: var(--st-surface); box-shadow: inset 0 0 0 1px var(--st-line);
        display: flex; align-items: center; gap: 8px; font-size: 14px; font-weight: 500; white-space: nowrap;
      }
      .timer b { font-weight: 700; }
      .timer-icon { display: flex; color: var(--st-text-2); }
      .live {
        width: 10px; height: 10px; border-radius: 99px; flex-shrink: 0;
        background: var(--st-accent); box-shadow: 0 0 10px var(--st-accent);
      }

      .tiles { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; }
      .tiles.count-2 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .tiles.count-1 { grid-template-columns: minmax(0, 1fr); }
      .tile {
        box-sizing: border-box; padding: 10px; border-radius: 20px; min-width: 0;
        background: var(--st-surface); box-shadow: inset 0 0 0 1px var(--st-line);
        display: flex; flex-direction: column; gap: 6px;
      }
      .tile.flagged { box-shadow: inset 0 0 0 1.5px var(--warn); }
      .tile-label {
        display: flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 600; color: var(--st-text-2);
        white-space: nowrap; overflow: hidden;
      }
      .tile-value {
        font-size: 20px; line-height: 24px; font-weight: 800; letter-spacing: -1px;
        white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
      }
      .verdict { display: flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 600; min-width: 0; }
      .verdict span:not(.dot) { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .verdict .long { display: none; }
      .dot { width: 8px; height: 8px; border-radius: 99px; background: var(--ok); flex-shrink: 0; }
      .tile.flagged .verdict { color: var(--warn); }
      .tile.flagged .dot { background: var(--warn); }

      /* Wider sections: bigger title and values, the full line under each value. */
      @container (min-width: 480px) {
        .verdict .long { display: inline; }
        .verdict .short { display: none; }
        .tiles { gap: 10px; }
        .tile { padding: 14px 16px; border-radius: 24px; }
        .tile-value { font-size: 26px; line-height: 30px; }
        .verdict { font-size: 13px; }
      }
      @container (min-width: 640px) {
        h1 { font-size: 48px; }
        .status-title { font-size: 20px; }
        .timer { height: 44px; font-size: 15px; }
        .date { font-size: 16px; }
        .intro { gap: 12px; }
        .tile-value { font-size: 30px; line-height: 34px; }
      }
      /* Full width: the title on the left, the tiles on the right, as in the design. */
      @container (min-width: 1000px) {
        ha-card { padding: 20px; }
        .large { flex-direction: row; align-items: center; gap: 32px; }
        h1 {
          font-size: 64px; line-height: 1.05; letter-spacing: -0.055em;
          white-space: nowrap; overflow: hidden; text-overflow: ellipsis; overflow-wrap: normal;
        }
        .tiles { width: min(720px, 50%); flex-shrink: 0; }
      }

      .small-row { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
      .small-title {
        font-size: 24px; line-height: 1.1; letter-spacing: -0.04em; flex-shrink: 1; min-width: 0;
        white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
      }
      .chips { flex: 1; display: flex; gap: 6px; flex-wrap: wrap; min-width: 0; }
      .chip {
        position: relative; height: 32px; box-sizing: border-box; padding: 0 10px 0 7px; border-radius: 99px;
        background: var(--st-surface); box-shadow: inset 0 0 0 1px var(--st-line);
        display: flex; align-items: center; gap: 5px; font-size: 13px; font-weight: 700; white-space: nowrap;
      }
      .chip svg { color: var(--st-text-2); }
      .chip.flagged { color: var(--warn); box-shadow: inset 0 0 0 1.5px var(--warn); }
      .chip.flagged svg { color: var(--warn); }
      .small-end { display: flex; align-items: center; gap: 8px; flex-shrink: 0; flex-wrap: wrap; }
      .small-end .timer { height: 36px; padding: 0 14px 0 10px; font-size: 13px; }
      .status.small { height: 36px; padding: 0 14px 0 9px; gap: 6px; flex-shrink: 0; }
      .status.small .status-title { font-size: 14px; white-space: nowrap; }
      /* Full width: one row, as in the design. */
      @container (min-width: 1000px) {
        .small-row { gap: 20px; padding: 0 0 0 8px; }
        .small-title { font-size: 34px; }
        .chip { height: 38px; padding: 0 12px 0 8px; gap: 6px; font-size: 14px; }
        .chips { gap: 8px; }
        .small-end { gap: 10px; }
        .small-end .timer { height: 44px; padding: 0 18px 0 14px; font-size: 14px; }
        .status.small { height: 44px; padding: 0 18px 0 12px; gap: 8px; }
        .status.small .status-title { font-size: 16px; }
      }
      /* Narrow: title on top, then the chips, then the countdown and status. */
      @container (max-width: 640px) {
        .small-row { display: grid; grid-template-columns: minmax(0, 1fr); }
      }
    `,
  ];
}
