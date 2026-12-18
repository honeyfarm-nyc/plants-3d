# Code map

| Path | Responsibility |
| --- | --- |
| `engine/` | Rust engine (`grow` with roots, `colonize`, `leaf`, `flower`, `mesh` with welded junctions and trunk flare): native worker for CLI and desktop, WebAssembly for Studio and mobile |
| `src/plants-engine.wasm` | Committed WebAssembly build; CI rebuilds and commits it. Never edit by hand |
| `src/engine-wasm.js`, `src/engine.js` | Load the WebAssembly engine (Node and browsers); `engine.js` exposes synchronous `generate`, `grow`, `mesh` |
| `src/mesh-frame.js` | Decodes binary mesh frames (JSON header line, then raw positions, UVs, normals, face groups) into the same objects as the JSON protocol |
| `src/project.js` | Project defaults, validation, growth forms, materials, graph connections |
| `src/presets.js` | Species library, preset names and versions, `species` provenance. On preset changes run `npm run thumbnails`, update the preset table in `docs/using-studio.md` and bump `version` |
| `src/tree.js` | Centerline, spine and vector helpers, OBJ serialization, re-exports of `grow`/`mesh` |
| `src/generation.js` | In-process WebAssembly generation and the CUDA-pending warning |
| `src/environment.js` | Scene volume validation (obstacle, shade, neighbor crowns for `engine/src/grow.rs`) and mobile intersection tests |
| `src/usd.js` | OpenUSD (`.usda`) export with UsdPreviewSurface; `tests/usd.test.js` validates via `scripts/verify-usd.py` when `usd-core` is installed |
| `src/glb.js` | GLB geometry, materials, wind data (docs/wind.md), animation, billboards, colliders, KHR_mesh_quantization, instanced scenes (`glbScene`, plain nodes or EXT_mesh_gpu_instancing) |
| `src/authoring.js` | Shape edits, viewport drag math, undo/redo |
| `src/season.js` | Seasonal foliage profiles, validation, effective leaf colour, per-leaf tints |
| `src/images.js`, `apps/cli/images.js` | Imported textures: slots, data-URL and path validation, PNG/JPEG headers, a PNG decoder for the software renderer; the CLI resolves paths against the project or spec and embeds them |
| `src/textures.js` | Procedural bark (furrowed, plated, smooth; `barkHeight` mirrored by `engine/src/bark.rs`) and leaf textures, surface sources (`textureSources`, `texturePixels`), tangent-space normal maps (glTF convention) and the PNG encoder. `glb.js` writes tangents; viewport shaders derive them from screen-space derivatives |
| `src/surfaces.js` | Face groups (wood, foliage, petals, florets, fruit, corolla, spines, moss) and materials for every exporter and renderer |
| `src/render.js` | Software PNG renderer (`render`, billboard atlases) matching the Studio camera and shading |
| `src/errors.js`, `src/describe.js`, `src/stats.js` | Shared error and exit codes; `describe` catalogue and `schema`; triangle counts and bounds |
| `src/node-presets.js` | Built-in and saved node presets: validation, apply, capture |
| `src/index.js`, `packages/plants-3d/`, `docs/library.md` | `@honeyfarm-nyc/plants-3d` API and manifest (`npm run pack:library` → `dist/library`). Export or format changes follow the policy in `docs/library.md`; document new exports there |
| `apps/studio/` | Shared editor, node controls, import/export; `viewport.js` renders with WebGPU, then WebGL2, with a Canvas 2D fallback |
| `apps/cli/main.js` | Headless editing, inspection, growth sampling, export; `--json` envelopes |
| `apps/cli/spec.js` | `generate`: specs, preset × seed batches, variants, path templates, budgets, previews, forests, reproducible manifests |
| `apps/cli/mcp.js` | stdio MCP server (describe, generate, render, inspect) |
| `apps/cli/engine.js` | CLI backends: native worker, else in-process WebAssembly |
| `apps/cli/detail-pair.js` | Static full and distant GLB pair with a hashed manifest |
| `scripts/ollama_draft.py` | Local Ollama helper that routes proposals through the project CLI |
| `apps/desktop/` | Electron shell, sandboxed IPC, engine workers (native process or WebAssembly thread) |
| `android/`, `ios/` | Capacitor wrappers for the same Studio build |
| `llms.txt`, `docs/agents-guide.md`, `examples/specs/` | Agent docs and runnable specs; tests run every example |
| `scripts/`, `tests/` | Build tools, optional platform checks (`verify-blender.js` imports GLBs in Blender under several hash seeds), tests |
