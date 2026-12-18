# Plants 3D Studio

Create a plant, shape individual branches and export a Y-up OBJ, GLB or USD in metres. The same editable project
works on desktop, mobile and the command line, and one Rust engine (`engine/`) does all generation.

[Download Studio](#download) · [Run the CLI](#command-line) · [Use the JavaScript package](#javascript-package)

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

## Using Studio

Select a node in the **Plant graph** to edit it; select a branch in the viewport or **Branch inspector** to pin its
endpoint or prune it. Drag to orbit; zoom with the wheel or viewport buttons.

![Windows studio showing a mature tree, the plant graph, and the branch inspector](docs/images/studio-overview.png)

- **Pins** are relative to the segment start and survive seed and maturity changes; a wall wins over a pin.
- **Shape handles:** drag a branch's square handle to move the tip or the circle to bend it (the trunk has a bend
  handle). Descendants follow and edits stay attached to the segment ID. **Spine nodes** (Branches node) give every
  branch, twig and the trunk several control nodes with diamond handles; **Gnarl** offsets them randomly. **Clear
  shape** and **Clear pin** restore the defaults.
- **Draw branch:** set a radius and draw outward from the trunk or a branch. The stroke becomes an editable branch
  with twigs and leaves, saved in `drawnBranches` with a stable `drawn-N` ID, as one undoable action.
- **Twig levels** (up to four) let twigs grow twigs; IDs extend like `branch-3/twig-1/twig-2`.
- **Input source** rewires Branches, Twigs or Leaves: twigs from the trunk or branches, leaves on terminal shoots,
  trunk, branches or twigs, or **Disconnected** to bypass a generator.
- **Undo/Redo** (Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z or Ctrl+Y) covers every project edit; a drag or typed number is one
  edit, Escape cancels a drag, and opening a project starts a fresh history.
- **Growth:** **Play growth** previews emergence, or scrub **Maturity** (the viewport keeps scale for comparison).
  Saves and exports use the current maturity.
- **Season** (Leaves node): deciduous presets show fresh spring leaves, full summer foliage, mixed autumn colour with
  about half dropped, and bare winter branches; evergreens shift colour slightly. Structure never changes. The
  project saves `seasons` (copied from the preset) so exports reproduce; autumn colours export as GLB `COLOR_0`
  (OBJ has none). CLI `--season spring|summer|autumn|winter|none`.
- **Gravity** droops (positive) or lifts (negative) branches, deeper twigs more. **Light seeking** turns branches
  (and slightly the trunk) toward **Light azimuth** and **Light elevation**.
- **Self-shading** grows the plant in steps: shaded shoots grow shorter and deep-shade branches are shed. **Add
  neighbor** places another crown (at this maturity, with a density) that holds back growth on its side. With
  **Regrowth after pruning** above zero, a cut sprouts two shoots; pruning below full maturity records when, so
  scrubbing shows growth, cut and regrowth. CLI: `--self-shading`, `--volume neighbor:...`, `--prune ID@AGE`,
  `--regrowth`.
- **Scene volumes:** obstacle boxes clip branches and suppress overlapping leaves; shade boxes reduce growth in their
  direction. **Wall** and directional **Shade** remain.
- **Curvature** (Branches) bends centerlines; wood is tapered, intersecting sections with junction surfaces.
- **Output node:** bark and foliage colours, level of detail, and **Materials** → **Procedural textures** (furrowed
  bark, cutout leaves) shared by the viewport and GLB. Or use your own PNG/JPEG for bark, leaves and petals, each
  with an optional normal map (alpha is the cutout; **Bark repeats** and **offset** tile bark). Images are saved in
  the project and embedded in GLBs. CLI `--bark-image bark.jpg --leaf-image leaf.png` (and `--bark-normal-image`, …).
- **Export GLB** includes UVs, material slots, branch pivots and wind weights, plus optional sampled **Growth** (five
  seconds from sapling) or looping **Wind** animation. **Export OBJ** writes static geometry, UVs and normals.
- The viewport uses WebGPU, then WebGL2, then Canvas 2D (shown in the status bar); `?renderer=webgl2` or
  `?renderer=canvas` forces one.
- **Node presets** capture one or more nodes, apply built-in or saved presets, or import files; Studio remembers them
  and **Save JSON** keeps a copy. Applying changes only those nodes and can be undone.
- Start from a species with the toolbar's plant type and preset. Presets are artistic starting points; the project
  records the preset and version in `species`.

![Windows studio showing the same tree at 48 percent maturity](docs/images/growth-timeline.png)

### Smaller GLBs, instancing and colliders

`--quantize` stores 16-bit positions and 8-bit normals (`KHR_mesh_quantization`), about 20% smaller. Forest specs take
`"instancing": "gpu"` (`EXT_mesh_gpu_instancing`; 15 draw calls instead of 1,254 for a 500-tree birch and pine forest)
and `"quantize": true`. Both are required extensions, so check engine support; plain nodes are the default.

**Colliders** (`colliders`, up to 64) add capsules for the thickest wood; **Collider min thickness** (`colliderMin`)
is the thinnest branch, as a fraction of the trunk. Studio outlines them in blue. GLBs get static
`KHR_physics_rigid_bodies` capsule nodes named after their segments (listed in `plants3dColliders` extras); USD gets
`UsdPhysics` capsules. Example: `node apps/cli/main.js export --preset english-oak --colliders 24 --output oak.glb`.

### Roots

On the **Roots** node, **Trunk flare** (`rootFlare`) widens the base, **Roots** (`roots`) adds surface roots sized by
**Root thickness** and **Root length**, and **Buttress** (`buttress`) turns them into planks up the trunk (figs,
kapok). Roots are segments `root-1`, `root-2`, … that can be pruned, pinned and bent; see `english-oak` and
`moreton-bay-fig`, or `node apps/cli/main.js export --preset english-oak --roots 8 --buttress 0.4 --output oak.glb`.
`undergroundRoots` and `rootDepth` show roots below the soil in a cutaway (IDs from `root-17`; herbaceous plants get a
fibrous ball), e.g. `--underground-roots 18 --root-depth 0.16`.

### Species library

`node apps/cli/main.js presets` lists the library (`presets --category shrub --json` to filter). Regenerate previews
with `npm run thumbnails`.

| Preview | Preset | Species | Type |
| --- | --- | --- | --- |
| ![Silver birch](docs/images/presets/silver-birch.png) | `silver-birch` | Silver birch (*Betula pendula*). Slender, light crown with pale bark and small leaves. | Trees |
| ![European beech](docs/images/presets/european-beech.png) | `european-beech` | European beech (*Fagus sylvatica*). Broad, rounded crown of smooth grey limbs, grown by space colonization with welded branch junctions. | Trees |
| ![Coconut palm](docs/images/presets/coconut-palm.png) | `coconut-palm` | Coconut palm (*Cocos nucifera*). Slender, leaning trunk under a crown of arching feather fronds, with a cluster of coconuts. | Trees |
| ![Mexican fan palm](docs/images/presets/mexican-fan-palm.png) | `mexican-fan-palm` | Mexican fan palm (*Washingtonia robusta*). Tall, straight trunk topped by a compact head of round, fan-shaped leaves on long stalks. | Trees |
| ![Moreton Bay fig](docs/images/presets/moreton-bay-fig.png) | `moreton-bay-fig` | Moreton Bay fig (*Ficus macrophylla*). Massive, wide-spreading evergreen on a heavily buttressed trunk with long surface roots. | Trees |
| ![English oak](docs/images/presets/english-oak.png) | `english-oak` | English oak (*Quercus robur*). Broad, spreading crown on a stout, flared trunk with crooked limbs and surface roots. | Trees |
| ![Sugar maple](docs/images/presets/sugar-maple.png) | `sugar-maple` | Sugar maple (*Acer saccharum*). Dense, rounded crown with upswept branches and large leaves. | Trees |
| ![Weeping willow](docs/images/presets/weeping-willow.png) | `weeping-willow` | Weeping willow (*Salix babylonica*). Arching branches with long, hanging twigs and narrow leaves. | Trees |
| ![Lombardy poplar](docs/images/presets/lombardy-poplar.png) | `lombardy-poplar` | Lombardy poplar (*Populus nigra 'Italica'*). Tall, narrow column of upright branches. | Trees |
| ![Norway spruce](docs/images/presets/norway-spruce.png) | `norway-spruce` | Norway spruce (*Picea abies*). Conical conifer with drooping side branches, dense short needles, and long hanging cones. | Trees |
| ![Scots pine](docs/images/presets/scots-pine.png) | `scots-pine` | Scots pine (*Pinus sylvestris*). Tall bare trunk with an irregular, flat-topped crown of twisted limbs and small cones. | Trees |
| ![Apple tree](docs/images/presets/apple-tree.png) | `apple-tree` | Apple tree (*Malus domestica*). Small orchard tree with a low, open, spreading crown, oval leaves, and red apples. | Trees |
| ![Windswept pine](docs/images/presets/windswept-pine.png) | `windswept-pine` | Windswept pine (*Pinus thunbergii*). Coastal pine leaning toward the light with gnarled, swept limbs. | Trees |
| ![Boxwood](docs/images/presets/boxwood.png) | `boxwood` | Boxwood (*Buxus sempervirens*). Compact, dense evergreen shrub with tiny leaves. | Shrubs |
| ![Rhododendron](docs/images/presets/rhododendron.png) | `rhododendron` | Rhododendron (*Rhododendron ponticum*). Rounded flowering shrub with large, leathery leaves and rounded trusses of mauve flowers. | Shrubs |
| ![Common sunflower](docs/images/presets/common-sunflower.png) | `common-sunflower` | Common sunflower (*Helianthus annuus*). Tall single stem with broad leaves and one large, sideways-facing composite head. | Flowers |
| ![Oxeye daisy](docs/images/presets/oxeye-daisy.png) | `oxeye-daisy` | Oxeye daisy (*Leucanthemum vulgare*). Slender branching stems topped by white-rayed daisies with yellow centres. | Flowers |
| ![Common foxglove](docs/images/presets/common-foxglove.png) | `common-foxglove` | Common foxglove (*Digitalis purpurea*). Leafy rosette sending up a tall raceme of nodding purple bells. | Flowers |
| ![Giant allium](docs/images/presets/giant-allium.png) | `giant-allium` | Giant allium (*Allium giganteum*). Strap-leaved bulb with a tall bare stalk and a round umbel of small violet stars. | Flowers |
| ![English lavender](docs/images/presets/english-lavender.png) | `english-lavender` | English lavender (*Lavandula angustifolia*). Clump of upright grey-green shoots, each ending in a slim spike of purple flowers. | Flowers |
| ![Sweet basil](docs/images/presets/sweet-basil.png) | `sweet-basil` | Sweet basil (*Ocimum basilicum*). Bushy herb on a soft green stem with paired side shoots and broad, glossy leaves. | Small plants |
| ![Romaine lettuce](docs/images/presets/romaine-lettuce.png) | `romaine-lettuce` | Romaine lettuce (*Lactuca sativa var. longifolia*). Upright head of long, crisp leaves rising from a short crown. | Small plants |
| ![Hosta](docs/images/presets/hosta.png) | `hosta` | Hosta (*Hosta sieboldiana*). Low, spreading clump of large, broad, blue-green leaves. | Small plants |
| ![Common dandelion](docs/images/presets/common-dandelion.png) | `common-dandelion` | Common dandelion (*Taraxacum officinale*). Flat basal rosette of narrow leaves pressed close to the ground. | Small plants |
| ![Golden bamboo](docs/images/presets/golden-bamboo.png) | `golden-bamboo` | Golden bamboo (*Phyllostachys aurea*). Running grove of straight, yellow-green canes with ringed nodes and airy sprays of narrow leaves. | Grasses |
| ![Umbrella bamboo](docs/images/presets/umbrella-bamboo.png) | `umbrella-bamboo` | Umbrella bamboo (*Fargesia murielae*). Dense clump of slender canes arching out at the top under masses of small leaves. | Grasses |
| ![Feather reed grass](docs/images/presets/feather-reed-grass.png) | `feather-reed-grass` | Feather reed grass (*Calamagrostis × acutiflora*). Upright clump of narrow, arching blades with tall, wheat-coloured seed spikes. | Grasses |
| ![Lady fern](docs/images/presets/lady-fern.png) | `lady-fern` | Lady fern (*Athyrium filix-femina*). Shuttlecock of arching, finely divided fronds with toothed leaflets. | Small plants |
| ![Echeveria](docs/images/presets/echeveria.png) | `echeveria` | Echeveria (*Echeveria elegans*). Tight rosette of thick, blue-grey, spoon-shaped leaves. | Small plants |
| ![Garden tulip](docs/images/presets/garden-tulip.png) | `garden-tulip` | Garden tulip (*Tulipa gesneriana*). Bulb with a few broad, upright leaves and one red flower on a bare stalk. | Flowers |
| ![Regal lily](docs/images/presets/regal-lily.png) | `regal-lily` | Regal lily (*Lilium regale*). Tall leafy stem crowned by a cluster of large white trumpets. | Flowers |
| ![Wild daffodil](docs/images/presets/wild-daffodil.png) | `wild-daffodil` | Wild daffodil (*Narcissus pseudonarcissus*). Bulb with strap leaves and one nodding yellow flower: pale petals around a deep trumpet. | Flowers |
| ![Scarlet runner bean](docs/images/presets/scarlet-runner-bean.png) | `scarlet-runner-bean` | Scarlet runner bean (*Phaseolus coccineus*). Twining vine on a pole with broad leaves, red flower sprays, and hanging pods. | Climbers |
| ![Common ivy](docs/images/presets/common-ivy.png) | `common-ivy` | Common ivy (*Hedera helix*). Evergreen climber spreading up a wall with flat, lobed leaves. | Climbers |
| ![Saguaro](docs/images/presets/saguaro.png) | `saguaro` | Saguaro (*Carnegiea gigantea*). Tall, ribbed column with upturned arms and white flowers at the tips. | Cacti |
| ![Golden barrel cactus](docs/images/presets/golden-barrel-cactus.png) | `golden-barrel-cactus` | Golden barrel cactus (*Echinocactus grusonii*). Round, deeply ribbed barrel covered in long golden spines, with a pup at its base. | Cacti |
| ![Prickly pear](docs/images/presets/prickly-pear.png) | `prickly-pear` | Prickly pear (*Opuntia ficus-indica*). Branching chains of flat oval pads with small spines, yellow flowers and red fruit on the pad edges. | Cacti |

### Bark close-ups

Bark styles **furrowed** (oak), **plated** (pine) and **smooth** (birch, with lenticels) drive both texture and
geometry. At LOD 0, **Bark relief** carves ridges and plates, **Knots and collars** adds branch collars and pruned
knots, and **Moss** grows on low, north-facing (−Z) and upward bark as a separate Moss material (**Moss color**). LOD 1
and 2 keep plain tubes (moss still shows). CLI: `--bark-style plated --bark-relief 0.2 --knots 0.4 --moss 0.3`.

### Node presets

A node preset reuses the settings of one or more nodes on any plant, leaving the rest unchanged. Built-ins:

| ID | Nodes | What it sets |
| --- | --- | --- |
| `broadleaf-twigs` | twigs, leaves | Two levels of twigs with alternate, ovate, slightly drooping leaves (oak, beech, maple). |
| `needle-twigs` | twigs, leaves | Dense twigs with short spiral needles (pine, spruce, fir). |
| `palm-fronds` | trunk, leaves | Feather palm: unbranched trunk crowned by long pinnate fronds. |
| `daisy-heads` | flowers | White rays around a yellow disc, one per shoot tip. |
| `bell-racemes` | flowers | Spikes of drooping bells (foxglove, bluebell). |
| `red-apples` | flowers | Pink-white spring blossom and round red autumn fruit. |

Each node has a **Node preset** row (**Apply**, or name it and **Save node**); the **Node presets** panel captures
several nodes and saves or imports `.plants-nodes.json` files. CLI: `--node-preset needle-twigs` (repeatable, or a
`.json` file) after `--preset`; specs and forest species take `"nodePresets": ["daisy-heads", "my-twigs.json"]`. File
format: `{"format": "plants-3d-node-preset", "version": 1, "name": "my-twigs", "nodes": ["twigs"], "settings": {"twigs": 3}}`.

### Growth forms

<details>
<summary>Growth settings by plant type</summary>

**Growth form** on the Trunk node (`--form`, `"form"`):

- `woody` (default): trunk, branches and twigs. The **crown** generator is `procedural` or `colonization`, which
  grows toward `attractors` in a `crownShape` (`ellipsoid`, `cone`, `dome`, `column`, `vase`) above `crownBase`, with
  pipe-model thickness, avoiding walls and obstacles and thinning under shade (see `european-beech`). **Junction
  weld** (`weld`, 0–1) starts each child on its parent's surface with a collar, blended normals and continuous bark UVs.

  `branchLevels` gives each level of a procedural crown its own rules (up to four; first is branches on the trunk).
  Load the JSON in Studio or with `--project`:

  ```json
  {
    "form": "woody",
    "seed": 7,
    "height": 12,
    "branchLevels": [
      { "count": 12, "length": 0.42, "angle": 85, "rotation": 137.5, "curvature": 42, "taper": 0.92 },
      { "count": 4, "length": 0.55, "angle": 55, "rotation": 155, "curvature": 15, "taper": 0.95 }
    ]
  }
  ```

  `count` is per parent (here up to 12 primary and 48 side branches). `length` is the maximum relative to the parent
  (shorter near its tip). `angle` (from the parent tangent), `rotation` (between siblings) and `curvature` (total
  turn, positive toward the parent tangent) are degrees. `taper` is 0 (constant) to 1 (nearly pointed). Levels
  replace the flat branch count, spread and twig settings; flat curvature still bends the trunk.
  `"branchProfile"`: `cone` (long lower limbs), `ellipsoid` (wide middle), `dome`, `column`, `vase`, or the default
  `classic` (**Crown profile** in Studio, `--branch-profile`). `"trunkFork": { "height": 0.3, "angle": 46 }` splits
  the trunk 30% up into two leaders 46° apart, each with its own levels.
- `stem`: soft herbaceous stem of constant `stemDiameter` with leaves at nodes; branches become side shoots.
- `rosette`: leaves from a short basal crown (`height` is the crown height); outer leaves longest and flattest.
- `grass`: clump of arching blades (`leaves` of `leafSize` in a `clump` wide tuft), optional seed `stalks`.
- `fern`: `branches` fronds of `height` metres with `leaves` leaflet pairs tapering to the tip. Ferns never flower.
- `succulent`: rosette of thick leaves (`leafThickness`); a tall crown makes a column.
- `bulb`: bulb just below ground (`stemDiameter` is its diameter) with strap leaves and flower `stalks`.
- `climber`: `branches` runners twining up a pole of `supportDiameter` to `height`, or flat across `wall` (like ivy).
  With obstacle boxes and no `wall`, runners crawl to the nearest box and climb its faces (fanned by `spread`),
  follow its top (a beam or rail) and trail off edges, leaves flat on the faces; boxes make walls or pergolas (see
  `examples/specs/ivy-building.json` and `ivy-pergola.json`). The support isn't generated.
- `palm`: unbranched trunk (`stemDiameter`, up to 1 m) with `branches` fronds of `frondLength`. `frondType`
  `pinnate` (`leaves` leaflet pairs, coconut, date) or `fan` (`leaves` segments on a bare stalk, Washingtonia). Fruit
  hangs at the crown.
- `cactus`: `cactusShape` `columnar` (`height` stem with upturned `branches` arms, saguaro), `globular` (barrel with
  `branches` offsets) or `pads` (`branches` flat pads, prickly pear). `stemDiameter`, `ribs`, `ribDepth`; areoles carry
  three spines of `spineLength` in `spineColor` (**Spines** material). No leaves; flowers and fruit top every stem.
- `bamboo`: `branches` culms up to `height`, `stemDiameter` thick, in a `clump` (`bambooHabit` `clumping`) or about
  four times wider (`running`), with `internodes` node rings and upper side branches carrying `leaves` per spray.
  `curvature` nods the tops.

`leafWidth` (all forms) and `leafAngle` (non-woody) shape leaves. Studio shows small plants' height, stem diameter
and leaf length in centimetres; projects, CLI and exports stay in metres. Form presets: `feather-reed-grass`,
`lady-fern`, `echeveria`, `garden-tulip`, `scarlet-runner-bean`, `common-ivy`. Example:
`node apps/cli/main.js export --form rosette --height 0.02 --leaves 24 --leaf-size 0.15 --output rosette.glb`.

</details>

### Flowers

<details>
<summary>Flower shapes and controls</summary>

The **Flowers** node (`--inflorescence`, `"inflorescence"`) adds flowers at shoot tips, or on a `stalkLength` stalk
from a rosette.

| Arrangement | What it makes | Example presets |
| --- | --- | --- |
| `single` | One flower per tip | `garden-tulip`, `wild-daffodil` |
| `spike` | Flowers seated along an axis | `english-lavender` |
| `raceme` | Flowers on short stalks along an axis | `common-foxglove` |
| `umbel` | Rays from one point, each ending in a flower | `giant-allium`, `rhododendron`, `regal-lily` |
| `head` | Composite head: ray petals around a spiral disc of florets | `common-sunflower`, `oxeye-daisy` |

`petals`, `florets` (per spike, raceme or umbel; disc florets in a head), `floretSpacing`, `flowerSize`, `flowerAngle`
(90 up, 0 outward, negative nods), `flowerColor` and `centerColor`. Flowers open from maturity 0.5, rest in autumn
and winter, and export as **Petals** and **Flower centres** materials (OBJ groups `Petals`, `Florets`); each is its
own part for animation and pruning.

`flowerShape` (`--flower-shape`) gives non-head flowers a 3D corolla:

| Shape | What it makes | Example presets |
| --- | --- | --- |
| `flat` | Open petals around a centre (default) | `rhododendron` |
| `cup` | Tulip cup | `garden-tulip` |
| `bell` | Bell that flares at the rim | `common-foxglove` |
| `trumpet` | Slender tube opening wide | `regal-lily` |
| `tube` | Long narrow tube | — |
| `corona` | Flat petals around a short trumpet | `wild-daffodil` |

`petals` sets mouth lobes, `flowerDepth` stretches the corolla (1 is usual) and `flowerFlare` (0–1) turns the rim out.
Shaped flowers get stamens and a pistil in `centerColor` and an opaque, double-sided **Corollas** material (OBJ group
`Corolla`).

</details>

### Leaves and fruit

<details>
<summary>Leaf and fruit controls</summary>

**Leaf shape** (`leafShape`): `elliptic`, `ovate`, `obovate`, `lanceolate`, `linear`, `needle`, `round`, `cordate`
or `lobed`, or a custom `leafProfile` of 2–16 half-widths base to tip (`--leaf-profile 0.2,0.9,1,0.6,0`, or Custom
outline in Studio). `leafFacing` (0–1) turns woody leaves outward and skyward. Shaped blades take `petiole`,
`leafDroop`, `leafFold` and `serration`; `phyllotaxis` is `spiral`, `alternate`, `opposite` or `whorled`. They cost
more triangles, so large trees may need fewer `leaves` or a budget.

**Fruit** (`fruit`: `round`, `pod`, `cone`) hangs where flowers grow, `fruitCount` per cluster, `fruitSize`,
`fruitColor`. `clusters` spreads flowers and fruit along shoots. Fruit ripens from maturity 0.6 and shows in summer,
autumn or with no season.

GLB writes one primitive per used material: **Bark**, **Foliage**, then **Petals**, **Flower centres**, **Fruit**. An
OBJ file gets a matching `.mtl`, and each group selects it with `usemtl`.

</details>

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

## Command line

<details>
<summary>Project, export and generation commands</summary>

The CLI is built for AI agents as well as people; agents should start with [llms.txt](llms.txt), the
[agent guide](docs/agents-guide.md) and the [example specs](examples/specs). Every modelling parameter, preset,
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
  normal and depth atlases). Every plant GLB carries LOD hints ([docs/engines.md](docs/engines.md#distant-plants-lod-switching-and-octahedral-impostors))
  and wind data (pivots, weights, levels, phases; `--wind-data uv` packs them into UVs; [docs/wind.md](docs/wind.md)).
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

### Export a matched pair for a distant plant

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
