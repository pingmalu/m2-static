"use strict";
// =====================================================================
//  地下城狂飙 · 卡丁车：数据表 / 体素模型 / 姿态 / 街机物理
//  模型局部坐标：+x 为车头方向，+y 向上，z 为左右；原点在底盘中心地面处
// =====================================================================

/** 车型（属性为倍率）：speed 极速 / accel 加速 / handle 操控 / weight 质量 */
const KART_TYPES = [
  { id: "swift", name: "疾风", en: "SWIFT", speed: 1.08, accel: 0.9, handle: 0.95, weight: 0.85, desc: "极速最高，起步稍慢" },
  { id: "tank", name: "重锤", en: "BRUTE", speed: 1.0, accel: 0.82, handle: 0.85, weight: 1.45, desc: "碰撞无敌，转向迟钝" },
  { id: "nimble", name: "灵巧", en: "NIMBLE", speed: 0.94, accel: 1.1, handle: 1.25, weight: 0.75, desc: "漂移极快，容易被撞飞" },
  { id: "balance", name: "均衡", en: "BALANCED", speed: 1.0, accel: 1.0, handle: 1.0, weight: 1.0, desc: "全能型，无短板" },
];
/** 4 位玩家配色 + 4 套 AI 配色（我的世界地下城英雄风格） */
const PLAYER_PALS = [
  { name: "P1", main: "#3fa9f5", dark: "#1f6fb0", accent: "#ffe066", skin: "#f1c27d", hair: "#5a3a1a", cape: "#2a5aa8", ui: "#3fa9f5" },
  { name: "P2", main: "#ff5d5d", dark: "#b02a2a", accent: "#ffd43b", skin: "#e0ac69", hair: "#1a1a1a", cape: "#a82a2a", ui: "#ff5d5d" },
  { name: "P3", main: "#62d95f", dark: "#2f8a35", accent: "#ffffff", skin: "#c68642", hair: "#3a2a1a", cape: "#2a7a3a", ui: "#62d95f" },
  { name: "P4", main: "#ffa23d", dark: "#c0601a", accent: "#5ef2ff", skin: "#8d5524", hair: "#2a1a0a", cape: "#b05a1a", ui: "#ffa23d" },
];
const AI_PALS = [
  { name: "骷髅", main: "#c8c8d0", dark: "#7a7a88", accent: "#ff5d5d", skin: "#e8e8e8", hair: "#e8e8e8", cape: "#4a4a58", ui: "#c8c8d0", mob: "skeleton" },
  { name: "僵尸", main: "#5aa04a", dark: "#2f6a2a", accent: "#3a3aa8", skin: "#6fae5a", hair: "#2a4a2a", cape: "#2a5a8a", ui: "#5aa04a", mob: "zombie" },
  { name: "末影人", main: "#1a1a2a", dark: "#0a0a14", accent: "#c070ff", skin: "#1a1a22", hair: "#1a1a22", cape: "#3a1a5a", ui: "#c070ff", mob: "enderman" },
  { name: "猪灵", main: "#f0a080", dark: "#b06040", accent: "#ffd43b", skin: "#f0a080", hair: "#f0a080", cape: "#8a5a3a", ui: "#f0a080", mob: "piglin" },
  { name: "卫道士", main: "#6a7a8a", dark: "#3a4a5a", accent: "#2a9a4a", skin: "#a0a8b0", hair: "#2a2a2a", cape: "#2a3a4a", ui: "#8aa0b0", mob: "vindicator" },
  { name: "女巫", main: "#4a2a6a", dark: "#2a1040", accent: "#8aff5a", skin: "#a0a890", hair: "#1a1a1a", cape: "#2a1a3a", ui: "#b070ff", mob: "witch" },
  { name: "苦力怕", main: "#5aa04a", dark: "#3f7a34", accent: "#101810", skin: "#5aa04a", hair: "#5aa04a", cape: "#3f7a34", ui: "#7ac86a", mob: "creeper" },
];

// ---------- 物理常数 ----------
const PH = {
  TOP: 470, ACC: 380, BRAKE: 700, REV_MAX: 170, DRAG: 0.9, ROLL: 90,
  TURN: 3.0, GRAV: 640, HOP_V: 150, KART_R: 14,
  DRIFT_TURN: 1.9, DRIFT_STEER: 1.2, DRIFT_SLIDE: 0.42,
  CHARGE: [1.1, 2.3, 3.6], MT_DUR: [0.55, 0.95, 1.4], MT_POW: 1.32,
  PAD_POW: 1.48, PAD_DUR: 1.0, TRICK_DUR: 0.7, SLIP_DUR: 0.7, SLIP_POW: 1.18,
  OFFROAD_MUL: 0.5, SPIN_DUR: 1.15, SHRINK_DUR: 6.5, SHIELD_DUR: 12,
};

// =====================================================================
//  体素卡丁车模型（返回 bones 列表，由 render.js 转为 three 节点）
// =====================================================================
function buildKartModel(type, pal) {
  const bones = [];
  const bone = (name, parent, pos) => { const b = { name, parent, pos, S: new VoxBuilder(), G: new VoxBuilder() }; bones.push(b); return b; };
  const body = bone("body", "root", [0, 0, 0]);
  const B = body.S, G = body.G;
  const isSwift = type.id === "swift", isTank = type.id === "tank", isNimble = type.id === "nimble";
  const L = isSwift ? 32 : isTank ? 28 : isNimble ? 24 : 28, W = isTank ? 20 : isNimble ? 16 : 18, H = isTank ? 8 : 6;
  const by = 6 + H / 2;
  // 底盘与车身
  B.box(0, by, 0, L, H, W, pal.main, { j: 0.04 });
  B.box(0, by - H / 2 - 1, 0, L * 0.8, 2, W * 0.7, "#2a2a30");              // 底板
  B.box(L * 0.42, by + 1, 0, L * 0.22, H + 2, W * 0.6, pal.dark, { j: 0.04 }); // 车头
  B.box(L * 0.54, by - 1, 0, 3, 4, W * 0.9, pal.accent);                      // 前保险杠
  B.box(-L * 0.5, by - 1, 0, 3, 4, W * 0.9, pal.dark);                       // 后保险杠
  B.box(L * 0.1, by + H / 2 + 1, 0, L * 0.3, 2, W * 0.75, pal.dark);          // 前盖饰条
  // 座椅
  B.box(-L * 0.2, by + H / 2 + 2, 0, 8, 4, 10, "#3a2a20");
  B.box(-L * 0.33, by + H / 2 + 7, 0, 3, 12, 10, pal.dark);
  // 方向盘
  B.box(L * 0.08, by + H / 2 + 7, 0, 1.5, 1.5, 7, "#2a2a30", { rz: 0.4 });
  // 排气管
  for (const sd of [-1, 1]) { B.box(-L * 0.52, by + 1, sd * W * 0.28, 5, 3.5, 3.5, "#6a6a72"); B.box(-L * 0.55, by + 1, sd * W * 0.28, 1, 2.5, 2.5, "#1a1a1a"); }
  // 车型特征
  if (isSwift) { B.box(-L * 0.42, by + H / 2 + 11, 0, 3, 1.5, W + 6, pal.accent); for (const sd of [-1, 1]) B.box(-L * 0.42, by + H / 2 + 7, sd * (W / 2 + 2), 3, 8, 1.5, pal.dark); }
  if (isTank) { for (const sd of [-1, 1]) B.box(0, by + 1, sd * (W / 2 + 1.5), L * 0.7, H + 2, 3, "#4a4a52", { j: 0.05 }); B.box(L * 0.3, by + H / 2 + 4, 0, 6, 6, 8, "#4a4a52"); B.box(L * 0.34, by + H / 2 + 4, 0, 3, 3, 3, pal.accent); }
  if (isNimble) { G.box(0, by - 2, 0, L * 0.6, 1.5, W + 1, pal.accent); }
  if (type.id === "balance") { B.box(-L * 0.42, by + H / 2 + 6, 0, 2, 1.5, W * 0.9, pal.accent); }
  // 车灯
  for (const sd of [-1, 1]) G.box(L * 0.52, by + 1.5, sd * W * 0.3, 1.5, 3, 3, "#fff3a8");
  for (const sd of [-1, 1]) G.box(-L * 0.51, by + 2, sd * W * 0.42, 1, 2, 2.5, "#ff3a3a");
  // ---- 驾驶员（方块英雄）----
  const dy = by + H / 2 + 2, mob = pal.mob;
  B.box(-L * 0.18, dy + 6, 0, 7, 10, 9, pal.cape, { j: 0.03 });                 // 躯干（披风色衣服）
  B.box(-L * 0.18, dy + 11.5, 0, 7.5, 1.5, 9.5, pal.accent);                      // 肩带
  for (const sd of [-1, 1]) { B.box(-L * 0.1, dy + 8, sd * 6, 9, 3, 3, pal.cape, { ry: 0, rz: -0.9 }); B.box(L * 0.02, dy + 9, sd * 5.5, 3, 3, 3, pal.skin); } // 手臂 + 手
  const cape = bone("cape", "body", [-L * 0.22, dy + 11, 0]);
  cape.S.box(-1.5, -8, 0, 2, 14, 9, pal.cape, { j: 0.05 });
  const head = bone("head", "body", [-L * 0.18, dy + 12, 0]);
  const HS = head.S, HG = head.G, hs = 9;
  HS.box(0, hs / 2, 0, hs, hs, hs, pal.skin, { j: mob ? 0.08 : 0.02 });
  if (mob === "skeleton") { HG.box(hs / 2, hs * 0.62, 2, 0.6, 2, 2, "#2a2a2a"); HG.box(hs / 2, hs * 0.62, -2, 0.6, 2, 2, "#2a2a2a"); HS.box(hs / 2, hs * 0.25, 0, 0.6, 1.5, 6, "#2a2a2a"); }
  else if (mob === "enderman") { HG.box(hs / 2, hs * 0.6, 2, 0.6, 1.2, 2.6, "#e07aff"); HG.box(hs / 2, hs * 0.6, -2, 0.6, 1.2, 2.6, "#e07aff"); }
  else if (mob === "creeper") { HG.box(hs / 2, hs * 0.62, 2.2, 0.6, 2, 2, "#101810"); HG.box(hs / 2, hs * 0.62, -2.2, 0.6, 2, 2, "#101810"); HS.box(hs / 2, hs * 0.28, 0, 0.6, 3, 2, "#101810"); HS.box(hs / 2, hs * 0.2, 2, 0.6, 2, 1.5, "#101810"); HS.box(hs / 2, hs * 0.2, -2, 0.6, 2, 1.5, "#101810"); }
  else {
    HG.box(hs / 2, hs * 0.6, 2.2, 0.6, 1.6, 1.6, mob === "zombie" ? "#1a1a1a" : "#ffffff"); HG.box(hs / 2, hs * 0.6, -2.2, 0.6, 1.6, 1.6, mob === "zombie" ? "#1a1a1a" : "#ffffff");
    if (mob !== "zombie") { HS.box(hs / 2 + 0.2, hs * 0.6, 2.6, 0.6, 1, 0.8, "#1a1a2a"); HS.box(hs / 2 + 0.2, hs * 0.6, -1.8, 0.6, 1, 0.8, "#1a1a2a"); }
    if (mob === "vindicator") HS.box(hs / 2, hs * 0.35, 0, 1.5, 3.5, 2, "#8a9098");           // 大鼻子
    if (mob === "piglin") { HS.box(hs / 2, hs * 0.3, 0, 1.5, 3, 4, "#e08a70"); HS.box(hs / 2, hs * 0.2, 2.5, 1, 2, 1, "#ffffff"); HS.box(hs / 2, hs * 0.2, -2.5, 1, 2, 1, "#ffffff"); }
    HS.box(0, hs * 0.72, 0, hs, hs * 0.3, hs, pal.hair, { j: 0.03 });   // 头发
    HS.box(-hs * 0.35, hs * 0.4, 0, hs * 0.3, hs * 0.5, hs, pal.hair);
  }
  // 头盔 / 帽子
  if (!mob) { HS.box(0, hs + 1.5, 0, hs + 1.5, 3, hs + 1.5, pal.main, { j: 0.03 }); HS.box(hs / 2 + 1, hs + 0.5, 0, 3, 1.5, hs, pal.main); }
  if (mob === "witch") { HS.box(0, hs + 1.5, 0, hs + 3, 3, hs + 3, "#2a1a3a"); HS.box(0, hs + 6, 0, 5, 7, 5, "#2a1a3a"); HG.box(0, hs + 2.2, 0, hs + 1, 1, hs + 1, "#8aff5a"); }
  if (mob === "piglin") HS.box(0, hs + 1, 0, hs + 1, 2, hs + 1, "#d8b048");
  // ---- 车轮 ----
  const wr = isTank ? 5.5 : 4.5, ww = isTank ? 6 : 5, wx = L * 0.33, wz = W / 2 + ww / 2 + 0.5;
  for (const [nm, x, z] of [["wFL", wx, wz], ["wFR", wx, -wz], ["wBL", -wx, wz], ["wBR", -wx, -wz]]) {
    const w = bone(nm, "body", [x, wr, z]);
    w.S.box(0, 0, 0, wr * 2, wr * 2, ww, "#1e1e24", { j: 0.05 });
    w.S.box(0, 0, 0, wr * 1.6, wr * 1.6, ww + 0.6, "#2a2a32");
    w.S.box(0, 0, 0, wr * 0.8, wr * 0.8, ww + 1.2, pal.accent);
    w.S.box(0, 0, 0, wr * 0.3, wr * 1.5, ww + 1.4, "#8a8a92"); w.S.box(0, 0, 0, wr * 1.5, wr * 0.3, ww + 1.4, "#8a8a92");
  }
  return { bones, L, W, wr };
}

/**
 * 姿态：N 为节点表（root/body/head/cape/wFL...），d：
 *  { heading, hop(离地高度), steer, drift(-1/0/1), wheelA(车轮转角), air, spinA(打转角), trickA(空翻角), roll, pitch, squash, scale, look }
 */
function poseKart(N, M, d) {
  const root = N.root, body = N.body;
  root.rotation.set(0, 0, 0);
  root.rotation.y = -d.heading;   // 逻辑 heading 为 xy 平面角，three 中绕 y 轴，y 翻转
  const sq = d.squash || 0, sc = d.scale || 1;
  root.scale.set(sc * (1 + sq * 0.15), sc * (1 - sq * 0.3), sc * (1 + sq * 0.15));
  body.position.y = d.hop || 0;
  // 车身：漂移侧倾 + 转向侧倾 + 空中俯仰 + 打转 + 空翻
  const lean = -(d.steer || 0) * 0.08 - (d.drift || 0) * 0.14;
  body.rotation.set(lean + (d.roll || 0), (d.spinA || 0) + (d.drift ? -d.drift * 0.22 : 0), (d.pitch || 0) + (d.trickA || 0));
  // 车轮
  const wa = d.wheelA || 0, st = (d.steer || 0) * 0.42 + (d.drift ? -d.drift * 0.3 : 0);
  N.wFL.rotation.set(0, st, -wa); N.wFR.rotation.set(0, st, -wa);
  N.wBL.rotation.set(0, 0, -wa); N.wBR.rotation.set(0, 0, -wa);
  // 头部：朝转向方向看 + 漂移时扭头
  if (N.head) N.head.rotation.set(0, (d.look || 0) + (d.steer || 0) * 0.35 + (d.drift || 0) * 0.5, d.air ? -0.1 : 0);
  if (N.cape) N.cape.rotation.z = -(0.2 + (d.speedRatio || 0) * 0.9 + Math.sin((d.t || 0) * 14) * 0.08 * (d.speedRatio || 0));
}

// =====================================================================
//  卡丁车实体
// =====================================================================
let _kartId = 0;
function newKart(o) {
  const type = KART_TYPES[o.typeIdx || 0];
  return {
    id: ++_kartId, slot: o.slot, isAI: !!o.isAI, aiLevel: o.aiLevel || 1, padIndex: o.padIndex === undefined ? -1 : o.padIndex, kbIndex: o.kbIndex === undefined ? -1 : o.kbIndex,
    camMode: o.camMode === "chase" ? "chase" : "fp",   // 每位玩家各自的视角：fp 第一人称 / chase 追尾
    type, typeIdx: o.typeIdx || 0, pal: o.pal, name: o.name,
    x: o.x, y: o.y, z: o.z, vz: 0, heading: o.heading, speed: 0, vx: 0, vy: 0, kx: 0, ky: 0,
    steer: 0, throttle: 0, brake: 0, onGround: true, gz: o.z, hop: 0, airT: 0, airFromRamp: false, gliding: false, antiGrav: false, shortcutObj: null,
    drift: 0, driftHeld: false, charge: 0, mtLevel: 0, boostT: 0, boostPow: 1, boostKind: "",
    spinT: 0, spinA: 0, spinDir: 1, trickT: 0, trickA: 0, trickDone: false, squash: 0, landT: 0,
    slowT: 0, shrinkT: 0, shieldT: 0, invuln: 0, respawnT: 0, falling: false, fallKind: "",
    slipT: 0, slipCd: 0, offroad: false, onShortcut: false, surface: "road",
    hint: -1, proj: null, s: 0, lat: 0, cp: N_CHECKPOINTS - 1, lap: 0, progress: 0, rank: 1, wrongT: 0, wrongWay: false,
    finished: false, finishT: 0, lapTimes: [], lapStart: 0, bestLap: 0,
    item: null, roulette: 0, rouletteT: 0, itemHold: false, itemCharges: 0, itemT: 0,
    wheelA: 0, run: 0, t: 0, hurtT: 0, flashT: 0, hornT: 0, bumpT: 0,
    ai: null, input: { steer: 0, throttle: 0, brake: 0, drift: false, driftEdge: false, item: false, itemEdge: false, horn: false },
    lastHitBy: -1, hitCount: 0, scoreNote: "",
  };
}
const kartScale = k => (k.shrinkT > 0 ? 0.62 : 1);
const kartMass = k => k.type.weight * (k.shrinkT > 0 ? 0.5 : 1);
const topSpeed = k => PH.TOP * k.type.speed * (k.shrinkT > 0 ? 0.72 : 1) * (k.aiMul || 1);
function startBoost(k, pow, dur, kind) {
  if (k.boostT > 0 && k.boostPow > pow) { k.boostT = Math.max(k.boostT, dur); return; }
  k.boostT = Math.max(k.boostT, dur); k.boostPow = pow; k.boostKind = kind || "";
  const minSpd = topSpeed(k) * (pow - 0.05);
  if (k.speed < minSpd) k.speed = minSpd;
  if (k.slowT > 0) k.slowT = 0;
}
/** 打转（被道具 / 机关命中） */
function spinOut(k, dir, strength) {
  if (k.invuln > 0 || k.spinT > 0 || k.falling) return false;
  if (k.shieldT > 0) { k.shieldT = 0; sfx("shieldPop"); k.flashT = 0.3; fxEvent("shieldPop", k); return false; }
  k.spinT = PH.SPIN_DUR * (strength || 1); k.spinA = 0; k.spinDir = dir || (Math.random() < 0.5 ? -1 : 1);
  k.speed *= 0.3; k.boostT = 0; k.drift = 0; k.charge = 0; k.hurtT = 0.5;
  k.hitCount++;
  sfx("spin");
  if (!k.isAI) rumble(k.padIndex, 0.9, 0.6, 350);
  return true;
}
/** 被击飞（爆炸） */
function knockKart(k, dx, dy, power) {
  if (k.invuln > 0 || k.falling) return false;
  if (k.shieldT > 0) { k.shieldT = 0; sfx("shieldPop"); fxEvent("shieldPop", k); return false; }
  const m = kartMass(k), l = Math.hypot(dx, dy) || 1;
  k.kx += dx / l * power / m; k.ky += dy / l * power / m;
  k.vz = Math.max(k.vz, 120 + power * 0.2 / m); k.onGround = false;
  spinOut(k, dx > 0 ? 1 : -1, 1.1);
  return true;
}
/** 掉落（岩浆 / 水），稍后在最后检查点复活 */
function fallKart(k, kind) {
  if (k.falling || k.invuln > 0 && kind === "void") return;
  k.falling = true; k.fallKind = kind; k.respawnT = 1.25; k.speed = 0; k.boostT = 0; k.drift = 0; k.charge = 0; k.hitCount++;
  sfx("splash");
  fxEvent(kind === "lava" ? "lavaSplash" : "waterSplash", k);
  if (!k.isAI) rumble(k.padIndex, 0.7, 0.8, 500);
}
function respawnKart(k, T) {
  const s = wrapS(T, k.cp * T.cpLen + 30), p = trackPoint(T, s, 0);
  k.x = p.x; k.y = p.y; k.z = p.z + 2; k.gz = p.z; k.vz = 0; k.heading = Math.atan2(p.ty, p.tx);
  k.speed = 0; k.vx = 0; k.vy = 0; k.kx = 0; k.ky = 0; k.falling = false; k.respawnT = 0; k.invuln = 2.2; k.spinT = 0; k.spinA = 0;
  k.onGround = true; k.hint = -1; k.wrongT = 0; k.wrongWay = false; k.slowT = 0;
  sfx("respawn"); fxEvent("respawn", k);
}

/** 渲染层 / HUD 事件队列（粒子、提示文本等由 render.js 消费） */
const FX_QUEUE = [];
function fxEvent(kind, k, extra) { FX_QUEUE.push(Object.assign({ kind, x: k.x, y: k.y, z: k.z, k }, extra || {})); }

// =====================================================================
//  物理更新
// =====================================================================
function updateKart(k, T, dt, raceOn) {
  k.t += dt;
  const inp = k.input, sc = kartScale(k);
  // ---- 计时器 ----
  if (k.invuln > 0) k.invuln -= dt;
  if (k.hurtT > 0) k.hurtT -= dt;
  if (k.flashT > 0) k.flashT -= dt;
  if (k.hornT > 0) k.hornT -= dt;
  if (k.bumpT > 0) k.bumpT -= dt;
  if (k.landT > 0) k.landT -= dt;
  if (k.slowT > 0) k.slowT -= dt;
  if (k.shrinkT > 0) k.shrinkT -= dt;
  if (k.shieldT > 0) k.shieldT -= dt;
  if (k.slipCd > 0) k.slipCd -= dt;
  k.squash = Math.max(0, k.squash - dt * 4);
  // ---- 掉落 ----
  if (k.falling) {
    k.respawnT -= dt;
    k.z -= dt * 120; k.vx *= 0.9; k.vy *= 0.9; k.x += k.vx * dt; k.y += k.vy * dt;
    k.spinA += dt * 6;
    if (k.respawnT <= 0) respawnKart(k, T);
    return;
  }
  // ---- 投影到赛道（传入 k.z 支持 8 字立交桥上下层） ----
  const proj = trackProject(T, k.x, k.y, k.hint, k.z);
  k.hint = proj.i; k.proj = proj;
  let surfaceProj = proj, onShortcut = false, scProj = null, scObj = null;
  for (const sc of (T.shortcuts || [])) {
    const sp = shortcutProject(sc, k.x, k.y);
    if (Math.abs(sp.lat) < sc.w / 2 + 24 && sp.endDist > 8 && Math.abs(proj.lat) > proj.w / 2 - 6 && Math.abs(sp.z - k.z) < 42) {
      onShortcut = true; surfaceProj = sp; scProj = sp; scObj = sc; break;
    }
  }
  k.onShortcut = onShortcut; k.shortcutObj = scObj;
  // 进度（捷径上按比例映射回主赛道）
  let s = proj.s;
  if (onShortcut && scObj) { s = wrapS(T, scObj.s1 + (scObj.s2 - scObj.s1) * (scProj.s / scObj.L)); }
  k.s = s; k.lat = proj.lat;
  // ---- 反重力区检测 ----
  k.antiGrav = !onShortcut && inAntiGrav(T, proj.s);
  // ---- 地面高度 ----
  const rInfo = onShortcut ? null : rampAt(T, proj.s);
  let gz = surfaceProj.z + (rInfo ? rInfo.h : 0);
  const hw = surfaceProj.w / 2, alat = Math.abs(surfaceProj.lat);
  let surface = "road";
  if (!onShortcut) {
    if (alat > hw) surface = inLavaEdge(T, proj.s) ? "lava" : "offroad";
  } else if (alat > hw) surface = "offroad";
  // 池子（岩浆 / 水）
  for (const p of T.pools) { if (dist(k.x, k.y, p.x, p.y) < p.r - 6 * sc) { surface = p.kind; break; } }
  // 泥潭
  let mud = false;
  for (const hz of T.hazards) if (hz.type === "mud" && hz.p && dist(k.x, k.y, hz.p.x, hz.p.y) < hz.r) mud = true;
  k.surface = surface; k.offroad = surface === "offroad" || mud;
  const wasGround = k.onGround;
  // ---- 掉入池子 ----
  if ((surface === "lava" || surface === "water") && k.z <= gz + 1 && k.onGround) { fallKart(k, surface); return; }
  // ---- 控制 ----
  const spinning = k.spinT > 0;
  let steer = spinning || !raceOn ? 0 : clamp(inp.steer, -1, 1);
  let throttle = spinning || !raceOn ? 0 : clamp(inp.throttle, 0, 1), brake = spinning || !raceOn ? 0 : clamp(inp.brake, 0, 1);
  k.steer = damp(k.steer, steer, 12, dt); k.throttle = throttle; k.brake = brake;
  const H = k.type.handle * (k.antiGrav ? 1.12 : 1), top = topSpeed(k) * (k.antiGrav ? 1.09 : 1);
  // 速度上限
  let cap = top;
  if (k.boostT > 0) cap = top * k.boostPow;
  else if (k.offroad) cap = top * PH.OFFROAD_MUL;
  if (k.slowT > 0) cap = Math.min(cap, top * 0.45);
  // ---- 跳跃 / 漂移 ----
  if (k.onGround && !spinning && raceOn && inp.driftEdge && k.hop <= 0 && k.speed > 40) {
    k.vz = PH.HOP_V; k.onGround = false; k.hopping = true; k.hop = 0.01; k.airFromRamp = false;
    k.driftIntent = steer !== 0 ? sgn(steer) : 0;
    sfx("hop");
  }
  if (!inp.drift) k.hopping = false;
  // 空中特技（从跳台起飞后按漂移键）
  if (!k.onGround && k.airFromRamp && !k.trickDone && inp.driftEdge && raceOn) { k.trickDone = true; k.trickT = PH.TRICK_DUR; sfx("trick"); }
  // 漂移进行中
  if (k.drift) {
    if (!inp.drift || k.speed < top * 0.25 || spinning || !raceOn) {
      // 释放：按蓄力等级喷射
      if (k.mtLevel > 0) { startBoost(k, PH.MT_POW + (k.mtLevel - 1) * 0.04, PH.MT_DUR[k.mtLevel - 1], "mt"); sfx("boost"); fxEvent("boostStart", k, { level: k.mtLevel }); if (!k.isAI) rumble(k.padIndex, 0.5, 0.9, 250); }
      k.drift = 0; k.charge = 0; k.mtLevel = 0;
    } else {
      const prevL = k.mtLevel;
      k.charge += dt * (1 + Math.max(0, steer * k.drift) * 0.6) * (0.8 + H * 0.3);
      k.mtLevel = k.charge >= PH.CHARGE[2] ? 3 : k.charge >= PH.CHARGE[1] ? 2 : k.charge >= PH.CHARGE[0] ? 1 : 0;
      if (k.mtLevel !== prevL) { sfx("spark" + k.mtLevel); if (!k.isAI) rumble(k.padIndex, 0.2 * k.mtLevel, 0.3, 80); }
      if (k.onGround) sfx("driftLoop");
    }
  }
  // ---- 转向 ----
  let turn = 0;
  const spdRatio = clamp(Math.abs(k.speed) / top, 0, 1.4);
  if (k.drift) {
    turn = k.drift * (PH.DRIFT_TURN + k.steer * k.drift * PH.DRIFT_STEER) * H * Math.min(1, spdRatio * 1.3 + 0.2);
  } else {
    const sf = clamp(Math.abs(k.speed) / 130, 0, 1) * (1.2 - 0.35 * Math.min(1, spdRatio));
    turn = k.steer * PH.TURN * H * sf * (k.speed < 0 ? -1 : 1);
    if (!k.onGround) turn *= k.gliding ? 0.85 : 0.35;
  }
  k.heading += turn * dt;
  // ---- 纵向速度 ----
  if (!spinning) {
    if (brake > 0.05 && k.speed > 20) k.speed -= PH.BRAKE * brake * dt;
    else if (brake > 0.05 && k.speed <= 20 && throttle < 0.2) k.speed = Math.max(-PH.REV_MAX, k.speed - PH.ACC * 0.6 * brake * dt);
    else if (throttle > 0.02) {
      const acc = PH.ACC * k.type.accel * throttle * (k.speed < 0 ? 1.8 : 1) * (k.boostT > 0 ? 1.6 : 1);
      if (k.speed < cap) k.speed = Math.min(cap, k.speed + acc * dt);
    }
    if (throttle < 0.02 && brake < 0.05) k.speed = k.speed > 0 ? Math.max(0, k.speed - PH.ROLL * dt) : Math.min(0, k.speed + PH.ROLL * dt);
  } else {
    k.speed = damp(k.speed, 0, 1.5, dt);
  }
  // 超出上限（越野 / 喷射结束）时平滑衰减
  if (k.speed > cap) k.speed = Math.max(cap, k.speed - (k.offroad && k.boostT <= 0 ? 900 : 420) * dt);
  if (k.drift && k.onGround) k.speed -= k.speed * 0.06 * dt;
  // ---- 速度向量 ----
  let moveH = k.heading;
  if (k.drift) moveH = k.heading - k.drift * PH.DRIFT_SLIDE * Math.min(1, spdRatio + 0.3);
  k.vx = Math.cos(moveH) * k.speed + k.kx; k.vy = Math.sin(moveH) * k.speed + k.ky;
  k.kx = damp(k.kx, 0, 3.5, dt); k.ky = damp(k.ky, 0, 3.5, dt);
  k.x += k.vx * dt; k.y += k.vy * dt;
  // ---- 高度（滑翔状态低重力滞空） ----
  const grav = k.gliding ? PH.GRAV * 0.32 : PH.GRAV;
  k.vz -= grav * dt;
  if (k.gliding && k.vz < -95) k.vz = -95;
  k.z += k.vz * dt;
  const proj2 = trackProject(T, k.x, k.y, k.hint, k.z);
  let gz2 = proj2.z;
  if (onShortcut && scObj) { const sp = shortcutProject(scObj, k.x, k.y); gz2 = sp.z; } else gz2 += rampHeight(T, proj2.s);
  gz = gz2; k.gz = gz;
  const wasRamp = !!rInfo;
  const wasGlider = !!(rInfo && rInfo.glider);
  if (k.z <= gz) {
    if (!k.onGround) {
      const impact = Math.max(0, -k.vz);
      k.squash = clamp(impact / 400, 0.15, 0.6);
      if (impact > 90) { sfx("land"); if (!k.isAI) rumble(k.padIndex, 0.3, 0.5, 120); }
      if (k.trickT > 0 || (k.trickDone && k.airFromRamp) || k.gliding) { startBoost(k, 1.32, 0.85, "trick"); sfx("boost"); fxEvent("boostStart", k, { level: 2 }); }
      k.trickT = 0; k.trickDone = false; k.airFromRamp = false; k.trickA = 0; k.gliding = false;
      if (k.driftIntent && inp.drift && Math.abs(k.speed) > top * 0.3 && !spinning && !k.drift) { k.drift = k.driftIntent; k.charge = 0; k.mtLevel = 0; fxEvent("driftStart", k); }
      k.driftIntent = 0;
    }
    k.z = gz; k.vz = 0; k.onGround = true; k.hop = 0; k.airT = 0;
  } else {
    k.onGround = false; k.airT += dt; k.hop = k.z - gz;
    if (wasGround && wasRamp && k.vz > -40) {
      k.airFromRamp = true;
      if (wasGlider) {
        k.gliding = true;
        k.vz = Math.max(k.vz, 135 + Math.abs(k.speed) * 0.32);
        startBoost(k, 1.24, 1.1, "glider");
        sfx("pad");
      } else {
        k.vz = Math.max(k.vz, 40 + Math.abs(k.speed) * 0.33);
      }
      fxEvent("launch", k);
    }
  }
  // 已经离地却仍然按住漂移且有方向：腾空中就进入漂移（标准卡丁车手感）
  if (!k.onGround && k.driftIntent && !k.drift && inp.drift && k.airT > 0.08 && !k.airFromRamp) { k.drift = k.driftIntent; k.charge = 0; k.mtLevel = 0; k.driftIntent = 0; fxEvent("driftStart", k); }
  if (k.trickT > 0) { k.trickT -= dt; k.trickA = TAU * easeInOut(1 - Math.max(0, k.trickT) / PH.TRICK_DUR); }
  // ---- 打转 ----
  if (k.spinT > 0) { k.spinT -= dt; k.spinA = k.spinDir * TAU * 2 * easeOut(1 - Math.max(0, k.spinT) / (PH.SPIN_DUR * 1.1)); if (k.spinT <= 0) k.spinA = 0; }
  // ---- 墙体：钳制在路肩外缘 ----
  const wallProj = onShortcut && scObj ? shortcutProject(scObj, k.x, k.y) : proj2;
  const limit = wallProj.w / 2 + (onShortcut ? 22 : OFFROAD) - PH.KART_R * 0.6;
  if (Math.abs(wallProj.lat) > limit) {
    const nx = -wallProj.ty, ny = wallProj.tx, over = Math.abs(wallProj.lat) - limit, sd = sgn(wallProj.lat);
    k.x -= nx * sd * over; k.y -= ny * sd * over;
    const vn = k.vx * nx * sd + k.vy * ny * sd;   // 朝墙的速度分量
    if (vn > 60) {
      const hitStrength = clamp(vn / 400, 0.2, 1);
      k.speed *= 1 - 0.35 * hitStrength; k.kx -= nx * sd * vn * 0.35; k.ky -= ny * sd * vn * 0.35;
      // 车头稍微被墙"掰"回赛道方向
      const tangA = Math.atan2(wallProj.ty, wallProj.tx);
      k.heading += angDiff(tangA, k.heading) * 0.35 * hitStrength;
      sfx("wall"); k.bumpT = 0.25; fxEvent("wallHit", k, { nx: nx * sd, ny: ny * sd, str: hitStrength });
      if (!k.isAI) rumble(k.padIndex, 0.6 * hitStrength, 0.3, 150);
    } else { k.kx -= nx * sd * Math.max(0, vn); k.ky -= ny * sd * Math.max(0, vn); }
  }
  // ---- 喷射 ----
  if (k.boostT > 0) { k.boostT -= dt; if (k.boostT <= 0) { k.boostT = 0; k.boostKind = ""; } }
  // ---- 车轮动画 ----
  k.wheelA += k.speed / 4.5 * dt;
  // ---- 逆行检测 ----
  const vdot = k.vx * proj2.tx + k.vy * proj2.ty;
  if (vdot < -70 && !k.finished) k.wrongT += dt; else k.wrongT = Math.max(0, k.wrongT - dt * 2);
  k.wrongWay = k.wrongT > 1.0;
  // ---- 检查点 / 圈数 ----
  const cp = checkpointOf(T, k.s);
  if (cp === (k.cp + 1) % N_CHECKPOINTS) {
    k.cp = cp;
    if (cp === 0) { k.lap++; k.lapEvent = true; }
  } else if (cp === (k.cp - 1 + N_CHECKPOINTS) % N_CHECKPOINTS && !k.finished) {
    if (k.cp === 0) k.lap--;
    k.cp = cp;
  }
  k.progress = (k.lap - 1) * T.L + k.s;
}

/** 卡丁车之间的碰撞（圆形，质量加权） */
function collideKarts(karts) {
  for (let i = 0; i < karts.length; i++) {
    const a = karts[i]; if (a.falling) continue;
    for (let j = i + 1; j < karts.length; j++) {
      const b = karts[j]; if (b.falling) continue;
      if (Math.abs(a.z - b.z) > 26) continue;
      const ra = PH.KART_R * kartScale(a), rb = PH.KART_R * kartScale(b);
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy), min = ra + rb;
      if (d >= min || d < 0.001) continue;
      const nx = dx / d, ny = dy / d, ma = kartMass(a), mb = kartMass(b), tot = ma + mb, over = min - d;
      a.x -= nx * over * (mb / tot); a.y -= ny * over * (mb / tot);
      b.x += nx * over * (ma / tot); b.y += ny * over * (ma / tot);
      const rvx = b.vx - a.vx, rvy = b.vy - a.vy, vn = rvx * nx + rvy * ny;
      if (vn < 0) {
        const imp = -vn * 0.9;
        a.kx -= nx * imp * (mb / tot) * 1.4; a.ky -= ny * imp * (mb / tot) * 1.4;
        b.kx += nx * imp * (ma / tot) * 1.4; b.ky += ny * imp * (ma / tot) * 1.4;
        if (imp > 90) {
          sfx("bump"); a.bumpT = 0.2; b.bumpT = 0.2;
          // 重车撞轻车（速度差大）：轻车被撞打转
          const heavy = ma > mb * 1.35 ? a : mb > ma * 1.35 ? b : null;
          if (heavy && imp > 220) { const light = heavy === a ? b : a; if (light.spinT <= 0 && light.boostT <= 0) spinOut(light, nx > 0 ? 1 : -1, 0.8); }
          const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: Math.max(a.z, b.z) + 8 };
          FX_QUEUE.push({ kind: "bump", x: mid.x, y: mid.y, z: mid.z, str: imp / 300 });
          if (!a.isAI) rumble(a.padIndex, 0.4, 0.4, 120);
          if (!b.isAI) rumble(b.padIndex, 0.4, 0.4, 120);
        }
      }
    }
  }
}

/** 尾流：跟在前车正后方积累后获得小幅加速 */
function updateSlipstream(karts, T, dt) {
  for (const k of karts) {
    if (k.falling || k.speed < 150 || k.slipCd > 0) { k.slipT = Math.max(0, k.slipT - dt); continue; }
    let found = false;
    for (const o of karts) {
      if (o === k || o.falling) continue;
      let ds = o.s - k.s; if (ds < -T.L / 2) ds += T.L; if (ds > T.L / 2) ds -= T.L;
      if (ds > 30 && ds < 240 && Math.abs(o.lat - k.lat) < 26 && o.speed > 200) { found = true; break; }
    }
    if (found) { k.slipT += dt; if (k.slipT > 0.9) { startBoost(k, PH.SLIP_POW, PH.SLIP_DUR, "slip"); k.slipT = 0; k.slipCd = 2.5; sfx("slip"); fxEvent("boostStart", k, { level: 1 }); } }
    else k.slipT = Math.max(0, k.slipT - dt * 2);
  }
}
