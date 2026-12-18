// Binary mesh frames from the engine (engine/src/worker.rs respond_frame): a JSON line, then raw little-endian buffers
// that its meshes point into. Decoding rebuilds the same mesh objects as the JSON protocol, without a JSON round trip.

const newline = 10;
const views = new WeakMap();

// Internal consumers can read packed data while the legacy property is untouched.
// Once exposed as mutable nested arrays, those arrays become authoritative.
export function packedMeshField(mesh, key) {
  const entry = views.get(mesh)?.[key];
  return entry && Object.getOwnPropertyDescriptor(mesh, key)?.get === entry.read ? entry.data : undefined;
}

export function meshVertexCount(mesh) {
  const packed = packedMeshField(mesh, "vertices");
  return packed ? packed.length / 3 : mesh.vertices.length;
}

export function meshTriangleCount(mesh, key) {
  const packed = packedMeshField(mesh, key);
  return packed ? packed.indices.length - 2 * packed.sizes.length
    : (mesh[key] ?? []).reduce((count, face) => count + Math.max(0, face.length - 2), 0);
}

export function meshVectorReader(mesh, key, width) {
  const packed = packedMeshField(mesh, key);
  if (packed) return i => packed.subarray(i * width, (i + 1) * width);
  const vectors = mesh[key];
  return i => vectors[i];
}

export function* meshFaces(mesh, key) {
  const packed = packedMeshField(mesh, key);
  if (!packed) {
    yield* mesh[key] ?? [];
    return;
  }
  let start = 0;
  for (const size of packed.sizes) {
    yield packed.indices.subarray(start, start + size);
    start += size;
  }
}

export function triangulatedIndices(mesh, key) {
  const packed = packedMeshField(mesh, key);
  const triangles = new Uint32Array(meshTriangleCount(mesh, key) * 3);
  let out = 0;
  if (packed) {
    let first = 0;
    for (const size of packed.sizes) {
      for (let i = 1; i + 1 < size; i++) {
        triangles[out++] = packed.indices[first] - 1;
        triangles[out++] = packed.indices[first + i] - 1;
        triangles[out++] = packed.indices[first + i + 1] - 1;
      }
      first += size;
    }
  } else {
    for (const face of mesh[key] ?? []) {
      for (let i = 1; i + 1 < face.length; i++) {
        triangles[out++] = face[0] - 1;
        triangles[out++] = face[i] - 1;
        triangles[out++] = face[i + 1] - 1;
      }
    }
  }
  return triangles;
}

function lazyField(mesh, fields, key, data, decode) {
  const read = () => {
    const value = decode(data);
    write(value);
    return value;
  };
  const write = value => {
    delete fields[key];
    Object.defineProperty(mesh, key, { value, enumerable: true, writable: true, configurable: true });
  };
  fields[key] = { data, read };
  Object.defineProperty(mesh, key, { get: read, set: write, enumerable: true, configurable: true });
}

// Splits a frame into its parsed header and its buffer bytes (an ArrayBuffer starting at offset 0, so aligned views work).
export function splitFrame(bytes) {
  // Engines from before binary frames return the JSON alone, without a newline.
  let end = bytes.indexOf(newline);
  if (end < 0) end = bytes.length;
  const header = JSON.parse(new TextDecoder().decode(bytes.subarray(0, end)));
  // A copy (Uint8Array slice, not Buffer's view-returning slice) so the buffer is exactly the mesh data.
  const binary = header.binary ? Uint8Array.prototype.slice.call(bytes, end + 1, end + 1 + header.binary).buffer : null;
  return { header, binary };
}

function triples(view, width) {
  const out = new Array(view.length / width);
  for (let i = 0, k = 0; k < out.length; k++, i += width) {
    out[k] = width === 3 ? [view[i], view[i + 1], view[i + 2]] : [view[i], view[i + 1]];
  }
  return out;
}

function faces({ sizes, indices }) {
  const out = new Array(sizes.length);
  for (let f = 0, at = 0; f < sizes.length; f++) {
    const n = sizes[f];
    const face = new Array(n);
    for (let j = 0; j < n; j++) face[j] = indices[at + j];
    out[f] = face;
    at += n;
  }
  return out;
}

// A mesh header ({ parts, colliders?, buffers }) and its frame's buffer → the JSON-protocol mesh object.
export function decodeMesh(header, buffer) {
  if (!header.buffers) return header;
  const { buffers, ...rest } = header;
  const f64 = ([offset, count]) => new Float64Array(buffer, offset, count);
  const u32 = ([offset, count]) => new Uint32Array(buffer, offset, count);
  const mesh = {};
  const fields = Object.create(null);
  views.set(mesh, fields);
  for (const [key, width] of [["vertices", 3], ["uv", 2], ["normals", 3]]) {
    lazyField(mesh, fields, key, f64(buffers[key]), raw => triples(raw, width));
  }
  for (const [group, { sizes, indices }] of Object.entries(buffers.faces)) {
    lazyField(mesh, fields, group, { sizes: u32(sizes), indices: u32(indices) }, faces);
  }
  return Object.assign(mesh, rest);
}

// The result of a binary-frame response, with its meshes decoded.
export function decodeResult(result, buffer) {
  return result?.meshes && buffer ? { ...result, meshes: result.meshes.map(mesh => decodeMesh(mesh, buffer)) } : result;
}
