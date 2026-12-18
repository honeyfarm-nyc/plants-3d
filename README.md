# Plants 3D Studio

Create a plant, shape individual branches and export a Y-up OBJ, GLB or USD in metres. The same editable project
works on desktop, mobile and the command line, and one Rust engine (`engine/`) does all generation.

[Download Studio](#download) · [Run the CLI](docs/command-line.md#command-line) · [Use the JavaScript package](#javascript-package)

On Windows, [PlantFactory through PF2B](docs/pf2b.md) is an optional desktop and CLI source for single or
multi-resolution FBX exports in an isolated worker or existing bridge session.

Plants 3D Studio is entirely AI-written, with guidance and direction from project owner Michael Shamberger. It uses
third-party frameworks and tooling, including Electron and Capacitor.

## Download

Desktop builds for Windows, macOS and Linux are attached to each
[release](https://github.com/honeyfarm-nyc/plants-3d/releases/latest); no Node.js, npm or Rust needed.

- **Windows:** unzip and run `Plants 3D Studio.exe`.
- **macOS:** unzip and open `Plants 3D Studio.app`. It isn't signed yet, so right-click it and choose **Open** the first time.
- **Linux:** extract the `.tar.gz` and run `plants-3d`.

## Build from source

Install Node.js 22+. [Rust](https://rustup.rs) is optional and builds the faster native engine.

```sh
npm ci
npm run build:engine        # native Rust engine for the CLI and desktop app
npm run build:engine:wasm   # optional: rebuild the WebAssembly engine (a built copy is committed)
npm run build
npm run desktop
```

The CLI and desktop app use the native engine when built, otherwise the committed WebAssembly build
(`src/plants-engine.wasm`), so a fresh clone works with only Node.js. Browser and mobile Studio always use
WebAssembly; CI rebuilds the committed file when the engine changes.

For Android and iOS run `npm ci`, `npm run build` and `npx cap sync`, then `npx cap open android` (build in Android
Studio with the SDK in [android/variables.gradle](android/variables.gradle)) or, on macOS, `npx cap open ios` (build
in Xcode; set a signing team in the App target for a physical device).

`npm run package:desktop` builds an unsigned bundle for this OS in `release/`; `npm run verify:desktop` checks that it
starts. The [Application packages workflow](.github/workflows/packages.yml) builds Windows, Linux and macOS bundles,
an Android debug APK and an iOS Simulator app. Pushing a version tag (`git tag v0.3.0 && git push origin v0.3.0`)
publishes the desktop bundles as the release [Download](#download) links to. Signed store releases are planned.

## Draft from a brief with Ollama

With Node.js 22+, Python 3.11+ and a local Ollama model with structured output (default `gemma3:4b`, change with
`--model`), Ollama picks an installed species preset and proposes mature height, maturity and crown spread; the
project CLI writes a normal editable plant.

```sh
python scripts/ollama_draft.py --models
python scripts/ollama_draft.py "A mature silver birch 5 metres tall with a narrow crown" --output birch.plants.json
```

It calls only `GET /v1/models` and `POST /v1/chat/completions` on `127.0.0.1:11434`, never downloads a model or uses
another service, and never overwrites a file (omit `--output` for stdout). Open the result in Studio or run
`node apps/cli/main.js export --project birch.plants.json --output birch.glb`. Offline checks:
`python scripts/test_ollama_draft.py`.

## JavaScript package

`@honeyfarm-nyc/plants-3d` packages the engine, presets and exporters for Node.js and browsers (no dependencies;
runs the committed WebAssembly engine). See [docs/library.md](docs/library.md) for the API and compatibility policy.
`npm run pack:library` assembles it in `dist/library`; the [npm package workflow](.github/workflows/library.yml)
tests it everywhere and publishes after approval when a `library-v<version>` tag is pushed.

## Roadmap

| Area | Available now | Planned |
| --- | --- | --- |
| Procedural authoring | Curved, tapered wood, editable node inputs, all growth forms above, flowers, shaped leaves, fruit, roots and buttresses, and a species library | Fully merged (manifold) junctions, climbing imported meshes (climbers follow obstacle boxes today), more species |
| Viewport editing | Orbit, zoom, selection, pruning, tip, bend and spine handles, drawn branches, persistent edits, undo and redo | More detailed curve editing |
| Growth | Timeline, CLI frame sampling, GLB growth animation, shade and obstacle boxes, self-shading and neighbouring crowns with shedding, dated pruning with regrowth | Shade-avoidance stretching, root competition, forest-wide light simulation |
| Runtime assets | Three LODs, billboard and octahedral impostors, LOD hints, wind data (also in UVs), animated wind GLB, colliders, quantization, GPU instancing | A runnable three.js impostor demo, engine integration plugins |
| Materials and export | Colours, procedural and imported textures with normal maps, UVs, OBJ with MTL, OpenUSD (`.usda`), GLB validated in Blender, [engine import guides](docs/engines.md) | UV editing, richer Blender and game-engine workflows |
| Platforms and automation | Desktop packages, Android/iOS projects, CLI generation, npm package, automated tests | Signed desktop and mobile releases, device testing, GPU generation (#31 phase 2) |

## Structure and tests

- `engine/`: Rust engine (growth and meshing), native and WebAssembly (`src/plants-engine.wasm`, loaded by `src/engine.js`).
- `src/`: project validation, presets, seasons, exporters, preview renderer, agent tooling.
- `apps/cli`: headless authoring and export. `apps/studio`: shared editor; `apps/desktop`: Electron shell.
- `android`, `ios`: Capacitor projects.

`npm test` runs the Node suite; the quick export check is
`node --test tests/detail-pair.test.js tests/generation-backend.test.js tests/agent-docs.test.js`. Run
`python scripts/test_ollama_draft.py` for draft tests and `cargo test --manifest-path engine/Cargo.toml` for engine
changes. After `npm run build`, `npx electron scripts/smoke-desktop.cjs` on a desktop checks the editor
(`--screenshots=docs/images` refreshes the walkthrough images). Import static, growth and wind GLBs into Blender to
inspect mesh, materials, UVs and animation.

## More documentation

- [Using Studio](docs/using-studio.md)
- [Command line](docs/command-line.md)
