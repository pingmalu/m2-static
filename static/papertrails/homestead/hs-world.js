// 折纸家园 · 世界层：动态碰撞、家（小木屋）、可采集资源、世界物件清理、可放置建筑、农田作物、掉落物
import { H, TILE, TAU, clamp, dist, hash3, geo, foldAt, toast, chime, markDirty, inv, bus, randInt } from './hs-core.js?v=2';
import { CABIN, PLACE, CROPS, SAPLING_GROW, ITEMS, NAME } from './hs-data.js?v=2';
import * as K from './hs-kit.js?v=2';

let T = null;
let W = null;
let root = null; // 家园物件总节点

export const MASK = { P: 1, M: 2, G: 4, A: 8 };
const maskOf = (s) => (s.includes('P') ? 1 : 0) | (s.includes('M') ? 2 : 0) | (s.includes('G') ? 4 : 0) | (s.includes('A') ? 8 : 0);

// ======================= 动态障碍（叠加在世界 SDF 之上） =======================
const CELL = 1;
const grid = new Map();
const ck = (ix, iz) => (ix + 30000) * 65536 + (iz + 30000);

export function addObs(o) {
  let minx, maxx, minz, maxz;
  if (o.r !== undefined) {
    minx = o.x - o.r; maxx = o.x + o.r; minz = o.z - o.r; maxz = o.z + o.r;
  } else {
    minx = Math.min(o.x1, o.x2) - o.hw; maxx = Math.max(o.x1, o.x2) + o.hw;
    minz = Math.min(o.z1, o.z2) - o.hw; maxz = Math.max(o.z1, o.z2) + o.hw;
  }
  o.cells = [];
  for (let ix = Math.floor(minx / CELL); ix <= Math.floor(maxx / CELL); ix++)
    for (let iz = Math.floor(minz / CELL); iz <= Math.floor(maxz / CELL); iz++) {
      const k = ck(ix, iz);
      let s = grid.get(k);
      if (!s) grid.set(k, (s = new Set()));
      s.add(o);
      o.cells.push(k);
    }
  return o;
}
export function removeObs(o) {
  if (!o || !o.cells) return;
  for (const k of o.cells) {
    const s = grid.get(k);
    if (s) {
      s.delete(o);
      if (!s.size) grid.delete(k);
    }
  }
  o.cells = null;
}
function segD(px, pz, x1, z1, x2, z2) {
  const dx = x2 - x1, dz = z2 - z1;
  const l2 = dx * dx + dz * dz || 1e-9;
  let t = ((px - x1) * dx + (pz - z1) * dz) / l2;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return Math.hypot(px - x1 - dx * t, pz - z1 - dz * t);
}
function obsDist(o, x, z) {
  return o.r !== undefined ? Math.hypot(x - o.x, z - o.z) - o.r : segD(x, z, o.x1, o.z1, o.x2, o.z2) - o.hw;
}
// tier：调用方当前能越过的层级（0 地面 / 1 小跳 / 2 高跳）；mask：调用方身份
export function dynClear(x, z, tier, mask, out = null) {
  let best = 9;
  const ix = Math.floor(x / CELL), iz = Math.floor(z / CELL);
  for (let dx = -1; dx <= 1; dx++)
    for (let dz = -1; dz <= 1; dz++) {
      const s = grid.get(ck(ix + dx, iz + dz));
      if (!s) continue;
      for (const o of s) {
        if (!(o.mask & mask) || tier >= o.tier) continue;
        const d = obsDist(o, x, z);
        if (d < best) {
          best = d;
          if (out) out.o = o;
        }
      }
    }
  return best;
}

function inHouseWalkZone(x, z) {
  if (home.house && home.house.walkZone(x, z)) return true;
  for (const s of structs) if (s.house && s.house.walkZone(x, z)) return true;
  return false;
}

export function installCollision() {
  const orig = W.clearance;
  geo.origClear = orig;
  W.clearance = (x, z, t) => {
    let a = orig(x, z, t);
    // 小木屋室内及门廊保底可通行（避免底层地块 SDF 残余把门口卡死）
    if (a < 0.25 && inHouseWalkZone(x, z) && W.surfaceAt(x, z) !== 'water') a = 0.25;
    // 主引擎移动碰撞已按 Z.player.radius(0.12) 判定，动态障碍不再重复扣除 0.1
    const b = dynClear(x, z, t | 0, MASK.P);
    return a < b ? a : b;
  };
}

// 怪物 / 动物各自的可通行判断
export function clearFor(kind, x, z, out = null) {
  const o = geo.origClear;
  if (kind === 'zombie') return Math.min(o(x, z), dynClear(x, z, 0, MASK.M, out));
  if (kind === 'ghost') return Math.min(o(x, z, 1), dynClear(x, z, 0, MASK.G, out));
  return Math.min(o(x, z, 1), dynClear(x, z, 1, MASK.A, out));
}

// ======================= 房屋（家 / 额外小屋）：可走进去，进屋时掀开屋顶、放倒前墙 =======================
class House {
  constructor(x, z, w, d, opts = {}) {
    this.x = x;
    this.z = z;
    this.w = w;
    this.d = d;
    this.hw = w / 2;
    this.hd = d / 2;
    this.open = 0;
    this.obs = [];
    const parts = K.buildCabin(w, d, opts);
    this.parts = parts;
    const g = (this.group = new T.Group());
    g.position.set(x, geo.heightAt(x, z), z);
    g.add(K.mesh(parts.base));
    const th = parts.th;
    this.frontPivot = new T.Group();
    this.frontPivot.position.set(0, 0, this.hd + th);
    const fm = K.mesh(parts.front);
    fm.position.set(0, 0, -(this.hd + th));
    this.frontPivot.add(fm);
    g.add(this.frontPivot);
    this.roofPivot = new T.Group();
    this.roofPivot.position.set(0, parts.wallH, -this.hd - th);
    const rm = K.mesh(parts.roof);
    rm.position.set(0, -parts.wallH, this.hd + th);
    this.roofPivot.add(rm);
    g.add(this.roofPivot);
    this.inner = new T.Group();
    g.add(this.inner);
    root.add(g);
    // 墙体碰撞（门洞留在前墙中间，宽度足够角色顺畅进出）
    const hw = this.hw + th / 2, hd = this.hd + th / 2, door = parts.door / 2;
    const seg = (x1, z1, x2, z2) => this.obs.push(addObs({ x1: x + x1, z1: z + z1, x2: x + x2, z2: z + z2, hw: th / 2, tier: 3, mask: 15, ref: this }));
    seg(-hw, -hd, hw, -hd);
    seg(-hw, -hd, -hw, hd);
    seg(hw, -hd, hw, hd);
    seg(-hw, hd, -door - 0.02, hd);
    seg(door + 0.02, hd, hw, hd);
  }
  addFurniture(geo, lx, lz, obs = null) {
    const m = K.mesh(geo);
    m.position.set(lx, 0, lz);
    this.inner.add(m);
    if (obs) this.obs.push(addObs({ ...obs, ref: this }));
    return m;
  }
  contains(px, pz, pad = 0) {
    return Math.abs(px - this.x) < this.hw - pad && pz - this.z > -this.hd + pad && pz - this.z < this.hd - pad;
  }
  // 踏上门廊区域即开始掀开屋顶、放倒前墙，进屋更自然
  nearDoor(px, pz) {
    return Math.abs(px - this.x) < this.parts.door * 0.5 + 0.16 && pz - this.z > this.hd - 0.15 && pz - this.z < this.hd + 0.34;
  }
  // 室内与门洞通道区域（用于保底清空底层地形碰撞残余）
  walkZone(px, pz) {
    const dx = Math.abs(px - this.x), dz = pz - this.z;
    if (dx < this.hw + 0.04 && dz > -this.hd - 0.04 && dz < this.hd + 0.04) return true;
    return dx < this.parts.door * 0.5 + 0.12 && dz >= this.hd - 0.05 && dz < this.hd + 0.45;
  }
  update(dt, anyInside) {
    const tgt = anyInside ? 1 : 0;
    this.open += (tgt - this.open) * (1 - Math.exp(-dt * 6));
    const e = this.open * this.open * (3 - 2 * this.open);
    this.roofPivot.rotation.x = -e * 1.75;
    this.frontPivot.rotation.x = e * 1.5;
    const f = foldAt(this.x, this.z);
    this.group.scale.y = Math.max(0.001, f);
    this.group.visible = f > 0.01;
  }
  dispose() {
    for (const o of this.obs) removeObs(o);
    this.obs = [];
    root.remove(this.group);
  }
}

// ---------------- 家 ----------------
export const home = { house: null, beds: [], table: null, trough: null, troughFood: null };

export function chooseHomeSite(sx, sz) {
  const L = CABIN[3];
  const hw = L.w / 2 + 0.35, hd = L.d / 2 + 0.35;
  const oc = geo.origClear;
  let best = null, bestBad = 1e9;
  const test = (x, z) => {
    let bad = 0;
    for (let ix = -hw; ix <= hw + 1e-6; ix += 0.2)
      for (let iz = -hd; iz <= hd + 0.8; iz += 0.2) {
        const px = x + ix, pz = z + iz;
        if (W.surfaceAt(px, pz) !== 'grass' || oc(px, pz) < 0.14) {
          bad++;
          if (bad >= bestBad) return bad;
        }
      }
    return bad;
  };
  for (let r = 1; r <= 16; r += 0.5) {
    const n = Math.max(6, Math.round((r * TAU) / 0.8));
    for (let k = 0; k < n; k++) {
      const a = (k / n) * TAU;
      const x = Math.round((sx + Math.cos(a) * r) * 4) / 4, z = Math.round((sz + Math.sin(a) * r) * 4) / 4;
      if (W.surfaceAt(x, z) !== 'grass' || oc(x, z) < 0.3) continue;
      const b = test(x, z);
      if (b === 0) return [x, z];
      if (b < bestBad) {
        bestBad = b;
        best = [x, z];
      }
    }
  }
  return best || [sx, sz];
}

// 小木屋满级占地（建筑不能放在里面，免得挡住扩建）
export function inCabinFootprint(x, z, pad = 0.12) {
  const st = H.state.home;
  if (!st) return false;
  const L = CABIN[3];
  return Math.abs(x - st.x) < L.w / 2 + pad && Math.abs(z - st.z) < L.d / 2 + pad;
}

export function homeReserved(x, z, pad = 0.5) {
  const st = H.state.home;
  if (!st) return false;
  const L = CABIN[3];
  return Math.abs(x - st.x) < L.w / 2 + pad + 0.45 && z - st.z > -L.d / 2 - pad && z - st.z < L.d / 2 + pad + 0.9;
}

export function buildHome() {
  if (home.house) home.house.dispose();
  const st = H.state.home;
  const L = CABIN[st.level];
  clearPropsInBox(st.x, st.z, L.w / 2 + 0.25, L.d / 2 + 0.55, L.d / 2 + 0.25);
  const h = (home.house = new House(st.x, st.z, L.w, L.d));
  const hw = h.hw, hd = h.hd;
  const heroes = H.ctx.heroes || [];
  home.beds = [];
  for (let k = 0; k < L.beds; k++) {
    const bx = -hw + 0.24 + k * 0.38, bz = -hd + 0.3;
    h.addFurniture(K.bedGeo((heroes[k] && heroes[k].badgeHex) || '#d77b6a'), bx, bz, { x1: st.x + bx, z1: st.z + bz - 0.12, x2: st.x + bx, z2: st.z + bz + 0.12, hw: 0.13, tier: 1, mask: MASK.P | MASK.M });
    home.beds.push({ x: st.x + bx, z: st.z + bz + 0.42 });
  }
  const tx = hw - 0.28, tz = -hd + 0.22;
  h.addFurniture(K.tableGeo(), tx, tz, { x: st.x + tx, z: st.z + tz, r: 0.17, tier: 1, mask: MASK.P | MASK.M });
  home.table = { x: st.x + tx, z: st.z + tz + 0.3 };
  h.addFurniture(K.rugGeo(), 0, hd * 0.25);
  // 喂食槽放在屋外右前方，动物在院子里吃
  const gx = hw + 0.45, gz = hd - 0.05;
  h.addFurniture(K.troughGeo(), gx, gz, { x1: st.x + gx - 0.2, z1: st.z + gz, x2: st.x + gx + 0.2, z2: st.z + gz, hw: 0.1, tier: 1, mask: MASK.P | MASK.M });
  home.troughFood = h.addFurniture(K.troughFoodGeo(), gx, gz);
  home.trough = { x: st.x + gx, z: st.z + gz + 0.22 };
  home.yard = { x: st.x, z: st.z + hd + 1.0, r: 2.3 };
}

export function homeDoor() {
  const st = H.state.home;
  return { x: st.x, z: st.z + CABIN[st.level].d / 2 + 0.45 };
}
export function insideHome(x, z) {
  return home.house ? home.house.contains(x, z, 0.02) : false;
}

// ======================= 资源节点（程序化生成，按格子确定性） =======================
const nodes = new Map(); // id → 节点
const cells = new Map(); // 格子 key → { specs, active }
const NODE = {
  tree: { hp: 4, need: 0.22, respawn: 360, obs: { r: 0.07, tier: 3, mask: 'PMGA' } },
  rock: { hp: 5, need: 0.2, respawn: 480, obs: { r: 0.11, tier: 1, mask: 'PMA' } },
  boulder: { hp: 8, need: 0.26, respawn: 600, obs: { r: 0.16, tier: 2, mask: 'PMA' } },
  bush: { hp: 1, need: 0.14, respawn: 300 },
  tuft: { hp: 1, need: 0.1, respawn: 180 },
  shell: { hp: 1, need: 0.06, respawn: 240 },
  pumpkin: { hp: 1, need: 0.12, respawn: 600 },
};
const NAMES = { tree: '树', rock: '石头', boulder: '大石头', bush: '浆果丛', tuft: '草丛', shell: '贝壳', pumpkin: '野南瓜' };

function cellPlan(model, biome) {
  const m = model || '';
  if (biome === 'desert' || /^desert/.test(m)) return { tree: [0, 2, 0.6], rock: [0, 2, 0.6], shell: [0, 1, 0.25], tuft: [0, 1, 0.3] };
  if (biome === 'snow' || /^snow|frozen/.test(m)) return { tree: [0, 2, 0.7], rock: [0, 2, 0.6], tuft: [0, 1, 0.3], shell: /frozen/.test(m) ? [1, 2, 1] : null };
  if (/pond|river|oasis|bridge|reeds/.test(m)) return { shell: [1, 3, 1], tuft: [1, 2, 1], rock: [0, 1, 0.4], bush: [0, 1, 0.3] };
  if (/forest|grove|pines|orchard|mushroom|blossom_garden/.test(m)) return { tree: [1, 3, 1], bush: [0, 1, 0.6], tuft: [0, 1, 0.5], rock: [0, 1, 0.2] };
  if (/rocks|hills|fallen_log|ruin/.test(m)) return { rock: [1, 3, 1], boulder: [0, 1, 0.4], tree: [0, 1, 0.4], tuft: [0, 1, 0.5] };
  if (/meadow|flowers|blossom_lane|village_green/.test(m)) return { tree: [0, 1, 0.45], rock: [0, 1, 0.4], bush: [0, 1, 0.6], tuft: [1, 2, 1], pumpkin: [0, 1, 0.07] };
  return { tuft: [0, 1, 0.6], bush: [0, 1, 0.3], rock: [0, 1, 0.15] };
}

function nearWater(x, z) {
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * TAU;
    for (const r of [0.28, 0.45])
      if (W.surfaceAt(x + Math.cos(a) * r, z + Math.sin(a) * r) === 'water') return true;
  }
  return false;
}

function planCell(cx, cz) {
  const key = `${cx}_${cz}`;
  let c = cells.get(key);
  if (c) return c;
  const seed = H.state.seed | 0;
  const tile = W.tileAt(cx, cz);
  const biome = (tile && tile.biome) || W.biomeAt(cx * TILE, cz * TILE) || 'heartland';
  const plan = cellPlan(tile && tile.model, biome);
  const specs = [];
  let k = 0;
  for (const type in plan) {
    const p = plan[type];
    if (!p) continue;
    const r0 = hash3(seed + k * 17, cx * 3 + 1, cz * 5 + 7);
    k++;
    if (r0 > p[2]) continue;
    const count = p[0] + Math.floor(hash3(seed + k * 31, cx, cz) * (p[1] - p[0] + 1));
    for (let n = 0; n < count; n++) {
      const idx = specs.length;
      for (let tr = 0; tr < 8; tr++) {
        const hx = hash3(seed ^ 0x5bd1e995, cx * 97 + idx * 13 + tr, cz * 89 + n);
        const hz = hash3(seed ^ 0x27d4eb2f, cx * 61 + n, cz * 53 + idx * 11 + tr);
        const x = cx * TILE + (hx - 0.5) * 1.8, z = cz * TILE + (hz - 0.5) * 1.8;
        if (W.surfaceAt(x, z) !== 'grass') continue;
        if (geo.origClear(x, z) < NODE[type].need) continue;
        if (homeReserved(x, z, 0.35)) continue;
        // 家门口少长点树，免得挡住镜头看小院
        const st = H.state.home;
        if (type === 'tree' && st && dist(x, z, st.x, st.z) < 4 && hash3(seed + 77, cx * 13 + n, cz * 7 + tr) > 0.3) continue;
        if (type === 'shell' && !nearWater(x, z)) continue;
        if (specs.some((s) => dist(s.x, s.z, x, z) < 0.38)) continue;
        specs.push({ id: `${key}_${idx}`, type, x, z, biome, v: Math.floor(hash3(seed, cx + idx, cz - idx) * 6), yaw: (hash3(seed + 3, cx * 7 + idx, cz) - 0.5) * 0.6, s: 0.9 + hash3(seed + 9, cx, cz * 3 + idx) * 0.25 });
        break;
      }
    }
  }
  c = { key, specs, active: false };
  cells.set(key, c);
  return c;
}

function nodeGeo(n) {
  if (n.type === 'tree') return K.treeGeo(n.biome, n.v % 3);
  if (n.type === 'rock') return K.rockGeo(n.v);
  if (n.type === 'boulder') return K.rockGeo(n.v, true);
  if (n.type === 'bush') return K.bushGeo(n.berries);
  if (n.type === 'tuft') return K.tuftGeo(n.v % 3);
  if (n.type === 'shell') return K.shellGeo(n.v);
  return K.pumpkinGeo();
}

function spawnNode(spec) {
  if (nodes.has(spec.id)) return;
  const until = H.state.nodes[spec.id];
  if (until === -1 || (until && until > Date.now())) return;
  if (until) delete H.state.nodes[spec.id];
  // 被玩家建筑占住的位置不再长出来
  if (dynClear(spec.x, spec.z, 0, 15) < 0.12 || structAt(spec.x, spec.z, 0.3)) return;
  const def = NODE[spec.type];
  const n = { ...spec, hp: def.hp, shake: 0, obs: null };
  if (spec.type === 'bush') {
    const ready = H.state.bush[spec.id] || 0;
    n.berries = Date.now() >= ready;
  }
  n.mesh = K.mesh(nodeGeo(n), K.mat.paper, spec.type === 'tree' || spec.type === 'boulder');
  n.mesh.position.set(spec.x, geo.heightAt(spec.x, spec.z), spec.z);
  n.mesh.rotation.y = spec.yaw;
  n.mesh.scale.setScalar(spec.s);
  n.base = spec.s;
  root.add(n.mesh);
  if (def.obs) n.obs = addObs({ x: spec.x, z: spec.z, r: def.obs.r, tier: def.obs.tier, mask: maskOf(def.obs.mask), ref: n });
  nodes.set(spec.id, n);
}

function despawnNode(n) {
  root.remove(n.mesh);
  if (n.obs) removeObs(n.obs);
  nodes.delete(n.id);
}

let actT = 0;
function updateCells(dt) {
  actT -= dt;
  if (actT > 0) return;
  actT = 0.5;
  const R = 6.5;
  const want = new Set();
  for (const p of H.ctx.party.activePlayers) {
    const x = p.position.x, z = p.position.z;
    for (let cx = Math.round((x - R) / TILE); cx <= Math.round((x + R) / TILE); cx++)
      for (let cz = Math.round((z - R) / TILE); cz <= Math.round((z + R) / TILE); cz++) want.add(`${cx}_${cz}`);
  }
  for (const key of want) {
    const [cx, cz] = key.split('_').map(Number);
    const c = planCell(cx, cz);
    c.active = true;
    for (const s of c.specs) spawnNode(s);
  }
  for (const c of cells.values()) {
    if (!c.active || want.has(c.key)) continue;
    c.active = false;
    for (const s of c.specs) {
      const n = nodes.get(s.id);
      if (n) despawnNode(n);
    }
  }
  if (cells.size > 3000) for (const c of cells.values()) if (!c.active) cells.delete(c.key);
}

// 节点被采完：附近有家就永久开垦，否则过一阵重生
function removeNode(n) {
  const def = NODE[n.type];
  const st = H.state.home;
  const nearHome = st && dist(st.x, st.z, n.x, n.z) < 7;
  H.state.nodes[n.id] = nearHome ? -1 : Date.now() + def.respawn * 1000;
  H.fx.burst(n.x, 0.15, n.z, n.type === 'tree' ? ['#6fae4f', '#8a5a35', '#4e8a3d'] : n.type === 'rock' || n.type === 'boulder' ? ['#9a958c', '#6d6a63'] : ['#7cae53', '#d8304a'], 14);
  despawnNode(n);
  markDirty();
}

export function nodesNear(x, z, r) {
  const out = [];
  for (const n of nodes.values()) {
    const d = dist(n.x, n.z, x, z);
    if (d < r) out.push([d, n]);
  }
  out.sort((a, b) => a[0] - b[0]);
  return out.map((a) => a[1]);
}

// 敲打 / 砍伐（攻击键）：power 为工具强度；返回是否命中
export function hitNode(n, ps, power) {
  n.hp -= power;
  n.shake = 0.3;
  H.fx.burst(n.x, 0.2, n.z, n.type === 'tree' ? ['#8a5a35', '#6fae4f'] : ['#9a958c', '#c9c4ba'], 4, 0.6);
  chime('scrap');
  if (n.hp > 0) return true;
  const at = { x: n.x, z: n.z };
  const bonus = ps && ps.cls === 'ranger' ? 2 : 1;
  if (n.type === 'tree') {
    if (n.biome === 'desert') {
      inv.add('wood', 1, at);
      inv.add('fiber', 2, at);
    } else {
      inv.add('wood', randInt(2, 3), at);
      if (Math.random() < 0.35) inv.add('sapling', 1, at);
    }
    if (Math.random() < 0.12) inv.add('seed', 1, at);
    bus.emit('goal', 'chop');
  } else if (n.type === 'rock' || n.type === 'boulder') {
    inv.add('stone', n.type === 'boulder' ? randInt(4, 5) : randInt(2, 3), at);
    if (Math.random() < 0.06) inv.add('shell', 1, at);
  } else if (n.type === 'bush') {
    inv.add('fiber', 2 * bonus, at);
    if (n.berries) inv.add('berry', randInt(1, 2) * bonus, at);
    if (Math.random() < 0.5) inv.add('berry_seed', 1, at);
  } else if (n.type === 'tuft') {
    inv.add('fiber', randInt(1, 2) * bonus, at);
    if (Math.random() < 0.3 * bonus) inv.add('seed', 1, at);
  } else if (n.type === 'shell') {
    inv.add('shell', 1, at);
  } else if (n.type === 'pumpkin') {
    inv.add('pumpkin', 1, at);
    inv.add('pumpkin_seed', randInt(1, 2), at);
  }
  removeNode(n);
  return true;
}

// 交互键采集（不破坏浆果丛）
export function pickNode(n, ps) {
  const at = { x: n.x, z: n.z };
  const bonus = ps && ps.cls === 'ranger' ? 2 : 1;
  if (n.type === 'bush') {
    if (!n.berries) return false;
    inv.add('berry', randInt(2, 3) * bonus, at);
    if (Math.random() < 0.25 * bonus) inv.add('seed', 1, at);
    if (Math.random() < 0.25) inv.add('berry_seed', 1, at);
    n.berries = false;
    H.state.bush[n.id] = Date.now() + 180000;
    n.mesh.geometry = nodeGeo(n);
    chime('scrap');
    markDirty();
    return true;
  }
  if (n.type === 'tuft' || n.type === 'shell' || n.type === 'pumpkin') {
    n.hp = 0;
    return hitNode(n, ps, 1);
  }
  return false;
}

export function nodeLabel(n) {
  return NAMES[n.type] || n.type;
}

function updateNodes(dt) {
  const now = Date.now();
  for (const n of nodes.values()) {
    const f = foldAt(n.x, n.z);
    n.mesh.visible = f > 0.01;
    if (!n.mesh.visible) continue;
    n.mesh.scale.set(n.base, n.base * Math.max(0.001, f), n.base);
    if (n.shake > 0) {
      n.shake = Math.max(0, n.shake - dt);
      n.mesh.rotation.z = Math.sin(n.shake * 60) * n.shake * 0.4;
    } else if (n.mesh.rotation.z) n.mesh.rotation.z = 0;
    if (n.type === 'bush' && !n.berries && now >= (H.state.bush[n.id] || 0)) {
      n.berries = true;
      n.mesh.geometry = nodeGeo(n);
    }
  }
}

// ======================= 世界地块物件清理（大树 / 巨石 / 木桩 / 灌木 / 杂物） =======================
const propHp = new Map(); // "cx,cz:name" → 剩余耐久
const propShakes = new Map(); // "cx,cz:name" → { cx, cz, name, t, dur, amp }

export function classifyTileProp(name, biome = 'meadow') {
  if (!name) return null;
  // 大树（主树 / 松树 / 白桦 / 棕榈 / 枯树 / 梨树）
  if (/^(tree($|_)|pine($|_)|birch($|_)|palm($|_)|dead_tree($|_)|pear($|_))/.test(name)) {
    return {
      kind: 'bigtree', label: name.startsWith('pine') ? '大松树' : name.startsWith('birch') ? '白桦树' : name.startsWith('palm') ? '棕榈树' : name === 'dead_tree' ? '枯大树' : '大树',
      hp: 6, action: 'chop', tool: 'axe',
      colors: biome === 'snow' ? ['#d9e6ec', '#5d7c68', '#8a5a35'] : biome === 'desert' ? ['#7fa858', '#a07248'] : ['#5d9644', '#8a5a35', '#7bb65c'],
      drops: () => {
        const out = biome === 'desert' ? [['wood', randInt(2, 3)], ['fiber', randInt(2, 3)]] : [['wood', randInt(3, 5)], ['stick', randInt(1, 2)]];
        if (Math.random() < 0.6) out.push(['sapling', 1]);
        if (Math.random() < 0.25) out.push(['seed', 1]);
        return out;
      },
    };
  }
  // 仙人掌 & 大蘑菇（注意 barrel_cactus 优先于木桶判断）
  if (/^(cactus($|_)|barrel_cactus|shroom($|_)|mushrooms($|_))/.test(name)) {
    const isCactus = /cactus/.test(name);
    return {
      kind: isCactus ? 'cactus' : 'shroom', label: isCactus ? '仙人掌' : '大蘑菇',
      hp: 4, action: 'chop', tool: 'axe',
      colors: isCactus ? ['#679b4b', '#87b865'] : ['#d4644e', '#f3e6cc'],
      drops: () => (isCactus ? [['fiber', randInt(2, 4)], ['wood', 1]] : [['berry', randInt(1, 2)], ['fiber', 1]]),
    };
  }
  // 木桩 / 倒木 / 木柴堆
  if (/^(stump($|_)|log($|_)|woodpile($|_))/.test(name)) {
    return {
      kind: 'wood', label: name.startsWith('stump') ? '大树桩' : name.startsWith('woodpile') ? '木柴堆' : '倒木',
      hp: 4, action: 'chop', tool: 'axe',
      colors: ['#8a5a35', '#b58352', '#c9a06c'],
      drops: () => [['wood', randInt(2, 4)], ['stick', randInt(1, 2)]],
    };
  }
  // 巨石 / 岩石 / 冰岩（排除石灯 stone_lantern）
  if (/^(boulder($|_)|mossy_boulder|rock_|crag($|_)|stone_[ac]$|pebble($|_)|ice_a$|ice_rock)/.test(name)) {
    const heavy = /^(boulder|mossy_boulder|crag|ice_rock)/.test(name);
    const isIce = /^ice/.test(name);
    return {
      kind: heavy ? 'boulder' : 'rock', label: isIce ? '冰岩' : heavy ? '巨石' : '岩石',
      hp: heavy ? 7 : 4, action: 'mine', tool: 'pickaxe',
      colors: isIce ? ['#cfe8f7', '#9bc7e6'] : ['#9a958c', '#6d6a63', '#c9c4ba'],
      drops: () => {
        const out = [['stone', heavy ? randInt(4, 6) : randInt(2, 3)]];
        if (Math.random() < 0.12) out.push(['shell', 1]);
        return out;
      },
    };
  }
  // 灌木 / 荆棘 / 蕨草 / 花丛 / 芦苇 / 草垛
  if (/^(bush($|_)|snowbush|thorn($|_)|thorn_bush|fern_|flowers($|_)|desert_flowers|tuft_|reeds($|_)|hay($|_))/.test(name)) {
    const label = name.startsWith('hay') ? '草垛' : name.startsWith('reeds') ? '芦苇丛' : name.includes('flower') ? '花丛' : name.includes('thorn') ? '荆棘丛' : name.startsWith('fern') ? '蕨草' : '灌木丛';
    return {
      kind: 'foliage', label,
      hp: name.startsWith('hay') || name.includes('bush') || name.includes('thorn') ? 2 : 1,
      action: 'sweep', tool: 'sickle',
      colors: name.startsWith('hay') ? ['#e5c068', '#c89b44'] : ['#6fae4f', '#92c76a', '#f2d06b'],
      drops: () => {
        const out = [['fiber', randInt(1, 3)]];
        if (Math.random() < 0.45) out.push(['seed', 1]);
        if ((name.includes('bush') || name.includes('flower')) && Math.random() < 0.35) out.push(['berry', 1]);
        return out;
      },
    };
  }
  // 可清理的野外木质/园艺杂物（木栅栏、木箱、木桶、雪人、稻草人、长椅、推车、花坛等）
  if (/^(fence($|_)|crates($|_)|barrel($|_a|_b|s$|_trough)|pots($|_)|beehive($|_)|hives($|_)|scarecrow($|_)|snowman($|_)|bench($|_)|cart($|_)|sled($|_)|picnic($|_)|sign($|post)|guidepost($|_)|bed($|_)|bunting($|_)|laundry($|_))/.test(name)) {
    const label = name.startsWith('fence') ? '旧栅栏' : name.startsWith('snowman') ? '雪人' : name.startsWith('scarecrow') ? '稻草人' : name.startsWith('barrel') ? '木桶' : name.startsWith('crates') ? '木箱' : name.startsWith('cart') || name.startsWith('sled') ? '木车' : name.startsWith('bed') ? '旧花坛' : '杂物';
    return {
      kind: 'clutter', label,
      hp: 3, action: 'chop', tool: 'axe',
      colors: name.startsWith('snowman') ? ['#eef5fb', '#d5e6f2'] : ['#b07b48', '#8a5a35', '#f3e6cc'],
      drops: () => (name.startsWith('snowman') ? [['stick', 2]] : [['wood', randInt(1, 3)], ['stick', randInt(1, 2)]]),
    };
  }
  return null;
}

export function tilePropNear(x, z, r = 0.65) {
  if (!W || !W.tileProps) return null;
  const cx0 = Math.round(x / TILE), cz0 = Math.round(z / TILE);
  let best = null, bestScore = 1e9;
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      const list = W.tileProps(cx0 + dx, cz0 + dz);
      for (const p of list) {
        const info = classifyTileProp(p.name, p.biome);
        if (!info) continue;
        const d = dist(p.x, p.z, x, z);
        const reach = r + p.r;
        if (d > reach) continue;
        // 以距离物件边缘的间隙排序，避免大树半径大时难选中
        const edgeDist = Math.max(0, d - p.r);
        if (edgeDist < bestScore) {
          bestScore = edgeDist;
          best = { ...p, info, dist: d, edgeDist };
        }
      }
    }
  }
  return best;
}

function recordClearedProp(cx, cz, name) {
  if (!H.state.cleared) H.state.cleared = {};
  const tk = `${cx},${cz}`;
  let arr = H.state.cleared[tk];
  if (!arr) H.state.cleared[tk] = arr = [];
  if (!arr.includes(name)) arr.push(name);
}

// 建房时自动清理占地及门廊上可清理的世界地块物件
export function clearPropsInBox(x, z, hw, hdFront, hdBack) {
  if (!W || !W.tileProps || !W.clearProp) return;
  const cx0 = Math.round(x / TILE), cz0 = Math.round(z / TILE);
  let changed = false;
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      const list = W.tileProps(cx0 + dx, cz0 + dz);
      for (const p of list) {
        if (!classifyTileProp(p.name, p.biome)) continue;
        if (Math.abs(p.x - x) < hw + p.r * 0.75 && p.z - z > -hdBack - p.r * 0.65 && p.z - z < hdFront + p.r * 0.65) {
          W.clearProp(p.cx, p.cz, p.name);
          recordClearedProp(p.cx, p.cz, p.name);
          changed = true;
        }
      }
    }
  }
  if (changed) markDirty();
}

export function hitTileProp(tp, ps, power) {
  const info = tp.info;
  const pk = `${tp.cx},${tp.cz}:${tp.name}`;
  let hp = propHp.has(pk) ? propHp.get(pk) : info.hp;
  hp -= power;
  propHp.set(pk, hp);
  propShakes.set(pk, { cx: tp.cx, cz: tp.cz, name: tp.name, t: 0, dur: 0.34, amp: info.kind === 'bigtree' ? 0.11 : 0.16 });
  H.fx.burst(tp.x, Math.min(0.45, Math.max(0.18, tp.h * 0.35)), tp.z, info.colors, 6, 0.75);
  chime('scrap');
  if (hp > 0) return { cleared: false, hp, maxHp: info.hp };
  // 彻底清理：移除渲染与碰撞并写入存档
  propHp.delete(pk);
  propShakes.delete(pk);
  W.clearProp(tp.cx, tp.cz, tp.name);
  recordClearedProp(tp.cx, tp.cz, tp.name);
  H.fx.burst(tp.x, Math.min(0.65, Math.max(0.22, tp.h * 0.45)), tp.z, info.colors, 18, 1.15);
  chime('stamp');
  const at = { x: tp.x, z: tp.z };
  const bonus = ps && ps.cls === 'ranger' && (info.kind === 'foliage' || info.kind === 'shroom') ? 2 : 1;
  for (const [id, n] of info.drops()) inv.add(id, n * bonus, at);
  if (info.kind === 'bigtree' || info.kind === 'wood') bus.emit('goal', 'chop');
  markDirty();
  return { cleared: true, hp: 0, maxHp: info.hp };
}

export function restoreClearedProps() {
  if (W && W.setClearedProps) W.setClearedProps(H.state.cleared || {});
}

function updatePropShakes(dt) {
  if (!propShakes.size || !W || !W.shakeProp) return;
  for (const [k, s] of propShakes) {
    s.t += dt;
    if (s.t >= s.dur) {
      W.shakeProp(s.cx, s.cz, s.name, 0);
      propShakes.delete(k);
    } else {
      const u = 1 - s.t / s.dur;
      const ang = Math.sin(s.t * 48) * s.amp * u * u;
      W.shakeProp(s.cx, s.cz, s.name, ang);
    }
  }
}

// ======================= 可放置建筑 / 农田 =======================
export const structs = []; // 运行时对象 { d: 存档数据, mesh, obs, ... }
let structSeq = 1;

function newId() {
  return `s${Date.now().toString(36)}${(structSeq++).toString(36)}`;
}

export function structAt(x, z, r) {
  for (const s of structs) if (dist(s.d.x, s.d.z, x, z) < r) return s;
  return null;
}

function segEnds(d) {
  const L = PLACE[d.t].seg / 2;
  return d.rot ? [d.x, d.z - L, d.x, d.z + L] : [d.x - L, d.z, d.x + L, d.z];
}

function buildStruct(d) {
  const def = PLACE[d.t];
  const s = { d, obs: [], group: new T.Group(), extra: {} };
  s.group.position.set(d.x, geo.heightAt(d.x, d.z), d.z);
  root.add(s.group);
  const add = (g, mat = K.mat.paper, shadow = true) => {
    const m = K.mesh(g, mat, shadow);
    s.group.add(m);
    return m;
  };
  if (d.t === 'fence' || d.t === 'gate') {
    add(K.fenceGeo(d.t)).rotation.y = d.rot ? Math.PI / 2 : 0;
    const [x1, z1, x2, z2] = segEnds(d);
    s.obs.push(addObs({ x1, z1, x2, z2, hw: 0.035, tier: def.tier, mask: maskOf(def.block), ref: s }));
  } else if (d.t === 'campfire') {
    add(K.campfireGeo());
    s.extra.flame = add(K.flameGeo(1), K.mat.glow, false);
    s.extra.flame.position.y = 0.03;
    s.obs.push(addObs({ x: d.x, z: d.z, r: def.r, tier: def.tier, mask: maskOf(def.block), ref: s }));
  } else if (d.t === 'torch') {
    add(K.torchGeo(), K.mat.paper, false);
    s.extra.flame = add(K.flameGeo(0.45), K.mat.glow, false);
    s.extra.flame.position.y = 0.31;
  } else if (d.t === 'pethouse') {
    add(K.pethouseGeo());
    s.obs.push(addObs({ x: d.x, z: d.z, r: def.r, tier: def.tier, mask: maskOf(def.block), ref: s }));
  } else if (d.t === 'house') {
    root.remove(s.group);
    clearPropsInBox(d.x, d.z, def.box[0] / 2 + 0.2, def.box[1] / 2 + 0.5, def.box[1] / 2 + 0.2);
    s.house = new House(d.x, d.z, def.box[0], def.box[1], { roof: '#3f6f8f', wall: '#d39a62' });
    const bx = -s.house.hw + 0.24, bz = -s.house.hd + 0.3;
    s.house.addFurniture(K.bedGeo('#8fb8de'), bx, bz, { x1: d.x + bx, z1: d.z + bz - 0.12, x2: d.x + bx, z2: d.z + bz + 0.12, hw: 0.13, tier: 1, mask: MASK.P });
    s.house.bed = { x: d.x + bx, z: d.z + bz + 0.42 };
    s.house.addFurniture(K.rugGeo(), 0, 0.1);
    s.group = s.house.group;
  } else if (d.t === 'ptree') {
    s.extra.grownGeo = null;
    refreshTree(s, true);
  } else if (d.t === 'farmland') {
    add(K.farmlandGeo(), K.mat.paper, false);
    s.extra.crop = null;
    refreshCrop(s, true);
  }
  structs.push(s);
  return s;
}

function treeGrown(d) {
  return Date.now() - d.t0 + (d.boost || 0) >= SAPLING_GROW * 1000;
}
function refreshTree(s, force) {
  const grown = treeGrown(s.d);
  if (!force && s.extra.grown === grown) return;
  s.extra.grown = grown;
  if (s.extra.m) s.group.remove(s.extra.m);
  const biome = W.biomeAt(s.d.x, s.d.z) || 'heartland';
  s.extra.m = K.mesh(grown ? K.treeGeo(biome === 'desert' ? 'heartland' : biome, 1) : K.saplingGeo(), K.mat.paper, grown);
  s.group.add(s.extra.m);
  for (const o of s.obs) removeObs(o);
  s.obs = [];
  if (grown) s.obs.push(addObs({ x: s.d.x, z: s.d.z, r: 0.07, tier: 3, mask: 15, ref: s }));
}

export function cropStage(d) {
  if (!d.crop) return -1;
  const def = CROPS[d.crop.type];
  const t = (Date.now() - d.crop.t0 + (d.crop.boost || 0)) / 1000;
  return clamp(Math.floor((t / def.grow) * 3), 0, 3);
}
function refreshCrop(s, force) {
  const st = cropStage(s.d);
  if (!force && s.extra.stage === st) return;
  s.extra.stage = st;
  if (s.extra.crop) s.group.remove(s.extra.crop);
  s.extra.crop = null;
  if (st >= 0) {
    s.extra.crop = K.mesh(K.cropGeo(s.d.crop.type, st), K.mat.paper, false);
    s.group.add(s.extra.crop);
    if (st === 3 && !force) H.fx.burst(s.d.x, 0.15, s.d.z, ['#ffe27a', '#9be07a'], 6, 0.5);
  }
}

export function removeStruct(s, refund = true) {
  for (const o of s.obs) removeObs(o);
  if (s.house) s.house.dispose();
  else root.remove(s.group);
  const i = structs.indexOf(s);
  if (i >= 0) structs.splice(i, 1);
  const di = H.state.structs.indexOf(s.d);
  if (di >= 0) H.state.structs.splice(di, 1);
  if (refund) {
    const item = Object.keys(ITEMS).find((k) => ITEMS[k].place === s.d.t);
    if (item) inv.add(item, 1, { x: s.d.x, z: s.d.z });
  }
  H.fx.burst(s.d.x, 0.15, s.d.z, ['#a8743f', '#c9935a', '#f3e6cc'], 12);
  markDirty();
}

// 放置校验：返回 { ok, why, x, z, rot }
export function snapPlace(type, x, z, rot) {
  const def = PLACE[type];
  const g = def.grid || 0.25;
  let sx = Math.round(x / g) * g, sz = Math.round(z / g) * g;
  if (type === 'fence' || type === 'gate') {
    // 围栏端点对齐到 0.5 网格，便于首尾相接
    if (rot) {
      sx = Math.round(x * 2) / 2;
      sz = Math.round((z - 0.25) * 2) / 2 + 0.25;
    } else {
      sx = Math.round((x - 0.25) * 2) / 2 + 0.25;
      sz = Math.round(z * 2) / 2;
    }
  }
  return [sx, sz];
}

export function canPlace(type, x, z, rot) {
  const def = PLACE[type];
  const oc = geo.origClear;
  const pts = [];
  let foot = 0.15;
  if (def.seg) {
    const [x1, z1, x2, z2] = segEnds({ t: type, x, z, rot });
    pts.push([x1, z1], [x, z], [x2, z2]);
    foot = 0.12;
  } else if (def.box) {
    const hw = def.box[0] / 2 + 0.08, hd = def.box[1] / 2 + 0.08;
    for (let ix = -hw; ix <= hw + 1e-6; ix += 0.2) for (let iz = -hd; iz <= hd + 0.4; iz += 0.2) pts.push([x + ix, z + iz]);
    foot = 0.2;
  } else if (def.size) {
    const h = def.size / 2 - 0.04;
    pts.push([x, z], [x - h, z - h], [x + h, z - h], [x - h, z + h], [x + h, z + h]);
    foot = 0.3;
  } else {
    pts.push([x, z]);
    foot = (def.r || 0.1) + 0.06;
  }
  for (const [px, pz] of pts) {
    const s = W.surfaceAt(px, pz);
    if (s === 'water' || s === 'bridge') return { ok: false, why: '不能建在水上' };
    if (oc(px, pz) < (def.box ? 0.14 : 0.03)) return { ok: false, why: '这里被挡住了' };
    if (dynClear(px, pz, 0, 15) < (def.seg ? 0.02 : 0.05)) return { ok: false, why: '和其他建筑重叠了' };
    if (type !== 'torch' && inCabinFootprint(px, pz)) return { ok: false, why: '这里留给小木屋扩建' };
    for (const s2 of structs) if (s2.house && s2.house.contains(px, pz, -0.1)) return { ok: false, why: '和小木屋重叠了' };
  }
  for (const n of nodesNear(x, z, foot + 0.3)) {
    if (n.type === 'shell') continue;
    const need = def.seg ? 0.12 + (NODE[n.type].obs ? NODE[n.type].obs.r : 0.05) : foot + 0.05;
    const d = def.seg ? segD(n.x, n.z, ...segEnds({ t: type, x, z, rot })) : dist(n.x, n.z, x, z);
    if (d < need) return { ok: false, why: `先清理掉这里的${nodeLabel(n)}` };
  }
  for (const s2 of structs) {
    const d2 = s2.d;
    if (d2.t === 'farmland' || type === 'farmland') {
      const r = type === 'farmland' && d2.t === 'farmland' ? 0.45 : 0.3;
      if (dist(d2.x, d2.z, x, z) < r) return { ok: false, why: '和其他建筑重叠了' };
    } else if (!def.seg && !PLACE[d2.t].seg && dist(d2.x, d2.z, x, z) < foot + (PLACE[d2.t].r || 0.1)) return { ok: false, why: '和其他建筑重叠了' };
  }
  if (def.tier >= 1 && def.block.includes('P')) {
    for (const p of H.ctx.party.activePlayers) {
      const d = def.seg ? segD(p.position.x, p.position.z, ...segEnds({ t: type, x, z, rot })) : dist(p.position.x, p.position.z, x, z);
      if (d < (def.r || 0.05) + 0.14) return { ok: false, why: '站开一点再放' };
    }
  }
  return { ok: true };
}

export function placeStruct(type, x, z, rot = 0, extra = {}) {
  const d = { id: newId(), t: type, x: +x.toFixed(3), z: +z.toFixed(3), rot: rot | 0, hp: PLACE[type].hp, ...extra };
  if (type === 'ptree') d.t0 = Date.now();
  H.state.structs.push(d);
  const s = buildStruct(d);
  H.fx.burst(x, 0.1, z, ['#f3e6cc', '#c9935a'], 8, 0.5);
  chime('stamp');
  markDirty();
  return s;
}

export function restoreStructs() {
  for (const d of H.state.structs) buildStruct(d);
}

export function hitStruct(s, power) {
  if (s.d.t === 'farmland' || s.d.t === 'house') return false;
  s.d.hp = (s.d.hp ?? PLACE[s.d.t].hp) - power;
  s.shake = 0.3;
  if (s.d.hp <= 0) {
    if (s.d.t === 'ptree') {
      const grown = treeGrown(s.d);
      inv.add('wood', grown ? 3 : 0, { x: s.d.x, z: s.d.z });
      inv.add('sapling', 1, { x: s.d.x, z: s.d.z });
      removeStruct(s, false);
    } else removeStruct(s, true);
  }
  markDirty();
  return true;
}

// 怪物啃围栏
export function damageStruct(s, dmg) {
  if (!s || !s.d || s.house) return;
  s.d.hp = (s.d.hp ?? PLACE[s.d.t].hp) - dmg;
  s.shake = 0.35;
  H.fx.burst(s.d.x, 0.2, s.d.z, ['#a8743f', '#5b3b25'], 3, 0.5);
  if (s.d.hp <= 0) {
    toast(`🧟 ${PLACE[s.d.t].name}被怪物破坏了！`);
    removeStruct(s, false);
  }
  markDirty();
}

export function lights() {
  const out = [];
  for (const s of structs) if (PLACE[s.d.t].light) out.push({ x: s.d.x, z: s.d.z, r: PLACE[s.d.t].light, campfire: s.d.t === 'campfire' });
  return out;
}

export function plant(s, seedItem) {
  const crop = ITEMS[seedItem] && ITEMS[seedItem].crop;
  if (!crop || s.d.crop) return false;
  if (!inv.use(seedItem)) return false;
  s.d.crop = { type: crop, t0: Date.now(), boost: 0 };
  refreshCrop(s, true);
  chime('scrap');
  bus.emit('goal', 'farm');
  markDirty();
  return true;
}

export function harvestCrop(s) {
  if (cropStage(s.d) < 3) return false;
  const def = CROPS[s.d.crop.type];
  for (const k in def.yield) {
    const [a, b] = def.yield[k];
    inv.add(k, randInt(a, b), { x: s.d.x, z: s.d.z });
  }
  s.d.crop = null;
  refreshCrop(s, true);
  H.fx.burst(s.d.x, 0.15, s.d.z, [def.color, def.leaf], 10);
  chime('stamp');
  markDirty();
  return true;
}

// 作物加速（肥料 / 乐师）：stages 为推进的阶段数
export function boostCrop(s, stages) {
  if (!s.d.crop) return false;
  const def = CROPS[s.d.crop.type];
  if (cropStage(s.d) >= 3) return false;
  s.d.crop.boost = (s.d.crop.boost || 0) + (def.grow * 1000 * stages) / 3;
  refreshCrop(s, false);
  markDirty();
  return true;
}
export function boostTree(s, sec) {
  if (s.d.t !== 'ptree' || treeGrown(s.d)) return false;
  s.d.boost = (s.d.boost || 0) + sec * 1000;
  return true;
}

let cropT = 0;
function updateStructs(dt, players) {
  cropT -= dt;
  const tick = cropT <= 0;
  if (tick) cropT = 1;
  const tm = H.time;
  for (const s of structs) {
    if (s.house) {
      if (tick) clearPropsInBox(s.house.x, s.house.z, s.house.hw + 0.25, s.house.hd + 0.55, s.house.hd + 0.25);
      let inside = false;
      for (const p of players) if (s.house.contains(p.position.x, p.position.z) || s.house.nearDoor(p.position.x, p.position.z)) inside = true;
      s.house.update(dt, inside);
      continue;
    }
    const f = foldAt(s.d.x, s.d.z);
    s.group.visible = f > 0.01;
    s.group.scale.y = Math.max(0.001, f);
    if (s.shake > 0) {
      s.shake = Math.max(0, s.shake - dt);
      s.group.rotation.z = Math.sin(s.shake * 60) * s.shake * 0.3;
    } else if (s.group.rotation.z) s.group.rotation.z = 0;
    if (s.extra.flame) {
      const fl = s.extra.flame;
      fl.scale.set(1 + Math.sin(tm * 13 + s.d.x) * 0.08, 0.85 + Math.sin(tm * 17 + s.d.z) * 0.18, 1);
    }
    if (tick && s.d.t === 'farmland') {
      // 乐师在旁边时作物长得更快
      if (s.d.crop) for (const p of players) if (p.hs && p.hs.cls === 'bard' && dist(p.position.x, p.position.z, s.d.x, s.d.z) < 1.6) s.d.crop.boost = (s.d.crop.boost || 0) + 600;
      refreshCrop(s, false);
    }
    if (tick && s.d.t === 'ptree') refreshTree(s, false);
  }
  if (home.house) {
    if (tick) clearPropsInBox(home.house.x, home.house.z, home.house.hw + 0.3, home.house.hd + 0.6, home.house.hd + 0.3);
    let inside = false;
    for (const p of players) if (home.house.contains(p.position.x, p.position.z) || home.house.nearDoor(p.position.x, p.position.z)) inside = true;
    home.house.update(dt, inside);
    if (home.troughFood) home.troughFood.visible = (H.state.trough | 0) > 0;
  }
}

export function houseContaining(x, z) {
  if (home.house && home.house.contains(x, z)) return home.house;
  for (const s of structs) if (s.house && s.house.contains(x, z)) return s.house;
  return null;
}

// ======================= 掉落物 =======================
export const drops = [];
export function spawnDrop(item, n, x, z, existing = null) {
  const d = existing || { item, n, x: +x.toFixed(3), z: +z.toFixed(3) };
  if (!existing) H.state.drops.push(d);
  const m = new T.Mesh(K.iconGeo(d.item), K.iconMaterial());
  m.position.set(d.x, geo.heightAt(d.x, d.z) + 0.05, d.z);
  m.renderOrder = 3;
  root.add(m);
  drops.push({ d, m, t: Math.random() * 6 });
  markDirty();
}
export function restoreDrops() {
  for (const d of H.state.drops) spawnDrop(d.item, d.n, d.x, d.z, d);
}
function updateDrops(dt, players) {
  const cam = H.ctx.camera.position;
  for (let k = drops.length - 1; k >= 0; k--) {
    const r = drops[k];
    r.t += dt;
    let near = null, nd = 9;
    for (const p of players) {
      const d = dist(p.position.x, p.position.z, r.d.x, r.d.z);
      if (d < nd) {
        nd = d;
        near = p;
      }
    }
    if (near && nd < 0.9) {
      // 磁吸飞向玩家
      const k2 = Math.min(1, dt * (3 + (0.9 - nd) * 8));
      r.d.x += (near.position.x - r.d.x) * k2;
      r.d.z += (near.position.z - r.d.z) * k2;
    }
    if (near && nd < 0.22) {
      inv.add(r.d.item, r.d.n, { x: r.d.x, z: r.d.z });
      root.remove(r.m);
      drops.splice(k, 1);
      const i = H.state.drops.indexOf(r.d);
      if (i >= 0) H.state.drops.splice(i, 1);
      chime('scrap');
      continue;
    }
    const f = foldAt(r.d.x, r.d.z);
    r.m.visible = f > 0.3;
    r.m.position.set(r.d.x, geo.heightAt(r.d.x, r.d.z) + 0.06 + Math.sin(r.t * 3) * 0.025, r.d.z);
    r.m.rotation.y = Math.atan2(cam.x - r.d.x, cam.z - r.d.z);
  }
}

// ======================= 生命周期 =======================
export function initWorld() {
  T = H.T;
  W = H.ctx.world;
  root = new T.Group();
  root.name = 'homestead';
  H.ctx.scene.add(root);
  H.root = root;
}

export function updateWorld(dt) {
  const players = H.ctx.party.activePlayers;
  updateCells(dt);
  updateNodes(dt);
  updatePropShakes(dt);
  updateStructs(dt, players);
  updateDrops(dt, players);
}

export function rebuildHomeLevel() {
  buildHome();
  markDirty();
}

export function resetWorldRuntime() {
  for (const n of [...nodes.values()]) despawnNode(n);
  cells.clear();
  propHp.clear();
  propShakes.clear();
  if (W && W.setClearedProps) W.setClearedProps({});
  for (const s of [...structs]) {
    for (const o of s.obs) removeObs(o);
    if (s.house) s.house.dispose();
    else root.remove(s.group);
  }
  structs.length = 0;
  for (const r of drops) root.remove(r.m);
  drops.length = 0;
  if (home.house) home.house.dispose();
  home.house = null;
}
