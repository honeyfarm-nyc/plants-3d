import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { applyPreset, project } from "../../src/project.js";
import { createEngine } from "./engine.js";
import { resolveImages } from "./images.js";
import { runJob } from "./spec.js";

export async function detailPair(input, folder) {
  if (!input || !folder) throw new Error("Expected a preset or project.json and a new output directory");
  const saved = input.endsWith(".json");
  const raw = saved ? JSON.parse(await readFile(input, "utf8")) : applyPreset({}, input);
  const state = project({ ...raw, lod: 0, images: resolveImages(raw.images, dirname(resolve(input))) });
  await mkdir(folder);
  const engine = createEngine();
  try {
    const outputs = ["full", "low"].map((name, lod) => ({
      path: join(folder, name + ".glb"), format: "glb", lod, animation: "none", windData: "attributes"
    }));
    const entry = await runJob({ state, name: "detail-pair", outputs }, engine);
    const levels = entry.outputs.map(({ triangles, bytes, sha256, lod }) => ({
      file: lod ? "low.glb" : "full.glb", triangles, bytes, sha256, lod
    }));
    if (levels[1].triangles >= levels[0].triangles) throw new Error("No triangle reduction for this project");
    const pair = { version: 1, validated: false, seed: state.seed, levels };
    await writeFile(join(folder, "pair.json"), JSON.stringify(pair, null, 2) + "\n", { flag: "wx" });
    return pair;
  } finally {
    engine.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(await detailPair(...process.argv.slice(2)));
}
