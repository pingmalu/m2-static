"use strict";
// =====================================================================
//  游戏逻辑：关卡流程 / 存档 / 玩家 / 战斗 / 枪械 / 撞击物理 / 敌人 AI / Boss / 飞行敌人 / 宠物 / 掉落 / 背包 / 变身 / 特效 / 相机
// =====================================================================

const MAX_PLAYERS = 4, BAG_CAP = 10, MAX_PETS = 3;
const GRAV = 1750, JUMP_V = 600, DASH_T = 0.24, DASH_SPEED = 580, BASE_SPEED = 232;
const RAM_MIN = 330;          // 触发撞击的最低速度（普通跑速 232，冲刺可到 ~400）
const SPRINT_MAX = 0.75;      // 满冲刺额外速度倍率

const G = {
  phase: "menu", paused: false, time: 0, players: [], enemies: [], pets: [], pickups: [], projs: [], parts: [], texts: [], rings: [], slashes: [], bolts: [], toasts: [], debris: [],
  // halfW/halfH：当前可见地面半宽/半高（由渲染器每帧写入）；maxHalfW/H：最远缩放时的可见范围
  cam: { x: 0, y: 0, zoom: 1, tz: 1, shake: 0, sx: 0, sy: 0, halfW: 640, halfH: 360, maxHalfW: 1060, maxHalfH: 600 },
  view: { w: 1280, h: 720, scale: 1 },
  kills: 0, bossCount: 0, boss: null, hitstop: 0, selCount: 1, selLevel: 1, wipeT: 0, combo: { n: 0, t: 0 }, spawnT: 2, banner: null,
  danger: 1, biome: 0, nid: 1, tip: 0, flash: 0,
  // 关卡
  level: 1, levelKills: 0, levelGoal: 20, levelState: "fight", levelTime: 0, bossLevel: false, bossDone: false, portalT: 0,
  clearT: 0, clearStats: null, pauseSel: 0, run: { kills: 0, time: 0, items: 0, blds: 0 },
};

// =====================================================================
//  存档：关卡进度 / 世界种子（同一存档地图固定，可预览）/ 玩家角色快照（等级 / 装备 / 背包 / 宠物）
//  roster 只保存一份"最新"的角色快照，不再按关卡分开：无论从主菜单选哪一关，
//  都带着以前获得的装备和成长进入。
// =====================================================================
const SAVE_KEY = "dinoDungeons.save.v2";
const SAVE = { worldSeed: 0, unlocked: 1, roster: null };
function loadSave() {
  try {
    const s = JSON.parse(localStorage.getItem(SAVE_KEY) || "null");
    if (s && typeof s === "object") {
      SAVE.worldSeed = s.worldSeed | 0; SAVE.unlocked = Math.max(1, s.unlocked | 0);
      SAVE.roster = s.roster && typeof s.roster === "object" && Array.isArray(s.roster.players) ? s.roster : null;
      // 兼容旧存档（按关卡分别存快照 snaps）：取最高关卡的快照作为通用角色快照
      if (!SAVE.roster && s.snaps && typeof s.snaps === "object") {
        const ks = Object.keys(s.snaps).map(Number).filter(n => n > 0 && s.snaps[n] && Array.isArray(s.snaps[n].players));
        if (ks.length) SAVE.roster = s.snaps[Math.max(...ks)];
      }
    }
  } catch (e) { /* 无法读取存档时按新档处理 */ }
  if (!SAVE.worldSeed) { SAVE.worldSeed = ((Math.random() * 2147483647) | 0) || 7; writeSave(); }
}
function writeSave() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(SAVE)); } catch (e) { /* 隐私模式等情况忽略 */ } }
/** 第 n 关的世界种子（0 为主菜单） */
function levelSeed(n) { return (hash2(SAVE.worldSeed & 0xffff, n * 131 + 7, SAVE.worldSeed >>> 16) * 4294967295) | 0; }
world.seedFn = levelSeed;
loadSave();
G.selLevel = SAVE.unlocked;

// ---------- 物种数据 ----------
// boss：巨型 / 不可击倒；fly：飞行；mech：机甲（金属皮肤、减伤、激光）；chargeSpd/chargeLen：冲锋参数
const SPECIES = {
  compy: { name: "小盗龙", hp: 11, spd: 178, dmg: 5, r: 13, scale: 0.62, xp: 3, gems: 1, aggro: 420, kbRes: 0.7, light: true, mass: 0.35 },
  raptor: { name: "迅猛龙", hp: 34, spd: 158, dmg: 9, r: 17, scale: 0.88, xp: 8, gems: 2, aggro: 520, kbRes: 1, light: true, mass: 0.8 },
  trike: { name: "三角龙", hp: 92, spd: 92, dmg: 15, r: 27, scale: 1.12, xp: 16, gems: 3, aggro: 480, kbRes: 2.2, mass: 2.6 },
  pachy: { name: "肿头龙", hp: 70, spd: 150, dmg: 14, r: 18, scale: 0.95, xp: 16, gems: 3, aggro: 560, kbRes: 1.4, mass: 1.3, chargeSpd: 520, chargeLen: 330 },
  spitter: { name: "喷毒龙", hp: 36, spd: 106, dmg: 9, r: 18, scale: 0.92, xp: 12, gems: 2, aggro: 600, kbRes: 1, light: true, mass: 0.9 },
  stego: { name: "剑龙", hp: 170, spd: 74, dmg: 18, r: 30, scale: 1.2, xp: 30, gems: 4, aggro: 460, kbRes: 3.0, mass: 3.4 },
  ankylo: { name: "甲龙", hp: 150, spd: 68, dmg: 20, r: 31, scale: 1.12, xp: 26, gems: 4, aggro: 440, kbRes: 3.2, mass: 3.6 },
  ptera: { name: "翼龙", hp: 48, spd: 190, dmg: 11, r: 16, scale: 0.9, xp: 20, gems: 3, aggro: 760, kbRes: 0.9, light: true, mass: 0.6, fly: true, flyH: 125 },
  carno: { name: "食肉牛龙", hp: 160, spd: 140, dmg: 19, r: 24, scale: 1.25, xp: 34, gems: 5, aggro: 640, kbRes: 2.4, mass: 2.4, chargeSpd: 560, chargeLen: 360 },
  argent: { name: "阿根廷龙", hp: 1900, spd: 56, dmg: 32, r: 46, scale: 2.2, xp: 420, gems: 36, aggro: 2200, kbRes: 20, boss: true, mass: 26, itemChance: 1 },
  rex: { name: "暴龙王", hp: 1150, spd: 108, dmg: 26, r: 50, scale: 2.1, xp: 320, gems: 30, aggro: 2000, kbRes: 14, boss: true, mass: 14, itemChance: 1 },
  mechrex: { name: "机甲暴龙", hp: 1500, spd: 118, dmg: 28, r: 50, scale: 2.1, xp: 400, gems: 34, aggro: 2200, kbRes: 16, boss: true, mass: 16, mech: true, itemChance: 1 },
  // 风神翼龙：飞行 Boss。空中盘旋放风刃 / 俯冲 / 尖啸召唤翼龙，攻击数次后落地震击并短暂休息（可被攻击）
  quetz: { name: "风神翼龙", hp: 1250, spd: 170, dmg: 25, r: 44, scale: 2.0, xp: 380, gems: 32, aggro: 2400, kbRes: 14, boss: true, mass: 10, fly: true, flyH: 100, itemChance: 1 },
};
// [物种, 权重, 最低危险等级]
const SPAWN_TABLE = [["compy", 3, 1], ["raptor", 4, 1], ["trike", 3, 2], ["pachy", 2.5, 2], ["spitter", 3, 3], ["stego", 2, 3], ["ankylo", 2, 4], ["ptera", 2.2, 4], ["carno", 1.8, 5], ["argent", 0.35, 8], ["mechrex", 0.3, 10]];
/** 每关都有 Boss，按顺序轮换：暴龙王 → 风神翼龙 → 阿根廷龙 → 机甲暴龙 */
const BOSS_CYCLE = ["rex", "quetz", "argent", "mechrex"];
const bossFor = n => BOSS_CYCLE[(Math.max(1, n) - 1) % BOSS_CYCLE.length];

// ---------- 武器 / 物品数据 ----------
const WEAPON_DEF = {
  bite: { name: "利齿", cd: 0.3, dur: 0.26, hit: 0.4, range: 94, arc: 120, dmg: 1.0, kb: 230, slow: 0.8, lunge: 130 },
  sword: { name: "水晶剑", cd: 0.36, dur: 0.3, hit: 0.45, range: 124, arc: 150, dmg: 1.3, kb: 270, slow: 0.75, lunge: 110 },
  hammer: { name: "巨石锤", cd: 0.9, dur: 0.56, hit: 0.56, range: 112, arc: 360, dmg: 2.7, kb: 540, slow: 0.35, lunge: 40, stun: 1.0 },
  fire: { name: "火焰喷吐", cd: 0.1, dur: 0.1, hit: 0, range: 320, arc: 44, dmg: 0.32, kb: 90, slow: 0.68, tick: 0.09 },
  thunder: { name: "雷电法杖", cd: 0.46, dur: 0.3, hit: 0.4, range: 560, arc: 0, dmg: 1.25, kb: 170, slow: 0.7 },
  // 变身重火力（gun：按住攻击持续射击；rate 每秒发数；spinup 需要转起来）
  gatling: { name: "加特林机枪", gun: true, rate: 22, spread: 0.16, speed: 1150, dmg: 0.5, kb: 70, slow: 0.5, range: 760, pierce: 1, spinup: true },
  maxim: { name: "马克沁重机枪", gun: true, rate: 11, spread: 0.07, speed: 1050, dmg: 1.05, kb: 220, slow: 0.34, range: 820, pierce: 2 },
};
const WEAPON_KINDS = ["sword", "hammer", "fire", "thunder"];
const CHARM_KINDS = ["vamp", "swift", "crit", "vital", "magnet"];
const CHARM_NAMES = { vamp: "吸血獠牙", swift: "疾风羽毛", crit: "暴击之眼", vital: "生命之心", magnet: "磁石护符" };
const CHARM_VAL = { vamp: [0.03, 0.05, 0.08, 0.12], swift: [0.08, 0.14, 0.2, 0.28], crit: [0.08, 0.14, 0.2, 0.3], vital: [25, 50, 85, 130], magnet: [40, 70, 100, 150] };
const FOODS = {
  apple: { name: "苹果", heal: 0.12 }, bread: { name: "面包", heal: 0.3 },
  meat: { name: "烤鸡腿", heal: 0.55 }, goldApple: { name: "金苹果", heal: 1.0 },
  cake: { name: "蛋糕", heal: 0.45, buff: "speed" }, hotdog: { name: "热狗", heal: 0.35, buff: "power" },
  candy: { name: "糖果", heal: 0.15, buff: "speed" }, cookie: { name: "饼干", heal: 0.22 },
};
// ---------- 宠物（召唤蛋孵出的小恐龙） ----------
const PET_KINDS = ["compy", "raptor", "spitter"];
const PET_DEF = {
  compy: { name: "小盗龙", hp: 45, spd: 215, dmg: 7, r: 11, scale: 0.5, range: 60 },
  raptor: { name: "小迅猛龙", hp: 65, spd: 195, dmg: 10, r: 13, scale: 0.6, range: 66 },
  spitter: { name: "小喷毒龙", hp: 55, spd: 180, dmg: 9, r: 12, scale: 0.58, range: 300, ranged: true },
};

function rollRarity(lvl, boost) {
  const luck = lvl * 1.2 + (boost || 0);
  const w = [Math.max(25, 68 - luck * 0.45), 24 + luck * 0.2, 7 + luck * 0.22, 1.5 + luck * 0.08];
  let r = Math.random() * (w[0] + w[1] + w[2] + w[3]);
  for (let i = 0; i < 4; i++) { r -= w[i]; if (r <= 0) return i; }
  return 0;
}
let _iid = 1;
function makeItem(slot, lvl, boost, forceRar) {
  const rar = forceRar !== undefined ? forceRar : rollRarity(lvl, boost);
  const it = { uid: _iid++, slot, rar, ilvl: lvl, kind: "", name: "", desc: "", power: 1, def: 0, val: 0, score: rar * 100 + lvl };
  if (slot === "weapon") {
    it.kind = pick(WEAPON_KINDS);
    it.power = [1, 1.25, 1.55, 1.95][rar] * (1 + 0.06 * (lvl - 1));
    it.name = WEAPON_DEF[it.kind].name;
    it.desc = "攻击 ×" + it.power.toFixed(2);
  } else if (slot === "helmet") {
    it.kind = "helmet"; it.def = [0.04, 0.07, 0.11, 0.16][rar] + lvl * 0.002;
    it.name = MATS[rar].name + "头盔"; it.desc = "防御 +" + Math.round(it.def * 100) + "%";
  } else if (slot === "armor") {
    it.kind = "armor"; it.def = [0.06, 0.1, 0.15, 0.22][rar] + lvl * 0.003;
    it.name = MATS[rar].name + "铠甲"; it.desc = "防御 +" + Math.round(it.def * 100) + "%";
  } else {
    it.kind = pick(CHARM_KINDS); it.val = CHARM_VAL[it.kind][rar];
    it.name = CHARM_NAMES[it.kind];
    const v = it.val;
    it.desc = { vamp: "吸血 " + Math.round(v * 100) + "%", swift: "移速 +" + Math.round(v * 100) + "%", crit: "暴击 +" + Math.round(v * 100) + "%", vital: "生命 +" + v, magnet: "吸附 +" + v }[it.kind];
  }
  it.name = RARITY[rar].name + "·" + it.name;
  return it;
}
/** 从存档恢复的物品：重新分配 uid */
function reviveItem(o) { if (!o || !o.slot) return null; const it = Object.assign({}, o); it.uid = _iid++; return it; }

// ---------- 玩家派生属性 ----------
/** 当前武器种类：变身期间为形态专属重火力 */
const wkOf = p => (p.form && p.formWeapon ? p.formWeapon : p.eq.weapon ? p.eq.weapon.kind : "bite");
/** 渲染用的有效装备（变身时手里换成机枪） */
function effEq(p) {
  if (!p.form || !p.formWeapon) return p.eq;
  return { weapon: { slot: "weapon", kind: p.formWeapon, rar: 3 }, helmet: p.eq.helmet, armor: p.eq.armor, charm: p.eq.charm };
}
const charmOf = (p, k) => (p.eq.charm && p.eq.charm.kind === k ? p.eq.charm.val : 0);
const pTier = p => Math.min(3, Math.floor((p.lvl - 1) / 5));
const TIER_NAMES = ["幼龙", "成年龙", "精英龙", "龙王"];
const pScale = p => (1 + pTier(p) * 0.06) * (p.form === "mutant" ? 1.2 : p.form === "mech" ? 1.08 : 1);
const pMass = p => (1 + pTier(p) * 0.14) * (p.form === "mech" ? 2.4 : p.form === "mutant" ? 1.5 : 1);
const pRad = p => 17 * pScale(p);
const pMaxHp = p => Math.round(100 + (p.lvl - 1) * 16 + charmOf(p, "vital") + (p.form === "mech" ? 60 : 0));
const pDef = p => Math.min(0.75, (p.eq.helmet ? p.eq.helmet.def : 0) + (p.eq.armor ? p.eq.armor.def : 0) + (p.form === "mech" ? 0.3 : 0));
const pSpeedMul = p => (1 + charmOf(p, "swift") + (p.buffs.speed > 0 ? 0.35 : 0)) * (p.form === "mutant" ? 1.25 : p.form === "mech" ? 1.05 : 1);
const pCrit = p => 0.06 + charmOf(p, "crit") + (p.form === "mutant" ? 0.1 : 0);
const pMagnet = p => 80 + charmOf(p, "magnet") + (p.buffs.magnet > 0 ? 320 : 0);
const pDmgBase = p => (11 + p.lvl * 2.7) * (p.form === "mech" ? 1.3 : p.form === "mutant" ? 1.5 : 1);
const pVamp = p => charmOf(p, "vamp") + (p.form === "mutant" ? 0.1 : 0);
const xpNeed = l => Math.floor(28 + 16 * Math.pow(l - 1, 1.35) + l * 6);
const eRad = e => SPECIES[e.sp].r * e.scale;
const eMass = e => SPECIES[e.sp].mass * (e.elite ? 1.4 : 1) * (e.mech ? 1.3 : 1);
// 宠物派生属性
const petXpNeed = l => Math.floor(18 + 10 * Math.pow(l, 1.4));
const petGrow = pt => 1 + 0.025 * Math.min(16, pt.lvl - 1);
const petScale = pt => PET_DEF[pt.sp].scale * petGrow(pt);
const petRad = pt => PET_DEF[pt.sp].r * petGrow(pt);
const petMaxHp = pt => Math.round(PET_DEF[pt.sp].hp * (1 + 0.22 * (pt.lvl - 1)));
const petDmg = pt => PET_DEF[pt.sp].dmg * (1 + 0.2 * (pt.lvl - 1));
const petsOf = p => G.pets.filter(pt => pt.owner === p.idx);

// =====================================================================
//  特效工具
// =====================================================================
function addPart(o) {
  if (G.parts.length > 1400) G.parts.splice(0, 100);
  const life = o.life || 0.6;
  G.parts.push({ x: o.x, y: o.y, z: o.z || 0, vx: o.vx || 0, vy: o.vy || 0, vz: o.vz || 0, g: o.g || 0, drag: o.drag || 0, life, max: life, size: o.size || 4, col: o.col || "#fff", shape: o.shape || "sq", grow: o.grow || 0, add: !!o.add, rot: o.rot || 0, vr: o.vr || 0, floor: o.floor === undefined ? terrainH(o.x, o.y) : o.floor });
}
function burst(x, y, z, n, col, spd, life, size, shape, g, add) {
  for (let i = 0; i < n; i++) {
    const a = rand(TAU), s = rand(0.3, 1) * spd;
    addPart({ x, y, z, vx: Math.cos(a) * s, vy: Math.sin(a) * s * 0.6, vz: rand(0.2, 1) * spd * 0.8, g: g === undefined ? 900 : g, life: life * rand(0.6, 1.1), size: size * rand(0.6, 1.2), col: Array.isArray(col) ? pick(col) : col, shape: shape || "sq", add });
  }
}
function dust(x, y, n, spd, col, z0) {
  const gz = z0 === undefined ? terrainH(x, y) : z0;
  for (let i = 0; i < n; i++) {
    const a = rand(TAU);
    addPart({ x: x + Math.cos(a) * 8, y: y + Math.sin(a) * 6, z: gz + 2, vx: Math.cos(a) * spd * rand(0.4, 1), vy: Math.sin(a) * spd * 0.5 * rand(0.4, 1), vz: rand(10, 60), g: -40, drag: 3, life: rand(0.3, 0.55), size: rand(5, 9), col: col || "rgba(255,255,255,.7)", shape: "circ", grow: 14, floor: gz });
  }
}
function addText(x, y, z, txt, col, size, life) {
  G.texts.push({ x, y, z, txt, col: col || "#fff", size: size || 18, life: life || 0.9, max: life || 0.9, vy: 60 });
}
function addRing(x, y, r0, r1, life, col, w, z) { G.rings.push({ x, y, r0, r1, life, max: life, col, w: w || 6, z: z === undefined ? terrainH(x, y) : z }); }
function shake(v) { G.cam.shake = Math.max(G.cam.shake, v); }
function toast(txt, col) { G.toasts.push({ txt, col: col || "#fff", t: 3.2 }); if (G.toasts.length > 5) G.toasts.shift(); }
function banner(txt, sub, col, t) { G.banner = { txt, sub: sub || "", col: col || "#ffd43b", t: t || 3, max: t || 3 }; }

// =====================================================================
//  玩家
// =====================================================================
function newPlayer(i) {
  return {
    idx: i, active: false, pal: PLAYER_PALS[i], pad: -1, name: "P" + (i + 1),
    x: 0, y: 0, z: 0, px: 0, py: 0, vx: 0, vy: 0, vz: 0, kx: 0, ky: 0, face: 1, vd: 0, aimx: 1, aimy: 0, lookx: 0, looky: 0,
    hp: 100, hpGhost: 100, lvl: 1, xp: 0, gems: 0, kills: 0, score: 0, dmgDealt: 0,
    eq: { weapon: null, helmet: null, armor: null, charm: null }, bag: [], bagOpen: false, bagSel: 0, navCD: 0, bagBuf: 0,
    buffs: { power: 0, speed: 0, shield: 0, magnet: 0 }, shieldHp: 0,
    form: "", formT: 0, formWeapon: "", stam: 100, stamCD: 0, sprint: 0, exhausted: false, ramCD: 0, stagger: 0,
    onGround: true, jumpBuf: 0, atkBuf: 0, dashBuf: 0, roarBuf: 0, coyote: 0, jumping: false, jumps: 0, flipT: 0,
    dashT: 0, dashCD: 0, dashDx: 1, dashDy: 0, atkCD: 0, atk: null, combo: 0, comboT: 0, flame: false, flameT: 0,
    firing: false, gunT: 0, gunHeat: 0, recoil: 0, critT: 0,
    invuln: 0, hurtT: 0, roarMeter: 0, roarT: 0, chew: 0, lvlFlash: 0, tierFlash: 0,
    dead: false, deadT: 0, revProg: 0, run: 0, phase: 0, sq: 1, spinA: 0, blinkT: rand(2, 4), blink: 0, inp: { mx: 0, my: 0, atk: false, jump: false, dash: false, roar: false, sprint: 0 },
    prev: { atk: false, jump: false, dash: false, roar: false, bag: false }, water: false,
  };
}
const activePlayers = () => G.players.filter(p => p.active);
const livePlayers = () => G.players.filter(p => p.active && !p.dead);

function allyCenter() {
  const l = livePlayers();
  if (!l.length) return null;
  let x = 0, y = 0;
  for (const p of l) { x += p.x; y += p.y; }
  return { x: x / l.length, y: y / l.length };
}
function initPlayers(count) {
  G.players = [];
  for (let i = 0; i < MAX_PLAYERS; i++) G.players.push(newPlayer(i));
  for (let i = 0; i < count; i++) joinPlayer(i, true);
}
function joinPlayer(i, silent) {
  const p = G.players[i];
  if (p.active) return false;
  const old = p;
  const fresh = newPlayer(i);
  Object.assign(p, fresh, { pad: old.pad });
  p.active = true;
  const others = livePlayers().filter(q => q !== p);
  if (others.length && !silent) {
    // 中途加入：空降到队伍附近，等级跟上，发一件当前关卡水平的起步装备
    const avg = others.reduce((s, q) => s + q.lvl, 0) / others.length;
    const c = { x: others.reduce((s, q) => s + q.x, 0) / others.length, y: others.reduce((s, q) => s + q.y, 0) / others.length };
    p.lvl = Math.max(1, Math.round(avg * 0.85));
    p.x = c.x + rand(-80, 80); p.y = c.y + rand(-60, 60);
    p.z = terrainH(p.x, p.y) + 380; p.vz = 0; p.invuln = 1.8; p.onGround = false;
    const it = makeItem(pick(["weapon", "armor", "helmet"]), Math.max(1, G.level), 0, Math.min(2, Math.floor(G.level / 3)));
    p.eq[it.slot] = it;
  } else {
    p.x = -66 + i * 44; p.y = 30 + (i % 2) * 24;
    p.z = silent ? 0 : 380; p.onGround = !!silent; p.invuln = silent ? 0 : 1.5;
  }
  p.px = p.x; p.py = p.y;
  p.hp = p.hpGhost = pMaxHp(p);
  if (!silent) { toast(p.name + "（" + p.pal.name + "）加入冒险！", p.pal.ui); sfx("join"); burst(p.x, p.y, 40, 14, p.pal.ui, 200, 0.7, 5, "star", 300, true); }
  return true;
}
function leavePlayer(i) {
  const p = G.players[i];
  if (!p || !p.active) return false;
  if (activePlayers().length <= 1) { toast("至少保留一名玩家", "#ffd43b"); return false; }
  p.active = false; p.bagOpen = false;
  for (let k = G.pets.length - 1; k >= 0; k--) if (G.pets[k].owner === i) G.pets.splice(k, 1);
  burst(p.x, p.y, 30, 16, p.pal.ui, 220, 0.7, 5, "star", 200, true);
  addRing(p.x, p.y, 10, 90, 0.5, p.pal.ui);
  toast(p.name + " 离开冒险", p.pal.ui); sfx("leave");
  checkWipe();
  return true;
}
function addPlayerDynamic(padIdx) {
  const idx = G.players.findIndex(p => !p.active);
  if (idx < 0) { toast("已达最大玩家数 (4)", "#ffd43b"); return false; }
  if (padIdx !== undefined && padIdx >= 0 && !G.players.some(q => q.pad === padIdx)) G.players[idx].pad = padIdx;
  return joinPlayer(idx);
}
function removePlayerDynamic() {
  for (let i = MAX_PLAYERS - 1; i >= 0; i--) if (G.players[i].active) { leavePlayer(i); return; }
}

/** 暂停菜单项（由 hud 绘制、render 处理输入） */
function pauseItems() {
  const items = [{ t: "继续游戏", act: "resume", col: "#7dff7d" }];
  for (const p of G.players) if (p.active) items.push({ t: "移除 " + p.name + " · " + p.pal.name + (p.pad >= 0 ? " 🎮" : ""), act: "remove", i: p.idx, col: p.pal.ui });
  const free = G.players.findIndex(p => !p.active);
  if (free >= 0) items.push({ t: "添加玩家 P" + (free + 1) + " · " + PLAYER_PALS[free].name, act: "add", i: free, col: PLAYER_PALS[free].ui });
  items.push({ t: "操作说明", act: "help", col: "#cfd8ff" }, { t: "返回主菜单（进度已保存）", act: "menu", col: "#ff9a9a" });
  return items;
}
/** 执行暂停菜单动作；返回需要 render 层处理的动作名（resume/menu/help）或 null */
function pauseAction(it, padIdx) {
  sfx("ui");
  if (it.act === "remove") { leavePlayer(it.i); return null; }
  if (it.act === "add") {
    const p = G.players[it.i];
    if (padIdx !== undefined && padIdx >= 0 && !G.players.some(q => q.pad === padIdx)) p.pad = padIdx;
    joinPlayer(it.i);
    return null;
  }
  return it.act;
}

/** 为玩家分配手柄；在游戏中处理 Start 加入 */
function managePads() {
  for (const p of G.players) if (p.pad >= 0 && !PADS[p.pad]) p.pad = -1;
  for (let i = 0; i < PADS.length; i++) {
    if (!PADS[i]) continue;
    if (G.players.some(p => p.pad === i)) continue;
    const free = G.players.find(p => p.active && p.pad < 0);
    if (free) { free.pad = i; if (G.phase === "play") toast(free.name + " 手柄已连接", free.pal.ui); }
  }
  if (G.phase !== "play") return;
  for (let i = 0; i < PADS.length; i++) {
    const pd = PADS[i];
    if (!pd) continue;
    const owner = G.players.find(p => p.pad === i);
    if (!owner && (pd.startEdge || pd.aEdge)) {
      const idx = G.players.findIndex(p => !p.active);
      if (idx >= 0) { G.players[idx].pad = i; joinPlayer(idx); }
    }
  }
}

/** 汇总键盘 + 手柄输入，计算边沿触发的缓冲 */
function gatherInputs() {
  for (const p of G.players) {
    if (!p.active) continue;
    const kb = readKeyboard(p.idx), pad = p.pad >= 0 ? PADS[p.pad] : null;
    let mx = kb.mx, my = kb.my, ax = 0, ay = 0, hasAim = false, sprint = kb.sprint;
    if (pad) {
      if (Math.hypot(pad.mx, pad.my) > Math.hypot(mx, my)) { mx = pad.mx; my = pad.my; }
      ax = pad.ax; ay = pad.ay; hasAim = pad.hasAim;
      sprint = Math.max(sprint, pad.sprint);   // RT 线性扳机
    }
    const inp = { mx, my, ax, ay, hasAim, sprint, atk: kb.atk || !!(pad && pad.atk), jump: kb.jump || !!(pad && pad.jump), dash: kb.dash || !!(pad && pad.dash), roar: kb.roar || !!(pad && pad.roar), bag: kb.bag };
    if (inp.atk && !p.prev.atk) p.atkBuf = 0.14;
    if (inp.jump && !p.prev.jump) p.jumpBuf = 0.14;
    if (inp.dash && !p.prev.dash) p.dashBuf = 0.14;
    if (inp.roar && !p.prev.roar) p.roarBuf = 0.14;
    if ((inp.bag && !p.prev.bag) || (pad && pad.backEdge)) p.bagBuf = 0.14;
    p.prev = { atk: inp.atk, jump: inp.jump, dash: inp.dash, roar: inp.roar, bag: inp.bag };
    p.inp = inp;
  }
}

function healPlayer(p, amt, quiet) {
  const mx = pMaxHp(p), before = p.hp;
  p.hp = Math.min(mx, p.hp + amt);
  const got = Math.round(p.hp - before);
  if (got > 0 && !quiet) {
    addText(p.x, p.y, p.z + 80, "+" + got, "#7dff7d", 20);
    for (let i = 0; i < 5; i++) addPart({ x: p.x + rand(-14, 14), y: p.y + rand(-6, 6), z: p.z + rand(10, 40), vz: rand(50, 110), g: -20, life: 0.8, size: 9, col: "#ff6b8a", shape: "heart" });
  }
}
function giveXP(p, amt) {
  if (!p.active || p.dead) return;
  p.xp += amt;
  while (p.xp >= xpNeed(p.lvl)) {
    const oldTier = pTier(p);
    p.xp -= xpNeed(p.lvl); p.lvl++;
    p.hp = Math.min(pMaxHp(p), p.hp + pMaxHp(p) * 0.35);
    p.lvlFlash = 1.4;
    sfx("level");
    addText(p.x, p.y, p.z + 110, "LEVEL UP!  Lv." + p.lvl, "#ffe14d", 26, 1.6);
    addRing(p.x, p.y, 10, 130, 0.7, "#ffe14d", 8);
    burst(p.x, p.y, p.z + 40, 26, ["#ffe14d", "#fff", "#7dff7d"], 260, 1.0, 6, "star", 200, true);
    toast(p.name + " 升到 Lv." + p.lvl + "！最大生命 " + pMaxHp(p), p.pal.ui);
    if (pTier(p) !== oldTier) {
      p.tierFlash = 2.2;
      banner(p.name + " 进化为「" + TIER_NAMES[pTier(p)] + "」！", "体型更大 · 外观改变 · 撞击更重", p.pal.ui, 3);
      addRing(p.x, p.y, 10, 220, 1.0, p.pal.ui, 12); shake(8);
      burst(p.x, p.y, p.z + 40, 40, [p.pal.ui, "#fff", "#ffe14d"], 320, 1.2, 7, "star", 150, true);
    }
  }
}

function hurtPlayer(p, dmg, sx, sy, kb, o) {
  if (p.dead || p.invuln > 0 || p.dashT > 0 || G.phase !== "play") return false;
  o = o || {};
  dmg = dmg * (1 - pDef(p));
  if (p.shieldHp > 0) {
    const ab = Math.min(p.shieldHp, dmg); p.shieldHp -= ab; dmg -= ab;
    burst(p.x, p.y, p.z + 40, 6, "#ffe066", 160, 0.4, 4, "sq", 200, true);
    if (dmg <= 0) { p.invuln = 0.3; addText(p.x, p.y, p.z + 90, "格挡", "#ffe066", 16); return false; }
  }
  dmg = Math.max(1, Math.round(dmg));
  p.hp -= dmg; p.invuln = 0.7; p.hurtT = 0.35; p.sq = 0.8;
  const dx = p.x - sx, dy = p.y - sy, d = Math.hypot(dx, dy) || 1;
  p.kx += dx / d * (kb || 240); p.ky += dy / d * (kb || 240);
  if (p.atk && wkOf(p) !== "hammer") p.atk = null;
  addText(p.x, p.y, p.z + 84, "-" + dmg, "#ff5d5d", 22);
  burst(p.x, p.y, p.z + 36, 9, [p.pal.body, "#fff", "#ff6b6b"], 220, 0.5, 4, "sq", 700);
  sfx("hurt"); shake(7);
  if (p.pad >= 0) rumble(p.pad, 0.8, 0.5, 220);
  G.hitstop = Math.max(G.hitstop, 0.05);
  if (p.hp <= 0) { p.hp = 0; playerDie(p); }
  return true;
}
function playerDie(p) {
  p.dead = true; p.deadT = 0; p.revProg = 0; p.atk = null; p.flame = false; p.firing = false; p.vx = p.vy = 0; p.bagOpen = false; p.sprint = 0;
  sfx("die"); shake(10);
  burst(p.x, p.y, p.z + 40, 24, [p.pal.body, p.pal.belly, "#fff"], 280, 0.9, 6, "sq", 500);
  toast(p.name + " 倒下了！队友靠近恐龙蛋可以救回", "#ff8787");
  if (p.pad >= 0) rumble(p.pad, 1, 1, 500);
  checkWipe();
}
function revivePlayer(p, hpFrac, x, y) {
  p.dead = false; p.revProg = 0; p.hp = Math.max(1, pMaxHp(p) * hpFrac); p.hpGhost = p.hp; p.invuln = 2;
  if (x !== undefined) { p.x = x; p.y = y; p.z = terrainH(x, y) + 300; p.onGround = false; p.vz = 0; }
  sfx("revive"); addRing(p.x, p.y, 10, 120, 0.6, "#7dff7d", 8);
  burst(p.x, p.y, p.z + 40, 20, ["#7dff7d", "#fff", "#ffe14d"], 240, 0.9, 6, "star", 200, true);
  toast(p.name + " 复活了！", p.pal.ui);
}
function checkWipe() {
  const act = activePlayers();
  if (act.length && act.every(p => p.dead) && G.wipeT <= 0) G.wipeT = 3.2;
}

// =====================================================================
//  变身 / 背包
// =====================================================================
function transformPlayer(p, form) {
  const F = FORMS[form];
  p.form = form; p.formT = F.dur; p.chew = 0; p.formWeapon = F.weapon; p.atk = null; p.flame = false; p.gunHeat = 0; p.gunT = 0;
  healPlayer(p, pMaxHp(p) * 0.3, true);
  sfx("transform"); shake(12);
  if (p.pad >= 0) rumble(p.pad, 1, 0.6, 500);
  const W = WEAPON_DEF[F.weapon];
  banner(p.name + " 变身 · " + F.name + "！", (form === "mech" ? "钢铁之躯 · 高防御 · 撞击沉重" : "狂暴形态 · 吸血 · 攻击带毒") + " · 获得 " + W.name + "（按住攻击扫射）· 可延续到下一关", F.color, 3.5);
  addRing(p.x, p.y, 10, 200, 0.8, F.color, 12); addRing(p.x, p.y, 10, 120, 0.5, "#fff", 6);
  burst(p.x, p.y, p.z + 40, 40, [F.color, "#fff"], 320, 1.1, 7, "sq", 300, true);
  for (let i = 0; i < 18; i++) { const a = i / 18 * TAU; addPart({ x: p.x, y: p.y, z: p.z + 10, vx: Math.cos(a) * 260, vy: Math.sin(a) * 160, vz: 120, g: 300, life: 0.8, size: 6, col: F.color, shape: "sq", add: true }); }
}
function endForm(p) {
  const F = FORMS[p.form];
  p.form = ""; p.formT = 0; p.formWeapon = ""; p.firing = false; p.gunHeat = 0;
  const mx = pMaxHp(p); if (p.hp > mx) p.hp = mx;
  addText(p.x, p.y, p.z + 100, F.name + "结束", "#cfd8dc", 16, 1.2);
  burst(p.x, p.y, p.z + 40, 16, [F.color, "#fff"], 180, 0.6, 5, "circ", 100, true);
  sfx("leave");
}
function bagAdd(p, it) {
  if (p.bag.length >= BAG_CAP) return false;
  p.bag.push(it);
  return true;
}
function bagEquip(p, idx) {
  const it = p.bag[idx];
  if (!it) return;
  const cur = p.eq[it.slot];
  p.eq[it.slot] = it;
  if (cur) p.bag[idx] = cur; else p.bag.splice(idx, 1);
  p.bagSel = clamp(p.bagSel, 0, Math.max(0, p.bag.length - 1));
  sfx("equip");
  addText(p.x, p.y, p.z + 110, "装备 " + it.name, RARITY[it.rar].color, 18, 1.3);
  addRing(p.x, p.y, 8, 70, 0.4, RARITY[it.rar].color, 5);
}
function bagEat(p, idx) {
  const it = p.bag[idx];
  if (!it) return;
  p.bag.splice(idx, 1);
  p.bagSel = clamp(p.bagSel, 0, Math.max(0, p.bag.length - 1));
  const xp = 6 + it.rar * 10 + it.ilvl;
  giveXP(p, xp); p.chew = 0.6; sfx("eat");
  addText(p.x, p.y, p.z + 110, "吃掉 " + it.name + " +" + xp + "XP", "#cfd8dc", 15, 1.1);
}
/** 丢弃背包物品：掉在脚边朝向前方，短时间内自己不会再捡起（队友可以捡） */
function bagDrop(p, idx) {
  const it = p.bag[idx];
  if (!it) return;
  p.bag.splice(idx, 1);
  p.bagSel = clamp(p.bagSel, 0, Math.max(0, p.bag.length - 1));
  G.pickups.push({
    kind: "item", data: it, x: p.x + p.aimx * 20, y: p.y + p.aimy * 14, z: p.z + 30, vx: p.aimx * 220 + rand(-30, 30), vy: p.aimy * 160 + rand(-20, 20), vz: 300,
    t: 0, delay: 0.6, life: 90, spin: rand(TAU), mag: null, gz: terrainH(p.x, p.y), ignore: p, ignoreT: 3,
  });
  sfx("leave");
  addText(p.x, p.y, p.z + 110, "丢弃 " + it.name, "#cfd8dc", 15, 1.1);
}
/** 背包打开时的导航 / 操作（消耗该玩家本帧输入） */
function updateBagInput(p, dt) {
  const inp = p.inp;
  p.navCD -= dt;
  const n = p.bag.length;
  if (n > 0) {
    let dx = 0, dy = 0;
    if (inp.mx > 0.6) dx = 1; else if (inp.mx < -0.6) dx = -1;
    if (inp.my > 0.6) dy = 1; else if (inp.my < -0.6) dy = -1;
    if (!dx && !dy) p.navCD = 0;
    else if (p.navCD <= 0) {
      p.navCD = 0.2;
      let c = p.bagSel % 5, r = Math.floor(p.bagSel / 5);
      c = (c + dx + 5) % 5; r = (r + dy + 2) % 2;
      let s = r * 5 + c;
      if (s >= n) s = dy ? (r === 0 ? Math.min(n - 1, c) : Math.min(n - 1, c)) : (dx > 0 ? r * 5 : Math.min(n - 1, r * 5 + 4));
      p.bagSel = clamp(s, 0, n - 1); sfx("ui");
    }
  }
  if (p.atkBuf > 0 || p.jumpBuf > 0) { p.atkBuf = p.jumpBuf = 0; bagEquip(p, p.bagSel); }
  else if (p.roarBuf > 0) { p.roarBuf = 0; bagEat(p, p.bagSel); }
  else if (p.dashBuf > 0) { p.dashBuf = 0; bagDrop(p, p.bagSel); }
  else if (p.bagBuf > 0) { p.bagBuf = 0; p.bagOpen = false; sfx("ui"); }
}

// =====================================================================
//  战斗：形状判定 / 可破坏物 / 建筑 / 对敌伤害 / 击杀
// =====================================================================
function inShape(s, x, y, r) {
  const dx = x - s.x, dy = y - s.y, d = Math.hypot(dx, dy);
  if (s.kind === "circle") return d < s.r + r;
  if (d > s.range + r) return false;
  if (d < r + 10) return true;
  const diff = Math.abs(angDiff(Math.atan2(dy, dx), s.ang));
  return diff < s.arc / 2 + Math.atan2(r, d);
}

const WALL_DEBRIS = { stone: ["#a8adb5", "#8d939c", "#6b7079"], dark: ["#5b5f6e", "#484c59", "#30333c"], wood: ["#c58a4e", "#a8703a", "#70451f"], ruin: ["#b8a98a", "#9b8d70", "#6e634c"] };
function spawnDebris(x, y, z, n, cols, spd) {
  for (let i = 0; i < n; i++) G.debris.push({ x, y, z, vx: rand(-spd, spd), vy: rand(-spd * 0.6, spd * 0.6), vz: rand(spd * 0.8, spd * 2.2), life: rand(0.8, 1.5), col: pick(cols), s: rand(4, 10), r: rand(TAU), vr: rand(-8, 8), floor: terrainH(x, y) });
}
/** 对可破坏物造成伤害（墙体多血量） */
function damageObj(o, n, by) {
  if (o.dead || !o.breakable) return;
  o.hp = (o.hp === undefined ? 1 : o.hp) - n;
  if (o.hp <= 0) { breakObj(o, by); return; }
  const cols = o.type === "wall" ? WALL_DEBRIS[o.wkind] : ["#e8b673", "#c08540"];
  spawnDebris(o.x, o.y, o.gz + 30, 4, cols, 120);
  sfx("hit");
}
function breakObj(o, byPlayer) {
  if (o.dead) return;
  o.dead = true;
  if (o.id) world.broken.add(o.id);
  markDirty(o);
  sfx("brk");
  const x = o.x, y = o.y, gz = o.gz || 0;
  const L = enemyLevel(x, y);
  if (o.type === "wall") {
    spawnDebris(x, y, gz + 24, 14, WALL_DEBRIS[o.wkind], 170);
    dust(x, y, 8, 110, null, gz);
    shake(3);
    const b = o.bld;
    if (Math.random() < 0.35) for (let i = 0, n = randi(1, 2); i < n; i++) dropPickup("coin", x, y, null, gz);
    if (b && b.food && Math.random() < 0.4) dropPickup("food", x, y, pick(b.food), gz);
    else if (Math.random() < 0.1) dropPickup("food", x, y, pick(["apple", "bread"]), gz);
    if (Math.random() < 0.04) dropPickup("item", x, y, makeItem(pick(["weapon", "helmet", "armor", "charm"]), L, 4), gz);
    if (Math.random() < 0.02) dropPickup("xpgem", x, y, 1, gz);
    if (b) { b.alive--; if (!b.collapsed && b.alive <= Math.ceil(b.total * 0.42)) collapseBuilding(b, byPlayer); }
    return;
  }
  if (o.type === "counter") {
    spawnDebris(x, y, gz + 20, 10, ["#9a6a3a", "#d9a660", "#7a4e26"], 150);
    const foods = o.food || ["bread"];
    for (let i = 0; i < 2; i++) dropPickup("food", x, y, pick(foods), gz);
    for (let i = 0, n = randi(1, 3); i < n; i++) dropPickup("coin", x, y, null, gz);
    if (Math.random() < 0.15) dropPickup("item", x, y, makeItem(pick(["weapon", "helmet", "armor", "charm"]), L, 6), gz);
    if (Math.random() < 0.1) dropPickup("buff", x, y, pick(Object.keys(BUFFS)), gz);
    return;
  }
  const cols = o.type === "crate" ? ["#e8b673", "#c08540", "#8d5d26"] : ["#b5703a", "#cf8a4c", "#6b7280"];
  spawnDebris(x, y, gz + 20, 12, cols, 160);
  dust(x, y, 6, 90, null, gz);
  if (Math.random() < 0.65) for (let i = 0, n = randi(1, 3); i < n; i++) dropPickup("coin", x, y, null, gz);
  if (Math.random() < 0.2) dropPickup("food", x, y, pick(["apple", "apple", "bread", "cookie"]), gz);
  if (Math.random() < 0.05) dropPickup("item", x, y, makeItem(pick(["weapon", "helmet", "armor", "charm"]), L, 0), gz);
  if (Math.random() < 0.025) dropPickup("buff", x, y, pick(Object.keys(BUFFS)), gz);
  if (Math.random() < 0.012) dropPickup("egg", x, y, pick(PET_KINDS), gz);
}
/** 建筑坍塌：剩余墙体全部倒下，屋顶消失，宝物四溅，范围内的单位受伤 */
function collapseBuilding(b, byPlayer) {
  if (b.collapsed) return;
  b.collapsed = true; G.run.blds++;
  sfx("collapse"); shake(18); G.hitstop = Math.max(G.hitstop, 0.08);
  const L = enemyLevel(b.x, b.y), gz = b.gz;
  for (const o of b.segs) {
    if (o.dead) continue;
    o.dead = true; markDirty(o);
    spawnDebris(o.x, o.y, gz + 30, 5, WALL_DEBRIS[o.wkind], 140);
  }
  // 室内物品一并掉落
  eachStatic(b.x, b.y, Math.max(b.fw, b.fd), o => {
    if (o.bld !== b || o.dead) return;
    if (o.type === "counter") breakObj(o, byPlayer);
    else if (o.type === "chest") openChest(o, byPlayer);
  });
  // 屋顶碎片 + 尘土
  for (let i = 0; i < 26; i++) spawnDebris(b.x + rand(-b.fw / 2, b.fw / 2), b.y + rand(-b.fd / 2, b.fd / 2), gz + b.wallH + 20, 1, b.roof === "pitch" ? ["#b5453a", "#8d939c"] : ["#6b4a2b", "#8a5f36", "#4d5261"], 100);
  for (let i = 0; i < 4; i++) dust(b.x + rand(-b.fw / 2, b.fw / 2), b.y + rand(-b.fd / 2, b.fd / 2), 8, 200, "rgba(220,210,190,.8)", gz);
  addRing(b.x, b.y, 20, Math.max(b.fw, b.fd) * 1.2, 0.7, "#ffd9a0", 12, gz);
  // 宝物
  for (let i = 0; i < 2; i++) dropPickup("item", b.x, b.y, makeItem(pick(["weapon", "helmet", "armor", "charm", "weapon"]), L, 18), gz + 40);
  for (let i = 0, n = randi(8, 14); i < n; i++) dropPickup("coin", b.x + rand(-40, 40), b.y + rand(-30, 30), null, gz + 40);
  dropPickup("food", b.x, b.y, b.food ? pick(b.food) : pickFood(0.4), gz + 40);
  dropPickup("food", b.x, b.y, b.food ? pick(b.food) : pickFood(0.4), gz + 40);
  if (Math.random() < 0.35) dropPickup("buff", b.x, b.y, pick(Object.keys(BUFFS)), gz + 40);
  if (Math.random() < 0.3) dropPickup("xpgem", b.x, b.y, randi(1, 2), gz + 40);
  if (Math.random() < 0.15 + G.level * 0.01) dropPickup("form", b.x, b.y, pick(["mech", "mutant"]), gz + 40);
  if (Math.random() < 0.2) dropPickup("egg", b.x, b.y, pick(PET_KINDS), gz + 40);
  // 范围伤害
  for (const e of G.enemies) {
    if (e.dead || !insideBld(b, e.x, e.y, 26)) continue;
    damageEnemy(e, e.maxhp * 0.4 + 20, { dx: 0, dy: 0, kb: 0, owner: byPlayer || null, heavy: true });
    if (!e.dead && !SPECIES[e.sp].boss) knockDown(e, 300, Math.random() < 0.5 ? 1 : -1);
  }
  for (const p of livePlayers()) if (insideBld(b, p.x, p.y, 20)) { hurtPlayer(p, 12, b.x, b.y, 320); addText(p.x, p.y, p.z + 110, "被砸到了！", "#ff9f43", 18); }
  toast((byPlayer ? byPlayer.name + " 拆毁了 " : "") + b.name + "！宝物四溅", "#ffd43b");
  addText(b.x, b.y, gz + 120, "建筑倒塌！", "#ffd43b", 30, 1.6);
}
function hitBreakables(shape, owner, dmgN) {
  const cx = shape.x, cy = shape.y, rng = (shape.range || shape.r || 100) + 40;
  eachStatic(cx, cy, rng, o => {
    if (!o.breakable || o.dead) return;
    if (inShape(shape, o.x, o.y, o.r)) damageObj(o, dmgN || 1, owner);
  });
}

/**
 * 对敌人造成伤害。o：dx/dy 方向、kb 击退、crit 暴击、heavy 重击、stun 眩晕、owner 归属玩家、
 * byPet 来自宠物、noPoison 不触发变异毒、noStagger 不硬直、noStop 不触发顿帧（机枪连射）、small 小字伤害数字
 */
function damageEnemy(e, dmg, o) {
  if (e.dead || e.spawnT > 0) return false;
  o = o || {};
  const S = SPECIES[e.sp];
  if (e.down > 0) dmg *= 1.4;   // 倒地追击
  if (e.mech) dmg *= 0.75;      // 机甲装甲减伤
  dmg = Math.max(1, Math.round(dmg));
  e.hp -= dmg; e.hurt = 1;
  const owner = o.owner || null;
  if (owner) {
    e.lastHit = owner; owner.dmgDealt += dmg;
    owner.roarMeter = Math.min(100, owner.roarMeter + dmg * 0.1 + 0.6);
    if (!o.byPet) {
      const vamp = pVamp(owner);
      if (vamp > 0) healPlayer(owner, dmg * vamp, true);
      if (owner.form === "mutant" && !o.noPoison) { if (!e.burn || e.burn < 1) e.burn = 2.4; e.burnOwner = owner; e.burnCol = "#39ff7a"; }
      if (o.crit && !o.noStop) owner.critT = Math.max(owner.critT, 0.45);   // 仰头暴击动作
    }
  }
  if (o.byPet) e.lastHitPet = o.byPet;
  const dx = o.dx || 0, dy = o.dy || 0, kb = (o.kb || 0) / S.kbRes;
  e.kx += dx * kb; e.ky += dy * kb;
  if (S.light && !o.noStagger && e.down <= 0) {
    e.stun = Math.max(e.stun, 0.22);
    if (e.state === "wind") { setState(e, "chase", 0); e.atkCD = Math.max(e.atkCD, 0.7); }
  }
  if (o.stun && !S.boss && e.down <= 0) { e.stun = Math.max(e.stun, o.stun); if (e.state !== "idle") setState(e, "chase", 0); }
  addText(e.x + rand(-8, 8), e.y, e.z + 60 * e.scale, o.crit ? dmg + "!" : "" + dmg, o.crit ? "#ffd43b" : "#fff", o.small ? (o.crit ? 17 : 13) : (o.crit ? 28 : 18), o.small ? 0.5 : (o.crit ? 1.0 : 0.8));
  burst(e.x, e.y, e.z + 30 * e.scale, o.small ? 3 : o.crit ? 12 : 6, [enemySkin(e.sp, e.mech).body, "#fff", "#ffd43b"], 230, 0.45, 4, "sq", 700);
  sfx(o.crit ? "crit" : "hit");
  if ((o.crit || o.heavy) && !o.noStop) { G.hitstop = Math.max(G.hitstop, o.heavy ? 0.07 : 0.05); shake(o.heavy ? 8 : 4); }
  if (owner && owner.pad >= 0 && (o.crit || o.heavy) && !o.noStop) rumble(owner.pad, 0.5, 0.7, 120);
  if (S.boss && !e.enraged && e.hp < e.maxhp * 0.4) {
    e.enraged = true;
    if (e === G.boss) { banner(S.name + "暴怒了！", "攻击更凶猛", "#ff6b6b", 2.5); sfx("bossRoar"); shake(14); }
  }
  if (e.hp <= 0) killEnemy(e, owner);
  return true;
}
function killEnemy(e, killer) {
  if (e.dead) return;
  e.dead = true;
  const S = SPECIES[e.sp], skin = enemySkin(e.sp, e.mech), bossLoot = e === G.boss, big = !!S.boss;
  G.kills++; G.levelKills++; G.run.kills++;
  G.combo.n++; G.combo.t = 3;
  burst(e.x, e.y, e.z + 30 * e.scale, big ? 48 : 22, [skin.body, skin.dark, "#fff", skin.belly], big ? 420 : 300, 0.8, big ? 9 : 6, "sq", 800);
  burst(e.x, e.y, e.z + 30, 6, "#fff", 180, 0.6, 5, "star", 100, true);
  addRing(e.x, e.y, 6, 70 * e.scale, 0.35, "#fff", 5, e.z);
  sfx("smash"); shake(big ? 20 : 3);
  const xp = Math.round(S.xp * (1 + 0.14 * (e.lvl - 1)) * (e.elite ? 2.2 : 1) * (e.mech && !S.mech ? 1.5 : 1));
  const lv = livePlayers();
  for (const p of lv) giveXP(p, p === killer ? xp : Math.round(xp * 0.5));
  if (killer) { killer.kills++; killer.score += xp * 5; killer.roarMeter = Math.min(100, killer.roarMeter + 6); }
  // 宠物经验：最后一击的宠物多拿，其余在场宠物分一点
  if (e.lastHitPet && e.lastHitPet.down <= 0) petXP(e.lastHitPet, Math.round(xp * 0.8));
  for (const pt of G.pets) { const o = G.players[pt.owner]; if (pt !== e.lastHitPet && pt.down <= 0 && o && o.active && !o.dead) petXP(pt, Math.max(1, Math.round(xp * 0.35))); }
  // 掉落
  const gz = terrainH(e.x, e.y);
  const gems = Math.round(S.gems * (e.elite ? 2 : 1) * (1 + 0.1 * (e.lvl - 1)));
  for (let i = 0; i < gems; i++) dropPickup("coin", e.x, e.y, null, gz);
  const luck = e.lvl + (e.elite ? 18 : 0) + (big ? 45 : 0) + (e.mech ? 10 : 0);
  if (Math.random() < (big ? 1 : e.elite ? 0.4 : 0.15 * (S.light ? 0.6 : 1.1))) dropPickup("food", e.x, e.y, pickFood(big ? 0.6 : 0), gz);
  if (bossLoot) { dropPickup("food", e.x, e.y, "meat", gz); dropPickup("food", e.x, e.y, "goldApple", gz); }
  const itemChance = S.itemChance !== undefined ? S.itemChance : e.elite ? 0.9 : ({ compy: 0.03, raptor: 0.08, trike: 0.15, spitter: 0.1, ankylo: 0.24, stego: 0.26, pachy: 0.12, carno: 0.28, ptera: 0.14 }[e.sp] || 0.12) * (e.mech ? 1.6 : 1);
  const nItems = bossLoot ? 3 : big ? 2 : (Math.random() < itemChance ? 1 : 0);
  for (let i = 0; i < nItems; i++) dropPickup("item", e.x, e.y, makeItem(pick(["weapon", "helmet", "armor", "charm", "weapon", "armor", "helmet"]), e.lvl, luck), gz);
  if (Math.random() < (e.elite ? 0.3 : 0.05)) dropPickup("buff", e.x, e.y, pick(Object.keys(BUFFS)), gz);
  if (Math.random() < (big ? 1 : e.elite ? 0.25 : 0.03)) dropPickup("xpgem", e.x, e.y, big ? 3 : e.elite ? randi(1, 2) : 1, gz);
  if (Math.random() < (bossLoot ? 1 : big ? 0.5 : e.elite ? 0.08 : 0.008)) dropPickup("form", e.x, e.y, pick(["mech", "mutant"]), gz);
  if (Math.random() < (bossLoot ? 1 : big ? 0.4 : e.elite || e.mech ? 0.12 : 0.012)) dropPickup("egg", e.x, e.y, pick(PET_KINDS), gz);
  if (bossLoot) {
    G.boss = null; G.bossCount++; G.bossDone = true;
    banner("击败" + S.name + "！", "战利品已掉落", "#7dff7d", 3.5); sfx("level");
    for (const p of lv) addRing(p.x, p.y, 10, 160, 0.8, "#ffd43b", 8);
  } else if (big) toast("巨兽 " + S.name + " 被击倒！", "#ffd43b");
}
function pickFood(luck) {
  const r = Math.random() - luck * 0.2;
  return r < 0.4 ? "apple" : r < 0.55 ? "cookie" : r < 0.78 ? "bread" : r < 0.9 ? "hotdog" : r < 0.97 ? "meat" : "goldApple";
}

// =====================================================================
//  撞击物理：高速奔跑撞击敌人
// =====================================================================
function knockDown(e, v, dir) {
  if (SPECIES[e.sp].boss) return;
  e.down = e.downMax = clamp(0.9 + v / 500, 1.0, 2.4); e.downT = 0;
  e.tumble = v > 480 ? 2 : 1; e.downDir = dir || (Math.random() < 0.5 ? 1 : -1);
  e.vz = Math.max(e.vz, 160 + v * 0.5); e.airMove = false;
  e.state = "down"; e.shape = null; e.hitSet = null; e.stun = 0;
  sfx("fall");
  addText(e.x, e.y, e.z + 80 * e.scale, "摔倒！", "#ffe14d", 20, 1);
}
function tryRam(p, e, nx, ny) {
  if (p.dashT > 0 || p.ramCD > 0 || e.ramCD > 0 || e.dead || p.dead || e.spawnT > 0) return;
  const vx = p.vx + p.kx, vy = p.vy + p.ky, v = vx * nx + vy * ny;   // 沿法线的接近速度
  if (v < RAM_MIN) return;
  const mp = pMass(p), me = eMass(e), S = SPECIES[e.sp], rest = 0.55;
  const vp2 = (mp - rest * me) / (mp + me) * v;     // 玩家撞后沿法线速度（撞到重物为负 → 反弹）
  const ve2 = (1 + rest) * mp / (mp + me) * v;      // 敌人获得的速度
  p.vx -= v * nx; p.vy -= v * ny; p.kx += vp2 * nx; p.ky += vp2 * ny;
  const k = v / RAM_MIN;
  const dmg = pDmgBase(p) * (0.7 + 0.5 * mp) * k * k;
  e.ramCD = 0.45; p.ramCD = 0.22;
  const heavy = me > mp * 1.8;
  const cx = (p.x + e.x) / 2, cy = (p.y + e.y) / 2, cz = p.z + 30;
  damageEnemy(e, dmg, { dx: nx, dy: ny, kb: 0, owner: p, heavy: true, noStagger: heavy });
  if (!e.dead) {
    e.kx += ve2 * nx; e.ky += ve2 * ny;
    if (!S.boss && ve2 > 230) knockDown(e, ve2, Math.sign(nx * (p.vy) - ny * (p.vx)) || 1);
    else if (!S.boss) { e.stun = Math.max(e.stun, 0.35); if (e.state === "wind") setState(e, "chase", 0); }
    else { e.kx += ve2 * nx * 0.5; e.ky += ve2 * ny * 0.5; }
  }
  if (heavy) { p.stagger = Math.max(p.stagger, 0.5); p.sq = 0.7; addText(p.x, p.y, p.z + 110, "撞到硬茬！", "#ffb02e", 17, 1); }
  else p.sq = 0.86;
  addText(cx, cy, cz + 40, "撞击！", "#ffd43b", 24, 0.9);
  addRing(cx, cy, 8, 90 + k * 30, 0.4, "#fff", 8, terrainH(cx, cy));
  burst(cx, cy, cz, 14, ["#fff", "#ffd43b", "#ffb02e"], 300, 0.5, 5, "star", 300, true);
  dust(cx, cy, 8, 160);
  shake(6 + k * 4); G.hitstop = Math.max(G.hitstop, 0.06);
  sfx("ram");
  if (p.pad >= 0) rumble(p.pad, 0.9, 0.6, 180);
}
/** 实体之间的硬分离（玩家 / 敌人 / 宠物 不互相穿模）+ 撞击检测。k：0 玩家 1 敌人 2 宠物 */
function separateEntities() {
  const list = [];
  for (const p of livePlayers()) list.push({ o: p, r: pRad(p), m: pMass(p), h: 56 * pScale(p), k: 0 });
  for (const e of G.enemies) if (!e.dead && e.spawnT <= 0) list.push({ o: e, r: eRad(e) * 0.92, m: eMass(e), h: 50 * e.scale + (SPECIES[e.sp].boss ? 60 : 0), k: 1 });
  for (const pt of G.pets) if (pt.down <= 0) list.push({ o: pt, r: petRad(pt), m: 0.5, h: 36, k: 2 });
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const A = list[i], B = list[j], a = A.o, b = B.o;
    if ((A.k === 0 && B.k === 2) || (A.k === 2 && B.k === 0)) continue;   // 宠物不挤主人
    const dz = a.z - b.z;
    if (dz > B.h * 0.85 || -dz > A.h * 0.85) continue;    // 一方在另一方头顶上方（跳跃 / 飞行）：允许越过
    let dx = b.x - a.x, dy = b.y - a.y, m = A.r + B.r, d2 = dx * dx + dy * dy;
    if (d2 >= m * m) continue;
    if (d2 < 1e-4) { dx = rand(-1, 1); dy = rand(-1, 1); d2 = dx * dx + dy * dy; }
    const d = Math.sqrt(d2), nx = dx / d, ny = dy / d, pen = m - d;
    const wa = B.m / (A.m + B.m), wb = A.m / (A.m + B.m);
    a.x -= nx * pen * wa; a.y -= ny * pen * wa; b.x += nx * pen * wb; b.y += ny * pen * wb;
    if (A.k === 0 && B.k === 1) tryRam(a, b, nx, ny);
    else if (B.k === 0 && A.k === 1) tryRam(b, a, -nx, -ny);
  }
}

// =====================================================================
//  掉落物
// =====================================================================
function dropPickup(kind, x, y, data, z0) {
  const a = rand(TAU), s = rand(60, 190), gz = z0 === undefined ? terrainH(x, y) : z0;
  G.pickups.push({
    kind, data, x, y, z: gz + rand(10, 30), vx: Math.cos(a) * s, vy: Math.sin(a) * s * 0.7, vz: rand(260, 480), t: 0, delay: kind === "coin" ? 0.35 : 0.55,
    life: kind === "item" ? 90 : kind === "coin" ? 35 : kind === "form" || kind === "xpgem" || kind === "egg" ? 120 : 50, spin: rand(TAU), mag: null, gz,
  });
}
function updatePickups(dt) {
  const live = livePlayers();
  for (let i = G.pickups.length - 1; i >= 0; i--) {
    const pk = G.pickups[i];
    pk.t += dt; pk.life -= dt; pk.spin += dt * 4;
    pk.gz = terrainH(pk.x, pk.y);
    if (pk.gz >= 120) { pk.vx = -pk.vx * 0.5; pk.vy = -pk.vy * 0.5; pk.x += pk.vx * dt * 2; pk.y += pk.vy * dt * 2; pk.gz = terrainH(pk.x, pk.y); }
    if (pk.z > pk.gz || pk.vz !== 0) {
      pk.vz -= 1300 * dt; pk.z += pk.vz * dt;
      pk.x += pk.vx * dt; pk.y += pk.vy * dt;
      const fr = Math.exp(-2.2 * dt); pk.vx *= fr; pk.vy *= fr;
      if (pk.z <= pk.gz) { pk.z = pk.gz; if (pk.vz < -170) pk.vz = -pk.vz * 0.42; else pk.vz = 0; }
    }
    if (pk.z < pk.gz) pk.z = pk.gz;
    clampArena(pk, 10);
    if (pk.life <= 0) { G.pickups.splice(i, 1); continue; }
    if (pk.t < pk.delay) continue;
    let taken = false;
    for (const p of live) {
      if (pk.ignore === p && pk.t < pk.ignoreT) continue;   // 刚丢弃的物品：自己暂时不捡
      const d = dist(pk.x, pk.y, p.x, p.y);
      const mag = pMagnet(p);
      const pull = (sp) => { pk.x += (p.x - pk.x) / (d || 1) * sp * dt; pk.y += (p.y - pk.y) / (d || 1) * sp * dt; };
      if (pk.kind === "coin") {
        if (d < mag) { pull(380 + (mag - d) * 3); pk.z = Math.max(pk.gz, pk.z - 40 * dt); pk.vz = 0; }
        if (d < 30) { p.gems++; p.score += 10; sfx("coin"); addPart({ x: pk.x, y: pk.y, z: pk.z + 20, vz: 60, g: -30, life: 0.35, size: 8, col: "#7dffb0", shape: "star", add: true }); taken = true; }
      } else if (pk.kind === "food") {
        const f = FOODS[pk.data];
        const need = p.hp < pMaxHp(p) - 0.5 || !!f.buff;
        if (need && d < 46) {
          healPlayer(p, pMaxHp(p) * f.heal);
          if (pk.data === "goldApple") { p.shieldHp = 40 + p.lvl * 8; p.buffs.shield = 15; }
          if (f.buff) { p.buffs[f.buff] = Math.max(p.buffs[f.buff], 8); addText(p.x, p.y, p.z + 130, BUFFS[f.buff].name + " +8s", BUFFS[f.buff].color, 15); }
          sfx("eat"); sfx("heal"); p.chew = 0.5; addText(p.x, p.y, p.z + 110, f.name + "！", "#ffe9a8", 17); taken = true;
        }
        else if (need && d < mag * 0.6) pull(200);
      } else if (pk.kind === "item") {
        if (d < 50) { eatItem(p, pk.data); taken = true; }
      } else if (pk.kind === "buff") {
        if (d < 46) { applyBuff(p, pk.data); taken = true; }
      } else if (pk.kind === "xpgem") {
        if (d < mag) pull(260);
        if (d < 40) {
          const xp = Math.ceil(xpNeed(p.lvl) * [0.4, 0.75, 1.0][pk.data - 1]);
          giveXP(p, xp); sfx("gem"); p.chew = 0.4;
          addText(p.x, p.y, p.z + 120, "经验宝石 +" + xp + "XP", ["#ffe14d", "#ffb02e", "#ff6bd6"][pk.data - 1], 20, 1.3);
          burst(pk.x, pk.y, pk.z + 10, 14, ["#ffe14d", "#fff"], 200, 0.6, 5, "star", 100, true);
          taken = true;
        }
      } else if (pk.kind === "form") {
        if (d < 50) { transformPlayer(p, pk.data); taken = true; }
      } else if (pk.kind === "egg") {
        if (d < 50) { takeEgg(p, pk.data); taken = true; }
      }
      if (taken) break;
    }
    if (taken) G.pickups.splice(i, 1);
  }
}
function applyBuff(p, kind) {
  const b = BUFFS[kind];
  if (kind === "shield") { p.shieldHp = 50 + p.lvl * 8; p.buffs.shield = 20; }
  else p.buffs[kind] = 14;
  sfx("equip"); p.chew = 0.4;
  addText(p.x, p.y, p.z + 110, b.name + "！", b.color, 20);
  addRing(p.x, p.y, 8, 80, 0.5, b.color, 6);
}
/** 捡到装备：更强的自动穿上（旧的进背包），否则进背包；背包满了就吃掉换经验 */
function eatItem(p, it) {
  p.chew = 0.7; sfx("eat"); G.run.items++;
  const cur = p.eq[it.slot];
  const col = RARITY[it.rar].color;
  if (!cur || it.score >= cur.score) {
    p.eq[it.slot] = it;
    const mx = pMaxHp(p); p.hp = Math.min(mx, p.hp + mx * 0.06);
    sfx("equip");
    addText(p.x, p.y, p.z + 120, "装备 " + it.name, col, 20, 1.5);
    addText(p.x, p.y + 4, p.z + 100, it.desc, "#fff", 15, 1.5);
    addRing(p.x, p.y, 8, 90, 0.55, col, 7);
    burst(p.x, p.y, p.z + 40, 16, [col, "#fff"], 230, 0.8, 5, "star", 180, true);
    if (it.rar >= 2) toast(p.name + " 获得 " + it.name + "！", col);
    if (it.slot === "charm" && it.kind === "vital") p.hp = Math.min(pMaxHp(p), p.hp + it.val);
    if (cur && !bagAdd(p, cur)) addText(p.x, p.y, p.z + 80, "背包已满，旧装备丢弃", "#cfd8dc", 13, 1.2);
    else if (cur) addText(p.x, p.y, p.z + 80, "旧装备放入背包", "#cfd8dc", 13, 1.2);
  } else if (bagAdd(p, it)) {
    addText(p.x, p.y, p.z + 120, it.name + " 放入背包 (" + p.bag.length + "/" + BAG_CAP + ")", col, 16, 1.3);
    burst(p.x, p.y, p.z + 40, 8, col, 160, 0.5, 4, "sq", 400);
  } else {
    const xp = 6 + it.rar * 10 + it.ilvl;
    giveXP(p, xp);
    addText(p.x, p.y, p.z + 120, "背包已满 · 吃掉 " + it.name + " +" + xp + "XP", "#cfd8dc", 15, 1.1);
    burst(p.x, p.y, p.z + 40, 8, col, 160, 0.5, 4, "sq", 400);
  }
}
/** 捡到召唤蛋：孵出小恐龙（最多 3 只）；已满则全体小恐龙升级 */
function takeEgg(p, sp) {
  const mine = petsOf(p), D = PET_DEF[sp];
  p.chew = 0.5; sfx("egg");
  if (mine.length < MAX_PETS) {
    spawnPet(p.idx, sp, 1, 0);
    toast(p.name + " 孵出了 " + D.name + "！（" + (mine.length + 1) + "/" + MAX_PETS + "）小恐龙会自动战斗并升级", p.pal.ui);
    addText(p.x, p.y, p.z + 120, "召唤 " + D.name + "！", "#ffe9a8", 20, 1.5);
  } else {
    for (const pt of mine) petXP(pt, petXpNeed(pt.lvl) - pt.xp);
    addText(p.x, p.y, p.z + 120, "小恐龙已满 · 全体升级！", "#ffd43b", 18, 1.4);
  }
  addRing(p.x, p.y, 8, 100, 0.6, "#ffe9a8", 7);
  burst(p.x, p.y, p.z + 30, 20, ["#fff6e4", p.pal.ui, "#ffe9a8"], 220, 0.8, 5, "star", 200, true);
}
function openChest(o, p) {
  if (o.dead) return;
  o.dead = true; world.broken.add(o.id);
  sfx("chest"); shake(5);
  const L = enemyLevel(o.x, o.y), gz = o.gz || 0;
  burst(o.x, o.y, gz + 30, 30, ["#ffd43b", "#fff", "#ff9f1c"], 300, 1, 6, "star", 400, true);
  addRing(o.x, o.y, 10, 120, 0.6, "#ffd43b", 8, gz);
  const n = 1 + (Math.random() < 0.4 ? 1 : 0);
  for (let i = 0; i < n; i++) dropPickup("item", o.x, o.y, makeItem(pick(["weapon", "helmet", "armor", "charm", "weapon", "armor"]), L, 14), gz);
  for (let i = 0, k = randi(4, 8); i < k; i++) dropPickup("coin", o.x, o.y, null, gz);
  dropPickup("food", o.x, o.y, pickFood(0.3), gz);
  if (Math.random() < 0.4) dropPickup("buff", o.x, o.y, pick(Object.keys(BUFFS)), gz);
  if (Math.random() < 0.45) dropPickup("xpgem", o.x, o.y, randi(1, 2), gz);
  if (Math.random() < 0.1) dropPickup("form", o.x, o.y, pick(["mech", "mutant"]), gz);
  if (Math.random() < 0.12) dropPickup("egg", o.x, o.y, pick(PET_KINDS), gz);
  if (p) toast(p.name + " 打开了宝箱！", "#ffd43b");
}

// =====================================================================
//  玩家更新：移动 / 冲刺 / 二段跳 / 翻滚 / 攻击 / 枪械 / 喷火 / 咆哮
// =====================================================================
function aimAssist(p, range) {
  const base = Math.atan2(p.aimy, p.aimx);
  let best = null, bs = 1e9;
  for (const e of G.enemies) {
    if (e.dead || e.spawnT > 0) continue;
    if (e.z - p.z > 95) continue;   // 够不着的飞行目标不吸附
    const dx = e.x - p.x, dy = e.y - p.y, d = Math.hypot(dx, dy);
    if (d > range * 1.4 + eRad(e)) continue;
    const a = Math.atan2(dy, dx), diff = Math.abs(angDiff(a, base));
    if (diff > 0.9) continue;
    const sc = diff * 120 + d * 0.3;
    if (sc < bs) { bs = sc; best = a; }
  }
  return best;
}
function startAttack(p) {
  const kind = wkOf(p), W = WEAPON_DEF[kind];
  const a = aimAssist(p, W.range);
  if (a !== null) { p.aimx = Math.cos(a); p.aimy = Math.sin(a); if (Math.abs(p.aimx) > 0.25) p.face = sgn(p.aimx); }
  if (kind === "fire") {
    p.flame = true; p.flameT = 0;
    return;
  }
  p.combo = p.comboT > 0 ? (p.combo + 1) % 3 : 0;
  p.comboT = 0.75;
  const finisher = p.combo === 2;
  // 第三击（终结技）：动作更长、更晚命中，咬击先仰头再猛扑
  p.atk = { t: 0, dur: W.dur * (finisher ? 1.45 : 1), hitAt: finisher && kind === "bite" ? 0.62 : W.hit, kind, combo: p.combo, done: false };
  p.atkCD = W.cd * (p.form === "mutant" ? 0.75 : 1);
  const lg = (W.lunge || 0) * (finisher ? 2.0 : 1);
  p.kx += p.aimx * lg; p.ky += p.aimy * lg;
  sfx(kind === "thunder" ? "zap" : "swing");
}
function weaponPower(p) { const w = p.eq.weapon ? p.eq.weapon.power : 1; return p.form && p.formWeapon ? Math.max(1.5, w) : w; }
function rollDmg(p, mult) {
  let dmg = pDmgBase(p) * weaponPower(p) * mult * rand(0.9, 1.1);
  if (p.buffs.power > 0) dmg *= 1.5;
  const crit = Math.random() < pCrit(p);
  if (crit) dmg *= 1.8;
  return { dmg, crit };
}
function fireProj(p, kind, speed, dmgMul, pierce) {
  const r = rollDmg(p, dmgMul);
  G.projs.push({ from: "player", owner: p, kind, x: p.x + p.aimx * 30, y: p.y + p.aimy * 30, z: p.z + 34, vx: p.aimx * speed, vy: p.aimy * speed, r: 14, dmg: r.dmg, crit: r.crit, life: 0.9, pierce, hit: new Set() });
}
/** 机枪开火一发：带散布的曳光弹 + 枪口焰 + 弹壳 + 后坐 */
function fireBullet(p, W) {
  const a0 = Math.atan2(p.aimy, p.aimx), a = a0 + rand(-W.spread, W.spread), sc = pScale(p);
  const r = rollDmg(p, W.dmg);
  const mx = p.x + Math.cos(a0) * 46 * sc, my = p.y + Math.sin(a0) * 46 * sc, mz = p.z + 36 * sc;
  G.projs.push({ from: "player", owner: p, kind: "bullet", x: mx, y: my, z: mz, vx: Math.cos(a) * W.speed, vy: Math.sin(a) * W.speed, r: 9, dmg: r.dmg, crit: r.crit, life: W.range / W.speed, pierce: W.pierce, hit: new Set(), kb: W.kb });
  for (let i = 0; i < 3; i++) {
    const fa = a0 + rand(-0.5, 0.5), fs = rand(80, 260);
    addPart({ x: mx, y: my, z: mz + rand(-3, 3), vx: Math.cos(fa) * fs, vy: Math.sin(fa) * fs, vz: rand(-20, 60), life: rand(0.06, 0.14), size: rand(6, 12), col: pick(["#fff6c0", "#ffd25a", "#ff9a2e"]), shape: "circ", add: true, grow: -30 });
  }
  const side = (p.idx % 2 ? 1 : -1) * (Math.random() < 0.5 ? 1 : -1);
  addPart({ x: p.x - Math.sin(a0) * 8 * side, y: p.y + Math.cos(a0) * 8 * side, z: mz, vx: -Math.sin(a0) * side * rand(60, 140), vy: Math.cos(a0) * side * rand(60, 140), vz: rand(120, 220), g: 900, life: 0.7, size: 3, col: "#e8b64a", shape: "sq", vr: 10 });
  const heavy = W.rate < 15;
  p.recoil = 1; p.kx -= Math.cos(a0) * (heavy ? 22 : 8); p.ky -= Math.sin(a0) * (heavy ? 22 : 8);
  shake(heavy ? 2.4 : 1.2); sfx(heavy ? "maxim" : "gatling");
  if (p.pad >= 0 && Math.random() < 0.35) rumble(p.pad, heavy ? 0.5 : 0.25, 0.6, 60);
}
function resolveAttack(p) {
  const kind = p.atk.kind, W = WEAPON_DEF[kind], ang = Math.atan2(p.aimy, p.aimx);
  const comboM = kind === "bite" || kind === "sword" ? [1, 1, 1.8][p.atk.combo] : 1;
  const scl = pScale(p);
  if (kind === "thunder") {
    fireProj(p, "orb", 660, W.dmg, 2);
    burst(p.x + p.aimx * 30, p.y + p.aimy * 30, p.z + 34, 8, ["#9ff0ff", "#fff"], 160, 0.3, 4, "sq", 0, true);
    if (p.form === "mech") fireProj(p, "laser", 820, 0.7, 1);
    return;
  }
  const range = W.range * scl;
  const spinSlash = kind === "sword" && p.atk.combo === 2;   // 回旋斩：全方位
  const shape = kind === "hammer"
    ? { kind: "circle", x: p.x + p.aimx * 62 * scl, y: p.y + p.aimy * 62 * scl, r: range }
    : spinSlash ? { kind: "circle", x: p.x, y: p.y, r: range * 1.1 }
    : { kind: "cone", x: p.x, y: p.y, ang, range: range * (p.atk.combo === 2 ? 1.18 : 1), arc: (W.arc * (p.atk.combo === 2 ? 1.25 : 1)) * Math.PI / 180 };
  G.slashes.push({ kind, x: p.x, y: p.y, z: p.z, ang, range: shape.range || shape.r || range, arc: shape.arc || TAU, life: spinSlash ? 0.28 : 0.2, max: spinSlash ? 0.28 : 0.2, combo: p.atk.combo, col: kind === "sword" ? BLADE_COL[p.eq.weapon ? p.eq.weapon.rar : 0] : p.form === "mutant" ? "#9bff9b" : "#ffffff", cx: shape.x, cy: shape.y, cr: shape.r, flip: p.atk.combo % 2 });
  let hits = 0;
  for (const e of G.enemies) {
    if (e.dead || e.spawnT > 0) continue;
    if (!inShape(shape, e.x, e.y, eRad(e))) continue;
    if (Math.abs(e.z - p.z) > 90) continue;   // 飞行中的翼龙要跳起来才咬得到
    const dx = e.x - p.x, dy = e.y - p.y, d = Math.hypot(dx, dy) || 1;
    const r = rollDmg(p, W.dmg * comboM);
    damageEnemy(e, r.dmg, { dx: dx / d, dy: dy / d, kb: W.kb * (p.atk.combo === 2 ? 1.5 : 1), crit: r.crit, heavy: kind === "hammer" || p.atk.combo === 2, owner: p, stun: W.stun });
    hits++;
  }
  hitBreakables(shape, p, kind === "hammer" ? 2 : 1);
  if (kind === "hammer") {
    sfx("smash"); shake(9); addRing(shape.x, shape.y, 10, range, 0.35, "#fff", 8);
    dust(shape.x, shape.y, 10, 160);
    burst(shape.x, shape.y, p.z + 6, 12, ["#c9b79c", "#8d7a66"], 260, 0.6, 6, "sq", 900);
  } else if (p.atk.combo === 2) { shake(4); dust(p.x, p.y, 6, 120); addRing(p.x, p.y, 8, range * 0.9, 0.3, "#fff", 5, p.z); }
  if (p.form === "mech") fireProj(p, "laser", 820, 0.7, 1);
  if (hits && p.pad >= 0) rumble(p.pad, 0.3, 0.5, 90);
}
function fireTick(p) {
  const W = WEAPON_DEF.fire, ang = Math.atan2(p.aimy, p.aimx);
  const shape = { kind: "cone", x: p.x, y: p.y, ang, range: W.range * pScale(p), arc: W.arc * Math.PI / 180 };
  for (const e of G.enemies) {
    if (e.dead || e.spawnT > 0 || !inShape(shape, e.x, e.y, eRad(e))) continue;
    if (Math.abs(e.z - p.z) > 110) continue;
    const dx = e.x - p.x, dy = e.y - p.y, d = Math.hypot(dx, dy) || 1;
    const r = rollDmg(p, W.dmg);
    damageEnemy(e, r.dmg, { dx: dx / d, dy: dy / d, kb: W.kb, crit: r.crit, owner: p, noStagger: true, noPoison: true, noStop: true, small: true });
    if (!e.burn || e.burn < 1.5) e.burn = 3.0;
    e.burnOwner = p; e.burnCol = null;
  }
  hitBreakables(shape, p);
}
/** 喷火特效：白芯火舌 → 橙红外焰、火星、远端烟雾与热浪环 */
function flameFx(p, dt) {
  const ang = Math.atan2(p.aimy, p.aimx), sc = pScale(p), R = WEAPON_DEF.fire.range * sc;
  const ox = p.x + p.aimx * 40 * sc, oy = p.y + p.aimy * 40 * sc, oz = p.z + 40 * sc + (p.vd > 0 ? -8 : 0);
  for (let i = 0; i < 4; i++) {
    const a = ang + rand(-0.2, 0.2), s = rand(520, 860), k = Math.random();
    addPart({ x: ox, y: oy, z: oz + rand(-5, 5), vx: Math.cos(a) * s, vy: Math.sin(a) * s * 0.95, vz: rand(-20, 70), g: -90, drag: 1.6, life: rand(0.3, 0.5), size: rand(7, 13), col: k < 0.15 ? "#fffbe0" : k < 0.45 ? "#ffe14d" : k < 0.75 ? "#ff8a1f" : "#ff3d1f", shape: "circ", grow: 34, add: true });
  }
  if (Math.random() < dt * 40) { const a = ang + rand(-0.3, 0.3); addPart({ x: ox, y: oy, z: oz, vx: Math.cos(a) * rand(700, 1000), vy: Math.sin(a) * rand(700, 1000), vz: rand(40, 160), g: 300, life: rand(0.3, 0.5), size: 3, col: "#fff2a0", shape: "star", add: true }); }
  if (Math.random() < dt * 26) {
    const u = rand(0.5, 1), sx = ox + p.aimx * R * u, sy = oy + p.aimy * R * u;
    addPart({ x: sx + rand(-20, 20), y: sy + rand(-14, 14), z: oz + rand(0, 30), vx: p.aimx * 60, vy: p.aimy * 60, vz: rand(50, 110), g: -30, drag: 1.2, life: rand(0.7, 1.1), size: rand(10, 16), col: "rgba(70,60,70,.55)", shape: "circ", grow: 22 });
  }
  if (Math.random() < dt * 8) addRing(ox + p.aimx * R * 0.92, oy + p.aimy * R * 0.92, 10, 60, 0.35, "#ff9a3c", 4);
  p.recoil = Math.max(p.recoil, 0.3 + Math.random() * 0.2);
}

function doRoar(p) {
  p.roarMeter = 0; p.roarT = 0.75; p.atk = null; p.flame = false; p.firing = false;
  sfx("roar"); shake(14);
  if (p.pad >= 0) rumble(p.pad, 1, 0.8, 400);
  addRing(p.x, p.y, 10, 300, 0.55, "#ffb02e", 10); addRing(p.x, p.y, 10, 240, 0.7, "#fff", 5);
  const dmg = pDmgBase(p) * weaponPower(p) * 2.4;
  for (const e of G.enemies) {
    if (e.dead || e.spawnT > 0) continue;
    const dx = e.x - p.x, dy = e.y - p.y, d = Math.hypot(dx, dy);
    if (d > 300 + eRad(e)) continue;
    damageEnemy(e, dmg, { dx: dx / (d || 1), dy: dy / (d || 1), kb: 640, stun: 1.6, heavy: true, owner: p });
    if (!e.dead && !SPECIES[e.sp].boss && d < 160) knockDown(e, 400);
  }
  hitBreakables({ kind: "circle", x: p.x, y: p.y, r: 220 }, p, 1);
  for (const pr of G.projs) if (pr.from === "enemy" && dist(pr.x, pr.y, p.x, p.y) < 320) pr.life = 0;
  for (const q of livePlayers()) if (q !== p && dist(q.x, q.y, p.x, p.y) < 360) { q.buffs.power = Math.max(q.buffs.power, 6); addText(q.x, q.y, q.z + 100, "咆哮鼓舞！", "#ffb02e", 16); }
  p.buffs.power = Math.max(p.buffs.power, 6);
  for (let i = 0; i < 28; i++) { const a = i / 28 * TAU; addPart({ x: p.x, y: p.y, z: p.z + 30, vx: Math.cos(a) * 420, vy: Math.sin(a) * 240, life: 0.45, size: 7, col: "#fff2b0", shape: "circ", drag: 4, add: true }); }
}

function updatePlayer(p, dt) {
  const inp = p.inp;
  p.px = p.x; p.py = p.y;
  p.invuln = Math.max(0, p.invuln - dt); p.hurtT = Math.max(0, p.hurtT - dt);
  p.hpGhost += (p.hp - p.hpGhost) * Math.min(1, dt * (p.hpGhost > p.hp ? 1.6 : 12));
  p.lvlFlash = Math.max(0, p.lvlFlash - dt); p.tierFlash = Math.max(0, p.tierFlash - dt); p.chew = Math.max(0, p.chew - dt); p.roarT = Math.max(0, p.roarT - dt);
  p.ramCD = Math.max(0, p.ramCD - dt); p.stagger = Math.max(0, p.stagger - dt);
  p.critT = Math.max(0, p.critT - dt); p.flipT = Math.max(0, p.flipT - dt); p.recoil = Math.max(0, p.recoil - dt * 9);
  for (const k in p.buffs) p.buffs[k] = Math.max(0, p.buffs[k] - dt);
  if (p.buffs.shield <= 0) p.shieldHp = 0;
  if (p.form) { p.formT -= dt; if (p.formT <= 0) endForm(p); }
  p.blinkT -= dt; if (p.blinkT < 0) { p.blinkT = rand(2, 4.5); p.blink = 0.001; }
  if (p.blink > 0) { p.blink += dt * 9; if (p.blink >= 2) p.blink = 0; }
  const mxHp = pMaxHp(p); if (p.hp > mxHp) p.hp = mxHp;

  if (p.dead) {
    p.deadT += dt;
    let near = 0;
    for (const q of livePlayers()) if (dist(q.x, q.y, p.x, p.y) < 80) near++;
    if (near) p.revProg += dt / 1.5 * (0.7 + 0.3 * near); else p.revProg = Math.max(0, p.revProg - dt * 0.5);
    if (p.revProg >= 1) revivePlayer(p, 0.5);
    else if (p.deadT > 14 && livePlayers().length) { const c = allyCenter(); revivePlayer(p, 0.4, c.x + rand(-60, 60), c.y + rand(-40, 40)); }
    p.z = terrainH(p.x, p.y);
    return;
  }

  p.atkCD -= dt; p.dashCD -= dt; p.comboT -= dt; p.coyote -= dt;
  p.jumpBuf -= dt; p.atkBuf -= dt; p.dashBuf -= dt; p.roarBuf -= dt; p.bagBuf -= dt;

  // ---- 背包 ----
  if (p.bagBuf > 0 && !p.bagOpen) { p.bagBuf = 0; p.bagOpen = true; p.bagSel = clamp(p.bagSel, 0, Math.max(0, p.bag.length - 1)); sfx("ui"); }
  const uiLock = p.bagOpen;
  if (uiLock) updateBagInput(p, dt);
  const mx0 = uiLock || p.stagger > 0 ? 0 : inp.mx, my0 = uiLock || p.stagger > 0 ? 0 : inp.my;

  // ---- 咆哮 ----
  if (!uiLock && p.roarBuf > 0 && p.roarMeter >= 100) { p.roarBuf = 0; doRoar(p); }

  // ---- 翻滚 ----
  if (!uiLock && p.stagger <= 0 && p.dashBuf > 0 && p.dashCD <= 0 && p.dashT <= 0) {
    p.dashBuf = 0;
    let dx = inp.mx, dy = inp.my;
    if (Math.hypot(dx, dy) < 0.2) { dx = p.aimx; dy = p.aimy; }
    const m = Math.hypot(dx, dy) || 1;
    p.dashDx = dx / m; p.dashDy = dy / m;
    p.dashT = DASH_T; p.dashCD = 0.8; p.atk = null; p.flame = false; p.firing = false;
    if (Math.abs(p.dashDx) > 0.25) p.face = sgn(p.dashDx);
    sfx("dash"); dust(p.x, p.y, 6, 120);
    if (p.pad >= 0) rumble(p.pad, 0.2, 0.4, 100);
  }

  // ---- 冲刺 / 体力 ----
  const len = Math.min(1, Math.hypot(mx0, my0));
  const want = uiLock || p.stagger > 0 ? 0 : inp.sprint;
  if (want > 0.05 && len > 0.3 && !p.exhausted && !p.atk && !p.flame && !p.firing && p.roarT <= 0) {
    p.sprint += (want - p.sprint) * Math.min(1, dt * 10);
    p.stam -= 26 * want * dt; p.stamCD = 0.7;
    if (p.stam <= 0) { p.stam = 0; p.exhausted = true; p.sprint = 0; sfx("stam"); addText(p.x, p.y, p.z + 100, "喘气…", "#9fd8ff", 14, 0.8); }
  } else {
    p.sprint += (0 - p.sprint) * Math.min(1, dt * 8);
    p.stamCD -= dt;
    if (p.stamCD <= 0) p.stam = Math.min(100, p.stam + (p.exhausted ? 18 : 26) * dt);
    if (p.exhausted && p.stam > 35) p.exhausted = false;
  }

  // ---- 水平移动 ----
  const kind = wkOf(p), W = WEAPON_DEF[kind] || WEAPON_DEF.bite;
  const base = BASE_SPEED * pSpeedMul(p) * (1 + SPRINT_MAX * p.sprint);
  let slow = 1;
  if (p.atk) slow = WEAPON_DEF[p.atk.kind].slow;
  else if (p.flame) slow = WEAPON_DEF.fire.slow;
  else if (p.firing) slow = W.slow;
  if (p.water && p.onGround) slow *= 0.55;
  if (p.roarT > 0) slow *= 0.2;
  const maxSp = base * slow;
  if (p.dashT > 0) {
    const k = p.dashT / DASH_T;
    p.vx = p.dashDx * DASH_SPEED * (0.55 + 0.45 * k); p.vy = p.dashDy * DASH_SPEED * (0.55 + 0.45 * k);
    p.dashT -= dt;
    p.spinA = (1 - Math.max(0, p.dashT) / DASH_T) * TAU;
    if (Math.random() < 0.7) addPart({ x: p.x, y: p.y, z: p.z + 8, vz: 20, g: -10, life: 0.3, size: 7, col: rgba(p.pal.body, 0.55), shape: "circ", grow: -12 });
    if (p.dashT <= 0) { p.spinA = 0; p.vx = p.dashDx * maxSp * 0.9; p.vy = p.dashDy * maxSp * 0.9; }
  } else {
    const tx = mx0 * maxSp, ty = my0 * maxSp;
    const ax = tx - p.vx, ay = ty - p.vy, dl = Math.hypot(ax, ay);
    const acc = (len > 0.05 ? (p.onGround ? 2800 : 1900) : (p.onGround ? 3600 : 700)) * dt * (p.sprint > 0.3 ? 0.75 : 1);
    if (dl <= acc) { p.vx = tx; p.vy = ty; } else { p.vx += ax / dl * acc; p.vy += ay / dl * acc; }
  }

  // ---- 朝向 / 瞄准 ----
  if (!uiLock) {
    if (inp.hasAim) { const m = Math.hypot(inp.ax, inp.ay); p.aimx = inp.ax / m; p.aimy = inp.ay / m; }
    else if (len > 0.25 && !p.atk) { const m = Math.hypot(mx0, my0); p.aimx = mx0 / m; p.aimy = my0 / m; }
  }
  if (Math.abs(p.aimx) > 0.3) p.face = sgn(p.aimx);
  p.vd = Math.abs(p.aimy) > 0.5 && Math.abs(p.aimx) < 0.82 ? sgn(p.aimy) : 0;
  p.lookx += (p.aimx - p.lookx) * Math.min(1, dt * 10); p.looky += (p.aimy - p.looky) * Math.min(1, dt * 10);

  // ---- 位移（地形阻挡 / 静态物体 / 场地边界）----
  const spdNow = Math.hypot(p.vx + p.kx, p.vy + p.ky);
  moveOnTerrain(p, p.x + (p.vx + p.kx) * dt, p.y + (p.vy + p.ky) * dt);
  const kd = Math.exp(-9 * dt); p.kx *= kd; p.ky *= kd;
  const rad = pRad(p);
  const hit = collideStatic(p, rad);
  // 高速撞上障碍：可破坏物被撞坏，硬物撞晕
  if (hit && p.ramCD <= 0 && p.dashT <= 0 && spdNow > RAM_MIN) {
    const nx = (p.x - hit.x) / (dist(p.x, p.y, hit.x, hit.y) || 1), ny = (p.y - hit.y) / (dist(p.x, p.y, hit.x, hit.y) || 1);
    p.ramCD = 0.3;
    if (hit.breakable) {
      damageObj(hit, p.form === "mech" ? 3 : spdNow > RAM_MIN * 1.15 ? 2 : 1, p);
      p.kx += nx * 120; p.ky += ny * 120; p.sq = 0.85; shake(4); sfx("ram");
      if (p.pad >= 0) rumble(p.pad, 0.5, 0.3, 100);
    } else if (hit.h >= 999 && spdNow > RAM_MIN * 1.1) {
      p.stagger = 0.4; p.sq = 0.7; p.vx = p.vy = 0; p.kx += nx * 200; p.ky += ny * 200;
      dust(p.x, p.y, 6, 120); shake(6); sfx("smash");
      addText(p.x, p.y, p.z + 100, "撞墙！", "#ffb02e", 16, 0.8);
      if (p.pad >= 0) rumble(p.pad, 0.8, 0.4, 160);
    }
  }
  collideTerrain(p, rad * 0.75);   // 身体不嵌进台阶 / 悬崖
  clampArena(p, rad);              // 不越过场地边缘
  // 数值防护：任何异常值都不能让整局崩掉
  if (!Number.isFinite(p.x + p.y + p.kx + p.ky + p.vx + p.vy + p.z + p.vz)) {
    const ac = allyCenter() || { x: 0, y: 0 };
    p.x = Number.isFinite(ac.x) ? ac.x : 0; p.y = Number.isFinite(ac.y) ? ac.y : 0; p.kx = p.ky = p.vx = p.vy = p.z = p.vz = 0;
  }
  // 限制在画面范围内（以相机拉到最远时的可见范围为准）
  const c = G.cam, mdx = c.maxHalfW - 64, mdy = c.maxHalfH - 60;
  p.x = clamp(p.x, c.x - mdx, c.x + mdx); p.y = clamp(p.y, c.y - mdy, c.y + mdy);
  unstickTerrain(p, p.px, p.py);

  // ---- 跳跃（二段跳）/ 重力 ----
  if (!uiLock && p.stagger <= 0 && p.jumpBuf > 0) {
    if (p.onGround || p.coyote > 0) {
      p.vz = JUMP_V * (p.form === "mutant" ? 1.1 : 1); p.onGround = false; p.jumping = true; p.jumpBuf = 0; p.coyote = 0; p.sq = 1.3; p.jumps = 1;
      sfx("jump"); dust(p.x, p.y, 5, 90);
    } else if (p.jumps < 2 && p.dashT <= 0) {
      // 二段跳：空中再蹬一次并前空翻
      p.vz = JUMP_V * 0.92; p.jumping = true; p.jumpBuf = 0; p.sq = 1.25; p.jumps = 2; p.flipT = 0.45;
      sfx("djump"); addRing(p.x, p.y, 6, 54, 0.3, "#fff", 4, p.z);
      burst(p.x, p.y, p.z, 10, [p.pal.ui, "#fff"], 160, 0.4, 4, "star", 300, true);
      for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; addPart({ x: p.x + Math.cos(a) * 10, y: p.y + Math.sin(a) * 7, z: p.z, vx: Math.cos(a) * 120, vy: Math.sin(a) * 80, vz: -40, life: 0.3, size: 6, col: "rgba(255,255,255,.8)", shape: "circ", grow: 10 }); }
    }
  }
  if (!inp.jump && p.vz > 230 && p.jumping) { p.vz = 230; p.jumping = false; } // 松开提前结束跳跃（可变高度）
  const floor0 = floorAt(p.x, p.y, p.z);
  p.vz = Math.max(-1200, p.vz - GRAV * dt);
  p.z += p.vz * dt;
  if (p.z <= floor0 + 0.01) {
    if (!p.onGround && p.vz < -260) { sfx("land"); dust(p.x, p.y, 7, 120); p.sq = clamp(0.8 + p.vz / 4000, 0.62, 0.9); if (p.z > floor0 + 12) addRing(p.x, p.y, 5, 44, 0.25, "#fff", 4); }
    p.z = floor0; p.vz = 0; p.onGround = true; p.jumping = false; p.jumps = 0;
  } else {
    if (p.onGround && p.z > floor0 + 2) { p.onGround = false; p.coyote = 0.09; }
    if (p.z > floor0 + 2) p.onGround = false;
  }
  if (p.onGround) p.coyote = 0.09;
  p.sq += (1 - p.sq) * Math.min(1, dt * 14);

  // ---- 区域效果 ----
  const zn = zoneAt(p.x, p.y);
  p.water = zn.water;
  if (zn.lava && p.z < floor0 + 10) {
    if (hurtPlayer(p, 8 + p.lvl * 0.8, zn.lava.x, zn.lava.y, 280)) { toast(p.name + " 被岩浆烫伤！跳过去！", "#ff9f43"); addText(p.x, p.y, p.z + 110, "烫！", "#ff9f43", 18); }
  }
  if (p.water && p.onGround && Math.hypot(p.vx, p.vy) > 40 && Math.random() < 0.3) addPart({ x: p.x + rand(-12, 12), y: p.y + rand(-4, 4), z: p.z + 2, vz: 90, g: 400, life: 0.4, size: 4, col: "#b8ecff", shape: "circ" });

  // ---- 动画量 ----
  const sp = Math.hypot(p.vx, p.vy);
  p.run += (clamp(sp / BASE_SPEED, 0, 1.15) * (p.onGround ? 1 : 0.4) - p.run) * Math.min(1, dt * 16);
  if (p.onGround && sp > 20) p.phase += sp * dt * 0.092;
  if (p.onGround && sp > 120 && Math.random() < dt * 14) dust(p.x - Math.sign(p.vx) * 10, p.y, 1, 40, "rgba(255,255,255,.45)");
  if (p.onGround && p.sprint > 0.4 && sp > 250) {
    if (Math.random() < dt * 30) dust(p.x - p.vx / sp * 14, p.y - p.vy / sp * 14, 1, 60, "rgba(255,255,255,.6)");
    if (Math.random() < dt * 22) addPart({ x: p.x - p.vx / sp * 20 + rand(-10, 10), y: p.y - p.vy / sp * 20 + rand(-8, 8), z: p.z + rand(10, 40), vx: -p.vx * 0.3, vy: -p.vy * 0.3, life: 0.25, size: 5, col: p.form ? FORMS[p.form].color : p.pal.ui, shape: "sq", add: true, grow: -10 });
  }
  if (p.form === "mech" && sp > 60 && Math.random() < dt * 20) addPart({ x: p.x - p.vx / sp * 22, y: p.y - p.vy / sp * 22, z: p.z + 30, vz: -20, life: 0.3, size: 6, col: "#5ef2ff", shape: "circ", add: true, grow: -12 });
  if (p.form === "mutant" && Math.random() < dt * 8) addPart({ x: p.x + rand(-12, 12), y: p.y + rand(-8, 8), z: p.z + rand(5, 50), vz: 40, g: -30, life: 0.7, size: 5, col: "#39ff7a", shape: "circ", add: true, grow: -4 });

  // ---- 攻击 ----
  const canAct = !uiLock && p.stagger <= 0;
  if (W.gun) {
    // 变身重火力：按住攻击持续扫射（加特林需要转起来）
    p.flame = false; p.atk = null;
    if (canAct && inp.atk && p.dashT <= 0 && p.roarT <= 0) {
      const aa = aimAssist(p, W.range * 0.8);
      if (aa !== null) { p.aimx = Math.cos(aa); p.aimy = Math.sin(aa); if (Math.abs(p.aimx) > 0.25) p.face = sgn(p.aimx); }
      if (!p.firing && W.spinup) sfx("gunSpin");
      p.gunHeat = Math.min(1, p.gunHeat + dt * (W.spinup ? 1.1 : 4));
      const rate = W.rate * (W.spinup ? lerp(0.3, 1, p.gunHeat) : 1);
      p.gunT -= dt;
      let shots = 0;
      while (p.gunT <= 0 && shots < 4) { p.gunT += 1 / rate; fireBullet(p, W); shots++; }
      p.firing = true;
    } else { p.firing = false; p.gunHeat = Math.max(0, p.gunHeat - dt * 1.4); if (p.gunT < 0) p.gunT = 0; }
  } else if (kind === "fire") {
    p.firing = false;
    if (canAct && inp.atk && p.dashT <= 0 && p.roarT <= 0) {
      if (!p.flame) startAttack(p);
      p.flameT -= dt;
      flameFx(p, dt);
      if (p.flameT <= 0) { p.flameT = WEAPON_DEF.fire.tick; fireTick(p); sfx("fire"); }
    } else p.flame = false;
  } else {
    p.firing = false;
    if (p.flame) p.flame = false;
    if (p.atk) {
      const a = p.atk;
      a.t += dt;
      if (!a.done && a.t >= a.dur * (a.hitAt === undefined ? WEAPON_DEF[a.kind].hit : a.hitAt)) { a.done = true; resolveAttack(p); }
      if (a.t >= a.dur) p.atk = null;
    }
    if (canAct && !p.atk && p.atkCD <= 0 && p.dashT <= 0 && p.roarT <= 0 && (inp.atk || p.atkBuf > 0)) { p.atkBuf = 0; startAttack(p); }
  }

  // 互动：宝箱
  eachStatic(p.x, p.y, 70, o => {
    if (o.type === "chest" && !o.dead && Math.hypot(p.x - o.x, p.y - o.y) < 52 && Math.abs(p.z - o.gz) < 40) openChest(o, p);
  });
}

// =====================================================================
//  宠物：跟随主人 / 自动索敌攻击 / 升级 / 晕倒复活
// =====================================================================
let _petId = 1;
function spawnPet(ownerIdx, sp, lvl, xp, quiet) {
  const o = G.players[ownerIdx];
  if (!o) return null;
  const used = G.pets.filter(pt => pt.owner === ownerIdx).map(pt => pt.slot);
  const slot = [0, 1, 2].find(s => !used.includes(s));
  const pt = {
    id: _petId++, owner: ownerIdx, sp, lvl: Math.max(1, lvl || 1), xp: xp || 0, slot: slot === undefined ? 0 : slot,
    x: o.x + rand(-40, 40), y: o.y + rand(-30, 30), z: o.z, px: 0, py: 0, vx: 0, vy: 0, vz: 0, kx: 0, ky: 0, face: o.face,
    run: 0, phase: rand(6), sq: 1, atkCD: 1, atk: -1, down: 0, hurt: 0, t: rand(10), tgt: null, tgtT: 0, hp: 0, maxhp: 0, onGround: true, lvlFlash: 0,
  };
  pt.px = pt.x; pt.py = pt.y; pt.maxhp = petMaxHp(pt); pt.hp = pt.maxhp;
  G.pets.push(pt);
  if (!quiet) { burst(pt.x, pt.y, pt.z + 20, 16, ["#fff6e4", o.pal.ui], 200, 0.7, 5, "star", 300, true); addRing(pt.x, pt.y, 6, 60, 0.4, o.pal.ui, 5); dust(pt.x, pt.y, 6, 90); }
  return pt;
}
function petXP(pt, amt) {
  pt.xp += amt;
  let up = false;
  while (pt.xp >= petXpNeed(pt.lvl)) { pt.xp -= petXpNeed(pt.lvl); pt.lvl++; up = true; }
  if (up) {
    pt.maxhp = petMaxHp(pt); pt.hp = pt.maxhp; pt.lvlFlash = 1.2;
    const o = G.players[pt.owner];
    addText(pt.x, pt.y, pt.z + 70, PET_DEF[pt.sp].name + " 升级 Lv." + pt.lvl, o ? o.pal.ui : "#fff", 15, 1.3);
    addRing(pt.x, pt.y, 6, 70, 0.5, "#ffe14d", 5);
    burst(pt.x, pt.y, pt.z + 20, 12, ["#ffe14d", "#fff"], 180, 0.7, 4, "star", 200, true);
    sfx("petUp");
  }
}
function hurtPet(pt, dmg, sx, sy, kb) {
  if (pt.down > 0) return false;
  dmg = Math.max(1, Math.round(dmg * 0.8));
  pt.hp -= dmg; pt.hurt = 1; pt.sq = 0.8;
  const dx = pt.x - sx, dy = pt.y - sy, d = Math.hypot(dx, dy) || 1;
  pt.kx += dx / d * (kb || 200); pt.ky += dy / d * (kb || 200);
  addText(pt.x, pt.y, pt.z + 50, "-" + dmg, "#ffb3b3", 13, 0.6);
  if (pt.hp <= 0) {
    pt.hp = 0; pt.down = 8; pt.atk = -1; pt.tgt = null;
    addText(pt.x, pt.y, pt.z + 60, PET_DEF[pt.sp].name + " 晕倒了", "#ff9a9a", 14, 1.2);
    burst(pt.x, pt.y, pt.z + 20, 12, ["#fff", "#ff9a9a"], 200, 0.6, 4, "sq", 600);
    sfx("fall");
  }
  return true;
}
function facePet(pt, x, y) { const dx = x - pt.x; if (Math.abs(dx) > 6) pt.face = dx > 0 ? 1 : -1; }
function petAttack(pt, tg, ang) {
  const D = PET_DEF[pt.sp], o = G.players[pt.owner];
  pt.atk = 0; pt.atkCD = D.ranged ? 1.3 : 0.85; pt.sq = 0.85;
  if (D.ranged) {
    G.projs.push({ from: "player", owner: o, pet: pt, kind: "acid", x: pt.x + Math.cos(ang) * 16, y: pt.y + Math.sin(ang) * 16, z: pt.z + 18, vx: Math.cos(ang) * 560, vy: Math.sin(ang) * 560, r: 10, dmg: petDmg(pt), crit: false, life: 0.9, pierce: 1, hit: new Set(), kb: 90 });
    sfx("spit");
    return;
  }
  pt.kx += Math.cos(ang) * 140; pt.ky += Math.sin(ang) * 140;
  const shape = { kind: "cone", x: pt.x, y: pt.y, ang, range: D.range + 20, arc: 1.5 };
  for (const e of G.enemies) {
    if (e.dead || e.spawnT > 0 || Math.abs(e.z - pt.z) > 70 || !inShape(shape, e.x, e.y, eRad(e))) continue;
    const dx = e.x - pt.x, dy = e.y - pt.y, d = Math.hypot(dx, dy) || 1;
    damageEnemy(e, petDmg(pt) * rand(0.9, 1.1), { dx: dx / d, dy: dy / d, kb: 140, owner: o, byPet: pt, noPoison: true, noStop: true, small: true });
  }
  sfx("swing");
}
function movePet(pt, dt, rad) {
  moveOnTerrain(pt, pt.x + (pt.vx + pt.kx) * dt, pt.y + (pt.vy + pt.ky) * dt);
  const kd = Math.exp(-8 * dt); pt.kx *= kd; pt.ky *= kd;
  collideStatic(pt, rad * 0.8); collideTerrain(pt, rad * 0.8); clampArena(pt, rad);
  unstickTerrain(pt, pt.px, pt.py);
  const f = floorAt(pt.x, pt.y, pt.z);
  if (pt.z > f + 0.5 || pt.vz > 0) {
    pt.vz -= GRAV * dt; pt.z += pt.vz * dt;
    if (pt.z <= f) { pt.z = f; pt.vz = 0; pt.onGround = true; } else pt.onGround = false;
  } else { pt.z = f; pt.vz = 0; pt.onGround = true; }
}
/** 返回 false 表示宠物应被移除（主人已不在） */
function updatePet(pt, dt) {
  const o = G.players[pt.owner];
  if (!o || !o.active) return false;
  pt.px = pt.x; pt.py = pt.y; pt.t += dt; pt.hurt = Math.max(0, pt.hurt - dt * 5); pt.atkCD -= dt; pt.lvlFlash = Math.max(0, pt.lvlFlash - dt);
  const D = PET_DEF[pt.sp], rad = petRad(pt);
  if (pt.down > 0) {
    pt.down -= dt; brake(pt, dt);
    if (pt.down <= 0) {
      pt.down = 0; pt.hp = pt.maxhp; pt.x = o.x + rand(-40, 40); pt.y = o.y + rand(-30, 30); pt.z = o.z + 120; pt.vz = 0; pt.kx = pt.ky = 0;
      addText(pt.x, pt.y, pt.z + 40, PET_DEF[pt.sp].name + " 归队！", o.pal.ui, 14, 1.1);
      burst(pt.x, pt.y, pt.z, 10, ["#7dff7d", "#fff"], 160, 0.6, 4, "star", 200, true);
    }
    movePet(pt, dt, rad);
    return true;
  }
  // 索敌：自己附近且不离主人太远的敌人（地面）
  pt.tgtT -= dt;
  if (pt.tgtT <= 0) {
    pt.tgtT = 0.3; pt.tgt = null;
    let bd = 1e9;
    for (const e of G.enemies) {
      if (e.dead || e.spawnT > 0 || e.z - pt.z > 70) continue;
      const de = dist(pt.x, pt.y, e.x, e.y);
      if (de < 380 && dist(e.x, e.y, o.x, o.y) < 560 && de < bd) { bd = de; pt.tgt = e; }
    }
  }
  const tg = pt.tgt && !pt.tgt.dead ? pt.tgt : null;
  const dO = dist(pt.x, pt.y, o.x, o.y);
  if (dO > 760 && !o.dead) {
    // 离主人太远：瞬移归队
    pt.x = o.x + rand(-50, 50); pt.y = o.y + rand(-40, 40); pt.z = o.z + 40; pt.vx = pt.vy = 0; dust(pt.x, pt.y, 5, 80);
  } else if (tg && pt.atk < 0) {
    const d = dist(pt.x, pt.y, tg.x, tg.y), ang = Math.atan2(tg.y - pt.y, tg.x - pt.x);
    const reach = D.range + (D.ranged ? 0 : eRad(tg) * 0.6);
    if (d > reach) steer(pt, tg.x, tg.y, D.spd, dt, 1600);
    else { brake(pt, dt); if (pt.atkCD <= 0) petAttack(pt, tg, ang); }
    facePet(pt, tg.x, tg.y);
  } else if (!tg) {
    // 跟随：围绕主人的一个浮动位置，稍稍落后
    const a = o.idx * 1.3 + pt.slot * 2.1 + animT * 0.2, fx = o.x + Math.cos(a) * 64 - o.aimx * 20, fy = o.y + Math.sin(a) * 48 - o.aimy * 14;
    const d = dist(pt.x, pt.y, fx, fy);
    if (d > 26) steer(pt, fx, fy, Math.min(D.spd, 120 + d * 2.2), dt, 1400); else brake(pt, dt);
    if (Math.hypot(pt.vx, pt.vy) > 20) facePet(pt, pt.x + pt.vx, pt.y + pt.vy);
    // 跟着主人跳
    if (pt.onGround && !o.onGround && o.vz > 200 && Math.random() < dt * 3) { pt.vz = 420; pt.onGround = false; }
  }
  if (pt.atk >= 0) { pt.atk += dt / 0.3; if (pt.atk >= 1) pt.atk = -1; brake(pt, dt * 0.5); }
  movePet(pt, dt, rad);
  const sp = Math.hypot(pt.vx, pt.vy);
  pt.run += (clamp(sp / D.spd, 0, 1.2) - pt.run) * Math.min(1, dt * 12);
  pt.phase += sp * dt * 0.12;
  pt.sq += (1 - pt.sq) * Math.min(1, dt * 12);
  return true;
}

// =====================================================================
//  敌人
// =====================================================================
function enemyLevel() {
  const lv = livePlayers();
  const avg = lv.length ? lv.reduce((s, p) => s + p.lvl, 0) / lv.length : 1;
  return Math.max(1, Math.round(G.level * 1.3 + (avg - 1) * 0.25 - 0.3));
}
function spawnEnemy(sp, x, y, o) {
  o = o || {};
  const S = SPECIES[sp], L = o.lvl || enemyLevel(), n = Math.max(1, activePlayers().length);
  const elite = !!o.elite, mech = !!o.mech || !!S.mech;
  const hm = (1 + 0.24 * (L - 1)) * (1 + 0.32 * (n - 1)) * (elite ? 2.6 : 1) * (mech && !S.mech ? 1.7 : 1);
  const gz = terrainH(x, y);
  const e = {
    id: G.nid++, sp, x, y, z: gz, px: x, py: y, gz, vx: 0, vy: 0, vz: 0, kx: 0, ky: 0, hp: S.hp * hm, maxhp: S.hp * hm, lvl: L, elite, mech, scale: S.scale * (elite ? 1.22 : 1),
    dmgM: (1 + 0.11 * (L - 1)) * (elite ? 1.35 : 1) * (mech && !S.mech ? 1.25 : 1), face: Math.random() < 0.5 ? 1 : -1, vd: 0, state: "idle", st: 0, dur: 0, t: rand(10), phase: rand(6), hurt: 0, stun: 0, atkCD: rand(0.5, 1.5),
    atkType: "", dir: 0, tgt: null, tgtT: 0, home: { x: o.hx !== undefined ? o.hx : x, y: o.hy !== undefined ? o.hy : y }, wanderT: rand(1, 3), wx: x, wy: y, spawnT: o.noSpawnAnim ? 0 : 0.5,
    dead: false, burn: 0, burnCol: null, hitSet: null, shape: null, tx: 0, ty: 0, run: 0, sq: 1, lastHit: null, lastHitPet: null, enraged: false, aggro: o.aggro || false,
    down: 0, downMax: 1, downT: 0, tumble: 1, downDir: 1, ramCD: 0, airMove: false, smashCD: 0,
    fly: false, dives: 0,
  };
  if (S.fly) { e.fly = true; e.airMove = true; e.z = gz + S.flyH; }
  if (!o.noSpawnAnim) dust(x, y, 6, 90, null, gz);
  G.enemies.push(e);
  return e;
}
function pickSpecies(L) {
  const pool = SPAWN_TABLE.filter(s => s[2] <= L);
  let tot = 0; for (const s of pool) tot += s[1];
  let r = Math.random() * tot;
  for (const s of pool) { r -= s[1]; if (r <= 0) return s[0]; }
  return "raptor";
}
/** 刷怪位置是否合法：在场地内、不在建筑里、不在高崖上、不与障碍重叠 */
function spawnOk(x, y) {
  if (Math.hypot(x, y) > LV.R - 110) return false;
  if (terrainH(x, y) >= 120) return false;
  if (LV.blds.some(b => !b.collapsed && insideBld(b, x, y, 24))) return false;
  let ok = true;
  eachStatic(x, y, 40, o => { if (o.r && Math.hypot(x - o.x, y - o.y) < o.r + 28) ok = false; });
  return ok;
}
/** 机甲变种出现概率（危险等级 6 起） */
const mechChance = L => (L >= 6 ? 0.06 + G.level * 0.012 : 0);
function spawnCamp(x, y) {
  if (G.phase !== "play") return;
  const L = enemyLevel();
  const n = Math.min(7, 2 + randi(0, 2) + Math.floor(L / 2));
  for (let i = 0; i < n; i++) {
    const a = rand(TAU), d = rand(50, 120), sx = x + Math.cos(a) * d, sy = y + Math.sin(a) * d * 0.8;
    if (!spawnOk(sx, sy)) continue;
    let sp = pickSpecies(L);
    if (SPECIES[sp].boss) sp = "trike";   // 营地不刷巨兽
    spawnEnemy(sp, sx, sy, { lvl: L, elite: Math.random() < 0.09 + L * 0.012, mech: Math.random() < mechChance(L), noSpawnAnim: true, hx: x, hy: y });
  }
}
function spawnBoss() {
  const c = allyCenter() || { x: G.cam.x, y: G.cam.y };
  let bx = 0, by = 0;
  for (let tries = 0; tries < 40; tries++) {
    const a = rand(TAU), x = c.x + Math.cos(a) * 720, y = c.y + Math.sin(a) * 560;
    if (spawnOk(x, y)) { bx = x; by = y; break; }
    if (tries === 39) { bx = c.x * 0.3; by = c.y * 0.3; }
  }
  const sp = bossFor(G.level), S = SPECIES[sp];
  // 每关都有 Boss：等级加成按"每 3 个 Boss 提升 1 级"计，避免成长过陡
  const L = Math.max(2, enemyLevel() + Math.floor(G.bossCount / 3));
  const e = spawnEnemy(sp, bx, by, { lvl: L, aggro: true });
  // 前两关的 Boss 血量打折，让新手也能在合理时间内击败
  const early = Math.min(1, 0.6 + 0.2 * (G.level - 1));
  e.maxhp = e.hp = S.hp * early * (1 + 0.3 * (L - 1)) * (1 + 0.5 * (activePlayers().length - 1));
  e.state = "chase"; e.atkCD = 2;
  G.boss = e;
  banner("警告！" + S.name + "来袭", "Lv." + L + (S.fly ? " · 跳起攻击 · 等它落地休息时猛打" : " · 击败它开启传送门"), "#ff5d5d", 3.5);
  sfx("warn"); setTimeout(() => sfx("bossRoar"), 700);
  shake(10);
}

function setState(e, s, dur) { e.state = s; e.st = 0; e.dur = dur || 0; e.hitSet = null; }
function faceTo(e, x, y) {
  const dx = x - e.x, dy = y - e.y;
  if (Math.abs(dx) > 8) e.face = dx > 0 ? 1 : -1;
  e.vd = Math.abs(dy) > Math.abs(dx) * 1.6 ? sgn(dy) : 0;
}
function nearestPlayer(x, y, maxD) {
  let best = null, bd = maxD || 1e9;
  for (const p of G.players) {
    if (!p.active || p.dead) continue;
    const d = dist(x, y, p.x, p.y);
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}
function steer(e, tx, ty, spd, dt, acc) {
  const dx = tx - e.x, dy = ty - e.y, d = Math.hypot(dx, dy) || 1;
  const wx = dx / d * spd, wy = dy / d * spd;
  const ax = wx - e.vx, ay = wy - e.vy, dl = Math.hypot(ax, ay), a = (acc || 1400) * dt;
  if (dl <= a) { e.vx = wx; e.vy = wy; } else { e.vx += ax / dl * a; e.vy += ay / dl * a; }
}
function brake(e, dt) { const f = Math.exp(-10 * dt); e.vx *= f; e.vy *= f; }
function enemyDmg(e, mult) { return SPECIES[e.sp].dmg * e.dmgM * (mult || 1); }
/** 敌人攻击形状命中玩家与宠物 */
function hurtPlayersShape(e, shape, mult, kb, zMax) {
  if (!e.hitSet) e.hitSet = new Set();
  const zm = zMax === undefined ? 28 : zMax;
  let any = false;
  for (const p of livePlayers()) {
    if (e.hitSet.has(p.idx) || p.z - e.gz > zm) continue;
    if (!inShape(shape, p.x, p.y, 15)) continue;
    if (hurtPlayer(p, enemyDmg(e, mult), e.x, e.y, kb)) { e.hitSet.add(p.idx); any = true; }
  }
  for (const pt of G.pets) {
    const key = "pet" + pt.id;
    if (pt.down > 0 || e.hitSet.has(key) || pt.z - e.gz > zm) continue;
    if (!inShape(shape, pt.x, pt.y, 12)) continue;
    if (hurtPet(pt, enemyDmg(e, mult) * 0.7, e.x, e.y, kb)) e.hitSet.add(key);
  }
  return any;
}
function enemyShockwave(e, r, mult, kb) {
  addRing(e.x, e.y, 10, r, 0.4, "#fff", 8, e.gz); addRing(e.x, e.y, 10, r * 0.7, 0.5, "#ffb74d", 6, e.gz);
  dust(e.x, e.y, 12, 200); shake(SPECIES[e.sp].boss ? 18 : 8); sfx("smash");
  hurtPlayersShape(e, { kind: "circle", x: e.x, y: e.y, r }, mult, kb);
  hitBreakables({ kind: "circle", x: e.x, y: e.y, r }, null, 2);
  burst(e.x, e.y, e.gz + 6, 12, ["#c9b79c", "#8d7a66", "#6b5a4a"], 300, 0.7, 7, "sq", 900);
}
/** 蓄力预警范围边缘上的随机一点（用于火花特效） */
function shapeEdgePoint(e) {
  const s = e.shape, cx = s.fixed ? e.tx : e.x, cy = s.fixed ? e.ty : e.y;
  if (s.kind === "cone") { const a = e.dir + rand(-s.arc / 2, s.arc / 2), r = s.range * rand(0.85, 1); return { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r }; }
  if (s.kind === "line") { const u = rand(0, s.len), sd = rand(-1, 1) > 0 ? 1 : -1; return { x: cx + Math.cos(e.dir) * u - Math.sin(e.dir) * sd * s.w / 2, y: cy + Math.sin(e.dir) * u + Math.cos(e.dir) * sd * s.w / 2 }; }
  const a = rand(TAU), r = s.r * (s.kind === "ring" ? 1 : rand(0.9, 1));
  return { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r };
}
/** 翼龙：落地休息（可被攻击）/ 起飞 */
function landRest(e, dur) {
  e.fly = false; e.airMove = false; e.dives = 0; e.vx = e.vy = 0;
  setState(e, "rest", dur || rand(4.5, 6.5));
  addText(e.x, e.y, e.z + 60, "落地休息 · 快打它！", "#ffe14d", 16, 1.4);
}
function takeOff(e) {
  e.fly = true; e.airMove = true; e.vz = 0;
  dust(e.x, e.y, 6, 100); sfx("wing");
}

function updateEnemy(e, dt) {
  const S = SPECIES[e.sp];
  e.px = e.x; e.py = e.y;
  e.t += dt; e.hurt = Math.max(0, e.hurt - dt * 5); e.st += dt; e.atkCD -= dt; e.ramCD = Math.max(0, e.ramCD - dt); e.smashCD = Math.max(0, e.smashCD - dt);
  if (e.spawnT > 0) { e.spawnT -= dt; return; }
  if (e.burn > 0) {
    e.burn -= dt; e.burnTick = (e.burnTick || 0) - dt;
    if (e.burnTick <= 0) { e.burnTick = 0.4; damageEnemy(e, Math.max(1, pDmgBase(e.burnOwner || { lvl: 1, form: "" }) * 0.12), { owner: e.burnOwner, noStagger: true, noPoison: true, noStop: true, small: true }); }
    if (Math.random() < dt * 20) addPart({ x: e.x + rand(-8, 8), y: e.y, z: e.z + rand(10, 50) * e.scale, vz: 60, g: -80, life: 0.4, size: 8, col: e.burnCol || pick(["#ff9f1c", "#ff5a1f"]), shape: "circ", add: true });
    if (e.dead) return;
  }
  // 飞行高度维持（俯冲时由动作自己控制）
  if (e.fly && e.down <= 0 && !(e.state === "act" && (e.atkType === "dive" || e.atkType === "wslam"))) {
    e.gz = terrainH(e.x, e.y); e.airMove = true;
    const tz = e.gz + S.flyH + Math.sin(e.t * 3) * 7;
    e.z += (tz - e.z) * Math.min(1, dt * 4);
    if (Math.random() < dt * 2) sfx("wing");
  }
  const rad = eRad(e);
  // 倒地
  if (e.down > 0) {
    e.down -= dt; e.downT += dt;
    brake(e, dt * 0.4);
    moveEnemy(e, dt, rad);
    if (e.down <= 0) { e.down = 0; setState(e, "chase", 0); e.atkCD = Math.max(e.atkCD, 0.6); }
    return;
  }
  // 眩晕
  if (e.stun > 0) {
    e.stun -= dt; brake(e, dt);
    moveEnemy(e, dt, rad);
    if (e.stun <= 0 && e.state === "stunned") setState(e, "chase", 0);
    return;
  }
  e.tgtT -= dt;
  if (e.tgtT <= 0) { e.tgtT = 0.25; e.tgt = nearestPlayer(e.x, e.y, S.boss ? 4000 : 1200); }
  const tg = e.tgt && !e.tgt.dead ? e.tgt : null;
  const d = tg ? dist(e.x, e.y, tg.x, tg.y) : 1e9;
  const spdM = e.enraged ? 1.28 : 1;
  switch (e.state) {
    case "idle": {
      e.wanderT -= dt;
      if (e.wanderT <= 0) { e.wanderT = rand(1.5, 3.5); const a = rand(TAU), r = rand(0, 110); e.wx = e.home.x + Math.cos(a) * r; e.wy = e.home.y + Math.sin(a) * r; if (Math.random() < 0.4) { e.wx = e.x; e.wy = e.y; } }
      const dd = dist(e.x, e.y, e.wx, e.wy);
      if (dd > 14) { steer(e, e.wx, e.wy, S.spd * 0.35, dt); faceTo(e, e.wx, e.wy); } else brake(e, dt);
      if (tg && (d < S.aggro || e.aggro)) { setState(e, "chase", 0); e.atkCD = Math.max(e.atkCD, 0.3); sfx("hit"); addText(e.x, e.y, e.z + 80 * e.scale, "!", "#ff5d5d", 22, 0.5); }
      break;
    }
    case "chase": {
      if (!tg) { setState(e, "idle", 0); break; }
      if (d > 1600 && !S.boss) { setState(e, "idle", 0); e.home = { x: e.x, y: e.y }; break; }
      faceTo(e, tg.x, tg.y);
      chaseAI(e, tg, d, dt, spdM);
      break;
    }
    case "wind": {
      brake(e, dt);
      if (tg && e.sp !== "trike" && e.sp !== "raptor" && !S.boss && e.atkType !== "charge") faceTo(e, tg.x, tg.y);
      // 预警范围边缘火花
      if (e.shape && Math.random() < dt * (S.boss ? 60 : 32)) {
        const pt = shapeEdgePoint(e);
        addPart({ x: pt.x, y: pt.y, z: terrainH(pt.x, pt.y) + 2, vz: rand(40, 130), vx: rand(-20, 20), vy: rand(-20, 20), g: -40, drag: 1.5, life: rand(0.3, 0.6), size: rand(3, 6), col: pick(["#ff4a3c", "#ffb02e", "#ffffff", "#ff7a6a"]), shape: "sq", add: true, grow: -4 });
      }
      if (e.st >= e.dur) beginAct(e, tg);
      break;
    }
    case "act": actAI(e, tg, dt, spdM); break;
    case "rec": {
      brake(e, dt);
      if (e.st >= e.dur) setState(e, "chase", 0);
      break;
    }
    case "rest": {
      // 翼龙落地休息：不动、可被攻击；时间到起飞
      brake(e, dt);
      if (tg) faceTo(e, tg.x, tg.y);
      if (e.st >= e.dur) { takeOff(e); setState(e, "chase", 0); e.atkCD = 0.8; }
      break;
    }
    default: setState(e, "chase", 0);
  }
  moveEnemy(e, dt, rad, e.state === "act" && (e.atkType === "charge" || e.atkType === "bcharge"));
  // 动画量
  const sp = Math.hypot(e.vx, e.vy);
  e.run += (clamp(sp / S.spd, 0, 1.2) - e.run) * Math.min(1, dt * 12);
  e.phase += sp * dt * 0.1;
  e.sq += (1 - e.sq) * Math.min(1, dt * 12);
}
function moveEnemy(e, dt, rad, charging) {
  const S = SPECIES[e.sp], flying = e.fly && e.airMove;
  const blocked = moveOnTerrain(e, e.x + (e.vx + e.kx) * dt, e.y + (e.vy + e.ky) * dt);
  const kd = Math.exp(-(e.down > 0 ? 2.6 : 7) * dt); e.kx *= kd; e.ky *= kd;   // 被撞飞时滑得更远
  // 撞飞的敌人撞到同伴：把同伴也撞倒
  if (e.down > 0 && Math.hypot(e.kx, e.ky) > 220) for (const o of G.enemies) {
    if (o === e || o.dead || o.down > 0 || o.spawnT > 0 || SPECIES[o.sp].boss) continue;
    if (dist(o.x, o.y, e.x, e.y) < rad + eRad(o)) { const m = Math.hypot(e.kx, e.ky); o.kx += e.kx * 0.6; o.ky += e.ky * 0.6; knockDown(o, m * 0.7); damageEnemy(o, 6 + m * 0.03, { owner: e.lastHit, heavy: true }); e.kx *= 0.5; e.ky *= 0.5; }
  }
  const hit = flying ? null : collideStatic(e, rad * 0.85);   // 飞行中越过地面障碍
  if ((hit && charging && hit.h >= 60 && !hit.breakable) || (blocked && charging)) {
    // 冲锋撞墙 / 撞树：眩晕
    e.stun = S.boss ? 0.9 : 1.7; e.vx = e.vy = 0; e.dizzyT = e.stun; setState(e, "stunned", 0);
    shake(S.boss ? 14 : 7); sfx("smash"); dust(e.x, e.y, 10, 160);
    addText(e.x, e.y, e.z + 90 * e.scale, "晕！", "#ffe14d", 22, 1);
    if (hit) for (let i = 0; i < 6; i++) addPart({ x: hit.x + rand(-20, 20), y: hit.y, z: hit.gz + rand(60, 120), vx: rand(-60, 60), vy: rand(-30, 30), vz: rand(-20, 40), g: 300, life: 1, size: 7, col: pick(["#6bd45a", "#4fb83d"]), shape: "sq" });
  }
  // 可破坏物：冲锋 / 被撞飞 / 巨兽踩踏 都能撞坏
  if (hit && hit.breakable && (charging || e.down > 0 || Math.hypot(e.kx, e.ky) > 200 || (S.boss && e.smashCD <= 0))) { damageObj(hit, charging || S.boss ? 3 : 1, null); e.smashCD = 0.3; }
  if (!flying) collideTerrain(e, rad * 0.8);
  clampArena(e, rad);
  unstickTerrain(e, e.px, e.py);
  // 重力 / 地面跟随（特殊空中动作自行控制 z）
  if (!e.airMove) {
    const f = floorAt(e.x, e.y, e.z);
    e.gz = f;
    if (e.z > f + 0.5 || e.vz > 0) {
      e.vz -= GRAV * dt; e.z += e.vz * dt;
      if (e.z <= f) { e.z = f; if (e.vz < -300 && e.down > 0) { dust(e.x, e.y, 6, 120, null, f); shake(3); } e.vz = 0; }
    } else { e.z = f; e.vz = 0; }
  } else e.gz = terrainH(e.x, e.y);
}

/** 追击阶段：各物种的行为与攻击触发 */
function chaseAI(e, tg, d, dt, spdM) {
  const S = SPECIES[e.sp], ang = Math.atan2(tg.y - e.y, tg.x - e.x);
  // 机甲变种：中距离激光
  if (e.mech && !S.boss && e.atkCD <= 0 && d > 150 && d < 640 && Math.random() < 0.6) { startWind(e, "laser", ang, 0.55, { kind: "line", len: 640, w: 26 }); return; }
  switch (e.sp) {
    case "compy": {
      steer(e, tg.x, tg.y, S.spd * spdM, dt);
      if (d < 64 && e.atkCD <= 0) startWind(e, "bite", ang, 0.28, { kind: "cone", range: 76, arc: 1.6 });
      break;
    }
    case "raptor": {
      if (d > 240) steer(e, tg.x, tg.y, S.spd * spdM, dt);
      else {
        const side = e.id % 2 ? 1 : -1, px = -Math.sin(ang) * side, py = Math.cos(ang) * side;
        steer(e, e.x + px * 100 + Math.cos(ang) * (d > 160 ? 60 : -30), e.y + py * 100 + Math.sin(ang) * (d > 160 ? 60 : -30), S.spd * 0.85, dt);
      }
      if (d < 230 && d > 70 && e.atkCD <= 0) startWind(e, "pounce", ang, 0.45, { kind: "line", len: 230, w: 44 });
      else if (d <= 70 && e.atkCD <= 0) startWind(e, "bite", ang, 0.3, { kind: "cone", range: 80, arc: 1.7 });
      break;
    }
    case "trike": {
      steer(e, tg.x, tg.y, S.spd * spdM, dt);
      if (d > 90 && d < 400 && e.atkCD <= 0) startWind(e, "charge", ang, 0.8, { kind: "line", len: 400, w: 60 });
      else if (d <= 90 && e.atkCD <= 0) startWind(e, "bite", ang, 0.45, { kind: "cone", range: 100, arc: 1.9 });
      break;
    }
    case "pachy": case "carno": {
      // 撞头 / 牛角冲锋：更快更短
      steer(e, tg.x, tg.y, S.spd * spdM, dt);
      if (d > 100 && d < S.chargeLen && e.atkCD <= 0) startWind(e, "charge", ang, e.sp === "carno" ? 0.6 : 0.5, { kind: "line", len: S.chargeLen, w: 64 });
      else if (d <= 100 && e.atkCD <= 0) startWind(e, "bite", ang, 0.35, { kind: "cone", range: 96, arc: 1.8 });
      break;
    }
    case "spitter": {
      let px = -Math.sin(ang) * (e.id % 2 ? 1 : -1), py = Math.cos(ang) * (e.id % 2 ? 1 : -1);
      if (d < 220) steer(e, e.x - Math.cos(ang) * 100 + px * 40, e.y - Math.sin(ang) * 100 + py * 40, S.spd * 1.1 * spdM, dt);
      else if (d > 360) steer(e, tg.x, tg.y, S.spd * spdM, dt);
      else steer(e, e.x + px * 100, e.y + py * 100, S.spd * 0.6, dt);
      if (d < 480 && e.atkCD <= 0) startWind(e, "spit", ang, 0.55, { kind: "line", len: 320, w: 14 });
      break;
    }
    case "ankylo": {
      steer(e, tg.x, tg.y, S.spd * spdM, dt);
      if (d < 120 && e.atkCD <= 0) startWind(e, "slam", ang, 0.9, { kind: "circle", r: 140 });
      break;
    }
    case "stego": {
      steer(e, tg.x, tg.y, S.spd * spdM, dt);
      if (d < 150 && e.atkCD <= 0) startWind(e, "sweep", ang, 0.75, { kind: "circle", r: 165 });
      break;
    }
    case "ptera": {
      // 空中绕着目标盘旋，寻机俯冲
      if (!e.fly) takeOff(e);
      const orb = e.t * 0.9 * (e.id % 2 ? 1 : -1), ox = tg.x + Math.cos(orb) * 230, oy = tg.y + Math.sin(orb) * 170;
      steer(e, ox, oy, S.spd * spdM, dt, 900);
      if (e.atkCD <= 0 && d < 460 && d > 60) startWind(e, "dive", ang, 0.55, { kind: "line", len: d + 50, w: 60 });
      break;
    }
    case "quetz": {
      // 风神翼龙 Boss：空中大圈盘旋；风刃 / 俯冲 / 尖啸召唤；攻击若干次后落地震击并休息
      if (!e.fly) takeOff(e);
      const orb = e.t * 0.7 * (e.id % 2 ? 1 : -1), ox = tg.x + Math.cos(orb) * 320, oy = tg.y + Math.sin(orb) * 230;
      steer(e, ox, oy, S.spd * spdM, dt, 800);
      if (e.atkCD <= 0) {
        if (e.dives >= (e.enraged ? 5 : 4)) {
          // 体力耗尽：俯冲落地震击（落点固定在玩家当前位置附近），之后落地休息
          e.tx = tg.x + Math.cos(ang) * 20; e.ty = tg.y + Math.sin(ang) * 20;
          startWind(e, "wslam", ang, e.enraged ? 0.75 : 0.95, { kind: "circle", r: 240, fixed: true });
        } else {
          const r = Math.random();
          if (d < 560 && d > 80 && r < 0.4) startWind(e, "dive", ang, e.enraged ? 0.4 : 0.55, { kind: "line", len: d + 70, w: 100 });
          else if (r < 0.78) startWind(e, "gust", ang, e.enraged ? 0.5 : 0.7, { kind: "cone", range: 640, arc: 1.0 });
          else startWind(e, "screech", ang, 0.8, { kind: "ring", r: 420 });
        }
      }
      break;
    }
    case "argent": {
      // 巨兽：踩踏 / 尾扫 / 长颈砸击
      steer(e, tg.x, tg.y, S.spd * spdM * (d > 300 ? 1 : 0.5), dt, 500);
      if (e.atkCD <= 0) {
        const r = Math.random();
        if (d < 260) { if (r < 0.5) startWind(e, "gstomp", ang, 0.95, { kind: "circle", r: 270 }); else startWind(e, "sweep", ang, 0.8, { kind: "circle", r: 250 }); }
        else if (d < 420) startWind(e, "neck", ang, 0.85, { kind: "cone", range: 420, arc: 0.55 });
        else startWind(e, "gstomp", ang, 1.0, { kind: "circle", r: 270 });
      }
      break;
    }
    case "rex": case "mechrex": {
      steer(e, tg.x, tg.y, S.spd * spdM * (d > 260 ? 1 : 0.7), dt);
      if (e.atkCD <= 0) {
        const r = Math.random();
        let t;
        if (d < 200) t = r < 0.5 ? "bbite" : r < 0.82 ? "stomp" : "roar";
        else if (d < 440) t = r < 0.35 ? "bcharge" : r < 0.72 ? "stomp" : "roar";
        else t = r < 0.65 ? "bcharge" : "roar";
        if (e.sp === "mechrex" && (t === "roar" || Math.random() < 0.3)) t = "laser";   // 机甲暴龙：激光齐射代替召唤
        if (t === "bbite") startWind(e, "bbite", ang, e.enraged ? 0.4 : 0.52, { kind: "cone", range: 190, arc: 2.1 });
        else if (t === "stomp") {
          const dd = Math.min(d, 380);
          e.tx = e.x + Math.cos(ang) * dd; e.ty = e.y + Math.sin(ang) * dd;
          startWind(e, "stomp", ang, e.enraged ? 0.5 : 0.65, { kind: "circle", r: 215, fixed: true });
        }
        else if (t === "roar") startWind(e, "roar", ang, 0.85, { kind: "ring", r: 540 });
        else if (t === "laser") startWind(e, "laser", ang, e.enraged ? 0.45 : 0.6, { kind: "cone", range: 700, arc: 0.5 });
        else startWind(e, "bcharge", ang, e.enraged ? 0.55 : 0.75, { kind: "line", len: 620, w: 96 });
      }
      break;
    }
  }
}
function startWind(e, type, ang, dur, shape) {
  e.atkType = type; e.dir = ang; e.shape = shape;
  setState(e, "wind", dur);
  e.sq = 0.82;
  if (type === "roar" || type === "screech") sfx("bossRoar");
  else if (type === "spit") sfx("spit");
  else if (type === "laser") sfx("gunSpin");
  else if (type === "gstomp" || type === "neck" || type === "wslam") sfx("roar");
  else if (type === "gust") sfx("wing");
}
function beginAct(e, tg) {
  const type = e.atkType, S = SPECIES[e.sp];
  const ang = e.dir;
  e.gz = floorAt(e.x, e.y, e.z);
  switch (type) {
    case "bite": setState(e, "act", 0.22); e.vx = Math.cos(ang) * 330; e.vy = Math.sin(ang) * 330; sfx("swing"); break;
    case "pounce": setState(e, "act", 0.42); e.airMove = true; sfx("swing"); break;
    case "charge": { const sp = S.chargeSpd || 430, len = S.chargeLen || 400; setState(e, "act", len / sp + 0.08); sfx("dash"); break; }
    case "spit": {
      setState(e, "act", 0.1);
      const n = e.lvl >= 4 ? 3 : 1;
      for (let i = 0; i < n; i++) {
        const a = ang + (i - (n - 1) / 2) * 0.24;
        G.projs.push({ from: "enemy", owner: e, kind: "acid", x: e.x + Math.cos(a) * 24, y: e.y + Math.sin(a) * 24, z: e.z + 34, vx: Math.cos(a) * 310, vy: Math.sin(a) * 310, r: 11, dmg: enemyDmg(e, 1), life: 2.4 });
      }
      break;
    }
    case "laser": {
      // 机甲激光：机甲暴龙三连发
      setState(e, "act", 0.18);
      const n = e.sp === "mechrex" ? 3 : 1;
      for (let i = 0; i < n; i++) {
        const a = ang + (i - (n - 1) / 2) * 0.16;
        G.projs.push({ from: "enemy", owner: e, kind: "laser", x: e.x + Math.cos(a) * 30 * e.scale, y: e.y + Math.sin(a) * 30 * e.scale, z: e.z + 40 * e.scale, vx: Math.cos(a) * 780, vy: Math.sin(a) * 780, r: 11, dmg: enemyDmg(e, 0.9), life: 1.1 });
      }
      burst(e.x + Math.cos(ang) * 30 * e.scale, e.y + Math.sin(ang) * 30 * e.scale, e.z + 40 * e.scale, 8, ["#ff6b8a", "#fff"], 160, 0.3, 4, "sq", 0, true);
      sfx("zap");
      break;
    }
    case "slam": setState(e, "act", 0.18); enemyShockwave(e, 140, 1, 360); break;
    case "sweep": setState(e, "act", 0.5); sfx("swing"); break;
    case "gstomp": {
      // 巨兽仰立后重重落下
      setState(e, "act", 0.45);
      enemyShockwave(e, e.shape ? e.shape.r : 270, 1.3, 620); shake(22); G.hitstop = Math.max(G.hitstop, 0.06);
      for (const o of G.enemies) if (o !== e && !o.dead && !SPECIES[o.sp].boss && dist(o.x, o.y, e.x, e.y) < 270) knockDown(o, 320);
      break;
    }
    case "neck": setState(e, "act", 0.45); sfx("swing"); break;
    case "dive": {
      setState(e, "act", 0.62);
      e.sx = e.x; e.sy = e.y;
      e.tx = tg ? tg.x + Math.cos(ang) * 30 : e.x + Math.cos(ang) * 220; e.ty = tg ? tg.y + Math.sin(ang) * 30 : e.y + Math.sin(ang) * 220;
      sfx("dash");
      break;
    }
    case "bbite": setState(e, "act", 0.28); e.vx = Math.cos(ang) * 260; e.vy = Math.sin(ang) * 260; sfx("swing"); break;
    case "stomp": setState(e, "act", 0.62); e.sx = e.x; e.sy = e.y; e.airMove = true; sfx("swing"); break;
    case "roar": {
      setState(e, "act", 1.0); shake(10);
      const L = e.lvl;
      for (let i = 0; i < 2; i++) { const a = rand(TAU), x = e.x + Math.cos(a) * 130, y = e.y + Math.sin(a) * 100; if (spawnOk(x, y)) spawnEnemy("compy", x, y, { lvl: L, aggro: true }); }
      break;
    }
    case "bcharge": setState(e, "act", 1.15); sfx("dash"); break;
    case "gust": {
      // 风神翼龙：扇翅放出一排贴地风刃
      setState(e, "act", 0.25);
      const n = e.enraged ? 7 : 5, gz = terrainH(e.x, e.y);
      for (let i = 0; i < n; i++) {
        const a = ang + (i - (n - 1) / 2) * 0.17;
        G.projs.push({ from: "enemy", owner: e, kind: "wind", x: e.x + Math.cos(a) * 40, y: e.y + Math.sin(a) * 40, z: gz + 22, vx: Math.cos(a) * 540, vy: Math.sin(a) * 540, r: 16, dmg: enemyDmg(e, 0.8), life: 1.3 });
      }
      dust(e.x, e.y, 10, 220, null, gz); sfx("dash");
      break;
    }
    case "screech": {
      // 风神翼龙：尖啸冲击环 + 召唤 2 只翼龙（场上翼龙最多 4 只，避免堆积）
      setState(e, "act", 1.0); shake(8);
      let nPt = G.enemies.filter(o => !o.dead && o.sp === "ptera").length;
      for (let i = 0; i < 2 && nPt < 4; i++) { const a = rand(TAU), x = e.x + Math.cos(a) * 160, y = e.y + Math.sin(a) * 120; if (spawnOk(x, y)) { const pt = spawnEnemy("ptera", x, y, { lvl: e.lvl, aggro: true }); pt.state = "chase"; nPt++; } }
      break;
    }
    case "wslam": {
      // 风神翼龙：从空中砸向固定落点
      setState(e, "act", 0.55);
      e.sx = e.x; e.sy = e.y; e.sz = e.z; e.airMove = true;
      sfx("dash");
      break;
    }
    default: setState(e, "rec", 0.3);
  }
}
function actAI(e, tg, dt, spdM) {
  const type = e.atkType, p = e.st / e.dur, ang = e.dir, S = SPECIES[e.sp];
  const kind = {
    bite: () => {
      hurtPlayersShape(e, { kind: "cone", x: e.x, y: e.y, ang, range: 82, arc: 1.7 }, 1, 260);
      if (e.st >= e.dur) { setState(e, "rec", 0.45); e.atkCD = rand(0.6, 1.1); }
    },
    pounce: () => {
      e.vx = Math.cos(ang) * 560; e.vy = Math.sin(ang) * 560; e.z = e.gz + Math.sin(Math.PI * Math.min(1, p)) * 46;
      hurtPlayersShape(e, { kind: "circle", x: e.x, y: e.y, r: eRad(e) + 8 }, 1.25, 300, 50);
      if (e.st >= e.dur) { e.airMove = false; e.z = Math.max(e.z, terrainH(e.x, e.y)); e.vx *= 0.2; e.vy *= 0.2; dust(e.x, e.y, 5, 100); setState(e, "rec", 0.6); e.atkCD = rand(0.9, 1.5); }
    },
    charge: () => {
      const sp = (S.chargeSpd || 430) * Math.min(1, 0.3 + e.st * 4);
      e.vx = Math.cos(ang) * sp; e.vy = Math.sin(ang) * sp;
      if (Math.random() < dt * 40) dust(e.x, e.y, 1, 60);
      hurtPlayersShape(e, { kind: "circle", x: e.x + Math.cos(ang) * 14, y: e.y + Math.sin(ang) * 14, r: eRad(e) }, 1.4, 400);
      if (e.st >= e.dur) { setState(e, "rec", 0.9); e.atkCD = rand(1.8, 2.6); }
    },
    spit: () => { if (e.st >= e.dur) { setState(e, "rec", 0.6); e.atkCD = (e.elite ? 1.5 : 2) + rand(0, 0.8); } },
    laser: () => { brake(e, dt); if (e.st >= e.dur) { setState(e, "rec", 0.5); e.atkCD = S.boss ? (e.enraged ? 0.7 : 1.0) : 1.8; } },
    slam: () => { if (e.st >= e.dur) { setState(e, "rec", 1.0); e.atkCD = 1.3; } },
    sweep: () => {
      // 原地旋转尾扫
      const r = e.shape ? e.shape.r : 165;
      hurtPlayersShape(e, { kind: "circle", x: e.x, y: e.y, r }, 1.1, 620);
      if (Math.random() < dt * 30) { const a = ang + p * TAU; addPart({ x: e.x + Math.cos(a) * r * 0.9, y: e.y + Math.sin(a) * r * 0.9, z: e.gz + 10, vz: 60, life: 0.3, size: 6, col: "#fff", shape: "circ", add: true, grow: -10 }); }
      if (e.st >= e.dur) {
        for (const o of G.enemies) if (o !== e && !o.dead && !SPECIES[o.sp].boss && dist(o.x, o.y, e.x, e.y) < r) knockDown(o, 300);
        setState(e, "rec", 0.7); e.atkCD = 1.6;
      }
    },
    gstomp: () => { if (e.st >= e.dur) { setState(e, "rec", 1.1); e.atkCD = e.enraged ? 1.0 : 1.4; } },
    neck: () => {
      hurtPlayersShape(e, { kind: "cone", x: e.x, y: e.y, ang, range: 420, arc: 0.6 }, 1.25, 560);
      if (e.st > e.dur * 0.5 && !e.neckHit) { e.neckHit = true; const hx = e.x + Math.cos(ang) * 300, hy = e.y + Math.sin(ang) * 300; dust(hx, hy, 10, 180); addRing(hx, hy, 10, 120, 0.4, "#fff", 7); shake(10); sfx("smash"); hitBreakables({ kind: "circle", x: hx, y: hy, r: 120 }, null, 3); }
      if (e.st >= e.dur) { e.neckHit = false; setState(e, "rec", 0.8); e.atkCD = 1.5; }
    },
    dive: () => {
      // 翼龙俯冲：沿直线扑向目标，中途贴地再拉起
      const q = easeInOut(Math.min(1, p));
      e.x = lerp(e.sx, e.tx, q); e.y = lerp(e.sy, e.ty, q);
      e.gz = terrainH(e.x, e.y);
      e.z = e.gz + lerp(S.flyH, 16, Math.sin(Math.PI * Math.min(1, p)));
      hurtPlayersShape(e, { kind: "circle", x: e.x, y: e.y, r: eRad(e) + 10 }, 1.2, 380, 80);
      if (Math.random() < dt * 30) addPart({ x: e.x, y: e.y, z: e.z, vz: 20, life: 0.25, size: 5, col: "rgba(255,255,255,.6)", shape: "circ", grow: 16 });
      if (e.st >= e.dur) {
        e.dives++;
        // Boss（风神翼龙）不按普通翼龙规则落地，而是攒够次数后主动震击落地
        if (e.dives >= 3 && !S.boss) landRest(e); else { setState(e, "rec", 0.35); e.atkCD = S.boss ? (e.enraged ? 0.5 : 0.8) : rand(1.0, 1.6); }
      }
    },
    gust: () => { brake(e, dt); if (e.st >= e.dur) { e.dives++; setState(e, "rec", 0.5); e.atkCD = e.enraged ? 0.7 : 1.1; } },
    screech: () => {
      // 尖啸冲击环：由内向外扩散，只在环带上判定
      const R = 420 * Math.min(1, p / 0.9), th = 34;
      if (!e.hitSet) e.hitSet = new Set();
      for (const pl of livePlayers()) {
        if (e.hitSet.has(pl.idx) || pl.z - e.gz > 30) continue;
        const dd = dist(pl.x, pl.y, e.x, e.y);
        if (dd < R + th * 0.5 && dd > R - th) { if (hurtPlayer(pl, enemyDmg(e, 0.7), e.x, e.y, 420)) e.hitSet.add(pl.idx); }
      }
      if (e.st < 0.9) addRing(e.x, e.y, R * 0.97, R, 0.12, "rgba(200,240,255,.9)", 12, e.gz);
      if (e.st >= e.dur) { e.dives++; setState(e, "rec", 0.6); e.atkCD = e.enraged ? 0.8 : 1.3; }
    },
    wslam: () => {
      // 俯冲落地震击：沿弧线砸向固定落点，落地后进入休息（可被攻击）
      const q = Math.min(1, p);
      e.x = lerp(e.sx, e.tx, easeInOut(q)); e.y = lerp(e.sy, e.ty, easeInOut(q));
      e.gz = terrainH(e.x, e.y);
      e.z = lerp(e.sz, e.gz, q * q);
      if (Math.random() < dt * 40) addPart({ x: e.x + rand(-20, 20), y: e.y + rand(-20, 20), z: e.z + rand(0, 40), vz: 30, life: 0.3, size: 6, col: "rgba(220,240,255,.7)", shape: "circ", grow: 18 });
      if (e.st >= e.dur) {
        e.z = e.gz; e.vz = 0;
        enemyShockwave(e, 240, 1.35, 640); shake(20); G.hitstop = Math.max(G.hitstop, 0.05);
        for (const o of G.enemies) if (o !== e && !o.dead && !SPECIES[o.sp].boss && dist(o.x, o.y, e.x, e.y) < 240) knockDown(o, 320);
        landRest(e, e.enraged ? 3.2 : 4.2);
        e.atkCD = 1.0;
      }
    },
    bbite: () => {
      hurtPlayersShape(e, { kind: "cone", x: e.x, y: e.y, ang, range: 190, arc: 2.1 }, 1, 380);
      brake(e, dt * 0.3);
      if (e.st >= e.dur) { setState(e, "rec", e.enraged ? 0.35 : 0.6); e.atkCD = e.enraged ? 0.5 : 1.0; }
    },
    stomp: () => {
      const q = easeInOut(Math.min(1, p));
      e.x = lerp(e.sx, e.tx, q); e.y = lerp(e.sy, e.ty, q);
      e.z = e.gz + Math.sin(Math.PI * Math.min(1, p)) * 170;
      collideStatic(e, 20);
      if (e.st >= e.dur) { e.airMove = false; e.z = Math.max(terrainH(e.x, e.y), e.gz); e.gz = e.z; enemyShockwave(e, 215, 1.2, 520); for (const o of G.enemies) if (o !== e && !o.dead && !SPECIES[o.sp].boss && dist(o.x, o.y, e.x, e.y) < 215) knockDown(o, 300); setState(e, "rec", e.enraged ? 0.6 : 1.0); e.atkCD = e.enraged ? 0.5 : 1.0; }
    },
    roar: () => {
      const R = 540 * Math.min(1, p / 0.9), th = 38;
      if (!e.hitSet) e.hitSet = new Set();
      for (const pl of livePlayers()) {
        if (e.hitSet.has(pl.idx) || pl.z - e.gz > 30) continue;
        const dd = dist(pl.x, pl.y, e.x, e.y);
        if (dd < R + th * 0.5 && dd > R - th) { if (hurtPlayer(pl, enemyDmg(e, 0.85), e.x, e.y, 460)) e.hitSet.add(pl.idx); }
      }
      if (e.st < 0.9) addRing(e.x, e.y, R * 0.97, R, 0.12, "rgba(255,255,255,.9)", 14, e.gz);
      if (e.st >= e.dur) { setState(e, "rec", 0.7); e.atkCD = e.enraged ? 0.6 : 1.2; }
    },
    bcharge: () => {
      const sp = 520 * Math.min(1, 0.3 + e.st * 4) * spdM;
      e.vx = Math.cos(ang) * sp; e.vy = Math.sin(ang) * sp;
      if (Math.random() < dt * 50) dust(e.x, e.y, 2, 90);
      hurtPlayersShape(e, { kind: "circle", x: e.x + Math.cos(ang) * 24, y: e.y + Math.sin(ang) * 24, r: eRad(e) * 0.9 }, 1.3, 520);
      // 暴龙冲锋撞飞小怪
      for (const o of G.enemies) if (o !== e && !o.dead && o.down <= 0 && !SPECIES[o.sp].boss && dist(o.x, o.y, e.x, e.y) < eRad(e) + eRad(o)) { o.kx += Math.cos(ang) * 500; o.ky += Math.sin(ang) * 500; knockDown(o, 500); }
      shake(3);
      if (e.st >= e.dur) { setState(e, "rec", 0.8); e.atkCD = e.enraged ? 0.6 : 1.2; }
    },
  }[type];
  if (kind) kind(); else setState(e, "chase", 0);
}

// =====================================================================
//  弹射物（玩家：雷电球 / 激光 / 机枪子弹 / 宠物毒液；敌人：毒液 / 激光）
// =====================================================================
function updateProjs(dt) {
  for (let i = G.projs.length - 1; i >= 0; i--) {
    const pr = G.projs[i];
    pr.life -= dt;
    const steps = Math.ceil(Math.hypot(pr.vx, pr.vy) * dt / 12);
    let dead = pr.life <= 0;
    const bullet = pr.kind === "bullet";
    for (let s = 0; s < steps && !dead; s++) {
      pr.x += pr.vx * dt / steps; pr.y += pr.vy * dt / steps;
      if (terrainH(pr.x, pr.y) > pr.z) { dead = true; break; }
      // 撞到高物体
      eachStatic(pr.x, pr.y, 60, o => {
        if (dead || !o.r) return;
        if (o.h < 999 && pr.z >= o.gz + o.h) return;
        const within = o.box ? (Math.abs(pr.x - o.x) < o.box + pr.r * 0.5 && Math.abs(pr.y - o.y) < o.box + pr.r * 0.5) : Math.hypot(pr.x - o.x, pr.y - o.y) < o.r + pr.r * 0.5;
        if (within) {
          dead = true;
          if (o.breakable && pr.from === "player") damageObj(o, 1, pr.owner);
        }
      });
      if (dead) break;
      if (pr.from === "enemy") {
        for (const p of livePlayers()) {
          if (p.z - pr.z > 40) continue;
          if (Math.hypot(p.x - pr.x, p.y - pr.y) < pr.r + 15) { if (hurtPlayer(p, pr.dmg, pr.x - pr.vx * 0.05, pr.y - pr.vy * 0.05, 200)) { dead = true; break; } }
        }
        if (!dead) for (const pt of G.pets) {
          if (pt.down > 0 || pt.z - pr.z > 40) continue;
          if (Math.hypot(pt.x - pr.x, pt.y - pr.y) < pr.r + 12) { hurtPet(pt, pr.dmg, pr.x, pr.y, 180); dead = true; break; }
        }
      } else {
        for (const e of G.enemies) {
          if (e.dead || e.spawnT > 0 || pr.hit.has(e.id)) continue;
          if (e.z - pr.z > 90 || pr.z - e.z > 60 + 40 * e.scale) continue;   // 高度不符（飞行目标要跳起来打）
          if (Math.hypot(e.x - pr.x, e.y - pr.y) < pr.r + eRad(e)) {
            pr.hit.add(e.id);
            const m = Math.hypot(pr.vx, pr.vy) || 1;
            damageEnemy(e, pr.dmg, { dx: pr.vx / m, dy: pr.vy / m, kb: pr.kb !== undefined ? pr.kb : WEAPON_DEF.thunder.kb, crit: pr.crit, owner: pr.owner, heavy: pr.crit && !bullet, noStop: bullet || !!pr.pet, small: bullet || !!pr.pet, byPet: pr.pet || null, noPoison: !!pr.pet, noStagger: bullet && !pr.crit });
            if (bullet) burst(pr.x, pr.y, pr.z, 4, ["#ffe27a", "#fff", "#ff9f1c"], 220, 0.2, 3, "sq", 0, true);
            if (pr.kind === "orb") {
              // 连锁闪电
              let best = null, bd = 190;
              for (const o of G.enemies) { if (o === e || o.dead || o.spawnT > 0 || pr.hit.has(o.id)) continue; const dd = dist(o.x, o.y, e.x, e.y); if (dd < bd) { bd = dd; best = o; } }
              if (best) {
                pr.hit.add(best.id);
                G.bolts.push({ x1: e.x, y1: e.y, x2: best.x, y2: best.y, z: e.z + 36, life: 0.2, max: 0.2 });
                damageEnemy(best, pr.dmg * 0.55, { dx: 0, dy: 0, kb: 0, owner: pr.owner });
                sfx("zap");
              }
            }
            pr.pierce--;
            if (pr.pierce <= 0) { dead = true; break; }
          }
        }
      }
    }
    if (pr.kind === "acid") { if (Math.random() < dt * 40) addPart({ x: pr.x, y: pr.y, z: pr.z, vz: -20, g: 200, life: 0.3, size: 5, col: "#b8ff6a", shape: "circ" }); }
    else if (pr.kind === "laser") { if (Math.random() < dt * 60) addPart({ x: pr.x, y: pr.y, z: pr.z, life: 0.2, size: 5, col: "#ff6b8a", shape: "circ", grow: -14, add: true }); }
    else if (pr.kind === "wind") { if (Math.random() < dt * 70) addPart({ x: pr.x + rand(-10, 10), y: pr.y + rand(-10, 10), z: pr.z + rand(-8, 8), vz: 20, life: 0.28, size: 6, col: pick(["#dff4ff", "#ffffff", "#9fd8ff"]), shape: "circ", grow: 10, add: true }); }
    else if (bullet) { if (Math.random() < dt * 25) addPart({ x: pr.x, y: pr.y, z: pr.z, life: 0.12, size: 3, col: "#ffd27a", shape: "circ", grow: -10, add: true }); }
    else if (Math.random() < dt * 60) addPart({ x: pr.x, y: pr.y, z: pr.z, life: 0.25, size: 7, col: "#9ff0ff", shape: "circ", grow: -14, add: true });
    if (dead) {
      if (pr.kind === "acid") { burst(pr.x, pr.y, pr.z, 8, ["#b8ff6a", "#7acb2e"], 160, 0.4, 5, "circ", 400); addRing(pr.x, pr.y, 4, 34, 0.25, "#b8ff6a", 4); }
      else if (pr.kind === "laser") burst(pr.x, pr.y, pr.z, 6, ["#ff6b8a", "#fff"], 180, 0.25, 4, "sq", 0, true);
      else if (pr.kind === "wind") { burst(pr.x, pr.y, pr.z, 8, ["#dff4ff", "#fff", "#9fd8ff"], 200, 0.3, 5, "circ", 0, true); addRing(pr.x, pr.y, 6, 40, 0.25, "#dff4ff", 4); }
      else if (bullet) burst(pr.x, pr.y, pr.z, 3, ["#ffd27a", "#fff"], 160, 0.18, 3, "sq", 300, true);
      else burst(pr.x, pr.y, pr.z, 8, ["#9ff0ff", "#fff"], 200, 0.3, 4, "sq", 0, true);
      G.projs.splice(i, 1);
    }
  }
}

// =====================================================================
//  关卡流程 / 存档快照 / 刷怪 / Boss / 传送门 / 氛围
// =====================================================================
function levelGoal(n) { return 12 + n * 5 + (activePlayers().length - 1) * 4; }
/** 玩家快照（存档用）：等级 / 装备 / 背包 / 变身 / 宠物 */
function serializePlayers() {
  return {
    players: G.players.map(p => p.active ? {
      lvl: p.lvl, xp: p.xp, gems: p.gems, kills: p.kills, score: p.score, eq: p.eq, bag: p.bag,
      form: p.form, formT: p.formT, formWeapon: p.formWeapon,
      pets: petsOf(p).map(pt => ({ sp: pt.sp, lvl: pt.lvl, xp: pt.xp })),
    } : null),
  };
}
/** 从快照恢复当前已加入的玩家；快照里没有的玩家按平均等级补齐并给起步装备 */
function restorePlayers(snap) {
  const list = (snap && snap.players) || [];
  const avail = list.filter(Boolean);
  const avg = avail.length ? avail.reduce((s, q) => s + (q.lvl || 1), 0) / avail.length : 1;
  for (const p of activePlayers()) {
    const s = list[p.idx];
    if (s) {
      p.lvl = Math.max(1, s.lvl | 0); p.xp = s.xp || 0; p.gems = s.gems || 0; p.kills = s.kills || 0; p.score = s.score || 0;
      p.eq = { weapon: null, helmet: null, armor: null, charm: null };
      for (const k in p.eq) if (s.eq && s.eq[k]) p.eq[k] = reviveItem(s.eq[k]);
      p.bag = (s.bag || []).map(reviveItem).filter(Boolean).slice(0, BAG_CAP);
      p.form = s.form && FORMS[s.form] ? s.form : ""; p.formT = p.form ? Math.max(10, s.formT || 0) : 0; p.formWeapon = p.form ? (s.formWeapon || FORMS[p.form].weapon) : "";
      for (const pt of (s.pets || []).slice(0, MAX_PETS)) if (PET_DEF[pt.sp]) spawnPet(p.idx, pt.sp, pt.lvl || 1, pt.xp || 0, true);
    } else {
      p.lvl = Math.max(1, Math.round(avg * 0.9));
      const it = makeItem(pick(["weapon", "armor", "helmet"]), Math.max(1, G.level), 0, Math.min(2, Math.floor(avg / 6)));
      p.eq[it.slot] = it;
    }
  }
}
/**
 * 保存角色快照（最新状态，所有关卡通用）。
 * 本局未加入的玩家位保留上次存档的数据，避免单人游玩时抹掉其他玩家的装备。
 */
function saveRoster() {
  if (!activePlayers().length) return;
  const prev = (SAVE.roster && SAVE.roster.players) || [];
  const cur = serializePlayers();
  cur.players = cur.players.map((q, i) => q || prev[i] || null);
  SAVE.roster = cur;
  writeSave();
}
/** 记录进度：解锁到第 n 关，并保存当前玩家快照 */
function saveProgress(n) {
  SAVE.unlocked = Math.max(SAVE.unlocked, n);
  saveRoster();
}
/**
 * 临时生成第 n 关用于预览（主菜单关卡预览图），回调结束后完整恢复当前世界状态。
 * genLevel 会重置 world 的集合，这里先换成临时容器再还原引用。
 */
function withLevelPreview(n, fn) {
  const sv = { chunks: world.chunks, done: world.done, broken: world.broken, dirty: world.dirty, seed: world.seed, gen: world.gen, LV: Object.assign({}, LV), bid: _bid };
  world.chunks = new Map(); world.done = new Set(); world.broken = new Set(); world.dirty = new Set();
  try { genLevel(n); fn(); }
  finally {
    world.chunks = sv.chunks; world.done = sv.done; world.broken = sv.broken; world.dirty = sv.dirty; world.seed = sv.seed; world.gen = sv.gen;
    Object.assign(LV, sv.LV); _bid = sv.bid;
  }
}
function startGame(count, level) {
  level = clamp(level || 1, 1, Math.max(1, SAVE.unlocked));
  const oldPads = G.players.map(p => p.pad);
  initPlayers(count);
  G.players.forEach((p, i) => { p.pad = oldPads[i] === undefined ? -1 : oldPads[i]; });
  G.pets = [];
  G.kills = 0; G.bossCount = Math.max(0, level - 1); G.time = 0; G.run = { kills: 0, time: 0, items: 0, blds: 0 };   // 每关一个 Boss：已击败数 = 已通关数
  G.level = level;
  // 无论选择哪一关（含第 1 关），都用最新角色快照恢复：以前获得的装备 / 背包 / 等级 / 宠物全部带上
  if (SAVE.roster) restorePlayers(SAVE.roster);
  else if (level > 1) {
    // 没有快照（例如清了存档）：按关卡给起步成长
    for (const p of activePlayers()) { p.lvl = 1 + Math.round((level - 1) * 2.2); const it = makeItem(pick(["weapon", "armor", "helmet"]), level, 0, Math.min(2, Math.floor(level / 3))); p.eq[it.slot] = it; }
  }
  for (const p of activePlayers()) p.hp = p.hpGhost = pMaxHp(p);
  startLevel(level);
  ensureAudio();
}
/** 进入第 n 关：重新生成有限世界，玩家保留等级 / 装备 / 背包 / 变身 / 宠物 */
function startLevel(n) {
  genLevel(n);
  G.enemies = []; G.pickups = []; G.projs = []; G.parts = []; G.texts = []; G.rings = []; G.slashes = []; G.bolts = []; G.toasts = []; G.debris = [];
  G.level = n; G.levelKills = 0; G.levelGoal = levelGoal(n); G.levelState = "fight"; G.bossLevel = true; G.bossDone = false; G.boss = null;   // 每关都有 Boss
  G.levelTime = 0; G.portalT = 0; G.wipeT = 0; G.combo = { n: 0, t: 0 }; G.spawnT = 2.5; G.banner = null; G.paused = false; G.tip = n === 1 ? 16 : 0; G.clearStats = null; G.hitstop = 0;
  G.cam.x = 0; G.cam.y = 0; G.cam.zoom = 1;
  let k = 0;
  for (const p of G.players) {
    if (!p.active) continue;
    p.dead = false; p.revProg = 0; p.x = -66 + k * 44; p.y = 30 + (k % 2) * 24; p.z = 0; p.vx = p.vy = p.vz = p.kx = p.ky = 0; p.px = p.x; p.py = p.y;
    p.hp = p.hpGhost = pMaxHp(p); p.onGround = true; p.invuln = 1.5; p.atk = null; p.flame = false; p.firing = false; p.gunHeat = 0; p.bagOpen = false; p.stam = 100; p.exhausted = false; p.sprint = 0; p.stagger = 0;
    p.roarT = 0; p.dashT = 0; p.jumps = 0; p.flipT = 0; p.critT = 0;
    // 变身形态延续到下一关（不再清除）
    k++;
  }
  // 宠物跟着主人进入新关卡
  for (const pt of G.pets) {
    const o = G.players[pt.owner];
    if (!o) continue;
    pt.x = o.x + rand(-50, 50); pt.y = o.y + rand(30, 60); pt.z = 0; pt.vx = pt.vy = pt.vz = pt.kx = pt.ky = 0; pt.px = pt.x; pt.py = pt.y;
    pt.down = 0; pt.maxhp = petMaxHp(pt); pt.hp = pt.maxhp; pt.tgt = null; pt.atk = -1;
  }
  G.phase = "play";
  const bossName = SPECIES[bossFor(n)].name;
  const sub = "击败 " + G.levelGoal + " 只敌人后 " + bossName + " 登场 · 击败它开启传送门 · 拆建筑找宝物";
  banner("第 " + n + " 关 · " + LV.name, sub, "#7dff7d", 4);
  saveProgress(n);
}
function openPortal() {
  LV.portal.open = true; LV.portal.t = 0;
  G.levelState = "portal";
  banner("传送门已开启！", "全员进入传送门前往下一关", "#9ff0ff", 3.5);
  sfx("portal"); shake(6);
  toast("传送门在雷达上以青色标记", "#9ff0ff");
}
function finishLevel() {
  G.phase = "clear"; G.clearT = 0;
  G.run.time += G.levelTime;
  G.clearStats = { level: G.level, kills: G.levelKills, time: G.levelTime, players: activePlayers().map(p => ({ name: p.name, lvl: p.lvl, kills: p.kills, pal: p.pal, gems: p.gems, pets: petsOf(p).length })) };
  sfx("clear");
  for (const p of activePlayers()) {
    if (p.dead) revivePlayer(p, 1);
    p.hp = pMaxHp(p); p.bagOpen = false; p.firing = false; p.flame = false;
    // 变身形态带入下一关：刷新持续时间
    if (p.form) p.formT = Math.max(p.formT, FORMS[p.form].dur);
  }
  for (const pk of G.pickups) if (pk.kind === "item" || pk.kind === "form" || pk.kind === "xpgem" || pk.kind === "egg") pk.life = Math.max(pk.life, 10);
  saveProgress(G.level + 1);
  toast("进度已保存 · 下次可从第 " + (G.level + 1) + " 关继续", "#9ff0ff");
}
/** 结算画面计时（render 在 phase === "clear" 时调用） */
function updateClear(dt) {
  G.clearT += dt;
  if (G.clearT > 10) nextLevel();
}
function nextLevel() { if (G.phase === "clear") startLevel(G.level + 1); }

function updateSpawner(dt) {
  const lv = livePlayers();
  if (!lv.length) return;
  const c = allyCenter(), L = enemyLevel();
  G.danger = L; G.levelTime += dt;
  // 营地守卫：玩家靠近才生成
  G.campT = (G.campT || 0) - dt;
  if (G.campT <= 0) {
    G.campT = 0.4;
    for (const ch of world.chunks.values()) {
      if (!ch.camps.length || world.done.has(ch.key)) continue;
      if (ch.camps.some(cp => dist(cp.x, cp.y, c.x, c.y) < 1150)) { world.done.add(ch.key); for (const cp of ch.camps) spawnCamp(cp.x, cp.y); }
    }
  }
  // 关卡目标
  const goalMet = G.levelKills >= G.levelGoal;
  if (goalMet && G.bossLevel && !G.bossDone && !G.boss) { spawnBoss(); G.levelState = "boss"; }
  if (goalMet && (!G.bossLevel || G.bossDone) && LV.portal && !LV.portal.open) openPortal();
  // 常规刷怪（目标达成后不再刷新）
  G.spawnT -= dt;
  const alive = G.enemies.filter(e => !e.dead && e !== G.boss).length;
  const cap = Math.min(34, Math.round(5 + activePlayers().length * 2.2 + G.level * 1.1));
  const remain = G.levelGoal - G.levelKills;
  if (!goalMet && G.spawnT <= 0 && alive < cap && alive < remain + 3) {
    G.spawnT = rand(1.0, 2.0) * Math.max(0.5, 1 - G.level * 0.04);
    const vw = G.cam.halfW, vh = G.cam.halfH;
    for (let tries = 0; tries < 10; tries++) {
      const a = rand(TAU), x = c.x + Math.cos(a) * (vw + 140), y = c.y + Math.sin(a) * (vh + 120);
      if (!spawnOk(x, y)) continue;
      let sp = pickSpecies(L);
      // 巨兽同屏最多一只
      if (SPECIES[sp].boss && G.enemies.some(e => !e.dead && SPECIES[e.sp].boss)) sp = "carno";
      const grp = sp === "compy" ? randi(3, 5) : sp === "ptera" ? randi(1, 2) : 1;
      const big = SPECIES[sp].boss;
      const elite = !big && sp !== "compy" && Math.random() < 0.04 + G.level * 0.012;
      const mech = !big && Math.random() < mechChance(L);
      for (let i = 0; i < grp; i++) {
        const sx = x + rand(-50, 50), sy = y + rand(-40, 40);
        if (!spawnOk(sx, sy)) continue;
        const e = spawnEnemy(sp, sx, sy, { lvl: L, elite, mech, aggro: big || Math.random() < 0.6 });
        if (big) { banner("巨兽出没！" + SPECIES[sp].name, "Lv." + L + " · 小心它的踩踏", "#ffb02e", 3); sfx("warn"); e.state = "chase"; }
      }
      break;
    }
  }
  // 传送门：所有存活玩家站进去 1.5 秒
  const P = LV.portal;
  if (P && P.open) {
    P.t += dt;
    const inside = lv.filter(p => dist(p.x, p.y, P.x, P.y) < 110).length;
    if (inside === lv.length) { G.portalT += dt; if (G.portalT >= 1.5) finishLevel(); }
    else G.portalT = Math.max(0, G.portalT - dt * 0.6);
    if (Math.random() < dt * 30) { const a = rand(TAU), r = rand(20, 80); addPart({ x: P.x + Math.cos(a) * r, y: P.y + Math.sin(a) * r, z: P.gz + rand(5, 20), vz: rand(60, 160), g: -40, life: rand(0.6, 1.2), size: rand(3, 6), col: pick(["#9ff0ff", "#c58bff", "#ffffff"]), shape: "sq", add: true, grow: -3 }); }
  }
  for (let i = G.enemies.length - 1; i >= 0; i--) if (G.enemies[i].dead) G.enemies.splice(i, 1);
}
function updateAmbient(dt) {
  const c = G.cam, b = biomeAt(c.x, c.y);
  G.biome = b;
  if (G.parts.length > 900) return;
  const vw = c.halfW * 2, vh = c.halfH * 2;
  if (Math.random() < dt * 14) {
    const x = c.x + rand(-vw / 2, vw / 2), y = c.y + rand(-vh / 2, vh / 2), gz = terrainH(x, y);
    if (gz >= 120) return;
    if (b === B_SNOW) addPart({ x, y, z: gz + rand(120, 260), vx: rand(-20, 10), vy: rand(0, 10), vz: rand(-50, -25), life: 5, size: rand(2.5, 4.5), col: "#ffffff", shape: "circ" });
    else if (b === B_LAVA) addPart({ x, y, z: gz + rand(0, 60), vx: rand(-10, 20), vy: 0, vz: rand(40, 90), life: rand(2, 3.4), size: rand(2, 4), col: pick(["#ff9f1c", "#ff5a1f", "#ffd15c"]), shape: "circ", add: true });
    else if (b === B_DESERT) addPart({ x, y, z: gz + rand(5, 60), vx: rand(60, 130), vy: rand(-10, 10), vz: 0, life: 3, size: rand(2, 4), col: "rgba(255,230,160,.8)", shape: "circ" });
    else addPart({ x, y, z: gz + rand(30, 150), vx: rand(-25, 25), vy: rand(-8, 8), vz: rand(-12, -4), life: 6, size: rand(4, 6), col: pick(["#9ff08a", "#ffd6f0", "#fff7ae"]), shape: "leaf", rot: rand(TAU), vr: rand(-2, 2) });
  }
}

// =====================================================================
//  特效更新
// =====================================================================
function updateFx(dt) {
  for (let i = G.parts.length - 1; i >= 0; i--) {
    const p = G.parts[i];
    p.life -= dt;
    if (p.life <= 0) { G.parts.splice(i, 1); continue; }
    p.vz -= p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    if (p.drag) { const f = Math.exp(-p.drag * dt); p.vx *= f; p.vy *= f; }
    if (p.z < p.floor && p.g > 100) { p.z = p.floor; p.vz *= -0.3; p.vx *= 0.7; p.vy *= 0.7; }
    p.size += p.grow * dt; p.rot += p.vr * dt;
    if (p.size < 0.3) p.life = 0;
  }
  for (let i = G.debris.length - 1; i >= 0; i--) {
    const d = G.debris[i];
    d.life -= dt; if (d.life <= 0) { G.debris.splice(i, 1); continue; }
    d.vz -= 900 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt; d.r += d.vr * dt;
    if (d.z < d.floor) { d.z = d.floor; d.vz *= -0.35; d.vx *= 0.6; d.vy *= 0.6; d.vr *= 0.5; }
  }
  for (let i = G.texts.length - 1; i >= 0; i--) { const t = G.texts[i]; t.life -= dt; t.z += t.vy * dt; t.vy *= Math.exp(-2.5 * dt); if (t.life <= 0) G.texts.splice(i, 1); }
  for (let i = G.rings.length - 1; i >= 0; i--) { const r = G.rings[i]; r.life -= dt; if (r.life <= 0) G.rings.splice(i, 1); }
  for (let i = G.slashes.length - 1; i >= 0; i--) { const s = G.slashes[i]; s.life -= dt; if (s.life <= 0) G.slashes.splice(i, 1); }
  for (let i = G.bolts.length - 1; i >= 0; i--) { const b = G.bolts[i]; b.life -= dt; if (b.life <= 0) G.bolts.splice(i, 1); }
  for (let i = G.toasts.length - 1; i >= 0; i--) { G.toasts[i].t -= dt; if (G.toasts[i].t <= 0) G.toasts.splice(i, 1); }
  if (G.banner) { G.banner.t -= dt; if (G.banner.t <= 0) G.banner = null; }
  if (G.combo.t > 0) { G.combo.t -= dt; if (G.combo.t <= 0) G.combo.n = 0; }
}

// =====================================================================
//  相机
// =====================================================================
function updateCamera(dt, snap) {
  let list = livePlayers();
  if (!list.length) list = activePlayers();
  const c = G.cam;
  if (list.length) {
    let minx = 1e9, maxx = -1e9, miny = 1e9, maxy = -1e9;
    for (const p of list) { minx = Math.min(minx, p.x); maxx = Math.max(maxx, p.x); miny = Math.min(miny, p.y); maxy = Math.max(maxy, p.y); }
    const cx = (minx + maxx) / 2, cy = (miny + maxy) / 2;
    const baseW = c.halfW * c.zoom * 2, baseH = c.halfH * c.zoom * 2;
    const spanX = maxx - minx + 520, spanY = maxy - miny + 380;
    c.tz = clamp(Math.min(baseW / spanX, baseH / spanY), 0.6, 1.0);
    const k = snap ? 1 : 1 - Math.exp(-7 * dt);
    c.x += (cx - c.x) * k; c.y += (cy - c.y) * k;
    c.zoom += (c.tz - c.zoom) * (snap ? 1 : 1 - Math.exp(-3 * dt));
  }
  c.shake = Math.max(0, c.shake - dt * 40);
  const s = c.shake;
  c.sx = s > 0 ? rand(-s, s) : 0; c.sy = s > 0 ? rand(-s, s) : 0;
}

// =====================================================================
//  主更新
// =====================================================================
function update(dt) {
  G.time += dt;
  if (G.hitstop > 0) { G.hitstop -= dt; dt *= 0.1; }
  for (const p of G.players) if (p.active) updatePlayer(p, dt);
  for (let i = G.pets.length - 1; i >= 0; i--) if (!updatePet(G.pets[i], dt)) G.pets.splice(i, 1);
  for (let i = G.enemies.length - 1; i >= 0; i--) {
    const e = G.enemies[i];
    if (e.dead || !Number.isFinite(e.x + e.y)) { G.enemies.splice(i, 1); continue; }
    updateEnemy(e, dt);
  }
  // 实体硬分离 + 撞击（不再互相穿模）
  separateEntities();
  for (const p of livePlayers()) unstickTerrain(p, p.px, p.py);
  for (const e of G.enemies) if (!e.dead) unstickTerrain(e, e.px, e.py);
  for (const pt of G.pets) unstickTerrain(pt, pt.px, pt.py);
  updateProjs(dt);
  updatePickups(dt);
  updateFx(dt);
  // 全灭处理：短暂倒计时后全体复活，并震退周围敌人
  if (G.wipeT > 0) {
    G.wipeT -= dt;
    if (G.wipeT <= 0) {
      const act = activePlayers();
      let cx = 0, cy = 0; for (const p of act) { cx += p.x; cy += p.y; }
      cx /= act.length; cy /= act.length;
      for (const p of act) revivePlayer(p, 0.6, cx + rand(-70, 70), cy + rand(-50, 50));
      for (const e of G.enemies) if (!SPECIES[e.sp].boss && dist(e.x, e.y, cx, cy) < 800) { e.kx += (e.x - cx) * 3; e.ky += (e.y - cy) * 3; knockDown(e, 400); }
      banner("全员复活！", "继续冒险", "#7dff7d", 2.5);
    }
  }
  if (G.tip > 0) G.tip -= dt;
}
