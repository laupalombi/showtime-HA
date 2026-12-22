import { css, html, nothing, type TemplateResult } from "lit";
import { repeat } from "lit/directives/repeat.js";
import { defineOnce } from "../shared/define";
import { sameList, ShowtimeEditorBase } from "../shared/editor-base";
import type { ThemeMode } from "../shared/theme";
import {
  ALL_CONDITIONS,
  type Condition,
  CONDITION_INFO,
  type ConditionsConfig,
  type Daylight,
  parseTime,
  type RangeKey,
  RANGES,
} from "./conditions";

const TITLE_HELP =
  "A full-width card meant for the top of the dashboard. The status shows under the title. Leave the title empty to show the dashboard name.";
const WEATHER_HELP =
  "Sunset and sunrise come from the sun. Wind, rain and temperature come from this forecast. Temperature shows next to the date, in °C.";

const pad = (n: number) => String(n).padStart(2, "0");

@defineOnce("showtime-conditions-editor")
export class ShowtimeConditionsEditor extends ShowtimeEditorBase<ConditionsConfig> {
  private get shownList(): Condition[] {
    return this._config?.conditions ?? ALL_CONDITIONS;
  }

  protected _isShown(_list: string, key: string): boolean {
    return this.shownList.includes(key as Condition);
  }

  /** Saves the order, keeping only what is shown. */
  protected _commitOrder(_list: string, order: string[], isOn: (key: string) => boolean = (k) => this._isShown("", k)): void {
    const next = order.filter(isOn) as Condition[];
    this._update({ conditions: sameList(next, ALL_CONDITIONS) ? undefined : next });
  }

  protected render() {
    if (!this._config || !this.hass) return nothing;
    const config = this._config;
    return html`
      ${this._renderEntity(TITLE_HELP, "Weather", ["weather"], WEATHER_HELP, ["title"])}
      ${this._renderShowTimes()}
      ${this._renderEntity(TITLE_HELP, "Weather", ["weather"], WEATHER_HELP, ["entity"])}
      ${this._renderSegmented<ThemeMode>(
        "Theme",
        config.theme ?? "auto",
        [
          ["auto", "Automatic"],
          ["light", "Light"],
          ["dark", "Dark"],
        ],
        (theme) => this._update({ theme: theme === "auto" ? undefined : theme }),
      )}
      ${this._renderSegmented<"large" | "small">(
        "Size",
        config.size === "small" ? "small" : "large",
        [
          ["large", "Large"],
          ["small", "Small"],
        ],
        (size) => this._update({ size: size === "large" ? undefined : size }),
        "Small is one row: the title, the values as chips and the status.",
      )}
      ${this._renderConditions()} ${this._renderRanges()}
    `;
  }

  /* Show times */

  private _renderShowTimes(): TemplateResult {
    return html`<section>
      <h2>Show times</h2>
      <div class="list">
        <div class="row">
          <div class="pad stack">
            <span class="text"><span class="name">Starts and ends</span><span class="sub">In 24 h format</span></span>
            <div class="pair">
              <span class="pair-label">From</span>
              ${this._timeField("show_start", "Start")}
              <span class="pair-label center">To</span>
              ${this._timeField("show_end", "End")}
            </div>
          </div>
        </div>
      </div>
      <p class="help">Drives the countdown chip: time until the show starts, then until it ends.</p>
    </section>`;
  }

  private _timeField(key: "show_start" | "show_end", name: string): TemplateResult {
    const minutes = parseTime(this._config![key]);
    const hours = minutes === undefined ? "" : pad(Math.floor(minutes / 60));
    const mins = minutes === undefined ? "" : pad(minutes % 60);
    const commit = (ev: Event) => {
      const box = (ev.target as HTMLElement).closest(".box")!;
      const [h, m] = [...box.querySelectorAll("input")].map((i) => i.value.trim());
      if (!h && !m) {
        this._update({ [key]: undefined });
        return;
      }
      const hh = Math.min(23, Math.max(0, Number(h) || 0));
      const mm = Math.min(59, Math.max(0, Number(m) || 0));
      this._update({ [key]: `${pad(hh)}:${pad(mm)}` });
    };
    return html`<label class="box time">
      <input inputmode="numeric" maxlength="2" placeholder="--" aria-label="${name} hours" .value=${hours} @change=${commit} />
      <span class="colon">:</span>
      <input inputmode="numeric" maxlength="2" placeholder="--" aria-label="${name} minutes" .value=${mins} @change=${commit} />
    </label>`;
  }

  /* Conditions */

  private _renderConditions(): TemplateResult {
    const shown = this.shownList;
    const full = [...shown, ...ALL_CONDITIONS.filter((c) => !shown.includes(c))];
    const order = this._order("conditions", full);
    return html`<section>
      <div class="heading"><h2>Conditions</h2><span>Drag to change the order</span></div>
      <div class="list" data-list="conditions">
        ${repeat(
          order,
          (key) => key,
          (key, index) => {
            const c = key as Condition;
            const on = shown.includes(c);
            return html`<div class="row ${on ? "" : "off"}">
              <div class="line">
                ${this._renderHandle("conditions", order, index, CONDITION_INFO[c].label, on)}
                <span class="text"
                  ><span class="name">${CONDITION_INFO[c].label}</span
                  ><span class="sub">${CONDITION_INFO[c].sub}</span></span
                >
                ${this._renderToggle(`Show ${CONDITION_INFO[c].label}`, on, (v) =>
                  this._commitOrder("conditions", order, (k) => (k === c ? v : shown.includes(k as Condition))),
                )}
              </div>
            </div>`;
          },
        )}
      </div>
    </section>`;
  }

  /* Good range and daylight */

  private _renderRanges(): TemplateResult {
    const daylight = this._config!.daylight ?? "any";
    return html`<section>
      <h2>Good range</h2>
      <div class="list">
        ${this._rangeRow("Wind", "Outside this range, the status says Check wind", "wind_min", "wind_max", "km/h")}
        ${this._rangeRow("Rain", "Chance of rain", "rain_min", "rain_max", "%")}
        <div class="row">
          <div class="pad stack">
            <span class="text"
              ><span class="name">Daylight</span
              ><span class="sub">Checked against sunrise and sunset during the show window</span></span
            >
            <div class="segmented" role="group" aria-label="Daylight">
              ${(
                [
                  ["day", "Requires daylight"],
                  ["night", "Requires nighttime"],
                  ["any", "Doesn't matter"],
                ] as [Daylight, string][]
              ).map(
                ([value, label]) => html`<button
                  aria-pressed=${value === daylight ? "true" : "false"}
                  @click=${() => this._update({ daylight: value === "any" ? undefined : value })}
                >
                  ${label}
                </button>`,
              )}
            </div>
          </div>
        </div>
      </div>
      <p class="help">Inside every range the card says Good to go. Outside one, it says which condition to check.</p>
    </section>`;
  }

  private _rangeRow(name: string, sub: string, minKey: RangeKey, maxKey: RangeKey, unit: string): TemplateResult {
    const field = (key: RangeKey, label: string) => {
      const value = this._config![key] ?? RANGES[key];
      return html`<label class="box">
        <input
          type="number"
          min="0"
          max=${unit === "%" ? 100 : 300}
          aria-label="${name} ${label.toLowerCase()}"
          .value=${String(value)}
          @change=${(ev: Event) => {
            const raw = (ev.target as HTMLInputElement).value;
            const v = raw === "" ? RANGES[key] : Math.max(0, Number(raw));
            this._update({ [key]: v === RANGES[key] ? undefined : v });
          }}
        />
        <span class="unit">${unit}</span>
      </label>`;
    };
    return html`<div class="row">
      <div class="pad stack">
        <span class="text"><span class="name">${name}</span><span class="sub">${sub}</span></span>
        <div class="pair">
          <span class="pair-label">Min</span>${field(minKey, "Min")}
          <span class="pair-label center">Max</span>${field(maxKey, "Max")}
        </div>
      </div>
    </div>`;
  }

  static styles = [
    ShowtimeEditorBase.editorStyles,
    css`
      .row .line { gap: 12px; }
      .pad { padding: 4px 0 4px 10px; }
      .stack { display: flex; flex-direction: column; gap: 10px; }
      .pair { display: flex; align-items: center; gap: 8px; }
      .pair-label { width: 36px; flex-shrink: 0; font-size: 12px; color: var(--ed-text-2); }
      .pair-label.center { text-align: center; }
      .box {
        flex: 1; min-width: 0; height: 44px; box-sizing: border-box; padding: 0 12px; border-radius: 14px;
        background: var(--ed-bg, var(--card-background-color, #fff)); box-shadow: inset 0 0 0 1px var(--ed-line);
        display: flex; align-items: center; gap: 6px;
      }
      .box input {
        width: 100%; min-width: 0; border: 0; background: transparent; outline: none; padding: 0;
        font: inherit; font-size: 15px; font-weight: 700; color: var(--ed-text); font-variant-numeric: tabular-nums;
      }
      .box input[type="number"] { -moz-appearance: textfield; appearance: textfield; }
      .box input::-webkit-outer-spin-button, .box input::-webkit-inner-spin-button { -webkit-appearance: none; margin: 0; }
      .box:focus-within { box-shadow: inset 0 0 0 2px var(--ed-on); }
      .box.time { justify-content: center; gap: 2px; }
      .box.time input { width: 32px; text-align: center; }
      .colon { font-size: 15px; font-weight: 700; color: var(--ed-text-2); }
      .unit { font-size: 13px; color: var(--ed-text-2); white-space: nowrap; }
      .segmented button { font-size: 13px; }
    `,
  ];
}
