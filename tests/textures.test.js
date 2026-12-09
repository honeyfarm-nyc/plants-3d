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
  assert.equal(textured.images.length, 2);
  assert.ok(textured.images.every(image => image.mimeType === "image/png" && Number.isInteger(image.bufferView)));
  assert.deepEqual(textured.textures, [{ sampler: 0, source: 0 }, { sampler: 1, source: 1 }]);
  assert.equal(textured.materials[0].pbrMetallicRoughness.baseColorTexture.index, 0);
  assert.equal(textured.materials[1].pbrMetallicRoughness.baseColorTexture.index, 1);
  assert.equal(textured.materials[1].alphaMode, "MASK");
  assert.equal(textured.materials[1].alphaCutoff, 0.5);
  assert.equal(textured.samplers[0].wrapT, 10497);
});
