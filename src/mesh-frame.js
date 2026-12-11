// Binary mesh frames from the engine (engine/src/worker.rs respond_frame): a JSON line, then raw little-endian buffers
// that its meshes point into. Decoding rebuilds the same mesh objects as the JSON protocol, without a JSON round trip.

const newline = 10;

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

function faces(buffer, { sizes, indices }) {
  const size = new Uint32Array(buffer, sizes[0], sizes[1]);
  const index = new Uint32Array(buffer, indices[0], indices[1]);
  const out = new Array(size.length);
  for (let f = 0, at = 0; f < size.length; f++) {
    const n = size[f];
    const face = new Array(n);
    for (let j = 0; j < n; j++) face[j] = index[at + j];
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
  const mesh = { vertices: triples(f64(buffers.vertices), 3), uv: triples(f64(buffers.uv), 2), normals: triples(f64(buffers.normals), 3) };
  for (const [group, location] of Object.entries(buffers.faces)) mesh[group] = faces(buffer, location);
  return Object.assign(mesh, rest);
}

// The result of a binary-frame response, with its meshes decoded.
export function decodeResult(result, buffer) {
  return result?.meshes && buffer ? { ...result, meshes: result.meshes.map(mesh => decodeMesh(mesh, buffer)) } : result;
}
