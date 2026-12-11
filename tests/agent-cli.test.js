import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { project, presets } from "../src/project.js";

const cli = fileURLToPath(new URL("../apps/cli/main.js", import.meta.url));
const run = (args, env = {}) => spawnSync(process.execPath, [cli, ...args], { encoding: "utf8", env: { ...process.env, ...env } });
const parsed = result => JSON.parse(result.stdout);

test("describe lists every parameter with ranges, presets, and codes", () => {
  const result = run(["describe"]);
  assert.equal(result.status, 0, result.stderr);
  const info = parsed(result);
  const defaults = project();
  for (const key of Object.keys(defaults).filter(key => !["version", "volumes", "graph", "pruned", "prunedAt", "pinned", "bends", "spines"].includes(key))) {
    assert.ok(info.parameters[key], "missing " + key);
    assert.deepEqual(info.parameters[key].default, defaults[key], key);
  }
  assert.equal(info.parameters.height.units, "m");
  assert.deepEqual(info.parameters.textures.values, ["none", "procedural"]);
  assert.deepEqual(Object.keys(info.presets), Object.keys(presets));
  assert.equal(info.exitCodes.invalid, 2);
  assert.ok(info.errorCodes.includes("INVALID_PARAMETER"));
  assert.deepEqual(info.graph.connections.leaves.values, ["tips", "branches", "twigs", "trunk", "all", "none"]);
  assert.deepEqual(info.graph.connections.leaves.byForm.rosette, ["trunk", "all", "none"]);
});

// Minimal JSON Schema check covering the keywords our schema uses.
function check(schema, value, path = "$") {
  if (schema.const !== undefined) assert.deepEqual(value, schema.const, path);
  if (schema.enum) assert.ok(schema.enum.includes(value), path + " enum");
  if (schema.oneOf) assert.equal(schema.oneOf.filter(option => { try { check(option, value, path); return true; } catch { return false; } }).length, 1, path + " oneOf");
  const types = [schema.type ?? []].flat();
  if (types.length) {
    const actual = value === null ? "null" : Array.isArray(value) ? "array" : Number.isInteger(value) ? "integer" : typeof value;
    assert.ok(types.includes(actual) || (actual === "integer" && types.includes("number")), path + " type " + actual);
  }
  if (typeof value === "number") {
    if (schema.minimum !== undefined) assert.ok(value >= schema.minimum, path + " minimum");
    if (schema.maximum !== undefined) assert.ok(value <= schema.maximum, path + " maximum");
  }
  if (typeof value === "string" && schema.pattern) assert.match(value, new RegExp(schema.pattern), path);
  if (Array.isArray(value) && schema.items) value.forEach((item, i) => check(schema.items, item, path + "[" + i + "]"));
  if (value && typeof value === "object" && !Array.isArray(value)) {
    for (const key of schema.required ?? []) assert.ok(key in value, path + " requires " + key);
    for (const [key, item] of Object.entries(value)) {
      if (schema.properties?.[key]) check(schema.properties[key], item, path + "." + key);
      else if (schema.additionalProperties === false) assert.fail(path + " has unexpected " + key);
      else if (typeof schema.additionalProperties === "object") check(schema.additionalProperties, item, path + "." + key);
      if (schema.propertyNames?.pattern) assert.match(key, new RegExp(schema.propertyNames.pattern), path + " key");
    }
  }
}

test("schema validates default and edited projects", () => {
  const result = run(["schema"]);
  assert.equal(result.status, 0, result.stderr);
  const projectSchema = parsed(result);
  assert.equal(projectSchema.$schema, "https://json-schema.org/draft/2020-12/schema");
  check(projectSchema, project());
  check(projectSchema, project({ wall: 2, textures: "procedural", pruned: ["branch-2"], pinned: { "branch-1": [1, 1, 0] },
    bends: { trunk: [0.1, 0, 0] }, volumes: [{ kind: "shade", min: [0, 0, 0], max: [1, 1, 1], strength: 0.4 }] }));
  assert.throws(() => check(projectSchema, { height: 999 }));
});

test("--json wraps results and file outputs in an envelope", () => {
  const folder = mkdtempSync(join(tmpdir(), "plants-json-"));
  try {
    const output = join(folder, "tree.glb");
    const result = run(["export", "--branches", "4", "--backend", "js", "--output", output, "--json"]);
    assert.equal(result.status, 0, result.stderr);
    const envelope = parsed(result);
    assert.equal(envelope.ok, true);
    assert.equal(envelope.command, "export");
    assert.equal(envelope.backend, "rust-wasm", "--backend js runs WebAssembly in process");
    assert.deepEqual(envelope.outputs, [{ path: output, format: "glb", bytes: readFileSync(output).length, drawCalls: 2 }]);
    assert.ok(envelope.stats.triangles > 0 && envelope.stats.vertices > 0);
    assert.ok(envelope.stats.bounds.max[1] > 0);
    const inspect = parsed(run(["inspect", "--branches", "4", "--backend", "js", "--json"]));
    assert.equal(inspect.ok, true);
    assert.equal(inspect.result.segments.length, inspect.stats.segments);
    const binary = run(["export", "--format", "glb", "--backend", "js", "--json"]);
    assert.equal(binary.status, 2);
    assert.equal(parsed(binary).error.code, "USAGE");
  } finally {
    rmSync(folder, { recursive: true });
  }
});

test("errors carry codes, fields, allowed values, and exit codes", () => {
  const cases = [
    [["fly"], 2, "UNKNOWN_COMMAND"],
    [["export", "--height", "999"], 2, "INVALID_PARAMETER", "height"],
    [["project", "--textures", "photo"], 2, "INVALID_PARAMETER", "textures"],
    [["project", "--preset", "baobab"], 2, "UNKNOWN_PRESET", "preset"],
    [["project", "--project", "/missing/tree.json"], 2, "READ_FAILED", "project"],
    [["project", "--bogus"], 2, "USAGE"],
    [["project", "--output", "/missing/dir/tree.json"], 4, "WRITE_FAILED", "output"],
    [["export", "--backend", "gpu"], 2, "INVALID_PARAMETER", "backend"]
  ];
  for (const [args, status, code, field] of cases) {
    const result = run([...args, "--json"]);
    assert.equal(result.status, status, args.join(" "));
    const { ok, error } = parsed(result);
    assert.equal(ok, false);
    assert.equal(error.code, code, args.join(" "));
    if (field) assert.equal(error.field, field, args.join(" "));
  }
  assert.deepEqual(parsed(run(["project", "--preset", "baobab", "--json"])).error.allowed, Object.keys(presets));
  const human = run(["export", "--height", "999"]);
  assert.equal(human.stdout, "");
  assert.match(human.stderr, /^plants-3d: Height/);
});

test("the native Rust engine is the default and WebAssembly covers a missing build", () => {
  const built = parsed(run(["inspect", "--branches", "3", "--json"]));
  assert.ok(["rust", "rust-wasm"].includes(built.backend));
  const result = run(["inspect", "--branches", "3", "--json"], { PLANTS3D_ENGINE: "none" });
  assert.equal(result.status, 0, result.stderr);
  const envelope = parsed(result);
  assert.equal(envelope.backend, "rust-wasm");
  assert.match(envelope.warnings[0], /Native Rust engine not built/);
  assert.deepEqual(envelope.stats, built.stats, "native and WebAssembly agree");
  const cuda = parsed(run(["inspect", "--branches", "3", "--backend", "cuda", "--json"]));
  assert.equal(cuda.ok, true);
  assert.ok(cuda.warnings.some(warning => /CUDA generation is not available yet/.test(warning)));
  assert.deepEqual(cuda.stats, built.stats);
});

test("a corrupt WebAssembly engine does not break commands that do not need it", () => {
  const root = mkdtempSync(join(tmpdir(), "plants3d-corrupt-wasm-"));
  try {
    const repo = fileURLToPath(new URL("..", import.meta.url));
    for (const path of ["package.json", "src", "apps/cli", "apps/desktop"]) cpSync(join(repo, path), join(root, path), { recursive: true });
    writeFileSync(join(root, "src/plants-engine.wasm"), "not a wasm module");
    const copy = join(root, "apps/cli/main.js");
    const runCopy = (args, env = {}) => spawnSync(process.execPath, [copy, ...args], { encoding: "utf8", env: { ...process.env, ...env } });
    const described = runCopy(["describe", "--json"]);
    assert.equal(described.status, 0, described.stderr);
    assert.equal(parsed(described).ok, true);
    const generated = runCopy(["inspect", "--json"], { PLANTS3D_ENGINE: "none" });
    assert.notEqual(generated.status, 0);
    const { error } = parsed(generated);
    assert.equal(error.code, "GENERATION_FAILED");
    assert.match(error.message, /could not be loaded/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
