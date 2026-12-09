import { project } from "./project.js";

const goldenAngle = Math.PI * (3 - Math.sqrt(5));
const add = (a, b) => a.map((value, i) => value + b[i]);
const scale = (point, factor) => point.map(value => value * factor);
export const subtract = (a, b) => add(a, scale(b, -1));
const between = (a, b, t) => add(a, scale(subtract(b, a), t));
const cross = ([x,y,z], [a,b,c]) => [y*c-z*b, z*a-x*c, x*b-y*a];
const unit = vector => scale(vector, 1 / Math.hypot(...vector));

function random(seed, id, channel) {
  let hash = seed ^ 0x811c9dc5;
  for (const character of id + ":" + channel) {
    hash = Math.imul(hash ^ character.charCodeAt(0), 0x01000193);
  }
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 0x7feb352d);
  hash ^= hash >>> 15;
  hash = Math.imul(hash, 0x846ca68b);
  return ((hash ^ hash >>> 16) >>> 0) / 4294967296;
}

export function grow(input) {
  const p = project(input);
  const height = p.height * (0.25 + 0.75 * p.age);
  const segments = [];
  const pruned = new Set(p.pruned);
  function segment(id, parent, start, delta, radius, tip) {
    if (pruned.has(id)) return null;
    const end = add(start, p.pinned[id] ?? delta);
    if (p.wall !== null) end[0] = Math.min(end[0], Math.max(0, p.wall - Math.max(radius, tip)));
    if (Math.hypot(...subtract(end, start)) < 0.000001) return null;
    const item = { id, parent, start, end, radius, tip };
    segments.push(item);
    return item;
  }
  function growTwigs(parent) {
    const axis = subtract(parent.end, parent.start);
    const fromTrunk = !parent.parent;
    const heading = Math.atan2(axis[2], axis[0]);
    for (let n = 0; n < p.twigs; n++) {
      const position = [0.38, 0.61, 0.8][n];
      const id = parent.id + "/twig-" + (n + 1);
      const jitter = random(p.seed, id, "angle");
      const turn = fromTrunk ? n * goldenAngle + jitter * 0.6 :
        heading + (n % 2 ? -1 : 1) * (0.55 + jitter * 0.5);
      const length = Math.hypot(...axis) * (1 - position) * (fromTrunk ? 0.24 * p.age : 0.72);
      const twigRise = length * 0.55;
      const start = between(parent.start, parent.end, position);
      segment(id, parent.id, start, [Math.cos(turn) * length, twigRise, Math.sin(turn) * length],
        parent.radius * (1 - position) * 0.6, parent.radius * 0.045);
    }
  }
  const trunk = segment("trunk", null, [0, 0, 0], [0, height, 0], height * 0.028, height * 0.002);
  const branchCount = p.graph.branches === "trunk" ? Math.ceil(p.branches * p.age) : 0;
  for (let i = 0; i < branchCount; i++) {
    const id = "branch-" + (i + 1);
    const fraction = i / Math.max(1, p.branches - 1);
    const angle = i * goldenAngle + (random(p.seed, id, "angle") - 0.5) * 0.6;
    const maturity = Math.min(1, p.branches * p.age - i);
    const light = 1 - p.shade * 0.8 * Math.max(0, Math.cos(angle));
    const reach = height * p.spread * (0.3 - 0.23 * fraction) *
      (0.8 + random(p.seed, id, "reach") * 0.4) * light * maturity;
    const radius = reach * 0.05;
    const start = [0, height * (0.34 + 0.59 * fraction), 0];
    const branch = segment(id, "trunk", start,
      [Math.cos(angle) * reach, reach * (0.35 + random(p.seed, id, "rise") * 0.4),
       Math.sin(angle) * reach], radius, radius * 0.12);
    if (branch && p.graph.twigs === "branches") growTwigs(branch);
  }
  if (p.graph.twigs === "trunk" && p.age > 0) growTwigs(trunk);
  const parents = new Set(segments.map(item => item.parent));
  const leaves = [];
  for (const item of segments) {
    const source = item.id === "trunk" ? "trunk" : item.id.includes("/") ? "twigs" : "branches";
    const isTip = item.parent !== null && !parents.has(item.id);
    if (p.graph.leaves !== source && !(p.graph.leaves === "tips" && isTip)) continue;
    const length = Math.min(p.leafSize, Math.hypot(...subtract(item.end, item.start)) * 0.65);
    for (let i = 0; i < p.leaves; i += 2 ** p.lod) {
      const center = between(item.start, item.end, (i + 1) / (p.leaves + 1));
      const angle = i * goldenAngle + random(p.seed, item.id, "leaf") * 2 * Math.PI;
      const x = Math.cos(angle) * length, z = Math.sin(angle) * length;
      const points = [
        center, add(center, [x * 0.5 - z * 0.24, length * 0.18, z * 0.5 + x * 0.24]),
        add(center, [x, length * 0.34, z]),
        add(center, [x * 0.5 + z * 0.24, length * 0.15, z * 0.5 - x * 0.24])
      ];
      if (p.wall === null || points.every(point => point[0] <= p.wall)) {
        leaves.push({ parent: item.id, points });
      }
    }
  }
  return { segments, leaves };
}

export function visibleSegments(segments, lod) {
  return lod === 2 ? segments.filter(item => !item.id.includes("/")) : segments;
}

export function mesh(input) {
  const p = project(input);
  const tree = grow(p);
  const vertices = [];
  const wood = [];
  const foliage = [];
  const sidesByLevel = [[12, 8, 5], [8, 5, 3], [5, 3, 0]][p.lod];
  for (const item of visibleSegments(tree.segments, p.lod)) {
    const sides = sidesByLevel[item.parent === null ? 0 : item.id.includes("/") ? 2 : 1];
    const axis = unit(subtract(item.end, item.start));
    const u = unit(cross(Math.abs(axis[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0], axis));
    const v = cross(axis, u);
    const first = vertices.length + 1;
    for (const [center, radius] of [[item.start, item.radius], [item.end, item.tip]]) {
      for (let i = 0; i < sides; i++) {
        const angle = 2 * Math.PI * i / sides;
        vertices.push(add(center, add(scale(u, radius * Math.cos(angle)), scale(v, radius * Math.sin(angle)))));
      }
    }
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;
      wood.push([first + i, first + j, first + sides + j, first + sides + i]);
    }
    wood.push(Array.from({ length: sides }, (_, i) => first + sides - 1 - i));
    wood.push(Array.from({ length: sides }, (_, i) => first + sides + i));
  }
  for (const leaf of tree.leaves) {
    const first = vertices.length + 1;
    vertices.push(...leaf.points);
    foliage.push([first, first + 1, first + 2, first + 3]);
  }
  return { vertices, wood, foliage };
}

export function obj(input) {
  const { vertices, wood, foliage } = mesh(input);
  const rows = ["# Plants 3D | Y up | meters", "o Tree"];
  for (const vertex of vertices) rows.push("v " + vertex.map(n => Number(n.toPrecision(9))).join(" "));
  for (const [group, faces] of [["Wood", wood], ["Foliage", foliage]]) {
    if (faces.length) rows.push("g " + group, ...faces.map(face => "f " + face.join(" ")));
  }
  return rows.join("\n") + "\n";
}
