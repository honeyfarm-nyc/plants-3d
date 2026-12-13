# Plants 3D contributor instructions

Plants 3D Studio is a procedural vegetation authoring app. The editor and CLI share the same project format, modeling engine, and exporters.

## Code map

| Path | Responsibility |
| --- | --- |
| `src/project.js` | Project defaults, validation, growth forms (woody, stem, rosette, grass, fern, succulent, bulb, climber, palm, cactus, bamboo), material settings, and graph connections |
| `src/presets.js` | Species library: categories, presets with names and versions, and the `species` provenance record. Run `npm run thumbnails` and update the README table when presets change; bump `version` when a preset's settings change |
| `engine/` | Rust plant engine (`grow` with roots, `colonize`, `leaf`, `flower`, `mesh` with welded junctions and trunk flare): native worker binary for the CLI and desktop, WebAssembly module for Studio and mobile |
| `src/plants-engine.wasm` | Committed WebAssembly build of `engine/`. CI rebuilds and commits it when the engine changes; do not edit by hand |
| `src/engine-wasm.js`, `src/engine.js` | Load the WebAssembly engine (Node and browsers); `engine.js` exposes synchronous `generate`, `grow`, and `mesh` |
| `src/mesh-frame.js` | Binary mesh frames: the engine returns positions, UVs, normals, and face groups as raw buffers after a JSON header line (`binary` requests from the WebAssembly loader and the native worker client); this decodes them to the same mesh objects as the JSON protocol |
| `src/tree.js` | Geometry helpers (centerline, spine offsets, vectors), OBJ serialization, and re-exports of the engine's `grow`/`mesh` |
| `src/generation.js` | Shared backend helpers: in-process WebAssembly generation and the CUDA-pending warning |
| `src/environment.js` | Scene volume validation (obstacle, shade, and neighbor crowns for the light simulation in `engine/src/grow.rs`) and mobile obstacle/shade intersection tests |
| `src/usd.js` | OpenUSD text (`.usda`) export: one mesh per surface with UsdPreviewSurface materials; `tests/usd.test.js` validates it with `scripts/verify-usd.py` when `usd-core` is installed |
| `src/glb.js` | GLB geometry, materials, wind attributes and metadata (docs/wind.md), animation, billboard impostors, colliders, quantization (KHR_mesh_quantization), and instanced multi-plant scenes (`glbScene`, plain nodes or EXT_mesh_gpu_instancing) |
| `src/authoring.js` | Shape edits, viewport drag math, and undo/redo history |
| `src/season.js` | Seasonal foliage profiles (deciduous and evergreen), validation, effective leaf colour, and per-leaf palette tints for renderers and GLB |
| `src/images.js`, `apps/cli/images.js` | Imported image textures: slots, data-URL and path validation, PNG/JPEG headers, a dependency-free PNG decoder for the software renderer; the CLI side resolves paths against the project or spec and embeds them before export |
| `src/textures.js` | Procedural bark (furrowed, plated, smooth; `barkHeight` is mirrored by `engine/src/bark.rs` for bark relief) and leaf textures, which surfaces use them or imported images (`textureSources`, `texturePixels`), their tangent-space normal maps (glTF convention, from the same height fields), and the dependency-free PNG encoder. `glb.js` writes tangents for them; the viewport shaders derive a tangent frame from screen-space derivatives |
| `apps/studio/` | Shared editor, node controls, and project import/export |
| `apps/studio/viewport.js` | GPU mesh renderer: WebGPU, then WebGL2; Studio falls back to Canvas 2D |
| `src/errors.js` | Structured error codes and exit codes shared by the CLI and agent tools |
| `src/node-presets.js` | Node presets: built-in and saved per-node settings, validation, apply and capture |
| `src/describe.js` | Agent-facing parameter catalogue (`describe`) and project JSON Schema (`schema`) |
| `src/render.js` | Software renderer for PNG previews (`render` command) and billboard atlases; matches the Studio camera and shading |
| `src/surfaces.js` | Mesh face groups (wood, foliage, petals, florets, fruit, corolla, spines, moss) and their materials, shared by every exporter and renderer |
| `src/stats.js` | Triangle counts, bounds, and other result statistics |
| `src/index.js`, `packages/plants-3d/`, `docs/library.md` | Public API and manifest of the `@honeyfarm-nyc/plants-3d` npm package; `npm run pack:library` assembles it in `dist/library`. Changing an export or the project format follows the compatibility policy in `docs/library.md`; document new exports there |
| `apps/cli/main.js` | Headless project editing, inspection, growth sampling, and export; `--json` envelopes |
| `apps/cli/spec.js` | `generate` command: JSON specs, preset × seed batches, variants, path templates, triangle budgets, previews, forests (placements and instanced scenes), and reproducible manifests |
| `apps/cli/mcp.js` | `mcp` command: stdio Model Context Protocol server with describe, generate, render, and inspect tools |
| `apps/cli/detail-pair.js` | Static full and distant GLB export through the shared job runner, plus a hashed pair manifest |
| `scripts/ollama_draft.py` | Local OpenAI-compatible Ollama helper that passes proposed settings through the project CLI |
| `apps/cli/engine.js` | CLI generation backends: native Rust worker, else in-process WebAssembly |
| `apps/desktop/` | Electron shell, sandboxed IPC, and engine workers (native Rust process or WebAssembly worker thread) |
| `android/`, `ios/` | Capacitor app wrappers for the same Studio build |
| `llms.txt`, `docs/agents-guide.md`, `examples/specs/` | Docs and runnable example specs for AI agents that call the CLI or MCP server; tests run every example |
| `scripts/`, `tests/` | Build tools, optional platform checks (`verify-blender.js` imports GLBs with Blender's `bpy` under several hash seeds), and local tests |

## Engine and compatibility

- Put plant algorithms only in `engine/` (Rust); there is no second implementation. Keep the engine independent of UI APIs; the CLI and desktop use its newline-delimited JSON protocol, and JavaScript calls it through `src/engine.js`. Add parity projects to `tests/rust-engine.test.js` for new features so the native and WebAssembly builds are checked against each other.
- After changing `engine/`, push and let the "WebAssembly engine" workflow commit the rebuilt `src/plants-engine.wasm` (or run `npm run build:engine:wasm` locally with the pinned toolchain in `rust-toolchain.toml`). Local tests use the committed file, so rebuild it before relying on them for engine changes.
- Regenerate preset thumbnails with `npm run thumbnails` when engine changes alter their rendered appearance.
- Build with `npm run build:engine` (native) and `npm run build:engine:wasm` (needs `rustup target add wasm32-unknown-unknown`). If the pinned toolchain cannot be downloaded, set `RUSTUP_TOOLCHAIN=stable` for local native builds. Run `cargo test --manifest-path engine/Cargo.toml` for engine changes.
- Keep rendering and input handling in Studio. Keep worker process lifecycle, host configuration, and IPC outside the renderer.
- Use `project()` to validate and normalize project data at the boundary. Saved `.plants.json` projects currently use schema version 1. Default optional fields so older projects still load. Plan a migration and test it before introducing an incompatible format change.
- Preserve deterministic output for the same seed and settings. Keep segment IDs and parent relationships stable so pins, bends, pruning, and animation still refer to the intended segments after regeneration.
- Keep internal geometry and OBJ/GLB/USD export Y-up in meters. `docs/engines.md` lists what each format carries and how to import it; update it when an exporter changes. Convert centimetre-scale display and authoring inputs at the boundary.
- The CLI is primarily called by AI agents. Keep `describe`, `schema`, the `--json` envelope, error codes, and exit codes backward compatible; add fields rather than renaming them, and give every validation error a `field`. When you add a command, flag, or error code, update `describe`, `docs/agents-guide.md`, and `llms.txt`.
- Make new modeling controls available in both Studio and the CLI where applicable. Use the same validators and exporters so preview, saved projects, and exports agree.
- Keep public project documentation focused on Plants 3D and its own features. Record planned work in the roadmap and use the README to explain features users can try.

## Local verification

Use Node.js 22+ at the repository root. The focused command checks the
detail pair, worker selection and documented agent examples. The full suite
also starts CLI subprocesses. The Python tests mock Ollama.

```sh
node --test tests/detail-pair.test.js tests/generation-backend.test.js tests/agent-docs.test.js
npm test
python scripts/test_ollama_draft.py
```

Keep the Ollama helper on localhost using only `GET /v1/models` and
`POST /v1/chat/completions`. Validate proposals through the same project
path as hand-authored settings. Keep model access out of the engine and
release CLI workers in a finally block.

For detail changes, test preset and saved-project inputs in fresh output
folders. Preserve one seed, age and transform across both levels. Check
triangle reduction and file hashes. Keep the pair unapproved until visual
review. Do not commit generated GLBs or manifests.

Add focused tests for new behavior and regressions, including older project data when it is affected. Keep desktop smoke tests, Blender runs, platform packages, and Android/iOS simulator cycles paused unless the owner requests them.

`npm run build` copies the shared editor and core to `dist/`. When adding a browser module, update the desktop resource allowlist in `apps/desktop/window.cjs` as needed so it loads in the sandboxed renderer.

## Git and publishing

- Before editing, check the branch, checkout path, and working-tree status. Keep unrelated changes out of the commit. Use an isolated worktree if existing work conflicts with the task.
- Create new feature branches from the latest `develop`. Use `origin/develop` if the local `develop` contains unpublished work.
- Name new task branches `<agent-name>/<task-slug>`. Use your own lowercase agent name as the prefix. For example, Codex uses `codex/add-stem-generator`, Claude uses `claude/add-stem-generator`, Grok uses `grok/add-stem-generator`, and Genesys uses `genesys/add-stem-generator`. Follow an explicit branch name from the owner when one is provided.
- Make small, scoped commits after local verification. Keep the repository's Git author configuration and use its saved Codex approvals when applicable.
- Start every commit message subject with your own lowercase agent name, a colon, and a space, followed by a short summary. For example, Claude writes `claude: add WebGPU viewport`, Codex writes `codex: add stem generator`, and Grok writes `grok: fix leaf UVs`. Humans may omit the prefix.
- Use the same prefix for everything you write on GitHub: pull request titles, reviews, review comments, and issue comments. For example, a review from Claude starts `claude: Looks right, but needs CI before merging`. Keep Markdown valid after the prefix: write `claude: **Summary**` rather than `claude: ## Summary`.
- Delete a pull request's head branch once it is merged. If you opened the pull request, delete the branch after the merge (`git push origin --delete <branch>`) unless GitHub already removed it; if your environment cannot delete branches, say so when you report the merge so the owner can. Never delete `develop`, `main`, or a branch whose pull request is still open, and leave other agents' and people's branches to them.
- Keep generated builds, downloaded dependencies, simulator output, and temporary exports out of Git. Commit README screenshots when they are requested documentation assets.
- Keep commits local during the current local-testing phase. Confirm the correct destination when publishing is requested. A push to `origin/develop` can trigger desktop builds and mobile simulator jobs.
