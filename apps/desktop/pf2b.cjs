// Windows host only. Never accept executables or Python code from project files.
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const crypto = require("node:crypto");
const net = require("node:net");

async function installation(env = process.env) {
  const base = path.join(env.APPDATA || "", "Blender Foundation", "Blender");
  let roots = [env.PLANTS_3D_PF2B];
  if (!roots[0]) {
    const versions = await fs.readdir(base).catch(() => []);
    roots = versions.filter(v => /^\d+\.\d+$/.test(v)).sort((a,b) => b.localeCompare(a, "en", { numeric: true }))
      .map(v => path.join(base, v, "extensions", "user_default", "pf2b"));
  }
  for (const root of roots) {
    if (!path.isAbsolute(root)) continue;
    const manifest = await fs.readFile(path.join(root, "blender_manifest.toml"), "utf8").catch(() => "");
    const script = path.join(root, "pf2b_call_functions.py");
    if (/^id\s*=\s*"pf2b"/m.test(manifest) && /^version\s*=\s*"2\.0\.3"/m.test(manifest)
        && (await fs.stat(script).catch(() => null))?.isFile()) return script;
  }
  throw new Error("PF2B 2.0.3 required. Set PLANTS_3D_PF2B to the installed extension folder.");
}

function exchange(port, command) {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host: "127.0.0.1", port });
    let response = "";
    socket.setTimeout(command === "ping" ? 2500 : 300000);
    socket.on("connect", () => socket.write(command));
    socket.on("timeout", () => socket.destroy(new Error("PF2B timed out")));
    socket.on("error", reject);
    socket.on("data", chunk => {
      response += chunk.toString();
      if (response.length > 4096) socket.destroy(new Error("Unexpected PF2B response"));
    });
    socket.on("end", () => resolve(response.trim()));
  });
}

function ascii(value) {
  return JSON.stringify(value).replace(/[^\x00-\x7f]/g, c => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));
}

// PF2B's listener executes a script in its own module globals. The default
// __file__ points to the listener, not the job. Supply explicit trusted paths.
function bridgeJob(script, job) {
  return `from pathlib import Path
import json
arg_file_path = ${ascii(job)}
__file__ = ${ascii(script)}
__name__ = "__main__"
PLANT_DATABASE = {}
with open(arg_file_path, encoding="ascii") as stream:
    request = json.load(stream)
if "plant_path" in request:
    if LoadPlant(request["plant_path"]) is False:
        raise RuntimeError("PlantFactory could not open the selected plant")
    WaitForGeometry()
exec(compile(Path(__file__).read_bytes(), __file__, "exec"), globals())
`;
}

let busy = false;
async function generate(parent, options = {}, env = process.env, transport = exchange) {
  if (busy) throw new Error("A PF2B job is already running");
  busy = true;
  try {
    return await exportPlant(parent, options, env, transport);
  } finally {
    busy = false;
  }
}

async function exportPlant(parent, { input, seed }, env, transport) {
  const port = Number(env.PLANTS_3D_PF2B_PORT || 9001);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid PF2B bridge port");
  const script = await installation(env);
  if (input) {
    if (env.PLANTS_3D_PF2B_DEDICATED !== "1")
      throw new Error("Loading a TPF replaces the active plant. Use a dedicated PF2B session.");
    if (!Number.isInteger(seed) || seed < 1 || seed > 999999999)
      throw new Error("PF2B requires a seed from 1 to 999999999.");
    if (!/\.tpf$/i.test(input) || !(await fs.stat(input)).isFile()) throw new Error("Choose a .tpf plant.");
  } else if (seed !== undefined) throw new Error("A new seed requires a dedicated TPF job");
  if (await transport(port, "ping").catch(() => "") !== "pong")
    throw new Error("No active PF2B bridge on localhost:" + port + ". No applications were started.");
  const output = await fs.mkdtemp(path.join(path.resolve(parent), "PF2B-"));
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), "plants-pf2b-"));
  try {
    const args = {
      action: "import_plant_via_bridge", export_path: output, export_name: "Plant", file_type: ".fbx",
      preset_selection: "CURRENT", quantity: 1, seed_mode: input ? "CUSTOM" : "CURRENT",
      ...(input ? { plant_path: path.resolve(input), seed_custom: seed, library_path: path.basename(input) } : {})
    };
    const entry = path.join(temp, "generate.py");
    if (Buffer.byteLength(entry) > 980) throw new Error("PF2B job path too long");
    await fs.writeFile(entry, bridgeJob(script, path.join(temp, "job.json")));
    await fs.writeFile(path.join(temp, "job.json"), ascii(args));
    const result = await transport(port, "run_script " + entry);
    if (result !== "Script executed successfully.") throw new Error("PF2B export failed: " + result.slice(0, 240));
    const files = await fs.readdir(output);
    const mesh = files.find(f => /\.fbx$/i.test(f));
    if (!mesh) throw new Error("PF2B produced no FBX. Check PlantFactory setup and the source plant.");
    const model = path.join(output, mesh);
    const handle = await fs.open(model);
    try {
      const header = Buffer.alloc(32);
      await handle.read(header);
      if (!/^(Kaydara FBX Binary|; FBX)/.test(header.toString()) || (await handle.stat()).size < 1024)
        throw new Error("PF2B returned an invalid FBX.");
    } finally { await handle.close(); }
    const metadata = mesh.slice(0, -4) + ".json";
    const details = JSON.parse(await fs.readFile(path.join(output, metadata), "utf8"));
    if (details?.plant_details?.imported !== "Via Bridge" || (input && details.plant_details.seed !== seed))
      throw new Error("PF2B metadata does not match the job");
    const receipt = { provider: "PF2B", version: "2.0.3", mesh, metadata,
      source: input ? path.basename(input) : "active plant", seed,
      sourceHash: input ? crypto.createHash("sha256").update(await fs.readFile(input)).digest("hex") : undefined };
    await fs.writeFile(path.join(output, "plants-3d.json"), JSON.stringify(receipt, null, 2));
    return { ...receipt, output };
  } finally {
    await fs.rm(temp, { recursive: true, force: true });
  }
}
module.exports = { generate, installation };
