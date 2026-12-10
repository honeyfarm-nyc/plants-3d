// Summary numbers for generated plants, used in CLI results and budgets.
import { faceGroups } from "./surfaces.js";

export function triangleCount(geometry) {
  let count = 0;
  for (const faces of faceGroups(geometry)) for (const face of faces) count += face.length - 2;
  return count;
}

export function plantStats(tree, geometry) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const vertex of geometry.vertices) {
    for (let axis = 0; axis < 3; axis++) {
      min[axis] = Math.min(min[axis], vertex[axis]);
      max[axis] = Math.max(max[axis], vertex[axis]);
    }
  }
  const round = values => values.map(value => Number.isFinite(value) ? Math.round(value * 1e4) / 1e4 : 0);
  return {
    segments: tree.segments.length,
    leaves: tree.leaves.length,
    flowers: tree.flowers?.length ?? 0,
    fruit: tree.fruit?.length ?? 0,
    vertices: geometry.vertices.length,
    triangles: triangleCount(geometry),
    bounds: { min: round(min), max: round(max) }
  };
}
