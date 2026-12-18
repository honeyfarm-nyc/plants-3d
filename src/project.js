import { validateVolumes } from "./environment.js";
import { barkStyles, textureModes } from "./textures.js";
export { barkStyles };
import { validImages } from "./images.js";
import { invalid, PlantsError } from "./errors.js";
import { deciduousSeasons, seasonNames, validateSeasons } from "./season.js";

export const materials = {
  barkColor: { label: "Bark color", value: "#88674b" },
  leafColor: { label: "Leaf color", value: "#81aa52" },
  flowerColor: { label: "Flower color", value: "#f2c94c" },
  centerColor: { label: "Flower center color", value: "#7a5a1e" },
  fruitColor: { label: "Fruit color", value: "#c0392b" },
  spineColor: { label: "Spine color", value: "#e6dcc0" },
  mossColor: { label: "Moss color", value: "#6b8a3a" }
};

import { applyPreset as presetOnto } from "./presets.js";
export { categories, presets, speciesRecord } from "./presets.js";

export const fields = {
  seed: { label: "Seed", min: -2147483648, max: 2147483647, value: 42, step: 1 },
  height: { label: "Height (m)", min: 0.01, max: 150, value: 8, step: 0.01 },
  age: { label: "Maturity", min: 0, max: 1, value: 1, step: 0.01 },
  branches: { label: "Branch count", min: 0, max: 200, value: 22, step: 1 },
  spread: { label: "Crown spread", min: 0.1, max: 3, value: 1, step: 0.1 },
  curvature: { label: "Curvature", min: 0, max: 0.45, value: 0.12, step: 0.01 },
  twigs: { label: "Twigs per branch", min: 0, max: 3, value: 3, step: 1 },
  twigDepth: { label: "Twig levels", min: 1, max: 4, value: 1, step: 1 },
  spineNodes: { label: "Spine nodes", min: 1, max: 6, value: 1, step: 1 },
  gnarl: { label: "Gnarl", min: 0, max: 0.5, value: 0, step: 0.01 },
  stemDiameter: { label: "Stem diameter (m)", min: 0.0005, max: 1, value: 0.01, step: 0.0005 },
  leaves: { label: "Leaves per tip", min: 0, max: 256, value: 9, step: 1 },
  leafSize: { label: "Leaf length (m)", min: 0.005, max: 2, value: 0.24, step: 0.005 },
  leafWidth: { label: "Leaf width (× length)", min: 0.01, max: 1.5, value: 0.48, step: 0.01 },
  leafAngle: { label: "Leaf angle (°)", min: 0, max: 90, value: 30, step: 5 },
  flowerSize: { label: "Flower size (m)", min: 0.002, max: 0.6, value: 0.04, step: 0.001 },
  petals: { label: "Petals", min: 0, max: 40, value: 5, step: 1 },
  florets: { label: "Florets", min: 1, max: 300, value: 12, step: 1 },
  floretSpacing: { label: "Floret spacing (m)", min: 0.001, max: 0.3, value: 0.015, step: 0.001 },
  flowerAngle: { label: "Flower angle (°)", min: -90, max: 90, value: 60, step: 5 },
  flowerDepth: { label: "Flower depth (×)", min: 0.2, max: 3, value: 1, step: 0.05 },
  flowerFlare: { label: "Flower flare", min: 0, max: 1, value: 0.5, step: 0.05 },
  stalkLength: { label: "Flower stalk (m)", min: 0, max: 3, value: 0.25, step: 0.005 },
  petiole: { label: "Leaf stalk (× length)", min: 0, max: 1, value: 0, step: 0.05 },
  leafDroop: { label: "Leaf droop", min: -1, max: 1, value: 0, step: 0.05 },
  leafFacing: { label: "Leaf orientation bias", min: 0, max: 1, value: 0, step: 0.05 },
  leafFold: { label: "Leaf fold", min: -1, max: 1, value: 0, step: 0.05 },
  leafThickness: { label: "Leaf thickness (× width)", min: 0, max: 1, value: 0, step: 0.05 },
  serration: { label: "Leaf teeth", min: 0, max: 1, value: 0, step: 0.05 },
  clusters: { label: "Clusters per shoot", min: 1, max: 12, value: 1, step: 1 },
  fruitSize: { label: "Fruit size (m)", min: 0.002, max: 0.5, value: 0.05, step: 0.001 },
  fruitCount: { label: "Fruit per cluster", min: 1, max: 12, value: 1, step: 1 },
  stalks: { label: "Flower stalks", min: 1, max: 32, value: 1, step: 1 },
  weld: { label: "Junction weld", min: 0, max: 1, value: 0, step: 0.05 },
  barkRelief: { label: "Bark relief", min: 0, max: 0.3, value: 0, step: 0.01 },
  knots: { label: "Knots and collars", min: 0, max: 1, value: 0, step: 0.05 },
  moss: { label: "Moss", min: 0, max: 1, value: 0, step: 0.05 },
  frondLength: { label: "Frond length (m)", min: 0.1, max: 12, value: 3, step: 0.05 },
  internodes: { label: "Internodes", min: 2, max: 60, value: 14, step: 1 },
  ribs: { label: "Ribs", min: 0, max: 40, value: 12, step: 1 },
  ribDepth: { label: "Rib depth", min: 0, max: 0.5, value: 0.12, step: 0.01 },
  spineLength: { label: "Spine length (m)", min: 0, max: 0.2, value: 0.03, step: 0.005 },
  rootFlare: { label: "Trunk flare", min: 0, max: 1, value: 0, step: 0.05 },
  roots: { label: "Roots", min: 0, max: 16, value: 0, step: 1 },
  undergroundRoots: { label: "Below-ground roots", min: 0, max: 32, value: 0, step: 1 },
  rootDepth: { label: "Root depth (m)", min: 0.01, max: 20, value: 0.25, step: 0.01 },
  rootSize: { label: "Root thickness (× trunk)", min: 0.1, max: 1.5, value: 0.45, step: 0.05 },
  rootSpread: { label: "Root length", min: 0.1, max: 3, value: 1, step: 0.05 },
  buttress: { label: "Buttress", min: 0, max: 1, value: 0, step: 0.05 },
  attractors: { label: "Crown attractors", min: 50, max: 5000, value: 800, step: 1 },
  crownBase: { label: "Crown base (× height)", min: 0, max: 0.95, value: 0.35, step: 0.05 },
  clump: { label: "Clump width (m)", min: 0.005, max: 3, value: 0.15, step: 0.005 },
  supportDiameter: { label: "Support diameter (m)", min: 0.005, max: 1, value: 0.05, step: 0.005 },
  gravity: { label: "Gravity", min: -1, max: 1, value: 0, step: 0.05 },
  phototropism: { label: "Light seeking", min: 0, max: 1, value: 0, step: 0.05 },
  lightAzimuth: { label: "Light azimuth (°)", min: 0, max: 360, value: 0, step: 5 },
  lightElevation: { label: "Light elevation (°)", min: 0, max: 90, value: 90, step: 5 },
  wall: { label: "Wall at +X (m)", min: 0, max: 150, value: null, step: 0.05 },
  shade: { label: "Shade on +X", min: 0, max: 1, value: 0, step: 0.05 },
  selfShading: { label: "Self-shading", min: 0, max: 1, value: 0, step: 0.05 },
  regrowth: { label: "Regrowth after pruning", min: 0, max: 1, value: 0, step: 0.05 },
  lod: { label: "Level of detail", min: 0, max: 2, value: 0, step: 1 },
  colliders: { label: "Colliders (max)", min: 0, max: 64, value: 0, step: 1 },
  colliderMin: { label: "Collider min thickness (× trunk)", min: 0.02, max: 1, value: 0.25, step: 0.01 },
  barkTileU: { label: "Bark repeats around", min: 0.05, max: 50, value: 1, step: 0.05 },
  barkTileV: { label: "Bark repeats per metre", min: 0.05, max: 50, value: 1, step: 0.05 },
  barkOffsetU: { label: "Bark offset around", min: 0, max: 1, value: 0, step: 0.01 },
  barkOffsetV: { label: "Bark offset along", min: 0, max: 1, value: 0, step: 0.01 }
};

// Growth forms. Woody plants grow a trunk, branches, and twigs; soft stems and rosettes are herbaceous and
// usually authored at centimetre scale (geometry stays in metres).
export const forms = {
  woody: "Woody (tree or shrub)",
  stem: "Soft stem",
  rosette: "Basal rosette",
  grass: "Grass clump",
  fern: "Fern",
  succulent: "Succulent rosette",
  bulb: "Bulb",
  climber: "Climber (vine)",
  palm: "Palm",
  cactus: "Cactus",
  bamboo: "Bamboo"
};

// Flower arrangements. Composite heads (sunflowers, daisies) are one head of ray petals around disc florets.
export const inflorescences = {
  none: "No flowers",
  single: "Single flower",
  spike: "Spike (flowers on the axis)",
  raceme: "Raceme (flowers on stalks)",
  umbel: "Umbel (rays from one point)",
  head: "Composite head"
};

// Leaf outlines. "card" is the classic four-point leaf card; the rest are shaped blades.
export const leafShapes = {
  card: "Card (classic)",
  elliptic: "Elliptic",
  ovate: "Ovate (widest near base)",
  obovate: "Obovate (widest near tip)",
  lanceolate: "Lanceolate (long, tapering)",
  linear: "Linear (strap, grass)",
  needle: "Needle",
  round: "Round",
  cordate: "Cordate (heart)",
  lobed: "Lobed (oak, maple)"
};

// How leaves are arranged along stems and shoots.
export const phyllotaxes = {
  spiral: "Spiral (golden angle)",
  alternate: "Alternate",
  opposite: "Opposite pairs",
  whorled: "Whorls of three"
};

// Woody crown generators and space-colonization envelopes.
export const crowns = { procedural: "Procedural branches", colonization: "Space colonization" };
export const crownShapes = { ellipsoid: "Ellipsoid", cone: "Cone (conifer)", dome: "Dome", column: "Column", vase: "Vase" };
export const branchProfiles = { classic: "Classic", ...crownShapes };

// Flower shapes. flat is open petals; the others loft a corolla (petals fused into a cup, bell, trumpet, or tube)
// with stamens; corona sets a short trumpet among flat petals (daffodil). Composite heads ignore the shape.
// Bamboo habits: culms packed in a tight clump, or spread by running rhizomes.
export const bambooHabits = { clumping: "Clumping", running: "Running" };

// Cactus shapes: tall ribbed columns with arms, ribbed barrels, or chains of flat pads.
export const cactusShapes = { columnar: "Columnar (saguaro)", globular: "Globular (barrel)", pads: "Pads (prickly pear)" };

// Palm fronds: feather (coconut, date) or fan (Washingtonia, Chamaerops).
export const frondTypes = { pinnate: "Feather (pinnate)", fan: "Fan (palmate)" };

export const flowerShapes = {
  flat: "Flat (open petals)",
  cup: "Cup (tulip)",
  bell: "Bell (foxglove, bluebell)",
  trumpet: "Trumpet (lily)",
  tube: "Tube (fuchsia, honeysuckle)",
  corona: "Corona (daffodil)"
};

export const fruitKinds = {
  none: "No fruit",
  round: "Round (apple, cherry, berry)",
  pod: "Pod (bean, pea)",
  cone: "Cone (pine, spruce)"
};

// Settings in metres that Studio shows in centimetres for herbaceous forms.
export const centimetreFields = ["height", "stemDiameter", "leafSize", "flowerSize", "floretSpacing", "stalkLength", "fruitSize",
  "clump", "supportDiameter"];

// Settings that only affect herbaceous forms.
export const herbaceousFields = ["stemDiameter", "leafAngle"];

// Settings that only apply to particular growth forms; Studio hides them for other forms.
export const formFields = { bambooHabit: ["bamboo"], internodes: ["bamboo"], cactusShape: ["cactus"], ribs: ["cactus"], ribDepth: ["cactus"], spineLength: ["cactus"], spineColor: ["cactus"], frondType: ["palm"], frondLength: ["palm"], rootFlare: ["woody"], roots: ["woody"], rootSize: ["woody"], rootSpread: ["woody"], buttress: ["woody"], crown: ["woody"], crownShape: ["woody"], attractors: ["woody"], crownBase: ["woody"], clump: ["grass", "bamboo"], supportDiameter: ["climber"], barkRelief: ["woody", "palm"], knots: ["woody"], moss: ["woody", "palm"], mossColor: ["woody", "palm"], stalks: ["rosette", "succulent", "bulb", "grass"] };

export const connections = {
  branches: { trunk: "Trunk", none: "Disconnected" },
  twigs: { branches: "Branches", trunk: "Trunk", none: "Disconnected" },
  leaves: { tips: "Terminal shoots", branches: "Branches", twigs: "Twigs", trunk: "Trunk", all: "Every shoot", none: "Disconnected" }
};

export const defaultGraph = Object.freeze({ branches: "trunk", twigs: "branches", leaves: "tips" });

// Leaf sources each growth form can use, default first. Rosettes, succulents, bulbs, and grasses grow leaves from
// their crown (the trunk); ferns carry leaflets on their fronds (branches); stems and climbers take any source.
// The Leaves source after switching growth form: a source left at the old form's default follows the new form's
// default, and one the new form cannot use falls back to it; a chosen source the new form supports is kept.
export function leafSourceAfter(previousForm, form, leaves) {
  const sources = leafSources(form);
  return leaves === leafSources(previousForm)[0] || !sources.includes(leaves) ? sources[0] : leaves;
}

export function leafSources(form) {
  if (["rosette", "succulent", "bulb", "grass"].includes(form)) return ["trunk", "all", "none"];
  if (form === "fern" || form === "palm") return ["branches", "all", "none"];
  if (form === "bamboo") return ["twigs", "none"];
  if (form === "stem" || form === "climber") return ["all", "tips", "branches", "twigs", "trunk", "none"];
  return ["tips", "branches", "twigs", "trunk", "all", "none"];
}

export const stages = [
  { name: "Trunk", fields: ["seed", "form", "height", "age", "stemDiameter", "clump", "supportDiameter", "frondType", "frondLength", "cactusShape", "ribs", "ribDepth", "spineLength", "spineColor", "bambooHabit", "internodes", "barkStyle", "barkRelief", "knots", "moss", "mossColor"] },
  { name: "Roots", fields: ["rootFlare", "roots", "rootSize", "rootSpread", "buttress", "undergroundRoots", "rootDepth"] },
  { id: "branches", name: "Branches", fields: ["crown", "crownShape", "branchProfile", "attractors", "crownBase", "weld", "branches", "spread", "curvature", "spineNodes", "gnarl", "gravity", "phototropism", "lightAzimuth", "lightElevation", "wall", "shade", "selfShading", "regrowth"] },
  { id: "twigs", name: "Twigs", fields: ["twigs", "twigDepth"] },
  { id: "leaves", name: "Leaves", fields: ["leaves", "leafSize", "leafWidth", "leafAngle", "leafFacing", "leafShape", "leafProfile", "petiole", "leafDroop", "leafFold", "leafThickness", "serration", "phyllotaxis", "season"] },
  { name: "Flowers", fields: ["inflorescence", "flowerShape", "flowerDepth", "flowerFlare", "flowerSize", "petals", "florets", "floretSpacing", "flowerAngle", "stalkLength", "stalks", "clusters", "flowerColor", "centerColor", "fruit", "fruitSize", "fruitCount", "fruitColor"] },
  { name: "Output", fields: ["lod", "colliders", "colliderMin", "barkColor", "leafColor", "textures", "images", "barkTileU", "barkTileV", "barkOffsetU", "barkOffsetV"] }
];

// Twig numbers above 3 and levels below 4 come from space-colonization crowns. Regrowth shoots sprout from pruning
// cuts: "branch-2/regrowth-1" replaces the cut "branch-2".
export const segmentId = /^(?:root-[1-9][0-9]?|(?:branch|drawn)-[1-9][0-9]{0,2}(?:\/(?:twig-[1-9][0-9]{0,2}|regrowth-[12])){0,12}|trunk(?:\/(?:twig-[1-9][0-9]{0,2}|regrowth-[12])){1,12})$/;

// Modelling settings a preset owns. Applying a preset resets them to their defaults before applying its own,
// so nothing carries over from the previous plant (a birch after an ivy is a tree, not a climber). The seed,
// maturity, level of detail, textures (mode, images, bark tiling), season, and scene edits (volumes, pruning, pins, bends) are kept.
// Bark tiling belongs with the imported images and texture mode, so presets keep it.
const barkTiling = ["barkTileU", "barkTileV", "barkOffsetU", "barkOffsetV"];
const presetOwned = ["form", "inflorescence", "flowerShape", "frondType", "cactusShape", "bambooHabit", "barkStyle", "leafShape", "phyllotaxis", "fruit", "leafProfile", "graph",
  ...Object.keys(fields).filter(key => !["seed", "age", "lod", ...barkTiling].includes(key)), ...Object.keys(materials)];

export function applyPreset(state, id) {
  const { branchLevels, branchProfile, trunkFork, ...base } = state;
  const empty = { graph: {}, leafProfile: [] };
  const defaults = Object.fromEntries(presetOwned.map(key => [key, key in fields ? fields[key].value
    : key in materials ? materials[key].value : empty[key]]));
  return presetOnto({ ...base, ...defaults }, id);
}

export const branchLevelFields = {
  count: { type: "integer", minimum: 0, maximum: 200, description: "Branches per parent stem." },
  length: { type: "number", minimum: 0, maximum: 2, description: "Maximum branch length as a fraction of its parent." },
  angle: { type: "number", minimum: 0, maximum: 180, description: "Departure angle from the parent tangent, in degrees." },
  rotation: { type: "number", minimum: -360, maximum: 360, description: "Azimuth step between siblings, in degrees." },
  curvature: { type: "number", minimum: -120, maximum: 120, description: "Total turn in degrees. Positive curves toward the parent tangent." },
  taper: { type: "number", minimum: 0, maximum: 1, description: "Fraction of base radius lost at the tip." }
};

function validateBranchLevels(levels, forked) {
  if (!Array.isArray(levels) || !levels.length || levels.length > 4) {
    throw invalid("branchLevels", "Expected 1–4 branch levels");
  }
  let stems = forked ? 2 : 1;
  let total = forked ? 2 : 0;
  return Array.from(levels, (level, index) => {
    const path = "branchLevels." + index;
    if (!record(level)) throw invalid(path, "Expected a branch level object");
    for (const key of Object.keys(level)) {
      if (!Object.hasOwn(branchLevelFields, key)) throw invalid(path + "." + key, "Unknown branch level field");
    }
    const normalized = {};
    for (const [key, { type, minimum, maximum }] of Object.entries(branchLevelFields)) {
      const value = level[key];
      if (!Number.isFinite(value) || value < minimum || value > maximum ||
          (type === "integer" && !Number.isInteger(value))) {
        throw invalid(path + "." + key, `Expected ${type === "integer" ? "an integer" : "a number"} between ${minimum} and ${maximum}`);
      }
      normalized[key] = value;
    }
    stems *= normalized.count;
    total += stems;
    if (total > 16000) throw invalid(path + ".count", "Branch levels can generate at most 16,000 branches");
    return normalized;
  });
}

export function project(data = {}) {
  if (!record(data)) throw new PlantsError("INVALID_PROJECT", "Expected a Plants 3D project object");
  if (Object.hasOwn(data, "version") && data.version !== 1) throw invalid("version", "Unsupported project version", [1]);
  const result = { version: 1 };
  const form = data.form ?? "woody";
  if (!Object.hasOwn(forms, form)) throw invalid("form", "Unknown growth form " + form, Object.keys(forms));
  result.form = form;
  if (Object.hasOwn(data, "branchLevels")) {
    result.branchLevels = validateBranchLevels(data.branchLevels, Object.hasOwn(data, "trunkFork"));
  }
  if (Object.hasOwn(data, "trunkFork")) {
    const fork = data.trunkFork;
    if (!result.branchLevels) throw invalid("trunkFork", "A trunk fork requires branchLevels");
    if (!record(fork) || Object.keys(fork).some(key => key !== "height" && key !== "angle")) {
      throw invalid("trunkFork", "Expected a trunk fork with height and angle");
    }
    if (!Number.isFinite(fork.height) || fork.height < 0.1 || fork.height > 0.85) {
      throw invalid("trunkFork.height", "Fork height must be between 0.1 and 0.85 of the trunk height");
    }
    if (!Number.isFinite(fork.angle) || fork.angle < 5 || fork.angle > 100) {
      throw invalid("trunkFork.angle", "Fork angle must be between 5 and 100 degrees");
    }
    result.trunkFork = { height: fork.height, angle: fork.angle };
  }
  if (Object.hasOwn(data, "branchProfile")) {
    if (!Object.hasOwn(branchProfiles, data.branchProfile)) {
      throw invalid("branchProfile", "Unknown branch profile " + data.branchProfile, Object.keys(branchProfiles));
    }
    result.branchProfile = data.branchProfile;
  }
  const inflorescence = data.inflorescence ?? "none";
  if (!Object.hasOwn(inflorescences, inflorescence)) {
    throw invalid("inflorescence", "Unknown inflorescence " + inflorescence, Object.keys(inflorescences));
  }
  result.inflorescence = inflorescence;
  for (const [key, table, fallback] of [["crown", crowns, "procedural"], ["crownShape", crownShapes, "ellipsoid"], ["leafShape", leafShapes, "card"], ["phyllotaxis", phyllotaxes, "spiral"], ["fruit", fruitKinds, "none"], ["flowerShape", flowerShapes, "flat"], ["frondType", frondTypes, "pinnate"], ["cactusShape", cactusShapes, "columnar"], ["bambooHabit", bambooHabits, "clumping"], ["barkStyle", barkStyles, "furrowed"]]) {
    const value = data[key] ?? fallback;
    if (!Object.hasOwn(table, value)) throw invalid(key, "Unknown " + key + " " + value, Object.keys(table));
    result[key] = value;
  }
  const profile = data.leafProfile ?? [];
  if (!Array.isArray(profile) || profile.length === 1 || profile.length > 16 ||
      !profile.every(value => Number.isFinite(value) && value >= 0 && value <= 1)) {
    throw invalid("leafProfile", "leafProfile must be 2-16 half-widths between 0 and 1, base to tip (or empty)");
  }
  result.leafProfile = [...profile];
  for (const [key, spec] of Object.entries(fields)) {
    const value = Object.hasOwn(data, key) ? data[key] : spec.value;
    if (key === "wall" && value === null) {
      result[key] = null;
      continue;
    }
    if (!Number.isFinite(value) || value < spec.min || value > spec.max ||
        (spec.step === 1 && !Number.isInteger(value))) {
      throw invalid(key, spec.label + " must be between " + spec.min + " and " + spec.max);
    }
    result[key] = value;
  }
  for (const [key, spec] of Object.entries(materials)) {
    const value = Object.hasOwn(data, key) ? data[key] : spec.value;
    if (typeof value !== "string" || !/^#[0-9a-f]{6}$/i.test(value)) {
      throw invalid(key, spec.label + " must use #RRGGBB");
    }
    result[key] = value.toLowerCase();
  }
  const textures = Object.hasOwn(data, "textures") ? data.textures : "none";
  if (!Object.hasOwn(textureModes, textures)) throw invalid("textures", "Textures must be none or procedural", Object.keys(textureModes));
  result.textures = textures;
  result.images = validImages(Object.hasOwn(data, "images") ? data.images : {});
  result.volumes = validateVolumes(Object.hasOwn(data, "volumes") ? data.volumes : []);
  const graph = Object.hasOwn(data, "graph") ? data.graph : {};
  if (!record(graph)) throw invalid("graph", "Expected a graph object");
  for (const [node, input] of Object.entries(graph)) {
    if (!Object.hasOwn(connections, node) || typeof input !== "string" ||
        !Object.hasOwn(connections[node], input)) {
      throw invalid("graph." + node, "Invalid graph connection for " + node,
        Object.hasOwn(connections, node) ? Object.keys(connections[node]) : Object.keys(connections));
    }
  }
  const sources = leafSources(result.form);
  if (graph.leaves !== undefined && !sources.includes(graph.leaves)) {
    throw invalid("graph.leaves", "A " + result.form + " grows leaves from " + sources.join(", "), sources);
  }
  result.graph = { ...defaultGraph, leaves: sources[0], ...graph };
  const pruned = data.pruned ?? [];
  if (!Array.isArray(pruned) || !pruned.every(id => typeof id === "string" && segmentId.test(id))) {
    throw invalid("pruned", "Invalid pruned branch IDs");
  }
  result.pruned = [...new Set(pruned)];
  // When each cut was made (maturity 0-1). A pruned segment grows normally until then; without an entry it is
  // cut from the start. Entries for segments that are not pruned are dropped.
  const prunedAt = data.prunedAt ?? {};
  if (typeof prunedAt !== "object" || Array.isArray(prunedAt) ||
      !Object.entries(prunedAt).every(([id, at]) => segmentId.test(id) && Number.isFinite(at) && at >= 0 && at <= 1)) {
    throw invalid("prunedAt", "prunedAt maps pruned segment IDs to the maturity (0-1) of the cut");
  }
  result.prunedAt = Object.fromEntries(Object.entries(prunedAt).filter(([id]) => result.pruned.includes(id)));
  result.pinned = editVectors(data.pinned ?? {}, false);
  result.bends = editVectors(Object.hasOwn(data, "bends") ? data.bends : {}, true);
  result.spines = spineNodes(Object.hasOwn(data, "spines") ? data.spines : {});
  if (Object.hasOwn(data, "drawnBranches")) result.drawnBranches = drawnBranches(data.drawnBranches);
  if (data.species !== undefined && data.species !== null) result.species = speciesInfo(data.species);
  // Season is optional: without one the project keeps its plain leaf colour and full foliage.
  const season = data.season ?? null;
  if (season !== null && !seasonNames.includes(season)) throw invalid("season", "Unknown season " + season, seasonNames);
  if (data.seasons !== undefined && data.seasons !== null) result.seasons = validateSeasons(data.seasons);
  if (season !== null) {
    result.season = season;
    result.seasons ??= deciduousSeasons(result.leafColor);
  }
  return result;
}

function drawnBranches(branches) {
  if (!Array.isArray(branches) || branches.length > 64) throw invalid("drawnBranches", "Expected up to 64 drawn branches");
  const ids = new Set();
  return branches.map((item, i) => {
    const field = "drawnBranches." + i;
    if (!record(item) || !/^drawn-[1-9][0-9]{0,2}$/.test(item.id) || ids.has(item.id)) {
      throw invalid(field + ".id", "Expected a unique drawn branch ID");
    }
    const { id, parent, attachment, radius, points } = item;
    if (typeof parent !== "string" || (parent !== "trunk" && !segmentId.test(parent)) ||
        parent.startsWith("root-") || (parent.startsWith("drawn-") && !ids.has(parent.split("/")[0]))) {
      throw invalid(field + ".parent", "Expected a trunk, generated branch or earlier drawn branch");
    }
    if (!Number.isFinite(attachment) || attachment < 0 || attachment > 1) throw invalid(field + ".attachment", "Expected a fraction from 0 to 1");
    if (!Number.isFinite(radius) || radius < 0.0005 || radius > 2) throw invalid(field + ".radius", "Expected 0.0005 to 2 metres");
    if (!Array.isArray(points) || points.length < 1 || points.length > 6 ||
        !points.every(point => Array.isArray(point) && point.length === 3 && point.every(n => Number.isFinite(n) && Math.abs(n) <= 300)) ||
        Math.hypot(...points.at(-1)) < 1e-6) {
      throw invalid(field + ".points", "Expected 1–6 stroke offsets in metres with a distinct endpoint");
    }
    ids.add(id);
    return { id, parent, attachment, radius, points: points.map(point => [...point]) };
  });
}

function editVectors(values, bend) {
  const label = bend ? "bend" : "pin";
  if (!record(values)) throw invalid(bend ? "bends" : "pinned", "Invalid " + label + " map");
  return Object.fromEntries(Object.entries(values).map(([id, vector]) => {
    if (!(segmentId.test(id) || (bend && id === "trunk")) ||
        !Array.isArray(vector) || vector.length !== 3 ||
        !vector.every(n => Number.isFinite(n) && Math.abs(n) <= 300) ||
        (!bend && Math.hypot(...vector) < 0.000001)) throw invalid((bend ? "bends." : "pinned.") + id, "Invalid " + label + " for " + id);
    return [id, [...vector]];
  }));
}

function spineNodes(values) {
  if (!record(values)) throw invalid("spines", "Invalid spine map");
  return Object.fromEntries(Object.entries(values).map(([id, nodes]) => {
    if (!(segmentId.test(id) || id === "trunk") || !Array.isArray(nodes) || nodes.length < 1 || nodes.length > 5 ||
        !nodes.every(vector => Array.isArray(vector) && vector.length === 3 &&
          vector.every(n => Number.isFinite(n) && Math.abs(n) <= 300))) {
      throw invalid("spines." + id, "Invalid spine nodes for " + id + "; use 1-5 [x, y, z] offsets in metres");
    }
    return [id, nodes.map(vector => [...vector])];
  }));
}

// Provenance: which library preset (and version) the project started from. Free-form beyond `preset`.
function speciesInfo(value) {
  const text = key => value[key] === undefined || (typeof value[key] === "string" && value[key].length <= 200);
  if (!record(value) || typeof value.preset !== "string" || !/^[a-z0-9-]{1,64}$/.test(value.preset) ||
      !["name", "scientificName", "category"].every(text) ||
      !(value.presetVersion === undefined || Number.isInteger(value.presetVersion))) {
    throw invalid("species", "species must be { preset, presetVersion?, name?, scientificName?, category? }");
  }
  const result = { preset: value.preset };
  for (const key of ["presetVersion", "name", "scientificName", "category"]) if (value[key] !== undefined) result[key] = value[key];
  return result;
}

function record(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
