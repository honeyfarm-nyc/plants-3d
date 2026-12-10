// Deterministic material textures shared by the Studio viewport and GLB export, and the rules for when imported
// images (src/images.js) replace them.
// Pixels are neutral (grey) so the bark and leaf colours tint them as a base colour factor.

export const textureModes = { none: "Solid colour", procedural: "Procedural textures" };

const size = 128;

function hash(x, y, channel) {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(channel, 0x9e3779b1);
  h = Math.imul(h ^ h >>> 15, 0x85ebca6b);
  h = Math.imul(h ^ h >>> 13, 0xc2b2ae35);
  return ((h ^ h >>> 16) >>> 0) / 4294967296;
}

// Value noise on a lattice that wraps every `period` cells, so the texture tiles.
function noise(u, v, period, channel) {
  const x = u * period, y = v * period;
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const fx = x - x0, fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const at = (i, j) => hash(((x0 + i) % period + period) % period, ((y0 + j) % period + period) % period, channel);
  const top = at(0, 0) + (at(1, 0) - at(0, 0)) * sx;
  const bottom = at(0, 1) + (at(1, 1) - at(0, 1)) * sx;
  return top + (bottom - top) * sy;
}

function image(paint) {
  const pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const [value, alpha] = paint((x + 0.5) / size, (y + 0.5) / size);
      const grey = Math.round(Math.min(1, Math.max(0, value)) * 255);
      pixels.set([grey, grey, grey, Math.round(alpha * 255)], (y * size + x) * 4);
    }
  }
  return { width: size, height: size, pixels };
}

// Bark styles: furrowed (oak: long vertical ridges), plated (pine: flat plates split by furrows and cross cracks), and
// smooth (birch: smooth bark with horizontal lenticel dashes).
export const barkStyles = { furrowed: "Furrowed (oak)", plated: "Plated (pine)", smooth: "Smooth (birch)" };

// Bark: u wraps around the branch, v is metres along it. The height field (0 in the furrows, 1 on the ridges) drives
// the colour, the normal map, and the engine's geometric bark relief (bark_height in engine/src/bark.rs; keep the two
// in step).
export function barkHeight(u, v, style = "furrowed") {
  const grain = noise(u, v, 32, 3);
  if (style === "plated") {
    const column = u * 5 + noise(u, v, 4, 1) * 0.5;
    const plate = Math.abs(Math.sin(Math.PI * column)) ** 0.3;
    const shift = hash(((Math.floor(column) % 5) + 5) % 5, 0, 5);
    const crack = Math.abs(Math.sin(Math.PI * (v * 3 + shift + noise(u, v, 8, 4) * 0.3))) ** 0.25;
    return { ridge: plate * crack, grain };
  }
  if (style === "smooth") {
    const band = Math.abs(Math.sin(Math.PI * (v * 10 + noise(u, v, 4, 6) * 0.8)));
    const dash = Math.min(1, Math.max(0, (noise(u, v, 16, 7) - 0.5) * 5));
    return { ridge: 1 - 0.6 * dash * Math.max(0, (band - 0.85) / 0.15), grain };
  }
  const wobble = noise(u, v, 4, 1) * 0.6 + noise(u, v, 16, 2) * 0.15;
  return { ridge: Math.abs(Math.sin(Math.PI * (u * 9 + wobble))) ** 0.6, grain };
}

export function barkTexture(style = "furrowed") {
  return image((u, v) => {
    const { ridge, grain } = barkHeight(u, v, style);
    return style === "smooth" ? [0.78 + 0.22 * ridge + 0.05 * (grain - 0.5), 1] : [0.62 + 0.3 * ridge + 0.12 * (grain - 0.5), 1];
  });
}

// Leaf: UV (0.5, 0) is the petiole and (0.5, 1) the tip, matching the leaf cards in mesh().
function leafShape(u, v) {
  const across = Math.abs(u - 0.5);
  const half = Math.min(0.46 * Math.sin(Math.PI * v) ** 0.85, 0.96 * Math.min(v, 1 - v) + 0.02);
  if (across > half || v < 0.03) return null;
  const edge = across / Math.max(half, 1e-6);
  const midrib = Math.max(0, 1 - across / 0.012);
  const vein = Math.max(0, 1 - Math.abs(Math.sin(Math.PI * (v * 7 - across * 9))) / 0.12) * (1 - edge);
  return { edge, midrib, vein };
}

export function leafTexture() {
  return image((u, v) => {
    const leaf = leafShape(u, v);
    if (!leaf) return [0, 0];
    return [0.86 - 0.14 * leaf.edge ** 3 + 0.14 * leaf.midrib + 0.06 * leaf.vein, 1];
  });
}

// Tangent-space normal map from a height function (in metres of relief per texture width), OpenGL/glTF
// convention: +X along +u, +Y up in the image (towards smaller v), +Z out of the surface. Heights are sampled
// one texel apart, wrapping or clamping like the colour texture.
function normalImage(height, wrap) {
  const pixels = new Uint8Array(size * size * 4);
  const at = (x, y) => {
    const fix = n => wrap ? (n + size) % size : Math.min(size - 1, Math.max(0, n));
    return height((fix(x) + 0.5) / size, (fix(y) + 0.5) / size);
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const du = (at(x + 1, y) - at(x - 1, y)) / 2 * size;  // dh/du
      const dv = (at(x, y + 1) - at(x, y - 1)) / 2 * size;  // dh/dv; image "up" is -v
      const n = [-du, dv, 1];
      const length = Math.hypot(...n);
      pixels.set([...n.map(c => Math.round((c / length * 0.5 + 0.5) * 255)), 255], (y * size + x) * 4);
    }
  }
  return { width: size, height: size, pixels };
}

// Relief per texture width, tuned so bark ridges tilt the normal about 25° (median) and leaf veins about 15°.
export function barkNormalTexture(style = "furrowed") {
  return normalImage((u, v) => {
    const { ridge, grain } = barkHeight(u, v, style);
    return (style === "smooth" ? 0.012 : 0.03) * ridge + 0.006 * grain;
  }, true);
}

export function leafNormalTexture() {
  return normalImage((u, v) => {
    const leaf = leafShape(u, v);
    return leaf ? 0.006 * (leaf.midrib + 0.6 * leaf.vein) - 0.004 * leaf.edge ** 2 : 0;
  }, false);
}

// Procedural images by bark style (leaf images are shared).
const cached = {};
export function materialTextures(style = "furrowed") {
  cached[style] ??= { bark: barkTexture(style), leaf: cached.furrowed?.leaf ?? leafTexture(), barkNormal: barkNormalTexture(style),
    leafNormal: cached.furrowed?.leafNormal ?? leafNormalTexture() };
  return cached[style];
}

// Name of a procedural image ("bark", "barkNormal", "leaf", ...) qualified by bark style, for caches and file names.
export const proceduralName = (built, style = "furrowed") => built.startsWith("bark") && style !== "furrowed" ? built + "-" + style : built;

// Textured surface slots. Petals use the leaf cut-out procedurally but take their own imported images.
export const textureSlots = ["bark", "leaf", "petal"];
const procedural = { bark: "bark", leaf: "leaf", petal: "leaf" };
export const wraps = { bark: true, leaf: false, petal: false };

// Where each slot's colour and normal map come from: "image" (project.images), "procedural", or null (none).
// An imported colour image replaces the procedural colour and its normal map; give a normal image to add relief.
export function textureSources(state) {
  const images = state.images ?? {};
  return Object.fromEntries(textureSlots.map(slot => {
    const color = images[slot] ? "image" : state.textures === "procedural" ? "procedural" : null;
    const normal = images[slot + "Normal"] ? "image" : color === "procedural" ? "procedural" : null;
    return [slot, { color, normal }];
  }));
}

export const usesTextures = state => Object.values(textureSources(state)).some(slot => slot.color || slot.normal);
export const usesNormalMaps = state => Object.values(textureSources(state)).some(slot => slot.normal);

// Pixels for renderers: { slot: { color, normal, imageColor } } with RGBA8 images or null. `decode(source)` turns an
// image source into pixels, or returns null when it cannot (then the slot falls back to procedural, or none).
export function texturePixels(state, decode = () => null) {
  const sources = textureSources(state);
  const built = materialTextures(state.barkStyle);
  const result = {};
  for (const slot of textureSlots) {
    const fallback = state.textures === "procedural";
    let color = null, normal = null, imageColor = false;
    if (sources[slot].color === "image") {
      color = decode(state.images[slot]);
      imageColor = Boolean(color);
    }
    if (!color && fallback) color = built[procedural[slot]];
    if (sources[slot].normal === "image") normal = decode(state.images[slot + "Normal"]);
    if (!normal && fallback && !imageColor) normal = built[procedural[slot] + "Normal"];
    result[slot] = { color, normal, imageColor };
  }
  return result;
}

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ c >>> 1 : c >>> 1;
  return c >>> 0;
});

export function crc32(bytes) {
  let c = 0xffffffff;
  for (const byte of bytes) c = crcTable[(c ^ byte) & 255] ^ c >>> 8;
  return (c ^ 0xffffffff) >>> 0;
}

function adler32(bytes) {
  let a = 1, b = 0;
  for (const byte of bytes) {
    a = (a + byte) % 65521;
    b = (b + a) % 65521;
  }
  return (b << 16 | a) >>> 0;
}

// Uncompressed (stored-block) zlib stream; keeps the encoder dependency-free.
function zlibStore(data) {
  const blocks = Math.max(1, Math.ceil(data.length / 65535));
  const out = new Uint8Array(2 + data.length + blocks * 5 + 4);
  out.set([0x78, 0x01]);
  let offset = 2;
  for (let i = 0; i < blocks; i++) {
    const chunk = data.subarray(i * 65535, (i + 1) * 65535);
    out[offset] = i === blocks - 1 ? 1 : 0;
    out[offset + 1] = chunk.length & 255;
    out[offset + 2] = chunk.length >>> 8;
    out[offset + 3] = ~chunk.length & 255;
    out[offset + 4] = (~chunk.length >>> 8) & 255;
    out.set(chunk, offset + 5);
    offset += 5 + chunk.length;
  }
  new DataView(out.buffer).setUint32(offset, adler32(data));
  return out;
}

// `deflate` (optional) compresses to a zlib stream, e.g. Node's zlib.deflateSync; otherwise blocks are stored.
export function png({ width, height, pixels }, { deflate } = {}) {
  const raw = new Uint8Array(height * (width * 4 + 1));
  for (let y = 0; y < height; y++) raw.set(pixels.subarray(y * width * 4, (y + 1) * width * 4), y * (width * 4 + 1) + 1);
  const chunks = [];
  function chunk(type, data) {
    const bytes = new Uint8Array(12 + data.length);
    const view = new DataView(bytes.buffer);
    view.setUint32(0, data.length);
    bytes.set([...type].map(c => c.charCodeAt(0)), 4);
    bytes.set(data, 8);
    view.setUint32(8 + data.length, crc32(bytes.subarray(4, 8 + data.length)));
    chunks.push(bytes);
  }
  const header = new Uint8Array(13);
  new DataView(header.buffer).setUint32(0, width);
  new DataView(header.buffer).setUint32(4, height);
  header.set([8, 6, 0, 0, 0], 8);
  chunk("IHDR", header);
  chunk("IDAT", deflate ? new Uint8Array(deflate(raw)) : zlibStore(raw));
  chunk("IEND", new Uint8Array());
  const signature = [137, 80, 78, 71, 13, 10, 26, 10];
  const output = new Uint8Array(8 + chunks.reduce((sum, c) => sum + c.length, 0));
  output.set(signature);
  let offset = 8;
  for (const c of chunks) {
    output.set(c, offset);
    offset += c.length;
  }
  return output;
}
