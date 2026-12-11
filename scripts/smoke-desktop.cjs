const assert = require("node:assert/strict");
const { mkdir, mkdtemp, readFile, rm, writeFile } = require("node:fs/promises");
const { tmpdir } = require("node:os");
const path = require("node:path");
const { app } = require("electron");
const { openStudio, registerStudio } = require("../apps/desktop/window.cjs");

const screenshots = process.argv.find(arg => arg.startsWith("--screenshots="))?.slice(14);
// Headless runners blocklist the GPU, which would drop the viewport to Canvas 2D and skip the shaders. Chromium's
// bundled SwiftShader renders WebGL2 on the CPU, so the GPU path (textures, normal maps) is exercised too.
app.commandLine.appendSwitch("ignore-gpu-blocklist");
app.commandLine.appendSwitch("use-angle", "swiftshader");
app.commandLine.appendSwitch("enable-unsafe-swiftshader");

const waitForPreview = `() => new Promise((resolve, reject) => {
  const observer = new MutationObserver(check);
  function check() {
    const state = document.body.dataset.preview;
    if (state !== "ready" && state !== "error") return;
    observer.disconnect();
    if (state === "ready") resolve();
    else reject(new Error(document.querySelector("#status").textContent));
  }
  observer.observe(document.body, { attributes: true, attributeFilter: ["data-preview"] });
  check();
})`;

async function capture(window, name) {
  if (!screenshots) return;
  await mkdir(screenshots, { recursive: true });
  await window.webContents.executeJavaScript("new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))");
  const image = await window.webContents.capturePage();
  assert.ok(image.getSize().width > 0);
  await writeFile(path.join(screenshots, name), image.toPNG());
}

async function verifyDownload(window, button = "#export-glb", name = "tree.glb", check = bytes => bytes.subarray(0, 4).toString() === "glTF") {
  const folder = await mkdtemp(path.join(tmpdir(), "plants-smoke-"));
  const output = path.join(folder, name);
  try {
    const downloaded = new Promise((resolve, reject) => {
      window.webContents.session.once("will-download", (_event, item) => {
        item.setSavePath(output);
        item.once("done", (_event, state) => {
          if (state === "completed") resolve();
          else reject(new Error(name + " download " + state));
        });
      });
    });
    await window.webContents.executeJavaScript(`document.querySelector(${JSON.stringify(button)}).click()`, true);
    await downloaded;
    assert.ok(check(await readFile(output)), name + " has the expected contents");
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

app.whenReady().then(async () => {
  const timeout = setTimeout(() => app.exit(1), 15000);
  try {
    registerStudio();
    const window = openStudio(false);
    await new Promise((resolve, reject) => {
      window.webContents.once("did-finish-load", resolve);
      window.webContents.once("did-fail-load", (_event, _code, detail) => reject(new Error(detail)));
    });
    await window.webContents.executeJavaScript("(" + waitForPreview + ")()");
    await capture(window, "studio-overview.png");
    const gpu = await window.webContents.executeJavaScript(`(async () => {
      const waitForPreview = ${waitForPreview};
      const output = [...document.querySelectorAll("#nodes button")].find(b => b.querySelector("strong")?.textContent === "Output");
      output.click();
      const select = document.querySelector("#textures");
      select.value = "procedural";
      select.dispatchEvent(new Event("change"));
      await waitForPreview();
      // The GPU renderer starts asynchronously; wait for it to settle (WebGPU, WebGL2, or the Canvas fallback).
      for (let i = 0; i < 200 && !document.body.dataset.renderer; i++) await new Promise(resolve => setTimeout(resolve, 100));
      return { renderer: document.body.dataset.renderer, textures: select.value };
    })()`);
    // Shaders that fail to compile or link throw, and the Studio falls back to Canvas 2D.
    assert.ok(["WebGL2", "WebGPU"].includes(gpu.renderer), "GPU viewport with textures and normal maps: " + gpu.renderer);
    assert.equal(gpu.textures, "procedural");
    await capture(window, "studio-textured.png");
    // Imported images: choose a bark JPEG and a leaf PNG in the Output node's material panel.
    const fixtures = path.join(__dirname, "..", "tests", "fixtures");
    const files = { bark: await readFile(path.join(fixtures, "bark.jpg")), leaf: await readFile(path.join(fixtures, "leaf.png")) };
    const imported = await window.webContents.executeJavaScript(`(async () => {
      const files = ${JSON.stringify(Object.fromEntries(Object.entries(files).map(([slot, data]) => [slot, data.toString("base64")])))};
      for (const [slot, data] of Object.entries(files)) {
        const input = document.querySelector("#image-" + slot);
        const bytes = Uint8Array.from(atob(data), c => c.charCodeAt(0));
        const transfer = new DataTransfer();
        transfer.items.add(new File([bytes], slot + (slot === "bark" ? ".jpg" : ".png"), { type: slot === "bark" ? "image/jpeg" : "image/png" }));
        input.files = transfer.files;
        input.dispatchEvent(new Event("change"));
        for (let i = 0; i < 50 && !document.querySelector("#image-" + slot)?.parentElement.querySelector("img:not([hidden])"); i++) {
          await new Promise(resolve => setTimeout(resolve, 100));
        }
      }
      await new Promise(resolve => setTimeout(resolve, 500));
      const previews = [...document.querySelectorAll(".image-slot img:not([hidden])")].length;
      return { previews, renderer: document.body.dataset.renderer, status: document.querySelector("#status")?.textContent ?? "" };
    })()`);
    assert.equal(imported.previews, 2, "both imported images show a preview: " + imported.status);
    assert.ok(["WebGL2", "WebGPU"].includes(imported.renderer), "imported textures keep the GPU viewport");
    await capture(window, "studio-images.png");
    const actual = await window.webContents.executeJavaScript(`(async () => {
      const waitForPreview = ${waitForPreview};
      const select = document.querySelector("#branch");
      const status = document.querySelector("#status");
      const before = select.options.length;
      select.value = "branch-1";
      select.dispatchEvent(new Event("change"));
      const offsets = document.querySelectorAll("#offsets input");
      offsets[0].value = "1";
      offsets[1].value = "1";
      offsets[2].value = "1";
      document.querySelector("#pin").click();
      await waitForPreview();
      const pinned = !document.querySelector("#unpin").disabled;
      document.querySelector("#prune").click();
      await waitForPreview();
      const after = select.options.length;
      document.querySelector("#restore").click();
      await waitForPreview();
      const restored = select.options.length;
      [...document.querySelectorAll("#nodes button")].find(button => button.textContent.includes("Twigs")).click();
      const input = document.querySelector("#node-input");
      input.value = "trunk";
      input.dispatchEvent(new Event("change"));
      await waitForPreview();
      const rewired = [...select.options].some(option => option.value === "trunk/twig-1");
      const slider = document.querySelector("#growth-age");
      const play = document.querySelector("#growth-play");
      slider.value = "25";
      slider.dispatchEvent(new Event("input"));
      const scrubbed = document.querySelector("#growth-value").value;
      await waitForPreview();
      const reduced = select.options.length;
      const raf = window.requestAnimationFrame;
      const cancel = window.cancelAnimationFrame;
      let tick;
      window.requestAnimationFrame = callback => { tick = callback; return 1; };
      window.cancelAnimationFrame = () => {};
      play.click();
      const pausedLabel = play.textContent;
      tick(0);
      tick(1000);
      const played = slider.value;
      play.click();
      const idleLabel = play.textContent;
      window.requestAnimationFrame = raf;
      window.cancelAnimationFrame = cancel;
      document.querySelector("#nodes button:last-child").click();
      const lod = document.querySelector("#parameters input");
      lod.value = "2";
      lod.dispatchEvent(new Event("input"));
      await waitForPreview();
      return { before, after, restored, pinned, rewired, scrubbed, reduced, pausedLabel, played, idleLabel, status: status.textContent,
        canvas: document.querySelector("canvas").width };
    })()`);
    assert.equal(actual.before, 89);
    assert.equal(actual.after, 85);
    assert.equal(actual.restored, 89);
    assert.equal(actual.pinned, true);
    assert.equal(actual.rewired, true);
    assert.equal(actual.scrubbed, "25%");
    assert.ok(actual.reduced < actual.restored);
    assert.equal(actual.pausedLabel, "Pause");
    assert.equal(actual.played, "45");
    assert.equal(actual.idleLabel, "Play growth");
    assert.match(actual.status, /LOD 2$/);
    assert.ok(actual.canvas > 0);
    if (screenshots) {
      await window.webContents.executeJavaScript(`(() => {
        document.querySelector("#nodes button").click();
        const lod = document.querySelector("#nodes button:last-child");
        lod.click();
        const detail = document.querySelector("#parameters input");
        detail.value = "0";
        detail.dispatchEvent(new Event("input"));
        [...document.querySelectorAll("#nodes button")].find(button => button.textContent.includes("Twigs")).click();
        const source = document.querySelector("#node-input");
        source.value = "branches";
        source.dispatchEvent(new Event("change"));
        document.querySelector("#nodes button").click();
        const age = document.querySelector("#growth-age");
        age.value = "48";
        age.dispatchEvent(new Event("input"));
      })()`);
      await window.webContents.executeJavaScript("(" + waitForPreview + ")()");
      await capture(window, "growth-timeline.png");
    }
    const authoring = await window.webContents.executeJavaScript(`(() => {
      const preset = document.querySelector("#preset");
      preset.value = "silver-birch";
      preset.dispatchEvent(new Event("change"));
      document.querySelector("#nodes button").click();
      const height = document.querySelector("#parameters input[data-field=height]").value;
      document.querySelector("#add-obstacle").click();
      document.querySelector("#add-shade").click();
      const volumes = document.querySelectorAll(".scene-volume").length;
      document.querySelector("#nodes button:last-child").click();
      const bark = document.querySelector("#parameters input[type=color]").value;
      return { height, volumes, bark };
    })()`);
    assert.deepEqual(authoring, { height: "13", volumes: 2, bark: "#cdc6b3" });
    const flowers = await window.webContents.executeJavaScript(`(() => {
      const preset = document.querySelector("#preset");
      preset.value = "common-sunflower";
      preset.dispatchEvent(new Event("change"));
      const node = [...document.querySelectorAll("#nodes button")].find(button => button.textContent.includes("Flowers"));
      node.click();
      const arrangement = document.querySelector("#inflorescence").value;
      const size = document.querySelector("#parameters input[data-field=flowerSize]");
      const shown = size.value;
      size.value = "20";
      size.dispatchEvent(new Event("input"));
      return { arrangement, shown, label: size.parentElement.textContent };
    })()`);
    await window.webContents.executeJavaScript("(" + waitForPreview + ")()");
    assert.deepEqual(flowers, { arrangement: "head", shown: "30", label: "Flower size (cm)" });
    const orchard = await window.webContents.executeJavaScript(`(() => {
      const preset = document.querySelector("#preset");
      preset.value = "apple-tree";
      preset.dispatchEvent(new Event("change"));
      const node = name => [...document.querySelectorAll("#nodes button")].find(button => button.textContent.includes(name));
      node("Leaves").click();
      const shape = document.querySelector("#leafShape").value;
      const petiole = Boolean(document.querySelector("#parameters input[data-field=petiole]"));
      const outline = document.querySelector("#leaf-profile");
      outline.value = "0.2, 1, 0.5, 0";
      outline.dispatchEvent(new Event("change"));
      node("Flowers").click();
      return { shape, petiole, fruit: document.querySelector("#fruit").value };
    })()`);
    await window.webContents.executeJavaScript("(" + waitForPreview + ")()");
    assert.deepEqual(orchard, { shape: "ovate", petiole: true, fruit: "round" });
    const gesture = await window.webContents.executeJavaScript(`(() => {
      const preset = document.querySelector("#preset");
      preset.value = "silver-birch";
      preset.dispatchEvent(new Event("change"));
      document.querySelector("#nodes button").click();
      const height = () => document.querySelector("#parameters input[data-field=height]");
      const before = height().value;
      for (const value of ["14", "15", "16"]) {
        height().value = value;
        height().dispatchEvent(new Event("input", { bubbles: true }));
      }
      height().dispatchEvent(new Event("change", { bubbles: true }));
      const edited = height().value;
      document.querySelector("#undo").click();
      const undone = height().value;
      document.querySelector("#redo").click();
      return { before, edited, undone, redone: height().value };
    })()`);
    assert.equal(gesture.edited, "16");
    assert.equal(gesture.undone, gesture.before, "one undo reverts the whole field gesture");
    assert.equal(gesture.redone, "16");
    const growthForms = await window.webContents.executeJavaScript(`(() => {
      const preset = document.querySelector("#preset");
      const fieldsFor = id => {
        preset.value = id;
        preset.dispatchEvent(new Event("change"));
        document.querySelector("#nodes button").click();
        return ["clump", "supportDiameter", "stemDiameter"].filter(key => document.querySelector("#parameters input[data-field=" + key + "]"));
      };
      return { grass: fieldsFor("feather-reed-grass"), climber: fieldsFor("common-ivy"), tree: fieldsFor("silver-birch"),
        form: (fieldsFor("echeveria"), document.querySelector("#form").value) };
    })()`);
    await window.webContents.executeJavaScript("(" + waitForPreview + ")()");
    assert.deepEqual(growthForms, { grass: ["clump", "stemDiameter"], climber: ["supportDiameter", "stemDiameter"], tree: [],
      form: "succulent" });
    const crown = await window.webContents.executeJavaScript(`(() => {
      const preset = document.querySelector("#preset");
      preset.value = "european-beech";
      preset.dispatchEvent(new Event("change"));
      [...document.querySelectorAll("#nodes button")].find(button => button.textContent.includes("Branches")).click();
      const shown = ["attractors", "crownBase", "weld"].filter(key => document.querySelector("#parameters input[data-field=" + key + "]"));
      const select = document.querySelector("#crown");
      const value = select.value;
      select.value = "procedural";
      select.dispatchEvent(new Event("change"));
      return { value, shown, hidden: !document.querySelector("#parameters input[data-field=attractors]") };
    })()`);
    await window.webContents.executeJavaScript("(" + waitForPreview + ")()");
    assert.deepEqual(crown, { value: "colonization", shown: ["attractors", "crownBase", "weld"], hidden: true });
    await verifyDownload(window);
    await verifyDownload(window, "#export-usd", "tree.usda", bytes => bytes.toString().startsWith("#usda 1.0") && bytes.includes("def Mesh \"Wood\""));
    console.log("Desktop smoke passed: viewport, graph routing, branch edits, LOD, growth playback, preset, scene edits, flowers, leaves and fruit, growth forms, crowns, one-step undo of field gestures, GPU viewport with textures and normal maps, imported images, and GLB and USD downloads.");
    app.exit(0);
  } catch (error) {
    console.error(error);
    app.exit(1);
  } finally {
    clearTimeout(timeout);
  }
});
