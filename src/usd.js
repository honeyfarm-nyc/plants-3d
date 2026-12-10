// OpenUSD export (text .usda): one Mesh prim per surface with points, normals, UVs (primvars:st) and a
// UsdPreviewSurface material, under a Y-up stage in meters. Geometry matches obj(); textures and animation stay GLB-only.
import { mesh } from "./engine.js";
import { project } from "./project.js";
import { faceGroups, surfaceColors, surfaces } from "./surfaces.js";

const number = n => String(Number(n.toPrecision(9)));
const tuple = values => "(" + values.map(number).join(", ") + ")";
const list = (items, format) => "[" + items.map(format).join(", ") + "]";
const quote = text => JSON.stringify(String(text));
const linear = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);

// A valid USD identifier from a plant name: letters, digits and underscores, not starting with a digit.
function identifier(name, fallback) {
  const id = String(name ?? "").normalize("NFKD").replace(/[^A-Za-z0-9_]+/g, "_").replace(/^_+|_+$/g, "");
  return !id ? fallback : /^[0-9]/.test(id) ? "_" + id : id;
}

// Faces of one surface re-indexed onto their own compact vertex arrays.
function submesh(geometry, faces) {
  const index = new Map(), points = [], normals = [], st = [], counts = [], indices = [];
  for (const face of faces) {
    counts.push(face.length);
    for (const one of face) {
      let local = index.get(one);
      if (local === undefined) {
        local = points.length;
        index.set(one, local);
        points.push(geometry.vertices[one - 1]);
        normals.push(geometry.normals[one - 1]);
        st.push(geometry.uv[one - 1]);
      }
      indices.push(local);
    }
  }
  return { points, normals, st, counts, indices };
}

function extent(points) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const point of points) for (let axis = 0; axis < 3; axis++) {
    min[axis] = Math.min(min[axis], point[axis]);
    max[axis] = Math.max(max[axis], point[axis]);
  }
  return [min, max];
}

export function usda(input, geometry = mesh(input), { name = "Plant" } = {}) {
  const state = project(input);
  const root = identifier(name, "Plant");
  const colors = surfaceColors(state);
  const groups = faceGroups(geometry);
  const rows = ["#usda 1.0", "(", `    defaultPrim = ${quote(root)}`, "    metersPerUnit = 1", '    upAxis = "Y"',
    `    doc = "Plants 3D | Y up | meters | seed ${state.seed}"`, ")", "",
    `def Xform ${quote(root)} (`, '    kind = "component"', ")", "{"];
  surfaces.forEach((surface, i) => {
    if (!groups[i].length) return;
    const part = submesh(geometry, groups[i]);
    rows.push(
      `    def Mesh ${quote(surface.obj)} (`, '        prepend apiSchemas = ["MaterialBindingAPI"]', "    )", "    {",
      `        float3[] extent = ${list(extent(part.points), tuple)}`,
      `        int[] faceVertexCounts = [${part.counts.join(", ")}]`,
      `        int[] faceVertexIndices = [${part.indices.join(", ")}]`,
      `        point3f[] points = ${list(part.points, tuple)}`,
      `        normal3f[] normals = ${list(part.normals, tuple)} (`, '            interpolation = "vertex"', "        )",
      `        texCoord2f[] primvars:st = ${list(part.st, tuple)} (`, '            interpolation = "vertex"', "        )",
      '        uniform token orientation = "rightHanded"',
      '        uniform token subdivisionScheme = "none"',
      `        uniform bool doubleSided = ${surface.doubleSided ? 1 : 0}`,
      `        rel material:binding = </${root}/Materials/${surface.obj}>`, "    }", "");
  });
  rows.push('    def Scope "Materials"', "    {");
  surfaces.forEach((surface, i) => {
    if (!groups[i].length) return;
    const path = `/${root}/Materials/${surface.obj}`;
    rows.push(
      `        def Material ${quote(surface.obj)}`, "        {",
      `            token outputs:surface.connect = <${path}/Surface.outputs:surface>`,
      '            def Shader "Surface"', "            {",
      '                uniform token info:id = "UsdPreviewSurface"',
      `                color3f inputs:diffuseColor = ${tuple(linear(colors[i]))}`,
      `                float inputs:roughness = ${number(surface.roughness)}`,
      "                float inputs:metallic = 0",
      "                token outputs:surface", "            }", "        }");
  });
  rows.push("    }", "}");
  return rows.join("\n") + "\n";
}
