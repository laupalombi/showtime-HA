import { css, html, nothing, type TemplateResult } from "lit";
import { defineOnce } from "../shared/define";
import { state } from "lit/decorators.js";
import { repeat } from "lit/directives/repeat.js";
import { colorsForName, type Triad } from "../shared/colors";
import { ShowtimeEditorBase } from "../shared/editor-base";
import { icon } from "../shared/header";
import { buildLightModel, type LightModel } from "../shared/light-model";
import type { ThemeMode } from "../shared/theme";
import { type AfterLast, type Cue, cueMeta, cueName, type SetlistConfig, two } from "./cues";

const MDI_PLUS = "M19,13H13V19H11V13H5V11H11V5H13V11H19V13Z";
const MDI_PENCIL = "M20.71,7.04C21.1,6.65 21.1,6 20.71,5.63L18.37,3.29C18,2.9 17.35,2.9 16.96,3.29L15.12,5.12L18.87,8.87M3,17.25V21H6.75L17.81,9.93L14.06,6.18L3,17.25Z";
const MDI_DELETE = "M19,4H15.5L14.5,3H9.5L8.5,4H5V6H19M6,19A2,2 0 0,0 8,21H16A2,2 0 0,0 18,19V7H6V19Z";
const MDI_PLAY = "M8,5.14V19.14L19,12.14L8,5.14Z";

const FADES: [number, string][] = [
  [0, "Instant"],
  [0.5, "0.5 s"],
  [1, "1 s"],
  [3, "3 s"],
];
const HELPER_HELP =
  "A number helper keeps the live cue the same on every screen. Without one, each screen keeps its own live cue.";

const orbBackground = (c: Triad) => `linear-gradient(135deg, ${c[0]}, ${c[1]}, ${c[2]})`;

@defineOnce("showtime-setlist-editor")
export class ShowtimeSetlistEditor extends ShowtimeEditorBase<SetlistConfig> {
  /** The cue whose settings are open. */
  @state() private _open?: number;
  @state() private _creating = false;
  @state() private _createError?: string;

  private get _model(): LightModel | undefined {
    const stateObj = this._config && this.hass?.states[this._config.entity];
    return stateObj && this.hass ? buildLightModel(this.hass, stateObj) : undefined;
  }

  private get _cues(): Cue[] {
    return this._config?.cues ?? [];
  }

  private _setCues(cues: Cue[]): void {
    this._update({ cues });
  }

  protected _isShown(): boolean {
    return true;
  }

  protected _commitOrder(_list: string, order: string[]): void {
    const cues = this._cues;
    this._open = undefined;
    this._setCues(order.map((k) => cues[Number(k)]));
  }

  protected render() {
    if (!this._config || !this.hass) return nothing;
    const model = this._model;
    return html`
      ${this._renderLight("Shown at the top of the card.")}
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
      ${this._renderHelper()} ${this._renderCueList(model)} ${this._renderAfterLast(model)}
    `;
  }

  /* Live cue helper */

  private _renderHelper(): TemplateResult {
    const helper = this._config!.live_cue_helper;
    const max = helper ? Number(this.hass!.states[helper]?.attributes.max) : NaN;
    const tooSmall = Number.isFinite(max) && max < this._cues.length;
    const min = helper ? Number(this.hass!.states[helper]?.attributes.min) : NaN;
    const noStop = Number.isFinite(min) && min > -this._cues.length;
    const field = customElements.get("ha-form")
      ? html`<ha-form
          .hass=${this.hass}
          .data=${{ live_cue_helper: helper ?? "" }}
          .schema=${[{ name: "live_cue_helper", selector: { entity: { domain: "input_number" } } }]}
          .computeLabel=${() => "Live cue helper"}
          .computeHelper=${() => HELPER_HELP}
          @value-changed=${(ev: CustomEvent<{ value: { live_cue_helper?: string } }>) =>
            this._update({ live_cue_helper: ev.detail.value.live_cue_helper || undefined })}
        ></ha-form>`
      : html`<label class="field">
          <span>Live cue helper</span>
          <select
            @change=${(ev: Event) => this._update({ live_cue_helper: (ev.target as HTMLSelectElement).value || undefined })}
          >
            <option value="" ?selected=${!helper}>None: each screen keeps its own</option>
            ${Object.keys(this.hass!.states)
              .filter((id) => id.startsWith("input_number."))
              .map((id) => html`<option value=${id} ?selected=${id === helper}>${id}</option>`)}
          </select>
          <small>${HELPER_HELP}</small>
        </label>`;
    const canCreate = !helper && this.hass!.user?.is_admin;
    return html`
      <section>
        ${field}
        ${canCreate
          ? html`<button class="add" ?disabled=${this._creating} @click=${this._createHelper}>
              ${icon(MDI_PLUS, 20)}${this._creating ? "Creating…" : "Create a helper"}
            </button>`
          : nothing}
        ${this._createError ? html`<p class="warning">${this._createError}</p>` : nothing}
        ${tooSmall
          ? html`<p class="warning">
              This helper only goes up to ${max}, but the setlist has ${this._cues.length} cues. Raise its maximum
              in the helper's settings.
            </p>`
          : nothing}
        ${noStop
          ? html`<p class="warning">
              Stop only works on the screen where you press it, because this helper doesn't go below 0. To share
              it with every screen, set the helper's minimum to -${Math.max(this._cues.length, 100)}.
            </p>`
          : nothing}
      </section>
    `;
  }

  /**
   * Creates the number helper with the settings a setlist needs (-100 to 100, step 1, input field so
   * nobody drags it by accident) and picks it. Only admins can create helpers.
   */
  private _createHelper = async (): Promise<void> => {
    this._creating = true;
    this._createError = undefined;
    try {
      const created = await this.hass!.callWS<{ id: string }>({
        type: "input_number/create",
        name: `${this._config!.title || "Setlist"} live cue`,
        icon: "mdi:playlist-play",
        // Below 0 means "stopped on that cue", so Stop works on every screen.
        min: -100,
        max: 100,
        step: 1,
        initial: 0,
        mode: "box",
      });
      // Home Assistant names the new entity after the helper's id, as its own helper dialog does.
      this._update({ live_cue_helper: `input_number.${created.id}` });
    } catch (err) {
      this._createError = `Couldn't create the helper: ${(err as { message?: string }).message ?? String(err)}`;
    } finally {
      this._creating = false;
    }
  };

  /* Cues */

  private _renderCueList(model?: LightModel): TemplateResult {
    const cues = this._cues;
    const presets = model?.presets.map((p) => p.name) ?? [];
    const add = () => {
      const preset = model?.activePreset ?? presets[0];
      if (!preset) return;
      this._setCues([...cues, { preset }]);
      this._open = cues.length;
    };
    const noPresets = html`<p class="warning">This light has no presets or effects to use as cues.</p>`;

    if (!cues.length) {
      return html`
        <section>
          <div class="heading"><h2>Cue order</h2><span>No cues yet</span></div>
          <div class="empty">
            <span class="empty-icon">${icon(MDI_PLAY, 22)}</span>
            <span class="name">This setlist is empty</span>
            <span class="sub">Add presets in the order you want to play them. Each one becomes a cue on the card.</span>
            <button class="add" ?disabled=${!presets.length} @click=${add}>${icon(MDI_PLUS, 20)}Add the first cue</button>
          </div>
          ${presets.length ? nothing : noPresets}
        </section>
      `;
    }

    const order = this._order(
      "cues",
      cues.map((_, i) => String(i)),
    );
    return html`
      <section>
        <div class="heading"><h2>Cue order</h2><span>${cues.length} ${cues.length === 1 ? "cue" : "cues"}</span></div>
        <div class="list" data-list="cues">
          ${repeat(
            order,
            (key) => key,
            (key, index) => {
              const cue = cues[Number(key)];
              const open = this._open === Number(key) && !this._drag;
              const colors = model?.presets.find((p) => p.name === cue.preset)?.colors ?? colorsForName(cue.preset);
              return html`
                <div class="row">
                  <div class="line">
                    ${this._renderHandle("cues", order, index, cueName(cue), true)}
                    <span class="num">${two(index + 1)}</span>
                    <span class="orb" style="background:${orbBackground(colors)}"></span>
                    <span class="text"><span class="name">${cueName(cue)}</span><span class="sub">${cueMeta(cue)}</span></span>
                    <button
                      class="icon-button"
                      aria-label="Change ${cueName(cue)}"
                      aria-expanded=${open}
                      @click=${() => (this._open = open ? undefined : Number(key))}
                    >
                      ${icon(MDI_PENCIL, 18)}
                    </button>
                    <button
                      class="icon-button"
                      aria-label="Remove ${cueName(cue)}"
                      @click=${() => {
                        this._open = undefined;
                        this._setCues(cues.filter((_, i) => i !== Number(key)));
                      }}
                    >
                      ${icon(MDI_DELETE, 18)}
                    </button>
                  </div>
                  ${open ? this._renderCueSettings(Number(key), cue, presets) : nothing}
                </div>
              `;
            },
          )}
        </div>
        <button class="add" ?disabled=${!presets.length} @click=${add}>${icon(MDI_PLUS, 20)}Add a cue</button>
        ${presets.length ? nothing : noPresets}
        <p class="help">Drag to change the order. Tap the pencil to change a cue's preset, fade and timing.</p>
      </section>
    `;
  }

  private _renderCueSettings(index: number, cue: Cue, presets: string[]): TemplateResult {
    const change = (patch: Partial<Cue>) => {
      const next = { ...cue, ...patch };
      for (const k of Object.keys(next) as (keyof Cue)[]) if (next[k] === undefined) delete next[k];
      this._setCues(this._cues.map((c, i) => (i === index ? next : c)));
    };
    const fade = cue.fade ?? 1;
    const auto = cue.next_after !== undefined;
    // A preset that's gone from the light stays listed, so the cue doesn't change by itself.
    const options = presets.includes(cue.preset) ? presets : [cue.preset, ...presets];
    return html`
      <div class="settings">
        <label class="field">
          <span>Preset</span>
          <select @change=${(ev: Event) => change({ preset: (ev.target as HTMLSelectElement).value })}>
            ${options.map((p) => html`<option value=${p} ?selected=${p === cue.preset}>${p}</option>`)}
          </select>
        </label>
        <label class="field">
          <span>Name on the card</span>
          <input
            .value=${cue.name ?? ""}
            placeholder=${cue.preset}
            @change=${(ev: Event) => change({ name: (ev.target as HTMLInputElement).value || undefined })}
          />
        </label>
        <div class="field">
          <span>Fade</span>
          <div class="segmented small" role="group" aria-label="Fade">
            ${FADES.map(
              ([value, label]) =>
                html`<button aria-pressed=${fade === value} @click=${() => change({ fade: value === 1 ? undefined : value })}>
                  ${label}
                </button>`,
            )}
          </div>
        </div>
        <div class="field">
          <span>Then</span>
          <div class="segmented small" role="group" aria-label="Then">
            <button aria-pressed=${!auto} @click=${() => change({ next_after: undefined })}>Wait for Go</button>
            <button aria-pressed=${auto} @click=${() => change({ next_after: cue.next_after ?? 10 })}>Next after a time</button>
          </div>
          ${auto
            ? html`<label class="seconds">
                <input
                  type="number"
                  min="1"
                  step="1"
                  .value=${String(cue.next_after)}
                  @change=${(ev: Event) => {
                    const value = Math.max(1, Math.round(Number((ev.target as HTMLInputElement).value) || 1));
                    change({ next_after: value });
                  }}
                />
                seconds, while this card is open
              </label>`
            : nothing}
        </div>
      </div>
    `;
  }

  /* After the last cue */

  private _renderAfterLast(model?: LightModel): TemplateResult {
    const after = this._config!.after_last ?? "loop";
    const kind = typeof after === "object" ? "preset" : after;
    const presets = model?.presets.map((p) => p.name) ?? [];
    const chosen = typeof after === "object" ? after.preset : presets[0];
    const set = (value: AfterLast) => this._update({ after_last: value === "loop" ? undefined : value });
    const options: [string, string, string][] = [
      ["loop", "Loop back to cue 01", "Go keeps going around the setlist"],
      ["stay", "Stay on the last cue", "Go is turned off until you start again"],
      ["preset", "Play a preset", "Ends the show on the preset you choose"],
      ["off", "Turn the light off", "Ends the show in the dark"],
    ];
    return html`
      <section>
        <h2>After the last cue</h2>
        <div class="list" role="radiogroup" aria-label="After the last cue">
          ${options.map(
            ([key, label, sub]) => html`<div class="row">
              <label class="line pad radio-line">
                <span class="text"><span class="name">${label}</span><span class="sub">${sub}</span></span>
                <input
                  type="radio"
                  name="after"
                  .checked=${kind === key}
                  @change=${() => set(key === "preset" ? { preset: chosen ?? "" } : (key as AfterLast))}
                />
                <span class="radio" aria-hidden="true"></span>
              </label>
              ${key === "preset" && kind === "preset"
                ? html`<label class="field indent">
                    <span>Choose one</span>
                    <select @change=${(ev: Event) => set({ preset: (ev.target as HTMLSelectElement).value })}>
                      ${presets.map((p) => html`<option value=${p} ?selected=${p === chosen}>${p}</option>`)}
                    </select>
                  </label>`
                : nothing}
            </div>`,
          )}
        </div>
      </section>
    `;
  }

  static styles = [
    ShowtimeEditorBase.editorStyles,
    css`
      .num { width: 22px; font-family: ui-monospace, monospace; font-size: 12px; color: var(--ed-text-2); }
      .sub { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .icon-button {
        width: 36px; height: 36px; border-radius: 99px; border: 0; padding: 0; background: transparent;
        color: var(--ed-text-2); display: flex; align-items: center; justify-content: center; flex-shrink: 0;
      }
      .icon-button[aria-expanded="true"] { background: var(--ed-surface); color: var(--ed-text); }
      .add {
        height: 44px; border-radius: 99px; border: 0; padding: 0 18px 0 12px; align-self: flex-start;
        background: transparent; box-shadow: inset 0 0 0 1px var(--ed-line);
        display: flex; align-items: center; gap: 6px; font-size: 14px; font-weight: 600;
      }
      .add:disabled { opacity: 0.4; cursor: default; }
      .empty {
        display: flex; flex-direction: column; align-items: center; gap: 6px; text-align: center;
        padding: 20px 16px; border-radius: 20px; border: 1.5px dashed var(--ed-line);
      }
      .empty .sub { white-space: normal; max-width: 320px; }
      .empty .add { align-self: center; margin-top: 6px; }
      .empty-icon {
        width: 40px; height: 40px; border-radius: 14px; color: var(--ed-text-2);
        box-shadow: inset 0 0 0 1px var(--ed-line); display: flex; align-items: center; justify-content: center;
      }
      .settings { display: flex; flex-direction: column; gap: 12px; padding: 4px 0 8px 36px; }
      .field > span { font-size: 13px; }
      .segmented.small button { height: 32px; font-size: 13px; }
      .seconds { display: flex; align-items: center; gap: 8px; font-size: 13px; color: var(--ed-text-2); }
      .seconds input {
        width: 72px; height: 36px; padding: 0 10px; border-radius: 12px; border: 0; font: inherit;
        background: var(--ed-surface); color: var(--ed-text); box-shadow: inset 0 0 0 1px var(--ed-line);
      }
      .radio-line { cursor: pointer; }
      .indent { padding: 0 0 6px 10px; }
      .warning { margin: 0; font-size: 12px; line-height: 16px; color: var(--warning-color, #b45309); }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    "showtime-setlist-editor": ShowtimeSetlistEditor;
  }
}
