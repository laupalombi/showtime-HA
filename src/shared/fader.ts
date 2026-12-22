import { css, html, LitElement } from "lit";
import { defineOnce } from "./define";
import { property, state } from "lit/decorators.js";
import { icon } from "./header";

/**
 * Tall pill fader from the design. Drag, tap, or use the arrow keys.
 * Fires `value-changed` with `{ value }` (0–100) when the value is let go.
 */
@defineOnce("showtime-fader")
export class ShowtimeFader extends LitElement {
  @property() label = "";
  @property() icon = "";
  /** 0–100. */
  @property({ type: Number }) value = 0;
  /** Fill gradient, bottom then top. */
  @property({ attribute: false }) fill: [string, string] = ["#FF9F1C", "#FFD98C"];

  /** Value while dragging; shown instead of `value` until the change is sent. */
  @state() private _dragValue?: number;

  private get shown(): number {
    return this._dragValue ?? this.value;
  }

  private valueAt(ev: PointerEvent): number {
    const rect = (ev.currentTarget as HTMLElement).getBoundingClientRect();
    const fromBottom = rect.bottom - ev.clientY;
    return Math.round(Math.min(100, Math.max(0, (fromBottom / rect.height) * 100)));
  }

  private onDown = (ev: PointerEvent) => {
    (ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId);
    this._dragValue = this.valueAt(ev);
  };

  private onMove = (ev: PointerEvent) => {
    if (this._dragValue !== undefined) this._dragValue = this.valueAt(ev);
  };

  private onUp = () => {
    if (this._dragValue === undefined) return;
    this.commit(this._dragValue);
  };

  private onKey = (ev: KeyboardEvent) => {
    const steps: Record<string, number> = {
      ArrowUp: 5, ArrowRight: 5, ArrowDown: -5, ArrowLeft: -5, PageUp: 10, PageDown: -10,
    };
    let next: number | undefined;
    if (ev.key in steps) next = this.shown + steps[ev.key];
    else if (ev.key === "Home") next = 0;
    else if (ev.key === "End") next = 100;
    if (next === undefined) return;
    ev.preventDefault();
    this.commit(Math.min(100, Math.max(0, next)));
  };

  private commit(value: number) {
    this.value = value;
    this._dragValue = undefined;
    this.dispatchEvent(new CustomEvent("value-changed", { detail: { value } }));
  }

  render() {
    const v = this.shown;
    return html`
      <div
        class="track"
        role="slider"
        tabindex="0"
        aria-label=${this.label}
        aria-valuemin="0"
        aria-valuemax="100"
        aria-valuenow=${v}
        aria-valuetext="${v}%"
        @pointerdown=${this.onDown}
        @pointermove=${this.onMove}
        @pointerup=${this.onUp}
        @pointercancel=${this.onUp}
        @keydown=${this.onKey}
      >
        <div class="fill" style="height:${v}%;background:linear-gradient(to top, ${this.fill[0]}, ${this.fill[1]})"></div>
        <span class="icon">${icon(this.icon, 18)}</span>
      </div>
      <span class="value">${v}%</span>
      <span class="label">${this.label}</span>
    `;
  }

  static styles = css`
    :host { display: flex; flex-direction: column; align-items: center; gap: 4px; min-width: 0; }
    svg { display: block; }
    .track {
      position: relative; width: 100%; height: var(--st-fader-height, 140px);
      border-radius: var(--st-fader-radius, 22px); overflow: hidden;
      background: var(--st-fader-track); box-shadow: inset 0 0 0 1px var(--st-line);
      touch-action: none; cursor: ns-resize;
    }
    .track:focus-visible { outline: 2px solid var(--st-focus); outline-offset: 2px; }
    .fill { position: absolute; left: 0; right: 0; bottom: 0; }
    .icon { position: absolute; top: 10px; left: 50%; margin-left: -9px; display: flex; }
    .value { font-variant-numeric: tabular-nums; font-size: 16px; line-height: 20px; font-weight: 800; letter-spacing: -0.6px; }
    .label { font-size: 11px; line-height: 14px; color: var(--st-text-2); }
  `;
}
