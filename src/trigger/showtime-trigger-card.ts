import { css, html, nothing, type TemplateResult } from "lit";
import { state } from "lit/decorators.js";
import { ShowtimeBaseCard } from "../shared/base-card";
import type { Triad } from "../shared/colors";
import { defineOnce } from "../shared/define";
import type { HassEntity } from "../shared/ha-types";
import { headerStyles, icon, renderHeader } from "../shared/header";
import { MDI_HISTORY, MDI_LOCK, MDI_TIMER_SAND } from "../shared/icons";
import { OFF_GLOW, withAlpha } from "../shared/theme";
import "./showtime-trigger-editor";
import {
  ago,
  BLOCKED_GLOW,
  cooldownOf,
  fire,
  glowOf,
  isUnavailable,
  KINDS,
  kindOf,
  lastRun,
  seconds,
  TRIGGER_DOMAINS,
  type TriggerConfig,
} from "./trigger";

type Phase = "ready" | "cooldown" | "blocked" | "unavailable";

interface Status {
  phase: Phase;
  /** When it last ran, in ms since the epoch. */
  last?: number;
  /** Cooling down: seconds left, and how far along the wait is (0 to 1). */
  left?: number;
  progress?: number;
}

/**
 * One keycap that runs an automation or script, or applies a scene. Ready, the key stands tall
 * in the glow color; cooling down, it stays pressed and fills with the countdown; blocked, it
 * sinks flat with a lock. Last run shows how long ago it ran.
 */
@defineOnce("showtime-trigger-card")
export class ShowtimeTriggerCard extends ShowtimeBaseCard<TriggerConfig> {
  protected entityNoun = "automation, script or scene";

  @state() private _now = Date.now();
  /** When this screen last fired it, until Home Assistant reports the run. */
  @state() private _firedAt?: number;
  private _tick?: number;
  private _ticks = 0;

  static getConfigElement(): HTMLElement {
    return document.createElement("showtime-trigger-editor");
  }

  static getStubConfig(hass: { states: Record<string, unknown> }): Partial<TriggerConfig> {
    const ids = Object.keys(hass.states);
    return { entity: TRIGGER_DOMAINS.map((d) => ids.find((id) => id.startsWith(`${d}.`))).find(Boolean) ?? "" };
  }

  getCardSize(): number {
    return this.config?.size === "small" ? 2 : 4;
  }

  getGridOptions() {
    return { columns: 12, min_columns: 6, rows: "auto" };
  }

  setConfig(config: TriggerConfig): void {
    if (config.entity && !TRIGGER_DOMAINS.includes(config.entity.split(".")[0]))
      throw new Error("Choose an automation, script or scene");
    super.setConfig(config);
  }

  connectedCallback(): void {
    super.connectedCallback();
    // The countdown and "s ago" move by the second; "min ago" needs far fewer updates.
    this._tick = window.setInterval(() => {
      this._ticks++;
      const stateObj = this.stateObj;
      const status = stateObj ? this.status(stateObj) : undefined;
      const recent = status?.last !== undefined && Date.now() - status.last < 61_000;
      if (status?.phase === "cooldown" || recent || this._ticks % 15 === 0) this._now = Date.now();
    }, 1000);
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    window.clearInterval(this._tick);
  }

  /* State */

  private status(stateObj: HassEntity): Status {
    if (isUnavailable(stateObj)) return { phase: "unavailable" };
    const reported = lastRun(stateObj);
    // Home Assistant reports the run a moment after the tap; until then this screen's tap counts.
    const last = Math.max(reported ?? 0, this._firedAt ?? 0) || undefined;
    if (this.config!.blocked) return { phase: "blocked", last };
    const wait = cooldownOf(this.config!) * 1000;
    const since = last === undefined ? Infinity : this._now - last;
    if (wait > 0 && since < wait) {
      return { phase: "cooldown", last, left: Math.ceil((wait - since) / 1000), progress: Math.max(0, since / wait) };
    }
    return { phase: "ready", last };
  }

  private press(stateObj: HassEntity): void {
    if (this.status(stateObj).phase !== "ready") return;
    this._firedAt = this._now = Date.now();
    fire(this.hass!, stateObj.entity_id).catch(() => (this._firedAt = undefined));
  }

  protected glowColors(): Triad {
    const stateObj = this.stateObj;
    if (!stateObj || isUnavailable(stateObj)) return OFF_GLOW;
    return this.config!.blocked ? BLOCKED_GLOW : glowOf(this.config!).glow;
  }

  /* Rendering */

  private get heading(): string {
    const stateObj = this.stateObj!;
    return this.config!.title || (stateObj.attributes.friendly_name as string | undefined) || stateObj.entity_id;
  }

  protected renderContent(stateObj: HassEntity): TemplateResult {
    const status = this.status(stateObj);
    return this.config?.size === "small" ? this.renderSmall(stateObj, status) : this.renderLarge(stateObj, status);
  }

  private statusPill(status: Status): TemplateResult {
    const dark = this.hasAttribute("dark");
    const [label, color]: [string, string] = (
      {
        unavailable: ["Unavailable", "#9A9A9A"],
        cooldown: ["Cooling down", dark ? "#969696" : "#9A9A9A"],
        blocked: ["Blocked", "#9A9A9A"],
        ready: ["Ready", dark ? "#39D353" : "#1F9D4A"],
      } satisfies Record<Phase, [string, string]>
    )[status.phase];
    return html`<span class="status" role="status">
      <span class="lamp" style="background:${color};box-shadow:0 0 8px ${color}"></span>${label}
    </span>`;
  }

  private renderKey(stateObj: HassEntity, status: Status, small: boolean): TemplateResult {
    const [g1, g2] = glowOf(this.config!).gradient;
    const verb = KINDS[kindOf(stateObj.entity_id)].verb;
    const { phase } = status;
    const [word, hint, symbol]: [string, string, string | undefined] =
      phase === "cooldown"
        ? [`${status.left} s`, "Until ready", MDI_TIMER_SAND]
        : phase === "blocked"
          ? ["Blocked", "In card settings", MDI_LOCK]
          : phase === "unavailable"
            ? ["Unavailable", "", undefined]
            : ["Go", verb, undefined];
    const style = `--g1:${g1};--g2:${g2};--g-shadow:${withAlpha(g1, 0.7)};--g-fill:${withAlpha(g1, 0.35)}`;
    return html`<button
      class="key ${phase} ${small ? "small" : ""}"
      style=${style}
      ?disabled=${phase !== "ready"}
      aria-label="${word}. ${hint}"
      @click=${() => this.press(stateObj)}
    >
      <span class="cap">
        ${phase === "cooldown"
          ? html`<span class="fill" aria-hidden="true" style="width:${Math.round((status.progress ?? 0) * 100)}%"></span>`
          : nothing}
        <span class="cap-in">
          ${symbol ? icon(symbol, small ? 18 : 20) : nothing}
          <span class="word">${word}</span>
          ${small || !hint ? nothing : html`<span class="hint">${hint}</span>`}
        </span>
      </span>
    </button>`;
  }

  private lastRunText(status: Status): { value: string; unit: string } {
    return status.last === undefined ? { value: "Never", unit: "" } : ago(this._now - status.last);
  }

  private cooldownChip(status: Status): TemplateResult | typeof nothing {
    if (status.phase === "blocked") return nothing;
    const wait = cooldownOf(this.config!);
    return html`<span class="chip" title=${wait ? `Cooldown ${seconds(wait)}` : "No cooldown"}
      >${icon(MDI_TIMER_SAND, 18)}${wait
        ? html`<span class="long">Cooldown ${seconds(wait)}</span><span class="short">${seconds(wait)}</span>`
        : html`<span class="long">No cooldown</span><span class="short">None</span>`}</span
    >`;
  }

  private renderLarge(stateObj: HassEntity, status: Status): TemplateResult {
    const kind = KINDS[kindOf(stateObj.entity_id)];
    const last = this.lastRunText(status);
    return html`
      ${renderHeader(this.hass!, stateObj, { icon: kind.icon, label: kind.label, end: this.statusPill(status) })}
      <h1>${this.heading}</h1>
      <div class="bottom">
        <div class="last">
          <span class="last-label">Last run</span>
          <span class="last-value">${last.value}${last.unit ? html`<span class="unit"> ${last.unit}</span>` : nothing}</span>
        </div>
        <div class="chip-slot">${this.cooldownChip(status)}</div>
        <div class="key-slot">${this.renderKey(stateObj, status, false)}</div>
      </div>
    `;
  }

  private renderSmall(stateObj: HassEntity, status: Status): TemplateResult {
    const kind = KINDS[kindOf(stateObj.entity_id)];
    const last = this.lastRunText(status);
    return html`<div class="small-row">
      <div class="small-info">
        ${renderHeader(this.hass!, stateObj, { icon: kind.icon, label: kind.label, end: html`` })}
        <span class="small-title">${this.heading}</span>
        <div class="chips">
          ${this.statusPill(status)}
          <span class="chip"
            >${icon(MDI_HISTORY, 18)}${last.unit ? `${last.value} ${last.unit}` : "Never run"}</span
          >
        </div>
      </div>
      <div class="key-slot">${this.renderKey(stateObj, status, true)}</div>
    </div>`;
  }

  static styles = [
    ...ShowtimeBaseCard.baseStyles,
    headerStyles,
    css`
      ha-card { display: flex; flex-direction: column; gap: 16px; }
      h1 { margin: 0; font-size: 30px; line-height: 1.2; font-weight: 400; overflow-wrap: anywhere; }

      .status {
        height: 30px; box-sizing: border-box; padding: 0 12px 0 10px; border-radius: 99px; flex-shrink: 0;
        background: var(--st-surface); box-shadow: inset 0 0 0 1px var(--st-line);
        display: flex; align-items: center; gap: 7px; font-size: 12px; font-weight: 700; white-space: nowrap;
      }
      .lamp { width: 8px; height: 8px; border-radius: 99px; flex-shrink: 0; }
      .chip {
        height: 30px; box-sizing: border-box; padding: 0 12px 0 8px; border-radius: 99px; max-width: 100%; overflow: hidden;
        background: var(--st-surface); box-shadow: inset 0 0 0 1px var(--st-line);
        display: flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 600; white-space: nowrap;
      }
      .chip svg { color: var(--st-text-2); }
      .chip .short { display: none; }
      /* Narrower cards: the cooldown chip keeps only the time, next to its hourglass. */
      @container (max-width: 480px) {
        .chip-slot .long { display: none; }
        .chip-slot .short { display: inline; }
      }

      .bottom { display: flex; align-items: flex-end; gap: 10px; flex-wrap: wrap; }
      .last { flex: 1; min-width: 0; display: flex; flex-direction: column; }
      .last-label { font-size: 12px; font-weight: 600; color: var(--st-text-2); }
      .last-value { font-size: 32px; line-height: 1.1; font-weight: 400; white-space: nowrap; }
      .unit { font-size: 15px; color: var(--st-text-2); }
      .chip-slot { flex: 1; display: flex; padding-bottom: 6px; min-width: 0; }
      .key-slot { flex: 0 0 min(220px, 46%); }
      /* Narrow cards: the key takes the whole row under Last run. */
      @container (max-width: 400px) {
        .chip-slot { flex: 0 1 auto; }
        .key-slot { flex-basis: 100%; }
      }

      /* The keycap. The button is the key's side; the cap sits on top and sinks when pressed. */
      .key {
        display: block; width: 100%; border: 0; padding: 0 0 7px; margin-top: 0; border-radius: 18px;
        background: linear-gradient(rgba(0, 0, 0, 0.38), rgba(0, 0, 0, 0.38)), linear-gradient(135deg, var(--g1), var(--g2));
        box-shadow: var(--st-edge), 0 12px 18px -9px var(--g-shadow);
        font: inherit; text-align: start; cursor: pointer;
        transition: padding-bottom 80ms ease, margin-top 80ms ease, box-shadow 80ms ease;
      }
      .key.ready:active { padding-bottom: 2px; margin-top: 5px; box-shadow: var(--st-edge), 0 6px 10px -8px var(--g-shadow); }
      .cap {
        position: relative; overflow: hidden; height: 56px; box-sizing: border-box; padding: 0 18px; border-radius: 18px;
        background: linear-gradient(180deg, rgba(255, 255, 255, 0.28), rgba(255, 255, 255, 0) 60%), linear-gradient(135deg, var(--g1), var(--g2));
        box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.35), var(--st-edge);
        color: #0b0b0b; display: flex; align-items: center;
      }
      .cap-in { position: relative; display: flex; align-items: center; gap: 8px; flex: 1; min-width: 0; }
      .word { font-size: 20px; line-height: 1; font-weight: 800; letter-spacing: -0.02em; white-space: nowrap; }
      .hint { font-size: 13px; font-weight: 600; color: rgba(11, 11, 11, 0.62); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .fill { position: absolute; left: 0; top: 0; bottom: 0; background: var(--g-fill); transition: width 1s linear; }

      /* Cooling down: the key stays pressed down and turns grey. Blocked: it sinks flat. */
      .key.cooldown, .key.blocked, .key.unavailable { cursor: default; box-shadow: var(--st-edge); background: #191919; }
      .key.cooldown { padding-bottom: 3px; margin-top: 4px; }
      .key.blocked, .key.unavailable { padding-bottom: 2px; margin-top: 5px; }
      .key.cooldown .cap { background: linear-gradient(180deg, #3a3a3a, #303030); color: #f1f1f1; }
      .key.blocked .cap, .key.unavailable .cap { background: linear-gradient(180deg, #2c2c2c, #262626); color: var(--st-text-2); }
      .key.cooldown .hint, .key.blocked .hint, .key.unavailable .hint { color: var(--st-text-2); }
      :host(:not([dark])) .key.cooldown, :host(:not([dark])) .key.blocked, :host(:not([dark])) .key.unavailable { background: #d9d9d9; }
      :host(:not([dark])) .key.cooldown .cap { background: linear-gradient(180deg, #f5f5f4, #e7e5e4); color: var(--st-text); }
      :host(:not([dark])) .key.blocked .cap, :host(:not([dark])) .key.unavailable .cap {
        background: linear-gradient(180deg, #ffffff, #f3f3f3); color: var(--st-text-2);
      }
      .cap svg { flex-shrink: 0; }
      @media (prefers-reduced-motion: reduce) {
        .key, .fill { transition: none; }
      }

      /* Small: name and chips on the left, a smaller key on the right. */
      .small-row { display: flex; align-items: center; gap: 14px; }
      .small-info { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 6px; }
      .small-info .tile { width: 36px; height: 36px; border-radius: 12px; }
      .small-info .name { font-size: 15px; }
      .small-title { font-size: 22px; line-height: 1.2; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .chips { display: flex; flex-wrap: wrap; gap: 6px; }
      .small-row .key-slot { flex: 0 0 120px; }
      .key.small .cap { height: 50px; padding: 0 14px; border-radius: 16px; }
      .key.small { border-radius: 16px; }
      .key.small .word { font-size: 18px; }
      .key.small.blocked .word, .key.small.unavailable .word { font-size: 15px; }
      @container (max-width: 340px) {
        .small-row .key-slot { flex-basis: 100px; }
      }
    `,
  ];
}
