"use strict";
// =====================================================================
//  恐龙地下城 · 数据表 / 体素几何构建器 / 体素恐龙模型与姿态动画
//  本文件不依赖 three.js：只产出纯数组几何（position / normal / color / index）
//  与骨骼描述，由 render.js（ES Module）转换成 three.js 对象。
//  模型局部坐标：+x 为面朝方向，+y 向上，z 为左右；原点在脚底中心。
// =====================================================================

const RARITY = [
  { name: "普通", color: "#e9ecef" }, { name: "稀有", color: "#4dabf7" },
  { name: "史诗", color: "#b266ff" }, { name: "传说", color: "#ffc02e" },
];
const MATS = [
  { name: "皮革", main: "#b5733a", dark: "#7a4a1f", trim: "#e8aa68" },
  { name: "精铁", main: "#c9d2dc", dark: "#7b8794", trim: "#f0f5fa" },
  { name: "黄金", main: "#ffcf3d", dark: "#c98a00", trim: "#fff3a8" },
  { name: "钻石", main: "#62efff", dark: "#1fb0cc", trim: "#ffffff" },
];
const BLADE_COL = ["#e3e9f0", "#7fd0ff", "#c796ff", "#ffe27a"];
const CHARM_COL = { vamp: "#ff4d6d", swift: "#4dd4ff", crit: "#ffb02e", vital: "#7be06a", magnet: "#c58bff" };
const BUFFS = {
  power: { name: "力量", color: "#ff5d5d", sym: "⚔" },
  speed: { name: "疾速", color: "#4dd4ff", sym: "»" },
  shield: { name: "护盾", color: "#ffd43b", sym: "◆" },
  magnet: { name: "磁力", color: "#c58bff", sym: "U" },
};
/** 变身形态 */
/** weapon：变身期间获得的重火力（机械 → 加特林；变异 → 马克沁） */
const FORMS = {
  mech: { name: "机械恐龙", color: "#5ef2ff", dur: 40, weapon: "gatling" },
  mutant: { name: "变异恐龙", color: "#39ff7a", dur: 40, weapon: "maxim" },
};

// ---------- 皮肤（配色 + 体型）----------
/** 4 位玩家：配色 + 专属外形特征，便于一眼区分 */
const PLAYER_PALS = [
  { name: "疾风龙", body: "#62d95f", dark: "#35a043", belly: "#f6f2b4", spike: "#ffb02e", line: "#1b4a2c", ui: "#62d95f", fin: true, tailFin: true, spikes: false },
  { name: "烈焰龙", body: "#ffa23d", dark: "#e0701a", belly: "#ffeab8", spike: "#ff3d3d", line: "#6a3210", ui: "#ffa23d", horns2: true, crest: true, flameTail: true, spikes: true },
  { name: "冰晶龙", body: "#4fb0ff", dark: "#1f7fe0", belly: "#e8f6ff", spike: "#bff6ff", line: "#123a6e", ui: "#4fb0ff", frill: true, crystals: true, spikes: false },
  { name: "星辰龙", body: "#ff8fcb", dark: "#e5489a", belly: "#fff0f8", spike: "#ffe066", line: "#6a1a4a", ui: "#ff8fcb", wings: true, stars: true, spikes: true },
];
const PLAYER_STYLE = { bodyR: 19, headR: 17, thigh: 15, shin: 16, legR: 6.5, tailLen: 58, tailR: 13, snout: 0.62, eye: 1.3, spikes: true, blush: true, armR: 4.2, player: true };
const SKINS = {
  compy: { body: "#8ee66a", dark: "#58b244", belly: "#f6f3b0", spike: "#ffd43b", line: "#24472a", bodyR: 12, headR: 12, thigh: 12, shin: 13, legR: 4.4, tailLen: 44, tailR: 7, snout: 0.75, eye: 1.2, brow: true, armR: 2.8 },
  raptor: { body: "#ff7a45", dark: "#d4452a", belly: "#ffe1a8", spike: "#7b2d26", line: "#4a1c14", bodyR: 14, headR: 12.5, thigh: 15, shin: 17, legR: 5, tailLen: 74, tailR: 9, snout: 1.05, eye: 1, brow: true, teeth: true, stripes: true, crest: true, armR: 3 },
  trike: { body: "#4cc9ad", dark: "#27948a", belly: "#e3fff3", spike: "#ffb703", line: "#10464a", bodyR: 23, headR: 16, thigh: 13, shin: 13, legR: 8, tailLen: 36, tailR: 12, snout: 0.75, eye: 1, brow: true, horns: true, frill: true, armR: 4, quad: true },
  spitter: { body: "#a778ff", dark: "#6d44d6", belly: "#f4e6ff", spike: "#ff5d73", line: "#33206e", bodyR: 13, headR: 12, thigh: 14, shin: 16, legR: 4.6, tailLen: 66, tailR: 8, snout: 0.95, eye: 1.05, brow: true, fan: true, crest: true, armR: 3 },
  ankylo: { body: "#d19350", dark: "#93602c", belly: "#f6dfb4", spike: "#6b4220", line: "#47280f", bodyR: 26, headR: 14, thigh: 11, shin: 11, legR: 8, tailLen: 48, tailR: 10, snout: 0.6, eye: 0.95, brow: true, plates: true, club: true, armR: 4, quad: true },
  rex: { body: "#e8573c", dark: "#a2301f", belly: "#ffd9a2", spike: "#3a1a18", line: "#4a140e", bodyR: 22, headR: 21, thigh: 17, shin: 18, legR: 8.5, tailLen: 72, tailR: 15, snout: 1.2, eye: 0.9, brow: true, teeth: true, bumps: true, armR: 2.6 },
  // ---- 新增物种 ----
  stego: { body: "#6fae4c", dark: "#3f7a2e", belly: "#e6f2c0", spike: "#e85d3a", line: "#1f4a1a", bodyR: 25, headR: 11, thigh: 13, shin: 13, legR: 8, tailLen: 64, tailR: 11, snout: 0.7, eye: 0.95, brow: true, bigPlates: true, tailSpikes: true, armR: 4, quad: true },
  pachy: { body: "#c7b16a", dark: "#8a7540", belly: "#f1e8c6", spike: "#5a4a2a", line: "#3a2e18", bodyR: 15, headR: 14, thigh: 15, shin: 17, legR: 5.5, tailLen: 66, tailR: 9, snout: 0.55, eye: 1, brow: true, dome: true, armR: 3 },
  carno: { body: "#b84a4a", dark: "#7a2a2a", belly: "#f2c6a8", spike: "#2a1a1a", line: "#3a1010", bodyR: 18, headR: 16, thigh: 17, shin: 18, legR: 6.5, tailLen: 72, tailR: 11, snout: 0.8, eye: 0.9, brow: true, teeth: true, horns2: true, armR: 2.0 },
  ptera: { body: "#7fa8d9", dark: "#4a6a9a", belly: "#f0f4ff", spike: "#ff8a4a", line: "#1e3050", bodyR: 10, headR: 11, thigh: 9, shin: 9, legR: 3.5, tailLen: 22, tailR: 4, snout: 1.7, eye: 1.1, brow: true, crestBack: true, wingsBig: true, wingSpan: 56, noArms: true, armR: 2.5 },
  argent: { body: "#9a8f7a", dark: "#6a614f", belly: "#d8cfb8", spike: "#5a5040", line: "#3a3228", bodyR: 34, headR: 11, thigh: 26, shin: 26, legR: 12, tailLen: 150, tailR: 16, snout: 0.6, eye: 0.8, brow: true, bumps: true, neckSegs: 3, neckLen: 96, armR: 4, quad: true },
};
SKINS.mechrex = Object.assign({}, SKINS.rex, { body: "#8fa3b8", dark: "#4a5868", belly: "#b8c8d6", spike: "#ffb020", line: "#1e2630", mech: true });
// 风神翼龙 Boss：风暴银白配色 + 金色长头冠 + 超大翼展 + 长喙
SKINS.quetz = { body: "#dbe7f4", dark: "#5e7ba3", belly: "#f9fcff", spike: "#ffb020", line: "#1c2b45", bodyR: 19, headR: 20, thigh: 15, shin: 15, legR: 6, tailLen: 34, tailR: 6, snout: 2.3, eye: 0.9, brow: true, crestBack: true, wingsBig: true, wingSpan: 125, noArms: true, armR: 3, bumps: true };
const ELITE_COL = { spike: "#ffd43b" };
const MECH_COLS = { body: "#8fa3b8", dark: "#4a5868", belly: "#b8c8d6", spike: "#ffb020", line: "#1e2630", mech: true, stripes: false };
/** 敌人皮肤：机甲变种统一换成金属配色（带缓存） */
const _mskin = new Map();
function enemySkin(sp, mech) {
  if (!mech || SKINS[sp].mech) return SKINS[sp];
  let s = _mskin.get(sp);
  if (!s) { s = Object.assign({}, SKINS[sp], MECH_COLS); _mskin.set(sp, s); }
  return s;
}
/** 宠物皮肤：物种外形 + 主人配色点缀（带缓存） */
const _petskin = new Map();
function petSkin(sp, pi) {
  const key = sp + "|" + pi;
  let s = _petskin.get(key);
  if (s) return s;
  const base = SKINS[sp], pal = PLAYER_PALS[pi];
  s = Object.assign({}, base, { body: mix(base.body, pal.body, 0.5), dark: mix(base.dark, pal.dark, 0.5), spike: pal.ui, blush: true, eye: (base.eye || 1) * 1.25 });
  _petskin.set(key, s);
  return s;
}

/** 玩家皮肤（按 玩家序号 / 成长阶段 / 变身形态 缓存，保证 dinoDims 的 WeakMap 缓存有效） */
const _pskin = new Map();
function playerSkin(i, tier, form) {
  const key = i + "|" + (tier || 0) + "|" + (form || "");
  let s = _pskin.get(key);
  if (s) return s;
  s = Object.assign({}, PLAYER_STYLE, PLAYER_PALS[i], { tier: tier || 0, form: form || "" });
  if (form === "mech") Object.assign(s, { body: "#8fa3b8", dark: "#4a5868", belly: "#b8c8d6", spike: "#ffb020", line: "#1e2630", mech: true, blush: false, crystals: false, flameTail: false, stars: false });
  else if (form === "mutant") Object.assign(s, { body: "#9b4dff", dark: "#5a1fb0", belly: "#d9b3ff", spike: "#39ff7a", line: "#2a0f4a", mutant: true, blush: false, teeth: true, spikes: true, crystals: false, headR: PLAYER_STYLE.headR * 1.08 });
  _pskin.set(key, s);
  return s;
}

// =====================================================================
//  体素几何构建器
// =====================================================================
// 六个面：n 法线，u/v 切向（满足 u×v = n，保证逆时针为正面），s 为烘焙明暗系数
const VOX_FACES = [
  { n: [0, 1, 0], u: [1, 0, 0], v: [0, 0, -1], s: 1.0 },
  { n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1], s: 0.58 },
  { n: [1, 0, 0], u: [0, 1, 0], v: [0, 0, 1], s: 0.9 },
  { n: [-1, 0, 0], u: [0, 1, 0], v: [0, 0, -1], s: 0.8 },
  { n: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0], s: 0.92 },
  { n: [0, 0, -1], u: [0, 1, 0], v: [1, 0, 0], s: 0.82 },
];
const _voxColCache = new Map();
/** 颜色 → 线性空间 RGB（three 的顶点色按线性解释，因此这里把 sRGB 十六进制转为线性） */
function voxColor(c) {
  if (Array.isArray(c)) return c;
  let v = _voxColCache.get(c);
  if (v) return v;
  const r = hexToRgb(c), f = x => { x /= 255; return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); };
  v = [f(r[0]), f(r[1]), f(r[2])];
  _voxColCache.set(c, v);
  return v;
}
/** 先绕 z 再绕 y 旋转向量 */
function rot3(x, y, z, ry, rz) {
  if (rz) { const c = Math.cos(rz), s = Math.sin(rz), x1 = x * c - y * s; y = x * s + y * c; x = x1; }
  if (ry) { const c = Math.cos(ry), s = Math.sin(ry), x1 = x * c + z * s; z = -x * s + z * c; x = x1; }
  return [x, y, z];
}
class VoxBuilder {
  constructor() { this.P = []; this.N = []; this.C = []; this.I = []; this.n = 0; this.ox = 0; this.oy = 0; this.oz = 0; }
  get empty() { return this.n === 0; }
  /** 后续所有图元的整体偏移 */
  offset(x, y, z) { this.ox = x; this.oy = y; this.oz = z; return this; }
  /** 任意四边形（逆时针），n 法线，col 颜色，shade 明暗 */
  quad(p0, p1, p2, p3, n, col, shade) {
    const c = voxColor(col), s = shade === undefined ? 1 : shade, b = this.n;
    for (const p of [p0, p1, p2, p3]) { this.P.push(p[0] + this.ox, p[1] + this.oy, p[2] + this.oz); this.N.push(n[0], n[1], n[2]); this.C.push(c[0] * s, c[1] * s, c[2] * s); }
    this.I.push(b, b + 1, b + 2, b, b + 2, b + 3); this.n += 4;
  }
  /** 长方体：cx,cy,cz 中心；w,h,d 尺寸；o: { ry, rz 旋转, j 颜色抖动幅度, noBottom 省略底面 } */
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

// =====================================================================
//  体素恐龙模型
// =====================================================================
const _dimCache = new WeakMap();
/** 由皮肤体型参数推导模型尺寸（带缓存） */
function dinoDims(s) {
  let D = _dimCache.get(s);
  if (D) return D;
  const bR = s.bodyR, hR = s.headR, quad = !!s.quad;
  const L = bR * 2.1, H = bR * 1.3, W = bR * 1.35;
  const hipH = s.thigh * (quad ? 1.0 : 0.9) + s.shin + 2.5;
  const hL = hR * 1.45, hH = hR * 1.2, hW = hR * 1.15;
  const segs = s.neckSegs || 0;
  D = {
    L, H, W, hipH, hL, hH, hW, hR, bR, quad,
    sL: s.snout * hR * 1.1, nL: hR * 0.9, eR: hR * 0.27 * (s.eye || 1), eyeX: hL * 0.4, eyeY: hH * 0.35,
    segLen: s.tailLen / 3, aL: s.armR * 3.2, hc: hipH * 0.85, legR: s.legR,
    neckSegs: segs, wingsBig: !!s.wingsBig,
    // 脖子 / 头的基准角度（蜥脚类长脖子分段上扬）
    neckBase: segs ? 0.95 : 0.75, headBase: segs ? -(0.95 + 0.3 * (segs - 1)) + 0.12 : -0.8,
    top: hipH + H * 0.9 + hR * 2.2 + (s.neckLen ? s.neckLen * 0.75 : 0),   // 头顶大致高度（血条用）
  };
  _dimCache.set(s, D);
  return D;
}

/**
 * 构建体素恐龙：返回 { D, bones }，bones 为 { name, parent, pos, rot, S(实体几何), G(自发光几何) } 列表
 * opt: { elite, angry }；玩家外形特征（fin/wings/crystals/...）与 tier/form 直接从皮肤 s 读取
 */
function buildDinoModel(s, opt) {
  opt = opt || {};
  const D = dinoDims(s);
  const { L, H, W, hipH, hL, hH, hW, sL, nL, hR, eR, eyeX, eyeY, segLen, aL, hc } = D;
  const body = s.body, dark = s.dark, belly = s.belly, spike = opt.elite ? ELITE_COL.spike : s.spike, legR = s.legR;
  const tier = s.tier || 0, mech = !!s.mech, mutant = !!s.mutant;
  const gold = "#ffd43b", goldL = "#fff3a8";
  const bones = [];
  const bone = (name, parent, pos, rot) => { const b = { name, parent, pos, rot: rot || [0, 0, 0], S: new VoxBuilder(), G: new VoxBuilder() }; bones.push(b); return b; };

  bone("pivot", "root", [0, hc, 0]);
  const hips = bone("hips", "pivot", [0, hipH - hc, 0]);
  const B = hips.S, BG = hips.G, by = H * 0.42, bx = L * 0.06;
  // ---- 躯干 ----
  B.box(bx, by, 0, L, H, W, body, { j: 0.05 });
  B.box(bx + L * 0.02, by - H * 0.2, 0, L * 0.8, H * 0.42, W + 1.2, belly);              // 肚皮浅色带
  B.box(bx - L * 0.1, by + H * 0.3, 0, L * 0.62, H * 0.5, W + 0.8, dark, { j: 0.05 });   // 背部深色
  if (s.stripes) for (let k = 0; k < 4; k++) B.box(bx - L * 0.3 + k * L * 0.2, by + H * 0.05, 0, 3, H * 0.6, W + 1.6, dark);
  if (s.spikes) {
    const n = 4 + Math.min(2, tier);
    for (let k = 0; k < n; k++) {
      const x = bx + L * 0.32 - k * (L * 0.72 / (n - 1)), sz = 6 * (s.bodyR / 19) * (mutant ? 1.3 : 1);
      B.box(x, by + H / 2 + sz * 0.45, 0, sz, sz * 0.9, sz, spike);
      (mutant ? BG : B).box(x, by + H / 2 + sz * 1.2, 0, sz * 0.5, sz * 0.7, sz * 0.5, spike);
      if (tier >= 2 && !mutant) BG.box(x, by + H / 2 + sz * 1.6, 0, sz * 0.3, sz * 0.35, sz * 0.3, goldL);   // 发光尖端
    }
  }
  if (s.fin) {  // 背鳍：一排渐变薄片
    for (let k = 0; k < 6; k++) {
      const x = bx + L * 0.36 - k * L * 0.15, hgt = H * (0.55 + Math.sin(k / 5 * Math.PI) * 0.75) * (1 + tier * 0.08);
      B.box(x, by + H / 2 + hgt / 2, 0, L * 0.12, hgt, 2.2, k % 2 ? spike : lighten(spike, 0.3));
      if (tier >= 2) BG.box(x, by + H / 2 + hgt + 1, 0, 3, 2, 2.2, goldL);
    }
  }
  if (s.crystals) {  // 冰晶：发光的斜向晶体
    for (let k = 0; k < 4 + Math.min(2, tier); k++) {
      const x = bx + L * 0.34 - k * L * 0.16, sz = 5.5 * (1 + tier * 0.08);
      BG.box(x, by + H / 2 + sz * 1.0, (k % 2 ? 1 : -1) * W * 0.12, sz, sz * 2.4, sz, k % 2 ? "#bff6ff" : "#7fe4ff", { ry: 0.78, rz: (k % 2 ? 0.25 : -0.25) });
    }
  }
  if (s.stars) for (let k = 0; k < 7; k++) BG.box(bx + (hash2(k, 11, 2) - 0.5) * L * 0.85, by + (hash2(k, 12, 2) - 0.5) * H * 0.7, (hash2(k, 13, 2) < 0.5 ? 1 : -1) * (W / 2 + 0.5), 2.6, 2.6, 1, k % 3 ? "#fff6b0" : "#9ff0ff");
  if (s.plates) for (let k = 0; k < 4; k++) for (const sd of [-1, 1]) {
    const x = bx + L * 0.3 - k * L * 0.2;
    B.box(x, by + H / 2 + 1.5, sd * W * 0.26, 7.5, 3.5, 7.5, spike);
    B.box(x, by + H / 2 + 4.2, sd * W * 0.26, 3.5, 2.5, 3.5, lighten(spike, 0.3));
    B.box(x, by + H * 0.1, sd * (W / 2 + 1.5), 4, 4, 4, spike);
  }
  if (s.bumps) for (let k = 0; k < 6; k++) B.box(bx + L * 0.4 - k * L * 0.16, by + H / 2 + 1, (hash2(k, 3, 1) - 0.5) * W * 0.5, 3.5, 2.5, 3.5, s.spike);
  if (s.bigPlates) for (let k = 0; k < 7; k++) {   // 剑龙：两排交错的大骨板
    const x = bx + L * 0.4 - k * (L * 0.8 / 6), hgt = H * (0.45 + Math.sin((k + 0.5) / 7 * Math.PI) * 0.95), sd = k % 2 ? 1 : -1;
    B.box(x, by + H / 2 + hgt / 2, sd * W * 0.1, L * 0.11, hgt, 3, spike, { j: 0.05 });
    B.box(x, by + H / 2 + hgt * 0.5, sd * W * 0.1, L * 0.06, hgt * 0.6, 3.6, lighten(spike, 0.25));
  }
  if (tier >= 1 && s.player) for (const sd of [-1, 1]) {   // 成长：肩甲
    B.box(bx + L * 0.3, by + H * 0.3, sd * (W / 2 + 1.2), L * 0.2, H * 0.3, 3, dark);
    B.box(bx + L * 0.3, by + H * 0.3, sd * (W / 2 + 2.2), L * 0.14, H * 0.18, 2, tier >= 3 ? gold : spike);
  }
  if (mech) {  // 机械：背部推进器 + 装甲板 + 天线
    for (const sd of [-1, 1]) {
      B.box(bx - L * 0.3, by + H * 0.25, sd * W * 0.3, L * 0.3, H * 0.4, W * 0.28, "#5a6878", { j: 0.04 });
      B.box(bx - L * 0.47, by + H * 0.25, sd * W * 0.3, 3, H * 0.3, W * 0.2, "#2a3038");
      BG.box(bx - L * 0.5, by + H * 0.25, sd * W * 0.3, 3, H * 0.2, W * 0.14, "#5ef2ff");
    }
    for (let k = 0; k < 3; k++) B.box(bx + L * 0.25 - k * L * 0.25, by + H * 0.1, 0, 2, H * 0.9, W + 2, "#36414d");
    B.box(bx + L * 0.1, by + H / 2 + 6, 0, 2, 12, 2, "#2a3038"); BG.box(bx + L * 0.1, by + H / 2 + 13, 0, 4, 3, 4, "#ff4d4d");
    BG.box(bx + L * 0.4, by - H * 0.05, 0, 3, H * 0.3, W * 0.45, "#5ef2ff");   // 胸口能量核心
  }
  if (mutant) {  // 变异：发光脉络 + 额外骨刺
    for (let k = 0; k < 5; k++) { const sd = k % 2 ? 1 : -1; BG.box(bx + (k - 2) * L * 0.18, by + H * (0.1 + 0.1 * (k % 3)), sd * (W / 2 + 0.6), L * 0.14, 1.6, 1, "#39ff7a", { rz: 0.5 * sd }); }
    for (const sd of [-1, 1]) for (let k = 0; k < 3; k++) B.box(bx + L * 0.25 - k * L * 0.25, by + H * 0.35, sd * (W / 2 + 2), 4, 5, 4, "#2a1a3a", { rz: sd * 0.4 });
  }

  // ---- 尾巴（三段链） ----
  const tr = [s.tailR * 0.95, s.tailR * 0.62, s.tailR * 0.36];
  let parent = "hips", tpos = [bx - L / 2 + 3, by + H * 0.05, 0];
  for (let i = 0; i < 3; i++) {
    const tb = bone("tail" + (i + 1), parent, tpos), r = tr[i], len = segLen + 2;
    tb.S.box(-len / 2 + 1, 0, 0, len, r * 1.6, r * 1.6, body, { j: 0.05 });
    tb.S.box(-len / 2 + 1, -r * 0.35, 0, len * 0.8, r * 0.7, r * 1.6 + 0.8, belly);
    if (s.spikes && i < 2) for (let k = 0; k < 2; k++) { const sz = 4.5 * (s.bodyR / 19) * (1 - i * 0.3); (mutant ? tb.G : tb.S).box(-len * 0.25 - k * len * 0.45, r * 0.8 + sz * 0.4, 0, sz, sz, sz, spike); }
    if (s.fin && i < 2) for (let k = 0; k < 2; k++) tb.S.box(-len * 0.25 - k * len * 0.45, r * 0.8 + 3, 0, len * 0.3, 6 - i * 2, 2, spike);
    if (s.tailFin && i === 2) { tb.S.box(-len - 2, 4, 0, 10, 16, 2.2, spike); tb.S.box(-len - 2, -4, 0, 8, 8, 2.2, lighten(spike, 0.3)); }
    if (s.flameTail && i === 2) { tb.G.box(-len - 3, 1, 0, 9, 9, 9, "#ff6a1f", { j: 0.1 }); tb.G.box(-len - 7, 4, 0, 5, 6, 5, "#ffc43b"); tb.G.box(-len - 10, 7, 0, 3, 3, 3, "#fff3a0"); }
    if (s.club && i === 2) {
      tb.S.box(-len - 3, 0, 0, r * 4.5, r * 3.6, r * 4.2, dark, { j: 0.05 });
      for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + 0.78; tb.S.box(-len - 3 + Math.cos(a) * r * 2.6, Math.sin(a) * r * 1.6, 0, 4, 4, 4, s.spike); }
    }
    if (s.tailSpikes && i >= 1) for (const sd of [-1, 1]) for (let k = 0; k < 2; k++) {   // 剑龙尾刺
      tb.S.box(-len * 0.3 - k * len * 0.4, r * 0.6 + 6, sd * r * 0.7, 3, 15, 3, "#f4efe0", { rz: sd * 0.15 });
    }
    if (tier >= 3 && s.player && i === 2 && !s.tailFin) { tb.S.box(-len - 4, 0, 0, 14, 4, 3, gold); tb.S.box(-len - 6, 4, 0, 6, 8, 2.5, goldL); }
    if (mech && i < 2) tb.S.box(-len * 0.5, 0, 0, 3, r * 1.7, r * 1.7, "#36414d");
    parent = tb.name; tpos = [-len + 1.5, -r * 0.12, 0];
  }

  // ---- 翅膀（星辰龙） ----
  if (s.wings) for (const [nm, sd] of [["L", 1], ["R", -1]]) {
    const wg = bone("wing" + nm, "hips", [bx - L * 0.1, by + H * 0.4, sd * W * 0.4]);
    const span = 26 + tier * 4;
    wg.S.box(-span * 0.3, 6, sd * span * 0.5, 4, 3, span, dark, { rz: 0.2 });
    wg.S.box(-span * 0.45, 2, sd * span * 0.5, span * 0.8, 1.6, span * 0.9, lighten(body, 0.15), { rz: 0.2 });
    wg.G.box(-span * 0.45, 2.5, sd * span * 0.55, span * 0.5, 1.2, span * 0.4, "#fff6b0", { rz: 0.2 });
    wg.S.box(-span * 0.1, 7, sd * span * 1.0, 3, 3, 4, "#ffffff");
  }
  // ---- 大翼膜（翼龙）：臂骨 + 两段翼膜 + 翼爪，绕 x 轴扑动 ----
  if (s.wingsBig) for (const [nm, sd] of [["L", 1], ["R", -1]]) {
    const span = s.wingSpan || 54;
    const wg = bone("wing" + nm, "hips", [bx + L * 0.15, by + H * 0.3, sd * W * 0.45]);
    wg.S.box(0, 2, sd * span * 0.25, 5, 4, span * 0.5, dark);
    wg.S.box(-span * 0.1, 3, sd * span * 0.72, 4, 3.5, span * 0.5, dark);
    wg.S.box(-L * 0.25, 1, sd * span * 0.3, L * 0.9, 1.6, span * 0.6, lighten(body, 0.1), { j: 0.03 });
    wg.S.box(-L * 0.35, 1, sd * span * 0.78, L * 0.6, 1.4, span * 0.44, body, { j: 0.03 });
    wg.S.box(span * 0.02, 4, sd * span * 0.5, 3, 3, 4, "#ffffff");
  }

  // ---- 脖子（普通：一段；蜥脚类：多段链式上扬） ----
  let headParent = "neck", headPos = [nL, 0, 0];
  if (D.neckSegs) {
    const segL = (s.neckLen || 60) / D.neckSegs, r0 = hR * 0.95;
    let np = "hips", pos = [bx + L / 2 - 3, by + H * 0.3, 0];
    for (let i = 1; i <= D.neckSegs; i++) {
      const nm = i === 1 ? "neck" : "neck" + i, nk = bone(nm, np, pos, [0, 0, i === 1 ? D.neckBase : 0.3]);
      const rr = r0 * (1.2 - i * 0.12);
      nk.S.box(segL / 2, 0, 0, segL + 2, rr, rr * 0.95, body, { j: 0.04 });
      nk.S.box(segL / 2, -rr * 0.3, 0, segL * 0.9, rr * 0.4, rr * 0.95 + 0.8, belly);
      if (s.bumps) nk.S.box(segL / 2, rr * 0.55, 0, segL * 0.5, 3, 3, spike);
      np = nm; pos = [segL, 0, 0];
    }
    headParent = np; headPos = pos;
  } else {
    const neck = bone("neck", "hips", [bx + L / 2 - 3, by + H * 0.3, 0], [0, 0, D.neckBase]);
    neck.S.box(nL / 2, 0, 0, nL + 2, hR * 0.78, hR * 0.7, body, { j: 0.04 });
    neck.S.box(nL / 2, -hR * 0.25, 0, nL * 0.9, hR * 0.3, hR * 0.7 + 0.8, belly);
    if (mech) neck.S.box(nL / 2, 0, 0, 3, hR * 0.85, hR * 0.78, "#36414d");
  }

  // ---- 头 ----
  const head = bone("head", headParent, headPos, [0, 0, D.headBase]);
  const HB = head.S, HG = head.G, hx = hL * 0.3, hy = hH * 0.15;
  HB.box(hx, hy, 0, hL, hH, hW, body, { j: 0.04 });
  HB.box(hx + hL / 2 + sL / 2 - 1, hy - hH * 0.12, 0, sL + 1, hH * 0.6, hW * 0.8, body, { j: 0.04 });   // 吻部
  HB.box(hx + hL / 2 + sL - 1.2, hy + hH * 0.12, 0, 1.6, 1.4, hW * 0.5, dark);                        // 鼻孔
  HB.box(hx - hL * 0.05, hy + hH * 0.3, 0, hL * 0.6, hH * 0.45, hW + 0.8, dark, { j: 0.05 });          // 头顶深色
  if (s.brow || opt.angry) for (const sd of [-1, 1]) HB.box(eyeX + eR * 0.2, eyeY + eR * 1.15, sd * (hW / 2 + 0.3), eR * 2.4, 1.5, 1.2, s.line, { rz: -0.3 }); // 凶狠眉毛
  if (s.teeth) for (let k = 0; k < 3; k++) for (const sd of [-1, 1]) HB.box(hx + hL / 2 + sL * (0.25 + k * 0.3), hy - hH * 0.42, sd * hW * 0.33, 1.6, 2.6, 1.4, "#ffffff");
  if (s.blush) for (const sd of [-1, 1]) HB.box(hx + hL * 0.3, hy - hH * 0.15, sd * (hW / 2 + 0.2), eR * 1.4, eR * 0.8, 0.8, "#ff8fb0");
  if (s.horns) {
    for (const sd of [-1, 1]) HB.box(hx + hL * 0.1, hy + hH * 0.5 + 2, sd * hW * 0.3, hR * 1.7, 3.2, 3.2, "#fff4d6", { rz: 0.55 });
    HB.box(hx + hL / 2 + sL * 0.6, hy + hH * 0.25, 0, 3, hR * 0.8, 3, "#ffeeb8", { rz: -0.2 });
  }
  if (s.horns2) for (const sd of [-1, 1]) {   // 后掠双角（烈焰龙）
    HB.box(hx - hL * 0.25, hy + hH * 0.55 + 4, sd * hW * 0.32, hR * 1.3 + tier * 2, 4, 4, "#fff1d6", { rz: 2.3 });
    HB.box(hx - hL * 0.25 - hR * 0.9, hy + hH * 0.55 + 4 + hR * 0.95, sd * hW * 0.32, hR * 0.6, 3, 3, "#ffffff", { rz: 2.0 });
  }
  if (s.frill) {
    HB.box(hx - hL / 2 - 1, hy + hH * 0.45, 0, 3.2, hH * 1.7, hW * 2.1, dark, { j: 0.04 });
    HB.box(hx - hL / 2 - 1, hy + hH * 0.45, 0, 3.6, hH * 1.3, hW * 1.6, spike);
    for (let k = 0; k < 5; k++) { const a = -0.9 + k * 0.45; (s.crystals ? HG : HB).box(hx - hL / 2 - 1, hy + hH * 0.45 + Math.cos(a) * hH * 0.95, Math.sin(a) * hW * 1.15, 3, 4, 4, lighten(spike, 0.25)); }
  }
  if (s.crest) for (let k = 0; k < 3; k++) HB.box(hx - hL * 0.3 + k * hL * 0.22, hy + hH / 2 + hR * 0.3 - k * 1.2, 0, hL * 0.18, hR * (0.7 - k * 0.12), 1.8, spike);
  if (s.dome) {   // 肿头龙：厚实的圆顶头骨 + 一圈小瘤
    HB.box(hx - hL * 0.05, hy + hH / 2 + hR * 0.3, 0, hL * 0.75, hR * 0.65, hW * 0.95, lighten(dark, 0.15), { j: 0.04 });
    HB.box(hx - hL * 0.05, hy + hH / 2 + hR * 0.7, 0, hL * 0.45, hR * 0.28, hW * 0.6, lighten(dark, 0.3));
    for (let k = 0; k < 5; k++) { const a = Math.PI * 0.55 + k * 0.45; HB.box(hx - hL * 0.05 + Math.cos(a) * hL * 0.42, hy + hH / 2 + hR * 0.15, Math.sin(a) * hW * 0.52, 3, 3.5, 3, spike); }
  }
  if (s.crestBack) {   // 翼龙：向后的长头冠
    HB.box(hx - hL / 2 - hR * 0.6, hy + hH * 0.35, 0, hR * 1.6, 4, 3, spike, { rz: 0.35 });
    HB.box(hx - hL / 2 - hR * 1.25, hy + hH * 0.35 + hR * 0.5, 0, hR * 0.6, 3, 2.5, lighten(spike, 0.3), { rz: 0.35 });
  }
  if (s.fan) for (let k = -2; k <= 2; k++) {
    const a = Math.PI - 0.75 - k * 0.3, len = hR * 1.7;
    HB.box(hx - hL / 2 + Math.cos(a) * len / 2, hy + Math.sin(a) * len / 2, k * 2.2, len, 3.2, 1.6, k % 2 ? spike : lighten(spike, 0.3), { rz: a });
  }
  if (tier >= 2 && s.player) {   // 成长：王冠
    const cy = hy + hH / 2 + 2.2;
    HB.box(hx - hL * 0.1, cy, 0, hL * 0.5, 3, hW * 0.7, gold);
    for (let k = -1; k <= 1; k++) HB.box(hx - hL * 0.1 + k * hL * 0.18, cy + 4, 0, 2.6, tier >= 3 ? 7 : 5, 2.6, k === 0 ? goldL : gold);
    if (tier >= 3) HG.box(hx - hL * 0.1, cy + 9, 0, 3, 3, 3, "#ff4d6d");
  }
  if (mech) {   // 机械面罩
    HG.box(eyeX + eR * 0.3, eyeY, 0, eR * 2.6, eR * 1.4, hW + 2.4, "#5ef2ff");
    HB.box(eyeX + eR * 0.3, eyeY + eR * 1.3, 0, eR * 3, 1.8, hW + 2.8, "#36414d");
    HB.box(hx - hL * 0.2, hy + hH / 2 + 1, 0, hL * 0.5, 2.5, hW * 0.9, "#5a6878");
  }
  if (mutant) {   // 第三只眼
    HG.box(hx + hL * 0.1, hy + hH / 2 + 0.3, 0, eR * 1.3, 1.4, eR * 1.6, "#39ff7a");
    for (const sd of [-1, 1]) HB.box(hx - hL * 0.2, hy + hH * 0.5 + 2, sd * hW * 0.3, 3, hR * 0.9, 3, "#2a1a3a", { rz: 0.4 });
  }
  // 眼睛：眼白为实体，瞳孔为自发光（可变色：暴怒变红）
  const eyes = bone("eyes", "head", [eyeX, eyeY, 0]);
  for (const sd of [-1, 1]) {
    eyes.S.box(0, 0, sd * (hW / 2 + 0.5), eR * 2, eR * 2, 1.6, "#ffffff");
    eyes.G.box(eR * 0.25, -eR * 0.05, sd * (hW / 2 + 1.3), eR * 1.1, eR * 1.2, 0.9, "#ffffff");
    if (s.player && !mech) eyes.S.box(eR * 0.55, eR * 0.35, sd * (hW / 2 + 1.5), eR * 0.4, eR * 0.4, 0.6, "#ffffff");   // 高光
  }
  // 下颚
  const jaw = bone("jaw", "head", [hx - hL / 2 + 2, hy - hH / 2 + 1.2, 0]);
  const jL = hL * 0.85 + sL * 0.85;
  jaw.S.box(jL / 2, -1.6, 0, jL, 3.4, hW * 0.78, darken(belly, 0.08), { j: 0.04 });
  jaw.S.box(jL * 0.55, 0.4, 0, jL * 0.75, 1.0, hW * 0.6, "#7a1424");   // 口腔
  jaw.S.box(jL * 0.45, 0.9, 0, jL * 0.35, 0.8, hW * 0.3, "#ff7b95");   // 舌头

  // ---- 腿（两段 + 脚） ----
  const mkLeg = (name, x, z, rest) => {
    const lg = bone("leg" + name, "hips", [x, 0, z], [0, 0, rest]);
    lg.S.box(0, 0, 0, legR * 2.6, legR * 2.4, legR * 2.2, body, { j: 0.04 });             // 髋
    lg.S.box(0, -s.thigh / 2, 0, legR * 2.1, s.thigh + 2, legR * 1.9, body, { j: 0.04 }); // 大腿
    if (mech) lg.S.box(0, -s.thigh / 2, 0, legR * 2.3, 3, legR * 2.1, "#36414d");
    const sh = bone("shin" + name, "leg" + name, [0, -s.thigh, 0], [0, 0, -rest]);
    sh.S.box(0, -s.shin / 2, 0, legR * 1.6, s.shin + 1, legR * 1.5, body, { j: 0.04 });    // 小腿
    if (mech) { sh.S.box(0, 0, 0, legR * 2.0, legR * 1.6, legR * 1.9, "#5a6878"); sh.G.box(0, 0, 0, legR * 2.2, legR * 0.5, legR * 0.5, "#5ef2ff"); }
    sh.S.box(legR * 1.0, -s.shin - 1.6, 0, legR * 2.9, 3.4, legR * 1.9, dark);            // 脚
    for (let k = -1; k <= 1; k++) sh.S.box(legR * 2.4, -s.shin - 1.6, k * legR * 0.62, 1.8, mutant ? 3.4 : 2.2, 1.4, mutant ? "#39ff7a" : "#ffffff"); // 脚趾
    if (tier >= 1 && s.player) sh.S.box(0, -s.shin * 0.3, 0, legR * 1.8, 3, legR * 1.7, tier >= 3 ? gold : dark);  // 护腿带
  };
  if (!D.quad) { mkLeg("L", -L * 0.05, W / 2 - legR * 0.5, 0.45); mkLeg("R", -L * 0.05, -(W / 2 - legR * 0.5), 0.45); }
  else {
    const fx = bx + L * 0.33, bxx = bx - L * 0.32, zz = W / 2 - legR * 0.3;
    mkLeg("FL", fx, zz, 0.1); mkLeg("FR", fx, -zz, 0.1); mkLeg("BL", bxx, zz, 0.1); mkLeg("BR", bxx, -zz, 0.1);
  }
  // ---- 手臂（双足恐龙；翼龙用翅膀代替） ----
  if (!D.quad && !s.noArms) {
    const ax = bx + L * 0.36, ay = by - H * 0.1, az = W / 2 + 0.6, ar = s.armR;
    for (const [nm, sd] of [["L", 1], ["R", -1]]) {
      const arm = bone("arm" + nm, "hips", [ax, ay, sd * az], [0, 0, 0.6]);
      arm.S.box(0, 0, 0, ar * 2.4, ar * 2.4, ar * 2.2, body);
      arm.S.box(0, -aL / 2, 0, ar * 1.9, aL + 1, ar * 1.8, body, { j: 0.04 });
      const hand = bone("hand" + nm, "arm" + nm, [0, -aL, 0]);
      hand.S.box(0.5, -0.5, 0, ar * 2.1, ar * 2.0, ar * 1.9, body);
      const cl = mutant ? 3.2 : 1.8;
      for (let k = -1; k <= 1; k += 2) hand.S.box(ar * 1.2, -ar * 0.4, k * ar * 0.55, 1.6 + (mutant ? 0.6 : 0), cl, 1.2, mutant ? "#39ff7a" : "#ffffff");
    }
  }
  return { D, bones };
}

// ---------- 武器模型：原点为握把，向 +y 延伸 ----------
function buildWeapon(B, G, kind, rar) {
  if (kind === "sword") {
    const len = 30, bc = BLADE_COL[rar];
    B.box(0, 2, 0, 2.6, 8, 2.6, "#6b4423");                 // 握把
    B.box(0, -2.5, 0, 3.6, 2.2, 3.6, "#ffcf3d");            // 柄首
    B.box(0, 6.5, 0, 11, 2.2, 3.2, "#ffcf3d");              // 护手
    B.box(0, 7.5 + len / 2, 0, 4.2, len, 1.6, bc);          // 剑刃
    B.box(0, 7.5 + len / 2, 0, 1.4, len - 4, 1.9, lighten(bc, 0.35)); // 刃脊高光
    B.box(0, 7.5 + len + 2, 0, 2.4, 4, 1.4, bc);            // 剑尖
    if (rar >= 2) G.box(0, 7.5 + len / 2, 0, 0.8, len - 6, 2.2, lighten(bc, 0.2));
  } else if (kind === "hammer") {
    const len = 30, hc = ["#a8b0ba", "#7fb8e8", "#b890f0", "#ffd75e"][rar];
    B.box(0, len / 2 - 2, 0, 3.2, len + 4, 3.2, "#7a4e26");
    B.box(0, len + 2, 0, 18, 12, 11, hc, { j: 0.05 });
    B.box(0, len + 8.5, 0, 16, 1.5, 9, lighten(hc, 0.3));
    B.box(0, len + 2, 0, 19.5, 3, 12, darken(hc, 0.35));    // 铁箍
    if (rar >= 3) G.box(0, len + 2, 0, 20, 1.2, 1.2, "#fff6c0");
  } else if (kind === "fire") {
    B.box(0, 12, 0, 2.8, 30, 2.8, "#7a4e26");
    B.box(0, 27, 0, 6, 4, 6, "#3a2a22");
    G.box(0, 31, 0, 7, 6, 7, "#ff6a1f", { j: 0.1 }); G.box(0, 35, 0, 4.5, 5, 4.5, "#ffc43b"); G.box(0, 38.5, 0, 2.4, 3, 2.4, "#fff3a0");
  } else if (kind === "thunder") {
    B.box(0, 13, 0, 2.6, 32, 2.6, "#6b4aa0");
    B.box(0, 29, 0, 6, 3, 6, "#3a2a5a");
    G.box(0, 34, 0, 7, 7, 7, "#7fe9ff", { ry: 0.78, rz: 0.6 }); G.box(0, 34, 0, 3.4, 3.4, 3.4, "#ffffff", { ry: 0.3 });
  } else if (kind === "gatling") {
    // 加特林：六根旋转枪管 + 弹链机匣 + 能量核心
    B.box(0, 4, 0, 6, 10, 6, "#2a3038"); B.box(0, 10, 0, 12, 10, 11, "#4a5868", { j: 0.05 }); B.box(6, 9, 0, 3, 7, 7, "#ffb020");
    B.box(0, 16.5, 0, 9, 3, 9, "#36414d");
    for (let k = 0; k < 6; k++) { const a = k / 6 * TAU; B.box(Math.cos(a) * 3.6, 32, Math.sin(a) * 3.6, 2.4, 30, 2.4, k % 2 ? "#9aa8b8" : "#7b8794"); }
    B.box(0, 32, 0, 2.6, 30, 2.6, "#2a3038"); B.box(0, 46, 0, 10, 2.4, 10, "#36414d"); B.box(0, 24, 0, 10, 2.4, 10, "#36414d");
    G.box(0, 10, 0, 13, 2.4, 2.4, "#5ef2ff"); G.box(0, 48.5, 0, 5, 2, 5, "#ffb020");
    B.box(-5, 12, 0, 4, 14, 4, "#ffd27a"); for (let k = 0; k < 4; k++) B.box(-5, 6 + k * 4, 0, 4.4, 1.2, 4.4, "#b8893a");   // 弹链
  } else if (kind === "maxim") {
    // 马克沁：方形水冷套筒 + 防盾 + 粗枪管，变异绿能量
    B.box(0, 5, 0, 7, 12, 7, "#3a2a4a"); B.box(0, 12, 0, 14, 10, 12, "#5a4a6a", { j: 0.05 });
    B.box(0, 30, 0, 9, 28, 9, "#6b7280", { j: 0.05 }); for (let k = 0; k < 5; k++) B.box(0, 20 + k * 5, 0, 9.8, 1.4, 9.8, "#4a5058");
    B.box(0, 48, 0, 4, 10, 4, "#2a3038"); B.box(0, 53.5, 0, 6, 3, 6, "#1e2228");
    B.box(0, 22, 7, 20, 18, 2, "#4a5568", { j: 0.06 }); B.box(0, 22, 8.2, 14, 12, 1, "#2f6a3a");
    G.box(0, 22, 8.6, 10, 2.4, 1.2, "#39ff7a"); G.box(0, 12, 0, 15, 2.4, 2.4, "#39ff7a"); G.box(0, 54, 0, 3, 2, 3, "#9bff9b");
    B.box(-8, 14, 0, 4, 10, 10, "#8a6a2a"); B.box(-8, 10, 0, 5, 2, 11, "#b8893a");   // 弹箱
  }
}

/** 装备部件：返回一个可挂到对应骨骼上的 bone 描述 */
function buildEqPart(slot, it, s) {
  const D = dinoDims(s), m = MATS[it.rar];
  const b = { name: slot, parent: "", pos: [0, 0, 0], rot: [0, 0, 0], S: new VoxBuilder(), G: new VoxBuilder(), eq: true };
  const B = b.S, G = b.G;
  if (slot === "weapon") {
    b.parent = "handR"; b.pos = [0, -1, 0]; b.rot = [0, 0, -0.35];
    buildWeapon(B, G, it.kind, it.rar);
  } else if (slot === "helmet") {
    b.parent = "head"; b.pos = [D.hL * 0.3, D.hH * 0.15 + D.hH / 2, 0];
    B.box(0, D.hR * 0.2, 0, D.hL * 0.92, D.hR * 0.42, D.hW + 1.8, m.main, { j: 0.04 });
    B.box(0, 0.6, 0, D.hL * 0.98, 2.2, D.hW + 2.6, m.dark);                              // 帽檐
    B.box(0, D.hR * 0.42, 0, D.hL * 0.95, 1.6, 2.4, m.trim);                              // 中脊
    if (it.rar >= 1) B.box(D.hL * 0.46, D.hR * 0.05, 0, 2, D.hR * 0.5, 2.6, m.trim);      // 护鼻
    if (it.rar >= 2) for (const sd of [-1, 1]) B.box(-D.hL * 0.1, D.hR * 0.55, sd * (D.hW / 2 + 1.5), 3, D.hR * 0.9, 3, m.trim); // 角
    if (it.rar >= 3) {
      for (let k = -1; k <= 1; k++) B.box(k * D.hL * 0.25, D.hR * 0.7, 0, 3, D.hR * (k === 0 ? 0.9 : 0.6), 3, "#ffffff");
      G.box(0, D.hR * 0.35, D.hW / 2 + 1.3, 3, 3, 1.4, "#ff3b5c");
    }
  } else if (slot === "armor") {
    b.parent = "hips"; b.pos = [D.L * 0.06, D.H * 0.42, 0];
    B.box(0, D.H / 2 + 1, 0, D.L * 0.62, 2.8, D.W + 2, m.main, { j: 0.04 });               // 背甲
    for (const sd of [-1, 1]) B.box(0, D.H * 0.1, sd * (D.W / 2 + 0.9), D.L * 0.2, D.H * 0.75, 1.6, m.dark); // 侧带
    B.box(0, D.H / 2 + 2.2, 0, D.L * 0.62, 1.4, 3, m.trim);                                 // 中脊
    if (it.rar >= 2) for (const sd of [-1, 1]) B.box(D.L * 0.3, D.H / 2 - 1, sd * (D.W / 2 - 1), 7, 5, 7, m.main);  // 肩甲
    if (it.rar >= 3) G.box(-D.L * 0.1, D.H / 2 + 3.2, 0, 3.5, 2.2, 3.5, "#fff6c0");
  } else if (slot === "charm") {
    b.parent = "neck"; b.pos = [D.nL * 0.5, -D.hR * 0.25, 0];
    B.box(0, 0, 0, 2.2, 1.6, D.hR * 0.8, "#ffe08a");                                        // 绳
    G.box(0, -D.hR * 0.25, 0, 3.6, 3.6, 3.6, CHARM_COL[it.kind] || "#fff", { ry: 0.78, rz: 0.78 });
  }
  return b;
}

/**
 * 姿态动画：N 为骨骼名 → 节点（有 position/rotation/scale），D 为 dinoDims
 * d: t, run, phase, air(-1..1), sq, scale, atk(-1 或 0..1), wk, combo, jaw, crouch, roar, spin, roll, down, blink, breath, chew, hold,
 *    heading, look, sprint, rear(仰头暴击 0..1), recoil(枪械后坐 0..1), fly(飞行 0..1), spinY(整体绕竖轴旋转，尾扫用)
 */
function poseDino(N, D, d) {
  const t = d.t || 0, run = d.run || 0, ph = d.phase || 0, air = d.air || 0, crouch = d.crouch || 0, roar = d.roar || 0;
  const atk = d.atk === undefined ? -1 : d.atk, wk = d.wk || "bite", sq = d.sq || 1, sc = d.scale || 1, spin = d.spin || 0, roll = d.roll || 0, down = d.down || 0, sprint = d.sprint || 0;
  const breath = d.breath ? 1 : 0, chew = d.chew ? 1 : 0, combo = d.combo || 0, rear = d.rear || 0, recoil = d.recoil || 0, fly = d.fly || 0, spinY = d.spinY || 0;
  const gun = wk === "gatling" || wk === "maxim";
  const airK = spin ? 1 : Math.min(1, Math.abs(air) * 1.6), up = air > 0 || spin ? 1 : 0;
  const nb = D.neckBase === undefined ? 0.75 : D.neckBase, hb = D.headBase === undefined ? -0.8 : D.headBase;

  // ---- 攻击动作分解：lunge 前扑 / neckUp 仰头蓄力 / pitch 躯干俯仰 / yaw 躯干扭转 / drop 下沉 / spinAtk 回旋 ----
  let lunge = 0, neckUp = 0, pitch = 0, yaw = 0, drop = 0, spinAtk = 0;
  if (atk >= 0) {
    if (wk === "bite") {
      if (combo === 2) {
        // 第三击：高高仰头蓄力 → 猛扑重咬
        const w = Math.min(1, atk / 0.45), s = Math.max(0, (atk - 0.45) / 0.55);
        neckUp = w * (1 - easeOut(s));
        lunge = Math.sin(Math.PI * s) * 1.25;
        pitch = -neckUp * 0.4 + Math.sin(Math.PI * s) * 0.32;
        drop = Math.sin(Math.PI * s) * 7 - neckUp * 3;
      } else {
        // 前两击：左右甩头撕咬，身体跟着扭
        lunge = Math.sin(Math.PI * Math.min(1, atk * 1.15));
        yaw = (combo === 0 ? 1 : -1) * Math.sin(Math.PI * atk) * 0.4;
        pitch = lunge * 0.2;
      }
    } else if (wk === "sword" || wk === "hammer") {
      const windT = wk === "hammer" ? 0.42 : 0.3;
      const w = Math.min(1, atk / windT), s = Math.max(0, (atk - windT) / (1 - windT));
      pitch = -w * 0.28 * (1 - s) + easeOut(s) * 0.38;                 // 后仰蓄力 → 前压劈砍
      yaw = combo === 2 ? 0 : (combo === 0 ? -1 : 1) * (w * 0.45 * (1 - s) - easeOut(s) * 0.5);
      drop = easeOut(s) * (wk === "hammer" ? 9 : 5);
      if (wk === "sword" && combo === 2) spinAtk = TAU * easeInOut(clamp((atk - 0.08) / 0.72, 0, 1));   // 回旋斩
    } else if (wk === "thunder") {
      pitch = -Math.sin(Math.PI * Math.min(1, atk)) * 0.2;
      drop = -Math.sin(Math.PI * Math.min(1, atk)) * 3;
    }
  }
  // 整体：朝向 / 缩放 / 挤压拉伸（以脚底为基准）
  N.root.rotation.y = -(d.heading || 0);
  N.root.scale.set(sc / Math.sqrt(sq), sc * sq, sc / Math.sqrt(sq));
  N.pivot.rotation.z = -spin;
  N.pivot.rotation.x = roll;
  N.pivot.rotation.y = spinAtk + spinY;
  N.pivot.position.y = D.hc - down * D.hc * 0.45;   // 倒地时整体下沉
  // 躯干起伏（冲刺时前倾 / 仰头时后仰 / 飞行时俯身）
  const bob = -Math.abs(Math.sin(ph)) * 2.4 * run + Math.sin(t * 2.6) * 0.7 * (1 - run);
  N.hips.position.y = D.hipH - D.hc + bob - crouch * 6 + airK * 2 - drop + rear * 4 + fly * 6;
  N.hips.rotation.z = -crouch * 0.22 + roar * 0.1 + clamp(air, -1, 1) * 0.12 + Math.sin(ph) * 0.03 * run - sprint * 0.22 + pitch - rear * 0.42 - recoil * 0.06 + fly * 0.25;
  N.hips.rotation.x = Math.sin(ph * 0.5) * 0.03 * run;
  N.hips.rotation.y = yaw * 0.6;
  // 腿
  const A = 0.8 * Math.min(1, run * 1.2) * (1 + sprint * 0.3);
  const leg = (lg, sh, off, rest, front) => {
    if (!lg) return;
    const sw = Math.sin(ph + off);
    let th = rest + sw * A + crouch * 0.4 + Math.abs(pitch) * 0.3, sn = -rest - Math.max(0, Math.sin(ph + off + 1.0)) * 1.1 * A - crouch * 0.6 - Math.abs(pitch) * 0.4;
    if (airK > 0) { th = lerp(th, up ? 1.0 : 0.35, airK); sn = lerp(sn, up ? -1.7 : -0.5, airK); }
    if (fly > 0) { th = lerp(th, 1.3, fly); sn = lerp(sn, -1.5, fly); }                                        // 飞行：收腿
    if (rear > 0 && front) { th = lerp(th, -0.9 + Math.sin(t * 6 + off) * 0.1, rear); sn = lerp(sn, -0.6, rear); }   // 四足仰立：前腿抬起
    if (down > 0) { th = lerp(th, 0.9 + Math.sin(t * 22 + off) * 0.5, down); sn = lerp(sn, -1.2 + Math.sin(t * 22 + off + 1) * 0.4, down); }  // 倒地蹬腿
    lg.rotation.z = th; sh.rotation.z = sn;
  };
  if (!D.quad) { leg(N.legL, N.shinL, 0, 0.45); leg(N.legR, N.shinR, Math.PI, 0.45); }
  else { leg(N.legFL, N.shinFL, 0, 0.1, true); leg(N.legBR, N.shinBR, 0, 0.1); leg(N.legFR, N.shinFR, Math.PI, 0.1, true); leg(N.legBL, N.shinBL, Math.PI, 0.1); }
  // 尾巴（攻击时甩得更凶）
  const wag = 0.1 + run * 0.16 + (atk >= 0 ? 0.25 : 0);
  for (let i = 0; i < 3; i++) {
    const tl = N["tail" + (i + 1)];
    if (!tl) break;
    tl.rotation.y = Math.sin(t * 4.2 - i * 0.9) * wag * (1 + i * 0.5) - yaw * 0.8 * (1 + i * 0.4);
    tl.rotation.z = 0.1 + crouch * 0.12 - clamp(air, -1, 1) * 0.22 * (i === 0 ? 1 : 0.5) + Math.sin(t * 2.6 + i) * 0.02 + sprint * 0.12 + rear * 0.3 - lunge * 0.15 + fly * 0.15;
  }
  // 翅膀：星辰龙小翼 / 翼龙大翼（飞行扑翼、落地收翼）
  if (N.wingL) {
    let flap, base;
    if (D.wingsBig) { base = 0; flap = fly > 0 ? Math.sin(t * 9) * 0.65 + 0.1 : (airK > 0 ? Math.sin(t * 16) * 0.5 : 0.95 + Math.sin(t * 2) * 0.03); }
    else { base = 0.35; flap = Math.sin(ph * 2) * 0.45 * run + Math.sin(t * 3) * 0.12 + airK * (0.5 + Math.sin(t * 18) * 0.5) + sprint * 0.3; }
    N.wingL.rotation.x = base + flap; N.wingR.rotation.x = -(base + flap);
  }
  // 脖子 / 头 / 下颚 / 眼睛
  N.neck.rotation.z = nb - crouch * 0.35 - lunge * 0.55 - neckUp * 0.95 - rear * 0.75 + roar * 0.5 - breath * 0.45 + Math.sin(t * 2.6) * 0.02 - sprint * 0.3 + pitch * 0.3 - fly * 0.3 + recoil * 0.05;
  if (D.neckSegs) for (let i = 2; i <= D.neckSegs; i++) { const n2 = N["neck" + i]; if (n2) n2.rotation.z = 0.3 + Math.sin(t * 1.4 + i) * 0.04 - neckUp * 0.25 - rear * 0.2 - lunge * 0.25 + roar * 0.15; }
  N.head.rotation.z = hb + lunge * 0.45 + neckUp * 0.25 + rear * 0.15 + roar * 0.25 + breath * 0.5 - crouch * 0.05 + chew * Math.sin(t * 28) * 0.03 + sprint * 0.25 + down * 0.3 - pitch * 0.5 + fly * 0.25;
  N.head.rotation.y = (d.look || 0) + (1 - run) * Math.sin(t * 0.9) * 0.12 + yaw * 1.2;
  const jawO = clamp((d.jaw || 0) + roar * 0.9 + breath * 0.8 + neckUp * 0.9 + rear * 0.85 + (gun && recoil > 0.2 ? 0.2 : 0) + chew * (Math.sin(t * 28) + 1) * 0.18 + down * 0.4, 0, 1);
  N.jaw.rotation.z = -jawO * 0.75;
  N.eyes.scale.y = Math.max(0.08, 1 - (d.blink || 0) * 0.92 - down * 0.6 - rear * 0.5);
  // 手臂 / 武器
  if (N.armL) {
    let aL = 0.6 + Math.sin(ph) * 0.35 * run, aR = 0.6 + Math.sin(ph + Math.PI) * 0.35 * run, wr = null;
    if (atk >= 0 && (wk === "sword" || wk === "hammer")) {
      const windT = wk === "hammer" ? 0.42 : 0.3;
      if (wk === "sword" && combo === 2) {
        // 回旋斩：手臂平伸、剑刃横扫
        aR = -4.7 + Math.sin(atk * Math.PI) * 0.2; aL = -1.0; wr = -Math.PI / 2 - aR;
      } else {
        // 高举过头（身体后仰）再狠狠劈下，另一只手反向甩动保持平衡
        aR = atk < windT ? lerp(0.6, -2.7, easeOut(atk / windT)) : lerp(-2.7, -5.1, easeOut((atk - windT) / (1 - windT)));
        aL = atk < windT ? lerp(0.6, 1.3, atk / windT) : lerp(1.3, -0.7, easeOut((atk - windT) / (1 - windT)));
        wr = lerp(-0.35, Math.PI * 0.95, Math.min(1, atk / windT * 1.1));
      }
    } else if (atk >= 0 && wk === "thunder") { aR = lerp(0.6, -2.4, easeOut(Math.min(1, atk * 2.2))); aL = lerp(0.6, 1.2, Math.min(1, atk * 2)); }
    else if (gun) { aR = -4.55 + recoil * 0.3; aL = -4.45 + recoil * 0.3; wr = -Math.PI / 2 - aR; }   // 双手端枪向前
    else if (breath) { aR = -3.9; aL = -3.9; }                                                           // 喷火：张开双臂
    if (neckUp > 0) { aR = lerp(aR, -2.4, neckUp); aL = lerp(aL, -2.4, neckUp); }
    if (d.hold) aL = lerp(aL, -2.6, d.hold);
    if (roar > 0) { aR = lerp(aR, -2.2, roar); aL = lerp(aL, -2.2, roar); }
    if (rear > 0) { aR = lerp(aR, -2.6, rear); aL = lerp(aL, -2.6, rear); }
    if (airK > 0 && !gun) { aR = lerp(aR, -0.5, airK * 0.7); aL = lerp(aL, -0.5, airK * 0.7); }
    if (sprint > 0 && !gun) { aR = lerp(aR, 1.4, sprint * 0.6); aL = lerp(aL, 1.4, sprint * 0.6); }
    if (fly > 0) { aR = lerp(aR, 1.2, fly); aL = lerp(aL, 1.2, fly); }
    if (down > 0) { aR = lerp(aR, -1.5 + Math.sin(t * 20) * 0.5, down); aL = lerp(aL, -1.5 + Math.cos(t * 20) * 0.5, down); }
    N.armL.rotation.z = aL; N.armR.rotation.z = aR;
    if (N.weapon) N.weapon.rotation.z = wr === null ? -0.35 - (aR - 0.6) : wr;   // 非挥砍时武器保持竖直
  }
}
