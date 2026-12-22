import { css, html, nothing, type PropertyValues, type TemplateResult } from "lit";
import { defineOnce } from "../shared/define";
import { state } from "lit/decorators.js";
import { ShowtimeBaseCard } from "../shared/base-card";
import type { Triad } from "../shared/colors";
import type { HassEntity } from "../shared/ha-types";
import { headerStyles, icon, renderHeader } from "../shared/header";
import {
  MDI_CHART_BUBBLE,
  MDI_FIRE,
  MDI_GESTURE_TAP,
  MDI_GESTURE_TAP_HOLD,
  MDI_LASER_POINTER,
  MDI_LOCK,
  MDI_LOCK_OPEN_VARIANT,
  MDI_PARTY_POPPER,
  MDI_SNOWFLAKE,
  MDI_STOP,
  MDI_THERMOMETER,
  MDI_TIMER_OUTLINE,
  MDI_TIMER_SAND_COMPLETE,
  MDI_TOGGLE_SWITCH,
  MDI_WEATHER_FOG,
} from "../shared/icons";
import { performStyles } from "../shared/perform";
import { OFF_GLOW, withAlpha } from "../shared/theme";
import {
  ARM_SECONDS,
  defaultRunTime,
  type FxConfig,
  type Glow,
  glowOf,
  HOLD_MS,
  hours,
  isMomentary,
  isUnavailable,
  maxRunTime,
  runTimes,
  seconds,
  startMode,
  turnOff,
  turnOn,
} from "./fx";
import "./showtime-fx-editor";

const GLOW_ICONS: Record<Glow, string> = {
  fog: MDI_WEATHER_FOG,
  fire: MDI_FIRE,
  bubbles: MDI_CHART_BUBBLE,
  snow: MDI_SNOWFLAKE,
  confetti: MDI_PARTY_POPPER,
  laser: MDI_LASER_POINTER,
};

/** A small, fixed random generator, so the effect looks the same on every render. */
const seeded = (seed: number) => () => {
  seed = (seed * 9301 + 49297) % 233280;
  return seed / 233280;
};

/** The effect playing inside the ON half: snow falling, laser beams, bubbles, flames, fog, confetti. */
const PARTICLES: Record<Glow, string[]> = (() => {
  const make = (count: number, seed: number, fn: (r: () => number, i: number) => string) => {
    const r = seeded(seed);
    return Array.from({ length: count }, (_, i) => fn(r, i));
  };
  const pct = (r: () => number) => `${Math.round(r() * 96)}%`;
  const time = (r: () => number, min: number, span: number) => {
    const d = min + r() * span;
    return `${d.toFixed(1)}s linear -${(r() * d).toFixed(1)}s infinite`;
  };
  const beamColors = ["#39FF14", "#00E5FF", "#B6FF00"];
  const confetti = ["#FFD60A", "#FF5CD6", "#7DE3FF", "#39D353"];
  const flame = ["#FF4D00", "#FFD60A", "#FF9F1C"];
  return {
    snow: make(22, 7, (r) => {
      const size = 4 + Math.round(r() * 5);
      return `left:${pct(r)};top:-10px;width:${size}px;height:${size}px;border-radius:99px;background:#fff;
        box-shadow:0 0 6px rgba(255,255,255,0.9);animation:st-fall ${time(r, 2.4, 2)}`;
    }),
    laser: make(7, 3, (r, i) => {
      const c = beamColors[i % beamColors.length];
      const d = 2 + r() * 2.4;
      return `left:${pct(r)};bottom:-20%;width:2px;height:160%;background:linear-gradient(to top, ${c}, rgba(255,255,255,0));
        box-shadow:0 0 8px ${c};transform-origin:bottom center;
        animation:st-sweep ${d.toFixed(1)}s ease-in-out -${(r() * d).toFixed(1)}s infinite alternate`;
    }),
    bubbles: make(12, 5, (r) => {
      const size = 11 + Math.round(r() * 16);
      return `left:${pct(r)};bottom:-30px;width:${size}px;height:${size}px;border-radius:99px;
        background:radial-gradient(circle at 30% 30%, rgba(255,255,255,0.9) 0 12%, rgba(255,255,255,0.15) 40%, rgba(255,255,255,0.05) 70%);
        box-shadow:inset 0 0 0 1.5px rgba(255,255,255,0.8);animation:st-rise ${time(r, 2.6, 2)}`;
    }),
    fire: make(12, 11, (r, i) => {
      const w = 28 + Math.round(r() * 22);
      return `left:${pct(r)};bottom:-20px;width:${w}px;height:${Math.round(w * 1.4)}px;
        border-radius:50% 50% 50% 50% / 60% 60% 40% 40%;
        background:radial-gradient(circle at 50% 70%, #FFF3C4 0, ${flame[i % 3]} 45%, rgba(255,46,46,0) 75%);
        filter:blur(1px);animation:st-flame ${time(r, 0.9, 0.8)}`;
    }),
    fog: make(6, 13, (r) => {
      const w = 120 + Math.round(r() * 120);
      return `left:${Math.round(r() * 60) - 10}%;top:${Math.round(r() * 80)}%;width:${w}px;height:${Math.round(w / 2)}px;
        border-radius:99px;background:rgba(255,255,255,0.55);filter:blur(18px);
        animation:st-drift ${(5 + r() * 3).toFixed(1)}s ease-in-out -${(r() * 5).toFixed(1)}s infinite alternate`;
    }),
    confetti: make(20, 17, (r, i) => {
      const size = 5 + Math.round(r() * 4);
      return `left:${pct(r)};top:-10px;width:${size}px;height:${Math.round(size * 0.5)}px;border-radius:1px;
        background:${confetti[i % confetti.length]};animation:st-fall ${time(r, 2.2, 1.8)}`;
    }),
  };
})();

/** How long to trust this screen over Home Assistant right after starting or stopping. */
const CATCH_UP_MS = 2000;

/** What the card is doing, in the order it checks them. */
type Phase = "unavailable" | "running" | "heating" | "cooldown" | "locked" | "ready";

interface Status {
  phase: Phase;
  /** Seconds left of the cooldown. */
  wait?: number;
  /** Seconds left of the run, when the card knows when it ends. */
  left?: number;
  /** How far the run is, 0 to 1. */
  progress?: number;
  /** Seconds it has run, when the card doesn't know when it ends. */
  elapsed?: number;
}

/**
 * One big button for a special effect: fog, flames, bubbles, snow, confetti.
 * Tap runs it for the run time, hold keeps it going. Safety: arm first, a maximum run time,
 * a cooldown, and a ready sensor for machines that warm up.
 */
@defineOnce("showtime-fx-card")
export class ShowtimeFxCard extends ShowtimeBaseCard<FxConfig> {
  protected entityNoun = "device";

  /** The run time picked on this card. */
  @state() private _runTime?: number;
  /** When this screen started the current run. */
  @state() private _startedAt?: number;
  /** When the run this screen started ends. Undefined: it runs until stopped or the maximum. */
  @state() private _endsAt?: number;
  /** When this screen last stopped a run, for the cooldown and while Home Assistant catches up. */
  @state() private _stoppedAt?: number;
  @state() private _armedUntil?: number;
  @state() private _now = Date.now();
  /** Set while the start button is pressed: when the press began. */
  private _pressAt?: number;
  /** The press stopped a run: its release does nothing. */
  private _pressStopped = false;
  private _tick?: number;

  static getConfigElement(): HTMLElement {
    return document.createElement("showtime-fx-editor");
  }

  static getStubConfig(hass: { states: Record<string, unknown> }): Partial<FxConfig> {
    const ids = Object.keys(hass.states);
    const entity =
      ids.find((id) => /^switch\..*(fog|smoke|haze|bubble|snow|flame|fire|confetti)/i.test(id)) ??
      ids.find((id) => id.startsWith("switch.")) ??
      "";
    return { entity, glow: "fog" };
  }

  getCardSize(): number {
    return this.config?.size === "small" ? 3 : 8;
  }

  /** Size in a sections dashboard (12 columns per section). Users can still resize it. */
  getGridOptions() {
    // Fills the section; users can make it narrower, down to what still fits.
    return this.config?.size === "small"
      ? { columns: 12, min_columns: 9, rows: "auto" }
      : { columns: 12, min_columns: 6, rows: "auto" };
  }

  setConfig(config: FxConfig): void {
    super.setConfig(config);
    if (this._runTime !== undefined && !runTimes(config).includes(this._runTime)) this._runTime = undefined;
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    this._stopTicking();
  }

  private get entityId(): string {
    return this.config!.entity;
  }

  private get runTime(): number {
    if (this.config?.size === "small" || startMode(this.config!) === "tap") return defaultRunTime(this.config!);
    return this._runTime ?? defaultRunTime(this.config!);
  }

  /* State */

  private isOn(stateObj: HassEntity): boolean {
    if (isMomentary(stateObj.entity_id) || this._startedAt !== undefined) return this._startedAt !== undefined;
    // Just stopped here: Home Assistant may not say so yet.
    if (this._stoppedAt !== undefined && Date.now() - this._stoppedAt < CATCH_UP_MS) return false;
    return stateObj.state === "on";
  }

  /** When the run began: here, or on another screen (from Home Assistant). */
  private startedAt(stateObj: HassEntity): number {
    return this._startedAt ?? Date.parse(stateObj.last_changed);
  }

  private status(stateObj: HassEntity): Status {
    const config = this.config!;
    const now = this._now;
    if (isUnavailable(stateObj)) return { phase: "unavailable" };
    if (startMode(config) === "switch") {
      if (this.isOn(stateObj)) return { phase: "running", elapsed: Math.max(0, (now - this.startedAt(stateObj)) / 1000) };
      const ready = config.ready_sensor ? this.hass!.states[config.ready_sensor]?.state === "on" : true;
      return { phase: ready ? "ready" : "heating" };
    }
    const max = maxRunTime(config);
    if (this.isOn(stateObj)) {
      const start = this.startedAt(stateObj);
      const end = this._endsAt ?? (this._pressAt === undefined && max ? start + max * 1000 : undefined);
      if (end === undefined) return { phase: "running", elapsed: Math.max(0, (now - start) / 1000) };
      const total = end - start;
      return {
        phase: "running",
        left: Math.max(0, (end - now) / 1000),
        progress: total > 0 ? Math.min(1, Math.max(0, (now - start) / total)) : 1,
      };
    }
    const ready = config.ready_sensor ? this.hass!.states[config.ready_sensor]?.state === "on" : true;
    if (!ready) return { phase: "heating" };
    const cooldown = config.cooldown ?? 0;
    if (cooldown > 0) {
      const changed = stateObj.state === "off" ? Date.parse(stateObj.last_changed) : undefined;
      const ended = Math.max(this._stoppedAt ?? 0, changed ?? 0);
      const wait = ended ? cooldown - (now - ended) / 1000 : 0;
      if (wait > 0) return { phase: "cooldown", wait };
    }
    if (config.arm && !(this._armedUntil && this._armedUntil > now)) return { phase: "locked" };
    return { phase: "ready" };
  }

  protected willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (!this.config) return;
    const stateObj = this.stateObj;
    // Off, a switch card goes plain in dark mode too, like the design.
    this.plain =
      startMode(this.config) === "switch" && !!stateObj && !!this.hass && this.status(stateObj).phase !== "running";
    if (!changed.has("hass")) return;
    // Turned off elsewhere (or by its own automation): forget the run started here.
    if (stateObj && !isMomentary(stateObj.entity_id) && stateObj.state !== "on" && this._startedAt !== undefined) {
      if (Date.now() - this._startedAt > CATCH_UP_MS) this._forgetRun();
    }
  }

  protected updated(changed: PropertyValues): void {
    super.updated?.(changed);
    // Count down while anything is timed: a run, a cooldown or being armed.
    const stateObj = this.stateObj;
    if (!stateObj || !this.config) return this._stopTicking();
    const phase = this.status(stateObj).phase;
    const timed = phase === "running" || phase === "cooldown" || (this._armedUntil ?? 0) > Date.now();
    // The switch only shows minutes: once a second is plenty.
    if (timed) this._startTicking(startMode(this.config) === "switch" ? 1000 : 100);
    else this._stopTicking();
  }

  private _tickMs = 0;

  private _startTicking(ms: number): void {
    if (this._tick !== undefined && this._tickMs === ms) return;
    this._stopTicking();
    this._tickMs = ms;
    this._tick = window.setInterval(() => this._onTick(), ms);
  }

  private _stopTicking(): void {
    if (this._tick === undefined) return;
    clearInterval(this._tick);
    this._tick = undefined;
  }

  private _onTick(): void {
    this._now = Date.now();
    const stateObj = this.stateObj;
    if (!stateObj || !this.config) return;
    if (this._armedUntil && this._armedUntil <= this._now) this._armedUntil = undefined;
    if (!this.isOn(stateObj)) return;
    if (startMode(this.config) === "switch") {
      // Every open screen switches it off after the set time, wherever it was switched on.
      const after = this.config.auto_off ?? 0;
      if (after && this._now - this.startedAt(stateObj) >= after * 1000) this.stop();
      return;
    }
    // The run started here is over.
    if (this._endsAt !== undefined && this._now >= this._endsAt) return this.stop();
    // Every open screen enforces the maximum, wherever the run started.
    const max = maxRunTime(this.config);
    if (max && this._now - this.startedAt(stateObj) >= max * 1000) this.stop();
  }

  /* Actions */

  private start(endsAfter?: number): void {
    const now = Date.now();
    const max = maxRunTime(this.config!);
    const limit = max ? Math.min(endsAfter ?? max, max) : endsAfter;
    this._startedAt = now;
    this._endsAt = limit !== undefined ? now + limit * 1000 : undefined;
    this._now = now;
    turnOn(this.hass!, this.entityId);
  }

  private stop(): void {
    this._forgetRun();
    this._stoppedAt = Date.now();
    turnOff(this.hass!, this.entityId);
  }

  private _forgetRun(): void {
    this._startedAt = undefined;
    this._endsAt = undefined;
  }

  private switchOn(stateObj: HassEntity): void {
    if (this.status(stateObj).phase !== "ready") return;
    this._startedAt = Date.now();
    this._endsAt = undefined;
    this._now = Date.now();
    turnOn(this.hass!, this.entityId);
  }

  private switchOff(stateObj: HassEntity): void {
    if (this.isOn(stateObj)) this.stop();
  }

  private arm(): void {
    this._armedUntil = Date.now() + ARM_SECONDS * 1000;
    this._now = Date.now();
  }

  private disarm(): void {
    this._armedUntil = undefined;
  }

  /** Press on the start button: a tap or the start of a hold. */
  private press(stateObj: HassEntity): void {
    const phase = this.status(stateObj).phase;
    if (phase === "running") {
      this._pressStopped = true;
      this.stop();
      return;
    }
    if (phase === "locked" && this.config?.size === "small") return this.arm();
    if (phase !== "ready") return;
    this._pressStopped = false;
    const mode = startMode(this.config!);
    if (mode === "tap") return this.start();
    // Hold, or not yet known: run until released (or the maximum).
    this._pressAt = Date.now();
    this.start(undefined);
  }

  private release(): void {
    const pressAt = this._pressAt;
    this._pressAt = undefined;
    if (pressAt === undefined || this._pressStopped) return;
    const mode = startMode(this.config!);
    const held = Date.now() - pressAt >= HOLD_MS;
    if (mode === "tap_hold" && !held) {
      // A tap: run for the run time, counted from the press.
      const max = maxRunTime(this.config!);
      const time = max ? Math.min(this.runTime, max) : this.runTime;
      this._endsAt = (this._startedAt ?? pressAt) + time * 1000;
      this.requestUpdate();
      return;
    }
    this.stop();
  }

  private _keydown(ev: KeyboardEvent, stateObj: HassEntity): void {
    if ((ev.key !== " " && ev.key !== "Enter") || ev.repeat) return;
    ev.preventDefault();
    this.press(stateObj);
  }

  private _keyup(ev: KeyboardEvent): void {
    if (ev.key !== " " && ev.key !== "Enter") return;
    ev.preventDefault();
    this.release();
  }

  /* Rendering */

  protected glowColors(): Triad {
    const stateObj = this.stateObj;
    const glow = glowOf(this.config!).glow;
    if (!stateObj || isUnavailable(stateObj)) return OFF_GLOW;
    return glow;
  }

  /** On light cards, a disarmed or unavailable effect has no glow. */
  protected glowOff(colors: Triad): boolean {
    const stateObj = this.stateObj;
    if (colors === OFF_GLOW || !stateObj) return true;
    const phase = this.status(stateObj).phase;
    // Off, a switch card goes plain like other cards that are off.
    if (startMode(this.config!) === "switch") return phase !== "running";
    return phase === "locked";
  }

  protected renderContent(stateObj: HassEntity): TemplateResult {
    const status = this.status(stateObj);
    return this.config?.size === "small" ? this.renderSmall(stateObj, status) : this.renderLarge(stateObj, status);
  }

  private get heading(): string {
    const stateObj = this.stateObj!;
    return this.config!.title || (stateObj.attributes.friendly_name as string | undefined) || stateObj.entity_id;
  }

  private statusPill(status: Status): TemplateResult {
    const dark = this.hasAttribute("dark");
    if (startMode(this.config!) === "switch" && (status.phase === "ready" || status.phase === "running")) {
      const on = status.phase === "running";
      const color = on ? glowOf(this.config!).gradient[0] : "#9A9A9A";
      return html`<span class="status" role="status">
        <span class="lamp" style="background:${color};box-shadow:0 0 8px ${color}"></span>${on ? "On" : "Off"}
      </span>`;
    }
    const [label, color]: [string, string] = (
      {
        unavailable: ["Unavailable", "#9A9A9A"],
        running: ["Running", glowOf(this.config!).gradient[0]],
        heating: ["Heating up", "#FF9F1C"],
        cooldown: ["Cooling down", "#9A9A9A"],
        locked: ["Disarmed", "#9A9A9A"],
        ready: this.config!.arm ? ["Armed", "#FF7A00"] : ["Ready", dark ? "#39D353" : "#1F9D4A"],
      } satisfies Record<Phase, [string, string]>
    )[status.phase];
    return html`<span class="status" role="status">
      <span class="lamp" style="background:${color};box-shadow:0 0 8px ${color}"></span>${label}
    </span>`;
  }

  private chips(): TemplateResult[] {
    const config = this.config!;
    const mode = startMode(config);
    const max = maxRunTime(config);
    const chip = (path: string, label: string) =>
      html`<span class="chip">${icon(path, 18)}${label}</span>`;
    const out: TemplateResult[] = [];
    if (mode === "switch") {
      out.push(chip(MDI_TOGGLE_SWITCH, "Stays on until switched off"));
      if (config.auto_off) out.push(chip(MDI_TIMER_OUTLINE, `Off after ${hours(config.auto_off)}`));
      return out;
    }
    if (mode === "tap_hold") {
      out.push(chip(MDI_TIMER_OUTLINE, `Tap: ${seconds(this.runTime)}`));
      out.push(chip(MDI_GESTURE_TAP_HOLD, "Hold: keep going"));
    } else if (mode === "hold") out.push(chip(MDI_GESTURE_TAP_HOLD, "Hold to run"));
    else out.push(chip(MDI_GESTURE_TAP, "Tap: start and stop"));
    if (mode !== "tap_hold" && max) out.push(chip(MDI_TIMER_OUTLINE, `Max ${seconds(max)}`));
    if (config.cooldown) out.push(chip(MDI_THERMOMETER, `Cooldown ${seconds(config.cooldown)}`));
    return out;
  }

  /** The big round button's look and words for each phase. */
  private face(status: Status, small: boolean): { path: string; label: string; sub?: string; live: boolean } {
    const config = this.config!;
    const mode = startMode(config);
    const glowIcon = GLOW_ICONS[glowOf(config).key];
    switch (status.phase) {
      case "running": {
        const time =
          status.left !== undefined ? `${status.left.toFixed(1)} s` : `${Math.floor(status.elapsed ?? 0)} s`;
        const holding = this._pressAt !== undefined && mode !== "tap";
        return { path: MDI_STOP, label: time, sub: holding ? "Release to stop" : "Tap to stop", live: true };
      }
      case "heating":
        return { path: MDI_THERMOMETER, label: small ? "Wait" : "Heating up", sub: "Start waits", live: false };
      case "cooldown":
        return {
          path: MDI_TIMER_SAND_COMPLETE,
          label: `${Math.ceil(status.wait ?? 0)} s`,
          sub: "Cooling down",
          live: false,
        };
      case "locked":
        return small
          ? { path: MDI_LOCK_OPEN_VARIANT, label: "Arm", live: false }
          : { path: MDI_LOCK, label: "Locked", sub: "Arm to fire", live: false };
      case "unavailable":
        return { path: glowIcon, label: "Offline", live: false };
      default:
        if (mode === "hold") return { path: MDI_GESTURE_TAP_HOLD, label: "Hold", sub: "Runs while pressed", live: true };
        if (mode === "tap") return { path: glowIcon, label: "Start", sub: "Tap again to stop", live: true };
        return { path: glowIcon, label: "Start", sub: `${seconds(this.runTime)} burst`, live: true };
    }
  }

  private renderButton(stateObj: HassEntity, status: Status, small: boolean): TemplateResult {
    const glow = glowOf(this.config!);
    const face = this.face(status, small);
    const usable =
      status.phase === "ready" || status.phase === "running" || (small && status.phase === "locked");
    const ring =
      status.phase === "running" && status.progress !== undefined
        ? `conic-gradient(${glow.gradient[0]} 0 ${(status.progress * 100).toFixed(1)}%, var(--st-surface) 0 100%)`
        : "var(--st-fader-track)";
    const fill = face.live
      ? `background: radial-gradient(circle at 35% 28%, rgba(255,255,255,0.55) 0, rgba(255,255,255,0) 38%),
          linear-gradient(160deg, ${glow.gradient[0]}, ${glow.gradient[1]});
         box-shadow: 0 0 ${small ? 34 : 48}px -6px ${withAlpha(glow.gradient[0], 0.75)}, inset 0 -6px 16px rgba(0,0,0,0.18);`
      : "";
    const name = status.phase === "running" ? `Stop, ${face.label} left` : face.label;
    return html`
      <div class="ring" style="background:${ring}">
        <button
          class="go ${face.live ? "live" : "idle"}"
          style=${fill}
          aria-label=${face.sub && status.phase !== "running" ? `${name}. ${face.sub}` : name}
          aria-disabled=${usable ? "false" : "true"}
          @pointerdown=${(ev: PointerEvent) => {
            if (ev.button !== 0) return;
            (ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId);
            this.press(stateObj);
          }}
          @pointerup=${() => this.release()}
          @pointercancel=${() => this.release()}
          @contextmenu=${(ev: Event) => ev.preventDefault()}
          @keydown=${(ev: KeyboardEvent) => this._keydown(ev, stateObj)}
          @keyup=${(ev: KeyboardEvent) => this._keyup(ev)}
        >
          ${icon(face.path, small ? 24 : 32)}
          <span class="label ${status.phase === "running" || status.phase === "cooldown" ? "time" : ""}">${face.label}</span>
          ${small || !face.sub ? nothing : html`<span class="sub">${face.sub}</span>`}
        </button>
      </div>
    `;
  }

  private time(ms: number): string {
    const format = this.hass!.locale.time_format;
    return new Date(ms).toLocaleTimeString(this.hass!.locale.language, {
      hour: "2-digit",
      minute: "2-digit",
      hour12: format === "12" ? true : format === "24" ? false : undefined,
    });
  }

  /** "On since 21:04 · 14 min", or what switching it on will do. Short: just "14 min". */
  private since(status: Status, short = false): string {
    const after = this.config!.auto_off ?? 0;
    if (status.phase === "heating") return "Heating up. ON waits until it is ready.";
    if (status.phase === "unavailable") return "The device is unavailable.";
    if (status.phase !== "running")
      return after ? `Off. Switch it on and it switches off after ${hours(after)}.` : "Off. Switch it on and it stays on.";
    const start = this.startedAt(this.stateObj!);
    const mins = Math.floor((this._now - start) / 60000);
    const span = mins < 1 ? "just now" : mins < 60 ? `${mins} min` : `${Math.floor(mins / 60)} h ${mins % 60} min`;
    if (short) return span;
    const off = after ? ` · off at ${this.time(start + after * 1000)}` : "";
    return `On since ${this.time(start)} · ${span}${off}`;
  }

  /** The rocker: ON on top, OFF below. The half that is pressed in shows the state. */
  private renderRocker(stateObj: HassEntity, status: Status, small: boolean): TemplateResult {
    const glow = glowOf(this.config!);
    const on = status.phase === "running";
    const usable = status.phase === "ready" || on;
    const onFill = on
      ? `background: radial-gradient(circle at 35% 28%, rgba(255,255,255,0.55) 0, rgba(255,255,255,0) 38%),
          linear-gradient(160deg, ${glow.gradient[0]}, ${glow.gradient[1]});`
      : "";
    const plate = on ? `box-shadow: 0 0 ${small ? 40 : 60}px -12px ${withAlpha(glow.gradient[0], 0.9)}, inset 0 0 0 1px var(--st-line);` : "";
    return html`
      <div class="rocker ${on ? "on" : "off"}" role="group" aria-label="On and off switch" style=${plate}>
        <div class="halves">
          <button
            class="half up"
            style=${onFill}
            aria-pressed=${on ? "true" : "false"}
            aria-label="Switch on"
            aria-disabled=${usable ? "false" : "true"}
            @click=${() => this.switchOn(stateObj)}
          >
            ${on
              ? html`<span class="fx" aria-hidden="true">${PARTICLES[glow.key].map((css) => html`<span style=${css}></span>`)}</span>`
              : nothing}
            ${small ? nothing : html`<span class="ico">${icon(GLOW_ICONS[glow.key], 28)}</span>`}
            <span class="word">ON</span>
          </button>
          <button
            class="half down"
            aria-pressed=${on ? "false" : "true"}
            aria-label="Switch off"
            aria-disabled=${on ? "false" : "true"}
            @click=${() => this.switchOff(stateObj)}
          >
            <span class="word">OFF</span>
          </button>
        </div>
      </div>
    `;
  }

  private renderPicker(status: Status): TemplateResult | typeof nothing {
    const config = this.config!;
    const times = runTimes(config);
    if ((startMode(config)) !== "tap_hold" || times.length < 2) return nothing;
    const busy = status.phase === "running";
    return html`
      <div class="picker" role="group" aria-label="Run time">
        ${times.map(
          (t) => html`<button
            aria-pressed=${t === this.runTime}
            ?disabled=${busy}
            @click=${() => (this._runTime = t)}
          >${seconds(t)}</button>`,
        )}
      </div>
    `;
  }

  private renderArm(status: Status): TemplateResult | typeof nothing {
    if (!this.config!.arm) return nothing;
    const armed = Boolean(this._armedUntil && this._armedUntil > this._now);
    if (status.phase === "locked")
      return html`<button class="arm" @click=${() => this.arm()}>${icon(MDI_LOCK_OPEN_VARIANT, 20)} Arm</button>`;
    if (!armed) return nothing;
    const left = Math.ceil(((this._armedUntil ?? 0) - this._now) / 1000);
    return html`<button class="arm off" @click=${() => this.disarm()}>
      ${icon(MDI_LOCK, 20)} Disarm <span class="left">${left} s</span>
    </button>`;
  }

  private renderLarge(stateObj: HassEntity, status: Status): TemplateResult {
    return html`
      <div class="top">
        ${renderHeader(this.hass!, stateObj, { icon: GLOW_ICONS[glowOf(this.config!).key], end: this.statusPill(status) })}
        <div class="titles">
          <h1>${this.heading}</h1>
          <div class="chips" role="group" aria-label="Settings">${this.chips()}</div>
        </div>
      </div>
      ${startMode(this.config!) === "switch"
        ? html`<div class="stage">${this.renderRocker(stateObj, status, false)}</div>
            <span class="since" aria-live="polite">${this.since(status)}</span>`
        : html`<div class="stage">${this.renderButton(stateObj, status, false)}</div>
            ${this.renderPicker(status)} ${this.renderArm(status)}`}
    `;
  }

  private renderSmall(stateObj: HassEntity, status: Status): TemplateResult {
    const config = this.config!;
    const mode = startMode(config);
    const chip =
      mode === "switch"
        ? status.phase === "running"
          ? html`<span class="chip">${icon(MDI_TIMER_OUTLINE, 18)}${this.since(status, true)}</span>`
          : html`<span class="chip">${icon(MDI_TOGGLE_SWITCH, 18)}Stays on</span>`
        : mode === "tap_hold"
        ? html`<span class="chip">${icon(MDI_TIMER_OUTLINE, 18)}${seconds(this.runTime)}</span>`
        : html`<span class="chip">${icon(mode === "hold" ? MDI_GESTURE_TAP_HOLD : MDI_GESTURE_TAP, 18)}${mode === "hold" ? "Hold" : "Tap"}</span>`;
    return html`
      <div class="small">
        <div class="side">
          ${renderHeader(this.hass!, stateObj, { icon: GLOW_ICONS[glowOf(config).key], end: html`` })}
          <h1 class="one-line">${this.heading}</h1>
          <div class="chips">${this.statusPill(status)} ${chip}</div>
        </div>
        ${mode === "switch" ? this.renderRocker(stateObj, status, true) : this.renderButton(stateObj, status, true)}
      </div>
    `;
  }

  static styles = [
    ...ShowtimeBaseCard.baseStyles,
    headerStyles,
    performStyles,
    css`
      .chips { margin-top: 4px; }
      .chip { padding: 0 12px 0 8px; gap: 6px; }
      .chip svg { color: var(--st-text-2); }
      .status {
        height: 30px; box-sizing: border-box; padding: 0 12px 0 10px; border-radius: 99px; flex-shrink: 0;
        background: var(--st-surface); box-shadow: inset 0 0 0 1px var(--st-line);
        display: flex; align-items: center; gap: 7px; font-size: 12px; font-weight: 700; white-space: nowrap;
      }
      .lamp { width: 8px; height: 8px; border-radius: 99px; }

      .stage { display: flex; justify-content: center; padding: 4px 0; }
      .ring {
        width: 180px; height: 180px; border-radius: 99px; flex-shrink: 0;
        display: flex; align-items: center; justify-content: center;
      }
      .go {
        width: 164px; height: 164px; border-radius: 99px; border: 0; padding: 0;
        display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px;
        user-select: none; -webkit-user-select: none; touch-action: none; -webkit-touch-callout: none;
      }
      .go.live { color: #0b0b0b; }
      .go.idle {
        background: var(--st-surface); box-shadow: inset 0 0 0 2px var(--st-line); color: var(--st-text-2);
      }
      .go[aria-disabled="true"] { cursor: default; }
      .go.live:active { transform: scale(0.98); }
      .go .label { font-size: 22px; line-height: 1; font-weight: 800; letter-spacing: -0.8px; }
      .go .label.time { font-size: 26px; font-variant-numeric: tabular-nums; }
      .go .sub { font-size: 12px; font-weight: 700; opacity: 0.75; }

      .picker {
        display: flex; gap: 4px; padding: 4px; border-radius: 99px;
        background: var(--st-surface); box-shadow: inset 0 0 0 1px var(--st-line);
      }
      .picker button {
        flex: 1; min-width: 0; height: 36px; border-radius: 99px; border: 0; padding: 0;
        background: transparent; font-size: 13px; font-weight: 700;
      }
      .picker button[aria-pressed="true"] { background: var(--st-select); color: var(--st-on-select); }
      .picker button:disabled { opacity: 0.4; cursor: default; }

      .arm {
        height: 48px; border-radius: 99px; border: 0; padding: 0 16px;
        background: var(--st-text); color: var(--st-base); font-size: 15px; font-weight: 800;
        display: flex; align-items: center; justify-content: center; gap: 8px;
      }
      :host(:not([dark])) .arm { background: var(--st-accent); color: var(--st-on-accent); }
      .arm.off, :host(:not([dark])) .arm.off { background: var(--st-surface); color: var(--st-text); box-shadow: inset 0 0 0 1px var(--st-line); }
      .arm .left { font-weight: 600; color: var(--st-text-2); font-variant-numeric: tabular-nums; }

      /* The rocker switch */
      .rocker {
        width: 240px; max-width: 100%; box-sizing: border-box; padding: 8px; border-radius: 34px;
        background: var(--st-surface); box-shadow: inset 0 0 0 1px var(--st-line); transition: box-shadow 0.4s;
      }
      .halves {
        border-radius: 26px; overflow: hidden; display: flex; flex-direction: column; gap: 1px;
        background: var(--st-line);
      }
      .half {
        position: relative; overflow: hidden; height: 96px; border: 0; padding: 0;
        display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px;
        transition: background 0.25s, box-shadow 0.25s, color 0.25s;
      }
      .half .word, .half .ico { position: relative; display: flex; }
      .half .word { font-size: 26px; line-height: 1; font-weight: 800; letter-spacing: 0.06em; }
      .half[aria-disabled="true"] { cursor: default; }
      /* Raised: the half you can press. Sunk: the half that is pressed in. */
      .half[aria-pressed="false"] {
        background: linear-gradient(180deg, #ffffff, #eeeeee); color: var(--st-text-2);
        box-shadow: inset 0 1px 0 rgba(255,255,255,0.14), 0 6px 10px -6px rgba(0,0,0,0.5);
      }
      :host([dark]) .half[aria-pressed="false"] { background: linear-gradient(180deg, #3c3c3c, #2e2e2e); color: #b8b8b8; }
      .half.down[aria-pressed="true"] {
        background: #e2e2e2; color: var(--st-text); box-shadow: inset 0 -10px 18px -6px rgba(0,0,0,0.35);
      }
      :host([dark]) .half.down[aria-pressed="true"] { background: #161616; }
      .half.up[aria-pressed="true"] { color: #0b0b0b; box-shadow: inset 0 10px 18px -6px rgba(0,0,0,0.35); }
      .fx { position: absolute; inset: 0; pointer-events: none; }
      .fx span { position: absolute; }
      .since { text-align: center; font-size: 13px; color: var(--st-text-2); font-variant-numeric: tabular-nums; }
      @keyframes st-fall { from { transform: translateY(-24px); } to { transform: translateY(300px); } }
      @keyframes st-rise {
        0% { transform: translateY(40px) scale(0.6); opacity: 0; } 20% { opacity: 1; }
        100% { transform: translateY(-280px) scale(1.15); opacity: 0; }
      }
      @keyframes st-flame {
        0% { transform: translateY(30px) scale(0.7); opacity: 0; } 25% { opacity: 1; }
        100% { transform: translateY(-200px) scale(1.3); opacity: 0; }
      }
      @keyframes st-drift {
        0% { transform: translateX(-40%); opacity: 0.25; } 50% { opacity: 0.7; }
        100% { transform: translateX(40%); opacity: 0.25; }
      }
      @keyframes st-sweep { from { transform: rotate(-25deg); } to { transform: rotate(25deg); } }
      @media (prefers-reduced-motion: reduce) { .fx span { animation: none !important; } }
      .small .rocker { width: 84px; padding: 5px; border-radius: 22px; flex-shrink: 0; }
      .small .halves { border-radius: 17px; }
      .small .half { height: 48px; }
      .small .half .word { font-size: 13px; }

      .small { display: flex; align-items: center; gap: 12px; }
      .side { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 8px; }
      .small h1.one-line {
        font-size: 22px; line-height: 26px;
        white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
      }
      .small .chips { margin-top: 0; }
      .small .ring { width: 96px; height: 96px; }
      .small .go { width: 86px; height: 86px; gap: 2px; }
      .small .go .label { font-size: 14px; letter-spacing: -0.3px; }
      .small .go .label.time { font-size: 18px; }

      @container (max-width: 420px) {
        .ring { width: 160px; height: 160px; }
        .go { width: 146px; height: 146px; }
        .go .label { font-size: 20px; }
        .go .label.time { font-size: 24px; }
        .small .ring { width: 88px; height: 88px; }
        .small .go { width: 78px; height: 78px; }
        .small .go .label { font-size: 13px; }
        .small .go .label.time { font-size: 16px; }
      }
      /* Half a narrow section. */
      @container (max-width: 240px) {
        .rocker { width: 180px; }
        .half { height: 76px; }
        .half .word { font-size: 20px; }
        .ring { width: 124px; height: 124px; }
        .go { width: 112px; height: 112px; }
        .go svg { width: 24px; height: 24px; }
        .go .label { font-size: 16px; }
        .go .label.time { font-size: 18px; }
        .go .sub { font-size: 11px; }
        h1 { font-size: 22px; }
        .picker button { font-size: 11px; white-space: nowrap; }
      }
    `,
  ];
}
