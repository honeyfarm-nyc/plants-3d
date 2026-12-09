import { grow, mesh } from "./tree.js";

export function cudaUnsupportedFields(project) {
  return ["gravity", "phototropism", "season"].filter(field => project[field]);
}

export function cudaFallbackWarning(project, backend) {
  const unsupported = cudaUnsupportedFields(project);
  return unsupported.length
    ? "CUDA does not support " + unsupported.join(" or ") + ". Used " + backend.toUpperCase() + " on CPU."
    : undefined;
}

export function javascriptGenerate(state, ages, includeMesh, summary) {
  const trees = ages.map(age => grow({ ...state, age }));
  if (summary) {
    return { backend: "js", frames: trees.map(tree => ({
      trunkHeight: tree.segments[0]?.end[1] ?? 0, segments: tree.segments.length, leaves: tree.leaves.length })) };
  }
  const result = { backend: "js", trees };
  if (includeMesh) result.meshes = trees.map((tree, i) => mesh({ ...state, age: ages[i] }, tree));
  return result;
}
