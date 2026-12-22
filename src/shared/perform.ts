import { css, html, nothing, type ReactiveController, type ReactiveControllerHost, type TemplateResult } from "lit";
import type { Triad } from "./colors";
import type { HomeAssistant } from "./ha-types";
import { icon } from "./header";
import { MDI_BLACKOUT, MDI_FLASH } from "./icons";
import { flashOn, type LightModel, restore, type Snapshot, snapshot } from "./light-model";

/** Pieces both cards use while performing: the quick action tiles, chips, Blackout and Hold flash. */

export const conic = (c: Triad) => `conic-gradient(from 200deg, ${c[0]}, ${c[1]}, ${c[2]}, ${c[0]})`;

export interface TileOptions {
  cls?: string;
  pressed?: boolean;
  click?: () => void;
  down?: () => void;
  up?: () => void;
  keydown?: (ev: KeyboardEvent) => void;
  keyup?: (ev: KeyboardEvent) => void;
}

export const actionTile = (path: string, label: string, o: TileOptions): TemplateResult => html`
  <button class="action ${o.cls ?? ""}" aria-pressed=${o.pressed === undefined ? nothing : String(o.pressed)}
    @click=${o.click} @pointerdown=${o.down} @pointerup=${o.up} @pointerleave=${o.up} @pointercancel=${o.up}
    @keydown=${o.keydown} @keyup=${o.keyup}>
    ${icon(path)}<span>${label}</span>
  </button>`;

type Host = ReactiveControllerHost & { hass?: HomeAssistant };

/**
 * Blackout and Hold flash. Both put back the light as it was before (the preset as saved, so
 * quick tweaks are dropped). A flash during a blackout goes back to dark.
 */
export class BlackoutFlash implements ReactiveController {
  /** Set while Blackout is on: what to put back when it is turned off. */
  blackout?: Snapshot;
  private flashSaved?: Snapshot;

  constructor(private host: Host) {
    host.addController(this);
  }

  hostConnected(): void {}

  /** Playing something else ends a blackout. */
  clear(): void {
    if (!this.blackout) return;
    this.blackout = undefined;
    this.host.requestUpdate();
  }

  toggleBlackout(model: LightModel): void {
    const hass = this.host.hass!;
    if (this.blackout) {
      const saved = this.blackout;
      this.blackout = undefined;
      restore(hass, model, saved);
    } else {
      this.blackout = snapshot(model);
      hass.callService("light", "turn_off", { transition: 0 }, { entity_id: model.entityId });
    }
    this.host.requestUpdate();
  }

  startFlash(model: LightModel): void {
    if (this.flashSaved) return;
    this.flashSaved = this.blackout ?? snapshot(model);
    flashOn(this.host.hass!, model);
  }

  endFlash(model: LightModel): void {
    const saved = this.flashSaved;
    if (!saved) return;
    this.flashSaved = undefined;
    if (this.blackout) {
      this.host.hass!.callService("light", "turn_off", { transition: 0 }, { entity_id: model.entityId });
      return;
    }
    restore(this.host.hass!, model, saved);
  }

  blackoutTile(model: LightModel): TemplateResult {
    return actionTile(MDI_BLACKOUT, "Blackout", {
      cls: "blackout",
      pressed: Boolean(this.blackout),
      click: () => this.toggleBlackout(model),
    });
  }

  flashTile(model: LightModel): TemplateResult {
    const isKey = (ev: KeyboardEvent) => ev.key === " " || ev.key === "Enter";
    return actionTile(MDI_FLASH, "Hold flash", {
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
  }
}

export const performStyles = css`
  .top { display: flex; flex-direction: column; gap: 12px; }
  .titles { display: flex; flex-direction: column; gap: 4px; }
  /* HomeCore large values: regular weight, tight tracking. */
  h1 { margin: 0; font-size: 28px; line-height: 1.1; font-weight: 400; letter-spacing: -0.03em; overflow-wrap: anywhere; }

  .chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 4px; }
  .chip {
    height: 30px; box-sizing: border-box; padding: 0 10px 0 4px; border-radius: 99px;
    background: var(--st-surface); box-shadow: inset 0 0 0 1px var(--st-line);
    display: flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 600; white-space: nowrap;
  }
  .dot { width: 22px; height: 22px; border-radius: 99px; display: flex; align-items: center; justify-content: center; }
  .dot.bright { background: #ffd98c; color: #26221e; }
  .merged { display: none; }
  /* A very narrow card cuts a long chip rather than overflowing. */
  .chip { max-width: 100%; overflow: hidden; }

  .pager { display: flex; align-items: center; gap: 8px; }
  .pager span { flex: 1; text-align: center; font-size: 12px; font-weight: 600; }
  .pager button {
    width: 48px; height: 32px; border-radius: 99px; border: 0; padding: 0;
    background: var(--st-surface); box-shadow: inset 0 0 0 1px var(--st-line);
    display: flex; align-items: center; justify-content: center;
  }
  .pager button:disabled { background: transparent; opacity: 0.35; cursor: default; }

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

  @container (max-width: 420px) {
    h1 { font-size: 25px; }
    .action { height: 50px; border-radius: 16px; }
    .action span { font-size: 10px; line-height: 12px; }
    .merged { display: inline; }
    .unmerged { display: none; }
  }
`;
