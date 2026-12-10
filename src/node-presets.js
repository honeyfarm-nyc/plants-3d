import { PlantsError } from "./errors.js";
import { applyPreset, project, stages } from "./project.js";

export const nodeStages = Object.fromEntries(stages.filter(stage => stage.name !== "Output").map(stage => [
  stage.name.toLowerCase(), { name: stage.name,
    fields: stage.fields.filter(key => !["form", "seed", "age", "season"].includes(key)) }
]));

const record = value => value !== null && typeof value === "object" && !Array.isArray(value);
const invalid = (field, message) => new PlantsError("INVALID_PROJECT", message, { field: "nodePreset." + field });

export function validateNodePreset(data) {
  if (!record(data) || data.version !== 1 || typeof data.name !== "string" ||
      !data.name.trim() || data.name.trim().length > 80 || !record(data.nodes)) {
    throw invalid("version", "Expected a version 1 node preset with a name and nodes");
  }
  const nodes = Object.entries(data.nodes);
  if (!nodes.length) throw invalid("nodes", "Choose at least one plant node");
  const result = {};
  for (const [id, settings] of nodes) {
    if (!Object.hasOwn(nodeStages, id) || !record(settings) || Object.keys(settings).length === 0) {
      throw invalid("nodes." + id, "Expected settings for a reusable plant node");
    }
    const keys = Object.keys(settings);
    for (const key of keys) {
      if (!nodeStages[id].fields.includes(key)) {
        throw invalid("nodes." + id + "." + key, "Setting does not belong to this node");
      }
    }
    let normalized;
    try {
      normalized = project(settings);
    } catch (error) {
      if (!(error instanceof PlantsError)) throw error;
      throw invalid("nodes." + id + "." + error.field, error.message);
    }
    result[id] = Object.fromEntries(keys.map(key => [key, normalized[key]]));
  }
  return { version: 1, name: data.name.trim(), nodes: result };
}

export function captureNodePreset(name, ids, state) {
  const nodes = Object.fromEntries(ids.map(id => {
    if (!Object.hasOwn(nodeStages, id)) throw invalid("nodes." + id, "Unknown plant node");
    return [id, Object.fromEntries(nodeStages[id].fields.map(key => [key, state[key]]))];
  }));
  return validateNodePreset({version: 1, name, nodes});
}

export function applyNodePreset(state, preset) {
  const { nodes } = validateNodePreset(preset);
  return project(Object.assign({}, state, ...Object.values(nodes)));
}

const leafRecipe = (name, species, leafShape, leafWidth) => captureNodePreset(
  name, ["twigs", "leaves"], project({ ...applyPreset({}, species), leafShape, leafWidth })
);
export const builtInNodePresets = {
  "needle-twigs": leafRecipe("Needle twigs", "scots-pine", "needle", 0.08),
  "broadleaf-twigs": leafRecipe("Broadleaf twigs", "english-oak", "elliptic", 0.52),
  "palm-fronds": { version: 1, name: "Pinnate palm fronds", nodes: { trunk: { frondType: "pinnate", frondLength: 4 } } },
  "flower-head": { version: 1, name: "Daisy flower head", nodes: { flowers: { inflorescence: "head", flowerShape: "flat", petals: 18 } } }
};
