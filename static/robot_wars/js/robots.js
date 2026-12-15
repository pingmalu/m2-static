"use strict";
// =====================================================================
//  机器人大战 · BattleBots 级高仿真参赛机器人（8 大真实工程原型）
//  参照真实 BattleBots 传奇机型工程结构重制：
//   1. flipper : 仿 Hydra / Bronco（前铰接琴键铲 + 双氮气瓶 + 钛钢气动长铲臂）
//   2. spinner : 仿 Tombstone（偏置铬钼钢管三角架 + 后置双大轮 + 链传动 S7 工具钢巨刃）
//   3. hammer  : 仿 Shatter! / Beta（CNC 多面体切削斜甲 + 碳纤钛合金机械臂 + 钨钢破甲战镐）
//   4. crusher : 仿 Quantum（一体切削镂空肋骨底盘 + 双阶镀铬液压缸 + 淬火钢双尖牙压颚）
//   5. drum    : 仿 Minotaur（整块 6061-T6 阳极氧化铝切削机身 + 双皮带传动单/双齿重滚筒）
//   6. saw     : 仿 SawBlaze（三叉铰接铲尘前叉 + 过顶龙颈悬臂 + 丙烷喷火器 + 金刚石切割圆锯）
//   7. rammer  : 仿 Duck! / Claw Viper（六轮重装 + 聚氨酯减震厚 AR500 冲城铲 + 气动冲击柱）
//   8. tesla   : 仿 Witch Doctor / Copperhead（重装肋式前铲 + 透明高压电容舱 + 双绕组纯铜特斯拉线圈）
// =====================================================================

const ROBOT_TYPES = {
  flipper: {
    id: "flipper", name: "气动弹射铲 Hydra", short: "弹射铲", hp: 138, mass: 114, r: 1.40, wedge: 0.96,
    accel: 43, maxSpeed: 13.4, turn: 3.8, weaponCd: 1.42,
    desc: "超低贴地铰接琴键前铲配合高压氮气弹射臂，潜入敌底将其高抛至半空。",
    stats: { 攻击: 2, 速度: 5, 装甲: 3, 控场: 5 },
  },
  spinner: {
    id: "spinner", name: "偏置重刀盘 Tombstone", short: "重刀盘", hp: 120, mass: 124, r: 1.44, wedge: 0.22,
    accel: 32, maxSpeed: 10.8, turn: 3.1, weaponCd: 0.58, ringR: 0.82, rpmMax: 3100,
    desc: "前探铬钼钢三角架驱动 S7 工具钢重型独刃，蓄转咬合瞬间撕裂敌方装甲。",
    stats: { 攻击: 5, 速度: 3, 装甲: 2, 控场: 2 },
  },
  hammer: {
    id: "hammer", name: "数控重战锤 Shatter", short: "重战锤", hp: 148, mass: 134, r: 1.42, wedge: 0.72,
    accel: 30, maxSpeed: 10.3, turn: 3.0, weaponCd: 1.22,
    desc: "CNC 切削多面体斜甲配合过顶钨钢破甲战镐，精准贯顶造成高伤与电控震荡。",
    stats: { 攻击: 4, 速度: 3, 装甲: 4, 控场: 3 },
  },
  crusher: {
    id: "crusher", name: "液压穿刺颚 Quantum", short: "液压颚", hp: 175, mass: 150, r: 1.46, wedge: 0.88,
    accel: 27, maxSpeed: 9.6, turn: 2.75, weaponCd: 1.38, clampMax: 4.0,
    desc: "一体切削肋骨车架搭载万吨级镀铬液压缸，双淬火钢尖牙咬穿顶甲并拖拽控场。",
    stats: { 攻击: 3, 速度: 2, 装甲: 5, 控场: 5 },
  },
  drum: {
    id: "drum", name: "重装战鼓 Minotaur", short: "战鼓", hp: 136, mass: 128, r: 1.36, wedge: 0.80,
    accel: 36, maxSpeed: 11.5, turn: 3.35, weaponCd: 0.72, rpmMax: 3800,
    desc: "整块航空铝 CNC 掏铣机身，前置万转重型钢鼓兼具狂暴撕裂、陀螺舞步与挑飞。",
    stats: { 攻击: 5, 速度: 4, 装甲: 3, 控场: 3 },
  },
  saw: {
    id: "saw", name: "烈焰悬臂锯 SawBlaze", short: "烈焰锯", hp: 140, mass: 128, r: 1.44, wedge: 0.92,
    accel: 35, maxSpeed: 11.3, turn: 3.3, weaponCd: 1.02, rpmMax: 3400,
    desc: "宽幅三叉铲尘前叉锁死对手，过顶悬臂金刚石圆锯下劈切割并喷射高压丙烷烈焰。",
    stats: { 攻击: 4, 速度: 4, 装甲: 3, 控场: 4 },
  },
  rammer: {
    id: "rammer", name: "六轮重冲城 ClawViper", short: "重冲角", hp: 188, mass: 170, r: 1.48, wedge: 0.85,
    accel: 32, maxSpeed: 10.8, turn: 2.65, weaponCd: 1.12, boostCdMul: 0.60,
    desc: "六轮高功率电驱搭配减震超厚 AR500 淬火前铲与气动冲击柱，正面对撞无人能敌。",
    stats: { 攻击: 4, 速度: 3, 装甲: 5, 控场: 4 },
  },
  tesla: {
    id: "tesla", name: "高压磁暴线圈 Copperhead", short: "磁暴", hp: 130, mass: 120, r: 1.40, wedge: 0.65,
    accel: 36, maxSpeed: 11.6, turn: 3.4, weaponCd: 1.70, empRange: 3.9,
    desc: "双绕组纯铜高压线圈释放环形电弧脉冲，瘫痪敌方电调并大幅削减旋转武器转速。",
    stats: { 攻击: 3, 速度: 4, 装甲: 3, 控场: 5 },
  },
};
const ROBOT_TYPE_LIST = ["flipper", "spinner", "hammer", "crusher", "drum", "saw", "rammer", "tesla"];
const ROBOT_NAMES = {
  flipper: ["九头蛇 Hydra", "野马 Bronco", "苍穹弹射", "氮气狂澜"],
  spinner: ["墓碑 Tombstone", "断魂巨刃", "S7碎骨机", "离心死神"],
  hammer: ["雷霆之锤", "粉碎者 Shatter", "重锤 Beta", "钨钢审判"],
  crusher: ["量子之颚", "深渊巨鳄", "钛骨穿刺", "万吨死咬"],
  drum: ["弥诺陶 Minotaur", "里约狂鼓", "万转碎岩", "暴风战鼓"],
  saw: ["烈焰锯 SawBlaze", "赤龙切刃", "熔炉三叉", "金刚火锯"],
  rammer: ["重装铁砧", "六轮破城", "AR500猛犸", "极速狂犀"],
  tesla: ["磁暴巫医", "双极电弧", "紫铜雷暴", "高压脉冲"],
};

const BOOST_TIME = 0.42, BOOST_CD = 3.0, BOOST_MULT = 1.8;
const SRIMECH_TIME = 1.45;
const COUNT_OUT = 10;

/** 创建参赛机器人逻辑对象 */
function createRobot(o) {
  const type = ROBOT_TYPES[o.typeId];
  const extMap = {
    flipper: [type.id === "kite" ? 1.48 : 1.24, 0.30],
    spinner: [SPINDLE_Z, (type.ringR || 0.82) + 0.04],
    hammer: [1.85, type.id === "anvil" ? 0.50 : 0.36],
    crusher: [1.32, 0.34],
    drum: [DRUM_Z, 0.42],
    saw: [1.48, 0.52],
    rammer: [type.id === "needle" ? 1.62 : 1.18, 0.42],
    tesla: [0.90, 0.56],
  };
  const [frontZ, frontR] = extMap[type.family] || [0, type.r];
  const r = {
    slot: o.slot, name: o.name || pick(ROBOT_NAMES[o.typeId]), typeId: type.id, type,
    color: o.color, isAI: !!o.isAI, aiLevel: o.aiLevel || 1,
    padIndex: o.padIndex === undefined ? -1 : o.padIndex,
    kbIndex: o.kbIndex === undefined ? -1 : o.kbIndex,
    isHouse: false,
    body: new Body({ x: o.x, z: o.z, h: o.h, r: type.r, mass: type.mass, wedge: type.wedge, frontZ, frontR }),
    hp: type.hp, maxHp: type.hp, alive: true, out: false, outReason: "", countOut: -1, outT: 0,
    inverted: false, flipPending: false, srimechT: 0, boostT: 0, boostCd: 0, stunT: 0, flashT: 0, smokeT: 0, tauntT: 0, flameT: 0,
    airRoll: 0, rollVis: 0, invH: 1.05,
    w: { rpm: 0, strikeT: 0, cd: 0, flipT: 0, ramT: 0, empT: 0, clampTarget: null, clampT: 0, hitCd: new Map(), armAng: [-1.0, 1.85], armTgt: [-1.0, 1.85] },
    input: { throttle: 0, steer: 0, weapon: 0, boost: false, srimech: false, tauntEdge: false, weaponEdge: false },
    score: { damage: 0, aggression: 0, control: 0 },
    hits: 0, flips: 0, lastHitBy: null, lastHitT: -99, nearEnemyT: 0,
    ai: null, mesh: null, parts: {}, armorPanels: [],
  };
  r.body.owner = r;
  return r;
}

/** 机器人能否受控行动 */
function canAct(r) {
  return r.alive && !r.out && r.hp > 0 && !r.inverted && r.srimechT <= 0 && r.stunT <= 0 && r.body.grounded && !r.body.falling;
}

/** 受击时按战损阈值脱落外部护甲板，飞出真实 3D 金属残片 */
function checkArmorDamage(r, attacker) {
  if (!r.armorPanels || !r.armorPanels.length) return;
  const hpRatio = r.hp / r.maxHp;
  const b = r.body;
  // 保留各阶段掉甲阈值，优先剥离靠近来袭方向的面板。
  const source = attacker?.body;
  if (source) {
    const dx = source.x - b.x, dz = source.z - b.z;
    const lx = dx * b.rx + dz * b.rz, lz = dx * b.fx + dz * b.fz;
    const distance = panel => (panel.lx - lx) ** 2 + (panel.lz - lz) ** 2;
    for (const panel of r.armorPanels) {
      if (panel.detached || panel.threshold < hpRatio) continue;
      let nearest = panel;
      for (const other of r.armorPanels) {
        if (!other.detached && other.threshold < hpRatio && distance(other) < distance(nearest)) nearest = other;
      }
      [nearest.threshold, panel.threshold] = [panel.threshold, nearest.threshold];
    }
  }
  for (const ap of r.armorPanels) {
    if (!ap.detached && hpRatio <= ap.threshold) {
      ap.detached = true;
      if (ap.mesh) ap.mesh.visible = false;
      const wx = b.x + b.rx * ap.lx + b.fx * ap.lz;
      const wz = b.z + b.rz * ap.lx + b.fz * ap.lz;
      fx("armor", wx, b.y + 0.45, wz, {
        color: ap.isSteel ? "#5a6270" : r.color,
        nx: b.rx * sgn(ap.lx || 0.3) + b.fx * sgn(ap.lz || 0.2),
        nz: b.rz * sgn(ap.lx || 0.3) + b.fz * sgn(ap.lz || 0.2),
      });
      fx("sparks", wx, b.y + 0.45, wz, { color: "#ffe49e", n: 18, speed: 9 });
    }
  }
}

/** 每帧更新一台参赛机器人 */
function updateRobot(r, dt, targets) {
  const b = r.body, t = r.type, inp = r.input, w = r.w;
  b.driving = false;

  if (r.flameT > 0) {
    r.flameT -= dt;
    if (r.burnT > 0 && !r.out && r.hp > 0) {
      applyDamage(r, Math.min(dt, r.burnT) * 2, r.burnSource, "flame");
      r.burnT -= dt;
    }
    if (Math.random() < dt * 20) fx("flame", b.x + rand(-0.45, 0.45), b.y + 0.58, b.z + rand(-0.45, 0.45), { size: rand(0.5, 0.92) });
    if (Math.random() < dt * 7) fx("smoke", b.x, b.y + 0.85, b.z, { color: "#222428", size: 0.85 });
  }
  if (r.out) { b.gyroH = 0; b.gyroV = 0; return; }

  r.flashT = Math.max(0, r.flashT - dt);
  r.stunT = Math.max(0, r.stunT - dt);
  r.boostCd = Math.max(0, r.boostCd - dt);
  r.tauntT = Math.max(0, r.tauntT - dt);
  w.cd = Math.max(0, w.cd - dt);
  w.strikeT = Math.max(0, w.strikeT - dt);
  w.flipT = Math.max(0, w.flipT - dt);
  w.ramT = Math.max(0, w.ramT - dt);
  w.empT = Math.max(0, w.empT - dt);
  for (const [k, v] of w.hitCd) { if (v - dt <= 0) w.hitCd.delete(k); else w.hitCd.set(k, v - dt); }

  // 自翻正机构 (Srimech)
  if (r.srimechT > 0) {
    r.srimechT -= dt;
    if (r.srimechT <= 0) {
      r.srimechT = 0; r.inverted = false; r.flipPending = false;
      b.launch(2.8, 0, 0, 0, -1.8); r.rollVis = 0;
      if (r.hp > 0) r.countOut = -1;
      fx("sparks", b.x, 0.25, b.z, { color: "#ffd980", n: 16, speed: 6 });
      fx("ring", b.x, 0.2, b.z, { color: r.color, size: 2.1 });
      say(`${r.name} 驱动自翻正机构恢复正姿！`, r.color);
    }
    return;
  }
  if (r.inverted && r.hp > 0 && inp.srimech && b.grounded) {
    r.srimechT = SRIMECH_TIME; sfx("srimech");
    fx("sparks", b.x, 0.45, b.z, { color: "#ffd23f", n: 14, speed: 6 });
    return;
  }

  // 旋转武器电机加速/惯性衰减 + 实时注入刚体陀螺角动量
  if (t.family === "spinner") {
    const spinning = canAct(r) && inp.weapon > 0.05;
    w.rpm = spinning ? approach(w.rpm, t.rpmMax * clamp(inp.weapon, 0.65, 1), dt * (t.spinUp || 2600)) : approach(w.rpm, 0, dt * 650);
    b.gyroH = w.rpm / t.rpmMax;
    b.gyroV = 0;
  } else if (t.family === "drum") {
    const spinning = canAct(r) && inp.weapon > 0.05;
    w.rpm = spinning ? approach(w.rpm, t.rpmMax * clamp(inp.weapon, 0.65, 1), dt * (t.spinUp || 3100)) : approach(w.rpm, 0, dt * 750);
    b.gyroV = w.rpm / t.rpmMax;
    b.gyroH = 0;
  } else if (t.family === "saw") {
    const active = canAct(r) && (inp.weapon > 0.05 || w.strikeT > 0);
    w.rpm = active ? approach(w.rpm, t.rpmMax, dt * 4800) : approach(w.rpm, t.rpmMax * 0.22, dt * 950);
    b.gyroV = (w.rpm / t.rpmMax) * 0.45;
    b.gyroH = 0;
  } else {
    b.gyroH = 0; b.gyroV = 0;
  }

  if (w.clampTarget) updateClamp(r, dt);

  if (!canAct(r)) {
    if (r.hp <= 0 && b.grounded && !b.falling) {
      r.smokeT -= dt;
      if (r.smokeT <= 0) {
        r.smokeT = 0.11;
        fx("smoke", b.x + rand(-0.38, 0.38), 0.68, b.z + rand(-0.38, 0.38), { color: "#26282c", size: 1.15 });
        if (Math.random() < 0.22) fx("sparks", b.x + rand(-0.3, 0.3), 0.45, b.z + rand(-0.3, 0.3), { color: "#ffae42", n: 4, speed: 4 });
      }
    }
    return;
  }

  // 电调/锂电受损冒烟与间歇电火花
  if (r.hp < r.maxHp * 0.35) {
    r.smokeT -= dt;
    if (r.smokeT <= 0) {
      r.smokeT = 0.20;
      fx("smoke", b.x + rand(-0.3, 0.3), 0.72, b.z + rand(-0.3, 0.3), { color: "#444850", size: 0.85 });
    }
  }

  // 过载电驱冲刺 (Overdrive)
  if (inp.boost && r.boostCd <= 0 && r.boostT <= 0) {
    r.boostT = BOOST_TIME; r.boostCd = BOOST_CD * (t.boostCdMul || 1); sfx("boost");
    b.jolt(-3.8, 0);
    fx("sparks", b.x - b.fx * b.r * 0.85, 0.12, b.z - b.fz * b.r * 0.85, { color: "#ffd980", n: 12, speed: 6, dirx: -b.fx, dirz: -b.fz });
    for (const o of targets) if (o.w && o.w.clampTarget === r) releaseClamp(o, true);
  }
  let speedMul = 1, accelMul = 1;
  if (r.boostT > 0) {
    r.boostT -= dt; speedMul = BOOST_MULT; accelMul = 2.65;
    if (Math.random() < dt * 39) fx("sparks", b.x - b.fx * b.r * 0.8, 0.10, b.z - b.fz * b.r * 0.8, { color: "#ffcf66", n: 2, speed: 4, dirx: -b.fx, dirz: -b.fz });
    if (Math.abs(inp.throttle) < 0.3) inp.throttle = 1;
  }
  if (r.clampedBy) { speedMul *= 0.32; accelMul *= 0.45; }
  if (w.clampTarget) { speedMul *= 0.76; }

  driveBody(b, inp.throttle, inp.steer, t.accel * accelMul, t.maxSpeed * speedMul, t.turn, dt);

  switch (t.family) {
    case "flipper": updateFlipper(r, dt, targets); break;
    case "spinner": updateSpinner(r, dt, targets); break;
    case "hammer": updateHammer(r, dt, targets); break;
    case "crusher": updateCrusher(r, dt, targets); break;
    case "drum": updateDrum(r, dt, targets); break;
    case "saw": updateSaw(r, dt, targets); break;
    case "rammer": updateRammer(r, dt, targets); break;
    case "tesla": updateTesla(r, dt, targets); break;
  }
  if (inp.tauntEdge) { r.tauntT = 1.2; sfx("horn"); say(`${r.name} 拉响气喇叭挑衅！`, r.color); crowdCheer(0.1); }
}

function isEnemy(r, o) { return o !== r && !o.out && !o.body.noCollide; }

// ─── 1. 高压气动弹射铲 (Hydra / Bronco) ───────────────────────────────
function updateFlipper(r, dt, targets) {
  const w = r.w, b = r.body, inp = r.input;
  if (inp.weapon > 0.5 && w.cd <= 0) {
    w.cd = r.type.weaponCd; w.flipT = 0.46; sfx("flip");
    // 高压氮气释放瞬间自身反作用力下压车头
    b.jolt(4.5, 0);
    const fp = b.frontPoint(b.r * 0.9);
    fx("smoke", fp.x, 0.35, fp.z, { color: "#dce6f2", size: 1.05, n: 3 }); // 氮气白雾喷射！
    let hitAny = false;
    for (const o of targets) {
      if (!isEnemy(r, o) || !o.body.grounded) continue;
      if (!inSector(b, o.body, b.r + (r.type.reach || 0.35), r.type.arc || 0.56)) continue;
      hitAny = true;
      const ob = o.body, dx = ob.x - b.x, dz = ob.z - b.z, d = Math.max(0.3, Math.hypot(dx, dz));
      const heavy = ob.mass / b.mass;
      const vy = clamp((r.type.lift || 7.0) / Math.sqrt(heavy), 2.6, 8.5);
      const offset = dx * b.rx + dz * b.rz;
      ob.launch(vy, 0, 0, -offset * 4, -vy * 0.82);
      exchangeImpulse(b, ob, fp.x, fp.z, dx / d * 265 + b.fx * 190, dz / d * 265 + b.fz * 190);
      if (!o.isHouse) {
        if (o.inverted) { o.flipPending = Math.random() < 0.45; o.inverted = false; }
        else o.flipPending = Math.random() < 0.65;
      }
      applyDamage(o, o.flipPending ? 6.5 : 3.5, r, "flip");
      checkArmorDamage(o, r);
      r.score.control += 8; r.flips++;
      fx("sparks", ob.x, 0.5, ob.z, { color: "#ffe28a", n: 28, speed: 9 });
      fx("burst", ob.x, 0.75, ob.z, { color: "#fff0b8", size: 2.0 });
      fx("shock", fp.x, 0.15, fp.z, { color: "#ffffff", size: 2.8 });
      fx("shake", 0, 0, 0, { amount: 0.55 });
      fx("actioncam", ob.x, 0.5, ob.z, { slow: 0.3, dur: 1.15, big: true, robot: o });
      say(`${r.name} 高压氮气全开，把 ${o.name} 弹射上了半空！`, r.color);
      crowdCheer(0.38);
      if (o.padIndex >= 0) rumble(o.padIndex, 0.95, 0.55, 420);
    }
    if (!hitAny) r.score.aggression += 0.5;
  }
}

// ─── 2. 偏置水平重刀盘 (Tombstone) ────────────────────────────────────
// 模型、转动包络与命中检测共用同一局部轴心和最外缘半径。
const SPINDLE_Z = 1.10, DRUM_Z = 0.98;
function updateSpinner(r, dt, targets) {
  const w = r.w, b = r.body, t = r.type;
  const spindle = b.frontPoint(SPINDLE_Z);
  for (const o of targets) {
    if (!isEnemy(r, o) || w.hitCd.has(o)) continue;
    const k = w.rpm / t.rpmMax;
    if (k < 0.24) break;
    const ob = o.body, dx = ob.x - spindle.x, dz = ob.z - spindle.z;
    const d = Math.max(0.01, Math.hypot(dx, dz));
    // 高速转子按一整圈的扫掠包络检测，轴心和外径与模型共用尺寸。
    const nx = dx / d, nz = dz / d, tx = nz, tz = -nx;
    const radius = ob.support(nx, nz);
    if (Math.abs(b.y - ob.y) > 0.52 || d > t.ringR + radius) continue;
    const hx = ob.x - nx * radius, hz = ob.z - nz * radius;
    const closing = clamp((b.vx - ob.vx) * nx + (b.vz - ob.vz) * nz, 0, 16);
    const keFactor = k * k * (t.power || 1);
    const dmg = (3.5 + 12 * keFactor) * (1 + closing * 0.042);
    applyDamage(o, dmg, r, "spin");
    checkArmorDamage(o, r);
    exchangeImpulse(b, ob, hx, hz, (nx * 390 + tx * 210) * keFactor, (nz * 390 + tz * 210) * keFactor);
    if (k > 0.72) { ob.vy = Math.max(ob.vy, 2.2 * k); ob.grounded = false; }
    w.rpm *= t.retain || 0.52;
    w.hitCd.set(o, t.weaponCd);
    r.hits++; r.score.aggression += 1.2;

    fx("sparks", hx, 0.52, hz, { color: "#ffe699", n: Math.round(42 + 45 * k), speed: 12 + 8 * k, dirx: nx + tx * 0.6, dirz: nz + tz * 0.6 });
    fx("debris", ob.x, 0.55, ob.z, { color: o.color, n: 5 + Math.round(8 * k) });
    fx("scorch", hx, 0.02, hz, { kind: "gouge", size: 0.9 + k * 0.7, ang: Math.atan2(nx + tx, nz + tz) });
    fx("burst", hx, 0.65, hz, { color: "#fff6d0", size: 1.6 + 2.1 * k });
    fx("shock", hx, 0.15, hz, { color: "#ffd27a", size: 2.6 + 2.6 * k });
    fx("flash", hx, 0.75, hz, { color: "#ffe090", size: 1.35 });
    fx("shake", 0, 0, 0, { amount: 0.48 + 0.68 * k });
    sfx("spinHit"); crowdCheer(0.3);
    if (o.padIndex >= 0) rumble(o.padIndex, 1.0, 0.9, 280);
    if (r.padIndex >= 0) rumble(r.padIndex, 0.65, 0.4, 180);
    if (dmg > 12) say(`${r.name} 的 S7 巨刃正面撕开了 ${o.name} 的侧甲，火星四溅！`, r.color);
  }
}

// ─── 3. 数控多面体战锤 (Shatter! / Beta) ──────────────────────────────
function updateHammer(r, dt, targets) {
  const w = r.w, b = r.body, inp = r.input;
  if (inp.weapon > 0.5 && w.cd <= 0 && w.strikeT <= 0) {
    w.cd = r.type.weaponCd; w.strikeT = 0.6; w.struck = false; sfx("swing");
    b.jolt(-2.6, 0); // 挥锤过顶后仰反作用力
  }
  if (w.strikeT > 0 && !w.struck && w.strikeT <= 0.25) {
    w.struck = true;
    b.jolt(5.2, 0); // 重锤猛砸地面/敌机时的车头跳动（Beta 标志性挥锤起跳！）
    const hp = b.frontPoint(1.70);
    fx("flash", hp.x, 0.35, hp.z, { color: "#fff5d6", size: 0.95 });
    let hit = false;
    for (const o of targets) {
      if (!isEnemy(r, o)) continue;
      const ob = o.body;
      if (Math.abs(ob.y - b.y) > 1.04 ||
          dist2(hp.x, hp.z, ob.x, ob.z) > ob.r + (r.type.headWidth || 0.24)) continue;
      hit = true;
      applyDamage(o, r.type.strike || 14, r, "hammer");
      checkArmorDamage(o, r);
      if (!o.isHouse) o.stunT = Math.max(o.stunT, r.type.stun || 0.82);
      o.body.vx *= 0.28; o.body.vz *= 0.28; o.body.av *= 0.2;
      o.body.jolt(6.5, rand(-5, 5));
      r.hits++; r.score.aggression += 1.5; r.score.control += 2.2;
      fx("sparks", hp.x, 0.95, hp.z, { color: "#ffe082", n: 44, speed: 11 });
      fx("debris", hp.x, 0.85, hp.z, { color: o.color, n: 8 });
      fx("burst", hp.x, 1.05, hp.z, { color: "#fff8dc", size: 2.5 });
      fx("shock", hp.x, 0.2, hp.z, { color: "#ffe8a0", size: 3.4 });
      fx("flash", hp.x, 1.15, hp.z, { color: "#ffffff", size: 1.6 });
      fx("shake", 0, 0, 0, { amount: 0.92 });
      sfx("hammer"); sfx("stun"); crowdCheer(0.32);
      say(`${r.name} 钨钢战镐贯顶猛砸，重创 ${o.name} 顶甲！`, r.color);
      if (o.padIndex >= 0) rumble(o.padIndex, 1, 0.65, 360);
    }
    if (!hit) {
      fx("sparks", hp.x, 0.08, hp.z, { color: "#ffd98a", n: 22, speed: 7 });
      fx("scorch", hp.x, 0.02, hp.z, { kind: "gouge", size: 0.65, ang: b.h });
      fx("shock", hp.x, 0.05, hp.z, { color: "#aaa", size: 1.5 });
      fx("shake", 0, 0, 0, { amount: 0.28 });
      sfx("clang");
    }
  }
}

// ─── 4. 一体切削液压穿刺颚 (Quantum) ──────────────────────────────────
function updateCrusher(r, dt, targets) {
  const w = r.w, b = r.body, inp = r.input;
  if (w.clampTarget) return;
  if (inp.weapon > 0.5 && w.cd <= 0) {
    for (const o of targets) {
      if (!isEnemy(r, o) || o.isHouse || !o.body.grounded) continue;
      if (!inSector(b, o.body, b.r + 0.38, 0.50)) continue;
      w.clampTarget = o; w.clampT = 0; o.clampedBy = r; sfx("clamp");
      o.body.jolt(4.2, rand(-2, 2));
      r.score.control += 4.5; r.hits++;
      fx("sparks", o.body.x, 0.65, o.body.z, { color: "#ffd875", n: 24, speed: 6 });
      fx("burst", o.body.x, 0.72, o.body.z, { color: "#ffd27a", size: 1.5 });
      fx("shake", 0, 0, 0, { amount: 0.38 });
      say(`${r.name} 万吨液压尖牙咬穿了 ${o.name} 的顶盖！`, r.color); crowdCheer(0.24);
      if (o.padIndex >= 0) rumble(o.padIndex, 0.65, 0.85, 320);
      break;
    }
    if (!w.clampTarget) w.cd = 0.3;
  }
}
function updateClamp(r, dt) {
  const w = r.w, o = w.clampTarget, b = r.body, ob = o.body;
  w.clampT += dt;
  const release = o.out || o.body.noCollide || !o.body.grounded || r.input.weapon < 0.3 || w.clampT > r.type.clampMax || !canAct(r) || o.inverted;
  if (release) { releaseClamp(r, false); return; }
  const anchor = b.frontPoint(b.r + ob.r + 0.06);
  const dx = anchor.x - ob.x, dz = anchor.z - ob.z;
  ob.vx += dx * 50 * dt; ob.vz += dz * 50 * dt;
  ob.vx = lerp(ob.vx, b.vx, Math.min(1, dt * 6.5));
  ob.vz = lerp(ob.vz, b.vz, Math.min(1, dt * 6.5));
  ob.wedgeLifted = Math.max(ob.wedgeLifted, 0.65);
  w.dotT = (w.dotT || 0) + dt;
  if (w.dotT >= 0.48) {
    w.dotT -= 0.48;
    applyDamage(o, r.type.bite || 2.9, r, "clamp");
    checkArmorDamage(o, r);
    fx("sparks", ob.x, 0.72, ob.z, { color: "#ffc266", n: 8, speed: 4 });
    fx("smoke", ob.x, 0.8, ob.z, { color: "#333", size: 0.55 });
    sfx("spark");
  }
  r.score.control += dt * 1.6;
}
function releaseClamp(r, broke) {
  const o = r.w.clampTarget;
  if (!o) return;
  r.w.clampTarget = null; r.w.cd = r.type.weaponCd; r.w.dotT = 0;
  if (o.clampedBy === r) o.clampedBy = null;
  if (broke) { say(`${o.name} 强行挣脱了液压穿刺颚！`, o.color); fx("sparks", o.body.x, 0.65, o.body.z, { color: "#ffe49e", n: 14, speed: 6 }); }
}

// ─── 5. 重装垂直战鼓 (Minotaur) ───────────────────────────────────────
function updateDrum(r, dt, targets) {
  const w = r.w, b = r.body, t = r.type;

  for (const o of targets) {
    if (!isEnemy(r, o) || w.hitCd.has(o)) continue;
    const k = w.rpm / t.rpmMax;
    if (k < 0.26) break;
    if (!inSector(b, o.body, b.r + 0.16, 0.36) || Math.abs(o.body.y - b.y) > 0.52) continue;
    const ob = o.body, dx = ob.x - b.x, dz = ob.z - b.z, d = Math.max(0.2, Math.hypot(dx, dz));
    const nx = dx / d, nz = dz / d;
    const dmg = 4.2 + 11 * k * k * (t.power || 1);
    applyDamage(o, dmg, r, "spin");
    checkArmorDamage(o, r);
    const vy = clamp((t.lift || 5.1) * k / Math.sqrt(ob.mass / b.mass), 1.4, 6.5);
    const radius = ob.support(nx, nz);
    const hx = ob.x - nx * radius, hz = ob.z - nz * radius;
    const offset = (hx - b.x) * b.rx + (hz - b.z) * b.rz;
    ob.launch(vy, 0, 0, -offset * 7 * k, -5.5 * k);
    exchangeImpulse(b, ob, hx, hz, (nx * 290 + b.fx * 150) * k, (nz * 290 + b.fz * 150) * k);
    b.jolt(4.0 * k, 0);
    if (!o.isHouse && k > 0.70 && Math.random() < 0.42) o.flipPending = true;
    w.rpm *= t.retain || 0.58; w.hitCd.set(o, t.weaponCd);
    r.hits++; r.score.aggression += 1.45; r.score.control += 3.2;
    fx("sparks", hx, 0.55, hz, { color: "#ffe27a", n: Math.round(38 + 36 * k), speed: 12, dirx: nx, dirz: nz });
    fx("debris", ob.x, 0.65, ob.z, { color: o.color, n: 7 });
    fx("scorch", hx, 0.02, hz, { kind: "gouge", size: 0.75, ang: b.h });
    fx("burst", hx, 0.72, hz, { color: "#fff4b8", size: 1.6 + 1.8 * k });
    fx("shock", hx, 0.18, hz, { color: r.color, size: 2.6 + 1.6 * k });
    fx("shake", 0, 0, 0, { amount: 0.48 + 0.48 * k });
    sfx("spinHit"); crowdCheer(0.3);
    if (o.padIndex >= 0) rumble(o.padIndex, 0.95, 0.75, 280);
    if (dmg > 11) say(`${r.name} 万转重鼓正面咬合，将 ${o.name} 上挑轰飞！`, r.color);
  }
}

// ─── 6. 烈焰三叉圆锯 (SawBlaze) ───────────────────────────────────────
function updateSaw(r, dt, targets) {
  const w = r.w, b = r.body, inp = r.input;
  if (inp.weapon > 0.5 && w.cd <= 0 && w.strikeT <= 0) {
    w.cd = r.type.weaponCd; w.strikeT = 0.68; w.struck = false; sfx("saw");
  }
  if (w.strikeT > 0.14 && w.strikeT < 0.52) {
    const fp = b.frontPoint(1.55);
    if (Math.random() < dt * 34) fx("flame", fp.x + rand(-0.22, 0.22), 0.56, fp.z + rand(-0.22, 0.22), { size: rand(0.6, 1.05) });
  }
  if (w.strikeT > 0 && !w.struck && w.strikeT <= 0.31) {
    w.struck = true;
    b.jolt(3.2, 0);
    const hp = b.frontPoint(1.70);
    let hit = false;
    for (const o of targets) {
      if (!isEnemy(r, o)) continue;
      const ob = o.body;
      if (Math.abs(ob.y - b.y) > 1.04 ||
          dist2(hp.x, hp.z, ob.x, ob.z) > ob.r + (r.type.headWidth || 0.24)) continue;
      hit = true;
      applyDamage(o, r.type.strike || 12, r, "saw");
      checkArmorDamage(o, r);
      o.flameT = Math.max(o.flameT || 0, r.type.burn || 2.4);
      if (!o.isHouse) { o.burnT = r.type.burn || 2.4; o.burnSource = r; }
      o.body.impulse(b.fx * 155, b.fz * 155, 1.1);
      o.body.jolt(4.0, rand(-3, 3));
      r.hits++; r.score.aggression += 1.6; r.score.control += 1.8;
      fx("sparks", hp.x, 0.82, hp.z, { color: "#ffb24d", n: 46, speed: 11, dirx: -b.fx, dirz: -b.fz });
      fx("flame", hp.x, 0.72, hp.z, { size: 1.35 });
      fx("scorch", hp.x, 0.02, hp.z, { kind: "burn", size: 1.1 });
      fx("debris", hp.x, 0.78, hp.z, { color: o.color, n: 6 });
      fx("burst", hp.x, 0.95, hp.z, { color: "#ffd480", size: 2.1 });
      fx("shake", 0, 0, 0, { amount: 0.68 });
      sfx("spinHit"); sfx("flame"); crowdCheer(0.3);
      say(`${r.name} 三叉前铲锁住 ${o.name}，金刚石火锯当头切落！`, r.color);
      if (o.padIndex >= 0) rumble(o.padIndex, 0.88, 0.72, 290);
    }
    if (!hit) {
      fx("sparks", hp.x, 0.12, hp.z, { color: "#ffc266", n: 18, speed: 6 });
      fx("scorch", hp.x, 0.02, hp.z, { kind: "gouge", size: 0.6, ang: b.h });
      sfx("spark");
    }
  }
}

// ─── 7. 六轮减震冲城车 (Duck! / Claw Viper) ───────────────────────────
function updateRammer(r, dt, targets) {
  const w = r.w, b = r.body, inp = r.input;
  if (inp.weapon > 0.5 && w.cd <= 0) {
    w.cd = r.type.weaponCd; w.ramT = 0.42; sfx("ram");
    b.impulse(b.fx * 400, b.fz * 400, 1.2);
    const fp = b.frontPoint(b.r + 0.3);
    fx("shock", fp.x, 0.25, fp.z, { color: r.color, size: 2.3 });
    let hitAny = false;
    for (const o of targets) {
      if (!isEnemy(r, o)) continue;
      if (!inSector(b, o.body, b.r + (r.type.reach || 0.42), r.type.arc || 0.56)) continue;
      hitAny = true;
      const ob = o.body, dx = ob.x - b.x, dz = ob.z - b.z, d = Math.max(0.25, Math.hypot(dx, dz));
      const nx = dx / d, nz = dz / d;
      const spdBonus = clamp(((b.vx-ob.vx)*nx + (b.vz-ob.vz)*nz) * 0.48, 0, 6);
      applyDamage(o, 8.8 + spdBonus, r, "ram");
      checkArmorDamage(o, r);
      const push = r.type.thrust || 880;
      const radius = ob.support(nx, nz);
      const hx = ob.x - nx * radius, hz = ob.z - nz * radius;
      exchangeImpulse(b, ob, hx, hz, push * (nx * 0.65 + b.fx * 0.35), push * (nz * 0.65 + b.fz * 0.35));
      if (!o.isHouse) o.stunT = Math.max(o.stunT, 0.48);
      r.hits++; r.score.aggression += 1.8; r.score.control += 5.2;
      fx("sparks", hx, 0.62, hz, { color: "#ffe0a3", n: 38, speed: 11, dirx: nx, dirz: nz });
      fx("burst", hx, 0.78, hz, { color: "#fff2b8", size: 2.3 });
      fx("shock", hx, 0.22, hz, { color: "#ffd23f", size: 3.4 });
      fx("shake", 0, 0, 0, { amount: 0.85 });
      sfx("clangBig"); crowdCheer(0.32);
      say(`${r.name} 六轮全功率推进，AR500 冲城铲将 ${o.name} 轰向围墙！`, r.color);
      if (o.padIndex >= 0) rumble(o.padIndex, 1.0, 0.85, 340);
    }
    if (!hitAny) r.score.aggression += 0.4;
  }
}

// ─── 8. 双绕组高压电磁脉冲 (Copperhead / Witch Doctor) ────────────────
function updateTesla(r, dt, targets) {
  const w = r.w, b = r.body, t = r.type, inp = r.input;
  if (inp.weapon > 0.5 && w.cd <= 0) {
    w.cd = t.weaponCd; w.empT = 0.56; sfx("tesla");
    fx("shock", b.x, 0.35, b.z, { energy: true, color: "#66e8ff", size: t.empRange * 1.12 });
    fx("ring", b.x, 0.55, b.z, { color: "#b8f6ff", size: t.empRange });
    fx("flash", b.x, 1.15, b.z, { color: "#66e8ff", size: 2.0 });
    fx("sparks", b.x, 1.05, b.z, { color: "#88f0ff", n: 30, speed: 8 });
    let hitAny = false;
    for (const o of targets) {
      if (!isEnemy(r, o)) continue;
      const d = dist2(b.x, b.z, o.body.x, o.body.z);
      if (d > t.empRange + o.body.r) continue;
      hitAny = true;
      const falloff = clamp(1 - d / (t.empRange + o.body.r + 1), 0.48, 1);
      applyDamage(o, 9.8 * falloff, r, "tesla");
      checkArmorDamage(o, r);
      if (!o.isHouse) o.stunT = Math.max(o.stunT, (t.stun || 0.68) * falloff);
      if (o.w && o.w.rpm > 0) o.w.rpm *= 0.22;
      const dx = o.body.x - b.x, dz = o.body.z - b.z, len = Math.max(0.2, Math.hypot(dx, dz));
      o.body.impulse((dx / len) * 215, (dz / len) * 215, 0.9);
      // 发射从自身线圈跃迁至目标机壳的真实 3D 折线高压电弧！
      fx("arc", b.x, b.y + 0.95, b.z, { tx: o.body.x, ty: o.body.y + 0.55, tz: o.body.z, color: "#7cf4ff" });
      fx("arc", b.x, b.y + 0.95, b.z, { tx: o.body.x + rand(-0.3, 0.3), ty: o.body.y + 0.45, tz: o.body.z + rand(-0.3, 0.3), color: "#c8fbff" });
      r.hits++; r.score.control += 4.2; r.score.aggression += 1.25;
      fx("sparks", o.body.x, 0.82, o.body.z, { color: "#66e8ff", n: 26, speed: 8 });
      fx("burst", o.body.x, 0.92, o.body.z, { color: "#b8f6ff", size: 1.8 });
      if (o.padIndex >= 0) rumble(o.padIndex, 0.72, 0.92, 270);
    }
    if (hitAny) {
      fx("shake", 0, 0, 0, { amount: 0.46 });
      crowdCheer(0.28);
      say(`${r.name} 高压电弧击穿空气，麻痹了敌方电调系统！`, "#66e8ff");
    }
  }
}

// =====================================================================
//  高仿真 PBR 金属材质与程序化微表面纹理库 (CNC Billet / AR500 / S7 Tool Steel)
// =====================================================================
const RW_MAT = {};

/** 生成线性空间数据纹理（用于 roughnessMap / bumpMap，严禁设为 sRGB） */
function makeDataCanvasTex(THREE, w, h, draw, repeatX, repeatY) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (repeatX) t.repeat.set(repeatX, repeatY || repeatX);
  t.anisotropy = 8;
  return t;
}

/** 初始化整套工业级金属 PBR 材质（仅首次构建时生成一次并常驻复用） */
function robotMaterials(THREE, color) {
  if (!RW_MAT.initialized) {
    RW_MAT.initialized = true;

    // 1. CNC 6061/7075 航空铝铣削纹理集（环形走刀刀纹 + 减重镂空槽 + 内六角沉头螺栓 + 边缘拉丝磨损）
    const cncMap = makeCanvasTex(THREE, 512, 512, (g, w, h) => {
      g.fillStyle = "#e4e8ee"; g.fillRect(0, 0, w, h);
      // 环形立铣刀走刀微纹
      g.strokeStyle = "rgba(0,0,0,0.045)"; g.lineWidth = 1.2;
      for (let y = 16; y < h; y += 28) {
        for (let x = 16; x < w; x += 28) {
          g.beginPath(); g.arc(x, y, 18, 0.2, Math.PI * 1.35); g.stroke();
        }
      }
      // 加工减重暗槽与加强筋分界
      g.fillStyle = "rgba(0,0,0,0.11)";
      for (const [rx, ry, rw, rh] of [[28, 28, 196, 130], [288, 28, 196, 130], [28, 200, 196, 120], [288, 200, 196, 120]]) {
        g.fillRect(rx, ry, rw, rh);
        g.strokeStyle = "rgba(255,255,255,0.55)"; g.lineWidth = 2; g.strokeRect(rx - 1, ry - 1, rw + 2, rh + 2);
      }
      // 装甲接缝
      g.strokeStyle = "rgba(0,0,0,0.42)"; g.lineWidth = 3;
      g.strokeRect(6, 6, w - 12, h - 12);
      g.beginPath(); g.moveTo(w / 2, 6); g.lineTo(w / 2, h - 6); g.moveTo(6, 352); g.lineTo(w - 6, 352); g.stroke();
      // Torx 沉头钛合金螺栓
      const bolts = [[20, 20], [w - 20, 20], [20, h - 20], [w - 20, h - 20], [w / 2 - 16, 20], [w / 2 + 16, 20], [w / 2 - 16, 336], [w / 2 + 16, 336], [20, 368], [w - 20, 368]];
      for (const [bx, by] of bolts) {
        g.fillStyle = "rgba(25,28,34,0.65)"; g.beginPath(); g.arc(bx, by, 6.5, 0, TAU); g.fill();
        g.fillStyle = "rgba(235,240,248,0.8)"; g.beginPath(); g.arc(bx - 0.8, by - 0.8, 3.8, 0, TAU); g.fill();
        g.fillStyle = "rgba(15,18,22,0.85)"; g.beginPath(); g.arc(bx, by, 1.9, 0, TAU); g.fill();
      }
      // 实战高速金属擦痕（亮银露出铝基材）
      for (let i = 0; i < 65; i++) {
        g.strokeStyle = `rgba(255,255,255,${rand(0.25, 0.72)})`; g.lineWidth = rand(0.7, 2.0);
        const x = rand(w), y = rand(h), a = rand(-0.4, 0.4) + (Math.random() < 0.5 ? 0 : Math.PI / 2), l = rand(10, 58);
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
      }
    });
    cncMap.anisotropy = 8;

    const cncRough = makeDataCanvasTex(THREE, 512, 512, (g, w, h) => {
      g.fillStyle = "#565656"; g.fillRect(0, 0, w, h); // 基础粗糙度 ~0.34
      g.fillStyle = "#7a7a7a"; // 喷砂减重槽略粗
      for (const [rx, ry, rw, rh] of [[28, 28, 196, 130], [288, 28, 196, 130], [28, 200, 196, 120], [288, 200, 196, 120]]) g.fillRect(rx, ry, rw, rh);
      g.strokeStyle = "#262626"; g.lineWidth = 3; g.strokeRect(8, 8, w - 16, h - 16); // 边缘抛光磨损极亮
      for (let i = 0; i < 80; i++) {
        g.strokeStyle = "#1e1e1e"; g.lineWidth = rand(0.8, 2.2);
        const x = rand(w), y = rand(h), a = rand(TAU), l = rand(12, 60);
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
      }
    });

    const cncBump = makeDataCanvasTex(THREE, 512, 512, (g, w, h) => {
      g.fillStyle = "#909090"; g.fillRect(0, 0, w, h);
      g.strokeStyle = "#7c7c7c"; g.lineWidth = 1.2;
      for (let y = 16; y < h; y += 28) for (let x = 16; x < w; x += 28) { g.beginPath(); g.arc(x, y, 18, 0, Math.PI * 1.4); g.stroke(); }
      g.fillStyle = "#626262";
      for (const [rx, ry, rw, rh] of [[28, 28, 196, 130], [288, 28, 196, 130], [28, 200, 196, 120], [288, 200, 196, 120]]) g.fillRect(rx, ry, rw, rh);
      g.strokeStyle = "#202020"; g.lineWidth = 4; g.strokeRect(6, 6, w - 12, h - 12);
      for (let i = 0; i < 55; i++) {
        g.strokeStyle = "#c8c8c8"; g.lineWidth = 1.3;
        const x = rand(w), y = rand(h), a = rand(TAU), l = rand(10, 48);
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
      }
    });

    // 2. AR500 / Hardox 淬火防弹耐磨钢纹理集（深黑蓝氧化皮 + 亮银角磨机倒角边缘 + 鱼鳞焊缝 + 劈砍凹痕）
    const ar500Map = makeCanvasTex(THREE, 512, 512, (g, w, h) => {
      g.fillStyle = "#2b303a"; g.fillRect(0, 0, w, h);
      // 轧制氧化皮斑驳质感
      for (let i = 0; i < 650; i++) {
        const v = randi(32, 68);
        g.fillStyle = `rgba(${v},${v + 4},${v + 12},${rand(0.08, 0.25)})`;
        g.fillRect(rand(w), rand(h), rand(6, 36), rand(4, 24));
      }
      // 四周角磨机打磨亮银钢倒角边（真实 BattleBots AR500 钢板标志性银边！）
      g.strokeStyle = "#b8c2d0"; g.lineWidth = 10; g.strokeRect(5, 5, w - 10, h - 10);
      g.strokeStyle = "#171a20"; g.lineWidth = 3; g.strokeRect(1, 1, w - 2, h - 2);
      // 实战角磨机/刀盘擦挂银色深痕
      for (let i = 0; i < 75; i++) {
        g.strokeStyle = `rgba(215,225,240,${rand(0.2, 0.68)})`; g.lineWidth = rand(0.8, 2.6);
        const x = rand(w), y = rand(h), a = rand(TAU), l = rand(8, 65);
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
      }
    });
    ar500Map.anisotropy = 8;

    const ar500Rough = makeDataCanvasTex(THREE, 512, 512, (g, w, h) => {
      g.fillStyle = "#6e6e6e"; g.fillRect(0, 0, w, h); // 氧化皮面粗糙度 ~0.43
      g.strokeStyle = "#222222"; g.lineWidth = 12; g.strokeRect(5, 5, w - 10, h - 10); // 打磨倒角银边极光滑反光
      for (let i = 0; i < 75; i++) {
        g.strokeStyle = "#202020"; g.lineWidth = rand(1.0, 2.8);
        const x = rand(w), y = rand(h), a = rand(TAU), l = rand(10, 65);
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
      }
    });

    const ar500Bump = makeDataCanvasTex(THREE, 512, 512, (g, w, h) => {
      g.fillStyle = "#848484"; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 400; i++) {
        const v = randi(110, 150);
        g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(rand(w), rand(h), rand(4, 18), rand(3, 14));
      }
      for (let i = 0; i < 70; i++) {
        g.strokeStyle = "#353535"; g.lineWidth = rand(1.2, 3.0);
        const x = rand(w), y = rand(h), a = rand(TAU), l = rand(10, 60);
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
      }
    });

    // 3. S7 冲击工具钢 / 钛合金拉丝刀身纹理（高精定向金属拉丝 + 淬火回火金紫热变色带）
    const bladeMap = makeCanvasTex(THREE, 512, 256, (g, w, h) => {
      const grd = g.createLinearGradient(0, 0, w, 0);
      grd.addColorStop(0, "#d8c49e");     // 刀尖热处理淡麦金回火色
      grd.addColorStop(0.14, "#cfd8e6");
      grd.addColorStop(0.5, "#eef3fa");   // 精密磨削镜面钢芯
      grd.addColorStop(0.86, "#cfd8e6");
      grd.addColorStop(1, "#d8c49e");
      g.fillStyle = grd; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 520; i++) {
        const v = randi(185, 255);
        g.fillStyle = `rgba(${v},${v},${v},0.28)`;
        g.fillRect(rand(w), rand(h), rand(22, 95), 1.2);
      }
    });
    bladeMap.anisotropy = 8;

    const bladeBump = makeDataCanvasTex(THREE, 512, 256, (g, w, h) => {
      g.fillStyle = "#808080"; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 600; i++) {
        const v = randi(105, 152);
        g.fillStyle = `rgb(${v},${v},${v})`;
        g.fillRect(rand(w), rand(h), rand(24, 110), 1.3);
      }
    });

    // 4. 3K 斜纹碳纤维复合顶板纹理
    const carbonMap = makeCanvasTex(THREE, 128, 128, (g, w, h) => {
      g.fillStyle = "#17191e"; g.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 8) {
        for (let x = 0; x < w; x += 8) {
          const odd = ((x / 8 + y / 8) % 2) === 0;
          g.fillStyle = odd ? "#2b2f38" : "#14161b";
          g.fillRect(x, y, 7, 7);
        }
      }
    });
    carbonMap.wrapS = carbonMap.wrapT = THREE.RepeatWrapping;
    carbonMap.repeat.set(4, 4);

    // 5. 散热冲孔钢网与硫化橡胶深花纹胎面
    const ventTex = makeCanvasTex(THREE, 128, 128, (g, w, h) => {
      g.fillStyle = "#262a32"; g.fillRect(0, 0, w, h);
      g.fillStyle = "#08090c";
      for (let y = 12; y < h - 8; y += 14) {
        for (let x = 12; x < w - 8; x += 14) {
          g.beginPath(); g.arc(x, y, 4.2, 0, TAU); g.fill();
        }
      }
      g.strokeStyle = "#5c6472"; g.lineWidth = 5; g.strokeRect(2, 2, w - 4, h - 4);
    });

    const treadMap = makeCanvasTex(THREE, 256, 256, (g, w, h) => {
      g.fillStyle = "#17181c"; g.fillRect(0, 0, w, h);
      g.fillStyle = "#2a2d34";
      for (let y = 0; y < h; y += 24) {
        g.beginPath();
        g.moveTo(8, y + 6); g.lineTo(w * 0.46, y); g.lineTo(w * 0.46, y + 13); g.lineTo(8, y + 19); g.closePath(); g.fill();
        g.beginPath();
        g.moveTo(w - 8, y + 18); g.lineTo(w * 0.54, y + 12); g.lineTo(w * 0.54, y + 25); g.lineTo(w - 8, y + 31); g.closePath(); g.fill();
      }
    });
    treadMap.wrapS = treadMap.wrapT = THREE.RepeatWrapping;

    const treadBump = makeDataCanvasTex(THREE, 256, 256, (g, w, h) => {
      g.fillStyle = "#404040"; g.fillRect(0, 0, w, h);
      g.fillStyle = "#d8d8d8";
      for (let y = 0; y < h; y += 24) {
        g.fillRect(10, y + 2, w * 0.38, 12);
        g.fillRect(w * 0.52, (y + 12) % h, w * 0.38, 12);
      }
    });

    const hazardTex = makeCanvasTex(THREE, 256, 64, (g, w, h) => {
      g.fillStyle = "#eab308"; g.fillRect(0, 0, w, h);
      g.fillStyle = "#14161a";
      for (let x = -h; x < w + h; x += 64) {
        g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 32, 0); g.lineTo(x + 32 - h, h); g.lineTo(x - h, h); g.closePath(); g.fill();
      }
      for (let i = 0; i < 90; i++) {
        g.fillStyle = `rgba(220,230,240,${rand(0.1, 0.38)})`;
        g.fillRect(rand(w), rand(h), rand(3, 18), rand(1, 3));
      }
    });
    hazardTex.wrapS = THREE.RepeatWrapping;

    RW_MAT.cncMap = cncMap; RW_MAT.cncRough = cncRough; RW_MAT.cncBump = cncBump;
    RW_MAT.ar500Map = ar500Map; RW_MAT.ar500Rough = ar500Rough; RW_MAT.ar500Bump = ar500Bump;
    RW_MAT.panelTex = cncMap;
    RW_MAT.hazardTex = hazardTex;

    // 淬火 AR500 防弹黑钢（主力护甲与前铲）
    RW_MAT.ar500 = new THREE.MeshStandardMaterial({
      color: 0xffffff, map: ar500Map, roughnessMap: ar500Rough, bumpMap: ar500Bump, bumpScale: 0.022,
      metalness: 0.89, roughness: 0.42, envMapIntensity: 1.35,
    });
    // 深色 4130 铬钼合金钢管架与底盘骨架
    RW_MAT.dark = new THREE.MeshStandardMaterial({
      color: 0x22262e, roughnessMap: ar500Rough, bumpMap: ar500Bump, bumpScale: 0.014,
      metalness: 0.84, roughness: 0.48, envMapIntensity: 1.15,
    });
    // 钛灰阳极氧化结构铝件
    RW_MAT.gunmetal = new THREE.MeshStandardMaterial({
      color: 0x525a68, map: cncMap, roughnessMap: cncRough, bumpMap: cncBump, bumpScale: 0.018,
      metalness: 0.91, roughness: 0.32, envMapIntensity: 1.35,
    });
    // 7075 本色精密铣削航空铝（亮银车削件、轮毂、轴承座）
    RW_MAT.steel = new THREE.MeshStandardMaterial({
      color: 0xd8e0ec, map: cncMap, roughnessMap: cncRough, bumpMap: cncBump, bumpScale: 0.016,
      metalness: 0.96, roughness: 0.22, envMapIntensity: 1.5,
    });
    // Grade-5 钛合金拉丝装甲（略带暖香槟金属色泽）
    RW_MAT.titanium = new THREE.MeshStandardMaterial({
      color: 0xd4cfc4, bumpMap: bladeBump, bumpScale: 0.014,
      metalness: 0.95, roughness: 0.25, envMapIntensity: 1.45,
    });
    // S7 冲击工具钢切削刃（超高金属镜面高光 + 回火微黄光泽）
    RW_MAT.blade = new THREE.MeshStandardMaterial({
      color: 0xf4f8ff, map: bladeMap, bumpMap: bladeBump, bumpScale: 0.018,
      metalness: 1.0, roughness: 0.14, envMapIntensity: 1.7,
    });
    // 镀硬铬液压活塞杆（镜面级反射）
    RW_MAT.chrome = new THREE.MeshStandardMaterial({
      color: 0xf8fbff, metalness: 1.0, roughness: 0.05, envMapIntensity: 1.85,
    });
    // 电解紫铜高压绕组与喷嘴
    RW_MAT.copper = new THREE.MeshStandardMaterial({
      color: 0xdd7b3c, bumpMap: bladeBump, bumpScale: 0.015,
      metalness: 0.96, roughness: 0.20, envMapIntensity: 1.5,
    });
    // C360 车削黄铜高压气阀与重滚筒镀层
    RW_MAT.brass = new THREE.MeshStandardMaterial({
      color: 0xe2b84e, bumpMap: bladeBump, bumpScale: 0.015,
      metalness: 0.95, roughness: 0.22, envMapIntensity: 1.5,
    });
    // 3K 碳纤维复合材料
    RW_MAT.carbon = new THREE.MeshPhysicalMaterial({
      color: 0xffffff, map: carbonMap, bumpMap: cncBump, bumpScale: 0.008,
      metalness: 0.22, roughness: 0.34, clearcoat: 0.65, clearcoatRoughness: 0.18, envMapIntensity: 1.1,
    });
    // 工业轴承/传动连接件暖橙阳极氧化点缀
    RW_MAT.joint = new THREE.MeshStandardMaterial({
      color: 0xe8521a, roughness: 0.28, metalness: 0.85, envMapIntensity: 1.3,
    });
    // UHMW 超高分子聚乙烯防弹吸能白护板（Shatter!/Tombstone 常用）
    RW_MAT.uhmw = new THREE.MeshPhysicalMaterial({
      color: 0xe8edf4, metalness: 0.05, roughness: 0.44, clearcoat: 0.25, envMapIntensity: 0.7,
    });
    // 防弹聚碳酸酯（Lexan）透明机舱盖
    RW_MAT.glass = new THREE.MeshPhysicalMaterial({
      color: 0xb0d8ff, roughness: 0.06, metalness: 0.08, transparent: true, opacity: 0.36, envMapIntensity: 1.4,
    });
    RW_MAT.vent = new THREE.MeshStandardMaterial({ map: ventTex, roughness: 0.46, metalness: 0.85, envMapIntensity: 1.1 });
    RW_MAT.rubber = new THREE.MeshStandardMaterial({ map: treadMap, bumpMap: treadBump, bumpScale: 0.032, roughness: 0.88, metalness: 0.06, envMapIntensity: 0.35 });
    RW_MAT.hazard = new THREE.MeshStandardMaterial({ map: hazardTex, roughnessMap: ar500Rough, bumpMap: ar500Bump, bumpScale: 0.016, roughness: 0.40, metalness: 0.72, envMapIntensity: 1.15 });
    RW_MAT.cyanGlow = new THREE.MeshBasicMaterial({ color: 0x70f4ff });
    RW_MAT.orangeGlow = new THREE.MeshBasicMaterial({ color: 0xff7b1c });
    RW_MAT.powerLed = new THREE.MeshBasicMaterial({ color: 0x3dff78 });
  }

  // 每台机器人的专属阳极氧化 CNC 航空铝主装甲材质（高金属度 + 清漆阳极氧化膜 + 真实铣削刀纹）
  return new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(color),
    map: RW_MAT.cncMap,
    roughnessMap: RW_MAT.cncRough,
    bumpMap: RW_MAT.cncBump,
    bumpScale: 0.02,
    metalness: 0.84,
    roughness: 0.28,
    clearcoat: 0.32,
    clearcoatRoughness: 0.26,
    emissive: new THREE.Color(color),
    emissiveIntensity: 0,
    envMapIntensity: 1.4,
  });
}

// =====================================================================
//  通用工业级机械加工组件构造器
// =====================================================================

/** 斜切楔形主车体（用于基础底盘或巡场机器人，带精密 CNC 倒角） */
function wedgeChassis(THREE, w, d, h, mat, frontSlope, rearSlope) {
  const s = new THREE.Shape();
  const fS = frontSlope === undefined ? 0.42 : frontSlope;
  const rS = rearSlope === undefined ? 0.12 : rearSlope;
  s.moveTo(-d / 2 + 0.04, 0.05);
  s.lineTo(d / 2 - 0.04, 0.05);
  s.lineTo(d / 2, h * 0.34);
  s.lineTo(d / 2 - d * fS, h);
  s.lineTo(-d / 2 + d * rS, h);
  s.lineTo(-d / 2, h * 0.72);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: w, bevelEnabled: true, bevelThickness: 0.032, bevelSize: 0.032, bevelSegments: 2 });
  g.translate(0, 0, -w / 2);
  const m = new THREE.Mesh(g, mat);
  m.rotation.y = -Math.PI / 2;
  m.castShadow = true; m.receiveShadow = true;
  return m;
}

/** 构造单只 BattleBots 竞赛级车轮（CNC 防脱圈轮毂 + 锁紧螺母 + 硫化橡胶深齿胎） */
function makeCombatWheel(THREE, radius, width, sx, style) {
  const wh = new THREE.Group();
  const tire = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 24), RW_MAT.rubber);
  tire.rotation.z = Math.PI / 2;
  tire.castShadow = true; tire.receiveShadow = true;
  wh.add(tire);

  if (style === "brazilian") {
    // Tombstone 标志性多孔白色 UHMW 防弹轮盘 + 中央钢法兰
    const dish = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.74, radius * 0.74, width + 0.018, 20), RW_MAT.uhmw);
    dish.rotation.z = Math.PI / 2; wh.add(dish);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU;
      const hole = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.13, radius * 0.13, width + 0.026, 10), RW_MAT.dark);
      hole.rotation.z = Math.PI / 2;
      hole.position.set(0, Math.cos(a) * radius * 0.44, Math.sin(a) * radius * 0.44);
      wh.add(hole);
    }
  } else {
    // CNC 铣削铝合金防脱圈轮毂 (Beadlock Hub) + 6 辐加强肋
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.64, radius * 0.64, width + 0.014, 18), RW_MAT.dark);
    rim.rotation.z = Math.PI / 2; wh.add(rim);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.60, radius * 0.055, 8, 20), RW_MAT.steel);
    ring.rotation.y = Math.PI / 2; ring.position.x = sx * (width * 0.5 + 0.006); wh.add(ring);
    const spokeGeo = new THREE.BoxGeometry(width + 0.022, radius * 1.12, radius * 0.13);
    for (let s = 0; s < 3; s++) {
      const sp = new THREE.Mesh(spokeGeo, RW_MAT.steel);
      sp.rotation.x = (s * Math.PI) / 3;
      wh.add(sp);
    }
  }
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.22, radius * 0.22, width + 0.045, 6), RW_MAT.brass);
  hub.rotation.z = Math.PI / 2; wh.add(hub);
  wh.userData.side = sx;
  wh.userData.radius = radius;
  return wh;
}

/** 通用多轮悬挂挂载（供巡场机器人与标准多轮底盘调用） */
function addWheels(THREE, group, w, d, r, parts, count, opts) {
  opts = opts || {};
  parts.wheels = parts.wheels || [];
  const nPerSide = count === 6 ? 3 : 2;
  const tireW = opts.tireW || (count === 6 ? 0.22 : 0.26);
  const wheelX = w / 2 + 0.045 + tireW / 2;
  const zList = opts.zList || (nPerSide === 3 ? [-d * 0.34, 0, d * 0.34] : [-d * 0.30, d * 0.30]);
  const axleGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.14, 10);

  for (const sx of [-1, 1]) {
    for (const wz of zList) {
      const axle = new THREE.Mesh(axleGeo, RW_MAT.steel);
      axle.rotation.z = Math.PI / 2;
      axle.position.set(sx * (w / 2 + 0.03), r, wz);
      group.add(axle);

      const wh = makeCombatWheel(THREE, r, tireW, sx, opts.style || "billet");
      wh.position.set(sx * wheelX, r, wz);
      group.add(wh);
      parts.wheels.push(wh);
    }
  }
}

/** BattleBots 标志性前排独立铰接“琴键前铲” (Articulated Piano-Key AR500 Wedgelets) */
function addPianoWedgelets(THREE, parent, count, totalW, zPos, len, parts) {
  const gap = 0.035;
  const kw = (totalW - gap * (count - 1)) / count;
  parts.wedgelets = parts.wedgelets || [];
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.015);
  shape.lineTo(len, 0.005);
  shape.lineTo(len * 0.86, 0.055);
  shape.lineTo(0, 0.19);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: kw, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 1 });
  geo.translate(0, 0, -kw / 2);

  for (let i = 0; i < count; i++) {
    const x = -totalW / 2 + kw / 2 + i * (kw + gap);
    const pivot = new THREE.Group();
    pivot.position.set(x, 0.04, zPos);
    const blade = new THREE.Mesh(geo, i % 2 === 0 ? RW_MAT.ar500 : RW_MAT.steel);
    blade.rotation.y = -Math.PI / 2;
    blade.castShadow = true; blade.receiveShadow = true;
    pivot.add(blade);
    const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, kw + 0.02, 8), RW_MAT.brass);
    pin.rotation.z = Math.PI / 2; pin.position.set(0, 0.14, 0.02);
    pivot.add(pin);
    parent.add(pivot);
    parts.wedgelets.push(pivot);
  }
}

/** 锯齿液压护颚组件（供 Quantum 侧颚与巡场机器人夹爪共用） */
function buildJaws(THREE, parts, width, len, mat) {
  const jaws = new THREE.Group();
  const geo = new THREE.BoxGeometry(0.13, 0.22, len);
  geo.translate(0, 0, len / 2);
  const toothGeo = new THREE.ConeGeometry(0.068, 0.17, 5);
  for (const s of [-1, 1]) {
    const j = new THREE.Group();
    j.position.set(s * width / 2, 0.06, 0);
    const pivot = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.28, 12), RW_MAT.steel);
    j.add(pivot);
    const m = new THREE.Mesh(geo, mat); m.castShadow = true; j.add(m);
    for (let i = 0; i < 3; i++) {
      const t = new THREE.Mesh(toothGeo, RW_MAT.blade);
      t.rotation.z = s * Math.PI / 2;
      t.position.set(-s * 0.11, 0, 0.16 + i * (len * 0.28));
      j.add(t);
    }
    jaws.add(j);
    parts[s < 0 ? "jawL" : "jawR"] = j;
  }
  return jaws;
}

/** 注册可被重击打飞的螺栓固定外挂护甲板 */
function regArmor(r, mesh, lx, lz, threshold, isSteel) {
  mesh.castShadow = true; mesh.receiveShadow = true;
  r.armorPanels.push({ mesh, lx, lz, threshold, isSteel: !!isSteel, detached: false });
  return mesh;
}

/** 所有真实格斗机器人共有的赛事强制安全总开关指示灯 (Master Kill-Switch LED) 与发射机接收天线 */
function addMasterSwitchBadge(THREE, tilt, x, y, z, color, parts) {
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.025, 0.18), RW_MAT.hazard);
  plate.position.set(x, y, z);
  tilt.add(plate);
  const socket = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.04, 10), RW_MAT.dark);
  socket.position.set(x, y + 0.025, z);
  tilt.add(socket);
  const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.03, 10), new THREE.MeshBasicMaterial({ color: new THREE.Color(color) }));
  lamp.position.set(x, y + 0.05, z);
  tilt.add(lamp);
  parts.lamp = lamp;
}

// =====================================================================
//  8 款高仿真 BattleBots 参赛机器人独立建模
// =====================================================================
// 合批前在各关节的局部坐标系里缓存包围盒。连续旋转件使用整圈扫掠圆柱，
// 这样转速超过帧率时也不会漏掉齿尖，轮胎与锯齿不会随采样相位上下抖动。
function cacheFloorShapes(T, r) {
  const p = r.parts;
  const axes = new Map(p.wheels.map(wheel => [wheel, "x"]));
  for (const node of [p.drum, p.sawBlade]) if (node) axes.set(node, "x");
  for (const node of [p.bar, p.plasmaCore, p.sprocket]) if (node) axes.set(node, "y");
  if (p.drill) axes.set(p.drill, "z");
  const moving = new Set(Object.values(p).flat());
  for (const panel of r.armorPanels || []) moving.add(panel.mesh);
  const shapes = r.floorShapes = [];
  const v = new T.Vector3(), identity = new T.Matrix4();
  function visit(node, shape, matrix) {
    if (node === p.disk || node === p.arcRing || node === p.coilArc) return;
    if (moving.has(node)) {
      shape = { node, axis: axes.get(node), boxes: [] };
      shapes.push(shape);
      matrix = identity;
    } else {
      node.updateMatrix();
      matrix = new T.Matrix4().multiplyMatrices(matrix, node.matrix);
    }
    if (node.isMesh) {
      const box = new T.Box3(), pos = node.geometry.attributes.position;
      let radiusSq = 0;
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(matrix);
        box.expandByPoint(v);
        if (shape.axis) radiusSq = Math.max(radiusSq, v.lengthSq() - v[shape.axis] ** 2);
      }
      shape.boxes.push({ min: box.min, max: box.max, radius: Math.sqrt(radiusSq) });
    }
    for (const child of node.children) visit(child, shape, matrix);
  }
  visit(p.tilt, null, identity);
}

// 取世界坐标 Y 在每个局部轴上的投影。仅修正整体姿态，不拆散支架与转轴。
function shapeMinY(shape) {
  const { node, axis, boxes } = shape;
  if (!node.visible || !boxes.length) return Infinity;
  node.updateWorldMatrix(true, false);
  const m = node.matrixWorld.elements;
  const x = m[1], y = m[5], z = m[9];
  const axial = axis === "x" ? x : axis === "y" ? y : z;
  const radial = axis ? Math.sqrt(Math.max(0, x * x + y * y + z * z - axial * axial)) : 0;
  let bottom = Infinity;
  for (const { min, max, radius } of boxes) {
    const offset = axis
      ? axial * (axial >= 0 ? min[axis] : max[axis]) - radial * radius
      : x * (x >= 0 ? min.x : max.x) + y * (y >= 0 ? min.y : max.y) + z * (z >= 0 ? min.z : max.z);
    bottom = Math.min(bottom, m[13] + offset);
  }
  return bottom;
}

function resolveFloor(r, exclude) {
  const b = r.body, tilt = r.parts.tilt;
  if (b.falling) return; // 开放的陷坑没有地板
  let bottom = Infinity;
  for (const shape of r.floorShapes) {
    if (exclude && exclude.has(shape.node)) continue;
    bottom = Math.min(bottom, shapeMinY(shape));
  }
  if (bottom < 0.003) tilt.position.y += 0.003 - bottom;
}

function clampWeaponAboveFloor(r) {
  const b = r.body, p = r.parts;
  if (!b.grounded || b.falling || r.inverted || r.srimechT > 0) return;
  const fam = r.type.family;
  const byNode = new Map(r.floorShapes.map(s => [s.node, s]));
  const minNodes = nodes => {
    let mn = Infinity;
    for (const n of nodes) if (n && byNode.has(n)) mn = Math.min(mn, shapeMinY(byNode.get(n)));
    return mn;
  };
  if (fam === "saw" && p.sawArm) {
    const nodes = [p.sawArm, p.sawBlade];
    if (minNodes(nodes) < 0.025) {
      let lo = -0.85, hi = p.sawArm.rotation.x;
      if (hi > lo) {
        for (let i = 0; i < 8; i++) {
          const mid = 0.5 * (lo + hi);
          p.sawArm.rotation.x = mid;
          if (minNodes(nodes) < 0.025) hi = mid; else lo = mid;
        }
        p.sawArm.rotation.x = lo;
      }
    }
  } else if (fam === "hammer" && p.j2) {
    const nodes = [p.j2, p.j3, p.head];
    if (minNodes(nodes) < 0.025 && p.j2.rotation.x > 0) {
      let lo = 0, hi = p.j2.rotation.x;
      for (let i = 0; i < 8; i++) {
        const mid = 0.5 * (lo + hi);
        p.j2.rotation.x = mid;
        if (minNodes(nodes) < 0.025) hi = mid; else lo = mid;
      }
      p.j2.rotation.x = lo;
    }
  } else if (fam === "flipper" && p.flipper) {
    const nodes = [p.flipper];
    if (minNodes(nodes) < 0.015) {
      let lo = -0.92, hi = p.flipper.rotation.x;
      if (hi > lo) {
        for (let i = 0; i < 8; i++) {
          const mid = 0.5 * (lo + hi);
          p.flipper.rotation.x = mid;
          if (minNodes(nodes) < 0.015) hi = mid; else lo = mid;
        }
        p.flipper.rotation.x = lo;
        syncFlipperRam(p);
      }
    }
  } else if (fam === "crusher" && p.beak) {
    const nodes = [p.beak];
    if (minNodes(nodes) < 0.025) {
      let lo = -0.22, hi = p.beak.rotation.x;
      if (hi > lo) {
        for (let i = 0; i < 8; i++) {
          const mid = 0.5 * (lo + hi);
          p.beak.rotation.x = mid;
          if (minNodes(nodes) < 0.025) hi = mid; else lo = mid;
        }
        p.beak.rotation.x = lo;
      }
    }
  }
}

function buildRobotMesh(THREE, r) {
  const root = new THREE.Group(), tilt = new THREE.Group();
  root.add(tilt);
  const parts = r.parts = { tilt, wheels: [], wedgelets: [] };
  r.armorPanels = [];
  const bodyMat = robotMaterials(THREE, r.color);
  r.bodyMat = bodyMat;
  const R = r.type.r;

  switch (r.type.family) {
    // ── 1. HYDRA / BRONCO：超低贴地气动弹射铲 ──────────────────────────
    case "flipper": {
      const w = 1.24, d = 1.96, chY = 0.09, chH = 0.44;
      r.wheelR = 0.25;
      // 低趴斜切主钛铝切削车体
      const body = wedgeChassis(THREE, w, d, chH, bodyMat, 0.62, 0.10);
      body.position.y = chY; tilt.add(body);
      // 6 轮重抓地竞赛胎（Bronco 六轮布局）
      addWheels(THREE, tilt, w, d, r.wheelR, parts, 6, { tireW: 0.19, zList: [-0.62, -0.02, 0.56] });
      // 双侧 CNC 护轮防撞杠 ("Pwangers" —— 可被重武器打掉！)
      for (const sx of [-1, 1]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.24, d * 0.86), RW_MAT.ar500);
        rail.position.set(sx * (w / 2 + 0.28), 0.25, -0.02);
        tilt.add(regArmor(r, rail, sx * 0.85, 0, sx < 0 ? 0.68 : 0.36, true));
        for (const sz of [-0.58, 0, 0.58]) {
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.07, 0.08), RW_MAT.steel);
          post.position.set(sx * (w / 2 + 0.15), 0.25, sz); tilt.add(post);
        }
      }
      // 两侧前排独立铰接 AR500 琴键铲（留出中央弹射铲通道）
      for (const sx of [-1, 1]) {
        const sub = { wedgelets: parts.wedgelets };
        addPianoWedgelets(THREE, tilt, 2, 0.38, d * 0.44, 0.34, sub);
        sub.wedgelets.slice(-2).forEach((p, idx) => { p.position.x = sx * (0.40 + idx * 0.19); });
      }
      // 透明防弹聚碳酸酯天窗 + 内部双碳纤缠绕 HPA 高压氮气瓶 + 黄铜减压阀组
      const bay = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.04, 0.64), RW_MAT.glass);
      bay.position.set(0, chY + chH + 0.04, -0.44); tilt.add(bay);
      for (const sx of [-0.17, 0.17]) {
        const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.58, 16), RW_MAT.carbon);
        tank.rotation.x = Math.PI / 2; tank.position.set(sx, chY + chH - 0.02, -0.46); tilt.add(tank);
        const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.065, 0.12, 10), RW_MAT.brass);
        neck.rotation.x = Math.PI / 2; neck.position.set(sx, chY + chH - 0.02, -0.12); tilt.add(neck);
      }
      // 双镀铬高压气动推杆（随铲臂同步顶升，精准对准铲臂下铰点）
      const ramGrp = new THREE.Group();
      ramGrp.position.set(0, 0.535, 0.06);
      for (const sx of [-0.075, 0.075]) {
        const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.22, 12), RW_MAT.steel);
        cyl.position.set(sx, 0.11, 0); ramGrp.add(cyl);
      }
      const flipRod = new THREE.Group();
      for (const sx of [-0.075, 0.075]) {
        const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.22, 12), RW_MAT.chrome);
        rod.position.set(sx, 0.11, 0); flipRod.add(rod);
      }
      ramGrp.add(flipRod);
      tilt.add(ramGrp); parts.flipRam = ramGrp; parts.flipRod = flipRod;

      // 中央重型铰接淬火工具钢长弹射铲臂（后铰链式真实 Bronco/Hydra 机构）
      const hingePin = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.44, 12), RW_MAT.steel);
      hingePin.rotation.z = Math.PI / 2; hingePin.position.set(0, 0.63, -0.06); tilt.add(hingePin);
      const fl = new THREE.Group();
      fl.position.set(0, 0.63, -0.06);
      const armLen = 1.12;
      for (const sx of [-0.15, 0.15]) {
        const beam = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.09, armLen), RW_MAT.steel);
        beam.position.set(sx, 0, armLen * 0.50); beam.castShadow = true; fl.add(beam);
      }
      const tongue = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.045, armLen * 0.96), RW_MAT.ar500);
      tongue.position.set(0, 0.025, armLen * 0.50); tongue.castShadow = true; fl.add(tongue);
      const tip = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.032, 0.24), RW_MAT.blade);
      tip.position.set(0, -0.08, armLen + 0.12); tip.rotation.x = 0.24; fl.add(tip);
      fl.rotation.x = 0.24;
      tilt.add(fl); parts.flipper = fl;
      syncFlipperRam(parts);

      addMasterSwitchBadge(THREE, tilt, 0.42, chY + chH + 0.035, -0.74, r.color, parts);
      r.invH = 0.78;
      break;
    }

    // ── 2. TOMBSTONE：偏置铬钼钢三角架 + 后置双大轮 + S7 链传动重刀盘 ──
    case "spinner": {
      r.wheelR = 0.36;
      // 后置紧凑矩形电池/电驱装甲尾舱（AR500 黑钢主体 + 战队阳极氧化铝顶盖）
      const podW = 1.16, podD = 0.88, podH = 0.48;
      const rearPod = new THREE.Mesh(new THREE.BoxGeometry(podW, podH, podD), RW_MAT.ar500);
      rearPod.position.set(0, 0.36, -0.52); rearPod.castShadow = true; rearPod.receiveShadow = true; tilt.add(rearPod);
      const topPlate = new THREE.Mesh(new THREE.BoxGeometry(podW * 0.94, 0.045, podD * 0.92), bodyMat);
      topPlate.position.set(0, 0.62, -0.52); tilt.add(topPlate);
      const rearGuard = new THREE.Mesh(new THREE.BoxGeometry(podW + 0.06, 0.28, 0.08), RW_MAT.hazard);
      rearGuard.position.set(0, 0.36, -0.98);
      tilt.add(regArmor(r, rearGuard, 0, -0.98, 0.55, true));

      // 后置双大直径防弹轮（Tombstone 标志性两轮无前轮悬臂构型！）
      for (const sx of [-1, 1]) {
        const wh = makeCombatWheel(THREE, r.wheelR, 0.26, sx, "brazilian");
        wh.position.set(sx * (podW / 2 + 0.17), r.wheelR, -0.52);
        tilt.add(wh); parts.wheels.push(wh);
      }

      // 前伸 4130 铬钼合金钢管 A 字悬臂前鼻架（上下双层焊接三角桁架）
      const noseZ = SPINDLE_Z;
      // 旋转层 y=0.34±0.065，上下叉架分别位于 y=0.15 与 y=0.53，留出充足净空。
      for (const y of [0.15, 0.53]) {
        for (const side of [-1, 1]) {
          const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.07, 1.25), bodyMat);
          rail.position.set(side * 0.265, y, 0.50);
          rail.rotation.y = -side * 0.284;
          rail.castShadow = true; tilt.add(rail);
        }
        const bearing = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.09, 20), RW_MAT.steel);
        bearing.position.set(0, y, noseZ); tilt.add(bearing);
      }
      const spindle = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.064, 0.42, 16), RW_MAT.chrome);
      spindle.position.set(0, 0.34, noseZ); tilt.add(spindle);
      const skid = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 10), RW_MAT.titanium);
      skid.position.set(0, 0.09, noseZ); tilt.add(skid);

      // 舱内大功率外转子武器电机 + 顶部工业滚子链条与大齿盘
      const wMotor = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.28, 16), RW_MAT.copper);
      wMotor.position.set(0, 0.57, -0.32); tilt.add(wMotor);
      for (const sx of [-0.09, 0.09]) {
        const chain = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.045, 1.42), RW_MAT.dark);
        chain.position.set(sx, 0.61, 0.39); tilt.add(chain);
      }
      const sprocket = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.04, 20), RW_MAT.brass);
      sprocket.position.set(0, 0.61, noseZ); tilt.add(sprocket); parts.sprocket = sprocket;

      // S7 冲击工具钢一体线切割巨型双刃刀杆（带镂空减重孔 + 螺栓锁固 AR500 撞齿）
      const bar = new THREE.Group();
      bar.position.set(0, 0.34, noseZ);
      const hubCap = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.11, 16), bodyMat);
      bar.add(hubCap);
      const bladeBase = new THREE.Group();
      const maxR = r.type.ringR - 0.015;
      const barLen = (maxR - 0.09) * 2;
      const barMesh = new THREE.Mesh(new THREE.BoxGeometry(barLen, 0.072, 0.24), RW_MAT.blade);
      barMesh.castShadow = true; bladeBase.add(barMesh);
      // 刀身 CNC 减重槽视觉块
      for (const sx of [-0.62, -0.34, 0.34, 0.62]) {
        const slot = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.078, 0.10), RW_MAT.dark);
        slot.position.set(sx * (barLen * 0.48), 0, 0); bladeBase.add(slot);
      }
      // 两端不对称淬火钢重型咬合撞齿（严格约束在 ringR 包络内）
      for (const s of [-1, 1]) {
        const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.115, 0.28), RW_MAT.ar500);
        tooth.position.set(s * (maxR - 0.16), 0, s * 0.02); tooth.castShadow = true; bladeBase.add(tooth);
        const bevel = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.12, 0.12), RW_MAT.blade);
        bevel.position.set(s * (maxR - 0.11), 0, s * 0.11);
        bevel.rotation.y = s * 0.30; bladeBase.add(bevel);
      }
      bladeBase.name = "barBlade";
      bar.add(bladeBase);
      tilt.add(bar); parts.bar = bar;

      // 高转速金属切光残影环
      const disk = new THREE.Mesh(
        new THREE.RingGeometry(0.32, Math.max(0.4, r.type.ringR - 0.05), 48),
        new THREE.MeshBasicMaterial({ color: 0xe6eef8, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })
      );
      disk.rotation.x = -Math.PI / 2; disk.position.set(0, 0.34, noseZ);
      tilt.add(disk); parts.disk = disk;

      addMasterSwitchBadge(THREE, tilt, 0.36, 0.65, -0.76, r.color, parts);
      r.invH = 0.72;
      break;
    }

    // ── 3. SHATTER! / BETA：CNC 多面体斜甲 + 碳纤双梁臂 + 钨钢破甲战镐 ──
    case "hammer": {
      const w = 1.32, d = 1.72, chY = 0.10, chH = 0.52;
      r.wheelR = 0.27;
      // 多面体防弹斜切底盘（Beta 大倾角跳弹装甲构型）
      const hull = wedgeChassis(THREE, w, d, chH, bodyMat, 0.48, 0.22);
      hull.position.y = chY; tilt.add(hull);
      addWheels(THREE, tilt, w, d, r.wheelR, parts, 4, { tireW: 0.22, zList: [-0.46, 0.42] });

      // 两侧 UHMW + AR500 复合倾斜护翼裙甲（Shatter! 标志性外挂牺牲甲，可被打飞！）
      for (const sx of [-1, 1]) {
        const ablative = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.32, d * 0.82), RW_MAT.uhmw);
        ablative.position.set(sx * (w / 2 + 0.28), 0.24, -0.02);
        ablative.rotation.z = sx * 0.24;
        tilt.add(regArmor(r, ablative, sx * 0.9, 0, sx < 0 ? 0.70 : 0.38, false));
      }
      // 前置全宽减震 AR500 弧形铲裙
      const frontSkirt = new THREE.Mesh(new THREE.BoxGeometry(w + 0.36, 0.22, 0.12), RW_MAT.ar500);
      frontSkirt.position.set(0, 0.14, d * 0.5 + 0.04);
      frontSkirt.rotation.x = 0.48;
      tilt.add(regArmor(r, frontSkirt, 0, 0.9, 0.22, true));

      // 顶部碳纤维盖板 + 开放式 CNC 双耳轴重型齿轮箱座
      const deck = new THREE.Mesh(new THREE.BoxGeometry(w * 0.78, 0.035, d * 0.52), RW_MAT.carbon);
      deck.position.set(0, chY + chH + 0.035, -0.18); tilt.add(deck);
      for (const sx of [-0.22, 0.22]) {
        const pillow = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.30, 0.38), RW_MAT.steel);
        pillow.position.set(sx, chY + chH + 0.16, -0.22); pillow.castShadow = true; tilt.add(pillow);
      }
      const gearDrive = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.14, 18), RW_MAT.brass);
      gearDrive.rotation.z = Math.PI / 2; gearDrive.position.set(0, chY + chH + 0.22, -0.22); tilt.add(gearDrive);
      const crossAxle = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.52, 12), RW_MAT.steel);
      crossAxle.rotation.z = Math.PI / 2; crossAxle.position.set(0, chY + chH + 0.22, -0.22); tilt.add(crossAxle);

      // 双连杆碳纤维 + 钛合金加强筋工业战锤臂（零抖动平滑伺服驱动）
      const j1 = new THREE.Group();
      j1.position.set(0, chY + chH + 0.22, -0.22); tilt.add(j1);

      const j2 = new THREE.Group(); j1.add(j2);
      for (const sx of [-0.11, 0.11]) {
        const boss = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.055, 14), RW_MAT.steel);
        boss.rotation.z = Math.PI / 2; boss.position.set(sx, 0, 0); j2.add(boss);
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.96, 0.11), RW_MAT.carbon);
        rail.position.set(sx, 0.52, 0); rail.castShadow = true; j2.add(rail);
      }
      for (const py of [0.26, 0.54, 0.82]) {
        const spacer = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.26, 8), RW_MAT.titanium);
        spacer.rotation.z = Math.PI / 2; spacer.position.y = py; j2.add(spacer);
      }

      const j3 = new THREE.Group(); j3.position.y = 1.00; j2.add(j3);
      const elbow = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.28, 14), RW_MAT.steel);
      elbow.rotation.z = Math.PI / 2; j3.add(elbow);
      const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.96, 0.12), RW_MAT.titanium);
      shaft.position.y = 0.48; shaft.castShadow = true; j3.add(shaft);

      // 钨钢尖刺 + 淬火 AR500 双面破甲战斧头
      const head = new THREE.Group(); head.position.y = 0.96; j3.add(head);
      const hammerBlock = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.28, 0.46), RW_MAT.ar500);
      hammerBlock.castShadow = true; head.add(hammerBlock);
      // 前向钨钢锥形穿刺尖镐
      const pickCone = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.42, 6), RW_MAT.blade);
      pickCone.rotation.x = Math.PI / 2; pickCone.position.set(0, 0, 0.40); pickCone.castShadow = true; head.add(pickCone);
      // 后向重型配重宽斧刃
      const backBlade = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.40, 0.26), bodyMat);
      backBlade.position.set(0, 0, -0.26); head.add(backBlade);

      parts.j2 = j2; parts.j3 = j3; parts.head = head;
      r.w.armAng = [-1.0, 1.85]; r.w.armTgt = [-1.0, 1.85];
      j2.rotation.x = r.w.armAng[0]; j3.rotation.x = r.w.armAng[1];

      addMasterSwitchBadge(THREE, tilt, 0.44, chY + chH + 0.04, -0.58, r.color, parts);
      r.invH = 1.12;
      break;
    }

    // ── 4. QUANTUM：一体 CNC 镂空肋骨车架 + 双阶液压缸 + 双尖牙穿刺颚 ──
    case "crusher": {
      const w = 1.32, d = 1.92;
      r.wheelR = 0.28;
      // 底层低重心 CNC 铣削托盘
      const tray = wedgeChassis(THREE, w, d, 0.36, RW_MAT.ar500, 0.46, 0.14);
      tray.position.y = 0.10; tilt.add(tray);
      addWheels(THREE, tilt, w, d, r.wheelR, parts, 4, { tireW: 0.24, zList: [-0.52, 0.42] });

      // Quantum 标志性双拱形 CNC 7075 一体铣削脊柱肋架！
      for (const sx of [-0.30, 0.30]) {
        const spine = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.36, 1.36), bodyMat);
        spine.position.set(sx, 0.52, -0.10); spine.rotation.x = 0.14; spine.castShadow = true; tilt.add(spine);
        // 镂空减重孔装饰块
        for (const sz of [-0.46, -0.12, 0.22]) {
          const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, 0.20), RW_MAT.dark);
          pocket.position.set(sx, 0.52 - sz * 0.14, sz); pocket.rotation.x = 0.14; tilt.add(pocket);
        }
      }
      // 两侧倾斜钛合金护轮翼板（可战损脱落）
      for (const sx of [-1, 1]) {
        const wing = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.30, 1.48), bodyMat);
        wing.position.set(sx * (w / 2 + 0.30), 0.26, -0.05);
        wing.rotation.z = sx * 0.20;
        tilt.add(regArmor(r, wing, sx * 0.92, 0, sx < 0 ? 0.65 : 0.32, false));
      }
      // 前置超低贴地铰接铲叉 + 下颌钢砧座 + 左右辅助控场夹齿（前伸支架托出底盘，防自穿模）
      addPianoWedgelets(THREE, tilt, 4, w * 0.88, d * 0.46, 0.34, parts);
      for (const sx of [-1, 1]) {
        const mount = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.18), RW_MAT.steel);
        mount.position.set(sx * w * 0.36, 0.36, 0.92); tilt.add(mount);
      }
      const jaws = buildJaws(THREE, parts, w * 0.72, 0.50, RW_MAT.ar500);
      jaws.position.set(0, 0.36, 1.10); tilt.add(jaws); parts.jaws = jaws;

      // 中央斜置双阶万吨级液压主油缸（斜向上前伸顶推上压颚后臂）
      const cylBody = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.14, 0.64, 16), RW_MAT.brass);
      cylBody.rotation.x = 0.86; cylBody.position.set(0, 0.52, -0.34); cylBody.castShadow = true; tilt.add(cylBody);
      const cylRod = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.082, 0.50, 14), RW_MAT.chrome);
      cylRod.rotation.x = 0.86; cylRod.position.set(0, 0.72, -0.11); tilt.add(cylRod); parts.crushRod = cylRod;

      // 仿生霸王龙曲面 CNC 上压颚 + 双淬火 S7 工具钢穿刺长牙！
      const beak = new THREE.Group();
      beak.position.set(0, 0.80, 0.24);
      for (const sx of [-0.16, 0.16]) {
        const cheek = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.24, 0.92), RW_MAT.steel);
        cheek.position.set(sx, 0.08, 0.40); cheek.rotation.x = 0.14; cheek.castShadow = true; beak.add(cheek);
        const fang = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.42, 6), RW_MAT.blade);
        fang.rotation.x = Math.PI - 0.18;
        fang.position.set(sx, -0.14, 0.84); fang.castShadow = true; beak.add(fang);
      }
      const crown = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.12, 0.76), bodyMat);
      crown.position.set(0, 0.18, 0.34); crown.rotation.x = 0.14; crown.castShadow = true; beak.add(crown);
      beak.rotation.x = -0.22; // 初始张开蓄势姿态
      tilt.add(beak); parts.beak = beak;

      addMasterSwitchBadge(THREE, tilt, 0, 0.54, -0.78, r.color, parts);
      r.invH = 0.98;
      break;
    }

    // ── 5. MINOTAUR：整块 6061 阳极氧化铝切削机身 + 万转双齿重型战鼓 ────
    case "drum": {
      const w = 1.28, d = 1.54, chH = 0.48, chY = 0.12;
      r.wheelR = 0.32;
      // 紧凑方正的整块航空铝掏铣机身（Minotaur 标志性低矮敦实金砖结构！）
      const coreBox = new THREE.Mesh(new THREE.BoxGeometry(w * 0.76, chH, d * 0.82), RW_MAT.steel);
      coreBox.position.set(0, chY + chH / 2, -0.10); coreBox.castShadow = true; coreBox.receiveShadow = true; tilt.add(coreBox);
      const topLid = new THREE.Mesh(new THREE.BoxGeometry(w * 0.74, 0.04, d * 0.78), RW_MAT.ar500);
      topLid.position.set(0, chY + chH + 0.02, -0.10); tilt.add(topLid);

      // 左右超厚 CNC 阳极氧化铝前伸主侧墙（直接包夹前置重滚筒！）
      for (const sx of [-1, 1]) {
        const bulkhead = new THREE.Mesh(new THREE.BoxGeometry(0.16, chH + 0.08, 1.84), bodyMat);
        bulkhead.position.set(sx * 0.56, chY + (chH + 0.08) / 2, 0.19);
        bulkhead.castShadow = true; bulkhead.receiveShadow = true; tilt.add(bulkhead);
        // 前下端铰接 AR500 铲叉角 ("Minotaur Forks")
        const fork = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.08, 0.34), RW_MAT.ar500);
        fork.position.set(sx * 0.56, 0.12, DRUM_Z + 0.1);
        fork.rotation.x = 0.28; fork.castShadow = true; tilt.add(fork);
        // 外侧高扭矩同步皮带护罩（可战损脱落露出黄铜同步带轮）
        const beltCover = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.24, 0.62), RW_MAT.gunmetal);
        beltCover.position.set(sx * (w * 0.52), 0.38, 0.22);
        tilt.add(regArmor(r, beltCover, sx * 0.75, 0.22, sx < 0 ? 0.60 : 0.30, true));
        // 同步皮带轮
        for (const pz of [-0.02, DRUM_Z]) {
          const pulley = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.05, 14), RW_MAT.brass);
          pulley.rotation.z = Math.PI / 2; pulley.position.set(sx * (w * 0.51), 0.43, pz); tilt.add(pulley);
        }
      }
      // 双侧嵌入式粗壮深花纹橡胶驱动轮（上下均外露，底朝天仍贴地！）
      addWheels(THREE, tilt, w * 0.96, d, r.wheelR, parts, 4, { tireW: 0.25, zList: [-0.36, 0.22] });

      // 前置实心车削黄铜色重配重滚筒 + 对称双 S7 淬火钢铲削巨齿！
      const drum = new THREE.Group();
      drum.position.set(0, 0.43, DRUM_Z);
      const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 1.28, 16), RW_MAT.chrome);
      axle.rotation.z = Math.PI / 2; drum.add(axle);
      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.285, 0.285, w * 0.66, 24), RW_MAT.brass);
      cyl.rotation.z = Math.PI / 2; cyl.castShadow = true; drum.add(cyl);
      // 滚筒两端车削凹槽与钢轴套
      for (const sx of [-0.24, 0.24]) {
        const groove = new THREE.Mesh(new THREE.CylinderGeometry(0.292, 0.292, 0.06, 24), RW_MAT.steel);
        groove.rotation.z = Math.PI / 2; groove.position.x = sx; drum.add(groove);
      }
      // 两枚贯穿式 S7 工具钢超厚切削冲击齿
      for (let i = 0; i < 2; i++) {
        const ang = i * Math.PI;
        const barTooth = new THREE.Mesh(new THREE.BoxGeometry(w * 0.64, 0.13, 0.16), RW_MAT.blade);
        barTooth.position.set(0, Math.cos(ang) * 0.29, Math.sin(ang) * 0.29);
        barTooth.rotation.x = ang; barTooth.castShadow = true;
        drum.add(barTooth);
      }
      tilt.add(drum); parts.drum = drum;

      addMasterSwitchBadge(THREE, tilt, 0, chY + chH + 0.045, -0.34, r.color, parts);
      r.invH = 0.76;
      break;
    }

    // ── 6. SAWBLAZE：宽幅三叉铲尘架 + 过顶龙颈悬臂 + 烈焰金刚石圆锯 ────
    case "saw": {
      const w = 1.24, d = 1.48, chY = 0.10, chH = 0.44;
      r.wheelR = 0.30;
      // 后置紧凑斜切主动力舱
      const pod = wedgeChassis(THREE, w, d * 0.84, chH, bodyMat, 0.38, 0.14);
      pod.position.set(0, chY, -0.18); tilt.add(pod);
      // 后偏置双大直径护盘轮 + 前辅助支撑轮
      addWheels(THREE, tilt, w, d, r.wheelR, parts, 4, { tireW: 0.23, zList: [-0.48, 0.18] });

      // SawBlaze 灵魂设计：对称四叉铲尘前叉（留出中央锯刃净空槽，避免下劈切到自身中叉与横梁）
      const forkGroup = new THREE.Group();
      forkGroup.position.set(0, 0.05, 0.36);
      for (const fxX of [-0.64, -0.32, 0.32, 0.64]) {
        const prong = new THREE.Group();
        prong.position.set(fxX, 0, 0);
        // 垂直导流挡板 + 贴地长铲尖
        const backRise = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.30, 0.28), Math.abs(fxX) < 0.4 ? bodyMat : RW_MAT.ar500);
        backRise.position.set(0, 0.15, 0.06); backRise.rotation.x = -0.32; backRise.castShadow = true; prong.add(backRise);
        const runner = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.055, 0.68), RW_MAT.ar500);
        runner.position.set(0, 0.03, 0.38); runner.castShadow = true; prong.add(runner);
        const tip = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.025, 0.18), RW_MAT.blade);
        tip.position.set(0, 0.012, 0.74); tip.rotation.x = 0.16; prong.add(tip);
        forkGroup.add(prong);
      }
      // 横向焊接铬钼钢连接横梁（全部位于锯盘下劈摆扫范围之后）
      for (const bz of [0.06, 0.26]) {
        const tie = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.06, 0.06), RW_MAT.steel);
        tie.position.set(0, bz === 0.06 ? 0.20 : 0.05, bz); forkGroup.add(tie);
      }
      tilt.add(forkGroup);

      // 后侧双丙烷高压金属燃气瓶（紫铜瓶身 + 黄铜阀门，外侧加护板）
      for (const sx of [-0.34, 0.34]) {
        const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.44, 12), RW_MAT.copper);
        tank.rotation.x = Math.PI / 2; tank.position.set(sx, chY + chH + 0.09, -0.44); tank.castShadow = true; tilt.add(tank);
      }

      // 中央数控转塔座 + 双耳轴支架 + 过顶铰接 CNC 镂空切割悬臂 + 伴随式丙烷喷火枪 + 圆锯！
      const turret = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.30, 0.20, 16), RW_MAT.steel);
      turret.position.set(0, chY + chH + 0.10, -0.18); tilt.add(turret);
      const span = r.type.id === "twin" ? 0.285 : 0.135;
      for (const side of [-1, 1]) {
        const ear = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.20, 0.18), RW_MAT.steel);
        ear.position.set(side * (span + 0.055), 0.81, -0.18); tilt.add(ear);
      }

      const sawArm = new THREE.Group();
      sawArm.position.set(0, 0.88, -0.18);
      // 双联锯共用横轴。两条支臂分别位于最外侧锯齿以外。
      const armZ = 1.52, armY = 0.42;
      for (const side of [-1, 1]) {
        const beam = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.12, Math.hypot(armZ, armY)), RW_MAT.steel);
        beam.position.set(side * span, armY / 2, armZ / 2);
        beam.rotation.x = -Math.atan2(armY, armZ); beam.castShadow = true; sawArm.add(beam);
      }
      for (const end of [0, 1]) {
        const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.066, 0.066, span * 2 + 0.09, 16), RW_MAT.chrome);
        pin.rotation.z = Math.PI / 2; pin.position.set(0, armY * end, armZ * end); sawArm.add(pin);
      }
      const torch = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.052, 0.34, 10), RW_MAT.copper);
      torch.rotation.x = Math.PI / 2 - 0.2; torch.position.set(span + 0.065, 0.34, 1.31); sawArm.add(torch);

      // 高速金刚石/碳化钨硬质合金圆锯盘（带激光散热弧槽与不对称重锤冲击齿）
      const bladeGrp = new THREE.Group();
      bladeGrp.position.set(0, armY, armZ);
      const sawDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.038, 28), RW_MAT.blade);
      sawDisc.rotation.z = Math.PI / 2; sawDisc.castShadow = true; bladeGrp.add(sawDisc);
      const centerHub = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.09, 16), bodyMat);
      centerHub.rotation.z = Math.PI / 2; bladeGrp.add(centerHub);
      // 锯盘外缘淬火冲击钩齿
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU;
        const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.09, 0.065), i % 3 === 0 ? bodyMat : RW_MAT.ar500);
        tooth.position.set(0, Math.cos(a) * 0.46, Math.sin(a) * 0.46);
        tooth.rotation.x = a + 0.25;
        bladeGrp.add(tooth);
      }
      sawArm.add(bladeGrp);
      tilt.add(sawArm);
      parts.sawArm = sawArm; parts.sawBlade = bladeGrp;

      addMasterSwitchBadge(THREE, tilt, 0, chY + chH + 0.04, -0.58, r.color, parts);
      r.invH = 1.06;
      break;
    }

    // ── 7. DUCK! / CLAW VIPER：六轮重装 + 减震超厚 AR500 淬火冲城铲 ─────
    case "rammer": {
      const w = 1.36, d = 1.88, chY = 0.12, chH = 0.54;
      r.wheelR = 0.30;
      const body = wedgeChassis(THREE, w, d * 0.88, chH, bodyMat, 0.28, 0.12);
      body.position.set(0, chY, -0.06); tilt.add(body);
      addWheels(THREE, tilt, w, d, r.wheelR, parts, 6, { tireW: 0.23, zList: [-0.58, -0.04, 0.50] });

      // 双侧重型分段式 CNC 7075 护轮装甲箱（保护全部 6 轮，可被重击逐块打飞）
      for (const sx of [-1, 1]) {
        const podArmor = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.36, d * 0.88), RW_MAT.ar500);
        podArmor.position.set(sx * (w / 2 + 0.31), 0.30, -0.04);
        tilt.add(regArmor(r, podArmor, sx * 0.95, 0, sx < 0 ? 0.62 : 0.28, true));
        const topFender = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.055, d * 0.86), bodyMat);
        topFender.position.set(sx * (w / 2 + 0.18), 0.64, -0.04); tilt.add(topFender);
      }

      // 顶部百叶冲孔散热窗 + 内部可见双并列巨型紫铜绕组无刷驱动电机
      const louver = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.04, 0.56), RW_MAT.vent);
      louver.position.set(0, chY + chH + 0.035, -0.26); tilt.add(louver);
      for (const sx of [-0.18, 0.18]) {
        const motorCan = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.36, 14), RW_MAT.copper);
        motorCan.rotation.x = Math.PI / 2; motorCan.position.set(sx, chY + chH - 0.04, -0.26); tilt.add(motorCan);
      }

      // 顶部双钛合金弧形防倒置自翻正牛角架 (Self-Righting Roll Horns)
      for (const sx of [-0.36, 0.36]) {
        const horn = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.042, 10, 18, Math.PI), RW_MAT.titanium);
        horn.rotation.y = Math.PI / 2; horn.position.set(sx, chY + chH + 0.04, 0.06); horn.castShadow = true; tilt.add(horn);
      }

      // 前置超厚 15mm 弧折三段式 AR500 减震冲城巨铲 + 双镀铬液压猛击柱！
      const ramGrp = new THREE.Group();
      ramGrp.position.set(0, 0.32, 1.03);
      const centerPlow = new THREE.Mesh(new THREE.BoxGeometry(w * 0.72, 0.42, 0.14), RW_MAT.ar500);
      centerPlow.rotation.x = 0.34; centerPlow.castShadow = true; ramGrp.add(centerPlow);
      // 左右折角包翼铲面
      for (const sx of [-1, 1]) {
        const wingPlow = new THREE.Mesh(new THREE.BoxGeometry(w * 0.38, 0.40, 0.13), RW_MAT.ar500);
        wingPlow.position.set(sx * w * 0.47, -0.01, -0.02);
        wingPlow.rotation.set(0.30, -sx * 0.22, 0);
        wingPlow.castShadow = true; ramGrp.add(wingPlow);
      }
      // 铲底贴地亮银钨钢刮刃 + 警示黄黑条 + 4 组重型螺旋减震弹簧与镀铬活塞
      const scraper = new THREE.Mesh(new THREE.BoxGeometry(w * 1.12, 0.045, 0.16), RW_MAT.blade);
      scraper.position.set(0, -0.20, 0.10); scraper.rotation.x = 0.15; ramGrp.add(scraper);
      const strip = new THREE.Mesh(new THREE.BoxGeometry(w * 0.66, 0.09, 0.15), RW_MAT.hazard);
      strip.position.set(0, 0.08, -0.01); strip.rotation.x = 0.34; ramGrp.add(strip);
      for (const sx of [-0.34, -0.12, 0.12, 0.34]) {
        const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.24, 10), Math.abs(sx) > 0.2 ? RW_MAT.brass : RW_MAT.chrome);
        rod.rotation.x = Math.PI / 2; rod.position.set(sx * w, 0, -0.11); ramGrp.add(rod);
      }
      tilt.add(ramGrp); parts.ram = ramGrp;

      addMasterSwitchBadge(THREE, tilt, 0, chY + chH + 0.04, -0.68, r.color, parts);
      r.invH = 0.92;
      break;
    }

    // ── 8. COPPERHEAD / WITCH DOCTOR：重装肋铲 + 高压电容舱 + 双紫铜电磁线圈 ──
    case "tesla": {
      const w = 1.28, d = 1.72, chY = 0.10, chH = 0.50;
      r.wheelR = 0.29;
      const hull = wedgeChassis(THREE, w, d, chH, bodyMat, 0.40, 0.14);
      hull.position.y = chY; tilt.add(hull);
      addWheels(THREE, tilt, w, d, r.wheelR, parts, 4, { tireW: 0.25, zList: [-0.46, 0.40] });

      // 前置五肋式 AR500 破甲斜铲 + 两侧牺牲护轮板
      for (let i = -2; i <= 2; i++) {
        const rib = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.25, 0.40), RW_MAT.ar500);
        rib.position.set(i * 0.22, 0.25, d * 0.42); rib.rotation.x = 0.50; rib.castShadow = true; tilt.add(rib);
      }
      for (const sx of [-1, 1]) {
        const guard = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.28, 1.32), RW_MAT.gunmetal);
        guard.position.set(sx * (w / 2 + 0.29), 0.26, -0.02);
        tilt.add(regArmor(r, guard, sx * 0.9, 0, sx < 0 ? 0.64 : 0.32, true));
      }

      // 后部防弹 Lexan 透明高压电控舱（内含 6 枚蓝色脉冲储能大电容 + 紫铜汇流排）
      const hvGlass = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.04, 0.52), RW_MAT.glass);
      hvGlass.position.set(0, chY + chH + 0.04, -0.38); tilt.add(hvGlass);
      const capMat = new THREE.MeshStandardMaterial({ color: 0x1d6fe8, metalness: 0.75, roughness: 0.22 });
      for (const cx of [-0.22, 0, 0.22]) {
        for (const cz of [-0.48, -0.28]) {
          const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 0.20, 12), capMat);
          cap.position.set(cx, chY + chH - 0.04, cz); tilt.add(cap);
        }
      }
      const busbar = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.025, 0.05), RW_MAT.copper);
      busbar.position.set(0, chY + chH + 0.01, -0.38); tilt.add(busbar);

      // 中央高速磁通感应转子
      const core = new THREE.Group();
      core.position.set(0, chY + chH + 0.20, 0.08);
      const rotor = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.14, 8), RW_MAT.steel);
      core.add(rotor);
      for (let i = 0; i < 4; i++) {
        const pole = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.08, 0.09), RW_MAT.copper);
        pole.rotation.y = (i * Math.PI) / 4; core.add(pole);
      }
      tilt.add(core); parts.plasmaCore = core;

      // 双对称精密绕组纯铜特斯拉高压塔 + 陶瓷绝缘子 + 抛光不锈钢均压环 (Corona Toroid)
      for (const sx of [-1, 1]) {
        const cx = sx * 0.38, cz = 0.08;
        const baseIns = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.10, 14), RW_MAT.uhmw);
        baseIns.position.set(cx, chY + chH + 0.06, cz); tilt.add(baseIns);
        const winding = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.105, 0.42, 18), RW_MAT.copper);
        winding.position.set(cx, chY + chH + 0.30, cz); winding.castShadow = true; tilt.add(winding);
        for (let k = 0; k < 4; k++) {
          const primary = new THREE.Mesh(new THREE.TorusGeometry(0.135, 0.015, 8, 20), RW_MAT.brass);
          primary.rotation.x = Math.PI / 2;
          primary.position.set(cx, chY + chH + 0.14 + k * 0.075, cz);
          tilt.add(primary);
        }
        const toroid = new THREE.Mesh(new THREE.TorusGeometry(0.135, 0.048, 14, 24), RW_MAT.chrome);
        toroid.rotation.x = Math.PI / 2;
        toroid.position.set(cx, chY + chH + 0.54, cz);
        toroid.castShadow = true; tilt.add(toroid);
      }

      // 两极均压环之间的真实 3D 动态跳动高压电弧折线！
      const arcPos = new Float32Array(9 * 3);
      const arcGeo = new THREE.BufferGeometry();
      arcGeo.setAttribute("position", new THREE.BufferAttribute(arcPos, 3));
      const arcLine = new THREE.Line(arcGeo, new THREE.LineBasicMaterial({ color: 0x9cf8ff }));
      arcLine.position.set(0, chY + chH + 0.54, 0.08);
      tilt.add(arcLine); parts.coilArc = arcLine;

      const arcRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.52, 0.022, 8, 32),
        new THREE.MeshBasicMaterial({ color: 0x66f0ff, transparent: true, opacity: 0.12 })
      );
      arcRing.rotation.x = Math.PI / 2; arcRing.position.set(0, chY + chH + 0.54, 0.08);
      tilt.add(arcRing); parts.arcRing = arcRing;

      addMasterSwitchBadge(THREE, tilt, 0, chY + chH + 0.04, -0.70, r.color, parts);
      r.invH = 1.02;
      break;
    }
  }

  fitVariant(THREE, r);
  r.mesh = root;
  cacheFloorShapes(THREE, r);
  return root;
}

// =====================================================================
//  每帧物理姿态与全机构高仿真运动学同步
// =====================================================================
function syncFlipperRam(p) {
  if (!p.flipRam || !p.flipRod) return;
  const rx = p.flipper.rotation.x;
  const cy = 0.63 + (-0.02) * Math.cos(rx) - 0.52 * Math.sin(rx);
  const cz = -0.06 + (-0.02) * Math.sin(rx) + 0.52 * Math.cos(rx);
  const dy = cy - 0.535, dz = cz - 0.06;
  const dist = Math.hypot(dy, dz);
  p.flipRam.rotation.x = Math.atan2(dz, dy);
  p.flipRod.position.y = Math.max(0.02, dist - 0.22);
}

function poseRobot(r, dt, THREE) {
  const b = r.body, p = r.parts, w = r.w;
  if (!r.mesh) return;
  r.mesh.position.set(b.x, b.y, b.z);
  r.mesh.rotation.y = b.h;

  const invH = r.invH || 1.0;
  const flipLift = Math.max(0.50, r.type.r * 0.38);
  const calcY = ang => ((1 - Math.cos(ang)) * 0.5) * invH + Math.abs(Math.sin(ang)) * flipLift;

  // 1. 3D 翻滚 / 自翻正 / 真实四角弹簧阻尼悬挂姿态 (Pitch + Roll + 陀螺翘轮抬升)
  if (!b.grounded || b.falling) {
    const spin = r.flipPending ? 6.2 : 1.8;
    r.airRoll += dt * (spin + b.vroll * 0.35);
    r.rollVis = r.airRoll;
    p.tilt.rotation.set(r.rollVis + b.pitch * 0.55, 0, b.roll * 0.65);
    p.tilt.position.y = calcY(r.rollVis);
  } else if (r.srimechT > 0) {
    const k = 1 - r.srimechT / SRIMECH_TIME;
    const ang = Math.PI + easeInOut(k) * Math.PI;
    p.tilt.rotation.set(ang, 0, Math.sin(k * Math.PI) * 0.12);
    p.tilt.position.y = calcY(ang) + Math.sin(k * Math.PI) * 0.42;
    r.airRoll = 0; r.rollVis = 0;
  } else {
    const target = r.inverted ? Math.PI : 0;
    const near = target + Math.round((r.rollVis - target) / TAU) * TAU;
    r.rollVis = Math.abs(r.rollVis - near) < 0.008 ? near : lerp(r.rollVis, near, Math.min(1, dt * 10));
    if (Math.abs(r.rollVis) > TAU * 4) r.rollVis = r.rollVis % TAU;
    r.airRoll = r.rollVis;

    // 真实物理悬挂俯仰角 b.pitch 与横滚角 b.roll（含陀螺进动单侧翘轮抬高！）
    const invSign = r.inverted ? -1 : 1;
    const stunShake = r.stunT > 0 ? Math.sin(r.stunT * 46) * 0.035 : 0;
    const rollTotal = b.roll * invSign + stunShake;
    const wheelLiftY = Math.abs(Math.sin(b.roll)) * b.hw * 0.72 + b.wedgeLifted * 0.14;
    p.tilt.rotation.set(r.rollVis + b.pitch * invSign, 0, rollTotal);
    p.tilt.position.y = calcY(r.rollVis) + wheelLiftY;
  }

  // 2. 左右差速车轮独立旋转（原地转向时左右轮反向对转！）
  if (p.wheels) {
    for (const wh of p.wheels) {
      const wr = wh.userData.radius || r.wheelR || 0.3;
      const vSide = wh.userData.side < 0 ? b.wheelL : b.wheelR;
      wh.rotation.x += (vSide * dt) / wr;
    }
  }

  // 3. 独立铰接琴键前铲随车速轻微贴地颤动
  if (p.wedgelets && p.wedgelets.length) {
    const spd = Math.min(1, b.speed * 0.08);
    const now = performance.now() * 0.02;
    for (let i = 0; i < p.wedgelets.length; i++) {
      p.wedgelets[i].rotation.x = spd * Math.sin(now + i * 1.9 + r.slot) * 0.045;
    }
  }

  // 4. 八大机型专属机构高仿真运动学
  switch (r.type.family) {
    case "flipper": {
      let a = 0;
      if (w.flipT > 0) {
        const k = 1 - w.flipT / 0.46;
        a = k < 0.20 ? easeOut(k / 0.20) : 1 - easeInOut((k - 0.20) / 0.80);
      }
      p.flipper.rotation.x = 0.24 - a * 1.16;
      syncFlipperRam(p);
      break;
    }
    case "spinner": {
      const k = w.rpm / r.type.rpmMax;
      const dAng = (w.rpm / 60) * TAU * dt;
      p.bar.rotation.y += dAng;
      if (p.sprocket) p.sprocket.rotation.y += dAng;
      p.disk.material.opacity = clamp((k - 0.28) * 0.72, 0, 0.38);
      break;
    }
    case "hammer": {
      // 帧率无关指数阻尼伺服：零过冲、零抖动，蓄力沉稳、劈砍迅猛
      let tgt, rate;
      if (w.strikeT > 0.36) { tgt = [-1.35, 2.15]; rate = 12; }
      else if (w.strikeT > 0.12) { tgt = [1.27, 0.75]; rate = 26; }
      else { tgt = [-1.0, 1.85]; rate = 10; }
      const k = dt > 0 ? 1 - Math.exp(-rate * dt) : 0;
      for (let i = 0; i < 2; i++) {
        w.armAng[i] += (tgt[i] - w.armAng[i]) * k;
        if (Math.abs(tgt[i] - w.armAng[i]) < 1e-4) w.armAng[i] = tgt[i];
      }
      p.j2.rotation.x = w.armAng[0];
      p.j3.rotation.x = w.armAng[1];
      break;
    }
    case "crusher": {
      const open = w.clampTarget ? 0.03 : (r.input.weapon > 0.5 ? 0.44 : 0.22);
      const bite = w.clampTarget ? 0.18 : (r.input.weapon > 0.5 ? 0.15 : -0.22);
      const lk = dt > 0 ? 1 - Math.exp(-11 * dt) : 0;
      p.jawL.rotation.y = lerp(p.jawL.rotation.y, -open, lk);
      p.jawR.rotation.y = lerp(p.jawR.rotation.y, open, lk);
      if (p.beak) p.beak.rotation.x = lerp(p.beak.rotation.x, bite, lk);
      if (p.crushRod) {
        const ext = w.clampTarget ? 0.08 : (r.input.weapon > 0.5 ? 0.06 : -0.02);
        p.crushRod.position.y = lerp(p.crushRod.position.y, 0.72 + Math.cos(0.86) * ext, lk);
        p.crushRod.position.z = lerp(p.crushRod.position.z, -0.11 + Math.sin(0.86) * ext, lk);
      }
      break;
    }
    case "drum": {
      p.drum.rotation.x -= (w.rpm / 60) * TAU * dt;
      break;
    }
    case "saw": {
      p.sawBlade.rotation.x += (w.rpm / 60) * TAU * dt;
      let ang = -0.34;
      if (w.strikeT > 0.49) ang = -0.85;
      else if (w.strikeT > 0.14) ang = 0.32;
      const lk = dt > 0 ? 1 - Math.exp(-15 * dt) : 0;
      p.sawArm.rotation.x = lerp(p.sawArm.rotation.x, ang, lk);
      break;
    }
    case "rammer": {
      let ext = 0;
      if (w.ramT > 0) {
        const k = 1 - w.ramT / 0.42;
        ext = k < 0.20 ? easeOut(k / 0.20) : 1 - easeInOut((k - 0.20) / 0.80);
      }
      p.ram.position.z = 1.03 + ext * 0.26;
      break;
    }
    case "tesla": {
      const now = performance.now() * 0.001;
      if (p.plasmaCore) p.plasmaCore.rotation.y += dt * (w.empT > 0 ? 22 : 4.5);
      if (p.coilArc) {
        const arr = p.coilArc.geometry.attributes.position.array;
        const amp = w.empT > 0 ? 0.18 : 0.055;
        for (let i = 0; i < 9; i++) {
          const u = i / 8;
          arr[i * 3] = lerp(-0.36, 0.36, u);
          arr[i * 3 + 1] = (i === 0 || i === 8) ? 0 : Math.sin(u * Math.PI) * 0.08 + rand(-amp, amp);
          arr[i * 3 + 2] = (i === 0 || i === 8) ? 0 : rand(-amp, amp);
        }
        p.coilArc.geometry.attributes.position.needsUpdate = true;
        p.coilArc.visible = r.hp > 0;
      }
      if (p.arcRing) {
        const pulse = w.empT > 0 ? 0.95 : 0.08 + Math.abs(Math.sin(now * 8 + r.slot)) * 0.14;
        p.arcRing.material.opacity = pulse;
        p.arcRing.scale.setScalar(w.empT > 0 ? 1 + (1 - w.empT / 0.56) * 2.2 : 1);
      }
      break;
    }
  }

  if (b.grounded && !b.falling && !r.inverted && r.srimechT <= 0) {
    const weaponExcl = new Set([p.flipper, p.flipRam, p.flipRod, p.j2, p.j3, p.head, p.beak, p.sawArm, p.sawBlade].filter(Boolean));
    resolveFloor(r, weaponExcl);
    clampWeaponAboveFloor(r);
  }
  resolveFloor(r);

  // 5. 阳极氧化铝战损变暗、烟熏粗糙化与受击高光反射（保持真实金属质感，拒绝塑料泛白）
  const hpK = clamp(r.hp / r.maxHp, 0, 1);
  if (!r._base) { r._base = new THREE.Color(r.color); r._char = new THREE.Color(0x22252b); }
  r.bodyMat.color.copy(r._base).lerp(r._char, (1 - hpK) * 0.62);
  r.bodyMat.roughness = 0.28 + (1 - hpK) * 0.34;
  if (r.flashT > 0) {
    r.bodyMat.emissive.setRGB(1, 0.85, 0.65);
    r.bodyMat.emissiveIntensity = 0.28;
  } else {
    r.bodyMat.emissive.copy(r._base);
    r.bodyMat.emissiveIntensity = r.boostT > 0 ? 0.14 : 0.0;
  }
  if (p.lamp) {
    const blink = r.hp <= 0 ? 0.08 : (r.tauntT > 0 ? (Math.sin(r.tauntT * 42) > 0 ? 2.0 : 0.2) : 1.25);
    p.lamp.material.color.copy(r._base).multiplyScalar(blink);
  }
}
