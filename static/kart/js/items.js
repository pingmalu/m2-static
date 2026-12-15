"use strict";
// =====================================================================
//  地下城狂飙 · 道具系统：按名次加权的转盘 / 8 种道具 / 投射物与陷阱 / 赛道机关
// =====================================================================

const ITEMS = {
  tnt: { name: "TNT", color: "#ff4d4d", desc: "向前投掷或（按住刹车）丢在身后，爆炸击飞" },
  pearl: { name: "末影珍珠", color: "#1fd1a6", desc: "瞬移到前方赛道" },
  potion: { name: "迅捷药水", color: "#5ef2ff", desc: "短暂大幅加速" },
  potion3: { name: "三连药水", color: "#8ad0ff", desc: "三次加速" },
  web: { name: "蜘蛛网", color: "#e8e8f0", desc: "身后放置陷阱，使踩中者减速" },
  shield: { name: "盾牌", color: "#ffd43b", desc: "抵挡一次攻击" },
  creeper: { name: "苦力怕", color: "#5aa04a", desc: "追踪前车并爆炸" },
  lightning: { name: "闪电", color: "#c58bff", desc: "前方所有车缩小并打转" },
  arrows: { name: "骷髅弓", color: "#d8c8a0", desc: "连射三箭" },
};
const ITEM_LIST = Object.keys(ITEMS);
/** 按名次的道具权重（名次 1..8） */
const ITEM_TABLE = [
  { tnt: 30, web: 35, potion: 12, shield: 15, arrows: 8 },
  { tnt: 25, web: 22, potion: 22, shield: 12, arrows: 14, creeper: 5 },
  { tnt: 25, web: 18, potion: 24, shield: 10, arrows: 14, creeper: 9 },
  { tnt: 16, potion: 24, potion3: 10, arrows: 14, creeper: 14, shield: 6, pearl: 10, web: 6 },
  { tnt: 12, potion: 20, potion3: 14, arrows: 12, creeper: 16, shield: 4, pearl: 16, web: 6 },
  { potion3: 20, creeper: 20, pearl: 20, lightning: 8, arrows: 10, potion: 12, tnt: 10 },
  { potion3: 22, creeper: 20, pearl: 22, lightning: 16, arrows: 8, potion: 12 },
  { lightning: 30, pearl: 25, potion3: 25, creeper: 20 },
];
function rollItem(rank, total) {
  const idx = clamp(Math.round((rank - 1) * 7 / Math.max(1, total - 1)), 0, 7);
  const tbl = ITEM_TABLE[idx];
  let sum = 0; for (const k in tbl) sum += tbl[k];
  let r = Math.random() * sum;
  for (const k in tbl) { r -= tbl[k]; if (r <= 0) return k; }
  return "potion";
}

// =====================================================================
//  道具箱
// =====================================================================
function updateItemBoxes(T, karts, dt) {
  for (const b of T.items) {
    if (!b.alive) { b.t -= dt; if (b.t <= 0) { b.alive = true; b.t = 0; } continue; }
    for (const k of karts) {
      if (k.falling || k.item || k.roulette > 0 || k.finished) continue;
      if (Math.abs(k.z - b.z) < 30 && dist(k.x, k.y, b.x, b.y) < 20) {
        b.alive = false; b.t = 3.5;
        k.roulette = 1; k.rouletteT = 1.5 + Math.random() * 0.4; k.rouletteIdx = 0;
        sfx("box"); FX_QUEUE.push({ kind: "boxBreak", x: b.x, y: b.y, z: b.z + 12 });
        if (!k.isAI) rumble(k.padIndex, 0.2, 0.5, 100);
        break;
      }
    }
  }
}
function updateRoulette(k, dt, rank, total) {
  if (k.roulette <= 0) return;
  k.rouletteT -= dt;
  const prevIdx = k.rouletteIdx;
  k.rouletteIdx = Math.floor(k.t * 14) % ITEM_LIST.length;
  if (k.rouletteIdx !== prevIdx && !k.isAI) sfx("tick");
  if (k.rouletteT <= 0) {
    k.roulette = 0;
    k.item = rollItem(rank, total);
    k.itemCharges = k.item === "potion3" ? 3 : 1;
    if (!k.isAI) sfx("got");
    if (k.ai) k.ai.itemDelay = 0.6 + Math.random() * 2.2;
  }
}

// =====================================================================
//  使用道具
// =====================================================================
function useItem(k, T, G, back) {
  if (!k.item || k.falling || k.spinT > 0) return false;
  const it = k.item;
  const consume = () => { k.itemCharges--; if (k.itemCharges <= 0) k.item = null; };
  switch (it) {
    case "tnt": {
      if (back) {
        G.traps.push({ kind: "tnt", x: k.x - Math.cos(k.heading) * 30, y: k.y - Math.sin(k.heading) * 30, z: k.gz, t: 0, life: 25, owner: k.id, armT: 0.5 });
      } else {
        const sp = Math.max(k.speed, 0) + 420;
        G.projs.push({ kind: "tnt", x: k.x + Math.cos(k.heading) * 20, y: k.y + Math.sin(k.heading) * 20, z: k.z + 14, vx: Math.cos(k.heading) * sp, vy: Math.sin(k.heading) * sp, vz: 170, owner: k.id, t: 0, life: 6, bounces: 0, fuse: 2.2 });
      }
      sfx("throwIt"); consume(); break;
    }
    case "pearl": {
      const S = T.L, target = wrapS(T, k.s + 540);
      // 跨过的检查点逐一记账（可能跨越终点线）
      let cp = k.cp; const tcp = checkpointOf(T, target);
      let guard = 0;
      while (cp !== tcp && guard++ < N_CHECKPOINTS) { cp = (cp + 1) % N_CHECKPOINTS; if (cp === 0) { k.lap++; k.lapEvent = true; } }
      k.cp = cp;
      const hw = trackWidthAt(T, target) / 2, p = trackPoint(T, target, clamp(k.lat, -hw * 0.55, hw * 0.55));
      FX_QUEUE.push({ kind: "pearlOut", x: k.x, y: k.y, z: k.z + 10, col: ITEMS.pearl.color });
      k.x = p.x; k.y = p.y; k.z = p.z + 6; k.gz = p.z; k.vz = 0; k.heading = Math.atan2(p.ty, p.tx); k.hint = -1; k.drift = 0; k.charge = 0; k.onShortcut = false;
      k.invuln = Math.max(k.invuln, 0.6); k.s = target;
      FX_QUEUE.push({ kind: "pearlIn", x: k.x, y: k.y, z: k.z + 10, col: ITEMS.pearl.color, k });
      sfx("pearl"); consume(); if (!k.isAI) rumble(k.padIndex, 0.3, 0.7, 200);
      void S; break;
    }
    case "potion": startBoost(k, 1.5, 1.5, "potion"); sfx("potion"); fxEvent("boostStart", k, { level: 3 }); consume(); break;
    case "potion3": startBoost(k, 1.5, 1.2, "potion"); sfx("potion"); fxEvent("boostStart", k, { level: 3 }); consume(); break;
    case "web": G.traps.push({ kind: "web", x: k.x - Math.cos(k.heading) * 30, y: k.y - Math.sin(k.heading) * 30, z: k.gz, t: 0, life: 28, owner: k.id, armT: 0.5 }); sfx("web"); consume(); break;
    case "shield": k.shieldT = PH.SHIELD_DUR; sfx("shield"); fxEvent("shieldOn", k); consume(); break;
    case "creeper": {
      // 目标：进度在自己前面、最近的一辆车
      let best = null, bd = 1e9;
      for (const o of G.karts) { if (o === k || o.falling || o.finished) continue; const d = o.progress - k.progress; if (d > 0 && d < bd) { bd = d; best = o; } }
      G.projs.push({ kind: "creeper", x: k.x + Math.cos(k.heading) * 24, y: k.y + Math.sin(k.heading) * 24, z: k.gz, vx: 0, vy: 0, vz: 0, owner: k.id, target: best ? best.id : -1, t: 0, life: best ? 14 : 4, s: k.s, lat: k.lat, hint: k.hint, heading: k.heading, hiss: 0 });
      sfx("creeperHiss"); consume(); break;
    }
    case "lightning": {
      let hit = 0;
      for (const o of G.karts) {
        if (o === k || o.falling || o.finished || o.progress <= k.progress) continue;
        if (o.shieldT > 0) { o.shieldT = 0; sfx("shieldPop"); fxEvent("shieldPop", o); continue; }
        o.shrinkT = PH.SHRINK_DUR; spinOut(o, 1, 0.75); o.speed *= 0.5; o.lastHitBy = k.id; hit++;
        FX_QUEUE.push({ kind: "bolt", x: o.x, y: o.y, z: o.z, k: o });
        if (!o.isAI) rumble(o.padIndex, 1, 1, 500);
      }
      G.flash = 0.6; sfx("lightning"); consume();
      k.scoreNote = hit > 0 ? "⚡ 命中 " + hit + " 辆" : "";
      break;
    }
    case "arrows": {
      for (let i = -1; i <= 1; i++) {
        const a = k.heading + i * 0.07, sp = Math.max(k.speed, 0) + 820;
        G.projs.push({ kind: "arrow", x: k.x + Math.cos(a) * 22, y: k.y + Math.sin(a) * 22, z: k.z + 12, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: 0, owner: k.id, t: 0, life: 1.3, heading: a });
      }
      sfx("arrow"); consume(); break;
    }
  }
  if (!k.isAI) rumble(k.padIndex, 0.2, 0.4, 90);
  return true;
}

// =====================================================================
//  爆炸：击飞范围内的车
// =====================================================================
function explode(G, x, y, z, r, power, ownerId) {
  FX_QUEUE.push({ kind: "explosion", x, y, z, r });
  sfx("explode");
  for (const k of G.karts) {
    if (k.falling) continue;
    const d = dist(k.x, k.y, x, y);
    if (d < r + PH.KART_R) {
      const f = 1 - d / (r + PH.KART_R) * 0.5;
      if (knockKart(k, k.x - x, k.y - y, power * f)) k.lastHitBy = ownerId;
      if (!k.isAI) rumble(k.padIndex, 1, 0.8, 400);
    }
  }
  G.shake = Math.max(G.shake || 0, 0.6);
}

// =====================================================================
//  投射物 / 陷阱 更新
// =====================================================================
function updateProjectiles(G, T, dt) {
  const karts = G.karts;
  for (let i = G.projs.length - 1; i >= 0; i--) {
    const p = G.projs[i];
    p.t += dt;
    let dead = p.t > p.life;
    if (p.kind === "tnt") {
      p.vz -= PH.GRAV * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      const pr = trackProject(T, p.x, p.y), gz = pr.z + rampHeight(T, pr.s);
      if (p.z <= gz) {
        p.z = gz; p.bounces++;
        if (p.bounces >= 2 || p.t > p.fuse) { explode(G, p.x, p.y, p.z, 62, 520, p.owner); dead = true; }
        else { p.vz = 110; p.vx *= 0.45; p.vy *= 0.45; sfx("fuse"); }
      }
      // 撞墙或撞车直接爆炸
      if (!dead && Math.abs(pr.lat) > pr.w / 2 + OFFROAD) { explode(G, p.x, p.y, p.z, 62, 520, p.owner); dead = true; }
      if (!dead) for (const k of karts) {
        if (k.falling || (k.id === p.owner && p.t < 0.35)) continue;
        if (Math.abs(k.z - p.z) < 24 && dist(k.x, k.y, p.x, p.y) < PH.KART_R * kartScale(k) + 8) { explode(G, p.x, p.y, p.z, 62, 520, p.owner); dead = true; break; }
      }
      if (p.t > p.fuse + 0.5) { explode(G, p.x, p.y, p.z, 62, 520, p.owner); dead = true; }
    } else if (p.kind === "arrow") {
      p.x += p.vx * dt; p.y += p.vy * dt;
      const pr = trackProject(T, p.x, p.y);
      p.z = Math.max(p.z, pr.z + rampHeight(T, pr.s) + 10);
      if (Math.abs(pr.lat) > pr.w / 2 + OFFROAD + 4) { dead = true; FX_QUEUE.push({ kind: "arrowHit", x: p.x, y: p.y, z: p.z }); }
      if (!dead) for (const k of karts) {
        if (k.falling || k.id === p.owner || k.invuln > 0) continue;
        if (Math.abs(k.z - p.z) < 24 && dist(k.x, k.y, p.x, p.y) < PH.KART_R * kartScale(k) + 5) {
          if (spinOut(k, Math.random() < 0.5 ? 1 : -1, 0.8)) { k.lastHitBy = p.owner; k.speed *= 0.6; }
          sfx("arrowHit"); FX_QUEUE.push({ kind: "arrowHit", x: p.x, y: p.y, z: p.z }); dead = true; break;
        }
      }
    } else if (p.kind === "creeper") {
      // 沿赛道追踪目标
      const tgt = p.target >= 0 ? karts.find(k => k.id === p.target) : null;
      const sp = 700;
      p.s = wrapS(T, p.s + sp * dt);
      let tl = 0;
      if (tgt && !tgt.falling) {
        tl = tgt.lat;
        let ds = tgt.s - p.s; if (ds < -T.L / 2) ds += T.L; if (ds > T.L / 2) ds -= T.L;
        if (ds < -40) { p.life = Math.min(p.life, p.t + 0.3); }   // 已越过目标：很快自爆
      }
      p.lat = damp(p.lat, clamp(tl, -trackWidthAt(T, p.s) / 2 + 10, trackWidthAt(T, p.s) / 2 - 10), 4, dt);
      const pt = trackPoint(T, p.s, p.lat);
      p.heading = Math.atan2(pt.y - p.y, pt.x - p.x);
      p.x = pt.x; p.y = pt.y; p.z = pt.z + rampHeight(T, p.s) + Math.abs(Math.sin(p.t * 9)) * 6;
      p.hiss -= dt; if (p.hiss <= 0) { p.hiss = 1.2; sfx("creeperHiss"); }
      for (const k of karts) {
        if (k.falling || (k.id === p.owner && p.t < 1.0)) continue;
        if (dist(k.x, k.y, p.x, p.y) < PH.KART_R * kartScale(k) + 12) { explode(G, p.x, p.y, p.z, 70, 560, p.owner); dead = true; break; }
      }
      if (!dead && p.t > p.life) { explode(G, p.x, p.y, p.z, 70, 560, p.owner); }
    } else if (p.kind === "hzArrow") {
      // 机关发射的箭（横穿路面）
      p.x += p.vx * dt; p.y += p.vy * dt;
      for (const k of karts) {
        if (k.falling || k.invuln > 0) continue;
        if (Math.abs(k.z - p.z) < 24 && dist(k.x, k.y, p.x, p.y) < PH.KART_R * kartScale(k) + 5) { if (spinOut(k, 1, 0.75)) k.speed *= 0.6; sfx("arrowHit"); FX_QUEUE.push({ kind: "arrowHit", x: p.x, y: p.y, z: p.z }); dead = true; break; }
      }
    }
    if (dead) G.projs.splice(i, 1);
  }
  // ---- 陷阱 ----
  for (let i = G.traps.length - 1; i >= 0; i--) {
    const tr = G.traps[i];
    tr.t += dt; tr.armT -= dt;
    let dead = tr.t > tr.life;
    if (!dead) for (const k of karts) {
      if (k.falling || !k.onGround && k.hop > 14) continue;
      if (tr.armT > 0 && k.id === tr.owner) continue;
      if (Math.abs(k.z - tr.z) > 20 || dist(k.x, k.y, tr.x, tr.y) > PH.KART_R * kartScale(k) + 9) continue;
      if (tr.kind === "web") {
        if (k.shieldT > 0) { k.shieldT = 0; sfx("shieldPop"); fxEvent("shieldPop", k); }
        else { k.slowT = 2.3; k.speed *= 0.45; k.boostT = 0; k.drift = 0; k.charge = 0; k.lastHitBy = tr.owner; k.hitCount++; sfx("web"); FX_QUEUE.push({ kind: "webHit", x: k.x, y: k.y, z: k.z, k }); if (!k.isAI) rumble(k.padIndex, 0.5, 0.2, 250); }
      } else if (tr.kind === "tnt") { explode(G, tr.x, tr.y, tr.z, 62, 520, tr.owner); }
      dead = true; break;
    }
    if (dead) G.traps.splice(i, 1);
  }
}

// =====================================================================
//  赛道机关
// =====================================================================
function updateHazards(G, T, dt) {
  const karts = G.karts;
  for (const hz of T.hazards) {
    hz.t += dt;
    const p0 = trackPoint(T, hz.s, 0), nx = -p0.ty, ny = p0.tx, hw = p0.w / 2;
    if (hz.type === "creeper") {
      if (hz.dead) { hz.respawn -= dt; if (hz.respawn <= 0) { hz.dead = false; hz.t = 0; } continue; }
      hz.lat = Math.sin(hz.t * 0.55 + hz.s) * (hw - 12);
      hz.walkDir = Math.cos(hz.t * 0.55 + hz.s) > 0 ? 1 : -1;
      hz.x = p0.x + nx * hz.lat; hz.y = p0.y + ny * hz.lat; hz.z = p0.z;
      hz.fuse = hz.fuse || 0;
      // 有车靠近：嘶嘶作响膨胀
      let near = false;
      for (const k of karts) if (!k.falling && dist(k.x, k.y, hz.x, hz.y) < 70) near = true;
      hz.fuse = clamp(hz.fuse + (near ? dt * 1.6 : -dt * 2), 0, 1.2);
      if (near && hz.fuse > 1.0 || karts.some(k => !k.falling && dist(k.x, k.y, hz.x, hz.y) < PH.KART_R * kartScale(k) + 11)) {
        explode(G, hz.x, hz.y, hz.z + 10, 72, 540, -1);
        hz.dead = true; hz.respawn = 7; hz.fuse = 0;
      } else if (near && hz.fuse > 0.4) sfx("creeperHiss");
    } else if (hz.type === "cart") {
      const ph = (hz.t % hz.period) / hz.period, cycle = Math.floor(hz.t / hz.period), dir = cycle % 2 ? -1 : 1;
      const span = hw + OFFROAD + 70;
      hz.visible = ph < 0.42;
      if (hz.visible) {
        const u = ph / 0.42;
        hz.lat = dir * (-span + 2 * span * u);
        hz.x = p0.x + nx * hz.lat; hz.y = p0.y + ny * hz.lat; hz.z = p0.z; hz.dir = dir;
        if (u < 0.05 && !hz.warned) { hz.warned = true; sfx("cart"); }
        for (const k of karts) {
          if (k.falling || k.invuln > 0 || !k.onGround && k.hop > 20) continue;
          if (dist(k.x, k.y, hz.x, hz.y) < PH.KART_R * kartScale(k) + 20) {
            if (knockKart(k, nx * dir, ny * dir, 520)) { sfx("bump"); FX_QUEUE.push({ kind: "bump", x: k.x, y: k.y, z: k.z + 10, str: 1 }); }
          }
        }
      } else hz.warned = false;
    } else if (hz.type === "piston") {
      const cyc = hz.t % hz.period;
      let ext = 0;   // 0..1 伸出比例
      if (cyc < 0.3) ext = cyc / 0.3; else if (cyc < 0.75) ext = 1; else if (cyc < 1.2) ext = 1 - (cyc - 0.75) / 0.45; else ext = 0;
      hz.ext = ext;
      const reach = (hw + OFFROAD) * 1.05;
      hz.len = reach * ext;
      hz.x = p0.x + nx * hz.side * (hw + OFFROAD + 2); hz.y = p0.y + ny * hz.side * (hw + OFFROAD + 2); hz.z = p0.z; hz.nx = -nx * hz.side; hz.ny = -ny * hz.side;
      if (cyc < 0.05 && !hz.fired) { hz.fired = true; sfx("piston"); }
      if (cyc > 0.75) hz.fired = false;
      if (ext > 0.1 && cyc < 0.75) {
        for (const k of karts) {
          if (k.falling || k.invuln > 0) continue;
          let ds = k.s - hz.s; if (ds < -T.L / 2) ds += T.L; if (ds > T.L / 2) ds -= T.L;
          const latFromWall = hz.side > 0 ? (hw + OFFROAD) - k.lat : k.lat + (hw + OFFROAD);
          if (Math.abs(ds) < 16 && latFromWall < hz.len + PH.KART_R && latFromWall > -10) {
            // 推向另一侧
            k.kx += hz.nx * 420; k.ky += hz.ny * 420;
            if (cyc < 0.3) spinOut(k, hz.side, 0.7);
          }
        }
      }
    } else if (hz.type === "dispenser") {
      const cyc = hz.t % hz.period;
      if (cyc < 0.05 && !hz.fired) {
        hz.fired = true;
        const sx = p0.x + nx * hz.side * (hw + 4), sy = p0.y + ny * hz.side * (hw + 4), sp = 620;
        G.projs.push({ kind: "hzArrow", x: sx, y: sy, z: p0.z + 12, vx: -nx * hz.side * sp, vy: -ny * hz.side * sp, vz: 0, owner: -1, t: 0, life: (hw * 2 + 8) / sp, heading: Math.atan2(-ny * hz.side, -nx * hz.side) });
        sfx("arrow");
      }
      if (cyc > 0.2) hz.fired = false;
    } else if (hz.type === "drip") {
      const period = hz.period, cyc = (hz.t + (hz.phase || 0)) % period;
      hz.warn = cyc < 1.3 ? cyc / 1.3 : 0;      // 预警圈
      hz.drop = cyc >= 0.8 && cyc < 1.3 ? (cyc - 0.8) / 0.5 : -1;   // 下落比例
      if (cyc >= 1.3 && cyc < 1.3 + dt * 1.5 && !hz.fired) {
        hz.fired = true;
        FX_QUEUE.push({ kind: "lavaSplat", x: hz.p.x, y: hz.p.y, z: hz.p.z });
        sfx("splash");
        for (const k of karts) {
          if (k.falling || k.invuln > 0 || !k.onGround && k.hop > 25) continue;
          if (dist(k.x, k.y, hz.p.x, hz.p.y) < 34 + PH.KART_R * kartScale(k)) { if (spinOut(k, 1, 0.9)) { k.slowT = 1.2; k.speed *= 0.5; } }
        }
      }
      if (cyc < 0.5) hz.fired = false;
      hz.puddle = cyc >= 1.3 && cyc < 2.6;   // 岩浆残留（装饰）
    } else if (hz.type === "firebar") {
      // MK8 旋转火焰棒：绕中心柱旋转的火球链
      hz.ang = (hz.ang || 0) + (hz.speed || 2.0) * dt;
      const fp = hz.p, len = hz.len || 54;
      hz.x = fp.x; hz.y = fp.y; hz.z = fp.z;
      const cx = Math.cos(hz.ang), cy = Math.sin(hz.ang);
      for (const k of karts) {
        if (k.falling || k.invuln > 0 || (!k.onGround && k.hop > 28)) continue;
        if (Math.abs(k.z - fp.z) > 30) continue;
        const dx = k.x - fp.x, dy = k.y - fp.y;
        const proj = clamp(dx * cx + dy * cy, -len, len);
        const px = fp.x + cx * proj, py = fp.y + cy * proj;
        if (dist(k.x, k.y, px, py) < PH.KART_R * kartScale(k) + 8) {
          if (spinOut(k, sgn(hz.speed || 1), 0.95)) {
            k.kx += -cy * sgn(hz.speed || 1) * 260; k.ky += cx * sgn(hz.speed || 1) * 260;
            FX_QUEUE.push({ kind: "lavaSplat", x: k.x, y: k.y, z: k.z });
          }
        }
      }
    } else if (hz.type === "thwomp") {
      // MK8 坠落石碑：悬停 → 颤抖预警 → 重砸地面 → 停顿 → 升起
      const period = hz.period || 3.6, cyc = (hz.t + (hz.phase || 0)) % period;
      const fp = hz.p;
      let hOff = 78;
      if (cyc < 0.7) { hOff = 78; hz.warn = cyc / 0.7; }
      else if (cyc < 0.92) { const u = (cyc - 0.7) / 0.22; hOff = 78 * (1 - u * u); hz.warn = 1; }
      else if (cyc < 1.65) { hOff = 0; hz.warn = 0; }
      else if (cyc < 2.65) { const u = (cyc - 1.65) / 1.0; hOff = 78 * easeInOut(u); hz.warn = 0; }
      else { hOff = 78; hz.warn = 0; }
      hz.hOff = hOff; hz.x = fp.x; hz.y = fp.y; hz.z = fp.z + hOff;
      if (cyc >= 0.92 && cyc < 1.0 && !hz.fired) {
        hz.fired = true;
        sfx("bump");
        FX_QUEUE.push({ kind: "wallHit", x: fp.x, y: fp.y, z: fp.z, nx: 0, ny: 0, str: 0.9 });
      }
      if (cyc < 0.5) hz.fired = false;
      if (hOff < 28) {
        for (const k of karts) {
          if (k.falling || k.invuln > 0) continue;
          if (Math.abs(k.z - fp.z) < 34 && dist(k.x, k.y, fp.x, fp.y) < 26 + PH.KART_R * kartScale(k)) {
            if (spinOut(k, 1, 1.0)) { k.squash = 0.65; k.speed *= 0.3; }
          }
        }
      }
    }
  }
  // 所有捷径上的活塞
  for (const sc of (T.shortcuts || [])) {
    if (!sc.piston) continue;
    const pz = sc.piston; pz.t = (pz.t || 0) + dt;
    const period = 3.0, cyc = pz.t % period;
    let ext = 0; if (cyc < 0.25) ext = cyc / 0.25; else if (cyc < 0.6) ext = 1; else if (cyc < 1.0) ext = 1 - (cyc - 0.6) / 0.4;
    const p = shortcutPoint(sc, pz.s, 0), nx = -p.ty, ny = p.tx, hw = sc.w / 2;
    pz.ext = ext; pz.len = (hw * 2 + 20) * ext; pz.side = 1;
    pz.x = p.x + nx * (hw + 24); pz.y = p.y + ny * (hw + 24); pz.z = p.z; pz.nx = -nx; pz.ny = -ny;
    if (cyc < 0.04 && !pz.fired) { pz.fired = true; sfx("piston"); }
    if (cyc > 0.6) pz.fired = false;
    if (ext > 0.1 && cyc < 0.6) for (const k of karts) {
      if (!k.onShortcut || k.shortcutObj !== sc || k.falling || k.invuln > 0) continue;
      const sp = shortcutProject(sc, k.x, k.y);
      if (Math.abs(sp.s - pz.s) < 16 && (hw + 24) - sp.lat < pz.len + PH.KART_R) { k.kx += pz.nx * 380; k.ky += pz.ny * 380; if (cyc < 0.25) spinOut(k, 1, 0.7); }
    }
  }
}
