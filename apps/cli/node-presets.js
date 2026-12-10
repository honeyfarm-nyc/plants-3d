import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { PlantsError } from "../../src/errors.js";
import { applyNodePreset, builtInNodePresets } from "../../src/node-presets.js";

export function applyNodePresets(state, sources, base, field) {
  if (!Array.isArray(sources) || !sources.length || sources.length > 32) {
    throw new PlantsError("INVALID_PROJECT", "Expected 1-32 node presets", {field});
  }
  for (const [index, source] of sources.entries()) {
    try {
      let preset = source;
      if (typeof source === "string") {
        if (Object.hasOwn(builtInNodePresets, source)) {
          preset = builtInNodePresets[source];
        } else {
          preset = JSON.parse(readFileSync(resolve(base, source), "utf8"));
        }
      }
      state = applyNodePreset(state, preset);
    } catch (error) {
      throw new PlantsError("INVALID_PROJECT", "Could not apply node preset: " + error.message,
        { field: field + "." + index + (error.field ? "." + error.field : "") });
    }
  }
  return state;
}
