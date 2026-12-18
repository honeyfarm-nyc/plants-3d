// OpenUSD export (text .usda): one Mesh prim per surface with points, normals, UVs (primvars:st) and a
// UsdPreviewSurface material, under a Y-up stage in meters. Geometry matches obj(). `maps` (from textureFiles()) adds
// UsdUVTexture colour, cut-out and normal-map inputs that reference image files beside the .usda; animation stays GLB-only.
import { mesh } from "./engine.js";
import { project } from "./project.js";
import { materialColors, surfaces } from "./surfaces.js";
import { meshFaces, meshTriangleCount, meshVectorReader } from "./mesh-frame.js";
import { wraps } from "./textures.js";

const number = n => String(Number(n.toPrecision(9)));
const tuple = values => "(" + Array.from(values, number).join(", ") + ")";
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
  const pointsAt = meshVectorReader(geometry, "vertices", 3);
  const normalAt = meshVectorReader(geometry, "normals", 3);
  const uvAt = meshVectorReader(geometry, "uv", 2);
  for (const face of faces) {
    counts.push(face.length);
    for (const one of face) {
      let local = index.get(one);
      if (local === undefined) {
        local = points.length;
        index.set(one, local);
        points.push(pointsAt(one - 1));
        normals.push(normalAt(one - 1));
        // USD texture coordinates start at the bottom of the image; the mesh's are glTF's (top).
        const [u, v] = uvAt(one - 1);
        st.push([u, 1 - v]);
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

export function usda(input, geometry = mesh(input), { name = "Plant", maps = {} } = {}) {
  const state = project(input);
  const root = identifier(name, "Plant");
  const colors = materialColors(state);
  const rows = ["#usda 1.0", "(", `    defaultPrim = ${quote(root)}`, "    metersPerUnit = 1", '    upAxis = "Y"',
    `    doc = "Plants 3D | Y up | meters | seed ${state.seed}"`, ")", "",
    `def Xform ${quote(root)} (`, '    kind = "component"', ")", "{"];
  surfaces.forEach(surface => {
    if (!meshTriangleCount(geometry, surface.key)) return;
    const part = submesh(geometry, meshFaces(geometry, surface.key));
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
    if (!meshTriangleCount(geometry, surface.key)) return;
    const path = `/${root}/Materials/${surface.obj}`;
    const map = surface.texture ? maps[surface.texture] ?? {} : {};
    const wrap = surface.texture && wraps[surface.texture] ? "repeat" : "clamp";
    const texture = (shader, file, raw) => [
      `            def Shader ${quote(shader)}`, "            {",
      '                uniform token info:id = "UsdUVTexture"',
      `                asset inputs:file = @./${file}@`,
      `                float2 inputs:st.connect = <${path}/Coordinates.outputs:result>`,
      `                token inputs:wrapS = ${quote(wrap)}`,
      `                token inputs:wrapT = ${quote(wrap)}`,
      `                token inputs:sourceColorSpace = ${quote(raw ? "raw" : "sRGB")}`,
      ...(raw ? ["                float4 inputs:scale = (2, 2, 2, 1)", "                float4 inputs:bias = (-1, -1, -1, 0)"] : []),
      "                float3 outputs:rgb",
      ...(raw ? [] : ["                float outputs:a"]),
      "            }"];
    rows.push(
      `        def Material ${quote(surface.obj)}`, "        {",
      `            token outputs:surface.connect = <${path}/Surface.outputs:surface>`,
      '            def Shader "Surface"', "            {",
      '                uniform token info:id = "UsdPreviewSurface"',
      map.color ? `                color3f inputs:diffuseColor.connect = <${path}/Color.outputs:rgb>`
        : `                color3f inputs:diffuseColor = ${tuple(linear(colors[i]))}`,
      ...(map.color && surface.cutout ? [`                float inputs:opacity.connect = <${path}/Color.outputs:a>`,
        "                float inputs:opacityThreshold = 0.5"] : []),
      ...(map.normal ? [`                normal3f inputs:normal.connect = <${path}/Normal.outputs:rgb>`] : []),
      `                float inputs:roughness = ${number(surface.roughness)}`,
      "                float inputs:metallic = 0",
      "                token outputs:surface", "            }",
      ...(map.color || map.normal ? [
        '            def Shader "Coordinates"', "            {",
        '                uniform token info:id = "UsdPrimvarReader_float2"',
        '                string inputs:varname = "st"',
        "                float2 outputs:result", "            }"] : []),
      ...(map.color ? texture("Color", map.color, false) : []),
      ...(map.normal ? texture("Normal", map.normal, true) : []),
      "        }");
  });
  rows.push("    }");
  // Collision capsules (UsdPhysics), purpose "guide" so they are not rendered.
  const colliders = geometry.colliders ?? [];
  if (colliders.length) {
    rows.push("", '    def Scope "Colliders"', "    {");
    colliders.forEach(({ id, start, end, radius }, i) => {
      const axis = [0, 1, 2].map(k => end[k] - start[k]);
      const height = Math.hypot(...axis);
      const [x, y, z, w] = rotationFromY(axis.map(value => value / (height || 1)));
      rows.push(`        def Capsule ${quote("Collider_" + (i + 1))} (`, '            prepend apiSchemas = ["PhysicsCollisionAPI"]',
        `            customData = { string segment = ${quote(id)} }`, "        )", "        {",
        '            uniform token axis = "Y"',
        `            double height = ${number(height)}`,
        `            double radius = ${number(radius)}`,
        '            uniform token purpose = "guide"',
        `            float3 xformOp:translate = ${tuple(start.map((value, k) => value + axis[k] / 2))}`,
        `            quatf xformOp:orient = (${[w, x, y, z].map(number).join(", ")})`,
        '            uniform token[] xformOpOrder = ["xformOp:translate", "xformOp:orient"]',
        "        }");
    });
    rows.push("    }");
  }
  rows.push("}");
  return rows.join("\n") + "\n";
}

// Unit quaternion [x, y, z, w] turning +Y onto the unit vector `to`.
function rotationFromY([x, y, z]) {
  if (y < -0.999999) return [1, 0, 0, 0];
  const w = 1 + y, length = Math.hypot(z, w, x);
  return [z / length, 0, -x / length, w / length];
}
