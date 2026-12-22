import "./board/showtime-board-card";
import "./setlist/showtime-setlist-card";
import "./fx/showtime-fx-card";
import "./media/showtime-media-card";
import "./conditions/showtime-conditions-card";
import { FX_DOMAINS } from "./fx/fx";
import { loadFonts } from "./shared/fonts";
import type { HomeAssistant } from "./shared/ha-types";
import { buildLightModel } from "./shared/light-model";

const light = (hass: HomeAssistant, entityId: string) => {
  const stateObj = entityId.startsWith("light.") ? hass.states[entityId] : undefined;
  return stateObj ? buildLightModel(hass, stateObj) : undefined;
};

// Register Geist on every page, not only where a Showtime card is: the Showtime theme names it
// for the whole dashboard, and a theme can't load a font itself.
loadFonts();

window.customCards = window.customCards ?? [];
const cardList = window.customCards;
// Another copy of this bundle may have listed some cards already: add only the missing ones.
const addCards = (...entries: NonNullable<Window["customCards"]>) => {
  for (const entry of entries) if (!cardList.some((c) => c.type === entry.type)) cardList.push(entry);
};
addCards(
  {
    type: "showtime-board-card",
    name: "Showtime Board",
    description: "Play a light live: presets, color keys, faders and quick actions.",
    preview: true,
    // Any light: the board has color keys and brightness even without presets.
    getEntitySuggestion: (hass, entityId) =>
      light(hass, entityId)
        ? [
            { config: { type: "custom:showtime-board-card", entity: entityId } },
            { label: "Small", config: { type: "custom:showtime-board-card", entity: entityId, size: "small" } },
          ]
        : null,
  },
  {
    type: "showtime-setlist-card",
    name: "Showtime Setlist",
    description: "Run a light show in order, one cue at a time, with a big Go button.",
    preview: true,
    // Only lights with presets or effects: a cue is one of them.
    getEntitySuggestion: (hass, entityId) =>
      light(hass, entityId)?.presets.length
        ? { config: { type: "custom:showtime-setlist-card", entity: entityId, cues: [] } }
        : null,
  },
  {
    type: "showtime-fx-card",
    name: "Showtime FX",
    description: "One big button for a special effect: fog, flames, bubbles, snow or confetti.",
    preview: true,
    // Switches and buttons, not lights: a light has its own cards.
    getEntitySuggestion: (hass, entityId) => {
      const domain = entityId.split(".")[0];
      if (domain === "light" || !FX_DOMAINS.includes(domain) || !hass.states[entityId]) return null;
      return [
        { config: { type: "custom:showtime-fx-card", entity: entityId } },
        { label: "Small", config: { type: "custom:showtime-fx-card", entity: entityId, size: "small" } },
      ];
    },
  },
  {
    type: "showtime-media-card",
    name: "Showtime Media",
    description: "A media player with a spinning record, an equalizer, volume and a playlist picker.",
    preview: true,
    getEntitySuggestion: (hass, entityId) =>
      entityId.startsWith("media_player.") && hass.states[entityId]
        ? [
            { config: { type: "custom:showtime-media-card", entity: entityId } },
            { label: "Small", config: { type: "custom:showtime-media-card", entity: entityId, size: "small" } },
          ]
        : null,
  },
  {
    type: "showtime-conditions-card",
    name: "Showtime Conditions",
    description: "A title card for the top of a show dashboard: sunset, wind, rain and temperature, checked against your limits.",
    preview: true,
    getEntitySuggestion: (hass, entityId) =>
      entityId.startsWith("weather.") && hass.states[entityId]
        ? [
            { config: { type: "custom:showtime-conditions-card", entity: entityId } },
            { label: "Small", config: { type: "custom:showtime-conditions-card", entity: entityId, size: "small" } },
          ]
        : null,
  },
);

