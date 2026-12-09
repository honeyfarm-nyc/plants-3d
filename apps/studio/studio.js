import { connections, fields, project, stages } from "./core/project.js";
import { grow, obj, subtract, visibleSegments } from "./core/tree.js";

const element = id => document.getElementById(id);
const canvas = element("view");
const graphics = canvas.getContext("2d");
const offsets = ["X", "Y", "Z"].map(axis => {
  const label = document.createElement("label");
  label.textContent = "Δ" + axis + " (m)";
  const input = document.createElement("input");
  input.type = "number";
  input.step = "0.01";
  label.append(input);
  element("offsets").append(label);
  return input;
});
let state = project();
let tree;
let selection = "trunk";
let stage = 0;
let yaw = 0.6;
let pitch = 0.18;
let zoom = 1;
let pickSegments = [];
let down;
let playbackFrame = null;
let listedSegments = [];
const growthSlider = element("growth-age");
const growthButton = element("growth-play");
const growthDuration = 5000;

function status(message) {
  element("status").textContent = message;
}

function refresh() {
  tree = grow(state);
  if (!tree.segments.some(item => item.id === selection)) selection = "trunk";
  const ids = tree.segments.map(item => item.id);
  if (ids.length !== listedSegments.length || ids.some((id, i) => id !== listedSegments[i])) {
    element("branch").replaceChildren(...ids.map(id => new Option(id, id)));
    listedSegments = ids;
  }
  element("branch").value = selection;
  syncSelection();
  for (const [node, sources] of Object.entries(connections)) {
    element("source-" + node).textContent = sources[state.graph[node]];
  }
  const maturity = Math.round(state.age * 100);
  growthSlider.value = maturity;
  growthSlider.setAttribute("aria-valuetext", maturity + "% mature");
  element("growth-value").value = maturity + "%";
  if (!playing()) status(tree.segments.length + " segments · " + tree.leaves.length + " leaves · LOD " + state.lod);
}

function syncSelection() {
  const item = tree.segments.find(segment => segment.id === selection);
  const vector = state.pinned[selection] ?? subtract(item.end, item.start);
  offsets.forEach((input, i) => {
    input.value = Number(vector[i].toFixed(4));
    input.disabled = !item.parent;
  });
  element("branch").value = selection;
  element("prune").disabled = element("pin").disabled = !item.parent;
  element("unpin").disabled = !state.pinned[selection];
  element("restore").disabled = !state.pruned.length;
  draw();
}

function setProject(next) {
  state = project(next);
  refresh();
}

function showStage(index) {
  stage = index;
  const node = stages[index];
  element("stage-title").textContent = node.name;
  [...element("nodes").querySelectorAll("button")].forEach((button, i) => {
    button.setAttribute("aria-pressed", i === index);
  });
  const controls = node.fields.map(key => {
    const spec = fields[key];
    const label = document.createElement("label");
    label.className = "field";
    label.textContent = key === "twigs" ? "Twigs per input" : key === "leaves" ? "Leaves per input" : spec.label;
    const input = document.createElement("input");
    input.type = "number";
    if (key === "age") input.id = "maturity-parameter";
    input.min = spec.min;
    input.max = spec.max;
    input.step = spec.step;
    input.value = state[key] ?? "";
    if (key === "wall") input.placeholder = "Disabled";
    input.addEventListener("input", () => {
      if (input.value === "" && key !== "wall") return;
      try {
        if (key === "age") stopGrowth();
        setProject({ ...state, [key]: input.value === "" ? null : input.valueAsNumber });
        input.setCustomValidity("");
      } catch (error) {
        input.setCustomValidity(error.message);
        status(error.message);
      }
    });
    input.addEventListener("blur", () => {
      input.value = state[key] ?? "";
      input.setCustomValidity("");
    });
    label.append(input);
    return label;
  });
  if (node.id) {
    const label = document.createElement("label");
    label.className = "field";
    label.textContent = "Input source";
    const select = document.createElement("select");
    select.id = "node-input";
    select.replaceChildren(...Object.entries(connections[node.id]).map(([key, name]) => new Option(name, key)));
    select.value = state.graph[node.id];
    select.onchange = () => setProject({ ...state, graph: { ...state.graph, [node.id]: select.value } });
    label.append(select);
    controls.unshift(label);
  }
  element("parameters").replaceChildren(...controls);
}

function playing() {
  return playbackFrame !== null;
}

function stopGrowth() {
  if (!playing()) return;
  cancelAnimationFrame(playbackFrame);
  playbackFrame = null;
  growthButton.textContent = "Play growth";
  refresh();
}

function setAge(age) {
  setProject({ ...state, age });
  const input = element("maturity-parameter");
  if (input) input.value = age;
}

growthSlider.oninput = () => {
  const age = growthSlider.valueAsNumber / 100;
  stopGrowth();
  setAge(age);
};
growthButton.onclick = () => {
  if (playing()) {
    stopGrowth();
    return;
  }
  const initial = state.age >= 1 ? 0 : state.age;
  let started;
  const tick = now => {
    started ??= now;
    const elapsed = (now - started) / growthDuration;
    const age = Math.min(1, Math.max(initial, Math.floor((initial + elapsed) * 100) / 100));
    if (age !== state.age) setAge(age);
    if (age === 1) stopGrowth();
    else playbackFrame = requestAnimationFrame(tick);
  };
  growthButton.textContent = "Pause";
  playbackFrame = requestAnimationFrame(tick);
};
document.addEventListener("visibilitychange", () => {
  if (document.hidden) stopGrowth();
});

function draw() {
  if (!tree) return;
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  const pixelRatio = window.devicePixelRatio || 1;
  canvas.width = Math.round(width * pixelRatio);
  canvas.height = Math.round(height * pixelRatio);
  graphics.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  const trunkHeight = state.height;
  const pixels = Math.min(width, height) / (trunkHeight * 1.35) * zoom;
  const cosY = Math.cos(yaw), sinY = Math.sin(yaw);
  const cosP = Math.cos(pitch), sinP = Math.sin(pitch);
  function screen([x, y, z]) {
    const rotated = z * cosY + x * sinY;
    const up = y - trunkHeight * 0.47;
    return [width / 2 + (x * cosY - z * sinY) * pixels,
      height / 2 - (up * cosP - rotated * sinP) * pixels, rotated * cosP + up * sinP];
  }
  function path(points, close = false) {
    graphics.beginPath();
    graphics.moveTo(...points[0].slice(0, 2));
    for (const point of points.slice(1)) graphics.lineTo(...point.slice(0, 2));
    if (close) graphics.closePath();
  }
  graphics.strokeStyle = "#384d42";
  graphics.lineWidth = 1;
  const grid = trunkHeight / 5;
  for (let i = -5; i <= 5; i++) {
    path([screen([i * grid, 0, -5 * grid]), screen([i * grid, 0, 5 * grid])]);
    graphics.stroke();
    path([screen([-5 * grid, 0, i * grid]), screen([5 * grid, 0, i * grid])]);
    graphics.stroke();
  }
  if (state.wall !== null) {
    const x = state.wall;
    path([[x, 0, -trunkHeight], [x, 0, trunkHeight], [x, trunkHeight, trunkHeight],
      [x, trunkHeight, -trunkHeight]].map(screen), true);
    graphics.fillStyle = "#8da5a02b";
    graphics.fill();
    graphics.strokeStyle = "#809f92";
    graphics.stroke();
  }
  pickSegments = visibleSegments(tree.segments, state.lod).map(item => ({
    item, points: [screen(item.start), screen(item.end)]
  }));
  const leaves = tree.leaves.map(leaf => ({ points: leaf.points.map(screen), leaf: true }));
  [...pickSegments, ...leaves].sort((a, b) => a.points[0][2] - b.points[0][2]).forEach(entry => {
    if (entry.leaf) {
      path(entry.points, true);
      graphics.fillStyle = entry.points[0][2] > 0 ? "#8ac478" : "#568851";
      graphics.fill();
      return;
    }
    path(entry.points);
    graphics.lineCap = "round";
    graphics.lineWidth = Math.max(1, entry.item.radius * pixels * 1.65);
    graphics.strokeStyle = entry.item.id === selection ? "#f3ce88" : "#ac8c66";
    graphics.stroke();
  });
}

function distanceToSegment(x, y, [a, b]) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const squared = dx * dx + dy * dy;
  const t = squared ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / squared)) : 0;
  return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy);
}

canvas.addEventListener("pointerdown", event => {
  if (down) return;
  canvas.setPointerCapture(event.pointerId);
  down = { id: event.pointerId, x: event.clientX, y: event.clientY, yaw, pitch };
});
canvas.addEventListener("pointermove", event => {
  if (!down || down.id !== event.pointerId) return;
  yaw = down.yaw + (event.clientX - down.x) / 170;
  pitch = Math.max(-1.2, Math.min(1.2, down.pitch + (event.clientY - down.y) / 170));
  draw();
});
canvas.addEventListener("pointerup", event => {
  if (!down || down.id !== event.pointerId) return;
  if (Math.hypot(event.clientX - down.x, event.clientY - down.y) < 5) {
    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left, y = event.clientY - rect.top;
    const hits = pickSegments.map(entry => ({ id: entry.item.id, distance: distanceToSegment(x, y, entry.points) }));
    hits.sort((a, b) => a.distance - b.distance);
    if (hits[0]?.distance < 10) {
      selection = hits[0].id;
      syncSelection();
    }
  }
  down = null;
});
canvas.addEventListener("pointercancel", () => { down = null; });
function zoomBy(factor) {
  zoom = Math.min(4, Math.max(0.3, zoom * factor));
  draw();
}
canvas.addEventListener("wheel", event => {
  event.preventDefault();
  zoomBy(Math.exp(-event.deltaY * 0.001));
}, { passive: false });
element("orbit-left").onclick = () => { yaw -= 0.25; draw(); };
element("orbit-right").onclick = () => { yaw += 0.25; draw(); };
element("zoom-in").onclick = () => zoomBy(1.2);
element("zoom-out").onclick = () => zoomBy(1 / 1.2);
element("reset-view").onclick = () => { yaw = 0.6; pitch = 0.18; zoom = 1; draw(); };
element("branch").onchange = event => { selection = event.target.value; syncSelection(); };
element("pin").onclick = () => {
  try {
    setProject({ ...state, pinned: { ...state.pinned, [selection]: offsets.map(input => input.valueAsNumber) } });
  } catch (error) {
    status(error.message);
  }
};
element("unpin").onclick = () => {
  const pinned = { ...state.pinned };
  delete pinned[selection];
  setProject({ ...state, pinned });
};
element("prune").onclick = () => setProject({ ...state, pruned: [...state.pruned, selection] });
element("restore").onclick = () => setProject({ ...state, pruned: [] });

async function save(name, mime, content) {
  try {
    const bridge = window.Capacitor;
    if (bridge?.isNativePlatform()) {
      const filesystem = bridge.registerPlugin("Filesystem");
      const share = bridge.registerPlugin("Share");
      const file = await filesystem.writeFile({ path: name, data: content, directory: "CACHE", encoding: "utf8" });
      await share.share({ title: name, files: [file.uri] });
    } else {
      const link = document.createElement("a");
      link.href = URL.createObjectURL(new Blob([content], { type: mime }));
      link.download = name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    }
  } catch (error) {
    status(error.message);
  }
}
element("open").onclick = () => element("file").click();
element("file").onchange = async event => {
  const file = event.target.files[0];
  if (!file) return;
  try {
    stopGrowth();
    setProject(JSON.parse(await file.text()));
    showStage(stage);
  } catch (error) {
    status(error.message);
  } finally {
    event.target.value = "";
  }
};
element("save").onclick = () => save("tree.plants.json", "application/json", JSON.stringify(state, null, 2));
element("export").onclick = () => save("tree.obj", "text/plain", obj(state));
stages.forEach((node, i) => {
  const button = document.createElement("button");
  const title = document.createElement("strong");
  title.textContent = node.name;
  const input = document.createElement("span");
  input.className = "node-source";
  if (node.id) input.id = "source-" + node.id;
  else input.textContent = i === 0 ? "Root generator" : "Wood and foliage";
  button.append(title, input);
  button.onclick = () => showStage(i);
  element("nodes").append(button);
});
new ResizeObserver(draw).observe(canvas);
showStage(0);
refresh();
