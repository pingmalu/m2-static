// 折纸家园 · 生灵：收养的宠物/家畜、入侵的丧尸与幽灵、投射物、职业战斗
import { H, TAU, clamp, dist, geo, foldAt, toast, chime, rumble, markDirty, inv, bus, randInt, facing } from './hs-core.js?v=2';
import { SPECIES, speciesOf, CLASSES, ITEMS, CABIN, DIFFICULTY, NAME } from './hs-data.js?v=2';
import * as K from './hs-kit.js?v=2';
import { clearFor, dynClear, home, structs, damageStruct, spawnDrop, lights, insideHome, houseContaining, boostCrop, boostTree, MASK } from './hs-world.js?v=2';

let T = null;

// ======================= 动物 =======================
export const animals = new Map(); // uid → 运行时

const FOOD_ORDER = ['berry', 'carrot', 'egg', 'milk', 'pumpkin', 'treat', 'soup', 'pie'];

export function capacity() {
  const pethouses = H.state.structs.filter((s) => s.t === 'pethouse').length;
  return CABIN[H.state.home.level].cap + pethouses * 4;
}

function spawnAnimalRuntime(d) {
  const spr = new K.AnimalSprite(d.sp, d.art);
  const a = { d, spr, ph: Math.random() * 3, face: 1, t: 0, goal: null, goalT: 0, stuck: 0, cd: 0, rage: 0, hit: 0, idle: 'stand', idleT: 0, giftT: 120 + Math.random() * 120 };
  H.root.add(spr.mesh);
  spr.mesh.position.set(d.x, geo.heightAt(d.x, d.z), d.z);
  animals.set(d.uid, a);
  return a;
}

export function restoreAnimals() {
  for (const d of H.state.animals) {
    // 跟随的动物放回主人身边，在家的放回院子
    if (d.mode === 'follow') {
      const p = H.ctx.party.players[d.owner] || H.ctx.party.primary;
      const q = H.ctx.party.primary;
      const o = p.active ? p : q;
      d.x = o.position.x + (Math.random() - 0.5) * 0.6;
      d.z = o.position.z + 0.3 + Math.random() * 0.3;
    }
    spawnAnimalRuntime(d);
  }
}

export function wildNear(x, z, r = 0.6) {
  const A = H.ctx.animals;
  if (!A || !A.list) return null;
  let best = null, bd = r;
  for (const w of A.list()) {
    if (!w.shown || w.comp) continue;
    const d = dist(w.x, w.z, x, z);
    if (d < bd) {
      bd = d;
      best = w;
    }
  }
  return best;
}

function bestFood() {
  for (const k of FOOD_ORDER) if (inv.count(k) > 0) return k;
  return null;
}

export function adoptCost(id, ps) {
  const sp = speciesOf(id);
  if (ps && ps.cls === 'ranger') return 0;
  return sp.adopt | 0;
}

export function adopt(w, p) {
  const ps = p.hs;
  if (H.state.animals.length >= capacity()) {
    toast(`🏠 家里住满啦（上限 ${capacity()}）——扩建小木屋或盖宠物屋`);
    return false;
  }
  const cost = adoptCost(w.id, ps);
  if (cost > 0) {
    const f = bestFood();
    if (!f) {
      toast(`需要 ${cost} 份食物才能收养${speciesOf(w.id).name}（浆果/胡萝卜…）`);
      return false;
    }
    inv.use(f, 1);
  }
  const got = H.ctx.animals.claim(w.slot);
  if (!got) return false;
  const sp = speciesOf(got.id);
  const d = { uid: `a${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`, sp: got.id, art: got.art, mode: 'follow', owner: p.slot, x: got.x, z: got.z, hp: sp.hp, hunger: 75, prodAt: Date.now() + 60000, key: got.key };
  H.state.animals.push(d);
  H.state.claimed.push(got.key);
  const a = spawnAnimalRuntime(d);
  a.hop = 0.4;
  H.fx.burst(got.x, 0.2, got.z, ['#ffd1dc', '#fff2c0', '#ff9db5'], 14, 0.7);
  chime('stamp');
  rumble(p.slot, 0.2, 0.4, 120);
  const verb = sp.role === 'pet' ? '会一直跟着你' : sp.role === 'guard' ? '会保护你不被怪物欺负' : '可以带回家养起来';
  toast(`💕 收养了${sp.name}！它${verb}`);
  if (got.id === 'cat') bus.emit('goal', 'adopt');
  bus.emit('animals', null);
  markDirty();
  return true;
}

export function animalNear(x, z, r = 0.5) {
  let best = null, bd = r;
  for (const a of animals.values()) {
    const d = dist(a.d.x, a.d.z, x, z);
    if (d < bd) {
      bd = d;
      best = a;
    }
  }
  return best;
}

export function feedAnimal(a, food = null) {
  const f = food || bestFood();
  if (!f || !ITEMS[f] || !ITEMS[f].feed) return false;
  if (!inv.use(f, 1)) return false;
  a.d.hunger = clamp(a.d.hunger + ITEMS[f].feed, 0, 100);
  a.d.hp = Math.min(speciesOf(a.d.sp).hp, a.d.hp + 2);
  a.hop = 0.35;
  H.fx.burst(a.d.x, 0.25, a.d.z, ['#ff9db5', '#ffd1dc'], 6, 0.5);
  chime('scrap');
  bus.emit('animals', null);
  markDirty();
  return true;
}

export function setAnimalMode(a, mode, ownerSlot = 0) {
  if (mode === 'home') {
    H.fx.burst(a.d.x, 0.2, a.d.z, ['#f3e6cc', '#c9935a'], 8, 0.6);
    const y = home.yard;
    a.d.x = y.x + (Math.random() - 0.5) * 1.2;
    a.d.z = y.z + (Math.random() - 0.5) * 0.8;
    a.goal = null;
    toast(`🏡 ${speciesOf(a.d.sp).name}回家啦，记得常回来喂它`);
  } else {
    a.d.owner = ownerSlot;
    toast(`🐾 ${speciesOf(a.d.sp).name}跟着 P${ownerSlot + 1} 出发啦`);
  }
  a.d.mode = mode;
  bus.emit('animals', null);
  markDirty();
}

export function healAnimals(x, z, r, amt) {
  for (const a of animals.values()) {
    if (dist(a.d.x, a.d.z, x, z) > r) continue;
    a.d.hp = Math.min(speciesOf(a.d.sp).hp, a.d.hp + amt);
    H.fx.burst(a.d.x, 0.25, a.d.z, ['#9be07a', '#e9ffd8'], 4, 0.4);
  }
}

function dmgAnimal(a, dmg) {
  a.d.hp -= dmg;
  a.hit = 0.25;
  H.fx.burst(a.d.x, 0.2, a.d.z, ['#ff6b6b', '#ffffff'], 5, 0.6);
  if (a.d.hp <= 0) {
    a.d.hp = Math.ceil(speciesOf(a.d.sp).hp / 2);
    toast(`😿 ${speciesOf(a.d.sp).name}受了伤，逃回家里休息了`);
    setAnimalMode(a, 'home');
  }
  markDirty();
}

function eatFromTrough(a) {
  if ((H.state.trough | 0) <= 0) return false;
  // 一次最多吃 5 份，给其他动物留点
  const take = Math.min(H.state.trough, 5, Math.ceil((100 - a.d.hunger) / 10));
  H.state.trough -= take;
  a.d.hunger = clamp(a.d.hunger + take * 10, 0, 100);
  a.hop = 0.3;
  markDirty();
  return true;
}

function stepMove(a, kind, tx, tz, speed, dt) {
  const d = a.d;
  let dx = tx - d.x, dz = tz - d.z;
  const L = Math.hypot(dx, dz);
  if (L < 1e-4) return 0;
  dx /= L;
  dz /= L;
  const step = Math.min(L, speed * dt);
  for (const ang of [0, 0.7, -0.7, 1.4, -1.4]) {
    const c = Math.cos(ang), s = Math.sin(ang);
    const nx = d.x + (dx * c - dz * s) * step, nz = d.z + (dx * s + dz * c) * step;
    if (clearFor(kind, nx, nz) > 0.02 || clearFor(kind, nx, nz) >= clearFor(kind, d.x, d.z)) {
      d.x = nx;
      d.z = nz;
      return step;
    }
  }
  return 0;
}

function nearestMonster(x, z, r) {
  let best = null, bd = r;
  for (const m of monsters) {
    if (m.dying) continue;
    const d = dist(m.x, m.z, x, z);
    if (d < bd) {
      bd = d;
      best = m;
    }
  }
  return best;
}

function updateAnimals(dt) {
  const now = Date.now();
  const night = H.ctx.daynight.night;
  const party = H.ctx.party;
  let followIdx = 0;
  for (const a of animals.values()) {
    const d = a.d;
    const sp = speciesOf(d.sp);
    a.t += dt;
    a.cd = Math.max(0, a.cd - dt);
    a.rage = Math.max(0, a.rage - dt);
    a.hit = Math.max(0, a.hit - dt);
    d.hunger = Math.max(0, d.hunger - dt * (d.mode === 'home' ? 100 / 900 : 100 / 1500));
    let tx = d.x, tz = d.z, speed = sp.speed;
    const guard = sp.role === 'guard' || a.rage > 0;
    let foe = null;
    if (d.mode === 'follow') {
      let o = party.players[d.owner];
      if (!o || !o.active) o = party.primary;
      const ox = o.position.x, oz = o.position.z;
      const [fx, fz] = facing(o);
      const k = followIdx++;
      const side = (k % 2 ? 1 : -1) * (0.22 + Math.floor(k / 2) * 0.16);
      tx = ox - fx * (0.34 + Math.floor(k / 2) * 0.12) + fz * side;
      tz = oz - fz * (0.34 + Math.floor(k / 2) * 0.12) - fx * side;
      const od = dist(d.x, d.z, ox, oz);
      if (od > 6.5 || (a.stuck > 1.6 && od > 1.2)) {
        H.fx.burst(d.x, 0.2, d.z, ['#f3e6cc'], 5, 0.5);
        d.x = tx;
        d.z = tz;
        a.stuck = 0;
        a.hop = 0.3;
      }
      if (od > 1.3) speed *= 2.4;
      else if (dist(d.x, d.z, tx, tz) < 0.18) {
        tx = d.x;
        tz = d.z;
      }
      if (guard) foe = nearestMonster(d.x, d.z, 3.2) || nearestMonster(ox, oz, 2.6);
      // 小猫偶尔叼来小礼物
      if (d.sp === 'cat') {
        a.giftT -= dt;
        if (a.giftT <= 0) {
          a.giftT = 150 + Math.random() * 120;
          const gift = ['shell', 'seed', 'berry', 'fiber', 'berry_seed'][randInt(0, 4)];
          spawnDrop(gift, 1, d.x + 0.12, d.z + 0.12);
          toast(`🐱 小猫给你叼来了${NAME(gift)}`);
        }
      }
    } else {
      const y = home.yard;
      if (guard) foe = nearestMonster(d.x, d.z, 3) || nearestMonster(y.x, y.z, 3.5);
      if (!foe) {
        if (d.hunger < 55 && H.state.trough > 0) {
          a.goal = [home.trough.x + (Math.random() - 0.5) * 0.3, home.trough.z + 0.1];
          if (dist(d.x, d.z, a.goal[0], a.goal[1]) < 0.3) eatFromTrough(a);
        } else if (!a.goal || a.goalT <= 0 || dist(d.x, d.z, a.goal[0], a.goal[1]) < 0.12) {
          a.goalT = 4 + Math.random() * 6;
          const ang = Math.random() * TAU, r = Math.random() * y.r;
          a.goal = Math.random() < 0.45 ? [d.x, d.z] : [y.x + Math.cos(ang) * r, y.z + Math.sin(ang) * r * 0.7];
        }
        a.goalT -= dt;
        [tx, tz] = a.goal;
        if (dist(d.x, d.z, y.x, y.z) > 6) {
          d.x = y.x;
          d.z = y.z;
        }
      }
      // 吃饱了的家畜定期产出
      if (sp.produce && d.hunger > 35 && now >= (d.prodAt || 0)) {
        d.prodAt = now + sp.every * 1000 * (0.8 + Math.random() * 0.4);
        spawnDrop(sp.produce, 1, d.x + (Math.random() - 0.5) * 0.2, d.z + 0.1);
        if (Math.random() < 0.5) toast(`${ITEMS[sp.produce].icon} ${sp.name}产出了${NAME(sp.produce)}`);
      }
    }
    if (foe) {
      tx = foe.x;
      tz = foe.z;
      speed = sp.speed * 2.2 * (a.rage > 0 ? 1.5 : 1);
      if (dist(d.x, d.z, foe.x, foe.z) < 0.28 && a.cd <= 0) {
        a.cd = 0.9;
        a.hop = 0.25;
        hurtMonster(foe, (sp.dmg || 0.8) * (a.rage > 0 ? 2 : 1), d.x, d.z, 'pet');
      }
    }
    const moved = stepMove(a, 'animal', tx, tz, speed * (d.hunger < 15 ? 0.7 : 1), dt);
    const wanted = dist(d.x, d.z, tx, tz) > 0.05;
    a.stuck = wanted && moved < speed * dt * 0.2 ? a.stuck + dt : 0;
    if (moved > 0) {
      const vx = tx - d.x;
      if (Math.abs(vx) > 0.02) a.face = vx > 0 ? 1 : -1;
      a.ph += moved / 0.08;
    }
    // 姿势
    const set = a.spr.set;
    let fr = null;
    if (moved > 1e-4 && set) fr = set.walk[Math.floor(a.ph) & 1];
    else if (set) {
      a.idleT -= dt;
      if (a.idleT <= 0) {
        a.idleT = 3 + Math.random() * 5;
        a.idleFr = night && set.sleep ? set.sleep : set.idle[Math.floor(Math.random() * set.idle.length)] || set.stand;
      }
      fr = a.idleFr || set.stand;
    }
    a.spr.pose(fr, a.face);
    a.hop = Math.max(0, (a.hop || 0) - dt);
    const lift = (moved > 1e-4 ? Math.abs(Math.sin(a.ph * Math.PI)) * 0.015 : 0) + Math.sin((a.hop || 0) * 9) * (a.hop || 0) * 0.3;
    const m = a.spr.mesh;
    m.position.set(d.x, geo.heightAt(d.x, d.z) + Math.max(0, lift), d.z);
    const f = foldAt(d.x, d.z);
    m.visible = f > 0.05;
    const hs = a.hit > 0 ? 1 + Math.sin(a.hit * 40) * 0.12 : 1;
    m.scale.set(hs, Math.max(0.001, f) * hs, hs);
  }
}

// ======================= 怪物 =======================
export const monsters = [];
let waveNight = false;
let trickleT = 10;

function spawnMonster(kind, x, z, raid) {
  const g = new T.Group();
  const m = { kind, x, z, hp: kind === 'zombie' ? 6 : 4, max: kind === 'zombie' ? 6 : 4, g, t: Math.random() * 6, cd: 0.6, raid, kx: 0, kz: 0, hit: 0, chew: 0, spawnT: 0, dying: 0 };
  if (kind === 'zombie') {
    g.add(K.mesh(K.zombieGeo()));
    m.armL = K.mesh(K.zombieArmGeo());
    m.armR = K.mesh(K.zombieArmGeo());
    m.armL.position.set(-0.1, 0.33, 0.012);
    m.armR.position.set(0.1, 0.33, 0.012);
    m.armL.rotation.y = Math.PI;
    g.add(m.armL, m.armR);
  } else {
    const gm = new T.Mesh(K.ghostGeo(), K.ghostMat());
    gm.renderOrder = 4;
    g.add(gm);
  }
  g.position.set(x, geo.heightAt(x, z), z);
  g.scale.setScalar(0.01);
  H.root.add(g);
  monsters.push(m);
  H.fx.burst(x, 0.15, z, kind === 'zombie' ? ['#5e7c6a', '#3b4a33'] : ['#eef3ff', '#9fb4ff'], 10, 0.6);
  return m;
}

function findSpawn(cx, cz, rMin, rMax) {
  const players = H.ctx.party.activePlayers;
  for (let k = 0; k < 14; k++) {
    const a = Math.random() * TAU, r = rMin + Math.random() * (rMax - rMin);
    const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
    if (H.ctx.world.surfaceAt(x, z) !== 'grass' || geo.origClear(x, z) < 0.15) continue;
    if (houseContaining(x, z)) continue;
    if (players.some((p) => dist(p.position.x, p.position.z, x, z) < 3.4)) continue;
    return [x, z];
  }
  return null;
}

export function clearMonsters() {
  for (const m of monsters) H.root.remove(m.g);
  monsters.length = 0;
}

function wave() {
  const mul = DIFFICULTY[H.state.difficulty].mul;
  if (!mul) return;
  const party = H.ctx.party;
  const st = H.state.home;
  const atHome = party.activePlayers.some((p) => dist(p.position.x, p.position.z, st.x, st.z) < 9);
  const hasHomeAnimals = H.state.animals.some((a) => a.mode === 'home');
  const n = Math.round((2 + Math.min(6, H.state.day)) * mul);
  const raidHome = atHome || hasHomeAnimals;
  const c = raidHome ? home.yard : party.centroid;
  let made = 0;
  for (let k = 0; k < n; k++) {
    const pos = findSpawn(c.x, c.z, 5, 7.5);
    if (!pos) continue;
    spawnMonster(Math.random() < 0.5 ? 'zombie' : 'ghost', pos[0], pos[1], raidHome);
    made++;
  }
  if (made) toast(raidHome ? `⚠️ 夜幕降临，${made} 只幽灵和丧尸正朝小木屋袭来！` : `⚠️ 夜幕降临，附近出现了 ${made} 只怪物！`, 3200);
}

function monsterTarget(m) {
  const aggro = m.kind === 'zombie' ? 4.2 : 5.2;
  let best = null, bd = aggro;
  for (const p of H.ctx.party.activePlayers) {
    if (!p.hs || p.hs.inv > 0) continue;
    if (insideHome(p.position.x, p.position.z) && !insideHome(m.x, m.z) && m.kind === 'ghost') continue;
    const d = dist(p.position.x, p.position.z, m.x, m.z);
    if (d < bd) {
      bd = d;
      best = { kind: 'player', p, x: p.position.x, z: p.position.z };
    }
  }
  for (const a of animals.values()) {
    const d = dist(a.d.x, a.d.z, m.x, m.z);
    if (d < bd) {
      bd = d;
      best = { kind: 'animal', a, x: a.d.x, z: a.d.z };
    }
  }
  return best;
}

function updateMonsters(dt) {
  const mul = DIFFICULTY[H.state.difficulty].mul;
  const night = H.ctx.daynight.night;
  if (!mul && monsters.length) clearMonsters();
  if (night && !waveNight) {
    waveNight = true;
    wave();
  } else if (!night) waveNight = false;
  if (night && mul) {
    trickleT -= dt * mul;
    if (trickleT <= 0) {
      trickleT = 24;
      if (monsters.length < 3 + 5 * mul) {
        const c = H.ctx.party.centroid;
        const pos = findSpawn(c.x, c.z, 5.5, 7.5);
        if (pos) spawnMonster(Math.random() < 0.55 ? 'ghost' : 'zombie', pos[0], pos[1], false);
      }
    }
  }
  const ls = lights();
  const cam = H.ctx.camera.position;
  for (let k = monsters.length - 1; k >= 0; k--) {
    const m = monsters[k];
    m.t += dt;
    m.cd = Math.max(0, m.cd - dt);
    m.hit = Math.max(0, m.hit - dt);
    m.spawnT = Math.min(1, m.spawnT + dt * 2);
    if (!night && !m.dying) {
      // 天亮了：在阳光下化为纸屑
      m.hp -= dt * 1.5;
      if (m.hp <= 0) killMonster(m, false);
    }
    if (m.dying) {
      m.dying += dt;
      m.g.scale.setScalar(Math.max(0.001, 1 - m.dying * 3));
      m.g.rotation.z = m.dying * 6;
      if (m.dying > 0.33) {
        H.root.remove(m.g);
        monsters.splice(k, 1);
      }
      continue;
    }
    const tgt = monsterTarget(m);
    let tx, tz;
    if (tgt) {
      tx = tgt.x;
      tz = tgt.z;
    } else if (m.raid) {
      tx = home.yard.x;
      tz = home.yard.z;
    } else {
      const c = H.ctx.party.centroid;
      tx = c.x;
      tz = c.z;
    }
    let dx = tx - m.x, dz = tz - m.z;
    const L = Math.hypot(dx, dz) || 1;
    dx /= L;
    dz /= L;
    // 怕光：幽灵躲火把和篝火，丧尸只怕篝火
    for (const l of ls) {
      const r = m.kind === 'ghost' ? l.r : l.campfire ? l.r * 0.75 : 0;
      const d = dist(m.x, m.z, l.x, l.z);
      if (r && d < r) {
        const w = (1 - d / r) * 2.5;
        dx += ((m.x - l.x) / (d || 1)) * w;
        dz += ((m.z - l.z) / (d || 1)) * w;
      }
    }
    // 卡住时绕行：沿一侧偏转一阵子
    if (m.detourT > 0) {
      m.detourT -= dt;
      const a = m.detour * 1.4, ca = Math.cos(a), sa = Math.sin(a);
      [dx, dz] = [dx * ca - dz * sa, dx * sa + dz * ca];
    }
    const L2 = Math.hypot(dx, dz) || 1;
    dx /= L2;
    dz /= L2;
    const ox = m.x, oz = m.z;
    const speed = (m.kind === 'zombie' ? 0.42 : 0.55) * (0.85 + 0.15 * mul);
    const step = speed * dt * (tgt && L < 0.22 ? 0 : 1);
    let moved = false;
    const out = {};
    if (step > 0) {
      for (const ang of [0, 0.6, -0.6, 1.2, -1.2, 1.9, -1.9]) {
        const c = Math.cos(ang), s = Math.sin(ang);
        const nx = m.x + (dx * c - dz * s) * step, nz = m.z + (dx * s + dz * c) * step;
        if (clearFor(m.kind, nx, nz) > 0.06) {
          m.x = nx;
          m.z = nz;
          moved = true;
          break;
        }
      }
      if (!moved) {
        // 被围栏挡住就啃围栏（只啃贴脸的那段）
        const dd = dynClear(m.x + dx * 0.12, m.z + dz * 0.12, 0, m.kind === 'zombie' ? MASK.M : MASK.G, out);
        m.chew -= dt;
        if (dd < 0.1 && out.o && out.o.ref && out.o.ref.d && m.chew <= 0) {
          m.chew = 1.2;
          damageStruct(out.o.ref, 1);
        }
      }
    }
    if (step > 0) {
      m.stuck = dist(ox, oz, m.x, m.z) < step * 0.3 ? (m.stuck || 0) + dt : Math.max(0, (m.stuck || 0) - dt);
      if (m.stuck > 1.2 && !(m.detourT > 0)) {
        m.detour = Math.random() < 0.5 ? 1 : -1;
        m.detourT = 1.6;
        m.stuck = 0;
        m.stuckSum = (m.stuckSum || 0) + 1;
        if (m.stuckSum > 6) {
          // 实在过不去：换个地方重新冒出来
          const pos = findSpawn(tx, tz, 2.5, 4.5);
          if (pos) {
            H.fx.burst(m.x, 0.2, m.z, ['#4a4f5a', '#9fb4ff'], 6, 0.5);
            m.x = pos[0];
            m.z = pos[1];
            m.spawnT = 0;
          }
          m.stuckSum = 0;
        }
      }
    }
    // 离所有人太远的游荡怪物直接消失
    if (!m.raid && !H.ctx.party.activePlayers.some((p) => dist(p.position.x, p.position.z, m.x, m.z) < 14)) {
      H.root.remove(m.g);
      monsters.splice(k, 1);
      continue;
    }
    // 击退
    if (Math.abs(m.kx) + Math.abs(m.kz) > 0.01) {
      const nx = m.x + m.kx * dt, nz = m.z + m.kz * dt;
      if (clearFor(m.kind, nx, nz) > 0.03) {
        m.x = nx;
        m.z = nz;
      }
      m.kx *= Math.exp(-dt * 8);
      m.kz *= Math.exp(-dt * 8);
    }
    if (tgt && dist(m.x, m.z, tgt.x, tgt.z) < 0.27 && m.cd <= 0) {
      m.cd = 1.1;
      const dmg = 1 * (mul > 1 ? 1.5 : 1);
      if (tgt.kind === 'player') bus.emit('hurtPlayer', { slot: tgt.p.slot, dmg, kind: m.kind, x: m.x, z: m.z });
      else dmgAnimal(tgt.a, dmg);
    }
    const g = m.g;
    const y = geo.heightAt(m.x, m.z) + (m.kind === 'ghost' ? 0.06 + Math.sin(m.t * 3) * 0.03 : 0);
    g.position.set(m.x, y, m.z);
    g.rotation.y = Math.atan2(cam.x - m.x, cam.z - m.z);
    if (m.kind === 'zombie') {
      g.rotation.z = Math.sin(m.t * 5) * 0.06;
      m.armL.rotation.z = Math.sin(m.t * 4) * 0.25 - 0.2;
      m.armR.rotation.z = Math.sin(m.t * 4 + 1.5) * 0.25 + 0.2;
    }
    const f = foldAt(m.x, m.z);
    g.visible = f > 0.05;
    const hs = m.hit > 0 ? 1 + Math.sin(m.hit * 40) * 0.15 : 1;
    const s = m.spawnT * hs;
    g.scale.set(s, s * Math.max(0.001, f), s);
  }
}

export function hurtMonster(m, dmg, fx, fz, src) {
  if (m.dying) return;
  m.hp -= dmg;
  m.hit = 0.25;
  const L = dist(m.x, m.z, fx, fz) || 1;
  m.kx = ((m.x - fx) / L) * 1.6;
  m.kz = ((m.z - fz) / L) * 1.6;
  H.fx.burst(m.x, 0.3, m.z, m.kind === 'zombie' ? ['#8fbf7a', '#5e7c6a', '#ffffff'] : ['#eef3ff', '#9fb4ff', '#ffffff'], 6, 0.7);
  bus.emit('dmgText', { x: m.x, z: m.z, y: 0.55, text: `-${Math.round(dmg * 10) / 10}`, color: '#ffd166' });
  if (m.hp <= 0) killMonster(m, true);
}

function killMonster(m, loot) {
  m.dying = 0.001;
  H.fx.burst(m.x, 0.3, m.z, m.kind === 'zombie' ? ['#8fbf7a', '#5e7c6a', '#4a4f5a'] : ['#eef3ff', '#c7d4ff', '#ffffff'], 18, 1);
  if (!loot) return;
  chime('stamp');
  H.state.stats.kills = (H.state.stats.kills | 0) + 1;
  const drop = (item, chance, n = 1) => Math.random() < chance && spawnDrop(item, n, m.x + (Math.random() - 0.5) * 0.25, m.z + (Math.random() - 0.5) * 0.25);
  if (m.kind === 'zombie') {
    drop('bone', 0.6);
    drop('pumpkin_seed', 0.12);
    drop('seed', 0.2);
  } else {
    drop('ecto', 0.7, randInt(1, 2));
    drop('shell', 0.1);
  }
  markDirty();
}

// ======================= 投射物 =======================
const projs = [];
function shoot(kind, p, x, z, dirx, dirz, dmg, range, target) {
  const mesh = K.mesh(K.projGeo(kind), kind === 'bolt' ? K.mat.glow : K.mat.paper, false);
  mesh.position.set(x, 0.32, z);
  H.root.add(mesh);
  const speed = kind === 'arrow' ? 6 : kind === 'bolt' ? 4 : 3.6;
  projs.push({ kind, mesh, x, z, vx: dirx * speed, vz: dirz * speed, speed, dmg, life: range / speed + 0.1, target, src: p.slot, t: 0 });
}
function updateProjs(dt) {
  const cam = H.ctx.camera.position;
  for (let k = projs.length - 1; k >= 0; k--) {
    const q = projs[k];
    q.t += dt;
    q.life -= dt;
    if (q.target && !q.target.dying && q.kind !== 'arrow') {
      let dx = q.target.x - q.x, dz = q.target.z - q.z;
      const L = Math.hypot(dx, dz) || 1;
      const turn = Math.min(1, dt * 8);
      q.vx += ((dx / L) * q.speed - q.vx) * turn;
      q.vz += ((dz / L) * q.speed - q.vz) * turn;
    }
    q.x += q.vx * dt;
    q.z += q.vz * dt;
    let hit = null;
    for (const m of monsters) if (!m.dying && dist(m.x, m.z, q.x, q.z) < 0.2) hit = m;
    if (hit) {
      const mul = q.kind === 'bolt' && hit.kind === 'ghost' ? 2 : 1;
      hurtMonster(hit, q.dmg * mul, q.x - q.vx * 0.05, q.z - q.vz * 0.05, q.kind);
    }
    if (hit || q.life <= 0) {
      H.root.remove(q.mesh);
      projs.splice(k, 1);
      if (!hit && q.kind === 'bolt') H.fx.burst(q.x, 0.3, q.z, ['#ffe58a'], 4, 0.4);
      continue;
    }
    const m = q.mesh;
    m.position.set(q.x, geo.heightAt(q.x, q.z) + 0.3 + (q.kind === 'note' ? Math.sin(q.t * 14) * 0.04 : 0), q.z);
    if (q.kind === 'arrow') m.rotation.y = Math.atan2(-q.vz, q.vx);
    else m.rotation.y = Math.atan2(cam.x - q.x, cam.z - q.z) + (q.kind === 'bolt' ? q.t * 8 : 0);
  }
}

// ======================= 职业战斗 =======================
function weaponBonus(cls) {
  let b = 0;
  if (inv.count('spear')) b = Math.max(b, 2);
  if (inv.count('axe')) b = Math.max(b, 1);
  if (cls === 'mage' && inv.count('staff')) b = 4;
  else if (inv.count('staff') && cls !== 'woodsman') b = Math.max(b, 2);
  return b;
}

export function monstersNear(x, z, r) {
  return monsters.filter((m) => !m.dying && dist(m.x, m.z, x, z) < r);
}

function aimTarget(p, range) {
  const [fx, fz] = facing(p);
  let best = null, score = -1e9;
  for (const m of monsters) {
    if (m.dying) continue;
    const dx = m.x - p.position.x, dz = m.z - p.position.z;
    const d = Math.hypot(dx, dz);
    if (d > range) continue;
    const dot = (dx * fx + dz * fz) / (d || 1);
    const s = dot * 2 - d / range;
    if (s > score) {
      score = s;
      best = m;
    }
  }
  return best;
}

export function attack(p) {
  const ps = p.hs;
  if (ps.atkCd > 0) return false;
  const C = CLASSES[ps.cls];
  ps.atkCd = C.cd;
  ps.swingDur = 0.3;
  ps.swing = 0.3;
  ps.swingKind = C.atk === 'melee' ? 'chop' : 'sweep';
  ps.swingTool = C.atk === 'melee' ? 'axe' : null;
  const [fx, fz] = facing(p);
  const x = p.position.x, z = p.position.z;
  const dmg = C.dmg + weaponBonus(ps.cls);
  if (C.atk === 'melee') {
    const reach = C.range + (inv.count('spear') ? 0.18 : 0);
    H.fx.slash(x + fx * 0.25, 0.25, z + fz * 0.25, Math.atan2(fx, fz), '#fff6dc', reach * 1.3);
    let n = 0;
    for (const m of monsters) {
      if (m.dying) continue;
      const dx = m.x - x, dz = m.z - z, d = Math.hypot(dx, dz);
      if (d < reach && (dx * fx + dz * fz) / (d || 1) > 0.1) {
        hurtMonster(m, dmg, x, z, 'melee');
        n++;
      }
    }
    if (n) rumble(p.slot, 0.3, 0.5, 90);
    return true;
  }
  const tgt = aimTarget(p, C.range);
  let dx = fx, dz = fz;
  if (tgt) {
    dx = tgt.x - x;
    dz = tgt.z - z;
    const L = Math.hypot(dx, dz) || 1;
    dx /= L;
    dz /= L;
  }
  shoot(C.atk, p, x + dx * 0.15, z + dz * 0.15, dx, dz, dmg, C.range, tgt);
  return true;
}

export function skill(p) {
  const ps = p.hs;
  if (ps.skillCd > 0) {
    toast(`${CLASSES[ps.cls].skill.name}冷却中（${Math.ceil(ps.skillCd)} 秒）`, 1200);
    return false;
  }
  const C = CLASSES[ps.cls];
  ps.skillCd = C.skill.cd;
  const x = p.position.x, z = p.position.z;
  p.hop();
  rumble(p.slot, 0.4, 0.6, 160);
  chime('lantern');
  if (ps.cls === 'woodsman') {
    H.fx.ring(x, z, 1.0, '#fff2c0', 0.4);
    for (let k = 0; k < 4; k++) H.fx.slash(x, 0.22, z, (k / 4) * TAU, '#fff6dc', 1.2);
    for (const m of monstersNear(x, z, 1.0)) hurtMonster(m, 3 + weaponBonus(ps.cls), x, z, 'skill');
  } else if (ps.cls === 'mage') {
    H.fx.ring(x, z, 1.9, '#ffe58a', 0.6);
    H.fx.burst(x, 0.4, z, ['#ffe58a', '#9fb4ff', '#ffffff'], 24, 1.3);
    for (const m of monstersNear(x, z, 1.9)) hurtMonster(m, (m.kind === 'ghost' ? 6 : 3) + (inv.count('staff') ? 2 : 0), x, z, 'skill');
  } else if (ps.cls === 'ranger') {
    H.fx.ring(x, z, 4, '#b8e986', 0.7);
    let n = 0;
    for (const a of animals.values()) {
      if (dist(a.d.x, a.d.z, x, z) > 4) continue;
      a.d.hp = speciesOf(a.d.sp).hp;
      a.rage = 10;
      a.hop = 0.4;
      n++;
    }
    const w = wildNear(x, z, 2.2);
    if (w && adopt(w, p)) n++;
    toast(n ? `📯 驯兽号令：${n} 只动物士气高涨！` : '📯 附近没有动物响应号令');
  } else {
    H.fx.ring(x, z, 2.5, '#9be07a', 0.7);
    for (const q of H.ctx.party.activePlayers) {
      if (dist(q.position.x, q.position.z, x, z) > 2.5 || !q.hs) continue;
      q.hs.hp = Math.min(q.hs.max, q.hs.hp + 4);
      H.fx.burst(q.position.x, 0.4, q.position.z, ['#9be07a', '#e9ffd8'], 8, 0.6);
    }
    healAnimals(x, z, 2.5, 4);
    let grown = 0;
    for (const s of structs) {
      if (dist(s.d.x, s.d.z, x, z) > 2.5) continue;
      if (s.d.t === 'farmland' && boostCrop(s, 1)) grown++;
      if (s.d.t === 'ptree' && boostTree(s, 90)) grown++;
    }
    toast(`🎵 治愈之歌${grown ? `，${grown} 处作物长高了` : ''}`);
  }
  markDirty();
  return true;
}

// ======================= 生命周期 =======================
export function initCreatures() {
  T = H.T;
}

export function updateCreatures(dt) {
  updateAnimals(dt);
  updateMonsters(dt);
  updateProjs(dt);
}

export function resetCreaturesRuntime() {
  for (const a of animals.values()) {
    H.root.remove(a.spr.mesh);
    a.spr.dispose();
  }
  animals.clear();
  clearMonsters();
  for (const q of projs) H.root.remove(q.mesh);
  projs.length = 0;
}

export function removeAnimalRuntime(uid) {
  const a = animals.get(uid);
  if (!a) return;
  H.root.remove(a.spr.mesh);
  a.spr.dispose();
  animals.delete(uid);
}
