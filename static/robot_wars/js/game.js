"use strict";
// =====================================================================
//  机器人大战 · 游戏状态机：大厅 / 开场介绍 / 倒计时 / 对战 / KO / 裁判判定 / 结算
//  伤害与出局结算、物理回调、输入采集、慢镜头
// =====================================================================

const ROUND_TIME = 180;
const MAX_SLOTS = 4;

const G = {
  phase: "lobby", phaseT: 0, time: 0, timeLeft: ROUND_TIME,
  slots: [], total: 2, aiLevel: 1,
  robots: [], house: [], all: [],
  winner: null, results: null, resultsReadyAt: 0, lastResult: "",
  paused: false, slow: 1, slowT: 0, slowScale: 1,
  hitStop: 0, hitFlash: { t: 0, color: "#fff", strength: 0 },
  camMode: "broadcast", showHelp: false, showStats: false,
  intro: { idx: -1, t: 0 }, countdown: 0, koT: 0, judgesT: 0,
  fightNo: 0,
};
window.G = G;

function newSlot() { return { active: false, isAI: false, typeIdx: 0, padIndex: -1, kbIndex: -1, name: "" }; }
function resetSlots() { G.slots = []; for (let i = 0; i < MAX_SLOTS; i++) G.slots.push(newSlot()); }
resetSlots();

const humanSlots = () => G.slots.filter(s => s.active);
const padSlot = idx => G.slots.find(s => s.active && s.padIndex === idx);
const kbSlot = idx => G.slots.find(s => s.active && s.kbIndex === idx);

function setPhase(p) { G.phase = p; G.phaseT = 0; }

// =====================================================================
//  大厅
// =====================================================================
function joinSlot(o) {
  const s = G.slots.find(x => !x.active);
  if (!s) return null;
  s.active = true; s.padIndex = o.padIndex === undefined ? -1 : o.padIndex; s.kbIndex = o.kbIndex === undefined ? -1 : o.kbIndex;
  s.typeIdx = randi(0, ROBOT_TYPE_LIST.length - 1); s.name = pick(ROBOT_NAMES[ROBOT_TYPE_LIST[s.typeIdx]]);
  sfx("join"); ensureAudio();
  return s;
}
function leaveSlot(s) { Object.assign(s, newSlot()); sfx("leave"); }
function slotType(s, delta) {
  const n = ROBOT_TYPE_LIST.length;
  s.typeIdx = (s.typeIdx + delta + n) % n;
  s.name = pick(ROBOT_NAMES[ROBOT_TYPE_LIST[s.typeIdx]]);
  sfx("ui");
}
function setTotal(n) { G.total = clamp(n, 2, 4); sfx("ui"); }
function cycleAI() { G.aiLevel = (G.aiLevel + 1) % 3; sfx("ui"); }

function updateLobby(dt) {
  // 手柄
  for (const p of PADS) {
    if (!p) continue;
    const s = padSlot(p.index);
    if (!s) { if (p.aEdge || p.startEdge) joinSlot({ padIndex: p.index }); continue; }
    if (p.leftEdge || p.lbEdge) slotType(s, -1);
    if (p.rightEdge || p.rbEdge) slotType(s, 1);
    if (p.upEdge) setTotal(G.total + 1);
    if (p.downEdge) setTotal(G.total - 1);
    if (p.yEdge) cycleAI();
    if (p.bEdge) leaveSlot(s);
    if (p.startEdge || p.aEdge) tryStart();
  }
  // 键盘
  for (let i = 0; i < 2; i++) {
    const m = KEYMAPS[i], s = kbSlot(i);
    if (kbEdge(m.join)) { if (!s) joinSlot({ kbIndex: i }); else tryStart(); continue; }
    if (!s) continue;
    if (kbEdge(m.left)) slotType(s, -1);
    if (kbEdge(m.right)) slotType(s, 1);
    if (kbEdge(m.up)) setTotal(G.total + 1);
    if (kbEdge(m.down)) setTotal(G.total - 1);
    if (m.taunt.some(kbEdge)) leaveSlot(s);
  }
  for (const k of ["Digit2", "Digit3", "Digit4"]) if (kbEdge(k)) setTotal(+k.slice(5));
  if (kbEdge("Tab")) cycleAI();
}
function tryStart() {
  if (humanSlots().length === 0) return;
  startFight(false);
}

// =====================================================================
//  开战
// =====================================================================
function startFight(rematch) {
  ensureAudio();
  G.fightNo++;
  fightDebt = G.hitStop = 0;
  const humans = humanSlots();
  const total = Math.max(G.total, humans.length, 2);
  const spawns = total === 2 ? [SPAWNS[0], SPAWNS[1]] : SPAWNS.slice(0, total);
  const prev = rematch ? G.robots : null;
  physClear();
  G.robots = []; G.house = [];
  const usedNames = new Set(), usedTypes = [];
  let k = 0;
  for (const s of humans) {
    const typeId = ROBOT_TYPE_LIST[s.typeIdx], sp = spawns[k];
    const r = createRobot({ slot: k, typeId, color: PLAYER_COLORS[k], name: s.name, padIndex: s.padIndex, kbIndex: s.kbIndex, x: sp.x, z: sp.z, h: sp.h });
    usedNames.add(r.name); usedTypes.push(typeId);
    G.robots.push(r); physAdd(r.body); k++;
  }
  while (k < total) {
    const sp = spawns[k];
    const unused = ROBOT_TYPE_LIST.filter(t => usedTypes.indexOf(t) === -1);
    let typeId = prev && prev[k] ? prev[k].type.id : pick(unused.length ? unused : ROBOT_TYPE_LIST);
    let name = prev && prev[k] ? prev[k].name : pick(ROBOT_NAMES[typeId]);
    let guard = 0; while (usedNames.has(name) && guard++ < 8) name = pick(ROBOT_NAMES[typeId]);
    const r = createRobot({ slot: k, typeId, color: PLAYER_COLORS[k], name, isAI: true, aiLevel: G.aiLevel, x: sp.x, z: sp.z, h: sp.h });
    initAI(r); usedNames.add(name); usedTypes.push(typeId);
    G.robots.push(r); physAdd(r.body); k++;
  }
  for (let i = 0; i < 2; i++) { const h = createHouseRobot(i); G.house.push(h); physAdd(h.body); }
  G.all = G.robots.concat(G.house);
  resetArena();
  G.time = 0; G.timeLeft = ROUND_TIME; G.winner = null; G.results = null; G.paused = false;
  G.slow = 1; G.slowT = 0; G.slowScale = 1;
  G.intro = { idx: -1, t: 0 };
  TICKER.length = FLOATERS.length = FX.length = 0;
  setPhase("intro");
  if (window.onFightStart) window.onFightStart();
  crowdTarget = 0.3;
}

function updateIntro(dt) {
  G.intro.t -= dt;
  if (G.intro.t <= 0) {
    G.intro.idx++;
    if (G.intro.idx >= G.robots.length) { setPhase("countdown"); G.countdown = 2.999; sfx("beep"); return; }
    G.intro.t = 1.0;
    const r = G.robots[G.intro.idx];
    fx("actioncam", r.body.x, 0.6, r.body.z, { slow: 1, dur: 1.0, intro: true, robot: r });
    sfx("ui"); crowdCheer(0.15);
  }
  if (anySkip()) { G.intro.idx = G.robots.length; G.intro.t = 0; }
}
function anySkip() {
  if (kbEdge("Space") || kbEdge("Enter") || kbEdge("Escape")) return true;
  for (const p of PADS) if (p && (p.aEdge || p.startEdge)) return true;
  return false;
}
function updateCountdown(dt) {
  const prev = Math.ceil(G.countdown);
  G.countdown -= dt;
  const cur = Math.ceil(G.countdown);
  if (cur !== prev && cur > 0) sfx("beep");
  if (G.countdown <= 0) {
    setPhase("fight"); sfx("beepHi"); crowdCheer(0.5);
    say("ACTIVATE！比赛开始！", "#ffd23f");
    fx("flash", 0, 2, 0, { color: "#fff", size: 6 });
  }
}

// =====================================================================
//  输入采集
// =====================================================================
function collectInputs() {
  for (const r of G.robots) {
    if (r.isAI || r.out) continue;
    const inp = r.input;
    inp.throttle = 0; inp.steer = 0; inp.weapon = 0; inp.boost = false; inp.srimech = false; inp.tauntEdge = false;
    const p = r.padIndex >= 0 ? PADS[r.padIndex] : null;
    if (p) {
      inp.steer = p.mx; inp.throttle = -p.my;
      inp.weapon = Math.max(p.rt, p.a ? 1 : 0);
      inp.boost = p.rb || p.lt > 0.5;
      inp.srimech = p.b; inp.tauntEdge = p.xEdge;
    }
    if (r.kbIndex >= 0) {
      const k = readKeyboard(r.kbIndex);
      if (k.steer) inp.steer = k.steer; if (k.throttle) inp.throttle = k.throttle;
      inp.weapon = Math.max(inp.weapon, k.weapon); inp.boost = inp.boost || k.boost; inp.srimech = inp.srimech || k.srimech; inp.tauntEdge = inp.tauntEdge || k.tauntEdge;
    }
  }
}
/** 全局按键：暂停 / 镜头 / 静音 / 帮助 */
function globalInputs() {
  let pause = kbEdge("KeyP") || kbEdge("Escape"), camCycle = kbEdge("KeyC"), freeCam = kbEdge("KeyV"), quit = kbEdge("Backspace");
  for (const p of PADS) {
    if (!p) continue;
    if (p.startEdge) pause = true;
    if (p.lbEdge) camCycle = true;
    if (p.backEdge) freeCam = true;
    if (p.yEdge && G.paused) quit = true;
  }
  if (kbEdge("KeyM")) toggleMute();
  if (kbEdge("KeyF")) G.showStats = !G.showStats;
  if (kbEdge("KeyH")) G.showHelp = !G.showHelp;
  const inFight = G.phase === "fight" || G.phase === "countdown";
  if (inFight && pause) { G.paused = !G.paused; sfx("ui"); }
  if (G.paused && quit) { G.paused = false; toLobby(); return; }
  if (camCycle) { const modes = ["broadcast", "follow", "free"]; G.camMode = modes[(modes.indexOf(G.camMode) + 1) % 3]; sfx("ui"); }
  if (freeCam) { G.camMode = G.camMode === "free" ? "broadcast" : "free"; sfx("ui"); }
}

// =====================================================================
//  伤害与出局
// =====================================================================
function applyDamage(target, amount, attacker, kind) {
  if (target.isHouse) { target.flashT = 0.1; if (kind === "hammer") target.stunT = 0.4; if (attacker) attacker.score.aggression += 0.5; return; }
  if (target.out) return;
  const before = target.hp;
  target.hp = Math.max(0, target.hp - amount);
  target.flashT = 0.12;
  if (attacker && attacker !== target && !attacker.isHouse) { attacker.score.damage += amount; target.lastHitBy = attacker; target.lastHitT = G.time; }
  else if (attacker && attacker.isHouse) { target.lastHitT = G.time; }
  if (amount >= 1) fx("text", target.body.x, 1.6, target.body.z, { text: "-" + Math.round(amount), color: attacker ? attacker.color : "#ff8a3f", big: amount >= 12 });
  // 打击感：重击时短暂定帧 + 屏幕边缘闪光 + 镜头冲击
  if (amount >= 7 && kind !== "flame" && kind !== "clamp") {
    G.hitStop = Math.max(G.hitStop, Math.min(0.12, 0.04 + amount * 0.004));
    fx("punch", 0, 0, 0, { amount: Math.min(1, amount / 25) });
    const humanTarget = !target.isAI, humanAttacker = attacker && !attacker.isAI && !attacker.isHouse;
    if (humanTarget) screenFlash("#ff2a2a", Math.min(0.55, 0.2 + amount * 0.015));
    else if (humanAttacker) screenFlash(attacker.color, Math.min(0.35, 0.1 + amount * 0.01));
  }
  if (before > 0 && target.hp <= 0) immobilise(target, attacker);
}
function screenFlash(color, strength) {
  if (strength <= G.hitFlash.strength * G.hitFlash.t * 2) return;
  G.hitFlash.t = 0.35; G.hitFlash.color = color; G.hitFlash.strength = strength;
}
function immobilise(r, attacker) {
  r.hp = 0;
  const b = r.body;
  sfx("explode"); crowdCheer(0.65);
  fx("sparks", b.x, 0.75, b.z, { color: "#ffe08a", n: 85, speed: 15 });
  fx("debris", b.x, 0.75, b.z, { color: r.color, n: 22 });
  fx("armor", b.x, 0.65, b.z, { color: r.color, nx: 1, nz: 0.4 });
  fx("armor", b.x, 0.65, b.z, { color: "#4a5260", nx: -0.9, nz: -0.5 });
  fx("scorch", b.x, 0.02, b.z, { kind: "burn", size: 1.85 });
  fx("arc", b.x - 0.5, 0.35, b.z - 0.4, { tx: b.x + 0.5, ty: 0.85, tz: b.z + 0.4, color: "#9cf6ff" });
  fx("smoke", b.x, 0.9, b.z, { color: "#1e2024", size: 2.5, n: 9 });
  fx("flash", b.x, 1, b.z, { color: "#ffb347", size: 3.2 });
  fx("burst", b.x, 1, b.z, { color: "#fff0b0", size: 3.8 });
  fx("shock", b.x, 0.3, b.z, { color: "#ffb347", size: 6 });
  fx("shake", 0, 0, 0, { amount: 1.4 });
  fx("punch", 0, 0, 0, { amount: 1 });
  screenFlash("#ffffff", 0.5);
  fx("actioncam", b.x, 0.5, b.z, { slow: 0.25, dur: 1.4, big: true });
  if (r.w.clampTarget) releaseClamp(r, false);
  if (r.clampedBy) releaseClamp(r.clampedBy, false);
  if (r.padIndex >= 0) rumble(r.padIndex, 1, 1, 700);
  say(attacker && !attacker.isHouse ? `${attacker.name} 击穿电控核心，把 ${r.name} 彻底打瘫！裁判开始读秒！` : `${r.name} 主电源短路瘫痪！裁判开始读秒！`, "#ff3b2f");
}
function eliminate(r, reason) {
  if (r.out) return;
  r.out = true; r.alive = false; r.outReason = reason; r.outT = G.time; r.countOut = -1;
  if (r.w.clampTarget) releaseClamp(r, false);
  if (r.clampedBy) releaseClamp(r.clampedBy, false);
  for (const h of G.house) if (h.target === r) h.target = null;
  const credit = r.lastHitBy && G.time - r.lastHitT < 6 ? r.lastHitBy : null;
  if (credit && !credit.out) { credit.score.control += reason === "pit" ? 15 : 8; credit.score.damage += 10; }
  const text = reason === "pit" ? `${r.name} 坠入深渊，出局！` : reason === "counted" ? `${r.name} 被读秒淘汰！` : `${r.name} 被 KO！`;
  say(text, "#ffd23f"); crowdCheer(0.6);
  if (reason !== "pit") { sfx("gavel"); fx("ring", r.body.x, 0.4, r.body.z, { color: "#ffd23f", size: 3 }); }
}
function toLobby() {
  setPhase("lobby"); G.paused = false; G.slow = 1; G.slowT = 0;
  physClear(); G.robots = []; G.house = []; G.all = [];
  if (window.onFightEnd) window.onFightEnd();
  crowdTarget = 0.15;
}

// ---------- 物理回调 ----------
PHYS.onBodyCollide = (a, b, rel, nx, nz, wedgeWin) => {
  const ra = a.owner, rb = b.owner;
  if (!ra || !rb) return;
  if (wedgeWin > 0 && !ra.isHouse && !rb.isHouse) ra.score.control += 0.22;
  else if (wedgeWin < 0 && !ra.isHouse && !rb.isHouse) rb.score.control += 0.22;
  if (rel < 2.1) return;
  const now = G.time;
  if (ra.lastColT && now - ra.lastColT < 0.22 && rb.lastColT && now - rb.lastColT < 0.22) return;
  ra.lastColT = rb.lastColT = now;
  const ar = a.support(nx, nz), br = b.support(nx, nz);
  const mx = a.x + nx * ar, mz = a.z + nz * ar;
  const reducedMass = a.mass * b.mass / (a.mass + b.mass);
  const k = Math.min(13, (rel - 2.1) * 0.72 * Math.sqrt(reducedMass / 65));
  const slip = (b.vz - a.vz) * nx - (b.vx - a.vx) * nz + a.av * ar + b.av * br;
  const tangent = clamp(slip * 0.45, -3, 3);
  const aBoost = ra.boostT > 0, bBoost = rb.boostT > 0;
  const dmgToA = k * (b.mass / a.mass) * (bBoost ? 2.4 : 1) * (ra.isHouse ? 0 : 1);
  const dmgToB = k * (a.mass / b.mass) * (aBoost ? 2.4 : 1) * (rb.isHouse ? 0 : 1);
  if (dmgToA > 0.8) { applyDamage(ra, dmgToA, rb, "ram"); checkArmorDamage(ra, rb); }
  if (dmgToB > 0.8) { applyDamage(rb, dmgToB, ra, "ram"); checkArmorDamage(rb, ra); }
  if (aBoost) ra.score.aggression += 2; if (bBoost) rb.score.aggression += 2;
  if (aBoost && dmgToB > 6) say(`${ra.name} 过载冲撞正中 ${rb.name}！`, ra.color);
  if (bBoost && dmgToA > 6) say(`${rb.name} 过载冲撞正中 ${ra.name}！`, rb.color);
  fx("sparks", mx, 0.48, mz, { color: "#ffd990", n: Math.round(12 + k * 6), speed: 6 + k * 1.2, dirx: nx - nz * tangent, dirz: nz + nx * tangent });
  if (k > 3.8) {
    fx("flash", mx, 0.55, mz, { color: "#ffc078", size: k * 0.11 });
    fx("debris", mx, 0.42, mz, { color: "#918b80", n: Math.ceil(k) });
    fx("smoke", mx, 0.26, mz, { size: 0.8, n: 3 });
    fx("scorch", mx, 0, mz, { kind: "gouge", ang: Math.atan2(nx, nz), size: k * 0.13 });
    sfx("clangBig");
    fx("shake", 0, 0, 0, { amount: Math.min(1, k * 0.14) });
    fx("shock", mx, 0.35, mz, { color: "#ffd9a0", size: 2 + k * 0.3 });
    fx("burst", mx, 0.6, mz, { color: "#fff3c0", size: 1.1 + k * 0.14 });
  } else sfx("clang");
  if (ra.padIndex >= 0) rumble(ra.padIndex, Math.min(1, k * 0.15), 0.4, 150);
  if (rb.padIndex >= 0) rumble(rb.padIndex, Math.min(1, k * 0.15), 0.4, 150);
  crowdCheer(Math.min(0.2, k * 0.03));
};
PHYS.onWallHit = (b, vn, side) => {
  const r = b.owner;
  if (!r || r.isHouse) return;
  const now = G.time;
  if (now - b.lastWallHit < 0.28) return;
  b.lastWallHit = now;
  const wx = b.x + (side === "E" ? b.r : side === "W" ? -b.r : 0), wz = b.z + (side === "N" ? b.r : side === "S" ? -b.r : 0);
  if (vn > 5.6) {
    const dmg = (vn - 5.6) * 1.25;
    const credit = r.lastHitBy && now - r.lastHitT < 2.8 ? r.lastHitBy : null;
    applyDamage(r, dmg, credit, "spike");
    checkArmorDamage(r, credit);
    if (credit) credit.score.control += 2.2;
    fx("sparks", wx, 0.42, wz, { color: "#ffe08a", n: 24, speed: 8 });
    fx("scorch", wx * 0.94, 0.02, wz * 0.94, { kind: "gouge", size: 0.7, ang: b.h });
    sfx("clangBig"); fx("shake", 0, 0, 0, { amount: 0.34 });
    if (dmg > 5) say(`${r.name} 猛烈撞进墙边旋转绞龙 Screws！`, "#ff9b3d");
  } else {
    sfx("clang");
    fx("sparks", wx, 0.36, wz, { color: "#ffd990", n: 8, speed: 5 });
  }
  if (r.padIndex >= 0) rumble(r.padIndex, Math.min(1, vn * 0.1), 0.3, 120);
};
PHYS.onLand = (b, impact) => {
  const r = b.owner;
  if (!r) return;
  sfx("land"); fx("smoke", b.x, 0.2, b.z, { color: "#777", size: 1.4, n: 4 });
  fx("shake", 0, 0, 0, { amount: Math.min(0.6, impact * 0.05) });
  if (r.isHouse) return;
  if (impact > 6) applyDamage(r, (impact - 6) * 0.6, r.lastHitBy && G.time - r.lastHitT < 3 ? r.lastHitBy : null, "land");
  if (r.flipPending) {
    r.flipPending = false; r.inverted = true;
    say(`${r.name} 底朝天了！快按自翻正！`, r.color);
    fx("text", b.x, 2, b.z, { text: "翻倒！", color: r.color, big: true });
    crowdCheer(0.3);
  }
  if (r.padIndex >= 0) rumble(r.padIndex, 0.7, 0.4, 200);
};
PHYS.onPitFall = (b) => {
  const r = b.owner;
  if (!r) return;
  sfx("pitFall");
  fx("actioncam", b.x, 0.3, b.z, { slow: 0.3, dur: 1.4, big: true });
  if (r.isHouse) { r.out = true; return; }
  r.fallingOut = true;
  say(`${r.name} 掉进了深渊！`, "#ff3b2f");
  if (r.w.clampTarget) releaseClamp(r, false);
  if (r.clampedBy) releaseClamp(r.clampedBy, false);
  if (r.padIndex >= 0) rumble(r.padIndex, 1, 1, 600);
};

// =====================================================================
//  对战主循环
// =====================================================================
function updateFight(dt) {
  G.time += dt; G.timeLeft -= dt;
  for (const r of G.robots) if (r.isAI) aiThink(r, dt, G.robots);
  for (const r of G.robots) updateRobot(r, dt, G.all);
  for (const h of G.house) updateHouseRobot(h, dt, G.robots);
  const sub = 2, sdt = dt / sub;
  for (let i = 0; i < sub; i++) stepPhysics(sdt);
  updateArena(dt, G.robots);
  // 读秒 / 掉坑 / 进攻性统计
  const alive = [];
  for (const r of G.robots) {
    if (r.out) continue;
    if (r.fallingOut && r.body.y < -4) { eliminate(r, "pit"); continue; }
    const down = r.hp <= 0 || r.inverted;
    if (down && r.countOut < 0 && r.body.grounded && r.srimechT <= 0) { r.countOut = COUNT_OUT; r.countBeep = COUNT_OUT; }
    if (!down && r.countOut >= 0) r.countOut = -1;
    if (r.countOut >= 0 && r.srimechT <= 0) {
      r.countOut -= dt;
      if (Math.ceil(r.countOut) < r.countBeep) { r.countBeep = Math.ceil(r.countOut); if (r.countBeep > 0 && r.countBeep <= 5) sfx("beep"); }
      if (r.countOut <= 0) { eliminate(r, r.hp <= 0 ? "ko" : "counted"); continue; }
    }
    // 进攻性：靠近并朝向敌人
    for (const o of G.robots) {
      if (o === r || o.out) continue;
      const d = dist2(r.body.x, r.body.z, o.body.x, o.body.z);
      if (d < 4.5 && Math.abs(angDiff(Math.atan2(o.body.x - r.body.x, o.body.z - r.body.z), r.body.h)) < 0.8 && r.body.speed > 1) r.score.aggression += dt * 0.6;
    }
    alive.push(r);
  }
  // 慢镜头衰减
  if (G.slowT > 0) { G.slowT -= dt / Math.max(G.slow, 0.1); G.slow = lerp(G.slow, G.slowScale, 0.106); if (G.slowT <= 0) G.slowScale = 1; }
  else G.slow = lerp(G.slow, 1, 0.041);
  // 刀盘 / 滚筒 / 电锯 呼啸
  let maxRpm = 0;
  for (const r of G.robots) if ((r.type.family === "spinner" || r.type.family === "drum" || r.type.family === "saw") && !r.out) maxRpm = Math.max(maxRpm, r.w.rpm / r.type.rpmMax);
  updateSpinnerWhine(maxRpm);
  // 结束判定
  if (alive.length <= 1) {
    G.winner = alive[0] || null;
    setPhase("ko"); G.koT = 2.2; G.slow = 0.25; G.slowT = 0;
    if (G.winner) { say(`${G.winner.name} 是最后站着的机器人！`, G.winner.color); fx("actioncam", G.winner.body.x, 0.5, G.winner.body.z, { slow: 0.3, dur: 2.0, robot: G.winner, big: true }); }
    else say("双双倒下！交由裁判判定！", "#ffd23f");
    return;
  }
  if (G.timeLeft <= 0) {
    G.timeLeft = 0; setPhase("judges"); G.judgesT = 4.5; sfx("gavel"); sfx("beepHi");
    say("时间到！进入裁判判定环节！", "#ffd23f");
    return;
  }
  if (G.timeLeft < 10.5 && Math.ceil(G.timeLeft) !== Math.ceil(G.timeLeft + dt)) sfx("beep");
}

function updateKO(dt) {
  G.koT -= dt;
  G.slow = lerp(G.slow, G.koT > 1.2 ? 0.25 : 1, 0.1);
  collectInputs();
  for (const r of G.robots) updateRobot(r, dt * G.slow, G.all);
  stepPhysics(dt * G.slow); updateArena(dt * G.slow, G.robots);
  if (G.koT <= 0) finishFight();
}
function updateJudges(dt) {
  G.judgesT -= dt;
  for (const h of G.house) updateHouseRobot(h, dt, G.robots);
  stepPhysics(dt); updateArena(dt, G.robots);
  if (G.judgesT <= 0) finishFight();
}
/** 结算：计算裁判分数 */
function finishFight() {
  const alive = G.robots.filter(r => !r.out);
  const pool = alive.length ? alive : G.robots;
  const maxOf = k => Math.max(0.001, ...G.robots.map(r => r.score[k]));
  const rows = G.robots.map(r => {
    const dmg = r.score.damage / maxOf("damage") * 5, agg = r.score.aggression / maxOf("aggression") * 5, ctl = r.score.control / maxOf("control") * 5;
    return { r, dmg, agg, ctl, total: dmg + agg + ctl + (r.out ? -3 : 0), alive: !r.out };
  });
  rows.sort((a, b) => (b.total - a.total) || (b.r.hp / b.r.maxHp - a.r.hp / a.r.maxHp));
  let winner = G.winner;
  let byJudges = false;
  if (!winner) { const cand = rows.filter(x => pool.indexOf(x.r) !== -1); winner = cand.length ? cand[0].r : null; byJudges = true; }
  G.results = { rows, winner, byJudges, reason: byJudges ? (alive.length > 1 ? "裁判判定" : "双双倒下 · 裁判判定") : (winner && winner.hp > 0 ? "KO 胜利" : "淘汰胜利") };
  G.winner = winner;
  setPhase("results"); G.resultsReadyAt = performance.now() + 1400;
  G.slow = 1; G.slowT = 0;
  sfx("win"); crowdCheer(1);
  if (winner && winner.padIndex >= 0) rumble(winner.padIndex, 0.5, 1, 800);
}
function updateResults(dt) {
  collectInputs();
  for (const r of G.robots) updateRobot(r, dt, G.all);
  stepPhysics(dt); updateArena(dt, G.robots);
  if (performance.now() < G.resultsReadyAt) return;
  let again = kbEdge("Space") || kbEdge("Enter"), back = kbEdge("Escape") || kbEdge("Backspace");
  for (const p of PADS) { if (!p) continue; if (p.aEdge || p.startEdge) again = true; if (p.bEdge) back = true; }
  if (again) startFight(true);
  else if (back) toLobby();
}

// 120 Hz 输入驱动与攻击判定，每个逻辑步再求解两次接触。慢镜头只缩短模拟时间。
const FIGHT_STEP = 1 / 120;
let fightDebt = 0;
function advanceFight(dt) {
  fightDebt = Math.min(fightDebt + dt, 0.05);
  collectInputs();
  while (fightDebt >= FIGHT_STEP && G.phase === "fight") {
    fightDebt -= FIGHT_STEP;
    if (G.hitStop > 0) {
      G.hitStop = Math.max(0, G.hitStop - FIGHT_STEP);
      continue;
    }
    updateFight(FIGHT_STEP * G.slow);
    for (const r of G.robots) r.input.tauntEdge = false;
  }
}

/** 主逻辑帧（dt 为真实秒） */
function gameTick(dt) {
  pollPads();
  globalInputs();
  switch (G.phase) {
    case "lobby": updateLobby(dt); break;
    case "intro": updateIntro(dt); break;
    case "countdown": if (!G.paused) updateCountdown(dt); break;
    case "fight":
      if (G.paused) break;
      advanceFight(dt); break;
    case "ko": updateKO(dt); break;
    case "judges": updateJudges(dt); break;
    case "results": updateResults(dt); break;
  }
  G.phaseT += dt;
  G.hitFlash.t = Math.max(0, G.hitFlash.t - dt);
  updateCrowd(dt, G.phase === "fight" ? 0.3 : G.phase === "lobby" ? 0.12 : 0.22);
  endFrameInput();
}

// ---------- 键盘事件 ----------
addEventListener("keydown", e => {
  if (GAME_KEYS.has(e.code)) e.preventDefault();
  if (e.repeat) return;
  ensureAudio();
  if (!keysDown.has(e.code)) { keysDown.set(e.code, performance.now()); keyEdges.add(e.code); }
});
addEventListener("keyup", e => { keysDown.delete(e.code); });
addEventListener("blur", clearInput);
