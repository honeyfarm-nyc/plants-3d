# Plants 3D contributor instructions

Plants 3D Studio is a procedural vegetation authoring app. The editor and CLI share one project format, modelling
engine and set of exporters.

[Project overview](README.md) · [Local verification](#local-verification) · [Git and publishing](#git-and-publishing)

## Code map

| Path | Responsibility |
| --- | --- |
| `engine/` | Rust engine (`grow` with roots, `colonize`, `leaf`, `flower`, `mesh` with welded junctions and trunk flare): native worker for CLI and desktop, WebAssembly for Studio and mobile |
| `src/plants-engine.wasm` | Committed WebAssembly build; CI rebuilds and commits it. Never edit by hand |
| `src/engine-wasm.js`, `src/engine.js` | Load the WebAssembly engine (Node and browsers); `engine.js` exposes synchronous `generate`, `grow`, `mesh` |
| `src/mesh-frame.js` | Decodes binary mesh frames (JSON header line, then raw positions, UVs, normals, face groups) into the same objects as the JSON protocol |
| `src/project.js` | Project defaults, validation, growth forms, materials, graph connections |
| `src/presets.js` | Species library, preset names and versions, `species` provenance. On preset changes run `npm run thumbnails`, update the README table and bump `version` |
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

## Engine and compatibility

- Plant algorithms live only in `engine/` (Rust), independent of UI APIs. The CLI and desktop use its
  newline-delimited JSON protocol; JavaScript calls it through `src/engine.js`. Add parity projects to
  `tests/rust-engine.test.js` for new features so native and WebAssembly builds are compared.
- After changing `engine/`, push and let the "WebAssembly engine" workflow commit the rebuilt
  `src/plants-engine.wasm`, or run `npm run build:engine:wasm` with the toolchain pinned in `rust-toolchain.toml`.
  Local tests use the committed file, so rebuild before relying on them. Regenerate thumbnails with
  `npm run thumbnails` when rendered presets change.
- `npm run build:engine:wasm` needs `rustup target add wasm32-unknown-unknown`. If the pinned toolchain can't
  download, set `RUSTUP_TOOLCHAIN=stable` for local native builds. Run `cargo test --manifest-path engine/Cargo.toml`
  for engine changes.
- Rendering and input stay in Studio; worker lifecycle, host configuration and IPC stay outside the renderer.
- Validate and normalize with `project()` at the boundary. `.plants.json` is schema version 1: default optional
  fields so old projects load, and plan and test a migration before any incompatible change.
- Same seed and settings give the same output. Keep segment IDs and parents stable so pins, bends, pruning and
  animation still hit the right segments.
- Geometry and OBJ/GLB/USD exports are Y-up metres; convert centimetre inputs at the boundary. Update
  `docs/engines.md` when an exporter changes.
- The CLI is mainly called by AI agents. Keep `describe`, `schema`, the `--json` envelope, error codes and exit codes
  backward compatible (add fields, don't rename) and give every validation error a `field`. When adding a command,
  flag or error code, update `describe`, `docs/agents-guide.md` and `llms.txt`.
- Offer new modelling controls in both Studio and the CLI with the same validators and exporters, so preview, saved
  projects and exports agree.
- Keep public docs about Plants 3D's own features: planned work goes in the roadmap, the README explains what users
  can try.

## Local verification

Use Node.js 22+ at the repository root. The focused command checks the detail pair, worker selection and documented
agent examples; the full suite also starts CLI subprocesses; the Python tests mock Ollama.

```sh
node --test tests/detail-pair.test.js tests/generation-backend.test.js tests/agent-docs.test.js
npm test
python scripts/test_ollama_draft.py
```

- Keep the Ollama helper on localhost with only `GET /v1/models` and `POST /v1/chat/completions`, validate proposals
  through the same project path as hand-authored settings, keep model access out of the engine, and release CLI
  workers in a `finally` block.
- For detail changes, test preset and saved-project inputs in fresh folders with one seed, age and transform across
  both levels; check triangle reduction and hashes; keep the pair unapproved until visual review; don't commit
  generated GLBs or manifests.
- Add focused tests for new behaviour and regressions, including affected older project data. Keep desktop smoke
  tests, Blender runs, platform packages and Android/iOS simulator cycles paused unless the owner asks.
- `npm run build` copies the editor and core to `dist/`. When adding a browser module, update the desktop resource
  allowlist in `apps/desktop/window.cjs` so it loads in the sandboxed renderer.
- For growth changes, check stage order and silhouette continuity against the
  [growth timeline](docs/images/growth-timeline.png).

## Git and publishing

- Before editing, check the checkout path, branch and working-tree status, and look for open issues, branches or pull
  requests that already cover the task. Keep unrelated changes out of commits; use an isolated worktree if existing
  work conflicts.
- Branch from the latest `origin/develop` as `<agent-name>/<task-slug>` using the lowercase agent name, unless the
  owner names a branch.
- Make small, scoped commits after local verification and keep the repository's configured Git author.
- Prefix commit subjects, issue and PR titles, reviews and comments with the lowercase agent name, a colon and a space,
  for example `claude: fix subtitle timing`. Humans may omit the commit prefix. Keep Markdown valid after the prefix.
- Open pull requests against `develop` as ready for review, never as drafts, and list the checks you ran.
- Merge your pull request into `develop` once its checks pass. If CI cannot run, merge after local verification and
  say why in the PR. Never target or merge into `main` from a task branch: `main` changes only through a release the
  owner requests.
- After the merge, delete only your own task branch if GitHub hasn't. Never delete `develop`, `main`, unmerged or
  other contributors' branches.
- Codex sessions may use the repository's saved Codex approvals.
- A push to `origin/develop` can trigger desktop builds and mobile simulator jobs.
- Keep generated builds, dependencies, simulator output and temporary exports out of Git. Commit README screenshots
  when they are requested documentation assets.
