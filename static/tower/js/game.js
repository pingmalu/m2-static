"use strict";
// =====================================================================
//  要塞守卫 —— 游戏逻辑：网格 / 路径 / 波次 / 炮塔 / 敌人 / 弹道 / 状态
// =====================================================================

const CELL = 48, COLS = 24, ROWS = 14, W = COLS * CELL, H = ROWS * CELL;
const DEF_BY_ID = {}; TOWERS.forEach(t => (DEF_BY_ID[t.id] = t));
const ENEMY_BY_ID = {}; ENEMIES.forEach(e => (ENEMY_BY_ID[e.id] = e));
const TARGET_MODES = ["first", "last", "strong", "weak", "close"];
const TARGET_NAMES = { first: "最前", last: "最后", strong: "最强", weak: "最弱", close: "最近" };

/** 全局游戏状态 */
const G = {
  scene: "menu",          // menu / play / over
  mapIdx: 0, diffIdx: 0, map: null, diff: null,
  grid: null, paths: [],   // grid[r][c]: 0 可建 / 1 路径 / 2 岩石
  gold: 0, lives: 0, wave: 0, score: 0, kills: 0,
  towers: [], enemies: [], projs: [], fx: [], texts: [],
  speed: 1, paused: false,
  build: null,             // 待建造的炮塔 id
  sel: null,               // 已选中的炮塔
  hover: null,             // 鼠标所在格 {c, r}
  hoverWorld: null,        // 鼠标世界坐标 {x, y}
  wq: [], wTimer: 0, waveActive: false, countdown: 0, nextWave: null,
  hpMul: 1, time: 0, showDmg: true, shake: 0,
  best: +(localStorage.getItem("td_best") || 0),
  seen: new Set(JSON.parse(localStorage.getItem("td_seen") || "[]")),
  spawnsLeft: 0,
  // 新增：烬能秘术 / 连击 / 圣物 / 掉落晶核 / 集火 / AI 代打 / 移轴景深
  ember: 40, maxEmber: 100,
  spellMode: null,         // 当前等待落点的秘术 id
  spellCd: { meteor: 0, frostnova: 0, overdrive: 0, tempest: 0 },
  overdrive: 0,            // 烽火鼓舞剩余时间
  meteors: [],             // 即将落下的陨星
  orbs: [],                // 可拾取的鎏金晶核
  combo: 0, comboT: 0, maxCombo: 0,
  relics: [],              // 已获得圣物 id 列表
  pendingRelics: null,     // 待三选一的圣物数组
  marked: null,            // 手动集火的敌人
  aiMode: false,           // AI 指挥官代打
  aiTimer: 0,
  dof: true,               // 移轴景深开关
};

function hasRelic(id) { return G.relics.includes(id); }
function spellById(id) { return SPELLS.find(s => s.id === id); }

// ---------------------------------------------------------------------
//  路径
// ---------------------------------------------------------------------
/** 由路径点构建路径对象：像素点 / 累计长度 / 占用格 */
function buildPath(wps, noCells) {
  const pts = wps.map(([c, r]) => ({ x: (c + 0.5) * CELL, y: (r + 0.5) * CELL }));
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + dist(pts[i - 1].x, pts[i - 1].y, pts[i].x, pts[i].y));
  const cells = new Set();
  // 飞行直线路径不是轴对齐的，不做格子光栅化
  for (let i = 1; i < wps.length && !noCells; i++) {
    const [c0, r0] = wps[i - 1], [c1, r1] = wps[i];
    const dc = sgn0(c1 - c0), dr = sgn0(r1 - r0);
    let c = c0, r = r0;
    cells.add(c + "," + r);
    while (c !== c1 || r !== r1) { c += dc; r += dr; cells.add(c + "," + r); }
  }
  return { pts, cum, total: cum[cum.length - 1], cells, wps };
}
/** 路径上距离 d 处的位置与朝向 */
function pathPos(p, d) {
  const n = p.pts.length;
  if (d <= 0) {
    const a = p.pts[0], b = p.pts[1], ang = Math.atan2(b.y - a.y, b.x - a.x);
    return { x: a.x + Math.cos(ang) * d, y: a.y + Math.sin(ang) * d, ang };
  }
  if (d >= p.total) { const a = p.pts[n - 1], b = p.pts[n - 2]; return { x: a.x, y: a.y, ang: Math.atan2(a.y - b.y, a.x - b.x) }; }
  let i = 1;
  while (p.cum[i] < d) i++;
  const a = p.pts[i - 1], b = p.pts[i], t = (d - p.cum[i - 1]) / (p.cum[i] - p.cum[i - 1]);
  return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), ang: Math.atan2(b.y - a.y, b.x - a.x) };
}

/** 构建地图：网格、地面路径、飞行直线路径、岩石 */
function buildMap(map) {
  G.grid = [];
  for (let r = 0; r < ROWS; r++) { G.grid.push(new Array(COLS).fill(0)); }
  G.paths = map.paths.map(wps => {
    const ground = buildPath(wps);
    const air = buildPath([wps[0], wps[wps.length - 1]], true);
    ground.cells.forEach(k => { const [c, r] = k.split(",").map(Number); G.grid[r][c] = 1; });
    return { ground, air };
  });
  // 岩石：确定性随机散布，避开路径与路径相邻格
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    if (G.grid[r][c] !== 0) continue;
    let nearPath = false;
    for (let dr = -1; dr <= 1 && !nearPath; dr++) for (let dc = -1; dc <= 1; dc++) {
      const rr = r + dr, cc = c + dc;
      if (rr >= 0 && rr < ROWS && cc >= 0 && cc < COLS && G.grid[rr][cc] === 1) { nearPath = true; break; }
    }
    if (!nearPath && hash2(c, r, map.seed) < 0.07) G.grid[r][c] = 2;
  }
}

// ---------------------------------------------------------------------
//  开局 / 结束
// ---------------------------------------------------------------------
function startGame(mapIdx, diffIdx) {
  G.mapIdx = mapIdx; G.diffIdx = diffIdx;
  G.map = MAPS[mapIdx]; G.diff = DIFFS[diffIdx];
  buildMap(G.map);
  G.gold = G.diff.gold; G.lives = G.diff.lives;
  G.wave = 0; G.score = 0; G.kills = 0; G.time = 0;
  G.towers = []; G.enemies = []; G.projs = []; G.fx = []; G.texts = [];
  G.speed = 1; G.paused = false; G.build = null; G.sel = null;
  G.wq = []; G.wTimer = 0; G.waveActive = false; G.countdown = 0; G.shake = 0;
  G.ember = 45; G.spellMode = null;
  G.spellCd = { meteor: 0, frostnova: 0, overdrive: 0, tempest: 0 };
  G.overdrive = 0; G.meteors = []; G.orbs = [];
  G.combo = 0; G.comboT = 0; G.maxCombo = 0;
  G.relics = []; G.pendingRelics = null; G.marked = null;
  G.aiMode = false; G.aiTimer = 0;
  G.nextWave = genWave(1);
  G.scene = "play";
  HUD.onStart();
}
function gameOver() {
  G.scene = "over";
  if (G.wave > G.best) { G.best = G.wave; localStorage.setItem("td_best", G.best); }
  sfx("lose");
  HUD.onOver();
}

// ---------------------------------------------------------------------
//  建造 / 升级 / 出售
// ---------------------------------------------------------------------
function towerAt(c, r) { return G.towers.find(t => t.c === c && t.r === r) || null; }
function canBuild(c, r) {
  return c >= 0 && r >= 0 && c < COLS && r < ROWS && G.grid[r][c] === 0 && !towerAt(c, r);
}
function placeTower(id, c, r) {
  const def = DEF_BY_ID[id];
  if (!def || !canBuild(c, r)) { sfx("error"); return false; }
  if (G.gold < def.cost) { sfx("error"); floatText((c + 0.5) * CELL, (r + 0.5) * CELL, "金币不足", "#ff6b6b"); return false; }
  G.gold -= def.cost;
  const t = {
    def, id, c, r, x: (c + 0.5) * CELL, y: (r + 0.5) * CELL, level: 1, invested: def.cost,
    ang: -Math.PI / 2, cd: rand(0.2), target: null, mode: def.forceMode || "first",
    buff: { range: 0, rate: 0, dmg: 0 }, ramp: 0, stun: 0, anim: rand(10), beam: null, souls: 0,
    drones: [], kills: 0, dmgDone: 0, flash: 0,
  };
  if (def.drones) for (let i = 0; i < def.drones; i++) t.drones.push({ a: (i / def.drones) * TAU, cd: rand(0.3) });
  G.towers.push(t);
  sfx("place");
  spawnFx("ring", t.x, t.y, { r: 10, r2: 34, color: def.color, life: 0.35 });
  return true;
}
function upgradeCost(t) {
  if (t.level >= 4) return 0;
  const base = t.def.cost * UP_COST[t.level - 1];
  return Math.round(base * (hasRelic("master_mason") ? 0.8 : 1));
}
function upgradeTower(t) {
  if (!t || t.level >= 4) return false;
  const cost = upgradeCost(t);
  if (G.gold < cost) { sfx("error"); floatText(t.x, t.y, "金币不足", "#ff6b6b"); return false; }
  G.gold -= cost; t.invested += cost; t.level++;
  if (t.def.drones) t.drones.push({ a: rand(TAU), cd: 0 });
  sfx("upgrade");
  spawnFx("ring", t.x, t.y, { r: 8, r2: 40, color: "#ffffff", life: 0.4 });
  floatText(t.x, t.y - 20, "Lv" + t.level, "#ffe066");
  return true;
}
function sellValue(t) { return Math.round(t.invested * SELL_RATE); }
function sellTower(t) {
  if (!t) return;
  G.gold += sellValue(t);
  G.towers.splice(G.towers.indexOf(t), 1);
  if (G.sel === t) G.sel = null;
  sfx("sell");
  floatText(t.x, t.y, "+" + sellValue(t), "#ffd84a");
}
function cycleMode(t) {
  if (!t || t.def.forceMode) return;
  t.mode = TARGET_MODES[(TARGET_MODES.indexOf(t.mode) + 1) % TARGET_MODES.length];
  sfx("ui");
}

/** 炮塔当前属性（含等级、光环、烽火鼓舞与圣物加成） */
function statsOf(t) {
  const d = t.def, L = t.level, m = LV[L - 1], b = t.buff;
  const lvl = L - 1;
  const odDmg = G.overdrive > 0 ? 1.35 : 1;
  const odRate = G.overdrive > 0 ? 1.65 : 1;
  const rDmg = (hasRelic("arcane_surge") && (d.cat === "元素" || d.cat === "特殊")) ? 1.22 : 1;
  const rRange = hasRelic("master_mason") ? 1.12 : 1;
  const rRate = hasRelic("war_cadence") ? 1.18 : 1;
  const rSplash = (hasRelic("arcane_surge") && (d.cat === "元素" || d.cat === "特殊")) ? 1.18 : 1;
  const baseCrit = (d.crit || 0) + (hasRelic("keen_optics") ? 0.14 : 0);
  const baseCritMul = baseCrit > 0 ? Math.max(d.critMul || 1, hasRelic("keen_optics") ? 2.1 : 1) : 1;
  const baseExec = Math.max(d.execute ? d.execute + 0.03 * lvl : 0, hasRelic("executioner") ? 0.15 : 0);
  const s = {
    dmg: ((d.dmg || 0) * m.dmg * (1 + b.dmg) + (d.soul ? Math.min(150, t.souls) : 0)) * odDmg * rDmg,
    range: (d.range || 0) * m.range * (1 + b.range) * rRange * CELL,
    minRange: (d.minRange || 0) * CELL,
    rate: (d.rate || 0) * m.rate * (1 + b.rate) * odRate * rRate,
    splash: (d.splash || 0) * (1 + 0.1 * lvl) * rSplash * CELL,
    chain: d.chain ? d.chain + lvl : 0,
    chainRange: (d.chainRange || 2) * CELL,
    pierce: d.pierce ? Math.min(99, d.pierce + lvl) : 0,
    pellets: d.pellets ? d.pellets + lvl * 2 : 0,
    income: d.income ? Math.round(d.income * (1 + 0.6 * lvl)) : 0,
    curse: d.curse ? d.curse + 0.1 * lvl : 0,
    freeze: d.freeze ? d.freeze + 0.4 * lvl : 0,
    knock: d.knock ? d.knock + 0.2 * lvl : 0,
    pull: d.pull ? d.pull + 0.3 * lvl : 0,
    split: d.split ? d.split + lvl : 0,
    stun: d.stun ? d.stun + 0.1 * lvl : 0,
    crit: baseCrit, critMul: baseCritMul,
    execute: baseExec,
    aura: d.aura ? Object.fromEntries(Object.entries(d.aura).map(([k, v]) => [k, v + 0.1 * lvl])) : null,
    slow: d.slow ? { f: Math.min(0.85, d.slow.f + 0.05 * lvl), t: d.slow.t + 0.3 * lvl } : null,
    burn: d.burn ? { dps: d.burn.dps * m.dmg * (1 + b.dmg) * odDmg * rDmg, t: d.burn.t } : null,
    poison: d.poison ? { dps: d.poison.dps * m.dmg * (1 + b.dmg) * odDmg * rDmg, t: d.poison.t, armor: d.poison.armor + 2 * lvl } : null,
    rampMax: d.rampMax || 1,
  };
  return s;
}

// ---------------------------------------------------------------------
//  波次生成
// ---------------------------------------------------------------------
function genWave(w) {
  const groups = [];
  const budget = 28 + w * 13 + w * w * 0.9;
  const pool = ENEMIES.filter(e => !e.boss && e.minWave <= w);
  const weightOf = e => 1 + 2.5 * Math.max(0, 1 - (w - e.minWave) / 10) + (e.flying ? -0.3 : 0);
  let b = budget, guard = 0;
  while (b > 0 && groups.length < 7 && guard++ < 30) {
    const total = pool.reduce((s, e) => s + weightOf(e), 0);
    let r = Math.random() * total, e = pool[0];
    for (const p of pool) { r -= weightOf(p); if (r <= 0) { e = p; break; } }
    const unit = Math.max(2, e.reward);
    const n = clamp(Math.round((b * rand(0.3, 0.6)) / unit), 1, 28);
    groups.push({ id: e.id, n, gap: e.speed > 2.4 ? 0.3 : e.size > 16 ? 0.9 : 0.55 });
    b -= n * unit;
  }
  if (w % 10 === 0) {
    const bosses = ENEMIES.filter(e => e.boss && e.minWave <= w);
    const boss = bosses[bosses.length - 1];
    groups.push({ id: boss.id, n: 1 + Math.floor((w - boss.minWave) / 30), gap: 3, boss: true });
  }
  // 组内合并同类
  const merged = [];
  for (const g of groups) {
    const m = merged.find(x => x.id === g.id && !g.boss);
    if (m) m.n += g.n; else merged.push(g);
  }
  return { num: w, groups: merged, hpMul: (1 + 0.1 * w + w * w * 0.0045) * G.diff.hp };
}
function startWave() {
  const wv = G.nextWave;
  G.wave = wv.num; G.hpMul = wv.hpMul;
  G.wq = []; G.wTimer = 0;
  let t = 0.5, pi = 0;
  const nPaths = G.paths.length;
  for (const g of wv.groups) {
    for (let i = 0; i < g.n; i++) {
      G.wq.push({ t, id: g.id, path: pi % nPaths });
      t += g.gap; pi++;
    }
    t += 1.2;
  }
  G.spawnsLeft = G.wq.length;
  G.waveActive = true; G.countdown = 0;
  G.nextWave = genWave(G.wave + 1);
  sfx(wv.groups.some(g => g.boss) ? "boss" : "wave");
  if (wv.groups.some(g => g.boss)) HUD.banner("BOSS 来袭！", "#ff5252");
  else HUD.banner("第 " + G.wave + " 波", "#fff");
}
/** 提前召唤下一波：按剩余倒计时奖励金币 */
function callWaveEarly() {
  if (G.scene !== "play") return;
  if (G.waveActive) return;
  if (G.wave > 0 && G.countdown > 0) {
    const bonus = Math.floor(G.countdown * 2.5);
    G.gold += bonus;
    floatText(W / 2, 40, "提前召唤 +" + bonus, "#ffd84a");
  }
  startWave();
}
function endWave() {
  G.waveActive = false;
  let bonus = 20 + G.wave * 4;
  let income = 0;
  for (const t of G.towers) if (t.def.income) { const inc = statsOf(t).income; income += inc; floatText(t.x, t.y - 16, "+" + inc, "#ffd84a"); }
  let interest = hasRelic("gold_fever") ? Math.min(180, Math.floor(G.gold * 0.1)) : 0;
  G.gold += bonus + income + interest;
  G.score += G.wave * 50;
  G.ember = Math.min(G.maxEmber, G.ember + 14 * (hasRelic("beacon_heart") ? 1.5 : 1));
  if (hasRelic("iron_bastion") && G.wave % 3 === 0) {
    G.lives++;
    floatText(W / 2, H / 2, "壁垒回血 +1 ❤️", "#69f0ae", 1.2);
  }
  G.countdown = 15;
  sfx("coin");
  HUD.banner("波次清除 +" + (bonus + income + interest) + " 金币", "#e8b04a");
  if (G.wave > 0 && G.wave % 5 === 0) openRelicDraft();
}

// ---------------------------------------------------------------------
//  敌人
// ---------------------------------------------------------------------
function spawnEnemy(id, pi, d, frac) {
  const def = ENEMY_BY_ID[id];
  const gp = G.paths[pi];
  const path = def.flying ? gp.air : gp.ground;
  if (frac !== undefined) d = frac * path.total;
  const hp = def.hp * G.hpMul;
  const e = {
    def, id, pi, path, d, hp, maxHp: hp, shield: def.shield ? hp * def.shield : 0, maxShield: def.shield ? hp * def.shield : 0,
    x: 0, y: 0, ang: 0, size: def.size, flying: !!def.flying,
    slow: 0, slowT: 0, burn: 0, burnT: 0, poison: 0, poisonT: 0, armorBreak: 0, stun: 0, freeze: 0, curse: 0, curseT: 0,
    phased: false, phaseT: def.phase ? def.phase.on : 0, pull: 0,
    tHeal: 0, tSpawn: 0, tBlink: 0, tHex: 0, tSummon: 0, tStun: 0,
    flash: 0, wob: rand(TAU), dead: false, transformed: false,
    reward: Math.max(1, Math.round(def.reward * G.diff.reward)), lastHit: null,
  };
  const p = pathPos(path, d); e.x = p.x; e.y = p.y; e.ang = p.ang;
  G.enemies.push(e);
  if (!G.seen.has(id)) { G.seen.add(id); localStorage.setItem("td_seen", JSON.stringify([...G.seen])); }
  return e;
}
/** 施加伤害，返回实际伤害 */
function damageEnemy(e, amt, dtype, src, o) {
  o = o || {};
  if (e.dead || e.phased || amt <= 0) return 0;
  const def = e.def;
  if (def.immune && def.immune[dtype]) { if (!o.dot && Math.random() < 0.3) floatText(e.x, e.y - e.size - 6, "免疫", "#9e9e9e"); return 0; }
  if (def.resist && def.resist[dtype]) amt *= 1 - def.resist[dtype];
  if (def.mech && o.mechMul) amt *= o.mechMul;
  if (def.undead && o.undeadMul) amt *= o.undeadMul;
  if (dtype === "physical" && !o.dot) { const ar = Math.max(0, def.armor - e.armorBreak); amt = Math.max(amt * 0.15, amt - ar); }
  if (e.curse) amt *= 1 + e.curse;
  if (G.marked === e) amt *= 1.15;
  if (hasRelic("frost_shatter") && (e.slowT > 0 || e.freeze > 0)) amt *= 1.28;
  if (hasRelic("executioner") && def.boss) amt *= 1.15;
  let crit = false;
  if (o.crit && Math.random() < o.crit) { amt *= o.critMul; crit = true; }
  if (e.shield > 0 && !o.dot) {
    if (o.breakShield) { e.shield = 0; spawnFx("ring", e.x, e.y, { r: e.size, r2: e.size * 2.5, color: "#80d8ff", life: 0.3 }); sfx("shield"); }
    else { const a = Math.min(e.shield, amt); e.shield -= a; amt -= a; if (e.shield <= 0) sfx("shield"); }
  }
  e.hp -= amt;
  if (hasRelic("ember_arrows") && dtype === "physical" && !o.dot && !(def.immune && def.immune.fire)) {
    e.burn = Math.max(e.burn, amt * 0.2);
    e.burnT = Math.max(e.burnT, 2.5);
  }
  if (src) { src.dmgDone += amt; e.lastHit = src; }
  if (!o.dot) {
    e.flash = 0.08;
    if (G.showDmg && amt >= 1 && G.texts.length < 70) floatText(e.x + rand(-6, 6), e.y - e.size - 4, (crit ? "暴击 " : "") + Math.round(amt), crit ? "#ffd54f" : "#efe4cd", crit ? 1.3 : 1);
  }
  const execThr = Math.max(o.execute || 0, hasRelic("executioner") ? 0.15 : 0);
  if (execThr && !def.boss && e.hp > 0 && e.hp <= e.maxHp * execThr) { e.hp = 0; floatText(e.x, e.y - e.size - 14, "审判处决", "#ffe2a0", 1.3); }
  if (e.hp <= 0) killEnemy(e, src);
  return amt;
}
/** 施加状态效果 */
function applyEffects(e, s, o) {
  if (e.dead || e.phased) return;
  const def = e.def;
  if (s.slow && !def.noSlow) {
    const f = def.boss ? s.slow.f * 0.5 : s.slow.f;
    if (f >= e.slow) { e.slow = f; e.slowT = Math.max(e.slowT, s.slow.t); }
  }
  if (s.burn && !(def.immune && def.immune.fire)) { e.burn = Math.max(e.burn, s.burn.dps); e.burnT = Math.max(e.burnT, s.burn.t); }
  if (s.poison && !(def.resist && def.resist.poison >= 1)) { e.poison = Math.max(e.poison, s.poison.dps); e.poisonT = Math.max(e.poisonT, s.poison.t); e.armorBreak = Math.max(e.armorBreak, s.poison.armor); }
  if (s.stun && !(o && o.noStun)) e.stun = Math.max(e.stun, def.boss ? s.stun * 0.3 : s.stun);
}
function killEnemy(e, src) {
  if (e.dead) return;
  e.dead = true;
  if (G.marked === e) G.marked = null;
  const def = e.def;
  // 连击系统
  G.combo++;
  if (G.combo > G.maxCombo) G.maxCombo = G.combo;
  G.comboT = hasRelic("war_cadence") ? 6.0 : 4.0;
  const comboMul = G.combo >= 50 ? 1.35 : G.combo >= 25 ? 1.2 : G.combo >= 10 ? 1.1 : 1.0;
  const relicGoldMul = hasRelic("gold_fever") ? 1.2 : 1.0;
  const reward = Math.max(1, Math.round(e.reward * comboMul * relicGoldMul));
  G.kills++; G.gold += reward; G.score += reward * 10;
  // 烬能充能
  const emberGain = (def.boss ? 16 : 2.3) * (hasRelic("beacon_heart") ? 1.5 : 1) * (G.combo >= 25 ? 1.25 : 1);
  G.ember = Math.min(G.maxEmber, G.ember + emberGain);
  if (src) { src.kills++; if (src.def.soul) src.souls = Math.min(150, src.souls + 1); }
  floatText(e.x, e.y - e.size - 10, "+" + reward, "#ffd84a", 0.9);
  spawnFx("burst", e.x, e.y, { color: def.color, n: def.boss ? 40 : 8 + Math.floor(def.size / 3), r: def.size });
  // 掉落可拾取鎏金晶核
  if (def.boss) {
    for (let k = 0; k < 3; k++) spawnOrb(e.x + rand(-26, 26), e.y + rand(-26, 26), Math.round(e.reward * 0.25), 10);
    G.shake = 0.8; sfx("bossDie"); HUD.banner(def.name + " 已被击败！", "#ffd84a");
  } else {
    if (def.reward >= 16 || Math.random() < 0.14) spawnOrb(e.x, e.y, Math.max(4, Math.round(e.reward * 0.65)), 5);
    sfx("die");
  }
  if (def.split) {
    for (let i = 0; i < def.split.n; i++) {
      const c = spawnEnemy(def.split.id, e.pi, e.d + rand(-0.5, 0.5) * CELL);
      c.stun = 0.3;
    }
  }
}
function leak(e) {
  if (e.dead) return;
  e.dead = true;
  const def = e.def;
  G.lives -= def.boss ? 5 : 1;
  if (def.steal) { const s = Math.min(G.gold, def.steal); G.gold -= s; floatText(e.x, e.y - 20, "-" + s + " 金币被偷", "#ff8a80"); }
  G.shake = Math.max(G.shake, 0.35);
  sfx("leak");
  spawnFx("ring", e.x, e.y, { r: 6, r2: 40, color: "#ff5252", life: 0.4 });
  if (G.lives <= 0) { G.lives = 0; gameOver(); }
}
function enemiesInRange(x, y, range, minRange, air, ground) {
  const out = [];
  for (const e of G.enemies) {
    if (e.dead || e.phased) continue;
    if (e.flying && air === false) continue;
    if (!e.flying && ground === false) continue;
    const dd = dist(x, y, e.x, e.y);
    if (dd <= range + e.size * 0.5 && dd >= (minRange || 0)) out.push(e);
  }
  return out;
}
function pickTarget(list, mode, x, y) {
  if (!list.length) return null;
  let best = null, bv = 0;
  for (const e of list) {
    let v;
    switch (mode) {
      case "first": v = -(e.path.total - e.d); break;
      case "last": v = e.path.total - e.d; break;
      case "strong": v = e.hp + e.shield + (e.def.boss ? 1e9 : 0); break;
      case "weak": v = -(e.hp + e.shield); break;
      default: v = -dist(x, y, e.x, e.y);
    }
    if (!best || v > bv) { best = e; bv = v; }
  }
  return best;
}
function updateEnemies(dt) {
  const list = G.enemies;
  for (let i = 0; i < list.length; i++) {
    const e = list[i];
    if (e.dead) continue;
    const def = e.def;
    e.flash = Math.max(0, e.flash - dt);
    const disabled = e.freeze > 0 || e.stun > 0;
    if (e.freeze > 0) e.freeze -= dt;
    else if (e.stun > 0) e.stun -= dt;
    else {
      let sp = def.speed * CELL;
      if (e.slowT > 0) { e.slowT -= dt; sp *= 1 - e.slow; } else e.slow = 0;
      if (def.berserk) sp *= 1 + def.berserk * (1 - e.hp / e.maxHp);
      // 引力牵引：最多把速度压到基础速度的 20%，避免敌人被永久卡住
      if (e.pull > 0) { sp = Math.max(sp - e.pull, def.speed * CELL * 0.2); e.pull = 0; }
      e.d += sp * dt;
    }
    // 持续伤害
    if (e.burnT > 0) { e.burnT -= dt; damageEnemy(e, e.burn * dt, "fire", e.lastHit, { dot: true }); if (e.dead) continue; }
    else e.burn = 0;
    if (e.poisonT > 0) { e.poisonT -= dt; damageEnemy(e, e.poison * dt, "poison", e.lastHit, { dot: true }); if (e.dead) continue; }
    else { e.poison = 0; e.armorBreak = 0; }
    if (e.curseT > 0) e.curseT -= dt; else e.curse = 0;
    if (def.regen && e.hp < e.maxHp && !disabled) e.hp = Math.min(e.maxHp, e.hp + def.regen * (e.maxHp / def.hp) * dt);
    // 相位
    if (def.phase) { e.phaseT -= dt; if (e.phaseT <= 0) { e.phased = !e.phased; e.phaseT = e.phased ? def.phase.off : def.phase.on; } }
    // 主动能力
    if (!disabled && e.d > 0) {
      if (def.heal) { e.tHeal += dt; if (e.tHeal >= def.heal.cd) { e.tHeal = 0; healAllies(e); } }
      if (def.spawn) { e.tSpawn += dt; if (e.tSpawn >= def.spawn.cd) { e.tSpawn = 0; for (let k = 0; k < def.spawn.n; k++) spawnEnemy(def.spawn.id, e.pi, undefined, Math.max(0, e.d / e.path.total - 0.02)); spawnFx("ring", e.x, e.y, { r: 4, r2: 24, color: def.color, life: 0.3 }); } }
      if (def.summon) { e.tSummon += dt; if (e.tSummon >= def.summon.cd) { e.tSummon = 0; for (let k = 0; k < def.summon.n; k++) spawnEnemy(def.summon.id, e.pi, undefined, Math.max(0, e.d / e.path.total - 0.03 * k)); spawnFx("ring", e.x, e.y, { r: 6, r2: 50, color: def.color, life: 0.5 }); } }
      if (def.blink) { e.tBlink += dt; if (e.tBlink >= def.blink.cd) { e.tBlink = 0; spawnFx("burst", e.x, e.y, { color: "#fff", n: 6, r: 8 }); e.d = Math.min(e.path.total - 1, e.d + def.blink.d * CELL); sfx("blink"); } }
      if (def.hex) { e.tHex += dt; if (e.tHex >= def.hex.cd) { e.tHex = 0; hexTower(e); } }
      if (def.stunTowers) { e.tStun += dt; if (e.tStun >= def.stunTowers.cd) { e.tStun = 0; stunTowers(e); } }
    }
    // 变身
    if (def.transform && !e.transformed && e.hp <= e.maxHp * def.transform.at) {
      e.transformed = true;
      const frac = e.d / e.path.total;
      spawnFx("burst", e.x, e.y, { color: def.color, n: 14, r: e.size });
      const c = spawnEnemy(def.transform.id, e.pi, undefined, frac);
      c.transformed = true;
      e.dead = true;
      continue;
    }
    const p = pathPos(e.path, e.d);
    e.x = p.x; e.y = p.y; e.ang = p.ang;
    if (e.d >= e.path.total) leak(e);
  }
  // 清理
  for (let i = list.length - 1; i >= 0; i--) if (list[i].dead) list.splice(i, 1);
}
function healAllies(e) {
  const r = e.def.heal.r * CELL;
  let healed = false;
  for (const o of G.enemies) {
    if (o.dead || o === e || o.hp >= o.maxHp) continue;
    if (dist(e.x, e.y, o.x, o.y) <= r) { o.hp = Math.min(o.maxHp, o.hp + o.maxHp * e.def.heal.pct); healed = true; spawnFx("heal", o.x, o.y, {}); }
  }
  if (healed) { sfx("heal"); spawnFx("ring", e.x, e.y, { r: 4, r2: r, color: "#69f0ae", life: 0.4 }); }
}
function hexTower(e) {
  const cands = G.towers.filter(t => t.stun <= 0 && dist(t.x, t.y, e.x, e.y) <= e.def.hex.r * CELL);
  if (!cands.length) return;
  const t = pick(cands);
  t.stun = e.def.hex.t;
  spawnFx("hex", t.x, t.y, { life: e.def.hex.t });
  spawnFx("beamline", e.x, e.y, { x2: t.x, y2: t.y, color: "#ce93d8", life: 0.3, w: 3 });
  sfx("hex");
}
function stunTowers(e) {
  const s = e.def.stunTowers;
  let any = false;
  for (const t of G.towers) if (dist(t.x, t.y, e.x, e.y) <= s.r * CELL) { t.stun = Math.max(t.stun, s.t); spawnFx("hex", t.x, t.y, { life: s.t }); any = true; }
  spawnFx("ring", e.x, e.y, { r: 10, r2: s.r * CELL, color: "#ffab40", life: 0.6, w: 4 });
  G.shake = Math.max(G.shake, 0.5);
  if (any) sfx("quake");
}

// ---------------------------------------------------------------------
//  炮塔
// ---------------------------------------------------------------------
/** 光环：每帧重新计算（同类取最大值，不叠加） */
function computeAuras() {
  for (const t of G.towers) { t.buff.range = 0; t.buff.rate = 0; t.buff.dmg = 0; }
  for (const a of G.towers) {
    if (!a.def.aura || a.stun > 0) continue;
    const s = statsOf(a), r = a.def.range * LV[a.level - 1].range * CELL;
    for (const t of G.towers) {
      if (t === a || t.def.proj === "none") continue;
      if (dist(a.x, a.y, t.x, t.y) <= r) for (const k in s.aura) t.buff[k] = Math.max(t.buff[k], s.aura[k]);
    }
  }
}
function canHit(def, e) { return !(e.flying && def.air === false) && !(!e.flying && def.ground === false); }
function validTarget(t, e, s) {
  if (!e || e.dead || e.phased || !canHit(t.def, e)) return false;
  const dd = dist(t.x, t.y, e.x, e.y);
  return dd <= s.range + e.size * 0.5 && dd >= s.minRange;
}
function acquire(t, s) {
  if (G.marked && validTarget(t, G.marked, s)) { t.target = G.marked; return G.marked; }
  if (validTarget(t, t.target, s)) return t.target;
  const list = enemiesInRange(t.x, t.y, s.range, s.minRange, t.def.air, t.def.ground);
  t.target = pickTarget(list, t.mode, t.x, t.y);
  return t.target;
}
function aimAt(t, x, y, dt, k) {
  const want = Math.atan2(y - t.y, x - t.x);
  t.ang += angDiff(want, t.ang) * Math.min(1, (k || 14) * dt);
}
function fireProj(t, s, e, kind, o) {
  o = o || {};
  const ang = o.ang !== undefined ? o.ang : Math.atan2(e.y - t.y, e.x - t.x);
  const sx = o.x !== undefined ? o.x : t.x + Math.cos(ang) * 12, sy = o.y !== undefined ? o.y : t.y + Math.sin(ang) * 12;
  const sp = (t.def.pspeed || 12) * CELL;
  const p = {
    kind, x: sx, y: sy, px: sx, py: sy, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, speed: sp, target: e, tx: e.x, ty: e.y,
    src: t, def: t.def, s, dmg: o.dmg !== undefined ? o.dmg : s.dmg, color: t.def.color, life: 4, pierce: s.pierce, hit: s.pierce ? new Set() : null,
    maxDist: o.maxDist || 0, trail: kind === "homing" ? [] : null, t0: 0, dur: 0, z: 0,
  };
  if (kind === "arc") {
    p.dur = clamp(dist(sx, sy, e.x, e.y) / (6 * CELL), 0.6, 1.4);
    p.x0 = sx; p.y0 = sy; p.h = 60 + dist(sx, sy, e.x, e.y) * 0.25;
    if (!o.fixed && e.path) { // 预判落点
      const lead = pathPos(e.path, e.d + e.def.speed * CELL * (1 - (e.slow || 0)) * p.dur * 0.9);
      p.tx = lead.x; p.ty = lead.y;
    }
  }
  G.projs.push(p);
  return p;
}
function updateTowers(dt) {
  for (const t of G.towers) {
    t.anim += dt;
    t.flash = Math.max(0, t.flash - dt);
    const d = t.def;
    if (t.stun > 0) { t.stun -= dt; t.beam = null; t.ramp = Math.max(0, t.ramp - dt); continue; }
    if (d.proj === "none") continue;
    const s = statsOf(t);
    t.cd -= dt;
    switch (d.proj) {
      case "curse": {
        for (const e of enemiesInRange(t.x, t.y, s.range)) { e.curse = Math.max(e.curse, s.curse); e.curseT = 0.25; }
        break;
      }
      case "gravity": {
        const list = enemiesInRange(t.x, t.y, s.range);
        for (const e of list) { if (!e.def.boss) e.pull = Math.max(e.pull, s.pull * CELL * (e.def.noSlow ? 0.3 : 1)); applyEffects(e, s); }
        if (t.cd <= 0 && list.length) { t.cd = 1 / s.rate; for (const e of list) damageEnemy(e, s.dmg, d.dtype, t); }
        break;
      }
      case "beam": {
        const e = acquire(t, s);
        if (e) {
          aimAt(t, e.x, e.y, dt, 20);
          t.ramp = Math.min(s.rampMax, t.ramp + dt * 0.7);
          t.beam = e;
          damageEnemy(e, s.dmg * t.ramp * dt, d.dtype, t, { dot: true });
          e.flash = 0.05;
          sfx("laser");
        } else { t.ramp = Math.max(0, t.ramp - dt * 2); t.beam = null; }
        break;
      }
      case "cone": {
        const e = acquire(t, s);
        if (e) {
          aimAt(t, e.x, e.y, dt, 10);
          if (t.cd <= 0) {
            t.cd = 1 / s.rate;
            for (const o of enemiesInRange(t.x, t.y, s.range, 0, d.air, d.ground)) {
              if (Math.abs(angDiff(Math.atan2(o.y - t.y, o.x - t.x), t.ang)) <= d.cone) { damageEnemy(o, s.dmg, d.dtype, t); applyEffects(o, s); }
            }
            spawnFx("flame", t.x, t.y, { ang: t.ang, range: s.range, color: d.color });
            sfx("flame");
          }
          t.firing = true;
        } else t.firing = false;
        break;
      }
      case "chrono": {
        if (t.cd <= 0) {
          const list = enemiesInRange(t.x, t.y, s.range);
          if (list.length) {
            t.cd = 1 / s.rate;
            for (const e of list) e.freeze = Math.max(e.freeze, e.def.boss ? s.freeze * 0.5 : s.freeze);
            spawnFx("ring", t.x, t.y, { r: 6, r2: s.range, color: d.color, life: 0.6, w: 5 });
            sfx("chrono");
          }
        }
        break;
      }
      case "quake": {
        if (t.cd <= 0) {
          const list = enemiesInRange(t.x, t.y, s.range, 0, false, true);
          if (list.length) {
            t.cd = 1 / s.rate; t.flash = 0.2;
            for (const e of list) { damageEnemy(e, s.dmg, d.dtype, t); applyEffects(e, s); }
            spawnFx("ring", t.x, t.y, { r: 10, r2: s.range, color: d.color, life: 0.45, w: 6 });
            G.shake = Math.max(G.shake, 0.2);
            sfx("quake");
          }
        }
        break;
      }
      case "storm": {
        if (t.cd <= 0) {
          const list = enemiesInRange(t.x, t.y, s.range);
          if (list.length) {
            t.cd = 1 / s.rate; t.flash = 0.25;
            for (const e of list) {
              damageEnemy(e, s.dmg, d.dtype, t);
              // 击退距离不超过敌人两次风暴间隔内行走距离的 80%，保证始终净前进
              const maxKnock = (e.def.speed * CELL * 0.8) / s.rate;
              if (!e.def.noSlow) e.d = Math.max(-CELL * 0.5, e.d - Math.min(s.knock * CELL, maxKnock) * (e.def.boss ? 0.25 : 1));
            }
            spawnFx("ring", t.x, t.y, { r: 10, r2: s.range, color: d.color, life: 0.4, w: 3 });
            sfx("storm");
          }
        }
        break;
      }
      case "pulse": {
        if (t.cd <= 0) {
          const list = enemiesInRange(t.x, t.y, s.range);
          if (list.length) {
            t.cd = 1 / s.rate; t.flash = 0.2;
            for (const e of list) { damageEnemy(e, s.dmg, d.dtype, t, { breakShield: true, mechMul: d.mechMul }); applyEffects(e, s); }
            spawnFx("ring", t.x, t.y, { r: 8, r2: s.range, color: d.color, life: 0.35, w: 3 });
            sfx("zap");
          }
        }
        break;
      }
      case "chain": {
        if (t.cd <= 0) {
          const e = acquire(t, s);
          if (e) {
            t.cd = 1 / s.rate; t.flash = 0.15;
            const pts = [{ x: t.x, y: t.y }];
            const hit = new Set(); let cur = e, dmg = s.dmg;
            for (let k = 0; k < s.chain && cur; k++) {
              hit.add(cur); pts.push({ x: cur.x, y: cur.y });
              damageEnemy(cur, dmg, d.dtype, t); applyEffects(cur, s);
              dmg *= 0.8;
              let nx = null, nd = 1e9;
              for (const o of G.enemies) { if (o.dead || o.phased || hit.has(o)) continue; const dd = dist(cur.x, cur.y, o.x, o.y); if (dd <= s.chainRange && dd < nd) { nd = dd; nx = o; } }
              cur = nx;
            }
            spawnFx("lightning", 0, 0, { pts, color: d.color, life: 0.18 });
            sfx("zap");
          }
        }
        break;
      }
      case "prism": {
        if (t.cd <= 0) {
          const e = acquire(t, s);
          if (e) {
            t.cd = 1 / s.rate; t.flash = 0.2;
            damageEnemy(e, s.dmg, d.dtype, t);
            spawnFx("beamline", t.x, t.y, { x2: e.x, y2: e.y, color: d.color, life: 0.25, w: 5 });
            const others = G.enemies.filter(o => o !== e && !o.dead && !o.phased && dist(e.x, e.y, o.x, o.y) <= s.chainRange).sort((a, b) => dist(e.x, e.y, a.x, a.y) - dist(e.x, e.y, b.x, b.y)).slice(0, s.split);
            for (const o of others) { damageEnemy(o, s.dmg * d.splitMul, d.dtype, t); spawnFx("beamline", e.x, e.y, { x2: o.x, y2: o.y, color: "#fff", life: 0.2, w: 2 }); }
            sfx("holy");
          }
        }
        break;
      }
      case "instant": {
        const e = acquire(t, s);
        if (e) aimAt(t, e.x, e.y, dt, 12);
        if (e && t.cd <= 0) {
          t.cd = 1 / s.rate; t.flash = 0.15;
          const sx = t.x + Math.cos(t.ang) * 14, sy = t.y + Math.sin(t.ang) * 14;
          damageEnemy(e, s.dmg, d.dtype, t, { crit: s.crit, critMul: s.critMul, execute: s.execute, undeadMul: d.undeadMul });
          spawnFx("beamline", sx, sy, { x2: e.x, y2: e.y, color: d.color, life: 0.12, w: d.id === "holy" ? 6 : 2 });
          spawnFx("burst", e.x, e.y, { color: d.color, n: 5, r: 4 });
          sfx(d.id === "holy" ? "holy" : "sniper");
        }
        break;
      }
      case "drone": {
        const list = enemiesInRange(t.x, t.y, s.range);
        for (const dr of t.drones) {
          dr.a += dt * 1.6;
          dr.cd -= dt;
          dr.x = t.x + Math.cos(dr.a) * 26; dr.y = t.y + Math.sin(dr.a) * 26 - 10;
          if (dr.cd <= 0 && list.length) {
            dr.cd = 1 / s.rate;
            const e = pickTarget(list, "close", dr.x, dr.y);
            fireProj(t, s, e, "bullet", { x: dr.x, y: dr.y, ang: Math.atan2(e.y - dr.y, e.x - dr.x) });
            sfx("shoot");
          }
        }
        break;
      }
      default: { // bullet / homing / arc
        let e;
        if (d.cluster) {
          const list = enemiesInRange(t.x, t.y, s.range, s.minRange, d.air, d.ground);
          let best = null, bn = 0;
          for (const a of list) { let n = 0; for (const b of list) if (dist(a.x, a.y, b.x, b.y) <= s.splash) n++; if (n > bn) { bn = n; best = a; } }
          e = best; t.target = e;
        } else e = acquire(t, s);
        if (e) aimAt(t, e.x, e.y, dt, d.id === "mortar" || d.id === "nuke" ? 4 : 12);
        else if (d.rampMax) t.ramp = Math.max(0, t.ramp - dt * 1.5);
        if (e && t.cd <= 0) {
          let rate = s.rate;
          if (d.rampMax && d.proj === "bullet") { t.ramp = Math.min(s.rampMax, t.ramp + 0.25); rate *= Math.max(1, t.ramp); }
          t.cd = 1 / rate; t.flash = 0.1;
          if (s.pellets) {
            const base = Math.atan2(e.y - t.y, e.x - t.x);
            for (let k = 0; k < s.pellets; k++) fireProj(t, s, e, "bullet", { ang: base + rand(-d.spread, d.spread), maxDist: s.range * 1.15 });
            sfx("heavy");
          } else if (d.proj === "arc") {
            fireProj(t, s, e, "arc", {});
            sfx(d.id === "nuke" ? "heavy" : "heavy");
            if (d.id === "nuke") HUD.banner("核弹发射！", "#dff7e3");
          } else {
            fireProj(t, s, e, d.proj, {});
            sfx(s.splash ? "heavy" : "shoot");
          }
        }
      }
    }
  }
}

// ---------------------------------------------------------------------
//  弹道
// ---------------------------------------------------------------------
function hitWith(p, e, x, y) {
  const s = p.s, d = p.def;
  if (s.splash > 0) {
    const list = enemiesInRange(x, y, s.splash, 0, d.air, d.ground);
    for (const o of list) { damageEnemy(o, p.dmg, d.dtype, p.src, { mechMul: d.mechMul }); applyEffects(o, s); }
    spawnFx("boom", x, y, { r: s.splash, color: d.color, big: s.splash > 1.5 * CELL });
    if (d.id === "nuke") { G.shake = 1.2; sfx("nuke"); } else { if (s.splash > CELL) G.shake = Math.max(G.shake, 0.15); sfx("explode"); }
  } else if (e) {
    damageEnemy(e, p.dmg, d.dtype, p.src, { mechMul: d.mechMul });
    applyEffects(e, s);
    spawnFx("burst", x, y, { color: d.color, n: 3, r: 3 });
    if (s.slow) sfx("frost");
  }
}
function updateProjs(dt) {
  const list = G.projs;
  for (let i = list.length - 1; i >= 0; i--) {
    const p = list[i];
    p.life -= dt;
    if (p.life <= 0) { list.splice(i, 1); continue; }
    if (p.kind === "arc") {
      p.t0 += dt / p.dur;
      const k = Math.min(1, p.t0);
      p.px = p.x; p.py = p.y;
      p.x = lerp(p.x0, p.tx, k); p.y = lerp(p.y0, p.ty, k); p.z = Math.sin(k * Math.PI) * p.h;
      if (k >= 1) { hitWith(p, null, p.tx, p.ty); list.splice(i, 1); }
      continue;
    }
    const tgt = p.target;
    const alive = tgt && !tgt.dead && !tgt.phased;
    if (alive) { p.tx = tgt.x; p.ty = tgt.y; }
    if (!p.pierce) {
      // 直射/追踪：向目标修正方向
      const want = Math.atan2(p.ty - p.y, p.tx - p.x), cur = Math.atan2(p.vy, p.vx);
      const turn = p.kind === "homing" ? 6 : 18;
      const na = cur + angDiff(want, cur) * Math.min(1, turn * dt);
      if (alive || p.kind === "homing") { p.vx = Math.cos(na) * p.speed; p.vy = Math.sin(na) * p.speed; }
    }
    p.px = p.x; p.py = p.y;
    p.x += p.vx * dt; p.y += p.vy * dt;
    if (p.trail) { p.trail.push({ x: p.x, y: p.y }); if (p.trail.length > 10) p.trail.shift(); }
    if (p.maxDist) { p.maxDist -= p.speed * dt; if (p.maxDist <= 0) { list.splice(i, 1); continue; } }
    if (p.pierce) {
      // 贯穿：命中路径上所有敌人
      let done = false;
      for (const e of G.enemies) {
        if (e.dead || e.phased || p.hit.has(e) || !canHit(p.def, e)) continue;
        if (dist(p.x, p.y, e.x, e.y) <= e.size + 4) {
          p.hit.add(e); hitWith(p, e, e.x, e.y);
          if (--p.pierce < 0) { done = true; break; }
        }
      }
      if (done || p.x < -20 || p.y < -20 || p.x > W + 20 || p.y > H + 20) list.splice(i, 1);
      continue;
    }
    if (alive && dist(p.x, p.y, tgt.x, tgt.y) <= tgt.size + 5) { hitWith(p, tgt, tgt.x, tgt.y); list.splice(i, 1); continue; }
    if (!alive) {
      // 目标丢失：飞到最后已知位置后爆炸/消失；溅射弹仍能炸到别人
      if (dist(p.x, p.y, p.tx, p.ty) <= 8) { if (p.s.splash) hitWith(p, null, p.tx, p.ty); list.splice(i, 1); continue; }
      const near = p.s.splash ? null : G.enemies.find(e => !e.dead && !e.phased && canHit(p.def, e) && dist(p.x, p.y, e.x, e.y) <= e.size + 4);
      if (near) { hitWith(p, near, near.x, near.y); list.splice(i, 1); continue; }
    }
    if (p.x < -40 || p.y < -40 || p.x > W + 40 || p.y > H + 40) list.splice(i, 1);
  }
}

// ---------------------------------------------------------------------
//  特效 / 飘字
// ---------------------------------------------------------------------
function spawnFx(kind, x, y, o) {
  if (G.fx.length > 400) return;
  const f = Object.assign({ kind, x, y, t: 0, life: 0.4 }, o);
  if (kind === "burst") {
    f.parts = [];
    for (let i = 0; i < (o.n || 8); i++) { const a = rand(TAU), sp = rand(40, 140) * (o.r > 20 ? 2 : 1); f.parts.push({ x: 0, y: 0, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, s: rand(2, 4) }); }
    f.life = o.r > 20 ? 0.9 : 0.45;
  }
  if (kind === "boom") f.life = o.big ? 1.0 : 0.5;
  if (kind === "flame") f.life = 0.2;
  if (kind === "heal") f.life = 0.5;
  G.fx.push(f);
}
function floatText(x, y, txt, color, scale) {
  if (G.texts.length > 90) G.texts.shift();
  G.texts.push({ x, y, txt, color: color || "#fff", t: 0, life: 0.9, scale: scale || 1 });
}
function updateFx(dt) {
  for (let i = G.fx.length - 1; i >= 0; i--) {
    const f = G.fx[i];
    f.t += dt;
    if (f.kind === "burst") for (const p of f.parts) { p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.92; p.vy *= 0.92; }
    if (f.t >= f.life) G.fx.splice(i, 1);
  }
  for (let i = G.texts.length - 1; i >= 0; i--) {
    const t = G.texts[i];
    t.t += dt; t.y -= 28 * dt;
    if (t.t >= t.life) G.texts.splice(i, 1);
  }
  G.shake = Math.max(0, G.shake - dt * 1.6);
}

// ---------------------------------------------------------------------
//  指挥官秘术 / 陨星 / 鎏金晶核 / 圣物祝福 / 集火 / AI 指挥官
// ---------------------------------------------------------------------
function selectSpell(id) {
  if (G.scene !== "play") return;
  const sp = spellById(id);
  if (!sp) return;
  if ((G.spellCd[id] || 0) > 0) { sfx("error"); floatText(W / 2, H * 0.45, sp.name + " 冷却中", "#ff8a80"); return; }
  if (G.ember < sp.cost) { sfx("error"); floatText(W / 2, H * 0.45, "烬能不足", "#ff8a80"); return; }
  if (sp.target === "global") {
    castSpell(id, W / 2, H / 2);
  } else {
    G.spellMode = G.spellMode === id ? null : id;
    if (G.spellMode) { G.build = null; G.sel = null; }
    sfx("ui");
    if (typeof HUD !== "undefined") { HUD.refreshShop(true); HUD.refreshInfo(true); }
  }
}

function castSpell(id, x, y) {
  const sp = spellById(id);
  if (!sp || (G.spellCd[id] || 0) > 0 || G.ember < sp.cost) return false;
  G.ember = Math.max(0, G.ember - sp.cost);
  G.spellCd[id] = sp.cd * (hasRelic("beacon_heart") ? 0.75 : 1);
  G.spellMode = null;
  const scaleDmg = 1 + G.wave * 0.14 + G.wave * G.wave * 0.003;
  if (id === "meteor") {
    G.meteors.push({ x, y, t: 0, dur: 0.55, r: sp.radius * CELL, dmg: 220 * scaleDmg });
    spawnFx("ring", x, y, { r: sp.radius * CELL, r2: 12, color: "#ff8a3c", life: 0.55 });
    sfx("storm");
    floatText(x, y - 24, "陨星降临！", "#ffb74d", 1.25);
  } else if (id === "frostnova") {
    const r = sp.radius * CELL;
    const list = enemiesInRange(x, y, r);
    for (const e of list) {
      damageEnemy(e, 75 * scaleDmg, "frost", null, { breakShield: true });
      if (!e.dead) {
        e.freeze = Math.max(e.freeze, e.def.boss ? 1.8 : 3.5);
        e.curse = Math.max(e.curse, 0.3);
        e.curseT = Math.max(e.curseT, 5.0);
      }
    }
    spawnFx("ring", x, y, { r: 10, r2: r, color: "#7fc4ff", life: 0.55 });
    spawnFx("burst", x, y, { color: "#b3e5fc", n: 28, r: 28 });
    G.shake = Math.max(G.shake, 0.35);
    sfx("freeze");
    floatText(x, y - 24, "霜狱结界 · 冻结 " + list.length, "#9ad8ff", 1.25);
  } else if (id === "overdrive") {
    G.overdrive = 6.0;
    G.shake = Math.max(G.shake, 0.25);
    sfx("holy");
    HUD.banner("烽火鼓舞 · 全军超频 6 秒！", "#ffe2a0");
    for (const t of G.towers) spawnFx("ring", t.x, t.y, { r: 8, r2: 34, color: "#ffd54f", life: 0.45 });
  } else if (id === "tempest") {
    const targets = G.enemies.filter(e => !e.dead && !e.phased).sort((a, b) => b.hp - a.hp).slice(0, 8);
    if (!targets.length) { G.ember = Math.min(G.maxEmber, G.ember + sp.cost); G.spellCd[id] = 0; sfx("error"); return false; }
    let goldTotal = 0;
    for (const e of targets) {
      const bonus = Math.max(3, Math.round(e.reward * 0.6));
      goldTotal += bonus; G.gold += bonus;
      damageEnemy(e, 140 * scaleDmg, "lightning", null, { breakShield: true });
      spawnFx("lightning", e.x, e.y, { pts: [{ x: e.x + rand(-18, 18), y: e.y - 40 }, { x: e.x, y: e.y }], color: "#d1a8ff", life: 0.28 });
      spawnFx("ring", e.x, e.y, { r: 6, r2: 42, color: "#ffd54f", life: 0.35 });
    }
    G.shake = Math.max(G.shake, 0.45);
    sfx("zap"); sfx("coin");
    HUD.banner("雷霆金雨 · +" + goldTotal + " 金币！", "#d8b4ff");
  }
  return true;
}

function updateMeteors(dt) {
  for (let i = G.meteors.length - 1; i >= 0; i--) {
    const m = G.meteors[i];
    m.t += dt;
    if (m.t >= m.dur) {
      const list = enemiesInRange(m.x, m.y, m.r);
      for (const e of list) {
        damageEnemy(e, m.dmg, "fire", null);
        if (!e.dead && !(e.def.immune && e.def.immune.fire)) {
          e.burn = Math.max(e.burn, m.dmg * 0.14);
          e.burnT = Math.max(e.burnT, 4.0);
        }
      }
      spawnFx("boom", m.x, m.y, { r: m.r, color: "#ff8a3c", big: true });
      G.shake = Math.max(G.shake, 0.9);
      sfx("nuke");
      G.meteors.splice(i, 1);
    }
  }
}

function spawnOrb(x, y, gold, ember) {
  if (G.orbs.length > 24) {
    const old = G.orbs.shift();
    G.gold += old.gold;
  }
  G.orbs.push({ x: clamp(x, 24, W - 24), y: clamp(y, 24, H - 24), gold, ember: ember || 4, life: 7.5, max: 7.5, magnet: false });
}

function collectOrb(o) {
  G.gold += o.gold;
  G.ember = Math.min(G.maxEmber, G.ember + o.ember * (hasRelic("beacon_heart") ? 1.5 : 1));
  floatText(o.x, o.y - 16, "+" + o.gold + " 金", "#ffe2a0", 1.1);
  spawnFx("burst", o.x, o.y, { color: "#ffd54f", n: 10, r: 8 });
  sfx("coin");
}

function updateOrbs(dt) {
  const hw = G.hoverWorld;
  for (let i = G.orbs.length - 1; i >= 0; i--) {
    const o = G.orbs[i];
    o.life -= dt;
    if (hw && dist(hw.x, hw.y, o.x, o.y) < 76) o.magnet = true;
    if (o.magnet && hw) {
      const a = Math.atan2(hw.y - o.y, hw.x - o.x);
      o.x += Math.cos(a) * 420 * dt;
      o.y += Math.sin(a) * 420 * dt;
      if (dist(hw.x, hw.y, o.x, o.y) < 26) { collectOrb(o); G.orbs.splice(i, 1); continue; }
    }
    if (o.life <= 0) { collectOrb(o); G.orbs.splice(i, 1); }
  }
}

function markEnemyAt(x, y) {
  let best = null, bd = 68;
  for (const e of G.enemies) {
    if (e.dead) continue;
    const d = dist(x, y, e.x, e.y);
    if (d < bd) { bd = d; best = e; }
  }
  if (best) {
    G.marked = best;
    sfx("ui");
    floatText(best.x, best.y - best.size - 16, "集火标记 +15%", "#ffe2a0", 1.15);
    spawnFx("ring", best.x, best.y, { r: 34, r2: 12, color: "#ffd54f", life: 0.35 });
    return true;
  }
  return false;
}

function openRelicDraft() {
  const pool = RELICS.filter(r => !G.relics.includes(r.id));
  if (!pool.length) return;
  const choices = [];
  const copy = pool.slice();
  while (choices.length < 3 && copy.length) {
    const idx = Math.floor(Math.random() * copy.length);
    choices.push(copy.splice(idx, 1)[0]);
  }
  if (G.aiMode) {
    pickRelic(choices[0].id);
    return;
  }
  G.pendingRelics = choices;
  G.paused = true;
  if (typeof HUD !== "undefined" && HUD.showRelicModal) HUD.showRelicModal(choices);
}

function pickRelic(id) {
  if (!G.relics.includes(id)) {
    G.relics.push(id);
    if (id === "iron_bastion") G.lives += 5;
  }
  const r = RELICS.find(x => x.id === id);
  G.pendingRelics = null;
  G.paused = false;
  sfx("upgrade");
  if (r && typeof HUD !== "undefined") HUD.banner("圣物祝福 · " + r.name, r.color);
  if (typeof HUD !== "undefined" && HUD.hideRelicModal) HUD.hideRelicModal();
}

function updateAI(dt) {
  if (!G.aiMode || G.scene !== "play") return;
  G.aiTimer -= dt;
  if (G.aiTimer > 0) return;
  G.aiTimer = 0.75;
  if (G.pendingRelics && G.pendingRelics.length) { pickRelic(G.pendingRelics[0].id); return; }
  // 自动召唤波次
  if (!G.waveActive && (G.wave === 0 || (G.towers.length >= 2 && G.countdown <= 11))) {
    callWaveEarly();
    return;
  }
  // 自动施放秘术
  if (G.enemies.length >= 6 || G.enemies.some(e => e.def.boss)) {
    if (G.ember >= 45 && G.spellCd.overdrive <= 0 && G.towers.length >= 4) { castSpell("overdrive", W / 2, H / 2); return; }
    if (G.ember >= 60 && G.spellCd.tempest <= 0 && G.enemies.length >= 6) { castSpell("tempest", W / 2, H / 2); return; }
    if (G.ember >= 35 && G.spellCd.meteor <= 0) {
      let best = null, bn = 0;
      for (const a of G.enemies) {
        let n = 0; for (const b of G.enemies) if (dist(a.x, a.y, b.x, b.y) <= 2.6 * CELL) n++;
        if (n > bn) { bn = n; best = a; }
      }
      if (best && (bn >= 4 || best.def.boss)) { castSpell("meteor", best.x, best.y); return; }
    }
    if (G.ember >= 30 && G.spellCd.frostnova <= 0) {
      const lead = G.enemies.slice().sort((a, b) => b.d / b.path.total - a.d / a.path.total)[0];
      if (lead && lead.d / lead.path.total > 0.62) { castSpell("frostnova", lead.x, lead.y); return; }
    }
  }
  // 升级性价比最高的炮塔
  if (G.towers.length >= 4 && Math.random() < 0.48) {
    const cand = G.towers.filter(t => t.level < 4 && upgradeCost(t) <= G.gold).sort((a, b) => b.dmgDone - a.dmgDone)[0];
    if (cand) { upgradeTower(cand); return; }
  }
  // 选择最佳建造点（靠近多个路径格）
  const wantOrder = G.towers.length < 2 ? ["arrow", "frost"]
    : G.towers.length < 5 ? ["cannon", "tesla", "flame", "mine", "sniper"]
    : ["tesla", "frost", "laser", "prism", "rocket", "drum", "forge", "emp", "sniper", "curse", "silo"];
  const pickId = wantOrder.find(id => DEF_BY_ID[id].cost <= G.gold && (id !== "mine" || G.towers.filter(t => t.id === "mine").length < 2))
    || (G.gold >= 50 ? "arrow" : null);
  if (!pickId) return;
  let bestCell = null, bestScore = -1;
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    if (!canBuild(c, r)) continue;
    const x = (c + 0.5) * CELL, y = (r + 0.5) * CELL;
    let sc = 0;
    for (let rr = Math.max(0, r - 2); rr <= Math.min(ROWS - 1, r + 2); rr++) {
      for (let cc = Math.max(0, c - 2); cc <= Math.min(COLS - 1, c + 2); cc++) {
        if (G.grid[rr][cc] === 1) sc += 1 / (Math.hypot(cc - c, rr - r) + 0.5);
      }
    }
    if (pickId === "mine") sc = 10 - sc;
    sc += rand(0, 0.35);
    if (sc > bestScore) { bestScore = sc; bestCell = { c, r }; }
  }
  if (bestCell) placeTower(pickId, bestCell.c, bestCell.r);
}

// ---------------------------------------------------------------------
//  主更新
// ---------------------------------------------------------------------
function update(dt) {
  if (G.scene !== "play") { updateFx(dt); return; }
  G.time += dt;
  // 秘术冷却 / 烽火鼓舞 / 烬能微充 / 连击衰减
  for (const k in G.spellCd) if (G.spellCd[k] > 0) G.spellCd[k] = Math.max(0, G.spellCd[k] - dt);
  if (G.overdrive > 0) G.overdrive = Math.max(0, G.overdrive - dt);
  if (G.waveActive) G.ember = Math.min(G.maxEmber, G.ember + dt * (hasRelic("beacon_heart") ? 1.5 : 1.0));
  if (G.comboT > 0) { G.comboT -= dt; if (G.comboT <= 0) G.combo = 0; }
  if (G.marked && G.marked.dead) G.marked = null;
  if (G.waveActive) {
    G.wTimer += dt;
    while (G.wq.length && G.wq[0].t <= G.wTimer) { const s = G.wq.shift(); spawnEnemy(s.id, s.path, -CELL * rand(0.6, 1.3)); }
    G.spawnsLeft = G.wq.length;
    if (!G.wq.length && !G.enemies.length) endWave();
  } else if (G.wave > 0 && G.countdown > 0) {
    G.countdown -= dt;
    if (G.countdown <= 0) startWave();
  }
  updateAI(dt);
  computeAuras();
  updateEnemies(dt);
  if (G.scene !== "play") return;
  updateTowers(dt);
  updateProjs(dt);
  updateMeteors(dt);
  updateOrbs(dt);
  updateFx(dt);
}
