// Species library. Each preset is an artistic starting point, not a botanical model.
// Bump `version` when a preset's settings change so saved projects can tell which version they came from.

import { deciduousSeasons, evergreenSeasons } from "./season.js";

export const categories = {
  tree: "Trees",
  shrub: "Shrubs",
  flower: "Flowers",
  "small-plant": "Small plants",
  grass: "Grasses",
  climber: "Climbers",
  cactus: "Cacti"
};

const species = [
  {
    id: "silver-birch", category: "tree", label: "Silver birch", scientificName: "Betula pendula", version: 2,
    description: "Slender, light crown with pale bark and small leaves.",
    settings: { height: 13, branches: 30, spread: 0.86, curvature: 0.21, twigs: 3, leaves: 12, leafSize: 0.11,
      barkStyle: "smooth", barkRelief: 0.04, knots: 0.3, barkColor: "#cdc6b3", leafColor: "#91af56" }
  },
  {
    id: "english-oak", category: "tree", label: "English oak", scientificName: "Quercus robur", version: 3,
    description: "Broad, spreading crown on a stout, flared trunk with crooked limbs and surface roots.",
    settings: { graph: { leaves: "twigs" }, height: 16, branches: 26, spread: 2.1, curvature: 0.3, twigs: 3, twigDepth: 2, spineNodes: 4, gnarl: 0.13,
      gravity: 0.1, leaves: 14, leafSize: 0.2, rootFlare: 0.5, roots: 6, rootSize: 0.4, barkStyle: "furrowed", barkRelief: 0.18,
      knots: 0.6, moss: 0.3, barkColor: "#5e4a39", leafColor: "#5f7f34" }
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
    id: "norway-spruce", category: "tree", label: "Norway spruce", scientificName: "Picea abies", version: 2,
    description: "Conical conifer with drooping side branches, dense short needles, and long hanging cones.",
    settings: { height: 20, branches: 60, spread: 0.95, curvature: 0.1, twigs: 3, twigDepth: 1,
      gravity: 0.35, leaves: 16, leafSize: 0.09, barkColor: "#5a4636", leafColor: "#2f5a37",
      fruit: "cone", fruitSize: 0.12, fruitColor: "#6b4a2b" }
  },
  {
    id: "scots-pine", category: "tree", label: "Scots pine", scientificName: "Pinus sylvestris", version: 3,
    description: "Tall bare trunk with an irregular, flat-topped crown of twisted limbs and small cones.",
    settings: { height: 18, branches: 18, spread: 1.3, curvature: 0.28, twigs: 3, twigDepth: 2, spineNodes: 4, gnarl: 0.14,
      gravity: -0.1, leaves: 16, leafSize: 0.12, barkStyle: "plated", barkRelief: 0.2, knots: 0.4, barkColor: "#9a5c3a", leafColor: "#466b3f",
      fruit: "cone", fruitSize: 0.05, fruitColor: "#7a5a3a" }
  },
  {
    id: "apple-tree", category: "tree", label: "Apple tree", scientificName: "Malus domestica", version: 2,
    description: "Small orchard tree with a low, open, spreading crown, oval leaves, and red apples.",
    settings: { graph: { leaves: "twigs" }, height: 5, branches: 16, spread: 2, curvature: 0.32, twigs: 3, twigDepth: 2, spineNodes: 3, gnarl: 0.15,
      gravity: 0.15, leaves: 7, leafSize: 0.18, barkColor: "#6d5845", leafColor: "#6c9440",
      leafShape: "ovate", petiole: 0.15, leafDroop: 0.2, fruit: "round", fruitSize: 0.07, fruitCount: 2, fruitColor: "#c0392b" }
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
    id: "rhododendron", category: "shrub", label: "Rhododendron", scientificName: "Rhododendron ponticum", version: 2,
    description: "Rounded flowering shrub with large, leathery leaves and rounded trusses of mauve flowers.",
    settings: { graph: { leaves: "twigs" }, height: 2.5, branches: 22, spread: 2.6, curvature: 0.28, twigs: 3, twigDepth: 1, spineNodes: 3, gnarl: 0.12,
      leaves: 10, leafSize: 0.2, barkColor: "#5d4c3e", leafColor: "#36602f",
      inflorescence: "umbel", florets: 6, floretSpacing: 0.02, flowerSize: 0.05, petals: 5, flowerAngle: 50,
      flowerColor: "#b55a9c", centerColor: "#e9c6dc" }
  },
  {
    id: "common-sunflower", category: "flower", label: "Common sunflower", scientificName: "Helianthus annuus", version: 2,
    description: "Tall single stem with broad leaves and one large, sideways-facing composite head.",
    settings: { form: "stem", graph: { twigs: "none" }, height: 1.8, stemDiameter: 0.03, branches: 0, leaves: 16, leafSize: 0.22,
      leafWidth: 0.8, leafAngle: 15, inflorescence: "head", flowerSize: 0.3, petals: 26, florets: 250, flowerAngle: 15,
      barkColor: "#6f8f3a", leafColor: "#4f7f2f", flowerColor: "#f5c518", centerColor: "#4a2f12",
      leafShape: "cordate", petiole: 0.3, serration: 0.2, leafDroop: 0.2 }
  },
  {
    id: "oxeye-daisy", category: "flower", label: "Oxeye daisy", scientificName: "Leucanthemum vulgare", version: 2,
    description: "Slender branching stems topped by white-rayed daisies with yellow centres.",
    settings: { form: "stem", graph: { twigs: "none" }, height: 0.6, stemDiameter: 0.004, branches: 4, spread: 0.9, leaves: 5,
      leafSize: 0.05, leafWidth: 0.3, inflorescence: "head", flowerSize: 0.05, petals: 22, florets: 60, flowerAngle: 75,
      barkColor: "#6f8f3a", leafColor: "#4f8a35", flowerColor: "#fbfbf4", centerColor: "#f0c419",
      leafShape: "obovate", serration: 0.5 }
  },
  {
    id: "common-foxglove", category: "flower", label: "Common foxglove", scientificName: "Digitalis purpurea", version: 3,
    description: "Leafy rosette sending up a tall raceme of nodding purple bells.",
    settings: { form: "rosette", height: 0.03, stemDiameter: 0.03, leaves: 20, leafSize: 0.25, leafWidth: 0.4, leafAngle: 25,
      inflorescence: "raceme", florets: 22, floretSpacing: 0.025, flowerSize: 0.03, petals: 5, flowerAngle: -45, stalkLength: 0.9,
      flowerShape: "bell", flowerDepth: 1.1, flowerFlare: 0.3,
      barkColor: "#6a7f45", leafColor: "#5b7f3e", flowerColor: "#b65fa8", centerColor: "#f3e4ef",
      leafShape: "lanceolate", serration: 0.2 }
  },
  {
    id: "giant-allium", category: "flower", label: "Giant allium", scientificName: "Allium giganteum", version: 2,
    description: "Strap-leaved bulb with a tall bare stalk and a round umbel of small violet stars.",
    settings: { form: "rosette", height: 0.02, stemDiameter: 0.02, leaves: 8, leafSize: 0.35, leafWidth: 0.15, leafAngle: 45,
      inflorescence: "umbel", florets: 80, floretSpacing: 0.03, flowerSize: 0.012, petals: 6, flowerAngle: 60, stalkLength: 1.2,
      barkColor: "#6a8550", leafColor: "#5c8a4a", flowerColor: "#9c5fd0", centerColor: "#6c3c9a",
      leafShape: "linear", leafDroop: 0.4 }
  },
  {
    id: "english-lavender", category: "flower", label: "English lavender", scientificName: "Lavandula angustifolia", version: 2,
    description: "Clump of upright grey-green shoots, each ending in a slim spike of purple flowers.",
    settings: { form: "stem", graph: { twigs: "none" }, height: 0.5, stemDiameter: 0.004, branches: 10, spread: 0.7, gravity: -0.4,
      leaves: 8, leafSize: 0.04, leafWidth: 0.15, leafAngle: 40, inflorescence: "spike", florets: 16, floretSpacing: 0.004,
      flowerSize: 0.008, petals: 4, flowerAngle: 30, barkColor: "#7f8f6a", leafColor: "#8fa38a", flowerColor: "#7d6bc4", centerColor: "#5a4a9a",
      leafShape: "linear", phyllotaxis: "opposite" }
  },
  {
    id: "european-beech", category: "tree", label: "European beech", scientificName: "Fagus sylvatica", version: 1,
    description: "Broad, rounded crown of smooth grey limbs, grown by space colonization with welded branch junctions.",
    settings: { crown: "colonization", crownShape: "ellipsoid", crownBase: 0.25, height: 14, spread: 1.25, attractors: 2500,
      weld: 0.5, leaves: 20, leafSize: 0.4, barkColor: "#8c8a84", leafColor: "#5f8f3f" }
  },
  {
    id: "coconut-palm", category: "tree", label: "Coconut palm", scientificName: "Cocos nucifera", version: 1,
    description: "Slender, leaning trunk under a crown of arching feather fronds, with a cluster of coconuts.",
    settings: { form: "palm", height: 9, stemDiameter: 0.35, curvature: 0.2, branches: 20, frondType: "pinnate", frondLength: 4,
      leaves: 40, leafSize: 0.8, leafWidth: 0.08, leafAngle: 65, gravity: 0.5, fruit: "round", fruitSize: 0.25, fruitCount: 6,
      barkColor: "#8a7a64", leafColor: "#5d8f3a", fruitColor: "#6f7f2e" }
  },
  {
    id: "mexican-fan-palm", category: "tree", label: "Mexican fan palm", scientificName: "Washingtonia robusta", version: 1,
    description: "Tall, straight trunk topped by a compact head of round, fan-shaped leaves on long stalks.",
    settings: { form: "palm", height: 12, stemDiameter: 0.45, branches: 24, frondType: "fan", frondLength: 2, leaves: 36,
      leafSize: 1.1, leafWidth: 0.1, leafAngle: 55, gravity: 0.3, barkColor: "#7a6a58", leafColor: "#4f8040" }
  },
  {
    id: "saguaro", category: "cactus", label: "Saguaro", scientificName: "Carnegiea gigantea", version: 1,
    description: "Tall, ribbed column with upturned arms and white flowers at the tips.",
    settings: { form: "cactus", cactusShape: "columnar", height: 7, stemDiameter: 0.5, branches: 4, ribs: 16, ribDepth: 0.1,
      spineLength: 0.05, inflorescence: "single", flowerSize: 0.09, petals: 9, flowerShape: "cup", flowerDepth: 0.5, flowerFlare: 0.6,
      barkColor: "#5d7f4e", leafColor: "#5d7f4e", flowerColor: "#f4f1e4", centerColor: "#e8c44a", spineColor: "#cfc2a2" }
  },
  {
    id: "golden-barrel-cactus", category: "cactus", label: "Golden barrel cactus", scientificName: "Echinocactus grusonii",
    version: 1, description: "Round, deeply ribbed barrel covered in long golden spines, with a pup at its base.",
    settings: { form: "cactus", cactusShape: "globular", height: 0.5, stemDiameter: 0.55, branches: 1, ribs: 24, ribDepth: 0.2,
      spineLength: 0.05, inflorescence: "single", flowerSize: 0.05, petals: 12, barkColor: "#4f7a3a", leafColor: "#4f7a3a", flowerColor: "#f2cf3d",
      centerColor: "#c99a2e", spineColor: "#e7c35a" }
  },
  {
    id: "prickly-pear", category: "cactus", label: "Prickly pear", scientificName: "Opuntia ficus-indica", version: 1,
    description: "Branching chains of flat oval pads with small spines, yellow flowers and red fruit on the pad edges.",
    settings: { form: "cactus", cactusShape: "pads", height: 1.2, stemDiameter: 0.28, branches: 11, spineLength: 0.015,
      inflorescence: "single", flowerSize: 0.07, petals: 10, fruit: "round", fruitSize: 0.06, fruitCount: 1, barkColor: "#6a9452", leafColor: "#6a9452",
      flowerColor: "#f2d140", centerColor: "#d6a42e", fruitColor: "#b5324e", spineColor: "#e6dcc0" }
  },
  {
    id: "moreton-bay-fig", category: "tree", label: "Moreton Bay fig", scientificName: "Ficus macrophylla", version: 1,
    description: "Massive, wide-spreading evergreen on a heavily buttressed trunk with long surface roots.",
    settings: { crown: "colonization", crownShape: "dome", crownBase: 0.2, height: 18, spread: 1.6, attractors: 1400, weld: 0.5,
      rootFlare: 0.8, roots: 9, rootSize: 0.55, rootSpread: 1.4, buttress: 0.7, leaves: 10, leafSize: 0.3, leafShape: "elliptic",
      leafWidth: 0.45, barkColor: "#7d7466", leafColor: "#3f6f32" }
  },
  {
    id: "golden-bamboo", category: "grass", label: "Golden bamboo", scientificName: "Phyllostachys aurea", version: 1,
    description: "Running grove of straight, yellow-green canes with ringed nodes and airy sprays of narrow leaves.",
    settings: { form: "bamboo", bambooHabit: "running", height: 7, stemDiameter: 0.05, branches: 16, clump: 0.9, internodes: 18,
      curvature: 0.12, leaves: 9, leafSize: 0.14, leafWidth: 0.16, barkColor: "#b5b04a", leafColor: "#6b9a3c" }
  },
  {
    id: "umbrella-bamboo", category: "grass", label: "Umbrella bamboo", scientificName: "Fargesia murielae", version: 1,
    description: "Dense clump of slender canes arching out at the top under masses of small leaves.",
    settings: { form: "bamboo", bambooHabit: "clumping", height: 3.5, stemDiameter: 0.015, branches: 24, clump: 0.5,
      internodes: 14, curvature: 0.42, leaves: 10, leafSize: 0.1, leafWidth: 0.15, barkColor: "#7f9a4a", leafColor: "#5e9038" }
  },
  {
    id: "feather-reed-grass", category: "grass", label: "Feather reed grass", scientificName: "Calamagrostis × acutiflora", version: 1,
    description: "Upright clump of narrow, arching blades with tall, wheat-coloured seed spikes.",
    settings: { form: "grass", height: 0.01, stemDiameter: 0.01, clump: 0.25, leaves: 80, leafSize: 0.6, leafWidth: 0.03, leafAngle: 70,
      leafDroop: 0.6, inflorescence: "spike", stalks: 8, stalkLength: 1.1, florets: 24, floretSpacing: 0.009, flowerSize: 0.012,
      petals: 0, barkColor: "#9fb070", leafColor: "#6f9a45", flowerColor: "#c9b27a", centerColor: "#b89a5a" }
  },
  {
    id: "lady-fern", category: "small-plant", label: "Lady fern", scientificName: "Athyrium filix-femina", version: 1,
    description: "Shuttlecock of arching, finely divided fronds with toothed leaflets.",
    settings: { form: "fern", height: 0.8, stemDiameter: 0.02, branches: 12, spineNodes: 3, gravity: 0.4, leaves: 18, leafSize: 0.12,
      leafWidth: 0.3, leafAngle: 40, serration: 0.4, barkColor: "#6b6b3a", leafColor: "#5a9a3a" }
  },
  {
    id: "echeveria", category: "small-plant", label: "Echeveria", scientificName: "Echeveria elegans", version: 1,
    description: "Tight rosette of thick, blue-grey, spoon-shaped leaves.",
    settings: { form: "succulent", height: 0.03, stemDiameter: 0.025, leaves: 40, leafSize: 0.07, leafWidth: 0.55, leafAngle: 20,
      leafThickness: 0.35, leafFold: -0.3, barkColor: "#a3b89a", leafColor: "#8fb3a3" }
  },
  {
    id: "garden-tulip", category: "flower", label: "Garden tulip", scientificName: "Tulipa gesneriana", version: 2,
    description: "Bulb with a few broad, upright leaves and one red flower on a bare stalk.",
    settings: { form: "bulb", height: 0.04, stemDiameter: 0.035, leaves: 4, leafSize: 0.25, leafWidth: 0.18, leafAngle: 72, leafDroop: 0.25,
      inflorescence: "single", flowerShape: "cup", flowerSize: 0.05, petals: 6, flowerAngle: 90, stalkLength: 0.35, flowerFlare: 0.2,
      barkColor: "#8f9a5a", leafColor: "#6a9a5a", flowerColor: "#d6304a", centerColor: "#2b1a1a" }
  },
  {
    id: "regal-lily", category: "flower", label: "Regal lily", scientificName: "Lilium regale", version: 1,
    description: "Tall leafy stem crowned by a cluster of large white trumpets.",
    settings: { form: "stem", graph: { twigs: "none" }, height: 1.1, stemDiameter: 0.01, branches: 0, leaves: 40, leafSize: 0.12, leafWidth: 0.08,
      leafAngle: 35, leafShape: "linear", inflorescence: "umbel", florets: 5, floretSpacing: 0.06, flowerShape: "trumpet", flowerSize: 0.13,
      petals: 6, flowerAngle: 10, flowerFlare: 0.8, barkColor: "#5f7a3a", leafColor: "#4f7a35", flowerColor: "#f7f3ea", centerColor: "#d9a520" }
  },
  {
    id: "wild-daffodil", category: "flower", label: "Wild daffodil", scientificName: "Narcissus pseudonarcissus", version: 1,
    description: "Bulb with strap leaves and one nodding yellow flower: pale petals around a deep trumpet.",
    settings: { form: "bulb", height: 0.03, stemDiameter: 0.03, leaves: 5, leafSize: 0.3, leafWidth: 0.05, leafAngle: 75, leafDroop: 0.3,
      leafShape: "linear", inflorescence: "single", flowerShape: "corona", flowerSize: 0.06, petals: 6, flowerAngle: 15, stalkLength: 0.3,
      flowerDepth: 1.6, flowerFlare: 0.4, barkColor: "#6f8f4a", leafColor: "#5a8a5a", flowerColor: "#f4e27a", centerColor: "#f2b81a" }
  },
  {
    id: "scarlet-runner-bean", category: "climber", label: "Scarlet runner bean", scientificName: "Phaseolus coccineus", version: 1,
    description: "Twining vine on a pole with broad leaves, red flower sprays, and hanging pods.",
    settings: { form: "climber", height: 2.4, stemDiameter: 0.006, branches: 3, twigs: 2, supportDiameter: 0.04, leaves: 30, leafSize: 0.09,
      leafShape: "ovate", petiole: 0.5, leafAngle: 15, inflorescence: "raceme", florets: 6, floretSpacing: 0.012, flowerSize: 0.02,
      flowerAngle: 0, fruit: "pod", fruitSize: 0.04, fruitCount: 2, barkColor: "#6f8a3a", leafColor: "#4f8a3a",
      flowerColor: "#d9301f", centerColor: "#f2b6a6", fruitColor: "#5f8f3a" }
  },
  {
    id: "common-ivy", category: "climber", label: "Common ivy", scientificName: "Hedera helix", version: 1,
    description: "Evergreen climber spreading up a wall with flat, lobed leaves.",
    settings: { form: "climber", height: 2.5, stemDiameter: 0.008, branches: 6, twigs: 3, wall: 0.2, spread: 1.5, leaves: 60, leafSize: 0.06,
      leafShape: "lobed", petiole: 0.4, barkColor: "#5a4a3a", leafColor: "#2f5f2a" }
  },
  {
    id: "sweet-basil", category: "small-plant", label: "Sweet basil", scientificName: "Ocimum basilicum", version: 2,
    description: "Bushy herb on a soft green stem with paired side shoots and broad, glossy leaves.",
    settings: { form: "stem", graph: { twigs: "none" }, height: 0.4, stemDiameter: 0.007, branches: 6, spread: 1.4, curvature: 0.12,
      leaves: 8, leafSize: 0.06, leafWidth: 0.62, leafAngle: 25, barkColor: "#6f8f3a", leafColor: "#4f8a2f",
      leafShape: "ovate", phyllotaxis: "opposite", petiole: 0.25, leafFold: 0.3 }
  },
  {
    id: "romaine-lettuce", category: "small-plant", label: "Romaine lettuce", scientificName: "Lactuca sativa var. longifolia", version: 2,
    description: "Upright head of long, crisp leaves rising from a short crown.",
    settings: { form: "rosette", height: 0.04, stemDiameter: 0.03, leaves: 28, leafSize: 0.25, leafWidth: 0.45, leafAngle: 55,
      barkColor: "#c9d79a", leafColor: "#7fb24a",
      leafShape: "obovate", leafFold: 0.3 }
  },
  {
    id: "hosta", category: "small-plant", label: "Hosta", scientificName: "Hosta sieboldiana", version: 2,
    description: "Low, spreading clump of large, broad, blue-green leaves.",
    settings: { form: "rosette", height: 0.03, stemDiameter: 0.025, leaves: 20, leafSize: 0.32, leafWidth: 0.75, leafAngle: 30,
      barkColor: "#a6b98a", leafColor: "#4e7f5c",
      leafShape: "cordate", petiole: 0.6, leafDroop: 0.3 }
  },
  {
    id: "common-dandelion", category: "small-plant", label: "Common dandelion", scientificName: "Taraxacum officinale", version: 2,
    description: "Flat basal rosette of narrow leaves pressed close to the ground.",
    settings: { form: "rosette", height: 0.015, stemDiameter: 0.01, leaves: 18, leafSize: 0.18, leafWidth: 0.22, leafAngle: 12,
      barkColor: "#b7c48a", leafColor: "#5e9a3a",
      leafShape: "lanceolate", serration: 0.8 }
  }
];

// Seasonal foliage per preset: conifers and boxwood/rhododendron are evergreen; the rest are deciduous.
const evergreen = new Set(["golden-bamboo", "umbrella-bamboo", "saguaro", "golden-barrel-cactus", "prickly-pear", "norway-spruce", "scots-pine", "windswept-pine", "boxwood", "rhododendron", "english-lavender", "echeveria", "common-ivy"]);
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
