import { css, html, nothing, type TemplateResult } from "lit";
import { customElement, query, state } from "lit/decorators.js";
import { type BaseConfig, ShowtimeBaseCard } from "../shared/base-card";
import { COLOR_KEYS, hexToRgb, nearestColorKey, rgbToHex, type Triad } from "../shared/colors";
import "../shared/fader";
import "./showtime-board-editor";
import type { HassEntity } from "../shared/ha-types";
import { headerStyles, icon, renderHeader } from "../shared/header";
import {
  MDI_BLACKOUT,
  MDI_BRIGHTNESS,
  MDI_CHEVRON_LEFT,
  MDI_CHEVRON_RIGHT,
  MDI_FLASH,
  MDI_INTENSITY,
  MDI_RESTORE,
  MDI_SHUFFLE,
  MDI_SKIP_NEXT,
  MDI_SPEED,
} from "../shared/icons";
import {
  applyPreset,
  buildLightModel,
  flashOn,
  type LightModel,
  type PresetConfig,
  restore,
  setBrightness,
  setColor,
  setNumberPercent,
  type Snapshot,
  snapshot,
} from "../shared/light-model";
import { glowBackground } from "../shared/theme";

export type BoardBlock = "presets" | "colors" | "faders" | "actions";
export type BoardFader = "brightness" | "speed" | "intensity";
export type BoardAction = "blackout" | "flash" | "default" | "next" | "random";
export type BoardChip = "preset" | "color" | "brightness";

export interface BoardConfig extends BaseConfig {
  type: "custom:showtime-board-card";
  size?: "large" | "small";
  /** Blocks of the large card, in order. Leave one out to hide it. */
  blocks?: BoardBlock[];
  faders?: BoardFader[];
  actions?: BoardAction[];
  /** Pinned presets, in order. Without it, every preset of the light shows. */
  presets?: PresetConfig[];
  /** The preset the Default button goes back to. Defaults to the first preset. */
  default_preset?: string;
  /** Small card: which chips show. */
  show?: BoardChip[];
  /** Small card: what a tap on the card does. */
  tap_action?: "open" | "default" | "none";
}

const PER_PAGE = 6;
const ALL_BLOCKS: BoardBlock[] = ["presets", "colors", "faders", "actions"];
const ALL_FADERS: BoardFader[] = ["brightness", "speed", "intensity"];
const ALL_ACTIONS: BoardAction[] = ["blackout", "flash", "default", "next", "random"];
const ALL_CHIPS: BoardChip[] = ["preset", "color", "brightness"];

const conic = (c: Triad) => `conic-gradient(from 200deg, ${c[0]}, ${c[1]}, ${c[2]}, ${c[0]})`;

interface TileOptions {
  cls?: string;
  pressed?: boolean;
  click?: () => void;
  down?: () => void;
  up?: () => void;
  keydown?: (ev: KeyboardEvent) => void;
  keyup?: (ev: KeyboardEvent) => void;
}

@customElement("showtime-board-card")
export class ShowtimeBoardCard extends ShowtimeBaseCard<BoardConfig> {
  @state() private _page?: number;
  /** Set while Blackout is on: what to put back when it is turned off. */
  @state() private _blackout?: Snapshot;
  private _flashSaved?: Snapshot;
  @query("dialog") private _dialog?: HTMLDialogElement;

  static getConfigElement(): HTMLElement {
    return document.createElement("showtime-board-editor");
  }

  static getStubConfig(hass: { states: Record<string, unknown> }): Partial<BoardConfig> {
    const entity = Object.keys(hass.states).find((id) => id.startsWith("light.")) ?? "";
    return { entity };
  }

  getCardSize(): number {
    return this.config?.size === "small" ? 3 : 14;
  }

  /** Size in a sections dashboard (12 columns per section). Users can still resize it. */
  getGridOptions() {
    return this.config?.size === "small"
      ? { columns: 6, min_columns: 6, rows: "auto" }
      : { columns: 9, min_columns: 9, rows: "auto" };
  }

  private get model(): LightModel | undefined {
    const stateObj = this.stateObj;
    return stateObj && this.hass ? buildLightModel(this.hass, stateObj, this.config?.presets) : undefined;
  }

  protected glowColors(): Triad {
    const model = this.model;
    const active = model?.on ? model.presets.find((p) => p.name === model.activePreset) : undefined;
    if (active) return active.colors;
    if (!model?.on) return ["#3A3A3A", "#2A2A2A", "#3A3A3A"];
    const base = model.rgb ? rgbToHex(model.rgb) : "#7B2FF7";
    return [base, "#FF7A00", "#39D353"];
  }

  protected renderContent(stateObj: HassEntity): TemplateResult {
    const model = buildLightModel(this.hass!, stateObj, this.config?.presets);
    if (this.config?.size === "small") return this.renderSmall(stateObj, model);
    return this.renderLarge(stateObj, model);
  }

  /* Header, title and now-playing chips. */

  private renderTop(stateObj: HassEntity, model: LightModel, small = false): TemplateResult {
    const title =
      this.config?.title || model.activePreset || (stateObj.attributes.friendly_name as string) || "";
    return html`
      <div class="top">
        ${renderHeader(this.hass!, stateObj)}
        <div class="titles">
          <h1 class=${small ? "small" : ""}>${title}</h1>
          ${this.renderChips(model, small)}
        </div>
      </div>
    `;
  }

  private renderChips(model: LightModel, small: boolean): TemplateResult | typeof nothing {
    if (!model.on) return nothing;
    const show = small ? this.config?.show ?? ALL_CHIPS : ALL_CHIPS;
    const preset = show.includes("preset")
      ? model.presets.find((p) => p.name === model.activePreset)
      : undefined;
    const showBrightness = show.includes("brightness");
    return html`
      <div class="chips" role="group" aria-label="Now playing">
        ${preset
          ? html`<span class="chip"><span class="dot" style="background:${conic(preset.colors)}"></span>${preset.name}${showBrightness
              ? html`<span class="merged">&nbsp;· ${model.brightness}%</span>`
              : nothing}</span>`
          : nothing}
        ${model.rgb && show.includes("color")
          ? html`<span class="chip"><span class="dot" style="background:${rgbToHex(model.rgb)}"></span>${nearestColorKey(model.rgb)?.name ?? "Color"}</span>`
          : nothing}
        ${showBrightness
          ? html`<span class="chip ${preset ? "unmerged" : ""}"><span class="dot bright">${icon(MDI_BRIGHTNESS, 14)}</span>${model.brightness}%</span>`
          : nothing}
      </div>
    `;
  }

  /* Large card. */

  private renderLarge(stateObj: HassEntity, model: LightModel): TemplateResult {
    const blocks = this.config?.blocks ?? ALL_BLOCKS;
    const hasColor = ((stateObj.attributes.supported_color_modes as string[] | undefined) ?? []).some((m) =>
      ["hs", "rgb", "rgbw", "rgbww", "xy"].includes(m),
    );
    return html`
      ${this.renderTop(stateObj, model)}
      ${blocks.map((block) => {
        switch (block) {
          case "presets":
            return model.presets.length ? this.renderPresets(model) : nothing;
          case "colors":
            return hasColor ? this.renderColors(model) : nothing;
          case "faders":
            return this.renderFaders(model);
          case "actions":
            return this.renderActions(model);
          default:
            return nothing;
        }
      })}
    `;
  }

  private renderPresets(model: LightModel): TemplateResult {
    const pages = Math.ceil(model.presets.length / PER_PAGE);
    const activeIndex = model.presets.findIndex((p) => p.name === model.activePreset);
    const page = Math.min(this._page ?? Math.max(0, Math.floor(activeIndex / PER_PAGE)), pages - 1);
    const shown = model.presets.slice(page * PER_PAGE, page * PER_PAGE + PER_PAGE);
    return html`
      <div class="presets-block">
        <div class="presets">
          ${shown.map((preset) => {
            const active = model.on && preset.name === model.activePreset;
            return html`
              <button class="preset" aria-pressed=${active ? "true" : "false"} @click=${() => this.playPreset(model, preset.name)}>
                <span class="orb ${active ? "active" : ""}"
                  style="background:radial-gradient(circle at 35% 30%, rgba(255,255,255,0.55) 0, rgba(255,255,255,0) 34%), ${conic(preset.colors)};--glow:${preset.colors[0]}"></span>
                <span class="preset-text">
                  <span class="preset-name">${preset.name}</span>
                  ${active && model.effect && model.effect !== preset.name
                    ? html`<span class="preset-sub">${model.effect}</span>`
                    : nothing}
                </span>
              </button>
            `;
          })}
        </div>
        ${pages > 1
          ? html`
              <nav class="pager" aria-label="Preset pages">
                <button aria-label="Previous presets" ?disabled=${page === 0} @click=${() => (this._page = page - 1)}>
                  ${icon(MDI_CHEVRON_LEFT)}
                </button>
                <span>${page * PER_PAGE + 1}–${page * PER_PAGE + shown.length} of ${model.presets.length}</span>
                <button aria-label="Next presets" ?disabled=${page === pages - 1} @click=${() => (this._page = page + 1)}>
                  ${icon(MDI_CHEVRON_RIGHT)}
                </button>
              </nav>
            `
          : nothing}
      </div>
    `;
  }

  private renderColors(model: LightModel): TemplateResult {
    const current = model.on ? nearestColorKey(model.rgb)?.name : undefined;
    return html`
      <div class="colors" role="group" aria-label="Color">
        ${COLOR_KEYS.map(
          (key) => html`<button
            class="color ${current === key.name ? "selected" : ""}"
            aria-label=${key.name}
            aria-pressed=${current === key.name ? "true" : "false"}
            style="background:${key.hex};--glow:${key.hex}"
            @click=${() => setColor(this.hass!, model, hexToRgb(key.hex))}
          ></button>`,
        )}
      </div>
    `;
  }

  private renderFaders(model: LightModel): TemplateResult | typeof nothing {
    const dark = this.hasAttribute("dark");
    const faders = (this.config?.faders ?? ALL_FADERS).flatMap((fader) => {
      if (fader === "brightness") {
        return [
          html`<showtime-fader label="Brightness" .icon=${MDI_BRIGHTNESS} .value=${model.brightness}
            .fill=${["#FF9F1C", "#FFD98C"]}
            @value-changed=${(ev: CustomEvent) => setBrightness(this.hass!, model, ev.detail.value)}></showtime-fader>`,
        ];
      }
      const control = model[fader];
      if (!control) return [];
      const speed = fader === "speed";
      const fill: [string, string] = speed
        ? dark ? ["#0077FF", "#03A9F4"] : ["#4FB6F5", "#A9DCFB"]
        : dark ? ["#C2185B", "#FF5CD6"] : ["#E07BD0", "#F3C6EE"];
      return [
        html`<showtime-fader label=${speed ? "Speed" : "Intensity"} .icon=${speed ? MDI_SPEED : MDI_INTENSITY}
          .value=${control.percent} .fill=${fill}
          @value-changed=${(ev: CustomEvent) => setNumberPercent(this.hass!, control, ev.detail.value)}></showtime-fader>`,
      ];
    });
    if (!faders.length) return nothing;
    return html`<div class="faders" style="--count:${faders.length}">${faders}</div>`;
  }

  private renderActions(model: LightModel): TemplateResult | typeof nothing {
    // Default, Next and Random need presets to play.
    const wanted = (this.config?.actions ?? ALL_ACTIONS).filter(
      (a) => model.presets.length || a === "blackout" || a === "flash",
    );
    if (!wanted.length) return nothing;
    const isKey = (ev: KeyboardEvent) => ev.key === " " || ev.key === "Enter";
    const tile = (path: string, label: string, o: TileOptions) => html`
      <button class="action ${o.cls ?? ""}" aria-pressed=${o.pressed === undefined ? nothing : String(o.pressed)}
        @click=${o.click} @pointerdown=${o.down} @pointerup=${o.up} @pointerleave=${o.up} @pointercancel=${o.up}
        @keydown=${o.keydown} @keyup=${o.keyup}>
        ${icon(path)}<span>${label}</span>
      </button>`;
    return html`
      <div class="actions" style="--count:${wanted.length}">
        ${wanted.map((action) => {
          switch (action) {
            case "blackout":
              return tile(MDI_BLACKOUT, "Blackout", {
                cls: "blackout",
                pressed: Boolean(this._blackout),
                click: () => this.toggleBlackout(model),
              });
            case "flash":
              return tile(MDI_FLASH, "Hold flash", {
                down: () => this.startFlash(model),
                up: () => this.endFlash(model),
                keydown: (ev) => {
                  if (isKey(ev) && !ev.repeat) {
                    ev.preventDefault();
                    this.startFlash(model);
                  }
                },
                keyup: (ev) => isKey(ev) && this.endFlash(model),
              });
            case "default":
              return tile(MDI_RESTORE, "Default", { click: () => this.playDefault(model) });
            case "next":
              return tile(MDI_SKIP_NEXT, "Next", { click: () => this.playOffset(model, 1) });
            case "random":
              return tile(MDI_SHUFFLE, "Random", { click: () => this.playRandom(model) });
            default:
              return nothing;
          }
        })}
      </div>
    `;
  }

  /* Small card. */

  private renderSmall(stateObj: HassEntity, model: LightModel): TemplateResult {
    const tap = this.config?.tap_action ?? "open";
    const onTap = (ev: Event) => {
      // A tap on the power button is not a tap on the card.
      if (ev.composedPath().some((el) => (el as Element).localName === "button")) return;
      if (tap === "open") this._dialog?.showModal();
      else if (tap === "default") this.playDefault(model);
    };
    const bg = glowBackground(this.glowColors(), this.hasAttribute("dark"));
    return html`
      <div class="small-body ${tap === "none" ? "" : "tappable"}" @click=${onTap}>
        ${this.renderTop(stateObj, model, true)}
      </div>
      ${tap === "open"
        ? html`<dialog aria-label=${(stateObj.attributes.friendly_name as string) ?? "Light"} @click=${this.closeOnBackdrop}>
            <div class="dialog-card" style="background:${bg}">${this.renderLarge(stateObj, model)}</div>
          </dialog>`
        : nothing}
    `;
  }

  private closeOnBackdrop = (ev: MouseEvent) => {
    if (ev.target === this._dialog) this._dialog?.close();
  };

  /* Actions. */

  private playPreset(model: LightModel, name: string) {
    this._blackout = undefined;
    applyPreset(this.hass!, model, name);
  }

  private playDefault(model: LightModel) {
    const name = this.config?.default_preset ?? model.presets[0]?.name;
    if (name) this.playPreset(model, name);
  }

  private playOffset(model: LightModel, offset: number) {
    if (!model.presets.length) return;
    const index = model.presets.findIndex((p) => p.name === model.activePreset);
    const next = model.presets[(index + offset + model.presets.length) % model.presets.length];
    this._page = Math.floor(model.presets.indexOf(next) / PER_PAGE);
    this.playPreset(model, next.name);
  }

  private playRandom(model: LightModel) {
    const others = model.presets.filter((p) => p.name !== model.activePreset);
    const pick = others[Math.floor(Math.random() * others.length)] ?? model.presets[0];
    if (!pick) return;
    this._page = Math.floor(model.presets.indexOf(pick) / PER_PAGE);
    this.playPreset(model, pick.name);
  }

  private toggleBlackout(model: LightModel) {
    if (this._blackout) {
      const saved = this._blackout;
      this._blackout = undefined;
      restore(this.hass!, model, saved);
      return;
    }
    this._blackout = snapshot(model);
    this.hass!.callService("light", "turn_off", { transition: 0 }, { entity_id: model.entityId });
  }

  private startFlash(model: LightModel) {
    if (this._flashSaved) return;
    this._flashSaved = this._blackout ?? snapshot(model);
    flashOn(this.hass!, model);
  }

  private endFlash(model: LightModel) {
    const saved = this._flashSaved;
    if (!saved) return;
    this._flashSaved = undefined;
    // During a blackout, a flash goes back to dark.
    if (this._blackout) {
      this.hass!.callService("light", "turn_off", { transition: 0 }, { entity_id: model.entityId });
      return;
    }
    restore(this.hass!, model, saved);
  }

  static styles = [
    ...ShowtimeBaseCard.baseStyles,
    headerStyles,
    css`
      .top { display: flex; flex-direction: column; gap: 12px; }
      .titles { display: flex; flex-direction: column; gap: 4px; }
      h1 { margin: 0; font-size: 32px; line-height: 36px; font-weight: 800; letter-spacing: -1.3px; overflow-wrap: anywhere; }
      h1.small { font-size: 22px; line-height: 26px; letter-spacing: -0.8px; }

      .chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 4px; }
      .chip {
        height: 30px; box-sizing: border-box; padding: 0 10px 0 4px; border-radius: 99px;
        background: var(--st-surface); box-shadow: inset 0 0 0 1px var(--st-line);
        display: flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 600; white-space: nowrap;
      }
      .dot { width: 22px; height: 22px; border-radius: 99px; display: flex; align-items: center; justify-content: center; }
      .dot.bright { background: #ffd98c; color: #26221e; }
      .merged { display: none; }

      .presets-block { display: flex; flex-direction: column; gap: 10px; }
      .presets { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); row-gap: 12px; column-gap: 6px; padding-top: 4px; }
      .preset {
        border: 0; background: transparent; padding: 0; min-width: 0;
        display: flex; flex-direction: column; align-items: center; gap: 6px;
      }
      .orb { width: 60px; height: 60px; border-radius: 99px; box-shadow: 0 0 22px -6px var(--glow); }
      .orb.active { box-shadow: 0 0 0 2px var(--st-base), 0 0 0 4px var(--st-ring), 0 0 28px 2px var(--glow); }
      .preset-text { display: flex; flex-direction: column; align-items: center; max-width: 100%; }
      .preset-name, .preset-sub { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .preset-name { font-size: 12px; line-height: 16px; font-weight: 700; letter-spacing: -0.2px; }
      .preset-sub { font-size: 11px; line-height: 14px; color: var(--st-text-2); }

      .pager { display: flex; align-items: center; gap: 8px; }
      .pager span { flex: 1; text-align: center; font-size: 12px; font-weight: 600; }
      .pager button {
        width: 48px; height: 32px; border-radius: 99px; border: 0; padding: 0;
        background: var(--st-surface); box-shadow: inset 0 0 0 1px var(--st-line);
        display: flex; align-items: center; justify-content: center;
      }
      .pager button:disabled { background: transparent; opacity: 0.35; cursor: default; }

      .colors { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 6px; }
      .color {
        height: 34px; border-radius: 10px; border: 0; padding: 0;
        box-shadow: 0 0 14px -6px var(--glow), inset 0 0 0 1px var(--st-line);
      }
      .color.selected { box-shadow: 0 0 0 2px var(--st-base), 0 0 0 4px var(--st-ring), 0 0 22px var(--glow); }

      .faders { display: grid; grid-template-columns: repeat(var(--count), minmax(0, 1fr)); gap: 8px; }

      .actions { display: grid; grid-template-columns: repeat(var(--count), minmax(0, 1fr)); gap: 6px; }
      .action {
        height: 56px; border-radius: 18px; border: 0; padding: 0; min-width: 0;
        background: var(--st-surface); box-shadow: inset 0 0 0 1px var(--st-line);
        display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px;
        user-select: none; -webkit-user-select: none; touch-action: manipulation;
      }
      .action span { font-size: 11px; line-height: 14px; font-weight: 600; }
      .action.blackout { background: #000; color: #fff; }
      .action.blackout[aria-pressed="true"] { box-shadow: 0 0 0 2px var(--st-base), 0 0 0 4px var(--st-ring); }
      .action:active { transform: scale(0.97); }

      .small-body.tappable { cursor: pointer; }
      dialog {
        border: 0; padding: 0; background: transparent; color: inherit;
        width: min(440px, calc(100vw - 24px)); max-width: none; max-height: calc(100vh - 24px);
      }
      dialog::backdrop { background: rgba(0, 0, 0, 0.6); }
      .dialog-card {
        box-sizing: border-box; padding: 16px; border-radius: 28px; box-shadow: var(--st-edge);
        display: flex; flex-direction: column; gap: 16px; font-family: var(--st-font); color: var(--st-text);
      }

      /* Phone sizes, from the Phone page of the design. */
      @container (max-width: 420px) {
        h1 { font-size: 28px; line-height: 32px; letter-spacing: -1.1px; }
        h1.small { font-size: 20px; line-height: 24px; letter-spacing: -0.6px; }
        .orb { width: 52px; height: 52px; }
        .color { height: 30px; border-radius: 8px; }
        showtime-fader { --st-fader-height: 120px; --st-fader-radius: 20px; }
        .action { height: 50px; border-radius: 16px; }
        .action span { font-size: 10px; line-height: 12px; }
        .merged { display: inline; }
        .unmerged { display: none; }
      }
    `,
  ];
}
