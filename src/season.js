// Seasonal foliage: which leaves show, how large they are, and their colours.
// A project stores its own seasonal table (`seasons`) so previews and exports stay reproducible.
import { invalid } from "./errors.js";
import { meshVertexCount } from "./mesh-frame.js";

export const seasonNames = ["spring", "summer", "autumn", "winter"];
const hex = /^#[0-9a-f]{6}$/i;

const mix = (a, b, t) => "#" + [1, 3, 5].map(i => {
  const value = Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t);
  return value.toString(16).padStart(2, "0");
}).join("");

// Broadleaf profile: fresh small leaves in spring, full in summer, coloured and thinning in autumn, bare in winter.
export function deciduousSeasons(leafColor, autumnColors = ["#c9822b", "#b5452a", "#d9b13b"]) {
  return {
    spring: { leafColor: mix(leafColor, "#c8e67a", 0.45), coverage: 0.75, leafScale: 0.6 },
    summer: { leafColor, coverage: 1, leafScale: 1 },
    autumn: { leafColor: autumnColors[0], leafColors: autumnColors, coverage: 0.55, leafScale: 1 },
    winter: { leafColor, coverage: 0, leafScale: 1 }
  };
}

// Evergreen profile: foliage stays; new growth is brighter in spring, and needles darken in winter.
export function evergreenSeasons(leafColor) {
  return {
    spring: { leafColor: mix(leafColor, "#9fd36a", 0.3), coverage: 1, leafScale: 1 },
    summer: { leafColor, coverage: 1, leafScale: 1 },
    autumn: { leafColor: mix(leafColor, "#6b6a35", 0.15), coverage: 0.95, leafScale: 1 },
    winter: { leafColor: mix(leafColor, "#1e3326", 0.3), coverage: 0.9, leafScale: 1 }
  };
}

export function validateSeasons(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) throw invalid("seasons", "seasons must be an object");
  const result = {};
  for (const name of seasonNames) {
    const profile = value[name];
    const field = "seasons." + name;
    if (!profile || typeof profile !== "object") throw invalid(field, "Missing seasonal profile for " + name);
    const colors = profile.leafColors ?? [];
    if (typeof profile.leafColor !== "string" || !hex.test(profile.leafColor)) throw invalid(field + ".leafColor", "Use #RRGGBB");
    if (!Array.isArray(colors) || colors.length > 4 || !colors.every(color => typeof color === "string" && hex.test(color))) {
      throw invalid(field + ".leafColors", "Use up to four #RRGGBB colours");
    }
    if (!Number.isFinite(profile.coverage) || profile.coverage < 0 || profile.coverage > 1) {
      throw invalid(field + ".coverage", "coverage must be between 0 and 1");
    }
    const scale = profile.leafScale ?? 1;
    if (!Number.isFinite(scale) || scale < 0.2 || scale > 1.5) throw invalid(field + ".leafScale", "leafScale must be between 0.2 and 1.5");
    result[name] = { leafColor: profile.leafColor.toLowerCase(), ...(colors.length ? { leafColors: colors.map(c => c.toLowerCase()) } : {}),
      coverage: profile.coverage, leafScale: scale };
  }
  for (const key of Object.keys(value)) if (!seasonNames.includes(key)) throw invalid("seasons." + key, "Unknown season " + key, seasonNames);
  return result;
}

export function seasonProfile(state) {
  return state.season ? state.seasons[state.season] : null;
}

// The single foliage colour used by materials (the first palette colour in autumn).
export function foliageColor(state) {
  return seasonProfile(state)?.leafColor ?? state.leafColor;
}

const unit = color => [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16) / 255);

// Same hash as the engines' random(), so palette choices are deterministic per leaf.
function random(seed, id, channel) {
  let hash = seed ^ 0x811c9dc5;
  for (const character of id + ":" + channel) hash = Math.imul(hash ^ character.charCodeAt(0), 0x01000193);
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 0x7feb352d);
  hash ^= hash >>> 15;
  hash = Math.imul(hash, 0x846ca68b);
  return ((hash ^ hash >>> 16) >>> 0) / 4294967296;
}

// Per-vertex sRGB colours (0-1) for autumn-style palettes: each leaf takes one palette colour and wood
// vertices are white. When this returns colours, renderers use a white foliage material and multiply
// every vertex by its colour (bark × 1, leaf × palette). Returns null when one foliage colour suffices.
export function foliageTints(state, geometry) {
  const palette = seasonProfile(state)?.leafColors;
  if (!palette || palette.length < 2) return null;
  const colors = palette.map(unit);
  const tints = new Float32Array(meshVertexCount(geometry) * 3).fill(1);
  for (const part of geometry.parts) {
    if (!/\/leaf-\d+$/.test(part.id)) continue;
    const color = colors[Math.floor(random(state.seed, part.id, "season-color") * colors.length)];
    for (let i = part.first; i < part.first + part.count; i++) tints.set(color, i * 3);
  }
  return tints;
}
