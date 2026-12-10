// Exports a few GLBs and imports them with Blender (the bpy Python module) under several hash seeds, because
// Blender's glTF importer handles custom attributes in Python hash-set order (#69).
// Usage: node scripts/verify-blender.js [--python PATH] [--seeds N]
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { glb } from "../src/glb.js";
import { presets } from "../src/project.js";

const flag = name => process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : undefined;
const python = flag("--python") ?? process.env.PLANTS3D_BLENDER_PYTHON ?? (process.platform === "win32" ? "python" : "python3");
const seeds = Number(flag("--seeds") ?? 6);
const script = fileURLToPath(new URL("./verify-blender.py", import.meta.url));
const folder = mkdtempSync(join(tmpdir(), "plants-blender-"));
try {
  const files = [
    ["oak", { ...presets["english-oak"]?.settings ?? {}, branches: 6 }],
    ["foxglove-textured", { ...presets["common-foxglove"].settings, textures: "procedural" }],
    ["birch-uv-wind", { ...presets["silver-birch"].settings, branches: 6 }, { windData: "uv", animation: "wind" }]
  ].map(([name, state, options]) => {
    const path = join(folder, name + ".glb");
    writeFileSync(path, glb(state, options));
    return path;
  });
  let failed = 0;
  for (let seed = 0; seed < seeds; seed++) {
    const run = spawnSync(python, [script, ...files], { encoding: "utf8", env: { ...process.env, PYTHONHASHSEED: String(seed) } });
    const lines = run.stdout.split("\n").filter(line => line.startsWith("{"));
    for (const line of lines) {
      const result = JSON.parse(line);
      if (!result.ok) failed++;
      console.log(`PYTHONHASHSEED=${seed} ${result.ok ? "ok  " : "FAIL"} ${result.path.split(/[\\/]/).pop()}` +
        (result.ok ? ` (Blender ${result.blender})` : ": " + result.error));
    }
    if (!lines.length) {
      console.error(run.stderr || run.error?.message);
      failed++;
    }
  }
  if (failed) {
    console.error(failed + " Blender import checks failed");
    process.exitCode = 1;
  } else console.log("Blender imported every GLB under " + seeds + " hash seeds");
} finally {
  rmSync(folder, { recursive: true, force: true });
}
