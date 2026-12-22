import { css, html, svg, type TemplateResult } from "lit";
import type { HassEntity, HomeAssistant } from "./ha-types";

// MDI paths used by the shared header.
const MDI_LED_STRIP = "M2.95 3L2 6.91L19.34 11.25L20.29 7.34L2.95 3M6.09 6.89L4.16 6.41L4.64 4.46L6.57 4.94L6.09 6.89M9.94 7.86L8 7.38L8.5 5.42L10.42 5.91L9.94 7.86M13.8 8.82L11.87 8.34L12.35 6.39L14.27 6.87L13.8 8.82M17.65 9.79L15.72 9.31L16.2 7.35L18.13 7.84L17.65 9.79M4.66 12.75L3.71 16.66L21.05 21L22 17.1L4.66 12.75M7.8 16.65L5.88 16.16L6.35 14.21L8.28 14.69L7.8 16.65M11.65 17.61L9.73 17.13L10.2 15.18L12.13 15.66L11.65 17.61M15.5 18.58L13.58 18.09L14.06 16.14L16 16.62L15.5 18.58M19.36 19.54L17.43 19.06L17.91 17.11L19.84 17.59L19.36 19.54M6.25 12.11L11 10.2L17.75 11.89L13 13.8L6.25 12.11Z";
const MDI_POWER = "M16.56,5.44L15.11,6.89C16.84,7.94 18,9.83 18,12A6,6 0 0,1 12,18A6,6 0 0,1 6,12C6,9.83 7.16,7.94 8.88,6.88L7.44,5.44C5.36,6.88 4,9.28 4,12A8,8 0 0,0 12,20A8,8 0 0,0 20,12C20,9.28 18.64,6.88 16.56,5.44M13,3H11V13H13";

export const icon = (path: string, size = 24): TemplateResult =>
  html`<svg viewBox="0 0 24 24" width=${size} height=${size} aria-hidden="true">${svg`<path d=${path} fill="currentColor"></path>`}</svg>`;

export interface HeaderOptions {
  /** Icon in the tile. Default: an LED strip. */
  icon?: string;
  /** What sits on the right. Default: the light's power button. */
  end?: TemplateResult;
  /** Text next to the icon. Default: the entity's name. */
  label?: string;
}

/** Icon tile, device name and power button: the top row of every card. */
export const renderHeader = (hass: HomeAssistant, stateObj: HassEntity, options: HeaderOptions = {}): TemplateResult => {
  const on = stateObj.state === "on";
  const name = (stateObj.attributes.friendly_name as string | undefined) ?? stateObj.entity_id;
  const toggle = () =>
    hass.callService("light", "toggle", undefined, { entity_id: stateObj.entity_id });
  // Opens the light's device page. Non-admins can't open settings pages, and a light may have
  // no device: then it opens the more-info dialog instead.
  const deviceId = hass.entities?.[stateObj.entity_id]?.device_id;
  const toDevice = Boolean(deviceId && hass.user?.is_admin);
  const open = (ev: Event) => {
    ev.stopPropagation();
    const target = ev.currentTarget as HTMLElement;
    target.closest("dialog")?.close(); // The small card's pop-up would cover what opens.
    if (toDevice) {
      history.pushState(null, "", `/config/devices/device/${deviceId}`);
      window.dispatchEvent(new CustomEvent("location-changed", { detail: { replace: false } }));
      return;
    }
    target.dispatchEvent(
      new CustomEvent("hass-more-info", { detail: { entityId: stateObj.entity_id }, bubbles: true, composed: true }),
    );
  };
  return html`
    <div class="header">
      <button class="identity" @click=${open} aria-label="${name}: ${toDevice ? "open device" : "more info"}">
        <span class="tile">${icon(options.icon ?? MDI_LED_STRIP, 20)}</span>
        <span class="name">${options.label ?? name}</span>
      </button>
      ${options.end ??
      html`<button class="power" aria-label="Power" aria-pressed=${on ? "true" : "false"} @click=${toggle}>
        ${icon(MDI_POWER)}
      </button>`}
    </div>
  `;
};

export const headerStyles = css`
  svg { display: block; flex-shrink: 0; }
  .header { display: flex; align-items: center; gap: 10px; }
  .tile {
    width: 42px; height: 42px; border-radius: 14px;
    background: var(--st-surface); box-shadow: inset 0 0 0 1px var(--st-line);
    display: flex; align-items: center; justify-content: center;
  }
  .identity {
    flex: 1; min-width: 0; display: flex; align-items: center; gap: 10px;
    padding: 0; border: 0; background: none; text-align: start; border-radius: 12px;
  }
  .name { min-width: 0; font-size: 17px; line-height: 1.15; font-weight: 400; letter-spacing: -0.01em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  button { font-family: inherit; color: inherit; cursor: pointer; }
  button:focus-visible { outline: 2px solid var(--st-focus); outline-offset: 2px; }
  .power {
    width: 40px; height: 40px; border-radius: 99px; border: 0; padding: 0;
    background: var(--st-surface); box-shadow: inset 0 0 0 1px var(--st-line);
    display: flex; align-items: center; justify-content: center;
  }
  :host(:not([dark])) .power:not([aria-pressed="true"]) { background: var(--st-base); }
  .power[aria-pressed="true"] { background: var(--st-accent); color: var(--st-on-accent); box-shadow: none; }
  :host([dark]) .power[aria-pressed="true"] { box-shadow: 0 0 20px rgba(208, 255, 0, 0.5); }
`;
