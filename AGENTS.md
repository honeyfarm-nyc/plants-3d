# Plants 3D contributor instructions

Plants 3D Studio is a procedural vegetation authoring app. The editor and CLI share the same project format, modeling engine, and exporters.

## Code map

| Path | Responsibility |
| --- | --- |
| `packages/core/project.js` | Project defaults, validation, presets, material settings, and graph connections |
| `packages/core/tree.js` | Seeded growth, segment hierarchy, foliage, mesh generation, and OBJ export |
| `packages/core/environment.js` | Obstacle and shade volume validation and intersection tests |
| `packages/core/glb.js` | GLB geometry, materials, wind attributes, and animation |
| `packages/core/authoring.js` | Shape edits, viewport drag math, and undo/redo history |
| `apps/studio/` | Shared editor, viewport, node controls, and project import/export |
| `apps/cli/main.js` | Headless project editing, inspection, growth sampling, and export |
| `apps/desktop/` | Electron shell and packaged desktop startup |
| `android/`, `ios/` | Capacitor app wrappers for the same Studio build |
| `scripts/`, `tests/` | Build tools, optional platform checks, and local tests |

## Engine and compatibility

- Put modeling logic in `packages/core/`. Keep the core independent of the DOM, Electron, Capacitor, and Node-only APIs so it can run in both Studio and the CLI.
- Use `project()` to validate and normalize project data at the boundary. Saved `.plants.json` projects currently use schema version 1. Default optional fields so older projects still load. Plan a migration and test it before introducing an incompatible format change.
- Preserve deterministic output for the same seed and settings. Keep segment IDs and parent relationships stable so pins, bends, pruning, and animation still refer to the intended segments after regeneration.
- Keep internal geometry and OBJ/GLB export Y-up in meters. Convert centimetre-scale display and authoring inputs at the boundary.
- Make new modeling controls available in both Studio and the CLI where applicable. Use the same validators and exporters so preview, saved projects, and exports agree.
- Keep public project documentation focused on Plants 3D and its own features. Record planned work in the roadmap and use the README to explain features users can try.

## Local verification

From the repository root, run the local unit tests with Node.js.

```sh
node --test tests/core.test.js tests/authoring.test.js tests/export.test.js
```

`npm test` also includes local CLI subprocess tests. Add focused tests for new behavior and regressions, including older project data when it is affected. Keep desktop smoke tests, Blender runs, platform packages, and Android/iOS simulator cycles paused unless the owner requests them.

`npm run build` copies the shared editor and core to `dist/`. When adding a browser module, update the desktop resource allowlist in `apps/desktop/window.cjs` as needed so it loads in the sandboxed renderer.

## Git and publishing

- Before editing, check the branch, checkout path, and working-tree status. Keep unrelated changes out of the commit. Use an isolated worktree if existing work conflicts with the task.
- Name new task branches `<agent-name>/<task-slug>`. Use your own lowercase agent name as the prefix. For example, Codex uses `codex/add-stem-generator`, Claude uses `claude/add-stem-generator`, Grok uses `grok/add-stem-generator`, and Genesys uses `genesys/add-stem-generator`. Follow an explicit branch name from the owner when one is provided.
- Make small, scoped commits after local verification. Keep the repository's Git author configuration and use its saved Codex approvals when applicable.
- Keep generated builds, downloaded dependencies, simulator output, and temporary exports out of Git. Commit README screenshots when they are requested documentation assets.
- Keep commits local during the current local-testing phase. Confirm the correct destination when publishing is requested. A push to `origin/develop` can trigger desktop builds and mobile simulator jobs.
