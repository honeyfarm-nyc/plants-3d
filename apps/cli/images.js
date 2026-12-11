// Image paths for the CLI, spec runner and MCP server: projects may name texture files; these helpers resolve them
// against the project or spec folder, embed them as data URLs before exporting, and store them relative to a
// written project file so it can move with its images.
import { readFile } from "node:fs/promises";
import { isAbsolute, relative, resolve, sep } from "node:path";
import { PlantsError } from "../../src/errors.js";
import { imageInfo, isEmbedded, maxImageBytes, toDataUrl } from "../../src/images.js";

// Absolute paths for every image path in `images`, relative to `base`.
export function resolveImages(images = {}, base = process.cwd()) {
  return Object.fromEntries(Object.entries(images).map(([slot, source]) =>
    [slot, typeof source === "string" && source && !isEmbedded(source) && !isAbsolute(source) ? resolve(base, source) : source]));
}

// Paths relative to `folder` (forward slashes, so projects stay portable); data URLs are kept.
export function relativeImages(images = {}, folder = process.cwd()) {
  return Object.fromEntries(Object.entries(images).map(([slot, source]) =>
    [slot, isEmbedded(source) ? source : relative(folder, source).split(sep).join("/")]));
}

// The project with every image path read and embedded as a data URL.
export async function embedImages(state) {
  const entries = await Promise.all(Object.entries(state.images ?? {}).map(async ([slot, source]) => {
    if (isEmbedded(source)) return [slot, source];
    let bytes;
    try {
      bytes = new Uint8Array(await readFile(source));
    } catch (error) {
      throw new PlantsError("READ_FAILED", "Could not read image " + source + ": " + error.message, { field: "images." + slot });
    }
    if (bytes.length > maxImageBytes) {
      throw new PlantsError("INVALID_IMAGE", "Image " + source + " is larger than 16 MB", { field: "images." + slot });
    }
    const { mime } = imageInfo(bytes, slot);
    return [slot, toDataUrl(bytes, mime)];
  }));
  return entries.length ? { ...state, images: Object.fromEntries(entries) } : state;
}
