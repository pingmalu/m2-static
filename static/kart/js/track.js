"use strict";
// =====================================================================
//  地下城狂飙 · 赛道系统（马力奥赛车8 风格升级版）
//  闭合 Catmull-Rom 中心线采样 / 3D 立交桥与高架桥墩 / 反重力霓虹弯道 / 滑翔大跳台 /
//  隧道拱门 / 观众看台 / 多条分叉捷径 / 旋转火焰棒 & 坠落石碑机关 / 5 条复杂主题赛道
//  逻辑坐标：(x, y) 地面平面，z 为高度；three 中为 (x, z↑, y)
// =====================================================================

const BLOCK = 10;          // 1 个方块 = 10 单位
const OFFROAD = 40;        // 路肩（草地 / 碎石）宽度
const WALL_PAD = 6;        // 路肩外墙体的内侧距离
const SAMPLE_STEP = 20;    // 中心线采样间距
const N_CHECKPOINTS = 16;  // 更复杂的长赛道使用 16 个检查点，防止立交桥/捷径误判

// ---------- 体素几何构建器（与恐龙地下城相同的顶点色方案）----------
const VOX_FACES = [
  { n: [0, 1, 0], u: [1, 0, 0], v: [0, 0, -1], s: 1.0 },
  { n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1], s: 0.58 },
  { n: [1, 0, 0], u: [0, 1, 0], v: [0, 0, 1], s: 0.9 },
  { n: [-1, 0, 0], u: [0, 1, 0], v: [0, 0, -1], s: 0.8 },
  { n: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0], s: 0.92 },
  { n: [0, 0, -1], u: [0, 1, 0], v: [1, 0, 0], s: 0.82 },
];
const _voxColCache = new Map();
/** 颜色 → 线性空间 RGB（three 顶点色按线性解释） */
function voxColor(c) {
  if (Array.isArray(c)) return c;
  let v = _voxColCache.get(c);
  if (v) return v;
  const r = hexToRgb(c), f = x => { x /= 255; return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); };
  v = [f(r[0]), f(r[1]), f(r[2])];
  _voxColCache.set(c, v);
  return v;
}
function rot3(x, y, z, ry, rz) {
  if (rz) { const c = Math.cos(rz), s = Math.sin(rz), x1 = x * c - y * s; y = x * s + y * c; x = x1; }
  if (ry) { const c = Math.cos(ry), s = Math.sin(ry), x1 = x * c + z * s; z = -x * s + z * c; x = x1; }
  return [x, y, z];
}
class VoxBuilder {
  constructor() { this.P = []; this.N = []; this.C = []; this.I = []; this.n = 0; this.ox = 0; this.oy = 0; this.oz = 0; }
  get empty() { return this.n === 0; }
  offset(x, y, z) { this.ox = x; this.oy = y; this.oz = z; return this; }
  quad(p0, p1, p2, p3, n, col, shade) {
    const c = voxColor(col), s = shade === undefined ? 1 : shade, b = this.n;
    for (const p of [p0, p1, p2, p3]) { this.P.push(p[0] + this.ox, p[1] + this.oy, p[2] + this.oz); this.N.push(n[0], n[1], n[2]); this.C.push(c[0] * s, c[1] * s, c[2] * s); }
    this.I.push(b, b + 1, b + 2, b, b + 2, b + 3); this.n += 4;
  }
  box(cx, cy, cz, w, h, d, col, o) {
    o = o || {};
    const c = voxColor(col), hw = w / 2, hh = h / 2, hd = d / 2, ry = o.ry || 0, rz = o.rz || 0;
    const j = o.j ? 1 + (hash2(this.n, 17, 5) - 0.5) * o.j : 1;
    cx += this.ox; cy += this.oy; cz += this.oz;
    for (const f of VOX_FACES) {
      if (o.noBottom && f.n[1] < 0) continue;
      const s = f.s * j, b = this.n;
      let n = f.n;
      if (ry || rz) n = rot3(n[0], n[1], n[2], ry, rz);
      for (let k = 0; k < 4; k++) {
        const su = k === 1 || k === 2 ? 1 : -1, sv = k >= 2 ? 1 : -1;
        let x = (f.n[0] + f.u[0] * su + f.v[0] * sv) * hw, y = (f.n[1] + f.u[1] * su + f.v[1] * sv) * hh, z = (f.n[2] + f.u[2] * su + f.v[2] * sv) * hd;
        if (ry || rz) { const r = rot3(x, y, z, ry, rz); x = r[0]; y = r[1]; z = r[2]; }
        this.P.push(cx + x, cy + y, cz + z); this.N.push(n[0], n[1], n[2]); this.C.push(c[0] * s, c[1] * s, c[2] * s);
      }
      this.I.push(b, b + 1, b + 2, b, b + 2, b + 3); this.n += 4;
    }
  }
  build() {
    return { position: new Float32Array(this.P), normal: new Float32Array(this.N), color: new Float32Array(this.C), index: this.n > 65535 ? new Uint32Array(this.I) : new Uint16Array(this.I) };
  }
}
class QuadBuilder {
  constructor() { this.P = []; this.U = []; this.I = []; this.n = 0; }
  get empty() { return this.n === 0; }
  quad(p0, p1, p2, p3) {
    const b = this.n;
    for (const p of [p0, p1, p2, p3]) this.P.push(p[0], p[1], p[2]);
    this.U.push(0, 0, 1, 0, 1, 1, 0, 1);
    this.I.push(b, b + 1, b + 2, b, b + 2, b + 3); this.n += 4;
  }
  build() { return { position: new Float32Array(this.P), uv: new Float32Array(this.U), index: this.n > 65535 ? new Uint32Array(this.I) : new Uint16Array(this.I) }; }
}

// =====================================================================
//  5 套主题配色（含新增：彩虹星道 & 冰川古堡）
// =====================================================================
const THEMES = {
  woods: {
    name: "苦力怕森林", en: "CREEPER WOODS",
    road: ["#8d8f90", "#7c7e80", "#9a9c9e", "#737a6c", "#6f8a5a"], curb: ["#e2c25a", "#2f2a22"],
    off: ["#5fa838", "#57a03a", "#69b03f", "#4f9430"], ground: ["#4e8a30", "#468228"],
    wall: ["#6e7072", "#5c5e60", "#656a60"], pillar: "#4e5052", shortcut: ["#9a7a4c", "#8a6b40", "#a5855a"],
    torch: "#ffb347", torchI: 1.3, env: { bg: "#7fb6e6", sun: "#fff1d6", sunI: 2.4, sky: "#bfe0ff", gnd: "#4f7a3a", hemiI: 0.95, rim: "#9ad0ff", rimI: 0.5, fog: 1.0 },
    minimap: "#5fa838",
  },
  mines: {
    name: "红石矿井", en: "REDSTONE MINES",
    road: ["#5a5660", "#4f4b56", "#625e6a", "#565262", "#4a4650"], curb: ["#d0a040", "#262230"],
    off: ["#4a4046", "#3e363c", "#514650", "#443a40"], ground: ["#2e282e", "#282228"],
    wall: ["#3a3540", "#332e38", "#423c48"], pillar: "#2a2630", shortcut: ["#6a5a40", "#5a4a34", "#75664c"],
    torch: "#ff8a3a", torchI: 1.6, env: { bg: "#1a1522", sun: "#c9b8ff", sunI: 1.15, sky: "#6a5a8a", gnd: "#2a2030", hemiI: 0.9, rim: "#ff6a3a", rimI: 0.6, fog: 0.8 },
    minimap: "#b06aff",
  },
  forge: {
    name: "烈焰熔炉", en: "FIERY FORGE",
    road: ["#5c3a34", "#6a443c", "#4e302c", "#64403a", "#553631"], curb: ["#ffb020", "#30160f"],
    off: ["#6e2c22", "#7a3426", "#652820", "#833a2a"], ground: ["#3a1a16", "#301410"],
    wall: ["#2e1c1a", "#261614", "#36211e"], pillar: "#1c100e", shortcut: ["#4a3a3a", "#403232", "#554444"],
    torch: "#ffcc44", torchI: 1.8, env: { bg: "#2a0e0c", sun: "#ff9c6a", sunI: 1.5, sky: "#7a3238", gnd: "#3a1016", hemiI: 0.8, rim: "#ff5a2a", rimI: 0.7, fog: 0.9 },
    minimap: "#ff7a3a",
  },
  rainbow: {
    name: "彩虹星道", en: "RAINBOW CITADEL",
    road: ["#ff5a7a", "#ffa63a", "#ffe64a", "#58e868", "#42d8ff", "#6e7aff", "#d262ff"],
    curb: ["#ffffff", "#42e8ff"], rainbowRoad: true,
    off: ["#232248", "#2d2a5c", "#1d1c3c", "#322a66"], ground: ["#09081a", "#060512"],
    wall: ["#34366a", "#483882", "#264078"], pillar: "#ffe066", shortcut: ["#42e8ff", "#d262ff", "#ffe64a"],
    torch: "#66f2ff", torchI: 1.7, env: { bg: "#0a0822", sun: "#e6e0ff", sunI: 1.45, sky: "#423a8a", gnd: "#120c2c", hemiI: 1.0, rim: "#ff66e8", rimI: 0.85, fog: 1.3 },
    minimap: "#ff66e8",
  },
  glacier: {
    name: "冰川古堡", en: "FROSTBEARD GLACIER",
    road: ["#9ad4f2", "#88c6ea", "#b2e2fa", "#7ebce2", "#a5daf6"], curb: ["#3fa9f5", "#e8f6ff"],
    off: ["#dcecf8", "#cfe4f4", "#eaf4fc", "#c4dcee"], ground: ["#7aa2c2", "#6a92b2"],
    wall: ["#5e7e9c", "#4e6e8c", "#7496b4"], pillar: "#3a5672", shortcut: ["#6ad6f2", "#54c2e6", "#88e6ff"],
    torch: "#66f0ff", torchI: 1.4, env: { bg: "#9ed0f0", sun: "#f4fbff", sunI: 2.2, sky: "#d8f0ff", gnd: "#6b8eaa", hemiI: 1.0, rim: "#66e8ff", rimI: 0.65, fog: 1.0 },
    minimap: "#52d4ff",
  },
};

// =====================================================================
//  5 条马力奥赛车8 风格复杂赛道
//  pts: [x, y, 高度, 路宽]；antiGrav: 反重力霓虹段；tunnels: 隧道拱门段；
//  ramps: 跳台（glider:true 为滑翔大跳台）；shortcuts: 多条分叉捷径
// =====================================================================
const TRACKS = [
  // 1. 苦力怕森林 —— 连续 S 弯 + 高架木桥 + 滑翔飞跃湖面 + 双分叉林间捷径 + 石窟隧道
  {
    id: "woods", theme: "woods", laps: 3,
    camHeading: -Math.PI / 2 - 0.35,
    pts: [
      [-920, -480, 0, 165], [-520, -520, 0, 160], [-80, -540, 0, 160], [320, -500, 12, 150],
      [680, -420, 34, 145], [960, -200, 56, 140], [920, 140, 62, 140], [640, 320, 44, 140],
      [380, 120, 26, 145], [140, 260, 10, 145], [220, 560, 0, 150], [-80, 680, 0, 150],
      [-420, 580, 16, 145], [-660, 380, 32, 145], [-460, 140, 24, 140], [-740, -20, 10, 145],
      [-980, 160, 0, 150], [-1060, -180, 0, 155],
    ],
    antiGrav: [[0.24, 0.36]],
    tunnels: [[0.72, 0.80]],
    items: [0.07, 0.22, 0.42, 0.58, 0.76, 0.91],
    pads: [
      { u: 0.14, lat: 0 }, { u: 0.29, lat: -32 }, { u: 0.31, lat: 32 },
      { u: 0.50, lat: 0 }, { u: 0.66, lat: -30 }, { u: 0.66, lat: 30 }, { u: 0.86, lat: 0 },
    ],
    ramps: [
      { u: 0.37, len: 130, h: 48, glider: true },
      { u: 0.62, len: 110, h: 36 },
    ],
    pools: [{ u: 0.415, lat: 0, r: 68, kind: "water" }, { u: 0.65, lat: 0, r: 46, kind: "water" }],
    shortcuts: [
      { from: 4, to: 7, mids: [[760, -80, 46]], w: 72, pad: 0.45 },
      { from: 11, to: 14, mids: [[-280, 400, 16], [-360, 240, 22]], w: 68, pad: 0.55 },
    ],
    hazards: [
      { type: "creeper", u: 0.19 }, { type: "creeper", u: 0.54 }, { type: "creeper", u: 0.84 },
      { type: "mud", u: 0.11, lat: 32, r: 34 }, { type: "mud", u: 0.48, lat: -30, r: 34 }, { type: "mud", u: 0.93, lat: 28, r: 32 },
    ],
    decor: ["tree", "tree", "tree", "mushroom", "bush", "bush", "lantern", "creeperStatue", "flowers"],
  },

  // 2. 红石矿井 —— 真正 8 字立交桥 + 螺旋爬升反重力弯道 + 深矿隧道 + 矿车/活塞/坠落石碑
  {
    id: "mines", theme: "mines", laps: 3,
    camHeading: -Math.PI / 2 + 0.3,
    pts: [
      [-860, -560, 0, 150], [-420, -600, 0, 145], [40, -560, 0, 140], [420, -440, 18, 135],
      [760, -220, 44, 130], [920, 120, 74, 130], [720, 440, 96, 130], [340, 480, 102, 135],
      [20, 260, 96, 135], [-180, -40, 88, 135], [-380, -340, 72, 135], [-660, -220, 42, 135],
      [-760, 120, 16, 140], [-520, 440, 0, 140], [-140, 560, 0, 140], [180, 340, 0, 140],
      [-40, 60, 0, 140], [-360, 140, 0, 140], [-780, 360, 0, 145], [-980, -140, 0, 150],
    ],
    antiGrav: [[0.24, 0.44], [0.76, 0.86]],
    tunnels: [[0.14, 0.22], [0.64, 0.72]],
    items: [0.06, 0.20, 0.38, 0.54, 0.70, 0.88],
    pads: [
      { u: 0.12, lat: 0 }, { u: 0.30, lat: -28 }, { u: 0.33, lat: 28 },
      { u: 0.48, lat: 0 }, { u: 0.62, lat: 0 }, { u: 0.81, lat: -28 }, { u: 0.81, lat: 28 },
    ],
    ramps: [
      { u: 0.52, len: 120, h: 44, glider: true },
      { u: 0.89, len: 105, h: 36 },
    ],
    pools: [
      { u: 0.56, lat: 0, r: 58, kind: "lava" },
      { u: 0.26, lat: 112, r: 44, kind: "lava" },
      { u: 0.74, lat: -112, r: 42, kind: "lava" },
    ],
    shortcuts: [
      { from: 3, to: 6, mids: [[620, -100, 56], [660, 180, 80]], w: 64, pad: 0.5, piston: 0.32 },
      { from: 13, to: 16, mids: [[-260, 360, 0]], w: 66, pad: 0.5 },
    ],
    hazards: [
      { type: "cart", u: 0.17, period: 4.4 }, { type: "cart", u: 0.68, period: 5.0 },
      { type: "piston", u: 0.36, side: 1, period: 3.4 }, { type: "piston", u: 0.84, side: -1, period: 3.8 },
      { type: "thwomp", u: 0.46, lat: 0, period: 3.8 },
    ],
    decor: ["beam", "beam", "redstone", "redstone", "crystal", "lantern", "rails", "ore", "stalag"],
  },

  // 3. 烈焰熔炉（库巴城堡风）—— 熔岩立交桥 + 3 组旋转火焰棒 + 2 尊坠落石碑 + 滑翔飞跃岩浆海
  {
    id: "forge", theme: "forge", laps: 3,
    camHeading: -Math.PI / 2 - 0.2,
    pts: [
      [-880, -420, 0, 155], [-440, -480, 0, 150], [40, -520, 0, 150], [460, -440, 12, 125],
      [780, -240, 26, 125], [960, 80, 44, 140], [780, 420, 68, 140], [420, 540, 82, 140],
      [60, 360, 88, 135], [-160, 80, 84, 135], [-400, -140, 64, 135], [-680, 40, 36, 140],
      [-520, 380, 14, 145], [-160, 560, 0, 145], [220, 240, 0, 140], [-40, -60, 0, 135],
      [-420, 220, 0, 145], [-860, 420, 0, 150], [-1020, 40, 0, 150], [-980, -260, 0, 155],
    ],
    antiGrav: [[0.32, 0.48], [0.78, 0.88]],
    tunnels: [[0.56, 0.64]],
    items: [0.06, 0.21, 0.37, 0.53, 0.71, 0.87],
    pads: [
      { u: 0.11, lat: 0 }, { u: 0.27, lat: 0 }, { u: 0.42, lat: -30 }, { u: 0.42, lat: 30 },
      { u: 0.62, lat: 0 }, { u: 0.82, lat: 0 }, { u: 0.93, lat: 0 },
    ],
    ramps: [
      { u: 0.67, len: 130, h: 52, glider: true },
      { u: 0.22, len: 100, h: 34 },
    ],
    pools: [{ u: 0.715, lat: 0, r: 68, kind: "lava" }],
    lavaEdges: [[0.14, 0.25], [0.46, 0.55]],
    shortcuts: [
      { from: 5, to: 8, mids: [[600, 280, 66], [340, 320, 78]], w: 66, pad: 0.5 },
      { from: 12, to: 16, mids: [[-480, 300, 6]], w: 66, pad: 0.45 },
    ],
    hazards: [
      { type: "firebar", u: 0.18, lat: 0, len: 56, speed: 1.9 },
      { type: "firebar", u: 0.50, lat: 0, len: 54, speed: -2.2 },
      { type: "firebar", u: 0.84, lat: 0, len: 58, speed: 2.1 },
      { type: "thwomp", u: 0.34, lat: -26, period: 3.4 },
      { type: "thwomp", u: 0.36, lat: 26, period: 3.4, phase: 1.7 },
      { type: "dispenser", u: 0.59, side: 1, period: 2.5 },
      { type: "dispenser", u: 0.615, side: -1, period: 2.5 },
      { type: "drip", u: 0.91, lat: -24, period: 3.0 },
      { type: "drip", u: 0.935, lat: 24, period: 3.0, phase: 1.5 },
    ],
    decor: ["lavaLantern", "obsidian", "anvil", "chain", "magma", "glowstone", "basalt", "basalt"],
  },

  // 4. 彩虹星道（MK8 彩虹之路！）—— 霓虹七彩高空立交 + 双反重力螺旋 + 双滑翔星际跃迁 + 旋转星火棒
  {
    id: "rainbow", theme: "rainbow", laps: 3,
    camHeading: -Math.PI / 2 - 0.15,
    pts: [
      [-900, -460, 40, 160], [-420, -520, 40, 155], [100, -520, 52, 150], [540, -400, 78, 145],
      [900, -160, 110, 140], [980, 220, 134, 140], [700, 520, 146, 140], [260, 480, 136, 140],
      [-60, 180, 120, 140], [-360, -140, 102, 140], [-720, -80, 74, 145], [-880, 260, 46, 145],
      [-560, 560, 34, 150], [-120, 620, 34, 150], [220, 360, 40, 145], [100, 20, 40, 140],
      [-280, 140, 40, 145], [-640, 340, 40, 145], [-1040, 120, 40, 150], [-1060, -220, 40, 155],
    ],
    antiGrav: [[0.18, 0.42], [0.68, 0.86]],
    tunnels: [[0.46, 0.53]],
    items: [0.06, 0.19, 0.34, 0.50, 0.66, 0.82, 0.93],
    pads: [
      { u: 0.10, lat: -28 }, { u: 0.12, lat: 28 }, { u: 0.26, lat: 0 },
      { u: 0.39, lat: -30 }, { u: 0.39, lat: 30 }, { u: 0.58, lat: 0 },
      { u: 0.74, lat: -26 }, { u: 0.76, lat: 26 }, { u: 0.90, lat: 0 },
    ],
    ramps: [
      { u: 0.31, len: 135, h: 56, glider: true },
      { u: 0.78, len: 135, h: 52, glider: true },
    ],
    pools: [],
    shortcuts: [
      { from: 4, to: 7, mids: [[760, 160, 128], [520, 340, 138]], w: 70, pad: 0.5 },
      { from: 12, to: 15, mids: [[-180, 340, 38]], w: 70, pad: 0.5 },
    ],
    hazards: [
      { type: "firebar", u: 0.22, lat: 0, len: 56, speed: 2.1 },
      { type: "firebar", u: 0.61, lat: 0, len: 56, speed: -2.0 },
      { type: "thwomp", u: 0.44, lat: 0, period: 3.2 },
      { type: "thwomp", u: 0.87, lat: 0, period: 3.5 },
    ],
    decor: ["starPillar", "starPillar", "neonArch", "crystal", "planet", "glowstone"],
  },

  // 5. 冰川古堡（MK8 瓦里奥雪山 + 冰原风）—— 冰洞隧道 + 悬崖滑翔飞跃冰湖 + 反重力冰桥 + 冰柱石碑
  {
    id: "glacier", theme: "glacier", laps: 3,
    camHeading: -Math.PI / 2 + 0.25,
    pts: [
      [-860, -480, 0, 160], [-400, -520, 0, 155], [100, -500, 14, 150], [520, -420, 38, 145],
      [880, -200, 68, 140], [960, 160, 86, 140], [660, 440, 82, 140], [320, 260, 64, 140],
      [80, 480, 44, 145], [-260, 620, 24, 145], [-640, 520, 8, 145], [-860, 260, 0, 150],
      [-580, 40, 0, 145], [-340, -140, 0, 145], [-680, -240, 0, 150], [-980, -160, 0, 155],
    ],
    antiGrav: [[0.28, 0.44]],
    tunnels: [[0.14, 0.23], [0.76, 0.84]],
    items: [0.07, 0.24, 0.41, 0.58, 0.74, 0.90],
    pads: [
      { u: 0.11, lat: 0 }, { u: 0.34, lat: -30 }, { u: 0.34, lat: 30 },
      { u: 0.50, lat: 0 }, { u: 0.68, lat: 0 }, { u: 0.87, lat: 0 },
    ],
    ramps: [
      { u: 0.52, len: 135, h: 52, glider: true },
      { u: 0.81, len: 105, h: 36 },
    ],
    pools: [{ u: 0.57, lat: 0, r: 70, kind: "water" }],
    shortcuts: [
      { from: 3, to: 6, mids: [[640, -40, 62], [680, 220, 78]], w: 68, pad: 0.5 },
      { from: 9, to: 12, mids: [[-480, 320, 12]], w: 68, pad: 0.5 },
    ],
    hazards: [
      { type: "thwomp", u: 0.29, lat: -24, period: 3.4 },
      { type: "thwomp", u: 0.31, lat: 24, period: 3.4, phase: 1.7 },
      { type: "thwomp", u: 0.70, lat: 0, period: 3.2 },
      { type: "piston", u: 0.64, side: 1, period: 3.6 },
      { type: "piston", u: 0.92, side: -1, period: 3.8 },
    ],
    decor: ["snowTree", "snowTree", "iceSpike", "iceSpike", "crystal", "lantern", "snowTower"],
  },
];

// =====================================================================
//  采样
// =====================================================================
function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}
function samplePolyline(pts, closed, step) {
  const n = pts.length, X = [], Y = [], Z = [], W = [], ctrlIdx = [];
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const g = k => pts[closed ? (k + n) % n : clamp(k, 0, n - 1)];
    const p0 = g(i - 1), p1 = g(i), p2 = g(i + 1), p3 = g(i + 2);
    let len = 0, px = p1[0], py = p1[1];
    for (let k = 1; k <= 8; k++) { const t = k / 8, x = catmull(p0[0], p1[0], p2[0], p3[0], t), y = catmull(p0[1], p1[1], p2[1], p3[1], t); len += Math.hypot(x - px, y - py); px = x; py = y; }
    const m = Math.max(2, Math.round(len / step));
    ctrlIdx.push(X.length);
    for (let k = 0; k < m; k++) {
      const t = k / m;
      X.push(catmull(p0[0], p1[0], p2[0], p3[0], t)); Y.push(catmull(p0[1], p1[1], p2[1], p3[1], t));
      Z.push(catmull(p0[2], p1[2], p2[2], p3[2], t)); W.push(catmull(p0[3], p1[3], p2[3], p3[3], t));
    }
  }
  if (!closed) { const l = pts[n - 1]; X.push(l[0]); Y.push(l[1]); Z.push(l[2]); W.push(l[3]); }
  return { X, Y, Z, W, ctrlIdx };
}
function finishSamples(T, closed) {
  const n = T.X.length, TX = new Float32Array(n), TY = new Float32Array(n), S = new Float32Array(n), K = new Float32Array(n);
  let s = 0;
  for (let i = 0; i < n; i++) {
    const j = closed ? (i + 1) % n : Math.min(n - 1, i + 1), h = closed ? (i - 1 + n) % n : Math.max(0, i - 1);
    let dx = T.X[j] - T.X[h], dy = T.Y[j] - T.Y[h];
    const l = Math.hypot(dx, dy) || 1; TX[i] = dx / l; TY[i] = dy / l;
    S[i] = s;
    if (closed || i < n - 1) s += Math.hypot(T.X[j] - T.X[i], T.Y[j] - T.Y[i]);
  }
  for (let i = 0; i < n; i++) {
    const j = closed ? (i + 1) % n : Math.min(n - 1, i + 1), h = closed ? (i - 1 + n) % n : Math.max(0, i - 1);
    const a0 = Math.atan2(TY[h], TX[h]), a1 = Math.atan2(TY[j], TX[j]);
    const ds = Math.max(1, (closed ? S[j] - S[h] + (j < h ? s : 0) : S[j] - S[h]));
    K[i] = angDiff(a1, a0) / ds;
  }
  T.TX = TX; T.TY = TY; T.S = S; T.K = K; T.L = s; T.n = n;
}
function smoothArr(arr, r, closed) {
  const n = arr.length, out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let sum = 0, c = 0;
    for (let k = -r; k <= r; k++) { const j = closed ? (i + k + n) % n : clamp(i + k, 0, n - 1); sum += arr[j]; c++; }
    out[i] = sum / c;
  }
  return out;
}

// =====================================================================
//  赛道对象
// =====================================================================
const GRID_CELL = 120;
const TRACK_SCALE = 1.65;
function buildTrack(def) {
  const pts = def.pts.map(p => [p[0] * TRACK_SCALE, p[1] * TRACK_SCALE, p[2], p[3]]);
  const T = samplePolyline(pts, true, SAMPLE_STEP);
  finishSamples(T, true);
  T.KS = smoothArr(T.K, 6, true);
  T.def = def; T.theme = THEMES[def.theme];
  T.grid = new Map();
  const key = (cx, cy) => cx + "," + cy;
  for (let i = 0; i < T.n; i++) {
    const cx = Math.floor(T.X[i] / GRID_CELL), cy = Math.floor(T.Y[i] / GRID_CELL);
    const k = key(cx, cy); let a = T.grid.get(k); if (!a) { a = []; T.grid.set(k, a); } a.push(i);
  }
  T.gridKey = key;
  const uS = u => ((u % 1) + 1) % 1 * T.L;
  // 道具箱组
  T.items = [];
  for (const u of def.items) {
    const s = uS(u), w = trackWidthAt(T, s);
    for (let k = 0; k < 4; k++) { const lat = (k - 1.5) * (w * 0.55 / 1.5); const p = trackPoint(T, s, lat); T.items.push({ x: p.x, y: p.y, z: p.z, s, lat, t: 0, alive: true, seed: k * 7 + Math.floor(u * 100) }); }
  }
  T.pads = def.pads.map(p => { const s = uS(p.u); return { s, lat: p.lat, len: 74, w: 46, p: trackPoint(T, s, p.lat) }; });
  // 跳台（含滑翔大跳台 glider: true）
  T.ramps = def.ramps.map(r => {
    const g0 = segAt(T, uS(r.u)), s0 = T.S[g0.i];
    const g1 = segAt(T, s0 + r.len), s1 = T.S[g1.j] || T.L;
    return { s: s0, len: Math.max(40, s1 - s0), h: r.h, w: trackWidthAt(T, s0), glider: !!r.glider };
  });
  T.pools = (def.pools || []).map(p => { const s = uS(p.u); const pt = trackPoint(T, s, p.lat); return { x: pt.x, y: pt.y, z: pt.z, r: p.r, kind: p.kind, s, lat: p.lat }; });
  T.lavaEdges = (def.lavaEdges || []).map(([a, b]) => [uS(a), uS(b)]);
  T.antiGrav = (def.antiGrav || []).map(([a, b]) => [uS(a), uS(b)]);
  T.tunnels = (def.tunnels || []).map(([a, b]) => [uS(a), uS(b)]);
  T.hazards = def.hazards.map(h => { const s = uS(h.u); return Object.assign({}, h, { s, p: trackPoint(T, s, h.lat || 0), t: 0 }); });
  // 多条分叉捷径（同时保留 T.shortcut 兼容旧调用）
  T.shortcuts = [];
  const scDefs = def.shortcuts || (def.shortcut ? [def.shortcut] : []);
  for (const sc of scDefs) {
    const i0 = T.ctrlIdx[sc.from], i1 = T.ctrlIdx[sc.to];
    if (i0 === undefined || i1 === undefined) continue;
    const spts = [[T.X[i0], T.Y[i0], T.Z[i0], sc.w], ...sc.mids.map(m => [m[0] * TRACK_SCALE, m[1] * TRACK_SCALE, m[2], sc.w]), [T.X[i1], T.Y[i1], T.Z[i1], sc.w]];
    const S2 = samplePolyline(spts, false, SAMPLE_STEP); finishSamples(S2, false);
    S2.s1 = T.S[i0]; S2.s2 = T.S[i1]; if (S2.s2 < S2.s1) S2.s2 += T.L;
    S2.w = sc.w; S2.theme = T.theme;
    S2.pad = sc.pad !== undefined ? { s: sc.pad * S2.L, lat: 0, len: 70, w: 40 } : null;
    if (S2.pad) S2.pad.p = shortcutPoint(S2, S2.pad.s, 0);
    S2.piston = sc.piston !== undefined ? { s: sc.piston * S2.L } : null;
    T.shortcuts.push(S2);
  }
  T.shortcut = T.shortcuts[0] || null;

  // 起跑格
  T.grid8 = [];
  for (let k = 0; k < 8; k++) {
    const s = T.L - 60 - Math.floor(k / 2) * 52, lat = (k % 2 ? 1 : -1) * 32;
    const p = trackPoint(T, s, lat); T.grid8.push({ x: p.x, y: p.y, z: p.z, heading: Math.atan2(p.ty, p.tx), s, lat });
  }
  T.cpLen = T.L / N_CHECKPOINTS;
  T.bounds = boundsOf(T);
  return T;
}
function boundsOf(T) {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (let i = 0; i < T.n; i++) { x0 = Math.min(x0, T.X[i]); y0 = Math.min(y0, T.Y[i]); x1 = Math.max(x1, T.X[i]); y1 = Math.max(y1, T.Y[i]); }
  for (const sc of (T.shortcuts || [])) {
    for (let i = 0; i < sc.n; i++) { x0 = Math.min(x0, sc.X[i]); y0 = Math.min(y0, sc.Y[i]); x1 = Math.max(x1, sc.X[i]); y1 = Math.max(y1, sc.Y[i]); }
  }
  return { x0, y0, x1, y1 };
}
const wrapS = (T, s) => ((s % T.L) + T.L) % T.L;
function segAt(T, s) {
  s = wrapS(T, s);
  let lo = 0, hi = T.n - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (T.S[mid] <= s) lo = mid; else hi = mid - 1; }
  const j = (lo + 1) % T.n, len = (j === 0 ? T.L : T.S[j]) - T.S[lo];
  return { i: lo, j, t: len > 0 ? clamp((s - T.S[lo]) / len, 0, 1) : 0 };
}
function trackWidthAt(T, s) { const g = segAt(T, s); return lerp(T.W[g.i], T.W[g.j], g.t); }
function trackPoint(T, s, lat) {
  const g = segAt(T, s), i = g.i, j = g.j, t = g.t;
  const tx = lerp(T.TX[i], T.TX[j], t), ty = lerp(T.TY[i], T.TY[j], t), l = Math.hypot(tx, ty) || 1;
  const nx = -ty / l, ny = tx / l;
  return { x: lerp(T.X[i], T.X[j], t) + nx * lat, y: lerp(T.Y[i], T.Y[j], t) + ny * lat, z: lerp(T.Z[i], T.Z[j], t), tx: tx / l, ty: ty / l, w: lerp(T.W[i], T.W[j], t), k: lerp(T.KS[i], T.KS[j], t) };
}
function shortcutPoint(S2, s, lat) {
  s = clamp(s, 0, S2.L - 0.01);
  let lo = 0, hi = S2.n - 2;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (S2.S[mid] <= s) lo = mid; else hi = mid - 1; }
  const j = lo + 1, len = S2.S[j] - S2.S[lo], t = len > 0 ? clamp((s - S2.S[lo]) / len, 0, 1) : 0;
  const tx = lerp(S2.TX[lo], S2.TX[j], t), ty = lerp(S2.TY[lo], S2.TY[j], t), l = Math.hypot(tx, ty) || 1;
  return { x: lerp(S2.X[lo], S2.X[j], t) + (-ty / l) * lat, y: lerp(S2.Y[lo], S2.Y[j], t) + (tx / l) * lat, z: lerp(S2.Z[lo], S2.Z[j], t), tx: tx / l, ty: ty / l, w: S2.w };
}

function projSeg(T, i, j, x, y) {
  const ax = T.X[i], ay = T.Y[i], bx = T.X[j], by = T.Y[j];
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1;
  const t = clamp(((x - ax) * dx + (y - ay) * dy) / l2, 0, 1);
  const px = ax + dx * t, py = ay + dy * t;
  return { t, px, py, d2: (x - px) * (x - px) + (y - py) * (y - py) };
}
/**
 * 把世界点投影到主赛道（支持 8 字立交桥上下层区分：优先局部 hint，其次按 curZ 高度加权）
 */
function trackProject(T, x, y, hint, curZ) {
  let best = null, bi = -1, bestScore = Infinity;
  const consider = i => {
    const j = (i + 1) % T.n, r = projSeg(T, i, j, x, y);
    let sc = r.d2;
    if (curZ !== undefined) {
      const z = lerp(T.Z[i], T.Z[j], r.t);
      const dz = z - curZ;
      sc += dz * dz * 16;
    }
    if (!best || sc < bestScore) { best = r; bi = i; bestScore = sc; }
  };
  if (hint !== undefined && hint >= 0) { for (let k = -24; k <= 24; k++) consider((hint + k + T.n) % T.n); }
  if (!best || best.d2 > 320 * 320) {
    const cx = Math.floor(x / GRID_CELL), cy = Math.floor(y / GRID_CELL);
    let any = false;
    for (let gx = -2; gx <= 2; gx++) for (let gy = -2; gy <= 2; gy++) { const a = T.grid.get(T.gridKey(cx + gx, cy + gy)); if (a) { any = true; for (const i of a) consider(i); } }
    if (!any && hint === undefined) { for (let i = 0; i < T.n; i += 3) consider(i); }
  }
  const i = bi, j = (i + 1) % T.n, t = best.t;
  const tx = lerp(T.TX[i], T.TX[j], t), ty = lerp(T.TY[i], T.TY[j], t), l = Math.hypot(tx, ty) || 1;
  const nx = -ty / l, ny = tx / l;
  const lat = (x - best.px) * nx + (y - best.py) * ny;
  const segLen = (j === 0 ? T.L : T.S[j]) - T.S[i];
  return { i, t, s: wrapS(T, T.S[i] + segLen * t), lat, z: lerp(T.Z[i], T.Z[j], t), w: lerp(T.W[i], T.W[j], t), tx: tx / l, ty: ty / l, d: Math.sqrt(best.d2) };
}
function shortcutProject(S2, x, y) {
  let best = null, bi = 0;
  for (let i = 0; i < S2.n - 1; i++) { const r = projSeg(S2, i, i + 1, x, y); if (!best || r.d2 < best.d2) { best = r; bi = i; } }
  const i = bi, j = i + 1, t = best.t;
  const tx = lerp(S2.TX[i], S2.TX[j], t), ty = lerp(S2.TY[i], S2.TY[j], t), l = Math.hypot(tx, ty) || 1;
  const lat = (x - best.px) * (-ty / l) + (y - best.py) * (tx / l);
  const s = S2.S[i] + (S2.S[j] - S2.S[i]) * t;
  return { i, t, s, lat, z: lerp(S2.Z[i], S2.Z[j], t), w: S2.w, tx: tx / l, ty: ty / l, d: Math.sqrt(best.d2), u: s / S2.L, endDist: Math.min(s, S2.L - s) };
}
function rampAt(T, s) {
  for (const r of T.ramps) {
    let d = s - r.s; if (d < -T.L / 2) d += T.L; if (d > T.L / 2) d -= T.L;
    if (d >= 0 && d <= r.len) return { r, h: r.h * (d / r.len), glider: !!r.glider };
  }
  return null;
}
function rampHeight(T, s) { const x = rampAt(T, s); return x ? x.h : 0; }
function inRangeList(list, s) {
  for (const [a, b] of list) { if (a <= b ? (s >= a && s <= b) : (s >= a || s <= b)) return true; }
  return false;
}
function inLavaEdge(T, s) { return inRangeList(T.lavaEdges, s); }
function inAntiGrav(T, s) { return inRangeList(T.antiGrav, s); }
function inTunnel(T, s) { return inRangeList(T.tunnels, s); }
const checkpointOf = (T, s) => Math.floor(wrapS(T, s) / T.cpLen) % N_CHECKPOINTS;

// =====================================================================
//  体素几何烘焙
// =====================================================================
const CHUNK_SAMPLES = 24;
function pal(arr, a, b, s) { return arr[Math.floor(hash2(a, b, s) * arr.length)]; }
function stripCells(B, ax, ay, az, anx, any, bx, by, bz, bnx, bny, l0, l1, cols, seedA, lift, shade) {
  const cells = Math.max(1, Math.round((l1 - l0) / BLOCK));
  for (let c = 0; c < cells; c++) {
    const la = l0 + (l1 - l0) * c / cells, lb = l0 + (l1 - l0) * (c + 1) / cells;
    const col = typeof cols === "string" ? cols : pal(cols, seedA, c + Math.round(l0), 3);
    B.quad(
      [ax + anx * la, az + lift, ay + any * la], [ax + anx * lb, az + lift, ay + any * lb],
      [bx + bnx * lb, bz + lift, by + bny * lb], [bx + bnx * la, bz + lift, by + bny * la],
      [0, 1, 0], col, shade === undefined ? 1 : shade);
  }
}
function sideFace(B, ax, ay, bx, by, z0, z1, col, outward, shade) {
  const n = [outward[0], 0, outward[1]];
  B.quad([ax, z0, ay], [bx, z0, by], [bx, z1, by], [ax, z1, ay], n, col, shade === undefined ? 0.85 : shade);
}

/** 烘焙主赛道区块（含高架桥墩 / 反重力发光边栏 / 滑翔蓝光跳台 / 隧道拱顶 / 观众看台） */
function bakeRoadChunk(T, i0, i1, out) {
  const th = T.theme, B = out.solid, G = out.glow, LAVA = out.lava;
  const left = (i, lat) => [T.X[i] + (-T.TY[i]) * lat, T.Y[i] + T.TX[i] * lat];
  for (let i = i0; i < i1; i++) {
    const j = (i + 1) % T.n;
    const anx = -T.TY[i], any = T.TX[i], bnx = -T.TY[j], bny = T.TX[j];
    const ax = T.X[i], ay = T.Y[i], bx = T.X[j], by = T.Y[j];
    const sMid = T.S[i];
    const lavaEdge = inLavaEdge(T, sMid);
    const antiG = inAntiGrav(T, sMid);
    const tunnel = inTunnel(T, sMid);
    const rInfo0 = rampAt(T, T.S[i]), rInfo1 = j === 0 ? null : rampAt(T, T.S[j]);
    let rz0 = rInfo0 ? rInfo0.h : 0;
    const rz1 = rInfo1 ? rInfo1.h : 0;
    const isGliderRamp = (rInfo0 && rInfo0.glider) || (rInfo1 && rInfo1.glider);
    const rampEnd = rz0 > 0 && rz1 === 0;
    if (rampEnd) {
      const hw = T.W[i] / 2, p0 = left(i, -hw), p1 = left(i, hw);
      const endCol = rInfo0 && rInfo0.glider ? "#1a5296" : "#4a3a24";
      B.quad([p0[0], T.Z[i] - 1, p0[1]], [p0[0], T.Z[i] + rz0 + 2.9, p0[1]], [p1[0], T.Z[i] + rz0 + 2.9, p1[1]], [p1[0], T.Z[i] - 1, p1[1]], [T.TX[i], 0, T.TY[i]], endCol, 0.75);
      // 滑翔跳台末端双侧发光起飞柱
      if (rInfo0 && rInfo0.glider) {
        for (const sd of [-1, 1]) {
          const px = ax + anx * sd * (hw + 6), py = ay + any * sd * (hw + 6);
          B.box(px, T.Z[i] + rz0 + 18, py, 8, 36, 8, "#223866");
          G.box(px, T.Z[i] + rz0 + 38, py, 10, 10, 10, "#38f0ff");
          out.lights.push({ x: px, y: T.Z[i] + rz0 + 44, z: py, col: "#38f0ff", i: 1.5, d: 340 });
        }
      }
      rz0 = 0;
    }
    const onRamp = rz0 > 0 || rz1 > 0;
    const az = T.Z[i] + rz0, bz = T.Z[j] + rz1;
    const hw0 = T.W[i] / 2, hw1 = T.W[j] / 2, hw = (hw0 + hw1) / 2;
    const isStart = i < 3;
    const isBridge = (T.Z[i] + T.Z[j]) * 0.5 > 24;

    // ---- 路面 ----
    if (isStart) {
      const cells = Math.max(1, Math.round((hw * 2 - 2 * BLOCK) / BLOCK));
      for (let c = 0; c < cells; c++) {
        const la = -hw + BLOCK + (hw * 2 - 2 * BLOCK) * c / cells, lb = -hw + BLOCK + (hw * 2 - 2 * BLOCK) * (c + 1) / cells;
        const col = (c + i) % 2 ? "#f4f4f4" : "#1a1a1a";
        B.quad([ax + anx * la, az + 0.4, ay + any * la], [ax + anx * lb, az + 0.4, ay + any * lb], [bx + bnx * lb, bz + 0.4, by + bny * lb], [bx + bnx * la, bz + 0.4, by + bny * la], [0, 1, 0], col, 1);
      }
    } else if (onRamp && isGliderRamp) {
      // MK8 经典电光蓝滑翔跳台纹理
      const cells = Math.max(1, Math.round((hw * 2 - 2 * BLOCK) / BLOCK));
      for (let c = 0; c < cells; c++) {
        const la = -hw + BLOCK + (hw * 2 - 2 * BLOCK) * c / cells, lb = -hw + BLOCK + (hw * 2 - 2 * BLOCK) * (c + 1) / cells;
        const mid = Math.abs(c - (cells - 1) / 2);
        const chevron = Math.abs(mid - ((i % 3) * 1.3)) < 1.0;
        const bb = chevron ? G : B;
        const col = chevron ? "#38f0ff" : "#1c4a8c";
        bb.quad([ax + anx * la, az + 0.6, ay + any * la], [ax + anx * lb, az + 0.6, ay + any * lb], [bx + bnx * lb, bz + 0.6, by + bny * lb], [bx + bnx * la, bz + 0.6, by + bny * la], [0, 1, 0], col, 1);
      }
    } else if (th.rainbowRoad) {
      // 彩虹星道：沿赛道斜向流动的七彩发光方块！
      const cells = Math.max(1, Math.round((hw * 2 - 2 * BLOCK) / BLOCK));
      for (let c = 0; c < cells; c++) {
        const la = -hw + BLOCK + (hw * 2 - 2 * BLOCK) * c / cells, lb = -hw + BLOCK + (hw * 2 - 2 * BLOCK) * (c + 1) / cells;
        const col = th.road[(c + i) % th.road.length];
        const bb = (c + i) % 3 === 0 ? G : B;
        bb.quad([ax + anx * la, az + 0.4, ay + any * la], [ax + anx * lb, az + 0.4, ay + any * lb], [bx + bnx * lb, bz + 0.4, by + bny * lb], [bx + bnx * la, bz + 0.4, by + bny * la], [0, 1, 0], col, 0.95);
      }
    } else {
      const roadCols = onRamp ? ["#9a7a4c", "#8a6b40", "#a5855a"] : th.road;
      stripCells(B, ax, ay, az, anx, any, bx, by, bz, bnx, bny, -hw + BLOCK, hw - BLOCK, roadCols, i, 0.4);
    }

    // ---- 路沿（反重力区为霓虹发光边条！）----
    for (const sd of [-1, 1]) {
      const la = sd < 0 ? -hw : hw - BLOCK, lb = la + BLOCK;
      const col = antiG ? (Math.floor(i / 2) % 2 ? "#38f0ff" : "#ff4de8") : th.curb[Math.floor(i / 2) % 2];
      const bb = antiG ? G : B;
      stripCells(bb, ax, ay, az + 2.5, anx, any, bx, by, bz + 2.5, bnx, bny, la, lb, col, i, 0.4);
      const li = sd < 0 ? lb : la;
      const p0 = [ax + anx * li, ay + any * li], p1 = [bx + bnx * li, by + bny * li];
      if (sd < 0) sideFace(B, p1[0], p1[1], p0[0], p0[1], az + 0.4, az + 2.9, darken(col, 0.3), [anx, any]);
      else sideFace(B, p0[0], p0[1], p1[0], p1[1], az + 0.4, az + 2.9, darken(col, 0.3), [-anx, -any]);
    }

    // ---- 路肩 ----
    for (const sd of [-1, 1]) {
      const la = sd < 0 ? -hw - OFFROAD : hw, lb = la + OFFROAD;
      if (lavaEdge) {
        const lz = az - 6;
        LAVA.quad([ax + anx * la, lz, ay + any * la], [ax + anx * lb, lz, ay + any * lb], [bx + bnx * lb, lz, by + bny * lb], [bx + bnx * la, lz, by + bny * la]);
        const li = sd < 0 ? -hw : hw, p0 = [ax + anx * li, ay + any * li], p1 = [bx + bnx * li, by + bny * li];
        if (sd < 0) sideFace(B, p0[0], p0[1], p1[0], p1[1], lz, az + 2.9, "#2a1410", [-anx, -any], 0.7);
        else sideFace(B, p1[0], p1[1], p0[0], p0[1], lz, az + 2.9, "#2a1410", [anx, any], 0.7);
        if (i % 4 === 0) out.lights.push({ x: ax + anx * (la + lb) / 2, y: lz + 20, z: ay + any * (la + lb) / 2, col: "#ff7a2a", i: 1.1, d: 260, flicker: true });
      } else {
        stripCells(B, ax, ay, az - 1.2, anx, any, bx, by, bz - 1.2, bnx, bny, la, lb, th.off, i, 0);
      }
    }

    // ---- 墙体 / 高架桥墩 / 隧道拱顶 / 外侧地面裙边 ----
    const segLen = Math.hypot(bx - ax, by - ay);
    const wz = (T.Z[i] + T.Z[j]) / 2;
    const ang = Math.atan2(T.TY[i], T.TX[i]);
    for (const sd of [-1, 1]) {
      const lw = sd * (hw + OFFROAD + WALL_PAD + BLOCK / 2);
      const wx = (ax + bx) / 2 + (anx + bnx) / 2 * lw, wy = (ay + by) / 2 + (any + bny) / 2 * lw;
      const wh = antiG ? 14 : (12 + hash2(i, sd, 9) * 8);
      const pillar = i % 8 === 0;
      if (pillar) {
        B.box(wx, wz + 17, wy, BLOCK * 1.6, 34, BLOCK * 1.6, th.pillar, { ry: -ang, j: 0.06 });
        B.box(wx, wz + 36, wy, BLOCK * 1.2, 4, BLOCK * 1.2, "#5a3a1e", { ry: -ang });
        G.box(wx, wz + 41, wy, 5, 6, 5, antiG ? "#38f0ff" : th.torch);
        out.lights.push({ x: wx, y: wz + 48, z: wy, col: antiG ? "#38f0ff" : th.torch, i: th.torchI, d: 300, flicker: !antiG });
      } else {
        B.box(wx, wz + wh / 2, wy, segLen + 1, wh, BLOCK, pal(th.wall, i, sd, 11), { ry: -ang, j: 0.08 });
        if (antiG && i % 2 === 0) G.box(wx, wz + wh + 2, wy, segLen + 1, 3, 4, "#38f0ff", { ry: -ang });
      }

      // 高架桥（立交桥）：不铺遮挡下层的裙边，改为桥体腹板 + 竖直桥墩直达地面！
      if (isBridge) {
        const edgeX = (ax + bx) / 2 + (anx + bnx) / 2 * sd * (hw + OFFROAD);
        const edgeY = (ay + by) / 2 + (any + bny) / 2 * sd * (hw + OFFROAD);
        B.box(edgeX, wz - 6, edgeY, segLen + 1, 10, 8, th.pillar, { ry: -ang });
        if (i % 7 === 0 && !th.rainbowRoad) {
          const pierH = Math.max(12, wz + 14);
          B.box(edgeX, wz - 6 - pierH / 2, edgeY, 16, pierH, 16, th.pillar, { ry: -ang, j: 0.06 });
        }
      } else if (!th.rainbowRoad) {
        for (let g = 0; g < 3; g++) {
          const la = sd * (hw + OFFROAD + WALL_PAD + BLOCK) + sd * g * 40, lb = la + sd * 40;
          const drop = -2 - g * 4;
          const lo = Math.min(la, lb), hi = Math.max(la, lb);
          stripCells(B, ax, ay, az + drop, anx, any, bx, by, bz + drop, bnx, bny, lo, hi, th.ground, i + g * 31, 0, 0.95 - g * 0.1);
        }
      }
    }

    // ---- 隧道拱门 ----
    if (tunnel && i % 3 === 0) {
      const span = hw + OFFROAD + 14;
      const cx = (ax + bx) / 2, cy = (ay + by) / 2;
      for (const sd of [-1, 1]) {
        const px = cx + anx * sd * span, py = cy + any * sd * span;
        B.box(px, wz + 42, py, 12, 84, 14, th.pillar, { ry: -ang, j: 0.05 });
      }
      B.box(cx, wz + 84, cy, 14, 12, span * 2 + 16, th.wall[0], { ry: -ang, j: 0.05 });
      if (i % 6 === 0) {
        G.box(cx, wz + 76, cy, 8, 5, 22, th.torch, { ry: -ang });
        out.lights.push({ x: cx, y: wz + 70, z: cy, col: th.torch, i: th.torchI * 1.1, d: 340 });
      }
    }

    // ---- 跳台侧立面 ----
    if (onRamp && rz1 > rz0) {
      const rampSideCol = isGliderRamp ? "#1a3c74" : "#5a4a30";
      for (const sd of [-1, 1]) {
        const li = sd * hw, p0 = [ax + anx * li, ay + any * li], p1 = [bx + bnx * li, by + bny * li];
        const base = T.Z[i] - 1;
        if (sd < 0) { B.quad([p0[0], base, p0[1]], [p1[0], base, p1[1]], [p1[0], bz + 2.9, p1[1]], [p0[0], az + 2.9, p0[1]], [-anx, 0, -any], rampSideCol, 0.8); }
        else { B.quad([p1[0], base, p1[1]], [p0[0], base, p0[1]], [p0[0], az + 2.9, p0[1]], [p1[0], bz + 2.9, p1[1]], [anx, 0, any], rampSideCol, 0.8); }
      }
    }
  }

  // ---- 起点 MK8 拱门 + 观众看台 ----
  if (i0 === 0) {
    const i = 1, hw = T.W[i] / 2, ang = Math.atan2(T.TY[i], T.TX[i]);
    const nx = -T.TY[i], ny = T.TX[i], z0 = T.Z[i];
    for (const sd of [-1, 1]) {
      const px = T.X[i] + nx * sd * (hw + 12), py = T.Y[i] + ny * sd * (hw + 12);
      B.box(px, z0 + 44, py, 16, 88, 16, "#4a4a52", { ry: -ang, j: 0.05 });
      B.box(px, z0 + 92, py, 22, 8, 22, "#d8b048", { ry: -ang });
      G.box(px, z0 + 100, py, 9, 9, 9, "#ffe27a");
      out.lights.push({ x: px, y: z0 + 104, z: py, col: "#ffe27a", i: 1.4, d: 360 });
    }
    B.box(T.X[i], z0 + 90, T.Y[i], 12, 14, hw * 2 + 40, "#3a3c48", { ry: -ang });
    // 5 盏起跑信号灯 + 彩旗
    for (let k = -2; k <= 2; k++) {
      const col = k % 2 ? "#e83a3a" : "#3a78e8";
      const px = T.X[i] + nx * k * hw * 0.36, py = T.Y[i] + ny * k * hw * 0.36;
      B.box(px, z0 + 74, py, 3, 20, 14, col, { ry: -ang });
      G.box(px - T.TX[i] * 7, z0 + 90, py - T.TY[i] * 7, 3, 6, 6, k === 0 ? "#7dff7d" : "#ffd43b", { ry: -ang });
    }
    // 起点两侧体素观众看台
    const specCols = ["#ff5d5d", "#3fa9f5", "#ffd43b", "#62d95f", "#c58bff", "#ffffff"];
    for (const sd of [-1, 1]) {
      for (let row = 0; row < 3; row++) {
        const distLat = sd * (hw + OFFROAD + 38 + row * 18);
        const sx = T.X[i] - T.TX[i] * 40 + nx * distLat, sy = T.Y[i] - T.TY[i] * 40 + ny * distLat;
        const sh = 12 + row * 12;
        B.box(sx, z0 + sh / 2, sy, 150, sh, 16, "#3a3846", { ry: -ang, j: 0.04 });
        for (let m = -4; m <= 4; m++) {
          const mx = sx + T.TX[i] * m * 15, my = sy + T.TY[i] * m * 15;
          B.box(mx, z0 + sh + 5, my, 7, 10, 7, specCols[Math.abs(m * 3 + row + (sd > 0 ? 1 : 0)) % specCols.length], { ry: -ang });
          B.box(mx, z0 + sh + 12, my, 5, 5, 5, "#f0c69a", { ry: -ang });
        }
      }
    }
  }
}

/** 捷径路面（窄路，木板 / 霓虹 / 冰桥风格） */
function bakeShortcut(S2, out) {
  const B = out.solid, G = out.glow, th = S2.theme, hw = S2.w / 2;
  for (let i = 0; i < S2.n - 1; i++) {
    const j = i + 1;
    const anx = -S2.TY[i], any = S2.TX[i], bnx = -S2.TY[j], bny = S2.TX[j];
    const ax = S2.X[i], ay = S2.Y[i], bx = S2.X[j], by = S2.Y[j], az = S2.Z[i], bz = S2.Z[j];
    const bb = th.rainbowRoad ? G : B;
    stripCells(bb, ax, ay, az, anx, any, bx, by, bz, bnx, bny, -hw, hw, th.shortcut, i + 500, 0.5);
    if (!th.rainbowRoad) {
      stripCells(B, ax, ay, az - 1.2, anx, any, bx, by, bz - 1.2, bnx, bny, -hw - 24, -hw, th.off, i + 700, 0);
      stripCells(B, ax, ay, az - 1.2, anx, any, bx, by, bz - 1.2, bnx, bny, hw, hw + 24, th.off, i + 900, 0);
    }
    if (i % 3 === 1 && i > 2 && i < S2.n - 4) for (const sd of [-1, 1]) {
      const lw = sd * (hw + 26), wx = ax + anx * lw, wy = ay + any * lw;
      B.box(wx, az + 6, wy, 8, 12, 8, pal(th.wall, i, sd, 21), { j: 0.08 });
    }
  }
}

/** 加速带：发光箭头格 */
function bakePad(T, pad, out) {
  const G = out.glow, B = out.solid, p = pad.p;
  const nx = -p.ty, ny = p.tx, hw = pad.w / 2;
  const n = Math.round(pad.len / BLOCK);
  for (let k = 0; k < n; k++) {
    const s0 = k * BLOCK - pad.len / 2, s1 = s0 + BLOCK;
    const cells = Math.round(pad.w / BLOCK);
    for (let c = 0; c < cells; c++) {
      const la = -hw + c * BLOCK, lb = la + BLOCK;
      const mid = (c - (cells - 1) / 2), arrow = Math.abs(mid) <= 0.5 || Math.abs(Math.abs(mid) - ((k % 4) - 1.5) * 1.0) < 0.6;
      const col = arrow ? "#ffd84a" : "#2a2a44";
      const z = p.z + 1.1 + rampHeight(T, pad.s + s0);
      const bb = arrow ? G : B;
      bb.quad(
        [p.x + p.tx * s0 + nx * la, z, p.y + p.ty * s0 + ny * la], [p.x + p.tx * s0 + nx * lb, z, p.y + p.ty * s0 + ny * lb],
        [p.x + p.tx * s1 + nx * lb, z, p.y + p.ty * s1 + ny * lb], [p.x + p.tx * s1 + nx * la, z, p.y + p.ty * s1 + ny * la], [0, 1, 0], col, 1);
    }
  }
}

/** 岩浆 / 水池：圆形格栅四边形 + 池壁 */
function bakePool(pool, out) {
  const Q = pool.kind === "lava" ? out.lava : out.water, B = out.solid;
  const r = pool.r, z = pool.z - 7, cells = Math.ceil(r * 2 / BLOCK);
  for (let gx = 0; gx < cells; gx++) for (let gy = 0; gy < cells; gy++) {
    const x0 = pool.x - r + gx * BLOCK, y0 = pool.y - r + gy * BLOCK, cx = x0 + BLOCK / 2, cy = y0 + BLOCK / 2;
    if (Math.hypot(cx - pool.x, cy - pool.y) > r) continue;
    Q.quad([x0, z, y0], [x0 + BLOCK, z, y0], [x0 + BLOCK, z, y0 + BLOCK], [x0, z, y0 + BLOCK]);
    const nb = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (const [dx, dy] of nb) {
      if (Math.hypot(cx + dx * BLOCK - pool.x, cy + dy * BLOCK - pool.y) <= r) continue;
      const wallCol = pool.kind === "lava" ? "#2a1410" : "#3a4a3a";
      const ex = x0 + (dx > 0 ? BLOCK : 0), ey = y0 + (dy > 0 ? BLOCK : 0);
      if (dx) B.quad([ex, z, y0], [ex, z, y0 + BLOCK], [ex, pool.z + 0.5, y0 + BLOCK], [ex, pool.z + 0.5, y0], [-dx, 0, 0], wallCol, 0.8);
      else B.quad([x0, z, ey], [x0 + BLOCK, z, ey], [x0 + BLOCK, pool.z + 0.5, ey], [x0, pool.z + 0.5, ey], [0, 0, -dy], wallCol, 0.8);
    }
  }
  if (pool.kind === "lava") out.lights.push({ x: pool.x, y: pool.z + 24, z: pool.y, col: "#ff7a2a", i: 1.6, d: 360, flicker: true });
}

// ---------- 主题装饰（新增彩虹星道 & 冰川古堡专属体素地标） ----------
function bakeDecor(kind, x, y, z, seed, out, th) {
  const B = out.solid, G = out.glow, r = (a, b) => a + hash2(seed, a * 10 | 0, 77) * (b - a), ry = hash2(seed, 3, 5) * TAU;
  switch (kind) {
    case "tree": {
      const h = r(40, 70), lw = r(34, 52);
      B.box(x, z + h / 2, y, 10, h, 10, "#6b4a2a", { j: 0.08 });
      B.box(x, z + h + lw * 0.3, y, lw, lw * 0.75, lw, pal(["#3f8a2e", "#4f9a3a", "#357a28"], seed, 1, 1), { j: 0.1 });
      B.box(x, z + h + lw * 0.85, y, lw * 0.62, lw * 0.5, lw * 0.62, pal(["#4f9a3a", "#5aaa44"], seed, 2, 1), { j: 0.1 });
      break;
    }
    case "snowTree": {
      const h = r(38, 66), lw = r(32, 48);
      B.box(x, z + h / 2, y, 10, h, 10, "#5a3e28", { j: 0.08 });
      B.box(x, z + h + lw * 0.2, y, lw, lw * 0.6, lw, "#2c5e4a", { j: 0.08 });
      B.box(x, z + h + lw * 0.55, y, lw * 0.78, lw * 0.45, lw * 0.78, "#eaf6ff", { j: 0.04 });
      B.box(x, z + h + lw * 0.9, y, lw * 0.42, lw * 0.35, lw * 0.42, "#ffffff", { j: 0.04 });
      break;
    }
    case "iceSpike": {
      const h = r(36, 80), w = r(12, 22);
      B.box(x, z + h / 2, y, w, h, w, pal(["#7fd8ff", "#a8eaff", "#5ec4f2"], seed, 1, 1), { ry, rz: (hash2(seed, 5, 9) - 0.5) * 0.25 });
      G.box(x, z + h + 4, y, w * 0.45, 10, w * 0.45, "#d8f8ff", { ry });
      break;
    }
    case "snowTower": {
      const h = r(56, 90);
      B.box(x, z + h / 2, y, 24, h, 24, "#5a7490", { j: 0.06 });
      B.box(x, z + h + 6, y, 30, 12, 30, "#eaf6ff");
      G.box(x, z + h * 0.65, y + 12.5, 6, 12, 2, "#ffe27a");
      break;
    }
    case "starPillar": {
      const h = r(40, 95), col = pal(["#ff5a9a", "#42e8ff", "#ffe64a", "#c58bff"], seed, 1, 1);
      B.box(x, z + h / 2, y, 8, h, 8, "#28285a", { ry });
      G.box(x, z + h + 10, y, 16, 16, 16, col, { ry, rz: 0.78 });
      out.lights.push({ x, y: z + h + 16, z: y, col, i: 1.0, d: 280 });
      break;
    }
    case "neonArch": {
      const col = pal(["#42e8ff", "#ff4de8", "#ffe64a"], seed, 2, 1);
      G.box(x, z + 26, y, 6, 52, 6, col, { ry });
      G.box(x, z + 52, y, 32, 6, 6, col, { ry });
      break;
    }
    case "planet": {
      const rad = r(18, 34), col = pal(["#6e7aff", "#ff6ea8", "#42e8ff", "#ffa63a"], seed, 3, 1);
      const py = z + r(55, 120);
      B.box(x, py, y, rad, rad, rad, col, { ry });
      G.box(x, py, y, rad * 1.9, 3, rad * 1.9, "#ffe680", { ry, rz: 0.35 });
      break;
    }
    case "mushroom": {
      const h = r(16, 30), cw = r(24, 40), red = hash2(seed, 9, 2) < 0.6;
      B.box(x, z + h / 2, y, 8, h, 8, "#e8dcc8");
      B.box(x, z + h + 5, y, cw, 10, cw, red ? "#c8322a" : "#8a5a3a", { j: 0.06 });
      for (let k = 0; k < 4; k++) B.box(x + (hash2(seed, k, 4) - 0.5) * cw * 0.7, z + h + 10.5, y + (hash2(seed, k, 6) - 0.5) * cw * 0.7, 6, 1.5, 6, red ? "#f4f0e8" : "#c8a070");
      break;
    }
    case "bush": B.box(x, z + 8, y, r(16, 26), 16, r(16, 26), pal(["#3f8a2e", "#4f9a3a"], seed, 1, 1), { j: 0.1, ry }); break;
    case "flowers": for (let k = 0; k < 4; k++) { const fx = x + (hash2(seed, k, 1) - 0.5) * 30, fy = y + (hash2(seed, k, 2) - 0.5) * 30; B.box(fx, z + 4, fy, 2, 8, 2, "#3f8a2e"); B.box(fx, z + 9, fy, 5, 4, 5, pal(["#ff5d5d", "#ffd43b", "#c58bff", "#ffffff"], seed, k, 3)); } break;
    case "lantern": {
      B.box(x, z + 16, y, 5, 32, 5, "#4a3a2a");
      B.box(x, z + 36, y, 10, 10, 10, "#3a3a3a");
      G.box(x, z + 36, y, 7, 7, 7, th.torch);
      out.lights.push({ x, y: z + 40, z: y, col: th.torch, i: th.torchI * 0.9, d: 280, flicker: true });
      break;
    }
    case "creeperStatue": {
      const c = "#5aa04a", d = "#3f7a34";
      B.box(x, z + 6, y, 16, 12, 16, "#6e7072", { j: 0.08 });
      for (const sd of [-1, 1]) { B.box(x + sd * 5, z + 17, y + 5, 6, 10, 6, d, { ry }); B.box(x + sd * 5, z + 17, y - 5, 6, 10, 6, d, { ry }); }
      B.box(x, z + 32, y, 10, 22, 10, c, { ry, j: 0.06 });
      B.box(x, z + 50, y, 14, 14, 14, c, { ry, j: 0.06 });
      G.box(x + Math.cos(ry) * 7, z + 52, y - Math.sin(ry) * 7, 2, 4, 9, "#101810");
      break;
    }
    case "beam": {
      B.box(x, z + 24, y, 8, 48, 8, "#6b4a2a", { j: 0.08 });
      B.box(x, z + 50, y, 40, 6, 8, "#5a3e22", { ry, j: 0.06 });
      break;
    }
    case "redstone": {
      B.box(x, z + 9, y, 18, 18, 18, "#5a3030", { j: 0.08, ry });
      G.box(x, z + 9, y, 8, 20, 8, "#ff3a3a"); G.box(x, z + 9, y, 20, 8, 8, "#ff3a3a");
      out.lights.push({ x, y: z + 14, z: y, col: "#ff3a3a", i: 0.9, d: 220, flicker: true });
      break;
    }
    case "ore": B.box(x, z + 8, y, 16, 16, 16, pal(["#4a4650", "#5a5560"], seed, 1, 1), { j: 0.08, ry }); G.box(x + 4, z + 9, y + 3, 4, 4, 4, pal(["#ffd43b", "#5ef2ff", "#ff5a5a"], seed, 2, 2)); break;
    case "crystal": {
      const col = pal(["#c070ff", "#8f5aff", "#d79bff", "#42e8ff"], seed, 1, 1);
      G.box(x, z + 14, y, 7, 30, 7, col, { ry, rz: 0.18 });
      G.box(x + 7, z + 8, y - 4, 5, 18, 5, col, { ry: ry + 1, rz: -0.25 });
      out.lights.push({ x, y: z + 20, z: y, col, i: 0.8, d: 240 });
      break;
    }
    case "stalag": B.box(x, z + 14, y, 10, 28, 10, "#4e4a54", { j: 0.08 }); B.box(x, z + 34, y, 5, 14, 5, "#5a5660"); break;
    case "rails": for (let k = 0; k < 3; k++) B.box(x + (k - 1) * 14, z + 1.5, y, 4, 3, 24, "#6b4a2a", { ry }); B.box(x, z + 3.5, y, 44, 2, 3, "#9aa0a8", { ry }); break;
    case "lavaLantern": {
      B.box(x, z + 20, y, 6, 40, 6, "#1c100e");
      B.box(x, z + 44, y, 12, 12, 12, "#2e1c1a");
      G.box(x, z + 44, y, 8, 8, 8, "#ffcc44");
      out.lights.push({ x, y: z + 48, z: y, col: "#ffcc44", i: th.torchI, d: 300, flicker: true });
      break;
    }
    case "obsidian": B.box(x, z + r(20, 45) / 2, y, 16, r(30, 60), 16, "#1a0f2a", { j: 0.1, ry }); G.box(x, z + 4, y, 18, 2, 18, "#5a3aa8"); break;
    case "anvil": B.box(x, z + 4, y, 14, 8, 10, "#3a3a40", { ry }); B.box(x, z + 12, y, 6, 8, 6, "#3a3a40", { ry }); B.box(x, z + 20, y, 22, 6, 8, "#4a4a52", { ry }); break;
    case "chain": for (let k = 0; k < 5; k++) B.box(x, z + 10 + k * 12, y, 4, 10, 2.5, "#5a5a62", { ry: ry + (k % 2) * Math.PI / 2 }); break;
    case "magma": B.box(x, z + 8, y, 18, 16, 18, "#3a1a16", { j: 0.08 }); G.box(x, z + 8, y, 20, 5, 6, "#ff7a2a"); G.box(x, z + 8, y, 6, 5, 20, "#ff7a2a"); out.lights.push({ x, y: z + 14, z: y, col: "#ff7a2a", i: 0.8, d: 220, flicker: true }); break;
    case "glowstone": G.box(x, z + 30, y, 14, 14, 14, "#ffe9a0"); B.box(x, z + 12, y, 4, 24, 4, "#1c100e"); out.lights.push({ x, y: z + 34, z: y, col: "#ffe9a0", i: 1.0, d: 300 }); break;
    case "basalt": B.box(x, z + r(12, 30) / 2, y, 12, r(20, 50), 12, pal(["#3a3a42", "#2e2e36"], seed, 1, 1), { j: 0.08 }); break;
  }
}

/** 烘焙整条赛道 */
function bakeTrack(T) {
  const chunks = [], th = T.theme, rng = mulberry32(T.def.id.length * 977 + 31);
  const newOut = () => ({ solid: new VoxBuilder(), glow: new VoxBuilder(), lava: new QuadBuilder(), water: new QuadBuilder(), lights: [] });
  const finish = (out, cx, cy, r) => {
    chunks.push({ solid: out.solid.empty ? null : out.solid.build(), glow: out.glow.empty ? null : out.glow.build(), lava: out.lava.empty ? null : out.lava.build(), water: out.water.empty ? null : out.water.build(), lights: out.lights, cx, cy, r });
  };
  for (let i0 = 0; i0 < T.n; i0 += CHUNK_SAMPLES) {
    const i1 = Math.min(T.n, i0 + CHUNK_SAMPLES), out = newOut();
    bakeRoadChunk(T, i0, i1, out);
    // 装饰（高架桥段减少地面障碍，彩虹星道放漂浮星柱/行星）
    for (let i = i0; i < i1; i += 2) {
      if (T.Z[i] > 28 && !th.rainbowRoad) continue;
      for (const sd of [-1, 1]) {
        if (rng() < 0.48) continue;
        const kind = pick(T.def.decor), hw = T.W[i] / 2;
        const lat = sd * (hw + OFFROAD + WALL_PAD + BLOCK + 24 + rng() * 92);
        const x = T.X[i] + (-T.TY[i]) * lat, y = T.Y[i] + T.TX[i] * lat;
        const z = th.rainbowRoad ? T.Z[i] - 8 : T.Z[i] - 2 - 4 * Math.min(2, Math.floor((Math.abs(lat) - hw - OFFROAD - WALL_PAD - BLOCK) / 40));
        bakeDecor(kind, x, y, z, i * 13 + sd * 3, out, th);
      }
    }
    for (const pad of T.pads) { const g = segAt(T, pad.s); if (g.i >= i0 && g.i < i1) bakePad(T, pad, out); }
    for (const pool of T.pools) { const g = segAt(T, pool.s); if (g.i >= i0 && g.i < i1) bakePool(pool, out); }
    // 机关静态底座
    for (const hz of T.hazards) {
      const g = segAt(T, hz.s); if (g.i < i0 || g.i >= i1) continue;
      const p = trackPoint(T, hz.s, 0), nx = -p.ty, ny = p.tx, hw = p.w / 2, ang = Math.atan2(p.ty, p.tx);
      if (hz.type === "cart") {
        for (let k = -Math.ceil((hw + OFFROAD) / 14); k <= Math.ceil((hw + OFFROAD) / 14); k++) out.solid.box(p.x + nx * k * 14, p.z + 1.6, p.y + ny * k * 14, 3, 1.6, 20, "#6b4a2a", { ry: -ang });
        for (const o of [-8, 8]) out.solid.box(p.x + p.tx * o, p.z + 2.6, p.y + p.ty * o, 2.5, 1.6, (hw + OFFROAD) * 2 + 40, "#9aa0a8", { ry: -ang + Math.PI / 2 });
      } else if (hz.type === "piston") {
        const px = p.x + nx * hz.side * (hw + OFFROAD + 2), py = p.y + ny * hz.side * (hw + OFFROAD + 2);
        out.solid.box(px, p.z + 12, py, 26, 24, 26, "#5a5560", { ry: -ang, j: 0.05 });
        out.glow.box(px, p.z + 12, py, 28, 4, 4, "#ff3a3a", { ry: -ang });
      } else if (hz.type === "dispenser") {
        const px = p.x + nx * hz.side * (hw + 4), py = p.y + ny * hz.side * (hw + 4);
        out.solid.box(px, p.z + 10, py, 18, 20, 18, "#4a4a52", { ry: -ang, j: 0.05 });
        out.solid.box(px, p.z + 10, py, 10, 10, 20, "#1a1a1a", { ry: -ang });
      } else if (hz.type === "mud") {
        const mp = trackPoint(T, hz.s, hz.lat), cells = Math.ceil(hz.r * 2 / BLOCK);
        for (let gx = 0; gx < cells; gx++) for (let gy = 0; gy < cells; gy++) {
          const x0 = mp.x - hz.r + gx * BLOCK, y0 = mp.y - hz.r + gy * BLOCK;
          if (Math.hypot(x0 + 5 - mp.x, y0 + 5 - mp.y) > hz.r) continue;
          out.solid.quad([x0, mp.z + 0.9, y0], [x0 + BLOCK, mp.z + 0.9, y0], [x0 + BLOCK, mp.z + 0.9, y0 + BLOCK], [x0, mp.z + 0.9, y0 + BLOCK], [0, 1, 0], pal(["#5a4028", "#4e3620"], gx, gy, 2), 1);
        }
      } else if (hz.type === "drip") {
        const dp = trackPoint(T, hz.s, hz.lat);
        out.solid.box(dp.x, dp.z + 120, dp.y, 16, 12, 16, "#2e1c1a");
        out.glow.box(dp.x, dp.z + 113, dp.y, 6, 4, 6, "#ff7a2a");
      } else if (hz.type === "firebar") {
        const fp = trackPoint(T, hz.s, hz.lat || 0);
        out.solid.box(fp.x, fp.z + 8, fp.y, 16, 16, 16, "#2c2228", { j: 0.06 });
        out.glow.box(fp.x, fp.z + 17, fp.y, 10, 4, 10, "#ff7a2a");
        out.lights.push({ x: fp.x, y: fp.z + 24, z: fp.y, col: "#ff7a2a", i: 1.2, d: 280, flicker: true });
      }
    }
    finish(out, (T.X[i0] + T.X[i1 - 1]) / 2, (T.Y[i0] + T.Y[i1 - 1]) / 2, 420);
  }
  // 烘焙所有分叉捷径
  for (let si = 0; si < (T.shortcuts || []).length; si++) {
    const sc = T.shortcuts[si], out = newOut();
    bakeShortcut(sc, out);
    if (sc.pad) bakePad(T, Object.assign({}, sc.pad, { s: 0 }), out);
    for (let i = 2; i < sc.n - 2; i += 3) {
      if (rng() < 0.55 || sc.Z[i] > 28) continue;
      const sd = rng() < 0.5 ? -1 : 1, lat = sd * (sc.w / 2 + 40 + rng() * 40);
      bakeDecor(pick(T.def.decor), sc.X[i] + (-sc.TY[i]) * lat, sc.Y[i] + sc.TX[i] * lat, sc.Z[i] - 2, i * 7 + 999 + si * 131, out, th);
    }
    finish(out, sc.X[sc.n >> 1], sc.Y[sc.n >> 1], 600);
  }
  return chunks;
}
