import { THREE, OrbitControls, EffectComposer, RenderPass, UnrealBloomPass, OutputPass, mergeGeometries } from "./engine-r160.js";
// =====================================================================
//  机器人大战 · BattleBots 高仿真 PBR 金属渲染引擎（three.js）
//  - 定制高对比度 BattleBox 棚拍级 HDR 环境反射贴图（赋予钢/钛/铝/铬真实锐利高光带）
//  - 黑体辐射温降研磨级金属火花 + 3D 脱落护甲残片 + 高压折线电弧 + 持久地面刀痕/胎痕/灼痕
//  - 大厅实时 3D 近景机甲展示台（选人切换即时在赛场聚光灯下呈现高精模型）
// =====================================================================

const glc = document.getElementById("gl"), hc = document.getElementById("c"), ctx = hc.getContext("2d");
let W = innerWidth, H = innerHeight, DPR = 1, HDPR = 1;

// ---------- 渲染器 / 场景 / 相机 ----------
const renderer = new THREE.WebGLRenderer({ canvas: glc, antialias: false, powerPreference: "high-performance", stencil: false });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x06070b);
scene.fog = new THREE.FogExp2(0x06070b, 0.0105);
const camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.25, 300);
camera.position.set(0, 20, 28);

// ---------- 定制高对比度工业摄影棚/赛场金属反射环境贴图 (Custom Studio PMREM) ----------
// 真实金属感的核心：暗部深邃钢结构与高亮度顶置软光灯条交替排布，产生锋利的明暗反射过渡带
{
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x090b10);
  // 深暗地面反射，压实底盘下沿暗部体积感
  const floorBounce = new THREE.Mesh(
    new THREE.PlaneGeometry(60, 60),
    new THREE.MeshBasicMaterial({ color: 0x10131a })
  );
  floorBounce.rotation.x = -Math.PI / 2; floorBounce.position.y = -6;
  envScene.add(floorBounce);

  const stripMatWarm = new THREE.MeshBasicMaterial({ color: new THREE.Color(4.8, 4.4, 3.8) });
  const stripMatCool = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 3.4, 4.8) });
  const stripMatAmber = new THREE.MeshBasicMaterial({ color: new THREE.Color(4.2, 2.0, 0.6) });

  // 顶部十字排布高动态范围灯箱条（令弧面滚筒、刀盘倒角与镀铬液压杆呈现高质感高光切线）
  for (const x of [-9, -3, 3, 9]) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.2, 22), Math.abs(x) < 5 ? stripMatWarm : stripMatCool);
    bar.position.set(x, 12, 0);
    envScene.add(bar);
  }
  // 四周中低角度轮廓反光板（勾勒侧面 CNC 铣削减重槽与打磨钢倒角）
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    const sidePanel = new THREE.Mesh(new THREE.PlaneGeometry(18, 2.2), i % 2 === 0 ? stripMatCool : stripMatAmber);
    sidePanel.position.set(Math.sin(a) * 18, 3.2, Math.cos(a) * 18);
    sidePanel.lookAt(0, 1.5, 0);
    envScene.add(sidePanel);
  }

  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(envScene, 0.025).texture;
  pmrem.dispose();
}

// ---------- 赛场主照明系统 ----------
const hemi = new THREE.HemisphereLight(0x8aa4d6, 0x15171e, 0.42);
scene.add(hemi);

const key = new THREE.DirectionalLight(0xfff4e2, 2.65);
key.position.set(11, 27, 11);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
key.shadow.bias = -0.0004;
key.shadow.normalBias = 0.018;
key.shadow.camera.near = 5;
key.shadow.camera.far = 68;
key.shadow.camera.left = -16.5;
key.shadow.camera.right = 16.5;
key.shadow.camera.top = 16.5;
key.shadow.camera.bottom = -16.5;
scene.add(key, key.target);

const fill = new THREE.DirectionalLight(0x5c8eff, 0.72);
fill.position.set(-15, 14, -11);
scene.add(fill);

const rim = new THREE.PointLight(0xff6b38, 65, 52, 1.6);
rim.position.set(0, 11, -15);
scene.add(rim);

// ---------- 后处理管线 ----------
const rt = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, samples: 2 });
const composer = new EffectComposer(renderer, rt);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(2, 2), 0.20, 0.4, 1.12);
composer.addPass(bloom);
composer.addPass(new OutputPass());

// ---------- 竞技场 ----------
const ARENA_VIEW = buildArena(THREE, scene);

// ---------- 自由镜头 ----------
const orbit = new OrbitControls(camera, hc);
orbit.enableDamping = true; orbit.dampingFactor = 0.08;
orbit.minDistance = 4.5; orbit.maxDistance = 58; orbit.maxPolarAngle = Math.PI / 2 - 0.04;
orbit.enabled = false;

// ---------- 机器人模型与大厅实时 3D 展台管理 ----------
const robotGroup = new THREE.Group(); scene.add(robotGroup);
const showcaseGroup = new THREE.Group(); scene.add(showcaseGroup);
let showcaseSig = "";
let showcaseRobots = [];

// Only combine rigid siblings. Moving pivots and breakaway panels keep independent transforms.
function optimizeModel(r, root) {
  const moving = new Set(Object.values(r.parts).flat());
  for (const panel of r.armorPanels || []) moving.add(panel.mesh);
  root.traverse(parent => {
    const groups = new Map();
    for (const child of parent.children) {
      if (!child.isMesh || child.children.length || moving.has(child) || child.material.transparent) continue;
      const key = [child.material.id, child.castShadow, child.receiveShadow, !!child.geometry.index,
        ...Object.keys(child.geometry.attributes).sort()].join("/");
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(child);
    }
    for (const meshes of groups.values()) {
      if (meshes.length < 2) continue;
      const geometry = mergeGeometries(meshes.map(m => {
        m.updateMatrix();
        return m.geometry.clone().applyMatrix4(m.matrix);
      }));
      if (!geometry) continue;
      const first = meshes[0], batch = new THREE.Mesh(geometry, first.material);
      batch.castShadow = first.castShadow;
      batch.receiveShadow = first.receiveShadow;
      parent.remove(...meshes);
      parent.add(batch);
    }
  });
  return root;
}

function releaseModels(group) {
  const shared = new Set(Object.values(RW_MAT));
  const owned = new Set();
  group.traverse(node => {
    if (node.geometry) owned.add(node.geometry);
    if (node.material && !shared.has(node.material)) owned.add(node.material);
  });
  group.clear();
  for (const asset of owned) asset.dispose();
}

const robotLights = [];
for (let i = 0; i < 4; i++) {
  const l = new THREE.PointLight(0xffffff, 0, 7.5, 1.8);
  l.position.set(0, -50, 0); scene.add(l); robotLights.push(l);
}

/** 大厅状态下在赛场中央实时展示高精 3D 参赛机甲，选人切换时即时更新 */
function syncLobbyShowcase(dt) {
  if (G.phase !== "lobby") {
    if (showcaseGroup.children.length) { releaseModels(showcaseGroup); showcaseRobots = []; showcaseSig = ""; }
    return;
  }
  const defaults = [1, 4, 2, 3]; // 默认展示：Tombstone / Minotaur / Shatter / Quantum
  const sig = G.slots.map((s, i) => (s.active ? s.typeIdx : "d" + defaults[i])).join(",") + "|" + G.total;
  if (sig !== showcaseSig) {
    showcaseSig = sig;
    releaseModels(showcaseGroup);
    showcaseRobots = [];
    const count = clamp(Math.max(G.total, G.slots.findLastIndex(s => s.active) + 1), 2, 4);
    const spacing = 3.65;
    for (let i = 0; i < count; i++) {
      const s = G.slots[i];
      const tIdx = s && s.active ? s.typeIdx : defaults[i];
      const typeId = ROBOT_TYPE_LIST[tIdx];
      const x = (i - (count - 1) / 2) * spacing;
      const r = createRobot({
        slot: i, typeId, color: PLAYER_COLORS[i],
        x, z: 0, h: -Math.sign(x || 1) * 0.75,
      });
      if (r.type.rpmMax) r.w.rpm = r.type.rpmMax * 0.28;
      showcaseGroup.add(optimizeModel(r, buildRobotMesh(THREE, r)));
      showcaseRobots.push(r);
      const l = robotLights[i];
      l.color.set(r.color); l.intensity = 2.2;
      l.position.set(r.body.x, 1.7, r.body.z);
    }
    for (let i = count; i < 4; i++) { robotLights[i].intensity = 0; robotLights[i].position.y = -50; }
  }
  for (const r of showcaseRobots) {
    r.body.h += dt * 0.28;
    poseRobot(r, dt, THREE);
  }
}

window.onFightStart = () => {
  releaseModels(showcaseGroup); showcaseRobots = []; showcaseSig = "";
  releaseModels(robotGroup);
  clearBattleDecals();
  for (const pool of [armorPool, debrisPool, flamePool, smokePool, sparkPool]) {
    pool.items.length = 0;
    pool.mesh.count = 0;
  }
  G.robots.forEach((r, i) => {
    robotGroup.add(optimizeModel(r, buildRobotMesh(THREE, r)));
    const l = robotLights[i]; l.color.set(r.color); l.intensity = 5.5; r.light = l;
  });
  for (const h of G.house) robotGroup.add(optimizeModel(h, buildHouseRobotMesh(THREE, h)));
  director.mode = "broadcast"; director.action = null; director.azimuth = Math.PI * 0.25;
};
window.onFightEnd = () => {
  releaseModels(robotGroup);
  for (const l of robotLights) { l.intensity = 0; l.position.y = -50; }
};

// =====================================================================
//  高真实感粒子与物理战损特效系统（火花 / 钢屑 / 脱落装甲片 / 电弧 / 地面战痕）
// =====================================================================
class Pool {
  constructor(geo, mat, n, opts) {
    opts = opts || {};
    this.mesh = new THREE.InstancedMesh(geo, mat, n);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = !!opts.shadow;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.n = n; this.items = []; this.billboard = !!opts.billboard; this.hasColor = !!opts.color;
    if (this.hasColor) {
      this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
      this.mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    }
    this.m4 = new THREE.Matrix4(); this.q = new THREE.Quaternion();
    this.v = new THREE.Vector3(); this.s = new THREE.Vector3();
    this.c = new THREE.Color(); this.e = new THREE.Euler();
    scene.add(this.mesh);
  }
  spawn(p) { if (this.items.length >= this.n) this.items.shift(); this.items.push(p); }
  update(dt, cam) {
    if (!this.items.length && !this.mesh.count) return;
    let i = 0;
    const wallLim = ARENA_INNER + 0.15;
    for (let k = this.items.length - 1; k >= 0; k--) {
      const p = this.items[k];
      p.t -= dt;
      if (p.t <= 0) { this.items[k] = this.items[this.items.length - 1]; this.items.pop(); continue; }
      p.vy -= (p.g || 0) * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;

      if (p.bounce) {
        if (p.y < (p.floorY || 0.02)) {
          p.y = p.floorY || 0.02;
          p.vy = -p.vy * (p.rest || 0.42);
          p.vx *= (p.drag || 0.72); p.vz *= (p.drag || 0.72);
          if (p.rv) p.rv *= 0.75;
        }
        if (Math.abs(p.x) > wallLim) { p.x = Math.sign(p.x) * wallLim; p.vx = -p.vx * 0.45; }
        if (Math.abs(p.z) > wallLim) { p.z = Math.sign(p.z) * wallLim; p.vz = -p.vz * 0.45; }
      }

      const k01 = p.t / p.life;
      const sc = p.grow ? p.size * (1.65 - k01 * 0.85) : p.size * (p.shrink ? (0.25 + 0.75 * k01) : 1);
      this.v.set(p.x, p.y, p.z);
      this.s.set(sc, sc, sc);

      if (p.streak) {
        const sp = Math.hypot(p.vx, p.vy, p.vz);
        if (sp > 0.01) {
          _dir.set(p.vx / sp, p.vy / sp, p.vz / sp);
          this.q.setFromUnitVectors(Y_UP, _dir);
          this.s.set(sc * 0.25, sc * (0.5 + sp * 0.34), sc * 0.25);
        } else this.q.identity();
      } else if (this.billboard) {
        this.q.copy(cam.quaternion);
      } else {
        const moveK = Math.min(1, Math.hypot(p.vx, p.vy, p.vz) * 0.5);
        p.rot += (p.rv || 0) * dt * (p.settle ? moveK : 1);
        this.e.set(p.settle ? p.rot * moveK : p.rot, p.rot * 1.3 + (p.yaw || 0), 0);
        this.q.setFromEuler(this.e);
      }
      this.m4.compose(this.v, this.q, this.s);
      this.mesh.setMatrixAt(i, this.m4);

      if (this.hasColor) {
        if (p.blackbody) {
          // 真实钢水火星黑体冷却色温：炽白金 (k=1) → 亮橙黄 (k=0.55) → 暗樱桃红 (k=0)
          if (k01 > 0.65) this.c.setRGB(3.4, 3.0, 1.9);
          else if (k01 > 0.3) this.c.setRGB(2.6 * k01 + 0.8, 1.8 * k01, 0.25 * k01);
          else this.c.setRGB(2.8 * k01, 0.45 * k01, 0.05);
        } else {
          this.c.copy(p.color);
          if (p.fade) this.c.multiplyScalar(k01);
        }
        this.mesh.setColorAt(i, this.c);
      }
      i++;
    }
    this.mesh.count = i;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.hasColor && this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}

function softCircleTex(inner) {
  const c = document.createElement("canvas"); c.width = c.height = 64;
  const g = c.getContext("2d"), grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, "rgba(255,255,255,1)"); grd.addColorStop(inner, "rgba(255,255,255,0.62)"); grd.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
const SOFT_TEX = softCircleTex(0.35);

// 接触阴影随离地高度扩散、淡出。独立于车体翻转，始终贴合地板。
const footprints = Array.from({ length: 6 }, () => {
  const mat = new THREE.MeshBasicMaterial({ map: SOFT_TEX, color: 0x020308,
    transparent: true, depthWrite: false });
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.renderOrder = 1;
  scene.add(shadow);
  return shadow;
});
function groundShadows(robots) {
  for (let i = 0; i < footprints.length; i++) {
    const shadow = footprints[i], b = robots[i]?.body;
    shadow.visible = !!b && !b.falling && b.y < 3;
    if (!shadow.visible) continue;
    shadow.material.opacity = 0.96 / (1 + b.y * 4);
    shadow.position.set(b.x, 0.024, b.z);
    shadow.rotation.z = b.h;
    const size = b.r * 2 + b.y;
    shadow.scale.set(size, size * 1.14, 1);
  }
}

// 研磨级金属火星池、高反光金属碎屑池、脱落大型装甲板池、烟雾池、丙烷火焰池
const sparkPool = new Pool(
  new THREE.BoxGeometry(0.065, 0.065, 0.065),
  new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
  850, { color: true }
);
const debrisPool = new Pool(
  new THREE.BoxGeometry(0.20, 0.045, 0.15),
  new THREE.MeshStandardMaterial({ roughness: 0.22, metalness: 0.94, envMapIntensity: 1.5 }),
  240, { color: true, shadow: true }
);
const armorPool = new Pool(
  new THREE.BoxGeometry(0.46, 0.055, 0.34),
  new THREE.MeshStandardMaterial({ roughness: 0.28, metalness: 0.90, envMapIntensity: 1.45 }),
  48, { color: true, shadow: true }
);
const smokePool = new Pool(
  new THREE.PlaneGeometry(1, 1),
  new THREE.MeshBasicMaterial({ color: 0xffffff, map: SOFT_TEX, transparent: true, opacity: 0.38, depthWrite: false }),
  300, { billboard: true, color: true }
);
const flamePool = new Pool(
  new THREE.PlaneGeometry(1, 1),
  new THREE.MeshBasicMaterial({ color: 0xffffff, map: SOFT_TEX, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
  260, { billboard: true, color: true }
);

// ---------- 持久赛场地面战损贴花池（刀盘银色刮痕 / 火焰焦黑印 / 橡胶轮胎漂移胎痕） ----------
const MAX_DECALS = 220;
const decalGeo = new THREE.PlaneGeometry(1, 1); decalGeo.rotateX(-Math.PI / 2);
const decalTex = (() => {
  const c = document.createElement("canvas"); c.width = c.height = 64;
  const g = c.getContext("2d");
  const grd = g.createRadialGradient(32, 32, 2, 32, 32, 30);
  grd.addColorStop(0, "rgba(255,255,255,0.85)");
  grd.addColorStop(0.55, "rgba(255,255,255,0.42)");
  grd.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
})();
const decalMesh = new THREE.InstancedMesh(
  decalGeo,
  new THREE.MeshBasicMaterial({ map: decalTex, transparent: true, opacity: 0.68, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
  MAX_DECALS
);
decalMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_DECALS * 3), 3);
decalMesh.frustumCulled = false;
decalMesh.count = 0;
scene.add(decalMesh);
let decalCursor = 0;
const _dm4 = new THREE.Matrix4(), _dq = new THREE.Quaternion(), _dv = new THREE.Vector3(), _ds = new THREE.Vector3(), _dc = new THREE.Color(), _de = new THREE.Euler();

function addBattleDecal(x, z, sx, sz, ang, hexColor) {
  if (Math.abs(x) > ARENA_HALF - 0.5 || Math.abs(z) > ARENA_HALF - 0.5) return;
  if (dist2(x, z, ARENA.pit.x, ARENA.pit.z) < ARENA.pit.r + 0.3) return;
  const idx = decalCursor % MAX_DECALS;
  decalCursor++;
  _dv.set(x, 0.015 + (idx % 5) * 0.0004, z);
  _de.set(0, ang || 0, 0); _dq.setFromEuler(_de);
  _ds.set(sx, 1, sz);
  _dm4.compose(_dv, _dq, _ds);
  decalMesh.setMatrixAt(idx, _dm4);
  _dc.set(hexColor);
  decalMesh.setColorAt(idx, _dc);
  decalMesh.count = Math.min(MAX_DECALS, decalCursor);
  decalMesh.instanceMatrix.needsUpdate = true;
  decalMesh.instanceColor.needsUpdate = true;
}
function clearBattleDecals() { decalCursor = 0; decalMesh.count = 0; decalMesh.instanceMatrix.needsUpdate = true; }

// 挂载物理层实时地面胎痕与水平刀盘擦地火花回调！
let _lastSkidT = 0, _lastScrapeT = 0;
PHYS.onTireSkid = (b, intensity) => {
  const now = performance.now();
  if (now - _lastSkidT < 42 || !b.grounded) return;
  _lastSkidT = now;
  for (const s of [-1, 1]) {
    const wx = b.x + b.rx * (b.hw * 0.88 * s), wz = b.z + b.rz * (b.hw * 0.88 * s);
    addBattleDecal(wx, wz, 0.24, 0.48 + intensity * 0.3, b.h, "#0d0e12");
  }
};
PHYS.onBladeScrape = (b, sx, sz, intensity) => {
  const now = performance.now();
  if (now - _lastScrapeT < 55) return;
  _lastScrapeT = now;
  fx("sparks", sx, 0.08, sz, { n: Math.round(8 + intensity * 18), speed: 9 });
  addBattleDecal(sx, sz, 0.14, 0.65, b.h + Math.PI * 0.35, "#cfd8e8");
  sfx("spark");
};

// ---------- 3D 折线高压闪电电弧池 ----------
const arcs = [];
function emitArc(e) {
  const segs = 10;
  const arr = new Float32Array((segs + 1) * 3);
  const dx = e.tx - e.x, dy = (e.ty || 0.5) - e.y, dz = e.tz - e.z;
  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const jitter = (i === 0 || i === segs) ? 0 : Math.sin(u * Math.PI) * 0.32;
    arr[i * 3] = e.x + dx * u + rand(-jitter, jitter);
    arr[i * 3 + 1] = e.y + dy * u + Math.sin(u * Math.PI) * 0.22 + rand(-jitter * 0.6, jitter * 0.6);
    arr[i * 3 + 2] = e.z + dz * u + rand(-jitter, jitter);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(arr, 3));
  const mat = new THREE.LineBasicMaterial({ color: new THREE.Color(e.color || "#8ef6ff"), transparent: true, opacity: 1 });
  const line = new THREE.Line(geo, mat);
  scene.add(line);
  arcs.push({ line, t: 0.20, life: 0.20 });
}

const ringGeo = new THREE.RingGeometry(0.82, 1, 44); ringGeo.rotateX(-Math.PI / 2);
const rings = [];
const _dir = new THREE.Vector3(), Y_UP = new THREE.Vector3(0, 1, 0);

function emitSparks(e) {
  const n = e.n || 12, sp = e.speed || 6;
  const hasDir = e.dirx !== undefined;
  for (let i = 0; i < n; i++) {
    let a = rand(TAU);
    if (hasDir) a = Math.atan2(e.dirz, e.dirx) + rand(-0.54, 0.54) + (i % 4 === 0 ? Math.PI : 0);
    const v = rand(0.35, 1.15) * sp, up = rand(0.07, 0.88) * sp * 0.52, life = rand(0.28, 0.92);
    sparkPool.spawn({
      x: e.x, y: e.y, z: e.z, vx: Math.cos(a) * v, vy: up, vz: Math.sin(a) * v,
      g: GRAVITY, bounce: true, rest: 0.48, drag: 0.78, life, t: life,
      size: rand(0.55, 1.35), shrink: true, streak: true, blackbody: !e.color || e.color !== "#66e8ff",
      color: new THREE.Color(e.color || "#ffe090").multiplyScalar(2.6), fade: true,
    });
  }
}
function emitBurst(e) {
  const size = e.size || 1.5;
  for (let i = 0; i < 3; i++) {
    const life = 0.07 + i * 0.026;
    flamePool.spawn({ x: e.x, y: e.y, z: e.z, vx: 0, vy: 0.4, vz: 0, g: 0, life, t: life, size: size * (0.64 - i * 0.14), grow: true, color: new THREE.Color(e.color || "#fff4d2").multiplyScalar(1.35 - i * 0.25), fade: true });
  }
}
function emitShock(e) {
  // 磁暴保留能量波，其余冲击扬起贴地的碎屑和尘雾。
  if (e.energy) { emitRing(e); return; }
  const speed = Math.min(8, (e.size || 2.8) * 1.45);
  for (let i = 0; i < 12; i++) {
    const a = TAU * (i + Math.random()) / 12, v = speed * rand(0.5, 1);
    const life = rand(0.18, 0.42);
    smokePool.spawn({ x: e.x, y: 0.08, z: e.z, vx: Math.sin(a) * v, vy: rand(0.2, 0.8),
      vz: Math.cos(a) * v, life, t: life, size: rand(0.35, 0.8), grow: true,
      color: new THREE.Color(0x988b7b), fade: true });
  }
}
function emitDebris(e) {
  const n = e.n || 5;
  for (let i = 0; i < n; i++) {
    const a = rand(TAU), v = rand(1.5, 6.2), life = rand(1.8, 3.6);
    const isRawMetal = i % 2 === 0;
    debrisPool.spawn({
      x: e.x, y: e.y, z: e.z, vx: Math.cos(a) * v, vy: rand(3.2, 8.5), vz: Math.sin(a) * v,
      g: GRAVITY, bounce: true, floorY: 0.03, rest: 0.38, drag: 0.68, settle: true,
      life, t: life, size: rand(0.65, 1.35), rot: rand(TAU), yaw: rand(TAU), rv: rand(-15, 15),
      color: new THREE.Color(isRawMetal ? "#ced6e2" : (e.color || "#6c7482")),
    });
  }
}
function emitArmorPlate(e) {
  const a = Math.atan2(e.nz || rand(-1, 1), e.nx || rand(-1, 1)) + rand(-0.4, 0.4);
  const v = rand(4.5, 8.2), life = 9.0;
  armorPool.spawn({
    x: e.x, y: e.y, z: e.z, vx: Math.cos(a) * v, vy: rand(4.8, 8.2), vz: Math.sin(a) * v,
    g: GRAVITY, bounce: true, floorY: 0.035, rest: 0.34, drag: 0.65, settle: true,
    life, t: life, size: rand(0.85, 1.15), rot: rand(TAU), yaw: rand(TAU), rv: rand(-14, 14),
    color: new THREE.Color(e.color || "#4a5260"),
  });
}
function emitSmoke(e) {
  const n = e.n || 1;
  for (let i = 0; i < n; i++) {
    const life = rand(0.9, 1.65);
    smokePool.spawn({ x: e.x + rand(-0.2, 0.2), y: e.y, z: e.z + rand(-0.2, 0.2), vx: rand(-0.45, 0.45), vy: rand(0.85, 1.7), vz: rand(-0.45, 0.45), g: -0.5, life, t: life, size: e.size || 1, grow: true, color: new THREE.Color(e.color || "#4b4e56"), fade: true });
  }
}
function emitFlame(e) {
  const life = rand(0.32, 0.58);
  flamePool.spawn({ x: e.x, y: e.y, z: e.z, vx: rand(-0.32, 0.32), vy: rand(4.2, 7.4), vz: rand(-0.32, 0.32), g: 0, life, t: life, size: e.size || 1, shrink: true, color: new THREE.Color().setHSL(rand(0.03, 0.10), 1, rand(0.48, 0.62)).multiplyScalar(1.15), fade: true });
}
function emitRing(e) {
  const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(e.color || "#fff"), transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide }));
  m.position.set(e.x, e.y, e.z); m.scale.setScalar(0.3); scene.add(m);
  rings.push({ m, t: 0.55, life: 0.55, size: e.size || 2 });
}

const FLASH_POOL = [];
for (let i = 0; i < 2; i++) { const l = new THREE.PointLight(0xffffff, 0, 11, 1.5); l.position.set(0, -50, 0); scene.add(l); FLASH_POOL.push({ l, t: 0, peak: 0 }); }
function emitFlash(e) {
  const f = FLASH_POOL.find(x => x.t <= 0) || FLASH_POOL.reduce((a, b) => (a.t < b.t ? a : b));
  f.l.color.set(e.color || "#fff"); f.l.distance = 11 * (e.size || 1);
  f.peak = 75 * (e.size || 1); f.l.intensity = f.peak; f.t = 0.18;
  f.l.position.set(e.x, e.y + 0.5, e.z);
}

function updateFx(dt) {
  for (let i = rings.length - 1; i >= 0; i--) {
    const r = rings[i]; r.t -= dt;
    if (r.t <= 0) { scene.remove(r.m); r.m.material.dispose(); rings.splice(i, 1); continue; }
    const k = 1 - r.t / r.life;
    r.m.scale.setScalar(0.3 + easeOut(k) * r.size);
    r.m.material.opacity = 0.85 * (1 - k) * (1 - k * 0.5 * (r.pow || 0));
  }
  for (let i = arcs.length - 1; i >= 0; i--) {
    const a = arcs[i]; a.t -= dt;
    if (a.t <= 0) { scene.remove(a.line); a.line.geometry.dispose(); a.line.material.dispose(); arcs.splice(i, 1); continue; }
    a.line.material.opacity = (a.t / a.life) * (Math.random() > 0.25 ? 1 : 0.25);
  }
  for (const f of FLASH_POOL) {
    if (f.t <= 0) continue;
    f.t -= dt;
    if (f.t <= 0) { f.l.intensity = 0; f.l.position.y = -50; continue; }
    f.l.intensity = f.peak * (f.t / 0.18) * (f.t / 0.18);
  }
  sparkPool.update(dt, camera);
  debrisPool.update(dt, camera);
  armorPool.update(dt, camera);
  smokePool.update(dt, camera);
  flamePool.update(dt, camera);
}

function consumeFx() {
  for (const e of FX) {
    switch (e.type) {
      case "sparks": emitSparks(e); break;
      case "debris": emitDebris(e); break;
      case "armor": emitArmorPlate(e); break;
      case "arc": emitArc(e); break;
      case "scorch":
        if (e.kind === "gouge") addBattleDecal(e.x, e.z, 0.16, e.size || 0.8, e.ang ?? rand(TAU), "#d4deec");
        else addBattleDecal(e.x, e.z, e.size || 1.0, e.size || 1.0, rand(TAU), "#0c0d10");
        break;
      case "smoke": emitSmoke(e); break;
      case "flame": emitFlame(e); break;
      case "ring": emitRing(e); break;
      case "burst": emitBurst(e); break;
      case "shock": emitShock(e); break;
      case "flash": emitFlash(e); break;
      case "shake": director.shake = Math.min(1.8, director.shake + (e.amount || 0.3)); break;
      case "punch": director.punch = Math.min(1, director.punch + (e.amount || 0.5)); break;
      case "text": addFloater(e.x, e.y, e.z, e.text, e.color, e.big); break;
      case "actioncam": {
        if (e.intro) { director.action = { x: e.x, z: e.z, t: e.dur, life: e.dur, robot: e.robot, intro: true, az: rand(TAU) }; break; }
        const big = !!e.big || G.phase !== "fight";
        const canCut = G.camMode === "broadcast" && (!director.action || director.action.intro || director.action.t < 0.3) && (director.cutCd <= 0 || G.phase !== "fight");
        if (big && canCut) {
          director.action = { x: e.x, z: e.z, t: e.dur, life: e.dur, robot: e.robot || null, az: director.azimuth + rand(-0.8, 0.8) };
          director.cutCd = 5;
          if (e.slow < 1 && director.slowCd <= 0) { G.slowScale = e.slow; G.slowT = e.dur; director.slowCd = 9; }
        }
        break;
      }
    }
  }
  FX.length = 0;
}

// =====================================================================
//  转播镜头导演
// =====================================================================
const director = {
  mode: "broadcast", azimuth: Math.PI * 0.25, elevation: 0.58, shake: 0, punch: 0, action: null, cutCd: 0, slowCd: 0,
  pos: new THREE.Vector3(0, 3.4, 6.7), look: new THREE.Vector3(0, -0.25, 0),
  tmp: new THREE.Vector3(), tmp2: new THREE.Vector3(),
};
function liveRobots() { const a = G.robots.filter(r => !r.out && !r.body.falling); return a.length ? a : G.robots; }

function updateCamera(dt, time) {
  const d = director;
  d.cutCd = Math.max(0, d.cutCd - dt); d.slowCd = Math.max(0, d.slowCd - dt);
  const wantFree = G.camMode === "free" && G.phase !== "lobby";
  if (orbit.enabled !== wantFree) { orbit.enabled = wantFree; if (wantFree) orbit.target.copy(d.look); }
  if (wantFree) { orbit.update(); return; }

  let targetPos = d.tmp, targetLook = d.tmp2, stiffness = 2.6;
  if (G.phase === "lobby") {
    // 大厅近景环绕展示：贴近中央机甲阵列，凸显 CNC 铣削与 AR500 钢甲金属高光质感
    const distance = Math.max(6.7, showcaseRobots.length * 5.8 / camera.aspect);
    targetPos.set(0, 0.48 + distance * 0.42, distance);
    targetLook.set(0, 0.48 - distance * 0.11, 0);
    stiffness = 5.5;
  } else if (d.action && d.action.t > 0) {
    d.action.t -= dt;
    const a = d.action;
    if (a.robot) { a.x = a.robot.body.x; a.z = a.robot.body.z; }
    if (a.intro) {
      a.az += dt * 0.55;
      const rb = a.robot.body;
      targetPos.set(a.x + Math.sin(rb.h + 0.55 + Math.sin(a.az) * 0.35) * 4.8, 2.2, a.z + Math.cos(rb.h + 0.55 + Math.sin(a.az) * 0.35) * 4.8);
      targetLook.set(a.x, 0.65, a.z); stiffness = 4.2;
    } else {
      targetPos.set(a.x + Math.sin(a.az) * 7.2, 3.4, a.z + Math.cos(a.az) * 7.2);
      targetLook.set(a.x, 0.55, a.z); stiffness = 5;
    }
    targetPos.x = clamp(targetPos.x, -ARENA_HALF - 3, ARENA_HALF + 3);
    targetPos.z = clamp(targetPos.z, -ARENA_HALF - 3, ARENA_HALF + 3);
    if (d.action.t <= 0) d.action = null;
  } else if (G.camMode === "follow" && G.robots.length) {
    const r = G.robots.find(x => !x.isAI && !x.out) || liveRobots()[0];
    const b = r.body;
    targetPos.set(b.x - b.fx * 7.6, 4.1, b.z - b.fz * 7.6);
    targetLook.set(b.x + b.fx * 2.8, 0.55, b.z + b.fz * 2.8);
    stiffness = 3.8;
  } else {
    const live = liveRobots();
    let cx = 0, cz = 0, n = 0;
    for (const r of live) { cx += r.body.x; cz += r.body.z; n++; }
    if (n) { cx /= n; cz /= n; }
    let spread = 0;
    for (const r of live) spread = Math.max(spread, dist2(r.body.x, r.body.z, cx, cz));
    d.azimuth += dt * 0.045;
    const dist = clamp(12.5 + spread * 1.38, 14.5, 29);
    targetPos.set(
      cx + Math.sin(d.azimuth) * dist * Math.cos(d.elevation),
      dist * Math.sin(d.elevation) + 1.8,
      cz + Math.cos(d.azimuth) * dist * Math.cos(d.elevation)
    );
    targetLook.set(cx, 0.48, cz);
    if (G.phase === "ko" || G.phase === "results") stiffness = 1.8;
  }

  const k = Math.min(1, dt * stiffness);
  d.pos.lerp(targetPos, k); d.look.lerp(targetLook, k);
  camera.position.copy(d.pos);
  if (d.shake > 0) {
    d.shake = Math.max(0, d.shake - dt * 3.2);
    camera.position.x += rand(-1, 1) * d.shake * 0.28;
    camera.position.y += rand(-1, 1) * d.shake * 0.28;
    camera.position.z += rand(-1, 1) * d.shake * 0.28;
  }
  camera.lookAt(d.look);
  if (d.shake > 0) camera.rotation.z += rand(-1, 1) * d.shake * 0.012;
  d.punch = Math.max(0, d.punch - dt * 5);
  const fov = 40 - d.punch * 6.5;
  if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
}

// ---------- HUD 投影 ----------
const _pv = new THREE.Vector3();
function project(x, y, z) {
  _pv.set(x, y, z).project(camera);
  return { x: (_pv.x + 1) / 2 * W, y: (1 - _pv.y) / 2 * H, ok: _pv.z < 1 && _pv.z > -1 };
}

// ---------- 尺寸自适应与主循环 ----------
// Cap pixel cost on high DPI screens. Keep HUD resolution independent.
let dprScale = 1;
const stats = { fps: 0, width: 0, height: 0, calls: 0, triangles: 0 };
renderer.info.autoReset = false;
function resize() {
  W = Math.max(1, innerWidth); H = Math.max(1, innerHeight);
  DPR = Math.min(devicePixelRatio || 1, 1.75, Math.sqrt(2304000 / (W * H))) * dprScale;
  HDPR = Math.min(devicePixelRatio || 1, 2);
  renderer.setPixelRatio(DPR); renderer.setSize(W, H, false);
  stats.width = glc.width; stats.height = glc.height;
  composer.setSize(glc.width, glc.height);
  bloom.setSize(glc.width / 2, glc.height / 2);
  hc.width = Math.floor(W * HDPR); hc.height = Math.floor(H * HDPR);
  ctx.setTransform(HDPR, 0, 0, HDPR, 0, 0);
  camera.aspect = W / H; camera.updateProjectionMatrix();
}
addEventListener("resize", resize); resize();

let elapsed = 0, frames = 0, stable = 0, ceiling = 1;
function adaptQuality(dt) {
  if (dt <= 0 || dt > 0.25 || document.hidden) return;
  elapsed += dt;
  frames++;
  if (elapsed < 1.25) return;
  stats.fps = frames / elapsed;
  frames = elapsed = 0;
  stable = stats.fps >= 58 ? stable + 1 : 0;
  if (stable >= 12) ceiling = 1;
  if (stats.fps < 54 && dprScale > 0.60) {
    ceiling = Math.max(0.60, dprScale - 0.05);
    dprScale = Math.max(0.60, dprScale - (stats.fps < 42 ? 0.20 : 0.10));
    resize();
  } else if (stable >= 6 && dprScale < ceiling) {
    dprScale = Math.min(ceiling, dprScale + 0.05);
    stable = 0;
    resize();
  }
}
hc.addEventListener("pointerdown", () => { hc.focus(); ensureAudio(); });

let last = performance.now(), time = 0;
function frame(now) {
  const dtRaw = (now - last) / 1000;
  const dtReal = clamp(dtRaw, 0, 0.05); last = now;
  adaptQuality(dtRaw);
  time += dtReal;
  gameTick(dtReal);
  consumeFx();
  const dtVis = G.paused ? 0 : dtReal * (G.phase === "fight" || G.phase === "ko" ? G.slow : 1);

  syncLobbyShowcase(dtReal);
  for (const r of G.robots) {
    poseRobot(r, dtVis, THREE);
    if (r.mesh) r.mesh.visible = r.body.y > -9;
    if (r.light) {
      r.light.position.set(r.body.x, r.body.y + 1.55, r.body.z);
      r.light.intensity = r.out && r.outReason === "pit" ? 0 : (r.boostT > 0 ? 10 : 2.4);
    }
  }
  for (const h of G.house) { poseHouseRobot(h, dtVis); if (h.mesh) h.mesh.visible = h.body.y > -9; }
  groundShadows(G.phase === "lobby" ? showcaseRobots : G.all);
  animateArena(THREE, ARENA_VIEW, dtVis, time);
  updateFx(dtVis);
  updateCamera(dtReal, time);
  // 镜头越过围栏时移除近侧遮挡，远侧围栏与地面碰撞边界保持不变。
  const eye = camera.position;
  for (const {screen, axis, sign, corner} of ARENA_VIEW.screens) {
    screen.visible = eye[axis] * sign < ARENA_HALF - 0.25 &&
      (!corner || eye.z * corner < ARENA_HALF - 0.25);
  }
  ARENA_VIEW.roof.visible = eye.y < 14.8;
  bloom.strength = 0.20 + (1 - G.slow) * 0.24;
  renderer.info.reset();
  composer.render();
  stats.calls = renderer.info.render.calls;
  stats.triangles = renderer.info.render.triangles;
  drawHUD(ctx, W, H, dtReal, project, stats);
}
// 先准备展台和材质，再进入第一帧，避免把编译耗时计入动态分辨率。
syncLobbyShowcase(0);
await renderer.compileAsync(scene, camera);
last = performance.now();
renderer.setAnimationLoop(frame);
window.__rw = true;
window.__rwDebug = { stats, THREE, scene, camera, renderer, director, ARENA_VIEW, frame: t => frame(t) };
const loading = document.getElementById("loading");
requestAnimationFrame(() => { loading.style.opacity = "0"; setTimeout(() => loading.remove(), 350); });
hc.focus();
