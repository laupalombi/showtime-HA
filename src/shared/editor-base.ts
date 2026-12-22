import { css, html, LitElement, nothing, type TemplateResult } from "lit";
import { property, state } from "lit/decorators.js";
import type { HomeAssistant, LovelaceCardConfig } from "./ha-types";
import { icon } from "./header";
import { MDI_DRAG } from "./icons";

interface Drag {
  list: string;
  order: string[];
  index: number;
  pointerId: number;
}

interface EditableConfig extends LovelaceCardConfig {
  entity: string;
  title?: string;
}

/**
 * What both card editors share: the light and title fields, segmented buttons, switches, and lists
 * you can drag to reorder (or move with the arrow keys).
 */
export abstract class ShowtimeEditorBase<C extends EditableConfig> extends LitElement {
  @property({ attribute: false }) hass?: HomeAssistant;
  @state() protected _config?: C;
  @state() protected _drag?: Drag;

  setConfig(config: C): void {
    this._config = config;
  }

  /** Whether an item of a sortable list is shown. Hidden items can't be dragged. */
  protected abstract _isShown(list: string, key: string): boolean;
  /** Saves a sortable list in a new order. */
  protected abstract _commitOrder(list: string, order: string[]): void;

  /** Changes the config and tells the dashboard. Undefined values are removed. */
  protected _update(patch: Partial<C>): void {
    if (!this._config) return;
    const config = { ...this._config, ...patch } as Record<string, unknown>;
    for (const key of Object.keys(config)) if (config[key] === undefined) delete config[key];
    this._config = config as unknown as C;
    this.dispatchEvent(new CustomEvent("config-changed", { detail: { config }, bubbles: true, composed: true }));
  }

  /* Light and title */

  protected _renderLight(titleHelp: string): TemplateResult {
    return this._renderEntity(titleHelp, "Light", ["light"]);
  }

  /** The entity picker and the title field. */
  protected _renderEntity(
    titleHelp: string,
    label: string,
    domains: string[],
    entityHelp?: string,
    fields: ("entity" | "title")[] = ["entity", "title"],
  ): TemplateResult {
    const config = this._config!;
    const form = customElements.get("ha-form")
      ? html`<ha-form
          .hass=${this.hass}
          .data=${{ entity: config.entity, title: config.title ?? "" }}
          .schema=${fields.map((name) =>
            name === "entity"
              ? { name: "entity", required: true, selector: { entity: { domain: domains } } }
              : { name: "title", selector: { text: {} } },
          )}
          .computeLabel=${(s: { name: string }) => (s.name === "entity" ? label : "Title")}
          .computeHelper=${(s: { name: string }) => (s.name === "title" ? titleHelp : entityHelp)}
          @value-changed=${(ev: CustomEvent<{ value: { entity?: string; title?: string } }>) => {
            const { entity, title } = ev.detail.value;
            const next: Record<string, unknown> = {};
            if (fields.includes("entity")) next.entity = entity ?? "";
            if (fields.includes("title")) next.title = title || undefined;
            this._update(next as Partial<C>);
          }}
        ></ha-form>`
      : this._renderFallbackFields(titleHelp, label, domains, fields);
    return html`
      <section>
        ${form}
      </section>
    `;
  }

  /** Plain fields, for when the dashboard's own form isn't loaded (the local test page). */
  protected _renderFallbackFields(
    titleHelp: string,
    label = "Light",
    domains = ["light"],
    fields: ("entity" | "title")[] = ["entity", "title"],
  ): TemplateResult {
    const config = this._config!;
    const lights = Object.keys(this.hass!.states).filter((id) => domains.includes(id.split(".")[0]));
    const entityField = html`
      <label class="field">
        <span>${label}</span>
        <select @change=${(ev: Event) => this._update({ entity: (ev.target as HTMLSelectElement).value } as Partial<C>)}>
          ${lights.map(
            (id) => html`<option value=${id} ?selected=${id === config.entity}>
              ${(this.hass!.states[id].attributes.friendly_name as string | undefined) ?? id}
            </option>`,
          )}
        </select>
      </label>
    `;
    const titleField = html`
      <label class="field">
        <span>Title</span>
        <input
          .value=${config.title ?? ""}
          @change=${(ev: Event) => this._update({ title: (ev.target as HTMLInputElement).value || undefined } as Partial<C>)}
        />
        <small>${titleHelp}</small>
      </label>
    `;
    return html`${fields.map((f) => (f === "entity" ? entityField : titleField))}`;
  }

  protected _renderSegmented<T extends string>(
    title: string,
    value: T,
    options: [T, string][],
    onPick: (value: T) => void,
    help?: string,
  ): TemplateResult {
    return html`
      <section>
        <h2>${title}</h2>
        <div class="segmented" role="group" aria-label=${title}>
          ${options.map(
            ([key, label]) =>
              html`<button aria-pressed=${key === value} @click=${() => onPick(key)}>${label}</button>`,
          )}
        </div>
        ${help ? html`<p class="help">${help}</p>` : nothing}
      </section>
    `;
  }

  /* Shared controls */

  protected _renderToggle(label: string, on: boolean, onChange: (on: boolean) => void): TemplateResult {
    return html`<label class="toggle">
      <input
        type="checkbox"
        role="switch"
        aria-label=${label}
        .checked=${on}
        @change=${(ev: Event) => onChange((ev.target as HTMLInputElement).checked)}
      />
      <span aria-hidden="true"></span>
    </label>`;
  }

  /**
   * The drag handle. Drag it with a pointer, or focus it and use the up and down arrows.
   * Hidden items can't move: only the order of what shows is saved. Turning one on puts it last.
   */
  protected _renderHandle(list: string, order: string[], index: number, label: string, on: boolean): TemplateResult {
    if (!on) return html`<span class="handle" aria-hidden="true">${icon(MDI_DRAG, 20)}</span>`;
    const lastShown = order.length - 1 - [...order].reverse().findIndex((k) => this._isShown(list, k));
    return html`<button
      class="handle"
      aria-label="Move ${label}. Use the up and down arrows."
      @pointerdown=${(ev: PointerEvent) => {
        (ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId);
        this._drag = { list, order: [...order], index, pointerId: ev.pointerId };
        ev.preventDefault();
      }}
      @pointermove=${(ev: PointerEvent) => this._dragMove(ev)}
      @pointerup=${() => this._dragEnd()}
      @pointercancel=${() => (this._drag = undefined)}
      @keydown=${(ev: KeyboardEvent) => {
        const step = ev.key === "ArrowUp" ? -1 : ev.key === "ArrowDown" ? 1 : 0;
        const to = index + step;
        if (!step || to < 0 || to > lastShown) return;
        ev.preventDefault();
        this._commitOrder(list, move(order, index, to));
      }}
    >
      ${icon(MDI_DRAG, 20)}
    </button>`;
  }

  /** While dragging, the list shows the drag's order instead of the config's. */
  protected _order(list: string, order: string[]): string[] {
    return this._drag?.list === list ? this._drag.order : order;
  }

  protected _dragMove(ev: PointerEvent): void {
    const drag = this._drag;
    if (!drag || ev.pointerId !== drag.pointerId) return;
    const rows = [...(this.renderRoot.querySelector(`[data-list="${drag.list}"]`)?.children ?? [])];
    let to = drag.index;
    rows.forEach((row, i) => {
      const box = row.getBoundingClientRect();
      if (ev.clientY > box.top && ev.clientY < box.bottom) to = i;
    });
    // Shown items stay above hidden ones.
    const lastShown = drag.order.length - 1 - [...drag.order].reverse().findIndex((k) => this._isShown(drag.list, k));
    to = Math.min(to, lastShown);
    if (to !== drag.index) this._drag = { ...drag, order: move(drag.order, drag.index, to), index: to };
  }

  protected _dragEnd(): void {
    const drag = this._drag;
    this._drag = undefined;
    if (drag) this._commitOrder(drag.list, drag.order);
  }

  static editorStyles = css`

    :host {
      display: flex;
      flex-direction: column;
      gap: 24px;
      --ed-text: var(--primary-text-color, #26221e);
      --ed-text-2: var(--secondary-text-color, #6a625a);
      --ed-surface: var(--secondary-background-color, #f1eeea);
      --ed-line: var(--divider-color, rgba(38, 34, 30, 0.12));
      /* HomeCore: switches and selected segments are blue in the configuration. */
      --ed-on: #03a9f4;
      color: var(--ed-text);
    }
    section { display: flex; flex-direction: column; gap: 10px; }
    h2 { margin: 0; font-size: 15px; line-height: 20px; font-weight: 600; }
    .heading { display: flex; justify-content: space-between; align-items: baseline; }
    .heading span, .help, .sub { font-size: 12px; line-height: 16px; color: var(--ed-text-2); }
    .help { margin: 0; }
    button { font-family: inherit; color: inherit; cursor: pointer; }
    button:focus-visible, .toggle input:focus-visible + span, input[type="radio"]:focus-visible + .radio {
      outline: 2px solid var(--primary-color, #03a9f4);
      outline-offset: 2px;
    }

    .field { display: flex; flex-direction: column; gap: 6px; font-size: 14px; font-weight: 700; }
    .field select, .field input {
      height: 44px; padding: 0 12px; border-radius: 14px; border: 0; font: inherit; font-weight: 400;
      background: var(--ed-surface); color: var(--ed-text); box-shadow: inset 0 0 0 1px var(--ed-line);
    }
    .field small { font-size: 12px; font-weight: 400; color: var(--ed-text-2); }

    .segmented {
      display: flex; gap: 4px; padding: 4px; border-radius: 99px;
      background: var(--ed-surface); box-shadow: inset 0 0 0 1px var(--ed-line);
    }
    .segmented button {
      flex: 1; height: 36px; border-radius: 99px; border: 0; background: transparent;
      font-size: 14px; font-weight: 500; color: var(--ed-text-2);
    }
    .segmented button[aria-pressed="true"] { background: var(--ed-on); color: #ffffff; font-weight: 600; }

    .list {
      border-radius: 20px; background: transparent; box-shadow: inset 0 0 0 1px var(--ed-line);
      padding: 4px 0; display: flex; flex-direction: column;
    }
    .row + .row { border-top: 1px solid var(--ed-line); }
    .row { display: flex; flex-direction: column; gap: 10px; padding: 8px 14px 8px 4px; }
    .row .line { display: flex; align-items: center; gap: 8px; min-height: 36px; }
    .row .line.pad { padding-left: 10px; }
    label.row { cursor: pointer; }
    .row.off .text, .row.off .orb { opacity: 0.5; }
    .text { flex: 1; min-width: 0; display: flex; flex-direction: column; }
    .name { font-size: 14px; line-height: 18px; font-weight: 600; }
    .list.sub { margin-left: 36px; border-radius: 14px; padding: 0; background: transparent; }
    .list.sub .row { padding: 2px 10px 2px 0; }
    .list.sub .name { font-weight: 500; }
    .orb { width: 28px; height: 28px; border-radius: 99px; flex-shrink: 0; }

    .handle {
      width: 28px; height: 36px; padding: 0; border: 0; background: transparent; color: var(--ed-text-2);
      display: flex; align-items: center; justify-content: center; touch-action: none; cursor: grab;
    }
    .handle:active { cursor: grabbing; }
    span.handle { opacity: 0.35; cursor: default; }


    .default {
      height: 32px; padding: 0 10px 0 7px; border-radius: 99px; border: 0; background: #ffd98c; color: #26221e;
      font-size: 12px; font-weight: 700; display: flex; align-items: center; gap: 4px; cursor: default;
    }
    .star {
      width: 36px; height: 36px; border-radius: 99px; border: 0; padding: 0; background: transparent;
      color: var(--ed-text-2); display: flex; align-items: center; justify-content: center;
    }

    .toggle { display: flex; cursor: pointer; position: relative; }
    .toggle input, input[type="radio"] { position: absolute; opacity: 0; width: 1px; height: 1px; margin: 0; }
    .toggle span {
      width: 40px; height: 24px; border-radius: 99px; position: relative; flex-shrink: 0;
      background: var(--ed-line); transition: background 0.15s;
    }
    .toggle span::after {
      content: ""; position: absolute; top: 3px; left: 3px; width: 18px; height: 18px; border-radius: 99px;
      background: #ffffff; transition: left 0.15s; box-shadow: 0 1px 2px rgba(0, 0, 0, 0.2);
    }
    .toggle input:checked + span { background: var(--ed-on); }
    .toggle input:checked + span::after { left: 19px; }

    .radio {
      width: 20px; height: 20px; border-radius: 99px; box-sizing: border-box; flex-shrink: 0;
      box-shadow: inset 0 0 0 2px var(--ed-text-2);
    }
    input[type="radio"]:checked + .radio { box-shadow: inset 0 0 0 6px var(--ed-on); }
  `;
}

export const sameList = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x, i) => x === b[i]);

export const move = <T>(list: T[], from: number, to: number): T[] => {
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
};
