import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

const dither = `
  uniform vec2 coverage;
  void applyCoverage() {
    float pixel = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(.06711056, .00583715))));
    if (pixel < coverage.x || pixel >= coverage.y) discard;
  }
`;

function addCoverage(tree, coverage) {
  tree.traverse(mesh => {
    if (!mesh.isMesh) return;
    for (const material of [mesh.material].flat()) {
      material.onBeforeCompile = shader => {
        shader.uniforms.coverage = coverage;
        shader.fragmentShader = dither + shader.fragmentShader.replace("#include <alphatest_fragment>",
          "#include <alphatest_fragment>\napplyCoverage();");
      };
    }
  });
}

async function makeImpostor(gltf, coverage) {
  const layout = gltf.parser.json.meshes[0].extras.plants3dImpostor;
  const [albedo, normals, depth] = await Promise.all(["albedo", "normal", "depth"]
    .map(key => gltf.parser.getDependency("texture", layout.textures[key])));
  albedo.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.ShaderMaterial({
    uniforms: {
      albedo: { value: albedo }, normals: { value: normals }, depthMap: { value: depth },
      frames: { value: layout.frames }, frameSize: { value: layout.frameSize }, radius: { value: layout.radius },
      hemisphere: { value: layout.layout === "hemi-octahedral" }, direction: { value: new THREE.Vector3() }, coverage
    },
    vertexShader: `
      varying vec2 quadUv;
      varying vec3 worldPoint;
      void main() {
        quadUv = vec2(uv.x, 1.0 - uv.y);
        vec4 world = modelMatrix * vec4(position, 1.0);
        worldPoint = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: dither + `
      uniform sampler2D albedo, normals, depthMap;
      uniform mat4 projectionMatrix;
      uniform float frames, frameSize, radius;
      uniform bool hemisphere;
      uniform vec3 direction;
      varying vec2 quadUv;
      varying vec3 worldPoint;

      vec2 octahedral(vec3 d) {
        if (hemisphere) d.y = max(d.y, 0.0001);
        vec2 p = d.xz / (abs(d.x) + abs(d.y) + abs(d.z));
        if (hemisphere) return vec2(p.x + p.y, p.x - p.y);
        if (d.y < 0.0) p = (1.0 - abs(p.yx)) * mix(vec2(-1.0), vec2(1.0), greaterThanEqual(p, vec2(0.0)));
        return p;
      }

      void main() {
        applyCoverage();
        vec2 grid = clamp((octahedral(direction) * .5 + .5) * frames - .5, 0.0, frames - 1.0);
        vec2 fraction = fract(grid);
        vec2 tileUv = mix(vec2(.5 / frameSize), vec2(1.0 - .5 / frameSize), quadUv);
        vec4 color = vec4(0.0);
        vec3 n = vec3(0.0);
        float depth = 0.0;
        for (int y = 0; y < 2; y++) for (int x = 0; x < 2; x++) {
          vec2 corner = vec2(float(x), float(y));
          vec2 weight = mix(1.0 - fraction, fraction, corner);
          vec2 uv = (min(floor(grid) + corner, frames - 1.0) + tileUv) / frames;
          vec4 texel = texture2D(albedo, uv);
          float alpha = weight.x * weight.y * texel.a;
          color += vec4(texel.rgb * alpha, alpha);
          n += (texture2D(normals, uv).rgb * 2.0 - 1.0) * alpha;
          depth += texture2D(depthMap, uv).r * alpha;
        }
        if (color.a < .5) discard;
        float shade = .68 + .32 * abs(dot(normalize(n), vec3(.4, .8, .44)));
        vec3 displaced = worldPoint + direction * ((depth / color.a * 2.0 - 1.0) * radius);
        vec4 clip = projectionMatrix * viewMatrix * vec4(displaced, 1.0);
        gl_FragDepth = clamp(clip.z / clip.w * .5 + .5, 0.0, 1.0);
        gl_FragColor = vec4(color.rgb / color.a * shade, 1.0);
        #include <colorspace_fragment>
      }
    `
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(layout.radius * 2, layout.radius * 2), material);
  quad.position.fromArray(layout.center);
  return quad;
}

async function main() {
  const status = document.querySelector("#status");
  const slider = document.querySelector("#distance");
  const loader = new GLTFLoader();
  const [near, far, atlas] = await Promise.all(["lod0", "lod2", "impostor"]
    .map(level => loader.loadAsync("./out/oak-" + level + ".glb")));
  const metadata = near.parser.json.nodes[0].extras.plants3dLod;
  const { center, radius } = metadata.boundingSphere;
  const coverage = Array.from({ length: 3 }, () => ({ value: new THREE.Vector2() }));
  addCoverage(near.scene, coverage[0]);
  addCoverage(far.scene, coverage[1]);
  const quad = await makeImpostor(atlas, coverage[2]);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xe2ebe2);
  scene.add(near.scene, far.scene, quad, new THREE.HemisphereLight(0xffffff, 0x4b5345, 1.8));
  const sun = new THREE.DirectionalLight(0xfff3da, 2.0);
  sun.position.set(4, 8, 4);
  scene.add(sun);
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  document.body.append(renderer.domElement);
  const camera = new THREE.PerspectiveCamera(35, 1, .05, radius * 350);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.fromArray(center);
  controls.minDistance = radius * 3.6;
  controls.maxDistance = radius * 100;
  controls.maxPolarAngle = Math.PI * .5;
  controls.enablePan = false;
  camera.position.copy(controls.target).add(new THREE.Vector3(2, .7, 2).normalize().multiplyScalar(controls.minDistance));
  controls.update();

  const offset = new THREE.Vector3();
  const range = controls.maxDistance / controls.minDistance;
  slider.disabled = false;
  slider.addEventListener("input", () => {
    offset.copy(camera.position).sub(controls.target).setLength(controls.minDistance * range ** (slider.value / 100));
    camera.position.copy(controls.target).add(offset);
    controls.update();
  });
  function resize() {
    renderer.setSize(innerWidth, innerHeight);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
  }
  addEventListener("resize", resize);
  resize();

  const { lod0, lod2 } = metadata.switchBelowScreenSize;
  const width = metadata.crossfade.width;
  const levels = [near.scene, far.scene, quad];
  const labels = ["LOD 0", "LOD 2", "Impostor"];
  renderer.setAnimationLoop(() => {
    const distance = camera.position.distanceTo(controls.target);
    slider.value = 100 * Math.log(distance / controls.minDistance) / Math.log(range);
    const size = radius / (distance * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
    const active = size >= lod2 * (1 + width) ? 0 : 1;
    const threshold = active === 0 ? lod0 : lod2;
    const v = 1 - THREE.MathUtils.smoothstep(size, threshold * (1 - width / 2), threshold * (1 + width / 2));
    levels.forEach((level, i) => { level.visible = (i === active && v < 1) || (i === active + 1 && v > 0); });
    coverage[active].value.set(0, 1 - v);
    coverage[active + 1].value.set(1 - v, 1);
    quad.quaternion.copy(camera.quaternion);
    quad.material.uniforms.direction.value.copy(camera.position).sub(quad.position).normalize();
    const label = v === 0 ? labels[active] : v === 1 ? labels[active + 1]
      : labels[active] + " → " + labels[active + 1] + " · " + Math.round(v * 100) + "%";
    if (status.textContent !== label) status.textContent = label;
    renderer.render(scene, camera);
  });
}

main().catch(error => {
  document.querySelector("#status").textContent = "Could not load the demo. Generate the GLBs and serve this folder over HTTP.";
  console.error(error);
});
