import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const cli = fileURLToPath(new URL("../apps/cli/main.js", import.meta.url));

function client(cwd, backend = "js") {
  const child = spawn(process.execPath, [cli, "mcp", "--backend", backend], {
    cwd, env: { ...process.env, PLANTS3D_ENGINE: "none" }, stdio: ["pipe", "pipe", "inherit"]
  });
  const waiting = new Map();
  createInterface({ input: child.stdout }).on("line", line => {
    const message = JSON.parse(line);
    waiting.get(message.id)?.(message);
    waiting.delete(message.id);
  });
  let id = 0;
  return {
    request(method, params) {
      const current = ++id;
      child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: current, method, params }) + "\n");
      return new Promise(resolve => waiting.set(current, resolve));
    },
    notify(method) {
      child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method }) + "\n");
    },
    close() {
      child.stdin.end();
      return new Promise(resolve => child.on("close", resolve));
    }
  };
}

const json = result => JSON.parse(result.content.find(item => item.type === "text").text);

test("MCP server initialises, lists tools, and runs each tool", async () => {
  const folder = realpathSync(mkdtempSync(join(tmpdir(), "plants-mcp-")));
  const mcp = client(folder);
  try {
    const init = await mcp.request("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } });
    assert.equal(init.result.protocolVersion, "2025-06-18");
    assert.equal(init.result.serverInfo.name, "plants-3d");
    assert.ok(init.result.capabilities.tools);
    mcp.notify("notifications/initialized");
    assert.deepEqual((await mcp.request("ping")).result, {});

    const { result: { tools } } = await mcp.request("tools/list");
    assert.deepEqual(tools.map(tool => tool.name), ["describe_parameters", "generate_plant", "render_preview", "inspect_plant"]);
    assert.ok(tools.every(tool => tool.inputSchema.type === "object" && tool.description));

    const describe = json((await mcp.request("tools/call", { name: "describe_parameters", arguments: {} })).result);
    assert.equal(describe.parameters.height.units, "m");

    const generated = (await mcp.request("tools/call", { name: "generate_plant", arguments: {
      spec: { preset: "silver-birch", outputs: [{ path: "assets/birch.glb" }], budget: { maxTriangles: 8000 } } } })).result;
    assert.equal(generated.isError, false);
    const body = json(generated);
    assert.equal(body.jobs[0].outputs[0].path, join(folder, "assets/birch.glb"));
    assert.ok(existsSync(join(folder, "assets/birch.glb")));
    assert.ok(body.jobs[0].stats.triangles <= 8000);

    const preview = (await mcp.request("tools/call", { name: "render_preview", arguments: {
      project: { branches: 5 }, views: ["front"], size: 96, path: "preview.png" } })).result;
    const image = preview.content.find(item => item.type === "image");
    assert.equal(image.mimeType, "image/png");
    assert.deepEqual([...Buffer.from(image.data, "base64").subarray(1, 4)].map(c => String.fromCharCode(c)).join(""), "PNG");
    assert.equal(json(preview).width, 96);
    assert.ok(existsSync(join(folder, "preview.png")));

    const inspect = json((await mcp.request("tools/call", { name: "inspect_plant", arguments: { project: { branches: 4, twigs: 0 } } })).result);
    assert.equal(inspect.stats.segments, 5);
    assert.equal(inspect.segments[1].parent, "trunk");
  } finally {
    await mcp.close();
    rmSync(folder, { recursive: true });
  }
});

test("MCP previews report both warnings when CUDA falls back to JavaScript", async () => {
  const mcp = client(tmpdir(), "cuda");
  try {
    await mcp.request("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } });
    const { result } = await mcp.request("tools/call", { name: "render_preview", arguments: {
      project: { branches: 5, gravity: 0.5 }, views: ["front"], size: 96 } });
    const preview = json(result);
    assert.equal(preview.backend, "js");
    assert.ok(preview.warnings.some(warning => /CUDA.*gravity/.test(warning)));
    assert.ok(preview.warnings.some(warning => /Rust engine not built/.test(warning)));
  } finally {
    await mcp.close();
  }
});

test("MCP tool errors use the CLI error envelope; protocol errors use JSON-RPC codes", async () => {
  const mcp = client(tmpdir());
  try {
    await mcp.request("initialize", { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "test", version: "1" } });
    const bad = (await mcp.request("tools/call", { name: "inspect_plant", arguments: { project: { height: 999 } } })).result;
    assert.equal(bad.isError, true);
    assert.equal(json(bad).error.code, "INVALID_PARAMETER");
    assert.equal(json(bad).error.field, "height");
    const preset = json((await mcp.request("tools/call", { name: "render_preview", arguments: { preset: "baobab" } })).result);
    assert.equal(preset.error.code, "UNKNOWN_PRESET");
    assert.equal((await mcp.request("tools/call", { name: "grow_forest", arguments: {} })).error.code, -32602);
    assert.equal((await mcp.request("resources/list")).error.code, -32601);
  } finally {
    await mcp.close();
  }
});
