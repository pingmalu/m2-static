"use strict";
// =====================================================================
//  机器人大战 · BattleBox 高仿真防弹钢笼竞技场与场地机关
//  参照真实 BattleBots "BattleBox" 赛场设计：
//   - 焊接厚钢板地面（含红/蓝发车方格、中央赛场徽记、真实金属粗糙度与焊缝凹凸贴图）
//   - 四周防弹 Lexan 聚碳酸酯高墙 + 立式工字钢立柱 + 顶部重型钢结构桁架灯阵
//   - 墙边旋转螺旋绞龙 (Screws) + 防撞钢裙板 + 深渊液压升降井 (The Pit)
//   - 地面弹出式高速切割圆锯 (Killsaws) + 角落气动粉碎重锤 (Pulverizers)
//   - 高压丙烷烈焰喷口 (Flame Jets) + 气动地板弹射板 + CPZ 重装巡场机器人
// =====================================================================

const ARENA = {
  pit: { x: -7, z: 7, r: 2.3, open: false, timer: -1, lid: 1 },
  buttons: [{ x: ARENA_HALF, z: 0, pressT: 0, nx: -1, nz: 0 }, { x: -ARENA_HALF, z: 0, pressT: 0, nx: 1, nz: 0 }],
  flipTile: { x: 7, z: -7, w: 2.6, d: 2.6, cd: 0, armT: -1, angle: 0, fireT: 0 },
  flames: [
    { x: 6.5, z: 6.5, w: 2.6, d: 2.6, phase: 0, on: false, tick: 0 },
    { x: -6.5, z: -6.5, w: 2.6, d: 2.6, phase: 3.3, on: false, tick: 0 },
  ],
  killsaws: [
    { x: 0, z: -4.8, w: 1.8, d: 1.1, up: 0, cd: 2.5, activeT: 0, hitCd: new Map() },
    { x: 0, z: 4.8, w: 1.8, d: 1.1, up: 0, cd: 5.2, activeT: 0, hitCd: new Map() },
  ],
  pulverizers: [
    { x: -10.6, z: 10.6, angY: Math.PI * 0.75, cd: 0, strikeT: 0, struck: false, armAng: 0 },
    { x: 10.6, z: -10.6, angY: -Math.PI * 0.25, cd: 0, strikeT: 0, struck: false, armAng: 0 },
  ],
  flamePeriod: 6.5, flameOn: 2.2,
  cpz: [{ x: 10, z: 10, size: 4.4 }, { x: -10, z: -10, size: 4.4 }],
  siren: 0,
  time: 0,
};

const SPAWNS = [
  { x: -5.5, z: 0, h: Math.PI / 2 }, { x: 5.5, z: 0, h: -Math.PI / 2 },
  { x: 0, z: -5.5, h: 0 }, { x: 0, z: 5.5, h: Math.PI },
];

function resetArena() {
  const A = ARENA;
  A.pit.open = false; A.pit.timer = -1; A.pit.lid = 1;
  PHYS.pit = A.pit;
  for (const b of A.buttons) b.pressT = 0;
  Object.assign(A.flipTile, { cd: 0, armT: -1, angle: 0, fireT: 0 });
  for (const f of A.flames) { f.on = false; f.tick = 0; }
  A.killsaws.forEach((ks, i) => { ks.up = 0; ks.cd = 2.5 + i * 2.8; ks.activeT = 0; ks.hitCd.clear(); });
  for (const pv of A.pulverizers) { pv.cd = 0; pv.strikeT = 0; pv.struck = false; pv.armAng = 0; }
  A.siren = 0; A.time = 0;
}

/** 每帧更新 BattleBox 场地危险机关 */
function updateArena(dt, robots) {
  const A = ARENA;
  A.time += dt;
  A.siren = Math.max(0, A.siren - dt);

  // 1. 深渊释放按钮
  for (const btn of A.buttons) {
    btn.pressT = Math.max(0, btn.pressT - dt);
    if (A.pit.open || A.pit.timer >= 0) continue;
    for (const r of robots) {
      if (r.out || !r.body.grounded) continue;
      if (dist2(r.body.x, r.body.z, btn.x, btn.z) < r.body.r + 0.95) {
        A.pit.timer = 3; A.siren = 3; btn.pressT = 0.5;
        sfx("button"); sfx("siren");
        say(`${r.name} 撞击触发了深渊液压阀！3 秒后深渊下沉！`, "#ff3b2f");
        fx("flash", btn.x + btn.nx, 1, btn.z, { color: "#ff3b2f", size: 1.6 });
        r.score.control += 3; r.score.aggression += 1;
        break;
      }
    }
  }
  if (A.pit.timer >= 0) {
    A.pit.timer -= dt;
    if (A.pit.timer < 0) {
      A.pit.open = true; sfx("pitOpen"); crowdCheer(0.32);
      say("深渊钢盖已降下！小心边缘！", "#ff3b2f");
      fx("shake", 0, 0, 0, { amount: 0.5 });
    }
  }
  A.pit.lid = approach(A.pit.lid, A.pit.open ? 0 : 1, dt * 0.62);

  // 2. 高压气动地板弹射板
  const ft = A.flipTile;
  ft.cd = Math.max(0, ft.cd - dt);
  if (ft.fireT > 0) {
    ft.fireT -= dt;
    ft.angle = ft.fireT > 0.5 ? easeOut(clamp((0.65 - ft.fireT) / 0.15, 0, 1)) * 1.12 : easeInOut(ft.fireT / 0.5) * 1.12;
  } else ft.angle = 0;
  if (ft.armT >= 0) {
    ft.armT -= dt;
    if (ft.armT < 0) {
      ft.fireT = 0.65; ft.cd = 7; sfx("flip"); sfx("clang");
      for (const r of robots) {
        if (r.out || !r.body.grounded || !inRect(r.body.x, r.body.z, ft)) continue;
        r.body.launch(6.0, rand(-85, 85), -155, rand(-7, 7), -5.5);
        r.body.av += rand(-5, 5);
        r.flipPending = Math.random() < 0.52;
        applyDamage(r, 5.5, null, "tile");
        fx("sparks", r.body.x, 0.35, r.body.z, { color: "#ffe082", n: 22, speed: 8 });
        fx("smoke", ft.x, 0.25, ft.z, { color: "#dce6f2", size: 1.2, n: 3 });
        fx("actioncam", r.body.x, 0.5, r.body.z, { slow: 0.35, dur: 1.0, big: true, robot: r });
        say(`地板气动弹射器将 ${r.name} 轰飞到了半空！`, "#ffd23f"); crowdCheer(0.32);
        if (r.padIndex >= 0) rumble(r.padIndex, 0.85, 0.6, 360);
      }
    }
  } else if (ft.cd <= 0) {
    for (const r of robots) {
      if (r.out || !r.body.grounded || !inRect(r.body.x, r.body.z, ft)) continue;
      ft.armT = 0.7; sfx("beep"); break;
    }
  }

  // 3. 高压丙烷烈焰喷口
  for (const f of A.flames) {
    const t = (A.time + f.phase) % A.flamePeriod;
    const on = t < A.flameOn;
    if (on && !f.on) sfx("flame");
    f.on = on;
    if (!on) continue;
    f.tick -= dt;
    if (f.tick <= 0) {
      f.tick = 0.055;
      fx("flame", f.x + rand(-0.85, 0.85), 0.18, f.z + rand(-0.85, 0.85), { size: rand(0.85, 1.45) });
      for (const r of robots) {
        if (r.out || !inRect(r.body.x, r.body.z, f) || r.body.y > 0.55) continue;
        applyDamage(r, 0.45, null, "flame");
        r.flameT = Math.max(r.flameT, 0.35);
      }
    }
  }

  // 4. BattleBox 地面升降圆锯 (Killsaws)
  for (const ks of A.killsaws) {
    for (const [k, v] of ks.hitCd) { if (v - dt <= 0) ks.hitCd.delete(k); else ks.hitCd.set(k, v - dt); }
    if (ks.activeT > 0) {
      ks.activeT -= dt;
      ks.up = approach(ks.up, 1, dt * 7.5);
      for (const r of robots) {
        if (r.out || !r.body.grounded || ks.hitCd.has(r)) continue;
        if (!inRect(r.body.x, r.body.z, ks)) continue;
        ks.hitCd.set(r, 0.65);
        const credit = r.lastHitBy && G.time - r.lastHitT < 3 ? r.lastHitBy : null;
        applyDamage(r, 4.8, credit, "saw");
        if (credit) credit.score.control += 2;
        r.body.launch(3.2, rand(-90, 90), rand(-90, 90), rand(-4, 4), -3);
        fx("sparks", ks.x, 0.25, ks.z, { color: "#ffe28a", n: 28, speed: 10 });
        sfx("spinHit");
        say(`地面弹出式圆锯 Killsaws 切中了 ${r.name} 的底盘！`, "#ffb84d");
        if (r.padIndex >= 0) rumble(r.padIndex, 0.7, 0.7, 200);
      }
    } else {
      ks.up = approach(ks.up, 0, dt * 4.5);
      ks.cd -= dt;
      if (ks.cd <= 0) {
        // 周期升起或有机器人经过时触发
        let near = false;
        for (const r of robots) if (!r.out && dist2(r.body.x, r.body.z, ks.x, ks.z) < 2.6) { near = true; break; }
        if (near || ks.cd < -3.5) {
          ks.activeT = 1.65; ks.cd = 6.2;
          sfx("saw");
          fx("sparks", ks.x, 0.12, ks.z, { color: "#ffd980", n: 8, speed: 5 });
        }
      }
    }
  }

  // 5. BattleBox 角落重型气动粉碎锤 (The Pulverizers)
  for (const pv of A.pulverizers) {
    pv.cd = Math.max(0, pv.cd - dt);
    if (pv.strikeT > 0) {
      pv.strikeT -= dt;
      const k = 1 - pv.strikeT / 0.55;
      pv.armAng = k < 0.28 ? easeOut(k / 0.28) * 1.42 : (1 - easeInOut((k - 0.28) / 0.72)) * 1.42;
      if (!pv.struck && pv.strikeT <= 0.38) {
        pv.struck = true;
        const hx = pv.x + Math.sin(pv.angY) * 1.45, hz = pv.z + Math.cos(pv.angY) * 1.45;
        let hitAny = false;
        for (const r of robots) {
          if (r.out || dist2(r.body.x, r.body.z, hx, hz) > r.body.r + 0.85) continue;
          hitAny = true;
          const credit = r.lastHitBy && G.time - r.lastHitT < 3 ? r.lastHitBy : null;
          applyDamage(r, 6.5, credit, "hammer");
          if (credit) credit.score.control += 2.5;
          r.body.jolt(6.0, rand(-4, 4));
          r.stunT = Math.max(r.stunT, 0.35);
          fx("sparks", r.body.x, 0.85, r.body.z, { color: "#ffe082", n: 28, speed: 9 });
          if (r.padIndex >= 0) rumble(r.padIndex, 0.85, 0.5, 240);
        }
        if (!hitAny) fx("sparks", hx, 0.08, hz, { color: "#ffd980", n: 12, speed: 5 });
        fx("shake", 0, 0, 0, { amount: hitAny ? 0.45 : 0.18 });
        sfx("hammer");
      }
    } else {
      pv.armAng = lerp(pv.armAng, 0, Math.min(1, dt * 8));
      if (pv.cd <= 0) {
        const hx = pv.x + Math.sin(pv.angY) * 1.45, hz = pv.z + Math.cos(pv.angY) * 1.45;
        for (const r of robots) {
          if (r.out || !r.body.grounded) continue;
          if (dist2(r.body.x, r.body.z, hx, hz) < r.body.r + 0.95) {
            pv.strikeT = 0.55; pv.struck = false; pv.cd = 2.6;
            sfx("swing");
            break;
          }
        }
      }
    }
  }
}

// =====================================================================
//  巡场重装机器人（House Robots）
// =====================================================================
const HOUSE_NAMES = ["判 官", "獠 牙"];
function createHouseRobot(i) {
  const c = ARENA.cpz[i];
  const h = {
    isHouse: true, name: HOUSE_NAMES[i], color: "#8a8f99", slot: -1, isAI: true, padIndex: -1, kbIndex: -1,
    body: new Body({ x: c.x, z: c.z, h: Math.atan2(-c.x, -c.z), r: 1.78, mass: 680, friction: 2.6, wedge: 0.90, frontZ: 1.62, frontR: 0.46 }),
    hp: 9999, maxHp: 9999, alive: true, out: false, inverted: false, srimechT: 0, stunT: 0, boostT: 0, flashT: 0, tauntT: 0,
    home: { x: c.x, z: c.z }, cpz: c, leash: 7.5, state: "idle", target: null, attackCd: 0, wanderT: 0, wander: { x: c.x, z: c.z },
    w: { clampTarget: null, hitCd: new Map(), drill: 0 },
    input: { throttle: 0, steer: 0, weapon: 0 }, score: { damage: 0, aggression: 0, control: 0 },
    mesh: null, parts: {},
  };
  h.body.owner = h;
  return h;
}

// =====================================================================
//  画布纹理工具与 BattleBox 焊接钢板地面 PBR 贴图
// =====================================================================
function makeCanvasTex(THREE, w, h, draw) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function hazardStripeTex(THREE) {
  const t = makeCanvasTex(THREE, 256, 64, (g, w, h) => {
    g.fillStyle = "#eab308"; g.fillRect(0, 0, w, h);
    g.fillStyle = "#14161a";
    for (let x = -h; x < w + h; x += 64) {
      g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 32, 0); g.lineTo(x + 32 - h, h); g.lineTo(x - h, h); g.closePath(); g.fill();
    }
    for (let i = 0; i < 80; i++) {
      g.fillStyle = `rgba(210,220,235,${rand(0.08, 0.3)})`;
      g.fillRect(rand(w), rand(h), rand(4, 22), rand(1, 3));
    }
  });
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

/** 螺旋绞龙黄黑斜纹贴图 */
function screwFlightTex(THREE) {
  const t = makeCanvasTex(THREE, 256, 256, (g, w, h) => {
    g.fillStyle = "#22262e"; g.fillRect(0, 0, w, h);
    g.fillStyle = "#eab308";
    for (let y = -w; y < h + w; y += 64) {
      g.beginPath(); g.moveTo(0, y); g.lineTo(w, y + w * 0.55); g.lineTo(w, y + w * 0.55 + 22); g.lineTo(0, y + 22); g.closePath(); g.fill();
    }
    for (let i = 0; i < 160; i++) {
      g.fillStyle = `rgba(220,230,245,${rand(0.12, 0.45)})`;
      g.fillRect(rand(w), rand(h), rand(4, 28), rand(1, 3));
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1, 5);
  return t;
}

/** BattleBox 重型焊接钢甲地面三通道贴图（颜色 + 粗糙度 + 凹凸焊缝与刀盘刻痕） */
function buildArenaFloorMaps(THREE) {
  // 三张材质贴图共用磨损轨迹，金属划痕、凹槽与反射高光对齐。
  const scratches = Array.from({length: 48}, () => {
    const x = rand(512), y = rand(512), a = rand(TAU), len = rand(6, 46);
    return [x, y, x + Math.cos(a)*len, y + Math.sin(a)*len];
  });
  function score(g, color, width) {
    g.strokeStyle = color; g.lineWidth = width; g.beginPath();
    for (const [x,y,u,v] of scratches) { g.moveTo(x,y); g.lineTo(u,v); }
    g.stroke();
  }
  const map = makeCanvasTex(THREE, 512, 512, (g, w, h) => {
    g.fillStyle = "#262a32"; g.fillRect(0, 0, w, h);
    // 轧制钢板表面金属云斑与油污磨损
    for (let i = 0; i < 1200; i++) {
      const v = randi(28, 66);
      g.fillStyle = `rgba(${v},${v + 3},${v + 8},${rand(0.06, 0.22)})`;
      g.fillRect(rand(w), rand(h), rand(6, 40), rand(4, 30));
    }
    // 2x2 分块厚钢板焊缝拼格
    g.strokeStyle = "#12151a"; g.lineWidth = 5;
    g.strokeRect(2, 2, w - 4, h - 4);
    g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w / 2, h); g.moveTo(0, h / 2); g.lineTo(w, h / 2); g.stroke();
    // 沉头地脚螺栓孔
    for (const ox of [0, w / 2]) for (const oy of [0, h / 2]) {
      for (const [bx, by] of [[22, 22], [w / 2 - 22, 22], [22, h / 2 - 22], [w / 2 - 22, h / 2 - 22]]) {
        g.fillStyle = "#14171d"; g.beginPath(); g.arc(ox + bx, oy + by, 5.2, 0, TAU); g.fill();
        g.fillStyle = "#6c7484"; g.beginPath(); g.arc(ox + bx - 0.8, oy + by - 0.8, 2.8, 0, TAU); g.fill();
      }
    }
    // 历届赛事遗留的刀盘切削亮银钢痕
    score(g, "rgba(195,208,226,0.21)", 1.1);
  });
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 8;

  const rough = makeDataCanvasTex(THREE, 512, 512, (g, w, h) => {
    g.fillStyle = "#767676"; g.fillRect(0, 0, w, h); // 钢地板粗糙度 ~0.46（既有高光反射又不刺眼）
    for (let i = 0; i < 500; i++) {
      const v = randi(102, 138);
      g.fillStyle = `rgba(${v},${v},${v},0.38)`; g.fillRect(rand(w), rand(h), rand(10, 48), rand(8, 36));
    }
    score(g, "#505050", 1.4);
  });

  const bump = makeDataCanvasTex(THREE, 512, 512, (g, w, h) => {
    g.fillStyle = "#888888"; g.fillRect(0, 0, w, h);
    g.strokeStyle = "#282828"; g.lineWidth = 6;
    g.strokeRect(2, 2, w - 4, h - 4);
    g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w / 2, h); g.moveTo(0, h / 2); g.lineTo(w, h / 2); g.stroke();
    score(g, "#545454", 1.3);
  });

  return { map, rough, bump };
}

/** 中央赛场磨损喷漆徽标贴图 */
function centerEmblemTex(THREE) {
  return makeCanvasTex(THREE, 512, 512, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    const cx = w / 2, cy = h / 2;
    g.strokeStyle = "rgba(235, 185, 35, 0.52)"; g.lineWidth = 14;
    g.beginPath(); g.arc(cx, cy, 224, 0, TAU); g.stroke();
    g.strokeStyle = "rgba(225, 42, 36, 0.55)"; g.lineWidth = 8;
    g.beginPath(); g.arc(cx, cy, 198, 0, TAU); g.stroke();
    g.textAlign = "center"; g.textBaseline = "middle";
    g.font = "900 72px Impact, 'Arial Black', sans-serif";
    g.fillStyle = "rgba(240, 244, 250, 0.42)";
    g.fillText("BATTLEBOX", cx, cy - 16);
    g.font = "bold 30px 'Segoe UI', 'Microsoft YaHei', sans-serif";
    g.fillStyle = "rgba(255, 205, 55, 0.45)";
    g.fillText("HEAVYWEIGHT COMBAT ARENA", cx, cy + 40);
    // 真实漆面剥落刮擦消隐
    g.globalCompositeOperation = "destination-out";
    for (let i = 0; i < 180; i++) {
      g.fillStyle = `rgba(0,0,0,${rand(0.2, 0.75)})`;
      g.save(); g.translate(rand(w), rand(h)); g.rotate(rand(TAU));
      g.fillRect(0, 0, rand(8, 55), rand(1.5, 5)); g.restore();
    }
    g.globalCompositeOperation = "source-over";
  });
}

function bannerTex(THREE, text, sub) {
  return makeCanvasTex(THREE, 1024, 256, (g, w, h) => {
    const grd = g.createLinearGradient(0, 0, w, 0);
    grd.addColorStop(0, "#12151d"); grd.addColorStop(0.5, "#1f2533"); grd.addColorStop(1, "#12151d");
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
    g.fillStyle = "#e5141c"; g.fillRect(0, 0, w, 14);
    g.fillStyle = "#eab308"; g.fillRect(0, h - 12, w, 12);
    g.textAlign = "center"; g.textBaseline = "middle";
    g.font = "900 108px Impact, 'Arial Black', sans-serif"; g.fillStyle = "#f4f7fc"; g.fillText(text, w / 2, h / 2 - 26);
    g.font = "bold 46px 'Microsoft YaHei', sans-serif"; g.fillStyle = "#ffd23f"; g.fillText(sub, w / 2, h / 2 + 68);
  });
}

/** 构建高仿真 BattleBox 封闭防弹钢笼竞技场 */
function buildArena(THREE, scene) {
  robotMaterials(THREE, "#8a8f99");
  const A = ARENA_HALF;
  const V = { lights: [], flames: [], screws: [], killsaws: [], pulverizers: [], crowd: null, crowdPhase: null };

  // 1. 重型焊接钢甲地面（带深渊圆井开孔）
  const floorMaps = buildArenaFloorMaps(THREE);
  floorMaps.map.repeat.set(1 / 4, 1 / 4);
  floorMaps.rough.repeat.set(1 / 4, 1 / 4);
  floorMaps.bump.repeat.set(1 / 4, 1 / 4);

  const shape = new THREE.Shape();
  shape.moveTo(-A, -A); shape.lineTo(A, -A); shape.lineTo(A, A); shape.lineTo(-A, A); shape.closePath();
  const hole = new THREE.Path(); hole.absarc(ARENA.pit.x, -ARENA.pit.z, ARENA.pit.r, 0, TAU, true); shape.holes.push(hole);
  const floorGeo = new THREE.ShapeGeometry(shape, 48);
  const floorMat = new THREE.MeshStandardMaterial({
    map: floorMaps.map, roughnessMap: floorMaps.rough, bumpMap: floorMaps.bump, bumpScale: 0.012,
    metalness: 0.70, roughness: 0.66, envMapIntensity: 1.15,
  });
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);

  // BattleBots 标志性红方发车区 (Red Square) / 蓝方发车区 (Blue Square) + 中央磨损漆标
  for (const [sx, hex] of [[-5.5, 0xd92323], [5.5, 0x1e6fe8]]) {
    const sq = new THREE.Mesh(
      new THREE.PlaneGeometry(3.2, 3.2),
      new THREE.MeshStandardMaterial({ color: hex, transparent: true, opacity: 0.34, roughness: 0.6, metalness: 0.3, depthWrite: false })
    );
    sq.rotation.x = -Math.PI / 2; sq.position.set(sx, 0.008, 0); scene.add(sq);
    const border = new THREE.Mesh(new THREE.RingGeometry(0.92, 1.0, 4), new THREE.MeshBasicMaterial({ color: hex, transparent: true, opacity: 0.72, depthWrite: false }));
    border.rotation.x = -Math.PI / 2; border.rotation.z = Math.PI / 4;
    border.position.set(sx, 0.009, 0); border.scale.setScalar(1.65 * Math.SQRT2); scene.add(border);
  }
  const emblem = new THREE.Mesh(
    new THREE.PlaneGeometry(6.8, 6.8),
    new THREE.MeshBasicMaterial({ map: centerEmblemTex(THREE), transparent: true, depthWrite: false })
  );
  emblem.rotation.x = -Math.PI / 2; emblem.position.set(0, 0.007, 0); scene.add(emblem);

  // 2. 深渊液压升降井 (The Pit)
  const pitWall = new THREE.Mesh(new THREE.CylinderGeometry(ARENA.pit.r, ARENA.pit.r, 8, 40, 1, true), RW_MAT.dark);
  pitWall.material = RW_MAT.dark.clone(); pitWall.material.side = THREE.BackSide;
  pitWall.position.set(ARENA.pit.x, -4, ARENA.pit.z); scene.add(pitWall);
  const pitGlow = new THREE.Mesh(new THREE.CircleGeometry(ARENA.pit.r, 40), new THREE.MeshBasicMaterial({ color: 0x6a0e0a }));
  pitGlow.rotation.x = -Math.PI / 2; pitGlow.position.set(ARENA.pit.x, -7.9, ARENA.pit.z); scene.add(pitGlow); V.pitGlow = pitGlow;

  const lid = new THREE.Mesh(new THREE.CylinderGeometry(ARENA.pit.r - 0.03, ARENA.pit.r - 0.03, 0.24, 40), floorMat);
  lid.position.set(ARENA.pit.x, -0.12, ARENA.pit.z); lid.receiveShadow = true; scene.add(lid); V.lid = lid;
  const pitRing = new THREE.Mesh(new THREE.RingGeometry(ARENA.pit.r, ARENA.pit.r + 0.36, 40), RW_MAT.hazard);
  pitRing.rotation.x = -Math.PI / 2; pitRing.position.set(ARENA.pit.x, 0.011, ARENA.pit.z); scene.add(pitRing);

  // 3. BattleBox 重型钢裙防撞墙 + 防弹 Lexan 聚碳酸酯透明安全笼 + 工字钢立柱 + 顶部钢结构灯架
  const perspexMat = new THREE.MeshPhysicalMaterial({
    color: 0xc2e2ff, transparent: true, opacity: 0.12, roughness: 0.05, metalness: 0.05,
    clearcoat: 0.9, envMapIntensity: 1.25, side: THREE.DoubleSide, depthWrite: false,
  });
  const frameMat = RW_MAT.dark;
  const WT = 0.52, WH = 1.05, GLASS_H = 4.6;
  V.screens = [];
  V.roof = new THREE.Group();
  scene.add(V.roof);

  for (let i = 0; i < 4; i++) {
    const horiz = i < 2, s = i % 2 ? 1 : -1;
    // 下部厚 AR500 防撞踢脚钢墙 + 顶部黄黑警示冠梁
    const wall = new THREE.Mesh(new THREE.BoxGeometry(horiz ? 2 * A + 2 * WT : WT, WH, horiz ? WT : 2 * A), RW_MAT.ar500);
    wall.position.set(horiz ? 0 : s * (A + WT / 2), WH / 2, horiz ? s * (A + WT / 2) : 0);
    wall.castShadow = true; wall.receiveShadow = true; scene.add(wall);

    const cap = new THREE.Mesh(new THREE.BoxGeometry(horiz ? 2 * A + 2 * WT : WT + 0.04, 0.14, horiz ? WT + 0.04 : 2 * A), RW_MAT.hazard);
    cap.position.set(wall.position.x, WH + 0.07, wall.position.z); scene.add(cap);

    const screen = new THREE.Group();
    scene.add(screen);
    V.screens.push({ screen, axis: horiz ? "z" : "x", sign: s });
    // 防弹 Lexan 聚碳酸酯幕墙 + 竖向钢立梃 (Mullions)
    const glass = new THREE.Mesh(new THREE.BoxGeometry(horiz ? 2 * A + 2 * WT : 0.05, GLASS_H, horiz ? 0.05 : 2 * A), perspexMat);
    glass.position.set(wall.position.x, WH + 0.14 + GLASS_H / 2, wall.position.z); screen.add(glass);

    for (let m = -2; m <= 2; m++) {
      const mul = new THREE.Mesh(new THREE.BoxGeometry(horiz ? 0.14 : 0.22, GLASS_H, horiz ? 0.22 : 0.14), frameMat);
      mul.position.set(horiz ? m * 4.0 : wall.position.x, WH + 0.14 + GLASS_H / 2, horiz ? wall.position.z : m * 4.0);
      screen.add(mul);
    }

    // 墙顶重型箱型钢横梁
    const topBeam = new THREE.Mesh(new THREE.BoxGeometry(horiz ? 2 * A + 2 * WT + 0.4 : 0.38, 0.34, horiz ? 0.38 : 2 * A + 0.4), frameMat);
    topBeam.position.set(wall.position.x, WH + 0.14 + GLASS_H + 0.17, wall.position.z); screen.add(topBeam);
  }

  // 四角重型工字钢塔柱 + 旋转频闪警报灯
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.54, 15.5, 0.54), frameMat);
    post.position.set(sx * (A + WT / 2), 7.75, sz * (A + WT / 2)); scene.add(post);
    V.screens.push({ screen: post, axis: "x", sign: sx, corner: sz });
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.24, 0.34, 14), new THREE.MeshBasicMaterial({ color: 0xff2020 }));
    lamp.position.set(sx * (A + WT / 2), WH + GLASS_H + 0.65, sz * (A + WT / 2)); scene.add(lamp); V.lights.push(lamp);
  }

  // 4. BattleBox 标志性墙边旋转螺旋绞龙 (Wall Hazard Screws) + 破甲尖齿带
  const screwMat = new THREE.MeshStandardMaterial({
    map: screwFlightTex(THREE), roughness: 0.34, metalness: 0.88, envMapIntensity: 1.35,
  });
  const screwGeo = new THREE.CylinderGeometry(0.20, 0.20, 6.2, 20);
  for (let i = 0; i < 4; i++) {
    const horiz = i < 2, s = i % 2 ? 1 : -1;
    for (const off of [-5.2, 5.2]) {
      const sc = new THREE.Mesh(screwGeo, screwMat);
      if (horiz) {
        sc.rotation.z = Math.PI / 2;
        sc.position.set(off, 0.36, s * (A - 0.16));
      } else {
        sc.rotation.x = Math.PI / 2;
        sc.position.set(s * (A - 0.16), 0.36, off);
      }
      sc.castShadow = true; scene.add(sc);
      V.screws.push({ mesh: sc, horiz, dir: s * (off > 0 ? 1 : -1) });
    }
  }

  // 5. 地面弹出式高速切割圆锯槽 (Killsaws)
  for (const ks of ARENA.killsaws) {
    const plate = new THREE.Mesh(new THREE.BoxGeometry(ks.w + 0.24, 0.025, ks.d + 0.24), RW_MAT.ar500);
    plate.position.set(ks.x, 0.012, ks.z); plate.receiveShadow = true; scene.add(plate);
    const sawsGrp = new THREE.Group();
    sawsGrp.position.set(ks.x, -0.36, ks.z);
    const blades = [];
    for (const sx of [-0.42, 0.42]) {
      const slot = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.032, ks.d * 0.86), new THREE.MeshBasicMaterial({ color: 0x050608 }));
      slot.position.set(ks.x + sx, 0.016, ks.z); scene.add(slot);
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.035, 24), RW_MAT.blade);
      disc.rotation.z = Math.PI / 2; disc.position.x = sx; disc.castShadow = true;
      sawsGrp.add(disc); blades.push(disc);
    }
    scene.add(sawsGrp);
    V.killsaws.push({ grp: sawsGrp, blades, ks });
  }

  // 6. 角落重型气动粉碎重锤 (The Pulverizers)
  for (const pv of ARENA.pulverizers) {
    const base = new THREE.Group();
    base.position.set(pv.x, 0, pv.z);
    base.rotation.y = pv.angY;
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.42, 0.95, 14), RW_MAT.ar500);
    ped.position.y = 0.48; ped.castShadow = true; base.add(ped);
    const arm = new THREE.Group();
    arm.position.set(0, 0.92, 0);
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.10, 1.55, 0.12), RW_MAT.steel);
    shaft.position.y = 0.75; shaft.castShadow = true; arm.add(shaft);
    const mallet = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.72, 16), RW_MAT.hazard);
    mallet.rotation.x = Math.PI / 2; mallet.position.set(0, 1.52, 0.12); mallet.castShadow = true; arm.add(mallet);
    for (const sz of [-0.36, 0.36]) {
      const face = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.29, 0.06, 16), RW_MAT.blade);
      face.rotation.x = Math.PI / 2; face.position.set(0, 1.52, 0.12 + sz); arm.add(face);
    }
    base.add(arm); scene.add(base);
    V.pulverizers.push({ arm, pv });
  }

  // 7. 深渊释放按钮 + 地板气动弹射器 + 丙烷火焰格栅 + CPZ
  V.buttons = [];
  for (const b of ARENA.buttons) {
    const g = new THREE.Group(); g.position.set(b.x - b.nx * 0.2, 0.65, b.z);
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.62, 0.92), RW_MAT.hazard); g.add(box);
    const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.28, 18), new THREE.MeshStandardMaterial({ color: 0xff2020, emissive: 0x660000, roughness: 0.32, metalness: 0.4 }));
    btn.rotation.z = Math.PI / 2; btn.position.set(b.nx * 0.34, 0, 0); g.add(btn);
    scene.add(g); V.buttons.push({ g, btn, nx: b.nx });
  }

  const ft = ARENA.flipTile;
  const tileG = new THREE.Group(); tileG.position.set(ft.x, 0.004, ft.z - ft.d / 2);
  const tileGeo = new THREE.BoxGeometry(ft.w, 0.018, ft.d); tileGeo.translate(0, 0.009, ft.d / 2);
  const tileMat = new THREE.MeshStandardMaterial({
    color: 0xa8b2c0, map: RW_MAT.cncMap, roughnessMap: RW_MAT.cncRough,
    roughness: 0.28, metalness: 0.92, emissive: 0xff2818, emissiveIntensity: 0, envMapIntensity: 1.4,
  });
  const tile = new THREE.Mesh(tileGeo, tileMat); tile.castShadow = true; tile.receiveShadow = true; tileG.add(tile);
  scene.add(tileG); V.tile = tileG; V.tileMat = tileMat;
  const tileFrame = new THREE.Mesh(new THREE.RingGeometry(0.88, 1, 4), RW_MAT.hazard);
  tileFrame.rotation.x = -Math.PI / 2; tileFrame.rotation.z = Math.PI / 4;
  tileFrame.position.set(ft.x, 0.010, ft.z); tileFrame.scale.setScalar((ft.w / 2 + 0.28) * Math.SQRT2); scene.add(tileFrame);

  for (const f of ARENA.flames) {
    const grate = new THREE.Mesh(new THREE.BoxGeometry(f.w, 0.014, f.d), RW_MAT.dark);
    grate.position.set(f.x, 0.007, f.z); grate.receiveShadow = true; scene.add(grate);
    for (let i = 0; i < 6; i++) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(f.w, 0.012, 0.10), RW_MAT.ar500);
      bar.position.set(f.x, 0.012, f.z - f.d / 2 + 0.24 + i * (f.d - 0.48) / 5); scene.add(bar);
    }
    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 0.016, 12), RW_MAT.copper);
    nozzle.position.set(f.x, 0.008, f.z); scene.add(nozzle);
    const light = new THREE.PointLight(0xff7a1a, 0, 10, 1.8); light.position.set(f.x, 1.5, f.z); scene.add(light);
    V.flames.push({ light, f });
  }

  for (const c of ARENA.cpz) {
    const cpz = new THREE.Mesh(new THREE.PlaneGeometry(c.size, c.size), new THREE.MeshBasicMaterial({ color: 0xff2020, transparent: true, opacity: 0.13, depthWrite: false }));
    cpz.rotation.x = -Math.PI / 2; cpz.position.set(c.x, 0.011, c.z); scene.add(cpz);
    const border = new THREE.Mesh(new THREE.RingGeometry(0.92, 1, 4), RW_MAT.hazard);
    border.rotation.x = -Math.PI / 2; border.rotation.z = Math.PI / 4;
    border.position.set(c.x, 0.012, c.z); border.scale.setScalar(c.size / 2 * Math.SQRT2); scene.add(border);
  }

  // 8. 四周看台观众席 + 赛场顶部重型钢桁架与软光灯箱 (BattleBox Overhead Lighting Rig)
  const standMat = new THREE.MeshStandardMaterial({ color: 0x1b1e26, roughness: 0.88, metalness: 0.3 });
  const ROWS = 4, PER = 36, D0 = A + 3.4, CN = 4 * ROWS * PER;
  const torsoGeo = new THREE.CylinderGeometry(0.225, 0.165, 0.56, 8); torsoGeo.translate(0, 0.78, 0);
  const legsGeo = new THREE.BoxGeometry(0.36, 0.5, 0.24); legsGeo.translate(0, 0.25, 0);
  const headGeo = new THREE.SphereGeometry(0.15, 8, 6); headGeo.translate(0, 1.22, 0);
  const armGeo = new THREE.CylinderGeometry(0.066, 0.045, 0.5, 6); armGeo.translate(0, -0.22, 0);
  const crowdMat = new THREE.MeshLambertMaterial({ color: 0x626c82 });
  const mkCrowd = geo => { const im = new THREE.InstancedMesh(geo, crowdMat, CN); im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.frustumCulled = false; scene.add(im); return im; };
  const torsoIM = mkCrowd(torsoGeo), legsIM = mkCrowd(legsGeo), headIM = mkCrowd(headGeo), armLIM = mkCrowd(armGeo), armRIM = mkCrowd(armGeo);
  const phases = new Float32Array(CN), basePos = new Float32Array(CN * 3), facing = new Float32Array(CN), hScale = new Float32Array(CN), enth = new Float32Array(CN);
  let ci = 0;
  const col = new THREE.Color(), dummy = new THREE.Object3D();
  for (let side = 0; side < 4; side++) {
    for (let row = 0; row < ROWS; row++) {
      const dist = D0 + row * 1.35, y = 0.7 + row * 0.92;
      const step = new THREE.Mesh(new THREE.BoxGeometry(side < 2 ? 2 * A + 10 : 1.35, y, side < 2 ? 1.35 : 2 * A + 10), standMat);
      const s = side % 2 ? 1 : -1;
      step.position.set(side < 2 ? 0 : s * dist, y / 2, side < 2 ? s * dist : 0); step.receiveShadow = true; scene.add(step);
      for (let k = 0; k < PER; k++) {
        const t = -A - 4 + k * ((2 * A + 8) / (PER - 1)) + rand(-0.2, 0.2);
        const px = side < 2 ? t : s * dist, pz = side < 2 ? s * dist : t;
        basePos[ci * 3] = px; basePos[ci * 3 + 1] = y; basePos[ci * 3 + 2] = pz;
        facing[ci] = Math.atan2(-px, -pz) + rand(-0.35, 0.35);
        hScale[ci] = rand(0.85, 1.15); phases[ci] = Math.random() * TAU; enth[ci] = Math.random();
        dummy.position.set(px, y, pz); dummy.rotation.set(0, facing[ci], 0); dummy.scale.set(1, hScale[ci], 1); dummy.updateMatrix();
        torsoIM.setMatrixAt(ci, dummy.matrix); legsIM.setMatrixAt(ci, dummy.matrix); headIM.setMatrixAt(ci, dummy.matrix);
        col.setHSL(Math.random(), rand(0.25, 0.6), rand(0.2, 0.48)); torsoIM.setColorAt(ci, col);
        col.multiplyScalar(0.8); armLIM.setColorAt(ci, col); armRIM.setColorAt(ci, col);
        col.setHSL(rand(0.55, 0.7), 0.25, rand(0.12, 0.26)); legsIM.setColorAt(ci, col);
        col.setHSL(rand(0.06, 0.1), rand(0.3, 0.55), rand(0.35, 0.7)); headIM.setColorAt(ci, col);
        for (const [im, sgn] of [[armLIM, -1], [armRIM, 1]]) {
          dummy.position.set(px + sgn * 0.26 * Math.cos(facing[ci]), y + 1.0 * hScale[ci], pz - sgn * 0.26 * Math.sin(facing[ci]));
          dummy.rotation.set(0, facing[ci], sgn * 0.12, "YXZ"); dummy.scale.set(1, hScale[ci], 1); dummy.updateMatrix();
          im.setMatrixAt(ci, dummy.matrix);
        }
        ci++;
      }
    }
  }
  V.crowd = { torsoIM, legsIM, headIM, armLIM, armRIM };
  V.crowdPhase = phases; V.crowdBase = basePos; V.crowdFacing = facing; V.crowdH = hScale; V.crowdEnth = enth; V.crowdN = ci;

  // 赛场四面巨型转播灯箱横幅
  const bannerMat = new THREE.MeshBasicMaterial({ map: bannerTex(THREE, "BATTLEBOX", "重 量 级 格 斗 机 器 人 锦 标 赛") });
  for (let side = 0; side < 4; side++) {
    const s = side % 2 ? 1 : -1, dist = D0 + ROWS * 1.35 + 0.9;
    const banner = new THREE.Mesh(new THREE.PlaneGeometry(2 * A + 6, 4.0), bannerMat);
    banner.position.set(side < 2 ? 0 : s * dist, 6.8, side < 2 ? s * dist : 0);
    banner.rotation.y = side < 2 ? (s > 0 ? Math.PI : 0) : (s > 0 ? -Math.PI / 2 : Math.PI / 2);
    scene.add(banner);
  }

  // 顶部十字钢结构灯桥与聚光追光灯阵
  for (const rotY of [0, Math.PI / 2]) {
    for (const off of [-6.5, 6.5]) {
      const gBeam = new THREE.Mesh(new THREE.BoxGeometry(2 * A + 2, 0.45, 0.45), frameMat);
      gBeam.position.set(rotY ? off : 0, 15.6, rotY ? 0 : off);
      gBeam.rotation.y = rotY; V.roof.add(gBeam);
    }
  }
  const softboxMat = new THREE.MeshBasicMaterial({ color: 0xfff8eb });
  for (const sx of [-5.5, 5.5]) for (const sz of [-5.5, 5.5]) {
    const sb = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.18, 1.4), softboxMat);
    sb.position.set(sx, 15.3, sz); V.roof.add(sb);
  }

  V.spots = [];
  const spotColors = [0xfff6e8, 0xffdfb0, 0xb8d8ff, 0xffffff];
  for (let i = 0; i < 4; i++) {
    const ang = i * Math.PI / 2 + Math.PI / 4;
    const sp = new THREE.SpotLight(spotColors[i], 135, 62, 0.34, 0.52, 1.55);
    sp.position.set(Math.cos(ang) * (A + 1.5), 16.2, Math.sin(ang) * (A + 1.5));
    const tgt = new THREE.Object3D(); scene.add(tgt); sp.target = tgt; scene.add(sp);
    const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.46, 0.82, 12), RW_MAT.steel);
    housing.position.copy(sp.position); scene.add(housing);
    V.spots.push({ sp, tgt, ang, housing });
  }
  return V;
}

/** 构建高仿真重装巡场机器人模型（680kg 级工业重坦：AR500 黑钢装甲 + 六轮防脱圈毂 + 液压巨钳 + 钛钢破甲钻） */
function buildHouseRobotMesh(THREE, h) {
  const root = new THREE.Group(), tilt = new THREE.Group(); root.add(tilt);
  const parts = h.parts = { tilt, wheels: [], wedgelets: [] };
  robotMaterials(THREE, "#8a8f99");
  const mat = RW_MAT.ar500.clone();

  const R = h.body.r, w = R * 1.02, d = R * 1.28, chH = 0.78, chY = 0.14;
  const topY = chY + chH + 0.04;
  const chassis = wedgeChassis(THREE, w, d, chH, mat, 0.30, 0.14);
  chassis.position.y = chY; tilt.add(chassis); parts.chassis = chassis;

  addWheels(THREE, tilt, w, d, 0.40, parts, 6, { tireW: 0.28 });
  addPianoWedgelets(THREE, tilt, 4, w * 0.88, d * 0.48, 0.36, parts);

  // 两侧超厚 CNC 护轮装甲裙板 + 顶部冲孔散热网
  const vent = new THREE.Mesh(new THREE.BoxGeometry(w * 0.64, 0.05, d * 0.32), RW_MAT.vent);
  vent.position.set(0, topY + 0.02, -d * 0.26); tilt.add(vent);
  for (const sx of [-1, 1]) {
    const sidePlate = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.44, d * 0.86), RW_MAT.gunmetal);
    sidePlate.position.set(sx * (w / 2 + 0.36), 0.38, 0); sidePlate.castShadow = true; tilt.add(sidePlate);
    const ex = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.095, 0.72, 12), RW_MAT.steel);
    ex.position.set(sx * w * 0.34, topY + 0.30, -d * 0.40); ex.rotation.x = 0.20; ex.castShadow = true; tilt.add(ex);
  }

  // 双液压重型锯齿控场钳（前伸支架托出底盘，防咬合穿模）
  for (const sx of [-1, 1]) {
    const jawBracket = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.18), RW_MAT.steel);
    jawBracket.position.set(sx * w * 0.32, 0.38, d * 0.45); tilt.add(jawBracket);
  }
  const jaws = buildJaws(THREE, parts, w * 0.64, R * 0.46, RW_MAT.blade);
  jaws.position.set(0, 0.38, d * 0.57); tilt.add(jaws);

  // 顶部装甲炮塔 + 螺旋破甲钻头 + 红外激光目镜 + 警示频闪灯桥
  const turretBase = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.66, 0.26, 16), RW_MAT.gunmetal);
  turretBase.position.set(0, topY + 0.13, -d * 0.04); turretBase.castShadow = true; tilt.add(turretBase);
  const turretCap = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.34, 0.88), mat);
  turretCap.position.set(0, topY + 0.40, -d * 0.04); turretCap.castShadow = true; tilt.add(turretCap);

  const drill = new THREE.Group(); drill.position.set(0, topY + 0.40, d * 0.36);
  const drillCone = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.82, 12), RW_MAT.blade);
  drillCone.rotation.x = Math.PI / 2; drillCone.position.z = 0.41; drillCone.castShadow = true; drill.add(drillCone);
  for (let i = 0; i < 4; i++) {
    const fl = new THREE.Mesh(new THREE.TorusGeometry(0.19 - i * 0.04, 0.026, 8, 16), RW_MAT.brass);
    fl.position.z = 0.12 + i * 0.18; drill.add(fl);
  }
  tilt.add(drill); parts.drill = drill;

  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.09, 0.06), new THREE.MeshBasicMaterial({ color: 0xff2418 }));
  visor.position.set(0, topY + 0.46, -d * 0.04 + 0.45); tilt.add(visor);
  const beaconBar = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.11, 0.16), new THREE.MeshBasicMaterial({ color: 0xff3b2f }));
  beaconBar.position.set(0, topY + 0.63, -d * 0.16); tilt.add(beaconBar); parts.beacon = beaconBar;

  h.mesh = root; h.bodyMat = mat;
  cacheFloorShapes(THREE, h);
  return root;
}

function poseHouseRobot(h, dt) {
  const b = h.body, p = h.parts;
  if (!h.mesh) return;
  h.mesh.position.set(b.x, b.y, b.z);
  h.mesh.rotation.y = b.h;
  for (const wh of p.wheels) {
    const vSide = wh.userData.side < 0 ? b.wheelL : b.wheelR;
    wh.rotation.x += (vSide * dt) / 0.40;
  }
  p.drill.rotation.z += dt * (h.state === "chase" ? 24 : 3.8);
  if (p.beacon) {
    const fl = h.state === "chase" ? (Math.sin(performance.now() * 0.026) > 0 ? 1.4 : 0.15) : 0.35;
    p.beacon.material.color.setRGB(fl, fl * 0.18, fl * 0.08);
  }
  const open = h.state === "chase" ? (h.attackCd > 0.6 ? 0.04 : 0.48) : 0.28;
  p.jawL.rotation.y = lerp(p.jawL.rotation.y, -open, Math.min(1, dt * 9));
  p.jawR.rotation.y = lerp(p.jawR.rotation.y, open, Math.min(1, dt * 9));
  const stunShake = h.stunT > 0 ? Math.sin(h.stunT * 40) * 0.03 : 0;
  p.tilt.rotation.set(b.pitch, 0, b.roll + stunShake);
  p.tilt.position.y = 0;
  resolveFloor(h);
  h.bodyMat.emissive.setRGB(h.flashT > 0 ? 0.55 : 0, h.flashT > 0 ? 0.45 : 0, h.flashT > 0 ? 0.35 : 0);
  h.flashT = Math.max(0, h.flashT - dt);
}

/** 每帧驱动 BattleBox 竞技场机关与灯光动画 */
function animateArena(THREE, V, dt, time) {
  const A = ARENA;
  V.lid.position.y = -0.12 - (1 - A.pit.lid) * 7.6;
  V.pitGlow.material.color.setRGB(0.38 + Math.sin(time * 3) * 0.12, 0.05, 0.04);

  const blink = A.siren > 0 ? (Math.sin(time * 18) > 0 ? 1.4 : 0.08) : (A.pit.open ? 0.55 + Math.sin(time * 4) * 0.3 : 0.14);
  for (const l of V.lights) l.material.color.setRGB(blink, blink * 0.1, blink * 0.08);

  V.buttons.forEach((bv, i) => {
    const b = A.buttons[i];
    bv.btn.position.x = bv.nx * (0.34 - (b.pressT > 0 ? 0.18 : 0));
    bv.btn.material.emissive.setRGB(b.pressT > 0 || A.siren > 0 ? 1.1 : 0.35, 0, 0);
  });

  V.tile.rotation.x = -A.flipTile.angle;
  V.tileMat.emissiveIntensity = A.flipTile.armT >= 0 ? (Math.sin(time * 30) > 0 ? 0.85 : 0) : 0;

  for (const fl of V.flames) fl.light.intensity = fl.f.on ? 48 + Math.random() * 34 : 0;

  // 墙边螺旋绞龙持续高速旋转
  for (const sc of V.screws) {
    if (sc.horiz) sc.mesh.rotation.x += dt * 4.5 * sc.dir;
    else sc.mesh.rotation.z += dt * 4.5 * sc.dir;
  }

  // 地面 Killsaws 升降与锯片飞旋
  for (const kv of V.killsaws) {
    kv.grp.position.y = -0.38 + kv.ks.up * 0.52;
    const spin = kv.ks.up > 0.05 ? 42 : 4;
    for (const bl of kv.blades) bl.rotation.x += dt * spin;
  }

  // 角落气动粉碎锤摆动
  for (const pv of V.pulverizers) {
    pv.arm.rotation.x = pv.pv.armAng;
  }

  // 顶部追光扫掠
  V.spots.forEach((s, i) => {
    const a = time * (0.24 + i * 0.07) + s.ang;
    s.tgt.position.set(Math.cos(a) * 6.2, 0, Math.sin(a * 1.3) * 6.2);
    s.housing.lookAt(s.tgt.position);
  });

  // 观众席动画（分帧 1/3 更新，零卡顿）
  const C = V.crowd, n = V.crowdN;
  const dummy = animateArena._dummy || (animateArena._dummy = new THREE.Object3D());
  const excite = crowdLevel;
  const start = (animateArena._k = ((animateArena._k || 0) + 1) % 3);
  for (let i = start; i < n; i += 3) {
    const px = V.crowdBase[i * 3], py = V.crowdBase[i * 3 + 1], pz = V.crowdBase[i * 3 + 2];
    const ph = V.crowdPhase[i], hs = V.crowdH[i], fa = V.crowdFacing[i], en = V.crowdEnth[i];
    const hop = Math.max(0, Math.sin(time * (3.5 + excite * 4) + ph)) * (0.03 + 0.22 * excite * (0.4 + en));
    const sway = Math.sin(time * 1.8 + ph) * 0.05 * (0.3 + excite);
    dummy.position.set(px, py + hop, pz);
    dummy.rotation.set(0, fa, sway, "YXZ"); dummy.scale.set(1, hs, 1); dummy.updateMatrix();
    C.torsoIM.setMatrixAt(i, dummy.matrix); C.legsIM.setMatrixAt(i, dummy.matrix); C.headIM.setMatrixAt(i, dummy.matrix);
    const raise = clamp(excite * 1.6 - en * 0.55, 0, 1) * (2.3 + Math.sin(time * 7 + ph * 3) * 0.35);
    const wave = Math.sin(time * 6 + ph * 2) * 0.35 * clamp(raise, 0, 1);
    for (const [im, sgn] of [[C.armLIM, -1], [C.armRIM, 1]]) {
      dummy.position.set(px + sgn * 0.26 * Math.cos(fa), py + hop + 1.0 * hs, pz - sgn * 0.26 * Math.sin(fa));
      dummy.rotation.set(-raise, fa, sgn * (0.12 + wave), "YXZ"); dummy.updateMatrix();
      im.setMatrixAt(i, dummy.matrix);
    }
  }
  C.torsoIM.instanceMatrix.needsUpdate = true; C.legsIM.instanceMatrix.needsUpdate = true; C.headIM.instanceMatrix.needsUpdate = true;
  C.armLIM.instanceMatrix.needsUpdate = true; C.armRIM.instanceMatrix.needsUpdate = true;
}
