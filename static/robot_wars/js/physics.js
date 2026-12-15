"use strict";
// =====================================================================
//  机器人大战 · 高仿真 3D 刚体与底盘动力学引擎 (BattleBots Physics)
//  - 双履带/差速轮驱动 + 纵向/侧向轮胎滑移率 (Pacejka 简化抓地曲线) + 胎痕触发
//  - 四角弹簧阻尼悬挂：加速抬头/刹车点头 (Pitch)、过弯侧倾 (Roll)、撞击姿态冲击
//  - 真实陀螺进动效应 (Gyroscopic Precession)：高速垂直滚筒转向翘轮、水平刀盘倾斜扫地
//  - BattleBots 核心“前铲贴地博弈” (Ground Game)：低倾角前铲潜入敌底、顶起前轮削弱抓地力
//  - 4 次迭代冲量碰撞求解 + 库仑切向摩擦 + 墙边螺旋绞龙 (Wall Screws) 擦挂效应
// =====================================================================

const ARENA_HALF = 12;                 // BattleBox 竞技场内半宽（米，对应约 48ft 赛场）
const ARENA_INNER = ARENA_HALF - 0.38; // 扣除防撞钢板与墙边绞龙后的净通行半宽
const GRAVITY = 9.81;                  // m/s²，车体、抛射碎片和火星共用
const WALL_RESTITUTION = 0.32;

class Body {
  constructor(o) {
    this.x = o.x || 0; this.z = o.z || 0; this.y = 0;
    this.vx = 0; this.vz = 0; this.vy = 0;
    this.h = o.h || 0; this.av = 0;
    // 3D 悬挂与空中翻滚姿态角（pitch: 绕局部 X 轴俯仰，正值低头/前倾；roll: 绕局部 Z 轴横滚）
    this.pitch = 0; this.roll = 0;
    this.vpitch = 0; this.vroll = 0;

    this.r = o.r || 1;
    this.hw = o.hw || this.r * 0.74;
    this.hl = o.hl || this.r * 0.92;
    this.frontZ = o.frontZ || 0;
    this.frontR = o.frontR || this.r;
    this.mass = o.mass || 115;
    this.inertia = this.mass * this.r * this.r * 0.52; // 绕 Y 轴转动惯量
    this.friction = o.friction === undefined ? 2.1 : o.friction;
    this.angDamp = o.angDamp === undefined ? 6.2 : o.angDamp;
    this.wedge = o.wedge === undefined ? 0.5 : o.wedge; // 前铲贴地等级 (0..1)

    // 旋转武器陀螺角动量归一化系数 (0..1)
    this.gyroV = 0; // 垂直旋转武器（滚筒/圆锯）：转向时产生横滚进动（翘单侧轮）
    this.gyroH = 0; // 水平旋转武器（重型刀盘）：俯仰/横滚耦合进动与扫地反弹

    // 差速轮速与轮胎滑移状态
    this.wheelL = 0; this.wheelR = 0;
    this.slipLat = 0; this.slipLong = 0;
    this.wedgeLifted = 0; // 被敌方前铲顶起程度 (0..1)，直接削减驱动抓地力

    this.isStatic = !!o.isStatic;
    this.noCollide = false;
    this.falling = false;
    this.owner = o.owner || null;
    this.grounded = true;
    this.driving = false;
    this.lastWallHit = 0;
    this._prevFwd = 0;
  }
  support(nx, nz) {
    const f = nx * this.fx + nz * this.fz;
    return Math.sqrt(this.hw ** 2 + (this.r ** 2 - this.hw ** 2) * f * f);
  }
  get speed() { return Math.hypot(this.vx, this.vz); }
  get fx() { return Math.sin(this.h); }
  get fz() { return Math.cos(this.h); }
  get rx() { return Math.cos(this.h); }
  get rz() { return -Math.sin(this.h); }

  /** 施加世界坐标水平冲量（可选传入接触点高度/偏心以激发俯仰/横滚冲击） */
  impulse(ix, iz, joltScale) {
    if (this.isStatic) return;
    const dvx = ix / this.mass, dvz = iz / this.mass;
    this.vx += dvx; this.vz += dvz;
    // 冲量对底盘悬挂产生的瞬态俯仰与横滚冲击
    const k = (joltScale === undefined ? 1 : joltScale) * 0.16;
    const dFwd = dvx * this.fx + dvz * this.fz;
    const dLat = dvx * this.rx + dvz * this.rz;
    this.vpitch = clamp(this.vpitch - dFwd * k, -14, 14);
    this.vroll = clamp(this.vroll + dLat * k, -16, 16);
  }

  /** 腾空抛射（支持传入横滚与俯仰角速度脉冲） */
  launch(vy, ix, iz, vroll, vpitch) {
    this.vy = Math.max(this.vy, vy);
    this.grounded = false;
    this.impulse(ix || 0, iz || 0, 0.5);
    if (vroll !== undefined) this.vroll += vroll;
    else this.vroll += (Math.random() - 0.5) * clamp(vy * 0.85, 1.5, 7.5);
    if (vpitch !== undefined) this.vpitch += vpitch;
    else this.vpitch += -clamp(vy * 0.42, 1.0, 4.8) + (Math.random() - 0.5) * 2.2;
  }

  /** 给底盘施加纯粹的姿态角速度冲击（如重锤砸顶、电锯下压、刀盘反冲） */
  jolt(dpitch, droll) {
    this.vpitch = clamp(this.vpitch + (dpitch || 0), -16, 16);
    this.vroll = clamp(this.vroll + (droll || 0), -18, 18);
  }

  /** 机体前方某距离的点 */
  frontPoint(d, out) {
    out = out || {};
    out.x = this.x + this.fx * d; out.z = this.z + this.fz * d;
    return out;
  }
}

const PHYS = {
  bodies: [],
  onBodyCollide: null, // (a, b, relSpeed, nx, nz, wedgeWin)
  onWallHit: null,     // (body, normalSpeed, side)
  onLand: null,        // (body, impactSpeed)
  onPitFall: null,     // (body)
  onTireSkid: null,    // (body, intensity)
  onBladeScrape: null, // (body, x, z, intensity)
  pit: null,           // { x, z, r, open }
};

function physAdd(b) { PHYS.bodies.push(b); return b; }
function physRemove(b) { const i = PHYS.bodies.indexOf(b); if (i >= 0) PHYS.bodies.splice(i, 1); }
function physClear() { PHYS.bodies.length = 0; }

/** 把朝向误差换算成转向输入（err>0 表示目标在左侧，对应 steer<0） */
function steerFor(err, gain) { return clamp(-err * (gain || 2.2), -1, 1); }

/**
 * 差速坦克式重型底盘驱动模型：
 * - 计入轮胎接地有效载荷（被对手铲起前轮或陀螺翘轮时抓地力真实衰减）
 * - 模拟双侧独立电机扭矩、侧向橡胶轮胎滑移角与地面擦痕
 */
function driveBody(b, throttle, steer, accel, maxSpeed, turnRate, dt) {
  if (!b.grounded || b.falling) return;
  const fx = b.fx, fz = b.fz, rx = b.rx, rz = b.rz;
  const fwd = b.vx * fx + b.vz * fz;
  const lat = b.vx * rx + b.vz * rz;

  // 有效接地系数：被铲起 (wedgeLifted) 或剧烈横滚翘轮时，轮胎正压力下降导致打滑
  const gyroLift = Math.max(0, Math.abs(b.roll) - 0.16) * 0.75;
  const traction = clamp(1 - b.wedgeLifted * 0.68 - gyroLift, 0.24, 1);

  b.driving = Math.abs(throttle) > 0.02 || Math.abs(steer) > 0.05;

  if (throttle) {
    const cap = throttle > 0 ? maxSpeed : maxSpeed * 0.72;
    const ratio = Math.abs(fwd) / Math.max(0.5, cap);
    const torqueCurve = clamp(1 - ratio * ratio * 0.92, 0, 1);
    const braking = sgn(throttle) !== sgn(fwd) && Math.abs(fwd) > 0.4;
    const a = accel * throttle * (braking ? 1.55 : torqueCurve) * traction;
    b.vx += fx * a * dt;
    b.vz += fz * a * dt;
    b.slipLong = Math.abs(a) * (1.15 - traction * 0.6);
  } else {
    b.slipLong *= Math.max(0, 1 - dt * 8);
  }

  if (steer) {
    // 高速转向时受底盘转动惯量与陀螺阻力限制，低速原地差速转向更敏捷
    const speedFactor = 1 - 0.28 * clamp(Math.abs(fwd) / Math.max(1, maxSpeed), 0, 1);
    const gyroResist = 1 - 0.22 * Math.max(b.gyroV, b.gyroH);
    const turnTorque = steer * turnRate * speedFactor * gyroResist * (0.38 + 0.62 * traction);
    b.av -= turnTorque * dt * 10.2;
  }

  // 橡胶实心胎侧向抓地力（超载时发生物理漂移侧滑而非死板锁死）
  const maxLatForce = (22 + accel * 0.32) * traction;
  const desiredDvLat = -lat * Math.min(1, dt * 7.5);
  const maxDvLat = maxLatForce * dt;
  const dvLat = clamp(desiredDvLat, -maxDvLat, maxDvLat);
  b.vx += rx * dvLat;
  b.vz += rz * dvLat;
  b.slipLat = Math.abs(lat);

  // 左右轮视觉线速度（供渲染层分别驱动左右轮正反转，原地转向时一侧正转一侧反转！）
  const halfTrack = b.hw * 0.92;
  const targetWL = fwd - b.av * halfTrack + throttle * (1 - traction) * 4.5;
  const targetWR = fwd + b.av * halfTrack + throttle * (1 - traction) * 4.5;
  const wk = Math.min(1, dt * 18);
  b.wheelL = lerp(b.wheelL, targetWL, wk);
  b.wheelR = lerp(b.wheelR, targetWR, wk);

  // 剧烈侧滑或全油门烧胎时留下橡胶胎痕
  const skid = Math.max(b.slipLat - 3.0, b.slipLong * 0.18 - 3.6);
  if (skid > 0 && PHYS.onTireSkid) PHYS.onTireSkid(b, clamp(skid * 0.28, 0.1, 1));
}

/** 固定子步长 3D 刚体 + 悬挂 + 陀螺物理积分 */
function stepPhysics(dt) {
  const bodies = PHYS.bodies;
  for (const b of bodies) {
    if (b.isStatic) continue;

    // 1. 坠入深渊自由落体
    if (b.falling) {
      b.vy -= GRAVITY * dt;
      b.y += b.vy * dt;
      b.x += b.vx * dt * 0.32;
      b.z += b.vz * dt * 0.32;
      b.h += b.av * dt;
      b.pitch += b.vpitch * dt;
      b.roll += b.vroll * dt;
      const pit = PHYS.pit;
      if (pit) {
        const dx = b.x - pit.x, dz = b.z - pit.z, d = Math.hypot(dx, dz), maxR = Math.max(0.2, pit.r - b.r * 0.82);
        if (d > maxR && d > 1e-4) {
          b.x = pit.x + (dx / d) * maxR; b.z = pit.z + (dz / d) * maxR;
          b.vx *= 0.4; b.vz *= 0.4; b.vroll += (Math.random() - 0.5) * 4 * dt;
        }
      }
      continue;
    }

    // 2. 腾空弹道与落地多次金属弹跳
    if (!b.grounded || b.vy > 0) {
      b.vy -= GRAVITY * dt;
      b.y += b.vy * dt;
      b.pitch += b.vpitch * dt;
      b.roll += b.vroll * dt;
      b.vpitch *= Math.max(0, 1 - 0.6 * dt);
      b.vroll *= Math.max(0, 1 - 0.5 * dt);

      if (b.y <= 0) {
        b.y = 0;
        const impact = -b.vy;
        if (impact > 5.8) {
          // 113kg 钢铁机甲砸在钢地板上的弹性回跳 + 姿态角动量激荡
          b.vy = impact * (impact > 10 ? 0.26 : 0.16);
          b.vx *= 0.76; b.vz *= 0.76;
          b.vpitch = b.vpitch * 0.45 + (Math.random() - 0.5) * impact * 0.45;
          b.vroll = b.vroll * 0.5 + (Math.random() - 0.5) * impact * 0.5;
        } else {
          b.vy = 0;
          b.grounded = true;
          b.vx *= 0.68; b.vz *= 0.68;
          b.vpitch *= 0.35; b.vroll *= 0.35;
        }
        if (PHYS.onLand) PHYS.onLand(b, impact);
      }
    }

    // 3. 水平运动与偏航积分
    b.x += b.vx * dt;
    b.z += b.vz * dt;
    b.h += b.av * dt;

    // 4. 接地时的四角悬挂动力学 + 载荷转移 + 真实陀螺进动
    if (b.grounded) {
      const f = Math.max(0, 1 - b.friction * (b.driving ? 0.28 : 1) * dt);
      b.vx *= f; b.vz *= f;
      b.av *= Math.max(0, 1 - b.angDamp * dt);

      const fwd = b.vx * b.fx + b.vz * b.fz;
      const accFwd = dt > 1e-4 ? clamp((fwd - b._prevFwd) / dt, -45, 45) : 0;
      b._prevFwd = fwd;
      const invSign = (b.owner && b.owner.inverted) ? -1 : 1;

      // 悬挂目标俯仰角：加速后坐抬头，急刹点头，被敌方铲起时车头仰起
      const targetPitch = clamp((-accFwd * 0.0032 - b.wedgeLifted * 0.24) * invSign, -0.32, 0.26);
      // 悬挂目标横滚角：离心侧倾 + 垂直旋转武器陀螺进动（Minotaur 转向单轮翘起！）
      const centrifRoll = clamp(fwd * b.av * 0.0085 * invSign, -0.16, 0.16);
      const gyroRoll = clamp(b.gyroV * b.av * 0.135 * invSign, -0.44, 0.44);
      const targetRoll = clamp(centrifRoll + gyroRoll, -0.48, 0.48);

      // 水平旋转刀盘（Tombstone）陀螺进动耦合：俯仰与横滚角速度正交偏转
      if (b.gyroH > 0.15) {
        const gh = b.gyroH * 4.2;
        const vp = b.vpitch, vr = b.vroll;
        b.vpitch += vr * gh * dt;
        b.vroll -= vp * gh * dt;
        // 机身倾斜过大时，高速水平刀盘擦地迸射金属火星并产生反冲跳动！
        const tiltMag = Math.hypot(b.pitch, b.roll);
        if (tiltMag > 0.19 && b.gyroH > 0.35) {
          const sideAng = b.h + Math.atan2(b.roll, -b.pitch);
          const sx = b.x + Math.sin(sideAng) * b.r * 1.1;
          const sz = b.z + Math.cos(sideAng) * b.r * 1.1;
          b.vpitch *= 0.7; b.vroll *= 0.7;
          b.av += (Math.random() - 0.5) * b.gyroH * 3.2;
          if (PHYS.onBladeScrape) PHYS.onBladeScrape(b, sx, sz, b.gyroH * tiltMag);
        }
      }

      // 二阶弹簧-阻尼器更新悬挂姿态（接地时受车体前端/侧翼接地限位约束，不再无限钻入地板）
      const kSusp = 86, cSusp = 13.5;
      b.vpitch += ((targetPitch - b.pitch) * kSusp - b.vpitch * cSusp) * dt;
      b.vroll += ((targetRoll - b.roll) * kSusp - b.vroll * cSusp) * dt;
      b.pitch = clamp(b.pitch + b.vpitch * dt, -0.26, 0.20);
      b.roll = clamp(b.roll + b.vroll * dt, -0.34, 0.34);
      if (b.pitch >= 0.195 && b.vpitch > 0) {
        b.vpitch *= -0.3;
        if (b.gyroH > 0.35 && PHYS.onBladeScrape) {
          const sx = b.x + b.fx * (b.frontZ + b.frontR * 0.6);
          const sz = b.z + b.fz * (b.frontZ + b.frontR * 0.6);
          PHYS.onBladeScrape(b, sx, sz, b.gyroH);
        }
      }

      if (!b.driving) {
        const halfTrack = b.hw * 0.92;
        b.wheelL = lerp(b.wheelL, fwd - b.av * halfTrack, Math.min(1, dt * 12));
        b.wheelR = lerp(b.wheelR, fwd + b.av * halfTrack, Math.min(1, dt * 12));
      }
    } else {
      b.av *= Math.max(0, 1 - 1.4 * dt);
      b._prevFwd = b.vx * b.fx + b.vz * b.fz;
    }

    // 衰减被铲起状态
    b.wedgeLifted = Math.max(0, b.wedgeLifted - dt * 3.8);

    // 5. 深渊坠落判定
    const pit = PHYS.pit;
    if (pit && pit.open && b.grounded && !b.noCollide && dist2(b.x, b.z, pit.x, pit.z) < pit.r - b.r * 0.34) {
      b.falling = true; b.noCollide = true; b.vy = -1.2;
      b.vroll += (Math.random() - 0.5) * 3.5; b.vpitch += 2.2;
      if (PHYS.onPitFall) PHYS.onPitFall(b);
    }
  }

  // 6. 刚体碰撞 + 前铲贴地博弈 (Ground Game) + BattleBox 围墙/绞龙联合求解（4 次迭代）
  const A = ARENA_INNER;
  const wallHitFired = new Set();
  for (let iter = 0; iter < 4; iter++) {
    for (let i = 0; i < bodies.length; i++) {
      const a = bodies[i];
      if (a.noCollide) continue;
      for (let j = i + 1; j < bodies.length; j++) {
        const b = bodies[j];
        if (b.noCollide) continue;
        if (b.y > a.y + (a.owner?.invH || 1.4) || a.y > b.y + (b.owner?.invH || 1.4)) continue;

        const dx = b.x - a.x, dz = b.z - a.z;
        if (dx * dx + dz * dz >= (a.r + b.r) ** 2) continue;
        const d = Math.hypot(dx, dz);

        const nx = d > 1e-4 ? dx / d : Math.cos(i * 2.1 + j);
        const nz = d > 1e-4 ? dz / d : Math.sin(i * 2.1 + j);
        // 沿中心连线投影椭圆底盘，侧面比正面更窄。
        const ar = a.support(nx, nz), br = b.support(nx, nz);
        const overlap = ar + br - d;
        if (overlap <= 0) continue;
        const ma = a.isStatic ? 0 : 1 / a.mass, mb = b.isStatic ? 0 : 1 / b.mass, ms = ma + mb;
        if (ms === 0) continue;

        // ── 前铲贴地博弈 (BattleBots Ground Game) ──
        // 正面对撞或铲击侧后装甲时，前铲更低的一方潜入对方底盘下方，顶起对方并获得推进统治权
        let wedgeWin = 0; // >0: A 铲起 B；<0: B 铲起 A
        if (a.grounded && b.grounded && !a.isStatic && !b.isStatic) {
          const aFront = a.fx * nx + a.fz * nz;         // A 朝向 B 的程度 (-1..1)
          const bFront = -(b.fx * nx + b.fz * nz);      // B 朝向 A 的程度 (-1..1)
          const aInv = a.owner && a.owner.inverted, bInv = b.owner && b.owner.inverted;
          const aScore = (!aInv && aFront > 0.52) ? a.wedge * aFront : 0.08;
          const bScore = (!bInv && bFront > 0.52) ? b.wedge * bFront : 0.08;
          if (aScore > bScore + 0.14 && a.wedge > 0.35) {
            wedgeWin = 1;
            const lift = clamp((aScore - bScore) * 0.95, 0.25, 0.85);
            b.wedgeLifted = Math.max(b.wedgeLifted, lift);
            if (iter === 0) b.vpitch = clamp(b.vpitch - lift * 2.2 * (bInv ? -1 : 1), -10, 10);
          } else if (bScore > aScore + 0.14 && b.wedge > 0.35) {
            wedgeWin = -1;
            const lift = clamp((bScore - aScore) * 0.95, 0.25, 0.85);
            a.wedgeLifted = Math.max(a.wedgeLifted, lift);
            if (iter === 0) a.vpitch = clamp(a.vpitch - lift * 2.2 * (aInv ? -1 : 1), -10, 10);
          }
        }

        // 位置投影修正（铲底获胜方等效惯性更稳，更能推走被顶起的对手）
        const effMa = wedgeWin > 0 ? ma * 0.55 : (wedgeWin < 0 ? ma * 1.35 : ma);
        const effMb = wedgeWin < 0 ? mb * 0.55 : (wedgeWin > 0 ? mb * 1.35 : mb);
        const effMs = effMa + effMb || ms;
        const corr = overlap * 1.012;
        a.x -= nx * corr * (effMa / effMs); a.z -= nz * corr * (effMa / effMs);
        b.x += nx * corr * (effMb / effMs); b.z += nz * corr * (effMb / effMs);

        const rel = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz;
        if (rel < 0) {
          // 钢甲塑性-弹性复合恢复系数（低速金属硬碰微弹，高速装甲变形吸能）
          const e = clamp(0.40 - (-rel) * 0.02, 0.12, 0.40);
          const jn = -(1 + e) * rel / ms;
          a.vx -= nx * jn * ma; a.vz -= nz * jn * ma;
          b.vx += nx * jn * mb; b.vz += nz * jn * mb;

          // 撞击瞬间激发双方悬挂的真实俯仰/横滚颤振
          if (iter === 0 && -rel > 1.2) {
            const joltMag = clamp(-rel * 0.26, 0, 5.5);
            a.jolt((nx * a.fx + nz * a.fz) * joltMag, -(nx * a.rx + nz * a.rz) * joltMag);
            b.jolt(-(nx * b.fx + nz * b.fz) * joltMag, (nx * b.rx + nz * b.rz) * joltMag);
          }

          // 库仑切向摩擦与擦碰偏航力矩
          const tx = -nz, tz = nx;
          const vaT = a.vx * tx + a.vz * tz - a.av * ar;
          const vbT = b.vx * tx + b.vz * tz + b.av * br;
          const vt = vbT - vaT;
          const iInvA = a.isStatic ? 0 : 1 / a.inertia, iInvB = b.isStatic ? 0 : 1 / b.inertia;
          const denom = ms + iInvA * ar * ar + iInvB * br * br;
          if (denom > 1e-6) {
            let jt = -vt / denom;
            const maxF = 0.36 * jn; // 淬火钢对淬火钢动摩擦系数 μ ≈ 0.36
            jt = clamp(jt, -maxF, maxF);
            a.vx -= tx * jt * ma; a.vz -= tz * jt * ma;
            b.vx += tx * jt * mb; b.vz += tz * jt * mb;
            if (!a.isStatic) a.av += jt * ar * iInvA;
            if (!b.isStatic) b.av += jt * br * iInvB;
          }
          if (iter === 0 && PHYS.onBodyCollide) PHYS.onBodyCollide(a, b, -rel, nx, nz, wedgeWin);
        }
      }
    }

    // BattleBox 钢制防撞围墙 + 墙边螺旋绞龙（Screws）碰撞求解（计入前探武器方向包络，防止刀盘/重锤穿墙）
    for (const b of bodies) {
      if (b.isStatic || b.falling) continue;
      const fSign = (b.owner && b.owner.inverted) ? -1 : 1;
      const fx = b.fx * fSign, fz = b.fz * fSign;
      const extPX = Math.max(b.r, (b.grounded ? fx : Math.abs(fx)) * b.frontZ + b.frontR);
      const extNX = Math.max(b.r, (b.grounded ? -fx : Math.abs(fx)) * b.frontZ + b.frontR);
      const extPZ = Math.max(b.r, (b.grounded ? fz : Math.abs(fz)) * b.frontZ + b.frontR);
      const extNZ = Math.max(b.r, (b.grounded ? -fz : Math.abs(fz)) * b.frontZ + b.frontR);
      let hit = 0, side = null, vn = 0, hitExt = b.r;
      if (b.x - extNX < -A) { b.x = -A + extNX; if (b.vx < 0) { vn = -b.vx; b.vx = -b.vx * WALL_RESTITUTION; hit = 1; side = "W"; hitExt = extNX; } }
      else if (b.x + extPX > A) { b.x = A - extPX; if (b.vx > 0) { vn = b.vx; b.vx = -b.vx * WALL_RESTITUTION; hit = 1; side = "E"; hitExt = extPX; } }
      if (b.z - extNZ < -A) { b.z = -A + extNZ; if (b.vz < 0) { const v = -b.vz; if (v > vn) { vn = v; side = "S"; hitExt = extNZ; } b.vz = -b.vz * WALL_RESTITUTION; hit = 1; } }
      else if (b.z + extPZ > A) { b.z = A - extPZ; if (b.vz > 0) { const v = b.vz; if (v > vn) { vn = v; side = "N"; hitExt = extPZ; } b.vz = -b.vz * WALL_RESTITUTION; hit = 1; } }

      if (hit && !wallHitFired.has(b)) {
        wallHitFired.add(b);
        b._wallHitExt = hitExt;
        const scrape = clamp(vn * 0.045, 0, 0.28);
        if (side === "W" || side === "E") {
          b.vz *= 1 - scrape;
          b.av += b.vz * 0.045 * (side === "W" ? 1 : -1);
          const wx = side === "W" ? -1 : 1;
          b.jolt(wx * b.fx * vn * 0.22, -wx * b.rx * vn * 0.26);
        } else {
          b.vx *= 1 - scrape;
          b.av -= b.vx * 0.045 * (side === "S" ? 1 : -1);
          const wz = side === "S" ? -1 : 1;
          b.jolt(wz * b.fz * vn * 0.22, -wz * b.rz * vn * 0.26);
        }
        if (PHYS.onWallHit && vn > 0.5) PHYS.onWallHit(b, vn, side);
      }
    }
  }
}

// ---------- 命中判定辅助 ----------
function inSector(att, tgt, range, halfAng) {
  if (Math.abs(tgt.y - att.y) > 0.85) return false;
  const dx = tgt.x - att.x, dz = tgt.z - att.z;
  const d = Math.hypot(dx, dz);
  if (d > 1e-3 && d - tgt.support(dx / d, dz / d) > range) return false;
  if (d < 1e-3) return true;
  const ang = Math.atan2(dx, dz);
  const allow = halfAng + Math.atan2(tgt.r, d) * 0.6;
  return Math.abs(angDiff(ang, att.h)) <= allow;
}
// 在同一个接触点交换水平冲量。偏航来自力臂与冲量的叉积，正撞不会随机自旋。
function exchangeImpulse(a, b, x, z, ix, iz) {
  a.impulse(-ix, -iz, 1.3);
  b.impulse(ix, iz, 1.3);
  if (!a.isStatic) a.av -= ((z - a.z) * ix - (x - a.x) * iz) / a.inertia;
  if (!b.isStatic) b.av += ((z - b.z) * ix - (x - b.x) * iz) / b.inertia;
}
function inRect(x, z, rect) { return Math.abs(x - rect.x) <= rect.w / 2 && Math.abs(z - rect.z) <= rect.d / 2; }
