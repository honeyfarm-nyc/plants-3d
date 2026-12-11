// Texture images written beside OBJ and USD exports, which reference image files rather than embedding them like GLB:
// the procedural bark and leaf textures and normal maps (PNG) and imported images (their own PNG or JPEG bytes).
import { PlantsError } from "./errors.js";
import { isEmbedded, parseDataUrl } from "./images.js";
import { materialTextures, png, proceduralName, textureSlots, textureSources } from "./textures.js";
import { faceGroups, surfaces } from "./surfaces.js";

// Returns { files: [{ name, bytes, mime }], maps: { slot: { color?: name, normal?: name } } } for the slots a
// project textures, named `<stem>_<slot>[_normal].png|jpg`. Petals that use the procedural leaf texture share its files.
// With `geometry`, only slots whose surfaces have faces are written (no petal images for a plant without flowers).
export function textureFiles(input, stem = "plant", { deflate, geometry } = {}) {
  const state = input;
  const sources = textureSources(state);
  const files = [], maps = {}, byKey = new Map(), used = new Set();
  function file(key, name, encode, fallback) {
    if (!byKey.has(key)) {
      const { bytes, mime } = encode();
      const extension = mime === "image/jpeg" ? ".jpg" : ".png";
      // Different images never share a name (an imported leaf image and the procedural one petals use).
      let full = [name, fallback].map(base => base + extension).find(candidate => !used.has(candidate));
      for (let n = 2; !full; n++) if (!used.has(name + "_" + n + extension)) full = name + "_" + n + extension;
      used.add(full);
      files.push({ name: full, bytes, mime });
      byKey.set(key, full);
    }
    return byKey.get(key);
  }
  const present = geometry ? new Set(faceGroups(geometry).flatMap((faces, i) => faces.length ? [surfaces[i].texture] : [])) : null;
  for (const slot of textureSlots.filter(slot => !present || present.has(slot))) {
    for (const kind of ["color", "normal"]) {
      const source = sources[slot][kind];
      if (!source) continue;
      const imageKey = kind === "color" ? slot : slot + "Normal";
      const suffix = kind === "color" ? "" : "_normal";
      let name;
      if (source === "image") {
        const data = state.images[imageKey];
        if (!isEmbedded(data)) {
          throw new PlantsError("INVALID_IMAGE", "Image " + imageKey + " (" + data + ") is a file path; embed it before exporting",
            { field: "images." + imageKey });
        }
        name = file("image:" + data, stem + "_" + slot + suffix, () => parseDataUrl(data, imageKey), stem + "_" + slot + suffix + "_image");
      } else {
        const built = (slot === "bark" ? "bark" : "leaf") + (kind === "color" ? "" : "Normal");
        name = file("procedural:" + proceduralName(built, state.barkStyle), stem + "_" + (slot === "bark" ? "bark" : "leaf") + suffix,
          () => ({ bytes: png(materialTextures(state.barkStyle)[built], { deflate }), mime: "image/png" }), stem + "_" + slot + suffix);
      }
      (maps[slot] ??= {})[kind] = name;
    }
  }
  return { files, maps };
}
