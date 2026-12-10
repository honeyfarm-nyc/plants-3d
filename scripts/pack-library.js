// Assembles the publishable @honeyfarm-nyc/plants-3d package in dist/library: the manifest from packages/plants-3d,
// docs/library.md as its README, every module reachable from src/index.js, and the committed WebAssembly engine.
// `npm pack dist/library` (or `npm publish dist/library`) then works on that folder alone.
import { copyFile, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const libraryDir = join(root, "dist", "library");

async function reachable(entry) {
  const seen = new Set(), queue = [entry];
  while (queue.length) {
    const file = queue.pop();
    if (seen.has(file)) continue;
    seen.add(file);
    const code = await readFile(join(root, "src", file), "utf8");
    for (const [, path] of code.matchAll(/(?:from|import)\s*\(?\s*"(\.[^"]+)"/g)) {
      if (!path.startsWith("./")) throw new Error(`src/${file} imports ${path}, outside the package`);
      queue.push(path.slice(2));
    }
  }
  return [...seen].sort();
}

export async function packLibrary(out = libraryDir) {
  await rm(out, { recursive: true, force: true });
  await mkdir(join(out, "src"), { recursive: true });
  const modules = await reachable("index.js");
  for (const file of [...modules, "plants-engine.wasm"]) await copyFile(join(root, "src", file), join(out, "src", file));
  await copyFile(join(root, "packages", "plants-3d", "package.json"), join(out, "package.json"));
  await writeFile(join(out, "README.md"), await readFile(join(root, "docs", "library.md"), "utf8"));
  return { out, modules };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { out, modules } = await packLibrary(process.argv[2] ? resolve(process.argv[2]) : undefined);
  console.log(`${out}: ${modules.length} modules + plants-engine.wasm`);
}
