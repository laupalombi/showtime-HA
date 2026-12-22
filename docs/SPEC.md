# Showtime cards: build spec

Source: Claude Design canvas "Light show card", pages "Two cards" and "Phone".

## Decisions
- Lights: WLED, Philips Hue, and any light with effects. Blocks only show what the light supports
  (WLED: presets, palette, speed, intensity; Hue: scenes and effects; other lights: `effect_list`).
- The setlist's live cue is stored in a helper (`input_number`), so every screen agrees.
- Font: Geist and Geist Mono, embedded in the bundle.

## Sizes as built (agreed after testing on a real dashboard)
The canvas sizes were too big next to other Home Assistant cards, so the cards are built about a
third smaller. Where the sizes below differ from the rest of this spec, these win. Source of truth
is the CSS in `src/`.
- Default width in a sections dashboard: Board and Setlist 9 of 12 columns (minimum 9, about
  370 px, so they use the phone sizes); small Board 6 columns. Set by `getGridOptions()`.
- Card: radius 28 (phone 24), padding 16 (phone 14), gap 16 (phone 14). Power button 40, icon tile 36.
- Title 32 (phone 28, small card 22/20). Chips h30, dot 22, label 12.
- Preset orbs 60 (phone 52), name 12, effect 11. Pager buttons 48x32.
- Color keys h34 (phone 30). Faders h140 radius 22 (phone 120/20), value 16, label 11.
- Quick actions h56 radius 18 (phone 50/16), label 11 (phone 10).
- Setlist empty state: icon tile 44, heading 16, text 13.

## Light v2 (wins over the light values below)

From the canvas notes "Light v2 · white, high contrast" and the L2 artboards. Dark mode is unchanged.

- Card and page: white. Edge inset 1px rgba(28,25,23,.12); shadow 0 1px 2px rgba(28,25,23,.06), 0 12px 32px -16px rgba(28,25,23,.18).
- Glow: same three positions, alphas .16/.12/.08. No glow at all when the light is off or an FX is disarmed or unavailable.
- Text #1C1917, secondary #57534E. Chips, icon tiles, faders and quick actions #F5F5F4 with inset 1px rgba(28,25,23,.14).
- Accent violet #5B2EE0 with white text: power on, Go (shadow 0 12px 30px -14px rgba(91,46,224,.55)), Live pill, Arm. Lime #D0FF00 stays in dark.
- Power off: white, outlined. Live cue row: #1C1917 with white text.

## HomeCore pass (wins over earlier sizes and colors)

- Cards: radius 25 (phone 22), hairline edge (0.5 px), no drop shadow in either theme. Tabular numbers.
- Glow: three radial glows at 0% 0%, 100% 20%, 30% 100%, fading by 55/50/50%. Alphas .30/.22/.14 dark,
  .14/.10/.07 light.
- Dark greys: card #222222, text #F1F1F1, muted #969696, surfaces white 6%, lines white 14%, tracks #2B2B2B.
- Type: card titles regular weight, −0.03 em (28 px, phone 25). Device names 17 px regular. Icon tiles 42 px,
  radius 14. Go is weight 500.
- Selected run times and editor segments: blue #03A9F4 with white text. Editor switches blue. Editor section
  titles 15 px, 600.
- Theme: dark page #090909, cards #222222, hairline card edge, radius 25, no card shadow.

## Showtime Media

- Header: speaker tile, name (opens the device page), status pill (Playing, Paused, Idle, Off, Unavailable).
- Now playing: spinner (record with the cover in the label, CD, disco ball, cassette), track title, artist and
  playlist, 10-bar equalizer. Spinner holds its angle when paused; bars go flat. Reduced motion: no animation.
- Transport: previous and next (48 px) around play/pause (64 px, accent). Skip is disabled while idle.
- Volume: horizontal slider (48 px), drag or arrow keys, shows the percent or Muted; mute button beside it.
- Playlist picker: up to 8 items picked with Home Assistant's media browser. The current one is the player's
  `media_playlist` when it matches, else the last one picked on this screen, else the first.
- Small: spinner, "Name · State" with a mini equalizer, title, artist and volume, mute and play.
- Colors: From the cover (read from the album art; violet and orange until it loads), Pumpkin, Neon pink,
  Toxic green, Ice blue.
- Not built: the design's provider names under each playlist (Music Assistant, Spotify…). The media browser
  doesn't give them, so the second line shows the kind instead (Playlist, Album, Folder).

## Showtime Conditions (as built, from the updated Conditions artboards)

- `custom:showtime-conditions-card`, entity must be `weather.*`. Plain card: no glow (`plain = true`).
- Header line: date · thermometer + temperature, always in °C. Heading: `title`, else the dashboard
  (panel) title, else "Tonight's show". Title weight 700: 36 px (−0.04em), 48 px at ≥640 px,
  64 px (−0.055em) at ≥1000 px.
- Status pill (title + sub) and, beside it, a countdown chip from `show_start` / `show_end`
  ("HH:MM", 24 h; an end at or before the start ends after midnight): "Show starts in 1 h 48 m" with a
  timer icon before; "Show ends in …" with a glowing accent dot during; gone after the show or with no times.
- Tiles (`conditions`, order and visibility): sun, wind, rain. 3 columns.
  - Sun by time of day: Sunrise (≤2 h before sunrise, "Sunrise in 40 m"), Daytime ("Until sunset"),
    Sunset (≤2 h before sunset, "Sunset in 1 h 48 m"), Nighttime ("Until sunrise"). Value is the next
    sunset or sunrise time. Narrow cards say "In 1 h 48 m".
  - Wind and rain: good range `wind_min`/`wind_max` (0/20 km/h) and `rain_min`/`rain_max` (0/30 %).
    Sub "In range", "Above 20 km/h", "Below 5 km/h"; narrow cards say "Above range".
- `daylight`: `day`, `night` or `any` (default). Checked only with show times:
  - night, show starts before sunset: "Not dark yet", "Requires nighttime: the show starts 12 min before
    sunset"; sun tile flagged "Dark from 17:42". Ends after sunrise: "Too light".
  - day, show ends after sunset: "Too dark", "Requires daylight: the show runs 3 h after sunset"; sun tile
    "Dark from / Dark since 17:42". Starts before sunrise: "Too dark".
- Status: "Good to go" / "All conditions are in range"; one issue says its own title ("Check wind",
  "Wind is above your range"); several say "Check wind, rain and daylight", "3 conditions are outside your range".
- Times follow the user's time format setting, 2-digit hours.
- Small: title, chips (sun, wind, rain, temperature; flagged ones amber), countdown chip, status pill.
  One row at ≥1000 px (title 34 px); stacked rows at ≤640 px.
- Editor order: Title, Show times (From/To, hours and minutes), Weather, Theme, Size, Conditions
  (drag, switches), Good range (wind and rain min/max, Daylight choice).
- Suggested in "By entity" for weather entities, large and small.

## Showtime Trigger (as built)

- `custom:showtime-trigger-card`, entity `automation.*`, `script.*` or `scene.*`.
  Fires with `automation.trigger`, `script.turn_on` (doesn't wait for the script) or `scene.turn_on`.
- Header: type icon and label (Automation, Script, Scene; opens the device page or more info) and a
  status pill: Ready (green), Cooling down, Blocked, Unavailable (grey). Name below, 30 px regular.
- Last run: automation and script `last_triggered`, scene state. "42 s ago" under a minute, then
  "3 min ago", "2 h ago", "4 d ago"; "Never". Ticks every second while recent or cooling down.
- Cooldown chip "Cooldown 30 s" / "No cooldown" (just "30 s" / "None" below 480 px); hidden when blocked.
- The keycap (scaled ~0.8 from the design: 56 px cap, 7 px side): ready, the cap stands tall in the glow
  gradient with "Go" and "Tap to run" / "Tap to apply"; it sinks while pressed. Cooling down: pressed
  (3 px side), grey, fills left to right with the elapsed share of the wait in the glow color, "18 s",
  "Until ready". Blocked: flat (2 px side), lock, "Blocked", "In card settings".
- `cooldown` seconds (default 30, 0 = none, step 5, up to 600), counted from the reported last run, so
  every screen cools down together; this screen's tap counts until Home Assistant reports the run.
- `blocked: true` sinks the key; the glow turns warm grey.
- `glow`: storm (default), pumpkin, toxic, blood, ghost (pale blue glow, white key).
- Small: header row, name, status pill and a last-run chip (history icon), a 120 px key without the hint.
- Below 400 px the key takes its own row under Last run.
- Suggested in "By entity" for automations, scripts and scenes, large and small.

## Shared visual language ("Glow")
- Card: radius 40 (phone 32), padding 24 (phone 16), gap 24 (phone 18).
- Background = 3 radial glows from the playing preset's colors over a base:
  dark base #141414, alphas .55/.42/.30; light base #FBF9F6, alphas .30/.26/.20.
  glow 1 at 0% 0% (120% 70%), glow 2 at 100% 25% (90% 60%), glow 3 at 25% 100% (110% 55%).
  Shadow: inset 0 0 0 1px rgba(255,255,255,.12) + 0 30px 80px -20px <primary>@.45 (dark);
  light: inset rgba(38,34,30,.10) + 0 24px 60px -24px rgba(38,34,30,.30).
- Text: dark #F5F5F5, secondary rgba(255,255,255,.68); light #26221E, secondary #5E564F/#6A625A.
- Surface chip: dark rgba(255,255,255,.08) + inset 1px rgba(255,255,255,.16);
  light rgba(38,34,30,.05) + inset 1px rgba(38,34,30,.14).
- Accent (power on, Go, Live, Add cue): #D0FF00 on #090909; dark-mode glow 0 0 28px rgba(208,255,0,.55).
- Focus ring: 2px #03a9f4, offset 2.
- Header row: 40×40 icon tile (radius 14) · entity name 15/600 · 52×52 round power button.
- Title h1: 48/50 800, letter-spacing -2.4 (phone 34/38, -1.4; small card 28/32, -1.2).
- "Now playing" chips: h38 pill, 26px swatch dot + label 14/600. Chips: preset (conic of its colors),
  solid color, brightness (#FFD98C dot with brightness icon) — phone merges preset + brightness.
- Preset orb: conic-gradient(from 200deg, c1, c2, c3, c1) + white specular radial at 35% 30%.
  Active: ring 0 0 0 3px <card bg>, 0 0 0 5px #FFF, glow 0 0 40px 4px <c1>. Idle: 0 0 22px -6px <c1>.
- Pager: 64×44 pill buttons, "1–6 of 9" center label, disabled = transparent + 25% icon.
- Quick action tile: h76 (phone 68, setlist 64) radius 24 (phone 20), icon 24 + label 12/600 (phone 11).
  Blackout tile is solid #000 with white text.
- Icons are MDI (led-strip-variant, power, brightness-6, speedometer, gauge, chevrons,
  square-rounded, flash, restore, skip-next, shuffle-variant, tune/tune-variant, play, plus, drag, star).

## Card 1: Showtime Board (`custom:showtime-board-card`)
Layout (large), top→bottom:
1. Header (icon, name, power).
2. Title (config title, else playing preset name) + Now-playing chips.
3. Presets block: 3-col grid of orbs (88px; phone 72), name 14/700 + effect name 12; 6 per page + pager.
4. Color keys block: 5×2 grid, h48 (phone 44) radius 12 (phone 10). Red #FF1E1E, Orange #FF7A00,
   Yellow #FFD60A, Green #39D353, Teal #00C9A7, Sky #03A9F4, Blue #2F6BFF, Purple #7B2FF7,
   Pink #FF5CD6, White #FFFFFF. Selected: ring + glow.
5. Faders block: 3 tall vertical sliders h220 (phone 170) radius 32 (phone 28), fill gradients:
   Brightness #FF9F1C→#FFD98C, Speed #0077FF→#03A9F4, Intensity #C2185B→#FF5CD6.
   Value 20/800 under, label 12.
6. Quick actions block: Blackout, Hold flash, Default, Next, Random (5-col).
Small size: header + title (28px) + now-playing chips only. Its config adds
"Show on the card" toggles (Preset, Color, Brightness) and "When you tap the card":
Open the full controls (large card in a pop-up) | Play the default preset | Nothing.

Behaviour (decisions from canvas notes):
- Only presets pinned in config are shown, in config order.
- Default = apply the config's default preset and reset faders (replaces "Freeze").
- Blackout / Hold flash → afterwards restore re-applies the last preset as saved (quick color/fader
  tweaks dropped). Hold flash = momentary (press-and-hold).
- Next = next pinned preset; Random = random pinned preset.

Config editor:
- Light (entity picker; shows detected capabilities chips: Light, Presets, Palette, Speed, Intensity).
- Title (text; empty → playing preset name).
- Theme: Automatic | Light | Dark (Automatic follows dashboard theme).
- Size: Large | Small.
- Blocks (drag to reorder, toggle each): Presets ("6 per page"), Color keys, Faders (+ pick
  Brightness/Speed/Intensity), Quick actions (+ pick Blackout/Hold flash/Default/Next/Random).
- Presets list: drag to reorder, toggle shown, star = default preset. "N of M shown".

## Card 2: Showtime Setlist (`custom:showtime-setlist-card`)
Layout, top→bottom:
1. Header (icon, entity name, power).
2. Title (config title, else imported playlist name, else "Setlist") + chips: "Cue 02 · Lightning",
   palette, brightness.
3. Go button: h84 (phone 76) radius 30, #D0FF00, "Go" 34/800, "Next cue" 12 #3A4A00 + "03 · Candy cane"
   17/800, 58×58 black play tile (phone 50).
4. Cue list: rows h58 radius 20: mono number, 32px orb, name 15/700, meta 12 ("Fade 1 s · Wait for Go",
   "Instant · Next after 5 s"). Live row: rgba(255,255,255,.92) bg, dark text, glow in cue color,
   "Live" pill (#D0FF00). Next row: surface chip + outlined "Next" pill. 6 per page + pager.
5. Quick actions (3-col): Blackout, Hold flash, Default. No Manage cues: the design has it, but it
   was dropped. Cues are edited only in the card configuration.
Card glow tinted by the live cue's colors.
Empty state: title "Setlist", dashed box, play icon tile, "No cues yet",
"Set the light the way you want it, then add it as a cue. Your first cue makes Go appear here.",
no button (the design's "Manage cues" was dropped); quick actions = Blackout, Hold flash, Default. Glow is grey.

Config editor:
- Light, Title, Theme (Automatic/Light/Dark).
- Setlist source: Create one here | Import from WLED (copies a WLED playlist into the card config;
  setlist is stored in the card config).
- Cue order: drag list + "Add a cue". The design's help text ends "…set per cue from the card,
  under Manage cues"; drop that part, since there is no Manage cues. Empty: "No cues yet" / "This setlist is empty" /
  "Add presets in the order you want to play them. Each one becomes a cue on the card." / "Add the first cue".
- After the last cue: Loop back to cue 01 | Stay on the last cue | Play a preset (pick) | Turn the light off.

### Setlist as built
- Go plays the next cue; tapping a cue plays it and makes it live. Default starts again from cue 01.
- Live cue: `live_cue_helper` (input_number, 0 = not started) when set, so every screen agrees;
  without it, each screen keeps its own. The editor warns when the helper's maximum is below the
  number of cues.
- Cue settings live in the editor (pencil on each cue): preset, name on the card, fade
  (Instant/0.5/1/3 s, default 1 s), then Wait for Go or Next after N seconds. "Next after" runs
  in the browser, so it only moves on while a screen with the card is open.
- Stop (next to Go) holds the show on the live cue: its "Next after" timer stops until Go, or Stop
  again. The helper stores a stop as a negative cue number, so it's shared by every screen; helpers
  made with "Create a helper" go from -100 to 100. With a helper whose minimum is 0, Stop only
  works on the screen where it's pressed, and the editor says so. Go shows a countdown
  ("Next cue in 12 s") while a timer runs.
- Fade applies to effect lights (transition); WLED presets fade with the transition saved in WLED.
- After the last cue: loop (default), stay (Go is greyed out until a cue is tapped), play a preset,
  or turn the light off. The last two end the show and reset the live cue to 0.
- "Import from WLED" is left out: Home Assistant's WLED integration exposes playlist names but
  not their steps, so there is nothing to copy.

## Data model sketch
cue: { name, preset, fade?: seconds (0|0.5|1|3), next_after?: seconds (absent = wait for Go),
       overrides?: { brightness?, color?, speed?, intensity? } }
Live cue index: `live_cue_helper` (input_number) in the card config.


## Showtime FX (as built)

`custom:showtime-fx-card`. One big button for a special effect: fog, flame jets, bubbles, snow, confetti.
Designs: the Showtime FX artboards on the canvas (dark, light, small, configuration, tap only, small configuration, phone).

- Device: any switch, input_boolean, light, fan, siren, script, button or input_button. Turned on with
  `homeassistant.turn_on` (`script.turn_on` for scripts, `press` for buttons) and off with `homeassistant.turn_off`.
  Buttons have no off: their run is only the countdown on the card.
- Header: glow icon, device name (opens the device page, like the other cards) and a status pill instead of the
  power button: Ready, Armed, Disarmed, Running, Heating up, Cooling down, Unavailable.
- Title: `title`, or the device name. Chips: what tap and hold do, the maximum (tap only and hold only) and the cooldown.
- Start modes (`start_mode`):
  - `tap_hold` (default): a press shorter than 0.4 s runs it for the picked run time, counted from the press.
    A longer press runs it until release.
  - `tap`: tap starts, tap again stops.
  - `hold`: runs while pressed.
  - `switch` (On and off): a rocker switch instead of the button, see below. Buttons have no off, so they fall
    back to `tap` and the editor doesn't offer it for them.
- Run times (`run_times`, up to 4, default 3, 8, 15, 30 s; `default_run_time`): a picker under the button on the
  large card, tap and hold only. The small card uses the default only.
- While running, the ring around the button fills and the button shows the seconds left. Tapping it stops.
- Safety:
  - `arm`: an Arm button first. It stays armed for 30 s. On the small card the button itself arms.
  - `max_run_time` (default 30, 0 = off): every open screen turns it off once it has run this long, wherever it started.
  - `cooldown` (seconds, default off): counted from when it turned off, so every screen agrees.
  - `ready_sensor`: a binary sensor. While it is off the card shows Heating up and Start is disabled.
- Glow colors (`glow`): fog, fire, bubbles, snow, confetti, laser (#39FF14 to #00E5FF). Snow's card glow is pale blue:
  white vanished on the light card. Confetti isn't in the newest configuration design; it stays for existing cards.
- On and off (`start_mode: switch`), from the "Showtime FX · On and off" artboards:
  - A rocker, ON on top and OFF below, 240 px wide with 96 px halves (small 84 px with 48 px halves). The half that
    is pressed in shows the state: sunk and dark, the other raised.
  - On: the ON half fills with the glow gradient and plays the effect (snow falling, laser beams, bubbles, flames,
    fog, confetti; still with reduced motion). The card glows. The line under it: "On since 21:04 · 14 min", plus
    "off at 23:04" when it switches off by itself. Small: a chip with the time on.
  - Off: the OFF half is pressed in and the card is plain, in dark mode too. "Off. Switch it on and it stays on."
  - Status pill: On or Off. Chips: "Stays on until switched off", and "Off after 2 h" when set.
  - No run times, arm, maximum or cooldown. The ready sensor still holds ON back while heating up.
  - `auto_off` (seconds, default off; the editor starts at 2 h, steps of 30 min, up to 24 h): every open screen
    switches it off once it has been on this long, wherever it was switched on. With no screen open, it stays on.
- Sizes: button 164 px in a 180 px ring (phone 146/160, under 240 px 112/124), small 86/96.
- Limits: the screen that started a tap run stops it. If that screen closes mid-run, the maximum run time on any other
  open screen stops it; with no screen open, nothing does. The editor warns when the maximum is off.
- "By entity" suggests it, large and small, for the device domains above except lights.


## Widths (all cards)

Every card fills its section by default (12 of 12 columns), so there is no blank space beside it.
Narrowest width a user can drag it to: Board and Setlist 9, small Board 6, FX 6, small FX 9, Media 6, Conditions 6.
Sections are 320 to 500 px wide; every card was checked from its narrowest width up to 500 px.


## Showtime theme (as built)

`themes/showtime.yaml`, from the canvas page "Dashboards", section "Theme version" (dark, light, phone,
and the "Showtime theme · Variables" artboard with the YAML).

- Everything on the Variables artboard, unchanged: Geist for body and headings, Heading card titles 20/800/24,
  sections spacing (16 between cards, 48 between sections and at the sides, 32 top and bottom, 16 phone sides,
  480 max column width), and the dark and light colors.
- Added so the rest of Home Assistant matches (not drawn in the mockup): no line or shadow under the header,
  the selected tab's bar in the header text color, other cards and dialogs on the Showtime card surface
  (#141414 / #FBF9F6), divider and secondary background colors, and the sidebar in the page color.
- Font: the cards' bundle registers Geist on every page when it loads, so the theme needs no Google Fonts
  resource when the cards are installed.
- Install: copied by hand into the config's themes folder. HACS takes one category per repository, and this
  one is a Dashboard plugin. A separate theme repository would let HACS install it too.
- Not settable by a theme: the heading icon color (it follows the title color), and inactive tab colors.
