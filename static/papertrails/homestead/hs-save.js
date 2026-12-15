// 折纸家园 · 浏览器存档（localStorage，按世界种子分档）
import { H } from './hs-core.js?v=2';
import { DEFAULT_CLASS, CLASSES } from './hs-data.js?v=2';

const VERSION = 1;
export const SAVE_KEY = (seed) => `papertrails:home:v${VERSION}:${seed}`;
export const LAST_SEED_KEY = 'papertrails:lastSeed';

export function freshState(seed) {
  return {
    v: VERSION,
    seed,
    t: Date.now(),
    inv: { wood: 4, stick: 4, axe: 1, seed: 3, berry: 3 }, // 新手包：一把斧头和几根木棍

    home: null, // { x, z, level }
    structs: [],
    nodes: {}, // 已采集资源点 id → 重生时间戳（-1 = 永久清除）
    bush: {}, // 浆果丛 id → 浆果重新长出的时间戳
    cleared: {}, // 已清理的世界地块物件 "cx,cz" → [propName, ...]
    drops: [],
    trough: 0, // 食槽里的饲料份数
    animals: [],
    claimed: [],
    players: [0, 1, 2, 3].map((k) => ({ x: null, z: null, hp: CLASSES[DEFAULT_CLASS[k]].hp, cls: DEFAULT_CLASS[k], sel: 'hand' })),
    count: 1,
    clock: { t: 0, night: false }, // 当前昼/夜阶段已过去的秒数
    day: 1,
    auto: true, // 自动昼夜循环
    difficulty: 'normal',
    goals: {},
    stats: { kills: 0, crafted: 0, harvested: 0 },
  };
}

// 旧存档缺字段时用默认值补齐
function merge(base, saved) {
  for (const k in base) {
    if (saved[k] === undefined || saved[k] === null) continue;
    if (k === 'players') {
      base.players = base.players.map((p, i) => ({ ...p, ...(saved.players[i] || {}) }));
      for (const p of base.players) if (!CLASSES[p.cls]) p.cls = 'woodsman';
    } else if (base[k] && typeof base[k] === 'object' && !Array.isArray(base[k]) && k !== 'home') {
      base[k] = { ...base[k], ...saved[k] };
    } else base[k] = saved[k];
  }
  return base;
}

export function loadState(seed) {
  try {
    const raw = localStorage.getItem(SAVE_KEY(seed));
    if (raw) {
      const s = JSON.parse(raw);
      if (s && s.v === VERSION) return { state: merge(freshState(seed), s), fresh: false, savedAt: s.t || Date.now() };
    }
  } catch (e) {
    console.warn('[homestead] 读档失败，开始新存档', e);
  }
  return { state: freshState(seed), fresh: true, savedAt: Date.now() };
}

function capturePlayers() {
  const party = H.ctx.party;
  for (const p of party.players) {
    const s = H.state.players[p.slot];
    if (p.active) {
      s.x = +p.position.x.toFixed(3);
      s.z = +p.position.z.toFixed(3);
    }
    if (p.hs) {
      s.hp = Math.round(p.hs.hp * 10) / 10;
      s.cls = p.hs.cls;
      s.sel = p.hs.sel || 'hand';
    }
  }
  H.state.count = party.count;
}

function prune() {
  const now = Date.now();
  for (const k in H.state.nodes) {
    const v = H.state.nodes[k];
    if (v !== -1 && v < now) delete H.state.nodes[k];
  }
  for (const k in H.state.bush) if (H.state.bush[k] < now) delete H.state.bush[k];
  if (H.state.drops.length > 120) H.state.drops.splice(0, H.state.drops.length - 120);
}

let lastSave = 0;
export function saveNow() {
  if (!H.state || !H.ready) return false;
  try {
    capturePlayers();
    prune();
    H.state.t = Date.now();
    localStorage.setItem(SAVE_KEY(H.state.seed), JSON.stringify(H.state));
    localStorage.setItem(LAST_SEED_KEY, String(H.state.seed));
    H.dirty = false;
    lastSave = performance.now();
    return true;
  } catch (e) {
    console.warn('[homestead] 存档失败', e);
    return false;
  }
}

// 每 5 秒存一次（玩家位置一直在变，所以不只看 dirty）
export function autoSave() {
  const now = performance.now();
  if (now - lastSave > (H.dirty ? 2500 : 6000)) saveNow();
}

export function wipeSave() {
  try {
    localStorage.removeItem(SAVE_KEY(H.state.seed));
  } catch {}
  H.ready = false; // 防止 pagehide 又把旧数据写回去
}

export function installSaveHooks() {
  addEventListener('pagehide', saveNow);
  document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && saveNow());
}
