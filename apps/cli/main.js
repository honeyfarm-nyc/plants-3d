import { parseArgs } from "node:util";
import { readFile, writeFile } from "node:fs/promises";
import { connections, fields, materials, presets, project, segmentId } from "../../src/project.js";
import { obj } from "../../src/tree.js";

import { exportAges, glb } from "../../src/glb.js";
import { fileURLToPath } from "node:url";
import { pythonWorker } from "../desktop/python-worker.cjs";

const help = `Plants 3D CLI

  node apps/cli/main.js project [--project FILE] [options] [--output FILE]
  node apps/cli/main.js inspect [--project FILE] [options] [--output FILE]
  node apps/cli/main.js timeline [--project FILE] [--frames N] [--from N] [--to N] [--output FILE]
  node apps/cli/main.js export [--project FILE] [options] --output FILE

  project writes editable project JSON; inspect writes the hierarchy and mesh counts.
  timeline samples maturity between --from and --to (defaults: 12 frames, 0 to 1).
  export writes a Y-up OBJ or GLB. --animation selects a GLB animation. Omit --output to write to stdout.

  --seed N --height N --age N --branches N --spread N --twigs N
  --leaves N --leaf-size N --wall N|none --shade N --lod 0|1|2
  --branches-from trunk|none --twigs-from branches|trunk|none
  --leaves-from tips|branches|twigs|trunk|none
  --preset silver-birch --curvature N --bark-color '#RRGGBB' --leaf-color '#RRGGBB'
  --volume obstacle:X0,Y0,Z0,X1,Y1,Z1
  --volume shade:X0,Y0,Z0,X1,Y1,Z1,STRENGTH --clear-volumes
  --textures none|procedural
  --format obj|glb --animation none|growth|wind --backend cpu|auto|cuda
  --prune ID --restore ID --restore-all --pin ID=X,Y,Z --unpin ID
  --bend ID=X,Y,Z --unbend ID
  Prune, restore, pin, unpin, bend, and unbend flags may be repeated.`;

async function run() {
  const argv = process.argv.slice(2);
  if (!argv.length || argv[0] === "--help" || argv.includes("--help")) {
    console.log(help);
    return;
  }
  const command = argv.shift();
  if (!["project", "inspect", "timeline", "export"].includes(command)) throw new Error("Unknown command " + command);
  const flags = Object.fromEntries(Object.keys(fields).map(key => [
    key === "leafSize" ? "leaf-size" : key, { type: "string" }
  ]));
  for (const name of ["bark-color", "leaf-color"]) flags[name] = { type: "string" };
  for (const node of Object.keys(connections)) flags[node + "-from"] = { type: "string" };
  const { values } = parseArgs({ args: argv, options: {
    ...flags,
    project: { type: "string" },
    output: { type: "string" },
    preset: { type: "string" },
    format: { type: "string" },
    animation: { type: "string" },
    backend: { type: "string" },
    textures: { type: "string" },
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
    unbend: { type: "string", multiple: true },
    unpin: { type: "string", multiple: true }
  } });
  if (command !== "timeline" && ["frames", "from", "to"].some(key => values[key] !== undefined)) {
    throw new Error("--frames, --from, and --to are timeline options");
  }
  if (command !== "export" && (values.format || values.animation)) {
    throw new Error("--format and --animation are export options");
  }
  const data = project(values.project ? JSON.parse(await readFile(values.project, "utf8")) : {});
  if (values.preset !== undefined) {
    if (!Object.hasOwn(presets, values.preset)) throw new Error("Unknown preset " + values.preset);
    Object.assign(data, presets[values.preset].settings);
  }
  for (const key of Object.keys(materials)) {
    const flag = key === "barkColor" ? "bark-color" : "leaf-color";
    if (values[flag] !== undefined) data[key] = values[flag];
  }
  if (values.textures !== undefined) data.textures = values.textures;
  if (values["clear-volumes"]) data.volumes = [];
  for (const value of values.volume ?? []) {
    const [kind, coordinates, extra] = value.split(":");
    const fields = coordinates?.split(",") ?? [];
    if (extra !== undefined || fields.some(field => !field.trim()) ||
        fields.length !== (kind === "shade" ? 7 : 6)) throw new Error("Invalid scene volume");
    const numbers = fields.map(Number);
    data.volumes.push({ kind, min: numbers.slice(0, 3), max: numbers.slice(3, 6), strength: numbers[6] });
  }
  for (const key of Object.keys(fields)) {
    const flag = key === "leafSize" ? "leaf-size" : key;
    if (values[flag] === undefined) continue;
    if (!values[flag].trim()) throw new Error("Missing value for --" + flag);
    data[key] = key === "wall" && values[flag] === "none" ? null : Number(values[flag]);
  }
  for (const node of Object.keys(connections)) {
    const source = values[node + "-from"];
    if (source !== undefined) data.graph[node] = source;
  }
  const edits = [...values.prune ?? [], ...values.restore ?? [], ...values.unpin ?? []];
  if (edits.some(id => !segmentId.test(id))) throw new Error("Invalid segment ID");
  const cuts = new Set(values["restore-all"] ? [] : data.pruned);
  for (const id of values.restore ?? []) cuts.delete(id);
  for (const id of values.prune ?? []) cuts.add(id);
  data.pruned = [...cuts];
  for (const id of values.unpin ?? []) delete data.pinned[id];
  for (const pin of values.pin ?? []) {
    const [id, vector, extra] = pin.split("=");
    if (!segmentId.test(id) || !vector || extra !== undefined) throw new Error("Use --pin ID=X,Y,Z");
    const parts = vector.split(",");
    if (parts.some(value => !value.trim())) throw new Error("Use --pin ID=X,Y,Z");
    data.pinned[id] = parts.map(Number);
  }
  for (const id of values.unbend ?? []) {
    if (id !== "trunk" && !segmentId.test(id)) throw new Error("Invalid bend segment ID");
    delete data.bends[id];
  }
  for (const bend of values.bend ?? []) {
    const [id, vector, extra] = bend.split("=");
    const parts = vector?.split(",") ?? [];
    if ((id !== "trunk" && !segmentId.test(id)) || extra !== undefined ||
        parts.length !== 3 || parts.some(value => !value.trim())) throw new Error("Use --bend ID=X,Y,Z");
    data.bends[id] = parts.map(Number);
  }
  const state = project(data);
  const json = value => JSON.stringify(value, null, 2) + "\n";
  const result = command === "project" ? json(state) : await evaluate(command, state, values, json);
  if (values.output) await writeFile(values.output, result, "utf8");
  else process.stdout.write(result);
}

async function evaluate(command, state, values, json) {
  const backend = values.backend;
  if (backend !== undefined && !["cpu", "auto", "cuda"].includes(backend)) {
    throw new Error("Invalid generation backend");
  }
  const worker = pythonWorker(fileURLToPath(new URL("../../src/python/worker.py", import.meta.url)));
  try {
    if (command === "inspect") {
      const { trees: [tree], meshes: [geometry], backend: used } =
        await worker.generate(state, [state.age], backend, true);
      return json({ project: state, backend: used, segments: tree.segments, leaves: tree.leaves.length,
        mesh: { vertices: geometry.vertices.length, faces: geometry.wood.length + geometry.foliage.length } });
    }
    if (command === "timeline") {
      const frames = Number(values.frames ?? 12);
      const from = Number(values.from ?? 0);
      const to = Number(values.to ?? 1);
      if (!Number.isInteger(frames) || frames < 2 || frames > 120) {
        throw new Error("--frames must be an integer between 2 and 120");
      }
      if (values.from?.trim() === "" || values.to?.trim() === "" ||
          !(0 <= from && from <= to && to <= 1)) {
        throw new Error("Timeline maturity must satisfy 0 <= from <= to <= 1");
      }
      const ages = Array.from({ length: frames }, (_, frame) =>
        frame === frames - 1 ? to : from + (to - from) * frame / (frames - 1));
      const { frames: samples, backend: used } = await worker.generate(state, ages, backend, false, true);
      return json({ project: state, backend: used, frames: samples.map((sample, frame) =>
        ({ frame, age: ages[frame], ...sample })) });
    }
    const format = values.format ?? (values.output?.toLowerCase().endsWith(".glb") ? "glb" : "obj");
    const animation = values.animation ?? "none";
    if (!["glb", "obj"].includes(format)) throw new Error("Unknown export format " + format);
    if (!["none", "growth", "wind"].includes(animation)) throw new Error("Invalid GLB animation");
    if (format === "obj" && animation !== "none") throw new Error("Animation export requires GLB");
    const ages = exportAges(state.age, animation);
    const { meshes } = await worker.generate(state, ages, backend, true);
    if (format === "obj") return obj(state, meshes[0]);
    const byAge = new Map(ages.map((age, index) => [age, meshes[index]]));
    return glb(state, { animation, meshAtAge: age => byAge.get(age) });
  } finally {
    worker.close();
  }
}

run().catch(error => {
  console.error("plants-3d: " + error.message);
  process.exitCode = 1;
});
