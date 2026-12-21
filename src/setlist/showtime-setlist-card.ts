import { css, html, type TemplateResult } from "lit";
import { customElement } from "lit/decorators.js";
import { type BaseConfig, ShowtimeBaseCard } from "../shared/base-card";
import type { HassEntity } from "../shared/ha-types";
import { headerStyles, icon, renderHeader } from "../shared/header";

const MDI_PLAY = "M8,5.14V19.14L19,12.14L8,5.14Z";

export interface Cue {
  name: string;
  preset: string;
  fade?: number;
  /** Seconds before moving on by itself; absent means wait for Go. */
  next_after?: number;
}

export interface SetlistConfig extends BaseConfig {
  type: "custom:showtime-setlist-card";
  /** input_number helper that stores the live cue index, shared by every screen. */
  live_cue_helper?: string;
  cues?: Cue[];
  after_last?: "loop" | "stay" | { preset: string } | "off";
}

@customElement("showtime-setlist-card")
export class ShowtimeSetlistCard extends ShowtimeBaseCard<SetlistConfig> {
  static getStubConfig(hass: { states: Record<string, unknown> }): Partial<SetlistConfig> {
    const entity = Object.keys(hass.states).find((id) => id.startsWith("light.")) ?? "";
    return { entity, cues: [] };
  }

  getCardSize(): number {
    return 10;
  }

  /** Size in a sections dashboard (12 columns per section). Users can still resize it. */
  getGridOptions() {
    return { columns: 9, min_columns: 9, rows: "auto" };
  }

  protected glowColors(): [string, string, string] {
    // TODO: colors of the live cue. Grey until a cue plays, as in the empty state.
    return ["#3a3a3a", "#2a2a2a", "#3a3a3a"];
  }

  protected renderContent(stateObj: HassEntity): TemplateResult {
    const cues = this.config?.cues ?? [];
    return html`
      <div class="top">
        ${renderHeader(this.hass!, stateObj)}
        <h1>${this.config?.title || "Setlist"}</h1>
      </div>
      ${cues.length === 0 ? this.renderEmpty() : null}
    `;
  }

  private renderEmpty(): TemplateResult {
    return html`
      <div class="empty">
        <span class="empty-icon">${icon(MDI_PLAY, 30)}</span>
        <h2>No cues yet</h2>
        <p>Set the light the way you want it, then add it as a cue. Your first cue makes Go appear here.</p>
      </div>
    `;
  }

  static styles = [
    ...ShowtimeBaseCard.baseStyles,
    headerStyles,
    css`
      .top { display: flex; flex-direction: column; gap: 12px; }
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
      h1 { margin: 0; font-size: 32px; line-height: 36px; font-weight: 800; letter-spacing: -1.3px; }
      @container (max-width: 420px) {
        h1 { font-size: 28px; line-height: 32px; letter-spacing: -1.1px; }
      }
    `,
  ];
}
