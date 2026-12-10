import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const cli = fileURLToPath(new URL("../apps/cli/main.js", import.meta.url));
const run = (args, input) => spawnSync(process.execPath, [cli, "generate", "--backend", "js", "--json", ...args],
  { encoding: "utf8", input });

function workspace(body) {
  const folder = mkdtempSync(join(tmpdir(), "plants-spec-"));
  try {
    return body(folder, (name, spec) => {
      const path = join(folder, name);
      writeFileSync(path, JSON.stringify(spec));
      return path;
    });
  } finally {
    rmSync(folder, { recursive: true });
  }
}

test("a spec writes every output next to the spec file, plus a preview", () => workspace((folder, spec) => {
  const file = spec("birch.json", { preset: "silver-birch", project: { seed: 7, textures: "procedural" },
    outputs: [{ path: "out/birch.glb", animation: "wind" }, { path: "out/birch.obj" }],
    preview: { path: "out/birch.png", views: ["front"], size: 96 } });
  const result = run(["--spec", file]);
  assert.equal(result.status, 0, result.stderr);
  const envelope = JSON.parse(result.stdout);
  assert.equal(envelope.ok, true);
  const [job] = envelope.jobs;
  assert.equal(job.project.seed, 7);
  assert.equal(job.project.height, 13, "preset applied");
  assert.equal(job.project.textures, "procedural");
  assert.deepEqual(job.outputs.map(output => [output.path, output.format, output.animation]),
    [[join(folder, "out/birch.glb"), "glb", "wind"], [join(folder, "out/birch.obj"), "obj", "none"],
      [join(folder, "out/birch.mtl"), "mtl", undefined],
      // OBJ references its textures as image files beside it.
      ...["bark", "bark_normal", "leaf", "leaf_normal"].map(name => [join(folder, "out/birch_" + name + ".png"), "png", undefined])]);
  assert.match(readFileSync(join(folder, "out/birch.obj"), "utf8"), /^mtllib birch\.mtl$/m);
  const library = readFileSync(join(folder, "out/birch.mtl"), "utf8");
  assert.match(library, /^newmtl Wood\nKd 0\.\d+ /m);
  assert.match(library, /^map_Kd birch_bark\.png\nmap_Bump birch_bark_normal\.png$/m);
  assert.match(library, /^map_Kd birch_leaf\.png\nmap_d birch_leaf\.png\nmap_Bump birch_leaf_normal\.png$/m);
  for (const output of envelope.outputs) assert.equal(readFileSync(output.path).length, output.bytes);
  assert.equal(job.preview.width, 96);
  assert.equal(envelope.manifest, undefined, "single job without --manifest writes no manifest");
  const first = readFileSync(join(folder, "out/birch.glb"));
  assert.equal(run(["--spec", file]).status, 0);
  assert.deepEqual(readFileSync(join(folder, "out/birch.glb")), first, "deterministic");
}));

test("specs can come from stdin and resolve paths against the working directory", () => workspace(folder => {
  const result = spawnSync(process.execPath, [cli, "generate", "--backend", "js", "--json", "--spec", "-"],
    { encoding: "utf8", cwd: folder, input: JSON.stringify({ project: { branches: 3 }, outputs: [{ path: "tree.obj" }] }) });
  assert.equal(result.status, 0, result.stderr);
  assert.ok(existsSync(join(folder, "tree.obj")));
}));

test("budgets pick the most detailed LOD that fits or fail clearly", () => workspace((folder, spec) => {
  const full = JSON.parse(run(["--spec", spec("full.json", { project: { branches: 30 }, outputs: [{ path: "a.glb" }] })]).stdout);
  const triangles = full.jobs[0].stats.triangles;
  const fitted = JSON.parse(run(["--spec", spec("fit.json", { project: { branches: 30 },
    outputs: [{ path: "b.glb" }], budget: { maxTriangles: triangles - 1 } })]).stdout);
  assert.ok(fitted.jobs[0].lod >= 1);
  assert.ok(fitted.jobs[0].stats.triangles <= triangles - 1);
  const failed = run(["--spec", spec("tiny.json", { project: { branches: 30 }, outputs: [{ path: "c.glb" }], budget: { maxTriangles: 10 } })]);
  assert.equal(failed.status, 3);
  const envelope = JSON.parse(failed.stdout);
  assert.equal(envelope.ok, false);
  assert.equal(envelope.jobs[0].error.code, "BUDGET_EXCEEDED");
  assert.ok(!existsSync(join(folder, "c.glb")));
}));

test("batches and variants write numbered files and a manifest, continuing past failures", () => workspace((folder, spec) => {
  const file = spec("batch.json", { jobs: [
    { name: "oak", project: { branches: 5 }, outputs: [{ path: "forest/oak.glb" }], variants: { count: 3, seed: "random" } },
    { name: "broken", project: { branches: 50 }, outputs: [{ path: "forest/broken.glb" }], budget: { maxTriangles: 5 } },
    { name: "shrub", project: { height: 1.5 }, outputs: [{ path: "forest/shrub.obj" }] }
  ] });
  const result = run(["--spec", file]);
  assert.equal(result.status, 3, "one failed job sets exit code 3");
  const envelope = JSON.parse(result.stdout);
  assert.deepEqual(envelope.jobs.map(job => [job.name, job.ok]),
    [["oak-001", true], ["oak-002", true], ["oak-003", true], ["broken", false], ["shrub", true]]);
  const seeds = envelope.jobs.slice(0, 3).map(job => job.project.seed);
  assert.equal(new Set(seeds).size, 3);
  for (const name of ["oak-001.glb", "oak-002.glb", "oak-003.glb", "shrub.obj"]) assert.ok(existsSync(join(folder, "forest", name)), name);
  assert.equal(envelope.manifest, join(folder, "manifest.json"));
  const manifest = JSON.parse(readFileSync(envelope.manifest, "utf8"));
  // The manifest matches the envelope, with paths relative to the manifest's folder.
  const relativePaths = job => ({ ...job, ...(job.outputs ? { outputs: job.outputs.map(output =>
    ({ ...output, path: relative(folder, output.path).split(sep).join("/") })) } : {}) });
  assert.deepEqual(manifest.jobs, envelope.jobs.map(relativePaths));
  assert.equal(manifest.jobs[0].outputs[0].path, "forest/oak-001.glb");
  const sequential = JSON.parse(run(["--spec", spec("seq.json", { project: { seed: 10 }, outputs: [{ path: "s.obj" }],
    variants: { count: 2 } }), "--manifest", join(folder, "m.json")]).stdout);
  assert.deepEqual(sequential.jobs.map(job => job.project.seed), [10, 11]);
  assert.ok(existsSync(join(folder, "m.json")));
}));

test("invalid specs fail before generating anything", () => workspace((folder, spec) => {
  const cases = [
    [{ outputs: [{ path: "x.fbx" }] }, "INVALID_SPEC", "outputs.0.format"],
    [{ outputs: [{ path: "x.obj", animation: "wind" }] }, "INVALID_SPEC", "outputs.0.animation"],
    [{ colour: "red", outputs: [{ path: "x.obj" }] }, "INVALID_SPEC", "colour"],
    [{ preset: "baobab", outputs: [{ path: "x.obj" }] }, "UNKNOWN_PRESET", "preset"],
    [{ project: { height: 999 }, outputs: [{ path: "x.obj" }] }, "INVALID_PARAMETER", "project.height"],
    [{ project: {} }, "INVALID_SPEC", "outputs"]
  ];
  cases.forEach(([body, code, field], i) => {
    const result = run(["--spec", spec("bad" + i + ".json", body)]);
    assert.equal(result.status, 2, JSON.stringify(body));
    const { error } = JSON.parse(result.stdout);
    assert.equal(error.code, code, JSON.stringify(body));
    assert.equal(error.field, field, JSON.stringify(body));
  });
  assert.ok(!existsSync(join(folder, "x.obj")));
  const missing = run([]);
  assert.equal(JSON.parse(missing.stdout).error.code, "USAGE");
}));
