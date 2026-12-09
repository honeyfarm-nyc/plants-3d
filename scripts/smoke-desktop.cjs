const assert = require("node:assert/strict");
const { app } = require("electron");
const { openStudio, registerStudio } = require("../apps/desktop/window.cjs");

app.whenReady().then(async () => {
  const timeout = setTimeout(() => app.exit(1), 15000);
  try {
    registerStudio();
    const window = openStudio(false);
    await new Promise((resolve, reject) => {
      window.webContents.once("did-finish-load", resolve);
      window.webContents.once("did-fail-load", (_event, _code, detail) => reject(new Error(detail)));
    });
    const actual = await window.webContents.executeJavaScript(`(() => {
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
      const pinned = !document.querySelector("#unpin").disabled;
      document.querySelector("#prune").click();
      const after = select.options.length;
      document.querySelector("#restore").click();
      const restored = select.options.length;
      document.querySelectorAll("#nodes button")[2].click();
      const input = document.querySelector("#node-input");
      input.value = "trunk";
      input.dispatchEvent(new Event("change"));
      const rewired = [...select.options].some(option => option.value === "trunk/twig-1");
      document.querySelector("#nodes button:last-child").click();
      const lod = document.querySelector("#parameters input");
      lod.value = "2";
      lod.dispatchEvent(new Event("input"));
      return { before, after, restored, pinned, rewired, status: status.textContent,
        canvas: document.querySelector("canvas").width };
    })()`);
    assert.equal(actual.before, 89);
    assert.equal(actual.after, 85);
    assert.equal(actual.restored, 89);
    assert.equal(actual.pinned, true);
    assert.equal(actual.rewired, true);
    assert.match(actual.status, /LOD 2$/);
    assert.ok(actual.canvas > 0);
    console.log("Desktop smoke passed: viewport, branch selection, pin, prune, restore, graph input routing, LOD.");
    app.exit(0);
  } catch (error) {
    console.error(error);
    app.exit(1);
  } finally {
    clearTimeout(timeout);
  }
});
