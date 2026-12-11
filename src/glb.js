import { project } from "./project.js";
import { mesh } from "./tree.js";
import { materialTextures, png, proceduralName, textureSources, usesNormalMaps, wraps } from "./textures.js";
import { foliageTints } from "./season.js";
import { materialColors, surfaces } from "./surfaces.js";
import { PlantsError } from "./errors.js";
import { imageInfo, isEmbedded, parseDataUrl } from "./images.js";
import { meshFaces, meshTriangleCount, meshVectorReader, meshVertexCount, packedMeshField, triangulatedIndices } from "./mesh-frame.js";

const align = size => Math.ceil(size / 4) * 4;
const linear = value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
const rgb = hex => [...[1, 3, 5].map(i => linear(parseInt(hex.slice(i, i + 2), 16) / 255)), 1];

const growthSteps = 8;

export function exportAges(age, animation) {
  return animation === "growth"
    ? [1, ...Array.from({ length: growthSteps }, (_, i) => i / growthSteps)]
    : [age];
}

// Binary buffer writer shared by single-plant and scene exports: accessors, buffer views, and the GLB container.
function writer() {
  const views = [];
  const accessors = [];
  const blocks = [];
  let byteLength = 0;
  return {
    views, accessors,
    // `type` is a glTF component type: 5126 float, 5125 uint32, 5122 int16, 5120 int8. Vertex attributes whose elements
    // are not a multiple of four bytes (VEC3 of int8 or int16) are padded to a four-byte stride, as glTF requires.
    accessor(data, components, type, { target, bounded = false, normalized = false } = {}) {
      const Kind = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array, 5122: Int16Array, 5120: Int8Array }[type];
      const array = data instanceof Kind ? data : Kind.from(data);
      const element = components * Kind.BYTES_PER_ELEMENT;
      const stride = target === 34962 && element % 4 ? align(element) : element;
      let bytes = new Uint8Array(array.buffer, array.byteOffset, array.byteLength);
      if (stride !== element) {
        const padded = new Uint8Array(stride * (array.length / components));
        for (let i = 0; i < array.length / components; i++) padded.set(bytes.subarray(i * element, (i + 1) * element), i * stride);
        bytes = padded;
      }
      const view = { buffer: 0, byteOffset: byteLength, byteLength: bytes.length };
      if (target) view.target = target;
      if (stride !== element) view.byteStride = stride;
      const definition = { bufferView: views.length, componentType: type,
        count: array.length / components, type: components === 1 ? "SCALAR" : "VEC" + components };
      if (normalized) definition.normalized = true;
      if (bounded) {
        definition.min = Array(components).fill(Infinity);
        definition.max = Array(components).fill(-Infinity);
        array.forEach((value, i) => {
          const axis = i % components;
          definition.min[axis] = Math.min(definition.min[axis], value);
          definition.max[axis] = Math.max(definition.max[axis], value);
        });
      }
      views.push(view);
      accessors.push(definition);
      blocks.push(bytes);
      byteLength += align(bytes.length);
      return accessors.length - 1;
    },
    view(bytes) {
      views.push({ buffer: 0, byteOffset: byteLength, byteLength: bytes.length });
      blocks.push(bytes);
      byteLength += align(bytes.length);
      return views.length - 1;
    },
    finish(data) {
      data.buffers.push({ byteLength });
      const json = new TextEncoder().encode(JSON.stringify(data));
      const jsonLength = align(json.length);
      const output = new Uint8Array(28 + jsonLength + byteLength);
      const header = new DataView(output.buffer);
      header.setUint32(0, 0x46546c67, true);
      header.setUint32(4, 2, true);
      header.setUint32(8, output.length, true);
      header.setUint32(12, jsonLength, true);
      header.setUint32(16, 0x4e4f534a, true);
      output.fill(0x20, 20, 20 + jsonLength);
      output.set(json, 20);
      const binary = 20 + jsonLength;
      header.setUint32(binary, byteLength, true);
      header.setUint32(binary + 4, 0x004e4942, true);
      blocks.forEach((block, i) => output.set(block, binary + 8 + views[i].byteOffset));
      return output;
    }
  };
}

// Stable 0-1 hash of a part ID, used as its wind phase so neighbouring branches do not sway in step.
function phaseOf(id) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) hash = Math.imul(hash ^ id.charCodeAt(i), 0x01000193);
  return ((hash ^ hash >>> 16) >>> 0) / 4294967296;
}

// Hierarchy level of every part: trunk 0, its branches 1, twigs 2 and deeper, and leaves, flowers, and fruit one
// level below the segment that carries them.
function partLevels(parts) {
  const parents = new Map(parts.map(part => [part.id, part.parent]));
  const levels = new Map();
  const level = id => {
    if (levels.has(id)) return levels.get(id);
    const parent = parents.get(id);
    const value = parent && parents.has(parent) ? level(parent) + 1 : parent ? 1 : 0;
    levels.set(id, value);
    return value;
  };
  for (const part of parts) level(part.id);
  return levels;
}

// Engine-facing description of the wind vertex data, stored in the mesh's extras (see docs/wind.md).
export function windMetadata(state, maxLevel, windData) {
  return {
    version: 2, units: "metres, Y-up", height: state.height, maxLevel,
    attributes: {
      _BRANCH_PIVOT: "VEC3: where the vertex's part attaches (segment base, leaf base, flower or fruit centre); rotate around it",
      _WIND_WEIGHT: "VEC3, value in x (y, z are 0): bend amount 0-1, (height above ground / plant height)^2",
      _BRANCH_LEVEL: "VEC3, value in x (y, z are 0): hierarchy level (0 trunk, 1 branch, 2+ twigs; leaves, flowers, fruit one below their shoot)",
      _WIND_PHASE: "VEC3, value in x (y, z are 0): per-part phase offset 0-1, stable across exports"
    },
    ...(windData === "uv" ? { uv: { TEXCOORD_1: "[weight, phase]", TEXCOORD_2: "[pivot.x, pivot.y]", TEXCOORD_3: "[pivot.z, level]" } } : {})
  };
}

// Per-vertex tangents for normal mapping, as glTF wants them: xyz along +u, orthogonal to the normal, and w chosen
// so that cross(normal, tangent) * w points up the image (towards smaller v, the normal map's +Y). Accumulated over
// every triangle a vertex touches; vertices without usable UV gradients get any vector perpendicular to the normal.
export function tangents(geometry) {
  const count = meshVertexCount(geometry);
  const vertices = meshVectorReader(geometry, "vertices", 3);
  const normals = meshVectorReader(geometry, "normals", 3);
  const uv = meshVectorReader(geometry, "uv", 2);
  const along = Array.from({ length: count }, () => [0, 0, 0]);
  const across = Array.from({ length: count }, () => [0, 0, 0]);
  for (const { key } of surfaces) {
    for (const face of meshFaces(geometry, key)) {
      for (let k = 1; k + 1 < face.length; k++) {
        const [a, b, c] = [face[0] - 1, face[k] - 1, face[k + 1] - 1];
        const start = vertices(a), startUv = uv(a);
        const e1 = vertices(b).map((x, i) => x - start[i]);
        const e2 = vertices(c).map((x, i) => x - start[i]);
        const uv1 = uv(b), uv2 = uv(c);
        const [du1, dv1] = [uv1[0] - startUv[0], uv1[1] - startUv[1]];
        const [du2, dv2] = [uv2[0] - startUv[0], uv2[1] - startUv[1]];
        const det = du1 * dv2 - du2 * dv1;
        if (Math.abs(det) < 1e-12) continue;
        const s = e1.map((x, i) => (x * dv2 - e2[i] * dv1) / det);
        const t = e2.map((x, i) => (x * du1 - e1[i] * du2) / det);
        for (const v of [a, b, c]) {
          for (let i = 0; i < 3; i++) { along[v][i] += s[i]; across[v][i] += t[i]; }
        }
      }
    }
  }
  const out = [];
  for (let v = 0; v < count; v++) {
    const n = normals(v);
    const dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
    let t = along[v].map((x, i) => x - n[i] * dot(n, along[v]));
    if (Math.hypot(...t) < 1e-12) t = Math.abs(n[0]) < 0.9 ? [1 - n[0] * n[0], -n[0] * n[1], -n[0] * n[2]] : [-n[1] * n[0], 1 - n[1] * n[1], -n[1] * n[2]];
    const length = Math.hypot(...t) || 1;
    t = t.map(x => x / length);
    const bitangent = [n[1] * t[2] - n[2] * t[1], n[2] * t[0] - n[0] * t[2], n[0] * t[1] - n[1] * t[0]];
    // across[] points towards larger v; the normal map's +Y points the other way.
    out.push(...t, dot(bitangent, across[v]) > 0 ? -1 : 1);
  }
  return out;
}

// Adds one plant as a glTF mesh: shared vertex attributes (with branch pivots, wind weights, hierarchy levels, and
// phases) and one primitive per surface material. Bark and foliage are always the plant's first two materials;
// flower and fruit materials are added only when used. With windData "uv", the wind data is also packed into
// TEXCOORD_1-3 for engines that drop custom attributes. Returns the mesh, its primitives, and the wind weights.
// With `quantize`, positions are int16 in a box around the plant and normals and tangents normalized int8
// (KHR_mesh_quantization); the returned `dequantize` ({ translation, scale }) maps them back to metres and belongs on
// the node that holds the mesh. _BRANCH_PIVOT (and UV-packed pivots) use the same quantized space as the positions.
function plantMesh(out, materials, textures, state, geometry, { windData = "attributes", quantize = false } = {}) {
  const { parts } = geometry;
  const vertices = packedMeshField(geometry, "vertices") ?? geometry.vertices.flat();
  const normals = packedMeshField(geometry, "normals") ?? geometry.normals.flat();
  const uv = packedMeshField(geometry, "uv") ?? geometry.uv.flat();
  const box = quantize ? quantization(vertices) : null;
  const place = box ? point => point.map((value, i) => (value - box.translation[i]) / box.scale) : point => point;
  const snorm8 = values => values.map(value => Math.round(Math.max(-1, Math.min(1, value)) * 127));
  const attributes = box ? {
    POSITION: out.accessor(vertices.map((value, i) => Math.round((value - box.translation[i % 3]) / box.scale)), 3, 5122, { target: 34962, bounded: true }),
    NORMAL: out.accessor(snorm8(normals), 3, 5120, { target: 34962, normalized: true }),
    TEXCOORD_0: out.accessor(uv, 2, 5126, { target: 34962 })
  } : {
    POSITION: out.accessor(vertices, 3, 5126, { target: 34962, bounded: true }),
    NORMAL: out.accessor(normals, 3, 5126, { target: 34962 }),
    TEXCOORD_0: out.accessor(uv, 2, 5126, { target: 34962 })
  };
  if (usesNormalMaps(state)) {
    attributes.TANGENT = box ? out.accessor(snorm8(tangents(geometry)), 4, 5120, { target: 34962, normalized: true })
      : out.accessor(tangents(geometry), 4, 5126, { target: 34962 });
  }
  // Seasonal palettes (e.g. autumn) colour each leaf through COLOR_0; wood vertices stay white.
  const tints = foliageTints(state, geometry);
  if (tints) {
    attributes.COLOR_0 = out.accessor(Array.from(tints, linear), 3, 5126, { target: 34962 });
  }
  const windCount = parts.reduce((count, part) => count + part.count, 0);
  const pivots = new Float32Array(windCount * 3);
  const weights = new Float64Array(windCount);
  const levels = new Uint32Array(windCount);
  const phases = new Float64Array(windCount);
  const depth = partLevels(parts);
  let index = 0;
  for (const part of parts) {
    const level = depth.get(part.id);
    const phase = phaseOf(part.id);
    const pivot = place(part.pivot);
    for (let i = part.first; i < part.first + part.count; i++) {
      pivots.set(pivot, index * 3);
      weights[index] = windWeight(vertices[i * 3 + 1], state.height);
      levels[index] = level;
      phases[index] = phase;
      index++;
    }
  }
  attributes._BRANCH_PIVOT = out.accessor(pivots, 3, 5126, { target: 34962 });
  // The scalars are stored as VEC3 (value in x): Blender 4.2-5.1's glTF importer fails at random on custom attributes
  // of different widths (it fills them in hash-set order), and VEC3 matches _BRANCH_PIVOT. A shader that declares
  // them as float still reads x. Wind metadata version 2 records this.
  const padded = values => {
    const result = new Float32Array(values.length * 3);
    for (let i = 0; i < values.length; i++) result[i * 3] = values[i];
    return result;
  };
  attributes._WIND_WEIGHT = out.accessor(padded(weights), 3, 5126, { target: 34962 });
  attributes._BRANCH_LEVEL = out.accessor(padded(levels), 3, 5126, { target: 34962 });
  attributes._WIND_PHASE = out.accessor(padded(phases), 3, 5126, { target: 34962 });
  if (windData === "uv") {
    const pairs = (first, second) => {
      const result = new Float32Array(windCount * 2);
      for (let i = 0; i < windCount; i++) {
        result[i * 2] = first(i);
        result[i * 2 + 1] = second(i);
      }
      return result;
    };
    attributes.TEXCOORD_1 = out.accessor(pairs(i => weights[i], i => phases[i]), 2, 5126, { target: 34962 });
    attributes.TEXCOORD_2 = out.accessor(pairs(i => pivots[i * 3], i => pivots[i * 3 + 1]), 2, 5126, { target: 34962 });
    attributes.TEXCOORD_3 = out.accessor(pairs(i => pivots[i * 3 + 2], i => levels[i]), 2, 5126, { target: 34962 });
  }
  let maxLevel = 0;
  for (const level of depth.values()) maxLevel = Math.max(maxLevel, level);

  const colors = materialColors(state, Boolean(tints));
  const sources = textureSources(state);
  const primitives = [];
  for (const [group, surface] of surfaces.entries()) {
    const hasFaces = meshTriangleCount(geometry, surface.key) > 0;
    if (!hasFaces && group > 1) continue;
    const definition = { name: surface.name, doubleSided: surface.doubleSided,
      pbrMetallicRoughness: { baseColorFactor: rgb(colors[group]), metallicFactor: 0, roughnessFactor: surface.roughness } };
    const source = surface.texture && sources[surface.texture];
    if (source?.color) {
      definition.pbrMetallicRoughness.baseColorTexture = { index: textures.color(state, surface.texture) };
      if (surface.cutout) Object.assign(definition, { alphaMode: "MASK", alphaCutoff: 0.5 });
    }
    if (source?.normal) definition.normalTexture = { index: textures.normal(state, surface.texture) };
    materials.push(definition);
    const material = materials.length - 1;
    if (!hasFaces) continue;
    const indices = triangulatedIndices(geometry, surface.key);
    // Quantized meshes use 16-bit indices when they fit.
    const narrow = box && vertices.length / 3 <= 65535;
    primitives.push({ attributes, material, indices: out.accessor(indices, 1, narrow ? 5123 : 5125, { target: 34963 }) });
  }
  const wind = windMetadata(state, maxLevel, windData);
  if (box) wind.quantized = "POSITION and _BRANCH_PIVOT are int16 / quantized units; the mesh node's translation and scale convert them to metres";
  return { mesh: { primitives, extras: { plants3dWind: wind } }, primitives, weights, dequantize: box };
}

// A uniform quantization box: integers in [-32767, 32767] around the centre of the vertices' bounds.
function quantization(vertices) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < vertices.length; i++) {
    min[i % 3] = Math.min(min[i % 3], vertices[i]);
    max[i % 3] = Math.max(max[i % 3], vertices[i]);
  }
  if (!vertices.length) return { translation: [0, 0, 0], scale: 1 };
  const translation = min.map((value, i) => (value + max[i]) / 2);
  const half = Math.max(1e-6, ...max.map((value, i) => (value - min[i]) / 2));
  return { translation, scale: half / 32767 };
}

// Composes an instance transform (position p, rotation r radians about +Y, uniform scale σ) with a dequantization
// box D (translation t, uniform scale s): `nodes` gives the TRS of I·D for a plain node; `instance` gives D⁻¹·I·D for
// EXT_mesh_gpu_instancing, whose transforms apply before the node's own (D).
function composed({ position, rotation, scale }, box) {
  const t = box?.translation ?? [0, 0, 0], s = box?.scale ?? 1;
  const [c, n] = [Math.cos(rotation), Math.sin(rotation)];
  const turned = [c * t[0] + n * t[2], t[1], -n * t[0] + c * t[2]].map(value => value * scale);
  const quaternion = [0, Math.sin(rotation / 2), 0, Math.cos(rotation / 2)];
  return {
    nodes: { translation: position.map((value, i) => value + turned[i]), rotation: quaternion, scale: [scale * s, scale * s, scale * s] },
    instance: { translation: position.map((value, i) => (value + turned[i] - t[i]) / s), rotation: quaternion, scale: [scale, scale, scale] }
  };
}

// Images and textures, added on first use and shared between materials and plants: procedural bark and leaf
// textures and normal maps (PNG), and imported images embedded as they are (PNG or JPEG). Bark repeats; leaves and
// petals clamp. `finish(data)` writes them into the glTF JSON when any were used.
function textureTable(out) {
  const images = [], textures = [], byKey = new Map();
  const names = { bark: "Bark", leaf: "Leaf", petal: "Petal" };
  function texture(key, wrap, name, encode) {
    const id = key + (wrap ? ":repeat" : ":clamp");
    if (!byKey.has(id)) {
      let image = images.findIndex(entry => entry.key === key);
      if (image < 0) {
        const { bytes, mime } = encode();
        images.push({ key, entry: { bufferView: out.view(bytes), mimeType: mime, name } });
        image = images.length - 1;
      }
      textures.push({ sampler: wrap ? 0 : 1, source: image });
      byKey.set(id, textures.length - 1);
    }
    return byKey.get(id);
  }
  function imported(state, slot) {
    const source = state.images[slot];
    if (!isEmbedded(source)) {
      throw new PlantsError("INVALID_IMAGE", "Image " + slot + " (" + source + ") is a file path; embed it as a data URL " +
        "before exporting (the CLI does this for you)", { field: "images." + slot });
    }
    const { mime, bytes } = parseDataUrl(source, slot);
    imageInfo(bytes, slot);
    return { mime, bytes };
  }
  function pick(state, slot, kind) {
    const key = kind === "color" ? slot : slot + "Normal";
    const label = names[slot] + (kind === "color" ? "" : " normal");
    if (textureSources(state)[slot][kind] === "image") {
      return texture("image:" + state.images[key], wraps[slot], label + " (imported)", () => imported(state, key));
    }
    const built = (slot === "bark" ? "bark" : "leaf") + (kind === "color" ? "" : "Normal");
    return texture("procedural:" + proceduralName(built, state.barkStyle), wraps[slot], label.replace("Petal", "Leaf"),
      () => ({ bytes: png(materialTextures(state.barkStyle)[built]), mime: "image/png" }));
  }
  return {
    color: (state, slot) => pick(state, slot, "color"),
    normal: (state, slot) => pick(state, slot, "normal"),
    finish(data) {
      if (!textures.length) return;
      data.images = images.map(image => image.entry);
      data.samplers = [
        { magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 },
        { magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071 }
      ];
      data.textures = textures;
    }
  };
}

export const windDataModes = ["attributes", "uv"];

export function glb(input, { animation = "none", meshAtAge, windData = "attributes", quantize = false } = {}) {
  if (!["none", "growth", "wind"].includes(animation)) throw new Error("Invalid GLB animation");
  if (!windDataModes.includes(windData)) throw new Error("Invalid wind data mode");
  if (quantize && animation !== "none") {
    throw new PlantsError("INVALID_PARAMETER", "Quantized GLBs cannot carry growth or wind animation", { field: "quantize" });
  }
  const state = project(input);
  const age = animation === "growth" ? 1 : state.age;
  const geometry = meshAtAge?.(age) ?? mesh({ ...state, age });
  const out = writer();
  const materials = [];
  const textures = textureTable(out);
  const { mesh: plant, primitives, weights, dequantize } = plantMesh(out, materials, textures, state, geometry, { windData, quantize });
  const data = {
    asset: { version: "2.0", generator: "Plants 3D Studio" },
    scene: 0, scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name: "Plant", extras: { plants3dLod: lodHints(state, geometry) } }],
    meshes: [plant], materials, accessors: out.accessors, bufferViews: out.views, buffers: []
  };
  if (dequantize) {
    // The quantized mesh sits on a child node that scales it back to metres; the Plant node (and any colliders) stay
    // in metres.
    data.nodes = [{ name: "Plant", children: [1], extras: data.nodes[0].extras },
      { name: "Plant mesh", mesh: 0, translation: dequantize.translation, scale: Array(3).fill(dequantize.scale) }];
    data.extensionsUsed = ["KHR_mesh_quantization"];
    data.extensionsRequired = ["KHR_mesh_quantization"];
  }
  textures.finish(data);

  function animate(name, times, frames, keyWeights) {
    const targets = frames.map(frame => ({
      POSITION: out.accessor(frame, 3, 5126, { target: 34962, bounded: true })
    }));
    for (const primitive of primitives) primitive.targets = targets;
    data.meshes[0].weights = keyWeights.slice(0, frames.length);
    data.animations = [{
      name,
      samplers: [{
        input: out.accessor(times, 1, 5126, { bounded: true }),
        output: out.accessor(keyWeights, 1, 5126), interpolation: "LINEAR"
      }],
      channels: [{ sampler: 0, target: { node: 0, path: "weights" } }]
    }];
  }

  if (animation === "growth") {
    const steps = growthSteps;
    const times = Array.from({ length: steps + 1 }, (_, i) => i * 5 / steps);
    const frames = times.slice(0, -1).map((_, i) => growthOffsets(geometry, meshAtAge?.(i / steps) ?? mesh({ ...state, age: i / steps })));
    const keyWeights = times.flatMap((_, i) => frames.map((_, j) => Number(i === j)));
    animate("Growth", times, frames, keyWeights);
  } else if (animation === "wind") {
    const displacement = geometry.vertices.flatMap(([x, y, z], i) => {
      const bend = weights[i] * state.height * 0.035;
      return [bend, 0, bend * Math.sin(x * 0.65 + z * 0.37 + y * 0.4) * 0.45];
    });
    animate("Wind", [0, 1, 2, 3, 4], [displacement], [0, 1, 0, -1, 0]);
  }
  addColliders(data, geometry.colliders);
  return out.finish(data);
}

// Unit quaternion [x, y, z, w] turning +Y onto the unit vector `to`.
function rotationFromY([x, y, z]) {
  if (y < -0.999999) return [1, 0, 0, 0];
  const w = 1 + y, length = Math.hypot(z, w, x);
  return [z / length, 0, -x / length, w / length];
}

// Static collision capsules as child nodes of the plant (KHR_implicit_shapes + KHR_physics_rigid_bodies, neither
// required), each named after its segment and also listed in the plant node's extras for engines without them.
function addColliders(data, colliders = []) {
  if (!colliders.length) return;
  const shapes = [], children = [];
  for (const { id, start, end, radius } of colliders) {
    const axis = [end[0] - start[0], end[1] - start[1], end[2] - start[2]];
    const height = Math.hypot(...axis);
    shapes.push({ type: "capsule", capsule: { height, radiusTop: radius, radiusBottom: radius } });
    children.push(data.nodes.length);
    data.nodes.push({
      name: "Collider " + id,
      translation: start.map((value, i) => value + axis[i] / 2),
      rotation: rotationFromY(axis.map(value => value / (height || 1))),
      extensions: { KHR_physics_rigid_bodies: { collider: { geometry: { shape: shapes.length - 1 } } } },
      extras: { segment: id.replace(/#\d+$/, "") }
    });
  }
  data.nodes[0].children = [...data.nodes[0].children ?? [], ...children];
  data.nodes[0].extras = { ...data.nodes[0].extras, plants3dColliders: colliders.map(({ id, start, end, radius }) =>
    ({ id, start, end, radius })) };
  data.extensions = { ...data.extensions, KHR_implicit_shapes: { shapes } };
  data.extensionsUsed = [...new Set([...data.extensionsUsed ?? [], "KHR_implicit_shapes", "KHR_physics_rigid_bodies"])];
}

// A scene of instanced plants: each asset ({ name, state, geometry, extras? }) becomes one mesh stored once, and each
// instance ({ name, asset, position, rotation (radians about +Y), scale, extras? }) a node that references it.
// `instancing: "gpu"` writes one node per asset with EXT_mesh_gpu_instancing (one draw per asset and material instead
// of one per tree; instance names are kept in the node's extras as plants3dInstances); `quantize` stores each asset with
// KHR_mesh_quantization. Both are required extensions when used.
export const instancingModes = ["nodes", "gpu"];

export function glbScene(assets, instances, { name = "Forest", instancing = "nodes", quantize = false } = {}) {
  if (!instancingModes.includes(instancing)) throw new Error("Invalid instancing mode");
  const out = writer();
  const materials = [];
  const textures = textureTable(out);
  const boxes = [];
  const meshes = assets.map(asset => {
    const { mesh: plant, dequantize } = plantMesh(out, materials, textures, project(asset.state), asset.geometry, { quantize });
    boxes.push(dequantize);
    return { ...plant, name: asset.name, ...(asset.extras ? { extras: asset.extras } : {}) };
  });
  let children;
  if (instancing === "gpu") {
    children = assets.map((asset, index) => {
      const members = instances.filter(instance => instance.asset === index);
      if (!members.length) return null;
      const transforms = members.map(instance => composed(instance, boxes[index]).instance);
      const box = boxes[index];
      // Rotation and scale default to identity. Translation also carries the instance count.
      const attributes = { TRANSLATION: out.accessor(transforms.flatMap(t => t.translation), 3, 5126) };
      if (transforms.some(t => t.rotation[0] !== 0 || t.rotation[1] !== 0 || t.rotation[2] !== 0 || t.rotation[3] !== 1)) {
        attributes.ROTATION = out.accessor(transforms.flatMap(t => t.rotation), 4, 5126);
      }
      if (transforms.some(t => t.scale.some(value => value !== 1))) {
        attributes.SCALE = out.accessor(transforms.flatMap(t => t.scale), 3, 5126);
      }
      return {
        name: asset.name, mesh: index,
        ...(box ? { translation: box.translation, scale: Array(3).fill(box.scale) } : {}),
        extensions: { EXT_mesh_gpu_instancing: { attributes } },
        extras: { ...asset.extras, plants3dInstances: members.map(instance => instance.name) }
      };
    }).filter(Boolean);
  } else {
    children = instances.map(instance => ({
      name: instance.name, mesh: instance.asset, ...composed(instance, boxes[instance.asset]).nodes,
      ...(instance.extras ? { extras: instance.extras } : {})
    }));
  }
  const nodes = [{ name, children: children.map((_, i) => i + 1) }, ...children];
  const data = {
    asset: { version: "2.0", generator: "Plants 3D Studio" },
    scene: 0, scenes: [{ nodes: [0] }], nodes, meshes, materials,
    accessors: out.accessors, bufferViews: out.views, buffers: []
  };
  const required = [...instancing === "gpu" ? ["EXT_mesh_gpu_instancing"] : [], ...quantize ? ["KHR_mesh_quantization"] : []];
  if (required.length) Object.assign(data, { extensionsUsed: required, extensionsRequired: required });
  textures.finish(data);
  return out.finish(data);
}

// Draw calls a scene needs: one per primitive per mesh node, or per asset with GPU instancing.
export const meshDrawCalls = geometry => surfaces.filter(({ key }) => meshTriangleCount(geometry, key) > 0).length;

export function drawCalls(assets, instances, instancing = "nodes") {
  const primitives = assets.map(asset => meshDrawCalls(asset.geometry));
  return instancing === "gpu"
    ? primitives.filter((_, index) => instances.some(instance => instance.asset === index)).reduce((a, b) => a + b, 0)
    : instances.reduce((sum, instance) => sum + primitives[instance.asset], 0);
}

function windWeight(y, height) {
  return Math.min(1, Math.max(0, y / height)) ** 2;
}

function growthOffsets(mature, younger) {
  const present = new Map(younger.parts.map(part => [part.id, part]));
  const older = new Map(mature.parts.map(part => [part.id, part]));
  const offsets = [];
  for (const part of mature.parts) {
    const actual = present.get(part.id);
    let ancestor = part.parent;
    while (ancestor && !present.has(ancestor)) ancestor = older.get(ancestor)?.parent;
    const anchor = present.get(ancestor)?.pivot ?? [0, 0, 0];
    for (let i = 0; i < part.count; i++) {
      const target = actual ? younger.vertices[actual.first + i] : anchor;
      offsets.push(...mature.vertices[part.first + i].map((value, axis) => target[axis] - value));
    }
  }
  return offsets;
}

// LOD switching hints shared by plant and impostor GLBs: the bounding sphere, and the fraction of the screen height
// its diameter covers below which an engine should switch to the next level (LOD 0 → 1 → 2 → impostor), with a
// dither crossfade over `crossfade` of that range. Engines that do their own LOD selection can ignore them.
export const lodScreenSizes = { lod0: 0.45, lod1: 0.2, lod2: 0.08, impostor: 0.01 };
export function lodHints(state, geometry) {
  const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
  const packed = packedMeshField(geometry, "vertices");
  const count = meshVertexCount(geometry);
  for (let i = 0; i < count; i++) {
    for (let c = 0; c < 3; c++) {
      const value = packed ? packed[i * 3 + c] : geometry.vertices[i][c];
      low[c] = Math.min(low[c], value);
      high[c] = Math.max(high[c], value);
    }
  }
  if (!count) low.fill(0), high.fill(0);
  const center = low.map((value, c) => (value + high[c]) / 2);
  let radius = 0;
  for (let i = 0; i < count; i++) {
    const x = (packed ? packed[i * 3] : geometry.vertices[i][0]) - center[0];
    const y = (packed ? packed[i * 3 + 1] : geometry.vertices[i][1]) - center[1];
    const z = (packed ? packed[i * 3 + 2] : geometry.vertices[i][2]) - center[2];
    radius = Math.max(radius, Math.hypot(x, y, z));
  }
  const round = value => Math.round(value * 1e4) / 1e4;
  return { lod: state.lod, boundingSphere: { center: center.map(round), radius: round(radius) },
    switchBelowScreenSize: lodScreenSizes, crossfade: { mode: "dither", width: 0.1 } };
}

// Octahedral impostor (render.js impostorAtlas): one quad, 2 × radius square, centred on the bounding sphere and
// facing +Z. A shader turns it toward the camera and picks (and blends) atlas cells by view direction; mesh extras
// plants3dImpostor document the layout. The albedo atlas is the base colour (alpha-masked); the normal and depth
// atlases are extra textures for that shader (listed in the extras, not bound to the material).
export function impostorGlb(input, atlas, { deflate, geometry } = {}) {
  const state = project(input);
  const out = writer();
  const [cx, cy, cz] = atlas.center;
  const r = atlas.radius;
  const positions = [cx - r, cy - r, cz, cx + r, cy - r, cz, cx + r, cy + r, cz, cx - r, cy + r, cz];
  const attributes = {
    POSITION: out.accessor(positions, 3, 5126, { target: 34962, bounded: true }),
    NORMAL: out.accessor([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3, 5126, { target: 34962 }),
    TEXCOORD_0: out.accessor([0, 1, 1, 1, 1, 0, 0, 0], 2, 5126, { target: 34962 })
  };
  const primitive = { attributes, material: 0, indices: out.accessor([0, 1, 2, 0, 2, 3], 1, 5125, { target: 34963 }) };
  const image = pixels => out.view(png({ width: atlas.width, height: atlas.height, pixels }, { deflate }));
  const images = [["albedo", atlas.albedo], ["normal", atlas.normal], ["depth", atlas.depth]]
    .map(([name, pixels]) => ({ bufferView: image(pixels), mimeType: "image/png", name: "Impostor " + name }));
  const round = value => Math.round(value * 1e5) / 1e5;
  const layout = {
    layout: atlas.hemi ? "hemi-octahedral" : "octahedral", frames: atlas.frames, frameSize: atlas.size,
    center: atlas.center.map(round), radius: round(r),
    textures: { albedo: 0, normal: 1, depth: 2 },
    cell: "cell (i, j) from the top-left shows the plant seen from octahedralDirection(2 (i + 0.5) / frames - 1, 2 (j + 0.5) / frames - 1)",
    direction: atlas.hemi
      ? "hemi-octahedral: x = (u + v) / 2, z = (u - v) / 2, y = 1 - |x| - |z|, normalised (y up, toward the viewer)"
      : "octahedral: x = u, z = v, y = 1 - |u| - |v|; where y < 0, (x, z) = ((1 - |z|) sign x, (1 - |x|) sign z); normalised",
    framing: "each cell is a 2 × radius square centred on the bounding sphere centre, screen up = world up projected",
    normalEncoding: "world-space unit normal, rgb = n * 0.5 + 0.5, alpha 0 where empty",
    depthEncoding: "r = 0.5 + 0.5 * (distance toward the viewer from the sphere centre) / radius, 0 where empty"
  };
  const data = {
    asset: { version: "2.0", generator: "Plants 3D Studio" },
    scene: 0, scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name: "Impostor", ...(geometry ? { extras: { plants3dLod: lodHints(state, geometry) } } : {}) }],
    meshes: [{ name: "Impostor", primitives: [primitive], extras: { plants3dImpostor: layout } }],
    materials: [{ name: "Impostor", doubleSided: true, alphaMode: "MASK", alphaCutoff: 0.5,
      pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0, roughnessFactor: 0.8 } }],
    images, samplers: [{ magFilter: 9729, minFilter: 9729, wrapS: 33071, wrapT: 33071 }],
    textures: images.map((_, source) => ({ sampler: 0, source })),
    accessors: out.accessors, bufferViews: out.views, buffers: []
  };
  return out.finish(data);
}

// Far-distance impostor: crossed, double-sided quads textured from a billboard atlas (render.js billboardAtlas), with
// an alpha-masked material so the crown keeps its silhouette. The quads stand on the plant's origin.
export function billboardGlb(input, atlas, { deflate } = {}) {
  const state = project(input);
  const out = writer();
  const positions = [], normals = [], uvs = [], indices = [];
  const half = atlas.extent / 2;
  for (const cell of atlas.cells) {
    const right = [Math.cos(cell.yaw), 0, -Math.sin(cell.yaw)];
    const facing = [Math.sin(cell.yaw), 0, Math.cos(cell.yaw)];
    const first = positions.length / 3;
    const [u0, , u1] = cell.uv;
    for (const [side, up, u, v] of [[-1, 0, u0, 1], [1, 0, u1, 1], [1, 1, u1, 0], [-1, 1, u0, 0]]) {
      positions.push(right[0] * side * half, atlas.bottom + up * atlas.extent, right[2] * side * half);
      normals.push(...facing);
      uvs.push(u, v);
    }
    indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
  }
  const attributes = {
    POSITION: out.accessor(positions, 3, 5126, { target: 34962, bounded: true }),
    NORMAL: out.accessor(normals, 3, 5126, { target: 34962 }),
    TEXCOORD_0: out.accessor(uvs, 2, 5126, { target: 34962 })
  };
  const primitive = { attributes, material: 0, indices: out.accessor(indices, 1, 5125, { target: 34963 }) };
  const image = out.view(png({ width: atlas.width, height: atlas.height, pixels: atlas.pixels }, { deflate }));
  const data = {
    asset: { version: "2.0", generator: "Plants 3D Studio" },
    scene: 0, scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name: "Billboard" }],
    meshes: [{ name: "Billboard", primitives: [primitive], extras: { plants3dBillboard: {
      planes: atlas.cells.length, size: atlas.height, extent: atlas.extent, bottom: atlas.bottom, top: atlas.top,
      radius: atlas.radius, cells: atlas.cells, height: state.height } } }],
    materials: [{ name: "Billboard", doubleSided: true, alphaMode: "MASK", alphaCutoff: 0.5,
      pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0, roughnessFactor: 0.8 } }],
    images: [{ bufferView: image, mimeType: "image/png", name: "Billboard atlas" }],
    samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071 }],
    textures: [{ sampler: 0, source: 0 }],
    accessors: out.accessors, bufferViews: out.views, buffers: []
  };
  return out.finish(data);
}
