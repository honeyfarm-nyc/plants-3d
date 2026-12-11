// GPU mesh renderer for the Studio viewport: WebGPU first, then WebGL2.
// It uses the same orthographic camera as the CPU overlay in studio.js, so picking and handles line up.
import { textureSlots, wraps } from "./core/textures.js";
import { flatNormal } from "./core/images.js";
import { surfaces } from "./core/surfaces.js";
import { packedMeshField, triangulatedIndices } from "./core/mesh-frame.js";

// Placeholder for slots without a colour texture (the surface is drawn untextured, so it is never sampled).
const blank = { width: 1, height: 1, pixels: new Uint8Array([255, 255, 255, 255]) };
// Whether a surface draws with its slot's colour texture (and normal map) under the current texture set.
const textureFlag = (set, surface) => Boolean(surface.texture && set[surface.texture]?.color);

const stride = 11; // position (3), normal (3), uv (2), colour (3)

function pack(geometry, tints) {
  const vertices = packedMeshField(geometry, "vertices") ?? geometry.vertices.flat();
  const normals = packedMeshField(geometry, "normals") ?? geometry.normals.flat();
  const uv = packedMeshField(geometry, "uv") ?? geometry.uv.flat();
  const count = vertices.length / 3;
  const data = new Float32Array(count * stride);
  let radius = 0, low = Infinity, high = -Infinity;
  for (let i = 0; i < count; i++) {
    const p = i * 3, u = i * 2, d = i * stride;
    const x = vertices[p], y = vertices[p + 1], z = vertices[p + 2];
    data[d] = x; data[d + 1] = y; data[d + 2] = z;
    data[d + 3] = normals[p]; data[d + 4] = normals[p + 1]; data[d + 5] = normals[p + 2];
    data[d + 6] = uv[u]; data[d + 7] = uv[u + 1];
    data[d + 8] = tints ? tints[p] : 1;
    data[d + 9] = tints ? tints[p + 1] : 1;
    data[d + 10] = tints ? tints[p + 2] : 1;
    radius = Math.max(radius, Math.hypot(x, z));
    low = Math.min(low, y);
    high = Math.max(high, y);
  }
  return { data, groups: surfaces.map(({ key }) => triangulatedIndices(geometry, key)),
    bounds: { radius, low: Number.isFinite(low) ? low : 0, high: Number.isFinite(high) ? high : 0 } };
}

// Uniform block shared by both back ends (16 floats).
function uniforms(camera, bounds, color, textured, cutout) {
  const up = Math.max(Math.abs(bounds.high - camera.centerUp), Math.abs(bounds.low - camera.centerUp));
  const range = Math.hypot(bounds.radius, up) * 1.05 + 0.01;
  return new Float32Array([
    camera.cosY, camera.sinY, camera.cosP, camera.sinP,
    camera.centerUp, camera.pixels, 2 / camera.width, 2 / camera.height,
    1 / range, textured ? 1 : 0, cutout, 0,
    ...color, 1
  ]);
}

function size(canvas) {
  const ratio = window.devicePixelRatio || 1;
  const width = Math.max(1, Math.round(canvas.clientWidth * ratio));
  const height = Math.max(1, Math.round(canvas.clientHeight * ratio));
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  return [width, height];
}

const wgsl = /* wgsl */ `
struct Uniforms { view: vec4f, frame: vec4f, material: vec4f, color: vec4f };
@group(0) @binding(0) var<uniform> u: Uniforms;
@group(0) @binding(1) var surfaceSampler: sampler;
@group(0) @binding(2) var surface: texture_2d<f32>;
@group(0) @binding(3) var bumps: texture_2d<f32>;
struct Varyings { @builtin(position) position: vec4f, @location(0) normal: vec3f, @location(1) uv: vec2f, @location(2) tint: vec3f,
  @location(3) world: vec3f };

// Normal-mapped shading normal from a glTF-convention map (+Y up in the image = towards -v), with a tangent frame
// built from screen-space derivatives (Schüler 2006), so the mesh needs no tangents.
fn bumped(n: vec3f, world: vec3f, uv: vec2f, sampled: vec3f) -> vec3f {
  let dp1 = dpdx(world); let dp2 = dpdy(world); let duv1 = dpdx(uv); let duv2 = dpdy(uv);
  let p2 = cross(dp2, n); let p1 = cross(n, dp1);
  let t = p2 * duv1.x + p1 * duv2.x;
  let b = p2 * duv1.y + p1 * duv2.y;
  let scale = inverseSqrt(max(max(dot(t, t), dot(b, b)), 1e-20));
  let m = sampled * 2.0 - 1.0;
  return normalize(t * scale * m.x - b * scale * m.y + n * m.z);
}

@vertex fn vertexMain(@location(0) p: vec3f, @location(1) n: vec3f, @location(2) uv: vec2f, @location(3) tint: vec3f) -> Varyings {
  let rotated = p.z * u.view.x + p.x * u.view.y;
  let up = p.y - u.frame.x;
  let sx = (p.x * u.view.x - p.z * u.view.y) * u.frame.y;
  let sy = (up * u.view.z - rotated * u.view.w) * u.frame.y;
  let depth = rotated * u.view.z + up * u.view.w;
  var out: Varyings;
  out.position = vec4f(sx * u.frame.z, sy * u.frame.w, 0.5 - 0.5 * depth * u.material.x, 1.0);
  out.normal = n;
  out.uv = uv;
  out.tint = tint;
  out.world = p;
  return out;
}

@fragment fn fragmentMain(v: Varyings) -> @location(0) vec4f {
  let texel = textureSample(surface, surfaceSampler, v.uv);
  let relief = textureSample(bumps, surfaceSampler, v.uv).rgb;
  if (u.material.y > 0.5 && texel.a < u.material.z) { discard; }
  var normal = normalize(v.normal);
  if (u.material.y > 0.5) { normal = bumped(normal, v.world, v.uv, relief); }
  let shade = 0.68 + 0.32 * abs(dot(normal, vec3f(0.4, 0.8, 0.44)));
  var rgb = u.color.rgb * v.tint * shade;
  if (u.material.y > 0.5) { rgb = rgb * texel.rgb; }
  return vec4f(rgb, 1.0);
}`;

// Some machines without a usable GPU (headless macOS runners) never settle WebGPU's adapter or device request, which
// would leave the Studio waiting forever; give up after a few seconds and try WebGL2.
const settle = (promise, ms = 4000) => Promise.race([promise,
  new Promise((_resolve, reject) => setTimeout(() => reject(new Error("timed out after " + ms + " ms")), ms))]);

async function webgpu(canvas, onLost) {
  if (!navigator.gpu) return null;
  const adapter = await settle(navigator.gpu.requestAdapter({ powerPreference: "high-performance" }));
  if (!adapter) return null;
  const device = await settle(adapter.requestDevice());
  const context = canvas.getContext("webgpu");
  if (!context) return null;
  const format = navigator.gpu.getPreferredCanvasFormat();
  context.configure({ device, format, alphaMode: "premultiplied" });
  let destroyed = false;
  device.lost.then(info => { if (!destroyed) onLost?.(info.message); });
  device.addEventListener("uncapturederror", event => console.error("WebGPU:", event.error.message));

  const module = device.createShaderModule({ code: wgsl });
  const pipeline = device.createRenderPipeline({
    layout: "auto",
    vertex: { module, entryPoint: "vertexMain", buffers: [{ arrayStride: stride * 4, attributes: [
      { shaderLocation: 0, offset: 0, format: "float32x3" },
      { shaderLocation: 1, offset: 12, format: "float32x3" },
      { shaderLocation: 2, offset: 24, format: "float32x2" },
      { shaderLocation: 3, offset: 32, format: "float32x3" }
    ] }] },
    fragment: { module, entryPoint: "fragmentMain", targets: [{ format }] },
    primitive: { topology: "triangle-list", cullMode: "none" },
    depthStencil: { format: "depth24plus", depthWriteEnabled: true, depthCompare: "less" }
  });
  const samplers = ["repeat", "clamp-to-edge"].map(mode => device.createSampler({
    magFilter: "linear", minFilter: "linear", addressModeU: mode, addressModeV: mode }));
  // One uniform buffer per surface; bind groups pair it with its slot's textures and are rebuilt by setTextures.
  const buffers = surfaces.map(() => device.createBuffer({ size: 64, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }));
  let slotTextures = [], groups = [], set = {};
  function gpuTexture(image) {
    const texture = device.createTexture({ size: [image.width, image.height], format: "rgba8unorm",
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
    device.queue.writeTexture({ texture }, image.pixels, { bytesPerRow: image.width * 4 }, [image.width, image.height]);
    return texture;
  }
  function setTextures(next) {
    for (const texture of slotTextures.flat()) texture.destroy();
    set = next;
    const bySlot = Object.fromEntries(textureSlots.map(slot =>
      [slot, [gpuTexture(next[slot]?.color ?? blank), gpuTexture(next[slot]?.normal ?? flatNormal)]]));
    slotTextures = Object.values(bySlot);
    groups = surfaces.map((surface, i) => {
      const slot = surface.texture ?? "leaf";
      const [color, normal] = bySlot[slot];
      return device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [
        { binding: 0, resource: { buffer: buffers[i] } },
        { binding: 1, resource: samplers[wraps[slot] ? 0 : 1] },
        { binding: 2, resource: color.createView() },
        { binding: 3, resource: normal.createView() }
      ] });
    });
  }
  setTextures({});
  let mesh, depth;

  function upload(data, usage) {
    const buffer = device.createBuffer({ size: Math.max(4, data.byteLength), usage: usage | GPUBufferUsage.COPY_DST });
    if (data.byteLength) device.queue.writeBuffer(buffer, 0, data);
    return buffer;
  }

  return {
    kind: "WebGPU",
    // `next` is texturePixels(): { slot: { color, normal } } with RGBA8 images or null.
    setTextures,
    setMesh(geometry, tints) {
      const packed = pack(geometry, tints);
      for (const buffer of [mesh?.vertex, ...(mesh?.indices ?? [])]) buffer?.destroy();
      mesh = { bounds: packed.bounds, counts: packed.groups.map(indices => indices.length),
        vertex: upload(packed.data, GPUBufferUsage.VERTEX),
        indices: packed.groups.map(indices => upload(indices, GPUBufferUsage.INDEX)) };
    },
    render(camera) {
      const [width, height] = size(canvas);
      if (!depth || depth.width !== width || depth.height !== height) {
        depth?.destroy();
        depth = device.createTexture({ size: [width, height], format: "depth24plus",
          usage: GPUTextureUsage.RENDER_ATTACHMENT });
      }
      const encoder = device.createCommandEncoder();
      const pass = encoder.beginRenderPass({
        colorAttachments: [{ view: context.getCurrentTexture().createView(), loadOp: "clear", storeOp: "store",
          clearValue: { r: 0, g: 0, b: 0, a: 0 } }],
        depthStencilAttachment: { view: depth.createView(), depthClearValue: 1, depthLoadOp: "clear", depthStoreOp: "store" }
      });
      if (mesh) {
        pass.setPipeline(pipeline);
        pass.setVertexBuffer(0, mesh.vertex);
        mesh.indices.forEach((indices, i) => {
          if (!mesh.counts[i]) return;
          device.queue.writeBuffer(buffers[i], 0,
            uniforms(camera, mesh.bounds, camera.colors[i], textureFlag(set, surfaces[i]), surfaces[i].cutout ? 0.5 : 0));
          pass.setBindGroup(0, groups[i]);
          pass.setIndexBuffer(indices, "uint32");
          pass.drawIndexed(mesh.counts[i]);
        });
      }
      pass.end();
      device.queue.submit([encoder.finish()]);
    },
    destroy() {
      destroyed = true;
      device.destroy();
    }
  };
}

const vertexSource = `#version 300 es
layout(location = 0) in vec3 p;
layout(location = 1) in vec3 n;
layout(location = 2) in vec2 uv;
layout(location = 3) in vec3 tint;
uniform vec4 view, frame, material, color;
out vec3 vNormal;
out vec2 vUv;
out vec3 vTint;
out vec3 vWorld;
void main() {
  float rotated = p.z * view.x + p.x * view.y;
  float up = p.y - frame.x;
  float sx = (p.x * view.x - p.z * view.y) * frame.y;
  float sy = (up * view.z - rotated * view.w) * frame.y;
  float depth = rotated * view.z + up * view.w;
  gl_Position = vec4(sx * frame.z, sy * frame.w, -depth * material.x, 1.0);
  vNormal = n;
  vUv = uv;
  vTint = tint;
  vWorld = p;
}`;

const fragmentSource = `#version 300 es
precision highp float;
uniform vec4 material, color;
uniform sampler2D surface;
uniform sampler2D bumps;
in vec3 vNormal;
in vec2 vUv;
in vec3 vTint;
in vec3 vWorld;
out vec4 outColor;
// See bumped() in the WGSL shader.
vec3 bumped(vec3 n, vec3 world, vec2 uv, vec3 sampled) {
  vec3 dp1 = dFdx(world), dp2 = dFdy(world);
  vec2 duv1 = dFdx(uv), duv2 = dFdy(uv);
  vec3 p2 = cross(dp2, n), p1 = cross(n, dp1);
  vec3 t = p2 * duv1.x + p1 * duv2.x;
  vec3 b = p2 * duv1.y + p1 * duv2.y;
  float scale = inversesqrt(max(max(dot(t, t), dot(b, b)), 1e-20));
  vec3 m = sampled * 2.0 - 1.0;
  return normalize(t * scale * m.x - b * scale * m.y + n * m.z);
}
void main() {
  vec4 texel = texture(surface, vUv);
  if (material.y > 0.5 && texel.a < material.z) discard;
  vec3 normal = normalize(vNormal);
  if (material.y > 0.5) normal = bumped(normal, vWorld, vUv, texture(bumps, vUv).rgb);
  float shade = 0.68 + 0.32 * abs(dot(normal, vec3(0.4, 0.8, 0.44)));
  vec3 rgb = color.rgb * vTint * shade;
  if (material.y > 0.5) rgb *= texel.rgb;
  outColor = vec4(rgb, 1.0);
}`;

function webgl2(canvas, onLost) {
  const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: true });
  if (!gl) return null;
  canvas.addEventListener("webglcontextlost", event => { event.preventDefault(); onLost?.("WebGL context lost"); }, { once: true });
  function shader(type, source) {
    const object = gl.createShader(type);
    gl.shaderSource(object, source);
    gl.compileShader(object);
    if (!gl.getShaderParameter(object, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(object));
    return object;
  }
  const program = gl.createProgram();
  gl.attachShader(program, shader(gl.VERTEX_SHADER, vertexSource));
  gl.attachShader(program, shader(gl.FRAGMENT_SHADER, fragmentSource));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  const location = Object.fromEntries(["view", "frame", "material", "color", "surface", "bumps"]
    .map(name => [name, gl.getUniformLocation(program, name)]));
  function glTexture(image, wrap) {
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, image.width, image.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, image.pixels);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    return texture;
  }
  let textures = {}, set = {};
  function setTextures(next) {
    for (const pair of Object.values(textures)) pair.forEach(texture => gl.deleteTexture(texture));
    set = next;
    textures = Object.fromEntries(textureSlots.map(slot => {
      const wrap = wraps[slot] ? gl.REPEAT : gl.CLAMP_TO_EDGE;
      return [slot, [glTexture(next[slot]?.color ?? blank, wrap), glTexture(next[slot]?.normal ?? flatNormal, wrap)]];
    }));
  }
  setTextures({});
  const vao = gl.createVertexArray();
  const vertexBuffer = gl.createBuffer();
  const indexBuffers = surfaces.map(() => gl.createBuffer());
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, vertexBuffer);
  [[0, 3, 0], [1, 3, 12], [2, 2, 24], [3, 3, 32]].forEach(([index, components, offset]) => {
    gl.enableVertexAttribArray(index);
    gl.vertexAttribPointer(index, components, gl.FLOAT, false, stride * 4, offset);
  });
  gl.bindVertexArray(null);
  let mesh;

  return {
    kind: "WebGL2",
    setTextures,
    setMesh(geometry, tints) {
      const packed = pack(geometry, tints);
      gl.bindBuffer(gl.ARRAY_BUFFER, vertexBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, packed.data, gl.STATIC_DRAW);
      packed.groups.forEach((indices, i) => {
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffers[i]);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
      });
      mesh = { bounds: packed.bounds, counts: packed.groups.map(indices => indices.length) };
    },
    render(camera) {
      const [width, height] = size(canvas);
      gl.viewport(0, 0, width, height);
      gl.clearColor(0, 0, 0, 0);
      gl.clearDepth(1);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LESS);
      gl.disable(gl.CULL_FACE);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      if (!mesh) return;
      gl.useProgram(program);
      gl.bindVertexArray(vao);
      gl.uniform1i(location.surface, 0);
      gl.uniform1i(location.bumps, 1);
      mesh.counts.forEach((count, i) => {
        if (!count) return;
        const block = uniforms(camera, mesh.bounds, camera.colors[i], textureFlag(set, surfaces[i]), surfaces[i].cutout ? 0.5 : 0);
        gl.uniform4fv(location.view, block.subarray(0, 4));
        gl.uniform4fv(location.frame, block.subarray(4, 8));
        gl.uniform4fv(location.material, block.subarray(8, 12));
        gl.uniform4fv(location.color, block.subarray(12, 16));
        const [color, normal] = textures[surfaces[i].texture ?? "leaf"];
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, normal);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, color);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffers[i]);
        gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, 0);
      });
      gl.bindVertexArray(null);
    },
    destroy() {
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    }
  };
}

// Returns a renderer or null when no GPU path is available (Studio then keeps its Canvas 2D painter).
// `prefer` can be "webgpu", "webgl2", or "canvas" for testing a specific path.
export async function createViewport(canvas, { onLost, prefer } = {}) {
  if (prefer === "canvas") return null;
  if (prefer !== "webgl2") {
    try {
      const renderer = await webgpu(canvas, onLost);
      if (renderer) return renderer;
    } catch (error) {
      console.warn("WebGPU unavailable:", error.message);
    }
  }
  // A canvas that already handed out a WebGPU context returns null here, so Studio falls back to Canvas 2D.
  try {
    return webgl2(canvas, onLost);
  } catch (error) {
    console.warn("WebGL2 unavailable:", error.message);
    return null;
  }
}

// Exposed for tests.
export { pack, uniforms };
