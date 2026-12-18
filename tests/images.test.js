import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { deflateSync, inflateSync } from "node:zlib";
import { glb } from "../src/glb.js";
import { decodePng, imageDecoder, imageInfo, parseDataUrl, toDataUrl, validImages } from "../src/images.js";
import { project } from "../src/project.js";
import { renderPreview } from "../src/render.js";
import { materialColors } from "../src/surfaces.js";
import { png, textureSources, texturePixels } from "../src/textures.js";

const fixture = name => new URL("./fixtures/" + name, import.meta.url);
const bytes = name => new Uint8Array(readFileSync(fixture(name)));
const embedded = name => toDataUrl(bytes(name), name.endsWith(".png") ? "image/png" : "image/jpeg");
const cli = fileURLToPath(new URL("../apps/cli/main.js", import.meta.url));
const run = (args, cwd) => spawnSync(process.execPath, [cli, ...args], { encoding: "utf8", cwd });

function document(data) {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  return JSON.parse(new TextDecoder().decode(data.subarray(20, 20 + view.getUint32(12, true))));
}

test("projects validate image slots, data URLs, and paths", () => {
  assert.deepEqual(project({}).images, {});
  const leaf = embedded("leaf.png");
  assert.deepEqual(project({ images: { leaf, bark: "textures/bark.JPG", petal: "" } }).images, { leaf, bark: "textures/bark.JPG" });
  assert.throws(() => project({ images: { trunk: "a.png" } }), error => error.field === "images" && error.allowed.includes("barkNormal"));
  assert.throws(() => project({ images: { bark: "bark.gif" } }), error => error.code === "INVALID_IMAGE" && error.field === "images.bark");
  assert.throws(() => project({ images: { bark: "data:image/png;base64,AAAA" } }), error => error.field === "images.bark");
  assert.throws(() => project({ images: { leaf: toDataUrl(bytes("bark.jpg"), "image/png") } }), /not a readable PNG or JPEG of its declared type/,
    "the signature must match a real image");
  assert.throws(() => project({ images: [] }), error => error.field === "images");
  assert.throws(() => validImages({ bark: 4 }), error => error.field === "images.bark");
});

test("image headers and the PNG decoder read real files", () => {
  assert.deepEqual(imageInfo(bytes("bark.jpg")), { mime: "image/jpeg", width: 64, height: 64, alpha: false });
  assert.deepEqual(imageInfo(bytes("leaf.png")), { mime: "image/png", width: 64, height: 64, alpha: true });
  const leaf = decodePng(bytes("leaf.png"), { inflate: inflateSync });
  assert.equal(leaf.width, 64);
  assert.deepEqual([...leaf.pixels.subarray((32 * 64 + 20) * 4, (32 * 64 + 20) * 4 + 4)], [40, 140, 60, 255]);
  assert.equal(leaf.pixels[(2 * 64 + 2) * 4 + 3], 0, "outside the leaf is transparent");
  const normal = decodePng(bytes("bark-normal.png"), { inflate: inflateSync });
  assert.equal(normal.pixels[3], 255, "RGB images decode opaque");
  // Round trip through the encoder, with and without compression.
  const image = { width: 3, height: 2, pixels: Uint8Array.from({ length: 24 }, (_, i) => i * 10) };
  for (const options of [{}, { deflate: deflateSync }]) {
    assert.deepEqual([...decodePng(png(image, options), { inflate: inflateSync }).pixels], [...image.pixels]);
  }
  assert.equal(decodePng(bytes("leaf.png")), null, "no inflate, no pixels");
  const { mime, bytes: parsed } = parseDataUrl(embedded("bark.jpg"));
  assert.equal(mime, "image/jpeg");
  assert.deepEqual(parsed, bytes("bark.jpg"));
});

test("imported images replace the procedural texture of their surface", () => {
  const state = project({ textures: "procedural", images: { leaf: embedded("leaf.png"), barkNormal: embedded("bark-normal.png") } });
  assert.deepEqual(textureSources(state), {
    bark: { color: "procedural", normal: "image" },
    leaf: { color: "image", normal: null },
    petal: { color: "procedural", normal: "procedural" }
  });
  assert.deepEqual(textureSources(project({ images: { bark: "a.png" } })).leaf, { color: null, normal: null });
  const pixels = texturePixels(state, imageDecoder({ inflate: inflateSync }));
  assert.equal(pixels.leaf.width, undefined);
  assert.equal(pixels.leaf.color.width, 64);
  assert.equal(pixels.leaf.imageColor, true);
  assert.equal(pixels.bark.normal.width, 64, "the imported normal map replaces the procedural one");
  assert.equal(pixels.petal.color.width, 128, "petals keep the procedural leaf texture");
  const fallback = texturePixels(project({ textures: "procedural", images: { bark: embedded("bark.jpg") } }), () => null);
  assert.equal(fallback.bark.imageColor, false);
  assert.equal(fallback.bark.color.width, 128, "an undecodable image falls back to the procedural texture");
  const colors = materialColors(state);
  assert.equal(colors[1], "#ffffff", "imported foliage shows at full colour");
  assert.equal(colors[0], state.barkColor);
});

test("GLB embeds imported images with their own mime types, cut-outs, and normal maps", () => {
  const state = { branches: 3, images: { bark: embedded("bark.jpg"), barkNormal: embedded("bark-normal.png"), leaf: embedded("leaf.png") } };
  const doc = document(glb(state));
  assert.deepEqual(doc.images.map(image => [image.name, image.mimeType]), [["Bark (imported)", "image/jpeg"],
    ["Bark normal (imported)", "image/png"], ["Leaf (imported)", "image/png"]]);
  const [bark, foliage] = doc.materials;
  assert.deepEqual(bark.pbrMetallicRoughness.baseColorFactor, [1, 1, 1, 1]);
  assert.equal(doc.textures[bark.normalTexture.index].source, 1);
  assert.equal(doc.samplers[doc.textures[bark.pbrMetallicRoughness.baseColorTexture.index].sampler].wrapS, 10497, "bark repeats");
  assert.equal(foliage.alphaMode, "MASK");
  assert.equal(foliage.normalTexture, undefined, "no leaf normal map without a procedural or imported one");
  assert.equal(doc.samplers[doc.textures[foliage.pbrMetallicRoughness.baseColorTexture.index].sampler].wrapS, 33071);
  assert.ok(doc.meshes[0].primitives.every(primitive => Number.isInteger(primitive.attributes.TANGENT)));
  const data = glb(state);
  const view = doc.bufferViews[doc.images[0].bufferView];
  const binary = 20 + new DataView(data.buffer).getUint32(12, true) + 8;
  assert.deepEqual(data.subarray(binary + view.byteOffset, binary + view.byteOffset + view.byteLength), bytes("bark.jpg"),
    "images are embedded byte for byte");
  // The same image used twice is stored once.
  const shared = document(glb({ branches: 3, images: { leaf: embedded("leaf.png"), petal: embedded("leaf.png") },
    inflorescence: "single", form: "stem", height: 0.4 }));
  assert.equal(shared.images.length, 1);
  assert.throws(() => glb({ images: { bark: "bark.jpg" } }), error => error.code === "INVALID_IMAGE" && error.field === "images.bark");
});

test("the software renderer shows imported PNGs and warns about JPEGs", () => {
  const state = project({ branches: 0, twigs: 0, leaves: 0, height: 4,
    images: { bark: toDataUrl(png({ width: 1, height: 1, pixels: new Uint8Array([255, 0, 0, 255]) }), "image/png") } });
  const geometry = { vertices: [[-1, 0, 0], [1, 0, 0], [1, 2, 0], [-1, 2, 0]], normals: Array(4).fill([0, 0, 1]),
    uv: [[0, 0], [1, 0], [1, 1], [0, 1]], wood: [[1, 2, 3, 4]], foliage: [], parts: [] };
  const red = renderPreview(state, geometry, { views: ["front"], size: 64, background: "transparent", inflate: inflateSync });
  const pixels = decodePng(red.png, { inflate: inflateSync }).pixels;
  const center = (32 * 64 + 32) * 4;
  assert.ok(pixels[center] > 150 && pixels[center + 1] < 20 && pixels[center + 2] < 20, "the bark image shows at full colour");
  assert.deepEqual(red.warnings, []);
  const barkNormal = toDataUrl(png({ width: 1, height: 1, pixels: new Uint8Array([128, 255, 128, 255]) }), "image/png");
  const shaded = renderPreview(project({ ...state, images: { ...state.images, barkNormal } }), geometry,
    { views: ["front"], size: 64, background: "transparent", inflate: inflateSync });
  const shadedPixels = decodePng(shaded.png, { inflate: inflateSync }).pixels;
  assert.ok(shadedPixels[center] > pixels[center] + 10, "the tangent-space normal changes the light");
  assert.equal(shadedPixels[center + 3], pixels[center + 3], "normal maps do not affect opacity");
  const jpeg = renderPreview({ ...state, images: { bark: embedded("bark.jpg") } }, geometry, { views: ["front"], size: 64 });
  assert.match(jpeg.warnings[0], /Image bark is not shown/);
});

test("CLI resolves image paths, stores them relative to the project, and embeds them on export", () => {
  const folder = mkdtempSync(join(tmpdir(), "plants-images-"));
  try {
    mkdirSync(join(folder, "textures"));
    mkdirSync(join(folder, "projects"));
    for (const name of ["bark.jpg", "leaf.png", "bark-normal.png"]) copyFileSync(fixture(name), join(folder, "textures", name));
    let result = run(["project", "--branches", "3", "--bark-image", "textures/bark.jpg", "--leaf-image", "textures/leaf.png",
      "--bark-normal-image", "textures/bark-normal.png", "--bark-tile-u", "2", "--output", "projects/tree.plants.json"], folder);
    assert.equal(result.status, 0, result.stderr);
    const saved = JSON.parse(readFileSync(join(folder, "projects", "tree.plants.json"), "utf8"));
    assert.deepEqual(saved.images, { bark: "../textures/bark.jpg", leaf: "../textures/leaf.png", barkNormal: "../textures/bark-normal.png" });
    assert.equal(saved.barkTileU, 2);
    result = run(["export", "--project", "tree.plants.json", "--output", "tree.glb", "--json"], join(folder, "projects"));
    assert.equal(result.status, 0, result.stderr);
    const doc = document(new Uint8Array(readFileSync(join(folder, "projects", "tree.glb"))));
    assert.equal(doc.images.length, 3);
    result = run(["project", "--project", "projects/tree.plants.json", "--leaf-image", "none", "--json"], folder);
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout).result.images, { bark: "textures/bark.jpg", barkNormal: "textures/bark-normal.png" },
      "paths follow the project to its new folder");
    result = run(["render", "--project", "projects/tree.plants.json", "--views", "front", "--size", "64", "--output", "r.png", "--json"], folder);
    assert.equal(result.status, 0, result.stderr);
    assert.match(JSON.parse(result.stdout).warnings.join(" "), /Image bark is not shown/);
    result = run(["export", "--bark-image", "textures/missing.png", "--output", "x.glb", "--json"], folder);
    assert.equal(result.status, 2);
    assert.deepEqual([JSON.parse(result.stdout).error.code, JSON.parse(result.stdout).error.field], ["READ_FAILED", "images.bark"]);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
