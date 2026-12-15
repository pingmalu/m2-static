import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";

// =====================================================================
//  拼音冲刺 · Pinyin Rush
//  复用 static/dino/js/{core,rig}.js 的体素恐龙模型、姿态动画与音频引擎，
//  场景为「我的世界：地下城」风格的体素地牢跑道 + 3/4 侧视追尾镜头。
//  模型局部坐标 +x = 前进方向；恐龙固定在 x=0，世界向左滚动。
// =====================================================================

const glc = document.getElementById("gl");
const fxc = document.getElementById("fx");
const fx = fxc.getContext("2d");
const $ = id => document.getElementById(id);

// ---------- 全局状态 ----------
const GOALS = [10, 10, 9, 8];
const G = {
  phase: "menu",          // menu | play | clear | pause
  lesson: 0,
  wordsDone: 0, goal: 10,
  queue: [], word: null, typed: "", wordHadError: false,
  energy: 0, maxEnergy: 100, speed: 55, dist: 0,
  combo: 0, maxCombo: 0, smashes: 0, hits: 0, misses: 0,
  startTime: 0, elapsed: 0,
  // 打字节奏（按键/分钟）→ 直接决定恐龙速度
  // keyTimes 保存最近 3 秒内正确按键的时间戳；不打字则速度归零
  tempo: 0, keyTimes: [], lastKeyAt: 0,
  tier: 0, mech: false, guide: 0, helpFrom: "menu",
  time: 0, travel: 0, shake: 0, flash: 0,
  jaw: 0, roar: 0, boost: 0, hitStop: 0,
  lastStep: 0,
};
window.__typing = { G, startLesson, pauseGame, resumeGame, toMenu, LESSONS };

// =====================================================================
//  three.js 基础：渲染器 / 场景 / 相机 / 灯光 / 后处理
// =====================================================================
const renderer = new THREE.WebGLRenderer({ canvas: glc, antialias: false, powerPreference: "high-performance", stencil: false });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x141c34);
scene.fog = new THREE.Fog(0x141c34, 700, 2100);

const camera = new THREE.PerspectiveCamera(38, 16 / 9, 1, 6000);
const CAM_HOME = new THREE.Vector3(75, 205, 585);
const CAM_LOOK = new THREE.Vector3(165, 72, 0);
camera.position.copy(CAM_HOME);
camera.lookAt(CAM_LOOK);

const sun = new THREE.DirectionalLight(0xffe9c4, 2.4);
sun.position.set(-260, 480, 320);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.camera.left = -420; sun.shadow.camera.right = 420;
sun.shadow.camera.top = 360; sun.shadow.camera.bottom = -220;
sun.shadow.camera.near = 60; sun.shadow.camera.far = 1400;
sun.shadow.bias = -0.0012; sun.shadow.normalBias = 2;
scene.add(sun, sun.target);
scene.add(new THREE.HemisphereLight(0x8fb6ff, 0x3a2b22, 1.0));
const rim = new THREE.DirectionalLight(0x6f8fff, 0.65);
rim.position.set(320, 180, -420);
scene.add(rim);

const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, samples: 4 }));
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(2, 2), 0.62, 0.55, 1.02);
composer.addPass(bloom);
composer.addPass(new OutputPass());

// ---------- 共享几何 / 材质 ----------
const CUBE = new THREE.BoxGeometry(1, 1, 1);
const matCache = new Map();
function solidMat(col) {
  let m = matCache.get("s" + col);
  if (!m) { m = new THREE.MeshStandardMaterial({ color: col, roughness: 0.88, metalness: 0.03 }); matCache.set("s" + col, m); }
  return m;
}
function glowMat(col) {
  let m = matCache.get("g" + col);
  if (!m) {
    m = new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(2.1), toneMapped: false });
    matCache.set("g" + col, m);
  }
  return m;
}
const addMatCache = new Map();
function sparkMat(col) {
  let m = addMatCache.get(col);
  if (!m) {
    m = new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(1.8), toneMapped: false, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    addMatCache.set(col, m);
  }
  return m;
}
function geoFrom(d) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(d.position, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(d.normal, 3));
  g.setAttribute("color", new THREE.BufferAttribute(d.color, 3));
  g.setIndex(new THREE.BufferAttribute(d.index, 1));
  g.computeBoundingSphere();
  return g;
}

// =====================================================================
//  地面 / 背景（体素地牢跑道）
// =====================================================================
function groundTexture() {
  const c = document.createElement("canvas"); c.width = c.height = 256;
  const x = c.getContext("2d");
  x.fillStyle = "#3b4257"; x.fillRect(0, 0, 256, 256);
  for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) {
    const v = hash2(i, j, 91), shade = 52 + Math.floor(v * 34);
    x.fillStyle = `rgb(${shade + 8},${shade + 12},${shade + 26})`;
    x.fillRect(i * 32 + 2, j * 32 + 2, 28, 28);
    if (v > 0.72) { x.fillStyle = "rgba(140,170,220,.14)"; x.fillRect(i * 32 + 4, j * 32 + 4, 10, 3); }
    if (v < 0.18) { x.fillStyle = "rgba(12,16,30,.35)"; x.fillRect(i * 32 + 8, j * 32 + 18, 18, 2); }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(34, 7);
  t.anisotropy = 4;
  return t;
}
const groundTex = groundTexture();
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(5200, 780),
  new THREE.MeshStandardMaterial({ map: groundTex, roughness: 0.95, color: 0xaab4c8 })
);
ground.rotation.x = -Math.PI / 2;
ground.position.set(0, -1, 0);
ground.receiveShadow = true;
scene.add(ground);

// 跑道两侧的深色石沿
for (const z of [-190, 190]) {
  const edge = new THREE.Mesh(new THREE.BoxGeometry(5200, 16, 26), solidMat("#242a3d"));
  edge.position.set(0, 7, z);
  edge.receiveShadow = true;
  scene.add(edge);
}

// 远景：地牢拱墙（滚动复用）
const scenery = [];
function makeScenery(x, seed) {
  const g = new THREE.Group();
  const rng = mulberry32(seed);
  const wall = new THREE.Mesh(new THREE.BoxGeometry(300, 300, 70), solidMat("#252c46"));
  wall.position.set(0, 150, -430);
  g.add(wall);
  // 拱洞：深色内凹 + 两侧壁柱
  for (const dx of [-90, 90]) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(30, 250, 90), solidMat("#333c5c"));
    p.position.set(dx, 125, -400); g.add(p);
    const torch = new THREE.Mesh(new THREE.BoxGeometry(12, 16, 12), glowMat("#ff9a3c"));
    torch.position.set(dx, 190, -345); g.add(torch);
    const bracket = new THREE.Mesh(new THREE.BoxGeometry(6, 24, 8), solidMat("#151a2a"));
    bracket.position.set(dx, 176, -348); g.add(bracket);
  }
  const arch = new THREE.Mesh(new THREE.BoxGeometry(150, 34, 16), solidMat("#3c4668"));
  arch.position.set(0, 250, -398); g.add(arch);
  const dark = new THREE.Mesh(new THREE.BoxGeometry(120, 200, 8), solidMat("#0c1020"));
  dark.position.set(0, 100, -392); g.add(dark);
  // 前景侧边小装饰：石堆 / 蘑菇 / 水晶
  for (let k = 0; k < 3; k++) {
    const z = rng() < 0.5 ? -160 - rng() * 40 : 160 + rng() * 40;
    const px = rng() * 260 - 130;
    if (rng() < 0.45) {
      const cr = glowMat(["#7df9ff", "#c58bff", "#ffe066"][Math.floor(rng() * 3)]);
      const s = 8 + rng() * 10;
      for (let q = 0; q < 3; q++) {
        const m = new THREE.Mesh(CUBE, cr);
        m.scale.set(s * (1 - q * 0.2), s * (2 + q * 0.4), s * (1 - q * 0.2));
        m.position.set(px + q * 9, s * 1.3, z + q * 4);
        m.rotation.z = (q - 1) * 0.25; g.add(m);
      }
    } else {
      const m = new THREE.Mesh(CUBE, solidMat(rng() < 0.5 ? "#4b5268" : "#5c6480"));
      m.scale.set(18 + rng() * 16, 12 + rng() * 20, 18 + rng() * 14);
      m.position.set(px, m.scale.y / 2, z); g.add(m);
    }
  }
  g.position.x = x;
  scene.add(g);
  scenery.push({ g, x });
}
for (let i = 0; i < 8; i++) makeScenery(-500 + i * 420, 1000 + i * 37);

// 空中浮尘
const dust = [];
for (let i = 0; i < 70; i++) {
  const m = new THREE.Mesh(CUBE, glowMat(i % 3 ? "#6f8fd0" : "#ffd88a"));
  const s = 1.5 + Math.random() * 2.5;
  m.scale.set(s, s, s);
  m.position.set(Math.random() * 1400 - 400, 30 + Math.random() * 300, -300 + Math.random() * 620);
  scene.add(m);
  dust.push({ m, sp: 0.3 + Math.random() * 0.9, ph: Math.random() * TAU });
}

// =====================================================================
//  体素建筑：每块方块独立成 mesh，撞碎时直接变成飞散碎片
// =====================================================================
function cube(g, x, y, z, w, h, d, col, glow, opts) {
  const m = new THREE.Mesh(CUBE, glow ? glowMat(col) : solidMat(col));
  m.position.set(x, y, z);
  m.scale.set(w, h, d);
  m.castShadow = !glow; m.receiveShadow = !glow;
  if (opts && opts.rz) m.rotation.z = opts.rz;
  if (opts && opts.ry) m.rotation.y = opts.ry;
  m.userData.cube = { rel: [x, y, z], size: [w, h, d], col, glow };
  g.add(m);
  return m;
}

function makeBuilding(def, seed) {
  const g = new THREE.Group();
  const rng = mulberry32(seed);
  const C = def.col, D = def.dark, T = def.trim;
  const s = def.scale;
  const j = () => (rng() - 0.5) * 8;
  const cubes = [];
  const add = (...a) => cubes.push(cube(g, ...a));

  // 通用台基
  add(0, 5 * s, 0, 108 * s, 10 * s, 92 * s, D);

  if (def.style === "crate") {
    add(0, 34, 0, 68, 56, 68, C);
    for (const [x, z] of [[-33, -33], [33, -33], [33, 33], [-33, 33]]) add(x, 34, z, 8, 58, 8, D);
    for (const z of [-34.5, 34.5]) {
      add(0, 34, z, 62, 6, 2, D, false, { rz: 0.72 });
      add(0, 34, z, 62, 6, 2, D, false, { rz: -0.72 });
    }
    add(0, 62.5, 0, 66, 3, 66, T);
    add(0, 63.5, 0, 24, 2, 24, D);
  } else if (def.style === "barrel") {
    for (let k = 0; k < 5; k++) add(0, 12 + k * 12, 0, 56 - Math.abs(k - 2) * 3, 13, 56 - Math.abs(k - 2) * 3, k % 2 ? C : T);
    add(0, 12, 0, 60, 6, 60, D);
    add(0, 60, 0, 60, 6, 60, D);
    add(0, 66, 0, 48, 3, 48, T);
    // 引线火花
    add(0, 76, 0, 3, 14, 3, "#7a4a22");
    add(0, 85, 0, 9, 9, 9, "#ff6a1f", true);
    add(0, 91, 0, 5, 5, 5, "#fff3a0", true);
  } else if (def.style === "lantern") {
    add(0, 10, 0, 54, 20, 54, D);
    add(0, 26, 0, 36, 14, 36, C);
    add(0, 82, 0, 12, 100, 12, "#4a4f5c");
    add(0, 138, 0, 34, 16, 34, "#2f333c");
    add(0, 138, 0, 22, 20, 22, T, true);
    add(0, 152, 0, 40, 8, 40, D);
    for (const x of [-16, 16]) for (const z of [-16, 16]) add(x, 138, z, 4, 22, 4, "#2f333c");
  } else if (def.style === "house") {
    const H = 100;
    for (const z of [-38, 38]) add(0, H / 2 + 10, z, 116, H, 12, C);
    for (const x of [-52, 52]) add(x, H / 2 + 10, 0, 12, H, 76, C);
    add(0, H / 2 + 10, -38, 116, H, 12, D, false);
    // 门
    add(0, 38, 39.5, 30, 56, 4, "#6b4423");
    add(10, 38, 42.5, 5, 5, 3, T, true);
    // 窗
    for (const x of [-34, 34]) add(x, 76, 40.5, 22, 22, 3, T, true);
    // 阶梯式坡屋顶（体素瓦片）
    for (let k = 0; k < 4; k++) {
      const w = 138 - k * 22, y = 112 + k * 15;
      add(0, y, 0, w, 12, 104 - k * 14, k % 2 ? T : darken(T, 0.15));
    }
    add(0, 172, 0, 42, 8, 30, darken(T, 0.3));
    add(34, 150, 20, 16, 44, 16, "#8d939c");
    add(34, 176, 20, 12, 8, 12, "#ff9a3c", true);
  } else if (def.style === "tower") {
    add(0, 16, 0, 100, 32, 100, D);
    for (let k = 0; k < 6; k++) add(0, 42 + k * 28, 0, 78 - k * 3, 28, 78 - k * 3, k % 2 ? C : lighten(C, 0.12));
    // 砖缝
    for (let k = 0; k < 5; k++) add(0, 56 + k * 28, 39 - k * 1.5, 72, 2, 2, D);
    add(0, 212, 0, 96, 14, 96, lighten(C, 0.2));
    for (const [x, z] of [[-38, -38], [38, -38], [38, 38], [-38, 38]]) add(x, 226, z, 18, 18, 18, C);
    add(0, 160, 40, 20, 26, 3, "#ffcf6a", true);
    add(0, 110, 40, 20, 26, 3, "#ffcf6a", true);
    // 旗帜
    add(0, 258, 0, 5, 46, 5, "#5a3a1a");
    add(14, 272, 0, 28, 16, 3, "#ff4d6d");
  } else if (def.style === "temple") {
    add(0, 12, 0, 130, 24, 110, D);
    for (let k = 0; k < 3; k++) add(0, 30 + k * 10, 0, 126 - k * 8, 10, 106 - k * 8, lighten(C, 0.1));
    for (const x of [-48, -16, 16, 48]) {
      add(x, 82, 34, 16, 100, 16, C);
      add(x, 136, 34, 22, 10, 22, lighten(C, 0.2));
      add(x, 42, 34, 22, 10, 22, D);
    }
    add(0, 150, 0, 140, 14, 116, lighten(C, 0.15));
    // 山形楣 + 符文
    add(0, 166, 0, 106, 12, 100, D);
    add(0, 180, 0, 70, 12, 76, C);
    add(0, 194, 0, 34, 12, 50, lighten(C, 0.22));
    for (const x of [-36, 0, 36]) add(x, 122, 43, 12, 12, 3, T, true);
    add(0, 204, 0, 12, 12, 12, T, true);
    for (const x of [-60, 60]) {
      add(x, 72, 0, 12, 12, 12, T, true);
      add(x, 46, 0, 18, 40, 18, D);
    }
  } else { // castle
    add(0, 16, 0, 170, 32, 130, D);
    add(0, 100, 0, 150, 160, 110, C);
    for (let k = 0; k < 7; k++) add(0, 34 + k * 22, 56, 146, 2, 2, D);
    for (const x of [-78, 78]) {
      add(x, 110, 0, 46, 210, 46, lighten(C, 0.12));
      add(x, 222, 0, 58, 16, 58, D);
      for (const [dx, dz] of [[-20, -20], [20, -20], [20, 20], [-20, 20]]) add(x + dx, 238, dz, 14, 18, 14, C);
      add(x, 262, 0, 4, 34, 4, "#5a3a1a");
      add(x + 12, 274, 0, 24, 14, 3, "#ffb020");
    }
    // 城门 + 火把
    add(0, 56, 57, 46, 80, 6, "#2a2018");
    for (let k = 0; k < 5; k++) add(0, 100 + k * 18, 60, 42, 2, 2, "#4a3b2a");
    for (const x of [-40, 40]) {
      add(x, 138, 59, 10, 16, 10, "#ff8a2e", true);
      add(x, 128, 59, 5, 16, 5, "#3a3f4c");
    }
    add(0, 190, 57, 60, 12, 4, T, true);
  }
  g.scale.setScalar(s);
  g.position.set(1500, 0, (rng() - 0.5) * 60);
  g.traverse(o => { if (o.isMesh) o.castShadow = !o.userData.cube.glow; });
  scene.add(g);
  return {
    g, def, hit: false, hp: def.hp,
    cubes, seed,
    z: g.position.z,
    get x() { return this.g.position.x; },
    set x(v) { this.g.position.x = v; },
  };
}

// =====================================================================
//  恐龙 Rig（直接复用 rig.js 的 buildDinoModel / poseDino）
// =====================================================================
class DinoRig {
  constructor(skin, opt) {
    const b = buildDinoModel(skin, opt);
    this.D = b.D;
    this.mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: skin.mech ? 0.45 : 0.88, metalness: skin.mech ? 0.35 : 0 });
    this.glowMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
    this.glowMat.color.setScalar(1.8);
    this.eyeMat = new THREE.MeshBasicMaterial({ color: skin.mech ? 0x5ef2ff : 0x141428, toneMapped: false });
    this.root = new THREE.Group();
    this.N = { root: this.root };
    for (const bn of b.bones) this.addBone(bn);
    scene.add(this.root);
    this.root.visible = false;
  }
  addBone(bn) {
    const g = new THREE.Group();
    g.position.fromArray(bn.pos);
    g.rotation.set(bn.rot[0], bn.rot[1], bn.rot[2]);
    this.N[bn.parent].add(g);
    this.N[bn.name] = g;
    if (!bn.S.empty) { const m = new THREE.Mesh(geoFrom(bn.S.build()), this.mat); m.castShadow = true; m.receiveShadow = true; g.add(m); }
    if (!bn.G.empty) g.add(new THREE.Mesh(geoFrom(bn.G.build()), bn.name === "eyes" ? this.eyeMat : this.glowMat));
    return g;
  }
  pose(d) {
    poseDino(this.N, this.D, d);
    const f = d.flash || 0;
    this.mat.emissive.setRGB(f * 0.9, f * 0.9, f * 0.9);
  }
}

const normalSkin = playerSkin(0, 3, "");
const mechSkin = playerSkin(0, 3, "mech");
const dinoNormal = new DinoRig(normalSkin, {});
const dinoMech = new DinoRig(mechSkin, {});
const rigs = [dinoNormal, dinoMech];
dinoNormal.root.visible = true;

const dinoLight = new THREE.PointLight(0x7be06a, 0, 300, 2);
dinoLight.position.set(0, 80, 40);
scene.add(dinoLight);

// 脚下能量光环
const ringGeo = new THREE.RingGeometry(40, 52, 40).rotateX(-Math.PI / 2);
const aura = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0x7be06a, transparent: true, opacity: 0.5, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
aura.position.y = 2;
scene.add(aura);

// =====================================================================
//  粒子 / 碎片（3D）
// =====================================================================
const debris = [];
function spawnDebris(px, py, pz, size, col, glow, vx, spread) {
  const m = new THREE.Mesh(CUBE, glow ? sparkMat(col) : solidMat(col));
  m.position.set(px, py, pz);
  m.scale.set(size[0], size[1], size[2]);
  m.castShadow = false;
  scene.add(m);
  debris.push({
    m, vx: vx + (Math.random() - 0.3) * spread, vy: 90 + Math.random() * 260,
    vz: (Math.random() - 0.5) * spread * 1.4,
    rx: (Math.random() - 0.5) * 12, ry: (Math.random() - 0.5) * 12, rz: (Math.random() - 0.5) * 12,
    life: 1.1 + Math.random() * 0.9, max: 1.6, base: size,
  });
}
function updateDebris(dt) {
  for (let i = debris.length - 1; i >= 0; i--) {
    const p = debris[i];
    p.life -= dt;
    if (p.life <= 0 || p.m.position.y < -30) { scene.remove(p.m); debris.splice(i, 1); continue; }
    p.vy -= 620 * dt;
    p.m.position.x += (p.vx - G.speed * 0.32) * dt;
    p.m.position.y += p.vy * dt;
    p.m.position.z += p.vz * dt;
    p.m.rotation.x += p.rx * dt; p.m.rotation.y += p.ry * dt; p.m.rotation.z += p.rz * dt;
    const k = clamp(p.life / 0.55, 0, 1);
    p.m.scale.set(p.base[0] * k, p.base[1] * k, p.base[2] * k);
  }
}

// =====================================================================
//  2D 特效层：速度线 / 火花 / 冲击波 / 浮字 / 闪屏
// =====================================================================
let particles = [], rings = [], texts = [], streaks = [];
function burst(x, y, col, n, power) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * TAU, sp = (60 + Math.random() * 260) * (power || 1);
    particles.push({ x, y, px: x, py: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 40,
      life: 0.35 + Math.random() * 0.5, max: 0.85, col, size: 1 + Math.random() * 3 });
  }
}
function ring(x, y, col, r) { rings.push({ x, y, r: 8, max: r || 120, col, life: 0.55, total: 0.55 }); }
function floatText(x, y, text, col, size) { texts.push({ x, y, text, col, size: size || 18, life: 1.1, total: 1.1 }); }
function streak(x1, y1, x2, y2, col) { streaks.push({ x1, y1, x2, y2, col, life: 0.4, total: 0.4 }); }

function drawFX(dt) {
  fx.clearRect(0, 0, fxc.width, fxc.height);
  const W = fxc.width, H = fxc.height, ratio = fxc.width / innerWidth;
  const R = v => v * ratio;

  // 速度线（能量越高越密、越长）
  const intensity = clamp((G.speed - 90) / 800, 0, 1);
  if (G.phase === "play" && intensity > 0.04) {
    const n = Math.floor(10 + intensity * 34);
    fx.lineWidth = Math.max(1, R(1.4));
    for (let i = 0; i < n; i++) {
      const seed = hash2(i, Math.floor(G.time * 26), 7);
      const seed2 = hash2(i, 3, 11);
      const y = seed * H, len = (40 + seed2 * 220) * intensity * ratio;
      const x = (1 - hash2(i, Math.floor(G.time * 22), 13)) * W;
      fx.strokeStyle = i % 5 === 0 ? "rgba(255,210,120,.35)" : "rgba(160,220,255,.20)";
      fx.beginPath(); fx.moveTo(x + len, y); fx.lineTo(x, y); fx.stroke();
    }
  }

  // 屏幕闪光
  if (G.flash > 0.01) {
    fx.fillStyle = `rgba(255,230,170,${G.flash * 0.28})`;
    fx.fillRect(0, 0, W, H);
  }

  // 冲击波
  for (let i = rings.length - 1; i >= 0; i--) {
    const r = rings[i]; r.life -= dt;
    if (r.life <= 0) { rings.splice(i, 1); continue; }
    const k = 1 - r.life / r.total;
    fx.strokeStyle = r.col; fx.globalAlpha = (1 - k) * 0.85;
    fx.lineWidth = R(6 * (1 - k) + 1);
    fx.beginPath(); fx.arc(R(r.x), R(r.y), R(r.r + (r.max - r.r) * k), 0, TAU); fx.stroke();
    fx.globalAlpha = 1;
  }

  // 光线（打字 → 能量条）
  for (let i = streaks.length - 1; i >= 0; i--) {
    const s = streaks[i]; s.life -= dt;
    if (s.life <= 0) { streaks.splice(i, 1); continue; }
    const k = 1 - s.life / s.total;
    fx.globalAlpha = (1 - k) * 0.9;
    fx.strokeStyle = s.col; fx.lineWidth = R(3 * (1 - k) + 0.5);
    fx.beginPath(); fx.moveTo(R(s.x1), R(s.y1)); fx.lineTo(R(s.x1 + (s.x2 - s.x1) * Math.min(1, k * 2)), R(s.y1 + (s.y2 - s.y1) * Math.min(1, k * 2))); fx.stroke();
    fx.globalAlpha = 1;
  }

  // 火花粒子（带拖尾）
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i]; p.life -= dt;
    if (p.life <= 0) { particles.splice(i, 1); continue; }
    p.px = p.x; p.py = p.y;
    p.vy += 420 * dt;
    p.x += p.vx * dt; p.y += p.vy * dt;
    const a = clamp(p.life / p.max, 0, 1);
    fx.globalAlpha = a;
    fx.strokeStyle = p.col; fx.lineWidth = R(p.size * a);
    fx.beginPath(); fx.moveTo(R(p.px), R(p.py)); fx.lineTo(R(p.x), R(p.y)); fx.stroke();
    fx.fillStyle = p.col;
    fx.fillRect(R(p.x - p.size / 2), R(p.y - p.size / 2), R(p.size), R(p.size));
    fx.globalAlpha = 1;
  }

  // 浮字
  for (let i = texts.length - 1; i >= 0; i--) {
    const t = texts[i]; t.life -= dt;
    if (t.life <= 0) { texts.splice(i, 1); continue; }
    const k = 1 - t.life / t.total;
    fx.globalAlpha = clamp(t.life * 2, 0, 1);
    fx.font = `800 ${R(t.size)}px "Trebuchet MS","Microsoft YaHei",sans-serif`;
    fx.textAlign = "center";
    fx.lineWidth = R(4); fx.strokeStyle = "rgba(6,10,24,.9)";
    fx.strokeText(t.text, R(t.x), R(t.y - k * 46));
    fx.fillStyle = t.col;
    fx.fillText(t.text, R(t.x), R(t.y - k * 46));
    fx.globalAlpha = 1;
  }
}

// =====================================================================
//  UI：键盘 / 拼音行 / HUD / 覆盖层
// =====================================================================
initKeyboard(typeChar);

function toast(text, col) {
  const el = document.createElement("div");
  el.className = "toast"; el.textContent = text; el.style.color = col || "#fff";
  $("toasts").appendChild(el);
  setTimeout(() => el.remove(), 1800);
}
function bigWord(text) {
  const el = $("bigWord");
  el.textContent = text;
  el.classList.remove("go"); void el.offsetWidth; el.classList.add("go");
}
function renderWord() {
  const w = G.word;
  if (!w) return;
  $("wordCn").textContent = w.w;
  $("wordTip").textContent = w.tip || "";
  const line = $("pinyinLine");
  line.innerHTML = "";
  for (let i = 0; i < w.p.length; i++) {
    const s = document.createElement("span");
    s.className = "ch" + (i < G.typed.length ? " done" : i === G.typed.length ? " cur" : "");
    s.textContent = w.p[i];
    line.appendChild(s);
  }
  $("typed").textContent = G.typed;
  const next = w.p[G.typed.length] || "";
  const fn = FINGER[next];
  $("hintText").textContent = next
    ? `${HAND_NAME[fn[0]]} ${FINGER_SHORT[fn]} → ${next.toUpperCase()}`
    : "完成！继续冲刺 →";
  setNextKey(next);
}
// keyCenter / popKey / setNextKey 由 hands.js 提供（SVG 键盘）
function accuracy() {
  const n = G.hits + G.misses;
  return n ? Math.round(G.hits / n * 100) : 100;
}
function wpm() {
  return G.elapsed > 1 ? Math.round(G.hits / 5 / (G.elapsed / 60)) : 0;
}
function updateHUD() {
  $("sDist").textContent = Math.floor(G.dist) + " m";
  $("sCombo").textContent = G.combo + (G.combo >= 5 ? " 🔥" : "");
  $("sSmash").textContent = G.smashes;
  $("sAcc").textContent = accuracy() + "%";
  $("sWpm").textContent = wpm();
  $("eNum").textContent = Math.floor(G.energy);
  $("energyFill").style.width = clamp(G.energy, 0, 100) + "%";
  const tiers = ["◆ 停下来了 · 敲拼音让恐龙跑", "◆ 小跑 · 继续敲就加速", "» 加速 · 保持节奏！", "»» 狂奔 · 建筑挡不住了", "⚡ 暴走 MAX · 机械恐龙觉醒！"];
  $("speedTag").textContent = G.speed < 12 && G.phase === "play"
    ? `◆ 停下 · ${Math.round(G.tempo)} 键/分 · 敲拼音起跑`
    : tiers[G.tier];
  $("speedTag").style.color = ["#94a0c4", "#7be06a", "#4dd4ff", "#ffc02e", "#ff6bd6"][G.tier];
}
function showOverlay(id) {
  for (const o of ["startOverlay", "clearOverlay", "pauseOverlay", "helpOverlay"]) $(o).classList.toggle("hide", o !== id);
}
function hideOverlays() {
  for (const o of ["startOverlay", "clearOverlay", "pauseOverlay", "helpOverlay"]) $(o).classList.add("hide");
}
/** 教程：记住来源状态，关闭后精确恢复，避免把 play 卡成 pause */
function openHelp() {
  G.helpFrom = G.phase;
  showOverlay("helpOverlay");
  if (G.phase === "play") G.phase = "pause";
  sfx("ui");
}
function closeHelp() {
  hideOverlays();
  if (G.helpFrom === "play") G.phase = "play";
  else if (G.helpFrom === "pause") showOverlay("pauseOverlay");
  else if (G.helpFrom === "clear") showOverlay("clearOverlay");
  else showOverlay("startOverlay");
  sfx("ui");
}

// ---------- 选关卡片 ----------
(function buildLevels() {
  const box = $("levelList");
  LESSONS.forEach((L, i) => {
    const el = document.createElement("div");
    el.className = "lv" + (i === 0 ? " on" : "");
    el.innerHTML = `<b>第 ${i + 1} 课</b>${L.sub}`;
    el.addEventListener("click", () => { G.lesson = i; [...box.children].forEach((c, j) => c.classList.toggle("on", j === i)); sfx("ui"); });
    box.appendChild(el);
  });
})();

// =====================================================================
//  游戏流程
// =====================================================================
function buildQueue(i) {
  const words = LESSONS[i].words.slice();
  if (i < 2) words.sort((a, b) => a.p.length - b.p.length);
  else words.sort(() => Math.random() - 0.5);
  const q = [];
  while (q.length < GOALS[i]) q.push(...words);
  return q.slice(0, GOALS[i]).map((w, k) => Object.assign({}, w, { idx: k }));
}
function nextWord() {
  G.word = G.queue[G.wordsDone] || G.queue[0];
  G.typed = "";
  G.wordHadError = false;
  renderWord();
}
function startLesson(i) {
  ensureAudio();
  G.lesson = clamp(i, 0, LESSONS.length - 1);
  const L = LESSONS[G.lesson];
  G.phase = "play"; G.queue = buildQueue(G.lesson); G.goal = GOALS[G.lesson];
  G.wordsDone = 0; G.energy = 12; G.dist = 0; G.travel = 0;
  G.combo = 0; G.maxCombo = 0; G.smashes = 0; G.hits = 0; G.misses = 0;
  G.elapsed = 0; G.startTime = performance.now(); G.tier = 0; G.mech = false;
  G.guide = G.lesson === 0 ? 0 : 4;
  G.jaw = 0; G.roar = 0; G.shake = 0; G.flash = 0; G.hitStop = 0;
  G.speed = 0; G.time = 0;
  G.tempo = 0; G.lastKeyAt = 0; G.keyTimes = [];
  G.startTime = performance.now();
  dinoNormal.root.visible = true; dinoMech.root.visible = false;
  $("lessonName").textContent = L.name;
  $("lessonSub").textContent = L.sub + ` · ${G.goal} 词`;
  // 清空旧建筑与碎片
  for (const b of buildings) scene.remove(b.g);
  buildings.length = 0;
  for (const d of debris) scene.remove(d.m);
  debris.length = 0;
  particles = []; rings = []; texts = []; streaks = [];
  nextWord();
  hideOverlays();
  updateHUD();
  toast(L.desc, L.color);
  if (G.guide === 0) setTimeout(() => { if (G.phase === "play" && G.wordsDone === 0) toast("① 看下方键盘：发光的键就是下一个要按的", "#5ef2ff"); }, 1400);
  sfx("join");
}
function pauseGame() {
  if (G.phase !== "play") return;
  G.phase = "pause"; showOverlay("pauseOverlay"); sfx("ui");
}
function resumeGame() {
  if (G.phase !== "pause") return;
  G.phase = "play"; hideOverlays(); sfx("ui");
}
function toMenu() {
  G.phase = "menu"; hideOverlays(); showOverlay("startOverlay");
  G.speed = 0; G.energy = 0; G.hitStop = 0; G.tempo = 0;
  updateHUD();
}
function finishLesson() {
  G.phase = "clear";
  const L = LESSONS[G.lesson], last = G.lesson === LESSONS.length - 1;
  $("clearTitle").innerHTML = (last ? "全部通关！" : "课程完成！") + "<em>" + (last ? "ALL LESSONS CLEAR" : "LESSON CLEAR") + "</em>";
  $("clearStats").innerHTML = `
    <div><b>${Math.floor(G.dist)}</b>距离 m</div>
    <div><b>${accuracy()}%</b>准确率</div>
    <div><b>${wpm()}</b>速度 WPM</div>
    <div><b>${G.smashes}</b>撞毁建筑</div>
    <div><b>${G.maxCombo}</b>最高连击</div>`;
  $("clearDesc").textContent = last
    ? "从第一个 a 到完整长句，你已经带着恐龙拆了整座地牢。可以回头刷更高准确率！"
    : `「${L.name}」通过！下一课「${LESSONS[G.lesson + 1].name}」的词语会更长，能量也更猛。`;
  $("btnNext").textContent = last ? "回到选关 →" : "下一课 →";
  showOverlay("clearOverlay");
  sfx("clear");
  bigWord(last ? "全通关!" : "CLEAR!");
}

// =====================================================================
//  打字判定
// =====================================================================
function completeWord() {
  const w = G.word;
  const len = w.p.length;
  // 字母命中数已在按键时逐个计入
  if (!G.wordHadError) { G.combo++; G.maxCombo = Math.max(G.maxCombo, G.combo); }
  else G.combo = 0;
  const gained = 9 + len * 1.8 + Math.min(8, G.combo * 1.2) + (G.wordHadError ? 0 : 3);
  G.energy = clamp(G.energy + gained, 0, 100);
  G.wordsDone++;

  // 特效：大字、光线、火花、连击
  bigWord(w.w + "!");
  const [kx, ky] = keyCenter(w.p[w.p.length - 1]);
  burst(kx, ky, "#7be06a", 26, 1.4);
  ring(kx, ky, "rgba(123,224,106,.9)", 150);
  streak(kx, ky, innerWidth / 2, 82, "rgba(123,224,106,.95)");
  floatText(innerWidth / 2, innerHeight * 0.45, `+${Math.round(gained)} 能量`, "#ffc02e", 25);
  if (G.combo >= 3) {
    const pop = $("comboPop");
    pop.textContent = `${G.combo} COMBO!`;
    pop.style.transition = "none"; pop.style.opacity = "1"; pop.style.transform = "translateY(0)";
    setTimeout(() => { pop.style.transition = "all .6s"; pop.style.opacity = "0"; pop.style.transform = "translateY(-16px)"; }, 550);
  }
  TYPING_SFX.complete(len, G.combo);
  sfx("coin");

  // 新手引导
  if (G.guide === 0) { G.guide = 1; setTimeout(() => toast("② 敲对会变绿，敲错不重置，改对继续就行", "#7be06a"), 500); }
  else if (G.guide === 1) { G.guide = 2; setTimeout(() => toast("③ 拼完整个词，恐龙就会充能加速！", "#ffc02e"), 500); }

  if (G.wordsDone >= G.goal) { finishLesson(); return; }
  nextWord();
  updateHUD();
}

function typeChar(ch) {
  if (G.phase !== "play" || !G.word) return;
  ch = ch.toLowerCase();
  if (!/^[a-z]$/.test(ch)) return;
  ensureAudio();
  const expected = G.word.p[G.typed.length];
  const [kx, ky] = keyCenter(ch);
  if (ch === expected) {
    G.typed += ch;
    G.hits++;
    // 记录打字节奏：保留最近 4 秒内的正确按键时间戳
    const now = performance.now();
    G.keyTimes.push(now);
    G.lastKeyAt = now;
    G.energy = clamp(G.energy + 0.55, 0, 100);
    popKey(ch, true);
    burst(kx, ky, "#5ef2ff", 9, 0.75);
    streak(kx, ky, innerWidth / 2, 82, "rgba(94,242,255,.35)");
    TYPING_SFX.key(G.combo);
    renderWord();
    if (G.typed.length >= G.word.p.length) completeWord();
    else updateHUD();
  } else {
    G.misses++;
    G.wordHadError = true;
    G.energy = clamp(G.energy - 1.5, 0, 100);
    popKey(ch, false);
    const span = $("pinyinLine").children[G.typed.length];
    if (span) { span.classList.add("err"); setTimeout(() => span.classList.remove("err"), 240); }
    burst(kx, ky, "#ff5d7a", 7, 0.6);
    TYPING_SFX.wrong();
    updateHUD();
  }
}

// =====================================================================
//  建筑生成 / 撞击
// =====================================================================
const buildings = [];
let spawnSeed = 4517;
function spawnBuilding() {
  const pool = LEVEL_POOL[Math.min(G.lesson, LEVEL_POOL.length - 1)];
  const id = pool[Math.floor(Math.random() * pool.length)];
  let x = 520;
  for (const b of buildings) x = Math.max(x, b.x + 1);
  const gap = 260 + G.speed * 0.22 + Math.random() * 180;
  x += gap * 0.5;
  const b = makeBuilding(BY_ID[id], spawnSeed++);
  b.x = x;
  buildings.push(b);
}
function smash(b) {
  b.hit = true;
  const def = b.def;
  const power = clamp(G.energy / 100, 0.15, 1);
  G.smashes++;
  G.energy = clamp(G.energy + def.energy * (0.6 + power * 0.6), 0, 100);
  G.shake = Math.min(1.5, 0.45 + def.hp * 0.16 + power * 0.5);
  G.flash = Math.min(1, 0.35 + power * 0.5);
  G.jaw = 1; G.roar = Math.max(G.roar, 0.5);
  // 撞击只做视觉/音效反馈，不再冻结主循环（保持恐龙一直奔跑）

  // 把每块方块甩出去
  const bx = b.g.position.x, bz = b.g.position.z, s = def.scale;
  for (const c of b.cubes) {
    const d = c.userData.cube;
    const px = bx + d.rel[0] * s, py = d.rel[1] * s, pz = bz + d.rel[2] * s;
    const size = [d.size[0] * s * 0.8, d.size[1] * s * 0.8, d.size[2] * s * 0.8];
    spawnDebris(px, py, pz, size, d.col, d.glow, -60 - power * 200, 210 + power * 170);
  }
  scene.remove(b.g);
  // 额外能量火花
  for (let i = 0; i < 12; i++) spawnDebris(bx, 40 + Math.random() * 120, bz + (Math.random() - 0.5) * 60,
    [5, 5, 5], def.glow ? def.trim : "#ffd166", true, -180, 260);

  // 2D 特效
  const sx = innerWidth * 0.42, sy = innerHeight * 0.58;
  ring(sx, sy, def.boom ? "rgba(255,120,60,.95)" : "rgba(255,214,110,.9)", 260);
  burst(sx, sy, def.boom ? "#ff8a2e" : "#ffe14d", 40, 1.8);
  floatText(sx, sy - 60, `撞毁 ${def.name}  +${Math.round(def.energy * (0.6 + power * 0.6))}⚡`, "#ffc02e", 22);
  TYPING_SFX.smash(def.hp >= 3, !!def.boom);
  sfx(def.boom ? "collapse" : "brk");
  if (G.guide === 2) { G.guide = 3; setTimeout(() => toast("④ 打得越快跑得越快，停手恐龙就停下", "#ff6bd6"), 700); }
  updateHUD();
}
function updateBuildings(dt) {
  const dx = G.speed * dt;
  for (let i = buildings.length - 1; i >= 0; i--) {
    const b = buildings[i];
    const prev = b.x;
    b.x -= dx;
    if (!b.hit && prev > 0 && b.x <= 0) { smash(b); buildings.splice(i, 1); continue; }
    if (b.x < -620) { scene.remove(b.g); buildings.splice(i, 1); continue; }
    // 轻微待机晃动，远处建筑从雾里浮现
    b.g.rotation.y = Math.sin(G.time * 1.2 + b.seed) * 0.012;
  }
  let maxX = -Infinity;
  for (const b of buildings) maxX = Math.max(maxX, b.x);
  if (maxX < 620 || buildings.length === 0) spawnBuilding();
  if (buildings.length < 3 && maxX < 1400) spawnBuilding();
}

// =====================================================================
//  主循环
// =====================================================================
let phaseRun = 0, lastT = performance.now();
function update(dt) {
  G.time += dt;
  G.elapsed = (performance.now() - G.startTime) / 1000;
  const prevTier = G.tier;
  G.energy = clamp(G.energy - dt * (1.0 + G.energy * 0.016), 0, 100);

  // ---------- 速度与「打字速度」成正比 ----------
  // 窗口：最近 3 秒内的正确按键数 → 键/分。停手 → 窗口清空 → 速度归零（恐龙停下）
  const nowMs = performance.now(), WINDOW = 3000;
  while (G.keyTimes.length && nowMs - G.keyTimes[0] > WINDOW) G.keyTimes.shift();
  const realTempo = G.keyTimes.length * (60000 / WINDOW);
  G.tempo += (realTempo - G.tempo) * Math.min(1, dt * 2.6);
  if (G.tempo < 0.5) G.tempo = 0;
  const pace = clamp(G.tempo / 300, 0, 1);            // 300 键/分 ≈ 满速
  // 累计能量：额外加成（上限 30%），让「打得多」的玩家更快
  const charge = clamp(G.energy / 100, 0, 1);
  // 目标速度：完全由打字速度决定，不打字 = 0 = 恐龙静止
  const target = pace * (720 + charge * 260);
  G.speed += (target - G.speed) * Math.min(1, dt * 3.4);
  if (G.speed < 1.2) G.speed = 0;
  G.dist += G.speed * dt / 10;
  G.travel += G.speed * dt;
  // 档位按实际速度显示，直观反映「打得快 = 跑得快」
  G.tier = G.speed < 190 ? 0 : G.speed < 400 ? 1 : G.speed < 650 ? 2 : G.speed < 880 ? 3 : 4;

  // 暴走变身（复用恐龙地下城的机械形态）
  const wantMech = G.speed >= 820 || (G.mech && G.speed >= 700);
  if (wantMech !== G.mech) {
    G.mech = wantMech;
    dinoNormal.root.visible = !wantMech;
    dinoMech.root.visible = wantMech;
    if (wantMech) { TYPING_SFX.boost(); sfx("transform"); bigWord("暴走!"); toast("⚡ 暴走形态 · 机械恐龙觉醒", "#ff6bd6"); }
  }
  if (G.tier > prevTier && G.tier >= 3 && !G.mech) { TYPING_SFX.boost(); bigWord("加速!"); }
  G.jaw = Math.max(0, G.jaw - dt * 2.6);
  G.roar = Math.max(0, G.roar - dt * 1.7);
  G.flash = Math.max(0, G.flash - dt * 3.2);
  G.shake = Math.max(0, G.shake - dt * 2.4);

  // 恐龙动画
  phaseRun += dt * (4.5 + G.speed * 0.032);
  const runK = clamp(G.speed / 480, 0, 1.5);
  const hop = Math.max(0, Math.sin(phaseRun)) * (0.12 + runK * 0.18);
  const pose = {
    t: G.time, run: runK, phase: phaseRun,
    air: hop, heading: -0.2, jaw: G.jaw, roar: G.roar,
    sprint: clamp((G.energy - 55) / 45, 0, 1),
    sq: 1 + Math.sin(phaseRun * 2) * 0.018 * runK,
    scale: 1, atk: -1, wk: "bite", crouch: 0,
    blink: (Math.sin(G.time * 0.7) > 0.995 ? 0.8 : 0),
    flash: G.flash * 0.35,
  };
  const root = (G.mech ? dinoMech : dinoNormal).root;
  root.position.set(0, Math.abs(Math.sin(phaseRun)) * 2.5 * runK, 0);
  for (const r of rigs) { r.root.visible = r === (G.mech ? dinoMech : dinoNormal); r.pose(pose); }

  // 能量光环 / 灯光
  const eK = G.energy / 100;
  aura.material.color.setHex(G.mech ? 0x5ef2ff : G.tier >= 3 ? 0xffc02e : 0x7be06a);
  aura.material.opacity = 0.18 + eK * 0.55;
  const pulse = 1 + Math.sin(G.time * 7) * 0.08 * eK;
  aura.scale.set(pulse * (1 + eK * 0.7), 1, pulse * (1 + eK * 0.7));
  dinoLight.color.setHex(G.mech ? 0x5ef2ff : G.tier >= 3 ? 0xffb03a : 0x7be06a);
  dinoLight.intensity = 0.5 + eK * 3.2;

  // 脚步声
  if (G.time - G.lastStep > (G.speed > 400 ? 0.17 : 0.3)) { G.lastStep = G.time; TYPING_SFX.step(G.speed > 400); }

  // 场景滚动
  groundTex.offset.x = (G.travel * 0.0016) % 1;
  for (const s of scenery) {
    s.x -= G.speed * dt * 0.55;
    if (s.x < -1000) s.x += 8 * 420;
    s.g.position.x = s.x;
  }
  for (const d of dust) {
    d.m.position.x -= G.speed * dt * 0.25 * d.sp;
    d.m.position.y += Math.sin(G.time * d.sp + d.ph) * dt * 8;
    if (d.m.position.x < -500) d.m.position.x += 1800;
  }
  updateBuildings(dt);
  updateDebris(dt);

  // 相机：速度带来 FOV 拉伸 + 位移 + 撞击抖动
  const fov = 38 + clamp((G.speed - 200) / 700, 0, 1) * 9;
  if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
  const sh = G.shake;
  camera.position.set(
    CAM_HOME.x + Math.sin(G.time * 44) * sh * 9 + Math.sin(G.time * 1.1) * 3,
    CAM_HOME.y + Math.cos(G.time * 51) * sh * 7,
    CAM_HOME.z - clamp((G.speed - 300) / 700, 0, 1) * 55
  );
  camera.lookAt(CAM_LOOK.x + Math.sin(G.time * 37) * sh * 5, CAM_LOOK.y, 0);
  bloom.strength = 0.5 + eK * 0.45 + G.flash * 0.3;

  updateHUD();
}

function resize() {
  const W = innerWidth, H = innerHeight, DPR = Math.min(1.5, window.devicePixelRatio || 1);
  renderer.setPixelRatio(DPR); renderer.setSize(W, H, false);
  composer.setPixelRatio(DPR); composer.setSize(W, H);
  camera.aspect = W / H; camera.updateProjectionMatrix();
  fxc.width = Math.floor(W * Math.min(2, window.devicePixelRatio || 1));
  fxc.height = Math.floor(H * Math.min(2, window.devicePixelRatio || 1));
  // 窗口尺寸变化后重新计算手指引线坐标
  if (G.word) setNextKey(G.word.p[G.typed.length] || "");
}
addEventListener("resize", resize);

function frame(now) {
  requestAnimationFrame(frame);
  let dt = (now - lastT) / 1000; lastT = now;
  if (!(dt > 0)) dt = 1 / 60;
  dt = Math.min(dt, 0.05);
  if (G.phase === "play") update(dt);
  else if (G.phase !== "play") {
    // 菜单时也让恐龙小幅呼吸，画面不僵
    G.time += dt;
    const pose = { t: G.time, run: 0.06, phase: G.time * 3, heading: -0.2, atk: -1, wk: "bite", scale: 1, blink: 0 };
    for (const r of rigs) { r.root.visible = r === dinoNormal; r.pose(pose); }
    dinoLight.intensity = 0.8;
    aura.material.opacity = 0.22 + Math.sin(G.time * 2) * 0.06;
  }
  drawFX(dt);
  composer.render();
}

// =====================================================================
//  输入 / 按钮
// =====================================================================
addEventListener("keydown", e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const c = e.code;
  if (["Space", "Enter", "NumpadEnter", "Backspace", "Escape", "Tab"].includes(c)) e.preventDefault();
  if (e.repeat) return;
  ensureAudio();
  // 静音/教程用 F1/F2：m、h 都是拼音字母，绝不能占用
  if (c === "F2") { const m = toggleMute(); $("btnSound").textContent = m ? "🔇 音效 关" : "🔊 音效 开"; return; }
  if (c === "F1") { e.preventDefault(); openHelp(); return; }
  if (G.phase === "menu") {
    if (c === "Enter" || c === "Space" || c === "NumpadEnter") startLesson(G.lesson);
    else if (/^Digit[1-4]$/.test(c)) {
      G.lesson = +c.slice(5) - 1;
      [...$("levelList").children].forEach((el, i) => el.classList.toggle("on", i === G.lesson));
      startLesson(G.lesson);
    }
    return;
  }
  if (G.phase === "clear") {
    if (c === "Enter" || c === "Space" || c === "NumpadEnter") {
      if (G.lesson >= LESSONS.length - 1) toMenu(); else startLesson(G.lesson + 1);
    }
    return;
  }
  if (G.phase === "pause") {
    if (c === "Escape" || c === "Enter" || c === "Space") resumeGame();
    else if (c === "KeyQ") toMenu();
    return;
  }
  if (c === "Escape") { pauseGame(); return; }
  if (c === "Backspace") {
    if (G.typed.length) { G.typed = G.typed.slice(0, -1); renderWord(); sfx("ui"); }
    return;
  }
  if (/^Key[A-Z]$/.test(c)) typeChar(c.slice(3));
});
addEventListener("blur", () => { if (G.phase === "play") pauseGame(); });
document.addEventListener("visibilitychange", () => { if (document.hidden && G.phase === "play") pauseGame(); });

$("btnStart").addEventListener("click", () => startLesson(G.lesson));
$("btnNext").addEventListener("click", () => { if (G.lesson >= LESSONS.length - 1) toMenu(); else startLesson(G.lesson + 1); });
$("btnReplay").addEventListener("click", () => startLesson(G.lesson));
$("btnResume").addEventListener("click", resumeGame);
$("btnQuit").addEventListener("click", toMenu);
$("btnMenu").addEventListener("click", toMenu);
$("btnHelp").addEventListener("click", openHelp);
$("btnHelpClose").addEventListener("click", closeHelp);
$("btnSound").addEventListener("click", () => { ensureAudio(); const m = toggleMute(); $("btnSound").textContent = m ? "🔇 音效 关" : "🔊 音效 开"; });

// =====================================================================
//  启动
// =====================================================================
resize();
nextWord();
updateHUD();
renderer.compile(scene, camera);
const ld = $("loading");
if (ld) { ld.classList.add("hide"); setTimeout(() => ld.remove(), 700); }
// URL 快捷入口：/typing?lesson=2&play=1 直接开始第 2 课，便于分享 / 调试
(function autoStart() {
  const q = new URLSearchParams(location.search);
  const lv = parseInt(q.get("lesson"), 10);
  if (lv >= 1 && lv <= LESSONS.length) {
    G.lesson = lv - 1;
    [...$("levelList").children].forEach((el, i) => el.classList.toggle("on", i === G.lesson));
  }
  if (q.get("play") === "1") startLesson(G.lesson);
})();
requestAnimationFrame(frame);
