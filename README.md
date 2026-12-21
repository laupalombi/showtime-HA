# Showtime

Two Home Assistant dashboard cards for playing lights live:

- **Showtime Board** (`custom:showtime-board-card`): presets, color keys, faders and quick actions.
- **Showtime Setlist** (`custom:showtime-setlist-card`): run a show in order, one cue at a time, with a big Go button.

They work with WLED, Philips Hue and any light that has effects.

> Work in progress: the cards are not ready to install yet.

## Development

```bash
npm install
npm run build      # dist/showtime-ha.js
npm run watch      # rebuild on change
npm run lint:types
```

The design spec is in [docs/SPEC.md](docs/SPEC.md).
