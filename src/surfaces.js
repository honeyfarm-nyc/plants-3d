// Mesh face groups and their materials, shared by the exporters (OBJ, GLB), the PNG renderer, and Studio.
// Each group is a list of 1-based polygon faces on the shared vertex arrays returned by mesh().
import { foliageColor } from "./season.js";

export const surfaces = [
  { key: "wood", name: "Bark", obj: "Wood", texture: "bark", cutout: false, doubleSided: false, roughness: 0.92 },
  { key: "foliage", name: "Foliage", obj: "Foliage", texture: "leaf", cutout: true, doubleSided: true, roughness: 0.72 },
  { key: "petals", name: "Petals", obj: "Petals", texture: "petal", cutout: true, doubleSided: true, roughness: 0.6 },
  { key: "florets", name: "Flower centres", obj: "Florets", texture: null, cutout: false, doubleSided: true, roughness: 0.8 },
  { key: "fruit", name: "Fruit", obj: "Fruit", texture: null, cutout: false, doubleSided: false, roughness: 0.45 },
  { key: "corolla", name: "Corollas", obj: "Corolla", texture: null, cutout: false, doubleSided: true, roughness: 0.6 },
  { key: "spines", name: "Spines", obj: "Spines", texture: null, cutout: false, doubleSided: true, roughness: 0.5 },
  { key: "moss", name: "Moss", obj: "Moss", texture: "bark", cutout: false, doubleSided: false, roughness: 0.98 }
];

// Face lists in surface order; older meshes without flower groups get empty lists.
export function faceGroups(geometry) {
  return surfaces.map(surface => geometry[surface.key] ?? []);
}

// Base colours in surface order. `tinted` foliage uses per-vertex seasonal colours, so its base is white.
export function surfaceColors(state, tinted = false) {
  return [state.barkColor, tinted ? "#ffffff" : foliageColor(state), state.flowerColor, state.centerColor, state.fruitColor, state.flowerColor, state.spineColor, state.mossColor ?? "#6b8a3a"];
}

// Base colours with surfaces whose colour comes from an imported image set to white, so the photo shows as it is.
// Moss keeps its colour: it tints the bark image.
// `imaged(slot)` says whether that slot's image is in use (renderers pass false for images they cannot decode).
export function materialColors(state, tinted = false, imaged = slot => Boolean(state.images?.[slot])) {
  return surfaceColors(state, tinted).map((color, i) =>
    surfaces[i].texture && surfaces[i].key !== "moss" && imaged(surfaces[i].texture) ? "#ffffff" : color);
}
