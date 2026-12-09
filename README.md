# Plants 3D Studio

Plants 3D Studio is an independent procedural vegetation authoring tool inspired
by Bentley PlantFactory. It is intended for artists and technical users who
need editable plants for environments, games, animation, or architectural
visualization. Generate a tree, adjust its trunk, branches, twigs, and leaves,
then save the editable project or export a Y-up Wavefront OBJ in meters.
Generators, scene inputs, and individual branch edits share one project format
across desktop, mobile, and automated production workflows.

## Authorship

Plants 3D Studio is entirely AI-written, with guidance and direction from project owner Michael Shamberger. The project uses third-party frameworks and tooling, including Electron and Capacitor.

## Windows, Linux, and macOS

Install Node.js 22 or later. From the repository root:

```sh
npm ci
npm run build
npm run desktop
```

Drag in the viewport to orbit. Use the wheel or the viewport buttons to zoom.
Select a node to edit its parameters. Click a branch or choose it in the branch
inspector to prune it or pin its endpoint offset. Pins are relative to the start
of the segment and survive changes to the seed and maturity. A wall takes
precedence over a pin when it limits the branch.

Choose **Input source** on the Branches, Twigs, or Leaves node to rewire it.
Twigs can grow directly from the trunk or from branches. Leaves can attach to
terminal shoots, the trunk, branches, or twigs. To bypass a generator, set its
input to **Disconnected**. Existing projects default to branches from the trunk,
twigs from branches, and leaves on terminal shoots.

Use **Play growth** to preview branch emergence and scale, or scrub the maturity
slider to set the plant age precisely. Saving the project or exporting geometry
uses the current maturity. The wall is a vertical
plane on the positive X side of the trunk. Shade is a directional growth
parameter. This release uses straight, intersecting wood sections and leaf cards.

### Studio walkthrough

Select a node in the **Plant graph** to edit its inputs. Select a branch in the
viewport or in the **Branch inspector** to pin its endpoint or prune it.

![Windows studio showing a mature tree, the plant graph, and the branch inspector](docs/images/studio-overview.png)

Drag the **Maturity** slider to inspect a growth stage. The viewport keeps the
same scale so you can compare the sapling and the mature tree directly.

![Windows studio showing the same tree at 48 percent maturity](docs/images/growth-timeline.png)

## Android and iOS

```sh
npm ci
npm run build
npx cap sync
```

- **Android:** Run `npx cap open android` and build in Android Studio with the
  SDK specified in [android/variables.gradle](android/variables.gradle).
- **iOS:** On macOS, run `npx cap open ios` and build with Xcode. Set a signing
  team in the App target to install it on a physical device.

## Command line

All modeling parameters, branch edits, project files, and OBJ exports are
available through the CLI. It requires Node.js and uses no installed packages.

```sh
node apps/cli/main.js --help
node apps/cli/main.js project --height 9 --age 0.8 --wall 1.4 --shade 0.5 --pin branch-1=1,1,0 --prune branch-3 --output tree.plants.json
node apps/cli/main.js inspect --project tree.plants.json --twigs-from trunk --leaves-from twigs
node apps/cli/main.js timeline --project tree.plants.json --frames 12 --from 0 --to 1
node apps/cli/main.js export --project tree.plants.json --lod 2 --output tree.obj
```

The original dependency-free Python prototype is still available as
`python generate_tree.py tree.obj`.

## Roadmap

| Area | Available now | Planned |
| --- | --- | --- |
| Procedural authoring | Parameterized trunk, branches, twigs, and leaf cards with editable input connections | Reusable node groups, curved and merged branch junctions, roots, flowers, fruit, and species presets |
| Viewport editing | Orbit, zoom, branch selection, pruning, and persistent endpoint pins | Transform handles, freehand branch placement and shaping, undo and redo, and reusable presets |
| Growth | Maturity timeline with playback, CLI frame sampling, directional shade, and one planar obstacle | Exportable growth animation, multiple scene obstacles, spatial light and shade, and competition with neighboring plants |
| Runtime assets | Three mesh detail levels with geometry and foliage reduction | Impostors, transition controls, branch pivots and wind weights, animated foliage, and engine-ready asset export |
| Materials and export | OBJ geometry split into wood and foliage groups | Bark and leaf materials, UV editing, GLB/glTF, and richer Blender and game-engine workflows |
| Platforms and automation | Windows/Linux/macOS desktop source, Android/iOS native projects, and CLI generation tests | Packaged desktop and mobile releases, platform and device testing, and batch preset generation |

The same project format and engine will remain the basis for both interactive
editing and reproducible command-line generation.

## Structure and tests

- `packages/core` contains project validation, growth, plant hierarchy, and mesh export.
- `apps/cli` contains the headless authoring and export commands.
- `apps/studio` contains the shared editor, with an Electron shell in `apps/desktop`.
- `android` and `ios` contain the Capacitor native projects.

Run `npm test` for the engine and CLI tests. After `npm run build`, run
`npx electron scripts/smoke-desktop.cjs` on a desktop session to test that the
editor opens and responds to graph and branch edits.
