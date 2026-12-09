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

export function shapePatch(state, id, handle, original, delta) {
  if (handle === "tip" && id === "trunk") return state;
  const field = handle === "tip" ? "pinned" : "bends";
  const vector = original.map((value, i) => {
    const moved = Math.max(-300, Math.min(300, value + delta[i]));
    return Math.round(moved * 1e6) / 1e6;
  });
  if (field === "pinned" && Math.hypot(...vector) < 1e-6) return state;
  return { ...state, [field]: { ...state[field], [id]: vector } };
}

export function editHistory(limit = 64) {
  const past = [];
  const future = [];
  return {
    get canUndo() { return past.length > 0; },
    get canRedo() { return future.length > 0; },
    record(before, after) {
      if (JSON.stringify(before) === JSON.stringify(after)) return;
      past.push(before);
      if (past.length > limit) past.shift();
      future.length = 0;
    },
    undo(current) {
      if (!past.length) return current;
      future.push(current);
      return past.pop();
    },
    redo(current) {
      if (!future.length) return current;
      past.push(current);
      return future.pop();
    },
    reset() {
      past.length = 0;
      future.length = 0;
    }
  };
}
