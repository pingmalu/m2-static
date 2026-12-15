"use strict";
// =====================================================================
//  恐龙地下城 · 体素地形 / 装饰物 / 建筑 / 道具 / 掉落物模型（不依赖 three.js）
//  坐标约定：游戏 (x, y) 地面平面 → 模型 (x, z)，模型 y 向上
// =====================================================================

/** 各群系地表配色 */
const TERRAIN = [
  { top: ["#6fcf4e", "#66c648", "#78d858", "#5fbf45"], side: "#8a5a33", side2: "#6e4526" },
  { top: ["#f1d48a", "#ebcd80", "#f6dd97", "#e6c87a"], side: "#c9a05a", side2: "#a98040" },
  { top: ["#dfeaf6", "#d4e2f1", "#e9f1fa", "#cbdcee"], side: "#a9c8e2", side2: "#8db2d2" },
  { top: ["#4a3a52", "#42334b", "#53425c", "#3c2f45"], side: "#2a2032", side2: "#1e1726" },
];
const TREE_PALS = [
  { top: "#86e05a", front: "#4fb83d", top2: "#9bee6e", front2: "#5bc546", dot: "#3a9a30", dot2: "#b8f58a" },
  { top: "#b6e04a", front: "#82b832", top2: "#cbee62", front2: "#92c83e", dot: "#6a9a24", dot2: "#e0f58a" },
  { top: "#ffb3d1", front: "#f080ac", top2: "#ffc8de", front2: "#f593ba", dot: "#d95f90", dot2: "#fff0f6" },
  { top: "#ffb347", front: "#e8801f", top2: "#ffc766", front2: "#f09230", dot: "#c96510", dot2: "#ffe0a0" },
];
/** 建筑墙体材质配色 */
const WALL_PAL = {
  stone: { a: "#a8adb5", b: "#8d939c", c: "#c3c8cf", line: "#6b7079" },
  dark: { a: "#5b5f6e", b: "#484c59", c: "#737887", line: "#30333c" },
  wood: { a: "#c58a4e", b: "#a8703a", c: "#dfa868", line: "#70451f" },
  ruin: { a: "#b8a98a", b: "#9b8d70", c: "#d2c4a4", line: "#6e634c" },
};

/** 单个子方块的地形信息：h 高度，k 类型(0 普通 1 水底 2 岩浆底 3 冰面) */
function terrainCell(gx, gy, flats) {
  const wx = gx * SUB + SUB / 2, wy = gy * SUB + SUB / 2;
  const base = terrainH(wx, wy);
  for (const f of flats) {
    if (Math.hypot(wx - f.x, wy - f.y) < f.pr) {
      if (f.type === "pond") return { h: f.gz - 14, k: 1 };
      if (f.type === "lava") return { h: f.gz - 14, k: 2 };
      return { h: f.gz, k: 3 };
    }
  }
  if (base >= 120) return { h: base, k: 0 };
  const b = biomeAtTile(Math.floor(wx / TILE), Math.floor(wy / TILE));
  const r = hash2(gx, gy, world.seed + 5), p = [0.05, 0.03, 0.04, 0.07][b];
  return { h: base + (r < p ? [4, 3, 5, 5][b] : r > 0.99 ? 8 : 0), k: 0 };
}

/** 水面 / 岩浆面四边形列表（仅 position + uv） */
class QuadList {
  constructor() { this.P = []; this.U = []; this.I = []; this.n = 0; }
  get empty() { return this.n === 0; }
  add(x, z, w, d, y) {
    const b = this.n;
    this.P.push(x, y, z + d, x + w, y, z + d, x + w, y, z, x, y, z);
    this.U.push(0, 0, 1, 0, 1, 1, 0, 1);
    this.I.push(b, b + 1, b + 2, b, b + 2, b + 3); this.n += 4;
  }
  build() { return { position: new Float32Array(this.P), uv: new Float32Array(this.U), index: new Uint16Array(this.I) }; }
}

/** 地面小装饰：草丛 / 花 / 卵石 / 雪堆 / 熔岩裂缝 */
function addDecor(S, Gl, b, x, z, rng) {
  const r = rng();
  if (b === B_GRASS) {
    if (r < 0.55) { const c = rng() < 0.5 ? "#4aa337" : "#8ee06a"; S.box(x, 3.5, z, 3, 7, 3, c); S.box(x + 4, 2.5, z + 1, 3, 5, 3, c); S.box(x - 4, 3, z - 2, 3, 6, 3, c); }
    else if (r < 0.66) { const fc = ["#ff6b9d", "#ffffff", "#ffd43b", "#b197fc", "#ff8787"][Math.floor(rng() * 5)]; S.box(x, 3, z, 1.6, 6, 1.6, "#4aa337"); S.box(x, 7, z, 5, 2, 5, fc); S.box(x, 8.5, z, 2.2, 1.5, 2.2, "#ffe066"); }
    else if (r < 0.74) S.box(x, 2, z, 7, 4, 6, "#9aa3ad", { j: 0.1 });
  } else if (b === B_DESERT) {
    if (r < 0.3) { S.box(x, 3, z, 2.5, 6, 2.5, "#c9b36a"); S.box(x + 3, 2.5, z + 2, 2.5, 5, 2.5, "#d8c27a"); }
    else if (r < 0.4) S.box(x, 2.5, z, 9, 5, 7, "#c9a15a", { j: 0.1 });
    else if (r < 0.45) S.box(x, 1.5, z, 12, 3, 3, "#f4efe0");
  } else if (b === B_SNOW) {
    if (r < 0.35) S.box(x, 2.5, z, 10, 5, 9, "#ffffff", { j: 0.04 });
    else if (r < 0.45) S.box(x, 4, z, 3, 8, 3, "#bfe6ff", { ry: 0.5 });
    else if (r < 0.52) S.box(x, 3, z, 3, 6, 3, "#9fb6a0");
  } else {
    if (r < 0.3) Gl.box(x, 0.8, z, 14 + rng() * 10, 1.4, 3, "#ff7a2e", { ry: rng() * 3 });
    else if (r < 0.5) S.box(x, 2.5, z, 8, 5, 7, "#2a2032", { j: 0.1 });
    else if (r < 0.56) Gl.box(x, 2, z, 3, 4, 3, "#ffd15c");
  }
}

/** 合并进区块静态网格的装饰物（S/Gl 已设置 y 偏移为物体地面高度） */
function addProp(S, Gl, o, anims, lights) {
  const x = o.x, z = o.y, t = o.type, sd = o.seed, gz = o.gz || 0;
  switch (t) {
    case "tree": {
      const P = TREE_PALS[o.v];
      S.box(x, 27, z, 16, 54, 16, "#8d5a2c", { j: 0.06 });
      S.box(x, 3, z, 20, 6, 20, "#6e4420");
      S.box(x - 4, 32, z + 6, 7, 20, 7, "#7a4b22", { rz: 0.5 });   // 侧枝
      S.box(x, 62, z, 46, 30, 44, P.front, { j: 0.05 });
      for (let k = 0; k < 7; k++) {
        const a = k / 7 * TAU + hash2(sd, k, 1) * 0.6, rr = 20 + hash2(sd, k, 2) * 8, yy = 56 + hash2(sd, k, 3) * 26, s2 = 24 + hash2(sd, k, 4) * 12;
        S.box(x + Math.cos(a) * rr, yy, z + Math.sin(a) * rr * 0.9, s2, s2 * 0.9, s2, k % 2 ? P.front : P.front2, { j: 0.06 });
      }
      S.box(x + 4, 90, z - 2, 34, 22, 32, P.top, { j: 0.05 });
      S.box(x - 6, 104, z + 4, 20, 16, 20, P.top2, { j: 0.05 });
      for (let k = 0; k < 6; k++) {
        const a = hash2(sd, k, 6) * TAU, rr = 26 + hash2(sd, k, 7) * 10, yy = 60 + hash2(sd, k, 8) * 44, s2 = 9 + hash2(sd, k, 9) * 6;
        S.box(x + Math.cos(a) * rr, yy, z + Math.sin(a) * rr * 0.9, s2, s2, s2, P.dot2, { j: 0.08 });
      }
      if (o.v === 1) for (let k = 0; k < 5; k++) S.box(x + (hash2(sd, k, 6) - 0.5) * 60, 50 + hash2(sd, k, 7) * 40, z + 20 + (hash2(sd, k, 8) - 0.5) * 50, 4, 4, 4, "#ff4d4d");
      break;
    }
    case "pine": {
      S.box(x, 16, z, 12, 32, 12, "#7e5127", { j: 0.05 });
      for (const [w, h, y] of [[72, 22, 20], [54, 22, 44], [36, 24, 66], [18, 16, 88]]) {
        S.box(x, y + h / 2, z, w, h, w * 0.9, "#2f9e78", { j: 0.05 });
        S.box(x, y + h + 2.5, z, w + 2, 5, w * 0.9 + 2, "#f4fbff");
      }
      break;
    }
    case "cactus": {
      const c1 = "#4fb85a", c2 = "#3f9c4a";
      S.box(x, 42, z, 18, 84, 18, c1, { j: 0.04 });
      for (let k = 0; k < 3; k++) S.box(x + (k - 1) * 6, 42, z + 9.2, 2, 80, 1, c2);
      if (o.v % 2 === 0) { S.box(x - 18, 34, z, 20, 9, 11, c1); S.box(x - 26, 46, z, 9, 30, 11, c1); }
      if (o.v >= 1) { S.box(x + 18, 48, z, 20, 9, 11, c1); S.box(x + 26, 58, z, 9, 26, 11, c1); }
      S.box(x, 87, z, 7, 5, 7, "#ff6b9d"); S.box(x, 91, z, 3.5, 3, 3.5, "#ffe066");
      break;
    }
    case "rock": case "iceRock": {
      const ice = t === "iceRock", des = biomeAt(o.x, o.y) === B_DESERT;
      const top = ice ? "#e4f6ff" : des ? "#e0c590" : "#b9c0c9", fr = ice ? "#9fd8f5" : des ? "#c4a86a" : "#949ca8", h = o.h - 4;
      S.box(x, h / 2, z, 56, h, 46, fr, { j: 0.06 });
      S.box(x - 12, h + 6, z - 5, 30, 12, 26, top, { j: 0.05 });
      S.box(x + 14, h + 3, z + 8, 18, 6, 16, top, { j: 0.05 });
      for (let k = 0; k < 4; k++) S.box(x + (hash2(sd, k, 1) - 0.5) * 50, 6 + hash2(sd, k, 2) * (h - 8), z + 23.5, 5, 5, 1, darken(fr, 0.25));
      break;
    }
    case "obsidian": {
      S.box(x, 38, z, 34, 76, 34, "#2d2438", { j: 0.05 }); S.box(x, 86, z, 24, 20, 24, "#3b2f4b", { j: 0.05 });
      for (let k = 0; k < 3; k++) Gl.box(x - 8 + k * 6, 20 + k * 18, z + 17.4, 2, 14, 0.8, "#ff8a2e");
      Gl.box(x + 17.4, 44, z - 4, 0.8, 18, 2, "#ff8a2e");
      lights.push({ x, y: gz + 50, z, col: "#ff7a2e", i: 0.5, d: 220 });
      break;
    }
    case "charTree": {
      S.box(x, 36, z, 18, 72, 18, "#2f2530", { j: 0.05 });
      S.box(x - 18, 46, z, 26, 7, 8, "#2f2530", { rz: 0.35 }); S.box(x + 16, 62, z, 24, 7, 8, "#2f2530", { rz: -0.4 });
      Gl.box(x - 4, 44, z + 9.2, 2.5, 18, 0.8, "#ff6a1f"); Gl.box(x + 4, 28, z + 9.2, 2.5, 12, 0.8, "#ffa23b");
      break;
    }
    case "crystal": {
      const c = ["#7df9ff", "#ff7bd5", "#b388ff"][o.v % 3];
      S.box(x, 4, z, 40, 8, 36, "#4a3a56", { j: 0.06 });
      Gl.box(x, 34, z, 12, 64, 12, c, { ry: 0.6, rz: 0.08 });
      Gl.box(x - 14, 20, z + 6, 9, 36, 9, darken(c, 0.15), { ry: 0.3, rz: -0.3 });
      Gl.box(x + 13, 24, z - 6, 9, 42, 9, lighten(c, 0.2), { ry: 1.1, rz: 0.3 });
      lights.push({ x, y: gz + 40, z, col: c, i: 0.9, d: 260 });
      break;
    }
    case "pillar": {
      S.box(x, 4, z, 50, 8, 50, "#e2c680", { j: 0.04 });
      S.box(x, 50, z, 40, 92, 40, "#d6b872", { j: 0.05 });
      S.box(x, 98, z, 52, 12, 52, "#f4dfa8", { j: 0.04 });
      for (let k = 0; k < 4; k++) S.box(x - 12 + k * 8, 50, z + 20.3, 3, 70, 1, "#bf9f5a");
      break;
    }
    case "bush": {
      const snow = biomeAt(o.x, o.y) === B_SNOW, cols = snow ? ["#e8f4ff", "#c8e2f5", "#ffffff"] : ["#3fa83a", "#58c04a", "#7ed96a"];
      S.box(x - 12, 11, z + 4, 26, 22, 24, cols[0], { j: 0.05 }); S.box(x + 12, 10, z - 4, 24, 20, 22, cols[0], { j: 0.05 });
      S.box(x, 17, z, 28, 24, 26, cols[1], { j: 0.05 }); S.box(x - 4, 30, z + 2, 14, 10, 14, cols[2]);
      if (!snow && o.v === 1) { S.box(x - 8, 20, z + 13.5, 4, 4, 2, "#ff4d6d"); S.box(x + 9, 16, z + 12, 4, 4, 2, "#ff4d6d"); }
      break;
    }
    case "mushroom": {
      S.box(x, 6, z, 5, 12, 5, "#f6efe0");
      S.box(x, 14, z, 24, 8, 22, o.v % 2 ? "#ff5d5d" : "#ff9f1c", { j: 0.04 });
      S.box(x - 6, 18.5, z - 4, 4, 1.5, 4, "#ffffff"); S.box(x + 5, 18.5, z + 3, 4, 1.5, 4, "#ffffff");
      break;
    }
    case "bones": {
      S.box(x, 2, z, 50, 4, 5, "#f4efe0", { ry: 0.15 });
      for (let k = -2; k <= 2; k++) S.box(x + k * 9, 3, z - 8, 4, 3, 16, "#f4efe0", { rz: 0.1 });
      S.box(x + 32, 6, z - 4, 16, 12, 14, "#f4efe0"); S.box(x + 36, 7, z + 3.2, 3, 3, 1, "#3a2a2a"); S.box(x + 30, 7, z + 3.2, 3, 3, 1, "#3a2a2a");
      break;
    }
    case "bonfire": {
      S.box(x, 3.5, z, 40, 7, 8, "#6b4a2b", { ry: 0.5 }); S.box(x, 3.5, z, 40, 7, 8, "#8a5f36", { ry: -0.6 });
      for (let k = 0; k < 7; k++) { const a = k / 7 * TAU; S.box(x + Math.cos(a) * 24, 3, z + Math.sin(a) * 22, 7, 6, 7, k % 2 ? "#8b94a0" : "#6f7883", { j: 0.1 }); }
      anims.push({ kind: "flame", x, y: gz + 8, z, seed: sd });
      lights.push({ x, y: gz + 36, z, col: "#ff9a3c", i: 1.5, d: 340, flicker: true });
      break;
    }
    case "lamp": {
      S.box(x, 3, z, 12, 6, 12, "#3b3f4a"); S.box(x, 40, z, 4, 76, 4, "#4a4f5c");
      S.box(x, 82, z, 14, 12, 14, "#2f333c"); Gl.box(x, 80, z, 9, 8, 9, "#ffd27a"); S.box(x, 90, z, 10, 3, 10, "#2f333c");
      lights.push({ x, y: gz + 82, z, col: "#ffc86a", i: 0.45, d: 240, flicker: true });
      break;
    }
    case "fence": {
      const a = (o.v % 2) * Math.PI / 2;
      for (let k = -1; k <= 1; k++) S.box(x + Math.cos(a) * k * 26, 14, z + Math.sin(a) * k * 26, 6, 28, 6, "#9a6a3a", { ry: -a });
      S.box(x, 10, z, 60, 4, 4, "#b8824a", { ry: -a }); S.box(x, 22, z, 60, 4, 4, "#b8824a", { ry: -a });
      break;
    }
    case "well": {
      S.box(x, 10, z, 50, 20, 50, "#8f959e", { j: 0.07 }); S.box(x, 12, z, 32, 20, 32, "#1d2a44");
      for (const sd2 of [-1, 1]) S.box(x + sd2 * 20, 42, z, 5, 48, 5, "#8a5a2c");
      S.box(x, 68, z, 60, 6, 40, "#6b4423"); S.box(x, 74, z, 48, 6, 30, "#8a5a2c");
      S.box(x, 48, z, 36, 3, 3, "#5a4a3a"); S.box(x, 36, z, 10, 10, 10, "#a8713a");
      break;
    }
    case "statue": {
      S.box(x, 6, z, 46, 12, 46, "#b5b9c2", { j: 0.05 }); S.box(x, 16, z, 34, 8, 34, "#c9ccd4");
      S.box(x, 44, z, 20, 48, 20, "#c0c4cc", { j: 0.05 });
      S.box(x + 12, 74, z, 26, 14, 14, "#c0c4cc"); S.box(x + 24, 72, z, 10, 8, 10, "#c0c4cc");
      S.box(x - 10, 58, z, 20, 12, 10, "#b5b9c2", { rz: 0.4 });
      for (const sd2 of [-1, 1]) S.box(x + 18, 78, z + sd2 * 5, 3, 3, 1.4, "#ffd166");
      break;
    }
    case "wall": {
      const P = WALL_PAL[o.wkind], vh = o.vh, c = o.corner ? P.c : (o.seed % 3 === 0 ? P.b : P.a);
      S.box(x, vh / 2, z, 32, vh, 32, c, { j: 0.05 });
      // 砖缝 / 木板纹理
      for (let r = 1; r < vh / 16; r++) {
        const off = (r % 2) * 8;
        S.box(x - 8 + off, r * 16, z + 16.3, 1.2, 1, 12, P.line); S.box(x + 8 + off, r * 16, z + 16.3, 1.2, 1, 12, P.line);
        S.box(x - 8 + off, r * 16, z - 16.3, 1.2, 1, 12, P.line); S.box(x + 8 + off, r * 16, z - 16.3, 1.2, 1, 12, P.line);
        S.box(x, r * 16, z, 32.6, 1, 32.6, P.line);
      }
      if (o.win) { Gl.box(x, vh * 0.62, z, 14, 12, 33, "#ffd98a"); Gl.box(x, vh * 0.62, z, 33, 12, 14, "#ffd98a"); S.box(x, vh * 0.62, z, 2.4, 13, 34, P.line); S.box(x, vh * 0.62, z, 34, 13, 2.4, P.line); }
      if (o.wkind === "ruin") { S.box(x + 6, vh + 4, z - 4, 12, 8, 12, P.b, { j: 0.05 }); if (o.seed % 2) S.box(x - 8, vh + 3, z + 6, 8, 6, 8, "#4aa337"); }
      break;
    }
    case "counter": {
      S.box(x, 14, z, 30, 28, 24, "#9a6a3a", { j: 0.05 }); S.box(x, 29, z, 34, 3, 28, "#d9a660");
      S.box(x, 14, z + 12.5, 24, 16, 1, "#7a4e26");
      const f = o.food ? o.food[o.seed % o.food.length] : "bread";
      const col = { bread: "#e0a050", cake: "#ffd1e8", cookie: "#c98a4a", meat: "#b8602a", hotdog: "#e5553a", candy: "#ff7fd0", apple: "#ff4d4d" }[f] || "#fff";
      for (let k = -1; k <= 1; k++) { S.box(x + k * 9, 34, z, 7, 6, 7, col); Gl.box(x + k * 9, 38, z, 3, 2, 3, lighten(col, 0.5)); }
      break;
    }
  }
}

/** 店铺招牌（挂在正门上方，含食物图标），加入区块网格 */
function addSign(S, Gl, b, lights) {
  const x = b.x, z = b.y + b.fd / 2 + 2, y = b.wallH + 10;
  S.box(x, y, z, 70, 22, 4, "#3a2a22"); S.box(x, y, z + 1, 64, 16, 3, b.sign);
  for (const sd of [-1, 1]) S.box(x + sd * 30, y - 16, z, 3, 12, 3, "#3a2a22");
  if (b.kind === "bakery") { S.box(x, y, z + 3.5, 24, 9, 3, "#e0a050"); S.box(x, y + 3, z + 4, 20, 3, 3, "#f3c37a"); }
  else if (b.kind === "snack") { S.box(x, y, z + 3.5, 26, 7, 3, "#fff4d6"); S.box(x, y + 1, z + 4.5, 24, 4, 2.5, "#e5553a"); }
  else { Gl.box(x - 6, y + 1, z + 3.5, 9, 9, 3, "#ff7fd0"); Gl.box(x + 6, y - 1, z + 3.5, 8, 8, 3, "#7df9ff"); S.box(x - 6, y - 7, z + 3.5, 2, 8, 2, "#ffffff"); }
  for (let k = -2; k <= 2; k++) Gl.box(x + k * 14, y + 9.5, z + 2, 3, 3, 3, k % 2 ? "#ffe066" : "#ffffff");
  lights.push({ x, y: b.gz + y + 6, z: z + 24, col: b.sign, i: 0.5, d: 260 });
}

/**
 * 构建一个区块的全部静态几何：
 * solid（受光实体）/ glow（自发光）/ water / lava（四边形）/ anims（火焰等动画）/ lights（点光候选）
 */
function buildChunkGeo(ch) {
  const S = new VoxBuilder(), Gl = new VoxBuilder(), WQ = new QuadList(), LQ = new QuadList();
  const anims = [], lights = [];
  const N = CHT * SPT, gx0 = ch.cx * N, gy0 = ch.cy * N;
  // 收集 3×3 邻域的平面区域（水池/岩浆/冰面），用于凹陷判定（池子可能跨越区块边界）
  const flats = [];
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const c2 = world.chunks.get(chunkKey(ch.cx + dx, ch.cy + dy));
    if (!c2) continue;
    for (const o of c2.objs) if (o.flat && o.pr) { flats.push(o); if (o.type === "lava" && c2 === ch) lights.push({ x: o.x, y: o.gz + 10, z: o.y, col: "#ff6a2a", i: 1.1, d: 300 }); }
  }
  // 高度场（含一圈邻居，用于边缘侧面）
  const NN = N + 2, Hs = new Float32Array(NN * NN), Ks = new Uint8Array(NN * NN);
  for (let j = -1; j <= N; j++) for (let i = -1; i <= N; i++) { const r = terrainCell(gx0 + i, gy0 + j, flats), id = (j + 1) * NN + (i + 1); Hs[id] = r.h; Ks[id] = r.k; }
  const Hat = (i, j) => Hs[(j + 1) * NN + (i + 1)], Kat = (i, j) => Ks[(j + 1) * NN + (i + 1)];
  // 顶面 + 侧面
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const h = Hat(i, j), k = Kat(i, j), gx = gx0 + i, gy = gy0 + j, wx = gx * SUB, wz = gy * SUB;
    const b = biomeAtTile(Math.floor((wx + 1) / TILE), Math.floor((wz + 1) / TILE)), T = TERRAIN[b];
    let top;
    if (k === 1) top = hash2(gx, gy, 9) < 0.5 ? "#d6c58d" : "#cbb87e";
    else if (k === 2) top = "#2a1818";
    else if (k === 3) top = hash2(gx, gy, 9) < 0.3 ? "#c4e6fa" : "#a9d8f5";
    else if (h >= WALL_H_OUT - 1) top = darken(T.side2, 0.3);
    else top = T.top[Math.floor(hash2(gx, gy, 3) * 4)];
    const sh = 1 + (hash2(gx, gy, 4) - 0.5) * 0.06;
    S.quad([wx, h, wz + SUB], [wx + SUB, h, wz + SUB], [wx + SUB, h, wz], [wx, h, wz], [0, 1, 0], top, sh);
    // 四个方向：邻居更低 → 画侧面（高差大的用深色，形成悬崖）
    const drop = Math.max(h - Hat(i, j + 1), h - Hat(i, j - 1), h - Hat(i + 1, j), h - Hat(i - 1, j));
    const side = drop > 40 ? T.side2 : T.side;
    let nh = Hat(i, j + 1); if (nh < h) S.quad([wx, nh, wz + SUB], [wx + SUB, nh, wz + SUB], [wx + SUB, h, wz + SUB], [wx, h, wz + SUB], [0, 0, 1], side, 0.95 * sh);
    nh = Hat(i, j - 1); if (nh < h) S.quad([wx + SUB, nh, wz], [wx, nh, wz], [wx, h, wz], [wx + SUB, h, wz], [0, 0, -1], side, 0.8 * sh);
    nh = Hat(i + 1, j); if (nh < h) S.quad([wx + SUB, nh, wz + SUB], [wx + SUB, nh, wz], [wx + SUB, h, wz], [wx + SUB, h, wz + SUB], [1, 0, 0], side, 0.9 * sh);
    nh = Hat(i - 1, j); if (nh < h) S.quad([wx, nh, wz], [wx, nh, wz + SUB], [wx, h, wz + SUB], [wx, h, wz], [-1, 0, 0], side, 0.82 * sh);
    if (k === 1) WQ.add(wx, wz, SUB, SUB, h + 8);
    else if (k === 2) LQ.add(wx, wz, SUB, SUB, h + 9);
  }
  // 地面小装饰
  const rng = mulberry32((hash2(ch.cx, ch.cy, world.seed + 77) * 4294967296) | 0);
  for (let ty = 0; ty < CHT; ty++) for (let tx = 0; tx < CHT; tx++) {
    const r0 = rng(), px = (gx0 + tx * SPT) * SUB + 6 + rng() * (TILE - 12), pz = (gy0 + ty * SPT) * SUB + 6 + rng() * (TILE - 12);
    if (r0 > 0.62) continue;
    const ci = Math.floor((px - gx0 * SUB) / SUB), cj = Math.floor((pz - gy0 * SUB) / SUB);
    if (Kat(ci, cj) !== 0) continue;
    const gz = terrainH(px, pz);
    if (gz >= 120 || LV.blds.some(b => insideBld(b, px, pz, 10))) continue;
    S.offset(0, gz, 0); Gl.offset(0, gz, 0);
    addDecor(S, Gl, biomeAtTile(Math.floor(px / TILE), Math.floor(pz / TILE)), px, pz, rng);
  }
  // 静态物体（可破坏箱桶与宝箱单独成网格，便于移除；墙体并入区块网格，破坏后重建区块）
  for (const o of ch.objs) {
    if (o.dead || o.type === "crate" || o.type === "barrel" || o.type === "chest" || (o.flat && o.type !== "bones")) continue;
    S.offset(0, o.gz, 0); Gl.offset(0, o.gz, 0);
    addProp(S, Gl, o, anims, lights);
  }
  // 店铺招牌（归属于建筑中心所在区块）
  for (const b of LV.blds) {
    if (!b.sign || b.collapsed) continue;
    const c2 = chunkOf(b.x, b.y);
    if (c2 !== ch) continue;
    S.offset(0, b.gz, 0); Gl.offset(0, b.gz, 0);
    addSign(S, Gl, b, lights);
  }
  S.offset(0, 0, 0); Gl.offset(0, 0, 0);
  return { solid: S.build(), glow: Gl.empty ? null : Gl.build(), water: WQ.empty ? null : WQ.build(), lava: LQ.empty ? null : LQ.build(), anims, lights };
}

/** 建筑屋顶（独立网格，可淡出 / 坍塌移除），原点为建筑中心地面 */
function roofGeo(b) {
  const S = new VoxBuilder(), Gl = new VoxBuilder();
  const W = b.fw + 12, D = b.fd + 12, H = b.wallH;
  if (b.roof === "pitch") {
    const tile = b.kind === "house" ? "#b5453a" : "#7b8794", tile2 = lighten(tile, 0.18);
    const n = Math.ceil(D / 24);
    for (let k = 0; k < n; k++) {
      const dd = D - k * 24;
      if (dd < 16) break;
      S.box(0, H + 1 + k * 11 + 5, 0, W + 4, 10, dd, k % 2 ? tile : tile2, { j: 0.04 });
    }
    S.box(0, H + 1 + n * 11 + 4, 0, W + 8, 8, 14, darken(tile, 0.3));
    S.box(W * 0.28, H + 14 + n * 11, D * 0.1, 12, 26, 12, "#8d939c");  // 烟囱
    Gl.box(W * 0.28, H + 28 + n * 11, D * 0.1, 8, 4, 8, "#ff9a3c");
  } else if (b.roof === "cone") {
    for (let k = 0; k < 4; k++) S.box(0, H + 6 + k * 10, 0, W + 8 - k * 22, 10, D + 8 - k * 22, k % 2 ? "#3b3f4c" : "#4d5261");
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) S.box(sx * (W / 2 - 4), H + 8, sz * (D / 2 - 4), 14, 16, 14, "#5b5f6e");  // 垛口
    S.box(0, H + 56, 0, 4, 34, 4, "#5a3a1a"); Gl.box(8, H + 66, 0, 16, 10, 1.5, "#ff4d4d");                     // 旗帜
  } else {
    S.box(0, H + 4, 0, W + 6, 8, D + 6, "#6b4a2b", { j: 0.05 });
    S.box(0, H + 9, 0, W, 2, D, "#8a5f36");
    // 门前遮阳篷
    const aw = b.sign || "#ff6b4a";
    for (let k = 0; k < 6; k++) S.box(-30 + k * 12, H - 6, D / 2 + 14, 12, 3, 30, k % 2 ? aw : "#ffffff", { rz: 0 });
    for (const sd of [-1, 1]) S.box(sd * 34, H - 24, D / 2 + 26, 3, 36, 3, "#5a3a1a");
    for (let k = -2; k <= 2; k++) Gl.box(k * 16, H + 12, D / 2 - 2, 4, 4, 4, k % 2 ? "#ffe066" : "#7df9ff");
  }
  return { solid: S.build(), glow: Gl.empty ? null : Gl.build() };
}

// =====================================================================
//  独立网格模型（带缓存）：可破坏物 / 宝箱 / 基座 / 掉落物 / 弹射物 / 恐龙蛋 / 传送门
// =====================================================================
const _propCache = new Map();
function propGeo(type, v) {
  const key = type + "|" + (v || 0);
  let g = _propCache.get(key);
  if (g) return g;
  const S = new VoxBuilder(), Gl = new VoxBuilder();
  if (type === "crate") {
    S.box(0, 20, 0, 36, 40, 36, "#d9a660", { j: 0.05 });
    for (const [x, z] of [[-17, -17], [17, -17], [17, 17], [-17, 17]]) S.box(x, 20, z, 4, 41, 4, "#8d5d26");
    for (const sd of [-1, 1]) {
      S.box(0, 40.5, sd * 17, 36, 1.5, 4, "#8d5d26"); S.box(sd * 17, 40.5, 0, 4, 1.5, 36, "#8d5d26");
      S.box(0, 20, sd * 18.3, 34, 4, 1, "#a8742f", { rz: 0.78 }); S.box(0, 20, sd * 18.3, 34, 4, 1, "#a8742f", { rz: -0.78 });
      S.box(sd * 18.3, 20, 0, 34, 4, 1, "#a8742f", { rz: 0.78, ry: 1.5708 }); S.box(sd * 18.3, 20, 0, 34, 4, 1, "#a8742f", { rz: -0.78, ry: 1.5708 });
    }
  } else if (type === "barrel") {
    S.box(0, 23, 0, 30, 46, 30, "#b5703a", { j: 0.05 });
    S.box(0, 23, 0, 31, 44, 10, "#cf8a4c"); S.box(0, 23, 0, 10, 44, 31, "#cf8a4c");
    S.box(0, 10, 0, 32, 5, 32, "#6b7280"); S.box(0, 36, 0, 32, 5, 32, "#6b7280");
    S.box(0, 46.5, 0, 26, 1.5, 26, "#d9a066");
  } else if (type === "chest") {
    S.box(0, 11, 0, 46, 22, 30, "#b3702a", { j: 0.04 }); S.box(0, 28, 0, 46, 12, 30, "#d9954a", { j: 0.04 });
    for (const x of [-15, 15]) S.box(x, 17, 0, 6, 35, 31.5, "#ffd43b");
    S.box(0, 22, 15.6, 8, 9, 1.5, "#ffd43b"); Gl.box(0, 22, 16.4, 4, 4, 0.8, "#fff3a0");
  } else if (type === "pedestal") {
    S.box(0, 5, 0, 76, 10, 76, "#7f8793", { j: 0.06 });
    S.box(0, 13, 0, 62, 6, 62, "#b9c0c9", { j: 0.05 });
    for (const [x, z] of [[-30, -30], [30, -30], [30, 30], [-30, 30]]) S.box(x, 8, z, 10, 16, 10, "#ffd43b");
  } else if (type === "acid") {
    S.box(0, 0, 0, 10, 10, 10, "#2d5a12", { ry: 0.6 }); Gl.box(0, 0, 0, 7, 7, 7, "#9be34a", { ry: 0.78, rz: 0.78 });
  } else if (type === "orb") {
    Gl.box(0, 0, 0, 10, 10, 10, "#8ff0ff", { ry: 0.78, rz: 0.78 }); Gl.box(0, 0, 0, 5, 5, 5, "#ffffff");
  } else if (type === "laser") {
    Gl.box(0, 0, 0, 22, 5, 5, "#ff4d6d"); Gl.box(0, 0, 0, 14, 2.5, 2.5, "#ffffff");
  } else if (type === "wind") {
    // 风神翼龙风刃：横向展开的淡青色薄刃 + 白芯（绕前进轴旋转）
    Gl.box(0, 0, 0, 8, 3, 30, "#bfe8ff", { rz: 0.5 }); Gl.box(0, 0, 0, 8, 3, 30, "#dff4ff", { rz: -0.5 }); Gl.box(0, 0, 0, 12, 5, 5, "#ffffff");
  } else if (type === "bullet") {
    // 机枪曳光弹：拉长的亮黄弹体 + 白芯
    Gl.box(0, 0, 0, 18, 3.2, 3.2, "#ffd25a"); Gl.box(2, 0, 0, 10, 1.8, 1.8, "#ffffff"); Gl.box(-10, 0, 0, 6, 2.2, 2.2, "#ff8a2e");
  } else if (type === "star") {
    Gl.box(0, 0, 0, 5, 5, 5, "#ffe14d", { ry: 0.78, rz: 0.78 });
  } else if (type === "portal") {
    // 石质基座 + 两侧符文柱
    S.box(0, 4, 0, 150, 8, 150, "#5c5470", { j: 0.06 }); S.box(0, 10, 0, 120, 6, 120, "#8a80a8", { j: 0.05 });
    for (const sd of [-1, 1]) {
      S.box(sd * 56, 56, 0, 16, 96, 16, "#4a4160", { j: 0.05 });
      for (let k = 0; k < 4; k++) Gl.box(sd * 56, 24 + k * 20, sd * 8.5, 6, 8, 1, k % 2 ? "#9ff0ff" : "#c58bff");
      S.box(sd * 56, 108, 0, 22, 8, 22, "#6a5f85");
    }
    S.box(0, 116, 0, 128, 10, 14, "#4a4160"); Gl.box(0, 116, 0, 90, 4, 6, "#9ff0ff");
  }
  g = { solid: S.empty ? null : S.build(), glow: Gl.empty ? null : Gl.build() };
  _propCache.set(key, g);
  return g;
}

/** 掉落物的独立模型（原点为模型中心） */
function buildItemModel(S, Gl, it) {
  const m = MATS[it.rar];
  if (it.slot === "weapon") { S.offset(0, -20, 0); Gl.offset(0, -20, 0); buildWeapon(S, Gl, it.kind, it.rar); S.offset(0, 0, 0); Gl.offset(0, 0, 0); }
  else if (it.slot === "helmet") {
    S.box(0, 0, 0, 18, 8, 18, m.main, { j: 0.04 }); S.box(0, -5, 0, 20, 2.5, 20, m.dark); S.box(0, 4.5, 0, 18, 1.6, 3, m.trim);
    if (it.rar >= 1) S.box(9.5, -3, 0, 2, 7, 3, m.trim);
    if (it.rar >= 2) for (const sd of [-1, 1]) S.box(-2, 6, sd * 10, 3, 10, 3, m.trim);
    if (it.rar >= 3) { S.box(0, 9, 0, 3, 8, 3, "#ffffff"); Gl.box(0, 2, 9.5, 3, 3, 1.4, "#ff3b5c"); }
  } else if (it.slot === "armor") {
    S.box(0, 0, 0, 16, 16, 10, m.main, { j: 0.04 }); S.box(0, 0, 0, 6, 17, 11, m.trim); S.box(0, -2, 0, 17, 3, 11, m.dark);
    if (it.rar >= 2) for (const sd of [-1, 1]) S.box(sd * 9, 6, 0, 6, 5, 11, m.main);
    if (it.rar >= 3) Gl.box(0, 3, 5.8, 3.5, 3.5, 1.4, "#fff6c0");
  } else {
    S.box(0, 6, 0, 14, 1.6, 1.6, "#ffe08a"); S.box(-7, 3, 0, 1.6, 6, 1.6, "#ffe08a", { rz: -0.3 }); S.box(7, 3, 0, 1.6, 6, 1.6, "#ffe08a", { rz: 0.3 });
    Gl.box(0, -1, 0, 6, 6, 6, CHARM_COL[it.kind] || "#fff", { ry: 0.78, rz: 0.78 });
  }
}
function foodGeo(S, Gl, f) {
  if (f === "apple" || f === "goldApple") {
    const B = f === "goldApple" ? Gl : S;
    B.box(0, 0, 0, 14, 13, 14, f === "goldApple" ? "#ffd43b" : "#ff4d4d", { j: 0.04 });
    S.box(0, 8, 0, 2, 5, 2, "#6b4423"); S.box(3, 9, 0, 6, 1.6, 4, "#5fd04a", { ry: 0.4 }); S.box(-4, 3, 7.2, 3, 3, 0.6, "#ffffff");
  } else if (f === "bread") {
    S.box(0, 0, 0, 26, 12, 16, "#e0a050", { j: 0.05 }); S.box(0, 5, 0, 22, 4, 12, "#f3c37a");
    for (const x of [-7, 0, 7]) S.box(x, 7.5, 0, 2, 1.5, 10, "#b8742e");
  } else if (f === "meat") {
    S.box(-3, 0, 0, 20, 14, 16, "#b8602a", { j: 0.05 }); S.box(-5, 4, 0, 12, 8, 17, "#e08a45");
    S.box(11, 0, 0, 10, 4, 4, "#fff4d6"); S.box(17, 0, 0, 5, 7, 7, "#fff4d6");
  } else if (f === "cake") {
    S.box(0, -3, 0, 22, 8, 22, "#f6d9b0"); S.box(0, 2, 0, 23, 3, 23, "#ffd1e8"); S.box(0, 6, 0, 14, 6, 14, "#f6d9b0"); S.box(0, 10, 0, 15, 2.5, 15, "#ffd1e8");
    S.box(0, 13, 0, 4, 4, 4, "#ff4d6d"); Gl.box(0, 17, 0, 1.6, 5, 1.6, "#ffe066");
  } else if (f === "hotdog") {
    S.box(0, 0, 0, 28, 10, 12, "#f2c27a", { j: 0.04 }); S.box(0, 5, 0, 26, 5, 6, "#e5553a"); Gl.box(0, 8, 0, 20, 1.6, 2, "#ffd43b");
  } else if (f === "candy") {
    Gl.box(0, 0, 0, 12, 12, 12, "#ff7fd0", { ry: 0.78, rz: 0.78 }); S.box(-11, 0, 0, 7, 7, 7, "#ffffff", { ry: 0.5 }); S.box(11, 0, 0, 7, 7, 7, "#ffffff", { ry: 0.5 });
  } else if (f === "cookie") {
    S.box(0, 0, 0, 18, 5, 18, "#c98a4a", { j: 0.05 }); for (const [x, z] of [[-5, -4], [4, 5], [5, -5], [-4, 3]]) S.box(x, 3, z, 3, 2, 3, "#4a2a1a");
  }
}
function pickupGeo(pk) {
  const kind = pk.kind;
  const key = kind === "coin" ? "coin" : kind === "food" ? "food:" + pk.data : kind === "buff" ? "buff:" + pk.data : kind === "xpgem" ? "xpgem:" + pk.data : kind === "form" ? "form:" + pk.data : kind === "egg" ? "egg:" + pk.data : "item:" + pk.data.slot + ":" + pk.data.kind + ":" + pk.data.rar;
  let g = _propCache.get("pk|" + key);
  if (g) return g;
  const S = new VoxBuilder(), Gl = new VoxBuilder();
  if (kind === "coin") { S.box(0, 0, 0, 7, 7, 7, "#3ee07a", { ry: 0.78, rz: 0.78 }); Gl.box(0, 0, 0, 3.6, 3.6, 3.6, "#b6ffd0", { ry: 0.78, rz: 0.78 }); }
  else if (kind === "food") foodGeo(S, Gl, pk.data);
  else if (kind === "buff") { Gl.box(0, 0, 0, 11, 11, 11, BUFFS[pk.data].color, { ry: 0.78, rz: 0.6 }); Gl.box(0, 0, 0, 5, 5, 5, "#ffffff", { ry: 0.3 }); }
  else if (kind === "xpgem") {
    const s = 10 + pk.data * 3, c = ["#ffe14d", "#ffb02e", "#ff6bd6"][pk.data - 1] || "#ffe14d";
    Gl.box(0, 0, 0, s, s * 1.5, s, c, { ry: 0.78 }); Gl.box(0, 0, 0, s * 0.5, s * 1.8, s * 0.5, "#ffffff", { ry: 0.3 });
    S.box(0, -s * 0.9, 0, s * 0.8, 3, s * 0.8, "#6b5a2a");
  } else if (kind === "egg") {
    // 召唤蛋：奶白蛋壳 + 对应小恐龙物种颜色的斑点 + 顶部微光
    const sk = SKINS[pk.data] || SKINS.compy;
    for (const [y, s] of [[-8, 9], [-2, 14], [6, 16], [13, 13], [19, 8]]) S.box(0, y, 0, s, 7, s, "#fff6e4", { j: 0.03 });
    for (const [x, y, z, s] of [[-4, 8, 7, 3.5], [5, 2, 6.5, 3], [-2, -3, 7, 2.6], [6, 11, 5, 2.6], [-5, 14, 4, 2.2]]) S.box(x, y, z, s, s, 1.4, sk.body);
    S.box(-4, 6, -7.5, 3, 3, 1.4, sk.dark); S.box(4, 0, -7, 2.6, 2.6, 1.4, sk.body);
    Gl.box(0, 21, 0, 3, 2, 3, "#fff9c0");
  } else if (kind === "form") {
    if (pk.data === "mech") { S.box(0, 0, 0, 16, 16, 16, "#8fa3b8", { j: 0.05 }); Gl.box(0, 0, 0, 17, 5, 5, "#5ef2ff"); Gl.box(0, 0, 0, 5, 5, 17, "#5ef2ff"); S.box(0, 10, 0, 2, 6, 2, "#4a5868"); Gl.box(0, 14, 0, 4, 3, 4, "#ff4d4d"); }
    else { S.box(0, -2, 0, 10, 16, 10, "#4a2a6a"); Gl.box(0, 0, 0, 8, 12, 8, "#39ff7a"); S.box(0, 8, 0, 12, 3, 12, "#2a1a3a"); S.box(0, 11, 0, 5, 4, 5, "#9b4dff"); Gl.box(3, 3, 4.2, 2, 4, 1, "#d4ffb0"); }
  }
  else buildItemModel(S, Gl, pk.data);
  g = { solid: S.empty ? null : S.build(), glow: Gl.empty ? null : Gl.build() };
  _propCache.set("pk|" + key, g);
  return g;
}
/** 倒下玩家的恐龙蛋 */
function eggGeo(pal) {
  const key = "egg|" + pal.body;
  let g = _propCache.get(key);
  if (g) return g;
  const S = new VoxBuilder();
  for (const [y, s] of [[4, 14], [12, 22], [24, 26], [36, 22], [45, 14]]) S.box(0, y, 0, s, y === 4 ? 8 : 12, s, "#fff8e7", { j: 0.03 });
  for (const [x, y, z, s] of [[-7, 30, 10, 5], [8, 18, 9, 4.5], [-4, 12, 9, 4], [9, 36, 8, 4], [0, 42, 7, 3.5]]) S.box(x, y, z, s, s, 2, pal.body);
  S.box(-6, 28, -11, 5, 5, 2, pal.body); S.box(6, 16, -11, 4, 4, 2, pal.body);
  g = { solid: S.build(), glow: null };
  _propCache.set(key, g);
  return g;
}
