import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { packager } from "@electron/packager";

const root = fileURLToPath(new URL("../", import.meta.url));
const manifest = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
const electron = JSON.parse(await readFile(join(root, "node_modules/electron/package.json"), "utf8"));
const stage = await mkdtemp(join(tmpdir(), "plants-3d-package-"));
try {
  await cp(join(root, "dist"), join(stage, "dist"), { recursive: true });
  await cp(join(root, "apps/desktop"), join(stage, "apps/desktop"), { recursive: true });
  const engine = join(root, "engine/target/release", process.platform === "win32" ? "plants-engine.exe" : "plants-engine");
  if (existsSync(engine)) await cp(engine, join(stage, "engine/bin", basename(engine)));
  else console.warn("Native Rust engine not built; the package will use the WebAssembly engine. Run npm run build:engine first.");
  await writeFile(join(stage, "package.json"), JSON.stringify({
    name: manifest.name, productName: "Plants 3D Studio", version: manifest.version, main: manifest.main, type: manifest.type
  }));
  const paths = await packager({
    dir: stage, out: join(root, "release"), electronVersion: electron.version,
    ...(process.platform === "linux" ? { name: "plants-3d", executableName: "plants-3d" } : {}),
    appBundleId: "com.plants3d.studio", appCategoryType: "public.app-category.graphics-design",
    overwrite: true, prune: false,
    // The native engine is spawned as a process, which cannot run from inside app.asar; keep it beside the archive.
    asar: { unpack: "**/engine/bin/*" }
  });
  for (const directory of paths) console.log("Packaged " + directory);
} finally {
  await rm(stage, { recursive: true, force: true });
}
