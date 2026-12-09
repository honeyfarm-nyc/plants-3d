import { entryFraction, overlapsCard } from "./environment.js";
import { project } from "./project.js";

const goldenAngle = Math.PI * (3 - Math.sqrt(5));
const add = (a, b) => a.map((value, i) => value + b[i]);
const scale = (point, factor) => point.map(value => value * factor);
export const subtract = (a, b) => add(a, scale(b, -1));
const between = (a, b, t) => add(a, scale(subtract(b, a), t));
export const cross = ([x,y,z], [a,b,c]) => [y*c-z*b, z*a-x*c, x*b-y*a];
export const unit = vector => scale(vector, 1 / Math.hypot(...vector));

// Catmull-Rom offsets through the spine nodes, zero at both ends. Returns [offset, derivative] at t.
export function spineOffset(nodes, fraction) {
  const count = nodes.length + 1;
  const point = k => k <= 0 || k >= count ? [0, 0, 0] : nodes[k - 1];
  const s = fraction * count;
  const i = Math.min(Math.floor(s), count - 1);
  const u = s - i;
  const p0 = point(i - 1), p1 = point(i), p2 = point(i + 1), p3 = point(i + 2);
  const offset = [0, 1, 2].map(c => {
    const a = -p0[c] + p2[c], b = 2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c], d = -p0[c] + 3 * p1[c] - 3 * p2[c] + p3[c];
    return 0.5 * (2 * p1[c] + a * u + b * u * u + d * u * u * u);
  });
  const slope = [0, 1, 2].map(c => {
    const a = -p0[c] + p2[c], b = 2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c], d = -p0[c] + 3 * p1[c] - 3 * p2[c] + p3[c];
    return 0.5 * (a + 2 * b * u + 3 * d * u * u) * count;
  });
  return [offset, slope];
}

export function centerline(item, fraction) {
  const base = add(between(item.start, item.end, fraction), scale(item.bend, 4 * fraction * (1 - fraction)));
  return item.nodes ? add(base, spineOffset(item.nodes, fraction)[0]) : base;
}

function directionAt(item, fraction) {
  const chord = subtract(item.end, item.start);
  const base = add(chord, scale(item.bend, 4 * (1 - 2 * fraction)));
  const tangent = item.nodes ? add(base, spineOffset(item.nodes, fraction)[1]) : base;
  if (Math.hypot(...tangent) > 1e-12) return unit(tangent);
  return Math.hypot(...chord) > 1e-12 ? unit(chord) : [0, 1, 0];
}

const twigDepth = id => id.split("/").length - 1;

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
  const obstacles = p.volumes.filter(volume => volume.kind === "obstacle");
  const shadeVolumes = p.volumes.filter(volume => volume.kind === "shade");
  const pruned = new Set(p.pruned);
  // Gravity and light steer each segment's growth direction; children inherit the bent geometry.
  const toRadians = Math.PI / 180;
  const light = [Math.cos(p.lightElevation * toRadians) * Math.cos(p.lightAzimuth * toRadians),
    Math.sin(p.lightElevation * toRadians), Math.cos(p.lightElevation * toRadians) * Math.sin(p.lightAzimuth * toRadians)];
  const flexibility = id => 1 + 0.5 * (id.split("/").length - 1);
  function steer(direction, target, amount) {
    const mixed = add(scale(direction, 1 - amount), scale(target, amount));
    const size = Math.hypot(...mixed);
    return size < 1e-9 ? direction : scale(mixed, 1 / size);
  }
  function tropism(id, parent, delta) {
    if (!p.gravity && !p.phototropism) return delta;
    const size = Math.hypot(...delta);
    if (size < 1e-12) return delta;
    let direction = scale(delta, 1 / size);
    if (p.phototropism) direction = steer(direction, light, p.phototropism * (parent ? 0.5 : 0.2));
    if (p.gravity && parent) {
      direction = steer(direction, [0, p.gravity > 0 ? -1 : 1, 0], Math.min(0.95, Math.abs(p.gravity) * 0.6 * flexibility(id)));
    }
    return scale(direction, size);
  }
  function segment(id, parent, start, delta, radius, tip) {
    if (pruned.has(id)) return null;
    let end = add(start, p.pinned[id] ?? tropism(id, parent, delta));
    if (p.wall !== null) end[0] = Math.min(end[0], Math.max(0, p.wall - Math.max(radius, tip)));
    const clearance = Math.max(radius, tip);
    if (parent) {
      let fraction = 1;
      for (const volume of obstacles) {
        const entry = entryFraction(start, end, volume, clearance);
        if (entry !== null) fraction = Math.min(fraction, Math.max(0, entry - 0.0001));
      }
      if (fraction < 1) end = between(start, end, fraction);
    }
    const length = Math.hypot(...subtract(end, start));
    if (length < 0.000001) return null;
    const angle = random(p.seed, id, "bend") * 2 * Math.PI;
    const amount = length * p.curvature * (parent ? 0.6 : 0.3);
    const override = p.bends[id];
    const bend = override
      ? scale(override, Math.min(1, length * 0.23 / (Math.hypot(...override) || 1)))
      : [Math.cos(angle) * amount, parent ? -amount * 0.55 : 0, Math.sin(angle) * amount];
    const sags = p.gravity > 0 && parent && !override;
    const chord = scale(subtract(end, start), 1 / length);
    const alongChord = vector => vector.reduce((sum, value, i) => sum + value * chord[i], 0);
    if (sags) {
      bend[1] -= p.gravity * length * 0.15 * flexibility(id);
      const longitudinal = alongChord(bend);
      for (let i = 0; i < 3; i++) bend[i] -= chord[i] * longitudinal;
    }
    if (p.wall !== null) bend[0] = Math.min(bend[0], Math.max(0, p.wall - radius - Math.max(start[0], end[0])));
    // Wall clipping can reintroduce a longitudinal bend. Keep the tangent advancing.
    if (sags) {
      const factor = Math.min(1, length * 0.23 / Math.abs(alongChord(bend)));
      for (let i = 0; i < 3; i++) bend[i] *= factor;
    }
    const item = { id, parent, start, end, bend, radius, tip };
    if (p.spineNodes > 1) {
      const edited = p.spines[id] ?? [];
      item.nodes = Array.from({ length: p.spineNodes - 1 }, (_, k) => edited[k] ? [...edited[k]] :
        ["x", "y", "z"].map((axis, c) => (random(p.seed, id, "node-" + (k + 1) + axis) - 0.5) * 2 * p.gnarl * length * (c === 1 ? 0.5 : 1) * (parent ? 1 : 0.35)));
    }
    if (parent && obstacles.some(volume =>
      entryFraction(start, end, volume, clearance + Math.hypot(...bend)) !== null)) {
      item.bend = [0, 0, 0];
      if (item.nodes) item.nodes = item.nodes.map(() => [0, 0, 0]);
    }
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
      const start = centerline(parent, position);
      let length = Math.hypot(...axis) * (1 - position) * (fromTrunk ? 0.24 * p.age : 0.72);
      length *= spatialLight(start, [Math.cos(turn) * length, length * 0.55, Math.sin(turn) * length]);
      const twigRise = length * 0.55;
      const twig = segment(id, parent.id, start, [Math.cos(turn) * length, twigRise, Math.sin(turn) * length],
        parent.radius * (1 - position) * 0.6, parent.radius * 0.045);
      if (twig && twigDepth(id) < p.twigDepth) growTwigs(twig);
    }
  }
  function spatialLight(start, delta) {
    const end = add(start, delta);
    return shadeVolumes.reduce((light, volume) =>
      entryFraction(start, end, volume) === null ? light : light * (1 - volume.strength * 0.9), 1);
  }
  const trunk = segment("trunk", null, [0, 0, 0], [0, height, 0], height * 0.028, height * 0.002);
  const branchCount = p.graph.branches === "trunk" ? Math.ceil(p.branches * p.age) : 0;
  for (let i = 0; i < branchCount; i++) {
    const id = "branch-" + (i + 1);
    const fraction = i / Math.max(1, p.branches - 1);
    const angle = i * goldenAngle + (random(p.seed, id, "angle") - 0.5) * 0.6;
    const maturity = Math.min(1, p.branches * p.age - i);
    const light = 1 - p.shade * 0.8 * Math.max(0, Math.cos(angle));
    let reach = height * p.spread * (0.3 - 0.23 * fraction) *
      (0.8 + random(p.seed, id, "reach") * 0.4) * light * maturity;
    const start = centerline(trunk, 0.34 + 0.59 * fraction);
    reach *= spatialLight(start, [Math.cos(angle) * reach, reach * 0.5, Math.sin(angle) * reach]);
    const radius = reach * 0.05;
    const branch = segment(id, "trunk", start,
      [Math.cos(angle) * reach, reach * (0.35 + random(p.seed, id, "rise") * 0.4),
       Math.sin(angle) * reach], radius, radius * 0.12);
    if (branch && p.graph.twigs === "branches") growTwigs(branch);
  }
  if (p.graph.twigs === "trunk" && p.age > 0) growTwigs(trunk);
  const parents = new Set(segments.map(item => item.parent));
  const season = p.season ? p.seasons[p.season] : null;
  const leaves = [];
  for (const item of segments) {
    const source = item.id === "trunk" ? "trunk" : item.id.includes("/") ? "twigs" : "branches";
    const isTip = item.parent !== null && !parents.has(item.id);
    if (p.graph.leaves !== source && !(p.graph.leaves === "tips" && isTip)) continue;
    let length = Math.min(p.leafSize, Math.hypot(...subtract(item.end, item.start)) * 0.65);
    if (season) length *= season.leafScale;
    for (let i = 0; i < p.leaves; i += 2 ** p.lod) {
      // Seasonal leaf drop: each leaf has a fixed threshold, so lower coverage removes a subset.
      if (season && season.coverage < 1 && random(p.seed, item.id + "/leaf-" + i, "season") >= season.coverage) continue;
      const center = centerline(item, (i + 1) / (p.leaves + 1));
      const angle = i * goldenAngle + random(p.seed, item.id, "leaf") * 2 * Math.PI;
      const x = Math.cos(angle) * length, z = Math.sin(angle) * length;
      const points = [
        center, add(center, [x * 0.5 - z * 0.24, length * 0.18, z * 0.5 + x * 0.24]),
        add(center, [x, length * 0.34, z]),
        add(center, [x * 0.5 + z * 0.24, length * 0.15, z * 0.5 - x * 0.24])
      ];
      if ((p.wall === null || points.every(point => point[0] <= p.wall)) &&
          !obstacles.some(volume => overlapsCard(points, volume))) {
        leaves.push({ id: item.id + "/leaf-" + i, parent: item.id, points });
      }
    }
  }
  return { segments, leaves };
}

export function visibleSegments(segments, lod) {
  return lod === 2 ? segments.filter(item => !item.id.includes("/")) : segments;
}

export function mesh(input, tree = grow(input)) {
  const p = project(input);
  const vertices = [];
  const uv = [];
  const normals = [];
  const wood = [];
  const foliage = [];
  const parts = [];
  const sidesByLevel = [[12, 8, 5], [8, 5, 3], [5, 3, 0]][p.lod];
  const baseRings = [6, 4, 2][p.lod];

  function vertex(point, texture, normal) {
    if (p.wall !== null) point[0] = Math.min(point[0], p.wall);
    vertices.push(point);
    uv.push(texture);
    normals.push(normal);
    return vertices.length;
  }

  for (const item of visibleSegments(tree.segments, p.lod)) {
    const sides = sidesByLevel[item.parent === null ? 0 : item.id.includes("/") ? 2 : 1];
    const axis = directionAt(item, 0.5);
    const reference = Math.abs(axis[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0];
    const first = vertices.length + 1;
    const stride = sides + 1;
    const length = Math.hypot(...subtract(item.end, item.start));
    const rings = baseRings * (item.nodes ? item.nodes.length + 1 : 1);
    for (let ring = 0; ring <= rings; ring++) {
      const fraction = ring / rings;
      const center = centerline(item, fraction);
      const tangent = directionAt(item, fraction);
      const transverse = cross(reference, tangent);
      const u = unit(Math.hypot(...transverse) > 1e-8 ? transverse : cross([0, 0, 1], tangent));
      const v = cross(tangent, u);
      const radius = item.tip + (item.radius - item.tip) * (1 - fraction) ** 1.25;
      for (let side = 0; side <= sides; side++) {
        const angle = 2 * Math.PI * (side % sides) / sides;
        const normal = add(scale(u, Math.cos(angle)), scale(v, Math.sin(angle)));
        vertex(add(center, scale(normal, radius)), [side / sides, fraction * length], normal);
        if (side < sides && ring < rings) {
          const index = first + ring * stride + side;
          wood.push([index, index + 1, index + stride + 1, index + stride]);
        }
      }
    }
    for (const end of [0, 1]) {
      const normal = scale(directionAt(item, end), end ? 1 : -1);
      const cap = Array.from({ length: sides }, (_, i) => {
        const angle = 2 * Math.PI * i / sides;
        return vertex([...vertices[first + end * rings * stride + i - 1]],
          [0.5 + 0.5 * Math.cos(angle), 0.5 + 0.5 * Math.sin(angle)], normal);
      });
      wood.push(end ? cap : cap.reverse());
    }
    parts.push({ id: item.id, parent: item.parent, first: first - 1,
      count: vertices.length - first + 1, pivot: item.start });
  }
  for (const leaf of tree.leaves) {
    const first = vertices.length;
    const normal = unit(cross(subtract(leaf.points[1], leaf.points[0]), subtract(leaf.points[2], leaf.points[0])));
    const face = leaf.points.map((point, i) => vertex([...point], [[0.5, 0], [0, 0.5], [0.5, 1], [1, 0.5]][i], normal));
    foliage.push(face);
    parts.push({ id: leaf.id, parent: leaf.parent, first, count: face.length, pivot: leaf.points[0] });
  }
  return { vertices, uv, normals, wood, foliage, parts };
}

export function obj(input, geometry = mesh(input)) {
  const { vertices, uv, normals, wood, foliage } = geometry;
  const rows = ["# Plants 3D | Y up | meters", "o Tree"];
  for (const vertex of vertices) rows.push("v " + vertex.map(n => Number(n.toPrecision(9))).join(" "));
  for (const point of uv) rows.push("vt " + point.map(n => Number(n.toPrecision(9))).join(" "));
  for (const normal of normals) rows.push("vn " + normal.map(n => Number(n.toPrecision(9))).join(" "));
  for (const [group, faces] of [["Wood", wood], ["Foliage", foliage]]) {
    if (faces.length) rows.push("g " + group, ...faces.map(face => "f " + face.map(index => [index, index, index].join("/")).join(" ")));
  }
  return rows.join("\n") + "\n";
}
