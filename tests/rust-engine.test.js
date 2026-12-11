import assert from "node:assert/strict";
import { test } from "node:test";
import { presets, project } from "../src/project.js";
import { grow, mesh } from "../src/tree.js";
import { rustEnginePath, rustWorker } from "../apps/desktop/engine-worker.cjs";
import { execFileSync } from "node:child_process";
import { decodeMesh, decodeResult, splitFrame } from "../src/mesh-frame.js";

// Projects that exercise every engine feature; shared with tests/python-worker.test.js in spirit.
export const parityInputs = [
  {},
  { drawnBranches: [{ id: "drawn-1", parent: "trunk", attachment: 0.55, radius: 0.04,
    points: [[0.3, 0.25, 0], [0.8, 0.35, -0.1], [1.4, 0.8, -0.1]] }], leaves: 3 },
  { form: "stem", height: 0.3, undergroundRoots: 18, rootDepth: 0.2, pruned: ["root-18"] },
  { branchLevels: [
    { count: 5, length: 0.42, angle: 85, rotation: 137.5, curvature: 42, taper: 0.92 },
    { count: 3, length: 0.55, angle: 55, rotation: 155, curvature: -15, taper: 0.95 }
  ], branchProfile: "ellipsoid", trunkFork: { height: 0.3, angle: 46 }, leaves: 3, pruned: ["branch-2/twig-1"] },
  { branches: 5, twigs: 2, leaves: 7, leafFacing: 0.7, leafShape: "ovate" },
  { branches: 5, leaves: 4, seed: -2147483648, bends: { trunk: [0, 0, 0] } },
  { ...presets["silver-birch"].settings, branches: 6, lod: 1, wall: 1.4, shade: 0.35,
    volumes: [
      { kind: "obstacle", min: [0.8, 0, -1], max: [2, 9, 1] },
      { kind: "shade", min: [-3, 0, -3], max: [-0.5, 8, 3], strength: 0.7 }
    ], pruned: ["branch-2"], pinned: { "branch-1": [1, 0.5, -0.3] } },
  { lod: 2, graph: { branches: "none", twigs: "trunk", leaves: "twigs" } },
  { branches: 4, twigs: 2, twigDepth: 3, spineNodes: 4, gnarl: 0.3, leaves: 3, curvature: 0.3,
    spines: { "branch-1": [[0.2, 0.1, 0], [0, -0.2, 0.1]], trunk: [[0.3, 0, 0]] },
    pruned: ["branch-2/twig-1/twig-2"], pinned: { "branch-3/twig-1/twig-1": [0.2, 0.3, 0.1] },
    volumes: [{ kind: "obstacle", min: [0.5, 0, -1], max: [2, 9, 1] }] },
  { lod: 1, twigs: 3, twigDepth: 2, spineNodes: 3, graph: { branches: "none", twigs: "trunk", leaves: "twigs" } },
  { seed: 2147483647, branches: 40, wall: 0.8, leaves: 16, leafSize: 0.5 },
  { branches: 8, twigDepth: 2, gravity: 0.7, spineNodes: 3, gnarl: 0.1, bends: { "branch-2": [0.1, 0, 0] } },
  { branches: 8, gravity: -0.5, phototropism: 0.8, lightAzimuth: 135, lightElevation: 30, wall: 2,
    pinned: { "branch-1": [1, 0, 0] } },
  { branches: 1, twigs: 1, twigDepth: 2, curvature: 0, gravity: 5 / 6,
    pinned: { "branch-1/twig-1/twig-1": [0, -1, 0] } },
  { branches: 6, twigs: 2, leaves: 8, season: "autumn" },
  { branches: 6, twigs: 2, leaves: 8, season: "spring", lod: 1 },
  { branches: 6, leaves: 8, season: "winter" },
  { ...presets["common-foxglove"].settings, lod: 1 },
  { ...presets["wild-daffodil"].settings },
  { ...presets["moreton-bay-fig"].settings, attractors: 600, lod: 1 },
  { ...presets["coconut-palm"].settings, leaves: 12, lod: 1 },
  { ...presets["saguaro"].settings, lod: 2 },
  { ...presets["english-oak"].settings, branches: 10, colliders: 20, colliderMin: 0.1, lod: 1 },
  { form: "climber", height: 3, branches: 4, wall: null, leaves: 40, volumes: [{ kind: "obstacle", min: [0.2, 0, -0.06], max: [0.32, 2.4, 0.06] }, { kind: "obstacle", min: [0, 2.4, -0.1], max: [3, 2.6, 0.1] }] },
  { branches: 6, lod: 0, barkStyle: "plated", barkRelief: 0.2, knots: 0.8, moss: 0.5 },
  { ...presets["golden-bamboo"].settings, branches: 5, lod: 1 },
  { ...presets["umbrella-bamboo"].settings, branches: 6, age: 0.7, season: "winter" },
  { ...presets["golden-barrel-cactus"].settings, lod: 1 },
  { ...presets["prickly-pear"].settings, age: 0.8, pruned: ["branch-2"] },
  { ...presets["mexican-fan-palm"].settings, age: 0.6, pruned: ["branch-3"], season: "autumn" },
  { branches: 5, leaves: 2, roots: 4, rootFlare: 0.5, buttress: 0.6, rootSpread: 0.7, pruned: ["root-2"],
    bends: { "root-1": [0.2, 0, 0.1] }, pinned: { "root-3": [1, -0.1, 0.5] }, lod: 2 },
  { branches: 4, twigs: 2, leaves: 3, barkTileU: 3, barkTileV: 0.5, barkOffsetU: 0.2, barkOffsetV: 0.7, weld: 0.5 },
  { phototropism: 1, lightElevation: 0, graph: { branches: "none", twigs: "trunk", leaves: "twigs" } },
  { form: "stem", height: 0.35, stemDiameter: 0.006, branches: 5, twigs: 1, leaves: 6, leafSize: 0.05, leafWidth: 0.6,
    leafAngle: 20, gravity: 0.3, curvature: 0.2 },
  { form: "rosette", height: 0.02, stemDiameter: 0.02, leaves: 24, leafSize: 0.2, leafWidth: 0.3, leafAngle: 10,
    season: "autumn", lod: 1 },
  { leafWidth: 0.2, leaves: 4 },
  { form: "stem", height: 0.6, stemDiameter: 0.005, branches: 3, twigs: 0, leaves: 3, inflorescence: "head", petals: 13,
    florets: 40, flowerSize: 0.06, flowerAngle: 20 },
  { form: "rosette", height: 0.02, leaves: 6, inflorescence: "raceme", florets: 7, floretSpacing: 0.02, flowerAngle: -40,
    stalkLength: 0.3, age: 0.8 },
  { form: "stem", height: 0.4, branches: 2, twigs: 0, inflorescence: "spike", florets: 9, lod: 1 },
  { branches: 4, twigs: 2, inflorescence: "umbel", florets: 5, petals: 0, volumes: [{ kind: "obstacle", min: [1, 0, -2], max: [3, 9, 2] }] },
  { branches: 3, twigs: 1, inflorescence: "single", season: "autumn" },
  { branches: 3, twigs: 2, leaves: 4, leafShape: "lobed", petiole: 0.2, leafDroop: 0.4, leafFold: 0.3, phyllotaxis: "opposite" },
  { form: "stem", height: 0.4, branches: 2, twigs: 0, leaves: 6, leafProfile: [0.1, 0.8, 1, 0.5, 0], serration: 0.5,
    phyllotaxis: "whorled", fruit: "pod", fruitCount: 2, clusters: 2 },
  { branches: 4, twigs: 1, fruit: "round", fruitSize: 0.06, clusters: 3, inflorescence: "single", lod: 1 },
  { branches: 5, gravity: 0.3, fruit: "cone", fruitSize: 0.08, leafShape: "needle", phyllotaxis: "alternate", age: 0.8 },
  { form: "grass", height: 0.01, clump: 0.2, leaves: 30, leafSize: 0.4, leafWidth: 0.04, leafAngle: 65, leafDroop: 0.5,
    inflorescence: "spike", stalks: 3, stalkLength: 0.6, petals: 0 },
  { form: "fern", height: 0.6, stemDiameter: 0.02, branches: 6, leaves: 8, leafSize: 0.08, gravity: 0.4, spineNodes: 3, serration: 0.3 },
  { form: "succulent", height: 0.05, stemDiameter: 0.02, leaves: 20, leafSize: 0.05, leafThickness: 0.4, leafFold: -0.3, lod: 1 },
  { form: "bulb", height: 0.04, stemDiameter: 0.04, leaves: 4, leafSize: 0.2, inflorescence: "single", stalkLength: 0.3, age: 0.7 },
  { form: "climber", height: 1.5, stemDiameter: 0.006, branches: 2, twigs: 1, leaves: 12, leafShape: "cordate", petiole: 0.4,
    inflorescence: "raceme", florets: 3, fruit: "pod" },
  { form: "climber", height: 1.5, stemDiameter: 0.006, branches: 3, twigs: 0, leaves: 12, wall: 0.25, spread: 1.2 },
  { branches: 5, twigs: 2, weld: 0.6, leaves: 3 },
  { crown: "colonization", crownShape: "ellipsoid", height: 8, attractors: 400, leaves: 4, weld: 0.4 },
  { crown: "colonization", crownShape: "cone", crownBase: 0.15, height: 10, attractors: 300, gravity: 0.3, lod: 1,
    volumes: [{ kind: "obstacle", min: [1, 0, -3], max: [4, 12, 3] }] },
  { branches: 10, twigs: 2, twigDepth: 2, leaves: 3, age: 0.8, selfShading: 1, lightElevation: 55, lightAzimuth: 30, regrowth: 0.7,
    pruned: ["branch-2", "branch-5/twig-1"], prunedAt: { "branch-2": 0.4 },
    volumes: [{ kind: "neighbor", min: [1, 0, -3], max: [6, 9, 3], strength: 0.8 }] }
];

function near(actual, expected, path = "$") {
  if (typeof expected === "number") {
    assert.ok(Math.abs(actual - expected) <= 1e-9 * Math.max(1, Math.abs(expected)), `${path}: expected ${expected}, received ${actual}`);
  } else if (Array.isArray(expected)) {
    assert.equal(actual.length, expected.length, path + " length");
    expected.forEach((value, index) => near(actual[index], value, path + "[" + index + "]"));
  } else if (expected && typeof expected === "object") {
    assert.deepEqual(Object.keys(actual).sort(), Object.keys(expected).sort(), path + " keys");
    for (const key of Object.keys(expected)) near(actual[key], expected[key], path + "." + key);
  } else {
    assert.equal(actual, expected, path);
  }
}

async function checkParity(generate) {
  for (const input of parityInputs) {
    const state = project(input);
    const ages = [0, 0.53, 1];
    const response = await generate(state, ages, "rust", true);
    assert.equal(response.backend, "rust");
    ages.forEach((age, i) => {
      const frame = { ...state, age };
      near(response.trees[i], grow(frame), "tree");
      near(response.meshes[i], mesh(frame), "mesh");
    });
  }
  const summary = await generate(project({ branches: 3 }), [0.2, 1], "rust", false, true);
  assert.deepEqual(summary.frames.map(frame => frame.segments), [1 + 1 + 3, 1 + 3 + 9]);
  await assert.rejects(generate(project(), [2], "rust"), /maturity values/);
}

// grow() and mesh() are the WebAssembly build, so this checks native against WebAssembly (same Rust source,
// different targets and math libraries).
test("the native Rust worker matches the WebAssembly engine", { skip: !rustEnginePath() && "Rust worker not built (npm run build:engine)" }, async t => {
  const worker = rustWorker();
  t.after(() => worker.close());
  // Mesh requests come back as binary frames; decoding must give exactly what the JSON protocol gives.
  await checkParity(async (...args) => {
    const { frameBuffer, ...result } = await worker.generate(...args);
    if (args[2] && args[3]) assert.ok(frameBuffer instanceof ArrayBuffer, "meshes arrive as a binary frame");
    return decodeResult(result, frameBuffer);
  });
});

test("the native worker answers JSON-only callers in JSON and binary callers with identical meshes", { skip: !rustEnginePath() && "Rust worker not built (npm run build:engine)" }, () => {
  const request = { id: 1, project: project({ branches: 5, inflorescence: "single" }), ages: [1], includeMesh: true };
  const run = input => execFileSync(rustEnginePath(), { input: JSON.stringify(input) + "\n", maxBuffer: 1 << 28 });
  const plain = run(request);
  assert.equal(plain.indexOf(10), plain.length - 1, "one JSON line");
  const json = JSON.parse(plain.toString("utf8")).result.meshes[0];
  const framed = run({ ...request, binary: true });
  const { header, binary } = splitFrame(framed);
  assert.equal(binary.byteLength, header.binary);
  assert.deepEqual(decodeMesh(header.result.meshes[0], binary), json);
});

test("the committed WebAssembly engine loads and generates", () => {
  const tree = grow(project({ branches: 3 }));
  assert.equal(tree.segments.length, 13);
  assert.ok(mesh(project({ branches: 3 })).vertices.length > 0);
});
