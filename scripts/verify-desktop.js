import { spawn } from "node:child_process";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const name = process.platform === "linux" ? "plants-3d" : "Plants 3D Studio";
const release = fileURLToPath(new URL("../release/", import.meta.url));
const directory = join(release, [name, process.platform, process.arch].join("-"));
const executable = process.platform === "darwin"
  ? join(directory, name + ".app", "Contents", "MacOS", name)
  : join(directory, process.platform === "win32" ? name + ".exe" : name);

await new Promise((resolve, reject) => {
  const child = spawn(executable, ["--verify-startup"], { stdio: "inherit", windowsHide: true });
  child.once("error", reject);
  child.once("exit", code => code === 0 ? resolve() : reject(new Error("Packaged app failed its startup check")));
});
console.log("Verified packaged app startup");
