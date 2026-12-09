import { parseArgs } from "node:util";
import { readFile, writeFile } from "node:fs/promises";
import { connections, fields, project, segmentId } from "../../packages/core/project.js";
import { grow, mesh, obj } from "../../packages/core/tree.js";

const help = `Plants 3D CLI

  node apps/cli/main.js project [--project FILE] [options] [--output FILE]
  node apps/cli/main.js inspect [--project FILE] [options] [--output FILE]
  node apps/cli/main.js export [--project FILE] [options] --output FILE

  project writes editable project JSON; inspect writes the hierarchy and mesh counts.
  export writes a Y-up Wavefront OBJ. Omit --output to write to stdout.

  --seed N --height N --age N --branches N --spread N --twigs N
  --leaves N --leaf-size N --wall N|none --shade N --lod 0|1|2
  --branches-from trunk|none --twigs-from branches|trunk|none
  --leaves-from tips|branches|twigs|trunk|none
  --prune ID --restore ID --restore-all --pin ID=X,Y,Z --unpin ID
  Prune, restore, pin, and unpin flags may be repeated.`;

async function run() {
  const argv = process.argv.slice(2);
  if (!argv.length || argv[0] === "--help" || argv.includes("--help")) {
    console.log(help);
    return;
  }
  const command = argv.shift();
  if (!["project", "inspect", "export"].includes(command)) throw new Error("Unknown command " + command);
  const flags = Object.fromEntries(Object.keys(fields).map(key => [
    key === "leafSize" ? "leaf-size" : key, { type: "string" }
  ]));
  for (const node of Object.keys(connections)) flags[node + "-from"] = { type: "string" };
  const { values } = parseArgs({ args: argv, options: {
    ...flags,
    project: { type: "string" },
    output: { type: "string" },
    prune: { type: "string", multiple: true },
    restore: { type: "string", multiple: true },
    "restore-all": { type: "boolean" },
    pin: { type: "string", multiple: true },
    unpin: { type: "string", multiple: true }
  } });
  const data = project(values.project ? JSON.parse(await readFile(values.project, "utf8")) : {});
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
  const state = project(data);
  const json = value => JSON.stringify(value, null, 2) + "\n";
  let result;
  if (command === "inspect") {
    const tree = grow(state);
    const geometry = mesh(state);
    result = json({ project: state, segments: tree.segments, leaves: tree.leaves.length,
      mesh: { vertices: geometry.vertices.length, faces: geometry.wood.length + geometry.foliage.length } });
  } else {
    result = command === "export" ? obj(state) : json(state);
  }
  if (values.output) await writeFile(values.output, result, "utf8");
  else process.stdout.write(result);
}

run().catch(error => {
  console.error("plants-3d: " + error.message);
  process.exitCode = 1;
});
