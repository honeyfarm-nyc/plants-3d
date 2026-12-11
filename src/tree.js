// Geometry helpers shared by Studio, exporters, and tests, plus OBJ serialization.
// Plant generation itself lives in the Rust engine (engine/); grow() and mesh() come from it via WebAssembly.
import { mesh } from "./engine.js";
import { project } from "./project.js";
import { materialColors, surfaces } from "./surfaces.js";
import { meshFaces, meshTriangleCount, meshVectorReader, meshVertexCount } from "./mesh-frame.js";
export { generate, grow, mesh } from "./engine.js";

const add = (a, b) => a.map((value, i) => value + b[i]);
const scale = (point, factor) => point.map(value => value * factor);
export const subtract = (a, b) => add(a, scale(b, -1));
const between = (a, b, t) => add(a, scale(subtract(b, a), t));
export const cross = ([x,y,z], [a,b,c]) => [y*c-z*b, z*a-x*c, x*b-y*a];
export const unit = vector => scale(vector, 1 / Math.hypot(...vector));

// Catmull-Rom offsets through the spine nodes, zero at both ends. Returns [offset, derivative] at t.
export function spineOffset(nodes, fraction) {
  const count = nodes.length + 1;
  const point = k => k <= 0 || k >= count ? [0, 0, 0] : nodes[k - 1];
  const s = fraction * count;
  const i = Math.min(Math.floor(s), count - 1);
  const u = s - i;
  const p0 = point(i - 1), p1 = point(i), p2 = point(i + 1), p3 = point(i + 2);
  const offset = [0, 1, 2].map(c => {
    const a = -p0[c] + p2[c], b = 2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c], d = -p0[c] + 3 * p1[c] - 3 * p2[c] + p3[c];
    return 0.5 * (2 * p1[c] + a * u + b * u * u + d * u * u * u);
  });
  const slope = [0, 1, 2].map(c => {
    const a = -p0[c] + p2[c], b = 2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c], d = -p0[c] + 3 * p1[c] - 3 * p2[c] + p3[c];
    return 0.5 * (a + 2 * b * u + 3 * d * u * u) * count;
  });
  return [offset, slope];
}

export function centerline(item, fraction) {
  const base = add(between(item.start, item.end, fraction), scale(item.bend, 4 * fraction * (1 - fraction)));
  return item.nodes ? add(base, spineOffset(item.nodes, fraction)[0]) : base;
}

export function visibleSegments(segments, lod) {
  return lod === 2 ? segments.filter(item => !item.id.includes("/")) : segments;
}

// Wavefront material library for obj(): one material per surface, named as in the GLB export. `maps` (from
// textureFiles()) adds texture maps by file name: map_Kd colour, map_d cut-out for leaves and petals, and map_Bump
// for the tangent-space normal map (read as a normal map by Blender's importer).
export function mtl(input, { maps = {} } = {}) {
  const state = project(input);
  const colors = materialColors(state);
  const channel = hex => [1, 3, 5].map(i => (parseInt(hex.slice(i, i + 2), 16) / 255).toFixed(4)).join(" ");
  return ["# Plants 3D materials", ...surfaces.flatMap((surface, i) => {
    const map = surface.texture ? maps[surface.texture] ?? {} : {};
    return ["", "newmtl " + surface.obj, "Kd " + channel(colors[i]), "Ka 0 0 0", "Ks 0.05 0.05 0.05", "Ns 10", "d 1", "illum 2",
      ...(map.color ? ["map_Kd " + map.color, ...(surface.cutout ? ["map_d " + map.color] : [])] : []),
      ...(map.normal ? ["map_Bump " + map.normal] : [])];
  })].join("\n") + "\n";
}

// `materials` assigns a material to each group with usemtl: a file name also references that .mtl library
// (written by mtl()); true assigns materials without a library. Omitted, the output is the original plain OBJ.
export function obj(input, geometry = mesh(input), { materials } = {}) {
  const vertices = meshVectorReader(geometry, "vertices", 3);
  const uv = meshVectorReader(geometry, "uv", 2);
  const normals = meshVectorReader(geometry, "normals", 3);
  const count = meshVertexCount(geometry);
  const rows = ["# Plants 3D | Y up | meters", ...(typeof materials === "string" ? ["mtllib " + materials] : []), "o Tree"];
  // 9 significant digits, without trailing zeros (written out by hand: dense meshes have millions of numbers).
  const n = value => Number(value.toPrecision(9));
  for (let i = 0; i < count; i++) {
    const [x, y, z] = vertices(i);
    rows.push("v " + n(x) + " " + n(y) + " " + n(z));
  }
  // OBJ texture coordinates start at the bottom of the image; the mesh's are glTF's (top), so v is flipped.
  for (let i = 0; i < count; i++) {
    const [u, v] = uv(i);
    rows.push("vt " + n(u) + " " + n(1 - v));
  }
  for (let i = 0; i < count; i++) {
    const [x, y, z] = normals(i);
    rows.push("vn " + n(x) + " " + n(y) + " " + n(z));
  }
  for (const { key, obj: group } of surfaces) {
    if (!meshTriangleCount(geometry, key)) continue;
    rows.push("g " + group, ...(materials ? ["usemtl " + group] : []));
    // A loop, not push(...faces), which overflows the call stack for meshes with ~100k+ faces.
    for (const face of meshFaces(geometry, key)) {
      let row = "f";
      for (const index of face) row += " " + index + "/" + index + "/" + index;
      rows.push(row);
    }
  }
  return rows.join("\n") + "\n";
}
