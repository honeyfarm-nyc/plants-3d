import { test } from "node:test";
import assert from "node:assert/strict";
import { decodeMesh, packedMeshField, splitFrame } from "../src/mesh-frame.js";
import { obj } from "../src/tree.js";
import { glb } from "../src/glb.js";
import { project } from "../src/project.js";
import { usda } from "../src/usd.js";
import { renderPreview } from "../src/render.js";

// A frame by hand: header line, then 8-byte-aligned float64 and uint32 buffers.
function frame(mesh) {
  const parts = [];
  let size = 0;
  const put = (Type, values) => {
    size = Math.ceil(size / 8) * 8;
    const location = [size, values.length];
    parts.push([size, new Type(values)]);
    size += values.length * Type.BYTES_PER_ELEMENT;
    return location;
  };
  const buffers = { vertices: put(Float64Array, mesh.vertices.flat()), uv: put(Float64Array, mesh.uv.flat()),
    normals: put(Float64Array, mesh.normals.flat()), faces: {} };
  for (const group of ["wood", "foliage"]) {
    buffers.faces[group] = { sizes: put(Uint32Array, mesh[group].map(face => face.length)), indices: put(Uint32Array, mesh[group].flat()) };
  }
  const body = new Uint8Array(size);
  for (const [offset, array] of parts) body.set(new Uint8Array(array.buffer), offset);
  const head = new TextEncoder().encode(JSON.stringify({ id: 1, binary: size, result: { meshes: [{ parts: mesh.parts, buffers }] } }) + "\n");
  const bytes = new Uint8Array(head.length + size);
  bytes.set(head);
  bytes.set(body, head.length);
  return bytes;
}

test("binary frames decode to the same mesh objects as JSON, and old JSON-only replies still parse", () => {
  const mesh = { vertices: [[0, 1.5, -2], [0.1, 0.2, 0.3], [1e-9, -4, 7]], uv: [[0, 1], [0.25, 0.5], [1, 0]],
    normals: [[0, 1, 0], [1, 0, 0], [0, 0, 1]], wood: [[1, 2, 3]], foliage: [[3, 2, 1], [1, 2, 3]],
    parts: [{ id: "trunk", parent: null, first: 0, count: 3, pivot: [0, 0, 0] }] };
  const { header, binary } = splitFrame(frame(mesh));
  assert.equal(binary.byteLength, header.binary);
  const stored = decodeMesh(header.result.meshes[0], binary);
  const state = project({ textures: "procedural" });
  assert.deepEqual(glb(state, { meshAtAge: () => stored }), glb(state, { meshAtAge: () => mesh }));
  assert.equal(obj(state, stored), obj(state, mesh));
  assert.equal(usda(state, stored), usda(state, mesh));
  const options = { size: 64, views: ["front"] };
  assert.deepEqual(renderPreview(state, stored, options).png, renderPreview(state, mesh, options).png);
  assert.ok(packedMeshField(stored, "vertices") instanceof Float64Array);
  assert.ok(packedMeshField(stored, "wood").indices instanceof Uint32Array);
  stored.vertices[0][0] = 0.25;
  assert.equal(packedMeshField(stored, "vertices"), undefined);
  assert.match(obj(state, stored), /^v 0.25 1.5 -2$/m);
  assert.deepEqual(decodeMesh(header.result.meshes[0], binary), mesh);
  const legacy = splitFrame(new TextEncoder().encode(JSON.stringify({ id: 2, result: { trees: [] } })));
  assert.deepEqual(legacy, { header: { id: 2, result: { trees: [] } }, binary: null });
});

test("OBJ and GLB export meshes with hundreds of thousands of faces", () => {
  const count = 300000;
  const vertices = [], uv = [], normals = [], foliage = [];
  for (let i = 0; i < count; i++) {
    vertices.push([i % 100, Math.floor(i / 100) % 100, Math.floor(i / 10000)]);
    uv.push([0.5, 0.5]);
    normals.push([0, 1, 0]);
    if (i % 3 === 2) foliage.push([i - 1, i, i + 1]);
  }
  const parts = Array.from({ length: 150000 }, (_, i) => ({ id: "p" + i, parent: null, first: i * 2, count: 2, pivot: [0, 0, 0] }));
  const geometry = { vertices, uv, normals, wood: [], foliage, petals: [], florets: [], fruit: [], corolla: [], spines: [], parts };
  assert.ok(obj(project({}), geometry).length > 0);
  assert.ok(glb(project({}), { meshAtAge: () => geometry }).length > 0);
});
