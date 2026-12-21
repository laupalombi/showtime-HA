# Showtime

Two Home Assistant dashboard cards for playing lights live:

- **Showtime Board** (`custom:showtime-board-card`): presets, color keys, faders and quick actions.
- **Showtime Setlist** (`custom:showtime-setlist-card`): run a show in order, one cue at a time, with a big Go button.

They work with WLED, Philips Hue and any light that has effects.

## Install with HACS

1. In Home Assistant, open **HACS**, then the menu (⋮) in the top right, and **Custom repositories**.
2. Paste `https://github.com/laupalombi/showtime-HA`, pick the type **Dashboard**, and select **Add**.
3. Search HACS for **Showtime**, open it and select **Download**.
4. Reload the browser. Both cards are now in the dashboard's card picker.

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

## License

The cards are released under the [MIT License](LICENSE).

The bundle includes the Geist and Geist Mono fonts, © 2024 The Geist Project Authors, under the
SIL Open Font License 1.1: see [licenses/](licenses/).
