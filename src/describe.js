// Machine-readable catalogue and JSON Schema of the project format, for AI agents and tools.
import { barkStyles, branchLevelFields, branchProfiles, categories, connections, defaultGraph, leafSources, fields, forms, bambooHabits, cactusShapes, flowerShapes, frondTypes, fruitKinds, inflorescences, leafShapes, materials, phyllotaxes, presets, crowns, crownShapes } from "./project.js";
import { nodePresets } from "./node-presets.js";
import { errorCodes, exitCodes } from "./errors.js";
import { textureModes } from "./textures.js";
import { imageSlots } from "./images.js";

const kebabCase = text => text.replace(/[A-Z]/g, c => "-" + c.toLowerCase());
import { seasonNames } from "./season.js";

export const cliVersion = "0.4.0";

const units = { colliderMin: "fraction of trunk radius", ribDepth: "fraction of stem radius", spineLength: "m", frondLength: "m", rootFlare: "fraction 0-1", rootSize: "fraction of trunk radius", rootSpread: "multiple of default length", buttress: "fraction 0-1", barkTileU: "repeats around", barkTileV: "repeats per metre", barkOffsetU: "fraction 0-1", barkOffsetV: "fraction 0-1", selfShading: "fraction 0-1", regrowth: "fraction 0-1", lightAzimuth: "degrees", lightElevation: "degrees", leafAngle: "degrees", height: "m", leafSize: "m", stemDiameter: "m", leafWidth: "fraction of leaf length", flowerSize: "m", floretSpacing: "m", stalkLength: "m", flowerAngle: "degrees", flowerDepth: "multiple of the shape's usual length", flowerFlare: "fraction 0-1", fruitSize: "m", petiole: "fraction of leaf length", clump: "m", supportDiameter: "m", leafThickness: "fraction of leaf width", wall: "m", age: "fraction 0-1", shade: "fraction 0-1" };
const descriptions = {
  seed: "Random seed. The same seed and settings give identical output.",
  height: "Mature trunk or stem height in metres; for rosettes, the height of the basal crown the leaves grow from. Down to 0.01 (1 cm).",
  stemDiameter: "Stem diameter in metres for the stem and rosette forms (e.g. 0.006 = 6 mm). Woody forms derive thickness from height.",
  leafWidth: "Leaf width as a fraction of leaf length (0.48 is the classic card; narrow grasses ~0.1, broad hosta ~0.8).",
  leafAngle: "Leaf elevation above horizontal in degrees for the stem and rosette forms: 0 lies flat, 90 stands upright. Inner rosette leaves stand more upright.",
  age: "Maturity from sapling (0) to mature (1). Scales height and branch count.",
  branches: "Number of primary branches on the trunk at full maturity.",
  spread: "Crown width multiplier.",
  curvature: "How strongly branches bend along their length.",
  twigs: "Twigs per branch (or per trunk when twigs grow from the trunk).",
  twigDepth: "Levels of twigs: 1 = twigs on branches; 2-4 = twigs that grow their own twigs (cost grows with twigs^levels).",
  spineNodes: "Spans per branch spine. 1 = one smooth curve; 2-6 adds interior control nodes that gnarl or --spine can move.",
  gravity: "Positive droops branches and twigs (weeping); negative makes them grow upright. Deeper twigs respond more.",
  phototropism: "How strongly branches (and slightly the trunk) turn toward the light direction.",
  lightAzimuth: "Compass direction of the light in degrees: 0 = +X, 90 = +Z.",
  lightElevation: "Light height in degrees: 90 = overhead, 0 = horizon.",
  gnarl: "Random offset of interior spine nodes as a fraction of branch length (needs spineNodes > 1).",
  flowerSize: "Diameter of one open flower, or of a whole composite head, in metres (e.g. 0.03 daisy, 0.25 sunflower).",
  petals: "Petals per flower; ray petals around a composite head. 0 gives petal-less flowers (centre only).",
  florets: "Flowers per spike, raceme, or umbel; disc florets in a composite head (packed in a sunflower spiral).",
  floretSpacing: "Distance between flowers along a spike or raceme, in metres; also scales umbel ray length (3x).",
  flowerDepth: "Corolla length of shaped flowers as a multiple of the shape's usual proportion (1 = typical tulip, bell, trumpet or tube).",
  flowerFlare: "How far a shaped corolla's mouth and lobe tips turn outward: 0 straight, 1 strongly recurved.",
  flowerAngle: "Flower face tilt in degrees: 90 faces up (or toward the tip of a spike), 0 faces outward, negative values nod downward.",
  stalkLength: "Length of the flowering stalk that rises from a rosette, in metres. Other forms flower at their shoot tips.",
  petiole: "Leaf stalk length as a fraction of the blade length (shaped leaves; 0 = sessile).",
  leafDroop: "Blade curvature for shaped leaves: positive bends the tip down (up to 1), negative curls it up.",
  leafFacing: "For woody plants, biases leaves to extend away from the trunk, with their upper surfaces angled toward the sky and crown exterior.",
  leafFold: "Midrib fold for shaped leaves: positive raises the edges (V-fold), negative domes the blade (convex succulent leaves).",
  serration: "Toothed leaf margin depth for shaped leaves, 0-1.",
  clusters: "Flower and fruit clusters per flowering shoot: 1 at the tip only; more are spread down the shoot (blossom along branches).",
  fruitSize: "Fruit diameter in metres (e.g. 0.07 apple, 0.015 cherry, 0.06 pine cone).",
  fruitCount: "Fruits per cluster.",
  fruitColor: "Fruit colour, #RRGGBB.",
  internodes: "Bamboo only: internodes per culm; each node has a raised ring, and the upper two thirds carry side branches with leaf sprays (leaves per spray).",
  ribs: "Cacti only: vertical ribs around each stem (0 smooth); spines sit on the rib crests.",
  ribDepth: "Cacti only: rib groove depth as a fraction of the stem radius.",
  spineLength: "Cacti only: spine length in metres (0 none). Each areole has three spines; spacing follows the length.",
  spineColor: "Cacti only: spine colour, #RRGGBB.",
  barkRelief: "Woody plants and palms, LOD 0 only: carve the bark style's ridges and furrows into the trunk and limbs, as a fraction of their radius (0 none; 0.15-0.25 for close-ups). Adds sides and rings to those tubes.",
  knots: "Woody plants, LOD 0 only: branch collars where limbs leave the trunk and pruned-branch knots on the trunk and limbs (0 none, 1 pronounced).",
  moss: "Woody plants and palms: moss and lichen on low, north-facing (-Z) and upward-facing bark, in patches (0 none, 1 heavy). Those faces move to the Moss surface (mossColor over the bark texture).",
  mossColor: "Moss colour, #RRGGBB; tints the bark texture on mossy faces.",
  frondLength: "Palms only: frond length in metres at maturity (young palms have shorter fronds).",
  rootFlare: "Woody trunks only: how much the trunk widens where it meets the ground (0 none, 1 about 2.4 times the radius at the base).",
  roots: "Woody plants only: roots root-1 … root-N running out over the ground from the trunk base (0 none). They can be pruned, pinned, bent and given spines like branches; set weld to blend them into the trunk.",
  rootSize: "Root base radius as a fraction of the trunk radius.",
  undergroundRoots: "Number of roots that grow below the soil line. Herbaceous forms use thinner roots for a fibrous root ball.",
  rootDepth: "Maximum depth of a mature root system in metres. Requires undergroundRoots.",
  rootSpread: "Root length as a multiple of the default (about 9 trunk radii at maturity).",
  buttress: "Buttress roots (0-1): roots start higher on the trunk and are tall, narrow planks near it, as on figs and kapok trees.",
  colliders: "Collision capsules for game engines (0 none, up to 64): the thickest wood spans, largest first. GLB adds them as static KHR_physics_rigid_bodies nodes with KHR_implicit_shapes capsules (plus mesh extras plants3dColliders); USD as UsdPhysics Capsule prims under /<name>/Colliders. Studio outlines them.",
  colliderMin: "Thinnest wood that gets a collider, as a fraction of the trunk's base radius.",
  weld: "Welded branch junctions: 0 keeps overlapping tubes (classic); above 0 each child branch starts on its parent's surface with a collar this wide (fraction of its radius), blended normals, continuous bark UVs, and no hidden end cap.",
  attractors: "Space-colonization crowns: attraction points scattered in the crown envelope (more gives denser, finer crowns; scaled by age).",
  crownBase: "Space-colonization crowns: where the crown starts, as a fraction of height (the trunk is bare below it).",
  clump: "Grass clump (tuft) diameter in metres: blades rise from random points inside it.",
  supportDiameter: "Diameter in metres of the pole a climber twines around when no wall is set (the pole itself is not generated).",
  leafThickness: "Leaf thickness as a fraction of leaf width, for fleshy succulent leaves (shaped leaves only). 0 is a thin blade.",
  stalks: "Flowering stalks rising from a rosette, succulent, bulb, or grass clump: the first from the centre, the rest from around it.",
  flowerColor: "Petal colour, #RRGGBB.",
  centerColor: "Flower centre and disc floret colour, #RRGGBB.",
  leaves: "Leaf cards per input segment; for rosettes, the number of leaves in the rosette.",
  leafSize: "Maximum leaf length in metres (rosettes: the outer leaves).",
  wall: "Optional wall plane at +X in metres; null disables it.",
  shade: "Directional shade from +X; reduces growth toward the shaded side.",
  selfShading: "Light competition inside the crown: growth runs in steps, shaded shoots grow shorter, and branches and twigs in deep shade are shed. Neighbor volumes compete for light too.",
  regrowth: "Each pruned segment sprouts two replacement shoots (ID/regrowth-1, -2) that lengthen after the cut (see prunedAt).",
  lod: "Level of detail: 0 full, 1 reduced, 2 lowest (drops twigs).",
  barkColor: "Bark base colour, #RRGGBB.",
  leafColor: "Foliage base colour, #RRGGBB.",
  textures: "Material detail: solid colours or procedural bark and leaf-cutout textures (with normal maps). Imported images (images) replace the procedural texture of their surface either way.",
  barkTileU: "How many times the bark texture repeats around each branch (procedural or imported).",
  barkTileV: "How many times the bark texture repeats per metre along each branch.",
  barkOffsetU: "Bark texture offset around branches, in texture widths (0-1).",
  barkOffsetV: "Bark texture offset along branches, in texture heights (0-1)."
};
const flag = key => key.replace(/[A-Z]/g, c => "-" + c.toLowerCase());

export function catalogue() {
  const parameters = {};
  for (const [key, spec] of Object.entries(fields)) {
    parameters[key] = {
      flag: "--" + flag(key), type: spec.step === 1 ? "integer" : "number",
      min: spec.min, max: spec.max, step: spec.step, default: spec.value,
      ...(units[key] ? { units: units[key] } : {}),
      ...(key === "wall" ? { nullable: true, nullFlagValue: "none" } : {}),
      description: descriptions[key]
    };
  }
  for (const [key, spec] of Object.entries(materials)) {
    parameters[key] = { flag: "--" + flag(key), type: "color", pattern: "^#[0-9a-fA-F]{6}$",
      default: spec.value, description: descriptions[key] };
  }
  parameters.form = { flag: "--form", type: "enum", values: Object.keys(forms), default: "woody",
    description: "Growth form. woody: trunk, branches, and twigs (trees, shrubs). stem: soft herbaceous stem with leaves at nodes along the stem and side shoots (branches become side shoots). rosette: leaves radiating from a short basal crown (height = crown height). grass: a clump of strap blades (leaves = blade count, leafSize = blade length, clump = tuft width). fern: arching fronds (branches = fronds, height = frond length, leaves = leaflet pairs per frond, leafSize = longest leaflet). succulent: a rosette of thick leaves stacked along the crown (tall crowns make columns; set leafThickness). bulb: a bulb below ground (stemDiameter = bulb diameter) with strap leaves from its neck. climber: runners (branches) that twine up a pole of supportDiameter, or climb the wall when wall is set, to height metres; with obstacle volumes and no wall they crawl to the nearest box and climb it (faces, across the top and along beams, hanging off edges), leaves flat on the faces. cactus: see cactusShape; cacti stay in metres. bamboo: branches culms (canes) up to height metres from a clump of clump metres, stemDiameter thick, with internodes node rings and side branches carrying leaves-leaf sprays of lanceolate leafSize leaves; bamboo stays in metres. palm: an unbranched trunk of height metres and stemDiameter thick, crowned by branches fronds of frondLength (frondType pinnate or fan; leaves = leaflet pairs or fan segments, leafSize = longest leaflet); flowers and fruit (coconuts, dates) grow at the crown; palms stay in metres. rosette, succulent, bulb, and grass flower on stalks; climbers and stems at their shoot tips; ferns never flower. Non-woody forms are usually sized in centimetres: give metres, e.g. --height 0.3." };
  parameters.inflorescence = { flag: "--inflorescence", type: "enum", values: Object.keys(inflorescences), default: "none",
    description: "Flower arrangement at the shoot tips (woody: terminal shoots; stem: every shoot; rosette: one stalk of stalkLength). single: one flower; spike: flowers seated along an axis; raceme: flowers on short stalks along an axis; umbel: rays from one point (e.g. allium, yarrow); head: composite head of ray petals around disc florets (sunflower, daisy). Flowers open from age 0.5 and are hidden in autumn and winter." };
  parameters.crown = { flag: "--crown", type: "enum", values: Object.keys(crowns), default: "procedural",
    description: "Woody crown generator. procedural: branches, twigs, and twig levels (the classic generator). colonization: space colonization (Runions 2007) grows branches toward attractors scattered in the crownShape envelope (crown radius = 0.3 x height x spread) above crownBase; deterministic for a seed, avoids walls and obstacles, thins under shade, bends with gravity and light. branches, twigs, twigDepth, and curvature do not apply." };
  parameters.crownShape = { flag: "--crown-shape", type: "enum", values: Object.keys(crownShapes), default: "ellipsoid",
    description: "Space-colonization crown envelope: ellipsoid, cone (conifers), dome (flat-bottomed), column (fastigiate), or vase (narrow base, wide top)." };
  parameters.branchProfile = { flag: "--branch-profile", type: "enum", values: Object.keys(branchProfiles), default: "classic",
    description: "Primary branch length profile for procedural woody crowns with branchLevels." };
  parameters.leafShape = { flag: "--leaf-shape", type: "enum", values: Object.keys(leafShapes), default: "card",
    description: "Leaf outline. card is the classic four-point card (cheapest); the others are shaped blades sized by leafSize and leafWidth that support petiole, leafDroop, leafFold, and serration." };
  parameters.leafProfile = { flag: "--leaf-profile", type: "array", items: "number 0-1", minItems: 2, maxItems: 16, default: [],
    description: "Custom leaf outline: blade half-widths from base to tip, evenly spaced (CLI: comma-separated, or none). Overrides leafShape." };
  parameters.phyllotaxis = { flag: "--phyllotaxis", type: "enum", values: Object.keys(phyllotaxes), default: "spiral",
    description: "Leaf arrangement along stems and shoots: spiral (golden angle), alternate, opposite (decussate pairs), or whorled (threes). Rosettes always spiral." };
  parameters.bambooHabit = { flag: "--bamboo-habit", type: "enum", values: Object.keys(bambooHabits), default: "clumping",
    description: "Bamboo only: clumping packs the branches culms within clump metres; running spreads them over about four times that, as from running rhizomes." };
  parameters.barkStyle = { flag: "--bark-style", type: "enum", values: Object.keys(barkStyles), default: "furrowed",
    description: "Bark style of the procedural bark texture and of barkRelief: furrowed (oak), plated (pine), smooth (birch, with lenticel dashes)." };
  parameters.cactusShape = { flag: "--cactus-shape", type: "enum", values: Object.keys(cactusShapes), default: "columnar",
    description: "Cacti only: columnar (a tall stem of height metres with branches arms that turn upward, like saguaro), globular (a ribbed barrel of height metres with branches offsets at its base) or pads (branches flat oval pads stemDiameter wide and 1.4 times as long, each growing from an earlier one, like prickly pear; the pad chain, not height, sets the plant's height). stemDiameter is the stem or pad width; flowers and fruit sit on top of every stem, arm and pad." };
  parameters.frondType = { flag: "--frond-type", type: "enum", values: Object.keys(frondTypes), default: "pinnate",
    description: "Palms only: pinnate (feather) fronds carry leaves leaflet pairs along their length (coconut, date); fan fronds are a bare stalk ending in a fan of leaves strap segments (Washingtonia, Chamaerops)." };
  parameters.flowerShape = { flag: "--flower-shape", type: "enum", values: Object.keys(flowerShapes), default: "flat",
    description: "Flower shape for single, spike, raceme and umbel flowers (composite heads ignore it). flat: open petals; cup: tulip; bell: foxglove, bluebell; trumpet: lily; tube: fuchsia, honeysuckle; corona: flat petals around a short trumpet (daffodil). Shaped corollas have petals lobes (minimum 3), stamens and a pistil in centerColor, and use flowerDepth and flowerFlare." };
  parameters.fruit = { flag: "--fruit", type: "enum", values: Object.keys(fruitKinds), default: "none",
    description: "Fruit at the same sites as flowers (shoot tips, plus clusters down the shoot). Ripens from age 0.6; shown in summer and autumn (and with no season), hidden in spring and winter." };
  parameters.season = { flag: "--season", type: "enum", values: [...seasonNames, "none"], default: null, nullable: true,
    description: "Seasonal foliage: spring emergence, summer, autumn colour and leaf drop, winter dormancy. Uses project.seasons (copied from the preset; deciduous defaults otherwise). Structure, seed, and edits are unchanged." };
  parameters.textures = { flag: "--textures", type: "enum", values: Object.keys(textureModes),
    default: "none", description: descriptions.textures };
  parameters.images = { type: "object", default: {}, slots: imageSlots,
    flags: Object.fromEntries(Object.keys(imageSlots).map(slot => [slot, "--" + kebabCase(slot) + "-image FILE|none"])),
    description: "Imported PNG or JPEG textures by slot: bark, barkNormal, leaf, leafNormal, petal, petalNormal. Each value is a data:image/png or data:image/jpeg base64 URL (embedded) or a .png/.jpg/.jpeg path, resolved relative to the project file (CLI flags: relative to the working directory; when --output writes a project, paths are stored relative to it). Colour images replace the procedural texture of their surface and show at full colour (the bark, leaf or flower colour no longer tints them); leaf and petal images use their alpha channel as the cut-out, so use PNGs with transparency. Normal maps use the glTF/OpenGL convention (green up). Bark tiling: barkTileU, barkTileV, barkOffsetU, barkOffsetV. GLB embeds the images; PNG previews show embedded PNGs only." };
  return {
    tool: "plants-3d",
    optionalDraft: "python scripts/ollama_draft.py BRIEF [--model ID] [--output FILE.json] or --models (local Ollama)",
    version: cliVersion,
    units: "metres, Y-up",
    negativeValues: "Pass negative numbers with an equals sign, e.g. --gravity=-0.5 or --seed=-7.",
    commands: {
      describe: "Print this catalogue.",
      schema: "Print the JSON Schema for .plants.json project files.",
      presets: "List the species library (--category tree|shrub|flower|small-plant, --json).",
      mcp: "Run a Model Context Protocol server on stdio (tools: describe_parameters, generate_plant, render_preview, inspect_plant).",
      generate: "Create assets from JSON specs in one call (--spec FILE or -, repeatable; --manifest FILE).",
      project: "Write a normalised project JSON from flags and/or --project.",
      inspect: "Report the segment hierarchy, leaf count, and mesh size.",
      timeline: "Sample hierarchy sizes across maturity (--frames, --from, --to).",
      export: "Write an OBJ or GLB (--format, --animation, --output).",
      render: "Write a PNG preview without a GPU (--views, --size, --background, --output)."
    },
    globalFlags: {
      "--json": "Write one JSON result envelope to stdout, including on errors.",
      "--project FILE": "Start from a saved project.",
      "--preset ID": "Apply a species preset before other flags.",
      "--node-preset ID|FILE.json": "Apply a node preset (repeatable) after --preset and before other flags.",
      "--backend rust|js|cpu|auto|cuda": "Generation backend; all run the Rust engine. Default (and rust/cpu/auto): native worker, else the committed WebAssembly module with a warning. js: WebAssembly in process. cuda: runs on CPU with a warning until the Rust GPU backend lands (#31 phase 2)."
    },
    parameters,
    graph: { connections: Object.fromEntries(Object.entries(connections).map(([node, sources]) =>
      [node, { flag: "--" + node + "-from", values: Object.keys(sources), default: defaultGraph[node],
        ...(node === "leaves" ? { byForm: Object.fromEntries(Object.keys(forms).map(form => [form, leafSources(form)])),
          note: "Each form accepts the sources in byForm; the first is its default. all = every shoot." } : {}) }])) },
    edits: {
      "--prune ID": "Remove a segment and its children (repeatable).",
      "--prune ID@AGE": "Cut a segment at maturity AGE (0-1): it grows until then, and regrows afterwards when regrowth > 0.",
      "--pin ID=X,Y,Z": "Fix a segment's tip offset in metres (repeatable).",
      "--bend ID=X,Y,Z": "Override a segment's bend vector (repeatable).",
      "--spine ID=X,Y,Z;X,Y,Z": "Set interior spine node offsets in metres for a segment, in order from base to tip (repeatable).",
      "--volume obstacle:X0,Y0,Z0,X1,Y1,Z1": "Obstacle box that clips growth (repeatable, up to 32). Climbers without a wall climb these boxes.",
      "--volume shade:X0,Y0,Z0,X1,Y1,Z1,STRENGTH": "Shade box that reduces growth (repeatable).",
      "--volume neighbor:X0,Y0,Z0,X1,Y1,Z1,STRENGTH": "A neighbouring plant's crown at this plant's maturity; it grows with this plant and shades it in the light simulation."
    },
    forms: Object.fromEntries(Object.entries(forms).map(([id, label]) => [id, label])),
    inflorescences,
    leafShapes,
    phyllotaxes,
    fruitKinds,
    flowerShapes,
    frondTypes,
    cactusShapes,
    barkStyles,
    bambooHabits,
    segmentIds: "trunk, root-N (woody roots), branch-N, branch-N/twig-M[/twig-M...] (up to twigDepth levels), trunk/twig-M[/twig-M...]; space-colonization crowns number every split (twig-M up to 999, up to 12 levels).",
    export: { formats: ["glb", "obj", "usda"], animations: ["none", "growth", "wind"], note: "Animations, wind data, billboards and textures require GLB; USDA (OpenUSD text) carries geometry, normals, UVs and UsdPreviewSurface colours.",
      windData: { flag: "--wind-data", values: ["attributes", "uv"], default: "attributes",
        description: "GLB wind data: custom attributes _BRANCH_PIVOT, _WIND_WEIGHT, _BRANCH_LEVEL, _WIND_PHASE (always), plus with uv the same data packed into TEXCOORD_1-3 for engines that drop custom attributes. The layout is in mesh.extras.plants3dWind; see docs/wind.md." },
      quantize: { flag: "--quantize", outputField: "quantize: true",
        description: "Smaller GLB with KHR_mesh_quantization (a required extension): int16 positions, int8 normals and tangents, 16-bit indices when they fit. The mesh moves to a child node \"Plant mesh\" whose translation and scale convert back to metres; _BRANCH_PIVOT is in the same quantized units. Not with animation or billboards." },
      billboard: { flags: ["--billboard", "--billboard-planes 1-8 (default 3)", "--billboard-size 64-2048 (default 512)"],
        description: "Far-distance impostor GLB: crossed, double-sided quads textured from an atlas of the plant rendered from each plane's direction, alpha-masked so the crown keeps its silhouette. 2 triangles per plane; layout in mesh.extras.plants3dBillboard." },
      impostor: { flags: ["--impostor", "--impostor-frames 2-32 (default 8)", "--impostor-size 16-512 (default 128, pixels per frame)", "--impostor-sphere (full sphere instead of the upper hemisphere)"],
        description: "Octahedral impostor GLB for distant plants: one quad plus three atlases (albedo with alpha, world-space normals, depth) of the plant rendered from frames × frames directions on a hemi-octahedral (or octahedral) grid. A shader turns the quad toward the camera and blends the nearest cells; formulas and encodings in mesh.extras.plants3dImpostor, shader guide in docs/engines.md. Every plant GLB's Plant node carries extras.plants3dLod: bounding sphere, screen-size thresholds for LOD 0 → 1 → 2 → impostor, and a dither crossfade hint." } },
    spec: {
      fields: {
        name: "Optional job name used in results.",
        preset: "Optional preset ID applied first.",
        nodePresets: "Optional list of node presets (built-in IDs, preset objects, or .json files relative to the spec) applied after preset and before project.",
        project: "Partial or full project; overrides the preset.",
        outputs: "[{ path, format?: glb|obj|usda, animation?: none|growth|wind, lod?: 0|1|2, windData?: attributes|uv, quantize?: true, billboard?: true|{ planes?, size? }, impostor?: true|{ frames?, size?, hemi? } }]; paths are relative to the spec file. A billboard or impostor output writes that impostor GLB instead of the mesh.",
        budget: "{ maxTriangles }: picks the most detailed LOD that fits, else BUDGET_EXCEEDED.",
        preview: "{ path, views?, size?, background? }: PNG preview of the generated plant.",
        variants: "{ count: 1-1000, seed?: sequential|random }: numbered copies with different seeds.",
        batch: "{ presets?: [id, ...], seeds?: [int, ...] }: a named batch of every preset with every seed (job names <name>-<preset>-<seed>). Not with variants."
      },
      pathTemplates: "Output and preview paths may use {name}, {preset}, {seed}, and {index}; without them, multi-job specs number their files.",
      batch: "{ jobs: [spec, ...] } or repeated --spec; batches write manifest.json and exit 3 if any job failed.",
      manifest: "manifest.json lists every job with the tool version, preset versions, seeds, full projects, stats, and each file's bytes and sha256, with paths relative to the manifest. The same spec and version reproduce it byte for byte.",
      forest: {
        fields: {
          name: "Forest name (scene root and placements).",
          forest: "{ seed?, area?: [width, depth] m (default [20, 20], centred on the origin), count?: trees (default 10), spacing?: minimum distance m, scale?: [min, max], rotate?: true, lod?: 0|1|2, species: [{ preset?, nodePresets?, project?, name?, weight?: 1, variants?: 1 }] }",
          assets: "Asset path template (default assets/{name}.glb; .glb or .obj). Each species writes `variants` assets named <name>-<n>, once each.",
          placements: "Required .json: tool version, assets (path relative to this file, preset, presetVersion, seed, project, stats, sha256) and instances (id, asset, position, rotation radians about +Y, scale, height).",
          scene: "Optional .glb scene: each asset mesh stored once, one node per instance referencing it (glTF instancing), node extras.asset names the asset.",
          instancing: "nodes (default: one node per tree) or gpu: one node per asset with EXT_mesh_gpu_instancing (a required extension), one draw call per asset and material; tree IDs in node extras.plants3dInstances. The scene output reports drawCalls and bytes.",
          quantize: "true stores the scene's meshes with KHR_mesh_quantization (int16 positions, int8 normals, 16-bit indices; a required extension).",
          budget: "{ maxTriangles } per asset: picks each asset's most detailed LOD that fits."
        },
        example: { name: "mixed-wood", forest: { seed: 7, area: [40, 30], count: 40, spacing: 4, scale: [0.8, 1.2],
          species: [{ preset: "silver-birch", weight: 2, variants: 3 }, { preset: "scots-pine", variants: 2 }] },
          placements: "out/forest.json", scene: "out/forest.glb", budget: { maxTriangles: 40000 } }
      },
      example: { preset: "silver-birch", project: { seed: 7, textures: "procedural" },
        outputs: [{ path: "birch.glb", animation: "wind" }], budget: { maxTriangles: 20000 },
        preview: { path: "birch.png", views: ["front", "side"] } }
    },
    render: { views: ["front", "side", "back", "top", "iso"], defaultViews: ["front", "side", "top"],
      size: { min: 64, max: 2048, default: 512, note: "pixels per view; views are placed side by side" },
      background: { default: "#dfe5e1", values: "#RRGGBB or transparent" } },
    categories,
    presets: Object.fromEntries(Object.entries(presets).map(([id, preset]) =>
      [id, { label: preset.label, category: preset.category, scientificName: preset.scientificName,
        description: preset.description, version: preset.version, settings: preset.settings }])),
    nodePresets: { note: "Reusable settings for one or more nodes (e.g. a twig or flower setup). Apply with --node-preset ID|FILE.json (repeatable) or spec nodePresets; they apply after the species preset and before explicit settings. Only the listed nodes' settings change.",
      file: { format: "plants-3d-node-preset", version: 1, name: "optional-id", nodes: ["twigs"], settings: { twigs: 3 } },
      builtIn: Object.fromEntries(Object.entries(nodePresets).map(([id, preset]) =>
        [id, { label: preset.label, description: preset.description, nodes: preset.nodes, settings: preset.settings }])) },
    species: "Applying a preset records { preset, presetVersion, name, scientificName, category } in project.species; edits keep it.",
    exitCodes,
    errorCodes: Object.keys(errorCodes)
  };
}

const vector = { type: "array", items: { type: "number", minimum: -300, maximum: 300 }, minItems: 3, maxItems: 3 };
const point = { type: "array", items: { type: "number", minimum: -500, maximum: 500 }, minItems: 3, maxItems: 3 };
// Twig numbers above 3 and levels below 4 come from space-colonization crowns; regrowth shoots sprout from cuts.
const shoot = "(?:/(?:twig-[1-9][0-9]{0,2}|regrowth-[12]))";
const segment = "^(?:(?:branch|drawn)-[1-9][0-9]{0,2}" + shoot + "{0,12}|root-[1-9][0-9]?|trunk" + shoot + "{1,12})$";
const segmentOrTrunk = segment.replace("^(?:", "^(?:trunk|");

export function schema() {
  const properties = { version: { const: 1 } };
  for (const [key, spec] of Object.entries(fields)) {
    const number = { type: spec.step === 1 ? "integer" : "number", minimum: spec.min, maximum: spec.max,
      default: spec.value, description: descriptions[key] };
    properties[key] = key === "wall" ? { ...number, type: ["number", "null"], default: null } : number;
  }
  for (const [key, spec] of Object.entries(materials)) {
    properties[key] = { type: "string", pattern: "^#[0-9a-fA-F]{6}$", default: spec.value, description: descriptions[key] };
  }
  properties.species = { type: "object", required: ["preset"], properties: {
    preset: { type: "string", pattern: "^[a-z0-9-]{1,64}$" }, presetVersion: { type: "integer" },
    name: { type: "string", maxLength: 200 }, scientificName: { type: "string", maxLength: 200 }, category: { type: "string", maxLength: 200 } },
    additionalProperties: false, description: "Which library preset the project started from (set automatically)." };
  const profile = { type: "object", required: ["leafColor", "coverage"], additionalProperties: false, properties: {
    leafColor: { type: "string", pattern: "^#[0-9a-fA-F]{6}$" },
    leafColors: { type: "array", maxItems: 4, items: { type: "string", pattern: "^#[0-9a-fA-F]{6}$" },
      description: "Per-leaf palette (e.g. autumn); exported as vertex colours." },
    coverage: { type: "number", minimum: 0, maximum: 1, description: "Fraction of leaves shown." },
    leafScale: { type: "number", minimum: 0.2, maximum: 1.5, default: 1 } } };
  properties.form = { enum: Object.keys(forms), default: "woody", description: "Growth form: woody, stem (soft herbaceous stem), or rosette (basal rosette)." };
  properties.inflorescence = { enum: Object.keys(inflorescences), default: "none", description: "Flower arrangement at the shoot tips." };
  properties.crown = { enum: Object.keys(crowns), default: "procedural", description: "Woody crown generator." };
  properties.branchLevels = { type: "array", minItems: 1, maxItems: 4,
    description: "Optional levels for a woody procedural crown, starting with branches on the trunk. At most 16,000 branches across all levels.",
    items: { type: "object", additionalProperties: false, required: Object.keys(branchLevelFields), properties: branchLevelFields } };
  properties.crownShape = { enum: Object.keys(crownShapes), default: "ellipsoid", description: "Space-colonization crown envelope." };
  properties.branchProfile = { enum: Object.keys(branchProfiles), default: "classic",
    description: "Primary branch length profile for procedural woody crowns with branchLevels." };
  properties.trunkFork = { type: "object", additionalProperties: false, required: ["height", "angle"],
    description: "Fork a woody procedural trunk into two leaders when branchLevels is set.",
    properties: { height: { type: "number", minimum: 0.1, maximum: 0.85, description: "Fork height as a fraction of total height." },
      angle: { type: "number", minimum: 5, maximum: 100, description: "Spread between leaders in degrees." } } };
  properties.leafShape = { enum: Object.keys(leafShapes), default: "card", description: "Leaf outline: card or a shaped blade." };
  properties.leafProfile = { type: "array", items: { type: "number", minimum: 0, maximum: 1 }, maxItems: 16, default: [],
    description: "Custom leaf outline half-widths, base to tip (2-16 values, or empty)." };
  properties.phyllotaxis = { enum: Object.keys(phyllotaxes), default: "spiral", description: "Leaf arrangement along shoots." };
  properties.bambooHabit = { enum: Object.keys(bambooHabits), default: "clumping", description: "Bamboo habit." };
  properties.barkStyle = { enum: Object.keys(barkStyles), default: "furrowed", description: "Bark style." };
  properties.cactusShape = { enum: Object.keys(cactusShapes), default: "columnar", description: "Cactus shape." };
  properties.frondType = { enum: Object.keys(frondTypes), default: "pinnate", description: "Palm frond type." };
  properties.flowerShape = { enum: Object.keys(flowerShapes), default: "flat", description: "Flower shape: flat petals or a lofted corolla." };
  properties.fruit = { enum: Object.keys(fruitKinds), default: "none", description: "Fruit kind." };
  properties.season = { enum: [...seasonNames, null], default: null, description: "Selected season; omit for plain foliage." };
  properties.seasons = { type: "object", required: seasonNames, additionalProperties: false,
    properties: Object.fromEntries(seasonNames.map(name => [name, profile])),
    description: "Seasonal foliage table, copied from the preset when applied." };
  properties.images = { type: "object", additionalProperties: false, default: {},
    properties: Object.fromEntries(Object.keys(imageSlots).map(slot => [slot, { type: "string", maxLength: 23000000,
      pattern: "^(data:image/(png|jpeg);base64,[A-Za-z0-9+/]*={0,2}|.*\\.([Pp][Nn][Gg]|[Jj][Pp][Ee]?[Gg]))$",
      description: imageSlots[slot] + ": data URL or .png/.jpg/.jpeg path." }])),
    description: "Imported image textures by slot." };
  properties.textures = { enum: Object.keys(textureModes), default: "none", description: descriptions.textures };
  properties.volumes = { type: "array", maxItems: 32, items: { oneOf: [
    { type: "object", required: ["kind", "min", "max"], additionalProperties: false,
      properties: { kind: { const: "obstacle" }, min: point, max: point } },
    { type: "object", required: ["kind", "min", "max"], additionalProperties: false,
      properties: { kind: { const: "shade" }, min: point, max: point, strength: { type: "number", minimum: 0, maximum: 1, default: 0.5 } } },
    { type: "object", required: ["kind", "min", "max"], additionalProperties: false,
      description: "A neighbouring plant's crown at this plant's maturity, competing for light.",
      properties: { kind: { const: "neighbor" }, min: point, max: point, strength: { type: "number", minimum: 0, maximum: 1, default: 0.7 } } }
  ] }, description: "Axis-aligned boxes; min must be below max on every axis." };
  properties.graph = { type: "object", additionalProperties: false, properties: Object.fromEntries(
    Object.entries(connections).map(([node, sources]) => [node, { enum: Object.keys(sources), default: defaultGraph[node] }])) };
  properties.pruned = { type: "array", items: { type: "string", pattern: segment }, uniqueItems: true };
  properties.drawnBranches = { type: "array", maxItems: 64, description: "Viewport-authored branches in parent-before-child order.",
    items: { type: "object", required: ["id", "parent", "attachment", "radius", "points"], properties: {
      id: { type: "string", pattern: "^drawn-[1-9][0-9]{0,2}$" },
      parent: { type: "string", pattern: segmentOrTrunk },
      attachment: { type: "number", minimum: 0, maximum: 1 },
      radius: { type: "number", minimum: 0.0005, maximum: 2 },
      points: { type: "array", minItems: 1, maxItems: 6, items: {
        type: "array", minItems: 3, maxItems: 3, items: { type: "number", minimum: -300, maximum: 300 }
      } }
    } } };
  properties.prunedAt = { type: "object", propertyNames: { pattern: segment }, additionalProperties: { type: "number", minimum: 0, maximum: 1 },
    description: "Maturity of each pruning cut; a pruned segment without an entry is cut from the start." };
  properties.pinned = { type: "object", propertyNames: { pattern: segment }, additionalProperties: vector };
  properties.spines = { type: "object", propertyNames: { pattern: segmentOrTrunk },
    additionalProperties: { type: "array", minItems: 1, maxItems: 5, items: vector },
    description: "Interior spine node offsets per segment (metres), base to tip; used when spineNodes > 1." };
  properties.bends = { type: "object", propertyNames: { pattern: segmentOrTrunk }, additionalProperties: vector };
  return {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    $id: "https://github.com/opme/plants-3d/schemas/project-v1.json",
    title: "Plants 3D project",
    description: "Editable plant project. Every property is optional; missing values use the defaults.",
    type: "object",
    additionalProperties: false,
    properties
  };
}
