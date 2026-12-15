// 折纸家园 · 公共中枢：所有子模块共享的上下文、存档状态与小工具

export const H = {
  ctx: null, // 打包产物交出来的内部对象（scene/world/party/camera…）
  T: null, // three.js 构造器（来自打包产物，保证与场景同一份实例）
  state: null, // 可序列化的存档数据
  time: 0, // 家园内部时钟（秒，暂停时不走）
  paused: false,
  dirty: false, // 有改动待存档
  ready: false,
};

export const TILE = 2;
export const TAU = Math.PI * 2;

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const dist = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);

// 确定性哈希随机（同一种子、同一格子生成的资源永远一致）
export function hash3(a, b, c) {
  let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 2147483647)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export const pick = (arr, r = Math.random()) => arr[Math.floor(r * arr.length) % arr.length];

export function markDirty() {
  H.dirty = true;
}

// 世界原始净空（不含家园动态障碍），由 hs-world 在覆盖前保存
export const geo = {
  origClear: null,
  surfaceAt(x, z) {
    return H.ctx.world.surfaceAt(x, z);
  },
  heightAt(x, z) {
    return H.ctx.world.heightAt(x, z) || 0;
  },
};

// 当前格子的折页进度：0 = 平躺在书页上，1 = 完全立起（家园物件跟着书页一起立起来）
export function foldAt(x, z) {
  const rec = H.ctx.world.tileRecord(Math.round(x / TILE), Math.round(z / TILE));
  if (!rec || !rec.shown || rec.fold.target !== 1) return 0;
  const p = rec.fold.progress;
  return p === undefined ? 1 : p;
}

export function toast(msg, ms = 2400) {
  H.ctx && H.ctx.ui && H.ctx.ui.toast(msg, ms);
}

export function chime(name = 'scrap') {
  const m = H.ctx && H.ctx.music;
  if (m && m.chime) {
    try {
      m.chime(name);
    } catch {}
  }
}

export function rumble(slot, strong = 0.2, weak = 0.4, ms = 80) {
  const g = H.ctx && H.ctx.gamepads;
  if (g && g.rumble) g.rumble(slot, strong, weak, ms);
}

export function activePlayers() {
  return H.ctx.party.activePlayers;
}

export function facing(p) {
  const h = p.heading;
  return [Math.sin(h), Math.cos(h)];
}

// 简易事件总线（UI 订阅获得物品、受伤等提示）
const handlers = {};
export const bus = {
  on(name, fn) {
    (handlers[name] ||= []).push(fn);
  },
  emit(name, data) {
    for (const fn of handlers[name] || []) {
      try {
        fn(data);
      } catch (e) {
        console.error('[homestead]', name, e);
      }
    }
  },
};

// 队伍共享背包
export const inv = {
  count(id) {
    return H.state.inv[id] | 0;
  },
  add(id, n = 1, at = null) {
    if (!(n > 0)) return;
    H.state.inv[id] = (H.state.inv[id] | 0) + n;
    markDirty();
    bus.emit('gain', { id, n, at });
  },
  has(cost) {
    for (const k in cost) if ((H.state.inv[k] | 0) < cost[k]) return false;
    return true;
  },
  take(cost) {
    if (!inv.has(cost)) return false;
    for (const k in cost) {
      H.state.inv[k] -= cost[k];
      if (H.state.inv[k] <= 0) delete H.state.inv[k];
    }
    markDirty();
    bus.emit('inv', null);
    return true;
  },
  use(id, n = 1) {
    return inv.take({ [id]: n });
  },
};

export const randInt = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
