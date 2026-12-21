import { geist, geistMono } from "virtual:fonts";

const STYLE_ID = "showtime-ha-fonts";

/**
 * Registers Geist and Geist Mono once per page. @font-face rules only take effect
 * in the document scope, not inside a card's shadow root.
 */
export const loadFonts = (): void => {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = `
@font-face{font-family:"Geist";src:url(${geist}) format("woff2");font-weight:100 900;font-display:swap}
@font-face{font-family:"Geist Mono";src:url(${geistMono}) format("woff2");font-weight:100 900;font-display:swap}`;
  document.head.append(style);
};
