// One-call asset generation from JSON specs, with batches, variants, triangle budgets, and previews.
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { basename, dirname, extname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { deflateSync, inflateSync } from "node:zlib";
import { embedImages, resolveImages } from "./images.js";
import { textureFiles } from "../../src/texture-files.js";
import { billboardGlb, drawCalls, exportAges, glb, glbScene, impostorGlb, instancingModes, meshDrawCalls, windDataModes } from "../../src/glb.js";
import { cliVersion } from "../../src/describe.js";
import { PlantsError } from "../../src/errors.js";
import { applyPreset, presets, project } from "../../src/project.js";
import { applyNodePreset, nodePresets, validNodePreset } from "../../src/node-presets.js";
import { billboardAtlas, impostorAtlas, renderPreview } from "../../src/render.js";
import { plantStats, triangleCount } from "../../src/stats.js";
import { mtl, obj } from "../../src/tree.js";
import { usda } from "../../src/usd.js";

const specError = (field, message, allowed) => new PlantsError("INVALID_SPEC", message, { field, allowed });
const record = value => value !== null && typeof value === "object" && !Array.isArray(value);
const specKeys = ["name", "preset", "nodePresets", "project", "outputs", "budget", "preview", "variants", "batch"];
const forestKeys = ["name", "forest", "assets", "placements", "scene", "instancing", "quantize", "budget"];
const forestFields = ["seed", "area", "count", "spacing", "scale", "rotate", "species", "lod"];
const speciesKeys = ["name", "preset", "nodePresets", "project", "weight", "variants"];
export const sha256 = content => createHash("sha256").update(content).digest("hex");

// Output paths may name a job's {name}, {preset}, {seed}, and {index} (1-based, zero-padded to 3 digits).
function fill(path, values) {
  return path.replace(/\{(name|preset|seed|index)\}/g, (_, key) => String(values[key]));
}
const templated = path => /\{(name|preset|seed|index)\}/.test(path);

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
  if (spec.forest !== undefined) return [expandForest(spec, base, at)];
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
    const format = output.format ?? output.path.toLowerCase().match(/\.(glb|obj|usda)$/)?.[1] ?? null;
    if (!["glb", "obj", "usda"].includes(format)) throw specError(field + ".format", "Use a .glb, .obj or .usda path, or set format", ["glb", "obj", "usda"]);
    const animation = output.animation ?? "none";
    if (!["none", "growth", "wind"].includes(animation)) throw specError(field + ".animation", "Invalid animation", ["none", "growth", "wind"]);
    if (format !== "glb" && animation !== "none") throw specError(field + ".animation", "Animation export requires GLB");
    if (output.lod !== undefined && ![0, 1, 2].includes(output.lod)) throw specError(field + ".lod", "lod must be 0, 1, or 2", [0, 1, 2]);
    const windData = output.windData ?? "attributes";
    if (!windDataModes.includes(windData)) throw specError(field + ".windData", "Invalid wind data mode", windDataModes);
    if (format !== "glb" && output.windData !== undefined) throw specError(field + ".windData", "Wind data export requires GLB");
    const billboard = output.billboard;
    if (billboard !== undefined) {
      if (billboard !== true && (!record(billboard) || Object.keys(billboard).some(key => !["planes", "size"].includes(key)))) {
        throw specError(field + ".billboard", "billboard is true or { planes?: 1-8, size?: 64-2048 }");
      }
      if (format !== "glb") throw specError(field + ".billboard", "Billboard export requires GLB");
      if (animation !== "none") throw specError(field + ".animation", "Billboards are not animated");
    }
    const impostor = output.impostor;
    if (impostor !== undefined) {
      if (impostor !== true && (!record(impostor) || Object.keys(impostor).some(key => !["frames", "size", "hemi"].includes(key)))) {
        throw specError(field + ".impostor", "impostor is true or { frames?: 2-32, size?: 16-512, hemi?: true|false }");
      }
      if (billboard) throw specError(field + ".impostor", "An output is a billboard or an impostor, not both");
      if (format !== "glb") throw specError(field + ".impostor", "Impostor export requires GLB");
      if (animation !== "none") throw specError(field + ".animation", "Impostors are not animated");
    }
    if (output.quantize !== undefined && typeof output.quantize !== "boolean") throw specError(field + ".quantize", "quantize must be true or false");
    if (output.quantize && (format !== "glb" || animation !== "none" || billboard || impostor)) {
      throw specError(field + ".quantize", "Quantization applies to unanimated GLB mesh outputs");
    }
    return { path: output.path, format, animation, lod: output.lod, windData, ...(output.quantize ? { quantize: true } : {}),
      ...(billboard ? { billboard: billboard === true ? {} : billboard } : {}),
      ...(impostor ? { impostor: impostor === true ? {} : impostor } : {}) };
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
  const nodePresetList = specNodePresets(spec.nodePresets, base, at("nodePresets"));
  // A named batch crosses presets with explicit seeds; variants derive seeds from the project's own.
  const batch = spec.batch;
  if (batch !== undefined) {
    if (!record(batch) || Object.keys(batch).some(key => !["presets", "seeds"].includes(key))) {
      throw specError(at("batch"), "batch takes presets and seeds", ["presets", "seeds"]);
    }
    if (variants !== undefined) throw specError(at("batch"), "Use either batch or variants, not both");
    if (batch.presets !== undefined && (!Array.isArray(batch.presets) || !batch.presets.length || batch.presets.length > 100)) {
      throw specError(at("batch.presets"), "batch.presets must list 1-100 preset IDs");
    }
    for (const [i, id] of (batch.presets ?? []).entries()) {
      if (!Object.hasOwn(presets, id)) {
        throw new PlantsError("UNKNOWN_PRESET", "Unknown preset " + id, { field: at("batch.presets." + i), allowed: Object.keys(presets) });
      }
    }
    if (batch.seeds !== undefined && (!Array.isArray(batch.seeds) || !batch.seeds.length || batch.seeds.length > 1000 ||
        !batch.seeds.every(seed => Number.isInteger(seed) && seed >= -2147483648 && seed <= 2147483647))) {
      throw specError(at("batch.seeds"), "batch.seeds must list 1-1000 integer seeds");
    }
  }
  const choices = batch?.presets ?? [spec.preset];
  const states = choices.map(preset => {
    let configured = preset ? applyPreset({}, preset) : {};
    for (const nodePreset of nodePresetList) configured = applyNodePreset(project(configured), nodePreset);
    const settings = { ...configured, ...(spec.project ?? {}) };
    try {
      const state = project(settings);
      // Image paths in a spec are relative to the spec file.
      return [preset, { ...state, images: resolveImages(state.images, base) }];
    } catch (error) {
      if (error instanceof PlantsError) error.field = at("project." + (error.field ?? ""));
      throw error;
    }
  });
  const place = path => isAbsolute(path) ? path : resolve(base, path);
  const runs = [];
  for (const [preset, state] of states) {
    const seeds = batch?.seeds ?? (variants
      ? Array.from({ length: variants.count }, (_, index) => seedFor(state.seed, index, variants.seed ?? "sequential"))
      : [state.seed]);
    for (const seed of seeds) runs.push({ preset, state: seed === state.seed ? state : project({ ...state, seed }), seed });
  }
  const many = runs.length > 1;
  return runs.map(({ preset, state, seed }, index) => {
    const stem = spec.name ?? preset ?? "plant";
    const name = batch ? [stem, ...(batch.presets && spec.name ? [preset] : []), seed].join("-")
      : stem + (variants ? "-" + String(index + 1).padStart(3, "0") : "");
    const values = { name, preset: preset ?? "custom", seed, index: String(index + 1).padStart(3, "0") };
    const path = p => place(templated(p) ? fill(p, values) : many ? numbered(p, index) : p);
    return {
      name, base, preset, state,
      outputs: outputs.map(output => ({ ...output, path: path(output.path) })),
      budget: maxTriangles,
      preview: spec.preview && { ...spec.preview, path: path(spec.preview.path) }
    };
  });
}

// Mulberry32: a small deterministic generator for forest layouts.
function generator(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ t >>> 15, t | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

// A forest spec: a few reusable asset variants per species, scattered as instances over a rectangle centred on
// the origin with a minimum spacing. Writes the assets, a placements JSON, and optionally an instanced scene GLB.
// Node presets in a spec or forest species entry: built-in IDs, preset objects, or .json preset files relative to the spec.
function specNodePresets(list, base, field) {
  if (list === undefined) return [];
  if (!Array.isArray(list) || list.length > 20) throw specError(field, "nodePresets must be a list of up to 20 node presets");
  return list.map((reference, i) => {
    const at = field + "." + i;
    if (typeof reference === "string" && /\.json$/i.test(reference) && !Object.hasOwn(nodePresets, reference)) {
      let data;
      try {
        data = JSON.parse(readFileSync(resolve(base, reference), "utf8"));
      } catch (error) {
        throw new PlantsError("READ_FAILED", "Could not read node preset " + reference + ": " + error.message, { field: at });
      }
      return validNodePreset(data, at);
    }
    if (typeof reference === "string") {
      if (!Object.hasOwn(nodePresets, reference)) {
        throw new PlantsError("UNKNOWN_PRESET", "Unknown node preset " + reference, { field: at, allowed: Object.keys(nodePresets) });
      }
      return nodePresets[reference];
    }
    return validNodePreset(reference, at);
  });
}

function expandForest(spec, base, at) {
  for (const key of Object.keys(spec)) {
    if (!forestKeys.includes(key)) throw specError(at(key), "Unknown forest spec field " + key, forestKeys);
  }
  const forest = spec.forest;
  if (!record(forest)) throw specError(at("forest"), "forest must be an object");
  if (spec.instancing !== undefined && !instancingModes.includes(spec.instancing)) {
    throw specError(at("instancing"), "instancing must be nodes or gpu", instancingModes);
  }
  if (spec.quantize !== undefined && typeof spec.quantize !== "boolean") throw specError(at("quantize"), "quantize must be true or false");
  for (const key of Object.keys(forest)) {
    if (!forestFields.includes(key)) throw specError(at("forest." + key), "Unknown forest field " + key, forestFields);
  }
  const number = (value, low, high) => typeof value === "number" && Number.isFinite(value) && value >= low && value <= high;
  const seed = forest.seed ?? 1;
  if (!Number.isInteger(seed) || seed < -2147483648 || seed > 2147483647) throw specError(at("forest.seed"), "forest.seed must be an integer");
  const area = forest.area ?? [20, 20];
  if (!Array.isArray(area) || area.length !== 2 || !area.every(side => number(side, 0.1, 10000))) {
    throw specError(at("forest.area"), "forest.area must be [width, depth] in metres (0.1-10000)");
  }
  const count = forest.count ?? 10;
  if (!Number.isInteger(count) || count < 1 || count > 100000) throw specError(at("forest.count"), "forest.count must be 1-100000");
  const spacing = forest.spacing ?? 0;
  if (!number(spacing, 0, 1000)) throw specError(at("forest.spacing"), "forest.spacing must be 0-1000 metres");
  const scale = forest.scale ?? [1, 1];
  if (!Array.isArray(scale) || scale.length !== 2 || !scale.every(value => number(value, 0.05, 20)) || scale[0] > scale[1]) {
    throw specError(at("forest.scale"), "forest.scale must be [min, max] between 0.05 and 20");
  }
  if (forest.rotate !== undefined && typeof forest.rotate !== "boolean") throw specError(at("forest.rotate"), "forest.rotate must be true or false");
  if (forest.lod !== undefined && ![0, 1, 2].includes(forest.lod)) throw specError(at("forest.lod"), "lod must be 0, 1, or 2", [0, 1, 2]);
  if (!Array.isArray(forest.species) || !forest.species.length || forest.species.length > 50) {
    throw specError(at("forest.species"), "forest.species must list 1-50 species");
  }
  const names = new Set();
  const species = forest.species.map((entry, i) => {
    const field = at("forest.species." + i);
    if (!record(entry)) throw specError(field, "Each species must be an object");
    for (const key of Object.keys(entry)) {
      if (!speciesKeys.includes(key)) throw specError(field + "." + key, "Unknown species field " + key, speciesKeys);
    }
    if (entry.preset !== undefined && !Object.hasOwn(presets, entry.preset)) {
      throw new PlantsError("UNKNOWN_PRESET", "Unknown preset " + entry.preset, { field: field + ".preset", allowed: Object.keys(presets) });
    }
    if (entry.project !== undefined && !record(entry.project)) throw specError(field + ".project", "project must be an object");
    if (entry.weight !== undefined && !number(entry.weight, 0.001, 1000)) throw specError(field + ".weight", "weight must be 0.001-1000");
    if (entry.variants !== undefined && (!Number.isInteger(entry.variants) || entry.variants < 1 || entry.variants > 100)) {
      throw specError(field + ".variants", "variants must be 1-100");
    }
    const name = entry.name ?? entry.preset ?? "species-" + (i + 1);
    if (typeof name !== "string" || !/^[a-z0-9-]{1,64}$/.test(name)) throw specError(field + ".name", "name must be 1-64 of a-z, 0-9, and -");
    if (names.has(name)) throw specError(field + ".name", "Species names must be unique; set name");
    names.add(name);
    let configured = entry.preset ? applyPreset({}, entry.preset) : {};
    for (const preset of specNodePresets(entry.nodePresets, base, field + ".nodePresets")) {
      configured = applyNodePreset(project(configured), preset);
    }
    let state;
    try {
      state = project({ ...configured, ...(entry.project ?? {}),
        ...(forest.lod !== undefined ? { lod: forest.lod } : {}) });
      state = { ...state, images: resolveImages(state.images, base) };
    } catch (error) {
      if (error instanceof PlantsError) error.field = field + ".project." + (error.field ?? "");
      throw error;
    }
    return { name, preset: entry.preset, state, weight: entry.weight ?? 1, variants: entry.variants ?? 1 };
  });
  const template = spec.assets ?? "assets/{name}.glb";
  if (typeof template !== "string" || !/\.(glb|obj)$/i.test(template)) throw specError(at("assets"), "assets must be a .glb or .obj path template");
  if (typeof spec.placements !== "string" || !spec.placements.toLowerCase().endsWith(".json")) {
    throw specError(at("placements"), "placements needs a .json path");
  }
  if (spec.scene !== undefined && (typeof spec.scene !== "string" || !spec.scene.toLowerCase().endsWith(".glb"))) {
    throw specError(at("scene"), "scene needs a .glb path");
  }
  if (spec.scene !== undefined && !template.toLowerCase().endsWith(".glb")) {
    throw specError(at("scene"), "An instanced scene needs .glb assets");
  }
  const maxTriangles = spec.budget?.maxTriangles;
  if (spec.budget !== undefined && (!record(spec.budget) || !Number.isInteger(maxTriangles) || maxTriangles < 1)) {
    throw specError(at("budget.maxTriangles"), "budget.maxTriangles must be a positive integer");
  }
  const place = path => isAbsolute(path) ? path : resolve(base, path);
  // Asset variants: each species' seed sequence, named <species>-<n>.
  const assets = species.flatMap(entry => Array.from({ length: entry.variants }, (_, k) => {
    const name = entry.name + "-" + (k + 1);
    const state = k === 0 ? entry.state : project({ ...entry.state, seed: seedFor(entry.state.seed, k, "random") });
    const path = place(templated(template) ? fill(template, { name, preset: entry.preset ?? "custom", seed: state.seed,
      index: String(k + 1).padStart(3, "0") }) : numbered(template, k));
    return { name, species: entry.name, preset: entry.preset, state, path,
      format: template.toLowerCase().endsWith(".obj") ? "obj" : "glb" };
  }));
  // Placements: dart throwing with a minimum spacing, then species by weight, a variant, a turn, and a scale.
  const random = generator(seed);
  const points = [];
  for (let attempt = 0; attempt < count * 30 && points.length < count; attempt++) {
    const x = (random() - 0.5) * area[0], z = (random() - 0.5) * area[1];
    if (points.every(([px, pz]) => (px - x) ** 2 + (pz - z) ** 2 >= spacing * spacing)) points.push([x, z]);
  }
  const total = species.reduce((sum, entry) => sum + entry.weight, 0);
  const round = value => Math.round(value * 1e4) / 1e4;
  const instances = points.map(([x, z], i) => {
    let pick = random() * total;
    const entry = species.find(item => (pick -= item.weight) < 0) ?? species[species.length - 1];
    const variant = Math.floor(random() * entry.variants);
    const rotation = forest.rotate === false ? 0 : random() * 2 * Math.PI;
    const size = scale[0] + (scale[1] - scale[0]) * random();
    return { id: "tree-" + String(i + 1).padStart(4, "0"), asset: entry.name + "-" + (variant + 1),
      position: [round(x), 0, round(z)], rotation: round(rotation), scale: round(size) };
  });
  return { kind: "forest", name: spec.name ?? "forest", base, seed, area, count, spacing, assets, instances,
    placements: place(spec.placements), scene: spec.scene && place(spec.scene), budget: maxTriangles,
    instancing: spec.instancing ?? "nodes", quantize: spec.quantize ?? false };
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
// Generates geometry for `state`, cached by LOD and ages, and picks the most detailed LOD (from the project's own)
// that fits `budget`.
function geometryFor(engine, base) {
  const cache = new Map();
  const geometry = (lod, ages) => {
    const key = lod + ":" + ages.join(",");
    if (!cache.has(key)) cache.set(key, engine.generate({ ...base, lod }, ages, true));
    return cache.get(key);
  };
  async function fit(budget) {
    let lod = base.lod;
    if (!budget) return lod;
    for (; lod <= 2; lod++) {
      const { meshes: [surface] } = await geometry(lod, [base.age]);
      if (triangleCount(surface) <= budget) return lod;
    }
    const { meshes: [surface] } = await geometry(2, [base.age]);
    throw new PlantsError("BUDGET_EXCEEDED", "Lowest detail has " + triangleCount(surface) +
      " triangles, over the budget of " + budget + ". Reduce branches, twigs, or leaves.", { field: "budget.maxTriangles" });
  }
  return { geometry, fit };
}

// Writes a file and returns its manifest record: bytes and a SHA-256 checksum.
async function written(path, content) {
  return { bytes: await save(path, content), sha256: sha256(content) };
}

// Texture images an OBJ or USD output references, written beside it.
async function textureOutputs(path, files) {
  const outputs = [];
  for (const file of files) {
    const target = join(dirname(path), file.name);
    outputs.push({ path: target, format: file.mime === "image/jpeg" ? "jpg" : "png", ...await written(target, file.bytes) });
  }
  return outputs;
}

// Generates one job; returns its manifest entry. Throws PlantsError on failure.
export async function runJob(job, engine) {
  if (job.kind === "forest") return runForest(job, engine);
  const { geometry, fit } = geometryFor(engine, job.state);
  const lod = await fit(job.budget);
  const outputs = [];
  let backend;
  // Exports and previews embed the images; the manifest keeps the paths.
  const embedded = await embedImages(job.state);
  for (const output of job.outputs) {
    const level = output.lod ?? lod;
    const state = { ...embedded, lod: level };
    const ages = exportAges(state.age, output.animation);
    const result = await geometry(level, ages);
    backend = result.backend;
    if (output.impostor) {
      let atlas;
      try {
        atlas = impostorAtlas(state, result.meshes[0], { ...output.impostor, inflate: inflateSync });
      } catch (error) {
        if (error instanceof PlantsError) error.field = "outputs." + error.field;
        throw error;
      }
      outputs.push({ path: output.path, format: "glb", impostor: { frames: atlas.frames, size: atlas.size,
        layout: atlas.hemi ? "hemi-octahedral" : "octahedral", radius: Math.round(atlas.radius * 1e4) / 1e4 }, lod: level, triangles: 2,
        drawCalls: 1, ...await written(output.path, impostorGlb(state, atlas, { deflate: deflateSync, geometry: result.meshes[0] })) });
      continue;
    }
    if (output.billboard) {
      let atlas;
      try {
        atlas = billboardAtlas(state, result.meshes[0], { ...output.billboard, inflate: inflateSync });
      } catch (error) {
        if (error instanceof PlantsError) error.field = "outputs." + error.field;
        throw error;
      }
      outputs.push({ path: output.path, format: "glb", billboard: { planes: atlas.cells.length, size: atlas.height,
        extent: Math.round(atlas.extent * 1e4) / 1e4 }, lod: level, triangles: atlas.cells.length * 2,
        drawCalls: 1, ...await written(output.path, billboardGlb(state, atlas, { deflate: deflateSync })) });
      continue;
    }
    const triangles = triangleCount(result.meshes[0]);
    if (job.budget && triangles > job.budget) {
      throw new PlantsError("BUDGET_EXCEEDED", output.path + " has " + triangles + " triangles at LOD " + level +
        ", over the budget of " + job.budget, { field: "outputs.lod" });
    }
    const byAge = new Map(ages.map((age, index) => [age, result.meshes[index]]));
    const stem = basename(output.path).replace(/\.[^.]*$/, "");
    const materials = output.format === "obj" ? stem + ".mtl" : null;
    const textures = output.format !== "glb" ? textureFiles(state, stem, { deflate: deflateSync, geometry: result.meshes[0] }) : { files: [], maps: {} };
    const content = output.format === "obj" ? obj(state, result.meshes[0], { materials })
      : output.format === "usda" ? usda(state, result.meshes[0], { name: stem, maps: textures.maps })
      : glb(state, { animation: output.animation, windData: output.windData, quantize: output.quantize, meshAtAge: age => byAge.get(age) });
    outputs.push({ path: output.path, format: output.format, animation: output.animation, lod: level,
      ...(output.format === "glb" ? { drawCalls: meshDrawCalls(result.meshes[0]) } : {}),
      ...(output.windData !== "attributes" ? { windData: output.windData } : {}), triangles, ...await written(output.path, content) });
    if (materials) {
      const path = join(dirname(output.path), materials);
      outputs.push({ path, format: "mtl", ...await written(path, mtl(state, { maps: textures.maps })) });
    }
    outputs.push(...await textureOutputs(output.path, textures.files));
  }
  const main = await geometry(lod, [job.state.age]);
  backend ??= main.backend;
  const entry = { name: job.name, ok: true, backend, lod, ...(job.preset ? { preset: job.preset } : {}),
    project: { ...job.state, lod }, stats: plantStats(main.trees[0], main.meshes[0]), outputs };
  if (job.preview) {
    const { path, views, size, background } = job.preview;
    const image = renderPreview({ ...embedded, lod }, main.meshes[0], { views, size, background, deflate: deflateSync,
      inflate: inflateSync });
    if (image.warnings.length) entry.warnings = image.warnings;
    entry.preview = { path, format: "png", width: image.width, height: image.height, views: image.views,
      ...await written(path, image.png) };
  }
  return entry;
}

// Forest job: writes each asset variant once, the placements JSON, and the optional instanced scene GLB.
async function runForest(job, engine) {
  const records = [];
  const built = [];
  let backend;
  for (const asset of job.assets) {
    const { geometry, fit } = geometryFor(engine, asset.state);
    let lod;
    try {
      lod = await fit(job.budget);
    } catch (error) {
      if (error instanceof PlantsError) error.message = asset.name + ": " + error.message;
      throw error;
    }
    const state = { ...await embedImages(asset.state), lod };
    const result = await geometry(lod, [state.age]);
    backend = result.backend;
    const [tree, surface] = [result.trees[0], result.meshes[0]];
    const materials = asset.format === "obj" ? basename(asset.path).replace(/\.[^.]*$/, "") + ".mtl" : null;
    const content = asset.format === "obj" ? obj(state, surface, { materials }) : glb(state, { meshAtAge: () => surface });
    const file = await written(asset.path, content);
    if (materials) {
      const textures = textureFiles(state, basename(asset.path).replace(/\.[^.]*$/, ""), { deflate: deflateSync, geometry: surface });
      await written(join(dirname(asset.path), materials), mtl(state, { maps: textures.maps }));
      await textureOutputs(asset.path, textures.files);
    }
    const stats = plantStats(tree, surface);
    const species = asset.preset ? presets[asset.preset] : null;
    records.push({ name: asset.name, species: asset.species, path: asset.path, format: asset.format,
      ...(asset.preset ? { preset: asset.preset, presetVersion: species.version, scientificName: species.scientificName } : {}),
      seed: state.seed, lod, project: { ...asset.state, lod }, stats,
      ...(asset.format === "glb" ? { drawCalls: meshDrawCalls(surface) } : {}), ...file });
    built.push({ name: asset.name, state, geometry: surface });
  }
  const index = new Map(records.map((record, i) => [record.name, i]));
  const folder = dirname(job.placements);
  const portable = path => relative(folder, path).split(sep).join("/");
  const heights = new Map(records.map(record => [record.name, record.stats.bounds.max[1]]));
  const instances = job.instances.map(instance => ({ ...instance,
    height: Math.round(heights.get(instance.asset) * instance.scale * 1e4) / 1e4 }));
  const placements = {
    tool: "plants-3d", version: cliVersion, name: job.name, units: "metres, Y-up", seed: job.seed,
    area: job.area, spacing: job.spacing, requested: job.count, placed: instances.length,
    assets: records.map(({ path, ...record }) => ({ ...record, path: portable(path) })),
    instances
  };
  const outputs = [{ path: job.placements, format: "json", ...await written(job.placements, JSON.stringify(placements, null, 2) + "\n") }];
  if (job.scene) {
    const sceneAssets = built.map(asset => ({ ...asset, extras: { asset: asset.name } }));
    const sceneInstances = instances.map(instance => ({
      name: instance.id, asset: index.get(instance.asset), position: instance.position, rotation: instance.rotation,
      scale: instance.scale, extras: { asset: instance.asset } }));
    const scene = glbScene(sceneAssets, sceneInstances, { name: job.name, instancing: job.instancing, quantize: job.quantize });
    outputs.push({ path: job.scene, format: "glb", instancing: job.instancing, ...(job.quantize ? { quantize: true } : {}),
      drawCalls: drawCalls(sceneAssets, sceneInstances, job.instancing), ...await written(job.scene, scene) });
  }
  outputs.push(...records.map(record => ({ path: record.path, format: record.format, asset: record.name,
    ...(record.drawCalls === undefined ? {} : { drawCalls: record.drawCalls }),
    triangles: record.stats.triangles, bytes: record.bytes, sha256: record.sha256 })));
  const warnings = instances.length < job.count
    ? ["Placed " + instances.length + " of " + job.count + " trees; reduce forest.spacing or enlarge forest.area."] : [];
  return { name: job.name, ok: true, kind: "forest", backend, seed: job.seed, placed: instances.length,
    requested: job.count, assets: records.length,
    triangles: instances.reduce((sum, instance) => sum + records[index.get(instance.asset)].stats.triangles, 0),
    outputs, ...(warnings.length ? { warnings } : {}) };
}
