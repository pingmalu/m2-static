import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";

// =====================================================================
//  要塞守卫 · 3D 体素渲染（three.js）—— 烬望台（Cinderwatch）微缩光影风格
//  斜等距微缩景深 / 暮色月光与暖琥珀烽火 / 程序化肌理 / 地貌天气粒子 /
//  陨星秘术 / 鎏金晶核 / 集火光柱 / 丝滑阻尼相机
//  逻辑坐标 (x, y) → three (x, 高度, y)
// =====================================================================

const glc = document.getElementById("gl"), hc = document.getElementById("c"), ctx = hc.getContext("2d"), stage = document.getElementById("stage");
let VW = 1, VH = 1, DPR = 1, animT = 0, screenFlash = 0;

// ---------- 渲染器 / 场景 / 相机 ----------
const renderer = new THREE.WebGLRenderer({ canvas: glc, antialias: false, powerPreference: "high-performance", stencil: false });
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x070a14);
scene.fog = new THREE.FogExp2(0x090d1a, 0.00038);
const camera = new THREE.PerspectiveCamera(32, 1, 50, 6500);

// ---------- 灯光（烬望台冷月光 + 暖烽火明暗对比）----------
const sun = new THREE.DirectionalLight(0xb8cdf8, 1.85);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0005; sun.shadow.normalBias = 2.2;
sun.shadow.camera.near = 200; sun.shadow.camera.far = 3200;
const hemi = new THREE.HemisphereLight(0x7c96cf, 0x1c1f2a, 0.95);
const ambient = new THREE.AmbientLight(0x202840, 0.22);
const rim = new THREE.DirectionalLight(0x6d92e0, 0.45);
const beaconLight = new THREE.PointLight(0xff9038, 0, 520, 1.8);
scene.add(sun, sun.target, hemi, ambient, rim, rim.target, beaconLight);
const TORCH_LIGHTS = [];
for (let i = 0; i < 12; i++) { const l = new THREE.PointLight(0xff963a, 0, 320, 1.9); scene.add(l); TORCH_LIGHTS.push(l); }
const FLASH_LIGHTS = [];
for (let i = 0; i < 6; i++) { const l = new THREE.PointLight(0xffffff, 0, 440, 1.8); scene.add(l); FLASH_LIGHTS.push(l); }
const dynLights = [];
function flashLight(x, z, col, i, d, life, y) { if (dynLights.length > 14) dynLights.shift(); dynLights.push({ x, y: y || 30, z, col, i, d, life, max: life }); }

/** 烬望台风格昼夜环境关键帧（整体偏暮色 / 琥珀黄昏 / 幽蓝月夜 / 拂晓薄雾） */
const ENV = {
  day:   { sky: "#131c30", sunC: "#ffe4be", sunI: 2.15, hemiS: "#8ca8db", hemiG: "#28322c", hemiI: 0.95, amb: 0.22, torch: 0.75, fogD: 0.00032, expo: 1.06, bloom: 0.42 },
  dusk:  { sky: "#1c1220", sunC: "#ff9b58", sunI: 1.65, hemiS: "#9e7aa8", hemiG: "#2a1e1c", hemiI: 0.85, amb: 0.2,  torch: 1.35, fogD: 0.00038, expo: 1.08, bloom: 0.52 },
  night: { sky: "#060914", sunC: "#9ab8f5", sunI: 1.25, hemiS: "#5872b0", hemiG: "#141824", hemiI: 0.92, amb: 0.2,  torch: 1.85, fogD: 0.00042, expo: 1.12, bloom: 0.62 },
  dawn:  { sky: "#16182b", sunC: "#ffc696", sunI: 1.55, hemiS: "#8b9cd6", hemiG: "#242830", hemiI: 0.88, amb: 0.2,  torch: 1.2,  fogD: 0.00036, expo: 1.08, bloom: 0.48 },
  boss:  { sky: "#1a060a", sunC: "#ff6e54", sunI: 1.35, hemiS: "#8a3238", hemiG: "#1c0c0e", hemiI: 0.78, amb: 0.18, torch: 1.9,  fogD: 0.00046, expo: 1.1,  bloom: 0.72 },
};
const envCur = Object.assign({}, ENV.night), _c1 = new THREE.Color(), _c2 = new THREE.Color();
function lerpEnv(a, b, t, out) {
  for (const k in a) {
    if (typeof a[k] === "number") out[k] = a[k] + (b[k] - a[k]) * t;
    else { _c1.set(a[k]); _c2.set(b[k]); _c1.lerp(_c2, t); out[k] = "#" + _c1.getHexString(); }
  }
}
const envTarget = Object.assign({}, ENV.night), envTmp = {};
function updateEnv(dt) {
  // 时间由波次驱动：12 波一个暮色轮回（开局即处于烬望台标志性的清冷月夜/薄暮）
  const w = Math.max(0, G.wave - 1), prog = G.waveActive ? clamp(G.wTimer / 25, 0, 1) : 1;
  const tod = ((w % 12) + prog * 0.6) / 12;
  let a, b, t;
  if (tod < 0.28) { a = ENV.night; b = ENV.dawn; t = tod / 0.28; }
  else if (tod < 0.52) { a = ENV.dawn; b = ENV.day; t = (tod - 0.28) / 0.24; }
  else if (tod < 0.72) { a = ENV.day; b = ENV.dusk; t = (tod - 0.52) / 0.2; }
  else { a = ENV.dusk; b = ENV.night; t = (tod - 0.72) / 0.28; }
  lerpEnv(a, b, t, envTarget);
  if (G.scene === "menu") lerpEnv(ENV.night, ENV.dusk, 0.32, envTarget);
  const map = G.scene === "menu" ? MAPS[G.mapIdx] : G.map;
  const th = THEMES[(map && map.id) || "canyon"] || THEMES.canyon;
  if (th.skyTint) {
    _c1.set(envTarget.sky); _c2.set(th.skyTint); _c1.lerp(_c2, 0.45); envTarget.sky = "#" + _c1.getHexString();
  }
  const bossAlive = G.enemies.some(e => e.def.boss);
  if (bossAlive) { lerpEnv(envTarget, ENV.boss, 0.48, envTmp); Object.assign(envTarget, envTmp); }
  lerpEnv(envCur, envTarget, Math.min(1, dt * 1.1), envTmp); Object.assign(envCur, envTmp);
  scene.background.set(envCur.sky); scene.fog.color.set(envCur.sky); scene.fog.density = envCur.fogD;
  sun.color.set(envCur.sunC); sun.intensity = envCur.sunI;
  hemi.color.set(envCur.hemiS); hemi.groundColor.set(envCur.hemiG); hemi.intensity = envCur.hemiI;
  ambient.intensity = envCur.amb; renderer.toneMappingExposure = envCur.expo + (G.overdrive > 0 ? 0.08 : 0);
  bloom.strength = envCur.bloom + screenFlash * 1.1 + (G.overdrive > 0 ? 0.14 : 0);
  rim.intensity = 0.35 + (1 - envCur.sunI / 2.4) * 0.35;
  // 更新移轴景深与烬望台调色参数
  cinderPass.uniforms.uDof.value = G.dof ? 1.0 : 0.0;
  cinderPass.uniforms.uOverdrive.value = G.overdrive > 0 ? Math.min(1, G.overdrive) : 0.0;
}

// ---------- 后处理（泛光 + 烬望台移轴景深/微缩暗角/冷暖调色）----------
const rt = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, samples: 4 });
const composer = new EffectComposer(renderer, rt);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(2, 2), 0.52, 0.55, 0.78);
composer.addPass(bloom);

const CinderShader = {
  uniforms: {
    tDiffuse: { value: null },
    uPx: { value: new THREE.Vector2(1 / 1280, 1 / 720) },
    uDof: { value: 1.0 },
    uOverdrive: { value: 0.0 },
  },
  vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    precision highp float;
    uniform sampler2D tDiffuse;
    uniform vec2 uPx;
    uniform float uDof;
    uniform float uOverdrive;
    varying vec2 vUv;
    void main() {
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      if (uDof > 0.5) {
        // 移轴微缩景深：画面中下部清晰，顶部远景与极近底边柔和虚化
        float focusY = 0.46;
        float distY = abs(vUv.y - focusY);
        float coc = smoothstep(0.18, 0.52, distY) * 2.8;
        if (coc > 0.05) {
          vec3 acc = c;
          float w = 1.0;
          for (int i = 0; i < 8; i++) {
            float a = float(i) * 0.7853982;
            vec2 o1 = vec2(cos(a), sin(a)) * uPx * coc;
            vec2 o2 = o1 * 1.85;
            acc += texture2D(tDiffuse, vUv + o1).rgb * 0.85;
            acc += texture2D(tDiffuse, vUv + o2).rgb * 0.45;
            w += 1.3;
          }
          c = acc / w;
        }
      }
      // 烬望台冷阴影抬升 + 暖高光微调 + 胶片暗角
      float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
      vec3 lift = vec3(0.012, 0.018, 0.032) * (1.0 - smoothstep(0.0, 0.35, lum));
      c += lift;
      // 暖琥珀高光润色
      c += vec3(0.032, 0.016, 0.0) * smoothstep(0.55, 1.2, lum);
      if (uOverdrive > 0.01) {
        c += vec3(0.06, 0.038, 0.008) * uOverdrive * (0.4 + 0.6 * lum);
      }
      vec2 q = (vUv - 0.5) * vec2(1.0, 0.92);
      float vig = smoothstep(0.92, 0.28, length(q) * 1.18);
      c *= mix(0.62, 1.0, vig);
      gl_FragColor = vec4(c, 1.0);
    }
  `,
};
const cinderPass = new ShaderPass(CinderShader);
composer.addPass(cinderPass);
composer.addPass(new OutputPass());

// ---------- 材质 / 几何辅助（注入程序化微缩石砖/土地肌理）----------
function makeCinderMaterial() {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0.04 });
  mat.customProgramCacheKey = () => "cinder-vox-v1";
  mat.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vWpos; varying vec3 vWnorm;")
      .replace("#include <project_vertex>", "#include <project_vertex>\nvWpos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvWnorm = normalize(mat3(modelMatrix) * objectNormal);");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>
varying vec3 vWpos; varying vec3 vWnorm;
float cwHash(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float cwNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(cwHash(i), cwHash(i + vec2(1.0, 0.0)), f.x), mix(cwHash(i + vec2(0.0, 1.0)), cwHash(i + vec2(1.0, 1.0)), f.x), f.y); }`)
      .replace("#include <color_fragment>", `#include <color_fragment>
vec2 tp = abs(vWnorm.y) > 0.6 ? vWpos.xz : (abs(vWnorm.x) > 0.6 ? vWpos.zy : vWpos.xy);
float g1 = cwNoise(tp * 0.28);
float g2 = cwNoise(tp * 0.92 + 13.7);
float grain = 0.90 + 0.14 * g1 + 0.08 * g2;
// 边缘石块微暗勾线，增强体素手工微缩感
vec2 edge = abs(fract(tp / 12.0) - 0.5);
float seam = smoothstep(0.44, 0.5, max(edge.x, edge.y));
diffuseColor.rgb *= grain * (1.0 - seam * 0.07);
// 底部轻微环境遮蔽
diffuseColor.rgb *= mix(0.84, 1.0, smoothstep(-10.0, 6.0, vWpos.y));`)
      .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
roughnessFactor = clamp(roughnessFactor * (0.88 + 0.24 * cwNoise(vWpos.xz * 0.25 + 4.1)), 0.32, 0.98);`);
  };
  return mat;
}
const MAT_SOLID = makeCinderMaterial();
const MAT_GLOW = new THREE.MeshBasicMaterial({ vertexColors: true }); MAT_GLOW.color.setScalar(1.85);
const MAT_GHOST = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.45, depthWrite: false });
function geoFrom(d) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(d.position, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(d.normal, 3));
  g.setAttribute("color", new THREE.BufferAttribute(d.color, 3));
  g.setIndex(new THREE.BufferAttribute(d.index, 1));
  g.computeBoundingSphere(); g.computeBoundingBox();
  return g;
}
/** 由 {S,G} 生成实体 + 自发光网格组 */
function voxGroup(m, castShadow, mat) {
  const grp = new THREE.Group(); grp.userData.geos = [];
  if (m.S && !m.S.empty) { const g = geoFrom(m.S.build()); const mesh = new THREE.Mesh(g, mat || MAT_SOLID); mesh.castShadow = !!castShadow; mesh.receiveShadow = true; grp.add(mesh); grp.userData.geos.push(g); grp.userData.solid = mesh; }
  if (m.G && !m.G.empty) { const g = geoFrom(m.G.build()); const mesh = new THREE.Mesh(g, mat ? MAT_GHOST : MAT_GLOW); grp.add(mesh); grp.userData.geos.push(g); grp.userData.glow = mesh; }
  return grp;
}
function disposeGroup(grp) { if (grp.parent) grp.parent.remove(grp); for (const g of grp.userData.geos || []) g.dispose(); grp.traverse(o => { if (o.userData && o.userData.geos && o !== grp) for (const g of o.userData.geos) g.dispose(); }); }
const glowTex = (() => {
  const c = document.createElement("canvas"); c.width = c.height = 64; const g = c.getContext("2d");
  const gr = g.createRadialGradient(32, 32, 2, 32, 32, 32); gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.35, "rgba(255,255,255,.5)"); gr.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
})();
const beamTex = (() => {
  const c = document.createElement("canvas"); c.width = 2; c.height = 64; const g = c.getContext("2d");
  for (let i = 0; i < 64; i++) { const a = Math.pow(Math.sin(Math.PI * (i + 0.5) / 64), 0.7); g.fillStyle = "rgba(255,255,255," + a + ")"; g.fillRect(0, i, 2, 1); }
  return new THREE.CanvasTexture(c);
})();
function addMat(col, opacity, extra) { return new THREE.MeshBasicMaterial(Object.assign({ color: col, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }, extra || {})); }
function spriteMat(col, opacity) { return new THREE.SpriteMaterial({ map: glowTex, color: col, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false }); }
function mkSprite(col, size, opacity) { const s = new THREE.Sprite(spriteMat(col, opacity === undefined ? 1 : opacity)); s.scale.set(size, size, 1); return s; }
const ringGeo = new THREE.RingGeometry(0.9, 1, 64).rotateX(-Math.PI / 2);
const discGeo = new THREE.CircleGeometry(1, 64).rotateX(-Math.PI / 2);
const beamGeo = new THREE.CylinderGeometry(1, 1, 1, 10, 1, true);
const sphereGeo = new THREE.SphereGeometry(1, 16, 12);
const cubeGeo = new THREE.BoxGeometry(1, 1, 1);
const _up = new THREE.Vector3(0, 1, 0), _dir = new THREE.Vector3(), _q = new THREE.Quaternion();
/** 把单位圆柱摆到 A→B 之间 */
function placeBeam(mesh, ax, ay, az, bx, by, bz, r) {
  _dir.set(bx - ax, by - ay, bz - az); const len = _dir.length() || 0.001; _dir.divideScalar(len);
  mesh.position.set((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2);
  _q.setFromUnitVectors(_up, _dir); mesh.quaternion.copy(_q);
  mesh.scale.set(r, len, r);
}

// =====================================================================
//  粒子系统（实例化方块）
// =====================================================================
const PMAX = 4000;
const partMesh = new THREE.InstancedMesh(cubeGeo, new THREE.MeshBasicMaterial({ transparent: true, opacity: 1 }), PMAX);
partMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); partMesh.frustumCulled = false;
partMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(PMAX * 3), 3); partMesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
scene.add(partMesh);
const PARTS = [];
const _dummy = new THREE.Object3D(), _pc = new THREE.Color();
/** 发射粒子：o = { x,y,z, vx,vy,vz, life, size, col, glow(亮度倍数), grav, drag, shrink, spin } */
function emit(o) {
  if (PARTS.length >= PMAX) PARTS.shift();
  _pc.set(o.col); const gl = o.glow || 1;
  PARTS.push({ x: o.x, y: o.y, z: o.z, vx: o.vx || 0, vy: o.vy || 0, vz: o.vz || 0, life: o.life || 0.6, max: o.life || 0.6, size: o.size || 3, r: _pc.r * gl, g: _pc.g * gl, b: _pc.b * gl, grav: o.grav === undefined ? 220 : o.grav, drag: o.drag === undefined ? 0.9 : o.drag, shrink: o.shrink === undefined ? 1 : o.shrink, rot: rand(TAU), spin: o.spin === undefined ? rand(-6, 6) : o.spin });
}
/** 爆散粒子簇 */
function burst(x, y, z, col, n, speed, o) {
  o = o || {};
  for (let i = 0; i < n; i++) {
    const a = rand(TAU), el = rand(-0.3, 1), sp = speed * rand(0.4, 1.1);
    emit({ x, y, z, vx: Math.cos(a) * sp * (1 - el * 0.4), vy: el * sp + (o.up || 0), vz: Math.sin(a) * sp * (1 - el * 0.4), life: (o.life || 0.6) * rand(0.6, 1.2), size: (o.size || 3) * rand(0.6, 1.4), col, glow: o.glow || 1.2, grav: o.grav, drag: o.drag, shrink: o.shrink });
  }
}
function updateParticles(dt) {
  for (let i = PARTS.length - 1; i >= 0; i--) {
    const p = PARTS[i];
    p.life -= dt;
    if (p.life <= 0) { PARTS[i] = PARTS[PARTS.length - 1]; PARTS.pop(); continue; }
    p.vy -= p.grav * dt;
    const dr = Math.pow(p.drag, dt * 60);
    p.vx *= dr; p.vy *= dr; p.vz *= dr;
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    if (p.y < 1 && p.grav > 0) { p.y = 1; p.vy = Math.abs(p.vy) * 0.3; p.vx *= 0.6; p.vz *= 0.6; }
    p.rot += p.spin * dt;
  }
  let n = 0;
  for (const p of PARTS) {
    const k = p.life / p.max, s = p.size * (p.shrink ? (0.3 + 0.7 * k) : 1);
    _dummy.position.set(p.x, p.y, p.z); _dummy.rotation.set(p.rot, p.rot * 0.7, 0); _dummy.scale.set(s, s, s); _dummy.updateMatrix();
    partMesh.setMatrixAt(n, _dummy.matrix);
    partMesh.instanceColor.setXYZ(n, p.r, p.g, p.b);
    n++;
  }
  partMesh.count = n;
  partMesh.instanceMatrix.needsUpdate = true; partMesh.instanceColor.needsUpdate = true;
}

// =====================================================================
//  世界（地形 / 装饰 / 传送门 / 要塞烽火 / 火把 / 地貌天气）
// =====================================================================
const THEMES = {
  canyon: {
    skyTint: "#0c1222", grass: "#3d4a3a", grass2: "#485644", dirt: "#3a2d24", path: "#847866", path2: "#948672", pathStone: "#5f574b",
    wall: "#3a3d4a", wallTop: "#525866", leaf: "#2d4c34", flower: "#e8a060", flower2: "#ffd578", shroom: "#9c78d8", glowLeaf: "#ffb86c",
    treeP: 0.11, bushP: 0.18, shroomP: 0.22,
    wx: { col: "#ffaa55", col2: "#a8b4cc", rate: 18, vy: 18, vx: 22, vz: 10, size: 2.2, glow: 1.8 }
  },
  spiral: {
    skyTint: "#0b1426", grass: "#58667a", grass2: "#69778c", dirt: "#323a4a", path: "#8e99ab", path2: "#9fa9ba", pathStone: "#606a7c",
    wall: "#323c4e", wallTop: "#7c8ea6", leaf: "#24423a", flower: "#80d8ff", flower2: "#cce8ff", shroom: "#5ec8ff", glowLeaf: "#9ad8ff",
    treeP: 0.1, bushP: 0.14, shroomP: 0.21,
    wx: { col: "#d8eeff", col2: "#9ad0ff", rate: 36, vy: -34, vx: 24, vz: 14, size: 2.4, glow: 1.5 }
  },
  twin: {
    skyTint: "#1a0a0c", grass: "#382c2a", grass2: "#463532", dirt: "#241918", path: "#6c5b53", path2: "#7d695f", pathStone: "#4a3d38",
    wall: "#2c282e", wallTop: "#4a332c", leaf: "#3a261e", flower: "#ff7043", flower2: "#ffb74d", shroom: "#ff8a3c", glowLeaf: "#ff6e30",
    lavaRim: true, treeP: 0.08, bushP: 0.13, shroomP: 0.2,
    wx: { col: "#ff8a3c", col2: "#ffcf6e", rate: 34, vy: 42, vx: 16, vz: 12, size: 2.5, glow: 2.3 }
  },
  fen: {
    skyTint: "#081714", grass: "#2f462b", grass2: "#3b5634", dirt: "#22291c", path: "#66644f", path2: "#75735c", pathStone: "#474738",
    wall: "#2c362e", wallTop: "#445a3e", leaf: "#254026", flower: "#a5ff70", flower2: "#d8ff90", shroom: "#69f0ae", glowLeaf: "#80ff9a",
    treeP: 0.12, bushP: 0.2, shroomP: 0.28,
    wx: { col: "#b4ff60", col2: "#70ffb8", rate: 24, vy: 8, vx: 12, vz: 8, size: 2.6, glow: 2.2 }
  },
  dunes: {
    skyTint: "#181020", grass: "#947858", grass2: "#a88a64", dirt: "#5c4632", path: "#c2a57a", path2: "#d2b68a", pathStone: "#8a7252",
    wall: "#6c523c", wallTop: "#9c7c58", leaf: "#4b6634", flower: "#ffab40", flower2: "#ffe082", shroom: "#ffb74d", glowLeaf: "#ffd180",
    treeP: 0.07, bushP: 0.14, shroomP: 0.18,
    wx: { col: "#f0c888", col2: "#ffaa5c", rate: 28, vy: -4, vx: 46, vz: 20, size: 2.0, glow: 1.5 }
  },
};
let worldGrp = null, builtMapId = "", torchPoints = [], decorByCell = new Map(), portalGlows = [], keepPos = { x: W / 2, z: H / 2 }, keepGlow = null;
const rigGeoCache = new Map();
function clearWorld() {
  if (worldGrp) { worldGrp.traverse(o => { if (o.geometry && !o.userData.shared) o.geometry.dispose(); }); scene.remove(worldGrp); }
  worldGrp = null; torchPoints = []; decorByCell = new Map(); portalGlows = []; keepGlow = null;
}
function buildWorld(map) {
  clearWorld();
  worldGrp = new THREE.Group(); scene.add(worldGrp);
  const th = THEMES[map.id] || THEMES.canyon, seed = map.seed;
  const S = new VoxBuilder(), Gv = new VoxBuilder(); S.seed = seed;
  // 地块
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const cx = (c + 0.5) * CELL, cz = (r + 0.5) * CELL, h = hash2(c, r, seed);
    if (G.grid[r][c] === 1) {
      S.box(cx, -8, cz, CELL, 8, CELL, darken(th.path, 0.25), { top: h > 0.5 ? th.path : th.path2, j: 0.08 });
      for (let i = 0; i < 3; i++) { const hx = hash2(c * 3 + i, r, seed + 2), hz = hash2(c, r * 3 + i, seed + 3); S.box(cx - 18 + hx * 36, -3.5, cz - 18 + hz * 36, 5 + hx * 5, 0.9, 5 + hz * 5, th.pathStone, { j: 0.12 }); }
    } else {
      S.box(cx, -6, cz, CELL, 12, CELL, th.dirt, { top: h > 0.5 ? th.grass : th.grass2, j: 0.08 });
      if (h > 0.72 && G.grid[r][c] === 0) { const hx = hash2(c, r, seed + 9); S.box(cx - 14 + hx * 28, 1, cz - 14 + hash2(r, c, seed + 9) * 28, 3, 2, 3, lighten(th.grass, 0.22)); }
    }
  }
  // 悬浮岛多层岩层底部（参考烬望台地层切片）
  S.box(W / 2, -26, H / 2, W - 6, 28, H - 6, "#262832", { j: 0.12 });
  S.box(W / 2, -48, H / 2, W - 26, 22, H - 26, "#1b1d26", { j: 0.14 });
  for (let i = 0; i < 30; i++) { const hx = hash2(i, 1, seed + 5), hz = hash2(i, 2, seed + 5), hs = hash2(i, 3, seed + 5); S.box(30 + hx * (W - 60), -62 - hs * 26, 30 + hz * (H - 60), 12 + hs * 16, 24 + hs * 42, 12 + hs * 16, "#1a1c24", { j: 0.12 }); }
  // 围墙（路径出入口留缺口，烬痕裂谷增加熔岩裂隙）
  const edgeGap = new Set();
  for (const { ground } of G.paths) { for (const k of ground.cells) { const [c, r] = k.split(",").map(Number); if (c === 0) edgeGap.add((-1) + "," + r); if (c === COLS - 1) edgeGap.add(COLS + "," + r); if (r === 0) edgeGap.add(c + "," + (-1)); if (r === ROWS - 1) edgeGap.add(c + "," + ROWS); } }
  for (let r = -1; r <= ROWS; r++) for (let c = -1; c <= COLS; c++) {
    if (r >= 0 && r < ROWS && c >= 0 && c < COLS) continue;
    if (edgeGap.has(c + "," + r)) { S.box((c + 0.5) * CELL, -8, (r + 0.5) * CELL, CELL, 8, CELL, darken(th.path, 0.3), { top: th.path }); continue; }
    const hh = hash2(c + 3, r + 3, seed + 11), wh = 18 + hh * 36;
    S.box((c + 0.5) * CELL, wh / 2 - 12, (r + 0.5) * CELL, CELL, wh + 12, CELL, th.wall, { top: th.wallTop, j: 0.14 });
    if (hh > 0.58) S.box((c + 0.5) * CELL + (hh - 0.8) * 20, wh + 4, (r + 0.5) * CELL + (hash2(r, c, seed + 12) - 0.5) * 20, 10, 9, 10, th.wall, { top: th.wallTop, j: 0.1 });
    if (th.lavaRim && hh > 0.72) Gv.box((c + 0.5) * CELL, -4, (r + 0.5) * CELL, CELL * 0.5, 4, CELL * 0.5, "#ff6a22");
  }
  const groundMesh = new THREE.Mesh(geoFrom(S.build()), MAT_SOLID); groundMesh.receiveShadow = true; groundMesh.castShadow = true; worldGrp.add(groundMesh);
  if (!Gv.empty) { const lavaMesh = new THREE.Mesh(geoFrom(Gv.build()), MAT_GLOW); worldGrp.add(lavaMesh); }
  // 岛底薄雾微光层
  const mistMat = addMat(th.lavaRim ? "#ff5520" : (th.skyTint || "#243458"), th.lavaRim ? 0.14 : 0.1);
  const mistPlane = new THREE.Mesh(new THREE.PlaneGeometry(W * 1.45, H * 1.45).rotateX(-Math.PI / 2), mistMat);
  mistPlane.position.set(W / 2, -22, H / 2); worldGrp.add(mistPlane);
  // 装饰
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const cx = (c + 0.5) * CELL, cz = (r + 0.5) * CELL, h = hash2(c, r, seed + 7), key = c + "," + r;
    let m = null;
    if (G.grid[r][c] === 2) m = rockModel(c * 31 + r);
    else if (G.grid[r][c] === 0) {
      if (h < th.treeP) m = treeModel(c * 17 + r, th);
      else if (h < th.bushP) m = bushModel(c * 13 + r, th);
      else if (h < th.shroomP) m = mushroomModel(c * 7 + r, th);
    }
    if (!m) continue;
    const grp = voxGroup(m, true); grp.position.set(cx + (hash2(r, c, seed + 8) - 0.5) * 12, 0, cz + (hash2(c, r, seed + 8) - 0.5) * 12); grp.rotation.y = h * TAU;
    worldGrp.add(grp); decorByCell.set(key, grp);
  }
  // 传送门 / 要塞 + 主烽火台
  for (const { ground } of G.paths) {
    const a = ground.pts[0], b = ground.pts[1], ang = Math.atan2(b.y - a.y, b.x - a.x);
    const pg = voxGroup(portalModel(), true); pg.position.set(a.x - Math.cos(ang) * CELL * 0.75, 0, a.y - Math.sin(ang) * CELL * 0.75); pg.rotation.y = -ang; worldGrp.add(pg);
    const halo = mkSprite("#9c6bff", 95, 0.6); halo.position.set(pg.position.x, 22, pg.position.z); worldGrp.add(halo); portalGlows.push({ sprite: halo, x: pg.position.x, z: pg.position.z });
  }
  const g0 = G.paths[0].ground, pe = g0.pts[g0.pts.length - 1], pp = g0.pts[g0.pts.length - 2], eang = Math.atan2(pe.y - pp.y, pe.x - pp.x);
  const keep = voxGroup(keepModel(), true); keep.position.set(pe.x + Math.cos(eang) * CELL * 0.55, 0, pe.y + Math.sin(eang) * CELL * 0.55); keep.rotation.y = -eang; worldGrp.add(keep);
  keepPos = { x: keep.position.x, z: keep.position.z };
  keepGlow = mkSprite("#ff9e42", 110, 0.75); keepGlow.position.set(keepPos.x, 54, keepPos.z); worldGrp.add(keepGlow);
  // 火把：沿路径每隔几格放在路边
  const torchM = torchModel(); let tg = null;
  for (const { ground } of G.paths) {
    for (let d = CELL * 1.8; d < ground.total - CELL * 1.4; d += CELL * 3.8) {
      const p = pathPos(ground, d), px = -Math.sin(p.ang), pz = Math.cos(p.ang);
      for (const sd of [-1, 1]) {
        const tx = p.x + px * sd * CELL * 0.72, tz = p.y + pz * sd * CELL * 0.72;
        const c = Math.floor(tx / CELL), r = Math.floor(tz / CELL);
        if (c < 0 || r < 0 || c >= COLS || r >= ROWS || G.grid[r][c] === 1) continue;
        if (torchPoints.some(t => dist(t.x, t.z, tx, tz) < CELL * 2.3)) continue;
        tg = voxGroup(torchM, false); tg.position.set(tx, 0, tz); worldGrp.add(tg);
        const sp = mkSprite("#ffaa44", 42, 0.78); sp.position.set(tx, 23, tz); worldGrp.add(sp);
        torchPoints.push({ x: tx, z: tz, sprite: sp, seed: torchPoints.length });
        break;
      }
    }
  }
  // 阴影相机覆盖整张地图
  const cx = W / 2, cz = H / 2, R = Math.max(W, H) * 0.65;
  sun.position.set(cx - 560, 960, cz + 420); sun.target.position.set(cx, 0, cz);
  sun.shadow.camera.left = -R; sun.shadow.camera.right = R; sun.shadow.camera.top = R; sun.shadow.camera.bottom = -R; sun.shadow.camera.updateProjectionMatrix();
  rim.position.set(cx + 700, 520, cz - 820); rim.target.position.set(cx, 0, cz);
  builtMapId = map.id;
}
function syncWorld() {
  const map = G.scene === "menu" ? MAPS[G.mapIdx] : G.map;
  if (!map) return;
  if (map.id !== builtMapId || !worldGrp) { if (G.scene === "menu") buildMap(map); buildWorld(map); }
}
function syncTorches(dt) {
  const n = Math.min(TORCH_LIGHTS.length, torchPoints.length), stride = torchPoints.length / Math.max(1, n);
  for (let i = 0; i < TORCH_LIGHTS.length; i++) {
    const L = TORCH_LIGHTS[i], tp = torchPoints[Math.floor(i * stride)];
    if (i >= n || !tp) { L.intensity = 0; continue; }
    const fl = 0.84 + 0.16 * Math.sin(animT * 10 + tp.seed * 2.3) + 0.08 * Math.sin(animT * 21 + tp.seed);
    L.position.set(tp.x, 28, tp.z); L.intensity = envCur.torch * 13500 * fl;
  }
  for (const tp of torchPoints) {
    tp.sprite.material.opacity = (0.55 + 0.25 * envCur.torch) * (0.85 + 0.15 * Math.sin(animT * 13 + tp.seed));
    if (Math.random() < dt * 2.4) emit({ x: tp.x + rand(-2, 2), y: 24, z: tp.z + rand(-2, 2), vx: rand(-6, 8), vy: rand(16, 30), vz: rand(-6, 6), life: rand(0.6, 1.1), size: 1.5, col: "#ffaa44", glow: 2.0, grav: -12, drag: 0.96 });
  }
  // 要塞主烽火：脉动暖光 + 上升余烬，烽火鼓舞时金光大盛
  const od = G.overdrive > 0 ? 1 : 0;
  const bfl = 0.88 + 0.12 * Math.sin(animT * 9) + 0.06 * Math.sin(animT * 23);
  beaconLight.position.set(keepPos.x, 62, keepPos.z);
  beaconLight.color.set(od ? "#ffe066" : "#ff943a");
  beaconLight.intensity = (od ? 75000 : 32000) * bfl;
  if (keepGlow) {
    keepGlow.material.color.set(od ? "#ffe580" : "#ff9e42");
    keepGlow.scale.setScalar((od ? 180 : 110) * bfl);
    keepGlow.material.opacity = od ? 0.92 : 0.72;
  }
  if (Math.random() < dt * (od ? 32 : 12)) {
    emit({ x: keepPos.x + rand(-10, 10), y: 52, z: keepPos.z + rand(-10, 10), vx: rand(-14, 18), vy: rand(26, od ? 72 : 48), vz: rand(-14, 14), life: rand(0.9, 1.7), size: od ? 3.2 : 2.1, col: Math.random() < 0.45 ? "#ffe290" : "#ff8a3c", glow: 2.2, grav: -15, drag: 0.97 });
  }
  // 地貌环境天气粒子（灰烬 / 雪花 / 熔岩火星 / 萤火虫 / 暮色沙尘）
  const map = G.scene === "menu" ? MAPS[G.mapIdx] : G.map;
  const th = THEMES[(map && map.id) || "canyon"] || THEMES.canyon;
  if (th.wx && Math.random() < dt * th.wx.rate) {
    const w = th.wx;
    emit({
      x: rand(-60, W + 60), y: w.vy < 0 ? rand(180, 290) : rand(8, 120), z: rand(-60, H + 60),
      vx: w.vx + rand(-12, 12), vy: w.vy + rand(-8, 8), vz: w.vz + rand(-12, 12),
      life: rand(2.2, 4.2), size: w.size * rand(0.7, 1.3),
      col: Math.random() < 0.65 ? w.col : w.col2, glow: w.glow, grav: 0, drag: 0.995, shrink: 0.4
    });
  }
  for (const pg of portalGlows) { pg.sprite.material.opacity = 0.45 + 0.15 * Math.sin(animT * 3 + pg.x); if (Math.random() < dt * 14) emit({ x: pg.x + rand(-10, 10), y: 6 + rand(30), z: pg.z + rand(-10, 10), vy: rand(10, 30), life: rand(0.8, 1.6), size: 2, col: "#b388ff", glow: 1.6, grav: -10, drag: 0.98 }); }
  // 动态闪光
  for (let i = dynLights.length - 1; i >= 0; i--) { const l = dynLights[i]; l.life -= dt; if (l.life <= 0) dynLights.splice(i, 1); }
  for (let i = 0; i < FLASH_LIGHTS.length; i++) {
    const L = FLASH_LIGHTS[i], l = dynLights[dynLights.length - 1 - i];
    if (!l) { L.intensity = 0; continue; }
    L.position.set(l.x, l.y, l.z); L.color.set(l.col); L.distance = l.d; L.intensity = l.i * 22000 * (l.life / l.max);
  }
}

// =====================================================================
//  炮塔
// =====================================================================
const towerRecs = new Map(), droneModelCache = new Map();
function makeTowerRec(t) {
  const m = towerModel(t.def, t.level);
  const root = new THREE.Group(); root.position.set(t.x, 0, t.y); root.scale.setScalar(1.12);
  const base = voxGroup(m.base, true); root.add(base);
  let head = null, headInner = null, muzzle = null;
  if (m.head) {
    head = new THREE.Group(); head.position.y = m.head.y;
    headInner = voxGroup(m.head, true); head.add(headInner); root.add(head);
    if (m.anim === "gun") { muzzle = mkSprite(t.def.color, 26, 0.9); muzzle.position.set(6 + t.def.look.len * 1.1, 5, 0); muzzle.visible = false; head.add(muzzle); }
  }
  const stun = new THREE.Mesh(cubeGeo, addMat("#b388ff", 0.5)); stun.scale.set(10, 10, 10); stun.position.y = 46; stun.visible = false; root.add(stun);
  const buff = mkSprite("#64ffda", 14, 0.9); buff.position.set(16, 30, -16); buff.visible = false; root.add(buff);
  scene.add(root);
  const key = t.c + "," + t.r, dec = decorByCell.get(key); if (dec) dec.visible = false;
  return { root, base, head, headInner, muzzle, stun, buff, level: t.level, anim: m.anim, headY: m.head ? m.head.y : 0, drones: [], def: t.def, key };
}
function disposeTowerRec(rec, restoreDecor) {
  disposeGroup(rec.root); for (const d of rec.drones) disposeGroup(d);
  if (restoreDecor) { const dec = decorByCell.get(rec.key); if (dec) dec.visible = true; }
}
function syncTowers(dt) {
  for (const t of G.towers) {
    let rec = towerRecs.get(t);
    if (!rec || rec.level !== t.level) {
      if (rec) disposeTowerRec(rec, false);
      rec = makeTowerRec(t); towerRecs.set(t, rec);
      if (t.level > 1) burst(t.x, 20, t.y, "#ffe066", 24, 90, { glow: 1.8, grav: 60, life: 0.8 });
    }
    const firing = t.flash > 0;
    if (rec.head) {
      switch (rec.anim) {
        case "gun": rec.head.rotation.y = -t.ang; rec.headInner.position.x = firing ? -2.5 : 0; rec.muzzle.visible = t.flash > 0.04; if (rec.muzzle.visible) rec.muzzle.scale.setScalar(8 + t.flash * 70); break;
        case "orb": rec.head.position.y = rec.headY + Math.sin(animT * 3 + t.anim) * 2; rec.head.rotation.y = animT * 0.8 + t.anim; break;
        case "crystal": rec.head.position.y = rec.headY + Math.sin(animT * 2.5 + t.anim) * 2.5; rec.head.rotation.y = animT * 1.2; break;
        case "coil": { const s = 1 + 0.1 * Math.sin(animT * 7 + t.anim) + (firing ? 0.4 : 0); rec.head.scale.set(s, s, s); break; }
        case "piston": rec.head.position.y = rec.headY + (t.flash > 0 ? -7 : Math.sin(animT * 2 + t.anim) * 1.2); break;
        case "fan": rec.head.rotation.y += dt * (firing ? 18 : 3); break;
        case "dish": rec.head.rotation.y = animT * 1.3 + t.anim; break;
        case "drum": { const b = 1 + 0.08 * Math.max(0, Math.sin(animT * 6 + t.anim)); rec.head.scale.set(b, 1, b); break; }
        case "clock": rec.head.rotation.x = animT * 2; break;
        case "silo": { const open = t.cd < 0.6 || firing ? 1 : 0; rec.head.scale.z = 1 + open * 0.35; rec.head.position.y = rec.headY + open * 4; break; }
        case "vortex": rec.head.rotation.y = -animT * 4; if (Math.random() < dt * 10) emit({ x: t.x + rand(-26, 26), y: 14, z: t.y + rand(-26, 26), vy: 10, life: 0.6, size: 2, col: t.def.color, glow: 1.6, grav: -5 }); break;
      }
    }
    if (rec.anim === "forge" && Math.random() < dt * 8) emit({ x: t.x - 12 + rand(-3, 3), y: 24, z: t.y + rand(-3, 3), vy: rand(20, 40), life: 0.7, size: 1.8, col: "#ffb74d", glow: 1.8, grav: -20, drag: 0.96 });
    if (rec.anim === "mine" && Math.random() < dt * 2) emit({ x: t.x + rand(-6, 6), y: 22, z: t.y + rand(-6, 6), vy: 25, life: 0.9, size: 2, col: "#ffd84a", glow: 1.8, grav: 0 });
    if (rec.anim === "hive" && Math.random() < dt * 3) emit({ x: t.x + rand(-10, 10), y: 30, z: t.y + rand(-10, 10), vx: rand(-20, 20), vz: rand(-20, 20), life: 0.5, size: 1.5, col: "#ffeb3b", glow: 1.4, grav: 0 });
    rec.stun.visible = t.stun > 0; if (rec.stun.visible) { rec.stun.rotation.y += dt * 4; rec.stun.rotation.x += dt * 2.5; rec.stun.position.y = 46 + Math.sin(animT * 4) * 3; }
    rec.buff.visible = !!(t.buff.range || t.buff.rate || t.buff.dmg); if (rec.buff.visible) rec.buff.position.y = 30 + Math.sin(animT * 3 + t.anim) * 2;
    // 无人机
    while (rec.drones.length < t.drones.length) { const dm = voxGroup(droneModel(t.def.color), true); scene.add(dm); rec.drones.push(dm); }
    while (rec.drones.length > t.drones.length) disposeGroup(rec.drones.pop());
    t.drones.forEach((dr, i) => { const dm = rec.drones[i]; if (dr.x === undefined) return; dm.position.set(dr.x, 34 + Math.sin(animT * 5 + i) * 2, dr.y + 10); dm.rotation.y = -(dr.a + Math.PI / 2); });
  }
  for (const [t, rec] of towerRecs) if (!G.towers.includes(t)) { disposeTowerRec(rec, true); towerRecs.delete(t); burst(t.x, 12, t.y, "#ffd84a", 14, 70, { glow: 1.6 }); }
}

// =====================================================================
//  敌人
// =====================================================================
const enemyRecs = new Map();
function rigFor(def) {
  let r = rigGeoCache.get(def.id);
  if (r) return r;
  const rig = enemyRig(def);
  r = { anim: rig.anim, parts: rig.parts.map(p => ({ name: p.name, parent: p.parent, pos: p.pos, geoS: p.S.empty ? null : geoFrom(p.S.build()), geoG: p.G.empty ? null : geoFrom(p.G.build()) })) };
  let maxY = 0; for (const p of r.parts) { if (p.geoS) maxY = Math.max(maxY, p.geoS.boundingBox.max.y + (p.parent ? 12 : 0) + p.pos[1]); }
  r.height = Math.max(16, maxY);
  rigGeoCache.set(def.id, r);
  return r;
}
function makeEnemyRec(e) {
  const rig = rigFor(e.def), root = new THREE.Group(), nodes = {}, mat = MAT_SOLID.clone();
  for (const p of rig.parts) {
    const node = new THREE.Group(); node.position.set(p.pos[0], p.pos[1], p.pos[2]);
    if (p.geoS) { const m = new THREE.Mesh(p.geoS, mat); m.castShadow = true; m.userData.shared = true; node.add(m); }
    if (p.geoG) { const m = new THREE.Mesh(p.geoG, MAT_GLOW); m.userData.shared = true; node.add(m); }
    nodes[p.name] = node; (p.parent ? nodes[p.parent] : root).add(node);
  }
  // 体型：小怪略放大便于辨认，Boss 保持压倒性体量
  const scale = 1.25 * Math.pow(e.def.size / 12, 0.8); root.scale.setScalar(scale);
  const rec = { root, nodes, mat, anim: rig.anim, scale, height: rig.height * scale, extras: {} };
  if (e.def.boss) { const d = new THREE.Mesh(discGeo, addMat("#ff3d00", 0.35, { map: glowTex })); d.scale.setScalar(e.def.size * 1.6 / scale); d.position.y = 1.5 / scale; root.add(d); rec.extras.bossDisc = d; }
  scene.add(root);
  burst(e.x, 10, e.y, "#b388ff", 8, 50, { glow: 1.6, grav: -20 });
  return rec;
}
/** 按需创建的状态附加物：不需要时仅隐藏已存在的对象，返回 null */
function extra(rec, key, on, make) {
  let o = rec.extras[key];
  if (!on) { if (o) o.visible = false; return null; }
  if (!o) { o = make(); rec.root.add(o); rec.extras[key] = o; }
  o.visible = true;
  return o;
}
function animateEnemy(rec, e, dt) {
  const N = rec.nodes, moving = !(e.freeze > 0 || e.stun > 0), ph = e.d * 0.13 + e.wob, t = animT + e.wob;
  const sw = moving ? Math.sin(ph) : 0;
  switch (rec.anim) {
    case "walk": {
      if (N.legL) { N.legL.rotation.z = sw * 0.7; N.legR.rotation.z = -sw * 0.7; }
      const zombie = e.def.shape === "humanoid" || e.def.shape === "demon";
      if (N.armL) { N.armL.rotation.z = zombie ? 1.35 + sw * 0.25 : sw * 0.5; N.armR.rotation.z = zombie ? 1.35 - sw * 0.25 : 1.1; }
      if (N.head) { N.head.rotation.x = Math.sin(t * 2) * 0.05; N.head.rotation.y = Math.sin(t * 1.3) * 0.15; }
      if (N.body) N.body.position.y = 12 + Math.abs(sw) * 0.6 * (e.def.shape === "golem" ? 0 : 1) + (e.def.shape === "golem" ? -2 : 0);
      break;
    }
    case "quad": {
      N.legFL.rotation.z = sw * 0.8; N.legBR.rotation.z = sw * 0.8; N.legFR.rotation.z = -sw * 0.8; N.legBL.rotation.z = -sw * 0.8;
      N.body.position.y = 9 + Math.abs(sw) * 0.8; N.tail.rotation.y = Math.sin(t * 9) * 0.35; N.head.rotation.z = Math.sin(t * 3) * 0.08;
      break;
    }
    case "slime": {
      const hop = moving ? Math.max(0, Math.sin(t * 5)) : 0, sq = 1 + (moving ? Math.sin(t * 5) * 0.12 : 0);
      N.body.scale.set(1 / Math.sqrt(sq), sq, 1 / Math.sqrt(sq)); N.body.position.y = hop * 5;
      break;
    }
    case "flap": {
      const f = Math.sin(t * 16) * 0.75; N.wingL.rotation.x = f; N.wingR.rotation.x = -f; N.body.position.y = 14 + Math.sin(t * 4) * 2;
      break;
    }
    case "hover": {
      N.body.position.y = 16 + Math.sin(t * 2.6) * 2.5; N.body.rotation.y = Math.sin(t * 1.2) * 0.1;
      N.armL.rotation.x = Math.sin(t * 2) * 0.2; N.armR.rotation.x = -Math.sin(t * 2) * 0.2;
      break;
    }
    case "spider": {
      let i = 0;
      for (const k in N) { if (!k.startsWith("leg")) continue; const sd = k.endsWith("L") ? -1 : 1, idx = +k[3]; N[k].rotation.x = moving ? Math.sin(ph * 1.6 + idx * 1.6 + (sd > 0 ? Math.PI : 0)) * 0.22 * sd : 0; i++; }
      N.body.position.y = 7 + Math.abs(sw) * 0.5;
      break;
    }
    case "dragon": {
      const f = Math.sin(t * 5.5) * 0.55; N.wingL.rotation.x = f; N.wingR.rotation.x = -f;
      N.tail.rotation.y = Math.sin(t * 3) * 0.25; N.head.rotation.z = Math.sin(t * 1.7) * 0.1; N.body.position.y = 16 + Math.sin(t * 5.5 + 1) * 1.5;
      break;
    }
  }
}
function syncEnemies(dt) {
  for (const e of G.enemies) {
    let rec = enemyRecs.get(e);
    if (!rec) { rec = makeEnemyRec(e); enemyRecs.set(e, rec); }
    const hover = e.flying ? 26 + Math.sin(animT * 3 + e.wob) * 3 : 0;
    rec.root.position.set(e.x, hover, e.y); rec.root.rotation.y = -e.ang;
    animateEnemy(rec, e, dt);
    // 材质：受击闪白 / 状态着色 / 相位半透明
    const m = rec.mat, fl = e.flash > 0 ? 1.4 : 0;
    let er = fl, eg = fl, eb = fl;
    if (e.freeze > 0) { er += 0.15; eg += 0.4; eb += 0.7; } else if (e.slowT > 0) { eg += 0.12; eb += 0.3; }
    if (e.poisonT > 0) { eg += 0.35; }
    if (e.burnT > 0) { er += 0.4; eg += 0.15; }
    m.emissive.setRGB(er, eg, eb);
    if (e.phased) { m.transparent = true; m.opacity = 0.28; } else if (m.transparent) { m.transparent = false; m.opacity = 1; m.needsUpdate = true; }
    // 附加视觉
    const sc = rec.scale, hgt = rec.height / sc;
    extra(rec, "ice", e.freeze > 0, () => { const b = new THREE.Mesh(cubeGeo, new THREE.MeshStandardMaterial({ color: 0x9fdcff, transparent: true, opacity: 0.55, roughness: 0.2, metalness: 0.1 })); b.scale.set(18, hgt + 6, 18); b.position.y = (hgt + 6) / 2 - 2; return b; });
    const shield = extra(rec, "shield", e.shield > 0, () => { const s = new THREE.Mesh(sphereGeo, addMat("#80d8ff", 0.35)); s.scale.setScalar(hgt * 0.75); s.position.y = hgt * 0.5; return s; });
    if (shield) { shield.material.opacity = 0.2 + 0.3 * (e.shield / e.maxShield) + 0.08 * Math.sin(animT * 6); shield.rotation.y = animT; }
    extra(rec, "curse", !!e.curse, () => { const d = new THREE.Mesh(discGeo, addMat("#b06cf0", 0.45, { map: glowTex })); d.scale.setScalar(16); d.position.y = 1.2; return d; });
    const stars = extra(rec, "stars", e.stun > 0, () => { const g = new THREE.Group(); for (let i = 0; i < 3; i++) { const s = mkSprite("#ffeb3b", 7); s.userData.i = i; g.add(s); } g.position.y = hgt + 4; return g; });
    if (stars) for (const s of stars.children) { const a = animT * 6 + s.userData.i * 2.1; s.position.set(Math.cos(a) * 8, Math.sin(a * 2) * 1.5, Math.sin(a) * 8); }
    if (e.burnT > 0 && Math.random() < dt * 18) emit({ x: e.x + rand(-6, 6) * sc, y: hover + rand(4, hgt) * sc, z: e.y + rand(-6, 6) * sc, vy: rand(30, 60), life: 0.5, size: 2.5 * sc, col: Math.random() < 0.5 ? "#ffeb3b" : "#ff5722", glow: 1.8, grav: -40, drag: 0.95 });
    if (e.poisonT > 0 && Math.random() < dt * 8) emit({ x: e.x + rand(-6, 6) * sc, y: hover + rand(4, hgt) * sc, z: e.y + rand(-6, 6) * sc, vy: rand(10, 25), life: 0.8, size: 2 * sc, col: "#76ff03", glow: 1.5, grav: -10 });
    if (e.slowT > 0 && Math.random() < dt * 5) emit({ x: e.x + rand(-8, 8) * sc, y: hover + rand(2, hgt) * sc, z: e.y + rand(-8, 8) * sc, vy: -5, life: 0.7, size: 1.5, col: "#b3e5fc", glow: 1.5, grav: 20 });
    if (rec.extras.bossDisc) rec.extras.bossDisc.material.opacity = 0.25 + 0.15 * Math.sin(animT * 4);
  }
  for (const [e, rec] of enemyRecs) {
    if (!G.enemies.includes(e)) {
      if (e.def.boss && e.hp <= 0) { burst(e.x, 20, e.y, e.def.color, 90, 260, { glow: 1.4, size: 6, life: 1.4 }); flashLight(e.x, e.y, e.def.color, 3, 700, 1.2, 40); screenFlash = Math.max(screenFlash, 0.5); }
      disposeGroup(rec.root); rec.mat.dispose(); for (const k in rec.extras) { const o = rec.extras[k]; if (o.material && !o.userData.shared) o.material.dispose && o.material.dispose(); }
      enemyRecs.delete(e);
    }
  }
}

// =====================================================================
//  弹道 / 光束 / 特效
// =====================================================================
const projRecs = new Map(), beamRecs = new Map(), fxRecs = new Map(), fxSeen = new WeakSet();
function makeProjRec(p) {
  let obj;
  if (p.kind === "homing") { obj = voxGroup(missileModel(p.color, p.def.id === "silo"), false); }
  else if (p.kind === "arc") { const big = p.def.id === "nuke"; obj = new THREE.Group(); const body = new THREE.Mesh(cubeGeo, new THREE.MeshStandardMaterial({ color: big ? 0xdff7e3 : 0x333a44, roughness: 0.6 })); body.scale.setScalar(big ? 11 : 6); obj.add(body); if (big) { const s = mkSprite("#ff5252", 30, 0.8); obj.add(s); } }
  else if (p.pierce) { obj = new THREE.Group(); const b = new THREE.Mesh(cubeGeo, addMat(p.color, 1)); b.scale.set(20, 2.5, 2.5); obj.add(b); obj.add(mkSprite(p.color, 14, 0.8)); }
  else if (p.s.splash) { obj = new THREE.Group(); const b = new THREE.Mesh(cubeGeo, new THREE.MeshStandardMaterial({ color: 0x2b2f36, roughness: 0.5 })); b.scale.setScalar(5.5); obj.add(b); obj.add(mkSprite(p.color, 16, 0.7)); }
  else { obj = new THREE.Group(); const b = new THREE.Mesh(cubeGeo, addMat(p.color, 1)); b.scale.set(6, 2.2, 2.2); obj.add(b); obj.add(mkSprite(p.color, 12, 0.9)); }
  scene.add(obj);
  return obj;
}
function syncProjs(dt) {
  for (const p of G.projs) {
    let obj = projRecs.get(p);
    if (!obj) { obj = makeProjRec(p); projRecs.set(p, obj); }
    const h = p.kind === "arc" ? 10 + p.z : 19;
    obj.position.set(p.x, h, p.y);
    if (p.kind === "arc") { obj.rotation.x += dt * 4; obj.rotation.y += dt * 3; if (p.def.id === "nuke" && Math.random() < dt * 40) emit({ x: p.x, y: h, z: p.y, life: 0.6, size: 4, col: "#cfd8dc", glow: 0.9, grav: -10, drag: 0.95 }); }
    else { obj.rotation.y = -Math.atan2(p.vy, p.vx); if (p.kind === "homing") { obj.rotation.z = 0; if (Math.random() < dt * 60) emit({ x: p.x, y: h, z: p.y, vx: -p.vx * 0.05, vz: -p.vy * 0.05, life: 0.5, size: p.def.id === "silo" ? 4 : 2.5, col: Math.random() < 0.3 ? "#ffab40" : "#9e9e9e", glow: 1.1, grav: -15, drag: 0.93 }); } }
  }
  for (const [p, obj] of projRecs) if (!G.projs.includes(p)) { disposeGroup(obj); projRecs.delete(p); }
}
function syncBeams() {
  for (const t of G.towers) {
    const b = t.beam && !t.beam.dead ? t.beam : null;
    let rec = beamRecs.get(t);
    if (!b) { if (rec) { rec.beam.visible = false; rec.core.visible = false; rec.hit.visible = false; } continue; }
    if (!rec) {
      rec = { beam: new THREE.Mesh(beamGeo, addMat(t.def.color, 0.55, { map: beamTex })), core: new THREE.Mesh(beamGeo, addMat("#ffffff", 0.9, { map: beamTex })), hit: mkSprite(t.def.color, 30, 0.9) };
      scene.add(rec.beam, rec.core, rec.hit); beamRecs.set(t, rec);
    }
    rec.beam.visible = rec.core.visible = rec.hit.visible = true;
    const sx = t.x + Math.cos(t.ang) * 22, sz = t.y + Math.sin(t.ang) * 22, er = enemyRecs.get(b), ey = (er ? er.height * 0.5 : 10) + (b.flying ? 26 : 0);
    placeBeam(rec.beam, sx, 19, sz, b.x, ey, b.y, 3 + t.ramp * 2.5);
    placeBeam(rec.core, sx, 19, sz, b.x, ey, b.y, 0.8 + t.ramp * 0.8);
    rec.hit.position.set(b.x, ey, b.y); rec.hit.scale.setScalar(9 + t.ramp * 5 + Math.sin(animT * 30) * 1.5);
    if (Math.random() < 0.6) emit({ x: b.x + rand(-4, 4), y: ey, z: b.y + rand(-4, 4), vx: rand(-40, 40), vy: rand(20, 60), vz: rand(-40, 40), life: 0.35, size: 1.8, col: t.def.color, glow: 1.8, grav: 150 });
  }
  for (const [t, rec] of beamRecs) if (!G.towers.includes(t)) { scene.remove(rec.beam, rec.core, rec.hit); beamRecs.delete(t); }
}
function enemyTopY(x, z) { for (const [e, r] of enemyRecs) if (Math.abs(e.x - x) < 1 && Math.abs(e.y - z) < 1) return r.height * 0.55 + (e.flying ? 26 : 0); return 12; }
/** 首次出现的特效：发射粒子 / 创建需要逐帧更新的对象 */
function onFxStart(f) {
  switch (f.kind) {
    case "burst": burst(f.x, 12, f.y, f.color, Math.min(40, (f.n || 8) * 1.3), f.r > 20 ? 220 : 110, { glow: 1.4, size: f.r > 20 ? 5 : 2.5, life: f.r > 20 ? 1 : 0.55 }); return null;
    case "boom": {
      const big = f.big;
      burst(f.x, 8, f.y, "#ffab40", big ? 70 : 22, big ? 420 : 200, { glow: 2.0, size: big ? 7 : 3.5, life: big ? 1.2 : 0.6, grav: 160 });
      burst(f.x, 8, f.y, "#ffee58", big ? 30 : 10, big ? 300 : 150, { glow: 2.2, size: big ? 5 : 2.5, life: 0.4 });
      for (let i = 0; i < (big ? 40 : 10); i++) emit({ x: f.x + rand(-10, 10), y: 10 + rand(10), z: f.y + rand(-10, 10), vx: rand(-40, 40), vy: rand(40, big ? 220 : 110), vz: rand(-40, 40), life: rand(1, big ? 2.6 : 1.4), size: big ? rand(8, 16) : rand(4, 8), col: "#5a5a60", glow: 0.9, grav: -25, drag: 0.94, shrink: 0 });
      flashLight(f.x, f.y, big ? "#ffffff" : "#ffab40", big ? 6 : 2.2, big ? 900 : 380, big ? 1.0 : 0.35);
      if (big) screenFlash = 1;
      const grp = new THREE.Group();
      const ring = new THREE.Mesh(ringGeo, addMat("#ffcc80", 0.9)); ring.position.y = 1.5; grp.add(ring);
      const shell = new THREE.Mesh(sphereGeo, addMat(big ? "#fff3e0" : "#ff9100", 0.7)); shell.position.y = 10; grp.add(shell);
      grp.position.set(f.x, 0, f.y); scene.add(grp);
      return { grp, ring, shell, r: f.r, big };
    }
    case "ring": {
      const ring = new THREE.Mesh(ringGeo, addMat(f.color, 0.9)); ring.position.set(f.x, 1.6, f.y); scene.add(ring);
      return { grp: ring, ring };
    }
    case "lightning": {
      const n = (f.pts.length - 1) * 4 + 1, pos = new Float32Array(n * 3);
      const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      const grp = new THREE.Group();
      grp.add(new THREE.Line(geo, new THREE.LineBasicMaterial({ color: new THREE.Color(f.color).multiplyScalar(2), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })));
      for (let i = 1; i < f.pts.length; i++) { const s = mkSprite("#ffffff", 20, 0.9); s.position.set(f.pts[i].x, enemyTopY(f.pts[i].x, f.pts[i].y), f.pts[i].y); grp.add(s); burst(f.pts[i].x, 16, f.pts[i].y, f.color, 6, 90, { glow: 2, size: 1.8, life: 0.3 }); }
      scene.add(grp);
      return { grp, geo, n };
    }
    case "beamline": {
      const grp = new THREE.Group();
      const b = new THREE.Mesh(beamGeo, addMat(f.color, 0.7, { map: beamTex })), c = new THREE.Mesh(beamGeo, addMat("#ffffff", 0.9, { map: beamTex }));
      const ty = enemyTopY(f.x2, f.y2), sy = 20;
      placeBeam(b, f.x, sy, f.y, f.x2, ty, f.y2, f.w * 1.3 + 1); placeBeam(c, f.x, sy, f.y, f.x2, ty, f.y2, Math.max(0.6, f.w * 0.4));
      grp.add(b, c); const hit = mkSprite(f.color, 8 + f.w * 2.5, 1); hit.position.set(f.x2, ty, f.y2); grp.add(hit);
      scene.add(grp);
      burst(f.x2, ty, f.y2, f.color, 6, 100, { glow: 2, size: 2, life: 0.35 });
      return { grp, b, c, hit };
    }
    case "flame": {
      for (let i = 0; i < 14; i++) { const a = f.ang + rand(-0.55, 0.55), sp = rand(120, 260) * (f.range / 115); emit({ x: f.x + Math.cos(f.ang) * 18, y: 19 + rand(-2, 2), z: f.y + Math.sin(f.ang) * 18, vx: Math.cos(a) * sp, vy: rand(5, 30), vz: Math.sin(a) * sp, life: rand(0.3, 0.55), size: rand(3, 6), col: Math.random() < 0.4 ? "#ffeb3b" : Math.random() < 0.6 ? "#ff9800" : "#f4511e", glow: 2, grav: -60, drag: 0.9, shrink: 0 }); }
      return null;
    }
    case "heal": for (let i = 0; i < 6; i++) emit({ x: f.x + rand(-8, 8), y: 8 + rand(8), z: f.y + rand(-8, 8), vy: rand(30, 60), life: 0.7, size: 2.5, col: "#69f0ae", glow: 1.8, grav: -10 }); return null;
    case "hex": {
      const grp = new THREE.Group();
      const ring = new THREE.Mesh(ringGeo, addMat("#ce93d8", 0.8)); ring.scale.setScalar(24); ring.position.y = 44; grp.add(ring);
      const ring2 = ring.clone(); ring2.rotation.x = 1.2; grp.add(ring2);
      grp.position.set(f.x, 0, f.y); scene.add(grp);
      return { grp, ring, ring2 };
    }
  }
  return null;
}
function syncFx(dt) {
  for (const f of G.fx) {
    if (!fxSeen.has(f)) { fxSeen.add(f); const rec = onFxStart(f); if (rec) fxRecs.set(f, rec); }
    const rec = fxRecs.get(f); if (!rec) continue;
    const k = f.t / f.life, a = 1 - k;
    switch (f.kind) {
      case "boom": { const r = rec.r * easeOut(k); rec.ring.scale.setScalar(Math.max(0.01, r)); rec.ring.material.opacity = a * 0.9; const sr = rec.r * (0.3 + 0.7 * easeOut(k)) * (rec.big ? 0.9 : 0.7); rec.shell.scale.setScalar(sr); rec.shell.position.y = 10 + (rec.big ? k * 60 : 0); rec.shell.material.opacity = a * a * 0.7; break; }
      case "ring": rec.ring.scale.setScalar(Math.max(0.01, lerp(f.r, f.r2, easeOut(k)))); rec.ring.material.opacity = a; break;
      case "lightning": {
        const pos = rec.geo.attributes.position.array; let i = 0;
        for (let s = 0; s < f.pts.length - 1; s++) {
          const A = f.pts[s], B = f.pts[s + 1], ay = s === 0 ? 40 : enemyTopY(A.x, A.y), by = enemyTopY(B.x, B.y);
          for (let q = 0; q < 4; q++) { const tq = q / 4, jx = q ? rand(-7, 7) : 0, jy = q ? rand(-7, 7) : 0; pos[i++] = lerp(A.x, B.x, tq) + jx; pos[i++] = lerp(ay, by, tq) + jy; pos[i++] = lerp(A.y, B.y, tq) + jx; }
        }
        const L = f.pts[f.pts.length - 1]; pos[i++] = L.x; pos[i++] = enemyTopY(L.x, L.y); pos[i++] = L.y;
        rec.geo.attributes.position.needsUpdate = true; rec.grp.children[0].material.opacity = a;
        for (let c = 1; c < rec.grp.children.length; c++) rec.grp.children[c].material.opacity = a;
        break;
      }
      case "beamline": rec.b.material.opacity = a * 0.7; rec.c.material.opacity = a; rec.hit.material.opacity = a; break;
      case "hex": rec.ring.rotation.y += dt * 3; rec.ring2.rotation.z += dt * 2; break;
    }
  }
  for (const [f, rec] of fxRecs) if (!G.fx.includes(f)) { rec.grp.traverse(o => { if (o.material && o.material.dispose) o.material.dispose(); }); if (rec.geo) rec.geo.dispose(); scene.remove(rec.grp); fxRecs.delete(f); }
}

// =====================================================================
//  建造预览 / 选中 / 范围 / 秘术准星 / 陨星 / 鎏金晶核 / 集火光柱
// =====================================================================
const cellHi = new THREE.Mesh(new THREE.PlaneGeometry(46, 46).rotateX(-Math.PI / 2), addMat("#e8b04a", 0.35)); cellHi.position.y = 0.8; cellHi.visible = false; scene.add(cellHi);
const rangeDisc = new THREE.Mesh(discGeo, addMat("#ffffff", 0.08)); rangeDisc.position.y = 0.6; rangeDisc.visible = false; scene.add(rangeDisc);
const rangeRing = new THREE.Mesh(ringGeo, addMat("#ffffff", 0.65)); rangeRing.position.y = 1; rangeRing.visible = false; scene.add(rangeRing);
const minRing = new THREE.Mesh(discGeo, addMat("#ff5252", 0.15)); minRing.position.y = 0.7; minRing.visible = false; scene.add(minRing);
const selBox = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(46, 44, 46)), new THREE.LineBasicMaterial({ color: 0xffe2a0, transparent: true, opacity: 0.9 })); selBox.visible = false; scene.add(selBox);
const markRing = new THREE.Mesh(ringGeo, addMat("#ffe066", 0.95)); markRing.position.y = 1.6; markRing.visible = false; scene.add(markRing);
const markBeam = new THREE.Mesh(beamGeo, addMat("#ffd54f", 0.32, { map: beamTex })); markBeam.visible = false; scene.add(markBeam);
const orbGeo = new THREE.OctahedronGeometry(7, 0);
const orbRecs = new Map(), meteorRecs = new Map();
let ghostRec = null, ghostId = "";

function showRange(x, z, r, col, minR) {
  rangeDisc.visible = rangeRing.visible = true;
  rangeDisc.position.x = rangeRing.position.x = x; rangeDisc.position.z = rangeRing.position.z = z;
  rangeDisc.scale.setScalar(r); rangeRing.scale.setScalar(r); rangeDisc.material.color.set(col); rangeRing.material.color.set(col);
  minRing.visible = !!minR; if (minR) { minRing.position.set(x, 0.7, z); minRing.scale.setScalar(minR); }
}
function syncOrbs(dt) {
  for (const o of G.orbs) {
    let rec = orbRecs.get(o);
    if (!rec) {
      const grp = new THREE.Group();
      const crystal = new THREE.Mesh(orbGeo, new THREE.MeshBasicMaterial({ color: 0xffe280 }));
      const halo = mkSprite("#ffaa33", 28, 0.85);
      grp.add(crystal, halo); scene.add(grp);
      rec = { grp, crystal, halo }; orbRecs.set(o, rec);
    }
    const pulse = 1 + 0.18 * Math.sin(animT * 7 + o.x);
    rec.grp.position.set(o.x, 14 + Math.sin(animT * 4 + o.y) * 4, o.y);
    rec.crystal.rotation.y += dt * 3.5; rec.crystal.rotation.x += dt * 2.1;
    rec.halo.scale.setScalar(26 * pulse);
    if (Math.random() < dt * 6) emit({ x: o.x + rand(-4, 4), y: 14, z: o.y + rand(-4, 4), vy: rand(12, 26), life: 0.45, size: 1.8, col: "#ffe066", glow: 2.0, grav: -10 });
  }
  for (const [o, rec] of orbRecs) if (!G.orbs.includes(o)) { scene.remove(rec.grp); rec.crystal.material.dispose(); orbRecs.delete(o); }
}
function syncMeteors(dt) {
  for (const m of G.meteors) {
    let rec = meteorRecs.get(m);
    if (!rec) {
      const grp = new THREE.Group();
      const core = new THREE.Mesh(sphereGeo, new THREE.MeshBasicMaterial({ color: 0xfff0b0 })); core.scale.setScalar(13);
      const glow = mkSprite("#ff6a22", 78, 0.95);
      grp.add(core, glow); scene.add(grp);
      rec = { grp, core, glow }; meteorRecs.set(m, rec);
    }
    const k = clamp(m.t / m.dur, 0, 1);
    const sx = m.x - 160 * (1 - k), sy = 380 * (1 - k) + 12, sz = m.y - 110 * (1 - k);
    rec.grp.position.set(sx, sy, sz);
    emit({ x: sx + rand(-8, 8), y: sy + rand(-8, 8), z: sz + rand(-8, 8), vx: rand(-20, 20), vy: rand(15, 50), vz: rand(-20, 20), life: 0.4, size: rand(3.5, 7), col: Math.random() < 0.45 ? "#ffe066" : "#ff6a22", glow: 2.4, grav: -20 });
  }
  for (const [m, rec] of meteorRecs) if (!G.meteors.includes(m)) { scene.remove(rec.grp); rec.core.material.dispose(); meteorRecs.delete(m); }
}
function syncOverlays() {
  cellHi.visible = rangeDisc.visible = rangeRing.visible = minRing.visible = selBox.visible = markRing.visible = markBeam.visible = false;
  if (ghostRec) ghostRec.visible = false;
  if (G.scene !== "play") return;
  if (G.spellMode && G.hoverWorld) {
    const sp = spellById(G.spellMode);
    if (sp && sp.radius > 0) {
      const pulse = 1 + 0.04 * Math.sin(animT * 8);
      showRange(G.hoverWorld.x, G.hoverWorld.y, sp.radius * CELL * pulse, sp.color, 0);
    }
  } else if (G.build && G.hover) {
    const def = DEF_BY_ID[G.build], ok = canBuild(G.hover.c, G.hover.r) && G.gold >= def.cost;
    const x = (G.hover.c + 0.5) * CELL, z = (G.hover.r + 0.5) * CELL;
    cellHi.visible = true; cellHi.position.set(x, 0.8, z); cellHi.material.color.set(ok ? "#69f0ae" : "#ff5252");
    if (def.range > 0 && def.range < 50) showRange(x, z, def.range * CELL * (hasRelic("master_mason") ? 1.12 : 1), def.color, def.minRange ? def.minRange * CELL : 0);
    if (ghostId !== def.id) { if (ghostRec) disposeGroup(ghostRec); const m = towerModel(def, 1); ghostRec = new THREE.Group(); ghostRec.add(voxGroup(m.base, false, MAT_GHOST)); if (m.head) { const h = voxGroup(m.head, false, MAT_GHOST); h.position.y = m.head.y; h.rotation.y = Math.PI / 2; ghostRec.add(h); } scene.add(ghostRec); ghostId = def.id; }
    ghostRec.visible = true; ghostRec.position.set(x, 0, z);
  }
  if (G.sel && !G.spellMode) {
    const t = G.sel, s = statsOf(t);
    if (t.def.range > 0 && t.def.range < 50) showRange(t.x, t.y, t.def.aura ? t.def.range * LV[t.level - 1].range * (hasRelic("master_mason") ? 1.12 : 1) * CELL : s.range, t.def.color, s.minRange);
    selBox.visible = true; selBox.position.set(t.x, 22, t.y);
  } else if (G.hover && !G.build && !G.spellMode) {
    const t = towerAt(G.hover.c, G.hover.r);
    if (t) { selBox.visible = true; selBox.position.set(t.x, 22, t.y); selBox.material.opacity = 0.45; } else selBox.material.opacity = 0.9;
  }
  if (G.sel) selBox.material.opacity = 0.9;
  if (G.marked && !G.marked.dead) {
    const e = G.marked, ey = e.flying ? 26 : 0;
    markRing.visible = markBeam.visible = true;
    markRing.position.set(e.x, ey + 1.8, e.y);
    markRing.scale.setScalar(e.size * (1.35 + 0.12 * Math.sin(animT * 8)));
    placeBeam(markBeam, e.x, ey + 2, e.y, e.x, ey + 120, e.y, 4.5);
  }
}

// =====================================================================
//  丝滑阻尼相机 / 拾取（支持右键旋转俯仰、中键/WASD平移、滚轮缩放、H归位）
// =====================================================================
const cam = { yaw: 0.14, pitch: 0.82, zoom: 0.98, tyaw: 0.14, tpitch: 0.82, tzoom: 0.98, panX: 0, panZ: 0, tpanX: 0, tpanZ: 0, shake: 0 };
const camKeys = { w: false, a: false, s: false, d: false };
const _look = new THREE.Vector3();
function resetCam() { cam.tyaw = 0.14; cam.tpitch = 0.82; cam.tzoom = 0.98; cam.tpanX = 0; cam.tpanZ = 0; }
function updateCamera(dt) {
  const k = 1 - Math.exp(-10 * dt);
  if (G.scene === "play") {
    const panSp = 520 * cam.zoom * dt;
    let mx = (camKeys.d ? 1 : 0) - (camKeys.a ? 1 : 0), mz = (camKeys.s ? 1 : 0) - (camKeys.w ? 1 : 0);
    if (mx || mz) {
      const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw);
      cam.tpanX = clamp(cam.tpanX + (mx * cy + mz * sy) * panSp, -W * 0.42, W * 0.42);
      cam.tpanZ = clamp(cam.tpanZ + (-mx * sy + mz * cy) * panSp, -H * 0.42, H * 0.42);
    }
  }
  cam.yaw += (cam.tyaw - cam.yaw) * k;
  cam.pitch += (cam.tpitch - cam.pitch) * k;
  cam.zoom += (cam.tzoom - cam.zoom) * k;
  cam.panX += (cam.tpanX - cam.panX) * k;
  cam.panZ += (cam.tpanZ - cam.panZ) * k;
  const aspect = VW / Math.max(1, VH);
  const fov = 32, tanY = Math.tan((fov / 2) * Math.PI / 180), tanX = tanY * aspect;
  const yaw = G.scene === "menu" ? animT * 0.065 : cam.yaw;
  const pitch = G.scene === "menu" ? 0.68 : cam.pitch;
  const halfW = (Math.abs(Math.cos(yaw)) * W + Math.abs(Math.sin(yaw)) * H) * 0.5 + 10;
  const halfD = (Math.abs(Math.sin(yaw)) * W + Math.abs(Math.cos(yaw)) * H) * 0.5 + 10;
  const dW = (halfW / tanX) * 1.12, dH = (halfD * Math.sin(pitch) + 50 * Math.cos(pitch)) / tanY * 1.0;
  const dist = Math.max(dW, dH) * (G.scene === "menu" ? 1.08 : cam.zoom);
  const cx = W / 2 + (G.scene === "menu" ? 0 : cam.panX);
  const cz = H / 2 + (G.scene === "menu" ? 0 : halfD * 0.05 + cam.panZ);
  const sh = G.shake || 0, shx = sh ? rand(-1, 1) * sh * 9 : 0, shz = sh ? rand(-1, 1) * sh * 9 : 0;
  camera.fov = fov; camera.aspect = aspect; camera.near = Math.max(20, dist * 0.15); camera.far = dist * 5 + 2200;
  camera.position.set(cx + Math.sin(yaw) * Math.cos(pitch) * dist + shx, Math.sin(pitch) * dist, cz + Math.cos(yaw) * Math.cos(pitch) * dist + shz);
  _look.set(cx + shx, 0, cz + shz); camera.lookAt(_look); camera.updateProjectionMatrix();
}
const raycaster = new THREE.Raycaster(), _ndc = new THREE.Vector2(), _plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), _hit = new THREE.Vector3();
function pickWorld(clientX, clientY) {
  const r = glc.getBoundingClientRect();
  _ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
  raycaster.setFromCamera(_ndc, camera);
  if (!raycaster.ray.intersectPlane(_plane, _hit)) return null;
  if (_hit.x < -CELL || _hit.z < -CELL || _hit.x > W + CELL || _hit.z > H + CELL) return null;
  return { x: _hit.x, y: _hit.z };
}
function pickCell(clientX, clientY) {
  const w = pickWorld(clientX, clientY);
  if (!w) return null;
  const c = Math.floor(w.x / CELL), rr = Math.floor(w.y / CELL);
  if (c < 0 || rr < 0 || c >= COLS || rr >= ROWS) return null;
  return { c, r: rr };
}
const _pv = new THREE.Vector3();
function project(x, y, z) {
  _pv.set(x, y, z).project(camera);
  if (_pv.z > 1) return null;
  return { x: (_pv.x * 0.5 + 0.5) * VW, y: (-_pv.y * 0.5 + 0.5) * VH };
}
// 滚轮缩放 / 右键旋转俯仰 / 中键平移 / WASD 漫游
let dragBtn = -1, dragX = 0, dragY = 0, dragMoved = 0;
stage.addEventListener("wheel", e => { e.preventDefault(); cam.tzoom = clamp(cam.tzoom * (e.deltaY > 0 ? 1.09 : 0.92), 0.48, 1.55); }, { passive: false });
stage.addEventListener("mousedown", e => { if (e.button === 2 || e.button === 1) { dragBtn = e.button; dragX = e.clientX; dragY = e.clientY; dragMoved = 0; } });
addEventListener("mousemove", e => {
  if (dragBtn < 0) return;
  const dx = e.clientX - dragX, dy = e.clientY - dragY;
  dragX = e.clientX; dragY = e.clientY; dragMoved += Math.abs(dx) + Math.abs(dy);
  if (dragBtn === 2) {
    cam.tyaw -= dx * 0.0055;
    cam.tpitch = clamp(cam.tpitch + dy * 0.004, 0.45, 1.25);
  } else if (dragBtn === 1) {
    const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), sp = 1.45 * cam.zoom;
    cam.tpanX = clamp(cam.tpanX - (dx * cy + dy * sy) * sp, -W * 0.42, W * 0.42);
    cam.tpanZ = clamp(cam.tpanZ - (-dx * sy + dy * cy) * sp, -H * 0.42, H * 0.42);
  }
});
addEventListener("mouseup", () => { dragBtn = -1; });
addEventListener("keydown", e => {
  if (e.target.tagName === "INPUT") return;
  if (e.code === "KeyW" || e.code === "ArrowUp") camKeys.w = true;
  if (e.code === "KeyS" || e.code === "ArrowDown") camKeys.s = true;
  if (e.code === "KeyA" || e.code === "ArrowLeft") camKeys.a = true;
  if (e.code === "KeyD" || e.code === "ArrowRight") camKeys.d = true;
});
addEventListener("keyup", e => {
  if (e.code === "KeyW" || e.code === "ArrowUp") camKeys.w = false;
  if (e.code === "KeyS" || e.code === "ArrowDown") camKeys.s = false;
  if (e.code === "KeyA" || e.code === "ArrowLeft") camKeys.a = false;
  if (e.code === "KeyD" || e.code === "ArrowRight") camKeys.d = false;
});
window.__camDragMoved = () => dragMoved;

// =====================================================================
//  叠加层：血条 / 飘字 / 闪白（暗角已移至 WebGL 烬望台着色器）
// =====================================================================
function drawOverlay(dt) {
  const g = ctx;
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, hc.width, hc.height);
  g.setTransform(DPR, 0, 0, DPR, 0, 0);
  if (screenFlash > 0) { g.fillStyle = "rgba(255,244,218," + clamp(screenFlash, 0, 0.78) + ")"; g.fillRect(0, 0, VW, VH); screenFlash = Math.max(0, screenFlash - dt * 1.8); }
  if (G.scene !== "play") return;
  // 血条
  g.textAlign = "center"; g.textBaseline = "middle";
  for (const e of G.enemies) {
    const rec = enemyRecs.get(e); if (!rec) continue;
    const p = project(e.x, rec.height + 8 + (e.flying ? 26 : 0), e.y); if (!p) continue;
    const bw = clamp(e.def.size * 2.4, 22, 74) / cam.zoom, bh = e.def.boss ? 7 : 4;
    g.fillStyle = "rgba(8,10,16,.82)"; g.fillRect(p.x - bw / 2 - 1, p.y - 1, bw + 2, bh + 2);
    const hr = clamp(e.hp / e.maxHp, 0, 1);
    g.fillStyle = hr > 0.5 ? "#72d885" : hr > 0.25 ? "#e8b04a" : "#eb5a4d"; g.fillRect(p.x - bw / 2, p.y, bw * hr, bh);
    if (e.shield > 0) { g.fillStyle = "#88d4ff"; g.fillRect(p.x - bw / 2, p.y - 3, bw * clamp(e.shield / e.maxShield, 0, 1), 2); }
    if (G.marked === e) {
      g.font = "700 10px 'Microsoft YaHei', sans-serif";
      g.fillStyle = "#000"; g.fillText("🎯 集火", p.x + 1, p.y - (e.def.boss ? 21 : 10));
      g.fillStyle = "#ffe2a0"; g.fillText("🎯 集火", p.x, p.y - (e.def.boss ? 22 : 11));
    }
    if (e.def.boss) { g.font = "bold 11px 'Microsoft YaHei', sans-serif"; g.fillStyle = "#000"; g.fillText(e.def.name, p.x + 1, p.y - 10); g.fillStyle = "#ffe2a0"; g.fillText(e.def.name, p.x, p.y - 11); }
  }
  for (const t of G.texts) {
    const p = project(t.x, 30, t.y); if (!p) continue;
    const a = 1 - t.t / t.life, rise = t.t * 36;
    g.globalAlpha = a;
    g.font = "bold " + Math.round(13 * t.scale) + "px 'Microsoft YaHei', sans-serif";
    g.fillStyle = "rgba(6,8,14,0.85)"; g.fillText(t.txt, p.x + 1, p.y - rise + 1);
    g.fillStyle = t.color; g.fillText(t.txt, p.x, p.y - rise);
  }
  g.globalAlpha = 1;
}

// =====================================================================
//  图标（离屏渲染体素模型）
// =====================================================================
const iconR = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
iconR.setSize(128, 128); iconR.setClearColor(0x000000, 0); iconR.toneMapping = THREE.ACESFilmicToneMapping;
const iconScene = new THREE.Scene();
iconScene.add(new THREE.HemisphereLight(0xdde8ff, 0x3a3a3a, 1.3), new THREE.AmbientLight(0xffffff, 0.35));
const iconSun = new THREE.DirectionalLight(0xfff1d6, 2.2); iconSun.position.set(60, 120, 80); iconScene.add(iconSun);
const iconCam = new THREE.PerspectiveCamera(30, 1, 1, 2000);
const _bb = new THREE.Box3(), _sz = new THREE.Vector3(), _ct = new THREE.Vector3();
function makeIcon(kind, def, size) {
  let grp;
  if (kind === "tower") { const m = towerModel(def, 1); grp = new THREE.Group(); grp.add(voxGroup(m.base, false)); if (m.head) { const h = voxGroup(m.head, false); h.position.y = m.head.y; h.rotation.y = -Math.PI * 0.75; grp.add(h); } }
  else { const rig = rigFor(def), nodes = {}; grp = new THREE.Group(); for (const p of rig.parts) { const node = new THREE.Group(); node.position.set(p.pos[0], p.pos[1], p.pos[2]); if (p.geoS) { const m = new THREE.Mesh(p.geoS, MAT_SOLID); m.userData.shared = true; node.add(m); } if (p.geoG) { const m = new THREE.Mesh(p.geoG, MAT_GLOW); m.userData.shared = true; node.add(m); } nodes[p.name] = node; (p.parent ? nodes[p.parent] : grp).add(node); } if (nodes.armL && (def.shape === "humanoid" || def.shape === "demon")) { nodes.armL.rotation.z = 1.3; nodes.armR.rotation.z = 1.3; } grp.rotation.y = -Math.PI * 0.7; }
  iconScene.add(grp); grp.updateMatrixWorld(true);
  _bb.setFromObject(grp); _bb.getSize(_sz); _bb.getCenter(_ct);
  const rad = Math.max(_sz.x, _sz.y, _sz.z) * (kind === "tower" ? 0.6 : 0.5), d = rad / Math.tan((iconCam.fov / 2) * Math.PI / 180) * 1.1;
  iconCam.position.set(_ct.x + d * 0.55, _ct.y + d * 0.55, _ct.z + d * 0.62); iconCam.lookAt(_ct); iconCam.updateProjectionMatrix();
  iconR.render(iconScene, iconCam);
  const c = document.createElement("canvas"); c.width = c.height = size * 2; c.getContext("2d").drawImage(iconR.domElement, 0, 0, size * 2, size * 2);
  c.style.width = c.style.height = size + "px";
  iconScene.remove(grp); if (kind === "tower") disposeGroup(grp);
  return c;
}

// =====================================================================
//  主循环 / 尺寸
// =====================================================================
function resize() {
  VW = Math.max(1, stage.clientWidth); VH = Math.max(1, stage.clientHeight);
  DPR = Math.min(1.5, window.devicePixelRatio || 1);
  renderer.setPixelRatio(DPR); renderer.setSize(VW, VH, false);
  composer.setPixelRatio(DPR); composer.setSize(VW, VH);
  cinderPass.uniforms.uPx.value.set(1 / Math.max(1, VW * DPR), 1 / Math.max(1, VH * DPR));
  hc.width = Math.floor(VW * DPR); hc.height = Math.floor(VH * DPR);
  glc.style.width = hc.style.width = VW + "px"; glc.style.height = hc.style.height = VH + "px";
}
addEventListener("resize", resize);
let lastT = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  let dt = (now - lastT) / 1000; lastT = now;
  if (!(dt > 0)) dt = 1 / 60;
  dt = Math.min(dt, 0.1);
  animT += dt;
  if (typeof gameTick === "function") gameTick(dt);
  syncWorld();
  updateEnv(dt);
  updateCamera(dt);
  syncTorches(dt);
  if (G.scene === "play") { syncTowers(dt); syncEnemies(dt); syncProjs(dt); syncBeams(); syncOrbs(dt); syncMeteors(dt); }
  else {
    for (const [t, rec] of towerRecs) { disposeTowerRec(rec, true); towerRecs.delete(t); }
    for (const [e, rec] of enemyRecs) { disposeGroup(rec.root); enemyRecs.delete(e); }
    for (const [p, o] of projRecs) { disposeGroup(o); projRecs.delete(p); }
    for (const [t, rec] of beamRecs) { scene.remove(rec.beam, rec.core, rec.hit); beamRecs.delete(t); }
    for (const [o, rec] of orbRecs) { scene.remove(rec.grp); rec.crystal.material.dispose(); orbRecs.delete(o); }
    for (const [m, rec] of meteorRecs) { scene.remove(rec.grp); rec.core.material.dispose(); meteorRecs.delete(m); }
  }
  syncFx(dt);
  syncOverlays();
  const simDt = G.scene === "play" && !G.paused ? dt * G.speed : dt * 0.3;
  updateParticles(simDt);
  composer.render();
  drawOverlay(dt);
}

window.R = { pickCell, pickWorld, makeIcon, resize, resetCam, cam, scene, renderer, emit, burst };
resize();
if (typeof bootTD === "function") bootTD();
requestAnimationFrame(t => { lastT = t; frame(t); });
window.__tower3d = { scene, camera, renderer, PARTS };
