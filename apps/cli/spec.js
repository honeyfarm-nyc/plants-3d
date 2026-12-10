// One-call asset generation from JSON specs, with batches, variants, triangle budgets, and previews.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { basename, dirname, extname, isAbsolute, join, resolve } from "node:path";
import { deflateSync } from "node:zlib";
import { exportAges, glb } from "../../src/glb.js";
import { PlantsError } from "../../src/errors.js";
import { applyPreset, presets, project } from "../../src/project.js";
import { renderPreview } from "../../src/render.js";
import { plantStats, triangleCount } from "../../src/stats.js";
import { mtl, obj } from "../../src/tree.js";

const specError = (field, message, allowed) => new PlantsError("INVALID_SPEC", message, { field, allowed });
const record = value => value !== null && typeof value === "object" && !Array.isArray(value);
const specKeys = ["name", "preset", "project", "outputs", "budget", "preview", "variants"];

async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return Buffer.concat(chunks).toString("utf8");
}

// Reads spec files ("-" is stdin) and returns flat jobs with resolved base folders.
export async function loadJobs(paths) {
  if (!paths?.length) throw new PlantsError("USAGE", "generate needs --spec FILE (or --spec - for stdin)");
  const jobs = [];
  for (const path of paths) {
    let text;
    try {
      text = path === "-" ? await readStdin() : await readFile(path, "utf8");
    } catch (error) {
      throw new PlantsError("READ_FAILED", "Could not read spec " + path + ": " + error.message, { field: "spec" });
    }
    let data;
    try {
      data = JSON.parse(text);
    } catch (error) {
      throw specError("spec", "Spec " + path + " is not valid JSON: " + error.message);
    }
    jobs.push(...expandSpec(data, path === "-" ? process.cwd() : dirname(resolve(path))));
  }
  return jobs;
}

// Expands a parsed spec (single or { jobs }) into jobs whose relative paths resolve against `base`.
export function expandSpec(data, base) {
  const entries = record(data) && Array.isArray(data.jobs) ? data.jobs : [data];
  if (!entries.length) throw specError("jobs", "Spec has no jobs");
  return entries.flatMap((entry, index) => expand(entry, base, entries.length > 1 ? "jobs." + index : ""));
}

function seedFor(seed, index, mode) {
  if (mode === "sequential") return ((seed + index + 2147483648) % 4294967296) - 2147483648;
  let hash = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(index + 1, 0xc2b2ae35);
  hash = Math.imul(hash ^ hash >>> 13, 0x27d4eb2d);
  return (hash ^ hash >>> 16) | 0;
}

function numbered(path, index) {
  const extension = extname(path);
  return path.slice(0, path.length - extension.length) + "-" + String(index + 1).padStart(3, "0") + extension;
}

function expand(spec, base, prefix) {
  const at = field => (prefix ? prefix + "." : "") + field;
  if (!record(spec)) throw specError(prefix || "spec", "Each spec must be a JSON object");
  for (const key of Object.keys(spec)) {
    if (!specKeys.includes(key)) throw specError(at(key), "Unknown spec field " + key, specKeys);
  }
  if (spec.preset !== undefined && !Object.hasOwn(presets, spec.preset)) {
    throw new PlantsError("UNKNOWN_PRESET", "Unknown preset " + spec.preset, { field: at("preset"), allowed: Object.keys(presets) });
  }
  if (spec.project !== undefined && !record(spec.project)) throw specError(at("project"), "project must be an object");
  if (!Array.isArray(spec.outputs) && !spec.preview) {
    throw specError(at("outputs"), "Give at least one output or a preview");
  }
  const outputs = (spec.outputs ?? []).map((output, i) => {
    const field = at("outputs." + i);
    if (!record(output) || typeof output.path !== "string" || !output.path) throw specError(field + ".path", "Each output needs a path");
    const format = output.format ?? (output.path.toLowerCase().endsWith(".glb") ? "glb" : output.path.toLowerCase().endsWith(".obj") ? "obj" : null);
    if (!["glb", "obj"].includes(format)) throw specError(field + ".format", "Use a .glb or .obj path, or set format", ["glb", "obj"]);
    const animation = output.animation ?? "none";
    if (!["none", "growth", "wind"].includes(animation)) throw specError(field + ".animation", "Invalid animation", ["none", "growth", "wind"]);
    if (format === "obj" && animation !== "none") throw specError(field + ".animation", "Animation export requires GLB");
    if (output.lod !== undefined && ![0, 1, 2].includes(output.lod)) throw specError(field + ".lod", "lod must be 0, 1, or 2", [0, 1, 2]);
    return { path: output.path, format, animation, lod: output.lod };
  });
  const maxTriangles = spec.budget?.maxTriangles;
  if (spec.budget !== undefined && (!record(spec.budget) || !Number.isInteger(maxTriangles) || maxTriangles < 1)) {
    throw specError(at("budget.maxTriangles"), "budget.maxTriangles must be a positive integer");
  }
  if (spec.preview !== undefined && (!record(spec.preview) || typeof spec.preview.path !== "string")) {
    throw specError(at("preview.path"), "preview needs a path");
  }
  const variants = spec.variants;
  if (variants !== undefined && (!record(variants) || !Number.isInteger(variants.count) ||
      variants.count < 1 || variants.count > 1000 || !["sequential", "random", undefined].includes(variants.seed))) {
    throw specError(at("variants"), "variants needs count 1-1000 and seed sequential or random");
  }
  const settings = { ...(spec.preset ? applyPreset({}, spec.preset) : {}), ...(spec.project ?? {}) };
  let state;
  try {
    state = project(settings);
  } catch (error) {
    if (error instanceof PlantsError) error.field = at("project." + (error.field ?? ""));
    throw error;
  }
  const place = path => isAbsolute(path) ? path : resolve(base, path);
  const count = variants?.count ?? 1;
  return Array.from({ length: count }, (_, index) => {
    const name = (spec.name ?? (spec.preset ?? "plant")) + (variants ? "-" + String(index + 1).padStart(3, "0") : "");
    const path = p => place(variants ? numbered(p, index) : p);
    return {
      name, base,
      state: variants ? project({ ...state, seed: seedFor(state.seed, index, variants.seed ?? "sequential") }) : state,
      outputs: outputs.map(output => ({ ...output, path: path(output.path) })),
      budget: maxTriangles,
      preview: spec.preview && { ...spec.preview, path: path(spec.preview.path) }
    };
  });
}

async function save(path, content) {
  try {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, content);
  } catch (error) {
    throw new PlantsError("WRITE_FAILED", "Could not write " + path + ": " + error.message, { field: "outputs" });
  }
  return typeof content === "string" ? Buffer.byteLength(content) : content.length;
}

// Generates one job; returns its manifest entry. Throws PlantsError on failure.
export async function runJob(job, engine) {
  const cache = new Map();
  async function geometry(lod, ages) {
    const key = lod + ":" + ages.join(",");
    if (!cache.has(key)) cache.set(key, engine.generate({ ...job.state, lod }, ages, true));
    return cache.get(key);
  }
  // Pick the most detailed LOD (from the project's own) that fits the budget.
  let lod = job.state.lod;
  if (job.budget) {
    for (; lod <= 2; lod++) {
      const { meshes: [surface] } = await geometry(lod, [job.state.age]);
      if (triangleCount(surface) <= job.budget) break;
    }
    if (lod > 2) {
      const { meshes: [surface] } = await geometry(2, [job.state.age]);
      throw new PlantsError("BUDGET_EXCEEDED", "Lowest detail has " + triangleCount(surface) +
        " triangles, over the budget of " + job.budget + ". Reduce branches, twigs, or leaves.", { field: "budget.maxTriangles" });
    }
  }
  const outputs = [];
  let backend;
  for (const output of job.outputs) {
    const level = output.lod ?? lod;
    const state = { ...job.state, lod: level };
    const ages = exportAges(state.age, output.animation);
    const result = await geometry(level, ages);
    backend = result.backend;
    const triangles = triangleCount(result.meshes[0]);
    if (job.budget && triangles > job.budget) {
      throw new PlantsError("BUDGET_EXCEEDED", output.path + " has " + triangles + " triangles at LOD " + level +
        ", over the budget of " + job.budget, { field: "outputs.lod" });
    }
    const byAge = new Map(ages.map((age, index) => [age, result.meshes[index]]));
    const materials = output.format === "obj" ? basename(output.path).replace(/\.[^.]*$/, "") + ".mtl" : null;
    const content = output.format === "obj" ? obj(state, result.meshes[0], { materials })
      : glb(state, { animation: output.animation, meshAtAge: age => byAge.get(age) });
    outputs.push({ path: output.path, format: output.format, animation: output.animation, lod: level,
      triangles, bytes: await save(output.path, content) });
    if (materials) {
      const path = join(dirname(output.path), materials);
      outputs.push({ path, format: "mtl", bytes: await save(path, mtl(state)) });
    }
  }
  const main = await geometry(lod, [job.state.age]);
  backend ??= main.backend;
  const entry = { name: job.name, ok: true, backend, lod, project: { ...job.state, lod },
    stats: plantStats(main.trees[0], main.meshes[0]), outputs };
  if (job.preview) {
    const { path, views, size, background } = job.preview;
    const image = renderPreview({ ...job.state, lod }, main.meshes[0], { views, size, background, deflate: deflateSync });
    entry.preview = { path, format: "png", width: image.width, height: image.height, views: image.views,
      bytes: await save(path, image.png) };
  }
  return entry;
}
