// Summary numbers for generated plants, used in CLI results and budgets.
import { surfaces } from "./surfaces.js";
import { meshTriangleCount, meshVertexCount, packedMeshField } from "./mesh-frame.js";

export function triangleCount(geometry) {
  return surfaces.reduce((count, { key }) => count + meshTriangleCount(geometry, key), 0);
}

export function plantStats(tree, geometry) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  const packed = packedMeshField(geometry, "vertices");
  const vertices = meshVertexCount(geometry);
  for (let i = 0; i < vertices; i++) {
    for (let axis = 0; axis < 3; axis++) {
      const value = packed ? packed[i * 3 + axis] : geometry.vertices[i][axis];
      min[axis] = Math.min(min[axis], value);
      max[axis] = Math.max(max[axis], value);
    }
  }
  const round = values => values.map(value => Number.isFinite(value) ? Math.round(value * 1e4) / 1e4 : 0);
  return {
    segments: tree.segments.length,
    leaves: tree.leaves.length,
    flowers: tree.flowers?.length ?? 0,
    fruit: tree.fruit?.length ?? 0,
    vertices,
    triangles: triangleCount(geometry),
    bounds: { min: round(min), max: round(max) }
  };
}
