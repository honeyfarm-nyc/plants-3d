# Command line

<details>
<summary>Project, export and generation commands</summary>

The CLI is built for AI agents as well as people; agents should start with [llms.txt](../llms.txt), the
[agent guide](agents-guide.md) and the [example specs](../examples/specs). Every modelling parameter, preset,
volume, branch edit and export is available. Commands run as `node apps/cli/main.js <command>`.

- `describe` prints every parameter (flag, range, default, units), presets, enums, error codes and exit codes;
  `schema` prints the `.plants.json` JSON Schema.
- `--json` gives one envelope: `{ "ok": true, "outputs", "stats", "backend", "warnings" }` or
  `{ "ok": false, "error": { "code", "message", "field", "allowed" } }`. Exit codes: `0` success, `2` invalid input,
  `3` generation failed, `4` output not written, `1` unexpected.
- `generate --spec birch.json --json` makes finished assets in one call: a preset and overrides, outputs (GLB/OBJ,
  animation, LOD), optional `budget.maxTriangles` (lowers LOD), a `preview` PNG and seeded `variants`. Batch with
  `{ "jobs": [...] }`, repeated `--spec`, or `batch: { presets, seeds }`; paths may use `{name}`, `{preset}`,
  `{seed}`, `{index}`. Batches write `manifest.json` with SHA-256s, tool and preset versions and relative paths, so
  reruns reproduce byte for byte.
- `forest` specs scatter species with minimum spacing: a few reusable variants per species, `placements` for every
  instance, and a `scene` GLB storing each mesh once (see `examples/specs/mixed-forest.json`).
- `export --billboard` writes crossed-quad impostors; `export --impostor` writes an octahedral impostor (albedo,
  normal and depth atlases). Every plant GLB carries LOD hints ([docs/engines.md](engines.md#distant-plants-lod-switching-and-octahedral-impostors))
  and wind data (pivots, weights, levels, phases; `--wind-data uv` packs them into UVs; [docs/wind.md](wind.md)).
- `render --preset silver-birch --views front,side,top --output preview.png` renders a PNG without a browser or GPU.
- `mcp` runs a Model Context Protocol server on stdio (`describe_parameters`, `generate_plant`, `render_preview`,
  `inspect_plant`). Claude Code: `claude mcp add plants-3d -- node /path/to/plants-3d/apps/cli/main.js mcp`; other
  clients: `{ "command": "node", "args": ["/path/to/plants-3d/apps/cli/main.js", "mcp"] }`.
- Backends: a persistent native Rust worker when built (`npm run build:engine`; `PLANTS3D_ENGINE` sets the binary or
  `none` to skip), else the committed WebAssembly with a warning; `--backend js` runs WebAssembly in process.
  `--backend cuda` and the desktop **Generation processor** run on the CPU with a warning until the CubeCL GPU
  backend lands (#31 phase 2). JSON results report `backend` (`rust` or `rust-wasm`) and `warnings`.

```sh
node apps/cli/main.js --help
node apps/cli/main.js project --preset silver-birch --age 0.8 --volume obstacle:1,0,-1,2,12,1 --volume shade:-2,0,-1,-1,12,1,0.6 --output tree.plants.json
node apps/cli/main.js inspect --project tree.plants.json --twigs-from trunk --leaves-from twigs
node apps/cli/main.js project --project tree.plants.json --bend branch-1=0,0.15,0 --pin branch-1=1,0.5,0 --output edited.plants.json
node apps/cli/main.js export --twig-depth 3 --spine-nodes 4 --gnarl 0.2 --spine "branch-1=0.2,0,0;0,0.3,0;0,0,0.1" --output gnarled.glb
node apps/cli/main.js timeline --project tree.plants.json --frames 12 --from 0 --to 1
node apps/cli/main.js export --project tree.plants.json --lod 2 --output tree.obj
node apps/cli/main.js export --project tree.plants.json --animation growth --output tree.glb
node apps/cli/main.js export --project tree.plants.json --animation wind --output tree-wind.glb
```

The original dependency-free Python prototype still runs: `python generate_tree.py tree.obj`.

## Export a matched pair for a distant plant

Use a fresh output directory whose parent exists:

```sh
node apps/cli/main.js project --preset silver-birch --seed 42 --output birch.plants.json
node apps/cli/detail-pair.js birch.plants.json birch-pair
```

A preset name works too (`node apps/cli/detail-pair.js silver-birch another-pair`). The same seed, age and settings
give `full.glb` (LOD 0) and `low.glb` (LOD 1); image paths resolve against the project. `pair.json` lists each file's
LOD, triangles, bytes and SHA-256; if LOD 1 isn't smaller, no manifest is written (retry in a fresh directory). For
City Dressing, package the matching `full.glb` with the pair manifest; it starts `validated: false`. Compare canopy
edges, bark, shadows and leaf coverage at the largest on-screen size before accepting it.

</details>
