"use strict";
// =====================================================================
//  要塞守卫 —— 体素几何构建器 + 炮塔 / 敌人 / 场景装饰的体素模型
//  本文件不依赖 three.js：只产出纯数组几何（position / normal / color / index），
//  由 render.js（ES Module）转换为 three.js 网格。
//  模型局部坐标：+x 为面朝方向，+y 向上，z 为左右；原点在脚底中心。
// =====================================================================

// 六个面：n 法线，u/v 切向，s 为烘焙明暗系数
const VOX_FACES = [
  { n: [0, 1, 0], u: [1, 0, 0], v: [0, 0, -1], s: 1.0 },
  { n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1], s: 0.55 },
  { n: [1, 0, 0], u: [0, 1, 0], v: [0, 0, 1], s: 0.88 },
  { n: [-1, 0, 0], u: [0, 1, 0], v: [0, 0, -1], s: 0.78 },
  { n: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0], s: 0.9 },
  { n: [0, 0, -1], u: [0, 1, 0], v: [1, 0, 0], s: 0.8 },
];
const _voxColCache = new Map();
/** 颜色 → 线性空间 RGB */
function voxColor(c) {
  if (Array.isArray(c)) return c;
  let v = _voxColCache.get(c);
  if (v) return v;
  const r = hexToRgb(c), f = x => { x /= 255; return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); };
  v = [f(r[0]), f(r[1]), f(r[2])];
  _voxColCache.set(c, v);
  return v;
}
function rot3(x, y, z, ry, rz, rx) {
  if (rx) { const c = Math.cos(rx), s = Math.sin(rx), y1 = y * c - z * s; z = y * s + z * c; y = y1; }
  if (rz) { const c = Math.cos(rz), s = Math.sin(rz), x1 = x * c - y * s; y = x * s + y * c; x = x1; }
  if (ry) { const c = Math.cos(ry), s = Math.sin(ry), x1 = x * c + z * s; z = -x * s + z * c; x = x1; }
  return [x, y, z];
}
class VoxBuilder {
  constructor() { this.P = []; this.N = []; this.C = []; this.I = []; this.n = 0; this.ox = 0; this.oy = 0; this.oz = 0; this.seed = 0; }
  get empty() { return this.n === 0; }
  offset(x, y, z) { this.ox = x; this.oy = y; this.oz = z; return this; }
  quad(p0, p1, p2, p3, n, col, shade) {
    const c = voxColor(col), s = shade === undefined ? 1 : shade, b = this.n;
    for (const p of [p0, p1, p2, p3]) { this.P.push(p[0] + this.ox, p[1] + this.oy, p[2] + this.oz); this.N.push(n[0], n[1], n[2]); this.C.push(c[0] * s, c[1] * s, c[2] * s); }
    this.I.push(b, b + 1, b + 2, b, b + 2, b + 3); this.n += 4;
  }
  /** 长方体：cx,cy,cz 中心；w,h,d 尺寸；o: { ry, rz, rx 旋转, j 颜色抖动, noBottom, noTop, top 顶面颜色 } */
  box(cx, cy, cz, w, h, d, col, o) {
    o = o || {};
    const c = voxColor(col), ct = o.top ? voxColor(o.top) : c, hw = w / 2, hh = h / 2, hd = d / 2, ry = o.ry || 0, rz = o.rz || 0, rx = o.rx || 0;
    const j = o.j ? 1 + (hash2(this.n, 17, this.seed) - 0.5) * o.j : 1;
    cx += this.ox; cy += this.oy; cz += this.oz;
    for (const f of VOX_FACES) {
      if (o.noBottom && f.n[1] < 0) continue;
      if (o.noTop && f.n[1] > 0) continue;
      const s = f.s * j, b = this.n, cc = f.n[1] > 0 ? ct : c;
      let n = f.n;
      if (ry || rz || rx) n = rot3(n[0], n[1], n[2], ry, rz, rx);
      for (let k = 0; k < 4; k++) {
        const su = k === 1 || k === 2 ? 1 : -1, sv = k >= 2 ? 1 : -1;
        let x = (f.n[0] + f.u[0] * su + f.v[0] * sv) * hw, y = (f.n[1] + f.u[1] * su + f.v[1] * sv) * hh, z = (f.n[2] + f.u[2] * su + f.v[2] * sv) * hd;
        if (ry || rz || rx) { const r = rot3(x, y, z, ry, rz, rx); x = r[0]; y = r[1]; z = r[2]; }
        this.P.push(cx + x, cy + y, cz + z); this.N.push(n[0], n[1], n[2]); this.C.push(cc[0] * s, cc[1] * s, cc[2] * s);
      }
      this.I.push(b, b + 1, b + 2, b, b + 2, b + 3); this.n += 4;
    }
  }
  /** 由多个小方块堆成的金字塔（底宽 w，层数 n） */
  pyramid(cx, cy, cz, w, n, col, step) {
    step = step || w / n;
    for (let i = 0; i < n; i++) { const ww = w - i * step * 2; if (ww <= 0) break; this.box(cx, cy + i * step + step / 2, cz, ww, step, ww, col); }
  }
  build() {
    return { position: new Float32Array(this.P), normal: new Float32Array(this.N), color: new Float32Array(this.C), index: this.n > 65535 ? new Uint32Array(this.I) : new Uint16Array(this.I) };
  }
}

// =====================================================================
//  炮塔模型
//  返回 { base: {S,G}, head: {S,G} | null, anim: 动画类型 }
//  head 为可旋转 / 可动的部分，其枢轴在 (0, headY, 0)
// =====================================================================
const STONE = "#5a5f6b", STONE_D = "#3e424c", STONE_L = "#7b818e", WOOD = "#6b4a2b", WOOD_L = "#8a6338", IRON = "#9ea6b0", IRON_D = "#5c636c";

function towerModel(def, level) {
  const lk = def.look, col = def.color, dark = darken(col, 0.4), light = lighten(col, 0.3);
  const S = new VoxBuilder(), G = new VoxBuilder();
  // 基座：石砖平台 + 木/铁边框 + 等级宝石
  S.box(0, 3, 0, 40, 6, 40, STONE, { j: 0.12, top: STONE_L });
  S.box(0, 6.5, 0, 34, 1.5, 34, dark, { j: 0.05 });
  for (const [x, z] of [[-17, -17], [17, -17], [-17, 17], [17, 17]]) S.box(x, 5, z, 6, 10, 6, STONE_D, { j: 0.1 });
  for (let i = 0; i < level - 1; i++) G.box(-12 + i * 8, 10.5, 17, 3, 3, 2, "#ffe066");
  let head = null, anim = lk.kind;
  const headY = 14;
  const H = new VoxBuilder(), HG = new VoxBuilder();
  switch (lk.kind) {
    case "gun": {
      S.box(0, 10, 0, 16, 7, 16, IRON_D, { top: IRON });
      // 旋转炮座 + 炮管（枢轴 y=headY）
      H.box(0, 4, 0, 13, 9, 13, col, { j: 0.06, top: light });
      H.box(-4, 9.5, 0, 6, 2.5, 8, dark);
      const n = lk.barrels, bw = Math.max(2, lk.w * 0.9), len = lk.len * 1.1;
      for (let i = 0; i < n; i++) {
        const off = n === 1 ? 0 : (i - (n - 1) / 2) * (bw + 1.5);
        H.box(4 + len / 2, 5, off, len, bw, bw, IRON_D);
        H.box(4 + len - 1, 5, off, 2, bw + 1.5, bw + 1.5, IRON);
        HG.box(4 + len + 0.5, 5, off, 1, bw * 0.6, bw * 0.6, light);
      }
      if (lk.bow) { H.box(8, 5, 0, 2, 2, 26, WOOD_L); H.box(9, 5, 12, 3, 2, 2, WOOD); H.box(9, 5, -12, 3, 2, 2, WOOD); }
      if (lk.scope) { H.box(8, 10, 0, 10, 2.5, 2.5, "#222"); HG.box(13.5, 10, 0, 1, 1.5, 1.5, "#7fd0ff"); }
      if (lk.pod) { H.box(-2, 7, 0, 8, 8, 14, "#3a3f46"); for (const z of [-4, 0, 4]) HG.box(2.2, 7, z, 0.5, 2, 2, "#ff8a65"); }
      if (lk.spikes) for (let i = 0; i < 3; i++) H.box(8 + i * 5, 8.5, 0, 2, 3, 2, light);
      if (lk.tank) { H.box(-6, 6, 0, 8, 10, 10, dark); HG.box(-10.5, 6, 0, 1, 4, 4, "#ffd54f"); }
      if (lk.lens) { HG.box(4 + len + 1.5, 5, 0, 2, bw + 2, bw + 2, "#ffffff"); }
      if (lk.w >= 9) { H.box(2, 5, 0, 8, 12, 12, dark); }
      head = { S: H, G: HG, y: headY };
      break;
    }
    case "orb": {
      S.box(0, 11, 0, 10, 10, 10, STONE_D, { top: STONE });
      for (const [x, z] of [[-8, 0], [8, 0], [0, -8], [0, 8]]) S.box(x, 12, z, 3, 12, 3, dark);
      // 悬浮宝珠
      HG.box(0, 0, 0, 9, 9, 9, col);
      HG.box(0, 0, 0, 11, 5, 5, light); HG.box(0, 0, 0, 5, 5, 11, light); HG.box(0, 0, 0, 5, 11, 5, light);
      if (lk.eye) { H.box(5, 0, 0, 1.5, 6, 3, "#1a0a2a"); }
      if (lk.skull) { H.box(5, 1, -2, 1.2, 2, 2, "#102010"); H.box(5, 1, 2, 1.2, 2, 2, "#102010"); H.box(5, -2.5, 0, 1.2, 1.5, 4, "#102010"); }
      if (lk.drip) { HG.box(0, -7, 0, 2.5, 4, 2.5, col); }
      head = { S: H, G: HG, y: 26 }; anim = "orb";
      break;
    }
    case "coil": {
      S.box(0, 10, 0, 12, 8, 12, IRON_D, { top: IRON });
      for (let i = 0; i < 4; i++) S.box(0, 15 + i * 4, 0, i % 2 ? 9 : 12, 3, i % 2 ? 9 : 12, i % 2 ? "#8d6e63" : dark);
      S.box(0, 32, 0, 4, 6, 4, IRON);
      HG.box(0, 0, 0, 8, 8, 8, col);
      if (lk.rings) { for (const a of [0, Math.PI / 2]) H.box(0, 0, 0, 14, 1.5, 1.5, light, { ry: a }); }
      head = { S: H, G: HG, y: 38 }; anim = "coil";
      break;
    }
    case "piston": {
      S.box(0, 10, 0, 26, 8, 14, STONE_D, { top: STONE });
      for (const z of [-9, 9]) S.box(0, 20, z, 6, 16, 6, WOOD);
      S.box(0, 29, 0, 8, 4, 24, WOOD_L);
      H.box(0, -4, 0, 5, 10, 5, IRON);
      H.box(0, 2, 0, 22, 5, 12, col, { top: light });
      head = { S: H, G: HG, y: 22 }; anim = "piston";
      break;
    }
    case "fan": {
      S.box(0, 16, 0, 5, 20, 5, IRON_D);
      S.box(0, 10, 0, 12, 8, 12, STONE_D, { top: STONE });
      H.box(0, 0, 0, 5, 5, 5, IRON);
      for (let i = 0; i < 3; i++) { const a = (i * Math.PI * 2) / 3; H.box(Math.cos(a) * 9, 0, -Math.sin(a) * 9, 16, 1.5, 5, col, { ry: a }); }
      HG.box(0, 0, 0, 3, 7, 3, light);
      head = { S: H, G: HG, y: 28 }; anim = "fan";
      break;
    }
    case "crystal": {
      S.box(0, 10, 0, 14, 8, 14, STONE_D, { top: STONE });
      for (const [x, z] of [[-9, -9], [9, -9], [-9, 9], [9, 9]]) S.box(x, 16, z, 3, 10, 3, dark);
      HG.pyramid(0, 0, 0, 10, 4, col, 2.5);
      for (let i = 0; i < 4; i++) { const ww = 10 - i * 5; if (ww > 0) HG.box(0, -i * 2.5 - 1.25, 0, ww, 2.5, ww, col); }
      HG.box(0, 0, 0, 4, 14, 4, "#ffffff");
      if (lk.halo) { for (const a of [0, Math.PI / 2]) HG.box(0, 12, 0, 16, 1, 1.5, "#fff3b0", { ry: a }); }
      head = { S: H, G: HG, y: 28 }; anim = "crystal";
      break;
    }
    case "dish": {
      S.box(0, 10, 0, 10, 8, 10, IRON_D, { top: IRON });
      S.box(0, 20, 0, 3, 14, 3, IRON);
      H.box(0, 0, 0, 4, 3, 4, IRON_D);
      H.box(-2, 4, 0, 3, 12, 20, col); H.box(-2, 4, 0, 3, 20, 12, col);
      H.box(2, 4, 0, 6, 1.5, 1.5, IRON);
      HG.box(5.5, 4, 0, 2, 2, 2, "#ffffff");
      head = { S: H, G: HG, y: 28 }; anim = "dish";
      break;
    }
    case "drum": {
      S.box(0, 10, 0, 12, 8, 12, WOOD, { top: WOOD_L });
      H.box(0, 5, 0, 18, 10, 18, dark);
      H.box(0, 5, 0, 20, 2, 20, "#f3e5c2"); H.box(0, 10.5, 0, 16, 1.5, 16, "#f3e5c2");
      for (const [x, z] of [[-9, 0], [9, 0], [0, -9], [0, 9]]) H.box(x, 5, z, 2, 11, 2, col);
      HG.box(6, 11.5, 6, 2, 1, 2, light); HG.box(-6, 11.5, -6, 2, 1, 2, light);
      head = { S: H, G: HG, y: 14 }; anim = "drum";
      break;
    }
    case "forge": {
      S.box(0, 11, 0, 14, 10, 14, "#3a3a3a", { top: "#4a4a4a" });
      S.box(0, 18, 0, 22, 4, 10, "#555");
      S.box(0, 15, 0, 8, 4, 8, "#444");
      S.box(-12, 14, 0, 6, 14, 10, "#6d4c41", { top: "#8d6e63" });
      for (let i = 0; i < 3; i++) S.box(-12, 16 + i * 3, 0, 7, 1, 11, "#4e342e");
      HG.box(-12, 22, 0, 4, 3, 6, "#ff9800"); HG.box(-12, 24.5, 0, 2, 2, 3, "#ffeb3b");
      HG.box(9, 21, 0, 3, 2, 3, "#ff7043");
      head = { S: H, G: HG, y: 0 }; anim = "forge";
      break;
    }
    case "mine": {
      S.box(0, 8, 0, 36, 2, 4, "#555"); for (let x = -14; x <= 14; x += 7) S.box(x, 8.5, 0, 2, 2, 10, WOOD);
      S.box(0, 13, 0, 18, 8, 12, "#5d4037", { top: "#4e342e" });
      S.box(0, 17.5, 0, 14, 1, 8, "#3e2723");
      for (const [x, z] of [[-6, -4], [6, -4], [-6, 4], [6, 4]]) S.box(x, 7, z, 4, 4, 2, "#222");
      HG.box(-3, 19, 1, 5, 4, 4, col); HG.box(4, 19, -2, 4, 3, 4, light); HG.box(0, 18.5, 2, 3, 3, 3, col);
      head = { S: H, G: HG, y: 0 }; anim = "mine";
      break;
    }
    case "clock": {
      S.box(0, 14, 0, 8, 16, 14, STONE_D, { top: STONE });
      S.box(1, 22, 0, 8, 18, 18, "#3e2b4a", { top: "#5e3f6e" });
      S.box(5, 22, 0, 1, 14, 14, "#f3e9ff");
      H.box(0, 0, 0, 1, 1.5, 1.5, "#222");
      HG.box(0, 3, 0, 0.8, 7, 1.5, col); HG.box(0, 0, 2, 0.8, 1.5, 5, light);
      head = { S: H, G: HG, y: 22 }; anim = "clock";
      break;
    }
    case "silo": {
      S.box(0, 10, 0, 28, 8, 28, "#2f3640", { top: "#3b4452" });
      S.box(0, 15, 0, 22, 2, 22, "#1b1f26");
      for (const [x, z] of [[-13, -13], [13, -13], [-13, 13], [13, 13]]) S.box(x, 17, z, 4, 6, 4, IRON_D);
      // 舱门（可开启）
      H.box(0, 0, -5.5, 20, 2, 10, col, { top: light });
      H.box(0, 0, 5.5, 20, 2, 10, col, { top: light });
      if (lk.trefoil) { HG.box(0, 1.5, -5.5, 6, 0.5, 4, "#ffeb3b"); HG.box(0, 1.5, 5.5, 6, 0.5, 4, "#ffeb3b"); HG.box(0, 1.5, 0, 3, 0.5, 3, "#000"); }
      else { HG.box(0, 1.5, 0, 4, 0.5, 4, "#e53935"); }
      head = { S: H, G: HG, y: 16 }; anim = "silo";
      break;
    }
    case "vortex": {
      S.box(0, 9, 0, 26, 6, 26, "#1a0b2e", { top: "#2a1548" });
      S.box(0, 12.5, 0, 12, 1, 12, "#000");
      for (let i = 0; i < 3; i++) { const a = (i * Math.PI * 2) / 3; H.box(Math.cos(a) * 9, 0, -Math.sin(a) * 9, 7, 2, 3, col, { ry: a + 0.6 }); }
      HG.box(0, 0, 0, 4, 2, 4, light);
      for (let i = 0; i < 3; i++) { const a = (i * Math.PI * 2) / 3 + 0.5; HG.box(Math.cos(a) * 11, 3, -Math.sin(a) * 11, 2, 2, 2, light); }
      head = { S: H, G: HG, y: 15 }; anim = "vortex";
      break;
    }
    case "hive": {
      S.box(0, 10, 0, 20, 8, 20, "#8d6e63", { top: "#a1887f" });
      S.box(0, 18, 0, 24, 8, 24, col, { top: light });
      S.box(0, 25, 0, 18, 6, 18, col, { top: light });
      S.box(0, 29.5, 0, 10, 3, 10, dark);
      for (const [x, z] of [[12.2, -5], [12.2, 5], [-12.2, 0], [0, 12.2], [0, -12.2]]) S.box(x, 18, z, Math.abs(x) > 1 ? 0.6 : 4, 4, Math.abs(x) > 1 ? 4 : 0.6, "#1a1200");
      HG.box(12.2, 25, 0, 0.6, 2, 3, "#ffeb3b");
      head = { S: H, G: HG, y: 0 }; anim = "hive";
      break;
    }
  }
  return { base: { S, G }, head: head && (!head.S.empty || !head.G.empty) ? head : null, anim };
}
/** 无人机 */
function droneModel(col) {
  const S = new VoxBuilder(), G = new VoxBuilder();
  S.box(0, 0, 0, 7, 3, 5, "#2a2e33"); S.box(0, 0, 0, 4, 4, 3, col);
  for (const [x, z] of [[-4, -4], [-4, 4], [4, -4], [4, 4]]) { S.box(x, 1.5, z, 1, 1.5, 1, "#555"); S.box(x, 2.5, z, 5, 0.4, 1.2, "#cfd8dc"); }
  G.box(3.8, 0, 0, 0.6, 1.5, 1.5, "#ff5252");
  return { S, G };
}

// =====================================================================
//  敌人体素骨骼
//  返回 parts: [{ name, parent, pos:[x,y,z] 枢轴相对父节点, S, G }]，anim: 动画类型
//  基准尺寸 def.size = 12 时身高约 32
// =====================================================================
function enemyRig(def) {
  const col = def.color, dark = darken(col, 0.4), light = lighten(col, 0.3), skin = mix(col, "#d9c2a0", 0.35);
  const parts = [];
  const part = (name, parent, pos, fn) => { const S = new VoxBuilder(), G = new VoxBuilder(); fn(S, G); parts.push({ name, parent, pos, S, G }); };
  const eyeCol = def.boss ? "#ff3d00" : def.undead ? "#8df0ff" : def.mech ? "#ff1744" : "#ffffff";
  switch (def.shape) {
    case "humanoid": {
      part("legL", null, [0, 12, -2.5], S => S.box(0, -6, 0, 4, 12, 4, dark));
      part("legR", null, [0, 12, 2.5], S => S.box(0, -6, 0, 4, 12, 4, dark));
      part("body", null, [0, 12, 0], S => { S.box(0, 6, 0, 5, 12, 8, col, { j: 0.08 }); S.box(0, 10.5, 0, 5.5, 3, 8.5, light); S.box(0, 1.5, 0, 5.2, 2, 8.2, "#3a2a1a"); });
      part("armL", "body", [0, 11, -6], S => { S.box(0, -5, 0, 3.5, 10, 3.5, col); S.box(0, -9.5, 0, 3.8, 2, 3.8, skin); });
      part("armR", "body", [0, 11, 6], S => { S.box(0, -5, 0, 3.5, 10, 3.5, col); S.box(0, -9.5, 0, 3.8, 2, 3.8, skin); S.box(3, -8, 0, 14, 1.5, 1.5, "#bbb"); S.box(10, -8, 0, 2, 4, 1.5, "#888"); });
      part("head", "body", [0, 12, 0], (S, G) => { S.box(0, 4, 0, 8, 8, 8, skin, { j: 0.05 }); S.box(-1, 8.5, 0, 8, 1.5, 8, dark); G.box(4.1, 4.5, -2, 0.5, 1.5, 1.5, eyeCol); G.box(4.1, 4.5, 2, 0.5, 1.5, 1.5, eyeCol); if (def.boss) { S.box(0, 10, 0, 7, 2.5, 7, "#ffd54f"); } });
      return { parts, anim: "walk" };
    }
    case "beast": {
      part("body", null, [0, 9, 0], S => { S.box(0, 3, 0, 16, 7, 7, col, { j: 0.08 }); S.box(0, 6, 0, 10, 2, 4, light); S.box(0, 0, 0, 14, 1.5, 5, light); });
      part("head", "body", [8, 6, 0], (S, G) => { S.box(3, 0, 0, 7, 6, 6, col); S.box(7.5, -1, 0, 4, 3, 4, light); S.box(9.5, -2, 0, 1, 1.5, 2, "#222"); S.box(2, 4, -2, 2, 2.5, 2, dark); S.box(2, 4, 2, 2, 2.5, 2, dark); G.box(6.6, 1, -1.8, 0.5, 1.2, 1.2, "#ff5252"); G.box(6.6, 1, 1.8, 0.5, 1.2, 1.2, "#ff5252"); });
      for (const [n, x, z] of [["legFL", 5, -2.5], ["legFR", 5, 2.5], ["legBL", -5, -2.5], ["legBR", -5, 2.5]]) part(n, null, [x, 9, z], S => S.box(0, -4.5, 0, 3, 9, 3, dark));
      part("tail", "body", [-8, 5, 0], S => S.box(-4, 1, 0, 8, 2.5, 2.5, dark, { rz: 0.4 }));
      return { parts, anim: "quad" };
    }
    case "blob": {
      part("body", null, [0, 0, 0], (S, G) => {
        S.box(0, 8, 0, 16, 16, 16, col, { j: 0.05, top: light });
        S.box(0, 16.5, 0, 10, 1.5, 10, light);
        G.box(8.1, 10, -3.5, 0.5, 3, 3, "#1a1a1a"); G.box(8.1, 10, 3.5, 0.5, 3, 3, "#1a1a1a"); G.box(8.1, 5, 0, 0.5, 1.5, 4, "#1a1a1a");
        if (def.boss) { for (let i = -2; i <= 2; i++) S.box(i * 3.5, 18.5 + (Math.abs(i) % 2 ? 0 : 2), 0, 2.5, 3 + (Math.abs(i) % 2 ? 0 : 4), 2.5, "#ffd54f"); S.box(0, 17.5, 0, 14, 2, 14, "#ffd54f"); }
      });
      return { parts, anim: "slime" };
    }
    case "skull": {
      const bone = "#e0e0e0", boneD = "#9e9e9e";
      part("legL", null, [0, 12, -2.5], S => S.box(0, -6, 0, 2.2, 12, 2.2, boneD));
      part("legR", null, [0, 12, 2.5], S => S.box(0, -6, 0, 2.2, 12, 2.2, boneD));
      part("body", null, [0, 12, 0], S => { S.box(0, 6, 0, 3.5, 12, 7, bone); for (let i = 0; i < 3; i++) S.box(0, 3 + i * 3, 0, 4, 1, 7.5, boneD); S.box(0, 1.5, 0, 4, 2, 5, def.boss ? "#3949ab" : boneD); });
      part("armL", "body", [0, 11, -5], S => { S.box(0, -5, 0, 2.2, 10, 2.2, bone); });
      part("armR", "body", [0, 11, 5], S => { S.box(0, -5, 0, 2.2, 10, 2.2, bone); S.box(5, -6, 0, 1.5, 14, 1.5, WOOD, { rz: 0 }); S.box(5, -6, 0, 0.4, 13, 0.4, "#ddd"); });
      part("head", "body", [0, 12, 0], (S, G) => { S.box(0, 4, 0, 8, 8, 8, bone, { j: 0.04 }); S.box(4.1, 1.5, 0, 0.5, 1.5, 4, "#333"); G.box(4.1, 4.5, -2, 0.5, 2, 2, def.boss ? "#7c4dff" : "#263238"); G.box(4.1, 4.5, 2, 0.5, 2, 2, def.boss ? "#7c4dff" : "#263238"); if (def.boss) { S.box(0, 9.5, 0, 9, 3, 9, "#3949ab"); G.box(0, 11.5, 0, 3, 2, 3, "#7c4dff"); } });
      return { parts, anim: "walk" };
    }
    case "bat": {
      part("body", null, [0, 14, 0], (S, G) => { S.box(0, 0, 0, 5, 6, 4, col); S.box(2.5, 3, 0, 4, 4, 4, dark); S.box(2, 5.5, -1.5, 1.5, 2, 1.5, dark); S.box(2, 5.5, 1.5, 1.5, 2, 1.5, dark); G.box(4.6, 3.5, -1, 0.5, 1, 1, "#ff1744"); G.box(4.6, 3.5, 1, 0.5, 1, 1, "#ff1744"); });
      part("wingL", "body", [0, 1, -2], S => { S.box(0, 0, -6, 3, 1, 12, dark); S.box(-1, 0, -11, 5, 1, 3, col); });
      part("wingR", "body", [0, 1, 2], S => { S.box(0, 0, 6, 3, 1, 12, dark); S.box(-1, 0, 11, 5, 1, 3, col); });
      return { parts, anim: "flap" };
    }
    case "ghost": {
      part("body", null, [0, 16, 0], (S, G) => {
        S.box(0, 0, 0, 6, 10, 8, col, { j: 0.06 }); S.box(0, -7, 0, 5, 4, 6, col); S.box(0, -10.5, 0, 4, 3, 4, dark);
        S.box(0, 9, 0, 8, 8, 8, col); G.box(4.1, 9.5, -2, 0.5, 2.5, 1.5, "#0d0d1a"); G.box(4.1, 9.5, 2, 0.5, 2.5, 1.5, "#0d0d1a"); G.box(4.1, 6.5, 0, 0.5, 1.5, 2.5, "#0d0d1a");
        if (def.flying) { S.box(-3, 3, -7, 8, 1, 6, dark); S.box(-3, 3, 7, 8, 1, 6, dark); }
      });
      part("armL", "body", [0, 4, -4], S => S.box(0, -4, -1, 3, 8, 3, col, { rz: 0.9 }));
      part("armR", "body", [0, 4, 4], S => S.box(0, -4, 1, 3, 8, 3, col, { rz: 0.9 }));
      return { parts, anim: "hover" };
    }
    case "golem": {
      part("legL", null, [0, 10, -4], S => S.box(0, -5, 0, 6, 10, 6, dark));
      part("legR", null, [0, 10, 4], S => S.box(0, -5, 0, 6, 10, 6, dark));
      part("body", null, [0, 10, 0], S => { S.box(0, 8, 0, 10, 16, 18, col, { j: 0.1 }); S.box(0, 13, 0, 11, 6, 20, light); S.box(2, 4, 0, 7, 6, 6, dark); });
      part("armL", "body", [0, 14, -12], S => { S.box(0, -9, 0, 5, 20, 5, col); S.box(0, -18, 0, 6, 4, 6, dark); });
      part("armR", "body", [0, 14, 12], S => { S.box(0, -9, 0, 5, 20, 5, col); S.box(0, -18, 0, 6, 4, 6, dark); });
      part("head", "body", [0, 16, 0], (S, G) => { S.box(0, 4, 0, 7, 8, 8, col); S.box(4.5, 2, 0, 2, 4, 2, dark); G.box(3.6, 5, -2.2, 0.5, 1.5, 2, eyeCol === "#ffffff" ? "#80d8ff" : eyeCol); G.box(3.6, 5, 2.2, 0.5, 1.5, 2, eyeCol === "#ffffff" ? "#80d8ff" : eyeCol); if (def.boss) { S.box(0, 9, 0, 9, 2, 9, "#ffab40"); S.box(0, 11, 0, 4, 3, 4, "#ffab40"); } });
      return { parts, anim: "walk" };
    }
    case "spider":
    case "mech": {
      const isM = def.shape === "mech", body = isM ? col : col, legCol = isM ? "#37474f" : dark;
      part("body", null, [0, 7, 0], (S, G) => {
        S.box(-5, 2, 0, 12, 9, 10, body, { j: 0.08 }); S.box(3, 0, 0, 6, 6, 6, dark); S.box(8, 0, 0, 6, 5, 7, dark);
        if (isM) { G.box(-5, 2, 0, 13, 4, 4, "#ff1744"); S.box(-2, 8, 0, 1, 6, 1, "#90a4ae"); G.box(-2, 11.5, 0, 1.5, 1.5, 1.5, "#ff1744"); G.box(11.1, 0.5, 0, 0.5, 2, 3, "#ff1744"); }
        else { for (const [z, y] of [[-2.5, 1], [2.5, 1], [-1.2, 1.8], [1.2, 1.8]]) G.box(11.1, y, z, 0.5, 1, 1, "#ff5252"); S.box(-5, 7, 0, 6, 1, 4, light); }
      });
      const n = isM ? 3 : 4;
      for (let i = 0; i < n; i++) for (const sd of [-1, 1]) {
        const x = 5 - i * (isM ? 5 : 3.5);
        part("leg" + i + (sd < 0 ? "L" : "R"), null, [x, 8, sd * 4], S => { S.box(0, 1.5, sd * 5, 2, 2, 10, legCol); S.box(0, -2.5, sd * 10, 2, 8, 2, legCol); });
      }
      return { parts, anim: "spider" };
    }
    case "demon": {
      part("legL", null, [0, 12, -3.5], S => { S.box(0, -6, 0, 5, 12, 5, dark); S.box(2, -11.5, 0, 6, 2, 5, "#222"); });
      part("legR", null, [0, 12, 3.5], S => { S.box(0, -6, 0, 5, 12, 5, dark); S.box(2, -11.5, 0, 6, 2, 5, "#222"); });
      part("body", null, [0, 12, 0], (S, G) => { S.box(0, 7, 0, 8, 14, 12, col, { j: 0.08 }); S.box(0, 11.5, 0, 9, 5, 14, dark); G.box(4.1, 7, 0, 0.5, 6, 3, "#ffeb3b"); S.box(-4, 8, -7, 1.5, 10, 8, "#3a1a1a", { rx: 0.5 }); S.box(-4, 8, 7, 1.5, 10, 8, "#3a1a1a", { rx: -0.5 }); });
      part("armL", "body", [0, 12, -8], S => { S.box(0, -6, 0, 4.5, 12, 4.5, col); S.box(0, -12, 0, 5, 2.5, 5, "#222"); });
      part("armR", "body", [0, 12, 8], S => { S.box(0, -6, 0, 4.5, 12, 4.5, col); S.box(0, -12, 0, 5, 2.5, 5, "#222"); });
      part("head", "body", [0, 14, 0], (S, G) => { S.box(0, 4, 0, 8, 8, 9, col); G.box(4.1, 4.5, -2.5, 0.5, 2, 2, "#ffeb3b"); G.box(4.1, 4.5, 2.5, 0.5, 2, 2, "#ffeb3b"); G.box(4.1, 1.5, 0, 0.5, 1, 5, "#ff6f00"); S.box(0, 9, -3.5, 2, 5, 2, "#ffd54f", { rx: -0.5 }); S.box(0, 9, 3.5, 2, 5, 2, "#ffd54f", { rx: 0.5 }); if (def.boss) { G.box(0, 12, 0, 4, 4, 4, "#b388ff"); } });
      return { parts, anim: "walk" };
    }
    case "dragon": {
      part("body", null, [0, 16, 0], (S, G) => { S.box(0, 0, 0, 20, 9, 9, col, { j: 0.06 }); S.box(0, -3, 0, 16, 3, 6, light); S.box(12, 3, 0, 8, 6, 6, col); for (let i = -1; i <= 1; i++) S.box(i * 6, 5.5, 0, 2, 3, 2, dark); });
      part("head", "body", [17, 5, 0], (S, G) => { S.box(4, 0, 0, 9, 6, 7, col); S.box(6, -3, 0, 7, 2, 5, dark); S.box(1, 4, -2.5, 2, 5, 1.5, dark, { rx: -0.3 }); S.box(1, 4, 2.5, 2, 5, 1.5, dark, { rx: 0.3 }); G.box(8.6, 1.5, -2.2, 0.5, 1.5, 1.5, def.boss ? "#ff3d00" : "#ffeb3b"); G.box(8.6, 1.5, 2.2, 0.5, 1.5, 1.5, def.boss ? "#ff3d00" : "#ffeb3b"); G.box(8.6, -1, 0, 0.5, 1, 3, "#ff9100"); });
      part("wingL", "body", [-2, 4, -4], S => { S.box(0, 0, -7, 3, 1.5, 14, dark); S.box(-4, 0, -14, 16, 1, 16, col); S.box(-10, 0, -8, 3, 1.5, 12, dark); });
      part("wingR", "body", [-2, 4, 4], S => { S.box(0, 0, 7, 3, 1.5, 14, dark); S.box(-4, 0, 14, 16, 1, 16, col); S.box(-10, 0, 8, 3, 1.5, 12, dark); });
      part("tail", "body", [-10, 0, 0], S => { S.box(-5, 0, 0, 10, 5, 5, col); S.box(-13, 0, 0, 8, 4, 4, col); S.box(-20, 0, 0, 6, 3, 3, dark); S.box(-24, 1, 0, 3, 5, 1.5, dark); });
      part("legL", "body", [2, -4, -3], S => S.box(0, -3, 0, 3, 6, 3, dark));
      part("legR", "body", [2, -4, 3], S => S.box(0, -3, 0, 3, 6, 3, dark));
      return { parts, anim: "dragon" };
    }
  }
  return { parts, anim: "walk" };
}

// =====================================================================
//  场景装饰模型
// =====================================================================
function treeModel(seed, theme) {
  const S = new VoxBuilder(), G = new VoxBuilder();
  const h = hash2(seed, 3, 9), big = h > 0.5, trunkH = big ? 22 : 14;
  const leaf = theme.leaf || "#2e7d32", leafL = lighten(leaf, 0.2), leafD = darken(leaf, 0.3);
  S.box(0, trunkH / 2, 0, 6, trunkH, 6, "#4e342e", { j: 0.1 });
  const top = trunkH;
  if (big) {
    S.box(0, top + 6, 0, 26, 12, 26, leaf, { j: 0.12, top: leafL });
    S.box(0, top + 15, 0, 18, 8, 18, leafD, { j: 0.12, top: leaf });
    S.box(0, top + 21, 0, 10, 6, 10, leaf, { j: 0.12, top: leafL });
    S.box(9, top + 3, -9, 8, 6, 8, leafD, { j: 0.1 }); S.box(-9, top + 4, 8, 8, 6, 8, leafD, { j: 0.1 });
  } else {
    S.box(0, top + 5, 0, 18, 10, 18, leaf, { j: 0.12, top: leafL });
    S.box(0, top + 12, 0, 10, 6, 10, leafD, { j: 0.12, top: leaf });
  }
  if (theme.glowLeaf && h > 0.7) { G.box(7, top + 8, 7, 2, 2, 2, theme.glowLeaf); G.box(-6, top + 12, -4, 2, 2, 2, theme.glowLeaf); }
  return { S, G };
}
function rockModel(seed) {
  const S = new VoxBuilder();
  const h = hash2(seed, 5, 2);
  S.box(0, 5, 0, 24 + h * 8, 10, 20 + h * 6, "#6b6b74", { j: 0.15, top: "#8a8a96" });
  S.box(4 - h * 8, 12, 2, 12, 8, 10, "#7b7b86", { j: 0.15, top: "#9a9aa6" });
  S.box(-6, 10, -6 + h * 10, 8, 6, 8, "#5a5a64", { j: 0.15, top: "#7a7a86" });
  if (h > 0.6) S.box(2, 15, -3, 5, 4, 5, "#8a8a96", { j: 0.1 });
  return { S, G: new VoxBuilder() };
}
function torchModel() {
  const S = new VoxBuilder(), G = new VoxBuilder();
  S.box(0, 9, 0, 2.5, 18, 2.5, WOOD);
  S.box(0, 18.5, 0, 4, 2, 4, "#3e2723");
  G.box(0, 21, 0, 3, 3.5, 3, "#ffb300");
  G.box(0, 24, 0, 1.6, 2.5, 1.6, "#fff176");
  return { S, G };
}
function bushModel(seed, theme) {
  const S = new VoxBuilder(), G = new VoxBuilder();
  const leaf = theme.leaf || "#2e7d32", h = hash2(seed, 7, 1);
  S.box(0, 4, 0, 14, 8, 12, leaf, { j: 0.12, top: lighten(leaf, 0.15) });
  S.box(5, 7, -3, 7, 6, 7, darken(leaf, 0.2), { j: 0.12 });
  if (h > 0.5) { G.box(-4, 9, 3, 2, 2, 2, theme.flower || "#ff8a80"); G.box(3, 11, -2, 2, 2, 2, theme.flower2 || "#ffd54f"); }
  return { S, G };
}
function mushroomModel(seed, theme) {
  const S = new VoxBuilder(), G = new VoxBuilder();
  const col = theme.shroom || "#7e57c2";
  S.box(0, 4, 0, 3, 8, 3, "#e0d6c8");
  G.box(0, 9, 0, 9, 3, 9, col); G.box(0, 11.5, 0, 5, 2, 5, lighten(col, 0.3));
  if (hash2(seed, 2, 4) > 0.5) { S.box(6, 2, 4, 2, 4, 2, "#e0d6c8"); G.box(6, 5, 4, 5, 2, 5, col); }
  return { S, G };
}
/** 出生传送门：黑曜石门框 + 发光内芯 */
function portalModel() {
  const S = new VoxBuilder(), G = new VoxBuilder();
  const ob = "#1a0f2e", obL = "#2c1a4a";
  for (const z of [-14, 14]) S.box(0, 20, z, 8, 40, 8, ob, { j: 0.08, top: obL });
  S.box(0, 42, 0, 8, 8, 36, ob, { j: 0.08, top: obL });
  S.box(0, -2, 0, 10, 4, 40, ob, { j: 0.08, top: obL });
  G.box(0, 20, 0, 2, 36, 20, "#7c4dff");
  G.box(0, 20, 0, 3, 20, 12, "#b388ff");
  for (const [y, z] of [[8, -10], [34, 10], [16, 9], [28, -8]]) G.box(0, y, z, 4, 2, 2, "#e1bee7");
  return { S, G };
}
/** 终点要塞：石砌城堡 + 金色大门 + 旗帜 */
function keepModel() {
  const S = new VoxBuilder(), G = new VoxBuilder();
  S.box(0, 16, 0, 40, 32, 40, "#5a5f6b", { j: 0.1, top: "#7b818e" });
  S.box(0, 34, 0, 44, 4, 44, "#4a4f5a", { j: 0.1, top: "#6b7180" });
  for (const [x, z] of [[-18, -18], [18, -18], [-18, 18], [18, 18]]) { S.box(x, 42, z, 10, 20, 10, "#5a5f6b", { j: 0.1, top: "#7b818e" }); for (const [dx, dz] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) S.box(x + dx, 54, z + dz, 3, 4, 3, "#4a4f5a"); }
  for (let i = -1; i <= 1; i += 2) { S.box(i * 8, 38, 0, 4, 4, 4, "#4a4f5a"); S.box(0, 38, i * 8, 4, 4, 4, "#4a4f5a"); }
  // 大门（朝 -x，敌人来向由渲染层旋转）
  S.box(-20.5, 8, 0, 1.5, 16, 12, "#3e2723");
  G.box(-21.2, 8, 0, 0.6, 12, 8, "#ffd54f");
  for (const z of [-12, 12]) G.box(-20.6, 20, z, 0.6, 3, 3, "#ffb300");
  // 旗帜
  S.box(0, 62, 0, 2, 24, 2, "#3e2723");
  G.box(0, 68, 6, 1, 10, 12, "#ffd54f"); S.box(0, 68, 6, 0.6, 6, 8, "#3f51b5");
  // 窗
  for (const z of [-10, 10]) G.box(20.5, 20, z, 0.6, 5, 4, "#ffcc80");
  return { S, G };
}
/** 火箭 / 导弹弹体 */
function missileModel(col, big) {
  const S = new VoxBuilder(), G = new VoxBuilder();
  const L = big ? 16 : 9, r = big ? 4 : 2.5;
  S.box(0, 0, 0, L, r, r, "#e0e0e0"); S.box(L / 2 + 1, 0, 0, 3, r * 0.7, r * 0.7, "#e53935");
  for (const [y, z] of [[r * 0.8, 0], [-r * 0.8, 0], [0, r * 0.8], [0, -r * 0.8]]) S.box(-L / 2 + 1, y, z, 3, z ? 0.6 : r, z ? r : 0.6, col);
  G.box(-L / 2 - 1, 0, 0, 2, r * 0.6, r * 0.6, "#ffab40");
  return { S, G };
}
