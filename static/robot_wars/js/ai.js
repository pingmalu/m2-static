"use strict";
// =====================================================================
//  机器人大战 · AI：参赛机器人电脑玩家（三档难度）+ 巡场机器人
// =====================================================================

/** 难度参数：反应间隔 / 瞄准误差 / 进攻欲望 / 躲避危险的意识 / 冲刺概率 */
const AI_LEVELS = [
  { name: "新手", think: 0.55, aimErr: 0.45, aggro: 0.5, hazardAware: 0.4, boostP: 0.2, srimechDelay: 2.0 },
  { name: "职业", think: 0.3, aimErr: 0.2, aggro: 0.75, hazardAware: 0.8, boostP: 0.45, srimechDelay: 0.9 },
  { name: "冠军", think: 0.15, aimErr: 0.08, aggro: 0.95, hazardAware: 1.0, boostP: 0.7, srimechDelay: 0.35 },
];

function initAI(r) {
  r.ai = { thinkT: 0, target: null, retargetT: 0, goal: { x: r.body.x, z: r.body.z }, mode: "hunt", modeT: 0, srimechT: 0, strafeDir: Math.random() < 0.5 ? -1 : 1, lastHp: r.hp, wanderAng: rand(TAU) };
}

/** 位置是否处于危险区域（开启的深渊 / 喷火喷口 / Killsaws / 粉碎锤 / CPZ / 弹射板） */
function hazardAt(x, z, margin) {
  const A = ARENA;
  if ((A.pit.open || A.pit.timer >= 0) && dist2(x, z, A.pit.x, A.pit.z) < A.pit.r + margin) return 2;
  for (const f of A.flames) {
    const t = (A.time + f.phase) % A.flamePeriod;
    if (t < A.flameOn + 0.6 || t > A.flamePeriod - 0.4) if (Math.abs(x - f.x) < f.w / 2 + margin && Math.abs(z - f.z) < f.d / 2 + margin) return 1;
  }
  if (A.killsaws) {
    for (const ks of A.killsaws) {
      if ((ks.activeT > 0 || ks.cd < 0.8) && Math.abs(x - ks.x) < ks.w / 2 + margin && Math.abs(z - ks.z) < ks.d / 2 + margin) return 1.1;
    }
  }
  if (A.pulverizers) {
    for (const pv of A.pulverizers) {
      const hx = pv.x + Math.sin(pv.angY) * 1.45, hz = pv.z + Math.cos(pv.angY) * 1.45;
      if (pv.cd < 0.5 && dist2(x, z, hx, hz) < 0.85 + margin) return 0.9;
    }
  }
  for (const c of A.cpz) if (Math.abs(x - c.x) < c.size / 2 + margin && Math.abs(z - c.z) < c.size / 2 + margin) return 1.5;
  const ft = A.flipTile;
  if (ft.cd <= 0.5 && Math.abs(x - ft.x) < ft.w / 2 + margin && Math.abs(z - ft.z) < ft.d / 2 + margin) return 0.8;
  return 0;
}

/** 电脑玩家思考：写入 r.input */
function aiThink(r, dt, robots) {
  const ai = r.ai, L = AI_LEVELS[r.aiLevel] || AI_LEVELS[1], b = r.body, inp = r.input;
  inp.throttle = 0; inp.steer = 0; inp.weapon = 0; inp.boost = false; inp.srimech = false; inp.tauntEdge = false;
  if (r.out || r.hp <= 0) return;
  // 翻倒：延迟一会儿再自翻正（模拟反应）
  if (r.inverted) {
    ai.srimechT += dt;
    if (ai.srimechT > L.srimechDelay) inp.srimech = true;
    return;
  }
  ai.srimechT = 0;
  ai.thinkT -= dt; ai.retargetT -= dt; ai.modeT -= dt;
  // 选目标：优先最近的敌人；冠军难度优先血量最低
  if (ai.retargetT <= 0 || !ai.target || ai.target.out) {
    ai.retargetT = 1.5;
    let best = null, bestS = Infinity;
    for (const o of robots) {
      if (o === r || o.out || o.isHouse) continue;
      let s = dist2(b.x, b.z, o.body.x, o.body.z);
      if (r.aiLevel >= 2) s += o.hp * 0.08;
      if (o.inverted || o.stunT > 0) s *= 0.5; // 落井下石
      if (s < bestS) { bestS = s; best = o; }
    }
    ai.target = best;
  }
  const tgt = ai.target;
  if (!tgt) { // 没有对手：随机游走
    ai.wanderAng += rand(-1, 1) * dt;
    inp.throttle = 0.5; inp.steer = steerFor(angDiff(ai.wanderAng, b.h), 1);
    return;
  }
  const tb = tgt.body;
  const d = dist2(b.x, b.z, tb.x, tb.z);
  // 周期性重新决策行为模式
  if (ai.modeT <= 0) {
    ai.modeT = rand(0.8, 2.0);
    const hpK = r.hp / r.maxHp, roll = Math.random();
    if ((r.type.family === "spinner" || r.type.family === "drum") && r.w.rpm < r.type.rpmMax * 0.5 && d < 5) ai.mode = "spinup";
    else if (hpK < 0.3 && roll < 0.4 * (1 - L.aggro)) ai.mode = "retreat";
    else if (roll < 0.15 && L.hazardAware > 0.5 && !ARENA.pit.open && ARENA.pit.timer < 0 && dist2(tb.x, tb.z, ARENA.pit.x, ARENA.pit.z) < 5) ai.mode = "button";
    else if (roll < 0.3 && r.type.family !== "crusher") { ai.mode = "flank"; ai.strafeDir = -ai.strafeDir; }
    else ai.mode = "hunt";
  }
  // 决定目标点
  let gx = tb.x, gz = tb.z;
  if (ai.mode === "retreat") { gx = b.x + (b.x - tb.x); gz = b.z + (b.z - tb.z); }
  else if (ai.mode === "flank") { const ang = Math.atan2(b.x - tb.x, b.z - tb.z) + ai.strafeDir * 1.1; gx = tb.x + Math.sin(ang) * 3.5; gz = tb.z + Math.cos(ang) * 3.5; }
  else if (ai.mode === "spinup") { const ang = Math.atan2(b.x - tb.x, b.z - tb.z); gx = tb.x + Math.sin(ang) * 4.5; gz = tb.z + Math.cos(ang) * 4.5; }
  else if (ai.mode === "button") { const btn = ARENA.buttons[b.x > 0 ? 0 : 1]; gx = btn.x - btn.nx * -0.2; gz = btn.z; if (ARENA.pit.timer >= 0 || ARENA.pit.open) ai.mode = "hunt"; }
  // 液压钳夹住对手时：把对手拖向危险
  if (r.w.clampTarget) {
    const A = ARENA;
    if (A.pit.open) { gx = A.pit.x; gz = A.pit.z; }
    else { const f = A.flames[0]; gx = f.x; gz = f.z; }
    inp.weapon = 1;
  }
  // 危险规避：对目标点方向的若干采样点评估危险，选择偏转
  let ang = Math.atan2(gx - b.x, gz - b.z);
  if (L.hazardAware > 0 && !r.w.clampTarget) {
    let bestAng = ang, bestCost = Infinity;
    for (let k = -3; k <= 3; k++) {
      const a = ang + k * 0.35;
      let cost = Math.abs(k) * 0.3;
      for (const s of [1.6, 3.2]) {
        const px = b.x + Math.sin(a) * s, pz = b.z + Math.cos(a) * s;
        cost += hazardAt(px, pz, b.r * 0.9) * L.hazardAware * 2;
        if (Math.abs(px) > ARENA_HALF - 1.2 || Math.abs(pz) > ARENA_HALF - 1.2) cost += 0.25;
      }
      if (cost < bestCost) { bestCost = cost; bestAng = a; }
    }
    ang = bestAng;
    // 自己正站在危险上：全速离开
    if (hazardAt(b.x, b.z, 0.3) > 0 && ai.mode !== "button") { ai.mode = "hunt"; }
  }
  // 瞄准误差（随难度）
  if (ai.thinkT <= 0) { ai.thinkT = L.think; ai.aimNoise = rand(-L.aimErr, L.aimErr); }
  const err = angDiff(ang + (ai.aimNoise || 0), b.h);
  inp.steer = steerFor(err, 2.2);
  const facing = Math.abs(err) < 0.6;
  inp.throttle = ai.mode === "retreat" ? (Math.abs(err) < 1.2 ? 1 : 0.3) : (facing ? 1 : (Math.abs(err) > 2.2 ? -0.6 : 0.35));
  // 冲刺：对准且距离合适
  if (facing && d > 3 && d < 8 && r.boostCd <= 0 && Math.random() < L.boostP * dt * 2 && ai.mode !== "retreat") inp.boost = true;
  // 武器
  const aimed = Math.abs(angDiff(Math.atan2(tb.x - b.x, tb.z - b.z), b.h)) < 0.5;
  switch (r.type.family) {
    case "spinner": inp.weapon = (d < 7 || ai.mode === "spinup") ? 1 : 0; break;
    case "drum": inp.weapon = (d < 7.5 || ai.mode === "spinup") ? 1 : 0; break;
    case "flipper": if (aimed && d < b.r + tb.r + 0.32 && Math.random() < L.aggro) inp.weapon = 1; break;
    case "hammer": if (aimed && d < b.r + tb.r + 1.1 && Math.random() < L.aggro) inp.weapon = 1; break;
    case "saw": if (aimed && d < b.r + tb.r + 1.1 && Math.random() < L.aggro) inp.weapon = 1; break;
    case "rammer": if (aimed && d < b.r + tb.r + 0.4 && Math.random() < L.aggro) inp.weapon = 1; break;
    case "tesla": if (d < r.type.empRange + tb.r * 0.6 && Math.random() < L.aggro) inp.weapon = 1; break;
    case "crusher": if (r.w.clampTarget || (aimed && d < b.r + tb.r + 0.36)) inp.weapon = 1; break;
  }
  // 偶尔挑衅
  if (r.hp > ai.lastHp) ai.lastHp = r.hp;
  if (tgt.out && Math.random() < dt * 0.3) inp.tauntEdge = true;
}

// =====================================================================
//  巡场机器人：守卫 CPZ，攻击滞留者，追击后返回
// =====================================================================
function updateHouseRobot(h, dt, robots) {
  const b = h.body, c = h.cpz;
  b.driving = false;
  h.attackCd = Math.max(0, h.attackCd - dt);
  h.stunT = Math.max(0, h.stunT - dt);
  for (const [k, v] of h.w.hitCd) { if (v - dt <= 0) h.w.hitCd.delete(k); else h.w.hitCd.set(k, v - dt); }
  // 统计滞留
  let target = h.target;
  if (!target || target.out || dist2(target.body.x, target.body.z, h.home.x, h.home.z) > h.leash + 2) target = null;
  if (!target) {
    for (const r of robots) {
      if (r.out || r.body.noCollide) continue;
      const inside = Math.abs(r.body.x - c.x) < c.size / 2 + 0.6 && Math.abs(r.body.z - c.z) < c.size / 2 + 0.6;
      r.cpzT = inside ? (r.cpzT || 0) + dt : 0;
      if (inside && r.cpzT > 0.6) { target = r; break; }
    }
    if (target) { say(`${target.name} 闯进了 CPZ！巡场机器人 ${h.name} 出击！`, "#ff3b2f"); sfx("horn"); crowdCheer(0.2); }
  }
  h.target = target;
  const inp = h.input;
  inp.throttle = 0; inp.steer = 0;
  if (target) {
    h.state = "chase";
    const tb = target.body;
    const ang = Math.atan2(tb.x - b.x, tb.z - b.z), err = angDiff(ang, b.h);
    inp.steer = steerFor(err, 2.5);
    inp.throttle = Math.abs(err) < 0.9 ? 1 : 0.2;
    const d = dist2(b.x, b.z, tb.x, tb.z);
    if (d < b.r + tb.r + 0.5 && Math.abs(err) < 0.6 && h.attackCd <= 0) {
      h.attackCd = 1.1;
      applyDamage(target, 9, h, "house");
      tb.launch(5, Math.sin(ang) * 350, Math.cos(ang) * 350);
      target.stunT = Math.max(target.stunT, 0.3);
      fx("sparks", tb.x, 0.8, tb.z, { color: "#ffd23f", n: 16, speed: 7 });
      fx("shake", 0, 0, 0, { amount: 0.4 });
      sfx("clangBig"); crowdCheer(0.25);
      if (target.padIndex >= 0) rumble(target.padIndex, 1, 0.7, 350);
    }
  } else {
    // 返回 / 在 CPZ 内缓慢巡逻
    const dHome = dist2(b.x, b.z, h.home.x, h.home.z);
    if (dHome > 1.2) {
      h.state = "return";
      const ang = Math.atan2(h.home.x - b.x, h.home.z - b.z), err = angDiff(ang, b.h);
      inp.steer = steerFor(err, 2); inp.throttle = Math.abs(err) < 1 ? 0.7 : 0;
    } else {
      h.state = "idle";
      h.wanderT -= dt;
      if (h.wanderT <= 0) { h.wanderT = rand(1.5, 3); h.wander.h = Math.atan2(-h.home.x, -h.home.z) + rand(-0.9, 0.9); }
      const err = angDiff(h.wander.h || 0, b.h);
      inp.steer = steerFor(err, 1.5);
    }
  }
  if (h.stunT <= 0) driveBody(b, inp.throttle, inp.steer, 20, 7.8, 2.4, dt);
}
