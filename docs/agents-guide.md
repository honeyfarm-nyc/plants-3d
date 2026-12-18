# Plants 3D for AI agents

Plants 3D generates procedural trees and plants as GLB or OBJ files. Units are
metres and Y is up. The same settings and seed always produce identical files.
Call it from the command line or as an MCP server.

Optional local drafting with Python 3.11+ and Ollama: `python scripts/ollama_draft.py "Mature 5 metre birch" --output birch.plants.json`. Use `--models` for installed IDs. See the README for setup. Save and reuse the JSON for deterministic exports.

## Workflow

1. **Discover**: `node apps/cli/main.js describe` lists every parameter (flag,
   range, default, units), the presets, the spec format, render options, error
   codes, and exit codes. `node apps/cli/main.js schema` prints the JSON Schema
   for project files.
2. **Write a spec**: pick a species with `node apps/cli/main.js presets --json`
   (filter with `--category tree` or `--category shrub`), then override only what you need.
   The result's `project.species` records which preset and version you started from. See
   [examples/specs](../examples/specs).
3. **Generate**: `node apps/cli/main.js generate --spec plant.json --json`.
4. **Check**: open the `preview` PNG from the spec, or run
   `node apps/cli/main.js render --project plant.plants.json --views front,side,top --output check.png`.
5. **Adjust and repeat**: change a few parameters, keep the seed to compare
   like with like, or change the seed for a different individual.

## Spec

```json
{
  "name": "game-birch",
  "preset": "silver-birch",
  "project": { "seed": 21, "textures": "procedural" },
  "outputs": [
    { "path": "out/game-birch.glb", "animation": "wind" },
    { "path": "out/game-birch-far.glb", "lod": 2 }
  ],
  "budget": { "maxTriangles": 12000 },
  "preview": { "path": "out/game-birch.png", "views": ["front", "side", "top"], "size": 256 }
}
```

- `project` takes any project field (see `schema`). It is applied on top of the preset.
- `nodePresets: ["needle-twigs", "my-flowers.json"]` applies node presets (built-in IDs from
  `describe`'s `nodePresets`, preset objects, or saved files) after `preset` and before `project`. Each
  changes only its own nodes' settings, so one twig or flower setup can be reused on any species. Forest
  `species` entries take `nodePresets` too. Files saved per node by Studio
  (`{"version": 1, "name": "Short twigs", "nodes": {"twigs": {"twigs": 2}}}`) are accepted as well.
- `outputs[].format` is inferred from `.glb`, `.obj`, or `.usda` (OpenUSD). Animations (`growth`, `wind`), wind data, billboards, and impostors need GLB.
- `budget.maxTriangles` lowers the level of detail until the plant fits. If even
  LOD 2 is too large, the job fails with `BUDGET_EXCEEDED`.
- `variants: { "count": 10, "seed": "random" }` writes `name-001.glb` to `name-010.glb`.
  `"sequential"` uses seeds `seed`, `seed+1`, and so on.
- `{ "jobs": [spec, ...] }` runs a batch and writes `manifest.json` next to the spec.
- `batch: { "presets": ["silver-birch", "boxwood"], "seeds": [1, 2, 3] }` runs every
  preset with every seed (jobs `<name>-<preset>-<seed>`). Paths may use `{name}`,
  `{preset}`, `{seed}`, and `{index}`, e.g. `out/{preset}/{name}.glb`.
- Manifests are reproducible: paths relative to the manifest, a `sha256` per file,
  the tool version, preset versions, seeds, and full projects, and no timestamps.
- Forests: `{ "forest": { "seed", "area": [w, d], "count", "spacing", "scale": [min, max],
  "species": [{ "preset", "weight", "variants" }] }, "placements": "forest.json",
  "scene": "forest.glb", "assets": "assets/{name}.glb", "budget": {...} }`. Each species
  writes `variants` assets once; `placements` lists instances (`asset`, `position`,
  `rotation` radians about +Y, `scale`, `height`) and asset metadata; `scene` is one
  GLB with each mesh stored once and a node per tree. If spacing leaves no room, fewer
  trees are placed and the result carries a warning.
- Relative paths resolve against the spec file. With `--spec -` (stdin) they
  resolve against the working directory.

## Results

With `--json`, stdout holds exactly one JSON document:

```json
{ "ok": true, "command": "generate", "outputs": [{ "path": "...", "format": "glb", "bytes": 81234 }],
  "jobs": [{ "name": "game-birch", "ok": true, "lod": 1, "stats": { "triangles": 4876, "bounds": { "min": [], "max": [] } } }],
  "warnings": [] }
```

`stats.bounds` gives the plant's extent in metres. Use it to place the asset
or to check its scale.

## Errors and recovery

| Exit | Code | What to do |
| --- | --- | --- |
| 2 | `INVALID_PARAMETER` | Fix `error.field`. Ranges are in `describe`, and enums are listed in `error.allowed`. |
| 2 | `UNKNOWN_PRESET` | Pick one from `error.allowed`. |
| 2 | `INVALID_SPEC` | Fix the spec field named in `error.field`. |
| 2 | `INVALID_PROJECT`, `INVALID_IMAGE`, `READ_FAILED` | Check the file path and that the file is valid JSON. |
| 2 | `USAGE`, `UNKNOWN_COMMAND` | Check the command and flags against `describe`. |
| 3 | `BUDGET_EXCEEDED` | Reduce `branches`, `twigs`, or `leaves`, or raise the budget. |
| 3 | `GENERATION_FAILED` | Retry with `--backend js`. CUDA errors mean no usable NVIDIA GPU. |
| 4 | `WRITE_FAILED` | Choose a writable output path. |

In a batch, a failed job does not stop the others. The envelope and manifest
show `ok: false` for that job, and the exit code is 3.

## Choosing parameters

- **Scale**: `height` is the mature trunk height in metres. Small shrubs are
  about 0.5–2 m, garden trees 4–10 m, and large trees 15–30 m.
  `leafSize` is in metres (0.03–0.1 for small leaves, 0.2–0.4 for large ones).
- **Shape**: `branches` sets crown density, `spread` crown width, and
  `curvature` how much branches bend. `twigs` and `leaves` add detail and cost
  triangles.
- **Structure**: `twigDepth` (1–4) adds levels of twigs on twigs. Triangles grow
  with `twigs` raised to the power `twigDepth`, so use a `budget`. `spineNodes`
  (2–6) with `gnarl` (0.1–0.3) gives crooked, natural-looking limbs, and
  `--spine ID=X,Y,Z;...` shapes one branch precisely.
- **Habit**: `gravity` 0.4–0.8 gives weeping forms (willow), and −0.3 to −0.6
  gives upright, fastigiate forms (poplar, cypress); pass negatives as `--gravity=-0.5`. `phototropism` with
  `lightAzimuth`/`lightElevation` leans the crown toward a light source, such as
  a tree at a forest edge or a plant by a window.
- **Season**: `"season": "autumn"` (or `--season autumn`) gives autumn colour and
  leaf drop on deciduous presets, `"winter"` bare branches, and `"spring"` small fresh
  leaves. Evergreens keep their foliage. Structure and seed are unchanged, so a
  four-season set is four specs that differ only in `season`.
- **Crowns**: `"crown": "colonization"` grows a space-colonization crown (set
  `crownShape`, `attractors` 300–3000, `crownBase`; `branches`/`twigs` do not apply);
  `"weld": 0.5` welds branch junctions on any woody tree. Colonization twig IDs can
  go past `twig-3` and 4 levels, and prune/pin/bend accept them.
  With `branchLevels` in a procedural woody project, set `branchProfile` or `--branch-profile` to
  `classic`, `ellipsoid`, `cone`, `dome`, `column`, or `vase` to change primary branch length by height.
- **Small plants**: `"form": "stem"` (or `--form stem`) gives a soft herbaceous
  stem (herbs, seedlings) and `"form": "rosette"` a basal rosette (lettuce, hosta,
  dandelion). Sizes stay in metres, so a 30 cm herb is `height: 0.3` with
  `stemDiameter` around 0.005–0.01 and `leafSize` 0.03–0.08. For rosettes `height`
  is the short crown (0.01–0.05), `leaves` the leaf count (up to 64), and
  `leafAngle` 0–90 how upright the leaves stand. `leafWidth` sets leaf width as a
  fraction of length on every form. See the `sweet-basil`, `romaine-lettuce`,
  `hosta`, and `common-dandelion` presets.
- **More forms**: `"form"` also takes `grass` (`leaves` = blade count, up to 256;
  `leafSize` = blade length; `clump` = tuft width; `leafWidth` ~0.02–0.05), `fern`
  (`branches` = fronds, `height` = frond length, `leaves` = leaflet pairs, `gravity`
  0.3–0.5 arches them), `succulent` (rosette with `leafThickness` 0.3–0.4 and
  `leafFold` −0.3), `bulb` (`stemDiameter` = bulb diameter; flowers on `stalks`), and
  `climber` (`branches` = runners twining a pole of `supportDiameter` up to `height`;
  set `wall` to climb a wall like ivy). Rosette, succulent, bulb, and grass flower on
  `stalks` of `stalkLength`. Presets: `feather-reed-grass`, `lady-fern`, `echeveria`,
  `garden-tulip`, `scarlet-runner-bean`, `common-ivy`.
- **Flowers**: `"inflorescence"` is `single`, `spike`, `raceme`, `umbel`, or `head`
  (composite: sunflower, daisy). Woody plants flower at terminal shoots, soft stems
  at every shoot tip, and rosettes on one stalk of `stalkLength` metres. `flowerSize`
  is one flower's (or a whole head's) diameter in metres; `florets` is flowers per
  spike/raceme/umbel or disc florets per head; `floretSpacing` spaces them along a
  spike or raceme; `flowerAngle` 90 faces up, 0 outward, −45 nods (pass as
  `--flower-angle=-45`). `flowerShape` gives a 3D corolla: `cup` (tulip), `bell`
  (foxglove), `trumpet` (lily), `tube` (fuchsia), `corona` (daffodil) or `flat`
  (default); `petals` is then the lobe count, `flowerDepth` stretches it and
  `flowerFlare` (0–1) turns the rim out. Colour with `flowerColor` and `centerColor`. Flowers need
  `age` ≥ 0.5 and are hidden in autumn and winter. Many flowers on a big tree add up
  quickly, so keep `florets` low there or set a `budget`. See the `common-sunflower`,
  `oxeye-daisy`, `common-foxglove`, `giant-allium`, `english-lavender`, `garden-tulip`,
  `regal-lily`, and `wild-daffodil` presets.
- **Leaves**: `"leafShape"` swaps the leaf card for a shaped blade (`ovate`,
  `lanceolate`, `cordate`, `lobed`, `linear`, `needle`, …) or give `"leafProfile"`
  half-widths base to tip (`--leaf-profile 0.2,0.9,1,0.6,0`). Add `petiole` (stalk,
  × length), `leafDroop`, `leafFold`, and `serration` (teeth). On woody trees, `leafFacing` (0–1)
  biases leaf orientation upward and outward. `phyllotaxis`:
  `spiral`, `alternate`, `opposite`, `whorled`. Shaped blades cost ~10–50 triangles
  per leaf instead of 2, so lower `leaves` on big trees or use a `budget`.
- **Fruit**: `"fruit"` is `round` (apple, cherry, berry), `pod`, or `cone`, with
  `fruitSize` (diameter, m), `fruitCount` per cluster, and `fruitColor`. It grows where
  flowers would; `clusters` > 1 also spreads flowers and fruit down each shoot
  (blossom along branches). Fruit needs `age` ≥ 0.6 and shows in summer/autumn.
- **Materials**: GLB primitives are named Bark, Foliage, Petals, Flower centres, and
  Fruit; OBJ written with `--output` gets a sibling `.mtl` and `usemtl` per group.
- **Age**: `age` 0.2–0.4 gives a sapling and 1 a mature plant. An `animation: "growth"` GLB animates from sapling to maturity.
- **Surroundings**: `wall` flattens growth against a plane at +X (espalier).
  `shade` and shade `volumes` thin growth on one side. Obstacle `volumes` clip
  branches.
- **Palms**: `form: "palm"` with `frondType` (`pinnate` feather, `fan` palmate) and
  `frondLength` (m). `branches` is the frond count, `leaves` the leaflet pairs (or
  fan segments) per frond, `leafSize` the longest leaflet; fruit hangs at the crown.
  See the `coconut-palm` and `mexican-fan-palm` presets.
- **Cacti**: `form: "cactus"` with `cactusShape` (`columnar`, `globular`, `pads`),
  `ribs`, `ribDepth`, `spineLength` and `spineColor`. `branches` is arms, offsets or
  pads; `stemDiameter` the stem or pad width. Presets: `saguaro`,
  `golden-barrel-cactus`, `prickly-pear` (category `cactus`).
- **Smaller files**: `--quantize` (or `quantize: true` on a spec output) writes
  int16 positions and int8 normals (KHR_mesh_quantization). Forest specs take
  `"instancing": "gpu"` (one draw per asset with EXT_mesh_gpu_instancing) and
  `"quantize": true`; the scene output reports `drawCalls` and `bytes`.
- **Colliders**: `colliders` (0–64, default 0) adds capsules for the thickest
  wood (at least `colliderMin` × trunk radius), largest first, named after their
  segment (`branch-3#2` for the second span of a curved branch). GLB: static
  `KHR_physics_rigid_bodies` nodes; USD: `UsdPhysics` capsules.
- **Bamboo**: `form: "bamboo"` with `bambooHabit` (`clumping`, `running`),
  `internodes`, `clump` (m), `branches` culms and `leaves` per spray. Presets:
  `golden-bamboo` (running), `umbrella-bamboo` (clumping).
- **Roots** (woody only): `rootFlare` (0–1) flares the trunk base, `roots` (0–16)
  adds surface roots `root-1` … `root-N` sized by `rootSize` (× trunk radius) and
  `rootSpread` (× default length), and `buttress` (0–1) makes them tall planks.
  Prune, pin, bend, or give spines to roots by ID like branches.
- **Light competition**: `selfShading` (0–1) grows the plant in steps toward the
  light (`lightAzimuth`, `lightElevation`); shaded shoots grow shorter and branches
  in deep shade are shed. `neighbor` volumes (`--volume neighbor:...,DENSITY`) are
  other plants' crowns at this plant's maturity; they grow alongside it and hold
  back growth on their side.
- **Pruning and regrowth**: `--prune ID@AGE` (or `prunedAt` in a project) cuts a
  segment at maturity AGE, so it grows until then. With `regrowth` > 0 each cut
  sprouts `ID/regrowth-1` and `-2`, which lengthen after the cut and carry twigs.
- **Your own textures**: `"images": { "bark": "bark.jpg", "barkNormal": "bark_n.png",
  "leaf": "leaf.png" }` in a spec project (paths relative to the spec; CLI flags
  `--bark-image`, `--bark-normal-image`, `--leaf-image`, `--leaf-normal-image`,
  `--petal-image`, `--petal-normal-image`, `none` to clear). Colour images show at
  full colour; leaf and petal images need PNG transparency for the cut-out. Tile
  bark with `barkTileU` (around), `barkTileV` (per metre), `barkOffsetU/V`. GLB
  embeds the images; OBJ and USD outputs write them as files beside the model
  (`<name>_bark.png`, …, listed in `outputs`). PNG previews show PNGs only and warn about JPEGs. Bad files
  fail with `INVALID_IMAGE` (or `READ_FAILED`) and `field: "images.<slot>"`.
- **Game assets**: set `textures: "procedural"`, `animation: "wind"`, and a
  `budget`, and export a far LOD with `"lod": 2`. Add a far-distance impostor with an
  output `{ "path": "far.glb", "billboard": true }` (or `{ "planes": 4, "size": 1024 }`), or an octahedral
  impostor with `{ "path": "far.glb", "impostor": true }` (or `{ "frames": 12, "size": 128, "hemi": false }`).
  For engine shaders, GLBs carry `_BRANCH_PIVOT`, `_WIND_WEIGHT`, `_BRANCH_LEVEL`, and
  `_WIND_PHASE`; add `"windData": "uv"` to also pack them into TEXCOORD_1-3 for Unity,
  Unreal, or Godot. See docs/wind.md.

## MCP

`node apps/cli/main.js mcp` serves these tools over stdio: `describe_parameters`,
`generate_plant` (spec in, files out), `render_preview` (returns the PNG), and
`inspect_plant`. To register it with Claude Code:

```sh
claude mcp add plants-3d -- node /path/to/plants-3d/apps/cli/main.js mcp
```

## Backends

Every backend runs the same Rust engine. Results report `backend: "rust"` (the
native worker) or `"rust-wasm"` (the committed WebAssembly module, used when the
native build is missing, with a warning). `--backend js` runs WebAssembly in
process. `--backend cuda` currently runs on the CPU with a warning, until the Rust
GPU backend lands. All backends produce the same geometry.
