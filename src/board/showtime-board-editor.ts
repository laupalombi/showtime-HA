import { html, nothing, type TemplateResult } from "lit";
import { customElement } from "lit/decorators.js";
import { repeat } from "lit/directives/repeat.js";
import type { Triad } from "../shared/colors";
import { ShowtimeEditorBase, sameList } from "../shared/editor-base";
import { icon } from "../shared/header";
import { MDI_STAR, MDI_STAR_OUTLINE } from "../shared/icons";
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
const presetName = (p: PresetConfig) => (typeof p === "string" ? p : p.name);
const orbBackground = (c: Triad) => `linear-gradient(135deg, ${c[0]}, ${c[1]}, ${c[2]})`;
/** Keeps the order of `order`, then adds what's missing from `all`. */
const fullOrder = <T extends string>(order: readonly T[], all: readonly T[]): T[] => [
  ...order.filter((x) => all.includes(x)),
  ...all.filter((x) => !order.includes(x)),
];

@customElement("showtime-board-editor")
export class ShowtimeBoardEditor extends ShowtimeEditorBase<BoardConfig> {
  static styles = [ShowtimeEditorBase.editorStyles];

  private get _model(): LightModel | undefined {
    const stateObj = this._config && this.hass?.states[this._config.entity];
    return stateObj && this.hass ? buildLightModel(this.hass, stateObj) : undefined;
  }

  protected render() {
    if (!this._config || !this.hass) return nothing;
    const model = this._model;
    const small = this._config.size === "small";
    return html`
      ${this._renderLight("Leave it empty to show the name of the preset that is playing.")}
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

  protected _isShown(list: ListKey, key: string): boolean {
    return this._listInfo(list).shown.includes(key);
  }

  /** Saves a list in `order`, keeping the items `keep` says (by default, the ones shown now). */
  protected _commitOrder(list: ListKey, order: string[], keep?: (key: string) => boolean): void {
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
}

declare global {
  interface HTMLElementTagNameMap {
    "showtime-board-editor": ShowtimeBoardEditor;
  }
}
