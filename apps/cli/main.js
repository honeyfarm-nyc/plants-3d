import { parseArgs } from "node:util";
import { deflateSync, inflateSync } from "node:zlib";
import { readFile, writeFile } from "node:fs/promises";
import { applyPreset, categories, connections, fields, forms, leafSourceAfter, materials, presets, project, segmentId } from "../../src/project.js";
import { mtl, obj } from "../../src/tree.js";
import { usda } from "../../src/usd.js";

import { billboardGlb, exportAges, glb, impostorGlb, meshDrawCalls, windDataModes } from "../../src/glb.js";
import { catalogue, cliVersion, schema } from "../../src/describe.js";
import { errorEnvelope, exitCodeFor, invalid, PlantsError } from "../../src/errors.js";
import { plantStats } from "../../src/stats.js";
import { faceGroups } from "../../src/surfaces.js";
import { billboardAtlas, impostorAtlas, renderPreview } from "../../src/render.js";
import { createEngine } from "./engine.js";
import { embedImages, relativeImages, resolveImages } from "./images.js";
import { applyNodePreset, resolveNodePreset } from "../../src/node-presets.js";
import { textureFiles } from "../../src/texture-files.js";
import { usesTextures } from "../../src/textures.js";
import { imageSlots } from "../../src/images.js";
import { loadJobs, runJob } from "./spec.js";
import { basename, dirname, join, relative, resolve, sep } from "node:path";

const commands = ["describe", "schema", "presets", "generate", "mcp", "project", "inspect", "timeline", "export", "render"];

const help = `Plants 3D CLI

  node apps/cli/main.js describe            machine-readable parameters, presets, and codes
  node apps/cli/main.js schema              JSON Schema for .plants.json projects
  node apps/cli/main.js presets [--category tree|shrub|flower|small-plant|grass|climber|cactus] [--json]
                                            species library: IDs, names, categories, descriptions
  node apps/cli/main.js mcp [--backend B]   Model Context Protocol server on stdio for AI agents
  node apps/cli/main.js generate --spec FILE|- [--spec FILE ...] [--manifest FILE] [--backend B] [--json]
                                            one-call assets from JSON specs (outputs, budget, preview, variants)

  node apps/cli/main.js project [--project FILE] [options] [--output FILE]
  node apps/cli/main.js inspect [--project FILE] [options] [--output FILE]
  node apps/cli/main.js timeline [--project FILE] [--frames N] [--from N] [--to N] [--output FILE]
  node apps/cli/main.js export [--project FILE] [options] --output FILE
  node apps/cli/main.js render [--project FILE] [options] [--views front,side,top] [--size N] --output FILE.png

  project writes editable project JSON; inspect writes the hierarchy and mesh counts.
  timeline samples maturity between --from and --to (defaults: 12 frames, 0 to 1).
  export writes a Y-up OBJ or GLB. --animation selects a GLB animation. Omit --output to write to stdout.

  --form woody|stem|rosette|grass|fern|succulent|bulb|climber|palm|cactus|bamboo --frond-type pinnate|fan --frond-length N
  --bamboo-habit clumping|running --internodes N
  --bark-style furrowed|plated|smooth --bark-relief N --knots N --moss N --moss-color HEX
  --cactus-shape columnar|globular|pads --ribs N --rib-depth N --spine-length N --spine-color HEX --stem-diameter N --leaf-width N --leaf-angle N
  --inflorescence none|single|spike|raceme|umbel|head --flower-size N --petals N --florets N
  --flower-shape flat|cup|bell|trumpet|tube|corona --flower-depth N --flower-flare N
  --floret-spacing N --flower-angle N --stalk-length N --flower-color '#RRGGBB' --center-color '#RRGGBB'
  --leaf-shape card|elliptic|ovate|obovate|lanceolate|linear|needle|round|cordate|lobed --leaf-profile W,W,...|none
  --petiole N --leaf-droop N --leaf-fold N --leaf-facing N --serration N --phyllotaxis spiral|alternate|opposite|whorled
  --clusters N --fruit none|round|pod|cone --fruit-size N --fruit-count N --fruit-color '#RRGGBB'
  --clump N --support-diameter N --leaf-thickness N --stalks N
  --bark-image FILE --bark-normal-image FILE --leaf-image FILE --leaf-normal-image FILE
  --petal-image FILE --petal-normal-image FILE (PNG/JPEG, or none) --bark-tile-u N --bark-tile-v N
  --bark-offset-u N --bark-offset-v N --weld N
  --crown procedural|colonization --crown-shape ellipsoid|cone|dome|column|vase --attractors N --crown-base N
  --branch-profile classic|ellipsoid|cone|dome|column|vase (for projects with branchLevels)
  --seed N --height N --age N --branches N --spread N --twigs N
  --underground-roots N --root-depth N
  --leaves N --leaf-size N --wall N|none --shade N --lod 0|1|2
  --twig-depth 1-4 --spine-nodes 1-6 --gnarl N
  --branches-from trunk|none --twigs-from branches|trunk|none
  --leaves-from tips|branches|twigs|trunk|all|none (form-dependent; see describe)
  --preset silver-birch --node-preset needle-twigs|FILE.json (repeatable) --curvature N --bark-color '#RRGGBB' --leaf-color '#RRGGBB'
  --volume obstacle:X0,Y0,Z0,X1,Y1,Z1
  --volume shade|neighbor:X0,Y0,Z0,X1,Y1,Z1,STRENGTH --clear-volumes
  --textures none|procedural --season none|spring|summer|autumn|winter --json
  --views front,side,back,top,iso --size 64-2048 --background '#RRGGBB'|transparent
  --format obj|glb|usda --animation none|growth|wind --wind-data attributes|uv --quantize
  --billboard --billboard-planes 1-8 --billboard-size 64-2048 --backend js|cpu|auto|cuda
  --impostor --impostor-frames 2-32 --impostor-size 16-512 --impostor-sphere   octahedral impostor GLB
  --prune ID[@AGE] --restore ID --restore-all --pin ID=X,Y,Z --unpin ID
  --bend ID=X,Y,Z --unbend ID --spine ID=X,Y,Z;X,Y,Z --unspine ID
  Prune, restore, pin, unpin, bend, and unbend flags may be repeated.`;

const kebab = key => key.replace(/[A-Z]/g, c => "-" + c.toLowerCase());
const usage = message => new PlantsError("USAGE", message);
const wantsJson = process.argv.includes("--json");

export function parse(argv) {
  const flags = Object.fromEntries(Object.keys(fields).map(key => [
    kebab(key), { type: "string" }
  ]));
  for (const key of Object.keys(materials)) flags[kebab(key)] = { type: "string" };
  for (const node of Object.keys(connections)) flags[node + "-from"] = { type: "string" };
  try {
    return parseArgs({ args: argv, options: {
      ...flags,
      json: { type: "boolean" },
      category: { type: "string" },
      spec: { type: "string", multiple: true },
      manifest: { type: "string" },
      project: { type: "string" },
      output: { type: "string" },
      preset: { type: "string" },
      "node-preset": { type: "string", multiple: true },
      format: { type: "string" },
      animation: { type: "string" },
      billboard: { type: "boolean" },
      impostor: { type: "boolean" },
      "impostor-frames": { type: "string" },
      "impostor-size": { type: "string" },
      "impostor-sphere": { type: "boolean" },
      "billboard-planes": { type: "string" },
      "billboard-size": { type: "string" },
      "wind-data": { type: "string" },
      quantize: { type: "boolean" },
      backend: { type: "string" },
      textures: { type: "string" },
      season: { type: "string" },
      form: { type: "string" },
      inflorescence: { type: "string" },
      "leaf-shape": { type: "string" },
      crown: { type: "string" },
      "crown-shape": { type: "string" },
      "branch-profile": { type: "string" },
      "leaf-profile": { type: "string" },
      phyllotaxis: { type: "string" },
      fruit: { type: "string" },
      "flower-shape": { type: "string" },
      "frond-type": { type: "string" },
      "cactus-shape": { type: "string" },
      "bamboo-habit": { type: "string" },
      "bark-style": { type: "string" },
      "bark-image": { type: "string" }, "bark-normal-image": { type: "string" },
      "leaf-image": { type: "string" }, "leaf-normal-image": { type: "string" },
      "petal-image": { type: "string" }, "petal-normal-image": { type: "string" },
      views: { type: "string" },
      size: { type: "string" },
      background: { type: "string" },
      volume: { type: "string", multiple: true },
      "clear-volumes": { type: "boolean" },
      frames: { type: "string" },
      from: { type: "string" },
      to: { type: "string" },
      prune: { type: "string", multiple: true },
      restore: { type: "string", multiple: true },
      "restore-all": { type: "boolean" },
      pin: { type: "string", multiple: true },
      bend: { type: "string", multiple: true },
      spine: { type: "string", multiple: true },
      unspine: { type: "string", multiple: true },
      unbend: { type: "string", multiple: true },
      unpin: { type: "string", multiple: true }
    } }).values;
  } catch (error) {
    throw usage(error.message);
  }
}

const imageFlag = slot => slot.replace(/[A-Z]/g, c => "-" + c.toLowerCase()) + "-image";

async function loadProject(path) {
  let text;
  try {
    text = await readFile(path, "utf8");
  } catch (error) {
    throw new PlantsError("READ_FAILED", "Could not read project " + path + ": " + error.message, { field: "project" });
  }
  let data;
  try {
    data = JSON.parse(text);
  } catch (error) {
    throw new PlantsError("INVALID_PROJECT", "Project " + path + " is not valid JSON: " + error.message, { field: "project" });
  }
  // Image paths in a project file are relative to that file.
  if (data && typeof data.images === "object" && data.images && !Array.isArray(data.images)) {
    data.images = resolveImages(data.images, dirname(resolve(path)));
  }
  return data;
}

async function readJsonFile(path) {
  let text;
  try {
    text = await readFile(path, "utf8");
  } catch (error) {
    throw new PlantsError("READ_FAILED", "Could not read " + path + ": " + error.message, { field: "nodePreset" });
  }
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new PlantsError("INVALID_PARAMETER", path + " is not valid JSON: " + error.message, { field: "nodePreset" });
  }
}

// Builds a validated project from --project, --preset, and modelling flags.
export async function buildProject(values) {
  const data = project(values.project ? await loadProject(values.project) : {});
  if (values.preset !== undefined) {
    if (!Object.hasOwn(presets, values.preset)) {
      throw new PlantsError("UNKNOWN_PRESET", "Unknown preset " + values.preset,
        { field: "preset", allowed: Object.keys(presets) });
    }
    Object.assign(data, applyPreset(data, values.preset));
  }
  // Node presets (built-in IDs or saved .json files) apply after the species preset and before explicit flags.
  for (const [i, reference] of (values["node-preset"] ?? []).entries()) {
    const preset = await resolveNodePreset(reference, "nodePreset." + i, readJsonFile);
    Object.assign(data, applyNodePreset(data, preset));
  }
  for (const key of Object.keys(materials)) {
    if (values[kebab(key)] !== undefined) data[key] = values[kebab(key)];
  }
  if (values.textures !== undefined) data.textures = values.textures;
  for (const slot of Object.keys(imageSlots)) {
    const value = values[imageFlag(slot)];
    if (value === undefined) continue;
    if (!value.trim()) throw new PlantsError("INVALID_IMAGE", "Missing value for --" + imageFlag(slot), { field: "images." + slot });
    data.images = { ...data.images };
    if (value === "none") delete data.images[slot];
    else data.images[slot] = resolve(value);
  }
  if (values.form !== undefined) {
    if (values["leaves-from"] === undefined && data.graph && Object.hasOwn(forms, values.form)) {
      data.graph = { ...data.graph, leaves: leafSourceAfter(data.form ?? "woody", values.form, data.graph.leaves ?? "tips") };
    }
    data.form = values.form;
  }
  if (values.inflorescence !== undefined) data.inflorescence = values.inflorescence;
  if (values["leaf-shape"] !== undefined) data.leafShape = values["leaf-shape"];
  if (values.crown !== undefined) data.crown = values.crown;
  if (values["crown-shape"] !== undefined) data.crownShape = values["crown-shape"];
  if (values["branch-profile"] !== undefined) data.branchProfile = values["branch-profile"];
  if (values.phyllotaxis !== undefined) data.phyllotaxis = values.phyllotaxis;
  if (values.fruit !== undefined) data.fruit = values.fruit;
  if (values["flower-shape"] !== undefined) data.flowerShape = values["flower-shape"];
  if (values["frond-type"] !== undefined) data.frondType = values["frond-type"];
  if (values["cactus-shape"] !== undefined) data.cactusShape = values["cactus-shape"];
  if (values["bamboo-habit"] !== undefined) data.bambooHabit = values["bamboo-habit"];
  if (values["bark-style"] !== undefined) data.barkStyle = values["bark-style"];
  if (values["leaf-profile"] !== undefined) {
    const text = values["leaf-profile"].trim();
    data.leafProfile = text === "" || text === "none" ? [] : text.split(",").map(value => value.trim() === "" ? NaN : Number(value));
  }
  if (values.season !== undefined) data.season = values.season === "none" ? null : values.season;
  if (values["clear-volumes"]) data.volumes = [];
  for (const value of values.volume ?? []) {
    const [kind, coordinates, extra] = value.split(":");
    const fields = coordinates?.split(",") ?? [];
    if (extra !== undefined || fields.some(field => !field.trim()) ||
        fields.length !== (kind === "obstacle" ? 6 : 7)) throw invalid("volumes", "Invalid scene volume");
    const numbers = fields.map(Number);
    data.volumes.push({ kind, min: numbers.slice(0, 3), max: numbers.slice(3, 6), strength: numbers[6] });
  }
  for (const key of Object.keys(fields)) {
    const flag = kebab(key);
    if (values[flag] === undefined) continue;
    if (!values[flag].trim()) throw invalid(key, "Missing value for --" + flag);
    data[key] = key === "wall" && values[flag] === "none" ? null : Number(values[flag]);
  }
  for (const node of Object.keys(connections)) {
    const source = values[node + "-from"];
    if (source !== undefined) data.graph[node] = source;
  }
  const prunes = (values.prune ?? []).map(value => {
    const [id, at, extra] = value.split("@");
    if (extra !== undefined || (at !== undefined && (!at.trim() || !(Number(at) >= 0 && Number(at) <= 1)))) {
      throw invalid("prunedAt", "Use --prune ID or --prune ID@AGE with AGE between 0 and 1");
    }
    return { id, at: at === undefined ? undefined : Number(at) };
  });
  const edits = [...prunes.map(cut => cut.id), ...values.restore ?? [], ...values.unpin ?? []];
  if (edits.some(id => !segmentId.test(id))) throw invalid("pruned", "Invalid segment ID");
  const cuts = new Set(values["restore-all"] ? [] : data.pruned);
  data.prunedAt = values["restore-all"] ? {} : { ...data.prunedAt };
  for (const id of values.restore ?? []) cuts.delete(id), delete data.prunedAt[id];
  for (const { id, at } of prunes) {
    cuts.add(id);
    if (at === undefined) delete data.prunedAt[id];
    else data.prunedAt[id] = at;
  }
  data.pruned = [...cuts];
  for (const id of values.unpin ?? []) delete data.pinned[id];
  for (const pin of values.pin ?? []) {
    const [id, vector, extra] = pin.split("=");
    if (!segmentId.test(id) || !vector || extra !== undefined) throw invalid("pinned", "Use --pin ID=X,Y,Z");
    const parts = vector.split(",");
    if (parts.some(value => !value.trim())) throw invalid("pinned", "Use --pin ID=X,Y,Z");
    data.pinned[id] = parts.map(Number);
  }
  for (const id of values.unbend ?? []) {
    if (id !== "trunk" && !segmentId.test(id)) throw invalid("bends", "Invalid bend segment ID");
    delete data.bends[id];
  }
  for (const id of values.unspine ?? []) {
    if (id !== "trunk" && !segmentId.test(id)) throw invalid("spines", "Invalid spine segment ID");
    delete data.spines[id];
  }
  for (const spine of values.spine ?? []) {
    const [id, list, extra] = spine.split("=");
    const nodes = list?.split(";").map(node => node.split(",")) ?? [];
    if ((id !== "trunk" && !segmentId.test(id)) || extra !== undefined || !nodes.length ||
        nodes.some(parts => parts.length !== 3 || parts.some(value => !value.trim()))) {
      throw invalid("spines", "Use --spine ID=X,Y,Z;X,Y,Z (one offset per interior spine node)");
    }
    data.spines[id] = nodes.map(parts => parts.map(Number));
  }
  for (const bend of values.bend ?? []) {
    const [id, vector, extra] = bend.split("=");
    const parts = vector?.split(",") ?? [];
    if ((id !== "trunk" && !segmentId.test(id)) || extra !== undefined ||
        parts.length !== 3 || parts.some(value => !value.trim())) throw invalid("bends", "Use --bend ID=X,Y,Z");
    data.bends[id] = parts.map(Number);
  }
  return project(data);
}

async function write(path, content) {
  try {
    await writeFile(path, content, typeof content === "string" ? "utf8" : undefined);
  } catch (error) {
    throw new PlantsError("WRITE_FAILED", "Could not write " + path + ": " + error.message, { field: "output" });
  }
  return typeof content === "string" ? Buffer.byteLength(content) : content.length;
}

// Writes or prints a command result. With --json, returns one envelope; otherwise keeps the human format.
async function emit(command, values, content, extra = {}) {
  const outputs = [];
  if (values.output) {
    const bytes = await write(values.output, content);
    outputs.push({ path: values.output, ...(extra.format ? { format: extra.format } : {}), bytes,
      ...(extra.drawCalls === undefined ? {} : { drawCalls: extra.drawCalls }) });
    // An OBJ's material library and OBJ/USD texture images are written next to it, under the names it references.
    for (const companion of extra.companions ?? []) {
      const path = join(dirname(values.output), companion.name);
      outputs.push({ path, format: companion.format, bytes: await write(path, companion.content) });
    }
  } else if (!values.json) {
    process.stdout.write(content);
    return;
  } else if (typeof content !== "string") {
    throw usage("--output is required for binary exports with --json");
  }
  if (!values.json) return;
  const envelope = { ok: true, command, outputs, ...extra.envelope };
  if (!values.output && typeof content === "string") envelope.result = JSON.parse(content);
  process.stdout.write(JSON.stringify(envelope, null, 2) + "\n");
}

async function run() {
  const argv = process.argv.slice(2);
  if (!argv.length || argv[0] === "--help" || argv.includes("--help")) {
    console.log(help);
    return;
  }
  const command = argv.shift();
  if (!commands.includes(command)) {
    throw new PlantsError("UNKNOWN_COMMAND", "Unknown command " + command, { allowed: commands });
  }
  const values = parse(argv);
  const json = value => JSON.stringify(value, null, 2) + "\n";
  if (command === "describe") return emit(command, values, json(catalogue()));
  if (command === "schema") return emit(command, values, json(schema()));
  if (command === "presets") return listPresets(values);
  if (values.category !== undefined) throw usage("--category is a presets option");
  if (command === "generate") return generate(values);
  if (command === "mcp") return (await import("./mcp.js")).serve({ backend: values.backend });
  if (values.spec || values.manifest) throw usage("--spec and --manifest are generate options");
  if (command !== "timeline" && ["frames", "from", "to"].some(key => values[key] !== undefined)) {
    throw usage("--frames, --from, and --to are timeline options");
  }
  if (command !== "export" && (values.format || values.animation || values.billboard || values.impostor ||
      ["billboard-planes", "billboard-size", "wind-data", "quantize", "impostor-frames", "impostor-size", "impostor-sphere"].some(key => values[key] !== undefined))) {
    throw usage("--format, --animation, --wind-data, --quantize, --billboard, and --impostor options are export options");
  }
  if (command !== "render" && ["views", "size", "background"].some(key => values[key] !== undefined)) {
    throw usage("--views, --size, and --background are render options");
  }
  const built = await buildProject(values);
  if (command === "project") {
    const folder = values.output ? dirname(resolve(values.output)) : process.cwd();
    return emit(command, values, json({ ...built, images: relativeImages(built.images, folder) }));
  }
  const state = await embedImages(built);
  const engine = createEngine(values.backend);
  try {
    const result = await evaluate(command, state, values, json, engine);
    const warnings = [...engine.warnings, ...result.warnings ?? []];
    const envelope = { backend: result.backend, ...(result.stats ? { stats: result.stats } : {}), warnings };
    if (!values.json) for (const warning of warnings) console.error("plants-3d: warning: " + warning);
    await emit(command, values, result.content, { format: result.format, envelope, companions: result.companions,
      drawCalls: result.drawCalls });
  } finally {
    engine.close();
  }
}

function listPresets(values) {
  if (values.category !== undefined && !Object.hasOwn(categories, values.category)) {
    throw invalid("category", "Unknown category " + values.category, Object.keys(categories));
  }
  const list = Object.entries(presets).filter(([, preset]) => !values.category || preset.category === values.category)
    .map(([id, preset]) => ({ id, category: preset.category, name: preset.label, scientificName: preset.scientificName,
      description: preset.description, version: preset.version }));
  if (values.json) {
    process.stdout.write(JSON.stringify({ ok: true, command: "presets", categories, presets: list }, null, 2) + "\n");
    return;
  }
  for (const [category, title] of Object.entries(categories)) {
    const entries = list.filter(preset => preset.category === category);
    if (values.category && !entries.length) continue;
    console.log(title + (entries.length ? "" : " (none yet)"));
    for (const preset of entries) console.log("  " + preset.id.padEnd(18) + preset.name + " (" + preset.scientificName + ") – " + preset.description);
  }
}

async function generate(values) {
  const jobs = await loadJobs(values.spec);
  const engine = createEngine(values.backend);
  const entries = [];
  try {
    for (const job of jobs) {
      try {
        entries.push(await runJob(job, engine));
      } catch (error) {
        if (!(error instanceof PlantsError)) throw error;
        entries.push({ name: job.name, ok: false, error: errorEnvelope(error).error });
      }
    }
  } finally {
    engine.close();
  }
  const ok = entries.every(entry => entry.ok);
  let manifest;
  if (values.manifest || jobs.length > 1 || jobs.some(job => job.kind === "forest")) {
    manifest = resolve(values.manifest ?? resolve(jobs[0].base, "manifest.json"));
    // Reproducible: paths relative to the manifest, checksums, the tool version, and no timestamps.
    const folder = dirname(manifest);
    const portable = entry => ({ ...entry,
      ...(entry.outputs ? { outputs: entry.outputs.map(output => ({ ...output, path: relative(folder, output.path).split(sep).join("/") })) } : {}),
      ...(entry.preview ? { preview: { ...entry.preview, path: relative(folder, entry.preview.path).split(sep).join("/") } } : {}) });
    await write(manifest, JSON.stringify({ tool: "plants-3d", version: cliVersion, jobs: entries.map(portable) }, null, 2) + "\n");
  }
  for (const entry of entries) for (const warning of entry.warnings ?? []) engine.warnings.push(entry.name + ": " + warning);
  const outputs = entries.flatMap(entry => [...entry.outputs ?? [], ...entry.preview ? [entry.preview] : []]);
  if (values.json) {
    process.stdout.write(JSON.stringify({ ok, command: "generate", outputs, jobs: entries,
      ...(manifest ? { manifest } : {}), warnings: engine.warnings }, null, 2) + "\n");
  } else {
    for (const warning of engine.warnings) console.error("plants-3d: warning: " + warning);
    for (const entry of entries) {
      if (entry.ok && entry.kind === "forest") console.log(entry.name + ": " + entry.placed + " trees from " + entry.assets +
        " assets, " + entry.outputs.filter(output => !output.asset).map(output => output.path).join(", "));
      else if (entry.ok) console.log(entry.name + ": " + [...entry.outputs, ...entry.preview ? [entry.preview] : []]
        .map(output => output.path).join(", ") + " (" + entry.stats.triangles + " triangles, LOD " + entry.lod + ")");
      else console.error("plants-3d: " + entry.name + ": " + entry.error.message);
    }
    if (manifest) console.log("manifest: " + manifest);
  }
  if (!ok) process.exitCode = 3;
}

async function evaluate(command, state, values, json, engine) {
  if (command === "inspect") {
    const { trees: [tree], meshes: [geometry], backend } = await engine.generate(state, [state.age], true);
    return { backend, stats: plantStats(tree, geometry), content: json({ project: state, backend, segments: tree.segments,
      leaves: tree.leaves.length, mesh: { vertices: geometry.vertices.length, faces: faceGroups(geometry).reduce((sum, faces) => sum + faces.length, 0) } }) };
  }
  if (command === "timeline") {
    const frames = Number(values.frames ?? 12);
    const from = Number(values.from ?? 0);
    const to = Number(values.to ?? 1);
    if (!Number.isInteger(frames) || frames < 2 || frames > 120) {
      throw invalid("frames", "--frames must be an integer between 2 and 120");
    }
    if (values.from?.trim() === "" || values.to?.trim() === "" ||
        !(0 <= from && from <= to && to <= 1)) {
      throw invalid("from", "Timeline maturity must satisfy 0 <= from <= to <= 1");
    }
    const ages = Array.from({ length: frames }, (_, frame) =>
      frame === frames - 1 ? to : from + (to - from) * frame / (frames - 1));
    const { frames: samples, backend } = await engine.generate(state, ages, false, true);
    return { backend, content: json({ project: state, backend, frames: samples.map((sample, frame) =>
      ({ frame, age: ages[frame], ...sample })) }) };
  }
  if (command === "render") {
    const { trees: [tree], meshes: [geometry], backend } = await engine.generate(state, [state.age], true);
    const size = values.size === undefined ? 512 : Number(values.size);
    const preview = renderPreview(state, geometry, { size, background: values.background, deflate: deflateSync, inflate: inflateSync,
      views: values.views === undefined ? undefined : values.views.split(",").map(view => view.trim()) });
    return { backend, format: "png", warnings: preview.warnings, stats: { ...plantStats(tree, geometry),
      image: { width: preview.width, height: preview.height, views: preview.views } }, content: preview.png };
  }
  const extension = values.output?.toLowerCase().match(/\.(glb|usda)$/)?.[1];
  const format = values.format ?? extension ?? "obj";
  const animation = values.animation ?? "none";
  if (!["glb", "obj", "usda"].includes(format)) throw invalid("format", "Unknown export format " + format, ["glb", "obj", "usda"]);
  if (!["none", "growth", "wind"].includes(animation)) {
    throw invalid("animation", "Invalid GLB animation", ["none", "growth", "wind"]);
  }
  if (format !== "glb" && animation !== "none") throw invalid("animation", "Animation export requires GLB");
  const windData = values["wind-data"] ?? "attributes";
  if (!windDataModes.includes(windData)) throw invalid("windData", "Invalid wind data mode", windDataModes);
  if (format !== "glb" && values["wind-data"] !== undefined) throw invalid("windData", "Wind data export requires GLB");
  if (values.quantize && format !== "glb") throw invalid("quantize", "Quantization requires GLB");
  if (values.quantize && animation !== "none") throw invalid("quantize", "Quantized GLBs cannot carry growth or wind animation");
  if (values.impostor || values["impostor-frames"] !== undefined || values["impostor-size"] !== undefined || values["impostor-sphere"]) {
    if (values.billboard) throw invalid("impostor", "Choose --billboard or --impostor");
    if (values.quantize) throw invalid("quantize", "Impostors are not quantized");
    if (format !== "glb") throw invalid("impostor", "Impostor export requires GLB");
    if (animation !== "none") throw invalid("animation", "Impostors are not animated");
    const integer = (flag, fallback) => values[flag] === undefined ? fallback : Number(values[flag]);
    const { trees: [tree], meshes: [surface], backend } = await engine.generate(state, [state.age], true);
    const atlas = impostorAtlas(state, surface, { frames: integer("impostor-frames", 8), size: integer("impostor-size", 128),
      hemi: !values["impostor-sphere"], inflate: inflateSync });
    return { backend, format, drawCalls: 1, warnings: atlas.warnings, stats: { ...plantStats(tree, surface), impostor: { frames: atlas.frames,
      size: atlas.size, layout: atlas.hemi ? "hemi-octahedral" : "octahedral", radius: atlas.radius, triangles: 2 } },
      content: impostorGlb(state, atlas, { deflate: deflateSync, geometry: surface }) };
  }
  if (values.billboard || values["billboard-planes"] !== undefined || values["billboard-size"] !== undefined) {
    if (values.quantize) throw invalid("quantize", "Billboards are not quantized");
    if (format !== "glb") throw invalid("billboard", "Billboard export requires GLB");
    if (animation !== "none") throw invalid("animation", "Billboards are not animated");
    const integer = (flag, fallback) => values[flag] === undefined ? fallback : Number(values[flag]);
    const { trees: [tree], meshes: [surface], backend } = await engine.generate(state, [state.age], true);
    const atlas = billboardAtlas(state, surface, { planes: integer("billboard-planes", 3), size: integer("billboard-size", 512),
      inflate: inflateSync });
    return { backend, format, drawCalls: 1, warnings: atlas.warnings, stats: { ...plantStats(tree, surface), billboard: { planes: atlas.cells.length, size: atlas.height,
      extent: atlas.extent, triangles: atlas.cells.length * 2 } }, content: billboardGlb(state, atlas, { deflate: deflateSync }) };
  }
  const ages = exportAges(state.age, animation);
  const { trees, meshes, backend } = await engine.generate(state, ages, true);
  const stats = plantStats(trees[0], meshes[0]);
  // OBJ and USD reference texture images by file name, so they are written beside an --output file.
  const stem = values.output ? basename(values.output).replace(/\.[^.]*$/, "") : null;
  const textures = stem && usesTextures(state) ? textureFiles(state, stem, { deflate: deflateSync, geometry: meshes[0] }) : { files: [], maps: {} };
  const images = textures.files.map(file => ({ name: file.name, format: file.mime === "image/jpeg" ? "jpg" : "png", content: file.bytes }));
  const warnings = !stem && usesTextures(state) && format !== "glb" ? ["Texture maps are written beside the file; use --output to include them."] : [];
  if (format === "obj") {
    const materials = stem ? stem + ".mtl" : undefined;
    return { backend, stats, format, warnings, content: obj(state, meshes[0], { materials: materials ?? true }),
      ...(materials ? { companions: [{ name: materials, format: "mtl", content: mtl(state, { maps: textures.maps }) }, ...images] } : {}) };
  }
  if (format === "usda") {
    return { backend, stats, format, warnings, content: usda(state, meshes[0], { name: stem ?? "Plant", maps: textures.maps }),
      companions: images };
  }
  const byAge = new Map(ages.map((age, index) => [age, meshes[index]]));
  return { backend, stats, format, drawCalls: meshDrawCalls(meshes[0]),
    content: glb(state, { animation, windData, quantize: values.quantize, meshAtAge: age => byAge.get(age) }) };
}

run().catch(error => {
  if (wantsJson) process.stdout.write(JSON.stringify(errorEnvelope(error), null, 2) + "\n");
  else console.error("plants-3d: " + error.message);
  process.exitCode = exitCodeFor(error);
});
