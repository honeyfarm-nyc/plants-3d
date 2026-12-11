// Regenerates docs/images/presets/<id>.png (front and iso views) for every library preset.
// Run after adding or changing a preset: npm run thumbnails
import { mkdirSync, writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { presets, project } from "../src/project.js";
import { renderPreview } from "../src/render.js";
import { grow, mesh } from "../src/tree.js";

const folder = new URL("../docs/images/presets/", import.meta.url);
mkdirSync(folder, { recursive: true });
for (const [id, preset] of Object.entries(presets)) {
  const state = project({ ...preset.settings, textures: "procedural" });
  const image = renderPreview(state, mesh(state, grow(state)), { views: ["front", "iso"], size: 160, deflate: deflateSync });
  writeFileSync(new URL(id + ".png", folder), image.png);
  console.log("Wrote docs/images/presets/" + id + ".png");
}
