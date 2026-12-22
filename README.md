# Showtime

Home Assistant dashboard cards for running a show:

- **Showtime Board** (`custom:showtime-board-card`): presets, color keys, faders and quick actions.
- **Showtime Setlist** (`custom:showtime-setlist-card`): run a show in order, one cue at a time, with a big Go button.
- **Showtime FX** (`custom:showtime-fx-card`): one big button for a special effect.
- **Showtime Media** (`custom:showtime-media-card`): a media player with a spinning record and an equalizer.

The light cards work with WLED, Philips Hue and any light that has effects.

## Install with HACS

1. In Home Assistant, open **HACS**, then the menu (⋮) in the top right, and **Custom repositories**.
2. Paste `https://github.com/laupalombi/showtime-HA`, pick the type **Dashboard**, and select **Add**.
3. Search HACS for **Showtime**, open it and select **Download**.
4. Reload the browser. The cards are now in the dashboard's card picker.

HACS adds the card file as a dashboard resource for you.

## The cards

### Showtime Board

Presets as glowing orbs (6 per page), 10 color keys, faders for brightness, speed and intensity, and
quick actions: Blackout, Hold flash, Default, Next and Random. The **Small** size shows only what's
playing; a tap opens the full board in a pop-up.

Everything is set up in the card editor: which blocks show and in what order, which presets are
pinned, and which one is the default.

### Showtime Setlist

A list of cues played in order with **Go**. Each cue is a preset with a fade, and either waits for Go
or moves on after a number of seconds. **Stop** holds the show on the live cue.

To keep the live cue the same on every screen, give the card a number helper: select **Create a
helper** in the card editor. Without one, each screen keeps its own live cue.

### Showtime FX

One big button for a special effect: fog, flame jets, bubbles, snow or confetti. It works with any switch,
button or script. Tap runs it for a set time with a countdown ring, hold keeps it going while you press.
For safety it can ask you to arm it first, stop after a maximum run time, wait a cooldown before the next
run, and wait for a ready sensor, such as a fog machine that has heated up.

The screen that starts a run stops it. If that screen closes, any other screen showing the card stops it
at the maximum run time. Keep the maximum on for machines that must not run unattended.

### Showtime Media

One media player. While it plays, the cover spins as a record (or a CD, a disco ball or a cassette) and an
equalizer bounces under the track; both stop when paused and stay still with reduced motion. The big
button plays and pauses, with previous and next around it, a volume slider with a mute button, and a
playlist picker. The playlists are picked in the card's configuration with **Add from media**, which opens
the Home Assistant media browser (playlists, albums or folders). Play on an idle player starts the first one.

The glow, equalizer and spinner take their colors from the album cover, or from one of four fixed colors.

### Lights

- **WLED:** presets, speed and intensity, through Home Assistant's WLED integration.
- **Philips Hue and other lights with effects:** each effect is a preset.

Tapping the light's name on a card opens its device page.

## Development

```bash
npm install
npm run build      # dist/showtime-ha.js
npm run watch      # rebuild on change
npm run lint:types
```

The design spec is in [docs/SPEC.md](docs/SPEC.md).

## Showtime theme

A dashboard theme to go with the cards: deep black in dark mode, white with a violet accent in light mode,
Geist type, bold section titles and roomy spacing in sections dashboards. It is in
[`themes/showtime.yaml`](themes/showtime.yaml).

HACS installs only the cards from this repository, so the theme is copied by hand once:

1. If your `configuration.yaml` has no themes folder yet, add this and restart Home Assistant:

   ```yaml
   frontend:
     themes: !include_dir_merge_named themes
   ```

2. Copy `themes/showtime.yaml` into the `themes` folder of your Home Assistant config folder
   (for example with the File editor or Samba add-on).
3. In **Developer tools → Actions**, run **Home Assistant Frontend: Reload themes**
   (`frontend.reload_themes`).
4. Pick the theme: on a dashboard, open the menu (⋮), **Edit dashboard**, then the view's
   settings, or set it for yourself under your **Profile → Theme**. The theme has light and
   dark modes and follows the profile's choice.

**Font.** The theme names Geist, but a theme can't load a font. The Showtime cards load it on
every dashboard once they are installed, so nothing else is needed. Without the cards, add
`https://fonts.googleapis.com/css2?family=Geist:wght@400..800&display=swap` under
**Settings → Dashboards → Resources** as a stylesheet.

## License

The cards are released under the [MIT License](LICENSE).

The bundle includes the Geist and Geist Mono fonts, © 2024 The Geist Project Authors, under the
SIL Open Font License 1.1: see [licenses/](licenses/).
