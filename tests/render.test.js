import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { deflateSync, inflateSync } from "node:zlib";
import { project } from "../src/project.js";
import { renderPreview } from "../src/render.js";
import { mesh } from "../src/tree.js";

function decode(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  assert.deepEqual([...bytes.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  let offset = 8, width, height;
  const idat = [];
  while (offset < bytes.length) {
    const length = view.getUint32(offset);
    const type = String.fromCharCode(...bytes.subarray(offset + 4, offset + 8));
    if (type === "IHDR") [width, height] = [view.getUint32(offset + 8), view.getUint32(offset + 12)];
    if (type === "IDAT") idat.push(bytes.subarray(offset + 8, offset + 8 + length));
    offset += 12 + length;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const pixels = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) pixels.set(raw.subarray(y * (width * 4 + 1) + 1, (y + 1) * (width * 4 + 1)), y * width * 4);
  return { width, height, pixels };
}

const render = (input, options) => {
  const state = project(input);
  return renderPreview(state, mesh(state), { size: 128, deflate: deflateSync, ...options });
};
const covered = ({ pixels }, background = [0xdf, 0xe5, 0xe1]) => {
  let count = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    if (Math.abs(pixels[i] - background[0]) + Math.abs(pixels[i + 1] - background[1]) + Math.abs(pixels[i + 2] - background[2]) > 40) count++;
  }
  return count;
};
const tile = (image, column, size = 128) => ({ pixels: Uint8Array.from({ length: size * size * 4 }, (_, i) => {
  const pixel = Math.floor(i / 4), channel = i % 4;
  return image.pixels[((Math.floor(pixel / size) * image.width) + column * size + pixel % size) * 4 + channel];
}) });

test("previews are valid, deterministic PNGs showing the plant", () => {
  const preview = render({ branches: 6 }, { views: ["front", "side"] });
  assert.equal(preview.width, 256);
  assert.equal(preview.height, 128);
  const image = decode(preview.png);
  assert.equal(image.width, 256);
  const front = covered(tile(image, 0)), side = covered(tile(image, 1));
  assert.ok(front > 300 && front < 128 * 128 * 0.6, "front view covers " + front + " pixels");
  assert.notDeepEqual(tile(image, 0).pixels, tile(image, 1).pixels, "front and side differ");
  assert.ok(side > 300);
  assert.deepEqual(render({ branches: 6 }, { views: ["front", "side"] }).png, preview.png);
});

test("edits and textures change the preview; transparent backgrounds keep alpha", () => {
  const base = decode(render({ branches: 6 }, { views: ["front"] }).png);
  const pruned = decode(render({ branches: 6, pruned: ["branch-1", "branch-2", "branch-3"] }, { views: ["front"] }).png);
  assert.ok(covered(pruned) < covered(base), "pruning removes covered pixels");
  const textured = decode(render({ branches: 6, textures: "procedural" }, { views: ["front"] }).png);
  assert.notDeepEqual(textured.pixels, base.pixels);
  const clear = decode(render({ branches: 6 }, { views: ["front"], background: "transparent" }).png);
  assert.equal(clear.pixels[3], 0, "corner is transparent");
  assert.ok(clear.pixels.some((value, i) => i % 4 === 3 && value === 255), "plant is opaque");
});

test("preview options are validated", () => {
  assert.throws(() => render({}, { views: ["below"] }), error => error.field === "views");
  assert.throws(() => render({}, { size: 10 }), error => error.field === "size");
  assert.throws(() => render({}, { background: "green" }), error => error.field === "background");
});

test("CLI render writes a PNG and reports views in the JSON envelope", () => {
  const folder = mkdtempSync(join(tmpdir(), "plants-render-"));
  try {
    const output = join(folder, "preview.png");
    const cli = fileURLToPath(new URL("../apps/cli/main.js", import.meta.url));
    const result = spawnSync(process.execPath, [cli, "render", "--branches", "5", "--backend", "js", "--views", "front,iso",
      "--size", "96", "--output", output, "--json"], { encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr);
    const envelope = JSON.parse(result.stdout);
    assert.deepEqual(envelope.stats.image, { width: 192, height: 96, views: ["front", "iso"] });
    assert.equal(envelope.outputs[0].format, "png");
    assert.equal(decode(readFileSync(output)).width, 192);
    const bad = spawnSync(process.execPath, [cli, "render", "--views", "under", "--backend", "js", "--output", output, "--json"], { encoding: "utf8" });
    assert.equal(bad.status, 2);
    assert.equal(JSON.parse(bad.stdout).error.field, "views");
  } finally {
    rmSync(folder, { recursive: true });
  }
});
