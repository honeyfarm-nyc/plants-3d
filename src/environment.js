import { invalid } from "./errors.js";

const coordinateLimit = 500;

export function validateVolumes(volumes) {
  if (!Array.isArray(volumes) || volumes.length > 32) throw invalid("volumes", "Use up to 32 scene volumes");
  return volumes.map((volume, index) => {
    if (!volume || !["obstacle", "shade", "neighbor"].includes(volume.kind) ||
        ![volume.min, volume.max].every(point => Array.isArray(point) && point.length === 3 &&
          point.every(n => Number.isFinite(n) && Math.abs(n) <= coordinateLimit)) ||
        !volume.min.every((value, axis) => value < volume.max[axis])) {
      throw invalid("volumes." + index, "Invalid bounds for scene volume " + (index + 1));
    }
    const result = { kind: volume.kind, min: [...volume.min], max: [...volume.max] };
    if (result.kind !== "obstacle") {
      // A neighbor is another plant's crown at this plant's maturity; strength is how dense it is.
      const strength = volume.strength ?? (result.kind === "shade" ? 0.5 : 0.7);
      if (!Number.isFinite(strength) || strength < 0 || strength > 1) {
        throw invalid("volumes." + index + ".strength", "Shade strength must be between 0 and 1");
      }
      result.strength = strength;
    }
    return result;
  });
}

export function entryFraction(start, end, volume, clearance = 0) {
  let enter = 0;
  let leave = 1;
  for (let axis = 0; axis < 3; axis++) {
    const low = volume.min[axis] - clearance;
    const high = volume.max[axis] + clearance;
    const delta = end[axis] - start[axis];
    if (Math.abs(delta) < 1e-12) {
      if (start[axis] < low || start[axis] > high) return null;
      continue;
    }
    const a = (low - start[axis]) / delta;
    const b = (high - start[axis]) / delta;
    enter = Math.max(enter, Math.min(a, b));
    leave = Math.min(leave, Math.max(a, b));
    if (enter > leave) return null;
  }
  return enter;
}

export function overlapsCard(points, volume) {
  return volume.min.every((low, axis) => {
    const values = points.map(point => point[axis]);
    return Math.max(...values) >= low && Math.min(...values) <= volume.max[axis];
  });
}
