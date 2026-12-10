// Node presets: reusable settings for one or more graph nodes (Twigs + Leaves, Flowers, ...) that can be applied to any
// project. Applying a preset changes only the fields of its nodes; everything else in the project stays as it was.
import { invalid, PlantsError } from "./errors.js";
import { leafSourceAfter, project, stages } from "./project.js";

// Node IDs are the Studio node names in lower case.
export const nodeIds = Object.fromEntries(stages.map(stage => [stage.name.toLowerCase(), stage.fields]));
const presetId = /^[a-z0-9][a-z0-9-]{0,63}$/;

export const nodePresets = {
  "broadleaf-twigs": {
    label: "Broadleaf twigs", nodes: ["twigs", "leaves"],
    description: "Two levels of twigs carrying alternate, ovate, slightly drooping leaves (oak, beech, maple).",
    settings: { twigs: 3, twigDepth: 2, leaves: 10, leafSize: 0.1, leafWidth: 0.6, leafAngle: 45, leafShape: "ovate", petiole: 0.15,
      leafDroop: 0.25, leafFold: 0.1, phyllotaxis: "alternate" }
  },
  "needle-twigs": {
    label: "Needle twigs", nodes: ["twigs", "leaves"],
    description: "Dense twigs covered in short needles in a spiral (pine, spruce, fir).",
    settings: { twigs: 3, twigDepth: 2, leaves: 40, leafSize: 0.035, leafWidth: 0.08, leafAngle: 50, leafShape: "needle", petiole: 0,
      leafDroop: 0, leafFold: 0, phyllotaxis: "spiral" }
  },
  "palm-fronds": {
    label: "Palm fronds", nodes: ["trunk", "leaves"],
    description: "Turns the plant into a feather palm: an unbranched trunk crowned by long pinnate fronds.",
    settings: { form: "palm", frondType: "pinnate", frondLength: 3.5, leaves: 36, leafSize: 0.7, leafWidth: 0.08, leafAngle: 60 }
  },
  "daisy-heads": {
    label: "Daisy flower heads", nodes: ["flowers"],
    description: "Composite flower heads with white rays around a yellow disc, one per shoot tip.",
    settings: { inflorescence: "head", flowerShape: "flat", flowerSize: 0.05, petals: 21, florets: 90, flowerAngle: 70,
      flowerColor: "#f6f4ec", centerColor: "#e3b12c" }
  },
  "bell-racemes": {
    label: "Bell racemes", nodes: ["flowers"],
    description: "Spikes of drooping bell-shaped flowers (foxglove, bluebell).",
    settings: { inflorescence: "raceme", flowerShape: "bell", flowerSize: 0.03, petals: 5, florets: 18, floretSpacing: 0.025,
      flowerAngle: -45, flowerDepth: 1.1, flowerFlare: 0.3, flowerColor: "#b65fa6", centerColor: "#f1e3ef" }
  },
  "red-apples": {
    label: "Red apples", nodes: ["flowers"],
    description: "Pink-white blossom in spring and clusters of round red fruit in autumn.",
    settings: { inflorescence: "single", flowerShape: "flat", flowerSize: 0.035, petals: 5, fruit: "round", fruitSize: 0.07,
      fruitCount: 2, clusters: 3, flowerColor: "#f6dbe2", centerColor: "#e8c44a", fruitColor: "#b8322a" }
  }
};

const record = value => value !== null && typeof value === "object" && !Array.isArray(value);

// Presets saved per node ({ version: 1, name: "Pine tips", nodes: { twigs: {...}, leaves: {...} } }), as early Studio
// builds wrote them, become { label, nodes: [...], settings } after checking each node's settings belong to it.
function fromPerNode(preset, field) {
  const entries = Object.entries(preset.nodes);
  if (!entries.length) throw new PlantsError("INVALID_PARAMETER", "nodes must list graph nodes", { field: field + ".nodes", allowed: Object.keys(nodeIds) });
  for (const [node, values] of entries) {
    if (!Object.hasOwn(nodeIds, node)) {
      throw new PlantsError("INVALID_PARAMETER", "Unknown node " + node, { field: field + ".nodes." + node, allowed: Object.keys(nodeIds) });
    }
    if (!record(values)) throw invalid(field + ".nodes." + node, "Node settings must be an object");
    for (const key of Object.keys(values)) {
      if (!nodeIds[node].includes(key) || ["seed", "images"].includes(key)) {
        throw new PlantsError("INVALID_PARAMETER", key + " is not a setting of the " + node + " node",
          { field: field + ".nodes." + node + "." + key, allowed: nodeIds[node] });
      }
    }
  }
  const label = typeof preset.name === "string" && preset.name.trim() ? preset.name.trim().slice(0, 80) : undefined;
  return { format: "plants-3d-node-preset", version: 1, ...(label ? { label } : {}), nodes: entries.map(([node]) => node),
    settings: Object.assign({}, ...entries.map(([, values]) => values)) };
}

// Checks a preset ({ name?, label?, nodes, settings }) and returns it with only the settings that belong to its nodes.
// Per-node presets ({ name, nodes: { node: settings } }) are accepted too and converted to that shape.
export function validNodePreset(preset, field = "nodePreset") {
  if (!record(preset)) throw invalid(field, "A node preset must be an object");
  if (record(preset.nodes) && preset.settings === undefined) preset = fromPerNode(preset, field);
  const { nodes, settings } = preset;
  if (!Array.isArray(nodes) || !nodes.length || !nodes.every(node => Object.hasOwn(nodeIds, node))) {
    throw new PlantsError("INVALID_PARAMETER", "nodes must list graph nodes", { field: field + ".nodes", allowed: Object.keys(nodeIds) });
  }
  if (!settings || typeof settings !== "object" || Array.isArray(settings)) throw invalid(field + ".settings", "settings must be an object");
  const owned = new Set(nodes.flatMap(node => nodeIds[node]));
  for (const key of Object.keys(settings)) {
    if (!owned.has(key)) {
      throw new PlantsError("INVALID_PARAMETER", key + " is not a setting of the " + nodes.join(" and ") + " node" +
        (nodes.length > 1 ? "s" : ""), { field: field + ".settings." + key, allowed: [...owned] });
    }
  }
  // Validate the values the same way a project would, reporting the preset field.
  try {
    project(settings);
  } catch (error) {
    if (!(error instanceof PlantsError) || !error.field) throw error;
    throw new PlantsError(error.code, error.message, { field: field + ".settings." + error.field, allowed: error.allowed });
  }
  return { ...preset, nodes: [...nodes], settings: { ...settings } };
}

// The project with a node preset applied: a built-in ID or a preset object. Only the preset's settings change.
export function applyNodePreset(state, preset) {
  const resolved = typeof preset === "string" ? builtIn(preset) : validNodePreset(preset);
  const next = { ...state, ...resolved.settings };
  // A preset that changes the growth form moves the Leaves source the same way switching form in Studio does.
  if (next.form !== state.form && state.graph) {
    next.graph = { ...state.graph, leaves: leafSourceAfter(state.form, next.form, state.graph.leaves) };
  }
  return project(next);
}

function builtIn(id) {
  if (!Object.hasOwn(nodePresets, id)) {
    throw new PlantsError("UNKNOWN_PRESET", "Unknown node preset " + id, { field: "nodePreset", allowed: Object.keys(nodePresets) });
  }
  return nodePresets[id];
}

// Resolves a node preset reference: a built-in ID, a preset object, or (with `load`) a path to a saved preset file.
export async function resolveNodePreset(reference, field = "nodePreset", load) {
  if (typeof reference === "string" && Object.hasOwn(nodePresets, reference)) return nodePresets[reference];
  if (typeof reference === "string" && load && /\.json$/i.test(reference)) return validNodePreset(await load(reference), field);
  if (typeof reference === "string") {
    throw new PlantsError("UNKNOWN_PRESET", "Unknown node preset " + reference + " (a built-in ID or a .json preset file)",
      { field, allowed: Object.keys(nodePresets) });
  }
  return validNodePreset(reference, field);
}

// A node preset captured from a project: the current values of every field of the given nodes.
export function captureNodePreset(state, nodes, { name, label, description } = {}) {
  if (name !== undefined && !presetId.test(name)) throw invalid("name", "Preset names are lowercase letters, digits, and hyphens");
  const settings = {};
  for (const node of nodes) {
    if (!Object.hasOwn(nodeIds, node)) throw new PlantsError("INVALID_PARAMETER", "Unknown node " + node, { field: "nodes", allowed: Object.keys(nodeIds) });
    for (const key of nodeIds[node]) {
      // Seeds, images, and per-project scene data are not part of a reusable recipe.
      if (["seed", "images"].includes(key) || state[key] === undefined) continue;
      settings[key] = structuredClone(state[key]);
    }
  }
  return { format: "plants-3d-node-preset", version: 1, ...(name ? { name } : {}), ...(label ? { label } : {}),
    ...(description ? { description } : {}), nodes: [...nodes], settings };
}
