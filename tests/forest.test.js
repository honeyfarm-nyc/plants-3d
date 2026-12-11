import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { cliVersion } from "../src/describe.js";
import { presets } from "../src/project.js";

const cli = fileURLToPath(new URL("../apps/cli/main.js", import.meta.url));
const generate = (args, cwd) => spawnSync(process.execPath, [cli, "generate", ...args, "--json"], { encoding: "utf8", cwd, maxBuffer: 1 << 28 });

function workspace(body) {
  const folder = mkdtempSync(join(tmpdir(), "plants-forest-"));
  try {
    return body(folder, (name, data) => {
      const path = join(folder, name);
      writeFileSync(path, JSON.stringify(data));
      return path;
    });
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

test("named batches cross presets and seeds with path templates and a reproducible manifest", () => workspace((folder, spec) => {
  const file = spec("batch.json", { name: "lib", batch: { presets: ["silver-birch", "boxwood"], seeds: [3, 4] },
    project: { lod: 2 }, outputs: [{ path: "out/{preset}/{name}.obj" }] });
  const first = generate(["--spec", file]);
  assert.equal(first.status, 0, first.stdout + first.stderr);
  const envelope = JSON.parse(first.stdout);
  assert.deepEqual(envelope.jobs.map(job => [job.name, job.preset, job.project.seed]),
    [["lib-silver-birch-3", "silver-birch", 3], ["lib-silver-birch-4", "silver-birch", 4], ["lib-boxwood-3", "boxwood", 3], ["lib-boxwood-4", "boxwood", 4]]);
  assert.ok(existsSync(join(folder, "out/boxwood/lib-boxwood-4.obj")));
  for (const output of envelope.jobs.flatMap(job => job.outputs)) assert.match(output.sha256, /^[0-9a-f]{64}$/);
  const manifest = readFileSync(envelope.manifest, "utf8");
  const parsed = JSON.parse(manifest);
  assert.equal(parsed.version, cliVersion);
  assert.equal(parsed.jobs[0].outputs[0].path, "out/silver-birch/lib-silver-birch-3.obj", "manifest paths are relative");
  assert.equal(parsed.jobs[0].project.species.presetVersion, presets["silver-birch"].version);
  assert.doesNotMatch(manifest, /\d{4}-\d{2}-\d{2}T/, "no timestamps");
  assert.equal(generate(["--spec", file]).status, 0);
  assert.equal(readFileSync(envelope.manifest, "utf8"), manifest, "the same spec reproduces the manifest byte for byte");
  const unnamed = JSON.parse(generate(["--spec", spec("seeds.json", { preset: "boxwood", batch: { seeds: [7, 8] },
    project: { lod: 2 }, outputs: [{ path: "s.obj" }] })]).stdout);
  assert.deepEqual(unnamed.jobs.map(job => job.name), ["boxwood-7", "boxwood-8"]);
  assert.ok(existsSync(join(folder, "s-001.obj")) && existsSync(join(folder, "s-002.obj")), "untemplated paths are numbered");
  for (const [body, field] of [[{ batch: { presets: ["nope"] }, outputs: [{ path: "x.obj" }] }, "batch.presets.0"],
    [{ batch: { seeds: [1.5] }, outputs: [{ path: "x.obj" }] }, "batch.seeds"],
    [{ batch: { seeds: [1] }, variants: { count: 2 }, outputs: [{ path: "x.obj" }] }, "batch"]]) {
    const result = generate(["--spec", spec("bad.json", body)]);
    assert.equal(result.status, 2);
    assert.equal(JSON.parse(result.stdout).error.field, field);
  }
}));

test("forests place reusable assets with per-tree metadata and an instanced scene", () => workspace((folder, spec) => {
  const file = spec("forest.json", { name: "grove", forest: { seed: 11, area: [30, 20], count: 25, spacing: 2.5, scale: [0.9, 1.1],
    lod: 2, species: [{ preset: "silver-birch", weight: 3, variants: 2 }, { name: "pines", preset: "scots-pine" }] },
    assets: "out/assets/{name}.glb", placements: "out/grove.json", scene: "out/grove.glb" });
  const result = generate(["--spec", file]);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  const envelope = JSON.parse(result.stdout);
  const job = envelope.jobs[0];
  assert.equal(job.kind, "forest");
  assert.equal(job.assets, 3);
  const placements = JSON.parse(readFileSync(join(folder, "out/grove.json"), "utf8"));
  assert.equal(placements.version, cliVersion);
  assert.deepEqual(placements.assets.map(asset => [asset.name, asset.path, asset.preset]),
    [["silver-birch-1", "assets/silver-birch-1.glb", "silver-birch"], ["silver-birch-2", "assets/silver-birch-2.glb", "silver-birch"],
      ["pines-1", "assets/pines-1.glb", "scots-pine"]]);
  assert.notEqual(placements.assets[0].seed, placements.assets[1].seed, "variants differ by seed");
  for (const asset of placements.assets) {
    assert.equal(asset.sha256, job.outputs.find(output => output.asset === asset.name).sha256);
    assert.ok(existsSync(join(folder, "out", asset.path)));
  }
  assert.equal(placements.instances.length, placements.placed);
  assert.ok(placements.placed >= 15, "most trees fit (" + placements.placed + ")");
  for (const [i, a] of placements.instances.entries()) {
    assert.ok(Math.abs(a.position[0]) <= 15 && Math.abs(a.position[2]) <= 10 && a.position[1] === 0, a.id + " inside the area");
    assert.ok(a.scale >= 0.9 && a.scale <= 1.1 && a.rotation >= 0 && a.rotation < 2 * Math.PI);
    assert.ok(placements.assets.some(asset => asset.name === a.asset));
    for (const b of placements.instances.slice(i + 1)) {
      assert.ok(Math.hypot(a.position[0] - b.position[0], a.position[2] - b.position[2]) >= 2.5 - 1e-3, "spacing");
    }
  }
  const bytes = readFileSync(join(folder, "out/grove.glb"));
  assert.equal(bytes.readUInt32LE(0), 0x46546c67);
  const gltf = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString());
  assert.equal(gltf.meshes.length, 3, "each asset mesh is stored once");
  assert.equal(gltf.nodes.length, 1 + placements.placed);
  assert.deepEqual(gltf.nodes[0].children.length, placements.placed);
  assert.deepEqual(gltf.nodes.slice(1).map(node => gltf.meshes[node.mesh].name), placements.instances.map(instance => instance.asset));
  const again = JSON.parse(generate(["--spec", file]).stdout);
  assert.deepEqual(again.jobs[0].outputs.map(output => output.sha256), job.outputs.map(output => output.sha256), "deterministic");
  const crowded = JSON.parse(generate(["--spec", spec("crowded.json", { forest: { count: 50, area: [5, 5], spacing: 3, lod: 2,
    species: [{ preset: "boxwood" }] }, placements: "c.json" })]).stdout);
  assert.equal(crowded.ok, true);
  assert.ok(crowded.jobs[0].placed < 50 && crowded.warnings.some(warning => /Placed \d+ of 50/.test(warning)));
  for (const [body, field] of [[{ forest: { species: [] }, placements: "x.json" }, "forest.species"],
    [{ forest: { species: [{ preset: "boxwood" }], area: [0, 5] }, placements: "x.json" }, "forest.area"],
    [{ forest: { species: [{ preset: "boxwood" }] }, placements: "x.txt" }, "placements"],
    [{ forest: { species: [{ preset: "boxwood" }] }, placements: "x.json", assets: "a/{name}.obj", scene: "s.glb" }, "scene"],
    [{ forest: { species: [{ preset: "boxwood" }, { preset: "boxwood" }] }, placements: "x.json" }, "forest.species.1.name"]]) {
    const failed = generate(["--spec", spec("bad.json", body)]);
    assert.equal(failed.status, 2, JSON.stringify(body));
    assert.equal(JSON.parse(failed.stdout).error.field, field, JSON.stringify(body));
  }
}));
