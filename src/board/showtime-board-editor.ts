import { css, html, LitElement, nothing, type TemplateResult } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { repeat } from "lit/directives/repeat.js";
import type { Triad } from "../shared/colors";
import type { HomeAssistant } from "../shared/ha-types";
import { icon } from "../shared/header";
import { MDI_DRAG, MDI_STAR, MDI_STAR_OUTLINE } from "../shared/icons";
import { buildLightModel, type LightModel, type PresetConfig } from "../shared/light-model";
import type { ThemeMode } from "../shared/theme";
import type { BoardAction, BoardBlock, BoardChip, BoardConfig, BoardFader } from "./showtime-board-card";

const BLOCKS: Record<BoardBlock, { label: string; sub: string }> = {
  presets: { label: "Presets", sub: "6 per page, with arrows" },
  colors: { label: "Color keys", sub: "10 colors" },
  faders: { label: "Faders", sub: "Drag to change the order, switch off to hide" },
  actions: { label: "Quick actions", sub: "Drag to change the order, switch off to hide" },
};
const FADERS: Record<BoardFader, string> = { brightness: "Brightness", speed: "Speed", intensity: "Intensity" };
const ACTIONS: Record<BoardAction, string> = {
  blackout: "Blackout",
  flash: "Hold flash",
  default: "Default",
  next: "Next",
  random: "Random",
};
const CHIPS: Record<BoardChip, { label: string; sub: string }> = {
  preset: { label: "Preset", sub: "The preset that is playing" },
  color: { label: "Color", sub: "The color or palette" },
  brightness: { label: "Brightness", sub: "In percent" },
};
const ALL_BLOCKS = Object.keys(BLOCKS) as BoardBlock[];
const ALL_FADERS = Object.keys(FADERS) as BoardFader[];
const ALL_ACTIONS = Object.keys(ACTIONS) as BoardAction[];
const ALL_CHIPS = Object.keys(CHIPS) as BoardChip[];

type ListKey = "blocks" | "faders" | "actions" | "presets";
interface Drag {
  list: ListKey;
  order: string[];
  index: number;
  pointerId: number;
}

const presetName = (p: PresetConfig) => (typeof p === "string" ? p : p.name);
const orbBackground = (c: Triad) => `linear-gradient(135deg, ${c[0]}, ${c[1]}, ${c[2]})`;
/** Keeps the order of `order`, then adds what's missing from `all`. */
const fullOrder = <T extends string>(order: readonly T[], all: readonly T[]): T[] => [
  ...order.filter((x) => all.includes(x)),
  ...all.filter((x) => !order.includes(x)),
];

@customElement("showtime-board-editor")
export class ShowtimeBoardEditor extends LitElement {
  @property({ attribute: false }) hass?: HomeAssistant;
  @state() private _config?: BoardConfig;
  @state() private _drag?: Drag;

  setConfig(config: BoardConfig): void {
    this._config = config;
  }

  private get _model(): LightModel | undefined {
    const stateObj = this._config && this.hass?.states[this._config.entity];
    return stateObj && this.hass ? buildLightModel(this.hass, stateObj) : undefined;
  }

  /** Changes the config and tells the dashboard. Undefined values are removed. */
  private _update(patch: Partial<BoardConfig>): void {
    if (!this._config) return;
    const config = { ...this._config, ...patch } as Record<string, unknown>;
    for (const key of Object.keys(config)) if (config[key] === undefined) delete config[key];
    this._config = config as unknown as BoardConfig;
    this.dispatchEvent(new CustomEvent("config-changed", { detail: { config }, bubbles: true, composed: true }));
  }

  protected render() {
    if (!this._config || !this.hass) return nothing;
    const model = this._model;
    const small = this._config.size === "small";
    return html`
      ${this._renderLight()}
      ${this._renderSegmented<ThemeMode>(
        "Theme",
        this._config.theme ?? "auto",
        [
          ["auto", "Automatic"],
          ["light", "Light"],
          ["dark", "Dark"],
        ],
        (theme) => this._update({ theme: theme === "auto" ? undefined : theme }),
        "Automatic follows the dashboard theme.",
      )}
      ${this._renderSegmented<"large" | "small">(
        "Size",
        small ? "small" : "large",
        [
          ["large", "Large"],
          ["small", "Small"],
        ],
        (size) => this._update({ size: size === "large" ? undefined : size }),
        small ? undefined : "Small shows only what is playing and the power button. The blocks below are for the large card.",
      )}
      ${small ? this._renderSmallOptions(model) : html`${this._renderBlocks()}${this._renderPresets(model)}`}
    `;
  }

  /* Light and title */

  private _renderLight(): TemplateResult {
    const config = this._config!;
    const form = customElements.get("ha-form")
      ? html`<ha-form
          .hass=${this.hass}
          .data=${{ entity: config.entity, title: config.title ?? "" }}
          .schema=${[
            { name: "entity", required: true, selector: { entity: { domain: "light" } } },
            { name: "title", selector: { text: {} } },
          ]}
          .computeLabel=${(s: { name: string }) => (s.name === "entity" ? "Light" : "Title")}
          .computeHelper=${(s: { name: string }) =>
            s.name === "title" ? "Leave it empty to show the name of the preset that is playing." : undefined}
          @value-changed=${(ev: CustomEvent<{ value: { entity?: string; title?: string } }>) => {
            const { entity, title } = ev.detail.value;
            this._update({ entity: entity ?? "", title: title || undefined });
          }}
        ></ha-form>`
      : this._renderFallbackFields();
    return html`
      <section>
        ${form}

      </section>
    `;
  }

  /** Plain fields, for when the dashboard's own form isn't loaded (the local test page). */
  private _renderFallbackFields(): TemplateResult {
    const config = this._config!;
    const lights = Object.keys(this.hass!.states).filter((id) => id.startsWith("light."));
    return html`
      <label class="field">
        <span>Light</span>
        <select @change=${(ev: Event) => this._update({ entity: (ev.target as HTMLSelectElement).value })}>
          ${lights.map(
            (id) => html`<option value=${id} ?selected=${id === config.entity}>
              ${(this.hass!.states[id].attributes.friendly_name as string | undefined) ?? id}
            </option>`,
          )}
        </select>
      </label>
      <label class="field">
        <span>Title</span>
        <input
          .value=${config.title ?? ""}
          @change=${(ev: Event) => this._update({ title: (ev.target as HTMLInputElement).value || undefined })}
        />
        <small>Leave it empty to show the name of the preset that is playing.</small>
      </label>
    `;
  }

  private _renderSegmented<T extends string>(
    title: string,
    value: T,
    options: [T, string][],
    onPick: (value: T) => void,
    help?: string,
  ): TemplateResult {
    return html`
      <section>
        <h2>${title}</h2>
        <div class="segmented" role="group" aria-label=${title}>
          ${options.map(
            ([key, label]) =>
              html`<button aria-pressed=${key === value} @click=${() => onPick(key)}>${label}</button>`,
          )}
        </div>
        ${help ? html`<p class="help">${help}</p>` : nothing}
      </section>
    `;
  }

  /* Blocks */

  private _renderBlocks(): TemplateResult {
    const config = this._config!;
    const shown = config.blocks ?? ALL_BLOCKS;
    const order = this._order("blocks", fullOrder(shown, ALL_BLOCKS));


    return html`
      <section>
        <div class="heading"><h2>Blocks</h2><span>Drag to change the order</span></div>
        <div class="list" data-list="blocks">
          ${repeat(
            order,
            (key) => key,
            (key, index) => {
              const block = key as BoardBlock;
              const on = shown.includes(block);
              const items =
                on && block === "faders"
                  ? this._renderSubList("faders", FADERS)
                  : on && block === "actions"
                    ? this._renderSubList("actions", ACTIONS)
                    : nothing;
              return html`
                <div class="row block ${on ? "" : "off"}">
                  <div class="line">
                    ${this._renderHandle("blocks", order, index, BLOCKS[block].label, on)}
                    <span class="text"
                      ><span class="name">${BLOCKS[block].label}</span
                      ><span class="sub">${BLOCKS[block].sub}</span></span
                    >
                    ${this._renderToggle(`Show ${BLOCKS[block].label}`, on, (v) =>
                      this._commitOrder("blocks", order, (k) => (k === block ? v : shown.includes(k as BoardBlock))),
                    )}
                  </div>
                  ${items}
                </div>
              `;
            },
          )}
        </div>
      </section>
    `;
  }

  /** Faders or quick actions: each one can be moved and turned on or off. */
  private _renderSubList(list: "faders" | "actions", labels: Record<string, string>): TemplateResult {
    const { all, shown } = this._listInfo(list);
    const order = this._order(list, fullOrder(shown, all));
    return html`<div class="list sub" data-list=${list}>
      ${repeat(
        order,
        (key) => key,
        (key, index) => {
          const on = shown.includes(key);
          return html`<div class="row ${on ? "" : "off"}">
            <div class="line">
              ${this._renderHandle(list, order, index, labels[key], on)}
              <span class="text"><span class="name">${labels[key]}</span></span>
              ${this._renderToggle(`Show ${labels[key]}`, on, (v) =>
                this._commitOrder(list, order, (k) => (k === key ? v : shown.includes(k))),
              )}
            </div>
          </div>`;
        },
      )}
    </div>`;
  }

  /* Presets */

  private _renderPresets(model?: LightModel): TemplateResult {
    if (!model?.presets.length) return html``;
    const config = this._config!;
    const available = model.presets.map((p) => p.name);
    const pinned = config.presets?.filter((p) => available.includes(presetName(p)));
    const shown = pinned ? pinned.map(presetName) : available;
    const order = this._order("presets", fullOrder(shown, available));
    const defaultName = config.default_preset ?? shown[0];
    const colorsOf = (name: string) => model.presets.find((p) => p.name === name)!.colors;


    return html`
      <section>
        <div class="heading"><h2>Presets</h2><span>${shown.length} of ${available.length} shown</span></div>
        <div class="list" data-list="presets">
          ${repeat(
            order,
            (name) => name,
            (name, index) => {
              const on = shown.includes(name);
              const isDefault = name === defaultName;
              return html`
                <div class="row preset ${on ? "" : "off"}">
                  <div class="line">
                    ${this._renderHandle("presets", order, index, name, on)}
                    <span class="orb" style="background:${orbBackground(colorsOf(name))}"></span>
                    <span class="text"><span class="name">${name}</span></span>
                    ${isDefault
                      ? html`<button class="default" aria-pressed="true" aria-label="${name} is the default preset">
                          ${icon(MDI_STAR, 16)}Default
                        </button>`
                      : html`<button
                          class="star"
                          aria-pressed="false"
                          aria-label="Make ${name} the default preset"
                          @click=${() => this._update({ default_preset: name })}
                        >
                          ${icon(MDI_STAR_OUTLINE, 20)}
                        </button>`}
                    ${this._renderToggle(`Show ${name}`, on, (v) =>
                      this._commitOrder("presets", order, (n) => (n === name ? v : shown.includes(n))),
                    )}
                  </div>
                </div>
              `;
            },
          )}
        </div>
        <p class="help">Drag to change the order on the card. Tap a star to choose the preset the Default button goes back to.</p>
      </section>
    `;
  }

  /* Small size */

  private _renderSmallOptions(model?: LightModel): TemplateResult {
    const config = this._config!;
    const chips = config.show ?? ALL_CHIPS;
    const tap = config.tap_action ?? "open";
    const defaultName = config.default_preset ?? model?.presets[0]?.name ?? "The first preset";
    const taps: ["open" | "default" | "none", string, string][] = [
      ["open", "Open the full controls", "Shows the large card in a pop-up"],
      ["default", "Play the default preset", defaultName],
      ["none", "Nothing", "Only the power button works"],
    ];
    return html`
      <section>
        <h2>Show on the card</h2>
        <div class="list">
          ${ALL_CHIPS.map((chip) => {
            const on = chips.includes(chip);
            return html`<div class="row ${on ? "" : "off"}">
              <div class="line pad">
                <span class="text"
                  ><span class="name">${CHIPS[chip].label}</span><span class="sub">${CHIPS[chip].sub}</span></span
                >
                ${this._renderToggle(`Show ${CHIPS[chip].label}`, on, (v) => {
                  const next = ALL_CHIPS.filter((c) => (c === chip ? v : chips.includes(c)));
                  this._update({ show: sameList(next, ALL_CHIPS) ? undefined : next });
                })}
              </div>
            </div>`;
          })}
        </div>
      </section>
      <section>
        <h2>When you tap the card</h2>
        <div class="list" role="radiogroup" aria-label="When you tap the card">
          ${taps.map(
            ([key, label, sub]) => html`<label class="row">
              <span class="line pad">
                <span class="text"><span class="name">${label}</span><span class="sub">${sub}</span></span>
                <input
                  type="radio"
                  name="tap"
                  .checked=${tap === key}
                  @change=${() => this._update({ tap_action: key === "open" ? undefined : key })}
                />
                <span class="radio" aria-hidden="true"></span>
              </span>
            </label>`,
          )}
        </div>
        <p class="help">
          Presets, color keys, faders and quick actions are part of the large card. They come back when you switch
          Size to Large.
        </p>
      </section>
    `;
  }

  /* Shared controls */

  private _renderToggle(label: string, on: boolean, onChange: (on: boolean) => void): TemplateResult {
    return html`<label class="toggle">
      <input
        type="checkbox"
        role="switch"
        aria-label=${label}
        .checked=${on}
        @change=${(ev: Event) => onChange((ev.target as HTMLInputElement).checked)}
      />
      <span aria-hidden="true"></span>
    </label>`;
  }

  /**
   * The drag handle. Drag it with a pointer, or focus it and use the up and down arrows.
   * Hidden items can't move: only the order of what shows is saved. Turning one on puts it last.
   */
  private _renderHandle(list: ListKey, order: string[], index: number, label: string, on: boolean): TemplateResult {
    if (!on) return html`<span class="handle" aria-hidden="true">${icon(MDI_DRAG, 20)}</span>`;
    const lastShown = order.length - 1 - [...order].reverse().findIndex((k) => this._isShown(list, k));
    return html`<button
      class="handle"
      aria-label="Move ${label}. Use the up and down arrows."
      @pointerdown=${(ev: PointerEvent) => {
        (ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId);
        this._drag = { list, order: [...order], index, pointerId: ev.pointerId };
        ev.preventDefault();
      }}
      @pointermove=${(ev: PointerEvent) => this._dragMove(ev)}
      @pointerup=${() => this._dragEnd()}
      @pointercancel=${() => (this._drag = undefined)}
      @keydown=${(ev: KeyboardEvent) => {
        const step = ev.key === "ArrowUp" ? -1 : ev.key === "ArrowDown" ? 1 : 0;
        const to = index + step;
        if (!step || to < 0 || to > lastShown) return;
        ev.preventDefault();
        this._commitOrder(list, move(order, index, to));
      }}
    >
      ${icon(MDI_DRAG, 20)}
    </button>`;
  }

  /** Every item a list can show, and the ones that show now. */
  private _listInfo(list: ListKey): { all: string[]; shown: string[] } {
    const config = this._config!;
    const model = this._model;
    switch (list) {
      case "blocks":
        return { all: ALL_BLOCKS, shown: config.blocks ?? ALL_BLOCKS };
      case "faders":
        // Only the faders this light has.
        return {
          all: ALL_FADERS.filter((f) => f === "brightness" || model?.[f]),
          shown: config.faders ?? ALL_FADERS,
        };
      case "actions":
        return { all: ALL_ACTIONS, shown: config.actions ?? ALL_ACTIONS };
      case "presets": {
        const all = model?.presets.map((p) => p.name) ?? [];
        return { all, shown: config.presets ? config.presets.map(presetName) : all };
      }
    }
  }

  private _isShown(list: ListKey, key: string): boolean {
    return this._listInfo(list).shown.includes(key);
  }

  /** While dragging, the list shows the drag's order instead of the config's. */
  private _order(list: ListKey, order: string[]): string[] {
    return this._drag?.list === list ? this._drag.order : order;
  }

  private _dragMove(ev: PointerEvent): void {
    const drag = this._drag;
    if (!drag || ev.pointerId !== drag.pointerId) return;
    const rows = [...(this.renderRoot.querySelector(`[data-list="${drag.list}"]`)?.children ?? [])];
    let to = drag.index;
    rows.forEach((row, i) => {
      const box = row.getBoundingClientRect();
      if (ev.clientY > box.top && ev.clientY < box.bottom) to = i;
    });
    // Shown items stay above hidden ones.
    const lastShown = drag.order.length - 1 - [...drag.order].reverse().findIndex((k) => this._isShown(drag.list, k));
    to = Math.min(to, lastShown);
    if (to !== drag.index) this._drag = { ...drag, order: move(drag.order, drag.index, to), index: to };
  }

  private _dragEnd(): void {
    const drag = this._drag;
    this._drag = undefined;
    if (drag) this._commitOrder(drag.list, drag.order);
  }

  /** Saves a list in `order`, keeping the items `keep` says (by default, the ones shown now). */
  private _commitOrder(list: ListKey, order: string[], keep?: (key: string) => boolean): void {
    const config = this._config!;
    const { all, shown } = this._listInfo(list);
    const next = order.filter(keep ?? ((k) => shown.includes(k)));
    switch (list) {
      case "blocks":
        this._update({ blocks: sameList(next, ALL_BLOCKS) ? undefined : (next as BoardBlock[]) });
        return;
      case "faders": {
        // Faders this light doesn't have stay in the config, for a light that does.
        const withOthers = [...next, ...shown.filter((f) => !all.includes(f))] as BoardFader[];
        this._update({ faders: sameList(withOthers, ALL_FADERS) ? undefined : withOthers });
        return;
      }
      case "actions":
        this._update({ actions: sameList(next, ALL_ACTIONS) ? undefined : (next as BoardAction[]) });
        return;
      case "presets": {
        const presets = next.map((name) => config.presets?.find((p) => presetName(p) === name) ?? name);
        this._update({ presets: !config.presets && sameList(next, all) ? undefined : presets });
      }
    }
  }

  static styles = css`
    :host {
      display: flex;
      flex-direction: column;
      gap: 24px;
      --ed-text: var(--primary-text-color, #26221e);
      --ed-text-2: var(--secondary-text-color, #6a625a);
      --ed-surface: var(--secondary-background-color, #f1eeea);
      --ed-line: var(--divider-color, rgba(38, 34, 30, 0.12));
      /* On states follow the dashboard's switch color, like Home Assistant's own switches. */
      --ed-on: var(--switch-checked-track-color, var(--primary-color, #03a9f4));
      color: var(--ed-text);
    }
    section { display: flex; flex-direction: column; gap: 10px; }
    h2 { margin: 0; font-size: 14px; line-height: 18px; font-weight: 700; }
    .heading { display: flex; justify-content: space-between; align-items: baseline; }
    .heading span, .help, .sub { font-size: 12px; line-height: 16px; color: var(--ed-text-2); }
    .help { margin: 0; }
    button { font-family: inherit; color: inherit; cursor: pointer; }
    button:focus-visible, .toggle input:focus-visible + span, input[type="radio"]:focus-visible + .radio {
      outline: 2px solid var(--primary-color, #03a9f4);
      outline-offset: 2px;
    }

    .field { display: flex; flex-direction: column; gap: 6px; font-size: 14px; font-weight: 700; }
    .field select, .field input {
      height: 44px; padding: 0 12px; border-radius: 14px; border: 0; font: inherit; font-weight: 400;
      background: var(--ed-surface); color: var(--ed-text); box-shadow: inset 0 0 0 1px var(--ed-line);
    }
    .field small { font-size: 12px; font-weight: 400; color: var(--ed-text-2); }

    .segmented {
      display: flex; gap: 4px; padding: 4px; border-radius: 99px;
      background: var(--ed-surface); box-shadow: inset 0 0 0 1px var(--ed-line);
    }
    .segmented button {
      flex: 1; height: 36px; border-radius: 99px; border: 0; background: transparent;
      font-size: 14px; font-weight: 500; color: var(--ed-text-2);
    }
    .segmented button[aria-pressed="true"] {
      background: var(--card-background-color, #fbf9f6); color: var(--ed-text); font-weight: 600;
      box-shadow: 0 1px 2px rgba(0, 0, 0, 0.12), inset 0 0 0 0.5px var(--ed-line);
    }

    .list {
      border-radius: 20px; background: transparent; box-shadow: inset 0 0 0 1px var(--ed-line);
      padding: 4px 0; display: flex; flex-direction: column;
    }
    .row + .row { border-top: 1px solid var(--ed-line); }
    .row { display: flex; flex-direction: column; gap: 10px; padding: 8px 14px 8px 4px; }
    .row .line { display: flex; align-items: center; gap: 8px; min-height: 36px; }
    .row .line.pad { padding-left: 10px; }
    label.row { cursor: pointer; }
    .row.off .text, .row.off .orb { opacity: 0.5; }
    .text { flex: 1; min-width: 0; display: flex; flex-direction: column; }
    .name { font-size: 14px; line-height: 18px; font-weight: 600; }
    .list.sub { margin-left: 36px; border-radius: 14px; padding: 0; background: transparent; }
    .list.sub .row { padding: 2px 10px 2px 0; }
    .list.sub .name { font-weight: 500; }
    .orb { width: 28px; height: 28px; border-radius: 99px; flex-shrink: 0; }

    .handle {
      width: 28px; height: 36px; padding: 0; border: 0; background: transparent; color: var(--ed-text-2);
      display: flex; align-items: center; justify-content: center; touch-action: none; cursor: grab;
    }
    .handle:active { cursor: grabbing; }
    span.handle { opacity: 0.35; cursor: default; }


    .default {
      height: 32px; padding: 0 10px 0 7px; border-radius: 99px; border: 0; background: #ffd98c; color: #26221e;
      font-size: 12px; font-weight: 700; display: flex; align-items: center; gap: 4px; cursor: default;
    }
    .star {
      width: 36px; height: 36px; border-radius: 99px; border: 0; padding: 0; background: transparent;
      color: var(--ed-text-2); display: flex; align-items: center; justify-content: center;
    }

    .toggle { display: flex; cursor: pointer; position: relative; }
    .toggle input, input[type="radio"] { position: absolute; opacity: 0; width: 1px; height: 1px; margin: 0; }
    .toggle span {
      width: 40px; height: 24px; border-radius: 99px; position: relative; flex-shrink: 0;
      background: var(--ed-line); transition: background 0.15s;
    }
    .toggle span::after {
      content: ""; position: absolute; top: 3px; left: 3px; width: 18px; height: 18px; border-radius: 99px;
      background: #ffffff; transition: left 0.15s; box-shadow: 0 1px 2px rgba(0, 0, 0, 0.2);
    }
    .toggle input:checked + span { background: var(--ed-on); }
    .toggle input:checked + span::after { left: 19px; }

    .radio {
      width: 20px; height: 20px; border-radius: 99px; box-sizing: border-box; flex-shrink: 0;
      box-shadow: inset 0 0 0 2px var(--ed-text-2);
    }
    input[type="radio"]:checked + .radio { box-shadow: inset 0 0 0 6px var(--ed-on); }
  `;
}

const sameList = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x, i) => x === b[i]);

const move = <T>(list: T[], from: number, to: number): T[] => {
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
};

declare global {
  interface HTMLElementTagNameMap {
    "showtime-board-editor": ShowtimeBoardEditor;
  }
}
