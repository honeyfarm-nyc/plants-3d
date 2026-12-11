# Wind data and billboards for game engines

Plants 3D GLB exports carry everything an engine needs to animate a plant in a vertex shader, and an optional
far-distance billboard. Units are metres, Y-up.

## Vertex attributes

Every GLB plant mesh has these per-vertex attributes (glTF application-specific attributes start with `_`):

| Attribute | Type | Meaning |
| --- | --- | --- |
| `_BRANCH_PIVOT` | VEC3 | Where the vertex's part attaches: a segment's base, a leaf's base, or a flower's or fruit's centre. Rotate the vertex around it. |
| `_WIND_WEIGHT` | VEC3, value in x | Bend amount 0–1: (height above ground / plant height)². 0 at the root, 1 at the top. |
| `_BRANCH_LEVEL` | VEC3, value in x | Hierarchy level: 0 trunk, 1 branch, 2 and deeper twigs. Leaves, flowers, and fruit are one level below the shoot that carries them. |
| `_WIND_PHASE` | VEC3, value in x | Per-part phase offset 0–1, stable across exports, so neighbouring branches do not sway in step. |

The three per-part values are single numbers stored in the x component of a VEC3 (y and z are 0). All four custom
attributes have the same width because Blender 4.2 to 5.1 import mixed-width custom attributes in a random order and
fail about half the time. A shader that declares them as `float` reads x, so the example below works unchanged.
Metadata `version` 1 exports (before December 2026) stored them as SCALAR.

Quantized exports (`--quantize`, KHR_mesh_quantization) store positions as int16 on a child node named `Plant mesh`
whose translation and scale convert them back to metres. `_BRANCH_PIVOT` is in the same quantized units as `POSITION`,
so shader maths on object-space positions works unchanged; `plants3dWind.quantized` notes it.

Every vertex of one part (a segment, leaf, flower, or fruit) shares its pivot, level, and phase. The layout is also
recorded in `meshes[n].extras.plants3dWind` (`version`, `height`, `maxLevel`, and attribute descriptions).

Some importers drop custom attributes (Unity and Unreal by default, Godot for most). Export with
`--wind-data uv` (or `"windData": "uv"` on a spec output) to also pack the same data into UV channels:

| Channel | x | y |
| --- | --- | --- |
| `TEXCOORD_1` | weight | phase |
| `TEXCOORD_2` | pivot.x | pivot.y |
| `TEXCOORD_3` | pivot.z | level |

`--animation wind` additionally bakes a simple sway into a morph target for engines without custom shaders.

## A three-level sway shader

Typical use: the whole plant sways with `weight`, each part also flutters around its own pivot, faster and more
strongly at higher levels, offset by its phase.

```glsl
// three.js / GLSL vertex shader. position, pivot, weight, level, and phase come from the attributes above.
uniform float time;
uniform vec3 windDirection;   // unit, horizontal
uniform float strength;       // e.g. 0.03 for a light breeze, scaled by plant height
vec3 sway(vec3 position, vec3 pivot, float weight, float level, float phase) {
  float gust = sin(time * 1.3 + phase * 6.2832) * 0.5 + 0.5;
  vec3 bend = windDirection * weight * strength * (0.6 + 0.4 * gust);          // whole-plant sway
  float flutter = sin(time * (2.0 + level * 1.5) + phase * 6.2832) * 0.02 * level; // part flutter
  vec3 local = position - pivot;
  vec3 offset = vec3(-local.y, local.x, 0.0) * flutter;                          // small rotation about the pivot
  return position + bend + offset * weight;
}
```

The same math works in Unity Shader Graph (read `TEXCOORD1-3` with `--wind-data uv`), Unreal materials (World
Position Offset using the UV channels), and Godot (`UV2` and custom arrays).

## Billboards

`export --billboard` (or a spec output with `"billboard": true`) writes a far-distance impostor instead of the mesh:
crossed, double-sided quads standing on the plant's origin, textured from one atlas in which the plant is rendered
from each plane's direction with a transparent background, so the crown keeps its real silhouette. The material is
alpha-masked (cutoff 0.5) and texels outside the plant carry their nearest colour, so mipmaps keep no dark halo.

- `--billboard-planes 1-8` (default 3): planes spread evenly over 180°; each is seen from both sides.
- `--billboard-size 64-2048` (default 512): pixels per atlas cell.
- Each quad is `extent` metres square (the larger of the crown diameter and the plant's height), with its base at
  the plant's lowest point. `meshes[0].extras.plants3dBillboard` records the planes, cell size, extent, bottom, top,
  radius, and each cell's yaw and UV rectangle.

A billboard costs 2 triangles per plane. Pair it with a LOD 2 mesh for mid distance, e.g. a spec with outputs
`{ "path": "tree.glb" }`, `{ "path": "tree-lod2.glb", "lod": 2 }`, and `{ "path": "tree-far.glb", "billboard": true }`.
