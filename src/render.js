// Dependency-free software renderer for PNG previews (no browser or GPU needed).
// Uses the Studio viewport's orthographic camera and shading so previews match the editor.
import { png, texturePixels, wraps } from "./textures.js";
import { invalid } from "./errors.js";
import { imageDecoder, undecodedSlots } from "./images.js";
import { foliageTints } from "./season.js";
import { materialColors, surfaces } from "./surfaces.js";
import { meshFaces, meshVectorReader, meshVertexCount } from "./mesh-frame.js";
import { tangents } from "./glb.js";
import { cross } from "./tree.js";

export const views = {
  front: { yaw: 0, pitch: 0 },
  side: { yaw: Math.PI / 2, pitch: 0 },
  back: { yaw: Math.PI, pitch: 0 },
  top: { yaw: 0, pitch: Math.PI / 2 - 1e-4 },
  iso: { yaw: 0.6, pitch: 0.35 }
};

const light = [0.4, 0.8, 0.44];
const supersample = 2;

function parseColor(value, field) {
  if (value === "transparent") return null;
  if (typeof value !== "string" || !/^#[0-9a-f]{6}$/i.test(value)) {
    throw invalid(field, "Use #RRGGBB or transparent for the background");
  }
  return [1, 3, 5].map(i => parseInt(value.slice(i, i + 2), 16));
}

function camera({ yaw, pitch }) {
  // The viewer looks from direction (sin yaw cos pitch, sin pitch, cos yaw cos pitch).
  const cosY = Math.cos(yaw), sinY = Math.sin(yaw), cosP = Math.cos(pitch), sinP = Math.sin(pitch);
  // Returns [screen x right, screen y up, depth toward viewer].
  return ([x, y, z]) => {
    const rotated = z * cosY + x * sinY;
    return [x * cosY - z * sinY, y * cosP - rotated * sinP, rotated * cosP + y * sinP];
  };
}

function sample(texture, u, v, wrap) {
  const fix = value => wrap ? value - Math.floor(value) : Math.min(1, Math.max(0, value));
  const x = Math.min(texture.width - 1, Math.floor(fix(u) * texture.width));
  const y = Math.min(texture.height - 1, Math.floor(fix(v) * texture.height));
  const i = (y * texture.width + x) * 4;
  return texture.pixels.subarray(i, i + 4);
}

function mappedNormal(normal, tangent, handedness, texel) {
  const normalLength = Math.hypot(...normal);
  if (normalLength < 1e-9) return normal;
  const n = normal.map(value => value / normalLength);
  const along = tangent[0] * n[0] + tangent[1] * n[1] + tangent[2] * n[2];
  const t = tangent.map((value, axis) => value - n[axis] * along);
  const length = Math.hypot(...t);
  if (length < 1e-9) return normal;
  const b = cross(n, t);
  const x = (texel[0] * 2 / 255 - 1) / length;
  const y = (texel[1] * 2 / 255 - 1) * handedness / length;
  const z = texel[2] * 2 / 255 - 1;
  return n.map((value, axis) => t[axis] * x + b[axis] * y + value * z);
}

function renderTextures(state, geometry, decode) {
  const textures = texturePixels(state, decode);
  const tangentData = Object.values(textures).some(slot => slot.normal) ? tangents(geometry) : null;
  return { textures, tangentData };
}

// Renders one view into an RGBA buffer of size × size. `frame` ({ centerX, centerY, extent } in view units) fixes
// the framing instead of fitting the plant, so billboard cells line up with their quads.
// `channels` (impostors) also returns unlit albedo, world-space normals, and depth toward the viewer (view units)
// per output pixel: { pixels (shaded), albedo, normal, depth, coverage }.
function renderView(state, geometry, view, size, background, frame, materials, channels = false) {
  const project = camera(view);
  const vertexAt = meshVectorReader(geometry, "vertices", 3);
  const points = Array.from({ length: meshVertexCount(geometry) }, (_, i) => project(vertexAt(i)));
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const [x, y, z] of points) {
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minY = Math.min(minY, y); maxY = Math.max(maxY, y);
    minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
  }
  if (!points.length) minX = maxX = minY = maxY = minZ = maxZ = 0;
  const full = size * supersample;
  const extent = frame ? frame.extent : Math.max(maxX - minX, maxY - minY, 1e-6);
  const scale = full * (frame ? 1 : 0.9) / extent;
  const offsetX = full / 2 - (frame ? frame.centerX : (minX + maxX) / 2) * scale;
  const offsetY = full / 2 + (frame ? frame.centerY : (minY + maxY) / 2) * scale;
  const toScreen = ([x, y, z]) => [offsetX + x * scale, offsetY - y * scale, z];
  const screen = points.map(toScreen);

  const color = new Float32Array(full * full * 4);
  const depth = new Float32Array(full * full).fill(-Infinity);
  const albedo = channels ? new Float32Array(full * full * 3) : null;
  const normalBuffer = channels ? new Float32Array(full * full * 3) : null;
  if (background) {
    for (let i = 0; i < full * full; i++) color.set([...background, 255], i * 4);
  }

  // Ground grid on y = 0, drawn first and occluded by geometry; omitted on transparent backgrounds.
  if (background && view.pitch < 1.2) {
    const radius = Math.max(Math.abs(minX), Math.abs(maxX), 1) * 1.2;
    const step = Math.pow(10, Math.floor(Math.log10(radius / 2)));
    const lines = [];
    for (let t = -Math.ceil(radius / step) * step; t <= radius; t += step) {
      lines.push([[t, 0, -radius], [t, 0, radius]], [[-radius, 0, t], [radius, 0, t]]);
    }
    for (const [a, b] of lines) {
      const [ax, ay] = toScreen(project(a)), [bx, by] = toScreen(project(b));
      const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay)));
      for (let s = 0; s <= steps; s++) {
        const x = Math.round(ax + (bx - ax) * s / steps), y = Math.round(ay + (by - ay) * s / steps);
        if (x < 0 || y < 0 || x >= full || y >= full) continue;
        const i = (y * full + x) * 4;
        color.set([background[0] * 0.8, background[1] * 0.8, background[2] * 0.8, 255], i);
      }
    }
  }

  const { textures, tangentData } = materials;
  const palette = foliageTints(state, geometry);
  const tints = materialColors(state, Boolean(palette), slot => textures[slot].imageColor)
    .map(hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)));
  const normalAt = meshVectorReader(geometry, "normals", 3);
  const uvAt = meshVectorReader(geometry, "uv", 2);
  surfaces.forEach((surface, group) => {
    const texture = surface.texture ? textures[surface.texture].color : null;
    const normalMap = surface.texture ? textures[surface.texture].normal : null;
    const wrap = surface.texture ? wraps[surface.texture] : false;
    for (const face of meshFaces(geometry, surface.key)) {
      for (let k = 1; k + 1 < face.length; k++) {
        const ids = [face[0] - 1, face[k] - 1, face[k + 1] - 1];
        const [p0, p1, p2] = ids.map(i => screen[i]);
        const area = (p1[0] - p0[0]) * (p2[1] - p0[1]) - (p1[1] - p0[1]) * (p2[0] - p0[0]);
        if (Math.abs(area) < 1e-9) continue;
        const x0 = Math.max(0, Math.floor(Math.min(p0[0], p1[0], p2[0])));
        const x1 = Math.min(full - 1, Math.ceil(Math.max(p0[0], p1[0], p2[0])));
        const y0 = Math.max(0, Math.floor(Math.min(p0[1], p1[1], p2[1])));
        const y1 = Math.min(full - 1, Math.ceil(Math.max(p0[1], p1[1], p2[1])));
        const normals = ids.map(normalAt);
        const uvs = ids.map(uvAt);
        const frame = normalMap ? ids.map(i => tangentData.slice(i * 4, i * 4 + 4)) : null;
        for (let y = y0; y <= y1; y++) {
          for (let x = x0; x <= x1; x++) {
            const px = x + 0.5, py = y + 0.5;
            const w0 = ((p1[0] - px) * (p2[1] - py) - (p1[1] - py) * (p2[0] - px)) / area;
            const w1 = ((p2[0] - px) * (p0[1] - py) - (p2[1] - py) * (p0[0] - px)) / area;
            const w2 = 1 - w0 - w1;
            if (w0 < 0 || w1 < 0 || w2 < 0) continue;
            const z = w0 * p0[2] + w1 * p1[2] + w2 * p2[2];
            const index = y * full + x;
            if (z <= depth[index]) continue;
            let texel = null;
            let normalTexel;
            if (texture || normalMap) {
              const u = w0 * uvs[0][0] + w1 * uvs[1][0] + w2 * uvs[2][0];
              const v = w0 * uvs[0][1] + w1 * uvs[1][1] + w2 * uvs[2][1];
              if (texture) texel = sample(texture, u, v, wrap);
              if (surface.cutout && texel && texel[3] < 128) continue;
              if (normalMap) normalTexel = sample(normalMap, u, v, wrap);
            }
            let nx = w0 * normals[0][0] + w1 * normals[1][0] + w2 * normals[2][0];
            let ny = w0 * normals[0][1] + w1 * normals[1][1] + w2 * normals[2][1];
            let nz = w0 * normals[0][2] + w1 * normals[1][2] + w2 * normals[2][2];
            const backFace = channels && surface.doubleSided &&
              nx * view.direction[0] + ny * view.direction[1] + nz * view.direction[2] < 0;
            if (normalTexel) {
              const [tx, ty, tz, sign] = frame[0].map((value, axis) => w0 * value + w1 * frame[1][axis] + w2 * frame[2][axis]);
              [nx, ny, nz] = mappedNormal([nx, ny, nz], [tx, ty, tz], sign < 0 ? -1 : 1, normalTexel);
            }
            const length = Math.hypot(nx, ny, nz) || 1;
            const shade = 0.68 + 0.32 * Math.abs((nx * light[0] + ny * light[1] + nz * light[2]) / length);
            depth[index] = z;
            const tint = tints[group];
            const vertex = palette ? ids[0] * 3 : -1;
            color.set([0, 1, 2].map(c => tint[c] * shade * (texel ? texel[c] / 255 : 1) * (vertex >= 0 ? palette[vertex + c] : 1)).concat(255), index * 4);
            if (channels) {
              for (let c = 0; c < 3; c++) albedo[index * 3 + c] = tint[c] * (texel ? texel[c] / 255 : 1) * (vertex >= 0 ? palette[vertex + c] : 1);
              // Double-sided cards face the viewer: flip normals that point away (the view looks down -depth).
              const facing = backFace ? -1 : 1;
              normalBuffer.set([nx * facing / length, ny * facing / length, nz * facing / length], index * 3);
            }
          }
        }
      }
    }
  });

  if (channels) return downsampleChannels(color, albedo, normalBuffer, depth, size, full);
  // Box-filter down to the requested size.
  const pixels = new Uint8Array(size * size * 4);
  const n = supersample * supersample;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const sum = [0, 0, 0, 0];
      for (let dy = 0; dy < supersample; dy++) {
        for (let dx = 0; dx < supersample; dx++) {
          const i = ((y * supersample + dy) * full + x * supersample + dx) * 4;
          for (let c = 0; c < 4; c++) sum[c] += color[i + c];
        }
      }
      const alpha = sum[3] / n;
      const o = (y * size + x) * 4;
      for (let c = 0; c < 3; c++) pixels[o + c] = Math.round(alpha ? sum[c] / n * 255 / alpha : 0);
      pixels[o + 3] = Math.round(alpha);
    }
  }
  return pixels;
}

// Impostor channels at output size: albedo RGBA (alpha = coverage), normals averaged over covered samples (unit
// vectors), and depth as the nearest covered sample (-Infinity where empty).
function downsampleChannels(color, albedo, normals, depth, size, full) {
  const out = { albedo: new Uint8Array(size * size * 4), normal: new Float32Array(size * size * 3), depth: new Float32Array(size * size).fill(-Infinity) };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const sum = [0, 0, 0], n = [0, 0, 0];
      let covered = 0, nearest = -Infinity;
      for (let dy = 0; dy < supersample; dy++) {
        for (let dx = 0; dx < supersample; dx++) {
          const i = (y * supersample + dy) * full + x * supersample + dx;
          if (color[i * 4 + 3] === 0) continue;
          covered++;
          for (let c = 0; c < 3; c++) {
            sum[c] += albedo[i * 3 + c];
            n[c] += normals[i * 3 + c];
          }
          nearest = Math.max(nearest, depth[i]);
        }
      }
      const o = y * size + x;
      if (!covered) continue;
      for (let c = 0; c < 3; c++) out.albedo[o * 4 + c] = Math.round(sum[c] / covered);
      out.albedo[o * 4 + 3] = Math.round(255 * covered / (supersample * supersample));
      const length = Math.hypot(...n) || 1;
      out.normal.set(n.map(value => value / length), o * 3);
      out.depth[o] = nearest;
    }
  }
  return out;
}

// Hemi-octahedral (upper hemisphere, `hemi`) or full octahedral mapping between a unit view direction (y up, pointing
// from the plant toward the viewer) and grid coordinates in [-1, 1]². The same formulas belong in an impostor shader.
export function octahedralDirection(u, v, hemi = true) {
  let x, y, z;
  if (hemi) {
    x = (u + v) / 2;
    z = (u - v) / 2;
    y = 1 - Math.abs(x) - Math.abs(z);
  } else {
    x = u;
    z = v;
    y = 1 - Math.abs(u) - Math.abs(v);
    if (y < 0) {
      [x, z] = [(1 - Math.abs(z)) * Math.sign(x || 1), (1 - Math.abs(x)) * Math.sign(z || 1)];
    }
  }
  const length = Math.hypot(x, y, z);
  return [x / length, y / length, z / length];
}

// Octahedral impostor atlas: the plant rendered from `frames` × `frames` directions on the upper hemisphere (hemi) or
// whole sphere, one cell per direction, each framed on the plant's bounding sphere. Cell (i, j), counting from the
// top-left, is seen from octahedralDirection(2 (i + 0.5) / frames - 1, 2 (j + 0.5) / frames - 1). Returns RGBA
// albedo (unlit, alpha coverage), world-space normals packed as RGB = n * 0.5 + 0.5, and depth packed as
// 0.5 + 0.5 * (distance toward the viewer from the sphere centre) / radius (0 where empty), all in the same layout.
export function impostorAtlas(state, geometry, { frames = 8, size = 128, hemi = true, inflate } = {}) {
  const decode = imageDecoder({ inflate });
  const materials = renderTextures(state, geometry, decode);
  if (!Number.isInteger(frames) || frames < 2 || frames > 32) throw invalid("impostor.frames", "Impostor frames must be 2-32 per side");
  if (!Number.isInteger(size) || size < 16 || size > 512) throw invalid("impostor.size", "Impostor frame size must be 16-512 pixels");
  if (typeof hemi !== "boolean") throw invalid("impostor.hemi", "hemi must be true or false");
  if (frames * size > 4096) throw invalid("impostor.size", "frames × size must be at most 4096 pixels");
  const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
  const count = meshVertexCount(geometry), vertexAt = meshVectorReader(geometry, "vertices", 3);
  for (let i = 0; i < count; i++) {
    const point = vertexAt(i);
    for (let c = 0; c < 3; c++) {
      low[c] = Math.min(low[c], point[c]);
      high[c] = Math.max(high[c], point[c]);
    }
  }
  if (!count) low.fill(0), high.fill(0);
  const center = low.map((value, c) => (value + high[c]) / 2);
  let radius = 1e-3;
  for (let i = 0; i < count; i++) {
    const point = vertexAt(i);
    radius = Math.max(radius, Math.hypot(point[0] - center[0], point[1] - center[1], point[2] - center[2]));
  }
  radius *= 1.01;
  const width = frames * size;
  const albedo = new Uint8Array(width * width * 4), normal = new Uint8Array(width * width * 4), depth = new Uint8Array(width * width * 4);
  const directions = [];
  for (let j = 0; j < frames; j++) {
    for (let i = 0; i < frames; i++) {
      const direction = octahedralDirection(2 * (i + 0.5) / frames - 1, 2 * (j + 0.5) / frames - 1, hemi);
      directions.push(direction);
      const pitch = Math.max(-Math.PI / 2 + 1e-4, Math.min(Math.PI / 2 - 1e-4, Math.asin(direction[1])));
      const yaw = Math.atan2(direction[0], direction[2]);
      const view = { yaw, pitch, direction };
      const [cx, cy, cz] = camera(view)(center);
      const tile = renderView(state, geometry, view, size, null, { centerX: cx, centerY: cy, extent: 2 * radius }, materials, true);
      const filled = bleed(tile.albedo, size);
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const t = y * size + x, o = ((j * size + y) * width + i * size + x) * 4;
          albedo.set(filled.subarray(t * 4, t * 4 + 4), o);
          if (tile.depth[t] === -Infinity) continue;
          for (let c = 0; c < 3; c++) normal[o + c] = Math.round((tile.normal[t * 3 + c] * 0.5 + 0.5) * 255);
          normal[o + 3] = 255;
          const d = Math.round((0.5 + 0.5 * (tile.depth[t] - cz) / radius) * 255);
          depth[o] = depth[o + 1] = depth[o + 2] = Math.min(255, Math.max(1, d));
          depth[o + 3] = 255;
        }
      }
    }
  }
  return { width, height: width, frames, size, hemi, center, radius, directions, albedo, normal, depth,
    warnings: imageWarnings(state, decode) };
}

function imageWarnings(state, decode) {
  return undecodedSlots(state, decode).map(slot => "Image " + slot + " is not shown in the preview (only embedded PNGs " +
    "are decoded here); exports still include it.");
}

// Renders the given views side by side and returns { png, width, height, views, warnings }. `inflate` (Node's
// zlib.inflateSync) lets imported PNG textures show; JPEGs are listed in warnings and drawn without their image.
export function renderPreview(state, geometry, { views: names = ["front", "side", "top"], size = 512, background = "#dfe5e1",
  deflate, inflate } = {}) {
  if (!Array.isArray(names) || !names.length || names.length > 5 || names.some(name => !Object.hasOwn(views, name))) {
    throw invalid("views", "Choose 1 to 5 views", Object.keys(views));
  }
  if (!Number.isInteger(size) || size < 64 || size > 2048) throw invalid("size", "Size must be an integer between 64 and 2048");
  const fill = parseColor(background, "background");
  const decode = imageDecoder({ inflate });
  const materials = renderTextures(state, geometry, decode);
  const width = size * names.length, height = size;
  const pixels = new Uint8Array(width * height * 4);
  names.forEach((name, column) => {
    const tile = renderView(state, geometry, views[name], size, fill, undefined, materials);
    for (let y = 0; y < size; y++) {
      pixels.set(tile.subarray(y * size * 4, (y + 1) * size * 4), (y * width + column * size) * 4);
    }
  });
  return { png: png({ width, height, pixels }, { deflate }), width, height, views: names, warnings: imageWarnings(state, decode) };
}

// Billboard impostor atlas: the plant rendered with a transparent background from `planes` directions evenly spread
// over 180° (each plane is seen from both sides), cells side by side. Every cell shares one square frame of `extent`
// metres centred on the trunk axis, so a quad of that size at the plant's origin reproduces the crown silhouette.
// Transparent texels take their nearest opaque colour so mipmaps keep no dark halo.
export function billboardAtlas(state, geometry, { planes = 3, size = 512, inflate } = {}) {
  const decode = imageDecoder({ inflate });
  if (!Number.isInteger(planes) || planes < 1 || planes > 8) throw invalid("billboard.planes", "Billboard planes must be 1-8");
  if (!Number.isInteger(size) || size < 64 || size > 2048) throw invalid("billboard.size", "Billboard size must be 64-2048 pixels");
  const materials = renderTextures(state, geometry, decode);
  let radius = 0, bottom = Infinity, top = -Infinity;
  const count = meshVertexCount(geometry), vertexAt = meshVectorReader(geometry, "vertices", 3);
  for (let i = 0; i < count; i++) {
    const [x, y, z] = vertexAt(i);
    radius = Math.max(radius, Math.hypot(x, z));
    bottom = Math.min(bottom, y);
    top = Math.max(top, y);
  }
  if (!count) bottom = top = 0;
  const extent = Math.max(2 * radius, top - bottom, 1e-3) * 1.02;
  const base = Math.min(bottom, 0);
  const frame = { centerX: 0, centerY: base + extent / 2, extent };
  const width = size * planes;
  const pixels = new Uint8Array(width * size * 4);
  const cells = [];
  for (let k = 0; k < planes; k++) {
    const yaw = Math.PI * k / planes;
    const tile = bleed(renderView(state, geometry, { yaw, pitch: 0 }, size, null, frame, materials), size);
    for (let y = 0; y < size; y++) pixels.set(tile.subarray(y * size * 4, (y + 1) * size * 4), (y * width + k * size) * 4);
    cells.push({ yaw, uv: [k / planes, 0, (k + 1) / planes, 1] });
  }
  return { width, height: size, pixels, extent, bottom: base, top, radius, cells, warnings: imageWarnings(state, decode) };
}

function bleed(tile, size) {
  const out = Uint8Array.from(tile);
  for (let pass = 0; pass < 8; pass++) {
    const source = Uint8Array.from(out);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const o = (y * size + x) * 4;
        if (source[o + 3] || (source[o] | source[o + 1] | source[o + 2])) continue;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
          const n = (ny * size + nx) * 4;
          if (source[n + 3] || (source[n] | source[n + 1] | source[n + 2])) {
            out.set(source.subarray(n, n + 3), o);
            break;
          }
        }
      }
    }
  }
  return out;
}
