// Species library. Each preset is an artistic starting point, not a botanical model.
// Bump `version` when a preset's settings change so saved projects can tell which version they came from.

import { deciduousSeasons, evergreenSeasons } from "./season.js";

export const categories = {
  tree: "Trees",
  shrub: "Shrubs",
  flower: "Flowers",
  "small-plant": "Small plants"
};

const species = [
  {
    id: "silver-birch", category: "tree", label: "Silver birch", scientificName: "Betula pendula", version: 1,
    description: "Slender, light crown with pale bark and small leaves.",
    settings: { height: 13, branches: 30, spread: 0.86, curvature: 0.21, twigs: 3, leaves: 12, leafSize: 0.11,
      barkColor: "#cdc6b3", leafColor: "#91af56" }
  },
  {
    id: "english-oak", category: "tree", label: "English oak", scientificName: "Quercus robur", version: 1,
    description: "Broad, spreading crown on a stout trunk with crooked limbs.",
    settings: { graph: { leaves: "twigs" }, height: 16, branches: 26, spread: 2.1, curvature: 0.3, twigs: 3, twigDepth: 2, spineNodes: 4, gnarl: 0.13,
      gravity: 0.1, leaves: 14, leafSize: 0.2, barkColor: "#5e4a39", leafColor: "#5f7f34" }
  },
  {
    id: "sugar-maple", category: "tree", label: "Sugar maple", scientificName: "Acer saccharum", version: 1,
    description: "Dense, rounded crown with upswept branches and large leaves.",
    settings: { graph: { leaves: "twigs" }, height: 15, branches: 34, spread: 1.5, curvature: 0.18, twigs: 3, twigDepth: 2, spineNodes: 2, gnarl: 0.06,
      gravity: -0.15, leaves: 12, leafSize: 0.26, barkColor: "#6b5a4a", leafColor: "#6e9a3c" }
  },
  {
    id: "weeping-willow", category: "tree", label: "Weeping willow", scientificName: "Salix babylonica", version: 1,
    description: "Arching branches with long, hanging twigs and narrow leaves.",
    settings: { graph: { leaves: "twigs" }, height: 12, branches: 28, spread: 1.7, curvature: 0.25, twigs: 3, twigDepth: 2, spineNodes: 3, gnarl: 0.05,
      gravity: 0.75, leaves: 16, leafSize: 0.16, barkColor: "#6a5d48", leafColor: "#9ab85a" }
  },
  {
    id: "lombardy-poplar", category: "tree", label: "Lombardy poplar", scientificName: "Populus nigra 'Italica'", version: 1,
    description: "Tall, narrow column of upright branches.",
    settings: { graph: { leaves: "twigs" }, height: 22, branches: 46, spread: 0.75, curvature: 0.08, twigs: 2, twigDepth: 2,
      gravity: -0.45, leaves: 12, leafSize: 0.14, barkColor: "#7a7065", leafColor: "#6f9643" }
  },
  {
    id: "norway-spruce", category: "tree", label: "Norway spruce", scientificName: "Picea abies", version: 1,
    description: "Conical conifer with drooping side branches and dense, short needles.",
    settings: { height: 20, branches: 60, spread: 0.95, curvature: 0.1, twigs: 3, twigDepth: 1,
      gravity: 0.35, leaves: 16, leafSize: 0.09, barkColor: "#5a4636", leafColor: "#2f5a37" }
  },
  {
    id: "scots-pine", category: "tree", label: "Scots pine", scientificName: "Pinus sylvestris", version: 1,
    description: "Tall bare trunk with an irregular, flat-topped crown of twisted limbs.",
    settings: { height: 18, branches: 18, spread: 1.3, curvature: 0.28, twigs: 3, twigDepth: 2, spineNodes: 4, gnarl: 0.14,
      gravity: -0.1, leaves: 16, leafSize: 0.12, barkColor: "#9a5c3a", leafColor: "#466b3f" }
  },
  {
    id: "apple-tree", category: "tree", label: "Apple tree", scientificName: "Malus domestica", version: 1,
    description: "Small orchard tree with a low, open, spreading crown.",
    settings: { graph: { leaves: "twigs" }, height: 5, branches: 16, spread: 2, curvature: 0.32, twigs: 3, twigDepth: 2, spineNodes: 3, gnarl: 0.15,
      gravity: 0.15, leaves: 12, leafSize: 0.16, barkColor: "#6d5845", leafColor: "#6c9440" }
  },
  {
    id: "windswept-pine", category: "tree", label: "Windswept pine", scientificName: "Pinus thunbergii", version: 1,
    description: "Coastal pine leaning toward the light with gnarled, swept limbs.",
    settings: { height: 9, branches: 16, spread: 1.6, curvature: 0.3, twigs: 3, twigDepth: 2, spineNodes: 5, gnarl: 0.25,
      phototropism: 0.85, lightAzimuth: 0, lightElevation: 20, leaves: 14, leafSize: 0.12,
      barkColor: "#4f4339", leafColor: "#3f6a3a" }
  },
  {
    id: "boxwood", category: "shrub", label: "Boxwood", scientificName: "Buxus sempervirens", version: 1,
    description: "Compact, dense evergreen shrub with tiny leaves.",
    settings: { graph: { leaves: "twigs" }, height: 1.2, branches: 30, spread: 2.4, curvature: 0.2, twigs: 3, twigDepth: 2,
      gravity: -0.2, leaves: 16, leafSize: 0.06, barkColor: "#6b5b49", leafColor: "#3f6b32" }
  },
  {
    id: "rhododendron", category: "shrub", label: "Rhododendron", scientificName: "Rhododendron ponticum", version: 1,
    description: "Rounded flowering shrub with large, leathery leaves.",
    settings: { graph: { leaves: "twigs" }, height: 2.5, branches: 22, spread: 2.6, curvature: 0.28, twigs: 3, twigDepth: 1, spineNodes: 3, gnarl: 0.12,
      leaves: 10, leafSize: 0.2, barkColor: "#5d4c3e", leafColor: "#36602f" }
  },
  {
    id: "sweet-basil", category: "small-plant", label: "Sweet basil", scientificName: "Ocimum basilicum", version: 1,
    description: "Bushy herb on a soft green stem with paired side shoots and broad, glossy leaves.",
    settings: { form: "stem", graph: { twigs: "none" }, height: 0.4, stemDiameter: 0.007, branches: 6, spread: 1.4, curvature: 0.12,
      leaves: 8, leafSize: 0.06, leafWidth: 0.62, leafAngle: 25, barkColor: "#6f8f3a", leafColor: "#4f8a2f" }
  },
  {
    id: "romaine-lettuce", category: "small-plant", label: "Romaine lettuce", scientificName: "Lactuca sativa var. longifolia", version: 1,
    description: "Upright head of long, crisp leaves rising from a short crown.",
    settings: { form: "rosette", height: 0.04, stemDiameter: 0.03, leaves: 28, leafSize: 0.25, leafWidth: 0.45, leafAngle: 55,
      barkColor: "#c9d79a", leafColor: "#7fb24a" }
  },
  {
    id: "hosta", category: "small-plant", label: "Hosta", scientificName: "Hosta sieboldiana", version: 1,
    description: "Low, spreading clump of large, broad, blue-green leaves.",
    settings: { form: "rosette", height: 0.03, stemDiameter: 0.025, leaves: 20, leafSize: 0.32, leafWidth: 0.75, leafAngle: 30,
      barkColor: "#a6b98a", leafColor: "#4e7f5c" }
  },
  {
    id: "common-dandelion", category: "small-plant", label: "Common dandelion", scientificName: "Taraxacum officinale", version: 1,
    description: "Flat basal rosette of narrow leaves pressed close to the ground.",
    settings: { form: "rosette", height: 0.015, stemDiameter: 0.01, leaves: 18, leafSize: 0.18, leafWidth: 0.22, leafAngle: 12,
      barkColor: "#b7c48a", leafColor: "#5e9a3a" }
  }
];

// Seasonal foliage per preset: conifers and boxwood/rhododendron are evergreen; the rest are deciduous.
const evergreen = new Set(["norway-spruce", "scots-pine", "windswept-pine", "boxwood", "rhododendron"]);
const autumn = {
  "silver-birch": ["#e0b93a", "#d4a52c", "#c8962b"],
  "english-oak": ["#9c6a2c", "#7d5527", "#b0813a"],
  "sugar-maple": ["#d9432b", "#e8792c", "#f2b134", "#c22f2a"],
  "weeping-willow": ["#d8c45a", "#c7b04a", "#e3d27a"],
  "lombardy-poplar": ["#e8c53a", "#d9b23a"],
  "apple-tree": ["#c99a3a", "#b2722f", "#8f8a3a"]
};
for (const preset of species) {
  preset.seasons = evergreen.has(preset.id) ? evergreenSeasons(preset.settings.leafColor)
    : deciduousSeasons(preset.settings.leafColor, autumn[preset.id]);
}

export const presets = Object.fromEntries(species.map(({ id, ...preset }) => [id, preset]));

// Records which preset (and version) a project started from. Kept when the project is edited.
export function speciesRecord(id) {
  const preset = presets[id];
  return { preset: id, presetVersion: preset.version, name: preset.label, scientificName: preset.scientificName,
    category: preset.category };
}

export function applyPreset(state, id) {
  return { ...state, ...presets[id].settings, seasons: presets[id].seasons, species: speciesRecord(id) };
}
