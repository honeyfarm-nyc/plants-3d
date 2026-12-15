import { parseArgs } from "node:util";
import catalog from "../desktop/catalog.cjs";
import { presets, speciesRecord } from "../../src/presets.js";
import { search, preferred } from "../../src/catalog.js";
import pf2b from "../desktop/pf2b.cjs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { mkdtemp } from "node:fs/promises";

try {
  const string = { type: "string" };
  const { values: v } = parseArgs({ options: { search: string, detail: string, id: string,
    preset: string, output: string, seed: string, day: string, lods: { type: "boolean" } } });
  if (v.detail && !["HD", "LD", "RT"].includes(v.detail)) throw new Error("Use HD, LD or RT");
  if (v.preset && !Object.hasOwn(presets, v.preset)) throw new Error("Unknown preset");
  if (v.id && v.preset) throw new Error("Choose one ID or preset");
  const rows = await catalog.discover();
  const row = v.id ? rows.find(r => r.id === v.id) :
    v.preset ? preferred(rows, speciesRecord(v.preset), v.detail) : undefined;
  if (v.id && !row) throw new Error("Unknown catalog ID");
  if (!v.output) {
    const result = v.id || v.preset ? (row || { provider: "native", preset: v.preset }) :
      search(rows, v.search, v.detail);
    console.log(JSON.stringify(result, null, 2));
  } else if (row) {
    const result = await pf2b.generate(v.output, { input: row.file, seed: Number(v.seed ?? 84),
      isolated: true, lods: !!v.lods, day: v.day === undefined ? undefined : Number(v.day) });
    console.log(JSON.stringify(result));
  } else {
    if (!v.preset || v.day || v.lods) throw new Error("Native fallback requires --preset without --lods or --day");
    const output = join(await mkdtemp(join(v.output, "native-")), "plant.glb");
    const cli = fileURLToPath(new URL("main.js", import.meta.url));
    const result = spawnSync(process.execPath, [cli, "export", "--preset", v.preset,
      "--seed", v.seed ?? "84", "--output", output], { encoding: "utf8" });
    if (result.status !== 0) throw new Error(result.stderr || "Native export failed");
    console.log(JSON.stringify({ provider: "native", output }));
  }
} catch (error) {
  console.error(JSON.stringify({ error: error.message }));
  process.exitCode = 1;
}
