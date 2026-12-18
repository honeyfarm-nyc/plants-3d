export function viewPlaneDelta(dx, dy, { yaw, pitch, pixels }) {
  const horizontal = dx / pixels;
  const vertical = -dy / pixels;
  const sinYaw = Math.sin(yaw), cosYaw = Math.cos(yaw);
  const sinPitch = Math.sin(pitch), cosPitch = Math.cos(pitch);
  return [
    horizontal * cosYaw - vertical * sinYaw * sinPitch,
    vertical * cosPitch,
    -horizontal * sinYaw - vertical * cosYaw * sinPitch
  ];
}

// Resample the stroke at equal arc-length intervals for the engine's editable spine nodes.
export function strokeOffsets(points, view) {
  if (points.length < 2) return [];
  const distances = [0];
  for (let i = 1; i < points.length; i++) {
    distances.push(distances[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
  }
  const length = distances.at(-1);
  if (length < 6) return [];
  const origin = points[0];
  const samples = Math.min(6, Math.max(1, Math.ceil(length / 14)));
  let next = 1;
  return Array.from({ length: samples }, (_, i) => {
    const target = length * (i + 1) / samples;
    while (next + 1 < distances.length && distances[next] < target) next++;
    const before = points[next - 1], after = points[next];
    const fraction = (target - distances[next - 1]) / (distances[next] - distances[next - 1]);
    return viewPlaneDelta(before[0] + fraction * (after[0] - before[0]) - origin[0],
      before[1] + fraction * (after[1] - before[1]) - origin[1], view);
  });
}

// `handle` is "tip" (pinned offset), "bend" (bend vector), or "node" (spine node `index`; `original` is every node).
export function shapePatch(state, id, handle, original, delta, index = 0) {
  if (handle === "tip" && id === "trunk") return state;
  if (handle === "node") {
    const nodes = original.map(node => [...node]);
    nodes[index] = nodes[index].map((value, i) => Math.round(Math.max(-300, Math.min(300, value + delta[i])) * 1e6) / 1e6);
    return { ...state, spines: { ...state.spines, [id]: nodes } };
  }
  const field = handle === "tip" ? "pinned" : "bends";
  const vector = original.map((value, i) => {
    const moved = Math.max(-300, Math.min(300, value + delta[i]));
    return Math.round(moved * 1e6) / 1e6;
  });
  if (field === "pinned" && Math.hypot(...vector) < 1e-6) return state;
  return { ...state, [field]: { ...state[field], [id]: vector } };
}

// Undo history of project states. `record(before, after, gesture)` with a gesture key merges repeated edits from one
// control (a slider drag, typing in a field, a colour picker) into a single step until `seal()` ends the gesture;
// any other edit, undo, redo, or reset also ends it.
export function editHistory(limit = 64) {
  const past = [];
  const future = [];
  let open = null;
  return {
    get canUndo() { return past.length > 0; },
    get canRedo() { return future.length > 0; },
    record(before, after, gesture) {
      if (JSON.stringify(before) === JSON.stringify(after)) return;
      if (gesture !== undefined && gesture === open && past.length) {
        future.length = 0;
        return; // the top of the history already holds the state from before this gesture
      }
      past.push(before);
      if (past.length > limit) past.shift();
      future.length = 0;
      open = gesture ?? null;
    },
    seal() {
      open = null;
    },
    undo(current) {
      open = null;
      if (!past.length) return current;
      future.push(current);
      return past.pop();
    },
    redo(current) {
      open = null;
      if (!future.length) return current;
      past.push(current);
      return future.pop();
    },
    reset() {
      past.length = 0;
      future.length = 0;
      open = null;
    }
  };
}
