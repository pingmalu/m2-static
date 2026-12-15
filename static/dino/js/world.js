"use strict";
// =====================================================================
//  世界：关卡制有限竞技场 / 阶梯式高低地形 / 建筑物（可破坏）/ 静态物体碰撞 / 区域效果
//  坐标说明：游戏逻辑使用 (x, y, z)，x/y 为地面平面，z 向上；
//  3D 渲染时映射为 three.js 的 (x, z↑, y)，见 render.js
// =====================================================================

const TILE = 64, CHT = 12, CHW = TILE * CHT;
const SUB = 32, SPT = TILE / SUB;          // 地形子方块尺寸（每个地格 2×2 个子方块）
const STEP = 28, STEP_CLIMB = 30;          // 地形台阶高度 / 可直接走上去的最大高差
const WALL_H_OUT = 240;                    // 关卡边界高崖
const world = { seed: 1, chunks: new Map(), done: new Set(), broken: new Set(), dirty: new Set() };
let animT = 0; // 全局动画时间（秒）

const B_GRASS = 0, B_DESERT = 1, B_SNOW = 2, B_LAVA = 3;
const BIOME_NAMES = ["翠绿草原", "炽热沙漠", "冰雪荒原", "熔岩火山"];

/** 当前关卡参数（genLevel 填充） */
const LV = { n: 0, R: 1400, biome: 0, biome2: -1, blds: [], portal: null, hgrid: null, gN: 0, gOff: 0, menu: true, name: "" };

/** 重置世界；seed 省略时随机（关卡种子由 game.js 的 world.seedFn 提供，保证同一关地图固定可预览） */
function resetWorld(seed) {
  world.seed = seed === undefined ? (Math.random() * 1e9) | 0 : (seed | 0);
  world.chunks.clear(); world.done.clear(); world.broken.clear(); world.dirty.clear();
}
const chunkKey = (cx, cy) => (cx + 32768) * 65536 + (cy + 32768);
const chunkOf = (x, y) => world.chunks.get(chunkKey(Math.floor(x / CHW), Math.floor(y / CHW)));

// ---------- 群系 ----------
function biomeAtTile(tx, ty) {
  if (LV.biome2 < 0) return LV.biome;
  const x = tx * TILE, y = ty * TILE;
  if (Math.hypot(x, y) < 14 * TILE) return LV.biome;
  const t = vnoise(tx * 0.03, ty * 0.03, world.seed + 11) * 0.7 + vnoise(tx * 0.08, ty * 0.08, world.seed + 13) * 0.3;
  return t > 0.56 ? LV.biome2 : LV.biome;
}
const biomeAt = (x, y) => biomeAtTile(Math.floor(x / TILE), Math.floor(y / TILE));

// ---------- 地形高度 ----------
/** 原始噪声高度（未考虑建筑拉平 / 出生平台） */
function rawH(x, y) {
  const d = Math.hypot(x, y);
  if (d > LV.R + 36) return WALL_H_OUT;
  if (d > LV.R) return 120;
  if (d < 250) return 0;
  const n = vnoise(x * 0.0021 + 7, y * 0.0021 + 3, world.seed + 41) * 0.62 + vnoise(x * 0.0061, y * 0.0061, world.seed + 43) * 0.38;
  let lv = Math.floor((n - 0.40) * 9);
  lv = clamp(lv, 0, 3);
  if (d < 430) lv = Math.min(lv, Math.floor((d - 250) / 60));
  if (d > LV.R - 90) lv = Math.max(lv, 1);  // 边缘微抬，形成环形阶地
  return lv * STEP;
}
/** 地形高度（含建筑地基拉平），通过预计算网格查询 */
function terrainH(x, y) {
  if (!LV.hgrid) return 0;
  const i = Math.floor(x / SUB) + LV.gOff, j = Math.floor(y / SUB) + LV.gOff;
  if (i < 0 || j < 0 || i >= LV.gN || j >= LV.gN) return WALL_H_OUT;
  return LV.hgrid[j * LV.gN + i];
}
function computeHGrid() {
  const half = Math.ceil((LV.R + 120) / SUB);
  LV.gN = half * 2; LV.gOff = half;
  LV.hgrid = new Float32Array(LV.gN * LV.gN);
  for (let j = 0; j < LV.gN; j++) for (let i = 0; i < LV.gN; i++) {
    const x = (i - half) * SUB + SUB / 2, y = (j - half) * SUB + SUB / 2;
    let h = rawH(x, y);
    for (const b of LV.blds) {
      if (Math.abs(x - b.x) < b.fw / 2 + 52 && Math.abs(y - b.y) < b.fd / 2 + 52) { h = b.gz; break; }
    }
    LV.hgrid[j * LV.gN + i] = h;
  }
}

// ---------- 静态物体类型 ----------
// r: 碰撞半径；h: 物体高度（>=999 表示太高跳不过去；低矮物体可以跳上去站着）；zone: 区域效果
const OBJ_DEF = {
  tree: { r: 20, h: 999 }, pine: { r: 18, h: 999 }, cactus: { r: 15, h: 999 },
  rock: { r: 28, h: 34 }, iceRock: { r: 28, h: 44 }, obsidian: { r: 22, h: 999 },
  charTree: { r: 18, h: 999 }, crystal: { r: 16, h: 999 }, pillar: { r: 22, h: 999 },
  bush: { r: 0, h: 0 }, mushroom: { r: 0, h: 0 }, bones: { r: 0, h: 0, flat: true },
  pond: { r: 0, h: 0, flat: true, zone: "water" }, ice: { r: 0, h: 0, flat: true },
  lava: { r: 0, h: 0, flat: true, zone: "lava" },
  crate: { r: 18, h: 42, breakable: true }, barrel: { r: 16, h: 46, breakable: true },
  chest: { r: 0, h: 0 }, bonfire: { r: 12, h: 30 },
  wall: { r: 17, h: 999, breakable: true, box: 16 }, counter: { r: 16, h: 32, breakable: true },   // box：方形碰撞半宽（墙段无缝、无角落穿模）
  lamp: { r: 7, h: 999 }, fence: { r: 10, h: 999 }, well: { r: 26, h: 999 }, statue: { r: 20, h: 999 },
};
function mkObj(type, x, y, seed, extra) {
  const d = OBJ_DEF[type];
  return Object.assign({ type, x, y, r: d.r, h: d.h, flat: !!d.flat, zone: d.zone || null, breakable: !!d.breakable, seed, v: seed % 4, dead: false, id: null, pr: 0, gz: 0, ck: 0 }, extra);
}

// ---------- 建筑 ----------
const BLD_KINDS = {
  house: { name: "石屋", wall: "stone", rows: 3, hp: 2, w: [5, 7], d: [4, 6], roof: "pitch" },
  tower: { name: "哨塔", wall: "dark", rows: 5, hp: 3, w: [3, 4], d: [3, 4], roof: "cone" },
  bakery: { name: "面包店", wall: "wood", rows: 3, hp: 2, w: [5, 7], d: [4, 5], roof: "flat", food: ["bread", "bread", "cake", "cookie"], sign: "#f0b25a" },
  snack: { name: "小吃店", wall: "wood", rows: 3, hp: 2, w: [5, 7], d: [4, 5], roof: "flat", food: ["meat", "hotdog", "hotdog", "meat"], sign: "#ff6b4a" },
  candy: { name: "零食店", wall: "wood", rows: 3, hp: 2, w: [5, 6], d: [4, 5], roof: "flat", food: ["candy", "candy", "cookie", "apple"], sign: "#ff8fd0" },
  ruin: { name: "遗迹", wall: "ruin", rows: 2, hp: 1, w: [5, 8], d: [5, 7], roof: null },
};
let _bid = 1;
/** 生成一座建筑的所有物体（墙段 / 柜台 / 宝箱 / 灯），并登记到 LV.blds */
function makeBuilding(kind, x, y, rng, objs) {
  const K = BLD_KINDS[kind];
  const w = K.w[0] + Math.floor(rng() * (K.w[1] - K.w[0] + 1)), d = K.d[0] + Math.floor(rng() * (K.d[1] - K.d[0] + 1));
  const gz = rawH(x, y) >= 120 ? 0 : rawH(x, y);
  const rows = K.rows, wallH = rows * 32;
  const b = { id: _bid++, kind, name: K.name, x, y, w, d, fw: w * 32, fd: d * 32, gz, rows, wallH, segs: [], total: 0, alive: 0, roof: K.roof, collapsed: false, food: K.food || null, sign: K.sign || null, wall: K.wall, lightsOn: true };
  const x0 = x - (w - 1) * 16, y0 = y - (d - 1) * 16;
  const doorA = Math.floor(w / 2) - 1, doorB = Math.floor(w / 2);   // 正面（+y）门洞两格
  for (let i = 0; i < w; i++) for (let j = 0; j < d; j++) {
    const edge = i === 0 || j === 0 || i === w - 1 || j === d - 1;
    if (!edge) continue;
    if (j === d - 1 && (i === doorA || i === doorB)) continue;
    if (kind === "ruin" && rng() < 0.45) continue;                   // 遗迹残缺
    const o = mkObj("wall", x0 + i * 32, y0 + j * 32, (rng() * 1000) | 0, { hp: K.hp, bld: b, gz, wkind: K.wall, vh: kind === "ruin" ? 32 + Math.floor(rng() * 3) * 16 : wallH, id: "w" + b.id + "_" + i + "_" + j, corner: (i === 0 || i === w - 1) && (j === 0 || j === d - 1), win: !K.food && rows >= 2 && rng() < 0.35 && !(j === d - 1) });
    b.segs.push(o); objs.push(o);
  }
  b.total = b.segs.length; b.alive = b.total;
  // 室内
  if (K.food) {
    const n = Math.min(w - 2, 3);
    for (let k = 0; k < n; k++) {
      const cx = x0 + 32 * (1 + Math.floor((k + 0.5) * (w - 2) / n)), cy = y0 + 32;
      objs.push(mkObj("counter", cx, cy, (rng() * 1000) | 0, { hp: 1, bld: b, gz, food: K.food, id: "c" + b.id + "_" + k }));
    }
  } else if (kind === "tower") {
    objs.push(mkObj("chest", x, y, 1, { id: "ch" + b.id, gz, bld: b }));
  } else if (kind === "house") {
    if (rng() < 0.55) objs.push(mkObj("chest", x0 + 32, y0 + 32, 1, { id: "ch" + b.id, gz, bld: b }));
    else objs.push(mkObj(rng() < 0.5 ? "crate" : "barrel", x0 + 32 * (w - 2), y0 + 32, (rng() * 1000) | 0, { hp: 1, gz, id: "bx" + b.id }));
  } else if (kind === "ruin") {
    if (rng() < 0.6) objs.push(mkObj("chest", x, y, 1, { id: "ch" + b.id, gz }));
    objs.push(mkObj("statue", x0 + 32, y0 + 32 * (d - 2), (rng() * 1000) | 0, { gz }));
  }
  // 门口的灯
  if (kind !== "ruin") {
    objs.push(mkObj("lamp", x0 + (doorA - 1) * 32, y0 + d * 32 + 8, 1, { gz }));
    objs.push(mkObj("lamp", x0 + (doorB + 1) * 32, y0 + d * 32 + 8, 2, { gz }));
  }
  LV.blds.push(b);
  return b;
}

// ---------- 关卡生成 ----------
const LEVEL_BIOMES = [B_GRASS, B_DESERT, B_SNOW, B_LAVA];
/**
 * 生成第 n 关的完整有限世界（n=0 为主菜单背景）。
 * 所有区块一次性生成，物体按位置分桶到各区块。
 */
function genLevel(n) {
  resetWorld(world.seedFn ? world.seedFn(n) : undefined);
  world.gen = (world.gen || 0) + 1;   // 世代号：渲染层据此整体重建区块网格
  LV.n = n; LV.menu = n === 0; LV.blds = []; LV.portal = null; _bid = 1;
  const rng = mulberry32(world.seed ^ (n * 7919));
  LV.R = n === 0 ? 1000 : Math.min(2300, 1350 + n * 110);
  LV.biome = n === 0 ? B_GRASS : LEVEL_BIOMES[(n - 1) % 4];
  LV.biome2 = n >= 3 && rng() < 0.7 ? LEVEL_BIOMES[(n + 1 + Math.floor(rng() * 3)) % 4] : -1;
  LV.name = BIOME_NAMES[LV.biome] + (LV.biome2 >= 0 ? " · " + BIOME_NAMES[LV.biome2] : "");
  const objs = [];
  // ---- 建筑 ----
  if (n > 0) {
    const nB = Math.min(10, 3 + Math.floor(n * 0.9));
    const kinds = ["house", "bakery", "snack", "candy", "house", "tower", "ruin", "bakery", "snack", "tower"];
    const placed = [];
    for (let k = 0; k < nB; k++) {
      let kind = kinds[k % kinds.length];
      if (n === 1 && kind === "tower") kind = "house";
      for (let tries = 0; tries < 120; tries++) {
        const a = rng() * TAU, r = 500 + rng() * (LV.R - 780);
        const x = Math.round(Math.cos(a) * r / 32) * 32, y = Math.round(Math.sin(a) * r / 32) * 32;
        if (placed.some(p => Math.hypot(p.x - x, p.y - y) < 400)) continue;
        placed.push({ x, y });
        makeBuilding(kind, x, y, rng, objs);
        break;
      }
    }
  }
  computeHGrid();
  // ---- 传送门位置：远离出生点 ----
  if (n > 0) {
    let best = null, bd = -1;
    for (let tries = 0; tries < 60; tries++) {
      const a = rng() * TAU, r = LV.R * (0.55 + rng() * 0.3);
      const x = Math.cos(a) * r, y = Math.sin(a) * r;
      if (LV.blds.some(b => Math.hypot(b.x - x, b.y - y) < 320)) continue;
      const dd = Math.hypot(x, y);
      if (dd > bd) { bd = dd; best = { x, y }; }
    }
    LV.portal = { x: best.x, y: best.y, gz: terrainH(best.x, best.y), open: false, t: 0, prog: 0 };
  }
  // ---- 装饰物 / 营地 / 可破坏物（按 4×4 抖动网格） ----
  const cell = 160, N = Math.ceil(LV.R / cell);
  const nearBld = (x, y, m) => LV.blds.some(b => Math.abs(x - b.x) < b.fw / 2 + m && Math.abs(y - b.y) < b.fd / 2 + m);
  for (let i = -N; i <= N; i++) for (let j = -N; j <= N; j++) {
    const x = (i + 0.2 + 0.6 * rng()) * cell, y = (j + 0.2 + 0.6 * rng()) * cell;
    const roll = rng(), seed = (rng() * 1000) | 0, dd = Math.hypot(x, y);
    if (dd < 300 || dd > LV.R - 70) continue;
    if (nearBld(x, y, 70)) continue;
    if (LV.portal && Math.hypot(x - LV.portal.x, y - LV.portal.y) < 170) continue;
    const b = biomeAt(x, y), gz = terrainH(x, y);
    if (gz >= 120) continue;
    let o = null;
    if (b === B_GRASS) {
      if (roll < 0.3) o = mkObj("tree", x, y, seed);
      else if (roll < 0.38) o = mkObj("rock", x, y, seed);
      else if (roll < 0.48) o = mkObj("bush", x, y, seed);
      else if (roll < 0.53) o = mkObj("pond", x, y, seed, { pr: 62 + (seed % 30) });
      else if (roll < 0.6) o = mkObj("mushroom", x, y, seed);
      else if (roll < 0.63) o = mkObj("well", x, y, seed);
      else if (roll < 0.67) o = mkObj("fence", x, y, seed);
    } else if (b === B_DESERT) {
      if (roll < 0.22) o = mkObj("cactus", x, y, seed);
      else if (roll < 0.32) o = mkObj("rock", x, y, seed);
      else if (roll < 0.4) o = mkObj("bones", x, y, seed);
      else if (roll < 0.46) o = mkObj("pillar", x, y, seed);
      else if (roll < 0.49) o = mkObj("pond", x, y, seed, { pr: 56 });
      else if (roll < 0.52) o = mkObj("statue", x, y, seed);
    } else if (b === B_SNOW) {
      if (roll < 0.3) o = mkObj("pine", x, y, seed);
      else if (roll < 0.4) o = mkObj("iceRock", x, y, seed);
      else if (roll < 0.48) o = mkObj("ice", x, y, seed, { pr: 60 + (seed % 26) });
      else if (roll < 0.55) o = mkObj("bush", x, y, seed);
      else if (roll < 0.58) o = mkObj("lamp", x, y, seed);
    } else {
      if (roll < 0.18) o = mkObj("obsidian", x, y, seed);
      else if (roll < 0.33) o = mkObj("lava", x, y, seed, { pr: 52 + (seed % 36) });
      else if (roll < 0.43) o = mkObj("crystal", x, y, seed);
      else if (roll < 0.49) o = mkObj("charTree", x, y, seed);
      else if (roll < 0.52) o = mkObj("statue", x, y, seed);
    }
    if (o) { o.gz = gz; objs.push(o); }
    // 可破坏物簇
    if (rng() < 0.13 && n > 0) {
      const nn = 1 + Math.floor(rng() * 3), bx = x + 60, by = y + 40;
      for (let k = 0; k < nn; k++) {
        const ox = (rng() - 0.5) * 80, oy = (rng() - 0.5) * 60, px = bx + ox, py = by + oy;
        if (Math.hypot(px, py) > LV.R - 80 || nearBld(px, py, 60)) continue;
        objs.push(mkObj(rng() < 0.5 ? "crate" : "barrel", px, py, (rng() * 1000) | 0, { id: "b" + i + "," + j + "," + k, hp: 1, gz: terrainH(px, py) }));
      }
    }
  }
  // ---- 营地（篝火 + 宝箱 + 守卫） ----
  if (n > 0) {
    const nC = 2 + Math.min(5, Math.floor(n / 2));
    for (let k = 0; k < nC; k++) {
      for (let tries = 0; tries < 30; tries++) {
        const a = rng() * TAU, r = 600 + rng() * (LV.R - 800), x = Math.cos(a) * r, y = Math.sin(a) * r;
        if (nearBld(x, y, 120) || (LV.portal && Math.hypot(x - LV.portal.x, y - LV.portal.y) < 260)) continue;
        const gz = terrainH(x, y);
        objs.push(mkObj("bonfire", x, y, 1, { gz, camp: true }));
        if (rng() < 0.6) objs.push(mkObj("chest", x + 54, y + 12, 2, { id: "cc" + k, gz }));
        break;
      }
    }
  }
  // ---- 分桶到区块 ----
  const CR = Math.ceil((LV.R + 160) / CHW) + 1;
  for (let cy = -CR; cy <= CR; cy++) for (let cx = -CR; cx <= CR; cx++) {
    const k = chunkKey(cx, cy);
    world.chunks.set(k, { cx, cy, objs: [], camps: [], key: k, r3: false, dirty: false });
  }
  for (const o of objs) {
    // 过滤掉落在障碍/水池里的物体
    const ch = chunkOf(o.x, o.y);
    if (!ch) continue;
    o.ck = ch.key;
    if (o.type === "bonfire" && o.camp) ch.camps.push({ x: o.x, y: o.y });
    ch.objs.push(o);
  }
}
/** 兼容旧接口：关卡世界已全部生成，无需按需加载 */
function ensureChunks() {}

function eachStatic(x, y, range, fn) {
  const cx0 = Math.floor((x - range) / CHW), cx1 = Math.floor((x + range) / CHW);
  const cy0 = Math.floor((y - range) / CHW), cy1 = Math.floor((y + range) / CHW);
  for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) {
    const ch = world.chunks.get(chunkKey(cx, cy));
    if (!ch) continue;
    for (const o of ch.objs) if (!o.dead) fn(o);
  }
}
/** 实体与静态障碍的圆形碰撞推挤；返回碰到的最高障碍（用于撞击判定） */
function collideStatic(e, rad) {
  let hit = null;
  for (let it = 0; it < 2; it++) {
    eachStatic(e.x, e.y, rad + 90, o => {
      if (!o.r) return;
      if (o.h < 999 && e.z >= o.gz + o.h - 14) return; // 已经跳到低矮物体上方
      if (o.gz > e.z + 60) return;                       // 物体在远高于自己的台地上（已被地形阻挡）
      if (o.box) {
        // 方形碰撞（墙体）：圆 vs AABB，取最近点推出，墙段之间无缝
        const qx = clamp(e.x, o.x - o.box, o.x + o.box), qy = clamp(e.y, o.y - o.box, o.y + o.box);
        const dx = e.x - qx, dy = e.y - qy, d2 = dx * dx + dy * dy;
        if (d2 >= rad * rad) return;
        if (d2 < 1e-6) {
          // 中心陷进墙里：沿最近的一条边推出
          const l = e.x - (o.x - o.box), r = (o.x + o.box) - e.x, u = e.y - (o.y - o.box), dn = (o.y + o.box) - e.y, m = Math.min(l, r, u, dn);
          if (m === l) e.x = o.x - o.box - rad; else if (m === r) e.x = o.x + o.box + rad; else if (m === u) e.y = o.y - o.box - rad; else e.y = o.y + o.box + rad;
        } else { const d = Math.sqrt(d2), push = rad - d; e.x += dx / d * push; e.y += dy / d * push; }
        if (!hit || o.h > hit.h) hit = o;
        return;
      }
      const dx = e.x - o.x, dy = e.y - o.y, m = rad + o.r, d2 = dx * dx + dy * dy;
      if (d2 < m * m) {
        const d = Math.sqrt(d2) || 0.001, push = m - d;
        e.x += dx / d * push; e.y += dy / d * push;
        if (!hit || o.h > hit.h) hit = o;
      }
    });
  }
  return hit;
}
/** 高度网格单元高度（越界视为边界高崖） */
function cellH(i, j) {
  const ii = i + LV.gOff, jj = j + LV.gOff;
  if (ii < 0 || jj < 0 || ii >= LV.gN || jj >= LV.gN) return WALL_H_OUT;
  return LV.hgrid[jj * LV.gN + ii];
}
/**
 * 带半径的地形碰撞：实体圆盘不能嵌进高于 z + STEP_CLIMB 的台阶 / 悬崖 / 场地边缘（修复边缘穿模）。
 * 圆 vs 方格 AABB 最近点推出，迭代两次处理内角。
 */
function collideTerrain(e, rad) {
  if (!LV.hgrid) return false;
  const lim = e.z + STEP_CLIMB;
  let hit = false;
  for (let it = 0; it < 2; it++) {
    const i0 = Math.floor((e.x - rad) / SUB), i1 = Math.floor((e.x + rad) / SUB), j0 = Math.floor((e.y - rad) / SUB), j1 = Math.floor((e.y + rad) / SUB);
    let moved = false;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      if (cellH(i, j) <= lim) continue;
      const x0 = i * SUB, y0 = j * SUB, qx = clamp(e.x, x0, x0 + SUB), qy = clamp(e.y, y0, y0 + SUB);
      const dx = e.x - qx, dy = e.y - qy, d2 = dx * dx + dy * dy;
      if (d2 >= rad * rad) continue;
      if (d2 < 1e-6) {
        const l = e.x - x0, r = x0 + SUB - e.x, u = e.y - y0, dn = y0 + SUB - e.y, m = Math.min(l, r, u, dn);
        if (m === l) e.x = x0 - rad; else if (m === r) e.x = x0 + SUB + rad; else if (m === u) e.y = y0 - rad; else e.y = y0 + SUB + rad;
      } else { const d = Math.sqrt(d2), push = rad - d; e.x += dx / d * push; e.y += dy / d * push; }
      hit = moved = true;
    }
    if (!moved) break;
  }
  return hit;
}
/** 硬性限制在圆形场地内（半径留出实体半径，避免贴着边缘悬崖穿模） */
function clampArena(e, rad) {
  const lim = LV.R - rad - 8, d = Math.hypot(e.x, e.y);
  if (d > lim) { const k = lim / d; e.x *= k; e.y *= k; return true; }
  return false;
}
/** 脚下支撑高度：地形 + 站在低矮物体（石头/箱子）顶上 */
function floorAt(x, y, z) {
  let f = terrainH(x, y);
  eachStatic(x, y, 70, o => {
    if (!o.r || o.h >= 999) return;
    const top = o.gz + o.h;
    if (z < top - 14) return;
    if (Math.hypot(x - o.x, y - o.y) < o.r + 2 && top > f) f = top;
  });
  return f;
}
/**
 * 带地形阻挡的位移：目标点地形高于 z + STEP_CLIMB 时视为墙，尝试沿轴滑动。
 * 返回是否被阻挡。
 */
function moveOnTerrain(e, nx, ny) {
  const lim = e.z + STEP_CLIMB;
  if (terrainH(nx, ny) <= lim) { e.x = nx; e.y = ny; return false; }
  if (terrainH(nx, e.y) <= lim) { e.x = nx; return true; }
  if (terrainH(e.x, ny) <= lim) { e.y = ny; return true; }
  return true;
}
/** 被推挤进高地形后回退到上一帧位置附近 */
function unstickTerrain(e, px, py) {
  if (terrainH(e.x, e.y) <= e.z + STEP_CLIMB) return;
  if (terrainH(px, e.y) <= e.z + STEP_CLIMB) { e.x = px; return; }
  if (terrainH(e.x, py) <= e.z + STEP_CLIMB) { e.y = py; return; }
  e.x = px; e.y = py;
}
/** 区域效果：水（减速）/ 岩浆（伤害） */
function zoneAt(x, y) {
  let water = false, lava = null;
  eachStatic(x, y, 110, o => {
    if (!o.zone) return;
    if (Math.hypot(x - o.x, (y - o.y)) < o.pr * 0.88) { if (o.zone === "water") water = true; else lava = o; }
  });
  return { water, lava };
}
/** 点是否位于建筑地面范围内（用于屋顶淡出 / 坍塌伤害） */
function insideBld(b, x, y, m) {
  m = m || 0;
  return Math.abs(x - b.x) < b.fw / 2 + m && Math.abs(y - b.y) < b.fd / 2 + m;
}
function markDirty(o) { if (o && o.ck) world.dirty.add(o.ck); }
