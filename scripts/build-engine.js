// Builds the Rust engine: `node scripts/build-engine.js` (native worker) or `--wasm` (WebAssembly module).
import { spawnSync } from "node:child_process";
import { copyFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const wasm = process.argv.includes("--wasm");
const args = ["build", "--release", "--manifest-path", "engine/Cargo.toml",
  ...(wasm ? ["--lib", "--target", "wasm32-unknown-unknown"] : ["--bin", "plants-engine"])];
// Strip machine-specific paths from the WebAssembly build so it is reproducible (it is committed to Git).
const env = { ...process.env };
if (wasm) {
  const home = process.env.CARGO_HOME ?? join(homedir(), ".cargo");
  env.RUSTFLAGS = [process.env.RUSTFLAGS, "--remap-path-prefix=" + home + "=cargo",
    "--remap-path-prefix=" + root.replace(/[\\/]$/, "") + "=plants-3d", "-C", "panic=abort"].filter(Boolean).join(" ");
}
const result = spawnSync("cargo", args, { cwd: root, env, stdio: "inherit", shell: process.platform === "win32" });
if (result.error || result.status !== 0) {
  console.error(result.error ? "cargo not found: install Rust from https://rustup.rs" : "cargo build failed");
  process.exit(1);
}
if (wasm) {
  copyFileSync(new URL("../engine/target/wasm32-unknown-unknown/release/plants_engine.wasm", import.meta.url),
    new URL("../src/plants-engine.wasm", import.meta.url));
  console.log("Wrote src/plants-engine.wasm");
}
