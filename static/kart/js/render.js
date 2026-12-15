import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";

// =====================================================================
//  地下城狂飙 · 3D 体素渲染（three.js）
//  场景 / 共享斜上帝视角相机（自动框住全部真人）/ 光照阴影 / 赛道区块 / 卡丁车骨骼 / 道具箱 / 机关 / 投射物 / 粒子 / 后处理 / 主循环
//  逻辑坐标 (x, y, z) → three (x, z↑, y)
// =====================================================================

const glc = document.getElementById("gl"), hc = document.getElementById("c"), ctx = hc.getContext("2d");
let W = innerWidth, H = innerHeight, DPR = 1, HDPR = 1, animT = 0;

// ---------- 渲染器 / 场景 / 相机 ----------
const renderer = new THREE.WebGLRenderer({ canvas: glc, antialias: false, powerPreference: "high-performance", stencil: false });
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.95;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x7fb6e6);
scene.fog = new THREE.Fog(0x7fb6e6, 1600, 3600);

// ---------- 灯光 ----------
const sun = new THREE.DirectionalLight(0xfff1d6, 2.4);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0005; sun.shadow.normalBias = 3;
sun.shadow.camera.near = 300; sun.shadow.camera.far = 6000;
const hemi = new THREE.HemisphereLight(0xbfe0ff, 0x4f7a3a, 0.95);
const rim = new THREE.DirectionalLight(0x9ad0ff, 0.5);
const ambient = new THREE.AmbientLight(0xffffff, 0.32);   // 第一人称下大量竖直面背光，补一点环境光
scene.add(sun, sun.target, hemi, rim, rim.target, ambient);
const LIGHTS = [];
for (let i = 0; i < 12; i++) { const l = new THREE.PointLight(0xffffff, 0, 300, 2); scene.add(l); LIGHTS.push(l); }
const tmpEnv = { bg: new THREE.Color(), sun: new THREE.Color(), sky: new THREE.Color(), gnd: new THREE.Color(), rim: new THREE.Color() };
function updateEnv(dt) {
  const T = G.T, e = (T ? T.theme : THEMES.woods).env, k = Math.min(1, dt * 2);
  tmpEnv.bg.set(e.bg); tmpEnv.sun.set(e.sun); tmpEnv.sky.set(e.sky); tmpEnv.gnd.set(e.gnd); tmpEnv.rim.set(e.rim);
  scene.background.lerp(tmpEnv.bg, k); scene.fog.color.copy(scene.background);
  sun.color.lerp(tmpEnv.sun, k); sun.intensity += (e.sunI - sun.intensity) * k;
  hemi.color.lerp(tmpEnv.sky, k); hemi.groundColor.lerp(tmpEnv.gnd, k); hemi.intensity += (e.hemiI - hemi.intensity) * k;
  rim.color.lerp(tmpEnv.rim, k); rim.intensity += (e.rimI - rim.intensity) * k;
  const far = G.phase === "lobby" || !G.humans.length ? 2600 + orbit.dist * 1.2 : 2400;
  scene.fog.near = far * 0.45 * e.fog; scene.fog.far = far * 1.35;
}

// ---------- 后处理 ----------
const rt = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, samples: 4 });
const composer = new EffectComposer(renderer, rt);
composer.addPass(new RenderPass(scene, null));
const bloom = new UnrealBloomPass(new THREE.Vector2(2, 2), 0.32, 0.45, 1.25);
composer.addPass(bloom);
composer.addPass(new OutputPass());

// ---------- 材质 ----------
const MAT_SOLID = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0 });
const MAT_GLOW = new THREE.MeshBasicMaterial({ vertexColors: true }); MAT_GLOW.color.setScalar(1.35);
const NOISE_GLSL = `
float hsh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(hsh(i), hsh(i+vec2(1,0)), f.x), mix(hsh(i+vec2(0,1)), hsh(i+vec2(1,1)), f.x), f.y); }`;
const SURF_VERT = `
uniform float t; varying vec3 vW;
#include <fog_pars_vertex>
void main() {
  vec3 p = position;
  p.y += sin(p.x * 0.07 + t * 2.0) * 0.8 + cos(p.z * 0.09 + t * 1.5) * 0.8;
  vec4 wp = modelMatrix * vec4(p, 1.0); vW = wp.xyz;
  vec4 mvPosition = viewMatrix * wp;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const waterMat = new THREE.ShaderMaterial({
  uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { t: { value: 0 } }]), fog: true, transparent: true, depthWrite: false,
  vertexShader: SURF_VERT,
  fragmentShader: `uniform float t; varying vec3 vW;
#include <fog_pars_fragment>
${NOISE_GLSL}
void main() {
  vec2 p = vW.xz * 0.05;
  float w = vn(p + vec2(t * 0.22, t * 0.17)) * 0.6 + vn(p * 2.1 - vec2(t * 0.3, t * 0.1)) * 0.4;
  vec3 c = mix(vec3(0.04, 0.32, 0.72), vec3(0.3, 0.75, 0.95), w);
  c += smoothstep(0.62, 0.7, w) * 0.45;
  gl_FragColor = vec4(c, 0.82);
  #include <fog_fragment>
}` });
const lavaMat = new THREE.ShaderMaterial({
  uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { t: { value: 0 } }]), fog: true,
  vertexShader: SURF_VERT,
  fragmentShader: `uniform float t; varying vec3 vW;
#include <fog_pars_fragment>
${NOISE_GLSL}
void main() {
  vec2 p = vW.xz * 0.045;
  float w = vn(p + vec2(t * 0.08, -t * 0.06)) * 0.6 + vn(p * 2.0 + vec2(-t * 0.1, t * 0.05)) * 0.4;
  vec3 c = mix(vec3(1.25, 0.2, 0.04), vec3(1.9, 1.05, 0.28), smoothstep(0.35, 0.75, w));
  c = mix(c, vec3(0.2, 0.06, 0.05), smoothstep(0.8, 0.96, w));
  gl_FragColor = vec4(c, 1.0);
  #include <fog_fragment>
}` });

// ---------- 几何辅助 ----------
function geoFrom(d) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(d.position, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(d.normal, 3));
  g.setAttribute("color", new THREE.BufferAttribute(d.color, 3));
  g.setIndex(new THREE.BufferAttribute(d.index, 1));
  g.computeBoundingSphere();
  return g;
}
function quadGeoFrom(d) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(d.position, 3));
  g.setAttribute("uv", new THREE.BufferAttribute(d.uv, 2));
  g.setIndex(new THREE.BufferAttribute(d.index, 1));
  g.computeBoundingSphere();
  return g;
}
const ringGeo = new THREE.RingGeometry(0.82, 1, 48).rotateX(-Math.PI / 2);
const glowTex = (() => {
  const c = document.createElement("canvas"); c.width = c.height = 64; const g = c.getContext("2d");
  const gr = g.createRadialGradient(32, 32, 2, 32, 32, 32); gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.4, "rgba(255,255,255,.45)"); gr.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
})();
const beamTex = (() => {
  const c = document.createElement("canvas"); c.width = 2; c.height = 64; const g = c.getContext("2d");
  for (let i = 0; i < 64; i++) { const a = Math.pow(Math.sin(Math.PI * (i + 0.5) / 64), 0.8); g.fillStyle = "rgba(255,255,255," + a + ")"; g.fillRect(0, i, 2, 1); }
  return new THREE.CanvasTexture(c);
})();
const glowDiscGeo = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
const beamGeo = new THREE.CylinderGeometry(1, 1, 1, 12, 1, true);
function addMat(col, opacity, extra) { return new THREE.MeshBasicMaterial(Object.assign({ color: col, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }, extra || {})); }
function mkGlowDisc(col, size, y) { const m = new THREE.Mesh(glowDiscGeo, addMat(col, 1, { map: glowTex })); m.scale.set(size, 1, size); m.position.y = y; return m; }
function mkBeam(col, r, h, opacity) { const m = new THREE.Mesh(beamGeo, addMat(col, opacity, { map: beamTex })); m.scale.set(r, h, r); m.position.y = h / 2; return m; }
/** 由 VoxBuilder 对构建的 {S,G} 生成实体 + 自发光组 */
function voxGroup(S, Gb, castShadow) {
  const grp = new THREE.Group();
  if (S && !S.empty) { const m = new THREE.Mesh(geoFrom(S.build()), MAT_SOLID); m.castShadow = !!castShadow; m.receiveShadow = true; grp.add(m); }
  if (Gb && !Gb.empty) grp.add(new THREE.Mesh(geoFrom(Gb.build()), MAT_GLOW));
  return grp;
}

// =====================================================================
//  赛道区块
// =====================================================================
let trackRecs = [], builtGen = -1, builtTrackId = "", trackLights = [];
function clearTrack() {
  for (const r of trackRecs) { scene.remove(r.group); for (const g of r.geos) g.dispose(); }
  trackRecs = []; trackLights = [];
  clearDynamicTrackObjects();
}
function buildTrackMeshes(T) {
  clearTrack();
  const chunks = bakeTrack(T);
  for (const ch of chunks) {
    const grp = new THREE.Group(), geos = [];
    if (ch.solid) { const m = new THREE.Mesh(geoFrom(ch.solid), MAT_SOLID); m.castShadow = true; m.receiveShadow = true; grp.add(m); geos.push(m.geometry); }
    if (ch.glow) { const m = new THREE.Mesh(geoFrom(ch.glow), MAT_GLOW); grp.add(m); geos.push(m.geometry); }
    if (ch.water) { const m = new THREE.Mesh(quadGeoFrom(ch.water), waterMat); m.renderOrder = 2; grp.add(m); geos.push(m.geometry); }
    if (ch.lava) { const m = new THREE.Mesh(quadGeoFrom(ch.lava), lavaMat); grp.add(m); geos.push(m.geometry); }
    scene.add(grp); trackRecs.push({ group: grp, geos });
    for (const l of ch.lights) trackLights.push(l);
  }
  builtTrackId = T.def.id;
  // 远处大地（第一人称下避免看到世界边缘）
  groundPlane.material.color.set(T.theme.ground[1]).multiplyScalar(0.8);
  groundPlane.position.set((T.bounds.x0 + T.bounds.x1) / 2, -16, (T.bounds.y0 + T.bounds.y1) / 2);
  buildDynamicTrackObjects(T);
}
const groundPlane = new THREE.Mesh(new THREE.PlaneGeometry(60000, 60000).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x3a5a2a, roughness: 1 }));
groundPlane.receiveShadow = true; scene.add(groundPlane);
function syncTrack() {
  const T = G.phase === "lobby" ? getTrackPreview(G.settings.track) : G.T;
  if (!T) return;
  if (T.def.id !== builtTrackId || builtGen !== G.trackGen) { buildTrackMeshes(T); builtGen = G.trackGen; }
}
function syncLights(focus) {
  // 为每个焦点（视口玩家）挑选最近的若干光源，瓜分光源池
  const per = Math.max(1, Math.floor(LIGHTS.length / focus.length)), chosen = [], used = new Set();
  for (const [fx, fy] of focus) {
    const cands = [];
    for (const l of trackLights) { const d = Math.hypot(l.x - fx, l.z - fy); if (d < 1600) cands.push([d, l]); }
    for (const l of dynLights) cands.push([0, l]);
    cands.sort((a, b) => a[0] - b[0]);
    let n = 0;
    for (const c of cands) { if (used.has(c[1])) continue; used.add(c[1]); chosen.push(c[1]); if (++n >= per) break; }
  }
  for (let i = 0; i < LIGHTS.length; i++) {
    const L = LIGHTS[i], l = chosen[i];
    if (!l) { L.intensity = 0; continue; }
    L.position.set(l.x, l.y, l.z); L.color.set(l.col); L.distance = l.d;
    L.intensity = l.i * 16000 * (l.flicker ? 0.8 + 0.2 * Math.sin(animT * 13 + l.x) : 1);
  }
}
const dynLights = [];   // 临时光（爆炸 / 喷射）
function flashLight(x, y, z, col, i, d, life) { dynLights.push({ x, y: z, z: y, col, i, d, life, max: life }); }

// =====================================================================
//  赛道上的动态物体：道具箱 / 机关 / 捷径活塞
// =====================================================================
const boxOuterMat = new THREE.MeshBasicMaterial({ color: new THREE.Color("#c070ff").multiplyScalar(1.2), transparent: true, opacity: 0.5, depthWrite: false });
const boxInnerMat = new THREE.MeshBasicMaterial({ color: new THREE.Color("#ffe066").multiplyScalar(1.8) });
const boxGeo = new THREE.BoxGeometry(16, 16, 16), boxInnerGeo = new THREE.BoxGeometry(7, 7, 7);
const boxRecs = [], hazardRecs = [], scPistonRecs = [];
function clearDynamicTrackObjects() {
  for (const r of boxRecs) scene.remove(r.g);
  for (const r of hazardRecs) scene.remove(r.g);
  for (const r of scPistonRecs) scene.remove(r.g);
  boxRecs.length = 0; hazardRecs.length = 0; scPistonRecs.length = 0;
}
function creeperBuilder(col, dark) {
  const S = new VoxBuilder(), Gb = new VoxBuilder();
  for (const sd of [-1, 1]) { S.box(sd * 5, 5, 5, 6, 10, 6, dark); S.box(sd * 5, 5, -5, 6, 10, 6, dark); }
  S.box(0, 22, 0, 10, 24, 10, col, { j: 0.06 });
  S.box(0, 41, 0, 14, 14, 14, col, { j: 0.06 });
  Gb.box(7, 44, 3, 1, 3, 3, "#101810"); Gb.box(7, 44, -3, 1, 3, 3, "#101810");
  S.box(7, 39, 0, 1, 4, 3, "#101810"); S.box(7, 37, 2.5, 1, 3, 2, "#101810"); S.box(7, 37, -2.5, 1, 3, 2, "#101810");
  return voxGroup(S, Gb, true);
}
function cartBuilder() {
  const S = new VoxBuilder();
  S.box(0, 10, 0, 30, 14, 20, "#6a6a72", { j: 0.06 });
  S.box(0, 11, 0, 24, 14, 14, "#3a3a42");
  S.box(0, 15, 0, 22, 6, 12, "#8a6a4a");   // 货物（木箱）
  for (const [x, z] of [[-10, 11], [10, 11], [-10, -11], [10, -11]]) S.box(x, 4, z, 7, 7, 2, "#1e1e24");
  return voxGroup(S, null, true);
}
function pistonArm(len) {
  const S = new VoxBuilder();
  S.box(len / 2, 12, 0, len, 12, 16, "#8a6a4a", { j: 0.05 });
  S.box(len, 12, 0, 6, 20, 24, "#6a5a40");
  return voxGroup(S, null, true);
}
function firebarBuilder(len) {
  const S = new VoxBuilder(), Gb = new VoxBuilder();
  const n = 4;
  for (let i = -n; i <= n; i++) {
    if (i === 0) continue;
    const x = (i / n) * len;
    const sz = Math.abs(i) === n ? 11 : 9;
    Gb.box(x, 12, 0, sz, sz, sz, Math.abs(i) % 2 ? "#ff6a1a" : "#ffd84a");
    S.box(x, 12, 0, sz * 0.5, sz * 0.5, sz * 0.5, "#fff2a8");
  }
  return voxGroup(S, Gb, false);
}
function thwompBuilder() {
  const S = new VoxBuilder(), Gb = new VoxBuilder();
  S.box(0, 24, 0, 36, 46, 36, "#4e5462", { j: 0.08 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    S.box(sx * 19, 10, sz * 19, 8, 8, 8, "#383c48");
    S.box(sx * 19, 38, sz * 19, 8, 8, 8, "#383c48");
  }
  // 愤怒双目（四面可见）
  for (const sd of [-1, 1]) {
    Gb.box(sd * 18.4, 28, 7, 1, 5, 6, "#ff3a2a");
    Gb.box(sd * 18.4, 28, -7, 1, 5, 6, "#ff3a2a");
    Gb.box(7, 28, sd * 18.4, 6, 5, 1, "#ff3a2a");
    Gb.box(-7, 28, sd * 18.4, 6, 5, 1, "#ff3a2a");
  }
  return voxGroup(S, Gb, true);
}
function gliderWingBuilder(col) {
  const S = new VoxBuilder(), Gb = new VoxBuilder();
  S.box(0, 0, 0, 18, 2.5, 56, col, { j: 0.05 });
  S.box(-3, -1, 0, 10, 2, 42, "#ffffff");
  Gb.box(9.5, 0, 0, 2, 2.5, 54, "#38f0ff");
  for (const sd of [-1, 1]) S.box(0, -10, sd * 12, 2.5, 20, 2.5, "#3a3c48");
  return voxGroup(S, Gb, true);
}
function buildDynamicTrackObjects(T) {
  for (const b of T.items) {
    const g = new THREE.Group();
    const outer = new THREE.Mesh(boxGeo, boxOuterMat), inner = new THREE.Mesh(boxInnerGeo, boxInnerMat);
    g.add(outer, inner);
    const disc = mkGlowDisc("#c070ff", 34, 1.5); disc.material.opacity = 0.5; g.add(disc);
    g.position.set(b.x, b.z + 14, b.y);
    scene.add(g); boxRecs.push({ g, outer, inner, b, disc });
  }
  for (const hz of T.hazards) {
    let g = null, rec = { hz };
    if (hz.type === "creeper") { g = creeperBuilder("#5aa04a", "#3f7a34"); }
    else if (hz.type === "cart") { g = cartBuilder(); }
    else if (hz.type === "piston") { g = new THREE.Group(); rec.arm = pistonArm(1); g.add(rec.arm); }
    else if (hz.type === "drip") {
      g = new THREE.Group();
      rec.blob = new THREE.Mesh(new THREE.BoxGeometry(14, 16, 14), new THREE.MeshBasicMaterial({ color: new THREE.Color("#ff7a2a").multiplyScalar(1.8) })); g.add(rec.blob);
      rec.warn = new THREE.Mesh(ringGeo, addMat("#ff5a2a", 0.8)); rec.warn.position.y = hz.p.z + 1.6; g.add(rec.warn);
      rec.puddle = mkGlowDisc("#ff7a2a", 70, hz.p.z + 1.2); g.add(rec.puddle);
    } else if (hz.type === "firebar") {
      g = firebarBuilder(hz.len || 54);
      g.position.set(hz.p.x, hz.p.z, hz.p.y);
    } else if (hz.type === "thwomp") {
      g = new THREE.Group();
      rec.block = thwompBuilder(); g.add(rec.block);
      rec.warn = new THREE.Mesh(ringGeo, addMat("#ff3a2a", 0.85)); rec.warn.scale.set(28, 1, 28); g.add(rec.warn);
    }
    if (!g) continue;
    scene.add(g); rec.g = g; hazardRecs.push(rec);
  }
  for (const sc of (T.shortcuts || [])) {
    if (sc.piston) { const g = new THREE.Group(); const arm = pistonArm(1); g.add(arm); scene.add(g); scPistonRecs.push({ g, arm, sc }); }
  }
}
function syncDynamicTrackObjects(dt) {
  for (const r of boxRecs) {
    const b = r.b;
    if (!b.alive) { const k = clamp(1 - b.t / 0.5, 0, 1); r.g.visible = k > 0.02; r.g.scale.setScalar(k); r.disc.visible = false; continue; }
    r.g.visible = true; r.disc.visible = true; r.g.scale.setScalar(1);
    r.g.position.y = b.z + 14 + Math.sin(animT * 2.5 + b.seed) * 3;
    r.outer.rotation.set(animT * 0.9 + b.seed, animT * 1.3, 0); r.inner.rotation.set(-animT * 1.6, animT * 2.2, 0);
  }
  for (const r of hazardRecs) {
    const hz = r.hz, g = r.g;
    if (hz.type === "creeper") {
      if (hz.dead || hz.x === undefined) { g.visible = false; continue; }
      g.visible = true; g.position.set(hz.x, hz.z, hz.y);
      const p0 = trackPoint(G.T, hz.s, 0);
      g.rotation.y = -Math.atan2(p0.tx * hz.walkDir, -p0.ty * hz.walkDir);   // 面朝行走方向（沿路面法线）
      const sw = 1 + (hz.fuse || 0) * 0.35 + Math.sin(animT * 30) * (hz.fuse || 0) * 0.08;
      g.scale.set(sw, 1 + (hz.fuse || 0) * 0.15, sw);
      g.position.y += Math.abs(Math.sin(animT * 8)) * 2;
    } else if (hz.type === "cart") {
      g.visible = !!hz.visible;
      if (g.visible) { g.position.set(hz.x, hz.z + 2, hz.y); const p0 = trackPoint(G.T, hz.s, 0); g.rotation.y = -Math.atan2(p0.tx, -p0.ty); }
    } else if (hz.type === "piston") {
      if (hz.x === undefined) continue;
      g.position.set(hz.x, hz.z, hz.y); g.rotation.y = -Math.atan2(hz.ny, hz.nx);
      r.arm.scale.x = Math.max(0.02, hz.len || 0.02) / 1; r.arm.visible = (hz.ext || 0) > 0.02;
    } else if (hz.type === "drip") {
      const warn = hz.warn || 0;
      r.warn.visible = warn > 0; if (r.warn.visible) { const s = 34 * (0.5 + warn * 0.5); r.warn.scale.set(s, 1, s); r.warn.material.opacity = 0.35 + 0.5 * Math.abs(Math.sin(animT * 10)); r.warn.position.set(hz.p.x, hz.p.z + 1.6, hz.p.y); }
      r.blob.visible = hz.drop >= 0; if (r.blob.visible) r.blob.position.set(hz.p.x, hz.p.z + 110 - 104 * hz.drop * hz.drop, hz.p.y);
      r.puddle.visible = !!hz.puddle; if (r.puddle.visible) { r.puddle.position.set(hz.p.x, hz.p.z + 1.2, hz.p.y); r.puddle.material.opacity = 0.6; }
    } else if (hz.type === "firebar") {
      g.position.set(hz.p.x, hz.p.z, hz.p.y);
      g.rotation.y = -(hz.ang || 0);
    } else if (hz.type === "thwomp") {
      const hOff = hz.hOff === undefined ? 78 : hz.hOff;
      const shake = (hz.warn || 0) > 0 && hOff > 20 ? Math.sin(animT * 50) * 2.2 : 0;
      r.block.position.set(hz.p.x + shake, hz.p.z + hOff, hz.p.y);
      r.warn.visible = (hz.warn || 0) > 0;
      if (r.warn.visible) { r.warn.position.set(hz.p.x, hz.p.z + 1.8, hz.p.y); r.warn.material.opacity = 0.35 + 0.55 * (hz.warn || 0); }
    }
  }
  for (const r of scPistonRecs) {
    const pz = r.sc.piston;
    if (pz && pz.x !== undefined) { r.g.position.set(pz.x, pz.z, pz.y); r.g.rotation.y = -Math.atan2(pz.ny, pz.nx); r.arm.scale.x = Math.max(0.02, pz.len || 0.02); r.arm.visible = (pz.ext || 0) > 0.02; }
  }
}

// =====================================================================
//  卡丁车骨骼实例
// =====================================================================
const modelCache = new Map();
function kartModel(k) {
  const key = k.typeIdx + "|" + k.pal.name;
  let m = modelCache.get(key);
  if (!m) {
    const b = buildKartModel(k.type, k.pal);
    m = { L: b.L, W: b.W, bones: b.bones.map(bn => ({ name: bn.name, parent: bn.parent, pos: bn.pos, solid: bn.S.empty ? null : geoFrom(bn.S.build()), glow: bn.G.empty ? null : geoFrom(bn.G.build()) })) };
    modelCache.set(key, m);
  }
  return m;
}
class KartRig {
  constructor(k) {
    const m = kartModel(k);
    this.k = k; this.M = m;
    this.mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0.05 });
    this.glowMat = new THREE.MeshBasicMaterial({ vertexColors: true }); this.glowMat.color.setScalar(1.7);
    this.root = new THREE.Group(); this.N = { root: this.root };
    for (const bn of m.bones) {
      const g = new THREE.Group(); g.position.fromArray(bn.pos);
      this.N[bn.parent].add(g); this.N[bn.name] = g;
      if (bn.solid) { const me = new THREE.Mesh(bn.solid, this.mat); me.castShadow = true; me.receiveShadow = true; g.add(me); }
      if (bn.glow) g.add(new THREE.Mesh(bn.glow, this.glowMat));
    }
    // 影子（落地处的柔和圆盘）
    this.shadow = mkGlowDisc("#000000", 48, 1.2); this.shadow.material.blending = THREE.NormalBlending; this.shadow.material.opacity = 0.38; scene.add(this.shadow);
    // 真人标记环 + 护盾 + 复活光柱
    this.marker = null;
    if (!k.isAI) { this.marker = new THREE.Mesh(ringGeo, addMat(k.pal.ui, 0.8)); this.marker.scale.setScalar(26); this.marker.position.y = 1.6; scene.add(this.marker); }
    this.shield = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), addMat("#ffd43b", 0.25)); this.shield.scale.setScalar(30); this.shield.position.y = 14; this.root.add(this.shield);
    this.glider = gliderWingBuilder(k.pal.ui || k.pal.main); this.glider.position.set(-4, 42, 0); this.glider.visible = false; this.N.body.add(this.glider);
    this.beam = mkBeam("#9ff0ff", 22, 220, 0.5); this.beam.visible = false; scene.add(this.beam);
    this.alpha = 1;
    scene.add(this.root);
  }
  setAlpha(a) { if (a === this.alpha) return; this.alpha = a; for (const m of [this.mat, this.glowMat]) { m.transparent = a < 1; m.opacity = a; } }
  dispose() { scene.remove(this.root, this.shadow, this.beam); if (this.marker) scene.remove(this.marker); this.mat.dispose(); this.glowMat.dispose(); }
}
const kartRigs = new Map();
function syncKarts(dt) {
  const seen = new Set();
  for (const k of G.karts) {
    seen.add(k.id);
    let R = kartRigs.get(k.id);
    if (!R) { R = new KartRig(k); kartRigs.set(k.id, R); }
    const sc = kartScale(k);
    R.root.position.set(k.x, k.z, k.y);
    const air = !k.onGround ? clamp(k.vz / 300, -0.6, 0.6) : 0;
    const blinkOn = k.invuln > 0 && Math.floor(animT * 20) % 2 === 0;
    poseKart(R.N, R.M, {
      heading: k.heading, hop: 0, steer: k.steer, drift: k.drift, wheelA: k.wheelA, air: !k.onGround,
      spinA: k.spinA, trickA: k.trickA, roll: k.falling ? k.spinA * 0.3 : 0, pitch: -air * 0.5 + (k.falling ? 0.6 : 0),
      squash: k.squash, scale: sc, t: k.t, speedRatio: clamp(Math.abs(k.speed) / PH.TOP, 0, 1.3),
    });
    R.mat.emissive.setRGB(k.hurtT > 0 ? k.hurtT * 1.2 : (k.flashT > 0 ? k.flashT * 2 : 0), k.flashT > 0 ? k.flashT * 2 : 0, k.flashT > 0 ? k.flashT * 2 : 0);
    R.setAlpha(blinkOn ? 0.45 : (k.falling ? clamp(k.respawnT / 1.25, 0, 1) : 1));
    R.shadow.visible = !k.falling; R.shadow.position.set(k.x, k.gz + 1.2, k.y); const ss = (48 - clamp(k.z - k.gz, 0, 60) * 0.35) * sc; R.shadow.scale.set(ss, 1, ss);
    R.shadow.material.opacity = 0.38 * (1 - clamp(k.z - k.gz, 0, 80) / 120);
    if (R.marker) { R.marker.visible = !k.falling; R.marker.position.set(k.x, k.gz + 1.6, k.y); const ms = (26 + Math.sin(animT * 4 + k.slot) * 2) * sc; R.marker.scale.set(ms, 1, ms); R.marker.rotation.y = animT * 0.8; R.marker.material.opacity = 0.55 + 0.25 * Math.sin(animT * 4 + k.slot); }
    R.shield.visible = k.shieldT > 0; if (R.shield.visible) { R.shield.material.opacity = (k.shieldT < 2 ? 0.1 + 0.2 * Math.abs(Math.sin(animT * 12)) : 0.18) + 0.06 * Math.sin(animT * 6); R.shield.rotation.y = animT; }
    if (R.glider) { R.glider.visible = !!k.gliding; if (k.gliding) R.glider.rotation.set(k.steer * 0.25, 0, -0.1); }
    R.beam.visible = k.invuln > 1.6 && !k.falling; if (R.beam.visible) { R.beam.position.set(k.x, k.gz, k.y); R.beam.material.opacity = (k.invuln - 1.6) / 0.6 * 0.6; }
    // 持续粒子
    emitKartParticles(k, R, dt);
  }
  for (const [id, R] of kartRigs) if (!seen.has(id)) { R.dispose(); kartRigs.delete(id); }
}

// =====================================================================
//  粒子（InstancedMesh）
// =====================================================================
const MAX_PARTS = 1500;
const partGeo = new THREE.BoxGeometry(1, 1, 1);
const partsGlow = new THREE.InstancedMesh(partGeo, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), MAX_PARTS);
const partsSolid = new THREE.InstancedMesh(partGeo, new THREE.MeshStandardMaterial({ roughness: 0.9 }), MAX_PARTS);
partsGlow.instanceMatrix.setUsage(THREE.DynamicDrawUsage); partsSolid.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
partsGlow.frustumCulled = false; partsSolid.frustumCulled = false; partsSolid.castShadow = false;
scene.add(partsGlow, partsSolid);
const PARTS = [];
const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();
/** 发射粒子：逻辑坐标 (x, y, z)；o: { vx, vy, vz, life, size, col, glow, grav, drag, spin, shrink } */
function emit(x, y, z, o) {
  if (PARTS.length >= MAX_PARTS) PARTS.shift();
  PARTS.push({ x, y, z, vx: o.vx || 0, vy: o.vy || 0, vz: o.vz || 0, life: o.life || 0.5, max: o.life || 0.5, size: o.size || 4, col: o.col || "#ffffff", glow: !!o.glow, grav: o.grav === undefined ? 300 : o.grav, drag: o.drag === undefined ? 1 : o.drag, rot: Math.random() * TAU, spin: o.spin === undefined ? 4 : o.spin, shrink: o.shrink !== false, bright: o.bright || 1.6 });
}
function burst(x, y, z, n, o) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * TAU, sp = (o.speed || 150) * (0.4 + Math.random() * 0.8), up = (o.up || 120) * (0.3 + Math.random());
    emit(x, y, z, Object.assign({}, o, { vx: Math.cos(a) * sp + (o.vx || 0), vy: Math.sin(a) * sp + (o.vy || 0), vz: up, life: (o.life || 0.6) * (0.6 + Math.random() * 0.7), size: (o.size || 4) * (0.6 + Math.random() * 0.8), col: Array.isArray(o.col) ? pick(o.col) : o.col }));
  }
}
function updateParticles(dt) {
  for (let i = PARTS.length - 1; i >= 0; i--) {
    const p = PARTS[i];
    p.life -= dt; if (p.life <= 0) { PARTS.splice(i, 1); continue; }
    p.vz -= p.grav * dt; const dr = Math.pow(p.drag, dt * 60); p.vx *= dr; p.vy *= dr;
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.rot += p.spin * dt;
    if (p.grav > 0 && p.z < 0.5 && p.vz < 0) { p.z = 0.5; p.vz *= -0.3; p.vx *= 0.6; p.vy *= 0.6; }
  }
  let gi = 0, si = 0;
  for (const p of PARTS) {
    const u = p.life / p.max, s = p.size * (p.shrink ? (0.3 + 0.7 * u) : 1);
    _q.setFromAxisAngle(_v.set(0.3, 1, 0.2).normalize(), p.rot); _s.set(s, s, s);
    _m4.compose(_v.set(p.x, p.z, p.y), _q, _s);
    _c.set(p.col);
    if (p.glow) { _c.multiplyScalar(p.bright * (0.5 + 0.5 * u)); partsGlow.setMatrixAt(gi, _m4); partsGlow.setColorAt(gi, _c); gi++; }
    else { partsSolid.setMatrixAt(si, _m4); partsSolid.setColorAt(si, _c); si++; }
  }
  partsGlow.count = gi; partsSolid.count = si;
  partsGlow.instanceMatrix.needsUpdate = true; partsSolid.instanceMatrix.needsUpdate = true;
  if (partsGlow.instanceColor) partsGlow.instanceColor.needsUpdate = true;
  if (partsSolid.instanceColor) partsSolid.instanceColor.needsUpdate = true;
}
const MT_COLS = ["#9fd8ff", "#5ab6ff", "#ff9a3a", "#d070ff"];
function emitKartParticles(k, R, dt) {
  if (k.falling) { if (Math.random() < 0.5) emit(k.x + rand(-10, 10), k.y + rand(-10, 10), k.z + 8, { vz: 80, life: 0.5, size: 4, col: k.fallKind === "lava" ? "#ff7a2a" : "#7fd0ff", glow: true, grav: 100 }); return; }
  const bx = Math.cos(k.heading), by = Math.sin(k.heading), sc = kartScale(k);
  const M = R.M, rear = -M.L * 0.5 * sc, side = (M.W / 2 + 4) * sc;
  const nx = -by, ny = bx;
  // 漂移火花（后轮）
  if (k.drift && k.onGround && Math.abs(k.speed) > 60) {
    const col = MT_COLS[k.mtLevel];
    for (const sd of [-1, 1]) {
      if (Math.random() < 0.7) emit(k.x + bx * rear + nx * side * sd, k.y + by * rear + ny * side * sd, k.z + 2, { vx: -bx * 60 + nx * sd * rand(30, 90) + rand(-30, 30), vy: -by * 60 + ny * sd * rand(30, 90) + rand(-30, 30), vz: rand(30, 110), life: 0.35, size: 2.5 + k.mtLevel * 0.6, col, glow: true, grav: 400 });
    }
    if (k.mtLevel >= 3 && Math.random() < 0.3) emit(k.x + bx * rear, k.y + by * rear, k.z + 6, { vz: 60, life: 0.5, size: 5, col: "#d070ff", glow: true, grav: 0 });
  }
  // 喷射火焰（排气管）
  if (k.boostT > 0) {
    for (const sd of [-1, 1]) {
      emit(k.x + bx * rear + nx * side * 0.55 * sd, k.y + by * rear + ny * side * 0.55 * sd, k.z + 7, { vx: -bx * rand(120, 240) + rand(-20, 20), vy: -by * rand(120, 240) + rand(-20, 20), vz: rand(-10, 30), life: 0.28, size: 5, col: pick(["#ff5a1f", "#ffb82e", "#fff3a0"]), glow: true, grav: 0 });
    }
    if (Math.random() < 0.5) emit(k.x + bx * rear, k.y + by * rear, k.z + 6, { vx: -bx * 60, vy: -by * 60, vz: 40, life: 0.5, size: 6, col: "#6a6a7a", glow: false, grav: -40 });
  }
  // 越野尘土 / 泥浆
  if (k.offroad && k.onGround && Math.abs(k.speed) > 80 && Math.random() < 0.6) emit(k.x + bx * rear + nx * rand(-side, side), k.y + by * rear + ny * rand(-side, side), k.z + 2, { vx: -bx * 40 + rand(-20, 20), vy: -by * 40 + rand(-20, 20), vz: rand(30, 80), life: 0.6, size: 5, col: G.T && G.T.def.theme === "woods" ? pick(["#7a5a3a", "#5fa838"]) : pick(["#5a5560", "#8a7a6a"]), glow: false, grav: 200 });
  // 缩小：紫色闪烁
  if (k.shrinkT > 0 && Math.random() < 0.3) emit(k.x + rand(-10, 10), k.y + rand(-10, 10), k.z + rand(4, 16), { vz: 30, life: 0.4, size: 2.5, col: "#c58bff", glow: true, grav: 0 });
  // 减速：蛛丝
  if (k.slowT > 0 && Math.random() < 0.4) emit(k.x + rand(-12, 12), k.y + rand(-12, 12), k.z + rand(2, 12), { vz: 10, life: 0.5, size: 2, col: "#f0f0f8", glow: false, grav: 20 });
  // 尾流
  if (k.slipT > 0.2 && Math.random() < 0.5) emit(k.x + bx * (M.L * 0.6) + nx * rand(-side, side), k.y + by * (M.L * 0.6) + ny * rand(-side, side), k.z + 8, { vx: -bx * 200, vy: -by * 200, life: 0.3, size: 2, col: "#7dff7d", glow: true, grav: 0 });
  // 空中特技 / 滑翔 / 反重力电光粒子
  if (k.trickT > 0 && Math.random() < 0.8) emit(k.x, k.y, k.z + 10, { vz: 0, life: 0.4, size: 4, col: k.pal.ui, glow: true, grav: 0 });
  if (k.gliding && Math.random() < 0.7) emit(k.x - bx * 12 + nx * rand(-24, 24), k.y - by * 12 + ny * rand(-24, 24), k.z + 36, { vx: -bx * 120, vy: -by * 120, life: 0.35, size: 3, col: "#38f0ff", glow: true, grav: 0 });
  if (k.antiGrav && k.onGround && Math.abs(k.speed) > 80 && Math.random() < 0.55) {
    for (const sd of [-1, 1]) emit(k.x + nx * side * sd, k.y + ny * side * sd, k.z + 3, { vx: -bx * 80, vy: -by * 80, vz: rand(10, 40), life: 0.28, size: 2.8, col: pick(["#38f0ff", "#ff4de8"]), glow: true, grav: 0 });
  }
}

// =====================================================================
//  投射物 / 陷阱
// =====================================================================
const projRecs = new Map(), trapRecs = new Map();
function tntBuilder(fuse) {
  const S = new VoxBuilder(), Gb = new VoxBuilder();
  S.box(0, 7, 0, 14, 14, 14, "#d83a3a", { j: 0.05 }); S.box(0, 7, 0, 14.4, 5, 14.4, "#f4f0e0");
  S.box(0, 15, 0, 2, 3, 2, "#4a3a2a"); if (fuse) Gb.box(0, 17.5, 0, 3, 3, 3, "#ffcf3d");
  return voxGroup(S, Gb, true);
}
function arrowBuilder() { const S = new VoxBuilder(); S.box(0, 0, 0, 22, 1.6, 1.6, "#8a6a3a"); S.box(11, 0, 0, 4, 3, 3, "#d8dde6"); S.box(-10, 0, 0, 4, 3.5, 1, "#ff5d5d"); return voxGroup(S, null, false); }
function webBuilder() { const S = new VoxBuilder(); for (let i = 0; i < 4; i++) S.box(0, 1, 0, 34, 1.2, 2.2, "#f0f0f8", { ry: i * Math.PI / 4 }); S.box(0, 1.2, 0, 10, 1.4, 10, "#f0f0f8", { ry: 0.4 }); return voxGroup(S, null, false); }
function syncProjectiles() {
  const seen = new Set();
  for (const p of G.projs) {
    const id = p.id || (p.id = Math.random());
    seen.add(id);
    let r = projRecs.get(id);
    if (!r) {
      let g;
      if (p.kind === "tnt") g = tntBuilder(true);
      else if (p.kind === "creeper") g = creeperBuilder("#5aa04a", "#3f7a34");
      else g = arrowBuilder();
      scene.add(g); r = { g, p }; projRecs.set(id, r);
    }
    r.g.position.set(p.x, p.z, p.y);
    if (p.kind === "tnt") { r.g.rotation.set(p.t * 5, p.t * 3, 0); r.g.position.y += 7; const fl = Math.floor(p.t * 8) % 2 === 0; r.g.scale.setScalar(fl ? 1.08 : 1); if (Math.random() < 0.6) emit(p.x, p.y, p.z + 18, { vz: 50, life: 0.25, size: 2, col: "#ffcf3d", glow: true, grav: 0 }); }
    else if (p.kind === "creeper") { r.g.rotation.y = -p.heading; r.g.scale.setScalar(0.75 + Math.sin(p.t * 20) * 0.03); r.g.position.y += Math.abs(Math.sin(p.t * 10)) * 2; }
    else { r.g.rotation.y = -p.heading; }
  }
  for (const [id, r] of projRecs) if (!seen.has(id)) { scene.remove(r.g); projRecs.delete(id); }
  const seen2 = new Set();
  for (const tr of G.traps) {
    const id = tr.id || (tr.id = Math.random());
    seen2.add(id);
    let r = trapRecs.get(id);
    if (!r) { const g = tr.kind === "web" ? webBuilder() : tntBuilder(false); scene.add(g); r = { g }; trapRecs.set(id, r); }
    r.g.position.set(tr.x, tr.z + 0.5, tr.y);
    if (tr.kind === "web") r.g.rotation.y = tr.t * 0.3; else r.g.rotation.y = 0.5;
    const appear = clamp(tr.t * 4, 0, 1); r.g.scale.setScalar(appear);
  }
  for (const [id, r] of trapRecs) if (!seen2.has(id)) { scene.remove(r.g); trapRecs.delete(id); }
}

// =====================================================================
//  特效事件
// =====================================================================
const RINGS = [];   // 地面冲击环
function ring(x, y, z, col, size, life) { const m = new THREE.Mesh(ringGeo, addMat(col, 0.9)); m.position.set(x, z + 1.5, y); scene.add(m); RINGS.push({ m, t: 0, life, size }); }
const BOLTS = [];
function consumeFx() {
  while (FX_QUEUE.length) {
    const e = FX_QUEUE.shift();
    switch (e.kind) {
      case "boostStart": { const k = e.k, bx = Math.cos(k.heading), by = Math.sin(k.heading); burst(k.x - bx * 14, k.y - by * 14, k.z + 6, 14 + e.level * 6, { speed: 120, up: 80, life: 0.5, size: 5, col: e.level >= 3 ? ["#ff5a1f", "#ffb82e", "#fff3a0"] : [MT_COLS[e.level], "#ffffff"], glow: true, grav: 100, vx: -bx * 100, vy: -by * 100 }); ring(k.x, k.y, k.gz, MT_COLS[Math.min(3, e.level)], 50, 0.4); break; }
      case "driftStart": break;
      case "wallHit": burst(e.x + e.nx * 10, e.y + e.ny * 10, e.z + 6, 8 + Math.round(e.str * 10), { speed: 120, up: 100, life: 0.5, size: 4, col: ["#9a9a9a", "#6e6e6e", "#c8c8c8"], glow: false, grav: 400 }); if (e.str > 0.5) G.shake = Math.max(G.shake, 0.25); break;
      case "bump": burst(e.x, e.y, e.z, 8, { speed: 100, up: 120, life: 0.35, size: 3, col: ["#ffd43b", "#ffffff"], glow: true, grav: 300 }); break;
      case "explosion": {
        burst(e.x, e.y, e.z + 6, 40, { speed: 260, up: 220, life: 0.8, size: 8, col: ["#ff5a1f", "#ffb82e", "#fff3a0", "#ff3a1a"], glow: true, grav: 200 });
        burst(e.x, e.y, e.z + 6, 22, { speed: 160, up: 180, life: 1.1, size: 6, col: ["#3a3a3a", "#5a5a5a", "#2a2a2a"], glow: false, grav: 350 });
        ring(e.x, e.y, e.z, "#ffb82e", e.r * 2.2, 0.5); ring(e.x, e.y, e.z, "#ff5a1f", e.r * 1.4, 0.35);
        flashLight(e.x, e.y, e.z + 30, "#ffb060", 3.5, 500, 0.4);
        break;
      }
      case "boxBreak": burst(e.x, e.y, e.z, 18, { speed: 140, up: 160, life: 0.6, size: 4, col: ["#c070ff", "#ffe066", "#ffffff"], glow: true, grav: 300 }); break;
      case "pearlOut": burst(e.x, e.y, e.z, 24, { speed: 90, up: 160, life: 0.7, size: 4, col: [e.col, "#ffffff"], glow: true, grav: -50 }); ring(e.x, e.y, e.z - 10, e.col, 60, 0.5); break;
      case "pearlIn": burst(e.x, e.y, e.z, 24, { speed: 120, up: 60, life: 0.6, size: 4, col: [e.col, "#ffffff"], glow: true, grav: 100 }); ring(e.x, e.y, e.z - 10, e.col, 70, 0.5); flashLight(e.x, e.y, e.z + 20, e.col, 2, 300, 0.4); break;
      case "shieldOn": ring(e.x, e.y, e.z, "#ffd43b", 60, 0.5); burst(e.x, e.y, e.z + 10, 12, { speed: 60, up: 120, life: 0.5, size: 3, col: "#ffd43b", glow: true, grav: -100 }); break;
      case "shieldPop": burst(e.x, e.y, e.z + 12, 24, { speed: 200, up: 120, life: 0.5, size: 4, col: ["#ffd43b", "#ffffff"], glow: true, grav: 200 }); ring(e.x, e.y, e.z, "#ffd43b", 80, 0.4); break;
      case "bolt": { const m = mkBeam("#e0c8ff", 16, 600, 0.9); m.position.set(e.x, e.z, e.y); scene.add(m); BOLTS.push({ m, t: 0 }); burst(e.x, e.y, e.z + 10, 20, { speed: 160, up: 160, life: 0.5, size: 4, col: ["#c58bff", "#ffffff", "#ffe766"], glow: true, grav: 200 }); flashLight(e.x, e.y, e.z + 60, "#d0b0ff", 3, 500, 0.3); break; }
      case "webHit": burst(e.x, e.y, e.z + 8, 14, { speed: 80, up: 90, life: 0.6, size: 3, col: "#f0f0f8", glow: false, grav: 100 }); break;
      case "lavaSplash": burst(e.x, e.y, e.z + 4, 26, { speed: 140, up: 220, life: 0.8, size: 6, col: ["#ff7a2a", "#ffb82e", "#ff3a1a"], glow: true, grav: 400 }); flashLight(e.x, e.y, e.z + 20, "#ff7a2a", 2.5, 400, 0.5); break;
      case "waterSplash": burst(e.x, e.y, e.z + 4, 26, { speed: 140, up: 220, life: 0.8, size: 5, col: ["#7fd0ff", "#ffffff", "#3fa9f5"], glow: true, grav: 400 }); break;
      case "lavaSplat": burst(e.x, e.y, e.z + 4, 20, { speed: 130, up: 180, life: 0.7, size: 5, col: ["#ff7a2a", "#ffb82e"], glow: true, grav: 400 }); ring(e.x, e.y, e.z, "#ff5a2a", 70, 0.4); break;
      case "respawn": ring(e.x, e.y, e.z, "#9ff0ff", 60, 0.6); burst(e.x, e.y, e.z + 10, 16, { speed: 60, up: 140, life: 0.6, size: 3, col: ["#9ff0ff", "#ffffff"], glow: true, grav: -80 }); break;
      case "finish": for (let i = 0; i < 60; i++) emit(e.x + rand(-80, 80), e.y + rand(-80, 80), e.z + rand(60, 160), { vx: rand(-40, 40), vy: rand(-40, 40), vz: rand(-20, 40), life: 2.2, size: 4, col: pick(["#ff5d5d", "#ffd43b", "#62d95f", "#3fa9f5", "#c58bff", "#ffffff"]), glow: false, grav: 60, drag: 0.98, spin: 6, shrink: false }); break;
      case "launch": burst(e.x, e.y, e.z, 10, { speed: 80, up: 60, life: 0.5, size: 4, col: ["#9a7a4c", "#c8a870"], glow: false, grav: 300 }); break;
      case "horn": break;
    }
  }
}
function updateFxObjects(dt) {
  for (let i = RINGS.length - 1; i >= 0; i--) {
    const r = RINGS[i]; r.t += dt; const u = r.t / r.life;
    if (u >= 1) { scene.remove(r.m); r.m.material.dispose(); RINGS.splice(i, 1); continue; }
    const s = r.size * (0.2 + 0.8 * easeOut(u)); r.m.scale.set(s, 1, s); r.m.material.opacity = 0.9 * (1 - u);
  }
  for (let i = BOLTS.length - 1; i >= 0; i--) {
    const b = BOLTS[i]; b.t += dt;
    if (b.t > 0.35) { scene.remove(b.m); b.m.material.dispose(); BOLTS.splice(i, 1); continue; }
    b.m.material.opacity = 0.9 * (1 - b.t / 0.35); b.m.scale.x = b.m.scale.z = 16 * (1 + b.t * 3);
  }
  for (let i = dynLights.length - 1; i >= 0; i--) { const l = dynLights[i]; l.life -= dt; if (l.life <= 0) { dynLights.splice(i, 1); continue; } l.i = l.i * (l.life / l.max); }
}

// =====================================================================
//  相机：每位玩家各自第一人称（默认）/ 追尾；双人时上下分屏；大厅与结算为环绕镜头
// =====================================================================
const cams = [new THREE.PerspectiveCamera(72, 16 / 9, 3, 9000), new THREE.PerspectiveCamera(72, 16 / 9, 3, 9000)];
const camState = [{ yaw: 0, fov: 72, inited: false }, { yaw: 0, fov: 72, inited: false }];
const orbit = { x: 0, y: 0, dist: 2000, heading: 0, inited: false };
const renderPass = composer.passes[0];
let VIEWS = [];   // 本帧视口列表 { k, cam, st, x, y, w, h }（WebGL 像素坐标，y 向上）
const PITCH_ORBIT = 52 * Math.PI / 180;
const _lookAt = new THREE.Vector3();
/** 计算本帧视口布局：1 人全屏，2 人上下分屏 */
function layoutViews() {
  const racing = G.phase === "race" || G.phase === "countdown";
  const hs = racing ? G.humans : [];
  VIEWS = [];
  if (hs.length >= 2) {
    VIEWS.push({ k: hs[0], cam: cams[0], st: camState[0], x: 0, y: Math.floor(H / 2), w: W, h: Math.ceil(H / 2) });   // 上半：P1
    VIEWS.push({ k: hs[1], cam: cams[1], st: camState[1], x: 0, y: 0, w: W, h: Math.floor(H / 2) });                 // 下半：P2
  } else VIEWS.push({ k: hs[0] || null, cam: cams[0], st: camState[0], x: 0, y: 0, w: W, h: H });
}
/** 环绕镜头（大厅 / 结算） */
function updateOrbitCam(cam, dt) {
  const T = G.phase === "lobby" ? getTrackPreview(G.settings.track) : G.T;
  if (!T) return;
  let tx, ty, dist;
  if (G.phase === "lobby" || !G.humans.length) {
    const b = T.bounds; tx = (b.x0 + b.x1) / 2; ty = (b.y0 + b.y1) / 2; dist = Math.max(b.x1 - b.x0, b.y1 - b.y0) * 1.15 + 600;
  } else { const k = G.humans[0]; tx = k.x; ty = k.y; dist = 420; }
  const heading = animT * 0.12;
  if (!orbit.inited) { orbit.x = tx; orbit.y = ty; orbit.dist = dist; orbit.inited = true; }
  const kk = Math.min(1, dt * 2);
  orbit.x += (tx - orbit.x) * kk; orbit.y += (ty - orbit.y) * kk; orbit.dist += (dist - orbit.dist) * kk; orbit.heading = heading;
  const ox = Math.cos(PITCH_ORBIT) * Math.cos(heading), oy = Math.sin(PITCH_ORBIT), oz = Math.cos(PITCH_ORBIT) * Math.sin(heading);
  cam.fov = 30; cam.near = Math.max(20, orbit.dist * 0.15); cam.far = orbit.dist * 6 + 3000; cam.aspect = W / H;
  cam.position.set(orbit.x + ox * orbit.dist, 10 + oy * orbit.dist, orbit.y + oz * orbit.dist);
  cam.up.set(0, 1, 0); cam.lookAt(orbit.x, 10, orbit.y); cam.updateProjectionMatrix();
  shadowFocus(orbit.x, orbit.y, clamp(orbit.dist * 0.9, 700, 2600));
}
/** 玩家视口相机：第一人称 / 追尾 */
function updateKartCam(v, dt) {
  const k = v.k, st = v.st, cam = v.cam, fp = k.camMode !== "chase";
  // 偏航：跟随车头，漂移时略向滑行方向，打转时跟着转
  const targetYaw = k.heading + (k.drift ? -k.drift * 0.18 : 0) + k.spinA * 0.7;
  if (!st.inited) { st.yaw = targetYaw; st.inited = true; }
  st.yaw += angDiff(targetYaw, st.yaw) * Math.min(1, dt * (fp ? 11 : 6));
  const cy = Math.cos(st.yaw), sy = Math.sin(st.yaw), sc = kartScale(k);
  const spdR = clamp(Math.abs(k.speed) / PH.TOP, 0, 1.4);
  const targetFov = fp ? 74 + spdR * 8 + (k.boostT > 0 ? 8 : 0) : 62 + spdR * 4 + (k.boostT > 0 ? 6 : 0);
  st.fov += (targetFov - st.fov) * Math.min(1, dt * 4);
  // 震动
  let shake = G.shake || 0; if (k.bumpT > 0) shake = Math.max(shake, k.bumpT * 0.8); if (k.hurtT > 0) shake = Math.max(shake, k.hurtT * 0.5);
  const shx = shake ? rand(-1, 1) * shake * 3 : 0, shz = shake ? rand(-1, 1) * shake * 3 : 0;
  // 越野 / 高速颠簸
  const bob = (k.onGround && Math.abs(k.speed) > 60 ? Math.sin(k.t * (k.offroad ? 38 : 22)) * (k.offroad ? 1.6 : 0.5) * spdR : 0);
  const hx = Math.cos(k.heading), hy = Math.sin(k.heading);
  let ex, ey, ez, lx, ly, lz;
  if (fp) {
    // 驾驶员眼睛位置（座椅上方、略靠后），视线沿偏航方向略向下，能看到车头盖
    ex = k.x - hx * 4 * sc + shx; ey = k.y - hy * 4 * sc + shz; ez = k.z + 31 * sc + bob;
    const pitchDown = 0.1 - (k.onGround ? 0 : clamp(k.vz / 400, -0.25, 0.25));
    lx = ex + cy * 120; ly = ey + sy * 120; lz = ez - 120 * Math.tan(pitchDown);
  } else {
    const back = 92, up = 46;
    ex = k.x - cy * back + shx; ey = k.y - sy * back + shz; ez = k.z + up + bob * 0.5;
    lx = k.x + cy * 40; ly = k.y + sy * 40; lz = k.z + 14;
    // 追尾镜头避免钻进地面（传入 k.z 支持立交桥）
    const pr = trackProject(G.T, ex, ey, k.hint, k.z); ez = Math.max(ez, pr.z + rampHeight(G.T, pr.s) + 24);
  }
  cam.fov = st.fov; cam.near = fp ? 4 : 6; cam.far = 7000;
  cam.position.set(ex, ez, ey);
  cam.up.set(0, 1, 0); _lookAt.set(lx, lz, ly); cam.lookAt(_lookAt);
  const roll = -(k.steer * 0.035 + (k.drift || 0) * 0.07) * (fp ? 1 : 0.5) + (k.falling ? k.spinA * 0.2 : 0);
  cam.rotateZ(roll);
}
/** 阴影相机聚焦区域 */
function shadowFocus(x, y, r) {
  sun.position.set(x - 700, 1400, y + 600); sun.target.position.set(x, 0, y);
  sun.shadow.camera.left = -r; sun.shadow.camera.right = r; sun.shadow.camera.top = r; sun.shadow.camera.bottom = -r; sun.shadow.camera.updateProjectionMatrix();
  rim.position.set(x + 800, 600, y - 900); rim.target.position.set(x, 0, y);
}
function updateCameras(dt) {
  layoutViews();
  if (!VIEWS[0].k) { updateOrbitCam(cams[0], dt); return; }
  for (const v of VIEWS) { v.cam.aspect = v.w / Math.max(1, v.h); updateKartCam(v, dt); v.cam.updateProjectionMatrix(); }
  // 阴影覆盖全部真人
  let sx = 0, sy = 0, n = 0, far = 0;
  for (const v of VIEWS) { sx += v.k.x; sy += v.k.y; n++; }
  sx /= n; sy /= n;
  for (const v of VIEWS) far = Math.max(far, Math.hypot(v.k.x - sx, v.k.y - sy));
  shadowFocus(sx, sy, clamp(far + 900, 900, 2600));
}
/** 为某个视口生成投影函数（叠加层逻辑坐标，相对视口左上角） */
const _pv = new THREE.Vector3();
function projectorFor(v) {
  const ui = G.view.scale, cam = v.cam;
  return (x, y, z) => {
    _pv.set(x, z, y).project(cam);
    if (_pv.z > 1) return null;
    return { x: (_pv.x * 0.5 + 0.5) * v.w / ui, y: (-_pv.y * 0.5 + 0.5) * v.h / ui };
  };
}

// =====================================================================
//  渲染 / HUD 层
// =====================================================================
/** 第一人称时隐藏自己车上的驾驶员头部与披风（相机就在头部位置） */
function setDriverVisible(k, vis) {
  const R = kartRigs.get(k.id); if (!R) return;
  if (R.N.head) R.N.head.visible = vis;
  if (R.N.cape) R.N.cape.visible = vis;
}
function render3D(dt) {
  syncTrack();
  updateCameras(dt);
  updateEnv(dt);
  consumeFx();
  updateFxObjects(dt);
  if (!G.paused) updateParticles(dt);
  // 点光源围绕各视口玩家
  const focus = VIEWS[0].k ? VIEWS.map(v => [v.k.x, v.k.y]) : [[orbit.x, orbit.y]];
  syncLights(focus);
  waterMat.uniforms.t.value = animT; lavaMat.uniforms.t.value = animT;
  syncDynamicTrackObjects(dt);
  syncKarts(dt);
  syncProjectiles();
  bloom.strength = 0.32 + (G.flash > 0 ? G.flash * 1.5 : 0);
  renderer.shadowMap.needsUpdate = true;   // 每帧只烘焙一次阴影，供多个视口复用
  if (VIEWS.length === 1) {
    renderer.setScissorTest(false); renderer.setViewport(0, 0, W, H);
    const v = VIEWS[0];
    if (v.k && v.k.camMode !== "chase") setDriverVisible(v.k, false);
    renderPass.camera = v.cam;
    composer.render();
    if (v.k) setDriverVisible(v.k, true);
  } else {
    // 分屏：逐视口直接渲染（不走后处理）
    renderer.setScissorTest(true);
    for (const v of VIEWS) {
      renderer.setViewport(v.x, v.y, v.w, v.h); renderer.setScissor(v.x, v.y, v.w, v.h);
      if (v.k.camMode !== "chase") setDriverVisible(v.k, false);
      renderer.render(scene, v.cam);
      setDriverVisible(v.k, true);
    }
    renderer.setScissorTest(false);
  }
}
function drawHUDLayer(dt) {
  const g = ctx;
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, hc.width, hc.height);
  g.setTransform(HDPR, 0, 0, HDPR, 0, 0);
  if (G.flash > 0) { g.fillStyle = "rgba(220,200,255," + clamp(G.flash, 0, 0.7) + ")"; g.fillRect(0, 0, W, H); }
  const ui = G.view.scale, lw = W / ui, lh = H / ui;
  g.setTransform(HDPR * ui, 0, 0, HDPR * ui, 0, 0);
  HUD.animT = animT;
  if (G.phase === "lobby") drawLobby(g, lw, lh);
  else if (G.phase === "results" || G.phase === "cup" || G.phase === "cupFinal") drawResults(g, lw, lh);
  else {
    // 视口 → 叠加层逻辑坐标（2D 画布 y 向下，与 WebGL 视口 y 相反）
    const views = VIEWS.filter(v => v.k).map(v => ({ k: v.k, x: v.x / ui, y: (H - v.y - v.h) / ui, w: v.w / ui, h: v.h / ui, project: projectorFor(v) }));
    if (views.length) drawRaceHUD(g, lw, lh, views);
    if (G.paused) drawPause(g, lw, lh);
    else if (UI.showHelp) drawHelp(g, lw, lh);
  }
  if (muted) txt(g, "🔇 静音", lw / 2, lh - 14, 13, "#fff", "center", null, 3);
}

// =====================================================================
//  事件 / 主循环
// =====================================================================
function resize() {
  W = innerWidth; H = innerHeight;
  DPR = Math.min(1.5, window.devicePixelRatio || 1); HDPR = Math.min(2, window.devicePixelRatio || 1);
  renderer.setPixelRatio(DPR); renderer.setSize(W, H, false);
  composer.setPixelRatio(DPR); composer.setSize(W, H);
  for (const c of cams) { c.aspect = W / H; c.updateProjectionMatrix(); }
  hc.width = Math.floor(W * HDPR); hc.height = Math.floor(H * HDPR);
  G.view.w = W; G.view.h = H; G.view.scale = clamp(Math.min(W / 1280, H / 720), 0.55, 1.6);
}
addEventListener("resize", resize);

function pauseNav(d) { const n = pauseItems().length; G.pauseSel = (G.pauseSel + d + n) % n; sfx("ui"); }
function onGlobalKey(code) {
  if (code === "KeyM") { toggleMute(); return; }
  if (code === "KeyF") { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen && document.documentElement.requestFullscreen().catch(() => {}); return; }
  if (code === "KeyH") { UI.showHelp = !UI.showHelp; sfx("ui"); return; }
  if (UI.showHelp) { if (code === "Escape") UI.showHelp = false; return; }
  if (G.phase === "lobby") { if (code === "Enter" || code === "NumpadEnter") tryStart(); return; }
  if (G.phase === "results" || G.phase === "cup" || G.phase === "cupFinal") {
    if (code === "Enter" || code === "Space" || code === "NumpadEnter" || code === "KeyJ") resultsConfirm();
    else if (code === "KeyR" || code === "KeyY") { if (G.phaseT > 1.2) rematch(); }
    return;
  }
  if (code === "KeyP" || code === "Escape") { togglePause(); return; }
  if (G.paused) {
    if (code === "ArrowUp" || code === "KeyW" || code === "Numpad8" || code === "KeyT") pauseNav(-1);
    else if (code === "ArrowDown" || code === "KeyS" || code === "Numpad5" || code === "KeyG") pauseNav(1);
    else if (code === "Enter" || code === "Space" || code === "NumpadEnter" || code === "KeyJ" || code === "Period" || code === "KeyR" || code === "Numpad0") pauseAction(pauseItems()[G.pauseSel]);
  }
}
addEventListener("keydown", e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (GAME_KEYS.has(e.code) || e.code === "Tab") e.preventDefault();
  if (e.repeat) return;
  keysDown.set(e.code, performance.now()); keysEdge.add(e.code);
  ensureAudio();
  onGlobalKey(e.code);
});
addEventListener("keyup", e => { keysDown.delete(e.code); });
addEventListener("blur", () => { clearInput(); if (G.phase === "race" && !G.paused) togglePause(); });
document.addEventListener("visibilitychange", () => { if (document.hidden) { clearInput(); if (G.phase === "race" && !G.paused) togglePause(); } });
addEventListener("gamepadconnected", () => { ensureAudio(); });
function hitRect(list, x, y) { for (const r of list) if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) return r; return null; }
hc.addEventListener("pointerdown", e => {
  ensureAudio();
  const ui = G.view.scale, x = e.clientX / ui, y = e.clientY / ui;
  if (UI.showHelp) { UI.showHelp = false; return; }
  if (G.phase === "lobby") {
    const r = hitRect(UI.rects, x, y); if (!r) return;
    if (r.join !== undefined) { const freeKb = [0, 1, 2, 3].find(i => !kbSlot(i)); if (freeKb !== undefined) joinSlot({ kbIndex: freeKb }); }
    else if (r.slot !== undefined) slotType(G.slots[r.slot], r.d);
    else if (r.track) setTrack(1);
    else if (r.setting === "mode") toggleMode(); else if (r.setting === "ai") cycleAI(); else if (r.setting === "laps") cycleLaps();
    else if (r.start) tryStart();
  } else if (G.phase === "results" || G.phase === "cup" || G.phase === "cupFinal") {
    const r = hitRect(UI.rects, x, y); if (!r) return;
    if (r.confirm) resultsConfirm(); else if (r.rematch && G.phaseT > 1.2) rematch();
  } else if (G.paused) {
    const r = hitRect(UI.pauseRects, x, y); if (r) { G.pauseSel = r.i; pauseAction(pauseItems()[r.i]); }
  }
});
hc.addEventListener("pointermove", e => {
  if (!G.paused) return;
  const ui = G.view.scale, r = hitRect(UI.pauseRects, e.clientX / ui, e.clientY / ui); if (r) G.pauseSel = r.i;
});

/** 手柄的全局操作（暂停菜单 / 结算确认 / 帮助） */
function handlePadsGlobal() {
  for (const pd of PADS) {
    if (!pd) continue;
    if (UI.showHelp) { if (pd.bEdge || pd.startEdge || pd.aEdge) UI.showHelp = false; continue; }
    if (G.phase === "results" || G.phase === "cup" || G.phase === "cupFinal") {
      if (pd.aEdge || pd.startEdge) resultsConfirm();
      else if (pd.yEdge && G.phaseT > 1.2) rematch();
    } else if (G.phase === "race" || G.phase === "countdown") {
      const mine = G.humans.find(k => k.padIndex === pd.index);
      // Back / View 只切这只手柄自己的视角，不影响另一位玩家
      if (pd.backEdge && mine) { toggleKartCam(mine); continue; }
      if (G.paused) {
        if (pd.upEdge) pauseNav(-1); else if (pd.downEdge) pauseNav(1);
        else if (pd.aEdge) pauseAction(pauseItems()[G.pauseSel]);
        else if (pd.bEdge || pd.startEdge) togglePause();
      } else if (pd.startEdge && mine) togglePause();
    }
  }
}

let lastT = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  let dt = (now - lastT) / 1000; lastT = now;
  if (!(dt > 0)) dt = 1 / 60;
  dt = Math.min(dt, 0.1);
  pollPads();
  pollCamKeys();
  handlePadsGlobal();
  if (!G.paused) animT += dt;
  updateGame(dt);
  endFrameInput();
  render3D(dt);
  drawHUDLayer(dt);
}

resize();
(function init() {
  const params = new URLSearchParams(location.search);
  const np = parseInt(params.get("players"), 10), nt = parseInt(params.get("track"), 10), lv = parseInt(params.get("ai"), 10);
  if (nt >= 1 && nt <= TRACKS.length) G.settings.track = nt - 1;
  if (lv >= 0 && lv <= 2) G.settings.aiLevel = lv;
  if (params.get("cup")) G.settings.mode = "cup";
  if (np >= 1 && np <= 4) { for (let i = 0; i < np; i++) joinSlot({ kbIndex: i }); tryStart(); }
  syncTrack();
  renderer.compile(scene, cams[0]);
  const ld = document.getElementById("loading");
  if (ld) ld.classList.add("hide");
  requestAnimationFrame(frame);
})();
window.__kart = { G, TRACKS, startRace, toLobby, scene, cams, renderer, emit, burst, PARTS };
