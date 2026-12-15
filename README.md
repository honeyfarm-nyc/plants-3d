# Plants 3D Studio

Create a plant, shape individual branches and export a Y-up OBJ, GLB or USD in meters.
Use the same editable project on desktop, mobile and the command line.

[Download Studio](#download) · [Run the CLI](#command-line) · [Use the JavaScript package](#javascript-package)

On Windows, [PlantFactory through PF2B](docs/pf2b.md) is an optional desktop
and CLI source for single or multi-resolution FBX exports in an isolated worker or existing bridge session.

## Authorship

Plants 3D Studio is entirely AI-written, with guidance and direction from project owner Michael Shamberger. The project uses third-party frameworks and tooling, including Electron and Capacitor.

## Download

Ready-to-run desktop builds for Windows, macOS, and Linux are attached to each
[release](https://github.com/honeyfarm-nyc/plants-3d/releases/latest). No Node.js, npm, or Rust is needed:

- **Windows:** unzip and run `Plants 3D Studio.exe`.
- **macOS:** unzip and open `Plants 3D Studio.app`. The build is not signed yet, so the first time right-click it and
  choose **Open**.
- **Linux:** extract the `.tar.gz` and run `plants-3d`.

The plant engine is Rust and ships inside the app. The editor, desktop shell (Electron), mobile apps (Capacitor),
CLI, and MCP server are JavaScript, so building from source or running the CLI needs Node.js and npm.

## Build from source (Windows, Linux, and macOS)

Install Node.js 22 or later. [Rust](https://rustup.rs) is optional (it builds the faster native engine). From the repository root:

```sh
npm ci
npm run build:engine        # native Rust engine for the CLI and desktop app
npm run build:engine:wasm   # optional: rebuild the WebAssembly engine (a built copy is committed)
npm run build
npm run desktop
```

All plant generation runs one Rust engine (`engine/`). The CLI and desktop app use
the native build when it exists. Otherwise they use the WebAssembly build committed
as `src/plants-engine.wasm`, so a fresh clone works with only Node.js. The browser
and mobile Studio always use WebAssembly. CI rebuilds the committed file whenever
the engine changes.

Drag in the viewport to orbit. Use the wheel or the viewport buttons to zoom.
Select a node to edit its parameters. Click a branch or choose it in the branch
inspector to prune it or pin its endpoint offset. Pins are relative to the start
of the segment and survive changes to the seed and maturity. A wall takes
precedence over a pin when it limits the branch.

Turn on **Shape handles** in the viewport. Select a branch and drag its square
handle to move the tip or its circular handle to bend the centerline. The trunk
has a bend handle. Descendants follow the edited curve and the edit remains
attached to the same segment ID when the plant regenerates. Use **Clear shape**
(bend and spine nodes) or **Clear pin** to restore the corresponding procedural default.

Choose **Draw branch**, set a radius, and draw outward from a trunk or branch in the viewport.
The stroke becomes an editable branch with its own twigs and leaves. Studio saves it in `drawnBranches`,
with a stable `drawn-N` ID and an attachment along its parent. Drawing is one undoable action.

Set **Spine nodes** on the Branches node to give every branch, twig, and the trunk
several control nodes instead of one curve. **Gnarl** offsets those nodes
randomly, and in **Shape handles** mode each node has a diamond handle you can
drag. Choose a **Season** on the Leaves node. Deciduous presets show small, fresh
leaves in spring, full foliage in summer, a mixed autumn palette with about half
the leaves dropped, and bare branches in winter. Evergreen presets keep their
foliage and shift colour slightly. Structure, seed, and branch edits never change.
The project saves the season and its seasonal table (`seasons`, copied from the
preset), so previews and exports reproduce exactly. Choose **None** to return to the
plain leaf colour. Autumn palettes export as GLB vertex colours (`COLOR_0`). OBJ
exports carry no colours. On the CLI, use `--season spring|summer|autumn|winter|none`.

Set **Gravity** on the Branches node to droop branches and twigs (positive,
weeping) or lift them (negative, upright); deeper twigs respond more. **Light
seeking** turns branches, and slightly the trunk, toward the light set by **Light
azimuth** and **Light elevation**. Pins still fix a segment's tip exactly.

**Self-shading** makes the plant compete for that light: it grows in steps, shoots
in the shade of the crown grow shorter, and branches left in deep shade are shed,
as on a real tree. **Add neighbor** in the scene panel places another plant's crown
(at this plant's maturity, with a crown density); it grows alongside and holds back
growth on its side. With **Regrowth after pruning** above zero, each pruned branch
sprouts two replacement shoots from the cut. Pruning below full maturity records
when the cut was made, so scrubbing **Maturity** shows the branch growing, being cut,
and regrowing. From the CLI use `--self-shading`, `--volume neighbor:...`,
`--prune ID@AGE`, and `--regrowth`.

Set **Twig levels** on the Twigs node to let twigs grow their own twigs (up
to four levels). Segment IDs extend with each level, for example
`branch-3/twig-1/twig-2`, so pins, pruning, and spine edits stay attached. **Undo** and
**Redo** (Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z or Ctrl+Y) cover every project edit: node settings, materials and
colours, presets, graph wiring, pruning and restoring, handle drags, and scene volumes. A viewport drag, a slider drag,
or typing a number counts as one edit; Escape or a lost pointer cancels a drag without recording it. Opening a
project starts a fresh history.

Choose **Input source** on the Branches, Twigs, or Leaves node to rewire it.
Twigs can grow directly from the trunk or from branches. Leaves can attach to
terminal shoots, the trunk, branches, or twigs. To bypass a generator, set its
input to **Disconnected**. Existing projects default to branches from the trunk,
twigs from branches, and leaves on terminal shoots.

Use **Play growth** to preview branch emergence and scale, or scrub the maturity
slider to set the plant age precisely. Saving the project or exporting geometry
uses the current maturity. For GLB growth animation, the exporter samples the
plant from sapling to maturity and interpolates those samples over five seconds.

- Open **Node presets** to capture one or more nodes, apply a built-in or saved
  preset, or import a preset file. Studio remembers captured and imported presets
  between sessions. Use **Save JSON** to keep a portable copy beside a project.
  Applying a preset changes only its nodes' settings and can be undone.
- Choose a plant type and a preset from the toolbar to start from a species in
  the library (below). Presets are artistic starting points. The project records
  which preset and version it came from in `species`, and keeps it when you edit.
- Use **Curvature** on the **Branches** node to adjust the centerline bend.
  Twigs and foliage follow their parent curves. The wood is built from tapered,
  intersecting sections with separate junction surfaces.
- In **Scene volumes**, add obstacle or shade boxes and edit their bounds in
  meters. Obstacles clip branches and twigs and suppress overlapping leaf cards.
  Shade boxes reduce growth along affected directions. The existing **Wall** and
  directional **Shade** controls remain available.
- In the **Output** node, set bark and foliage colors and choose a level of detail.
  Set **Materials** to **Procedural textures** for furrowed bark and leaf-shaped
  cutout foliage. The viewport and GLB export use the same textures.
  Below it, choose your own PNG or JPEG images for bark, leaves, and petals, each
  with an optional normal map; leaf and petal images use their alpha channel as the
  cut-out. **Bark repeats** and **offset** tile the bark texture. Images are saved
  inside the project and embedded in GLB exports. From the CLI, pass
  `--bark-image bark.jpg --leaf-image leaf.png` (and `--bark-normal-image`, …).
  **Export GLB** includes UVs, material slots, branch pivots, and wind weights.
  The export menu adds sampled **Growth** or looping **Wind** animation.
  **Export OBJ** writes static geometry, UVs, and normals.
- The viewport renders on the GPU with WebGPU, falls back to WebGL2, and uses a
  Canvas 2D painter when neither is available. The status bar names the renderer.
  Add `?renderer=webgl2` or `?renderer=canvas` to the Studio URL to force a path.

### Smaller GLBs and GPU instancing

`--quantize` stores a GLB with 16-bit positions and 8-bit normals (`KHR_mesh_quantization`), about 20% smaller for a
typical tree. Forest specs take `"instancing": "gpu"`, which draws every tree of an asset in one call
(`EXT_mesh_gpu_instancing`; 15 draw calls instead of 1,254 for a 500-tree birch and pine forest), and `"quantize": true`.
Both are required extensions, so check that your engine supports them; plain nodes remain the default.

### Colliders for game engines

Set **Colliders** on the Output node (`colliders`, up to 64) to add collision capsules for the thickest wood; **Collider
min thickness** (`colliderMin`) sets the thinnest branch that gets one, as a fraction of the trunk. Studio outlines
them in blue. GLB exports add them as static `KHR_physics_rigid_bodies` capsule nodes named after their segments (and
list them in the plant node's `plants3dColliders` extras); USD exports add `UsdPhysics` capsules. For example,
`node apps/cli/main.js export --preset english-oak --colliders 24 --output oak.glb`.

### Roots

Trees no longer stop abruptly at the ground. On the **Roots** node (woody plants), **Trunk flare** (`rootFlare`)
widens the trunk where it meets the ground, **Roots** (`roots`) runs surface roots out from the base, **Root
thickness** and **Root length** size them, and **Buttress** (`buttress`) turns them into tall planks that climb the
trunk, as on figs and kapok trees. Roots are segments named `root-1`, `root-2`, …, so they can be selected, pruned,
pinned, and bent like branches. See the `english-oak` and `moreton-bay-fig` presets, or
`node apps/cli/main.js export --preset english-oak --roots 8 --buttress 0.4 --output oak.glb`.

Set `undergroundRoots` and `rootDepth` to show roots below the soil line in a cutaway.
Herbaceous plants use thinner roots for a fibrous root ball. Below-ground roots have stable IDs starting at
`root-17` and support pruning and shape edits. In the CLI, use `--underground-roots 18 --root-depth 0.16` for a small nursery plant.

### Species library

Run `node apps/cli/main.js presets` to list the library, or `presets --category shrub --json`.
Small plants and flowers use the herbaceous growth forms and flowers described below.
Regenerate these previews with `npm run thumbnails`.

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

Bark has three styles, shared by the procedural texture and the geometry: **furrowed** (oak), **plated** (pine), and
**smooth** (birch, with lenticel dashes). At LOD 0 three Trunk controls add close-up detail: **Bark relief** carves the
style's ridges and plates into the trunk and limbs, **Knots and collars** raises collars where branches leave and a few
pruned knots, and **Moss** grows moss and lichen on low, north-facing (−Z) and upward-facing bark as a separate Moss
material tinted by **Moss color**. LOD 1 and 2 keep their plain tubes (moss still shows). The oak, pine, and birch presets
use them; from the command line: `--bark-style plated --bark-relief 0.2 --knots 0.4 --moss 0.3`.

### Node presets

A node preset saves the settings of one or more nodes, such as a twig setup or a flower head, so you can reuse it on any
plant. Applying one changes only those nodes' settings; the rest of the plant stays as it is. Built-ins:

| ID | Nodes | What it sets |
| --- | --- | --- |
| `broadleaf-twigs` | twigs, leaves | Two levels of twigs carrying alternate, ovate, slightly drooping leaves (oak, beech, maple). |
| `needle-twigs` | twigs, leaves | Dense twigs covered in short needles in a spiral (pine, spruce, fir). |
| `palm-fronds` | trunk, leaves | Turns the plant into a feather palm: an unbranched trunk crowned by long pinnate fronds. |
| `daisy-heads` | flowers | Composite flower heads with white rays around a yellow disc, one per shoot tip. |
| `bell-racemes` | flowers | Spikes of drooping bell-shaped flowers (foxglove, bluebell). |
| `red-apples` | flowers | Pink-white blossom in spring and clusters of round red fruit in autumn. |

In Studio each node has a **Node preset** row: pick one and press **Apply**, or type a name and press **Save node** to
keep the current node's settings for later (saved presets stay in the app); the **Node presets** panel captures several
nodes at once and saves or imports `.plants-nodes.json` files. From the command line use
`--node-preset needle-twigs` (repeatable, or a saved `.json` file) after `--preset`, and in specs and forest species
entries `"nodePresets": ["daisy-heads", "my-twigs.json"]`. A preset file looks like
`{"format": "plants-3d-node-preset", "version": 1, "name": "my-twigs", "nodes": ["twigs"], "settings": {"twigs": 3}}`.

### Growth forms

<details>
<summary>Growth settings by plant type</summary>

The **Growth form** control on the Trunk node (`--form`, `"form"` in a project) picks the plant's structure:

- `woody` (default): trunk, branches, and twigs for trees and shrubs.
- `stem`: a soft herbaceous stem of constant thickness (`stemDiameter`) with leaves at nodes along the stem and
  its side shoots. Branches become side shoots.
- Woody plants choose a **crown** generator: `procedural` (branches and twigs) or `colonization`, which grows
  branches toward `attractors` scattered in a `crownShape` envelope (`ellipsoid`, `cone`, `dome`, `column`, `vase`)
  above `crownBase`, with pipe-model branch thickness. It avoids walls and obstacles and thins under shade. See the
  `european-beech` preset. **Junction weld** (`weld`, 0–1) starts every child branch on its parent's surface with a
  collar, blended normals, and continuous bark UVs instead of overlapping tubes.

  Set `branchLevels` in a woody project JSON to give each level of a procedural crown its own branching rules.
  The first entry describes branches on the trunk, the second describes branches on those branches, and so on
  for up to four levels. Open the project JSON in Studio or pass it to the CLI with `--project`.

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

  `count` is per parent. This example grows up to 12 primary branches and 48 side branches.
  `length` is the maximum branch length relative to its parent, with shorter branches near the parent's tip.
  `angle` is measured from the parent tangent, `rotation` is the turn around the parent between siblings,
  and `curvature` is the total turn of the branch. All three use degrees. Positive curvature turns toward
  the parent tangent. `taper` ranges from 0 (constant radius) to 1 (nearly pointed).
  The levels replace the flat branch count, spread, and twig settings for this crown. The flat curvature
  still controls the trunk.
  Set `"branchProfile": "cone"` for long lower limbs or `"branchProfile": "ellipsoid"` for a wider middle.
  `dome`, `column`, and `vase` give a rounded top, even lengths, and a wider upper crown, respectively.
  If omitted, the project uses `classic`, the original per-level length profile. Studio shows **Crown profile**
  in the Branches node for these projects, and the CLI accepts `--branch-profile`.
  To grow two leaders, add `"trunkFork": { "height": 0.3, "angle": 46 }` to the project JSON.
  The trunk divides 30% of the way up, the leaders spread by 46°, and each grows its own branch levels.

- `rosette`: leaves radiating from a short basal crown (`height` is the crown height). Outer leaves are the
  longest and flattest; inner leaves are shorter and more upright.
- `grass`: a clump of arching strap blades (`leaves` blades of `leafSize`, rising inside a `clump` wide tuft), with
  optional seed-head `stalks`.
- `fern`: arching fronds (`branches` fronds of `height` metres) carrying `leaves` pairs of leaflets that taper toward
  the frond tip. Ferns never flower.
- `succulent`: a rosette of thick, fleshy leaves (`leafThickness`) stacked along the crown; a tall crown makes a
  column.
- `bulb`: an onion-shaped bulb just below ground (`stemDiameter` is the bulb's diameter) with strap leaves from its
  neck and flower `stalks`.
- `climber`: `branches` runners that twine up a pole of `supportDiameter` to `height` metres, or, when `wall` is set,
  spread across the wall with their leaves held flat against it (like ivy). With obstacle boxes in the scene and no
  `wall`, the runners crawl to the nearest box and climb it instead: up its faces (fanned out by `spread`), across
  its top (following a beam or rail along its length), and down the far side or trailing off edges where nothing holds
  them, with leaves laid flat on the faces. A box "building" or posts and beams make a wall or a pergola; see
  `examples/specs/ivy-building.json` and `ivy-pergola.json`. The support itself is not generated.
- `palm`: an unbranched trunk (`stemDiameter` thick, up to 1 m) crowned by `branches` fronds of `frondLength`
  metres. `frondType` is `pinnate` (feather fronds with `leaves` leaflet pairs, like coconut and date palms) or `fan`
  (a fan of `leaves` segments at the end of a bare stalk, like Washingtonia). Fruit hangs around the crown. Palms
  stay in metres.
- `cactus`: `cactusShape` `columnar` (a stem of `height` metres with `branches` arms that turn upward, like saguaro),
  `globular` (a barrel with `branches` offsets at its base) or `pads` (`branches` flat oval pads, each from an earlier
  one, like prickly pear). `stemDiameter` is the stem or pad width, `ribs` and `ribDepth` shape the stems, and areoles
  carry three spines of `spineLength` in `spineColor` (a **Spines** material). Cacti have no leaves; flowers and fruit
  sit on top of every stem, arm and pad. Cacti stay in metres.
- `bamboo`: `branches` culms (canes) up to `height` metres, `stemDiameter` thick, rising from a `clump` metres wide
  (`bambooHabit` `clumping`), or spread over about four times that (`running`). Each culm has `internodes` raised node
  rings, and side branches from its upper two thirds carry sprays of `leaves` lanceolate leaves. `curvature` nods the
  tops outward.

`leafWidth` (all forms) and `leafAngle` (non-woody forms) shape the leaves. Herbaceous plants are usually a
few centimetres to a metre tall, so Studio shows their height, stem diameter, and leaf length in centimetres.
Each form has a library preset: `feather-reed-grass`, `lady-fern`, `echeveria`, `garden-tulip`,
`scarlet-runner-bean`, and `common-ivy`. Projects, the CLI, and exports stay in metres, for example
`node apps/cli/main.js export --form rosette --height 0.02 --leaves 24 --leaf-size 0.15 --output rosette.glb`.

</details>

### Flowers

<details>
<summary>Flower shapes and controls</summary>

The **Flowers** node (`--inflorescence`, `"inflorescence"` in a project) adds flowers at the shoot tips: every
shoot of a soft stem, the terminal shoots of a woody plant, or a flowering stalk (`stalkLength`) that rises from a
rosette.

| Arrangement | What it makes | Example presets |
| --- | --- | --- |
| `single` | One flower per tip | `garden-tulip`, `wild-daffodil` |
| `spike` | Flowers seated along an axis | `english-lavender` |
| `raceme` | Flowers on short stalks along an axis | `common-foxglove` |
| `umbel` | Rays from one point, each ending in a flower | `giant-allium`, `rhododendron`, `regal-lily` |
| `head` | Composite head: ray petals around a spiral disc of florets | `common-sunflower`, `oxeye-daisy` |

`petals`, `florets` (flowers per spike, raceme, or umbel; disc florets in a head), `floretSpacing`, `flowerSize`,
and `flowerAngle` (90 faces up, 0 outward, negative nods down) shape them, and `flowerColor` and `centerColor`
colour them. Flowers open from maturity 0.5, rest in autumn and winter, and export as separate **Petals** and
**Flower centres** materials (OBJ groups `Petals` and `Florets`). Each flower is its own part, so growth and wind
animation and pruning keep working.

`flowerShape` (`--flower-shape`) gives single, spike, raceme and umbel flowers a 3D corolla instead of flat petals:

| Shape | What it makes | Example presets |
| --- | --- | --- |
| `flat` | Open petals around a centre (default) | `rhododendron` |
| `cup` | Tulip cup | `garden-tulip` |
| `bell` | Bell that flares at the rim | `common-foxglove` |
| `trumpet` | Slender tube opening wide | `regal-lily` |
| `tube` | Long narrow tube | — |
| `corona` | Flat petals around a short trumpet | `wild-daffodil` |

`petals` sets the number of lobes at the mouth, `flowerDepth` stretches the corolla (1 is the shape's usual length)
and `flowerFlare` (0–1) turns the rim and lobe tips outward. Shaped flowers get stamens and a pistil in
`centerColor`, and the corolla exports as its own opaque, double-sided **Corollas** material (OBJ group `Corolla`).
Composite heads ignore the shape.

</details>

### Leaves and fruit

<details>
<summary>Leaf and fruit controls</summary>

**Leaf shape** (`leafShape`) replaces the classic leaf card with a shaped blade: `elliptic`, `ovate`, `obovate`,
`lanceolate`, `linear`, `needle`, `round`, `cordate` (heart), or `lobed` (oak, maple). For any other outline, give
`leafProfile`: 2–16 half-widths from base to tip (`--leaf-profile 0.2,0.9,1,0.6,0`, or the Custom outline field in
Studio). For woody trees, `leafFacing` (0–1) biases the leaf blades to extend outward, with their upper
surfaces facing the sky and crown exterior. Shaped blades also take a leaf stalk (`petiole`), `leafDroop`, a midrib `leafFold`, and toothed margins
(`serration`). `phyllotaxis` arranges leaves along shoots: `spiral` (golden angle), `alternate`, `opposite` pairs, or
`whorled`. Shaped blades cost more triangles than cards, so large trees may need a lower `leaves` count or a budget.

**Fruit** (`fruit`: `round`, `pod`, or `cone`) hangs at the same places as flowers, `fruitCount` per cluster, sized by
`fruitSize` and coloured by `fruitColor`. `clusters` spreads flowers and fruit down each shoot instead of only at its
tip, for blossom along branches. Fruit ripens from maturity 0.6 and shows in summer and autumn (and when no season is
set).

**Materials** stay assigned in every export. GLB writes one primitive per material: **Bark**, **Foliage**,
**Petals**, **Flower centres**, and **Fruit** (only the ones the plant uses, after Bark and Foliage). An OBJ written to
a file gets a matching `.mtl` library next to it, and each group selects its material with `usemtl`.

</details>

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

## Application packages

Run `npm run package:desktop` to build an unsigned bundle for the current
operating system and architecture in `release/`. Run `npm run verify:desktop`
from a desktop session to check that the packaged editor starts. The [Application packages workflow](.github/workflows/packages.yml)
builds desktop bundles for Windows, Linux, and macOS, an Android debug APK, and
an iOS Simulator app. Pushing a version tag (`git tag v0.3.0 && git push origin v0.3.0`) also publishes the
desktop bundles as a GitHub release, which the [Download](#download) section links to. Store releases and signed
device packages are planned.

## Draft from a brief with Ollama

Requires Node.js 22+. Ollama chooses from the installed species presets and proposes mature height, maturity and crown spread. The project CLI writes a normal editable plant. Open the result in Studio or export it with `node apps/cli/main.js export --project birch.plants.json --output birch.glb`.

From the source checkout, use Python 3.11+ and a running local Ollama with a model that supports structured output. The default is `gemma3:4b`. Choose an installed local model with `--model`.

```sh
python scripts/ollama_draft.py --models
python scripts/ollama_draft.py "A mature silver birch 5 metres tall with a narrow crown" --output birch.plants.json
```

The helper sends the brief and allowed settings to `127.0.0.1:11434` using only `GET /v1/models` and `POST /v1/chat/completions`. It never downloads a model or falls back to another service. Omit `--output` for JSON on stdout. Existing files are never overwritten. Save the draft to reproduce the settings. Run `python scripts/test_ollama_draft.py` for offline checks.

## JavaScript package

The engine, presets, and exporters are packaged for Node.js and browsers as
`@honeyfarm-nyc/plants-3d` (no dependencies; generation runs the committed WebAssembly engine).
See [docs/library.md](docs/library.md) for the API and compatibility policy.
`npm run pack:library` assembles the package in `dist/library`; the
[npm package workflow](.github/workflows/library.yml) tests it on every platform
and publishes it, after approval, when a `library-v<version>` tag is pushed.

## Command line

<details>
<summary>Project, export and generation commands</summary>

The CLI is designed to be called by AI agents as well as people. Agents should
start with [llms.txt](llms.txt), the [agent guide](docs/agents-guide.md), and the
[example specs](examples/specs).

- `node apps/cli/main.js describe` prints every parameter with its flag, range,
  default, and units, plus presets, enum values, error codes, and exit codes.
- `node apps/cli/main.js schema` prints a JSON Schema for `.plants.json` files.
- Add `--json` to any command for one JSON envelope on stdout: `{ "ok": true,
  "outputs", "stats", "backend", "warnings" }` or `{ "ok": false, "error":
  { "code", "message", "field", "allowed" } }`.
- Exit codes: `0` success, `2` invalid input, `3` generation failed, `4` output
  not written, `1` unexpected.
- `node apps/cli/main.js generate --spec birch.json --json` creates finished assets
  in one call. A spec names a preset and project overrides, the outputs (GLB/OBJ,
  animation, LOD), an optional `budget.maxTriangles` (lowers LOD automatically),
  a `preview` PNG, and `variants` for numbered copies with different seeds. Use
  `{ "jobs": [...] }` or repeat `--spec` for batches; batches write `manifest.json`.
  `batch: { presets, seeds }` generates every preset with every seed, and paths may use
  `{name}`, `{preset}`, `{seed}`, and `{index}`. Manifests list each file's SHA-256, the tool
  and preset versions, and paths relative to the manifest, so a rerun reproduces them byte for byte.
- `export --billboard` writes a far-distance impostor: crossed quads textured with the plant rendered from each
  plane's direction, keeping the crown's silhouette. `export --impostor` writes an octahedral impostor instead (one
  quad with albedo, normal and depth atlases of the plant seen from above and all around), and every plant GLB carries
  LOD switching hints; see [docs/engines.md](docs/engines.md#distant-plants-lod-switching-and-octahedral-impostors). GLBs carry wind data for engine shaders (pivots, weights,
  hierarchy levels, phases; `--wind-data uv` packs them into UV channels). See [docs/wind.md](docs/wind.md).
- A `forest` spec scatters trees over an area with a minimum spacing: each species writes a few
  reusable asset variants once, `placements` lists every instance (asset, position, rotation, scale,
  height) with per-asset metadata, and `scene` writes one GLB that stores each asset mesh once and
  instances it per tree. See `examples/specs/mixed-forest.json`.
- `node apps/cli/main.js render --preset silver-birch --views front,side,top --output preview.png`
  writes a PNG preview without a browser or GPU so an agent can check its result.
- `node apps/cli/main.js mcp` runs a Model Context Protocol server on stdio with
  `describe_parameters`, `generate_plant`, `render_preview` (returns the PNG),
  and `inspect_plant` tools. For example, in Claude Code:
  `claude mcp add plants-3d -- node /path/to/plants-3d/apps/cli/main.js mcp`.
  Other MCP clients use `{ "command": "node", "args": ["/path/to/plants-3d/apps/cli/main.js", "mcp"] }`.
- The default backend is the native Rust engine, falling back to the committed
  WebAssembly module with a warning. `--backend js` runs WebAssembly in process.
  `--backend cuda` currently runs on the CPU with a warning, until the Rust GPU
  backend lands (#31 phase 2).

All modeling parameters, presets, scene volumes, branch edits, project files, and exports are
available through the CLI. The CLI and desktop editor send normalized projects
to a persistent Rust worker (`engine/`), which returns the hierarchy and meshed
geometry so remodeling runs outside the UI thread. Set `PLANTS3D_ENGINE` to a
worker binary path, or to `none` to skip Rust. Packaged desktop builds include
the worker. The browser, Android, and iOS Studio run the same Rust engine as
WebAssembly from the committed `src/plants-engine.wasm`; there is no separate JavaScript engine.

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

The original dependency-free Python prototype is still available as
`python generate_tree.py tree.obj`.

### Export a matched pair for a distant plant

From the source checkout with Node.js 22+, save the editable project and
generate two static GLBs. Use a fresh output directory whose parent exists.

```sh
node apps/cli/main.js project --preset silver-birch --seed 42 --output birch.plants.json
node apps/cli/detail-pair.js birch.plants.json birch-pair
```

You can also pass a preset name directly, for example
`node apps/cli/detail-pair.js silver-birch another-pair`. The standalone
script uses the same seed, age and project settings for `full.glb` (LOD 0)
and `low.glb` (LOD 1). It resolves image paths relative to the saved project.

Read `birch-pair/pair.json` after a successful run. Its `levels` array
records each filename, LOD, triangle count, byte length and SHA-256 digest.
If LOD 1 has no fewer triangles, the script stops before writing the manifest.
Use a fresh directory on retry. For City Dressing, package the matching
`full.glb` and supply the pair manifest for that placement. A matching
hash verifies file identity. The pair starts with `validated: false`.
Compare canopy edges, bark, shadows and leaf coverage at the largest
projected size in the shot before accepting a distant version.

### Generation workers

The CLI starts a native Rust worker when the binary is available.
Run `npm run build:engine` to build it. Without that binary the CLI uses
the bundled WebAssembly engine. Use `--backend js` with the main CLI to
choose WebAssembly explicitly. Check the JSON result for `backend`
(`rust` or `rust-wasm`) and `warnings`. The standalone pair exporter
chooses this backend automatically and closes the worker after both exports.

</details>

## GPU generation

GPU generation is being rebuilt in Rust with CubeCL (native CUDA on NVIDIA, and
WebGPU, Vulkan, or Metal elsewhere); this is tracked in #31 phase 2. Until then,
`--backend cuda` and the desktop **Generation processor** selector run the Rust
engine on the CPU and report that in a warning. The previous CuPy worker only
accelerated leaf-card placement and lacked newer features, so it was removed.

## Roadmap

| Area | Available now | Planned |
| --- | --- | --- |
| Procedural authoring | Curved centerlines, tapered wood, editable node inputs, trunk, branches, twigs, leaves, soft stems, rosettes, grasses, ferns, succulents, bulbs, and climbers at centimetre scale, flowers (single, spikes, racemes, umbels, composite heads), shaped leaves, fruit, roots and buttresses, palms, cacti, bamboo, and a species library of trees, shrubs, flowers, and small plants | Fully merged (manifold) branch junctions, climbing imported meshes (climbers follow obstacle boxes today), and more species |
| Viewport editing | Orbit, zoom, selection, pruning, tip and bend handles, persistent edits, and undo and redo | Hand-drawn branches, more detailed curve editing, and reusable authoring presets |
| Growth | Timeline, CLI frame sampling, GLB growth animation, directional shade, obstacle boxes, spatial shade boxes, stepped light competition (self-shading and neighbouring crowns, with shedding of shaded branches), and dated pruning with regrowth | Shade-avoidance stretching, root competition, and full light simulation across a whole forest |
| Runtime assets | Three detail levels, billboard impostors with silhouette atlases, octahedral impostors with albedo, normal and depth atlases, LOD switching hints, branch pivots, wind weights, hierarchy levels and phases (also packable into UV channels), and animated wind GLB | A runnable three.js impostor demo, and engine integration plugins |
| Materials and export | Bark, foliage, flower, and fruit colors, procedural bark and cutout leaf textures with normal maps in the viewport and GLB, imported PNG/JPEG textures and normal maps with bark tiling, UVs, OBJ with MTL materials, OpenUSD (`.usda`) validated with OpenUSD, GLB validated in Blender, and [engine import guides](docs/engines.md) | UV editing, and richer Blender and game-engine workflows |
| Platforms and automation | Windows/Linux/macOS desktop packaging, Android/iOS native projects, build workflows, CLI generation, an npm package of the engine and exporters, and automated tests | Signed desktop and mobile releases, device testing, and batch preset generation |

The same project format and engine will remain the basis for both interactive
editing and reproducible command-line generation.

## Structure and tests

- `engine/` contains the Rust plant engine (growth and meshing), built natively
  and as WebAssembly (`src/plants-engine.wasm`, loaded by `src/engine.js`).
- `src/` also contains shared project validation, presets, seasons, export
  serialization, the preview renderer, and agent tooling.
- `apps/cli` contains the headless authoring and export commands.
- `apps/studio` contains the shared editor, with an Electron shell in `apps/desktop`.
- `android` and `ios` contain the Capacitor native projects.

Run `npm test` for the Node suite. For a quick export check use
`node --test tests/detail-pair.test.js tests/generation-backend.test.js tests/agent-docs.test.js`.
Run `python scripts/test_ollama_draft.py` separately for offline draft tests.
Rust engine changes also need `cargo test --manifest-path engine/Cargo.toml`.

After `npm run build`, run
`npx electron scripts/smoke-desktop.cjs` on a desktop session to test that the
editor opens and responds to modeling controls. Use
`--screenshots=docs/images` with the smoke test to refresh the walkthrough images.
Import static, growth, and wind GLBs into Blender to inspect the mesh, materials,
UVs, and animation.
