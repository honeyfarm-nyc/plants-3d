// Public API of the @honeyfarm-nyc/plants-3d package (see docs/library.md). Anything not exported here is internal
// and may change in any release. The engine is the committed WebAssembly build, loaded once with top-level await.

// Projects: validation, defaults, presets, and the parameter vocabulary.
export {
  project, applyPreset, presets, categories, speciesRecord, fields, forms, materials, connections, defaultGraph,
  leafShapes, inflorescences, phyllotaxes, fruitKinds, stages
} from "./project.js";
export { catalogue, schema } from "./describe.js";
export { applyNodePreset, captureNodePreset, nodeIds, nodePresets, resolveNodePreset, validNodePreset } from "./node-presets.js";

// Generation.
export { engineAvailable, engineError, generate, grow, mesh } from "./engine.js";
export { plantStats, triangleCount } from "./stats.js";

// Export.
export { obj, mtl } from "./tree.js";
export { usda } from "./usd.js";
export { glb, glbScene, billboardGlb, impostorGlb, lodHints, lodScreenSizes, windDataModes, instancingModes, drawCalls } from "./glb.js";
export { renderPreview, billboardAtlas, impostorAtlas, octahedralDirection, views } from "./render.js";
export { seasonNames } from "./season.js";

// Errors: every validation failure is a PlantsError with a stable code and the offending field.
export { PlantsError, errorCodes } from "./errors.js";
