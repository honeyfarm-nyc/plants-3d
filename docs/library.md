# @honeyfarm-nyc/plants-3d

Procedural plants and trees for JavaScript, from the [Plants 3D Studio](https://github.com/honeyfarm-nyc/plants-3d)
engine. Generation runs the Rust engine compiled to WebAssembly, so the package has no dependencies and works in
Node.js 22+ and in browsers that support ES modules and top-level await. Models are Y-up, in meters.

```sh
npm install @honeyfarm-nyc/plants-3d
```

## Usage

```js
import { writeFile } from "node:fs/promises";
import { applyPreset, glb, obj, mtl, mesh, plantStats, grow, project } from "@honeyfarm-nyc/plants-3d";

// A project is plain JSON. Start from a preset, then override any field.
const plant = applyPreset(project({ seed: 7 }), "english-oak");
plant.height = 14;

await writeFile("oak.glb", glb(plant));                      // binary glTF with materials
await writeFile("oak.obj", obj(plant, mesh(plant), { materials: "oak.mtl" }));
await writeFile("oak.mtl", mtl(plant));

console.log(plantStats(grow(plant), mesh(plant)));             // bounds, triangles, segment counts
```

`project(input)` validates a project and fills defaults; every other function accepts the same input and validates it
too. Invalid input throws a `PlantsError` whose `code` (one of `errorCodes`) and `field` say what to fix.

## API

| Export | Purpose |
| --- | --- |
| `project(input)` | Validate a project and return it with defaults filled in. |
| `applyPreset(project, id)`, `presets`, `categories`, `speciesRecord(id)` | Built-in species presets. |
| `applyNodePreset(project, idOrPreset)`, `captureNodePreset(project, nodes, {name})`, `nodePresets`, `nodeIds`, `validNodePreset(data)`, `resolveNodePreset(ref, field, load?)` | Reusable per-node settings (twigs, flowers, fronds) that change only the listed nodes. |
| `fields`, `forms`, `materials`, `connections`, `defaultGraph`, `leafShapes`, `inflorescences`, `phyllotaxes`, `fruitKinds`, `stages` | The parameter vocabulary, with ranges and labels. |
| `catalogue()`, `schema()` | Every parameter and preset as data, and a JSON Schema for project files. |
| `grow(project)`, `mesh(project)`, `generate(project, ages, includeMesh)` | Skeleton, triangle mesh, or both for several ages. |
| `engineAvailable`, `engineError` | Whether the WebAssembly engine loaded, and why not. |
| `glb(project, { animation, windData, quantize })` | Binary glTF; `animation` is `"none"`, `"growth"` or `"wind"`, `windData` one of `windDataModes`; `quantize: true` writes KHR_mesh_quantization (no animation). |
| `glbScene(assets, instances, { instancing, quantize })` | One GLB that instances several plants; `instancing` is one of `instancingModes` (`"nodes"`, `"gpu"` for EXT_mesh_gpu_instancing). |
| `drawCalls(assets, instances, instancing)` | Draw calls such a scene needs. |
| `obj(project, mesh, { materials })`, `mtl(project)` | Wavefront OBJ and its material library. |
| `usda(project, mesh, { name })` | OpenUSD text stage: one mesh per surface with UsdPreviewSurface materials. |
| `renderPreview(project, mesh, { views, size })`, `billboardAtlas`, `billboardGlb`, `views` | Software-rendered previews (`{ png, width, height, views }`) and billboard impostors. |
| `impostorAtlas(project, mesh, { frames, size, hemi })`, `impostorGlb(project, atlas, { geometry })`, `octahedralDirection(u, v, hemi)`, `lodHints(project, mesh)`, `lodScreenSizes` | Octahedral impostors (albedo, normal and depth atlases) and LOD switching hints. |
| `plantStats(tree, mesh)`, `triangleCount(mesh)` | Bounds and counts. |
| `seasonNames` | Seasons accepted by the `season` field. |
| `PlantsError`, `errorCodes` | Validation errors. |

Projects use the same format as the Studio app and the `plants` CLI, so a file saved in the Studio can be exported
here and the reverse.

## Compatibility

The package follows [semantic versioning](https://semver.org) for the exports listed above and for the project
format:

- **Patch** releases fix bugs. The same project and seed can still produce slightly different geometry when the fix
  is in the engine.
- **Minor** releases add exports, fields, presets or options. Existing projects stay valid and keep their defaults.
- **Major** releases remove or rename exports or fields, or change what an existing project generates on purpose.

Only the package root (`@honeyfarm-nyc/plants-3d`) is public; files under `src/` are internal. A project records its
format as `version: 1`; a future format bump will load older files.
