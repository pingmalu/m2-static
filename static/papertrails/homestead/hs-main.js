// 折纸家园 · 主控：挂接打包产物钩子、输入、交互、建造预览、清理动作、生命值、昼夜循环
import { H, clamp, dist, toast, chime, rumble, markDirty, inv, bus, facing } from './hs-core.js?v=2';
import { ITEMS, NAME, RECIPES, CABIN, CABIN_MAX, CLASSES, PLACE, DIFFICULTY, DAY_LEN, NIGHT_LEN, GOALS, CROPS, speciesOf } from './hs-data.js?v=2';
import * as K from './hs-kit.js?v=2';
import * as Wd from './hs-world.js?v=2';
import * as Cr from './hs-creatures.js?v=2';
import { loadState, saveNow, autoSave, wipeSave, installSaveHooks, LAST_SEED_KEY } from './hs-save.js?v=2';
import * as UI from './hs-ui.js?v=2';

// ======================= 玩家状态 =======================
function makePS(slot) {
  const s = H.state.players[slot];
  const C = CLASSES[s.cls] || CLASSES.woodsman;
  return {
    slot, cls: s.cls, max: C.hp, hp: clamp(s.hp ?? C.hp, 1, C.hp), sel: typeof s.sel === 'string' ? s.sel : 'hand',
    atkCd: 0, skillCd: 0, inv: 0, swing: 0, swingDur: 0.34, swingKind: 'chop', swingTool: null,
    toolHolder: null, toolMesh: null, toolKind: '',
    hurtT: 9, regenT: 0, harvestCd: 0, useHeld: false, prompt: null, chopHint: null, ghost: null, ghostType: '',
  };
}

const HOT_CATS = ['place', 'seed', 'food'];
export function hotbar() {
  const out = ['hand'];
  if (inv.count('shovel')) out.push('shovel');
  for (const id in ITEMS) if (HOT_CATS.includes(ITEMS[id].cat) && inv.count(id) > 0) out.push(id);
  return out;
}
export function selItem(ps) {
  if (ps.sel !== 'hand' && inv.count(ps.sel) <= 0) ps.sel = 'hand';
  return ps.sel;
}
function cycleSel(p, dir = 1) {
  const list = hotbar();
  const i = list.indexOf(selItem(p.hs));
  p.hs.sel = list[(i + dir + list.length) % list.length];
  chime('scrap');
  markDirty();
}

function foodCount() {
  let n = 0;
  for (const id in ITEMS) if (ITEMS[id].feed) n += inv.count(id);
  return n;
}
const FOOD_CHEAP = ['berry', 'carrot', 'egg', 'milk', 'pumpkin', 'treat', 'soup', 'pie'];

// ======================= 交互（E / B） =======================
function nearestStruct(x, z, r, filter = null) {
  let best = null, bd = r;
  for (const s of Wd.structs) {
    if (s.house || (filter && !filter(s))) continue;
    const d = dist(s.d.x, s.d.z, x, z);
    if (d < bd) {
      bd = d;
      best = s;
    }
  }
  return best;
}

function firstSeed(ps) {
  const sel = selItem(ps);
  if (ITEMS[sel] && ITEMS[sel].crop) return sel;
  for (const id of ['seed', 'pumpkin_seed', 'berry_seed']) if (inv.count(id)) return id;
  return null;
}

function findInteract(p) {
  const ps = p.hs;
  const x = p.position.x, z = p.position.z;
  const [fx, fz] = facing(p);
  const qx = x + fx * 0.22, qz = z + fz * 0.22;
  if (Wd.insideHome(x, z)) for (const b of Wd.home.beds) if (dist(b.x, b.z, x, z) < 0.45) return { label: H.ctx.daynight.night ? '上床睡觉' : '躺下休息', run: () => sleep(p) };
  const inHouse = Wd.houseContaining(x, z);
  if (inHouse && inHouse.bed && dist(inHouse.bed.x, inHouse.bed.z, x, z) < 0.45) return { label: H.ctx.daynight.night ? '上床睡觉' : '躺下休息', run: () => sleep(p) };
  if (Wd.home.table && dist(Wd.home.table.x, Wd.home.table.z, x, z) < 0.48) return { label: '工作台合成', run: () => UI.openPanel('craft', p.slot) };
  if (Wd.home.trough && dist(Wd.home.trough.x, Wd.home.trough.z, x, z) < 0.45 && foodCount() > 0) return { label: `往食槽添饲料（现有 ${H.state.trough}）`, run: () => depositTrough(3) };
  const a = Cr.animalNear(qx, qz, 0.4);
  if (a) {
    const sp = speciesOf(a.d.sp);
    if (a.d.hunger < 70 && foodCount() > 0) return { label: `喂${sp.name}`, run: () => Cr.feedAnimal(a) };
    return a.d.mode === 'follow' ? { label: `让${sp.name}回家`, run: () => Cr.setAnimalMode(a, 'home') } : { label: `带${sp.name}出门`, run: () => Cr.setAnimalMode(a, 'follow', p.slot) };
  }
  const w = Cr.wildNear(qx, qz, 0.5);
  if (w) {
    const sp = speciesOf(w.id);
    const c = Cr.adoptCost(w.id, ps);
    return { label: c ? `收养${sp.name}（1 份食物）` : `收养${sp.name}`, run: () => Cr.adopt(w, p) };
  }
  const f = nearestStruct(x + fx * 0.3, z + fz * 0.3, 0.48, (s) => s.d.t === 'farmland');
  if (f) {
    const st = Wd.cropStage(f.d);
    if (st >= 3) return { label: `收获${CROPS[f.d.crop.type].name}`, run: () => Wd.harvestCrop(f) && H.state.stats.harvested++ };
    if (st < 0) {
      const seed = firstSeed(ps);
      if (seed) return { label: `播种${NAME(seed)}`, run: () => Wd.plant(f, seed) };
      return { label: '收起农田', run: () => Wd.removeStruct(f, false) };
    }
    if (inv.count('fertilizer')) return { label: '施肥', run: () => inv.count('fertilizer') && Wd.boostCrop(f, 1) && inv.use('fertilizer') };
  }
  for (const n of Wd.nodesNear(qx, qz, 0.4)) {
    if (n.type === 'bush' && n.berries) return { label: '摘浆果', run: () => { startSwing(p, 'sweep', null, 0.24); return Wd.pickNode(n, ps); } };
    if (n.type === 'tuft') return { label: '拔草', run: () => { startSwing(p, 'sweep', 'sickle', 0.26); return Wd.pickNode(n, ps); } };
    if (n.type === 'shell') return { label: '捡贝壳', run: () => { startSwing(p, 'sweep', null, 0.22); return Wd.pickNode(n, ps); } };
    if (n.type === 'pumpkin') return { label: '摘南瓜', run: () => { startSwing(p, 'sweep', null, 0.24); return Wd.pickNode(n, ps); } };
  }
  const s = nearestStruct(qx, qz, 0.3, (s) => s.d.t !== 'farmland' && !(s.d.t === 'ptree' && s.extra.grown));
  if (s) return { label: `收起${PLACE[s.d.t].name}`, run: () => Wd.removeStruct(s, true) };
  const sel = selItem(ps);
  if (ITEMS[sel] && ITEMS[sel].heal && ps.hp < ps.max) return { label: `吃${NAME(sel)}`, run: () => eat(p, sel) };
  return null;
}

function eat(p, id) {
  const ps = p.hs;
  if (!inv.use(id, 1)) return false;
  ps.hp = Math.min(ps.max, ps.hp + ITEMS[id].heal);
  H.fx.burst(p.position.x, 0.4, p.position.z, ['#9be07a', '#ffd1dc'], 6, 0.5);
  chime('scrap');
  return true;
}

export function depositTrough(n = 3) {
  let put = 0;
  for (let k = 0; k < n; k++) {
    const f = FOOD_CHEAP.find((id) => inv.count(id) > 0);
    if (!f) break;
    inv.use(f, 1);
    H.state.trough += Math.max(1, Math.round(ITEMS[f].feed / 10));
    put++;
  }
  if (put) {
    toast(`🥣 食槽饲料：${H.state.trough} 份（在家的动物饿了会自己去吃）`);
    chime('scrap');
  } else toast('背包里没有食物，去摘点浆果或种胡萝卜吧');
  markDirty();
  return put;
}

function sleep(p) {
  const party = H.ctx.party;
  const inside = party.activePlayers.filter((q) => Wd.insideHome(q.position.x, q.position.z)).length;
  for (const q of party.activePlayers) if (q.hs) q.hs.hp = q.hs.max;
  if (!H.ctx.daynight.night) {
    toast('😌 休息了一会儿，生命回满');
    chime('lantern');
    return;
  }
  if (inside < party.count) {
    toast(`🛏️ 所有人都回到小木屋才能睡到天亮（${inside}/${party.count}）`);
    return;
  }
  UI.sleepFade(() => {
    H.ctx.daynight.set(false, true);
    syncClock(false, true);
    Cr.clearMonsters();
    toast(`☀️ 第 ${H.state.day} 天的早晨，大家都睡饱啦`);
    saveNow();
  });
}

// ======================= 使用 / 攻击（F / X） =======================
function placeTarget(p, sel) {
  const type = sel === 'shovel' ? 'farmland' : ITEMS[sel].place;
  const def = PLACE[type];
  const [fx, fz] = facing(p);
  const d = def.box ? 1.2 : def.size ? 0.5 : def.seg ? 0.36 : 0.42;
  const rot = def.seg ? (Math.abs(fx) > Math.abs(fz) ? 1 : 0) : 0;
  const [x, z] = Wd.snapPlace(type, p.position.x + fx * d, p.position.z + fz * d, rot);
  const chk = Wd.canPlace(type, x, z, rot);
  return { type, x, z, rot, ok: chk.ok, why: chk.why };
}

function doPlace(p, sel) {
  const t = placeTarget(p, sel);
  if (!t.ok) {
    toast(`🚫 ${t.why}`, 1500);
    return false;
  }
  if (sel !== 'shovel' && !inv.use(sel, 1)) return false;
  Wd.placeStruct(t.type, t.x, t.z, t.rot);
  if (t.type === 'fence' || t.type === 'gate') bus.emit('goal', 'fence');
  if (t.type === 'house') toast('🏠 新的小木屋盖好了，可以走进去看看');
  rumble(p.slot, 0.15, 0.3, 70);
  return true;
}

// ======================= 人物清理动作（举斧砍树 / 挥镐敲石 / 横扫清草） =======================
let _q1 = null, _q2 = null, _yAxis = null;

export function startSwing(p, kind = 'chop', tool = 'axe', dur = 0.34) {
  const ps = p && p.hs;
  if (!ps) return;
  ps.swingKind = kind;
  ps.swingTool = tool;
  ps.swingDur = dur;
  ps.swing = dur;
}

function ensureToolHolder(p, ps) {
  const T = H.T;
  const parts = p.parts;
  const host = (parts && parts.arm_l && parts.arm_l.pivot) || (parts && parts.body && parts.body.pivot) || p.rig;
  if (!host) return null;
  if (!ps.toolHolder) {
    const g = new T.Group();
    g.name = 'hs-tool-holder';
    let handY = -0.15;
    if (parts && parts.arm_l && parts.arm_l.box) {
      const h = parts.arm_l.box.max.y - parts.arm_l.box.min.y;
      handY = clamp(-h * 0.68, -0.22, -0.1);
    }
    g.position.set(0.02, handY, 0.035);
    const m = K.mesh(K.toolGeo('axe'), K.mat.paper, true);
    g.add(m);
    g.visible = false;
    host.add(g);
    ps.toolHolder = g;
    ps.toolMesh = m;
    ps.toolKind = 'axe';
  }
  if (ps.swingTool && ps.toolKind !== ps.swingTool) {
    ps.toolMesh.geometry = K.toolGeo(ps.swingTool);
    ps.toolKind = ps.swingTool;
  }
  return ps.toolHolder;
}

function updatePlayerActionAnim(p) {
  const ps = p.hs;
  if (!ps || !p.rig) return;
  if (ps.swing <= 0) {
    if (p.rig.position.z) p.rig.position.z = 0;
    if (ps.toolHolder) ps.toolHolder.visible = false;
    return;
  }
  const T = H.T;
  if (!_q1) {
    _q1 = new T.Quaternion();
    _q2 = new T.Quaternion();
    _yAxis = new T.Vector3(0, 1, 0);
  }
  const u = clamp(1 - ps.swing / Math.max(0.05, ps.swingDur || 0.34), 0, 1);
  const kind = ps.swingKind || 'chop';
  const holder = ensureToolHolder(p, ps);
  if (holder) holder.visible = !!ps.swingTool;

  let armPitch = 0, armRoll = 0, bodyPitch = 0, bodyTwist = 0, lunge = 0;
  if (kind === 'sweep') {
    // 横扫动作（清理灌木 / 花草 / 采摘）
    if (u < 0.25) {
      const k = Math.sin((u / 0.25) * (Math.PI / 2));
      armPitch = -1.05 * k;
      armRoll = -0.85 * k;
      bodyTwist = -0.38 * k;
      bodyPitch = 0.08 * k;
      lunge = -0.015 * k;
    } else if (u < 0.6) {
      const k = (u - 0.25) / 0.35;
      const e = k * k * (3 - 2 * k);
      armPitch = -1.05 + 0.35 * e;
      armRoll = -0.85 + 1.75 * e;
      bodyTwist = -0.38 + 0.82 * e;
      bodyPitch = 0.08 + 0.14 * e;
      lunge = -0.015 + 0.085 * e;
    } else {
      const k = 1 - (u - 0.6) / 0.4;
      const e = k * k;
      armPitch = -0.7 * e;
      armRoll = 0.9 * e;
      bodyTwist = 0.44 * e;
      bodyPitch = 0.22 * e;
      lunge = 0.07 * e;
    }
  } else {
    // 举高重劈动作（砍大树 / 砍小树 / 敲巨石）
    const raise = kind === 'mine' ? -2.4 : -2.15;
    const hit = kind === 'mine' ? 0.65 : 0.58;
    const lean = kind === 'mine' ? 0.3 : 0.25;
    if (u < 0.28) {
      const k = Math.sin((u / 0.28) * (Math.PI / 2));
      armPitch = raise * k;
      armRoll = 0.28 * k;
      bodyPitch = -0.14 * k;
      bodyTwist = -0.26 * k;
      lunge = -0.025 * k;
    } else if (u < 0.56) {
      const k = (u - 0.28) / 0.28;
      const e = 1 - (1 - k) * (1 - k) * (1 - k);
      armPitch = raise + (hit - raise) * e;
      armRoll = 0.28 - 0.46 * e;
      bodyPitch = -0.14 + (lean + 0.14) * e;
      bodyTwist = -0.26 + 0.58 * e;
      lunge = -0.025 + 0.11 * e;
    } else {
      const k = 1 - (u - 0.56) / 0.44;
      const e = k * k;
      armPitch = hit * e;
      armRoll = -0.18 * e;
      bodyPitch = lean * e;
      bodyTwist = 0.32 * e;
      lunge = 0.085 * e;
    }
  }

  const parts = p.parts || {};
  if (parts.arm_l && parts.arm_l.pivot) {
    _q1.setFromAxisAngle(parts.arm_l.axisX, armPitch);
    _q2.setFromAxisAngle(parts.arm_l.axisZ, armRoll);
    parts.arm_l.pivot.quaternion.multiply(_q1).multiply(_q2);
  }
  if (parts.arm_r && parts.arm_r.pivot) {
    _q1.setFromAxisAngle(parts.arm_r.axisX, -armPitch * 0.22);
    parts.arm_r.pivot.quaternion.multiply(_q1);
  }
  if (parts.body && parts.body.pivot) {
    _q1.setFromAxisAngle(parts.body.axisX, bodyPitch);
    _q2.setFromAxisAngle(_yAxis, bodyTwist);
    parts.body.pivot.quaternion.multiply(_q2).multiply(_q1);
  }
  if (parts.head && parts.head.pivot) {
    _q1.setFromAxisAngle(parts.head.axisX, bodyPitch * 0.55);
    parts.head.pivot.quaternion.multiply(_q1);
  }
  p.rig.position.z = lunge;
}

function harvestPower(type, ps) {
  let pw = ps.cls === 'woodsman' ? 2 : 1;
  if ((type === 'tree' || type === 'bigtree' || type === 'wood' || type === 'clutter' || type === 'cactus') && inv.count('axe')) pw += 1.2;
  if (type === 'rock' || type === 'boulder') {
    if (inv.count('pickaxe')) pw += 1.5;
    else if (type === 'boulder') pw *= 0.6;
  }
  return pw;
}

// 查找角色前方最近的可清理目标（涵盖家园小树/石头、种下的树、以及世界大树/巨石/木桩/灌木/杂物）
function findClearTarget(p) {
  const x = p.position.x, z = p.position.z;
  const [fx, fz] = facing(p);
  const qx = x + fx * 0.35, qz = z + fz * 0.35;
  const cands = [];
  const n = Wd.nodesNear(qx, qz, 0.48)[0];
  if (n) {
    const action = n.type === 'rock' || n.type === 'boulder' ? 'mine' : n.type === 'tree' ? 'chop' : 'sweep';
    const tool = action === 'mine' ? 'pickaxe' : action === 'chop' ? 'axe' : 'sickle';
    const verb = action === 'mine' ? '敲碎' : action === 'chop' ? '砍伐' : '清理';
    cands.push({ kind: 'node', obj: n, d: dist(n.x, n.z, qx, qz), action, tool, label: `${verb}${Wd.nodeLabel(n)}` });
  }
  const ptree = nearestStruct(qx, qz, 0.42, (s) => s.d.t === 'ptree' && s.extra.grown);
  if (ptree) {
    cands.push({ kind: 'ptree', obj: ptree, d: dist(ptree.d.x, ptree.d.z, qx, qz), action: 'chop', tool: 'axe', label: '砍伐松树' });
  }
  const tp = Wd.tilePropNear(qx, qz, 0.62);
  if (tp) {
    const info = tp.info;
    const verb = info.action === 'mine' ? '敲碎' : info.action === 'chop' ? '砍伐' : '清理';
    cands.push({ kind: 'prop', obj: tp, d: tp.edgeDist + 0.05, action: info.action, tool: info.tool, label: `${verb}${info.label}` });
  }
  if (!cands.length) return null;
  cands.sort((a, b) => a.d - b.d);
  return cands[0];
}

function doUse(p, edge) {
  const ps = p.hs;
  const x = p.position.x, z = p.position.z;
  const [fx, fz] = facing(p);
  const sel = selItem(ps);
  const it = ITEMS[sel];
  if (it && (it.place || sel === 'shovel')) return edge && doPlace(p, sel);
  if (it && (it.crop || sel === 'fertilizer')) {
    if (!edge) return false;
    const f = nearestStruct(x + fx * 0.3, z + fz * 0.3, 0.48, (s) => s.d.t === 'farmland');
    if (!f) return toast('对准一块农田使用（先做开垦铲开垦）', 1500), false;
    if (sel === 'fertilizer') return Wd.boostCrop(f, 1) ? inv.use('fertilizer') : (toast('这块地没有在生长的作物', 1200), false);
    return Wd.plant(f, sel);
  }
  if (it && it.heal) return edge && (ps.hp < ps.max ? eat(p, sel) : (toast('生命是满的', 1000), false));
  // 战斗优先
  const C = CLASSES[ps.cls];
  if (Cr.monstersNear(x, z, C.atk === 'melee' ? 1.1 : Math.min(C.range, 3.4)).length) return Cr.attack(p);
  if (ps.harvestCd > 0) return false;
  const tgt = findClearTarget(p);
  if (tgt) {
    ps.harvestCd = 0.36;
    startSwing(p, tgt.action, tgt.tool, 0.34);
    const slashCol = tgt.action === 'mine' ? '#d9ebff' : tgt.action === 'sweep' ? '#d7f7c4' : '#fff6dc';
    H.fx.slash(x + fx * 0.25, 0.28, z + fz * 0.25, Math.atan2(fx, fz), slashCol, tgt.kind === 'prop' ? 0.92 : 0.75);
    if (tgt.kind === 'node') {
      const n = tgt.obj;
      if (n.type === 'boulder' && !inv.count('pickaxe') && Math.random() < 0.3) toast('大石头太硬了，做一把石镐会快很多', 1500);
      Wd.hitNode(n, ps, harvestPower(n.type, ps));
    } else if (tgt.kind === 'ptree') {
      Wd.hitStruct(tgt.obj, harvestPower('tree', ps));
    } else if (tgt.kind === 'prop') {
      const tp = tgt.obj;
      if (tp.info.kind === 'boulder' && !inv.count('pickaxe') && Math.random() < 0.3) toast('巨石很硬，做一把石镐敲得更快', 1500);
      Wd.hitTileProp(tp, ps, harvestPower(tp.info.kind, ps));
    }
    rumble(p.slot, 0.14, 0.28, 55);
    return true;
  }
  return edge ? Cr.attack(p) : false;
}

function doSkill(p) {
  Cr.skill(p);
}

// ======================= 建造预览（半透明虚影） =======================
let GHOST_OK = null, GHOST_BAD = null;
const ghostGeos = {};
function ghostGeo(type) {
  if (ghostGeos[type]) return ghostGeos[type];
  let g;
  if (type === 'fence' || type === 'gate') g = K.fenceGeo(type);
  else if (type === 'campfire') g = K.campfireGeo();
  else if (type === 'torch') g = K.torchGeo();
  else if (type === 'pethouse') g = K.pethouseGeo();
  else if (type === 'ptree') g = K.saplingGeo();
  else if (type === 'farmland') g = K.farmlandGeo();
  else g = new K.GB().flat(K.rect(PLACE.house.box[0], PLACE.house.box[1], 0, -PLACE.house.box[1] / 2), '#ffffff', 0, 0.03, 0).build();
  return (ghostGeos[type] = g);
}
function updateGhost(p) {
  const ps = p.hs;
  const sel = selItem(ps);
  const it = ITEMS[sel];
  const want = p.active && UI.panelOpen() === false && it && (it.place || sel === 'shovel');
  if (!want) {
    if (ps.ghost) ps.ghost.visible = false;
    return null;
  }
  if (!GHOST_OK) {
    GHOST_OK = new H.T.MeshBasicMaterial({ color: '#9be07a', transparent: true, opacity: 0.5, depthWrite: false, side: 2 });
    GHOST_BAD = new H.T.MeshBasicMaterial({ color: '#ff6b6b', transparent: true, opacity: 0.45, depthWrite: false, side: 2 });
  }
  const t = placeTarget(p, sel);
  if (!ps.ghost || ps.ghostType !== t.type) {
    if (ps.ghost) H.root.remove(ps.ghost);
    ps.ghost = new H.T.Mesh(ghostGeo(t.type), GHOST_OK);
    ps.ghost.renderOrder = 5;
    ps.ghostType = t.type;
    H.root.add(ps.ghost);
  }
  const g = ps.ghost;
  g.visible = true;
  g.material = t.ok ? GHOST_OK : GHOST_BAD;
  g.position.set(t.x, (H.ctx.world.heightAt(t.x, t.z) || 0) + 0.01, t.z);
  g.rotation.y = t.rot ? Math.PI / 2 : 0;
  return t;
}

// ======================= 生命值 =======================
function hurtPlayer({ slot, dmg, kind, x, z }) {
  const p = H.ctx.party.players[slot];
  const ps = p && p.hs;
  if (!ps || !p.active || ps.inv > 0) return;
  if (kind === 'ghost' && inv.count('charm')) dmg *= 0.5;
  ps.hp -= dmg;
  ps.inv = 0.7;
  ps.hurtT = 0;
  const L = dist(p.position.x, p.position.z, x, z) || 1;
  p.nudge && p.nudge(((p.position.x - x) / L) * 0.18, ((p.position.z - z) / L) * 0.18);
  p.hop();
  H.fx.burst(p.position.x, 0.4, p.position.z, ['#ff6b6b', '#ffffff'], 8, 0.7);
  rumble(slot, 0.6, 0.8, 180);
  bus.emit('dmgText', { x: p.position.x, z: p.position.z, y: 0.75, text: `-${Math.round(dmg * 10) / 10}`, color: '#ff6b6b' });
  UI.flashPlayer(slot);
  if (ps.hp <= 0) faint(p);
  markDirty();
}

function faint(p) {
  const ps = p.hs;
  const party = H.ctx.party;
  ps.hp = Math.ceil(ps.max / 2);
  ps.inv = 3;
  const others = party.activePlayers.filter((q) => q !== p && q.hs && q.hs.hp > 0);
  if (others.length) {
    party.regroupSlot(p.slot);
    toast(`💫 P${p.slot + 1} 晕倒了，被队友扶了起来`);
  } else {
    const d = Wd.homeDoor();
    party.teleportAll(d.x, d.z - 0.6);
    H.ctx.follow.snap(party.focusTarget);
    toast('💫 你晕倒了……醒来时已经躺在小木屋里');
  }
}

function updatePlayers(dt) {
  const party = H.ctx.party;
  for (const p of party.players) {
    const ps = p.hs;
    ps.atkCd = Math.max(0, ps.atkCd - dt);
    ps.skillCd = Math.max(0, ps.skillCd - dt);
    ps.inv = Math.max(0, ps.inv - dt);
    ps.swing = Math.max(0, ps.swing - dt);
    ps.harvestCd = Math.max(0, ps.harvestCd - dt);
    ps.hurtT += dt;
    if (!p.active) continue;
    // 回血：在家最快，篝火边次之，平时慢慢恢复
    let rate = ps.hurtT > 6 ? 1 / 10 : 0;
    if (Wd.insideHome(p.position.x, p.position.z)) rate = 1 / 2.5;
    else if (Wd.lights().some((l) => l.campfire && dist(l.x, l.z, p.position.x, p.position.z) < 1.2)) rate = Math.max(rate, 1 / 3);
    if (rate && ps.hp < ps.max) ps.hp = Math.min(ps.max, ps.hp + rate * dt);
    if (ps.useHeld) doUse(p, false);
    if (p.perch > 0.1 && !H.state.goals.jump) bus.emit('goal', 'jump');
    updatePlayerActionAnim(p);
  }
}

// ======================= 昼夜循环 =======================
function syncClock(night, newDay) {
  H.state.clock.night = night;
  H.state.clock.t = 0;
  if (newDay) H.state.day++;
  markDirty();
}
function updateClock(dt) {
  const dn = H.ctx.daynight;
  const c = H.state.clock;
  if (dn.night !== c.night) {
    // 玩家手动切换了昼夜（N 键 / 菜单）
    syncClock(dn.night, !dn.night);
    return;
  }
  if (!H.state.auto) return;
  c.t += dt;
  if (!c.night && c.t >= DAY_LEN) {
    dn.set(true);
    syncClock(true, false);
  } else if (c.night && c.t >= NIGHT_LEN) {
    dn.set(false);
    syncClock(false, true);
    toast(`☀️ 天亮了，第 ${H.state.day} 天`);
  }
}

// ======================= 菜单动作（UI 调用） =======================
export function canCraft(r, slot) {
  if (!inv.has(r.cost)) return false;
  if (r.table && !nearTable(slot)) return false;
  return true;
}
export function nearTable(slot) {
  const party = H.ctx.party;
  const list = slot === undefined || slot === null ? party.activePlayers : [party.players[slot]];
  return list.some((p) => p && p.active && Wd.insideHome(p.position.x, p.position.z));
}
export function craft(r, slot) {
  if (!inv.has(r.cost)) return toast('材料不够'), false;
  if (r.table && !nearTable(slot)) return toast('🛠️ 这个要在小木屋里的工作台旁边做'), false;
  inv.take(r.cost);
  for (const k in r.out) inv.add(k, r.out[k], null);
  H.state.stats.crafted = (H.state.stats.crafted | 0) + 1;
  chime('stamp');
  if (r.id === 'plank') bus.emit('goal', 'plank');
  return true;
}
export function upgradeCabin() {
  const st = H.state.home;
  if (st.level >= CABIN_MAX) return toast('小木屋已经是最大啦'), false;
  const L = CABIN[st.level + 1];
  if (!inv.has(L.cost)) return toast('扩建材料不够'), false;
  inv.take(L.cost);
  st.level++;
  Wd.rebuildHomeLevel();
  // 被新墙卡住的人送到门口
  const party = H.ctx.party;
  for (const p of party.activePlayers) {
    if (H.ctx.world.clearance(p.position.x, p.position.z) <= 0) {
      const d = Wd.homeDoor();
      p.teleport(d.x, d.z);
    }
  }
  H.fx.burst(st.x, 0.6, st.z, ['#ffe58a', '#f3e6cc', '#c9935a'], 30, 1.4);
  chime('lantern');
  toast(`🏡 小木屋扩建到 ${st.level} 级！床位 ${L.beds} 张，可养 ${L.cap} 只动物`);
  bus.emit('goal', 'upgrade');
  return true;
}
export function goHome() {
  const d = Wd.homeDoor();
  const party = H.ctx.party;
  party.teleportAll(d.x, d.z + 0.1);
  H.ctx.follow.snap(party.focusTarget);
  for (const a of Cr.animals.values()) if (a.d.mode === 'follow') {
    a.d.x = d.x + (Math.random() - 0.5) * 0.6;
    a.d.z = d.z + 0.4;
  }
  chime('stamp');
  toast('🏠 回到小木屋');
}
export function setClass(slot, cls) {
  const p = H.ctx.party.players[slot];
  const ps = p.hs;
  const ratio = ps.hp / ps.max;
  ps.cls = cls;
  ps.max = CLASSES[cls].hp;
  ps.hp = Math.max(1, Math.round(ps.max * ratio * 10) / 10);
  ps.skillCd = 0;
  H.state.players[slot].cls = cls;
  toast(`P${slot + 1} 转职为 ${CLASSES[cls].icon} ${CLASSES[cls].name}`);
  markDirty();
}
export function setDifficulty(id) {
  H.state.difficulty = id;
  if (!DIFFICULTY[id].mul) Cr.clearMonsters();
  toast(`难度：${DIFFICULTY[id].name}${DIFFICULTY[id].mul ? '' : '（不会有怪物）'}`);
  markDirty();
}
export function toggleAuto() {
  H.state.auto = !H.state.auto;
  toast(H.state.auto ? '昼夜自动循环：开' : '昼夜自动循环：关（N 键手动切换）');
  markDirty();
}
export function resetSave() {
  wipeSave();
  location.reload();
}
export function releaseAnimal(a) {
  const i = H.state.animals.indexOf(a.d);
  if (i >= 0) H.state.animals.splice(i, 1);
  Cr.removeAnimalRuntime(a.d.uid);
  H.fx.burst(a.d.x, 0.2, a.d.z, ['#f3e6cc'], 8, 0.6);
  toast(`👋 ${speciesOf(a.d.sp).name}回到了大自然`);
  markDirty();
}

const api = { hotbar, selItem, craft, canCraft, nearTable, upgradeCabin, goHome, setClass, setDifficulty, toggleAuto, resetSave, depositTrough, releaseAnimal, cycleSel };

// ======================= 输入 =======================
// 键盘：P1 E 交互 F 使用 Q 技能 Z/X 切换 C 手册；P2 ; . ' ,；P3 P Y [ ]；P4 小键盘 7 9 1 3
const KEYMAP = {
  KeyE: [0, 'interact'], KeyF: [0, 'use'], KeyQ: [0, 'skill'], KeyX: [0, 'next'], KeyZ: [0, 'prev'], KeyC: [0, 'panel'],
  Semicolon: [1, 'interact'], Period: [1, 'use'], Quote: [1, 'skill'], Comma: [1, 'next'],
  KeyP: [2, 'interact'], KeyY: [2, 'use'], BracketLeft: [2, 'skill'], BracketRight: [2, 'next'],
  Numpad7: [3, 'interact'], Numpad9: [3, 'use'], Numpad1: [3, 'skill'], Numpad3: [3, 'next'],
};
const queue = [];
function onKey(e, down) {
  if (!H.ready) return;
  const t = e.target;
  if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
  if (UI.panelOpen()) {
    if (down && UI.panelKey(e)) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
    return;
  }
  if (bundleModal()) return;
  const m = KEYMAP[e.code];
  if (!m) return;
  e.preventDefault();
  if (m[1] === 'use') {
    const p = H.ctx.party.players[m[0]];
    if (p.hs) {
      if (down && !p.hs.useHeld && !e.repeat) queue.push([m[0], 'use']);
      p.hs.useHeld = down;
    }
    return;
  }
  if (down && !e.repeat) queue.push(m);
}
function bundleModal() {
  const c = H.ctx;
  return (c.ui && c.ui.open) || (c.game && c.game.atlasmap && c.game.atlasmap.open);
}

const padPrev = new Map();
function pollPads() {
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  const list = [];
  for (const g of pads) if (g && g.connected) list.push(g);
  const off = H.ctx.gamepads.padOffset | 0;
  list.forEach((g, i) => {
    const slot = i + off;
    if (slot > 3) return;
    const b = (k) => !!(g.buttons[k] && g.buttons[k].pressed);
    const now = { a: b(0), b: b(1), x: b(2), y: b(3), lb: b(4), rb: b(5), back: b(8), up: b(12), down: b(13), left: b(14), right: b(15) };
    const prev = padPrev.get(g.index) || {};
    padPrev.set(g.index, now);
    const edge = (k) => now[k] && !prev[k];
    if (UI.panelOpen()) {
      for (const k of ['a', 'b', 'back', 'up', 'down', 'left', 'right', 'lb', 'rb']) if (edge(k)) UI.panelPad(slot, k);
      return;
    }
    const p = H.ctx.party.players[slot];
    if (!p || !p.active || !p.hs || bundleModal()) return;
    if (edge('b')) queue.push([slot, 'interact']);
    if (edge('x')) queue.push([slot, 'use']);
    if (p.hs.padUse !== now.x) {
      p.hs.padUse = now.x;
      p.hs.useHeld = now.x;
    }
    if (edge('lb')) queue.push([slot, 'skill']);
    if (edge('rb')) queue.push([slot, 'next']);
    if (edge('back')) queue.push([slot, 'panel']);
  });
}

function runQueue() {
  while (queue.length) {
    const [slot, act] = queue.shift();
    const p = H.ctx.party.players[slot];
    if (!p || !p.active || !p.hs) continue;
    if (act === 'interact') {
      const it = findInteract(p);
      if (it) it.run();
    } else if (act === 'use') doUse(p, true);
    else if (act === 'skill') doSkill(p);
    else if (act === 'next') cycleSel(p, 1);
    else if (act === 'prev') cycleSel(p, -1);
    else if (act === 'panel') UI.openPanel(null, slot);
  }
}

// ======================= 新手目标 =======================
bus.on('goal', (id) => {
  if (!H.state || H.state.goals[id]) return;
  const g = GOALS.find((x) => x.id === id);
  if (!g) return;
  H.state.goals[id] = true;
  markDirty();
  setTimeout(() => toast(`🎯 目标完成：${g.text.replace(/（.*?）/g, '')}`, 2600), 600);
});
bus.on('hurtPlayer', hurtPlayer);

// ======================= 离线结算 =======================
function offlineCatchUp(savedAt) {
  const sec = Math.max(0, (Date.now() - savedAt) / 1000);
  if (sec < 60) return;
  let made = 0;
  for (const d of H.state.animals) {
    if (d.mode !== 'home') {
      d.hunger = Math.max(20, d.hunger - (sec / 1500) * 100 * 0.3);
      continue;
    }
    let hunger = d.hunger - Math.min(sec, 7200) * (100 / 900) * 0.3;
    while (hunger < 55 && H.state.trough > 0) {
      H.state.trough--;
      hunger += 10;
    }
    d.hunger = clamp(hunger, 5, 100);
    const sp = speciesOf(d.sp);
    if (sp.produce && d.hunger > 25) {
      const n = Math.min(3, Math.floor(Math.min(sec, 7200) / sp.every));
      for (let k = 0; k < n; k++) {
        const y = Wd.home.yard;
        Wd.spawnDrop(sp.produce, 1, y.x + (Math.random() - 0.5) * 1.6, y.z + (Math.random() - 0.5) * 0.8);
        made++;
      }
      d.prodAt = Date.now() + sp.every * 1000 * Math.random();
    }
  }
  const mins = Math.round(sec / 60);
  const hungry = H.state.animals.filter((d) => d.hunger < 30).length;
  setTimeout(() => toast(`🏡 离开了 ${mins >= 60 ? `${Math.floor(mins / 60)} 小时` : `${mins} 分钟`}${made ? `，家里的动物产出了 ${made} 件东西` : ''}${hungry ? `，${hungry} 只动物饿了` : ''}`, 4200), 1500);
}

// ======================= 钩子 =======================
function walkableNear(x, z) {
  const w = H.ctx.world;
  if (w.isWalkable(x, z)) return [x, z];
  for (let r = 0.25; r <= 6; r += 0.25)
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
      if (w.isWalkable(px, pz)) return [px, pz];
    }
  return [x, z];
}

let firstFrame = true;
function boot(ctx) {
  H.ctx = ctx;
  H.T = ctx.T3;
  const seed = ctx.seed;
  const { state, fresh, savedAt } = loadState(seed);
  H.state = state;
  try {
    localStorage.setItem(LAST_SEED_KEY, String(seed));
  } catch {}
  K.initKit();
  Wd.initWorld();
  Wd.installCollision();
  Wd.restoreClearedProps();
  Cr.initCreatures();
  H.fx = new K.FX(ctx.scene);
  for (const p of ctx.party.players) p.hs = makePS(p.slot);
  if (!state.home) {
    const [sx, sz] = walkableNear(0, 0);
    const [hx, hz] = Wd.chooseHomeSite(sx, sz);
    state.home = { x: hx, z: hz, level: 1 };
  }
  Wd.buildHome();
  Wd.restoreStructs();
  Wd.restoreDrops();
  if (ctx.animals && ctx.animals.setClaimed) ctx.animals.setClaimed(state.claimed);
  Cr.restoreAnimals();
  if (!fresh) offlineCatchUp(savedAt);
  ctx.daynight.set(!!state.clock.night, true);
  UI.initUI(api);
  installSaveHooks();
  H.ready = true;
  const p0 = state.players[0];
  if (!fresh && p0.x !== null) {
    const at = walkableNear(p0.x, p0.z);
    if (H.ctx.world.isWalkable(at[0], at[1])) return at;
  }
  const d = Wd.homeDoor();
  if (fresh) setTimeout(() => toast('🏡 欢迎回家！这间小木屋就是大家的家，按 C 打开家园手册', 4200), 1800);
  return walkableNear(d.x, d.z + 0.15);
}

function frame(dt, paused) {
  if (!H.ready) return;
  try {
    if (firstFrame) {
      firstFrame = false;
      if (!H.ctx.urlPlayers && H.state.count > 1) H.ctx.party.setPlayerCount(H.state.count);
    }
    pollPads();
    const frozen = paused || UI.panelOpen();
    if (!frozen) {
      runQueue();
      H.time += dt;
      updateClock(dt);
      updatePlayers(dt);
      Cr.updateCreatures(dt);
    } else queue.length = 0;
    Wd.updateWorld(frozen ? 0 : dt);
    for (const p of H.ctx.party.players) {
      const active = p.active && !frozen;
      p.hs.prompt = active ? findInteract(p) : null;
      p.hs.place = updateGhost(p);
      const sel = selItem(p.hs);
      const it = ITEMS[sel];
      const canClear = active && !p.hs.place && !(it && (it.crop || it.heal || sel === 'fertilizer'));
      const ct = canClear ? findClearTarget(p) : null;
      p.hs.chopHint = ct ? ct.label : null;
    }
    H.fx.update(dt);
    UI.updateUI(dt);
    autoSave();
  } catch (e) {
    console.error('[homestead] frame', e);
  }
}

window.PTHooks = {
  boot,
  frame,
  modal: () => UI.panelOpen(),
};
addEventListener('hs:action', (e) => {
  const { slot, act } = e.detail || {};
  if (!H.ready) return;
  if (act === 'panel') UI.openPanel(null, slot);
  else queue.push([slot, act]);
});
addEventListener('keydown', (e) => onKey(e, true), true);
addEventListener('keyup', (e) => onKey(e, false), true);
