# Plants 3D contributor instructions

Plants 3D Studio is a procedural vegetation authoring app. The editor and CLI share one project format, modelling
engine and set of exporters.

[Project overview](README.md) · [Local verification](#local-verification) · [Git and publishing](#git-and-publishing)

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

Follow the [shared agent rules](https://github.com/honeyfarm-nyc/expo-manager/blob/develop/docs/agent-rules.md). In
short: branch `<agent>/<task-slug>` from `origin/develop`; prefix commits, PRs, issues and comments with `<agent>: `;
open ready PRs (never drafts) to `develop` and merge once checks pass, or after local checks when CI can't run, saying
why; never merge to `main`; delete only your own branch. Search skips generated files listed in `.ignore` (`rg -uu`
includes them). Keep README.md under 8 KB and this file under 3 KB; put detail in `docs/`.

- Codex sessions may use the repository's saved Codex approvals.
- A push to `origin/develop` can trigger desktop builds and mobile simulator jobs.
- Keep generated builds, dependencies, simulator output and temporary exports out of Git. Commit README screenshots
  when they are requested documentation assets.

## Task guides

Read only the guide your task needs.

- [Code map](docs/agents/code-map.md)
- [Engine and compatibility](docs/agents/engine-and-compatibility.md)
