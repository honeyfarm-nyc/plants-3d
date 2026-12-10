# Export formats and engine import

Every export is Y-up, in meters, with one material per surface (Wood, Foliage, Petals, Florets, Fruit, Corolla, Spines,
Moss; empty surfaces are left out; Moss uses the bark texture tinted by the moss colour). Pick the format by what the destination needs:

| | GLB (`.glb`) | USD (`.usda`) | OBJ (`.obj` + `.mtl`) |
| --- | --- | --- | --- |
| Geometry, normals, UVs | ✓ | ✓ | ✓ |
| Materials | PBR colours, roughness, double-sided | UsdPreviewSurface colours, roughness, double-sided | Diffuse colours |
| Colliders (`colliders` > 0) | Static capsule nodes: `KHR_physics_rigid_bodies` + `KHR_implicit_shapes`, and `plants3dColliders` extras | `UsdPhysics` `Capsule` prims (`PhysicsCollisionAPI`, purpose guide) under `/<name>/Colliders` | — |
| Size options | `--quantize` (KHR_mesh_quantization); forest scenes `instancing: "gpu"` (EXT_mesh_gpu_instancing) | — | — |
| Textures | Procedural bark and cutout leaf PNGs, or imported PNG/JPEG images (bark, leaf, petal), with normal maps and tangents (embedded) | The same images as files beside the `.usda` (`<name>_bark.png`, …): UsdUVTexture colour, cut-out opacity and normal map | The same images as files beside the `.obj`: `map_Kd`, `map_d` cut-out, `map_Bump` normal map |
| Seasonal leaf tints | Vertex colours | — | — |
| Wind data ([docs/wind.md](wind.md)) | Custom attributes or UV channels | — | — |
| Animation | Growth (morph targets) or baked wind sway | — | — |
| Billboard impostor | ✓ (`--billboard`) | — | — |
| Instanced forest scene | ✓ (`glbScene`, forest specs) | — | — |
| Checked by | Tests; Khronos glTF Validator (0 errors, 0 warnings) and Blender import (`scripts/verify-blender.py`) when run by hand | OpenUSD validators and topology checks (`scripts/verify-usd.py`, run in CI on Linux) | Tests |

GLB is the most complete and the default for game engines. USD suits film and DCC pipelines (Houdini, Omniverse,
Maya, Blender) and Apple platforms; animation is not written yet. OBJ and USD texture coordinates use a
bottom-left origin (v is flipped from the mesh's glTF UVs), and their images are only written with `--output`. OBJ is for tools that read nothing
else.

```sh
node apps/cli/main.js export --preset english-oak --output oak.glb --animation wind --wind-data uv
node apps/cli/main.js export --preset english-oak --output oak.usda
node apps/cli/main.js export --preset english-oak --output oak.obj     # also writes oak.mtl
```

In the Studio use **Export GLB**, **Export USD**, or **Export OBJ**. In a generate spec, the output path's extension
picks the format.

## Blender

- **GLB**: File › Import › glTF 2.0. Blender converts Y-up to its Z-up, keeps meters, and imports the textures,
  vertex colours, morph targets (growth or wind sway, under Shape Keys) and the custom wind attributes (as mesh
  attributes `_WIND_WEIGHT` and so on; the per-part values are in x, see [wind.md](wind.md)). CI imports every
  default export with Blender 4.2 and 4.5 (`npm run verify:blender` locally, with the `bpy` module installed).
- **USD**: File › Import › Universal Scene Description. Blender reads `upAxis` and `metersPerUnit` and builds
  Principled BSDF materials from the UsdPreviewSurface colours.

## Unity

- **GLB**: add the glTFast package (Package Manager › Add package by name › `com.unity.cloud.gltfast`), then drop
  the `.glb` into Assets. One Unity unit is one meter; the importer converts glTF's right-handed axes. Custom
  attributes are dropped, so export with `--wind-data uv` and read the wind data from UV1–UV3 in a Shader Graph.
- **USD**: install the USD packages from Unity's package registry if your pipeline already uses them; otherwise
  prefer GLB.
- **OBJ** imports without packages and keeps the material groups.

## Unreal Engine 5

- **GLB**: drag the file into the Content Browser (Interchange glTF importer). Unreal is Z-up in centimeters; the
  importer converts both. Use `--wind-data uv` and read UV channels 1–3 in the material for wind.
- **USD**: enable the USD Importer plugin, then import the `.usda` or open it in the USD Stage editor.

## Godot 4

- **GLB**: copy the file into the project; Godot imports it as a scene. Godot is Y-up in meters, so no conversion is
  needed. Use `--wind-data uv` for wind in a spatial shader (`UV2` carries weight and phase; Godot exposes only two UV
  sets, so pivots are not available there — use the baked `--animation wind` for full sway).

## three.js and the web

- **GLB**: `new GLTFLoader().load("oak.glb", gltf => scene.add(gltf.scene))`. The wind attributes arrive as
  `geometry.attributes._wind_weight` etc. (three.js lower-cases custom attribute names); the GLSL in
  [docs/wind.md](wind.md) shows a sway shader.

## Other DCC tools

- **Houdini, Maya, NVIDIA Omniverse, Apple Reality Composer**: open or reference the `.usda` directly. Each surface
  is a Mesh prim under the plant's root Xform (`defaultPrim`), with its material under `Materials/`.
- **3ds Max, Cinema 4D**: import GLB (or FBX converted from it in Blender).
