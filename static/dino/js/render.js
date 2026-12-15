import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";

// =====================================================================
//  恐龙地下城 · 3D 体素渲染（three.js）
//  场景 / 斜上帝视角相机 / 光照阴影 / 体素区块 / 建筑屋顶 / 传送门 / 实体骨骼同步 / 特效 / 预警贴花 / 后处理 / 主循环
//  游戏逻辑坐标 (x, y, z) → three (x, z↑, y)
//  依赖经典脚本中的全局：G, world, LV, SPECIES, SKINS, PLAYER_*, UI, HUD, buildDinoModel, poseDino, buildChunkGeo ...
// =====================================================================

const glc = document.getElementById("gl"), hc = document.getElementById("c"), ctx = hc.getContext("2d");
let W = innerWidth, H = innerHeight, DPR = 1, HDPR = 1, vignette = null;
const Y_AXIS = new THREE.Vector3(0, 1, 0), GROUND = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const PITCH = 52 * Math.PI / 180, D0 = 1200, ZOOM_MIN = 0.6;

// ---------- 渲染器 / 场景 / 相机 ----------
const renderer = new THREE.WebGLRenderer({ canvas: glc, antialias: false, powerPreference: "high-performance", stencil: false });
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.92;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x2a3f6b);
scene.fog = new THREE.Fog(0x2a3f6b, 1200, 2200);
const camera = new THREE.PerspectiveCamera(30, 16 / 9, 30, 9000);

// ---------- 灯光 ----------
const SUN_DIR = new THREE.Vector3(-0.55, 1.0, 0.45).normalize();
const sun = new THREE.DirectionalLight(0xfff1d6, 2.6);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0005; sun.shadow.normalBias = 3;
sun.shadow.camera.near = 300; sun.shadow.camera.far = 5000;
const hemi = new THREE.HemisphereLight(0x9ec9ff, 0x4f7a3a, 0.9);
const rim = new THREE.DirectionalLight(0x7fa9ff, 0.5);
scene.add(sun, sun.target, hemi, rim, rim.target);
/** 各群系光照氛围 */
const ENV = [
  { bg: "#2a3f6b", sun: "#fff1d6", sunI: 2.3, sky: "#9ec9ff", gnd: "#4f7a3a", hemiI: 0.8, rim: "#7fa9ff", rimI: 0.5 },
  { bg: "#5a3f5e", sun: "#ffd9a8", sunI: 2.3, sky: "#ffd2a8", gnd: "#8a6a3a", hemiI: 0.7, rim: "#ff9f6a", rimI: 0.45 },
  { bg: "#8fb4d8", sun: "#eef6ff", sunI: 1.35, sky: "#dff0ff", gnd: "#8fa8c0", hemiI: 0.55, rim: "#bfe0ff", rimI: 0.5 },
  { bg: "#1a0d14", sun: "#ff9c6a", sunI: 1.6, sky: "#6a3238", gnd: "#2a1016", hemiI: 0.75, rim: "#ff5a2a", rimI: 0.6 },
].map(e => ({ bg: new THREE.Color(e.bg), sun: new THREE.Color(e.sun), sunI: e.sunI, sky: new THREE.Color(e.sky), gnd: new THREE.Color(e.gnd), hemiI: e.hemiI, rim: new THREE.Color(e.rim), rimI: e.rimI }));
function updateEnv(dt) {
  const T = ENV[G.biome] || ENV[0], k = Math.min(1, dt * 1.5);
  scene.background.lerp(T.bg, k); scene.fog.color.copy(scene.background);
  sun.color.lerp(T.sun, k); sun.intensity += (T.sunI - sun.intensity) * k;
  hemi.color.lerp(T.sky, k); hemi.groundColor.lerp(T.gnd, k); hemi.intensity += (T.hemiI - hemi.intensity) * k;
  rim.color.lerp(T.rim, k); rim.intensity += (T.rimI - rim.intensity) * k;
}
// 点光源池：分配给最近的篝火 / 水晶 / 岩浆 / 路灯 / 传送门
const LIGHTS = [];
for (let i = 0; i < 10; i++) { const l = new THREE.PointLight(0xffffff, 0, 300, 2); scene.add(l); LIGHTS.push(l); }

// ---------- 后处理：HDR + 泛光 ----------
const rt = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, samples: 4 });
const composer = new EffectComposer(renderer, rt);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(2, 2), 0.5, 0.5, 1.15);
composer.addPass(bloom);
composer.addPass(new OutputPass());

// ---------- 材质 ----------
const MAT_SOLID = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0 });
const MAT_GLOW = new THREE.MeshBasicMaterial({ vertexColors: true }); MAT_GLOW.color.setScalar(1.7);
const MAT_PART = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0 });
const MAT_PART_ADD = new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }); MAT_PART_ADD.color.setScalar(1.3);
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
  gl_FragColor = vec4(c, 0.8);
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
const _geoCache = new WeakMap();   // 纯数据对象 → BufferGeometry（数据对象本身由 props.js 缓存）
function geoCached(d) { let g = _geoCache.get(d); if (!g) { g = geoFrom(d); _geoCache.set(d, g); } return g; }
const _colCache = new Map();
/** 解析 "#hex" / "rgba(r,g,b,a)" → { c: Color, a } */
function parseCol(s) {
  let r = _colCache.get(s);
  if (r) return r;
  const c = new THREE.Color(); let a = 1;
  const m = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)/.exec(s);
  if (m) { c.setRGB(+m[1] / 255, +m[2] / 255, +m[3] / 255, THREE.SRGBColorSpace); if (m[4] !== undefined) a = +m[4]; }
  else c.set(s);
  r = { c, a }; _colCache.set(s, r);
  return r;
}
function solidGlowGroup(gd, castShadow) {
  const grp = new THREE.Group();
  if (gd.solid) { const m = new THREE.Mesh(geoCached(gd.solid), MAT_SOLID); m.castShadow = !!castShadow; m.receiveShadow = true; grp.add(m); }
  if (gd.glow) grp.add(new THREE.Mesh(geoCached(gd.glow), MAT_GLOW));
  return grp;
}

// =====================================================================
//  区块网格（关卡一次性构建；墙体被破坏后按脏区块重建）
// =====================================================================
const chunkRecs = new Map();
let builtGen = -1;
const partGeo = new THREE.BoxGeometry(1, 1, 1);
function makeFlame(a) {
  const group = new THREE.Group(); group.position.set(a.x, a.y, a.z);
  const parts = [0xff5a1f, 0xffb82e, 0xfff3a0].map(c => { const m = new THREE.Mesh(partGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(1.8) })); group.add(m); return m; });
  return { group, parts, seed: a.seed };
}
function buildChunk(ch) {
  if (chunkRecs.has(ch.key)) removeChunk(ch.key);
  const data = buildChunkGeo(ch), grp = new THREE.Group(), own = [];
  const solid = new THREE.Mesh(geoFrom(data.solid), MAT_SOLID); solid.castShadow = true; solid.receiveShadow = true; grp.add(solid); own.push(solid.geometry);
  if (data.glow) { const m = new THREE.Mesh(geoFrom(data.glow), MAT_GLOW); grp.add(m); own.push(m.geometry); }
  if (data.water) { const m = new THREE.Mesh(quadGeoFrom(data.water), waterMat); m.renderOrder = 2; grp.add(m); own.push(m.geometry); }
  if (data.lava) { const m = new THREE.Mesh(quadGeoFrom(data.lava), lavaMat); grp.add(m); own.push(m.geometry); }
  const rec = { group: grp, flames: [], lights: data.lights, objs: new Map(), own };
  for (const a of data.anims) if (a.kind === "flame") { const f = makeFlame(a); grp.add(f.group); rec.flames.push(f); }
  for (const o of ch.objs) {
    if (!(o.type === "crate" || o.type === "barrel" || o.type === "chest") || o.dead) continue;
    const m = solidGlowGroup(propGeo(o.type, 0), true);
    m.position.set(o.x, o.gz, o.y); m.rotation.y = (o.seed % 7) * 0.12 - 0.36;
    grp.add(m); rec.objs.set(o, m);
  }
  scene.add(grp); chunkRecs.set(ch.key, rec); ch.r3 = true; ch.dirty = false;
}
function removeChunk(key) {
  const rec = chunkRecs.get(key);
  if (!rec) return;
  scene.remove(rec.group);
  for (const g of rec.own) g.dispose();
  for (const f of rec.flames) for (const m of f.parts) m.material.dispose();
  chunkRecs.delete(key);
}
function syncChunks() {
  if (builtGen !== world.gen) {
    // 新关卡：整体重建
    for (const k of [...chunkRecs.keys()]) removeChunk(k);
    for (const ch of world.chunks.values()) buildChunk(ch);
    clearRoofs(); clearPortal();
    builtGen = world.gen;
  }
  if (world.dirty.size) {
    let n = 0;
    for (const k of world.dirty) { const ch = world.chunks.get(k); if (ch) buildChunk(ch); world.dirty.delete(k); if (++n >= 2) break; }
  }
  for (const [k, rec] of chunkRecs) {
    if (!world.chunks.has(k)) { removeChunk(k); continue; }
    for (const [o, m] of rec.objs) if (o.dead) { rec.group.remove(m); rec.objs.delete(o); }
    for (const f of rec.flames) {
      const t = animT * 9 + f.seed;
      f.parts.forEach((m, i) => {
        const s = [16, 10, 5][i] * (1 + Math.sin(t * 1.3 + i) * 0.15);
        m.scale.set(s, s * (1.6 + Math.sin(t + i * 2) * 0.3), s);
        m.position.set(Math.sin(t * 0.7 + i) * 2, [10, 18, 26][i] + Math.sin(t + i) * 2, Math.cos(t * 0.9 + i) * 2);
        m.rotation.y = t * 0.3 + i;
      });
    }
  }
}
function syncLights(tx, tz) {
  const cands = [];
  for (const rec of chunkRecs.values()) for (const l of rec.lights) { const d = Math.hypot(l.x - tx, l.z - tz); if (d < 1500) cands.push([d, l]); }
  const P = LV.portal;
  if (P && P.open) cands.push([0, { x: P.x, y: P.gz + 80, z: P.y, col: "#9ff0ff", i: 2.2, d: 480, flicker: true }]);
  for (const p of G.players) {
    if (!p.active || p.dead) continue;
    if (p.form) cands.push([1, { x: p.x, y: p.z + 50, z: p.y, col: FORMS[p.form].color, i: 0.45, d: 200 }]);
    // 喷火 / 枪口焰照亮周围
    if (p.flame) cands.push([0, { x: p.x + p.aimx * 130, y: p.z + 40, z: p.y + p.aimy * 130, col: "#ff8a2e", i: 1.6, d: 460, flicker: true }]);
    if (p.firing) cands.push([0, { x: p.x + p.aimx * 50, y: p.z + 40, z: p.y + p.aimy * 50, col: "#ffc24a", i: 0.5 + p.recoil * 0.9, d: 260, flicker: true }]);
  }
  cands.sort((a, b) => a[0] - b[0]);
  for (let i = 0; i < LIGHTS.length; i++) {
    const L = LIGHTS[i], c = cands[i];
    if (!c) { L.intensity = 0; continue; }
    const l = c[1];
    L.position.set(l.x, l.y, l.z); L.color.set(l.col); L.distance = l.d;
    L.intensity = l.i * 30000 * (l.flicker ? 0.8 + 0.2 * Math.sin(animT * 13 + l.x) : 1);
  }
}

// =====================================================================
//  建筑屋顶（独立网格：玩家进屋时淡出，坍塌后移除）
// =====================================================================
const roofRecs = new Map();
function clearRoofs() { for (const r of roofRecs.values()) { scene.remove(r.group); for (const m of r.mats) m.dispose(); for (const g of r.geos) g.dispose(); } roofRecs.clear(); }
function syncRoofs(dt) {
  for (const b of LV.blds) {
    let r = roofRecs.get(b);
    if (b.collapsed || !b.roof) { if (r) { scene.remove(r.group); for (const m of r.mats) m.dispose(); for (const g of r.geos) g.dispose(); roofRecs.delete(b); } continue; }
    if (!r) {
      const gd = roofGeo(b), grp = new THREE.Group(), mats = [], geos = [];
      const mat = MAT_SOLID.clone(); mat.transparent = true; const m = new THREE.Mesh(geoFrom(gd.solid), mat); m.castShadow = true; m.receiveShadow = true; grp.add(m); mats.push(mat); geos.push(m.geometry);
      if (gd.glow) { const gm = MAT_GLOW.clone(); gm.transparent = true; const g2 = new THREE.Mesh(geoFrom(gd.glow), gm); grp.add(g2); mats.push(gm); geos.push(g2.geometry); }
      grp.position.set(b.x, b.gz, b.y); scene.add(grp);
      r = { group: grp, mats, geos, op: 1, main: m }; roofRecs.set(b, r);
    }
    const inside = G.players.some(p => p.active && !p.dead && insideBld(b, p.x, p.y, 36));
    const target = inside ? 0.1 : 1;
    if (Math.abs(r.op - target) > 0.002) { r.op += (target - r.op) * Math.min(1, dt * 8); for (const m of r.mats) m.opacity = r.op; r.main.castShadow = r.op > 0.5; }
  }
}

// =====================================================================
//  传送门
// =====================================================================
let portalRec = null;
function clearPortal() { if (portalRec) { scene.remove(portalRec.group); portalRec = null; } }
function syncPortal(dt) {
  const P = LV.portal;
  if (!P) { clearPortal(); return; }
  if (!portalRec) {
    const group = new THREE.Group();
    group.add(solidGlowGroup(propGeo("portal", 0), true));
    const ring = new THREE.Mesh(new THREE.TorusGeometry(50, 5, 10, 48), addMat("#9ff0ff", 0.9)); ring.position.y = 66; group.add(ring);
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(40, 2.5, 8, 40), addMat("#c58bff", 0.8)); ring2.position.y = 66; group.add(ring2);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(46, 40), addMat("#7fd6ff", 0.55, { map: glowTex })); disc.position.y = 66; group.add(disc);
    const beam = mkBeam("#9ff0ff", 46, 420, 0.22); group.add(beam);
    const floor = mkGlowDisc("#9ff0ff", 150, 14); group.add(floor);
    group.position.set(P.x, P.gz, P.y);
    scene.add(group);
    portalRec = { group, ring, ring2, disc, beam, floor };
  }
  const R = portalRec, open = P.open, k = open ? Math.min(1, P.t / 1.2) : 0;
  R.ring.rotation.y = animT * 0.6; R.ring2.rotation.y = -animT * 1.1; R.ring2.rotation.x = Math.sin(animT * 0.8) * 0.4;
  R.ring.material.opacity = 0.15 + 0.75 * k; R.ring2.material.opacity = 0.1 + 0.7 * k;
  R.disc.visible = open; R.disc.rotation.z = animT * 1.5; const ds = 1 + Math.sin(animT * 5) * 0.06; R.disc.scale.set(ds * k, ds * k, 1);
  R.beam.visible = open; R.beam.material.opacity = 0.12 + 0.12 * Math.sin(animT * 4) + (G.portalT > 0 ? G.portalT * 0.3 : 0);
  R.floor.material.opacity = (open ? 0.5 : 0.12) + 0.1 * Math.sin(animT * 3);
  const fs = (open ? 1 : 0.6) + (G.portalT > 0 ? G.portalT * 0.3 : 0); R.floor.scale.set(150 * fs, 1, 150 * fs);
}

// =====================================================================
//  恐龙骨骼实例
// =====================================================================
const modelCache = new Map();
function dinoModel(key, skin, opt) {
  let m = modelCache.get(key);
  if (!m) {
    const b = buildDinoModel(skin, opt);
    m = { D: b.D, bones: b.bones.map(bn => ({ name: bn.name, parent: bn.parent, pos: bn.pos, rot: bn.rot, solid: bn.S.empty ? null : geoFrom(bn.S.build()), glow: bn.G.empty ? null : geoFrom(bn.G.build()) })) };
    modelCache.set(key, m);
  }
  return m;
}
const eqCache = new Map();
function eqPart(slot, it, skin) {
  const key = slot + "|" + it.kind + "|" + it.rar + "|" + skin.bodyR + "|" + skin.headR;
  let b = eqCache.get(key);
  if (!b) {
    const p = buildEqPart(slot, it, skin);
    b = { name: p.name, parent: p.parent, pos: p.pos, rot: p.rot, eq: true, solid: p.S.empty ? null : geoFrom(p.S.build()), glow: p.G.empty ? null : geoFrom(p.G.build()) };
    eqCache.set(key, b);
  }
  return b;
}
class Rig {
  constructor(key, skin, opt) {
    const m = dinoModel(key, skin, opt);
    this.key = key; this.D = m.D; this.skin = skin; this.heading = 0; this.alpha = 1; this.dim = false; this.eqKey = ""; this.eqNodes = [];
    this.mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: skin.mech ? 0.45 : 0.9, metalness: skin.mech ? 0.35 : 0 });
    this.glowMat = new THREE.MeshBasicMaterial({ vertexColors: true }); this.glowMat.color.setScalar(1.7);
    this.eyeMat = new THREE.MeshBasicMaterial({ color: skin.mech ? 0x5ef2ff : skin.mutant ? 0x39ff7a : 0x141428 });
    this.root = new THREE.Group(); this.N = { root: this.root };
    for (const bn of m.bones) this.addBone(bn);
  }
  addBone(bn) {
    const g = new THREE.Group(); g.position.fromArray(bn.pos); g.rotation.set(bn.rot[0], bn.rot[1], bn.rot[2]);
    this.N[bn.parent].add(g); this.N[bn.name] = g;
    if (bn.solid) { const me = new THREE.Mesh(bn.solid, this.mat); me.castShadow = true; me.receiveShadow = true; g.add(me); }
    if (bn.glow) g.add(new THREE.Mesh(bn.glow, bn.name === "eyes" ? this.eyeMat : this.glowMat));
    return g;
  }
  setEq(eq) {
    const key = eq ? ["weapon", "helmet", "armor", "charm"].map(s => eq[s] ? eq[s].kind + eq[s].rar : "-").join("|") : "";
    if (key === this.eqKey) return;
    this.eqKey = key;
    for (const n of this.eqNodes) n.parent.remove(n);
    this.eqNodes = [];
    if (!eq) return;
    for (const slot of ["weapon", "helmet", "armor", "charm"]) {
      const it = eq[slot];
      if (!it) continue;
      const bn = eqPart(slot, it, this.skin);
      if (this.N[bn.parent]) this.eqNodes.push(this.addBone(bn));
    }
  }
  setAlpha(a) {
    if (a === this.alpha) return;
    this.alpha = a;
    for (const m of [this.mat, this.glowMat, this.eyeMat]) { m.transparent = a < 1; m.opacity = a; }
  }
  /** 整体压暗（主菜单未选中的恐龙） */
  setDim(dim) {
    if (dim === this.dim) return;
    this.dim = dim;
    this.mat.color.setScalar(dim ? 0.15 : 1); this.glowMat.color.setScalar(dim ? 0.2 : 1.7); this.eyeMat.color.setScalar(dim ? 0.04 : 0.08);
  }
  pose(d) {
    poseDino(this.N, this.D, d);
    const f = d.flash || 0, tn = d.tint || 0;
    this.mat.emissive.setRGB(f * 0.9 + tn * 0.95, f * 0.9 + tn * 0.12, f * 0.9 + tn * 0.08);
    this.setAlpha(d.alpha === undefined ? 1 : d.alpha);
  }
  dispose() { this.mat.dispose(); this.glowMat.dispose(); this.eyeMat.dispose(); }
}

// ---------- 通用小部件 ----------
const ringGeo = new THREE.RingGeometry(0.82, 1, 48).rotateX(-Math.PI / 2);
const discGeo = new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2);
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
/** 符文环贴图：刻度 + 三角 + 小方块，用于预警贴花的旋转环 */
const runeTex = (() => {
  const c = document.createElement("canvas"); c.width = c.height = 256; const g = c.getContext("2d");
  g.translate(128, 128); g.fillStyle = "#fff"; g.strokeStyle = "#fff";
  for (let i = 0; i < 24; i++) {
    g.save(); g.rotate(i / 24 * Math.PI * 2);
    if (i % 6 === 0) { g.beginPath(); g.moveTo(0, -126); g.lineTo(-9, -104); g.lineTo(9, -104); g.closePath(); g.fill(); }
    else if (i % 2 === 0) g.fillRect(-2.5, -124, 5, 16);
    else g.fillRect(-1.2, -120, 2.4, 8);
    g.restore();
  }
  g.lineWidth = 3; g.beginPath(); g.arc(0, 0, 100, 0, Math.PI * 2); g.stroke();
  g.lineWidth = 1.5; g.setLineDash([10, 6]); g.beginPath(); g.arc(0, 0, 92, 0, Math.PI * 2); g.stroke();
  return new THREE.CanvasTexture(c);
})();
const glowDiscGeo = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
const beamGeo = new THREE.CylinderGeometry(1, 1, 1, 12, 1, true);
function addMat(col, opacity, extra) { return new THREE.MeshBasicMaterial(Object.assign({ color: col, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }, extra || {})); }
function mkGlowDisc(col, size, y) { const m = new THREE.Mesh(glowDiscGeo, addMat(col, 1, { map: glowTex })); m.scale.set(size, 1, size); m.position.y = y; return m; }
function mkBeam(col, r, h, opacity) { const m = new THREE.Mesh(beamGeo, addMat(col, opacity, { map: beamTex })); m.scale.set(r, h, r); m.position.y = h / 2; return m; }

// =====================================================================
//  玩家
// =====================================================================
const playerRigs = [];
const playerRigKey = p => "player" + p.idx + "|t" + pTier(p) + "|f" + (p.form || "");
function makePlayerRig(p) {
  const i = p.idx, pal = p.pal, skin = playerSkin(i, pTier(p), p.form);
  const R = new Rig(playerRigKey(p), skin, {});
  scene.add(R.root);
  R.extra = [];
  // 恐龙蛋（倒下）
  R.egg = solidGlowGroup(eggGeo(pal), true); R.egg.visible = false; scene.add(R.egg);
  // 护盾球
  R.shield = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), addMat("#ffe066", 0.22)); R.shield.scale.setScalar(44); R.shield.position.y = R.D.hipH * 1.2; R.root.add(R.shield); R.extra.push(R.shield);
  // 升级光柱 + 增益光环
  R.beam = mkBeam("#ffe14d", 26, 200, 0.5); R.root.add(R.beam); R.extra.push(R.beam);
  R.auraP = new THREE.Mesh(ringGeo, addMat("#ff5a5a", 0.6)); R.auraP.scale.setScalar(30); R.auraP.position.y = 9.6; R.root.add(R.auraP); R.extra.push(R.auraP);
  R.auraS = new THREE.Mesh(ringGeo, addMat("#5ad4ff", 0.6)); R.auraS.scale.setScalar(25); R.auraS.position.y = 9.8; R.root.add(R.auraS); R.extra.push(R.auraS);
  // 队伍标记：玩家颜色地面光环（一眼区分敌我）
  R.marker = new THREE.Mesh(ringGeo, addMat(pal.ui, 0.75)); R.marker.scale.setScalar(26); R.marker.position.y = 9.5; R.root.add(R.marker); R.extra.push(R.marker);
  R.markerDisc = mkGlowDisc(pal.ui, 70, 9); R.markerDisc.material.opacity = 0.35; R.root.add(R.markerDisc); R.extra.push(R.markerDisc);
  // 形态 / 阶段光环
  const fcol = p.form ? FORMS[p.form].color : pTier(p) >= 3 ? "#ffd43b" : null;
  if (fcol) { R.formAura = new THREE.Mesh(ringGeo, addMat(fcol, 0.7)); R.formAura.scale.setScalar(40); R.formAura.position.y = 10; R.root.add(R.formAura); R.extra.push(R.formAura); }
  return R;
}
function disposePlayerRig(R) {
  scene.remove(R.root); scene.remove(R.egg);
  for (const m of R.extra) if (m.material) m.material.dispose();
  R.dispose();
}
function syncPlayers(dt) {
  const menu = G.phase === "menu";
  for (let i = 0; i < MAX_PLAYERS; i++) {
    const p = G.players[i];
    let R = playerRigs[i];
    // 主菜单 / 未加入的玩家：隐藏模型（修复回到主菜单后残留恐龙的问题）
    if (!p.active || menu) { if (R) { R.root.visible = false; R.egg.visible = false; } continue; }
    if (R && R.key !== playerRigKey(p)) { disposePlayerRig(R); R = null; }
    if (!R) R = playerRigs[i] = makePlayerRig(p);
    if (p.dead) {
      R.root.visible = false; R.egg.visible = true;
      R.egg.position.set(p.x, p.z, p.y); R.egg.rotation.z = Math.sin((animT + i) * 6) * 0.08 * (0.4 + p.revProg);
      continue;
    }
    R.egg.visible = false; R.root.visible = true;
    R.setEq(effEq(p));
    const tgtH = p.dashT > 0 ? Math.atan2(p.dashDy, p.dashDx) : Math.atan2(p.aimy, p.aimx);
    R.heading += angDiff(tgtH, R.heading) * Math.min(1, dt * 14);
    const wk = wkOf(p), a = p.atk, ap = a ? clamp(a.t / a.dur, 0, 1) : -1;
    const air = p.onGround ? 0 : (p.vz > 0 ? Math.max(0.35, p.vz / 500) : -Math.max(0.35, -p.vz / 500));
    let jaw = 0;
    if (a && wk === "bite") jaw = a.combo === 2 ? 0 : (ap < 0.5 ? ap * 2 : (1 - ap) * 2);
    else if (a && wk === "thunder") jaw = 0.3;
    if (p.sprint > 0.5) jaw = Math.max(jaw, 0.25);
    const roar = p.roarT > 0 ? Math.sin(Math.PI * (1 - p.roarT / 0.75)) : 0;
    const rear = p.critT > 0 && !a ? Math.sin(Math.PI * (1 - p.critT / 0.45)) : 0;   // 暴击后仰头怒吼
    const spin = p.dashT > 0 ? p.spinA : (p.flipT > 0 ? TAU * easeInOut(1 - p.flipT / 0.45) : 0);   // 翻滚 / 二段跳前空翻
    const blinkOn = p.invuln > 0 && p.dashT <= 0 && Math.floor(animT * 22) % 2 === 0;
    R.root.position.set(p.x, p.z, p.y);
    R.pose({
      t: animT + i * 1.7, run: p.run * (1 + p.sprint * 0.3), phase: p.phase, air, sq: p.sq, scale: pScale(p), atk: ap, wk, combo: a ? a.combo : 0, jaw, heading: R.heading,
      flash: p.hurtT > 0 ? p.hurtT / 0.35 * 0.8 : (p.tierFlash > 0 ? Math.max(0, Math.sin(p.tierFlash * 12)) * 0.5 : 0), spin, roar, rear, recoil: p.firing ? p.recoil : 0, chew: p.chew > 0, breath: p.flame,
      blink: p.blink > 0 ? (p.blink < 1 ? p.blink : 2 - p.blink) : 0, alpha: blinkOn ? 0.45 : 1, sprint: p.sprint, down: p.stagger > 0 ? 0.4 : 0,
    });
    // 附加效果
    R.shield.visible = p.shieldHp > 0; if (R.shield.visible) R.shield.material.opacity = 0.18 + 0.08 * Math.sin(animT * 6);
    R.beam.visible = p.lvlFlash > 0; if (R.beam.visible) R.beam.material.opacity = Math.min(1, p.lvlFlash) * 0.55;
    R.auraP.visible = p.buffs.power > 0; if (R.auraP.visible) R.auraP.scale.setScalar(30 + Math.sin(animT * 8) * 2);
    R.auraS.visible = p.buffs.speed > 0; if (R.auraS.visible) R.auraS.rotation.y = animT * 3;
    const ms = (26 + Math.sin(animT * 4 + i) * 2) * pScale(p); R.marker.scale.set(ms, 1, ms); R.marker.rotation.y = animT * 0.8;
    R.marker.material.opacity = 0.55 + 0.25 * Math.sin(animT * 4 + i);
    if (R.formAura) { const s = (40 + Math.sin(animT * 6) * 4) * pScale(p); R.formAura.scale.set(s, 1, s); R.formAura.rotation.y = -animT * 2; R.formAura.material.opacity = p.form && p.formT < 5 ? 0.3 + 0.5 * Math.abs(Math.sin(animT * 10)) : 0.7; }
  }
}

// =====================================================================
//  敌人
// =====================================================================
const enemyRigs = new Map();
function makeEnemyRig(e) {
  const R = new Rig(e.sp + (e.elite ? "|E" : "") + (e.mech ? "|M" : ""), enemySkin(e.sp, e.mech), { elite: e.elite, angry: true });
  R.heading = e.face > 0 ? 0 : Math.PI; R.enraged = false;
  if (e.elite || e.mech) { R.ring = new THREE.Mesh(ringGeo, addMat(e.mech ? "#5ef2ff" : "#ffd43b", 0.5)); R.ring.scale.setScalar(SPECIES[e.sp].r * 1.8); R.ring.position.y = 9.5; R.root.add(R.ring); }
  if (SPECIES[e.sp].fly) { R.shadow = mkGlowDisc("#000000", SPECIES[e.sp].r * 2.4, 6); R.shadow.material.blending = THREE.NormalBlending; R.shadow.material.opacity = 0.35; scene.add(R.shadow); }
  // 眩晕星星
  R.stars = new THREE.Group(); R.stars.position.y = R.D.top * 0.96; R.stars.visible = false;
  for (let k = 0; k < 3; k++) { const s = solidGlowGroup(propGeo("star", 0), false); s.position.set(Math.cos(k * TAU / 3) * 16, 0, Math.sin(k * TAU / 3) * 16); R.stars.add(s); }
  R.root.add(R.stars);
  scene.add(R.root);
  return R;
}
function syncEnemies(dt) {
  const seen = new Set();
  for (const e of G.enemies) {
    if (e.dead) continue;
    seen.add(e.id);
    let R = enemyRigs.get(e.id);
    if (!R) { R = makeEnemyRig(e); enemyRigs.set(e.id, R); }
    const S = SPECIES[e.sp], st = e.state, q = e.dur > 0 ? clamp(e.st / e.dur, 0, 1) : 0;
    let sc = e.scale; if (e.spawnT > 0) sc *= easeOut(1 - e.spawnT / 0.5);
    let jaw = 0, atk = -1, crouch = 0, roar = 0, air = 0, ox = 0, tint = 0, roll = 0, down = 0, rear = 0, spinY = 0;
    const fly = e.fly && e.airMove && st !== "rest" ? 1 : 0;
    if (st === "wind") {
      crouch = q * 0.9; jaw = e.atkType === "bite" || e.atkType === "bbite" || e.atkType === "neck" ? q : (e.sp === "spitter" ? 0.6 : 0.2);
      if (e.atkType === "roar" || e.atkType === "screech") roar = q;
      if (e.atkType === "gust" || e.atkType === "wslam") { crouch = q * 0.5; jaw = 0.4; }   // 风神翼龙：扇翅 / 俯冲前收身
      if (e.atkType === "charge" || e.atkType === "bcharge") ox = Math.sin(animT * 70) * 1.8;
      if (e.atkType === "gstomp") { rear = q; crouch = 0; }                    // 巨兽仰立蓄力
      if (e.atkType === "laser") { jaw = 0.6; crouch = q * 0.4; }
      if (e.atkType === "dive") { crouch = 0; jaw = 0.5; }
      tint = 0.2 + 0.4 * q * (0.5 + 0.5 * Math.sin(animT * 26));   // 蓄力时红光脉动
    } else if (st === "act") {
      if (e.atkType === "bite" || e.atkType === "bbite" || e.atkType === "neck") { atk = q; jaw = 1 - q; }
      else if (e.atkType === "pounce") { air = q < 0.5 ? 1 : -1; jaw = 0.8; }
      else if (e.atkType === "stomp") air = q < 0.5 ? 1 : -1;
      else if (e.atkType === "gstomp") { rear = Math.max(0, 1 - q * 3); crouch = Math.min(1, q * 2) * 0.6; }   // 砸落
      else if (e.atkType === "roar" || e.atkType === "screech") roar = 1;
      else if (e.atkType === "wslam") { air = -1; jaw = 0.9; }   // 俯冲砸地
      else if (e.atkType === "gust") jaw = 0.6;
      else if (e.atkType === "charge" || e.atkType === "bcharge") jaw = 0.5;
      else if (e.atkType === "sweep") { spinY = TAU * easeInOut(q); crouch = 0.4; }   // 旋转尾扫
      else if (e.atkType === "dive") jaw = 0.9;
      else if (e.atkType === "laser") jaw = 0.8;
    } else if (st === "rest") { crouch = 0.35; jaw = ((animT + e.id) % 2) < 0.3 ? 0.4 : 0; }
    if (e.down > 0) {
      // 被撞飞：翻滚 → 侧躺蹬腿 → 爬起
      const u = clamp(e.downT / e.downMax, 0, 1), target = e.tumble * TAU + Math.PI / 2;
      if (u < 0.35) { roll = target * easeOut(u / 0.35); down = u / 0.35; }
      else if (u < 0.8) { roll = target; down = 1; }
      else { const k = easeInOut((u - 0.8) / 0.2); roll = lerp(Math.PI / 2, 0, k); down = 1 - k; }
      roll *= e.downDir; jaw = 0.5;
      air = e.vz > 50 ? 0.6 : e.vz < -50 ? -0.6 : 0;
    }
    // 朝向：攻击中朝攻击方向；移动时朝速度方向；否则朝目标
    const tg = e.tgt && !e.tgt.dead ? e.tgt : null;
    let th = R.heading;
    if ((st === "wind" || st === "act") && e.atkType !== "roar" && e.atkType !== "slam") th = e.dir;
    else if (e.down <= 0 && Math.hypot(e.vx + e.kx, e.vy + e.ky) > 25) th = Math.atan2(e.vy + e.ky, e.vx + e.kx);
    else if (tg && st !== "idle" && e.down <= 0) th = Math.atan2(tg.y - e.y, tg.x - e.x);
    R.heading += angDiff(th, R.heading) * Math.min(1, dt * (S.boss ? 5 : 10));
    const look = tg ? -clamp(angDiff(Math.atan2(tg.y - e.y, tg.x - e.x), R.heading), -0.6, 0.6) : 0;
    R.root.position.set(e.x + ox, e.z, e.y);
    R.pose({
      t: animT + e.t, run: fly ? 0.3 : e.run, phase: e.phase, air, sq: e.sq, scale: sc, atk, wk: "bite", jaw, crouch, roar, heading: R.heading, look, roll, down, rear, fly, spinY,
      flash: e.hurt * 0.85, tint, blink: ((animT + e.id) % 3.6) < 0.12 ? 1 : 0,
    });
    if (R.enraged !== !!e.enraged) { R.enraged = !!e.enraged; R.eyeMat.color.set(e.enraged ? 0xff2a2a : e.mech ? 0x5ef2ff : 0x141428); }
    R.stars.visible = st === "stunned" || (e.down > 0 && e.downT / e.downMax > 0.3);
    if (R.stars.visible) { R.stars.rotation.y = animT * 4; R.stars.position.y = (e.down > 0 ? R.D.top * 0.45 : R.D.top * 0.96) + Math.sin(animT * 6) * 2; }
    if (R.ring) R.ring.material.opacity = 0.35 + 0.2 * Math.sin(animT * 5);
    if (R.shadow) { R.shadow.visible = fly > 0; R.shadow.position.set(e.x, e.gz + 6, e.y); const ss = SPECIES[e.sp].r * 2.4 * sc; R.shadow.scale.set(ss, 1, ss); }
  }
  for (const [id, R] of enemyRigs) if (!seen.has(id)) { scene.remove(R.root); if (R.shadow) { scene.remove(R.shadow); R.shadow.material.dispose(); } R.dispose(); enemyRigs.delete(id); }
}

// =====================================================================
//  宠物（小恐龙伙伴）
// =====================================================================
const petRigs = new Map();
function makePetRig(pt) {
  const o = G.players[pt.owner];
  const R = new Rig("pet|" + pt.sp + "|" + pt.owner, petSkin(pt.sp, pt.owner), {});
  R.heading = pt.face > 0 ? 0 : Math.PI;
  R.marker = new THREE.Mesh(ringGeo, addMat(o.pal.ui, 0.6)); R.marker.scale.setScalar(16); R.marker.position.y = 9.4; R.root.add(R.marker);
  R.beam = mkBeam("#ffe14d", 14, 120, 0.5); R.beam.visible = false; R.root.add(R.beam);
  scene.add(R.root);
  return R;
}
function syncPets(dt) {
  const seen = new Set();
  for (const pt of G.pets) {
    const o = G.players[pt.owner];
    if (!o || !o.active) continue;
    seen.add(pt.id);
    let R = petRigs.get(pt.id);
    if (!R) { R = makePetRig(pt); petRigs.set(pt.id, R); }
    const tg = pt.tgt && !pt.tgt.dead ? pt.tgt : null;
    let th = R.heading;
    if (pt.atk >= 0 && tg) th = Math.atan2(tg.y - pt.y, tg.x - pt.x);
    else if (Math.hypot(pt.vx, pt.vy) > 25) th = Math.atan2(pt.vy, pt.vx);
    else if (tg) th = Math.atan2(tg.y - pt.y, tg.x - pt.x);
    R.heading += angDiff(th, R.heading) * Math.min(1, dt * 12);
    const air = pt.onGround ? 0 : (pt.vz > 0 ? 0.6 : -0.6);
    const downK = pt.down > 0 ? 1 : 0;
    R.root.position.set(pt.x, pt.z, pt.y);
    R.pose({
      t: animT + pt.t, run: pt.run, phase: pt.phase, air, sq: pt.sq, scale: petScale(pt), atk: pt.atk, wk: "bite", jaw: pt.atk >= 0 ? 1 - pt.atk : (PET_DEF[pt.sp].ranged && pt.atk >= 0 ? 0.8 : 0),
      heading: R.heading, roll: downK * Math.PI / 2, down: downK, flash: pt.hurt * 0.8, blink: ((animT + pt.id) % 3.2) < 0.12 ? 1 : 0, alpha: downK ? 0.7 : 1,
    });
    R.marker.material.opacity = downK ? 0.15 : 0.45 + 0.2 * Math.sin(animT * 4 + pt.id); R.marker.rotation.y = animT;
    R.beam.visible = pt.lvlFlash > 0; if (R.beam.visible) R.beam.material.opacity = Math.min(1, pt.lvlFlash) * 0.5;
  }
  for (const [id, R] of petRigs) if (!seen.has(id)) { scene.remove(R.root); R.marker.material.dispose(); R.beam.material.dispose(); R.dispose(); petRigs.delete(id); }
}

// =====================================================================
//  掉落物 / 弹射物
// =====================================================================
const pickupNodes = new Map();
function makePickup(pk) {
  const grp = new THREE.Group(), model = solidGlowGroup(pickupGeo(pk), pk.kind !== "coin");
  model.scale.setScalar(pk.kind === "item" ? 1.7 : pk.kind === "coin" ? 1.1 : pk.kind === "form" ? 1.8 : pk.kind === "egg" ? 1.6 : 1.35);
  grp.add(model); grp.userData.model = model;
  let col = null, size = 0;
  if (pk.kind === "item") { col = RARITY[pk.data.rar].color; size = 34 + pk.data.rar * 6; }
  else if (pk.kind === "buff") { col = BUFFS[pk.data].color; size = 26; }
  else if (pk.kind === "food") { col = pk.data === "goldApple" ? "#ffd43b" : "#fff2c0"; size = 22; }
  else if (pk.kind === "xpgem") { col = ["#ffe14d", "#ffb02e", "#ff6bd6"][pk.data - 1]; size = 30 + pk.data * 6; }
  else if (pk.kind === "form") { col = FORMS[pk.data].color; size = 50; }
  else if (pk.kind === "egg") { col = "#ffe9a8"; size = 44; }
  if (col) {
    grp.add(mkGlowDisc(col, size, 4));
    if ((pk.kind === "item" && pk.data.rar >= 1) || pk.kind === "form" || pk.kind === "xpgem" || pk.kind === "egg") grp.add(mkBeam(col, pk.kind === "form" ? 16 : pk.kind === "egg" ? 12 : 7 + (pk.data.rar || pk.data || 1) * 3, 240, pk.kind === "form" ? 0.4 : pk.kind === "egg" ? 0.32 : 0.22 + (pk.data.rar || 0) * 0.05));
  }
  return grp;
}
function disposeGroup(grp) { grp.traverse(o => { if (o.isMesh && o.material !== MAT_SOLID && o.material !== MAT_GLOW && o.material !== MAT_PART) o.material.dispose(); }); }
function syncPickups() {
  const seen = new Set();
  for (const pk of G.pickups) {
    seen.add(pk);
    let n = pickupNodes.get(pk);
    if (!n) { n = makePickup(pk); scene.add(n); pickupNodes.set(pk, n); }
    n.visible = !(pk.life < 6 && Math.floor(animT * 8) % 2 === 0);
    const bob = pk.z - pk.gz < 1 ? Math.sin(animT * 4 + pk.spin) * 3 : 0;
    n.position.set(pk.x, pk.gz, pk.y);
    n.userData.model.position.y = pk.z - pk.gz + 12 + bob; n.userData.model.rotation.y = pk.spin;
  }
  for (const [pk, n] of pickupNodes) if (!seen.has(pk)) { scene.remove(n); disposeGroup(n); pickupNodes.delete(pk); }
}
const projNodes = new Map();
function syncProjs() {
  const seen = new Set();
  for (const pr of G.projs) {
    seen.add(pr);
    let n = projNodes.get(pr);
    if (!n) { n = solidGlowGroup(propGeo(pr.kind, 0), false); scene.add(n); projNodes.set(pr, n); }
    n.position.set(pr.x, pr.z, pr.y);
    if (pr.kind === "laser" || pr.kind === "bullet") { n.rotation.set(0, -Math.atan2(pr.vy, pr.vx), 0); }
    else if (pr.kind === "wind") { n.rotation.set(animT * 12, -Math.atan2(pr.vy, pr.vx), 0, "YXZ"); }   // 风刃：朝前进方向并绕该轴旋转
    else { n.rotation.y = animT * 6; n.rotation.x = animT * 4; }
  }
  for (const [pr, n] of projNodes) if (!seen.has(pr)) { scene.remove(n); projNodes.delete(pr); }
}

// =====================================================================
//  粒子 / 碎片（实例化体素小方块）
// =====================================================================
const PMAX = 2000;
const partMesh = new THREE.InstancedMesh(partGeo, MAT_PART, PMAX), partAdd = new THREE.InstancedMesh(partGeo, MAT_PART_ADD, PMAX);
for (const im of [partMesh, partAdd]) { im.frustumCulled = false; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.count = 0; scene.add(im); }
const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _e = new THREE.Euler();
function syncParticles() {
  let n = 0, na = 0;
  const put = (im, idx, x, y, z, size, sy, rx, ry, rz, col) => {
    if (idx >= PMAX) return;
    _e.set(rx, ry, rz); _q.setFromEuler(_e); _p.set(x, y, z); _s.set(size, size * sy, size); _m4.compose(_p, _q, _s);
    im.setMatrixAt(idx, _m4); im.setColorAt(idx, col);
  };
  for (const p of G.parts) {
    const k = p.life / p.max, cc = parseCol(p.col), leaf = p.shape === "leaf";
    const size = Math.max(0.6, p.size * (k < 0.3 ? 0.4 + k / 0.3 * 0.6 : 1) * (leaf ? 0.6 : 0.75) * (0.5 + cc.a * 0.5));
    if (p.add) put(partAdd, na++, p.x, p.z + size / 2, p.y, size, 1, p.rot, p.rot * 0.7 + p.life * 2, p.rot * 0.3, cc.c);
    else put(partMesh, n++, p.x, p.z + size / 2, p.y, size, leaf ? 0.25 : 1, p.rot, p.rot * 0.7 + p.life * 2, p.rot * 0.3, cc.c);
  }
  for (const d of G.debris) put(partMesh, n++, d.x, d.z + d.s / 2, d.y, d.s, 1, d.r, d.r * 1.3, d.r * 0.5, parseCol(d.col).c);
  partMesh.count = Math.min(n, PMAX); partAdd.count = Math.min(na, PMAX);
  partMesh.instanceMatrix.needsUpdate = true; partAdd.instanceMatrix.needsUpdate = true;
  if (partMesh.instanceColor) partMesh.instanceColor.needsUpdate = true;
  if (partAdd.instanceColor) partAdd.instanceColor.needsUpdate = true;
}

// =====================================================================
//  特效：冲击环 / 挥砍弧 / 闪电
// =====================================================================
const ringPool = [], discPool = [], slashPool = [], boltPool = [];
function poolGet(pool, i, mk) { return pool[i] || (pool[i] = mk()); }
function poolHide(pool, from) { for (let i = from; i < pool.length; i++) pool[i].mesh.visible = false; }
function mkRing() { const mat = addMat("#fff", 1); const mesh = new THREE.Mesh(ringGeo, mat); scene.add(mesh); return { mesh, mat }; }
function mkDisc() { const mat = addMat("#fff", 1); const mesh = new THREE.Mesh(discGeo, mat); scene.add(mesh); return { mesh, mat }; }
const SLN = 14;
function mkSlash() {
  const g = new THREE.BufferGeometry(), pos = new Float32Array((SLN + 1) * 2 * 3);
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const idx = []; for (let i = 0; i < SLN; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  g.setIndex(idx);
  const mat = addMat("#fff", 1), mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; scene.add(mesh);
  return { mesh, mat, pos };
}
function mkBolt() {
  const g = new THREE.BufferGeometry(), pos = new Float32Array(8 * 3);
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.LineBasicMaterial({ color: 0x9fe8ff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  const mesh = new THREE.Line(g, mat); mesh.frustumCulled = false; scene.add(mesh);
  return { mesh, mat, pos };
}
function syncFx() {
  let ri = 0, di = 0, si = 0, bi = 0;
  for (const r of G.rings) {
    const o = poolGet(ringPool, ri++, mkRing), u = 1 - r.life / r.max, rr = lerp(r.r0, r.r1, easeOut(u));
    o.mesh.visible = true; o.mesh.position.set(r.x, (r.z || 0) + 10, r.y); o.mesh.scale.set(rr, 1, rr);
    o.mat.color.copy(parseCol(r.col).c); o.mat.opacity = (1 - u) * 0.9;
  }
  for (const s of G.slashes) {
    const u = 1 - s.life / s.max, z0 = s.z || 0;
    if (s.kind === "hammer") {
      const o = poolGet(discPool, di++, mkDisc), k = s.cr * (0.5 + u * 0.6);
      o.mesh.visible = true; o.mesh.position.set(s.cx, z0 + 6, s.cy); o.mesh.scale.set(k, 1, k); o.mat.color.set(0xffffff); o.mat.opacity = 0.5 * (1 - u);
      continue;
    }
    const o = poolGet(slashPool, si++, mkSlash);
    const dir = s.flip ? -1 : 1, a0 = s.ang - dir * s.arc / 2, sweep = s.arc * easeOut(Math.min(1, u * 2.6));
    const rIn = s.range * (s.combo === 2 ? 0.45 : 0.55), rOut = s.range * (0.96 + u * 0.08), tailT = Math.max(0, sweep - s.arc * 0.75);
    for (let k = 0; k <= SLN; k++) {
      const a = a0 + dir * (tailT + (sweep - tailT) * k / SLN), ri2 = lerp(rIn, rOut, 0.55 + 0.45 * (k / SLN)), j = k * 6;
      o.pos[j] = s.x + Math.cos(a) * rOut; o.pos[j + 1] = z0 + 30; o.pos[j + 2] = s.y + Math.sin(a) * rOut;
      o.pos[j + 3] = s.x + Math.cos(a) * ri2; o.pos[j + 4] = z0 + 24; o.pos[j + 5] = s.y + Math.sin(a) * ri2;
    }
    o.mesh.geometry.attributes.position.needsUpdate = true; o.mesh.visible = true;
    o.mat.color.copy(parseCol(s.combo === 2 ? "#fff2a0" : s.col).c); o.mat.opacity = (1 - u) * 0.95;
  }
  for (const b of G.bolts) {
    const o = poolGet(boltPool, bi++, mkBolt);
    for (let k = 0; k < 8; k++) { const t = k / 7, j = k * 3, jit = k === 0 || k === 7 ? 0 : 9; o.pos[j] = lerp(b.x1, b.x2, t) + rand(-jit, jit); o.pos[j + 1] = b.z + rand(-jit, jit); o.pos[j + 2] = lerp(b.y1, b.y2, t) + rand(-jit, jit); }
    o.mesh.geometry.attributes.position.needsUpdate = true; o.mesh.visible = true; o.mat.opacity = b.life / b.max;
  }
  poolHide(ringPool, ri); poolHide(discPool, di); poolHide(slashPool, si); poolHide(boltPool, bi);
}

// =====================================================================
//  预警贴花（敌人蓄力范围）：着色器扫描填充 + 流动箭头 + 旋转符文环 + 光柱
// =====================================================================
const teleMap = new Map();
const TELE_VERT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const TELE_FRAG = `
uniform float t, q, flash, kind; uniform vec3 col; varying vec2 vUv;
void main(){
  float u = vUv.x, v = vUv.y;
  float lat = kind < 0.5 ? smoothstep(0.0, 0.09, min(v, 1.0 - v)) : 1.0;          // 扇形/长条的两侧边
  float edgeGlow = 1.0 - lat;
  float outer = smoothstep(0.88, 1.0, u);                                           // 远端边缘
  float fill = 1.0 - smoothstep(q - 0.02, q + 0.004, u);                            // 已填充部分
  float lead = smoothstep(q - 0.14, q, u) * (1.0 - smoothstep(q, q + 0.012, u));    // 填充前沿亮带
  float chev = step(0.62, fract(u * 9.0 - t * 2.6));                                // 向外流动的条纹
  float rays = kind > 0.5 ? smoothstep(0.78, 1.0, 0.5 + 0.5 * sin((v * 14.0 + t * 0.35) * 6.2831)) : smoothstep(0.8, 1.0, 0.5 + 0.5 * sin((v * 5.0 + t * 0.5) * 6.2831));
  float grid = step(0.93, fract(u * 7.0)) * 0.5;
  float pulse = 0.82 + 0.18 * sin(t * 12.0);
  float a = 0.22 + outer * 0.6 + edgeGlow * 0.5 + fill * (0.38 + chev * 0.22 + rays * 0.16 + grid) + lead * 0.9 + flash;
  if (kind > 1.5) {   // 环形（冲击波）：中段亮带，随进度变亮
    float band = smoothstep(0.0, 0.35, u) * (1.0 - smoothstep(0.65, 1.0, u));
    a = 0.12 + band * (0.4 + chev * 0.3 + rays * 0.2) * (0.35 + q) + outer * 0.5 + smoothstep(0.1, 0.0, u) * 0.45 + flash;
  }
  vec3 c = col * (0.85 + fill * 0.35 + chev * fill * 0.2) + vec3(1.0, 0.9, 0.7) * (lead * 0.9 + outer * 0.25 + flash * 0.8);
  gl_FragColor = vec4(c, clamp(a, 0.0, 0.95) * pulse);
}`;
function teleMat(kind, col) {
  return new THREE.ShaderMaterial({ uniforms: { t: { value: 0 }, q: { value: 0 }, flash: { value: 0 }, kind: { value: kind }, col: { value: new THREE.Color(col) } }, vertexShader: TELE_VERT, fragmentShader: TELE_FRAG, transparent: true, depthWrite: false, blending: THREE.NormalBlending, side: THREE.DoubleSide });
}
/** 参数化地面网格：fn(u, v) → [x, z]，uv 直接交给着色器 */
function paramGeo(fn, NU, NV) {
  const pos = [], uv = [], idx = [];
  for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) { const u = i / NU, v = j / NV, p = fn(u, v); pos.push(p[0], 0, p[1]); uv.push(u, v); }
  for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) { const a = j * (NU + 1) + i, b = a + 1, c = a + NU + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  return g;
}
function makeTele(s, boss) {
  let geo, kind, runeR, ox = 0;
  if (s.kind === "cone") { geo = paramGeo((u, v) => { const r = u * s.range, a = -s.arc / 2 + s.arc * v; return [Math.cos(a) * r, Math.sin(a) * r]; }, 16, 16); kind = 0; runeR = s.range * 0.32; }
  else if (s.kind === "line") { geo = paramGeo((u, v) => [u * s.len, (v - 0.5) * s.w], 24, 4); kind = 0; runeR = Math.max(26, s.w * 0.9); }
  else if (s.kind === "circle") { geo = paramGeo((u, v) => { const r = u * s.r, a = v * TAU; return [Math.cos(a) * r, Math.sin(a) * r]; }, 12, 40); kind = 1; runeR = s.r; }
  else { geo = paramGeo((u, v) => { const r = s.r * (0.82 + 0.18 * u), a = v * TAU; return [Math.cos(a) * r, Math.sin(a) * r]; }, 6, 56); kind = 2; runeR = s.r * 0.82; }
  const col = boss ? "#ff3a2a" : "#ff5a3c";
  const main = new THREE.Mesh(geo, teleMat(kind, col));
  const group = new THREE.Group(); group.add(main);
  // 旋转符文环（两层反向）
  const rune1 = new THREE.Mesh(glowDiscGeo, addMat("#ff5a3c", 0.9, { map: runeTex, blending: THREE.NormalBlending })); rune1.scale.set(runeR, 1, runeR); rune1.position.set(ox, 1.2, 0); group.add(rune1);
  const rune2 = new THREE.Mesh(glowDiscGeo, addMat("#ffe0b0", 0.7, { map: runeTex, blending: THREE.NormalBlending })); rune2.scale.set(runeR * 0.62, 1, runeR * 0.62); rune2.position.set(ox, 1.6, 0); group.add(rune2);
  // 中心光柱（圆形 / 环形）
  let beam = null;
  if (kind >= 1) { beam = mkBeam("#ff5a3c", kind === 1 ? s.r * 0.35 : 30, 260, 0.0); group.add(beam); }
  group.renderOrder = 1;
  return { group, main, rune1, rune2, beam, shape: s, fade: -1 };
}
function disposeTele(T) { scene.remove(T.group); T.main.geometry.dispose(); T.main.material.dispose(); T.rune1.material.dispose(); T.rune2.material.dispose(); if (T.beam) T.beam.material.dispose(); }
function syncTelegraphs(dt) {
  const seen = new Set();
  for (const e of G.enemies) {
    if (e.dead || e.state !== "wind" || !e.shape) continue;
    seen.add(e.id);
    let T = teleMap.get(e.id);
    if (!T || T.shape !== e.shape) { if (T) disposeTele(T); T = makeTele(e.shape, SPECIES[e.sp].boss); teleMap.set(e.id, T); scene.add(T.group); }
    const q = clamp(e.st / e.dur, 0, 1), s = e.shape;
    const gx = s.fixed ? e.tx : e.x, gy = s.fixed ? e.ty : e.y;
    T.group.position.set(gx, terrainH(gx, gy) + 9.5, gy); T.group.rotation.y = -e.dir;   // 抬高到地表小凸起之上
    T.lastQ = q;
    T.main.material.uniforms.t.value = animT; T.main.material.uniforms.q.value = q; T.main.material.uniforms.flash.value = q > 0.92 ? (q - 0.92) * 6 : 0;
    T.rune1.rotation.y = animT * 1.6; T.rune2.rotation.y = -animT * 2.4;
    const rs = 1 + Math.sin(animT * 10) * 0.04 + q * 0.1;
    T.rune1.scale.set(T.rune1.scale.x / (T.rs || 1) * rs, 1, T.rune1.scale.z / (T.rs || 1) * rs); T.rs = rs;
    T.rune1.material.opacity = 0.5 + 0.4 * q; T.rune2.material.opacity = 0.3 + 0.4 * q;
    if (T.beam) { T.beam.material.opacity = 0.05 + 0.35 * q * q; const bs = T.beam.scale.x; T.beam.scale.set(bs, 260 * (0.3 + q), bs); T.beam.position.y = 260 * (0.3 + q) / 2; }
  }
  for (const [id, T] of teleMap) {
    if (seen.has(id)) continue;
    // 蓄力结束：白闪淡出
    if (T.fade < 0) T.fade = 0.18;
    T.fade -= dt;
    if (T.fade <= 0) { disposeTele(T); teleMap.delete(id); continue; }
    const k = T.fade / 0.18;
    T.main.material.uniforms.q.value = 1; T.main.material.uniforms.flash.value = k * 1.2; T.main.material.uniforms.t.value = animT;
    T.rune1.material.opacity = k; T.rune2.material.opacity = k * 0.7;
    if (T.beam) T.beam.material.opacity = k * 0.5;
  }
}

// =====================================================================
//  主菜单展示台 / HUD 头像
// =====================================================================
const showcase = new THREE.Group(); scene.add(showcase);
const showRigs = [];
for (let i = 0; i < 4; i++) {
  const ped = solidGlowGroup(propGeo("pedestal", 0), true); ped.position.set(SHOW_X[i], 0, 0); showcase.add(ped);
  const R = new Rig("player" + i + "|t0|f", playerSkin(i, 0, ""), {});
  R.root.position.set(SHOW_X[i], 16, 0); showcase.add(R.root); showRigs.push(R);
}
function syncShowcase() {
  const menu = G.phase === "menu";
  showcase.visible = menu;
  if (!menu) return;
  for (let i = 0; i < 4; i++) {
    const R = showRigs[i], on = i < G.selCount, t = animT + i * 1.3;
    R.setDim(!on);
    R.pose({
      t, run: 0, phase: 0, air: 0, sq: 1 + (on ? Math.sin(t * 3) * 0.03 : 0), scale: 1, atk: -1, heading: Math.PI / 2 + Math.sin(t * 0.5) * 0.3,
      jaw: on && Math.sin(t * 2) > 0.9 ? 0.5 : 0, blink: t % 3 < 0.12 ? 1 : 0, hold: on ? 0.5 + 0.5 * Math.sin(t * 4) : 0,
    });
  }
}
const avatarScene = new THREE.Scene();
avatarScene.add(new THREE.HemisphereLight(0xffffff, 0x667799, 1.3));
const avLight = new THREE.DirectionalLight(0xffffff, 2.4); avLight.position.set(60, 90, 80); avatarScene.add(avLight);
const avatarCam = new THREE.PerspectiveCamera(30, 1, 10, 800); avatarCam.position.set(118, 86, 138); avatarCam.lookAt(2, 34, 0);
const avatarRigs = [], avatarBg = PLAYER_PALS.map(p => new THREE.Color(p.ui).multiplyScalar(0.28));
function renderAvatars() {
  if (G.phase !== "play" || !UI.avatars.length) return;
  renderer.autoClear = false; renderer.setScissorTest(true);
  for (let i = 0; i < MAX_PLAYERS; i++) {
    const r = UI.avatars[i], p = G.players[i];
    if (!r || !p.active) continue;
    let R = avatarRigs[i];
    if (R && R.key !== playerRigKey(p)) { avatarScene.remove(R.root); R.dispose(); R = null; }
    if (!R) { R = avatarRigs[i] = new Rig(playerRigKey(p), playerSkin(i, pTier(p), p.form), {}); avatarScene.add(R.root); }
    for (let k = 0; k < avatarRigs.length; k++) if (avatarRigs[k]) avatarRigs[k].root.visible = k === i;
    R.setEq(effEq(p));
    R.pose({ t: animT + i, run: 0, phase: 0, air: 0, sq: 1, scale: 1 / (1 + pTier(p) * 0.04), atk: -1, heading: 0, look: Math.sin(animT * 0.8 + i) * 0.3, blink: ((animT + i) % 3.6) < 0.12 ? 1 : 0 });
    // three 的 viewport/scissor 以 CSS 像素为单位（内部乘以 pixelRatio），y 从底部算起
    const x = Math.round(r.x), y = Math.round(H - r.y - r.h), w = Math.max(1, Math.round(r.w)), h = Math.max(1, Math.round(r.h));
    renderer.setViewport(x, y, w, h); renderer.setScissor(x, y, w, h);
    renderer.setClearColor(p.form ? new THREE.Color(FORMS[p.form].color).multiplyScalar(0.25) : avatarBg[i], 1); renderer.clear(true, true, false);
    avatarCam.aspect = w / h; avatarCam.updateProjectionMatrix();
    renderer.render(avatarScene, avatarCam);
  }
  renderer.setScissorTest(false); renderer.setViewport(0, 0, W, H); renderer.autoClear = true;
}

// =====================================================================
//  相机 / 投影
// =====================================================================
const _ray = new THREE.Raycaster(), _v2 = new THREE.Vector2(), _v3 = new THREE.Vector3(), _off = new THREE.Vector3();
function groundAt(nx, ny) { _ray.setFromCamera(_v2.set(nx, ny), camera); return _ray.ray.intersectPlane(GROUND, _v3) ? _v3.clone() : null; }
function updateCameraRig() {
  const c = G.cam, menu = G.phase === "menu";
  const pitch = menu ? 38 * Math.PI / 180 : PITCH, D = (menu ? 620 : D0 / c.zoom) / (c.dbgZoom || 1), yaw = menu ? Math.sin(animT * 0.25) * 0.28 : 0;
  const tx = c.x + c.sx * 1.4, tz = c.y + c.sy * 1.4, ty = menu ? -8 : 0;   // 主菜单：视点略低，让展示台上的恐龙位于画面上半部，给关卡选择条留出空间
  _off.set(0, D * Math.sin(pitch), D * Math.cos(pitch)).applyAxisAngle(Y_AXIS, yaw);
  camera.position.set(tx + _off.x, ty + _off.y, tz + _off.z); camera.lookAt(tx, ty, tz); camera.updateMatrixWorld();
  // 可见地面范围 → 游戏逻辑（限制玩家、刷怪位置）
  const gl = groundAt(-1, 0), gr = groundAt(1, 0), gt = groundAt(0, 1), gb = groundAt(0, -1);
  if (gl && gr) c.halfW = (gr.x - gl.x) / 2;
  if (gt && gb) c.halfH = (gb.z - gt.z) / 2;
  c.maxHalfW = c.halfW * c.zoom / ZOOM_MIN; c.maxHalfH = c.halfH * c.zoom / ZOOM_MIN;
  // 太阳与阴影相机跟随视野
  sun.position.copy(SUN_DIR).multiplyScalar(2400).add(_v3.set(tx, 0, tz)); sun.target.position.set(tx, 0, tz);
  const sc = sun.shadow.camera, ext = D * 0.95;
  sc.left = -ext; sc.right = ext; sc.top = ext * 0.8; sc.bottom = -ext * 0.8; sc.updateProjectionMatrix();
  rim.position.set(tx - 600, 500, tz - 900); rim.target.position.set(tx, 0, tz);
  scene.fog.near = D * 1.05; scene.fog.far = D * 1.8;
}
const _pv = new THREE.Vector3();
HUD.project = (x, y, z) => {
  _pv.set(x, z, y).project(camera);
  if (_pv.z > 1) return null;
  const ui = G.view.scale;
  return { x: (_pv.x + 1) / 2 * W / ui, y: (1 - _pv.y) / 2 * H / ui };
};

// =====================================================================
//  帧渲染
// =====================================================================
function render3D(dt) {
  syncChunks();
  syncRoofs(dt); syncPortal(dt);
  updateCameraRig();
  updateEnv(dt);
  syncLights(G.cam.x, G.cam.y);
  waterMat.uniforms.t.value = animT; lavaMat.uniforms.t.value = animT;
  syncPlayers(dt); syncPets(dt); syncEnemies(dt); syncPickups(); syncProjs(); syncParticles(); syncFx(); syncTelegraphs(dt); syncShowcase();
  composer.render();
  renderAvatars();
}
function drawHUDLayer(dt) {
  const g = ctx;
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, hc.width, hc.height);
  g.setTransform(HDPR, 0, 0, HDPR, 0, 0);
  if (!vignette) {
    vignette = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.45, W / 2, H / 2, Math.max(W, H) * 0.78);
    vignette.addColorStop(0, "rgba(10,5,30,0)"); vignette.addColorStop(1, "rgba(10,5,30,.5)");
  }
  g.fillStyle = vignette; g.fillRect(0, 0, W, H);
  if (G.phase === "play") {
    let low = 0;
    for (const p of G.players) if (p.active && !p.dead) low = Math.max(low, 1 - p.hp / pMaxHp(p));
    if (low > 0.7) { g.fillStyle = "rgba(255,0,30," + ((low - 0.7) * 0.5 * (0.6 + 0.4 * Math.sin(animT * 6))) + ")"; g.fillRect(0, 0, W, H); }
  }
  const ui = G.view.scale, lw = W / ui, lh = H / ui;
  g.setTransform(HDPR * ui, 0, 0, HDPR * ui, 0, 0);
  if (G.phase === "menu") { drawMenu(g, lw, lh, dt); if (UI.showHelp) drawHelp(g, lw, lh); }
  else {
    drawWorldOverlays(g);
    drawHUD(g, ui, lw, lh);
    if (G.phase === "clear") drawClear(g, lw, lh);
    if (G.paused) drawPause(g, lw, lh);
    if (UI.showHelp) drawHelp(g, lw, lh);
  }
  if (muted) txt(g, "🔇 静音", lw - 14, lh - 130, 14, "#fff", "right", null, 3);
}

// =====================================================================
//  事件 / 主循环
// =====================================================================
function resize() {
  W = innerWidth; H = innerHeight;
  DPR = Math.min(1.5, window.devicePixelRatio || 1); HDPR = Math.min(2, window.devicePixelRatio || 1);
  renderer.setPixelRatio(DPR); renderer.setSize(W, H, false);
  composer.setPixelRatio(DPR); composer.setSize(W, H);
  camera.aspect = W / H; camera.updateProjectionMatrix();
  hc.width = Math.floor(W * HDPR); hc.height = Math.floor(H * HDPR);
  G.view.w = W; G.view.h = H; G.view.scale = clamp(Math.min(W / 1280, H / 720), 0.55, 1.8);
  vignette = null;
}
addEventListener("resize", resize);

function togglePause() {
  if (G.phase !== "play") return;
  G.paused = !G.paused;
  if (G.paused) { clearInput(); G.pauseSel = 0; }
  sfx("ui");
}
function toMenu() {
  // 退回主菜单前保存角色快照：本关途中捡到的装备也能带到下次选的任意关卡
  if (G.phase === "play" || G.phase === "clear") saveRoster();
  G.phase = "menu"; G.paused = false; UI.showHelp = false;
  G.enemies = []; G.projs = []; G.pickups = []; G.parts = []; G.texts = []; G.rings = []; G.slashes = []; G.bolts = []; G.debris = []; G.toasts = []; G.pets = [];
  G.boss = null; G.banner = null; G.wipeT = 0; G.hitstop = 0; G.combo = { n: 0, t: 0 }; G.clearStats = null;
  // 关键修复：玩家下场（保留手柄绑定），否则其模型会残留在主菜单展示台旁
  for (const p of G.players) { p.active = false; p.dead = false; p.bagOpen = false; p.flame = false; p.firing = false; p.form = ""; p.formWeapon = ""; }
  G.selLevel = clamp(SAVE.unlocked, 1, SAVE.unlocked);
  G.cam.x = 0; G.cam.y = 0; G.cam.zoom = 1; G.cam.shake = 0;
  genLevel(0);
}
function doPauseAction(it, padIdx) {
  const act = pauseAction(it, padIdx);
  if (act === "resume") togglePause();
  else if (act === "menu") toMenu();
  else if (act === "help") UI.showHelp = !UI.showHelp;
  G.pauseSel = clamp(G.pauseSel, 0, pauseItems().length - 1);
}
function pauseNav(d) { const n = pauseItems().length; G.pauseSel = (G.pauseSel + d + n) % n; sfx("ui"); }
function onGlobalKey(code) {
  if (code === "KeyM") { toggleMute(); return; }
  if (code === "KeyF") { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen && document.documentElement.requestFullscreen().catch(() => {}); return; }
  if (G.phase === "menu") {
    if (UI.showHelp) { if (code === "KeyH" || code === "Escape") UI.showHelp = false; return; }
    if (code === "Enter" || code === "Space" || code === "NumpadEnter") { startGame(G.selCount, G.selLevel); sfx("ui"); }
    else if (/^Digit[1-4]$/.test(code)) { G.selCount = +code.slice(5); sfx("ui"); }
    else if (code === "ArrowRight" || code === "KeyD") { G.selLevel = Math.min(SAVE.unlocked, G.selLevel + 1); sfx("ui"); }
    else if (code === "ArrowLeft" || code === "KeyA") { G.selLevel = Math.max(1, G.selLevel - 1); sfx("ui"); }
    else if (code === "ArrowUp" || code === "KeyW") { G.selCount = Math.min(4, G.selCount + 1); sfx("ui"); }
    else if (code === "ArrowDown" || code === "KeyS") { G.selCount = Math.max(1, G.selCount - 1); sfx("ui"); }
    else if (code === "KeyH") UI.showHelp = !UI.showHelp;
    return;
  }
  if (G.phase === "clear") {
    if (code === "Enter" || code === "Space" || code === "NumpadEnter" || code === "KeyJ") { nextLevel(); sfx("ui"); }
    return;
  }
  if (code === "KeyH") { UI.showHelp = !UI.showHelp; return; }
  if (UI.showHelp) { if (code === "Escape") UI.showHelp = false; return; }
  if (code === "KeyP" || code === "Escape") { togglePause(); return; }
  if (G.paused) {
    if (code === "KeyQ") toMenu();
    else if (code === "ArrowUp" || code === "KeyW" || code === "Numpad8" || code === "KeyT") pauseNav(-1);
    else if (code === "ArrowDown" || code === "KeyS" || code === "Numpad5" || code === "KeyG") pauseNav(1);
    else if (code === "Enter" || code === "Space" || code === "NumpadEnter" || code === "KeyJ" || code === "Period" || code === "KeyR" || code === "Numpad0") doPauseAction(pauseItems()[G.pauseSel], -1);
    return;
  }
  if (code === "Equal" || code === "NumpadAdd") addPlayerDynamic();
  else if (code === "Minus" || code === "NumpadSubtract") removePlayerDynamic();
}
addEventListener("keydown", e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (GAME_KEYS.has(e.code)) e.preventDefault();
  if (e.repeat) return;
  keysDown.set(e.code, performance.now());
  ensureAudio();
  onGlobalKey(e.code);
});
addEventListener("keyup", e => { keysDown.delete(e.code); });
addEventListener("blur", () => { clearInput(); if (G.phase === "play" && !G.paused) togglePause(); });
document.addEventListener("visibilitychange", () => { if (document.hidden) { clearInput(); if (G.phase === "play" && !G.paused) togglePause(); } });
addEventListener("gamepadconnected", () => { ensureAudio(); });
hc.addEventListener("pointerdown", e => {
  ensureAudio();
  const ui = G.view.scale, x = e.clientX / ui, y = e.clientY / ui;
  if (G.phase === "menu") {
    if (UI.showHelp) { UI.showHelp = false; return; }
    for (const r of UI.rects) if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) {
      if (r.start) startGame(G.selCount, G.selLevel);
      else if (r.level !== undefined) { if (!r.locked) { G.selLevel = r.level; sfx("ui"); } }
      else { G.selCount = r.i + 1; sfx("ui"); }
      return;
    }
  } else if (G.phase === "clear") { nextLevel(); }
  else if (G.paused) {
    for (const r of UI.pauseRects) if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) { G.pauseSel = r.i; doPauseAction(pauseItems()[r.i], -1); return; }
  }
});
hc.addEventListener("pointermove", e => {
  if (!G.paused) return;
  const ui = G.view.scale, x = e.clientX / ui, y = e.clientY / ui;
  for (const r of UI.pauseRects) if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) { G.pauseSel = r.i; return; }
});

let lastT = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  let dt = (now - lastT) / 1000; lastT = now;
  if (!(dt > 0)) dt = 1 / 60;
  dt = Math.min(dt, 0.1);
  pollPads();
  for (const pd of PADS) {
    if (!pd) continue;
    if (G.phase === "menu") {
      G.selCount = Math.max(G.selCount, Math.min(4, connectedPads().length));
      if (UI.showHelp) { if (pd.bEdge || pd.startEdge) UI.showHelp = false; }
      else if (pd.aEdge || pd.startEdge) { ensureAudio(); startGame(G.selCount, G.selLevel); }
      else if (pd.rightEdge) { G.selLevel = Math.min(SAVE.unlocked, G.selLevel + 1); sfx("ui"); }
      else if (pd.leftEdge) { G.selLevel = Math.max(1, G.selLevel - 1); sfx("ui"); }
      else if (pd.upEdge) { G.selCount = Math.min(4, G.selCount + 1); sfx("ui"); }
      else if (pd.downEdge) { G.selCount = Math.max(1, G.selCount - 1); sfx("ui"); }
    } else if (G.phase === "clear") {
      if (pd.aEdge || pd.startEdge) nextLevel();
    } else if (G.phase === "play") {
      if (UI.showHelp) { if (pd.bEdge || pd.startEdge) UI.showHelp = false; }
      else if (G.paused) {
        // 任意手柄都可操作暂停菜单：方向键/摇杆导航，A 确认，B/Start 继续
        if (pd.upEdge) pauseNav(-1); else if (pd.downEdge) pauseNav(1);
        else if (pd.aEdge) doPauseAction(pauseItems()[G.pauseSel], pd.index);
        else if (pd.bEdge || pd.startEdge) togglePause();
      }
      else if (pd.startEdge && G.players.some(p => p.pad === pd.index)) togglePause();
    }
  }
  if (!G.paused) animT += dt;
  if (G.phase === "menu") {
    G.cam.x = 0; G.cam.y = 0; G.cam.zoom = 1; G.cam.sx = G.cam.sy = 0;
    G.biome = 0;
  } else if (G.phase === "play" && !G.paused) {
    managePads();
    gatherInputs();
    const n = Math.max(1, Math.ceil(dt / (1 / 60)));
    for (let i = 0; i < n; i++) update(dt / n);
    if (G.phase === "play") { updateSpawner(dt); updateAmbient(dt); }
    updateCamera(dt, false);
  } else if (G.phase === "clear") {
    updateClear(dt); updateFx(dt); updateCamera(dt, false);
  }
  render3D(dt);
  drawHUDLayer(dt);
}

resize();
(function init() {
  const params = new URLSearchParams(location.search);
  G.players = []; for (let i = 0; i < MAX_PLAYERS; i++) G.players.push(newPlayer(i));
  genLevel(0);
  const np = parseInt(params.get("players"), 10), nl = parseInt(params.get("level"), 10);
  if (nl >= 1) G.selLevel = clamp(nl, 1, SAVE.unlocked);
  if (np >= 1 && np <= 4) { G.selCount = np; startGame(np, G.selLevel); updateCamera(0, true); }
  syncChunks();
  renderer.compile(scene, camera);
  const ld = document.getElementById("loading");
  if (ld) ld.classList.add("hide");
  requestAnimationFrame(frame);
})();
window.__dino = { G, world, LV, SAVE, startGame, startLevel, nextLevel, toMenu, saveRoster, restorePlayers, SPECIES, PET_DEF, makeItem, spawnEnemy, spawnPet, dropPickup, damageEnemy, transformPlayer, scene, camera, renderer, avatarCam, avatarRigs };
