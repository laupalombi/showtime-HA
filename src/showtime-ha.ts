import "./board/showtime-board-card";
import "./setlist/showtime-setlist-card";

window.customCards = window.customCards ?? [];
window.customCards.push(
  {
    type: "showtime-board-card",
    name: "Showtime Board",
    description: "Play a light live: presets, color keys, faders and quick actions.",
    preview: true,
  },
  {
    type: "showtime-setlist-card",
    name: "Showtime Setlist",
    description: "Run a light show in order, one cue at a time, with a big Go button.",
    preview: true,
  },
);
