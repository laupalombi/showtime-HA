import { css, html, nothing, type PropertyValues, type TemplateResult } from "lit";
import { defineOnce } from "../shared/define";
import { state } from "lit/decorators.js";
import { ShowtimeBaseCard } from "../shared/base-card";
import { colorsForName, nearestColorKey, rgbToHex, type Triad } from "../shared/colors";
import type { HassEntity } from "../shared/ha-types";
import { headerStyles, icon, renderHeader } from "../shared/header";
import { MDI_BRIGHTNESS, MDI_CHEVRON_LEFT, MDI_CHEVRON_RIGHT, MDI_RESTORE } from "../shared/icons";
import { applyPreset, buildLightModel, type LightModel } from "../shared/light-model";
import { actionTile, BlackoutFlash, conic, performStyles } from "../shared/perform";
import { type Cue, cueMeta, cueName, type SetlistConfig, two } from "./cues";
import "./showtime-setlist-editor";

const MDI_PLAY = "M8,5.14V19.14L19,12.14L8,5.14Z";
const MDI_STOP = "M18,18H6V6H18V18Z";
const PER_PAGE = 6;
const GREY: Triad = ["#3a3a3a", "#2a2a2a", "#3a3a3a"];

/** What Go does next: play a cue, or end the show. */
type Step = { kind: "cue"; index: number } | { kind: "preset"; preset: string } | { kind: "off" } | { kind: "none" };

@defineOnce("showtime-setlist-card")
export class ShowtimeSetlistCard extends ShowtimeBaseCard<SetlistConfig> {
  /** The live cue when there is no helper: kept by this screen only. Negative means stopped. */
  @state() private _localLive = 0;
  /** Stop on this screen only: for a helper that can't go below 0. */
  @state() private _localStopped = false;
  @state() private _page?: number;
  /** When the live cue moves on by itself, for the countdown. */
  @state() private _deadline?: number;
  @state() private _now = Date.now();
  private _live = new BlackoutFlash(this);
  private _timer?: number;
  private _tick?: number;
  private _timerFor?: string;

  static getConfigElement(): HTMLElement {
    return document.createElement("showtime-setlist-editor");
  }

  static getStubConfig(hass: { states: Record<string, unknown> }): Partial<SetlistConfig> {
    const entity = Object.keys(hass.states).find((id) => id.startsWith("light.")) ?? "";
    return { entity, cues: [] };
  }

  getCardSize(): number {
    return 10;
  }

  /** Size in a sections dashboard (12 columns per section). Users can still resize it. */
  getGridOptions() {
    // Fills the section; users can make it narrower, down to what still fits.
    return { columns: 12, min_columns: 9, rows: "auto" };
  }

  private get cues(): Cue[] {
    return this.config?.cues ?? [];
  }

  /**
   * The stored live cue: 1-based, 0 when the show hasn't started (or has ended), and negative
   * when it's stopped on that cue, so Stop is shared by every screen too.
   */
  private get stored(): number {
    const helper = this.config?.live_cue_helper;
    const raw = helper ? Number(this.hass?.states[helper]?.state) : this._localLive;
    return Number.isFinite(raw) ? Math.round(raw) : 0;
  }

  private get live(): number {
    const live = Math.abs(this.stored);
    return live >= 1 && live <= this.cues.length ? live : 0;
  }

  /** Stopped: the live cue stays until Go, even if it has "Next after". */
  private get stopped(): boolean {
    return this.live > 0 && (this.stored < 0 || this._localStopped);
  }

  private setLive(index: number, stopped = false): void {
    this._localStopped = false;
    const helper = this.config?.live_cue_helper;
    const helperState = helper ? this.hass?.states[helper] : undefined;
    if (!helper || !helperState) {
      this._localLive = stopped ? -index : index;
      return;
    }
    // A helper whose minimum is 0 can't hold a stop: then Stop only works on this screen.
    const canStop = Number(helperState.attributes.min) <= -index;
    if (stopped && !canStop) this._localStopped = true;
    const value = stopped && canStop ? -index : index;
    this.hass!.callService("input_number", "set_value", { value }, { entity_id: helper });
  }

  private toggleStop(): void {
    if (this.live) this.setLive(this.live, !this.stopped);
  }

  private get nextStep(): Step {
    const count = this.cues.length;
    if (!count) return { kind: "none" };
    const live = this.live;
    if (live < count) return { kind: "cue", index: live + 1 };
    const after = this.config?.after_last ?? "loop";
    if (after === "loop") return { kind: "cue", index: 1 };
    if (after === "off") return { kind: "off" };
    if (typeof after === "object" && after.preset) return { kind: "preset", preset: after.preset };
    return { kind: "none" };
  }

  private colorsOf(model: LightModel | undefined, preset: string): Triad {
    return model?.presets.find((p) => p.name === preset)?.colors ?? colorsForName(preset);
  }

  private get model(): LightModel | undefined {
    const stateObj = this.stateObj;
    return stateObj && this.hass ? buildLightModel(this.hass, stateObj) : undefined;
  }

  protected glowColors(): Triad {
    const cue = this.cues[this.live - 1];
    const model = this.model;
    return cue && model?.on ? this.colorsOf(model, cue.preset) : GREY;
  }

  /* Playing */

  private playCue(model: LightModel, index: number): void {
    const cue = this.cues[index - 1];
    if (!cue) return;
    this._live.clear();
    this.setLive(index);
    this._page = undefined; // Follow the live cue.
    applyPreset(this.hass!, model, cue.preset, cue.fade ?? 1);
  }

  private go(model: LightModel): void {
    const step = this.nextStep;
    switch (step.kind) {
      case "cue":
        this.playCue(model, step.index);
        return;
      case "preset":
        this._live.clear();
        this.setLive(0);
        applyPreset(this.hass!, model, step.preset);
        return;
      case "off":
        this._live.clear();
        this.setLive(0);
        this.hass!.callService("light", "turn_off", undefined, { entity_id: model.entityId });
        return;
    }
  }

  /** Cues with "Next after" move on by themselves while the card is open, unless stopped. */
  protected updated(changed: PropertyValues): void {
    super.updated(changed);
    const live = this.live;
    const stopped = this.stopped;
    const key = `${live}:${stopped}`;
    if (key === this._timerFor) return;
    this.clearTimer();
    this._timerFor = key;
    const seconds = this.cues[live - 1]?.next_after;
    if (!seconds || stopped) return;
    this._deadline = Date.now() + seconds * 1000;
    this._now = Date.now();
    this._tick = window.setInterval(() => (this._now = Date.now()), 1000);
    this._timer = window.setTimeout(() => {
      // Every open screen runs this timer. They all set the same cue, so the show moves on once.
      const model = this.model;
      if (model && this.live === live && !this.stopped) this.go(model);
    }, seconds * 1000);
  }

  private clearTimer(): void {
    window.clearTimeout(this._timer);
    window.clearInterval(this._tick);
    this._deadline = undefined;
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    this.clearTimer();
    this._timerFor = undefined;
  }

  /* Rendering */

  protected renderContent(stateObj: HassEntity): TemplateResult {
    const model = buildLightModel(this.hass!, stateObj);
    const cues = this.cues;
    return html`
      <div class="top">
        ${renderHeader(this.hass!, stateObj)}
        <div class="titles">
          <h1>${this.config?.title || "Setlist"}</h1>
          ${cues.length ? this.renderChips(model) : nothing}
        </div>
      </div>
      ${cues.length ? html`${this.renderGo(model)}${this.renderCues(model)}` : this.renderEmpty()}
      ${this.renderActions(model)}
    `;
  }

  private renderChips(model: LightModel): TemplateResult | typeof nothing {
    if (!model.on) return nothing;
    const cue = this.cues[this.live - 1];
    return html`
      <div class="chips" role="group" aria-label="Now playing">
        ${cue
          ? html`<span class="chip"
              ><span class="dot" style="background:${conic(this.colorsOf(model, cue.preset))}"></span>Cue
              ${two(this.live)} · ${cueName(cue)}<span class="merged">&nbsp;· ${model.brightness}%</span></span
            >`
          : nothing}
        ${model.rgb
          ? html`<span class="chip color-chip"
              ><span class="dot" style="background:${rgbToHex(model.rgb)}"></span>${nearestColorKey(model.rgb)?.name ??
              "Color"}</span
            >`
          : nothing}
        <span class="chip ${cue ? "unmerged" : ""}"
          ><span class="dot bright">${icon(MDI_BRIGHTNESS, 14)}</span>${model.brightness}%</span
        >
      </div>
    `;
  }

  private renderGo(model: LightModel): TemplateResult {
    const step = this.nextStep;
    const left = this._deadline ? Math.max(1, Math.ceil((this._deadline - this._now) / 1000)) : undefined;
    const label = this.stopped
      ? "Stopped · Go plays"
      : this.live === 0 && step.kind === "cue"
        ? "First cue"
        : left
          ? `Next cue in ${left} s`
          : "Next cue";
    const next =
      step.kind === "cue"
        ? `${two(step.index)} · ${cueName(this.cues[step.index - 1])}`
        : step.kind === "preset"
          ? `End · ${step.preset}`
          : step.kind === "off"
            ? "End · Light off"
            : "End of the setlist";
    const done = step.kind === "none";
    const canStop = this.stopped || Boolean(this.cues[this.live - 1]?.next_after);
    return html`
      <div class="go-row">
        <button class="go" ?disabled=${done} @click=${() => this.go(model)}>
          <span class="go-word">Go</span>
          <span class="go-text"
            ><span class="go-label">${done ? "Tap a cue to start again" : label}</span
            ><span class="go-next">${next}</span></span
          >
          <span class="go-play" aria-hidden="true">${icon(MDI_PLAY, 24)}</span>
        </button>
        <button
          class="stop"
          aria-pressed=${this.stopped ? "true" : "false"}
          ?disabled=${!canStop}
          title=${canStop ? "" : "The live cue waits for Go: there's nothing to stop"}
          @click=${() => this.toggleStop()}
        >
          ${icon(MDI_STOP, 22)}<span>${this.stopped ? "Stopped" : "Stop"}</span>
        </button>
      </div>
    `;
  }

  private renderCues(model: LightModel): TemplateResult {
    const cues = this.cues;
    const live = this.live;
    const step = this.nextStep;
    const nextIndex = step.kind === "cue" ? step.index : 0;
    const pages = Math.ceil(cues.length / PER_PAGE);
    const page = Math.min(this._page ?? Math.floor(Math.max(live - 1, 0) / PER_PAGE), pages - 1);
    const first = page * PER_PAGE;
    const shown = cues.slice(first, first + PER_PAGE);
    return html`
      <div class="cues">
        ${shown.map((cue, i) => {
          const index = first + i + 1;
          const isLive = index === live;
          const isNext = !isLive && index === nextIndex;
          const colors = this.colorsOf(model, cue.preset);
          return html`
            <button
              class="cue ${isLive ? "live" : isNext ? "next" : ""}"
              aria-current=${isLive ? "true" : "false"}
              style="--glow:${colors[1]}"
              @click=${() => this.playCue(model, index)}
            >
              <span class="num">${two(index)}</span>
              <span class="cue-orb" style="background:${conic(colors)}"></span>
              <span class="cue-text"
                ><span class="cue-name">${cueName(cue)}</span><span class="cue-meta">${cueMeta(cue)}</span></span
              >
              ${isLive ? html`<span class="pill live-pill">Live</span>` : isNext ? html`<span class="pill">Next</span>` : nothing}
            </button>
          `;
        })}
      </div>
      ${pages > 1
        ? html`<nav class="pager" aria-label="Pages">
            <button aria-label="Previous page" ?disabled=${page === 0} @click=${() => (this._page = page - 1)}>
              ${icon(MDI_CHEVRON_LEFT)}
            </button>
            <span>${first + 1}–${first + shown.length} of ${cues.length}</span>
            <button aria-label="Next page" ?disabled=${page >= pages - 1} @click=${() => (this._page = page + 1)}>
              ${icon(MDI_CHEVRON_RIGHT)}
            </button>
          </nav>`
        : nothing}
    `;
  }

  private renderEmpty(): TemplateResult {
    return html`
      <div class="empty">
        <span class="empty-icon">${icon(MDI_PLAY, 24)}</span>
        <h2>No cues yet</h2>
        <p>Set the light the way you want it, then add it as a cue. Your first cue makes Go appear here.</p>
      </div>
    `;
  }

  /** Blackout, Hold flash, and Default, which starts the setlist again from cue 01. */
  private renderActions(model: LightModel): TemplateResult {
    const tiles = [this._live.blackoutTile(model), this._live.flashTile(model)];
    if (this.cues.length) tiles.push(actionTile(MDI_RESTORE, "Default", { click: () => this.playCue(model, 1) }));
    return html`<div class="actions" style="--count:${tiles.length}">${tiles}</div>`;
  }

  static styles = [
    ...ShowtimeBaseCard.baseStyles,
    headerStyles,
    performStyles,
    css`
      .go-row { display: flex; gap: 6px; }
      .go-row .go { flex: 1; min-width: 0; }
      .stop {
        width: 64px; height: 64px; border-radius: 22px; border: 0; padding: 0; flex-shrink: 0;
        background: var(--st-surface); box-shadow: inset 0 0 0 1px var(--st-line);
        display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px;
      }
      .stop span { font-size: 11px; line-height: 14px; font-weight: 600; }
      .stop[aria-pressed="true"] { background: #ff3b30; color: #fff; box-shadow: none; }
      .stop:disabled { opacity: 0.35; cursor: default; }
      .go {
        height: 64px; border-radius: 22px; border: 0; background: var(--st-accent); color: var(--st-on-accent);
        display: flex; align-items: center; gap: 12px; padding: 0 10px 0 20px; text-align: start;
        box-shadow: 0 0 30px -6px rgba(208, 255, 0, 0.55);
      }
      :host(:not([dark])) .go {
        box-shadow: inset 0 0 0 1px rgba(38, 34, 30, 0.12), 0 12px 30px -14px rgba(38, 34, 30, 0.4);
      }
      .go:disabled { opacity: 0.45; cursor: default; box-shadow: none; }
      .go:active:not(:disabled) { transform: scale(0.98); }
      .go-word { font-size: 26px; font-weight: 800; letter-spacing: -1px; }
      .go-text { flex: 1; min-width: 0; display: flex; flex-direction: column; }
      .go-label { font-size: 11px; line-height: 14px; color: #3a4a00; }
      .go-next { font-size: 14px; line-height: 18px; font-weight: 800; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .go-play {
        width: 44px; height: 44px; border-radius: 16px; background: var(--st-on-accent); color: var(--st-accent);
        display: flex; align-items: center; justify-content: center; flex-shrink: 0;
      }

      .cues { display: flex; flex-direction: column; gap: 4px; }
      .cue {
        height: 46px; border-radius: 16px; border: 0; padding: 0 10px 0 12px; background: transparent;
        display: flex; align-items: center; gap: 10px; text-align: start; flex-shrink: 0; min-width: 0;
      }
      .cue.next { background: var(--st-surface); box-shadow: inset 0 0 0 1px var(--st-line); }
      .cue.live { background: rgba(255, 255, 255, 0.92); color: #141414; box-shadow: 0 0 24px -6px var(--glow); }
      :host(:not([dark])) .cue.live { background: #26221e; color: #fbf9f6; }
      .num { width: 18px; font-family: var(--st-mono); font-size: 11px; color: var(--st-text-2); }
      .cue-orb {
        width: 26px; height: 26px; border-radius: 99px; flex-shrink: 0;
        box-shadow: inset 6px 6px 10px -6px rgba(255, 255, 255, 0.6);
      }
      .cue-text { flex: 1; min-width: 0; display: flex; flex-direction: column; }
      .cue-name { font-size: 13px; line-height: 17px; font-weight: 700; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .cue-meta { font-size: 11px; line-height: 14px; color: var(--st-text-2); }
      .cue.live .num, .cue.live .cue-meta { color: inherit; opacity: 0.7; }
      .pill {
        height: 20px; padding: 0 8px; border-radius: 99px; box-shadow: inset 0 0 0 1px var(--st-line);
        font-size: 11px; font-weight: 600; display: flex; align-items: center; flex-shrink: 0;
      }
      .live-pill { background: var(--st-accent); color: var(--st-on-accent); box-shadow: none; font-weight: 700; }

      .empty {
        display: flex; flex-direction: column; align-items: center; gap: 10px;
        padding: 24px 16px; border-radius: 20px; border: 1.5px dashed var(--st-line);
        text-align: center;
      }
      .empty-icon {
        width: 44px; height: 44px; border-radius: 14px;
        background: var(--st-surface); box-shadow: inset 0 0 0 1px var(--st-line);
        color: var(--st-text-2); display: flex; align-items: center; justify-content: center;
      }
      .empty h2 { margin: 0; font-size: 16px; line-height: 20px; font-weight: 800; letter-spacing: -0.4px; }
      .empty p { margin: 0; max-width: 300px; font-size: 13px; line-height: 18px; color: var(--st-text-2); }

      /* Phone sizes: the color chip goes, as in the design's phone layout. */
      @container (max-width: 420px) {
        .go { height: 58px; }
        .stop { width: 58px; height: 58px; }
        .go-play { width: 40px; height: 40px; }
        .color-chip { display: none; }
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    "showtime-setlist-card": ShowtimeSetlistCard;
  }
}
