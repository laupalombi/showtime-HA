import { readFileSync } from "node:fs";
import resolve from "@rollup/plugin-node-resolve";
import terser from "@rollup/plugin-terser";
import typescript from "@rollup/plugin-typescript";

const dev = process.env.ROLLUP_WATCH === "true";

// HACS installs a single JS file, so Geist is embedded in the bundle as data URLs.
// This also means the cards never request fonts from a third party.
const FONTS = {
  geist: "@fontsource-variable/geist/files/geist-latin-wght-normal.woff2",
  geistMono: "@fontsource-variable/geist-mono/files/geist-mono-latin-wght-normal.woff2",
};

const embeddedFonts = () => ({
  name: "embedded-fonts",
  resolveId: (id) => (id === "virtual:fonts" ? id : null),
  load(id) {
    if (id !== "virtual:fonts") return null;
    return Object.entries(FONTS)
      .map(([name, path]) => {
        const data = readFileSync(`node_modules/${path}`).toString("base64");
        return `export const ${name} = "data:font/woff2;base64,${data}";`;
      })
      .join("\n");
  },
});

export default {
  input: "src/showtime-ha.ts",
  output: { file: "dist/showtime-ha.js", format: "es", sourcemap: dev },
  plugins: [embeddedFonts(), resolve(), typescript(), !dev && terser({ format: { comments: false } })],
};
