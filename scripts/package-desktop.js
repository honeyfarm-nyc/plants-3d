import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { packager } from "@electron/packager";

const root = fileURLToPath(new URL("../", import.meta.url));
const manifest = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
const electron = JSON.parse(await readFile(join(root, "node_modules/electron/package.json"), "utf8"));
const stage = await mkdtemp(join(tmpdir(), "plants-3d-package-"));
try {
  await cp(join(root, "dist"), join(stage, "dist"), { recursive: true });
  await cp(join(root, "apps/desktop"), join(stage, "apps/desktop"), { recursive: true });
  await cp(join(root, "src/python"), join(stage, "src/python"), { recursive: true,
    filter: source => !source.includes("__pycache__") });
  await writeFile(join(stage, "package.json"), JSON.stringify({
    name: manifest.name, productName: "Plants 3D Studio", version: manifest.version, main: manifest.main, type: manifest.type
  }));
  const paths = await packager({
    dir: stage, out: join(root, "release"), electronVersion: electron.version,
    ...(process.platform === "linux" ? { name: "plants-3d", executableName: "plants-3d" } : {}),
    appBundleId: "com.plants3d.studio", appCategoryType: "public.app-category.graphics-design",
    overwrite: true, prune: false
  });
  for (const directory of paths) console.log("Packaged " + directory);
} finally {
  await rm(stage, { recursive: true, force: true });
}
