"use strict";
// =====================================================================
//  地下城狂飙 · AI 车手：赛车线跟随 / 曲率限速 / 漂移 / 躲避 / 捷径 / 道具 / 橡皮筋
// =====================================================================

const AI_LEVELS = [
  { name: "轻松", en: "EASY", skill: 0.55, band: [0.74, 0.96], drift: 0.3, shortcut: 0.15, noise: 0.18, lookK: 0.26, itemSmart: 0.3 },
  { name: "普通", en: "NORMAL", skill: 0.8, band: [0.84, 1.04], drift: 0.7, shortcut: 0.45, noise: 0.1, lookK: 0.3, itemSmart: 0.65 },
  { name: "困难", en: "HARD", skill: 1.0, band: [0.92, 1.12], drift: 1.0, shortcut: 0.75, noise: 0.05, lookK: 0.33, itemSmart: 0.95 },
];

function initAI(k, level) {
  const L = AI_LEVELS[clamp(level, 0, 2)];
  k.ai = {
    level, L, lineOffset: rand(-0.3, 0.3), noiseSeed: rand(100), itemDelay: 1.5, stuckT: 0, reverseT: 0,
    useShortcut: Math.random() < L.shortcut, driftHold: false, driftCool: 0, avoidLat: 0, avoidT: 0, lastSteer: 0, holdT: rand(0, 2),
  };
  k.aiMul = 1;
}

/** 为 AI 计算下一帧输入 */
function updateAI(k, T, G, dt) {
  const A = k.ai, L = A.L, inp = k.input;
  inp.driftEdge = false; inp.itemEdge = false; inp.horn = false;
  if (k.falling) { inp.throttle = 0; inp.steer = 0; inp.drift = false; return; }
  const top = topSpeed(k), hw = k.proj ? k.proj.w / 2 : 70;
  // ---- 橡皮筋：按与真人平均进度的差距调节极速 ----
  if (G.humanProg !== null && G.humanProg !== undefined) {
    const gap = G.humanProg - k.progress;   // >0 表示落后真人
    const t = clamp(0.5 + gap / 3600, 0, 1);
    k.aiMul = damp(k.aiMul || 1, lerp(L.band[0], L.band[1], t), 1.5, dt);
  } else k.aiMul = lerp(L.band[0], L.band[1], 0.6);
  // ---- 卡死检测：倒车脱困 ----
  if (A.reverseT > 0) {
    A.reverseT -= dt;
    inp.throttle = 0; inp.brake = 1; inp.steer = -A.lastSteer; inp.drift = false;
    return;
  }
  if (Math.abs(k.speed) < 25 && k.spinT <= 0 && G.phase === "race") { A.stuckT += dt; if (A.stuckT > 1.6) { A.stuckT = 0; A.reverseT = 0.8; } } else A.stuckT = Math.max(0, A.stuckT - dt);

  // ---- 目标点：赛车线上的前瞻点 ----
  const look = 70 + Math.abs(k.speed) * L.lookK;
  let tx, ty, curvAhead = 0, targetA;
  let activeSc = k.onShortcut ? k.shortcutObj : null;
  let followShortcut = false;
  if (activeSc) {
    followShortcut = true;
  } else if (A.useShortcut && T.shortcuts && T.shortcuts.length) {
    for (const sc of T.shortcuts) {
      let toBranch = sc.s1 - k.s; if (toBranch < -T.L / 2) toBranch += T.L; if (toBranch > T.L / 2) toBranch -= T.L;
      if (toBranch > -40 && toBranch < 260) {
        const sp = shortcutPoint(sc, Math.max(20, 20 + (260 - toBranch) * 0.25 + look * 0.5), 0);
        tx = sp.x; ty = sp.y; followShortcut = null; activeSc = sc; break;
      }
    }
  }
  if (followShortcut === true && activeSc) {
    const sc = activeSc;
    const sp = shortcutProject(sc, k.x, k.y), ahead = shortcutPoint(sc, sp.s + look, A.lineOffset * sc.w * 0.2);
    tx = ahead.x; ty = ahead.y;
    if (sc.piston && sc.piston.ext > 0.05 && Math.abs(sp.s - sc.piston.s) < 300) { const p2 = shortcutPoint(sc, sp.s + look, -sc.w * 0.35); tx = p2.x; ty = p2.y; }
    curvAhead = 0.004;
  } else if (followShortcut === null) {
    curvAhead = 0.003;
  } else {
    const sAhead = wrapS(T, k.s + look);
    // 前方一段距离内的最大曲率（用于限速）
    let maxK = 0; const g0 = segAt(T, k.s);
    const span = Math.ceil((120 + Math.abs(k.speed) * 0.45) / SAMPLE_STEP);
    for (let d = 0; d < span; d++) maxK = Math.max(maxK, Math.abs(T.KS[(g0.i + d) % T.n]));
    curvAhead = maxK;
    // 赛车线：切弯（弯内侧）+ 个人偏好
    const pt = trackPoint(T, sAhead, 0);
    const apex = clamp(pt.k * 60, -1, 1);   // 左弯 k>0 → 内侧为左（lat 正）
    let lat = apex * hw * 0.45 + A.lineOffset * hw * 0.35;
    // ---- 躲避：陷阱 / 投射物 / 池子 / 苦力怕 ----
    let avoid = 0;
    const consider = (ox, oy, r, weight) => {
      const pr = trackProject(T, ox, oy, k.hint);
      let ds = pr.s - k.s; if (ds < -T.L / 2) ds += T.L; if (ds > T.L / 2) ds -= T.L;
      if (ds < 10 || ds > look + 160) return;
      const dl = pr.lat - lat;
      if (Math.abs(dl) < r + 22) avoid += (dl > 0 ? -1 : 1) * (r + 26 - Math.abs(dl)) * weight;
    };
    for (const tr of G.traps) consider(tr.x, tr.y, 10, 1);
    for (const p of G.projs) if (p.kind !== "arrow") consider(p.x, p.y, 12, 0.8);
    for (const p of T.pools) consider(p.x, p.y, p.r, 1.2);
    for (const hz of T.hazards) if (hz.type === "creeper" && !hz.dead && hz.x !== undefined) consider(hz.x, hz.y, 20, 1);
    for (const hz of T.hazards) if (hz.type === "thwomp" && hz.p && (hz.warn > 0.2 || (hz.hOff || 99) < 36)) consider(hz.p.x, hz.p.y, 30, 1.1);
    for (const hz of T.hazards) if (hz.type === "firebar" && hz.p) consider(hz.p.x, hz.p.y, 24, 0.9);
    for (const hz of T.hazards) if (hz.type === "mud" && L.skill > 0.6) consider(hz.p.x, hz.p.y, hz.r, 0.6);
    if (avoid !== 0 && L.skill > 0.5) { A.avoidLat = clamp(avoid, -hw * 0.6, hw * 0.6); A.avoidT = 0.5; }
    if (A.avoidT > 0) { A.avoidT -= dt; lat += A.avoidLat; }
    lat = clamp(lat, -hw + 14, hw - 14);
    const tp = trackPoint(T, sAhead, lat);
    tx = tp.x; ty = tp.y;
  }
  targetA = Math.atan2(ty - k.y, tx - k.x);
  const dA = angDiff(targetA, k.heading);
  // 噪声：低难度车手转向更抖
  const noise = (vnoise(k.t * 1.3, A.noiseSeed, 3) - 0.5) * 2 * L.noise;
  let steer = clamp(dA * 2.4 + noise, -1, 1);
  A.lastSteer = steer;

  // ---- 限速 ----
  const omega = (k.drift ? 2.6 : 2.2) * k.type.handle * (0.75 + L.skill * 0.3);
  let vmax = curvAhead > 1e-4 ? omega / curvAhead : 1e9;
  vmax = Math.max(vmax, 150);
  let throttle = 1, brake = 0;
  if (k.speed > vmax * 1.05 && k.boostT <= 0) { throttle = 0; if (k.speed > vmax * 1.45 && L.skill > 0.6) brake = 0.8; }
  // 起跑前后：完美起步
  if (G.phase === "countdown") { throttle = G.countdown < 0.35 + (1 - L.skill) * 0.6 ? 1 : 0; steer = 0; }

  // ---- 漂移 ----
  let drift = false;
  if (A.driftCool > 0) A.driftCool -= dt;
  const wantDrift = Math.abs(dA) > 0.22 && Math.abs(k.speed) > top * 0.45 && curvAhead > 0.0045 && Math.random() < L.drift;
  if (k.drift) {
    // 维持漂移直到弯道结束或蓄满
    const sameDir = sgn(dA) === k.drift;
    drift = (Math.abs(dA) > 0.06 && sameDir && k.mtLevel < 3) || k.charge < 0.5;
    if (!drift) A.driftCool = 0.6;
  } else if (wantDrift && k.onGround && A.driftCool <= 0 && k.spinT <= 0) {
    inp.driftEdge = true; drift = true; A.driftCool = 0.3;
  } else if (k.driftIntent && !k.onGround) drift = true;
  // 跳台空中特技
  if (!k.onGround && k.airFromRamp && !k.trickDone && k.airT > 0.15 && Math.random() < L.skill) inp.driftEdge = true;

  // ---- 道具 ----
  let item = false, back = false;
  if (k.item) {
    A.itemDelay -= dt;
    if (A.itemDelay <= 0) {
      const it = k.item;
      let ahead = null, behind = null, dAhead = 1e9, dBehind = 1e9;
      for (const o of G.karts) {
        if (o === k || o.falling) continue;
        let ds = o.s - k.s; if (ds < -T.L / 2) ds += T.L; if (ds > T.L / 2) ds -= T.L;
        if (ds > 0 && ds < dAhead) { dAhead = ds; ahead = o; }
        if (ds < 0 && -ds < dBehind) { dBehind = -ds; behind = o; }
      }
      const smart = Math.random() < L.itemSmart;
      const straight = curvAhead < 0.004;
      switch (it) {
        case "tnt": if (!smart) item = true; else if (ahead && dAhead < 380 && Math.abs(ahead.lat - k.lat) < 40) item = true; else if (behind && dBehind < 220) { item = true; back = true; } else if (A.itemDelay < -4) item = true; break;
        case "web": if (!smart || (behind && dBehind < 260) || A.itemDelay < -5) item = true; break;
        case "potion": if (!smart || straight) item = true; break;
        case "potion3": if (!smart || straight) { item = true; A.itemDelay = 1.2; } break;
        case "shield": item = true; break;
        case "creeper": if (k.rank > 1 || A.itemDelay < -6) item = true; break;
        case "lightning": if (k.rank > 2 || A.itemDelay < -5) item = true; break;
        case "pearl": if (!smart || straight) item = true; break;
        case "arrows": if (!smart || (ahead && dAhead < 320 && Math.abs(ahead.lat - k.lat) < 30) || A.itemDelay < -4) item = true; break;
      }
      if (item && it !== "potion3") A.itemDelay = 0.8 + Math.random() * 2;
    }
  }
  // 喇叭：偶尔按一下
  A.holdT -= dt; if (A.holdT <= 0) { A.holdT = 6 + Math.random() * 14; if (Math.random() < 0.3) inp.horn = true; }

  if (k.finished) { throttle = Math.min(throttle, 0.55); drift = false; item = false; }   // 冲线后慢速巡游
  inp.steer = steer; inp.throttle = throttle; inp.brake = brake; inp.drift = drift; inp.item = item; inp.itemEdge = item; inp.itemBack = back;
}
