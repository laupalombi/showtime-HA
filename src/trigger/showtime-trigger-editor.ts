import { css, html, nothing, type TemplateResult } from "lit";
import { defineOnce } from "../shared/define";
import { ShowtimeEditorBase } from "../shared/editor-base";
import type { ThemeMode } from "../shared/theme";
import {
  COOLDOWN_MAX,
  COOLDOWN_STEP,
  cooldownOf,
  DEFAULT_COOLDOWN,
  glowOf,
  GLOWS,
  seconds,
  TRIGGER_DOMAINS,
  type TriggerConfig,
} from "./trigger";

@defineOnce("showtime-trigger-editor")
export class ShowtimeTriggerEditor extends ShowtimeEditorBase<TriggerConfig> {
  // This editor has no sortable lists.
  protected _isShown(): boolean {
    return true;
  }

  protected _commitOrder(): void {}

  protected render() {
    if (!this._config || !this.hass) return nothing;
    const config = this._config;
    return html`
      ${this._renderEntity(
        "Leave it empty to show the name of the effect.",
        "Effect",
        TRIGGER_DOMAINS,
        "An automation, script or scene. The button runs it, applies it or triggers it.",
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
        config.size === "small" ? "small" : "large",
        [
          ["large", "Large"],
          ["small", "Small"],
        ],
        (size) => this._update({ size: size === "large" ? undefined : size }),
      )}
      ${this._renderGlow()} ${this._renderCooldown()} ${this._renderSafety()}
    `;
  }

  private _renderGlow(): TemplateResult {
    const current = glowOf(this._config!).key;
    return html`<section>
      <h2>Glow color</h2>
      <div class="swatches" role="group" aria-label="Glow color">
        ${GLOWS.map(
          (g) => html`<button
            aria-label=${g.label}
            title=${g.label}
            aria-pressed=${g.key === current}
            style="background:linear-gradient(160deg, ${g.gradient[0]}, ${g.gradient[1]})"
            @click=${() => this._update({ glow: g.key === "storm" ? undefined : g.key })}
          ></button>`,
        )}
      </div>
    </section>`;
  }

  private _renderCooldown(): TemplateResult {
    const wait = cooldownOf(this._config!);
    const set = (v: number) => this._update({ cooldown: v === DEFAULT_COOLDOWN ? undefined : v });
    return html`<section>
      <h2>Cooldown</h2>
      <div class="list">
        <div class="row">
          <div class="line pad">
            <span class="text"
              ><span class="name">Wait before it can run again</span
              ><span class="sub">The button shows a countdown until it is ready</span></span
            >
            ${this._renderToggle("Wait before it can run again", wait > 0, (on) => set(on ? DEFAULT_COOLDOWN : 0))}
          </div>
          ${wait > 0
            ? html`<div class="line pad">
                <span class="step-label">Wait</span>
                <div class="stepper" role="group" aria-label="Wait">
                  <button aria-label="Less" ?disabled=${wait <= COOLDOWN_STEP} @click=${() => set(wait - COOLDOWN_STEP)}>−</button>
                  <span aria-live="polite">${seconds(wait)}</span>
                  <button aria-label="More" ?disabled=${wait >= COOLDOWN_MAX} @click=${() => set(wait + COOLDOWN_STEP)}>+</button>
                </div>
              </div>`
            : nothing}
        </div>
      </div>
    </section>`;
  }

  private _renderSafety(): TemplateResult {
    const blocked = Boolean(this._config!.blocked);
    return html`<section>
      <h2>Safety</h2>
      <div class="list">
        <div class="row">
          <div class="line pad">
            <span class="text"
              ><span class="name">Block the button</span
              ><span class="sub"
                >The key sinks flat with a lock and cannot be pressed, to avoid accidental triggers. Last run keeps
                showing.</span
              ></span
            >
            ${this._renderToggle("Block the button", blocked, (on) => this._update({ blocked: on || undefined }))}
          </div>
        </div>
      </div>
    </section>`;
  }

  static styles = [
    ShowtimeEditorBase.editorStyles,
    css`
      .swatches { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 8px; }
      .swatches button {
        height: 40px; border-radius: 14px; border: 0; padding: 0; box-shadow: inset 0 0 0 1px var(--ed-line);
      }
      .swatches button[aria-pressed="true"] {
        box-shadow: 0 0 0 2px var(--card-background-color, #fbf9f6), 0 0 0 4px var(--ed-on);
      }
      .row .line { gap: 12px; }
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
      .stepper span { width: 64px; text-align: center; font-size: 14px; font-weight: 700; font-variant-numeric: tabular-nums; }
    `,
  ];
}
