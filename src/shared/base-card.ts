import { css, html, LitElement, nothing, type PropertyValues, type TemplateResult } from "lit";
import { property, state } from "lit/decorators.js";
import { loadFonts } from "./fonts";
import type { HassEntity, HomeAssistant, LovelaceCardConfig } from "./ha-types";
import { glowBackground, glowTokens, OFF_GLOW, resolveDark, type ThemeMode, withAlpha } from "./theme";

export interface BaseConfig extends LovelaceCardConfig {
  entity: string;
  title?: string;
  theme?: ThemeMode;
}

/** Shared shell for both cards: config, theme, the glowing card surface. */
export abstract class ShowtimeBaseCard<C extends BaseConfig> extends LitElement {
  @property({ attribute: false }) hass?: HomeAssistant;
  @state() protected config?: C;
  /** What the card's entity is, for its error messages. */
  protected entityNoun = "light";

  setConfig(config: C): void {
    if (!config.entity) throw new Error(`Choose a ${this.entityNoun}`);
    this.config = config;
  }

  connectedCallback(): void {
    super.connectedCallback();
    loadFonts();
  }

  protected get stateObj(): HassEntity | undefined {
    return this.config && this.hass?.states[this.config.entity];
  }

  /** Three colors for the background glow, from what is playing. */
  protected abstract glowColors(): [string, string, string];
  protected abstract renderContent(stateObj: HassEntity): TemplateResult;

  protected willUpdate(changed: PropertyValues): void {
    if (changed.has("hass") || changed.has("config")) {
      this.toggleAttribute("dark", resolveDark(this.config?.theme, this.hass?.themes.darkMode ?? false));
    }
  }

  protected render() {
    if (!this.config || !this.hass) return nothing;
    const stateObj = this.stateObj;
    if (!stateObj) {
      return html`<ha-card><div class="missing">Not found: ${this.config.entity}</div></ha-card>`;
    }
    const colors = this.glowColors();
    const dark = this.hasAttribute("dark");
    const bg = glowBackground(colors, dark, this.glowOff(colors));
    // On dark, the card's drop shadow glows in the main color too.
    const shadow = dark ? `;--st-shadow:0 30px 80px -20px ${withAlpha(colors[0], 0.45)}` : "";
    return html`<ha-card style="background:${bg}${shadow}">${this.renderContent(stateObj)}</ha-card>`;
  }

  /** True when the card should show no glow on light cards (light off, effect disarmed). */
  protected glowOff(colors: [string, string, string]): boolean {
    return colors === OFF_GLOW;
  }

  static baseStyles = [
    glowTokens,
    css`
      :host { display: block; container-type: inline-size; }
      ha-card {
        box-sizing: border-box;
        padding: 16px;
        border-radius: 28px;
        border: 0;
        color: var(--st-text);
        font-family: var(--st-font);
        box-shadow: var(--st-edge), var(--st-shadow);
        display: flex;
        flex-direction: column;
        gap: 16px;
        overflow: hidden;
      }
      @container (max-width: 420px) {
        ha-card { padding: 14px; border-radius: 24px; gap: 14px; }
      }
      .missing { color: var(--st-text-2); font-size: 14px; }
    `,
  ];
}
