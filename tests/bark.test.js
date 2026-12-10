import { test } from "node:test";
import assert from "node:assert/strict";
import { barkStyles, presets, project } from "../src/project.js";
import { barkHeight, materialTextures, texturePixels } from "../src/textures.js";
import { materialColors, surfaces } from "../src/surfaces.js";
import { catalogue, schema } from "../src/describe.js";

test("bark styles validate and default to furrowed", () => {
  assert.deepEqual(Object.keys(barkStyles), ["furrowed", "plated", "smooth"]);
  const plain = project({});
  assert.deepEqual([plain.barkStyle, plain.barkRelief, plain.knots, plain.moss], ["furrowed", 0, 0, 0]);
  assert.throws(() => project({ barkStyle: "scaly" }), error => error.field === "barkStyle");
  assert.throws(() => project({ barkRelief: 0.5 }), error => error.field === "barkRelief");
  assert.equal(catalogue().parameters.barkStyle.flag, "--bark-style");
  assert.deepEqual(schema().properties.barkStyle.enum, Object.keys(barkStyles));
});

test("each bark style has its own texture, and furrowed keeps the classic one", () => {
  const [furrowed, plated, smooth] = Object.keys(barkStyles).map(style => materialTextures(style).bark.pixels);
  assert.notDeepEqual(furrowed, plated);
  assert.notDeepEqual(furrowed, smooth);
  assert.equal(materialTextures().bark, materialTextures("furrowed").bark);
  for (const style of Object.keys(barkStyles)) {
    for (const [u, v] of [[0.1, 0.2], [0.55, 0.9], [0.99, 0.01]]) {
      const { ridge } = barkHeight(u, v, style);
      assert.ok(ridge >= 0 && ridge <= 1, style);
    }
  }
  const pixels = texturePixels(project({ barkStyle: "plated", textures: "procedural" }));
  assert.equal(pixels.bark.color, materialTextures("plated").bark);
});

test("moss is a bark-textured surface that keeps its tint over imported bark", () => {
  const moss = surfaces.findIndex(surface => surface.key === "moss");
  assert.equal(surfaces[moss].texture, "bark");
  const state = project({ mossColor: "#336622" });
  assert.equal(materialColors(state, false, () => true)[moss], "#336622");
});

test("oak, pine, and birch presets have distinct bark", () => {
  const styles = ["english-oak", "scots-pine", "silver-birch"].map(id => presets[id].settings.barkStyle);
  assert.deepEqual(styles, ["furrowed", "plated", "smooth"]);
});
