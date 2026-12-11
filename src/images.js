// Imported image textures: project slots, data-URL parsing, PNG/JPEG header checks, and a dependency-free PNG
// decoder for the software renderer. Projects store each image as a data URL (embedded) or a file path, which the
// CLI resolves relative to the project file and embeds before exporting; Studio always embeds.
import { PlantsError } from "./errors.js";

// Image slots per textured surface: a base colour image and an optional tangent-space normal map (glTF/OpenGL
// convention, green up). Leaf and petal colour images use their alpha channel as the cut-out.
export const imageSlots = {
  bark: "Bark image",
  barkNormal: "Bark normal map",
  leaf: "Leaf image (alpha cut-out)",
  leafNormal: "Leaf normal map",
  petal: "Petal image (alpha cut-out)",
  petalNormal: "Petal normal map"
};

export const maxImageBytes = 16 * 1024 * 1024;
const dataUrl = /^data:(image\/(?:png|jpeg));base64,([A-Za-z0-9+/]*={0,2})$/;
const pathPattern = /\.(?:png|jpe?g)$/i;

const invalid = (slot, message) => new PlantsError("INVALID_IMAGE", message, { field: "images." + slot });

// Validates a project's `images` object: slot -> data URL or .png/.jpg/.jpeg path.
export function validImages(images = {}) {
  if (images === null || typeof images !== "object" || Array.isArray(images)) {
    throw new PlantsError("INVALID_PROJECT", "images must be an object of slot: image", { field: "images", allowed: Object.keys(imageSlots) });
  }
  const result = {};
  for (const [slot, source] of Object.entries(images)) {
    if (!Object.hasOwn(imageSlots, slot)) {
      throw new PlantsError("INVALID_PROJECT", "Unknown image slot " + slot, { field: "images", allowed: Object.keys(imageSlots) });
    }
    if (source === null || source === "") continue;
    if (typeof source !== "string") throw invalid(slot, "Image " + slot + " must be a data URL or a file path");
    if (source.startsWith("data:")) {
      const parsed = parseDataUrl(source, slot);
      if (parsed.bytes.length > maxImageBytes) throw invalid(slot, "Image " + slot + " is larger than 16 MB");
      if (imageInfo(parsed.bytes, slot).mime !== parsed.mime) throw invalid(slot, "Image " + slot + " is not a readable PNG or JPEG of its declared type");
    } else if (!pathPattern.test(source) || source.length > 4096) {
      throw invalid(slot, "Image " + slot + " must be a PNG or JPEG data URL or a .png/.jpg/.jpeg path");
    }
    result[slot] = source;
  }
  return result;
}

export const isEmbedded = source => typeof source === "string" && source.startsWith("data:");

function base64(text) {
  if (typeof Buffer !== "undefined") return new Uint8Array(Buffer.from(text, "base64"));
  const binary = atob(text);
  return Uint8Array.from(binary, c => c.charCodeAt(0));
}

export function toDataUrl(bytes, mime) {
  let text;
  if (typeof Buffer !== "undefined") text = Buffer.from(bytes).toString("base64");
  else {
    let binary = "";
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    text = btoa(binary);
  }
  return "data:" + mime + ";base64," + text;
}

export function parseDataUrl(source, slot = "image") {
  const match = dataUrl.exec(source);
  if (!match) throw invalid(slot, "Image " + slot + " must be a base64 data:image/png or data:image/jpeg URL");
  return { mime: match[1], bytes: base64(match[2]) };
}

// Reads the size from a PNG or JPEG header and checks the signature matches the declared type.
export function imageInfo(bytes, slot = "image") {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const png = [137, 80, 78, 71, 13, 10, 26, 10];
  if (bytes.length >= 33 && png.every((b, i) => bytes[i] === b)) {
    const colorType = bytes[25];
    return { mime: "image/png", width: view.getUint32(16), height: view.getUint32(20),
      alpha: colorType === 4 || colorType === 6 || hasChunk(bytes, "tRNS") };
  }
  if (bytes.length > 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    let at = 2;
    while (at + 9 < bytes.length) {
      if (bytes[at] !== 0xff) break;
      const marker = bytes[at + 1];
      if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) { at += 2; continue; }
      const length = view.getUint16(at + 2);
      // SOF0-SOF15 except DHT (C4), JPG (C8) and DAC (CC) carry the frame size.
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
        return { mime: "image/jpeg", width: view.getUint16(at + 7), height: view.getUint16(at + 5), alpha: false };
      }
      at += 2 + length;
    }
  }
  throw invalid(slot, "Image " + slot + " is not a readable PNG or JPEG");
}

function hasChunk(bytes, type) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let at = 8; at + 8 <= bytes.length;) {
    const length = view.getUint32(at);
    const name = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
    if (name === type) return true;
    if (name === "IDAT" || name === "IEND") return false;
    at += 12 + length;
  }
  return false;
}

// Decodes an 8- or 16-bit, non-interlaced PNG of any colour type to RGBA8. `inflate` decompresses a zlib stream
// (Node's zlib.inflateSync). Returns null for images it cannot decode (interlaced, or no inflate available).
export function decodePng(bytes, { inflate } = {}) {
  if (!inflate) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let width = 0, height = 0, depth = 8, type = 6, interlace = 0, palette = null, transparency = null;
  const data = [];
  for (let at = 8; at + 8 <= bytes.length;) {
    const length = view.getUint32(at);
    const name = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
    const body = bytes.subarray(at + 8, at + 8 + length);
    if (name === "IHDR") {
      width = view.getUint32(at + 8);
      height = view.getUint32(at + 12);
      [depth, type] = [body[8], body[9]];
      interlace = body[12];
    } else if (name === "PLTE") palette = body;
    else if (name === "tRNS") transparency = body;
    else if (name === "IDAT") data.push(body);
    else if (name === "IEND") break;
    at += 12 + length;
  }
  if (interlace || ![8, 16].includes(depth) && type !== 3 || !width || !height) return null;
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[type];
  if (!channels) return null;
  const joined = new Uint8Array(data.reduce((sum, part) => sum + part.length, 0));
  data.reduce((offset, part) => (joined.set(part, offset), offset + part.length), 0);
  const raw = new Uint8Array(inflate(joined));
  const bits = depth * channels;
  const stride = Math.ceil(width * bits / 8);
  const step = Math.max(1, bits / 8);
  const rows = new Uint8Array(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const out = rows.subarray(y * stride, (y + 1) * stride);
    const up = y ? rows.subarray((y - 1) * stride, y * stride) : new Uint8Array(stride);
    for (let i = 0; i < stride; i++) {
      const a = i >= step ? out[i - step] : 0, b = up[i], c = i >= step ? up[i - step] : 0;
      let predictor = 0;
      if (filter === 1) predictor = a;
      else if (filter === 2) predictor = b;
      else if (filter === 3) predictor = (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        predictor = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      out[i] = (line[i] + predictor) & 255;
    }
  }
  const pixels = new Uint8Array(width * height * 4);
  const sample = (row, index) => {
    if (depth === 16) return row[index * 2];
    if (depth === 8) return row[index];
    const perByte = 8 / depth, byte = row[Math.floor(index / perByte)];
    return (byte >> (8 - depth * (index % perByte + 1))) & ((1 << depth) - 1);
  };
  for (let y = 0; y < height; y++) {
    const row = rows.subarray(y * stride, (y + 1) * stride);
    for (let x = 0; x < width; x++) {
      let rgba;
      if (type === 3) {
        const index = sample(row, x);
        rgba = [palette[index * 3], palette[index * 3 + 1], palette[index * 3 + 2], transparency?.[index] ?? 255];
      } else {
        const values = Array.from({ length: channels }, (_, c) => sample(row, x * channels + c));
        if (type === 0) rgba = [values[0], values[0], values[0], 255];
        else if (type === 4) rgba = [values[0], values[0], values[0], values[1]];
        else if (type === 2) rgba = [...values, 255];
        else rgba = values;
      }
      pixels.set(rgba, (y * width + x) * 4);
    }
  }
  return { width, height, pixels };
}

// A flat tangent-space normal map, for colour images given without one.
export const flatNormal = { width: 1, height: 1, pixels: new Uint8Array([128, 128, 255, 255]) };

// A memoised decode(source) for renderers without a browser: embedded PNGs decode with `inflate`; JPEGs, file
// paths, and PNGs it cannot read give null (the renderer then uses the procedural texture or a plain colour).
export function imageDecoder({ inflate } = {}) {
  const cache = new Map();
  return source => {
    if (!cache.has(source)) {
      let pixels = null;
      if (isEmbedded(source)) {
        const { mime, bytes } = parseDataUrl(source);
        if (mime === "image/png") pixels = decodePng(bytes, { inflate });
      }
      cache.set(source, pixels);
    }
    return cache.get(source);
  };
}

// Image slots of a project that a renderer using `decode` cannot show, for a warning.
export function undecodedSlots(state, decode) {
  return Object.entries(state.images ?? {}).filter(([, source]) => !decode(source)).map(([slot]) => slot);
}
