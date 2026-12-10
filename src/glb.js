import { project } from "./project.js";
import { mesh } from "./tree.js";
import { materialTextures, png } from "./textures.js";
import { foliageTints } from "./season.js";
import { faceGroups, surfaceColors, surfaces } from "./surfaces.js";

const align = size => Math.ceil(size / 4) * 4;
const linear = value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
const rgb = hex => [...[1, 3, 5].map(i => linear(parseInt(hex.slice(i, i + 2), 16) / 255)), 1];

const growthSteps = 8;

export function exportAges(age, animation) {
  return animation === "growth"
    ? [1, ...Array.from({ length: growthSteps }, (_, i) => i / growthSteps)]
    : [age];
}

export function glb(input, { animation = "none", meshAtAge } = {}) {
  if (!["none", "growth", "wind"].includes(animation)) throw new Error("Invalid GLB animation");
  const state = project(input);
  const age = animation === "growth" ? 1 : state.age;
  const geometry = meshAtAge?.(age) ?? mesh({ ...state, age });
  const { vertices, normals, uv, parts } = geometry;
  const views = [];
  const accessors = [];
  const blocks = [];
  let byteLength = 0;

  function accessor(data, components, type, { target, bounded = false } = {}) {
    const array = type === 5125 ? Uint32Array.from(data) : Float32Array.from(data);
    const bytes = new Uint8Array(array.buffer);
    const view = { buffer: 0, byteOffset: byteLength, byteLength: bytes.length };
    if (target) view.target = target;
    const definition = { bufferView: views.length, componentType: type,
      count: array.length / components, type: components === 1 ? "SCALAR" : "VEC" + components };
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
  }

  const attributes = {
    POSITION: accessor(vertices.flat(), 3, 5126, { target: 34962, bounded: true }),
    NORMAL: accessor(normals.flat(), 3, 5126, { target: 34962 }),
    TEXCOORD_0: accessor(uv.flat(), 2, 5126, { target: 34962 })
  };
  // Seasonal palettes (e.g. autumn) colour each leaf through COLOR_0; wood vertices stay white.
  const tints = foliageTints(state, geometry);
  if (tints) {
    attributes.COLOR_0 = accessor(Array.from(tints, linear), 3, 5126, { target: 34962 });
  }
  const pivots = [];
  const weights = [];
  for (const part of parts) {
    for (let i = part.first; i < part.first + part.count; i++) {
      pivots.push(...part.pivot);
      weights.push(windWeight(vertices[i][1], state.height));
    }
  }
  attributes._BRANCH_PIVOT = accessor(pivots, 3, 5126, { target: 34962 });
  attributes._WIND_WEIGHT = accessor(weights, 1, 5126, { target: 34962 });

  // Bark and foliage are always materials 0 and 1, as before; flower materials are added only when used.
  const groups = faceGroups(geometry);
  const colors = surfaceColors(state, Boolean(tints));
  const materials = [];
  const primitives = [];
  for (const [group, faces] of groups.entries()) {
    if (!faces.length && group > 1) continue;
    const surface = surfaces[group];
    const definition = { name: surface.name, doubleSided: surface.doubleSided,
      pbrMetallicRoughness: { baseColorFactor: rgb(colors[group]), metallicFactor: 0, roughnessFactor: surface.roughness } };
    if (state.textures === "procedural" && surface.texture) {
      definition.pbrMetallicRoughness.baseColorTexture = { index: surface.texture === "bark" ? 0 : 1 };
      if (surface.cutout) Object.assign(definition, { alphaMode: "MASK", alphaCutoff: 0.5 });
    }
    materials.push(definition);
    const material = materials.length - 1;
    if (!faces.length) continue;
    const indices = [];
    for (const face of faces) {
      for (let i = 1; i + 1 < face.length; i++) indices.push(face[0] - 1, face[i] - 1, face[i + 1] - 1);
    }
    primitives.push({ attributes, material, indices: accessor(indices, 1, 5125, { target: 34963 }) });
  }

  const data = {
    asset: { version: "2.0", generator: "Plants 3D Studio" },
    scene: 0, scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name: "Plant" }],
    meshes: [{ primitives }], materials, accessors, bufferViews: views, buffers: []
  };

  if (state.textures === "procedural") {
    const { bark, leaf } = materialTextures();
    data.images = [bark, leaf].map((texture, index) => {
      const bytes = png(texture);
      views.push({ buffer: 0, byteOffset: byteLength, byteLength: bytes.length });
      blocks.push(bytes);
      byteLength += align(bytes.length);
      return { bufferView: views.length - 1, mimeType: "image/png", name: index ? "Leaf" : "Bark" };
    });
    data.samplers = [
      { magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 },
      { magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071 }
    ];
    data.textures = [{ sampler: 0, source: 0 }, { sampler: 1, source: 1 }];
  }

  function animate(name, times, frames, keyWeights) {
    const targets = frames.map(frame => ({
      POSITION: accessor(frame, 3, 5126, { target: 34962, bounded: true })
    }));
    for (const primitive of primitives) primitive.targets = targets;
    data.meshes[0].weights = keyWeights.slice(0, frames.length);
    data.animations = [{
      name,
      samplers: [{
        input: accessor(times, 1, 5126, { bounded: true }),
        output: accessor(keyWeights, 1, 5126), interpolation: "LINEAR"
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
    const displacement = vertices.flatMap(([x, y, z], i) => {
      const bend = weights[i] * state.height * 0.035;
      return [bend, 0, bend * Math.sin(x * 0.65 + z * 0.37 + y * 0.4) * 0.45];
    });
    animate("Wind", [0, 1, 2, 3, 4], [displacement], [0, 1, 0, -1, 0]);
  }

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
