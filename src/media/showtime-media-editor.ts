import { css, html, nothing, type TemplateResult } from "lit";
import { defineOnce } from "../shared/define";
import { ShowtimeEditorBase } from "../shared/editor-base";
import { icon } from "../shared/header";
import { MDI_CLOSE, MDI_PLUS } from "../shared/icons";
import type { ThemeMode } from "../shared/theme";
import {
  COLORS,
  kindLabel,
  MAX_PLAYLISTS,
  type MediaColor,
  type MediaConfig,
  type MediaItem,
  type Spinner,
  SPINNERS,
} from "./media";

/** What Home Assistant's media selector reports when something is picked. */
interface PickedMedia {
  media_content_id?: string;
  media_content_type?: string;
  metadata?: { title?: string; media_class?: string };
}

@defineOnce("showtime-media-editor")
export class ShowtimeMediaEditor extends ShowtimeEditorBase<MediaConfig> {
  protected _isShown(): boolean {
    return true;
  }

  protected _commitOrder(list: string, order: string[]): void {
    if (list !== "playlists") return;
    const items = this._config?.playlists ?? [];
    this._update({ playlists: order.map((id) => items.find((p) => p.media_content_id === id)!) });
  }

  protected render() {
    if (!this._config || !this.hass) return nothing;
    const config = this._config;
    return html`
      ${this._renderEntity("Shown when nothing plays. Leave it empty for “Nothing playing”.", "Media player", [
        "media_player",
      ])}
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
        "Small shows the cover, the track and the play button, with a mute button next to it.",
      )}
      ${this._renderControls()} ${this._renderPlaylists()} ${this._renderSpinner()} ${this._renderColor()}
    `;
  }

  private _renderControls(): TemplateResult {
    const config = this._config!;
    const row = (name: string, sub: string, on: boolean, key: "show_skip" | "show_volume" | "show_playlist") =>
      html`<label class="row">
        <span class="line pad">
          <span class="text"><span class="name">${name}</span><span class="sub">${sub}</span></span>
          ${this._renderToggle(name, on, (next) => this._update({ [key]: next ? undefined : false }))}
        </span>
      </label>`;
    return html`<section>
      <h2>Controls</h2>
      <div class="list">
        ${row("Previous and next", "Skip buttons around play", config.show_skip !== false, "show_skip")}
        ${row("Volume", "Slider with a mute button", config.show_volume !== false, "show_volume")}
        ${row("Playlist", "Pick what plays from the card", config.show_playlist !== false, "show_playlist")}
      </div>
    </section>`;
  }

  private _renderPlaylists(): TemplateResult {
    const items = this._config!.playlists ?? [];
    const ids = items.map((p) => p.media_content_id);
    const order = this._order("playlists", ids);
    const full = items.length >= MAX_PLAYLISTS;
    return html`<section>
      <div class="heading"><h2>Playlists</h2><span>Up to ${MAX_PLAYLISTS}</span></div>
      ${items.length
        ? html`<div class="list" data-list="playlists">
            ${order.map((id, index) => {
              const item = items.find((p) => p.media_content_id === id)!;
              return html`<div class="row">
                <span class="line">
                  ${this._renderHandle("playlists", order, index, item.title, true)}
                  <span class="text">
                    <span class="name">${item.title}</span>
                    <span class="sub">${kindLabel(item.media_class)}</span>
                  </span>
                  <button class="star" aria-label="Remove ${item.title}" @click=${() => this._remove(id)}>
                    ${icon(MDI_CLOSE, 20)}
                  </button>
                </span>
              </div>`;
            })}
          </div>`
        : nothing}
      <button class="add-media" ?disabled=${full || !this._config!.entity} @click=${() => this._pickMedia()}>
        ${icon(MDI_PLUS, 20)}Add from media
      </button>
      ${this._pickerMissing
        ? html`<p class="help warn">The media browser isn't available here. Add playlists in YAML instead.</p>`
        : nothing}
      <p class="help">
        Opens the Home Assistant media browser to pick playlists, albums or folders. They show in the card's
        picker in this order. Play on an idle player starts the first one.
      </p>
      ${this._renderMediaSelector()}
    </section>`;
  }

  private _pickerMissing = false;

  /**
   * Home Assistant's own media selector, kept out of sight: "Add from media" asks it to open the
   * media browser, and what is picked there comes back as its value.
   */
  private _renderMediaSelector(): TemplateResult | typeof nothing {
    if (!customElements.get("ha-selector")) return nothing;
    return html`<ha-selector
      class="media-selector"
      .hass=${this.hass}
      .selector=${{ media: {} }}
      .value=${{ entity_id: this._config!.entity }}
      @value-changed=${(ev: CustomEvent<{ value: PickedMedia }>) => {
        ev.stopPropagation();
        this._add(ev.detail.value);
      }}
    ></ha-selector>`;
  }

  private _pickMedia(): void {
    const inner = this.renderRoot
      .querySelector("ha-selector.media-selector")
      ?.shadowRoot?.querySelector("ha-selector-media") as (HTMLElement & { _pickMedia?: () => void }) | null;
    if (!inner?._pickMedia) {
      this._pickerMissing = true;
      this.requestUpdate();
      return;
    }
    inner._pickMedia();
  }

  private _add(picked: PickedMedia): void {
    if (!picked.media_content_id || !picked.media_content_type) return;
    const items = this._config!.playlists ?? [];
    if (items.some((p) => p.media_content_id === picked.media_content_id) || items.length >= MAX_PLAYLISTS) return;
    const item: MediaItem = {
      media_content_id: picked.media_content_id,
      media_content_type: picked.media_content_type,
      title: picked.metadata?.title || picked.media_content_id,
      ...(picked.metadata?.media_class ? { media_class: picked.metadata.media_class } : {}),
    };
    this._update({ playlists: [...items, item] });
    // Leave the selector ready for the next pick.
    this.requestUpdate();
  }

  private _remove(id: string): void {
    const next = (this._config!.playlists ?? []).filter((p) => p.media_content_id !== id);
    this._update({ playlists: next.length ? next : undefined });
  }

  private _renderSpinner(): TemplateResult {
    const current = this._config!.spinner ?? "record";
    return html`<section>
      <h2>Spinner</h2>
      <div class="tiles" role="group" aria-label="Spinner">
        ${SPINNERS.map(
          ([key, label]) => html`<button
            aria-pressed=${key === current ? "true" : "false"}
            @click=${() => this._update({ spinner: key === "record" ? undefined : (key as Spinner) })}
          >
            <span class="tile-art ${key}" aria-hidden="true"></span>
            <span class="tile-label">${label}</span>
          </button>`,
        )}
      </div>
      <p class="help">Spins while music plays, next to the equalizer. Stops when paused.</p>
    </section>`;
  }

  private _renderColor(): TemplateResult {
    const current = this._config!.color ?? "cover";
    return html`<section>
      <h2>Color</h2>
      <div class="colors" role="group" aria-label="Color">
        ${COLORS.map(
          ([key, label, [a, b]]) => html`<button
            aria-pressed=${key === current ? "true" : "false"}
            aria-label=${label}
            @click=${() => this._update({ color: key === "cover" ? undefined : (key as MediaColor) })}
          >
            <span class="swatch" style="background:linear-gradient(135deg, ${a}, ${b})"></span>
            <span class="tile-label">${label}</span>
          </button>`,
        )}
      </div>
      <p class="help">Used for the glow, the equalizer and the spinner. From the cover follows the album art.</p>
    </section>`;
  }

  static styles = [
    ShowtimeEditorBase.editorStyles,
    css`
      .media-selector { display: none; }
      .add-media {
        height: 44px; border-radius: 99px; border: 0; background: var(--ed-text); color: var(--card-background-color, #fbf9f6);
        font-size: 14px; font-weight: 700; display: flex; align-items: center; justify-content: center; gap: 6px;
      }
      .add-media:disabled { opacity: 0.5; cursor: default; }
      .warn { color: var(--warning-color, #b45309); }

      .tiles { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
      .colors { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 8px; }
      .tiles button, .colors button {
        border: 0; padding: 0; background: none; display: flex; flex-direction: column; gap: 6px; text-align: start; min-width: 0;
      }
      .tile-label { font-size: 12px; font-weight: 500; padding-left: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      button[aria-pressed="true"] .tile-label { font-weight: 700; }
      .tile-art, .swatch { border-radius: 14px; box-shadow: inset 0 0 0 1px var(--ed-line); }
      .tile-art { height: 64px; background-color: #141414; background-repeat: no-repeat; background-position: center; }
      .swatch { height: 40px; }
      button[aria-pressed="true"] .tile-art,
      button[aria-pressed="true"] .swatch {
        box-shadow: 0 0 0 2px var(--card-background-color, #fbf9f6), 0 0 0 4px var(--ed-on);
      }
      .tile-art.record {
        background-image:
          radial-gradient(circle, #0a0a0a 0 2px, rgba(0, 0, 0, 0) 2.5px),
          radial-gradient(circle, #ff7a00 0 9px, rgba(0, 0, 0, 0) 9.5px),
          radial-gradient(circle, rgba(0, 0, 0, 0) 0 20px, #141414 20.5px),
          repeating-radial-gradient(circle, #1e1e1e 0 2px, #0a0a0a 2px 4px);
      }
      .tile-art.cd {
        background-image:
          radial-gradient(circle, #141414 0 4px, rgba(255, 255, 255, 0.55) 4px 6px, rgba(0, 0, 0, 0) 6.5px),
          radial-gradient(circle, rgba(0, 0, 0, 0) 0 20px, #141414 20.5px),
          conic-gradient(from 30deg, #e8e8f0, #2f6bff, #f5f5fa, #7de3ff, #dadae6, #2f6bff, #f5f5fa, #7de3ff, #e8e8f0);
      }
      .tile-art.disco {
        background-image:
          radial-gradient(circle at 44% 40%, rgba(255, 255, 255, 0.9) 0 2px, rgba(255, 255, 255, 0) 6px),
          radial-gradient(circle, rgba(0, 0, 0, 0) 0 20px, #141414 20.5px),
          repeating-linear-gradient(0deg, rgba(0, 0, 0, 0.35) 0 1px, transparent 1px 6px),
          repeating-linear-gradient(90deg, rgba(0, 0, 0, 0.35) 0 1px, transparent 1px 6px),
          conic-gradient(from 0deg, #c9ccd6, #ffffff, #7b2ff7, #9ea3b0, #ffffff, #ff5cd6, #c9ccd6);
      }
      .tile-art.cassette {
        background-image:
          radial-gradient(circle at 38% 56%, #0a0a0a 0 2px, #d9d9d9 2.5px 6px, rgba(0, 0, 0, 0) 6.5px),
          radial-gradient(circle at 62% 56%, #0a0a0a 0 2px, #d9d9d9 2.5px 6px, rgba(0, 0, 0, 0) 6.5px),
          linear-gradient(90deg, #ff7a00, #ffd60a),
          linear-gradient(#2a2a2a, #2a2a2a),
          linear-gradient(#1a1a1a, #1a1a1a);
        background-size: 100% 100%, 100% 100%, 44px 4px, 44px 16px, 56px 36px;
        background-position: center, center, center calc(50% - 10px), center calc(50% + 4px), center;
      }
    `,
  ];
}
