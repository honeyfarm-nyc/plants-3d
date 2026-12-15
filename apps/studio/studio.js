import { applyPreset, barkStyles, branchProfiles, categories, centimetreFields, connections, leafSourceAfter, leafSources, fields, formFields, forms, bambooHabits, cactusShapes, flowerShapes, frondTypes, fruitKinds, herbaceousFields, inflorescences, leafShapes, materials, phyllotaxes, presets, project, stages, crowns, crownShapes } from "./core/project.js";
import { faceGroups, materialColors } from "./core/surfaces.js";
import { texturePixels } from "./core/textures.js";
import { decodeResult } from "./core/mesh-frame.js";
import { applyNodePreset, captureNodePreset, nodeIds, nodePresets, validNodePreset } from "./core/node-presets.js";
import { imageSlots, isEmbedded } from "./core/images.js";
import { centerline, generate, mesh, obj, subtract, visibleSegments } from "./core/tree.js";
import { usda } from "./core/usd.js";

import { editHistory, shapePatch, strokeOffsets, viewPlaneDelta } from "./core/authoring.js";
import { exportAges, glb } from "./core/glb.js";
import { sceneControls } from "./scene-controls.js";
import { textureModes } from "./core/textures.js";
import { createViewport } from "./viewport.js";
import { foliageTints, seasonNames } from "./core/season.js";

import { preferred, search } from "./core/catalog.js";

const element = id => document.getElementById(id);
const canvas = element("view");
const overlay = canvas.getContext("2d");
const backdrop = element("view-back").getContext("2d");
let gpu = null;
let uploaded = null;
let uploadedTints = "";
let lastBackend = "";
let lastWarning;
const preferredRenderer = new URLSearchParams(location.search).get("renderer") ?? undefined;
function startRenderer() {
  createViewport(element("view-gpu"), { prefer: preferredRenderer, onLost: reason => {
    gpu = null;
    uploaded = null;
    status("GPU renderer lost (" + reason + "); using Canvas");
    draw();
  } }).then(renderer => {
    gpu = renderer;
    document.body.dataset.renderer = gpu?.kind ?? "Canvas";
    uploaded = null;
    if (tree && !playing()) showTreeStatus();
    draw();
  });
}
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
let geometry;
let renderedState;
let newestPreview;
let previewRunning = false;
// The desktop engine sends meshes as binary buffers (frameBuffer); decode them here, after the cheap IPC hop.
const engine = window.plantsEngine && {
  async generate(...args) {
    const { frameBuffer, ...result } = await window.plantsEngine.generate(...args);
    return decodeResult(result, frameBuffer);
  }
};
const backendPicker = element("compute-backend");
backendPicker.hidden = !engine;
backendPicker.onchange = refresh;
let refreshCatalog = () => {};
if (window.plantsEngine?.pf2b) {
  const button = element("pf2b");
  button.hidden = false;
  element("pf2b-options").hidden = false;
  button.textContent = window.plantsEngine.dedicatedPF2B ? "Generate from TPF" : "Export PF2B plant";
  const savePlant = element("catalog-export");
  button.onclick = () => generateInstalled();
  async function generateInstalled(id) {
    savePlant.disabled = button.disabled = true;
    status("Preparing PlantFactory export…");
    try {
      const folder = await window.plantsEngine.pf2b(state.seed, state.season, element("pf2b-lods").checked, id);
      status(folder ? "PF2B export saved in " + folder : "PF2B export canceled");
    } catch (error) {
      status(error.message);
    } finally {
      savePlant.disabled = button.disabled = false;
    }
  }
  if (window.plantsEngine.catalog && window.plantsEngine.dedicatedPF2B) {
    const query = element("catalog-search"), level = element("catalog-detail");
    const choice = element("catalog-results"), info = element("catalog-info");
    const prefer = element("prefer-installed"), scan = element("catalog-refresh");
    let rows = [], previous;
    element("installed-plants").hidden = false;
    try { prefer.checked = localStorage.getItem("prefer-installed") !== "false"; } catch {}
    function describe() {
      const item = rows.find(row => row.id === choice.value);
      savePlant.textContent = item ? "Export installed FBX" : "Export native GLB";
      info.textContent = item ? item.library + " · " + item.category + " · " + item.name +
        " · Native preview and edits are separate." : rows.length + " installed · Using native editor plant";
    }
    function list() {
      const results = search(rows, query.value, level.value);
      const auto = prefer.checked && preferred(results, state.species, level.value);
      choice.replaceChildren(new Option("Native editor plant", ""), ...results.map(row =>
        new Option([row.name, row.detail, row.library].filter(Boolean).join(" · "), row.id)));
      choice.value = auto?.id || "";
      describe();
    }
    refreshCatalog = () => {
      const key = JSON.stringify(state.species);
      if (key !== previous) { previous = key; query.value = ""; list(); }
    };
    scan.onclick = async () => {
      scan.disabled = savePlant.disabled = true;
      try { rows = await window.plantsEngine.catalog(); list(); }
      catch (error) { info.textContent = error.message; }
      finally { scan.disabled = savePlant.disabled = false; }
    };
    query.oninput = level.onchange = list;
    choice.onchange = describe;
    prefer.onchange = () => {
      try { localStorage.setItem("prefer-installed", String(prefer.checked)); } catch {}
      list();
    };
    savePlant.onclick = () => choice.value ? generateInstalled(choice.value) : exportTree("glb");
    scan.onclick();
  }
}
let selection = "trunk";
let stage = 0;
let yaw = 0.6;
let pitch = 0.18;
let zoom = 1;
let pickSegments = [];
let down;
let editShape = false;
let drawBranch = false;
let handles = [];
let viewScale = 1;
const history = editHistory();
let playbackFrame = null;
let listedSegments = [];
const growthSlider = element("growth-age");
const growthButton = element("growth-play");
const growthDuration = 5000;

function status(message) {
  element("status").textContent = message;
}

function presentTree(snapshot, result, backend, surface = mesh(snapshot, result), warning) {
  renderedState = snapshot;
  tree = result;
  geometry = surface;
  if (!tree.segments.some(item => item.id === selection)) selection = "trunk";
  const ids = tree.segments.map(item => item.id);
  if (ids.length !== listedSegments.length || ids.some((id, i) => id !== listedSegments[i])) {
    element("branch").replaceChildren(...ids.map(id => new Option(id, id)));
    listedSegments = ids;
  }
  element("branch").value = selection;
  document.body.dataset.preview = "ready";
  syncSelection();
  lastBackend = backend;
  lastWarning = warning;
  if (!playing()) showTreeStatus();
}

function showTreeStatus() {
  status(tree.segments.length + " segments · " + tree.leaves.length + " leaves · " +
    lastBackend + " · " + (gpu?.kind ?? "Canvas") +
    (lastWarning ? " · " + lastWarning : "") + " · LOD " + renderedState.lod);
}

async function pumpPreview() {
  const request = newestPreview;
  previewRunning = true;
  try {
    const { trees: [result], meshes: [surface], backend, warning } = await engine.generate(
      request.snapshot, [request.snapshot.age], request.backend, true);
    if (request === newestPreview) presentTree(request.snapshot, result, backend.toUpperCase(), surface, warning);
  } catch (error) {
    if (request === newestPreview) {
      document.body.dataset.preview = "error";
      status(error.message);
    }
  } finally {
    previewRunning = false;
    if (request !== newestPreview) void pumpPreview();
  }
}

function refresh() {
  refreshCatalog();
  for (const [node, sources] of Object.entries(connections)) {
    element("source-" + node).textContent = sources[state.graph[node]];
  }
  const maturity = Math.round(state.age * 100);
  growthSlider.value = maturity;
  growthSlider.setAttribute("aria-valuetext", maturity + "% mature");
  element("growth-value").value = maturity + "%";
  if (!engine) {
    // Browser and mobile: the Rust engine compiled to WebAssembly, in this thread.
    try {
      const { trees: [result], meshes: [surface] } = generate(state, [state.age], true);
      presentTree(state, result, "Rust (WebAssembly)", surface);
    } catch (error) {
      document.body.dataset.preview = "error";
      status(error.message);
    }
    return;
  }
  newestPreview = { snapshot: state, backend: backendPicker.value || undefined };
  document.body.dataset.preview = "pending";
  handles = [];
  if (!tree) status("Starting the plant engine…");
  if (!previewRunning) void pumpPreview();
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
  element("clear-bend").disabled = !state.bends[selection] && !state.spines[selection];
  element("restore").disabled = !state.pruned.length;
  draw();
}

// `record`: true records an undo step, false does not (previews, playback, undo itself), and a string names a
// gesture whose repeated edits merge into one step until the control commits (see the change listeners below).
function setProject(next, record = true) {
  const updated = project(next);
  if (record) history.record(state, updated, typeof record === "string" ? record : undefined);
  state = updated;
  element("undo").disabled = !history.canUndo;
  element("redo").disabled = !history.canRedo;
  refresh();
}

function restoreEdit(direction) {
  if (down?.handle) return;
  stopGrowth();
  setProject(history[direction](state), false);
  showStage(stage);
  showVolumes();
}

element("undo").onclick = () => restoreEdit("undo");
element("redo").onclick = () => restoreEdit("redo");
document.addEventListener("keydown", event => {
  if (event.target.closest?.("input, textarea, select, [contenteditable]")) return;
  if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
  const key = event.key.toLowerCase();
  if (key !== "z" && key !== "y") return;
  event.preventDefault();
  restoreEdit(key === "y" || event.shiftKey ? "redo" : "undo");
});

// Imported images: decoded once per source (downscaled to at most 2048 px) for the GPU viewport. File paths from a
// project saved by the CLI cannot be read here; they are reported and drawn without their image.
const decodedImages = new Map();
let textureCache = { key: null, set: {} }, gpuTextures = null, gpuTexturesOwner = null;

function decodeImage(source) {
  if (decodedImages.has(source)) return;
  decodedImages.set(source, null);
  if (!isEmbedded(source)) {
    status("Image " + source + " is a file path; choose the file again in Output to embed it");
    return;
  }
  // An <img> rather than fetch(): the page's content security policy allows data: images but not data: fetches.
  new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("unreadable image"));
    image.src = source;
  }).then(bitmap => {
    const scale = Math.min(1, 2048 / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale)), height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    context.drawImage(bitmap, 0, 0, width, height);
    const pixels = new Uint8Array(context.getImageData(0, 0, width, height).data.buffer);
    decodedImages.set(source, { width, height, pixels });
    textureCache.key = null;
    draw();
  }).catch(error => status("Could not decode image: " + error.message));
}

// Texture pixels for the current materials, rebuilt only when the texture mode or an image changes.
function currentTextures() {
  const key = state.textures + "|" + state.barkStyle + "|" + Object.keys(imageSlots).map(slot => state.images[slot] ?? "").join("|");
  if (textureCache.key !== key) {
    for (const source of Object.values(state.images)) decodeImage(source);
    textureCache = { key, set: texturePixels(state, source => decodedImages.get(source) ?? null) };
  }
  return textureCache.set;
}

function readImage(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

// Output node: one row per image slot with a preview, a file picker (PNG or JPEG) and a clear button.
function imageControls() {
  const box = document.createElement("div");
  box.className = "images";
  for (const [slot, title] of Object.entries(imageSlots)) {
    const row = document.createElement("div");
    row.className = "field image-slot";
    const name = document.createElement("span");
    name.textContent = title;
    const preview = document.createElement("img");
    preview.alt = "";
    const source = state.images[slot];
    if (isEmbedded(source)) preview.src = source;
    preview.hidden = !isEmbedded(source);
    const pick = document.createElement("input");
    pick.type = "file";
    pick.accept = "image/png,image/jpeg";
    pick.id = "image-" + slot;
    pick.onchange = async () => {
      const file = pick.files?.[0];
      if (!file) return;
      try {
        setProject({ ...state, images: { ...state.images, [slot]: await readImage(file) } });
        showStage(stage);
      } catch (error) {
        status(error.message);
      }
    };
    const clear = document.createElement("button");
    clear.type = "button";
    clear.textContent = "Clear";
    clear.disabled = !source;
    clear.onclick = () => {
      const images = { ...state.images };
      delete images[slot];
      setProject({ ...state, images });
      showStage(stage);
    };
    row.append(name, preview, pick, clear);
    box.append(row);
  }
  return box;
}

function showStage(index) {
  stage = index;
  const node = stages[index];
  element("stage-title").textContent = node.name;
  [...element("nodes").querySelectorAll("button")].forEach((button, i) => {
    button.setAttribute("aria-pressed", i === index);
  });
  const herbaceous = state.form !== "woody";
  // Blade controls only apply to shaped leaves, not the classic card.
  const shapedLeaves = state.leafShape !== "card" || state.leafProfile.length > 0;
  const bladeFields = ["petiole", "leafDroop", "leafFold", "serration"];
  const choices = { crown: ["Crown generator", crowns], crownShape: ["Crown shape", crownShapes], leafShape: ["Leaf shape", leafShapes], phyllotaxis: ["Leaf arrangement", phyllotaxes], fruit: ["Fruit", fruitKinds], flowerShape: ["Flower shape", flowerShapes], frondType: ["Frond type", frondTypes], cactusShape: ["Cactus shape", cactusShapes], bambooHabit: ["Bamboo habit", bambooHabits], barkStyle: ["Bark style", barkStyles] };
  // Grasses, ferns, succulents, and bulbs use shaped leaves by default.
  const formShaped = ["grass", "fern", "succulent", "bulb"].includes(state.form);
  const hasBranchLevels = state.form === "woody" && state.crown === "procedural" && state.branchLevels;
  choices.branchProfile = ["Crown profile", branchProfiles];
  const controls = node.fields.filter(key => (herbaceous || !herbaceousFields.includes(key)) &&
    (key !== "leafFacing" || state.form === "woody") &&
    (shapedLeaves || formShaped || ![...bladeFields, "leafThickness"].includes(key)) &&
    (!formFields[key] || formFields[key].includes(state.form)) &&
    (state.crown === "colonization" || !["crownShape", "attractors"].includes(key)) &&
    (key !== "crownBase" || state.crown === "colonization" || hasBranchLevels) &&
    (key !== "branchProfile" || hasBranchLevels) &&
    (!hasBranchLevels || !["branches", "spread", "twigs", "twigDepth"].includes(key))).map(key => {
    if (choices[key]) {
      const [title, table] = choices[key];
      const label = document.createElement("label");
      label.className = "field";
      label.textContent = title;
      const select = document.createElement("select");
      select.id = key;
      select.replaceChildren(...Object.entries(table).map(([value, name]) => new Option(name, value)));
      select.value = state[key] ?? Object.keys(table)[0];
      select.onchange = () => {
        setProject({ ...state, [key]: select.value });
        showStage(stage);
      };
      label.append(select);
      return label;
    }
    if (key === "leafProfile") {
      // Custom outline: comma-separated half-widths from base to tip; empty uses the named shape.
      const label = document.createElement("label");
      label.className = "field";
      label.textContent = "Custom outline";
      const input = document.createElement("input");
      input.id = "leaf-profile";
      input.placeholder = "e.g. 0.2, 0.9, 1, 0.6, 0";
      input.value = state.leafProfile.join(", ");
      input.addEventListener("change", () => {
        const text = input.value.trim();
        try {
          setProject({ ...state, leafProfile: text ? text.split(",").map(value => value.trim() === "" ? NaN : Number(value)) : [] });
          input.setCustomValidity("");
          showStage(stage);
        } catch (error) {
          input.setCustomValidity(error.message);
          status(error.message);
        }
      });
      label.append(input);
      return label;
    }
    if (key === "form") {
      const label = document.createElement("label");
      label.className = "field";
      label.textContent = "Growth form";
      const select = document.createElement("select");
      select.id = "form";
      select.replaceChildren(...Object.entries(forms).map(([value, name]) => new Option(name, value)));
      select.value = state.form;
      select.onchange = () => {
        const graph = { ...state.graph, leaves: leafSourceAfter(state.form, select.value, state.graph.leaves) };
        setProject({ ...state, form: select.value, graph });
        showStage(stage);
      };
      label.append(select);
      return label;
    }
    if (key === "inflorescence") {
      const label = document.createElement("label");
      label.className = "field";
      label.textContent = "Arrangement";
      const select = document.createElement("select");
      select.id = "inflorescence";
      select.replaceChildren(...Object.entries(inflorescences).map(([value, name]) => new Option(name, value)));
      select.value = state.inflorescence;
      select.onchange = () => setProject({ ...state, inflorescence: select.value });
      label.append(select);
      return label;
    }
    if (key === "season") {
      const label = document.createElement("label");
      label.className = "field";
      label.textContent = "Season";
      const select = document.createElement("select");
      select.id = "season";
      select.replaceChildren(new Option("None (plain foliage)", ""),
        ...seasonNames.map(name => new Option(name[0].toUpperCase() + name.slice(1), name)));
      select.value = state.season ?? "";
      select.onchange = () => setProject({ ...state, season: select.value || null });
      label.append(select);
      return label;
    }
    if (key === "images") return imageControls();
    if (key === "textures") {
      const label = document.createElement("label");
      label.className = "field";
      label.textContent = "Materials";
      const select = document.createElement("select");
      select.id = "textures";
      select.replaceChildren(...Object.entries(textureModes).map(([value, name]) => new Option(name, value)));
      select.value = state.textures;
      select.onchange = () => setProject({ ...state, textures: select.value });
      label.append(select);
      return label;
    }
    const spec = fields[key] ?? materials[key];
    // Herbaceous plants are authored in centimetres; the project keeps metres.
    // Palms are tree-sized, so they stay in metres.
    const factor = herbaceous && !["palm", "cactus", "bamboo"].includes(state.form) && centimetreFields.includes(key) ? 100 : 1;
    const shown = value => value === null || value === undefined ? "" : factor === 1 ? value : +(value * factor).toFixed(4);
    const label = document.createElement("label");
    label.className = "field";
    const name = key === "twigs" ? "Twigs per input" : key === "leaves" ? (state.form === "rosette" ? "Rosette leaves" : "Leaves per input") : spec.label;
    label.textContent = factor === 1 ? name : name.replace("(m)", "(cm)");
    const input = document.createElement("input");
    input.type = key in materials ? "color" : "number";
    input.dataset.field = key;
    if (key === "age") input.id = "maturity-parameter";
    input.min = shown(spec.min);
    input.max = shown(spec.max);
    input.step = shown(spec.step);
    input.value = shown(state[key]);
    if (key === "wall") input.placeholder = "Disabled";
    input.addEventListener("input", () => {
      if (input.value === "" && key !== "wall") return;
      try {
        if (key === "age") stopGrowth();
        setProject({ ...state, [key]: input.type === "color" ? input.value : input.value === "" ? null : input.valueAsNumber / factor },
          "field:" + key);
        input.setCustomValidity("");
      } catch (error) {
        input.setCustomValidity(error.message);
        status(error.message);
      }
    });
    input.addEventListener("blur", () => {
      input.value = shown(state[key]);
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
    // Leaves offer only the sources this growth form uses.
    const allowed = node.id === "leaves" ? leafSources(state.form) : Object.keys(connections[node.id]);
    select.replaceChildren(...allowed.map(key => new Option(connections[node.id][key], key)));
    select.value = state.graph[node.id];
    select.onchange = () => setProject({ ...state, graph: { ...state.graph, [node.id]: select.value } });
    label.append(select);
    controls.unshift(label);
  }
  controls.push(nodePresetControls(node.name.toLowerCase()));
  element("parameters").replaceChildren(...controls);
}

// User node presets live in the browser's storage (kept across restarts in the desktop app), keyed by name.
const userPresetKey = "plants3d.nodePresets";
function userNodePresets() {
  try {
    return JSON.parse(localStorage.getItem(userPresetKey) ?? "{}");
  } catch {
    return {};
  }
}
function saveUserNodePresets(presets) {
  try {
    localStorage.setItem(userPresetKey, JSON.stringify(presets));
  } catch (error) {
    status("Could not save the preset: " + error.message);
  }
  listLibraryNodePresets();
}

// Node presets panel: apply a built-in or saved preset that includes this node, or save this node's settings.
function nodePresetControls(nodeId) {
  const box = document.createElement("div");
  box.className = "node-presets";
  const title = document.createElement("span");
  title.className = "field";
  title.textContent = "Node preset";
  const select = document.createElement("select");
  select.id = "node-preset";
  const saved = userNodePresets();
  const options = [
    ...Object.entries(nodePresets).filter(([, preset]) => preset.nodes.includes(nodeId)).map(([id, preset]) => new Option(preset.label, "builtin:" + id)),
    ...Object.entries(saved).filter(([, preset]) => preset.nodes.includes(nodeId)).map(([name, preset]) => new Option((preset.label ?? name) + " (saved)", "user:" + name))
  ];
  select.replaceChildren(new Option(options.length ? "Choose a preset…" : "No presets for this node yet", ""), ...options);
  const apply = document.createElement("button");
  apply.type = "button";
  apply.id = "node-preset-apply";
  apply.textContent = "Apply";
  apply.onclick = () => {
    const [kind, id] = select.value.split(/:(.*)/s);
    if (!kind) return;
    try {
      setProject(applyNodePreset(state, kind === "builtin" ? id : saved[id]));
      showStage(stage);
      status("Applied " + (kind === "builtin" ? nodePresets[id].label : id));
    } catch (error) {
      status(error.message);
    }
  };
  const name = document.createElement("input");
  name.id = "node-preset-name";
  name.placeholder = "new-preset-name";
  const save = document.createElement("button");
  save.type = "button";
  save.id = "node-preset-save";
  save.textContent = "Save node";
  save.onclick = () => {
    try {
      const preset = captureNodePreset(state, [nodeId], { name: name.value.trim() });
      if (!preset.name) throw new Error("Name the preset first (lowercase letters, digits, hyphens)");
      saveUserNodePresets({ ...userNodePresets(), [preset.name]: preset });
      showStage(stage);
      status("Saved node preset " + preset.name);
    } catch (error) {
      status(error.message);
    }
  };
  box.append(title, select, apply, name, save);
  return box;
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
  setProject({ ...state, age }, false);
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
  const state = renderedState;
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  const pixelRatio = window.devicePixelRatio || 1;
  for (const [layer, context] of [[canvas, overlay], [backdrop.canvas, backdrop]]) {
    layer.width = Math.round(width * pixelRatio);
    layer.height = Math.round(height * pixelRatio);
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  }
  const trunkHeight = state.height;
  const pixels = Math.min(width, height) / (trunkHeight * 1.35) * zoom;
  viewScale = pixels;
  const cosY = Math.cos(yaw), sinY = Math.sin(yaw);
  const cosP = Math.cos(pitch), sinP = Math.sin(pitch);
  function screen([x, y, z]) {
    const rotated = z * cosY + x * sinY;
    const up = y - trunkHeight * 0.47;
    return [width / 2 + (x * cosY - z * sinY) * pixels,
      height / 2 - (up * cosP - rotated * sinP) * pixels, rotated * cosP + up * sinP];
  }
  let graphics = backdrop;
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
  for (const volume of state.volumes) {
    const [x0, y0, z0] = volume.min, [x1, y1, z1] = volume.max;
    const corners = [[x0,y0,z0], [x1,y0,z0], [x1,y1,z0], [x0,y1,z0],
      [x0,y0,z1], [x1,y0,z1], [x1,y1,z1], [x0,y1,z1]].map(screen);
    graphics.strokeStyle = volume.kind === "shade" ? "#a48cc9" : volume.kind === "neighbor" ? "#7fb27a" : "#c49b76";
    for (const [a, b] of [[0,1],[1,2],[2,3],[3,0],[4,5],[5,6],[6,7],[7,4],[0,4],[1,5],[2,6],[3,7]]) {
      path([corners[a], corners[b]]);
      graphics.stroke();
    }
  }
  const tints = foliageTints(state, geometry);
  const textureSet = currentTextures();
  const colors = materialColors(state, Boolean(tints), slot => textureSet[slot]?.imageColor).map(color =>
    [1, 3, 5].map(index => parseInt(color.slice(index, index + 2), 16)));
  if (gpu) {
    const key = tints ? state.season + ":" + state.seed + ":" + state.seasons[state.season].leafColors.join() : "";
    if (uploaded !== geometry || uploadedTints !== key) {
      gpu.setMesh(geometry, tints);
      uploaded = geometry;
      uploadedTints = key;
    }
    if (gpuTextures !== textureSet || gpuTexturesOwner !== gpu) {
      gpu.setTextures(textureSet);
      gpuTextures = textureSet;
      gpuTexturesOwner = gpu;
    }
    gpu.render({ width, height, cosY, sinY, cosP, sinP, centerUp: trunkHeight * 0.47, pixels,
      colors: colors.map(rgb => rgb.map(value => value / 255)) });
  } else paintFaces();
  function paintFaces() {
  const projected = geometry.vertices.map(screen);
  const faces = [];
  for (const [group, list] of faceGroups(geometry).entries()) {
    for (const face of list) {
      const points = face.map(index => projected[index - 1]);
      const [a, b, c] = points;
      if (group === 0 && (b[0] - a[0]) * (c[1] - a[1]) >= (b[1] - a[1]) * (c[0] - a[0])) continue;
      const normal = geometry.normals[face[0] - 1];
      const shade = 0.68 + 0.32 * Math.abs(normal[0] * 0.4 + normal[1] * 0.8 + normal[2] * 0.44);
      const depth = points.reduce((sum, point) => sum + point[2], 0) / points.length;
      const tint = tints ? tints.subarray((face[0] - 1) * 3, face[0] * 3) : [1, 1, 1];
      faces.push({ points, depth, fill: "rgb(" + colors[group].map((value, c) => Math.round(value * shade * tint[c])).join(",") + ")" });
    }
  }
  faces.sort((a, b) => a.depth - b.depth);
  for (const face of faces) {
    path(face.points, true);
    graphics.fillStyle = face.fill;
    graphics.fill();
  }
  }
  graphics = overlay;
  // Collision capsules, when the Output node asks for them, as translucent outlines over the wood.
  for (const { start, end, radius } of geometry.colliders ?? []) {
    const [a, b] = [screen(start), screen(end)];
    const scale = Math.max(Math.hypot(...screen([start[0], start[1] + radius, start[2]]).slice(0, 2).map((v, i) => v - a[i])),
      Math.hypot(...screen([start[0] + radius, start[1], start[2]]).slice(0, 2).map((v, i) => v - a[i])));
    graphics.lineCap = "round";
    path([a, b]);
    graphics.lineWidth = Math.max(2, scale * 2);
    graphics.strokeStyle = "#5fc8e855";
    graphics.stroke();
    graphics.lineWidth = 1;
    graphics.lineCap = "butt";
  }
  pickSegments = visibleSegments(tree.segments, state.lod).map(item => ({
    item, points: Array.from({ length: 7 }, (_, i) => screen(centerline(item, i / 6)))
  }));
  const selected = pickSegments.find(entry => entry.item.id === selection);
  handles = [];
  if (selected && (selected.item.parent || editShape)) {
    path(selected.points);
    graphics.strokeStyle = "#f3ce88";
    graphics.lineWidth = 2;
    graphics.stroke();
    if (editShape && (!engine || document.body.dataset.preview === "ready")) {
      const { item, points } = selected;
      handles.push({ kind: "bend", point: points[3], value: item.bend, id: item.id });
      if (item.parent) handles.push({
        kind: "tip", point: points[6], value: subtract(item.end, item.start), id: item.id
      });
      (item.nodes ?? []).forEach((_, index) => handles.push({ kind: "node", index, value: item.nodes, id: item.id,
        point: screen(centerline(item, (index + 1) / (item.nodes.length + 1))) }));
      for (const { kind, point: [x, y] } of handles) {
        graphics.beginPath();
        if (kind === "tip") graphics.rect(x - 6, y - 6, 12, 12);
        else if (kind === "node") graphics.moveTo(x, y - 7), graphics.lineTo(x + 7, y), graphics.lineTo(x, y + 7), graphics.lineTo(x - 7, y), graphics.closePath();
        else graphics.arc(x, y, 6, 0, Math.PI * 2);
        graphics.fillStyle = kind === "tip" ? "#aee28f" : kind === "node" ? "#8fd3e8" : "#f3ce88";
        graphics.fill();
        graphics.strokeStyle = "#15201c";
        graphics.stroke();
      }
    }
  }
  if (down?.stroke) {
    path(down.stroke.points);
    graphics.strokeStyle = "#aee28f";
    graphics.lineWidth = Math.max(2, down.stroke.radius * down.pixels * 2);
    graphics.stroke();
  }
}

function projectToSegment(x, y, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const squared = dx * dx + dy * dy;
  const t = squared ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / squared)) : 0;
  const point = [a[0] + t * dx, a[1] + t * dy];
  return { point, t, distance: Math.hypot(x - point[0], y - point[1]) };
}

function pickBranch(x, y, drawing = false) {
  let best;
  for (const { item, points } of pickSegments) {
    if (drawing && item.id.startsWith("root-")) continue;
    for (let i = 1; i < points.length; i++) {
      const hit = projectToSegment(x, y, points[i - 1], points[i]);
      if (!best || hit.distance < best.distance) {
        best = { ...hit, id: item.id, attachment: (i - 1 + hit.t) / (points.length - 1) };
      }
    }
  }
  return best;
}

canvas.addEventListener("pointerdown", event => {
  if (down || event.button !== 0) return;
  const rect = canvas.getBoundingClientRect();
  const x = event.clientX - rect.left, y = event.clientY - rect.top;
  if (drawBranch) {
    if (engine && document.body.dataset.preview !== "ready") return;
    const hit = pickBranch(x, y, true);
    if (!hit || hit.distance > 14) return;
    const radius = element("draw-radius").valueAsNumber;
    if (!Number.isFinite(radius) || radius < 0.0005 || radius > 2) return status("Radius must be between 0.0005 and 2 m.");
    stopGrowth();
    canvas.setPointerCapture(event.pointerId);
    down = { id: event.pointerId, yaw, pitch, pixels: viewScale, rect,
      stroke: { parent: hit.id, attachment: hit.attachment, radius, points: [hit.point] } };
    return;
  }
  const handle = handles.map(item => ({ item, distance: Math.hypot(item.point[0] - x, item.point[1] - y) }))
    .sort((a, b) => a.distance - b.distance)[0];
  const picked = handle?.distance <= 14 ? handle.item : null;
  if (picked) stopGrowth();
  canvas.setPointerCapture(event.pointerId);
  down = { id: event.pointerId, x: event.clientX, y: event.clientY, yaw, pitch,
    pixels: viewScale, origin: state, handle: picked, moved: false };
});
canvas.addEventListener("pointermove", event => {
  if (!down || down.id !== event.pointerId) return;
  if (down.stroke) {
    const point = [event.clientX - down.rect.left, event.clientY - down.rect.top];
    const last = down.stroke.points.at(-1);
    if (Math.hypot(point[0] - last[0], point[1] - last[1]) >= 2) {
      down.stroke.points.push(point);
      draw();
    }
    return;
  }
  if (down.handle) {
    const dx = event.clientX - down.x, dy = event.clientY - down.y;
    if (!down.moved && Math.hypot(dx, dy) < 2) return;
    down.moved = true;
    const handle = down.handle;
    const delta = viewPlaneDelta(dx, dy, down);
    setProject(shapePatch(down.origin, handle.id, handle.kind, handle.value, delta, handle.index), false);
    return;
  }
  yaw = down.yaw + (event.clientX - down.x) / 170;
  pitch = Math.max(-1.2, Math.min(1.2, down.pitch + (event.clientY - down.y) / 170));
  draw();
});
canvas.addEventListener("pointerup", event => {
  if (!down || down.id !== event.pointerId) return;
  if (down.stroke) {
    const drag = down;
    down = null;
    const { points, ...stroke } = drag.stroke;
    const offsets = strokeOffsets(points, drag);
    const branches = state.drawnBranches ?? [];
    const id = "drawn-" + (1 + Math.max(0, ...branches.map(branch => Number(branch.id.slice(6)))));
    try {
      if (offsets.length && Math.hypot(...offsets.at(-1)) >= 1e-6) {
        const next = project({ ...state, drawnBranches: [...branches, { id, ...stroke, points: offsets }] });
        selection = id;
        setProject(next);
      } else {
        draw();
      }
    } catch (error) {
      draw();
      status(error.message);
    }
    return;
  }
  if (down.handle) {
    const drag = down;
    down = null;
    if (drag.moved) {
      const final = state;
      state = drag.origin;
      setProject(final);
    }
    return;
  }
  if (Math.hypot(event.clientX - down.x, event.clientY - down.y) < 5) {
    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left, y = event.clientY - rect.top;
    const hit = pickBranch(x, y);
    if (hit?.distance < 10) {
      selection = hit.id;
      syncSelection();
    }
  }
  down = null;
});
function cancelDrag(event) {
  if (!down || down.id !== event.pointerId) return;
  const drag = down;
  down = null;
  if (drag.handle) {
    selection = drag.handle.id;
    setProject(drag.origin, false);
  }
  if (drag.stroke) draw();
}
canvas.addEventListener("pointercancel", cancelDrag);
canvas.addEventListener("lostpointercapture", cancelDrag);
function zoomBy(factor) {
  zoom = Math.min(4, Math.max(0.3, zoom * factor));
  draw();
}
canvas.addEventListener("wheel", event => {
  event.preventDefault();
  if (down?.handle || down?.stroke) return;
  zoomBy(Math.exp(-event.deltaY * 0.001));
}, { passive: false });
element("orbit-left").onclick = () => { yaw -= 0.25; draw(); };
element("orbit-right").onclick = () => { yaw += 0.25; draw(); };
element("zoom-in").onclick = () => zoomBy(1.2);
element("zoom-out").onclick = () => zoomBy(1 / 1.2);
element("reset-view").onclick = () => { yaw = 0.6; pitch = 0.18; zoom = 1; draw(); };
element("shape-mode").onclick = () => {
  editShape = !editShape;
  if (editShape) drawBranch = false;
  syncViewportTools();
};
element("draw-branch").onclick = () => {
  drawBranch = !drawBranch;
  if (drawBranch) editShape = false;
  syncViewportTools();
};
function syncViewportTools() {
  element("shape-mode").setAttribute("aria-pressed", editShape);
  element("shape-hint").hidden = !editShape;
  element("draw-branch").setAttribute("aria-pressed", drawBranch);
  element("draw-hint").hidden = !drawBranch;
  draw();
}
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
element("clear-bend").onclick = () => {
  const bends = { ...state.bends };
  const spines = { ...state.spines };
  delete bends[selection];
  delete spines[selection];
  setProject({ ...state, bends, spines });
};
// Below full maturity the cut is dated, so the segment still grows before it and regrowth (if set) follows it.
element("prune").onclick = () => setProject({ ...state, pruned: [...state.pruned, selection],
  prunedAt: state.age < 1 ? { ...state.prunedAt, [selection]: state.age } : state.prunedAt });
element("restore").onclick = () => setProject({ ...state, pruned: [], prunedAt: {} });

async function save(name, mime, content) {
  try {
    const bridge = window.Capacitor;
    if (bridge?.isNativePlatform()) {
      const filesystem = bridge.registerPlugin("Filesystem");
      const share = bridge.registerPlugin("Share");
      const data = typeof content === "string" ? content : await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result.split(",")[1]);
        reader.onerror = reject;
        reader.readAsDataURL(new Blob([content], { type: mime }));
      });
      const encoding = typeof content === "string" ? { encoding: "utf8" } : {};
      const file = await filesystem.writeFile({ path: name, data, directory: "CACHE", ...encoding });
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
const showVolumes = sceneControls(element("volumes"), () => state,
  volumes => setProject({ ...state, volumes }, "volumes"), status);
// A control's change event ends its gesture: the next edit starts a new undo step.
for (const id of ["parameters", "volumes"]) element(id).addEventListener("change", () => history.seal(), true);
element("open").onclick = () => element("file").click();
element("file").onchange = async event => {
  const file = event.target.files[0];
  if (!file) return;
  try {
    stopGrowth();
    const loaded = project(JSON.parse(await file.text()));
    history.reset();
    setProject(loaded, false);
    showStage(stage);
    showVolumes();
  } catch (error) {
    status(error.message);
  } finally {
    event.target.value = "";
  }
};
element("save").onclick = () => save("tree.plants.json", "application/json", JSON.stringify(state, null, 2));
async function exportTree(format) {
  const snapshot = state;
  const animation = format === "glb" ? element("animation").value : "none";
  try {
    const ages = exportAges(snapshot.age, animation);
    const generated = engine ? await engine.generate(snapshot, ages, backendPicker.value || undefined, true) : null;
    const byAge = generated && new Map(ages.map((age, i) => [age, generated.meshes[i]]));
    if (format === "obj") {
      await save("tree.obj", "text/plain", obj(snapshot, byAge?.get(snapshot.age)));
    } else if (format === "usda") {
      await save("tree.usda", "model/vnd.usda", usda(snapshot, byAge?.get(snapshot.age), { name: "tree" }));
    } else {
      await save("tree.glb", "model/gltf-binary", glb(snapshot, { animation, meshAtAge: age => byAge?.get(age) }));
    }
    if (generated?.warning) status(generated.warning);
  } catch (error) {
    status(error.message);
  }
}
element("export").onclick = () => exportTree("obj");
element("export-glb").onclick = () => exportTree("glb");
element("export-usd").onclick = () => exportTree("usda");
const preset = element("preset");
const presetCategory = element("preset-category");
presetCategory.replaceChildren(new Option("All plant types", ""),
  ...Object.entries(categories).map(([id, title]) => {
    const count = Object.values(presets).filter(entry => entry.category === id).length;
    const option = new Option(title + (count ? " (" + count + ")" : " (coming soon)"), id);
    option.disabled = !count;
    return option;
  }));
function listPresets() {
  const groups = Object.entries(categories).map(([id, title]) => {
    const group = document.createElement("optgroup");
    group.label = title;
    for (const [key, entry] of Object.entries(presets)) {
      if (entry.category !== id || (presetCategory.value && presetCategory.value !== id)) continue;
      const option = new Option(entry.label, key);
      option.title = entry.scientificName + " – " + entry.description;
      group.append(option);
    }
    return group;
  }).filter(group => group.children.length);
  preset.replaceChildren(new Option("Apply preset", ""), ...groups);
}
presetCategory.onchange = listPresets;
listPresets();
preset.onchange = () => {
  if (!preset.value) return;
  stopGrowth();
  const entry = presets[preset.value];
  setProject(applyPreset(state, preset.value));
  showStage(stage);
  preset.value = "";
  status("Applied " + entry.label + " (" + entry.scientificName + ")");
};

// Node presets panel: every built-in and saved preset, capture of several nodes at once, and portable JSON files.
const librarySelect = element("library-node-preset");
function libraryChoice() {
  const [kind, id] = librarySelect.value.split(/:(.*)/s);
  if (!kind) return null;
  const preset = kind === "builtin" ? nodePresets[id] : userNodePresets()[id];
  return preset ? { id, preset } : null;
}
function listLibraryNodePresets(selected) {
  const groups = [["Built in", "builtin", nodePresets], ["Saved", "user", userNodePresets()]].flatMap(([title, kind, table]) => {
    const entries = Object.entries(table);
    if (!entries.length) return [];
    const group = document.createElement("optgroup");
    group.label = title;
    group.append(...entries.map(([id, preset]) => new Option(preset.label ?? id, kind + ":" + id)));
    return [group];
  });
  librarySelect.replaceChildren(...groups);
  if (selected) librarySelect.value = selected;
}
// Saved presets are keyed by a file-safe name made from their label.
const presetSlug = text => text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 64);
function rememberNodePreset(preset) {
  const name = preset.name && /^[a-z0-9][a-z0-9-]{0,63}$/.test(preset.name) ? preset.name : presetSlug(preset.label ?? "") || "node-preset";
  saveUserNodePresets({ ...userNodePresets(), [name]: { ...preset, name } });
  listLibraryNodePresets("user:" + name);
  showStage(stage);
  status("Saved node preset " + (preset.label ?? name));
}
listLibraryNodePresets();
element("node-preset-stages").append(...Object.keys(nodeIds).map(id => {
  const label = document.createElement("label");
  const check = document.createElement("input");
  check.type = "checkbox";
  check.value = id;
  label.append(check, " " + stages.find(stage => stage.name.toLowerCase() === id).name);
  return label;
}));
element("capture-node-preset").onclick = () => {
  const nodes = [...element("node-preset-stages").querySelectorAll("input:checked")].map(check => check.value);
  const label = element("library-node-preset-name").value.trim();
  try {
    if (!nodes.length) throw new Error("Choose the nodes to capture");
    if (!presetSlug(label)) throw new Error("Name the preset first");
    rememberNodePreset(captureNodePreset(state, nodes, { name: presetSlug(label), label }));
  } catch (error) {
    status(error.message);
  }
};
element("library-apply-node-preset").onclick = () => {
  const choice = libraryChoice();
  if (!choice) return;
  try {
    stopGrowth();
    setProject(applyNodePreset(state, choice.preset));
    showStage(stage);
    status("Applied node preset " + (choice.preset.label ?? choice.id));
  } catch (error) {
    status(error.message);
  }
};
element("export-node-preset").onclick = () => {
  const choice = libraryChoice();
  if (!choice) return;
  const { format = "plants-3d-node-preset", version = 1, ...rest } = choice.preset;
  save((choice.preset.name ?? choice.id) + ".plants-nodes.json", "application/json",
    JSON.stringify({ format, version, name: choice.preset.name ?? choice.id, ...rest }, null, 2) + "\n");
};
const nodePresetFile = element("node-preset-file");
element("import-node-preset").onclick = () => nodePresetFile.click();
nodePresetFile.onchange = async () => {
  try {
    if (nodePresetFile.files[0]) rememberNodePreset(validNodePreset(JSON.parse(await nodePresetFile.files[0].text())));
  } catch (error) {
    status("Could not import the node preset: " + error.message);
  } finally {
    nodePresetFile.value = "";
  }
};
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
startRenderer();
showStage(0);
showVolumes();
refresh();
