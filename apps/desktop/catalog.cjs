// Main-process only. Never accept filesystem paths from the renderer.
const fs = require("node:fs/promises");
const path = require("node:path");
const { createHash } = require("node:crypto");

function roots(env = process.env) {
  const base = path.join(env.ProgramData || "C:/ProgramData", "e-onsoftware");
  return [env.PLANTS_3D_CATALOG || path.join(base, "PlantCatalog"),
    env.PLANTS_3D_SPECIES || path.join(base, "PlantFactory", "Species")];
}

async function discover(env) {
  const rows = [];
  const seen = new Set();
  for (const [index, root] of roots(env).entries()) {
    const library = index ? "PlantFactory" : "PlantCatalog";
    async function visit(folder) {
      let files;
      try {
        files = await fs.readdir(folder, { withFileTypes: true });
      } catch (e) {
        if (e.code === "ENOENT") return;
        throw e;
      }
      for (const item of files) {
        if (item.isSymbolicLink()) continue;
        const file = path.resolve(folder, item.name);
        if (item.isDirectory()) { await visit(file); continue; }
        if (!item.isFile() || !/\.tpf$/i.test(item.name) || /_~~\.tpf$/i.test(item.name) || seen.has(file)) continue;
        seen.add(file);
        const relative = path.relative(root, file).split(path.sep).join("/");
        const id = createHash("sha256").update(library + "/" + relative).digest("hex");
        const stem = item.name.slice(0, -4).replace(/_tpf_\d+$/i, "").replace(/_+/g, " ").trim();
        const detail = stem.match(/ (HD|LD|RT)$/i)?.[1].toUpperCase() || "";
        const name = detail ? stem.slice(0, -3).trim() : stem;
        const category = relative.includes("/") ? path.basename(folder) : library;
        rows.push({ id, library, category, name, detail, file });
      }
    }
    await visit(root);
  }
  return rows.sort((a,b) => a.name.localeCompare(b.name, "en") || a.id.localeCompare(b.id));
}

async function resolve(id, env) {
  const row = (await discover(env)).find(r => r.id === id);
  if (!row) throw new Error("Plant no longer installed. Refresh the catalog.");
  return row;
}
module.exports = { discover, resolve };
