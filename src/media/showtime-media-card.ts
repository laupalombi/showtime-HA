import { css, html, nothing, type PropertyValues, type TemplateResult } from "lit";
import { state } from "lit/decorators.js";
import { ShowtimeBaseCard } from "../shared/base-card";
import type { Triad } from "../shared/colors";
import { defineOnce } from "../shared/define";
import type { HassEntity } from "../shared/ha-types";
import { headerStyles, icon, renderHeader } from "../shared/header";
import {
  MDI_CHECK,
  MDI_CHEVRON_DOWN,
  MDI_PAUSE,
  MDI_PLAY,
  MDI_PLAYLIST_MUSIC,
  MDI_SKIP_NEXT,
  MDI_SKIP_PREVIOUS,
  MDI_SPEAKER,
  MDI_VOLUME_HIGH,
  MDI_VOLUME_OFF,
} from "../shared/icons";
import { performStyles } from "../shared/perform";
import { OFF_GLOW, withAlpha } from "../shared/theme";
import {
  COLORS,
  coverColors,
  FEATURE,
  isUnavailable,
  kindLabel,
  type MediaConfig,
  type MediaItem,
  supports,
} from "./media";
import "./showtime-media-editor";

const BARS = 10;

/**
 * One media player, Showtime style: the cover spins as a record (or a CD, a disco ball,
 * a cassette) and an equalizer bounces while it plays. Play/pause, skip, volume with mute,
 * and a playlist picker with items picked in the configuration.
 */
@defineOnce("showtime-media-card")
export class ShowtimeMediaCard extends ShowtimeBaseCard<MediaConfig> {
  protected entityNoun = "media player";

  /** Colors read from the current cover, for the "From the cover" option. */
  @state() private _cover?: [string, string];
  private _coverUrl?: string;
  @state() private _listOpen = false;
  /** The volume while the slider is dragged, before it is sent. */
  @state() private _dragVolume?: number;
  /** What this screen last started from the picker, when the player doesn't say. */
  @state() private _picked?: string;

  static getConfigElement(): HTMLElement {
    return document.createElement("showtime-media-editor");
  }

  static getStubConfig(hass: { states: Record<string, unknown> }): Partial<MediaConfig> {
    const entity = Object.keys(hass.states).find((id) => id.startsWith("media_player.")) ?? "";
    return { entity };
  }

  getCardSize(): number {
    return this.config?.size === "small" ? 2 : 7;
  }

  /** Fills the section; users can make it narrower, down to half a section. */
  getGridOptions() {
    return { columns: 12, min_columns: 6, rows: "auto" };
  }

  setConfig(config: MediaConfig): void {
    if (config.entity && !config.entity.startsWith("media_player.")) throw new Error("Choose a media player");
    super.setConfig(config);
  }

  protected willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (!changed.has("hass") && !changed.has("config")) return;
    const url = this.coverUrl;
    if ((this.config?.color ?? "cover") !== "cover" || url === this._coverUrl) return;
    this._coverUrl = url;
    if (!url) {
      this._cover = undefined;
      return;
    }
    coverColors(url).then((colors) => {
      if (this._coverUrl === url) this._cover = colors;
    });
  }

  private get coverUrl(): string | undefined {
    const attrs = this.stateObj?.attributes;
    return (attrs?.entity_picture_local as string | undefined) ?? (attrs?.entity_picture as string | undefined);
  }

  /* State */

  private get colors(): [string, string] {
    const key = this.config?.color ?? "cover";
    if (key === "cover" && this._cover) return this._cover;
    return COLORS.find(([k]) => k === key)![2];
  }

  private get playing() {
    return this.stateObj?.state === "playing";
  }

  private get paused() {
    return this.stateObj?.state === "paused";
  }

  /** Something is loaded: a track is playing or paused. */
  private get active() {
    return this.playing || this.paused;
  }

  private get playlists(): MediaItem[] {
    return this.config?.playlists ?? [];
  }

  /** The picker's current item: what the player says it plays, or what this screen last started. */
  private get currentItem(): MediaItem | undefined {
    const list = this.playlists;
    const playlist = this.stateObj?.attributes.media_playlist as string | undefined;
    return (
      (playlist && list.find((p) => p.title.toLowerCase() === playlist.toLowerCase())) ||
      list.find((p) => p.media_content_id === this._picked) ||
      list[0]
    );
  }

  private get volume(): number {
    if (this._dragVolume !== undefined) return this._dragVolume;
    return Math.round(((this.stateObj?.attributes.volume_level as number | undefined) ?? 0) * 100);
  }

  private get muted(): boolean {
    return Boolean(this.stateObj?.attributes.is_volume_muted);
  }

  /* Actions */

  private call(service: string, data?: Record<string, unknown>): void {
    this.hass!.callService("media_player", service, data, { entity_id: this.config!.entity });
  }

  private playPause(): void {
    if (this.playing) return this.call(supports(this.stateObj!, FEATURE.PAUSE) ? "media_pause" : "media_stop");
    if (this.paused || !this.playlists.length) return this.call("media_play");
    this.playItem(this.currentItem!);
  }

  private playItem(item: MediaItem): void {
    this._picked = item.media_content_id;
    this._listOpen = false;
    this.call("play_media", { media_content_id: item.media_content_id, media_content_type: item.media_content_type });
  }

  private setVolume(percent: number): void {
    const value = Math.min(100, Math.max(0, Math.round(percent)));
    this._dragVolume = undefined;
    this.call("volume_set", { volume_level: value / 100 });
    if (this.muted && value > 0) this.call("volume_mute", { is_volume_muted: false });
  }

  private toggleMute(): void {
    this.call("volume_mute", { is_volume_muted: !this.muted });
  }

  /* Volume slider */

  private volumeAt(ev: PointerEvent): number {
    const box = (ev.currentTarget as HTMLElement).getBoundingClientRect();
    const x = getComputedStyle(this).direction === "rtl" ? box.right - ev.clientX : ev.clientX - box.left;
    return Math.min(100, Math.max(0, Math.round((x / box.width) * 100)));
  }

  private onVolumeDown(ev: PointerEvent): void {
    (ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId);
    this._dragVolume = this.volumeAt(ev);
  }

  private onVolumeMove(ev: PointerEvent): void {
    if (this._dragVolume !== undefined) this._dragVolume = this.volumeAt(ev);
  }

  private onVolumeUp(): void {
    if (this._dragVolume !== undefined) this.setVolume(this._dragVolume);
  }

  private onVolumeKey(ev: KeyboardEvent): void {
    const steps: Record<string, number> = { ArrowRight: 5, ArrowUp: 5, ArrowLeft: -5, ArrowDown: -5, PageUp: 10, PageDown: -10 };
    let next: number | undefined;
    if (ev.key in steps) next = this.volume + steps[ev.key];
    else if (ev.key === "Home") next = 0;
    else if (ev.key === "End") next = 100;
    if (next === undefined) return;
    ev.preventDefault();
    this.setVolume(next);
  }

  /* Rendering */

  protected glowColors(): Triad {
    const stateObj = this.stateObj;
    if (!stateObj || isUnavailable(stateObj) || stateObj.state === "off") return OFF_GLOW;
    const [a, b] = this.colors;
    return [a, b, a];
  }

  protected renderContent(stateObj: HassEntity): TemplateResult {
    const [a, b] = this.colors;
    const style = `--c1:${a};--c2:${b};--c1-glow:${withAlpha(a, 0.6)}`;
    return html`<div class="media ${this.playing ? "playing" : ""}" style=${style}>
      ${this.config?.size === "small" ? this.renderSmall(stateObj) : this.renderLarge(stateObj)}
    </div>`;
  }

  private statusPill(stateObj: HassEntity): TemplateResult {
    const dark = this.hasAttribute("dark");
    const [label, color]: [string, string] = this.playing
      ? ["Playing", dark ? "#39D353" : "#1F9D4A"]
      : this.paused
        ? ["Paused", dark ? "#969696" : "#57534E"]
        : isUnavailable(stateObj)
          ? ["Unavailable", "#9A9A9A"]
          : stateObj.state === "off"
            ? ["Off", "#9A9A9A"]
            : ["Idle", "#9A9A9A"];
    return html`<span class="status" role="status"
      ><span class="lamp" style="background:${color};box-shadow:0 0 10px ${color}"></span>${label}</span
    >`;
  }

  /** The track, or what pressing play will do. */
  private get track(): { title: string; sub: string } {
    const attrs = this.stateObj!.attributes;
    if (this.active) {
      const title = (attrs.media_title as string | undefined) ?? this.config?.title ?? "Playing";
      const artist = (attrs.media_artist as string | undefined) ?? (attrs.media_album_name as string | undefined);
      const from = (attrs.media_playlist as string | undefined) ?? (this.playlists.length ? this.currentItem?.title : undefined);
      return { title, sub: [artist, from].filter(Boolean).join(" · ") };
    }
    const next = this.playlists.length ? this.currentItem : undefined;
    return {
      title: this.config?.title || "Nothing playing",
      sub: next ? `Play starts ${next.title}` : isUnavailable(this.stateObj!) ? "The player is unavailable" : "",
    };
  }

  private renderSpinner(small: boolean): TemplateResult {
    const spinner = this.config?.spinner ?? "record";
    const cover = this.coverUrl;
    const art = cover ? `background-image:url("${cover}")` : "";
    const cls = `spinner ${spinner} ${small ? "small" : ""}`;
    switch (spinner) {
      case "cd":
        return html`<span class=${cls} aria-hidden="true"><span class="spin cd-disc"></span><span class="hole"></span></span>`;
      case "disco":
        return html`<span class=${cls} aria-hidden="true"><span class="spin facets"></span><span class="shine"></span></span>`;
      case "cassette":
        return html`<span class=${cls} aria-hidden="true">
          <span class="tape-label"></span>
          <span class="window"><span class="reel spin"></span><span class="reel spin"></span></span>
        </span>`;
      default:
        return html`<span class=${cls} aria-hidden="true">
          <span class="spin grooves"><span class="label" style=${art}><span class="hole"></span></span></span>
        </span>`;
    }
  }

  private renderEq(small: boolean): TemplateResult {
    return html`<span class="eq ${small ? "small" : ""}" aria-hidden="true">
      ${Array.from({ length: small ? 5 : BARS }, () => html`<span></span>`)}
    </span>`;
  }

  private renderPlayButton(stateObj: HassEntity, small: boolean): TemplateResult {
    const disabled = isUnavailable(stateObj);
    return html`<button
      class="play ${small ? "small" : ""}"
      aria-label=${this.playing ? "Pause" : "Play"}
      ?disabled=${disabled}
      @click=${() => this.playPause()}
    >
      ${icon(this.playing ? MDI_PAUSE : MDI_PLAY, small ? 28 : 34)}
    </button>`;
  }

  private renderMute(small: boolean): TemplateResult {
    const muted = this.muted;
    return html`<button
      class="mute ${small ? "small" : ""}"
      aria-label=${muted ? "Unmute" : "Mute"}
      aria-pressed=${muted ? "true" : "false"}
      ?disabled=${!supports(this.stateObj!, FEATURE.VOLUME_MUTE)}
      @click=${() => this.toggleMute()}
    >
      ${icon(muted ? MDI_VOLUME_OFF : MDI_VOLUME_HIGH, small ? 20 : 22)}
    </button>`;
  }

  private renderLarge(stateObj: HassEntity): TemplateResult {
    const config = this.config!;
    const track = this.track;
    const skip = config.show_skip !== false;
    const canSkip = this.active;
    return html`
      ${renderHeader(this.hass!, stateObj, { icon: MDI_SPEAKER, end: this.statusPill(stateObj) })}
      <div class="now">
        ${this.renderSpinner(false)}
        <div class="track">
          <h1 class="one-line">${track.title}</h1>
          ${track.sub ? html`<span class="sub">${track.sub}</span>` : nothing}
          ${this.renderEq(false)}
        </div>
      </div>
      <div class="transport">
        ${skip
          ? html`<button
              class="skip"
              aria-label="Previous"
              ?disabled=${!canSkip || !supports(stateObj, FEATURE.PREVIOUS)}
              @click=${() => this.call("media_previous_track")}
            >
              ${icon(MDI_SKIP_PREVIOUS, 26)}
            </button>`
          : nothing}
        ${this.renderPlayButton(stateObj, false)}
        ${skip
          ? html`<button
              class="skip"
              aria-label="Next"
              ?disabled=${!canSkip || !supports(stateObj, FEATURE.NEXT)}
              @click=${() => this.call("media_next_track")}
            >
              ${icon(MDI_SKIP_NEXT, 26)}
            </button>`
          : nothing}
      </div>
      ${config.show_volume !== false ? this.renderVolume(stateObj) : nothing}
      ${config.show_playlist !== false && this.playlists.length ? this.renderPicker() : nothing}
    `;
  }

  private renderVolume(stateObj: HassEntity): TemplateResult {
    const volume = this.volume;
    const muted = this.muted;
    const canSet = supports(stateObj, FEATURE.VOLUME_SET) && !isUnavailable(stateObj);
    return html`<div class="volume-row">
      <div
        class="volume ${muted ? "muted" : ""}"
        role="slider"
        aria-label="Volume"
        aria-valuemin="0"
        aria-valuemax="100"
        aria-valuenow=${volume}
        aria-valuetext=${muted ? `Muted, ${volume}%` : `${volume}%`}
        aria-disabled=${canSet ? "false" : "true"}
        tabindex=${canSet ? "0" : "-1"}
        @pointerdown=${(ev: PointerEvent) => canSet && this.onVolumeDown(ev)}
        @pointermove=${(ev: PointerEvent) => this.onVolumeMove(ev)}
        @pointerup=${() => this.onVolumeUp()}
        @pointercancel=${() => (this._dragVolume = undefined)}
        @keydown=${(ev: KeyboardEvent) => canSet && this.onVolumeKey(ev)}
        style="--v:${volume}%"
      >
        <div class="fill"></div>
        <div class="knob"></div>
        <div class="volume-label">${icon(muted ? MDI_VOLUME_OFF : MDI_VOLUME_HIGH, 18)}${muted ? "Muted" : `${volume}%`}</div>
      </div>
      ${this.renderMute(false)}
    </div>`;
  }

  private renderPicker(): TemplateResult {
    const current = this.currentItem!;
    const open = this._listOpen;
    return html`<div class="picker">
      <button
        class="picker-button"
        aria-haspopup="listbox"
        aria-expanded=${open ? "true" : "false"}
        @click=${() => (this._listOpen = !open)}
      >
        <span class="picker-icon">${icon(MDI_PLAYLIST_MUSIC, 22)}</span>
        <span class="picker-text">
          <span class="picker-label">Playlist</span>
          <span class="picker-value">${current.title}</span>
        </span>
        <span class="chevron ${open ? "open" : ""}">${icon(MDI_CHEVRON_DOWN, 22)}</span>
      </button>
      ${open
        ? html`<div
            class="list"
            role="listbox"
            aria-label="Playlists"
            @keydown=${(ev: KeyboardEvent) => this.onListKey(ev)}
          >
            ${this.playlists.map((item) => {
              const selected = item.media_content_id === current.media_content_id;
              return html`<button
                class="option"
                role="option"
                aria-selected=${selected ? "true" : "false"}
                @click=${() => this.playItem(item)}
              >
                <span class="option-text">
                  <span class="option-name">${item.title}</span>
                  <span class="option-kind">${kindLabel(item.media_class)}</span>
                </span>
                ${selected ? icon(MDI_CHECK, 20) : nothing}
              </button>`;
            })}
          </div>`
        : nothing}
    </div>`;
  }

  private onListKey(ev: KeyboardEvent): void {
    const options = [...this.renderRoot.querySelectorAll<HTMLElement>(".option")];
    const i = options.indexOf(this.renderRoot.querySelector<HTMLElement>(".option:focus") ?? options[0]);
    if (ev.key === "Escape") {
      this._listOpen = false;
      this.renderRoot.querySelector<HTMLElement>(".picker-button")?.focus();
    } else if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
      ev.preventDefault();
      options[(i + (ev.key === "ArrowDown" ? 1 : -1) + options.length) % options.length]?.focus();
    }
  }

  protected updated(changed: PropertyValues): void {
    super.updated(changed);
    // Opening the list moves focus to the current item.
    if (changed.has("_listOpen") && this._listOpen) {
      this.renderRoot.querySelector<HTMLElement>('.option[aria-selected="true"]')?.focus();
    }
  }

  private renderSmall(stateObj: HassEntity): TemplateResult {
    const track = this.track;
    const name = (stateObj.attributes.friendly_name as string | undefined) ?? stateObj.entity_id;
    const state = this.playing ? "Playing" : this.paused ? "Paused" : isUnavailable(stateObj) ? "Unavailable" : stateObj.state === "off" ? "Off" : "Idle";
    const artist = (stateObj.attributes.media_artist as string | undefined) ?? "";
    const sub = this.active ? [artist, `${this.volume}%`].filter(Boolean).join(" · ") : track.sub;
    return html`<div class="small-row">
      ${this.renderSpinner(true)}
      <div class="small-text">
        <span class="small-status">${name} · ${state}${this.renderEq(true)}</span>
        <span class="small-title">${track.title}</span>
        ${sub ? html`<span class="small-sub">${sub}</span>` : nothing}
      </div>
      ${this.config?.show_volume !== false ? this.renderMute(true) : nothing}
      ${this.renderPlayButton(stateObj, true)}
    </div>`;
  }

  static styles = [
    ...ShowtimeBaseCard.baseStyles,
    headerStyles,
    performStyles,
    css`
      .media { display: contents; }
      .status {
        height: 30px; box-sizing: border-box; padding: 0 12px 0 10px; border-radius: 99px; flex-shrink: 0;
        background: var(--st-surface); box-shadow: inset 0 0 0 1px var(--st-line);
        display: flex; align-items: center; gap: 7px; font-size: 12px; font-weight: 700; white-space: nowrap;
      }
      .lamp { width: 8px; height: 8px; border-radius: 99px; }

      .now { display: flex; align-items: center; gap: 16px; }
      .track { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
      h1.one-line {
        font-size: 22px; line-height: 26px; font-weight: 500; letter-spacing: -0.02em;
        white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
      }
      .sub { font-size: 13px; font-weight: 600; color: var(--st-text-2); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

      /* Spinners. They turn while playing, hold their angle when paused, and stay still with
         reduced motion. */
      @keyframes st-spin { to { transform: rotate(360deg); } }
      .spin { animation: st-spin 5s linear infinite; animation-play-state: paused; }
      .media.playing .spin { animation-play-state: running; }
      .spinner { position: relative; flex-shrink: 0; width: 84px; height: 84px; border-radius: 99px; }
      .spinner.small { width: 48px; height: 48px; }
      .spinner > .spin { position: absolute; inset: 0; border-radius: 99px; }
      .grooves {
        display: flex; align-items: center; justify-content: center;
        background:
          conic-gradient(from 20deg, rgba(255, 255, 255, 0) 0deg, rgba(255, 255, 255, 0.16) 25deg, rgba(255, 255, 255, 0) 55deg,
            rgba(255, 255, 255, 0) 180deg, rgba(255, 255, 255, 0.12) 205deg, rgba(255, 255, 255, 0) 235deg),
          repeating-radial-gradient(circle, #161616 0 2px, #0a0a0a 2px 4px);
        box-shadow: 0 8px 18px -8px rgba(0, 0, 0, 0.6), inset 0 0 0 1px rgba(255, 255, 255, 0.08);
      }
      .label {
        width: 42%; height: 42%; border-radius: 99px; display: flex; align-items: center; justify-content: center;
        background: conic-gradient(from 0deg, var(--c1), var(--c2), var(--c1)); background-size: cover; background-position: center;
      }
      .hole { width: 5px; height: 5px; border-radius: 99px; background: #0a0a0a; }
      .spinner.small .hole { width: 4px; height: 4px; }
      .cd-disc {
        background:
          radial-gradient(circle, rgba(0, 0, 0, 0) 0 16%, rgba(255, 255, 255, 0.55) 16% 20%, rgba(0, 0, 0, 0) 21%),
          conic-gradient(from 30deg, #e8e8f0, var(--c1), #f5f5fa, var(--c2), #dadae6, var(--c1), #f5f5fa, var(--c2), #e8e8f0);
        box-shadow: 0 8px 18px -8px rgba(0, 0, 0, 0.5), inset 0 0 0 1px rgba(255, 255, 255, 0.4);
      }
      .cd .hole { position: absolute; top: 50%; left: 50%; width: 14%; height: 14%; transform: translate(-50%, -50%); background: var(--st-base); }
      .disco { overflow: hidden; box-shadow: 0 0 24px -4px var(--c1-glow), 0 8px 18px -8px rgba(0, 0, 0, 0.5); }
      .disco > .facets {
        inset: -30%; border-radius: 0;
        background:
          repeating-linear-gradient(0deg, rgba(0, 0, 0, 0.35) 0 1px, transparent 1px 8px),
          repeating-linear-gradient(90deg, rgba(0, 0, 0, 0.35) 0 1px, transparent 1px 8px),
          conic-gradient(from 0deg, #c9ccd6, #ffffff, var(--c1), #9ea3b0, #ffffff, var(--c2), #c9ccd6);
      }
      .shine {
        position: absolute; inset: 0; border-radius: 99px;
        background:
          radial-gradient(circle at 32% 28%, rgba(255, 255, 255, 0.9) 0 6%, rgba(255, 255, 255, 0) 30%),
          radial-gradient(circle at 50% 50%, rgba(0, 0, 0, 0) 55%, rgba(0, 0, 0, 0.45) 100%);
      }
      .spinner.cassette {
        width: 92px; height: 58px; border-radius: 9px; box-sizing: border-box; padding: 6px;
        background: #1a1a1a; box-shadow: 0 8px 18px -8px rgba(0, 0, 0, 0.5), inset 0 0 0 1px rgba(255, 255, 255, 0.1);
        display: flex; flex-direction: column; gap: 4px;
      }
      .spinner.cassette.small { width: 56px; height: 36px; padding: 4px; gap: 3px; border-radius: 7px; }
      .tape-label { height: 6px; border-radius: 3px; background: linear-gradient(90deg, var(--c1), var(--c2)); flex-shrink: 0; }
      .spinner.small .tape-label { height: 4px; }
      .window { flex: 1; border-radius: 6px; background: #2a2a2a; display: flex; align-items: center; justify-content: space-around; }
      .reel {
        width: 20px; height: 20px; border-radius: 99px; animation-duration: 2.2s;
        background:
          radial-gradient(circle, #0a0a0a 0 22%, rgba(0, 0, 0, 0) 23%),
          conic-gradient(#fff 0 20deg, #d9d9d9 20deg 60deg, #fff 60deg 80deg, #d9d9d9 80deg 120deg, #fff 120deg 140deg,
            #d9d9d9 140deg 180deg, #fff 180deg 200deg, #d9d9d9 200deg 240deg, #fff 240deg 260deg, #d9d9d9 260deg 300deg,
            #fff 300deg 320deg, #d9d9d9 320deg 360deg);
      }
      .spinner.small .reel { width: 12px; height: 12px; }

      /* Equalizer: bounces while playing, flat bars otherwise. */
      @keyframes st-eq { 0% { transform: scaleY(0.2); } 100% { transform: scaleY(1); } }
      .eq { display: flex; align-items: flex-end; gap: 4px; height: 26px; margin-top: 8px; }
      .eq span {
        width: 4px; height: 100%; border-radius: 99px; transform-origin: bottom; transform: scaleY(0.15);
        background: linear-gradient(180deg, var(--c2), var(--c1));
      }
      .media.playing .eq span { animation: st-eq 0.8s ease-in-out infinite alternate; }
      .media.playing .eq span:nth-child(2) { animation-duration: 0.55s; animation-delay: -0.2s; }
      .media.playing .eq span:nth-child(3) { animation-duration: 0.95s; animation-delay: -0.5s; }
      .media.playing .eq span:nth-child(4) { animation-duration: 0.65s; animation-delay: -0.1s; }
      .media.playing .eq span:nth-child(5) { animation-duration: 0.85s; animation-delay: -0.35s; }
      .media.playing .eq span:nth-child(6) { animation-duration: 0.6s; animation-delay: -0.6s; }
      .media.playing .eq span:nth-child(7) { animation-duration: 0.75s; animation-delay: -0.25s; }
      .media.playing .eq span:nth-child(8) { animation-duration: 0.5s; animation-delay: -0.4s; }
      .media.playing .eq span:nth-child(9) { animation-duration: 0.9s; animation-delay: -0.15s; }
      .media.playing .eq span:nth-child(10) { animation-duration: 0.7s; animation-delay: -0.55s; }
      .eq.small { height: 10px; gap: 2px; margin: 0; }
      .eq.small span { width: 2px; }
      @media (prefers-reduced-motion: reduce) {
        .spin, .media.playing .eq span { animation: none; }
        .media.playing .eq span { transform: scaleY(0.6); }
      }

      button:disabled { opacity: 0.4; cursor: default; }
      .transport { display: flex; align-items: center; justify-content: center; gap: 20px; }
      .skip, .mute {
        width: 48px; height: 48px; border-radius: 99px; border: 0; padding: 0; flex-shrink: 0;
        background: var(--st-surface); box-shadow: inset 0 0 0 1px var(--st-line);
        display: flex; align-items: center; justify-content: center;
      }
      .play {
        width: 64px; height: 64px; border-radius: 99px; border: 0; padding: 0; flex-shrink: 0;
        background: var(--st-accent); color: var(--st-on-accent); box-shadow: var(--st-accent-glow);
        display: flex; align-items: center; justify-content: center;
      }
      .play:not(:disabled):active { transform: scale(0.96); }

      .volume-row { display: flex; gap: 8px; }
      .volume {
        position: relative; flex: 1; min-width: 0; height: 48px; border-radius: 16px; overflow: hidden;
        background: var(--st-fader-track); box-shadow: inset 0 0 0 1px var(--st-line);
        touch-action: none; cursor: ew-resize;
      }
      .volume:focus-visible { outline: 2px solid var(--st-focus); outline-offset: 2px; }
      .volume[aria-disabled="true"] { opacity: 0.4; cursor: default; }
      .volume .fill {
        position: absolute; inset-block: 0; inset-inline-start: 0; width: var(--v);
        background: linear-gradient(90deg, color-mix(in srgb, var(--c1) 85%, transparent), color-mix(in srgb, var(--c2) 85%, transparent));
      }
      .volume .knob {
        position: absolute; top: 50%; inset-inline-start: max(6px, calc(var(--v) - 10px));
        width: 4px; height: 22px; transform: translateY(-50%); border-radius: 99px;
        background: #ffffff; box-shadow: 0 1px 4px rgba(0, 0, 0, 0.3);
      }
      .volume-label {
        position: absolute; inset: 0; display: flex; align-items: center; gap: 6px; padding: 0 14px;
        font-size: 14px; font-weight: 800; color: #ffffff; pointer-events: none;
        text-shadow: 0 1px 2px rgba(0, 0, 0, 0.25);
      }
      .volume.muted .fill { background: var(--st-surface); }
      :host(:not([dark])) .volume.muted .fill { background: rgba(28, 25, 23, 0.1); }
      .volume.muted .knob { background: var(--st-text-2); }
      .volume.muted .volume-label { color: var(--st-text-2); text-shadow: none; }
      .mute { width: 48px; border-radius: 16px; }
      .mute[aria-pressed="true"] { background: var(--st-text); color: var(--st-base); box-shadow: none; }

      .picker { display: flex; flex-direction: column; gap: 6px; }
      .picker-button {
        width: 100%; height: 48px; box-sizing: border-box; padding: 0 12px 0 10px; border-radius: 16px; border: 0;
        background: var(--st-surface); box-shadow: inset 0 0 0 1px var(--st-line);
        display: flex; align-items: center; gap: 10px; text-align: start;
      }
      .picker-icon, .chevron { display: flex; color: var(--st-text-2); }
      .chevron { transition: transform 0.15s; }
      .chevron.open { transform: rotate(180deg); }
      .picker-text { flex: 1; min-width: 0; display: flex; flex-direction: column; }
      .picker-label { font-size: 11px; color: var(--st-text-2); }
      .picker-value, .option-name { font-size: 14px; font-weight: 700; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .list {
        padding: 5px; border-radius: 16px; background: var(--st-base);
        box-shadow: inset 0 0 0 1px var(--st-line), 0 18px 40px -16px rgba(0, 0, 0, 0.35);
        display: flex; flex-direction: column; gap: 2px;
      }
      .option {
        height: 44px; box-sizing: border-box; padding: 0 12px; border-radius: 11px; border: 0;
        background: transparent; display: flex; align-items: center; gap: 10px; text-align: start;
      }
      .option:hover { background: var(--st-surface); }
      .option[aria-selected="true"] { background: var(--st-text); color: var(--st-base); }
      .option-text { flex: 1; min-width: 0; display: flex; flex-direction: column; }
      .option-kind { font-size: 11px; opacity: 0.7; }

      .small-row { display: flex; align-items: center; gap: 12px; }
      .small-text { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1px; }
      .small-status {
        display: flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 600; color: var(--st-text-2);
        white-space: nowrap; overflow: hidden;
      }
      .small-title {
        font-size: 18px; line-height: 22px; font-weight: 500; letter-spacing: -0.02em;
        white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
      }
      .small-sub { font-size: 12px; color: var(--st-text-2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .mute.small { width: 40px; height: 40px; border-radius: 99px; }
      .play.small { width: 52px; height: 52px; }

      @container (max-width: 420px) {
        .spinner:not(.small):not(.cassette) { width: 72px; height: 72px; }
        .spinner.cassette:not(.small) { width: 80px; height: 50px; }
        h1.one-line { font-size: 20px; line-height: 24px; }
        .transport { gap: 16px; }
      }
      @container (max-width: 300px) {
        .now { gap: 12px; }
        .spinner:not(.small):not(.cassette) { width: 56px; height: 56px; }
        .spinner.cassette:not(.small) { width: 64px; height: 40px; padding: 4px; }
        .reel { width: 14px; height: 14px; }
        .eq { gap: 3px; }
        .eq span { width: 3px; }
        .skip { width: 42px; height: 42px; }
        .play:not(.small) { width: 56px; height: 56px; }
        .mute.small { display: none; }
      }
    `,
  ];
}
