// Model Context Protocol server (stdio, newline-delimited JSON-RPC 2.0) exposing Plants 3D to AI agents.
// stdout carries protocol messages only; diagnostics go to stderr.
import { createInterface } from "node:readline";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, resolve } from "node:path";
import { deflateSync, inflateSync } from "node:zlib";
import { embedImages, resolveImages } from "./images.js";
import { catalogue, cliVersion, schema } from "../../src/describe.js";
import { errorEnvelope, PlantsError } from "../../src/errors.js";
import { applyPreset, presets, project } from "../../src/project.js";
import { renderPreview, views } from "../../src/render.js";
import { plantStats } from "../../src/stats.js";
import { createEngine } from "./engine.js";
import { expandSpec, runJob } from "./spec.js";

const supportedVersions = ["2025-06-18", "2025-03-26", "2024-11-05"];

const projectInput = {
  preset: { type: "string", enum: Object.keys(presets), description: "Optional species preset applied before project." },
  project: { ...schema(), $schema: undefined, $id: undefined, description: "Partial or full project; omitted values use defaults." }
};

const tools = [
  {
    name: "describe_parameters",
    description: "List every Plants 3D parameter (range, default, units), presets, the spec format, render options, and error codes. Call this first.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false }
  },
  {
    name: "generate_plant",
    description: "Generate plant assets (GLB/OBJ, optional PNG preview) from a spec. Returns output paths, triangle counts, and the resolved project. Use budget.maxTriangles for game assets and variants for several seeds.",
    inputSchema: {
      type: "object",
      properties: {
        spec: { type: "object", description: "Spec: { name?, preset?, project?, outputs: [{ path, format?, animation?, lod? }], budget?: { maxTriangles }, preview?: { path, views?, size?, background? }, variants?: { count, seed? } } or { jobs: [spec, ...] }." },
        baseDir: { type: "string", description: "Folder for relative output paths. Defaults to the server's working directory." }
      },
      required: ["spec"],
      additionalProperties: false
    }
  },
  {
    name: "render_preview",
    description: "Render PNG preview images of a plant without exporting it, so you can check its shape. Returns the image.",
    inputSchema: {
      type: "object",
      properties: {
        ...projectInput,
        views: { type: "array", items: { enum: Object.keys(views) }, minItems: 1, maxItems: 5, default: ["front", "side", "top"] },
        size: { type: "integer", minimum: 64, maximum: 2048, default: 384, description: "Pixels per view." },
        background: { type: "string", description: "#RRGGBB or transparent." },
        path: { type: "string", description: "Optional file path to also save the PNG." }
      },
      additionalProperties: false
    }
  },
  {
    name: "inspect_plant",
    description: "Report segment and leaf counts, triangle count, and bounds in metres for a plant without writing files.",
    inputSchema: { type: "object", properties: projectInput, additionalProperties: false }
  }
];

function buildState({ preset, project: settings } = {}) {
  if (preset !== undefined && !Object.hasOwn(presets, preset)) {
    throw new PlantsError("UNKNOWN_PRESET", "Unknown preset " + preset, { field: "preset", allowed: Object.keys(presets) });
  }
  return project({ ...(preset ? applyPreset({}, preset) : {}), ...(settings ?? {}) });
}

const text = value => ({ type: "text", text: JSON.stringify(value, null, 2) });

export function createHandlers(engine, cwd = process.cwd()) {
  return {
    async describe_parameters() {
      return { content: [text(catalogue())] };
    },
    async generate_plant({ spec, baseDir }) {
      const base = baseDir ? resolve(cwd, baseDir) : cwd;
      const jobs = expandSpec(spec, base);
      const results = [];
      for (const job of jobs) {
        try {
          results.push(await runJob(job, engine));
        } catch (error) {
          if (!(error instanceof PlantsError)) throw error;
          results.push({ name: job.name, ok: false, error: errorEnvelope(error).error });
        }
      }
      const ok = results.every(result => result.ok);
      return { content: [text({ ok, jobs: results, warnings: engine.warnings })], isError: !ok };
    },
    async render_preview(args) {
      const built = buildState(args);
      const state = await embedImages({ ...built, images: resolveImages(built.images, cwd) });
      const { trees: [tree], meshes: [geometry], backend } = await engine.generate(state, [state.age], true);
      const image = renderPreview(state, geometry, { views: args.views, size: args.size ?? 384,
        background: args.background, deflate: deflateSync, inflate: inflateSync });
      const result = { ok: true, backend, warnings: [...engine.warnings, ...image.warnings], views: image.views,
        width: image.width, height: image.height, stats: plantStats(tree, geometry) };
      if (args.path) {
        const path = isAbsolute(args.path) ? args.path : resolve(cwd, args.path);
        await mkdir(dirname(path), { recursive: true });
        await writeFile(path, image.png);
        result.path = path;
      }
      return { content: [{ type: "image", data: Buffer.from(image.png).toString("base64"), mimeType: "image/png" }, text(result)] };
    },
    async inspect_plant(args) {
      const state = buildState(args);
      const { trees: [tree], meshes: [geometry], backend } = await engine.generate(state, [state.age], true);
      return { content: [text({ ok: true, backend, project: state, stats: plantStats(tree, geometry),
        segments: tree.segments.map(segment => ({ id: segment.id, parent: segment.parent })),
        warnings: engine.warnings })] };
    }
  };
}

export async function serve({ backend, input = process.stdin, output = process.stdout } = {}) {
  const engine = createEngine(backend);
  const handlers = createHandlers(engine);
  const send = message => output.write(JSON.stringify({ jsonrpc: "2.0", ...message }) + "\n");
  const reader = createInterface({ input });
  const pending = [];
  reader.on("line", line => {
    if (!line.trim()) return;
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      send({ id: null, error: { code: -32700, message: "Parse error" } });
      return;
    }
    pending.push(handle(message).catch(error => console.error("plants-3d mcp:", error)));
  });

  async function handle({ id, method, params }) {
    const reply = result => id !== undefined && send({ id, result });
    const fail = (code, message) => id !== undefined && send({ id, error: { code, message } });
    if (method === "initialize") {
      const requested = params?.protocolVersion;
      return reply({
        protocolVersion: supportedVersions.includes(requested) ? requested : supportedVersions[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "plants-3d", version: cliVersion },
        instructions: "Plants 3D generates procedural trees and plants as GLB/OBJ in metres, Y-up. Call describe_parameters, then generate_plant with a spec; use render_preview to check shapes."
      });
    }
    if (method === "ping") return reply({});
    if (method?.startsWith("notifications/")) return;
    if (method === "tools/list") return reply({ tools });
    if (method === "tools/call") {
      const handler = handlers[params?.name];
      if (!handler) return fail(-32602, "Unknown tool " + params?.name);
      try {
        return reply(await handler(params.arguments ?? {}));
      } catch (error) {
        return reply({ content: [text(errorEnvelope(error))], isError: true });
      }
    }
    return fail(-32601, "Method not found: " + method);
  }

  await new Promise(done => reader.on("close", done));
  await Promise.all(pending);
  engine.close();
}
