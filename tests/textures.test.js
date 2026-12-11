import assert from "node:assert/strict";
import { test } from "node:test";
import { inflateSync } from "node:zlib";
import { glb } from "../src/glb.js";
import { project } from "../src/project.js";
import { barkTexture, crc32, leafTexture, png } from "../src/textures.js";

function document(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + view.getUint32(12, true))));
}

test("projects default to solid colours and validate the texture mode", () => {
  assert.equal(project().textures, "none");
  assert.equal(project({ textures: "procedural" }).textures, "procedural");
  assert.throws(() => project({ textures: "photo" }), /Textures/);
});

test("procedural textures are deterministic, tileable images with a leaf cutout", () => {
  assert.deepEqual(barkTexture().pixels, barkTexture().pixels);
  const leaf = leafTexture();
  const alpha = (u, v) => leaf.pixels[(Math.floor(v * leaf.height) * leaf.width + Math.floor(u * leaf.width)) * 4 + 3];
  assert.equal(alpha(0.5, 0.5), 255, "leaf blade is opaque");
  assert.equal(alpha(0.02, 0.5), 0, "outside the blade is cut out");
  assert.equal(alpha(0.5, 0.01), 0, "petiole end is cut out");
  const bark = barkTexture();
  const row = y => bark.pixels.subarray(y * bark.width * 4, (y + 1) * bark.width * 4);
  const difference = row(0).reduce((sum, value, i) => sum + Math.abs(value - row(bark.height - 1)[i]), 0) / row(0).length;
  assert.ok(difference < 24, "bark wraps along v without a hard seam");
});

test("PNG encoding is valid and decodes to the source pixels", () => {
  const image = leafTexture();
  const bytes = png(image);
  assert.deepEqual([...bytes.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  const view = new DataView(bytes.buffer);
  let offset = 8;
  const idat = [];
  while (offset < bytes.length) {
    const length = view.getUint32(offset);
    const type = new TextDecoder().decode(bytes.subarray(offset + 4, offset + 8));
    assert.equal(view.getUint32(offset + 8 + length), crc32(bytes.subarray(offset + 4, offset + 8 + length)), type + " CRC");
    if (type === "IHDR") {
      assert.equal(view.getUint32(offset + 8), image.width);
      assert.equal(view.getUint32(offset + 12), image.height);
    }
    if (type === "IDAT") idat.push(bytes.subarray(offset + 8, offset + 8 + length));
    offset += 12 + length;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const rowBytes = image.width * 4 + 1;
  for (let y = 0; y < image.height; y++) {
    assert.equal(raw[y * rowBytes], 0);
    assert.deepEqual(raw.subarray(y * rowBytes + 1, (y + 1) * rowBytes), Buffer.from(image.pixels.subarray(y * (rowBytes - 1), (y + 1) * (rowBytes - 1))));
  }
});

test("GLB export embeds textures only when requested", () => {
  const plain = glb({ branches: 3 });
  assert.deepEqual(plain, glb({ branches: 3, textures: "none" }));
  const plainDoc = document(plain);
  assert.equal(plainDoc.images, undefined);
  assert.equal(plainDoc.materials[1].alphaMode, undefined);

  const textured = document(glb({ branches: 3, textures: "procedural" }));
  assert.equal(textured.images.length, 4);
  assert.deepEqual(textured.images.map(image => image.name), ["Bark", "Bark normal", "Leaf", "Leaf normal"]);
  assert.ok(textured.images.every(image => image.mimeType === "image/png" && Number.isInteger(image.bufferView)));
  assert.deepEqual(textured.textures, [{ sampler: 0, source: 0 }, { sampler: 0, source: 1 }, { sampler: 1, source: 2 },
    { sampler: 1, source: 3 }]);
  const image = (material, kind) => textured.images[textured.textures[kind === "normal"
    ? material.normalTexture.index : material.pbrMetallicRoughness.baseColorTexture.index].source].name;
  assert.deepEqual([image(textured.materials[0]), image(textured.materials[0], "normal")], ["Bark", "Bark normal"]);
  assert.deepEqual([image(textured.materials[1]), image(textured.materials[1], "normal")], ["Leaf", "Leaf normal"]);
  assert.equal(textured.materials.slice(2).filter(m => m.normalTexture).length, 0, "untextured surfaces get no normal map");
  assert.ok(textured.meshes[0].primitives.every(p => Number.isInteger(p.attributes.TANGENT)));
  assert.equal(plainDoc.meshes[0].primitives[0].attributes.TANGENT, undefined);
  assert.equal(textured.materials[1].alphaMode, "MASK");
  assert.equal(textured.materials[1].alphaCutoff, 0.5);
  assert.equal(textured.samplers[0].wrapT, 10497);
});

test("normal maps follow the glTF convention and tangents point the right way", async () => {
  const { materialTextures } = await import("../src/textures.js");
  const { tangents } = await import("../src/glb.js");
  const { barkNormal, leafNormal } = materialTextures();
  for (const map of [barkNormal, leafNormal]) {
    for (let i = 0; i < map.pixels.length; i += 4) {
      const n = [0, 1, 2].map(k => map.pixels[i + k] / 255 * 2 - 1);
      assert.ok(Math.abs(Math.hypot(...n) - 1) < 0.02 && n[2] > 0.3, "unit length, facing out");
    }
  }
  // Bark ridges run along v, so the relief tilts normals across u (red channel) much more than along v (green).
  let spreadX = 0, spreadY = 0;
  for (let i = 0; i < barkNormal.pixels.length; i += 4) {
    spreadX += Math.abs(barkNormal.pixels[i] - 128);
    spreadY += Math.abs(barkNormal.pixels[i + 1] - 128);
  }
  assert.ok(spreadX > 3 * spreadY, `${spreadX} vs ${spreadY}`);

  // A flat quad facing +Z with u along +X and v increasing towards -Y (image top at +Y, as glTF samples it).
  const quad = { vertices: [[0, 0, 0], [1, 0, 0], [1, -1, 0], [0, -1, 0]], normals: Array(4).fill([0, 0, 1]),
    uv: [[0, 0], [1, 0], [1, 1], [0, 1]], wood: [[1, 2, 3, 4]], foliage: [], petals: [], florets: [], fruit: [], parts: [] };
  const t = tangents(quad);
  for (let v = 0; v < 4; v++) {
    const [x, y, z, w] = t.slice(v * 4, v * 4 + 4);
    assert.deepEqual([x, y, z].map(c => Math.round(c * 1e9) / 1e9), [1, 0, 0], "tangent along +u");
    // bitangent = cross(N, T) * w = +Y: the normal map's "up" is the image's top.
    assert.equal(w, 1);
  }
});
