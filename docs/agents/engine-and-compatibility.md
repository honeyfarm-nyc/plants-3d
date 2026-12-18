# Engine and compatibility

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
