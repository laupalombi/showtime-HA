import { css, html, nothing, type TemplateResult } from "lit";
import { defineOnce } from "../shared/define";
import { ShowtimeEditorBase } from "../shared/editor-base";
import { icon } from "../shared/header";
import { MDI_CLOSE, MDI_STAR, MDI_STAR_OUTLINE } from "../shared/icons";
import type { ThemeMode } from "../shared/theme";
import {
  ARM_SECONDS,
  DEFAULT_AUTO_OFF,
  DEFAULT_MAX,
  defaultRunTime,
  FX_DOMAINS,
  type FxConfig,
  glowOf,
  GLOWS,
  hours,
  isMomentary,
  maxRunTime,
  runTimes,
  seconds,
  type StartMode,
} from "./fx";

const MDI_PLUS = "M19,13H13V19H11V13H5V11H11V5H13V11H19V13Z";
const MAX_RUN_TIMES = 4;
const LIMIT = 600;

const MODE_HELP: Record<StartMode, string> = {
  tap_hold: "Tap runs it for the run time. Hold keeps it going while you press, up to the maximum.",
  tap: "Tap starts it, tap again stops it. The maximum run time stops it if nobody does.",
  hold: "It runs while you press, up to the maximum.",
  switch: "On and off shows a switch instead of the button. It stays on until someone switches it off, with no timer.",
};

/** "Switch off by itself" steps: 30 min, up to a day. */
const HALF_HOUR = 1800;
const DAY = 86400;

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, Math.round(n)));

@defineOnce("showtime-fx-editor")
export class ShowtimeFxEditor extends ShowtimeEditorBase<FxConfig> {
  protected _isShown(): boolean {
    return true;
  }

  protected _commitOrder(): void {}

  protected render() {
    if (!this._config || !this.hass) return nothing;
    const config = this._config;
    const small = config.size === "small";
    const mode = config.start_mode ?? "tap_hold";
    const toggles = !config.entity || !isMomentary(config.entity);
    return html`
      ${this._renderEntity(
        "Leave it empty to show the device name.",
        "Device",
        FX_DOMAINS,
        mode === "switch"
          ? "Any switch or light works. The card turns it on and leaves it on."
          : "Any switch, button or script works. The card turns it on, then off again.",
      )}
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
        small ? "small" : "large",
        [
          ["large", "Large"],
          ["small", "Small"],
        ],
        (size) => this._update({ size: size === "large" ? undefined : size }),
        "Small shows the start button, the title and what it is doing.",
      )}
      ${this._renderGlow()}
      ${this._renderSegmented<StartMode>(
        "How it starts",
        mode,
        [
          ["tap_hold", "Tap and hold"],
          ["tap", "Tap only"],
          ["hold", "Hold only"],
          ...(toggles || mode === "switch" ? ([["switch", "On and off"]] as [StartMode, string][]) : []),
        ],
        (start_mode) =>
          this._update({
            start_mode: start_mode === "tap_hold" ? undefined : start_mode,
            ...(start_mode === "switch" ? {} : { auto_off: undefined }),
          }),
        toggles ? MODE_HELP[mode] : `${MODE_HELP[mode]} Buttons can't stay on, so On and off isn't offered.`,
      )}
      ${mode !== "tap_hold" ? nothing : small ? this._renderRunTime() : this._renderRunTimes()}
      ${mode === "switch" ? this._renderSwitchSafety() : this._renderSafety()} ${this._renderReadySensor()}
    `;
  }

  /* Glow color */

  private _renderGlow(): TemplateResult {
    const current = glowOf(this._config!).key;
    return html`
      <section>
        <h2>Glow color</h2>
        <div class="swatches" role="group" aria-label="Glow color">
          ${GLOWS.map(
            (g) => html`<button
              aria-label=${g.label}
              title=${g.label}
              aria-pressed=${g.key === current}
              style="background:linear-gradient(160deg, ${g.gradient[0]}, ${g.gradient[1]})"
              @click=${() => this._update({ glow: g.key })}
            ></button>`,
          )}
        </div>
      </section>
    `;
  }

  /* Run times */

  private _setRunTimes(times: number[], def?: number): void {
    const config = this._config!;
    const keep = def ?? defaultRunTime(config);
    this._update({
      run_times: times,
      default_run_time: times.includes(keep) ? keep : times[0],
    });
  }

  private _renderRunTimes(): TemplateResult {
    const config = this._config!;
    const times = runTimes(config);
    const def = defaultRunTime(config);
    return html`
      <section>
        <div class="heading"><h2>Run times on the card</h2><span>Up to ${MAX_RUN_TIMES}</span></div>
        <div class="list">
          ${times.map(
            (t, i) => html`<div class="row">
              <div class="line pad">
                <span class="num">${String(i + 1).padStart(2, "0")}</span>
                <label class="seconds">
                  <input
                    type="number"
                    min="1"
                    max=${LIMIT}
                    .value=${String(t)}
                    aria-label="Run time ${i + 1} in seconds"
                    @change=${(ev: Event) => {
                      const input = ev.target as HTMLInputElement;
                      const value = clamp(Number(input.value) || t, 1, LIMIT);
                      input.value = String(value);
                      const next = times.map((x, j) => (j === i ? value : x));
                      this._setRunTimes(next, t === def ? value : def);
                    }}
                  />
                  <span>s</span>
                </label>
                <span class="spacer"></span>
                ${t === def
                  ? html`<span class="default">${icon(MDI_STAR, 16)}Default</span>`
                  : html`<button class="star" aria-label="Make run time ${i + 1} the default" @click=${() => this._setRunTimes(times, t)}>
                      ${icon(MDI_STAR_OUTLINE, 20)}
                    </button>`}
                <button
                  class="star"
                  aria-label="Remove run time ${i + 1}"
                  ?disabled=${times.length < 2}
                  @click=${() => this._setRunTimes(times.filter((_, j) => j !== i))}
                >
                  ${icon(MDI_CLOSE, 20)}
                </button>
              </div>
            </div>`,
          )}
        </div>
        <button
          class="add"
          ?disabled=${times.length >= MAX_RUN_TIMES}
          @click=${() => this._setRunTimes([...times, Math.min(LIMIT, Math.max(...times) * 2)])}
        >
          ${icon(MDI_PLUS, 20)}Add a run time
        </button>
        <p class="help">Type any time in seconds. The card shows them in this order. Tap a star to choose the one the card starts with.</p>
      </section>
    `;
  }

  /** The small card has room for one run time: the default. */
  private _renderRunTime(): TemplateResult {
    const config = this._config!;
    const times = runTimes(config);
    const def = defaultRunTime(config);
    const set = (value: number) => {
      const v = clamp(value, 1, LIMIT);
      const next = times.includes(v) ? times : times.map((x) => (x === def ? v : x));
      this._setRunTimes(next, v);
    };
    return html`
      <section>
        <h2>Run time</h2>
        <div class="list">
          <div class="row"><div class="line pad">${this._renderStepper("Tap runs it for", def, 1, set)}</div></div>
        </div>
        <p class="help">The small card has room for one run time.</p>
      </section>
    `;
  }

  /* Safety */

  private _renderStepper(
    label: string,
    value: number,
    step: number,
    set: (v: number) => void,
    min = 1,
    max = LIMIT,
    format: (v: number) => string = seconds,
  ): TemplateResult {
    return html`
      <span class="step-label">${label}</span>
      <div class="stepper" role="group" aria-label=${label}>
        <button aria-label="Less" ?disabled=${value <= min} @click=${() => set(Math.max(min, value - step))}>−</button>
        <span aria-live="polite">${format(value)}</span>
        <button aria-label="More" ?disabled=${value >= max} @click=${() => set(Math.min(max, value + step))}>+</button>
      </div>
    `;
  }

  private _renderSafetyRow(
    name: string,
    sub: string,
    on: boolean,
    toggle: (on: boolean) => void,
    extra?: TemplateResult,
  ): TemplateResult {
    return html`<div class="row">
      <div class="line pad">
        <span class="text"><span class="name">${name}</span><span class="sub">${sub}</span></span>
        ${this._renderToggle(name, on, toggle)}
      </div>
      ${on && extra ? html`<div class="line pad">${extra}</div>` : nothing}
    </div>`;
  }

  private _renderSafety(): TemplateResult {
    const config = this._config!;
    const max = maxRunTime(config);
    const cooldown = config.cooldown ?? 0;
    const step = (v: number) => (v < 10 ? 1 : 5);
    return html`
      <section>
        <h2>Safety</h2>
        <div class="list">
          ${this._renderSafetyRow(
            "Arm before starting",
            `Shows an Arm button first. It disarms again after ${ARM_SECONDS} s.`,
            Boolean(config.arm),
            (arm) => this._update({ arm: arm || undefined }),
          )}
          ${this._renderSafetyRow(
            "Maximum run time",
            "Stops it even if someone keeps holding",
            max > 0,
            (on) => this._update({ max_run_time: on ? undefined : 0 }),
            this._renderStepper("Stop after", max || DEFAULT_MAX, step(max), (v) =>
              this._update({ max_run_time: v === DEFAULT_MAX ? undefined : v }),
            ),
          )}
          ${this._renderSafetyRow(
            "Cooldown",
            "Wait before it can start again",
            cooldown > 0,
            (on) => this._update({ cooldown: on ? 10 : undefined }),
            this._renderStepper("Wait", cooldown || 10, step(cooldown), (v) => this._update({ cooldown: v })),
          )}
        </div>
        ${max === 0
          ? html`<p class="help warn">Without a maximum, nothing stops it if the screen that started it closes.</p>`
          : nothing}
      </section>
    `;
  }

  /** On and off has no run time: the one safety is switching off by itself. */
  private _renderSwitchSafety(): TemplateResult {
    const after = this._config!.auto_off ?? 0;
    return html`
      <section>
        <h2>Safety</h2>
        <div class="list">
          ${this._renderSafetyRow(
            "Switch off by itself",
            "For machines that should not run all night",
            after > 0,
            (on) => this._update({ auto_off: on ? DEFAULT_AUTO_OFF : undefined }),
            this._renderStepper("After", after || DEFAULT_AUTO_OFF, HALF_HOUR, (v) => this._update({ auto_off: v }), HALF_HOUR, DAY, hours),
          )}
        </div>
        ${after
          ? html`<p class="help">Any open screen with this card switches it off. With no screen open, it stays on.</p>`
          : nothing}
      </section>
    `;
  }

  /* Ready sensor */

  private _renderReadySensor(): TemplateResult {
    const config = this._config!;
    const help =
      "Fog machines need to warm up. While this sensor is off, the card shows Heating up and Start waits.";
    const picker = customElements.get("ha-form")
      ? html`<ha-form
          .hass=${this.hass}
          .data=${{ ready_sensor: config.ready_sensor ?? "" }}
          .schema=${[{ name: "ready_sensor", selector: { entity: { domain: "binary_sensor" } } }]}
          .computeLabel=${() => "Ready sensor"}
          @value-changed=${(ev: CustomEvent<{ value: { ready_sensor?: string } }>) =>
            this._update({ ready_sensor: ev.detail.value.ready_sensor || undefined })}
        ></ha-form>`
      : html`<label class="field">
          <select
            aria-label="Ready sensor"
            @change=${(ev: Event) => this._update({ ready_sensor: (ev.target as HTMLSelectElement).value || undefined })}
          >
            <option value="">None</option>
            ${Object.keys(this.hass!.states)
              .filter((id) => id.startsWith("binary_sensor."))
              .map((id) => html`<option value=${id} ?selected=${id === config.ready_sensor}>${id}</option>`)}
          </select>
        </label>`;
    return html`
      <section>
        <div class="heading"><h2>Ready sensor</h2><span>Optional</span></div>
        ${picker}
        <p class="help">${help}</p>
      </section>
    `;
  }

  static styles = [
    ShowtimeEditorBase.editorStyles,
    css`
      .swatches { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 8px; }
      .swatches button {
        height: 40px; border-radius: 14px; border: 0; padding: 0; box-shadow: inset 0 0 0 1px var(--ed-line);
      }
      .swatches button[aria-pressed="true"] {
        box-shadow: 0 0 0 2px var(--card-background-color, #fbf9f6), 0 0 0 4px var(--ed-on);
      }

      .num { width: 24px; font-family: ui-monospace, monospace; font-size: 12px; color: var(--ed-text-2); }
      .seconds {
        width: 110px; height: 40px; box-sizing: border-box; padding: 0 12px; border-radius: 12px;
        box-shadow: inset 0 0 0 1px var(--ed-line); display: flex; align-items: center; gap: 6px;
        font-size: 13px; color: var(--ed-text-2);
      }
      .seconds input {
        width: 100%; min-width: 0; border: 0; background: transparent; outline: none;
        font: inherit; font-size: 15px; font-weight: 700; color: var(--ed-text);
      }
      .seconds:focus-within { outline: 2px solid var(--primary-color, #03a9f4); outline-offset: 2px; }
      .spacer { flex: 1; }
      .star:disabled { opacity: 0.35; cursor: default; }

      .add {
        height: 44px; border-radius: 99px; border: 0; background: transparent;
        box-shadow: inset 0 0 0 1px var(--ed-line); color: var(--ed-text-2);
        font-size: 14px; font-weight: 600; display: flex; align-items: center; justify-content: center; gap: 6px;
      }
      .add:disabled { opacity: 0.5; cursor: default; }

      .step-label { flex: 1; font-size: 13px; color: var(--ed-text-2); }
      .stepper {
        display: flex; align-items: center; gap: 4px; padding: 4px; border-radius: 99px;
        box-shadow: inset 0 0 0 1px var(--ed-line);
      }
      .stepper button {
        width: 36px; height: 36px; border-radius: 99px; border: 0; padding: 0;
        background: transparent; font-size: 20px; line-height: 1;
      }
      .stepper button:disabled { opacity: 0.35; cursor: default; }
      .stepper span { min-width: 56px; padding: 0 4px; white-space: nowrap; text-align: center; font-size: 14px; font-weight: 700; }
      .warn { color: var(--warning-color, #b45309); }
      .row .line { gap: 12px; }
    `,
  ];
}
