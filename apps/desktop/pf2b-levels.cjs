// Read PF2B binary FBX polygon indices without loading Blender or a viewer.
const { inflateSync } = require("node:zlib");
const { createHash } = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");

function triangles(buffer) {
  if (!buffer.subarray(0, 18).equals(Buffer.from("Kaydara FBX Binary"))) throw new Error("Expected binary FBX");
  const wide = buffer.readUInt32LE(23) >= 7500;
  const width = wide ? 8 : 4;
  const integer = at => wide ? Number(buffer.readBigUInt64LE(at)) : buffer.readUInt32LE(at);
  let total = 0;
  function nodes(start, end, depth) {
    if (depth > 64) throw new Error("Too many nested FBX nodes");
    for (let i = start; i + 3 * width < end;) {
      const next = integer(i);
      if (!next) break;
      const name = i + 3 * width + 1;
      const props = name + buffer[name - 1];
      const children = props + integer(i + 2 * width);
      if (next > end || next < children) throw new Error("Invalid FBX node bounds");
      if (buffer.toString("ascii", name, props) === "PolygonVertexIndex") {
        const count = buffer.readUInt32LE(props + 1);
        const encoding = buffer.readUInt32LE(props + 5);
        const size = buffer.readUInt32LE(props + 9);
        if (buffer[props] !== 105 || encoding > 1 || count > 64000000 || props + 13 + size > children)
          throw new Error("Invalid FBX polygon array");
        const bytes = buffer.subarray(props + 13, props + 13 + size);
        const indices = encoding ? inflateSync(bytes, { maxOutputLength: count * 4 }) : bytes;
        if (indices.length !== count * 4) throw new Error("Incomplete FBX polygon array");
        let sides = 0;
        for (let k = 0; k < count; k++) {
          sides++;
          if (indices.readInt32LE(k * 4) < 0) {
            if (sides < 3) throw new Error("Invalid FBX face");
            total += sides - 2;
            sides = 0;
          }
        }
        if (sides) throw new Error("Unclosed FBX polygon");
      }
      if (children < next) nodes(children, next, depth + 1);
      i = next;
    }
  }
  nodes(27, buffer.length, 0);
  if (!total) throw new Error("No polygons in FBX");
  return total;
}

async function detailLevels(folder, files) {
  const levels = [];
  for (const file of files.filter(f => /\.fbx$/i.test(f)).sort((a,b) => a.localeCompare(b, "en", { numeric: true }))) {
    const suffix = /_LOD(\d+)\.fbx$/i.exec(file);
    if (!suffix || Number(suffix[1]) !== levels.length) throw new Error("Expected consecutive PF2B levels from LOD0");
    const buffer = await fs.readFile(path.join(folder, file));
    levels.push({ file, lod: levels.length, triangles: triangles(buffer), bytes: buffer.length,
      sha256: createHash("sha256").update(buffer).digest("hex") });
  }
  if (levels.length < 2 || levels.at(-1).triangles >= levels[0].triangles)
    throw new Error("No reduced PF2B detail level for this plant");
  return levels;
}
module.exports = { detailLevels, triangles };
