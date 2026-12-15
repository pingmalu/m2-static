"use strict";
// =====================================================================
//  霓虹母舰 · 平面 2D 霓虹深空自动战斗核心引擎（高帧率多通道霓虹光束）
// =====================================================================
window.StarfleetEngine = (function () {
  const Data = window.StarfleetData;
  const Neon = window.StarfleetNeon;
  const Audio = window.StarfleetAudio;

  const SAVE_KEY = "neon_starfleet_save_v1";

  // 24 个平面战场悬浮炮台布阵位（归一化比例坐标，随画布自适应，弧形护卫在母舰前翼）
  const PAD_SLOTS_2D = [
    // 第一防御翼（中前上下对称，火力交汇覆盖全场）
    { id: 0, nx: 0.28, ny: 0.24, bias: "top" },
    { id: 1, nx: 0.38, ny: 0.20, bias: "top" },
    { id: 2, nx: 0.48, ny: 0.25, bias: "mid" },
    { id: 3, nx: 0.56, ny: 0.34, bias: "front" },

    { id: 4, nx: 0.28, ny: 0.76, bias: "bottom" },
    { id: 5, nx: 0.38, ny: 0.80, bias: "bottom" },
    { id: 6, nx: 0.48, ny: 0.75, bias: "front" },
    { id: 7, nx: 0.56, ny: 0.66, bias: "front" },

    // 第二近卫火力弧
    { id: 8, nx: 0.32, ny: 0.38, bias: "mid" },
    { id: 9, nx: 0.32, ny: 0.62, bias: "bottom" },
    { id: 10, nx: 0.43, ny: 0.36, bias: "top" },
    { id: 11, nx: 0.43, ny: 0.64, bias: "mid" },

    // 中央突击矛头
    { id: 12, nx: 0.52, ny: 0.46, bias: "front" },
    { id: 13, nx: 0.52, ny: 0.54, bias: "front" },
    { id: 14, nx: 0.22, ny: 0.16, bias: "rear" },
    { id: 15, nx: 0.22, ny: 0.84, bias: "rear" },

    // 外扩重装阵地（母舰升级解锁）
    { id: 16, nx: 0.33, ny: 0.12, bias: "top" },
    { id: 17, nx: 0.33, ny: 0.88, bias: "bottom" },
    { id: 18, nx: 0.45, ny: 0.13, bias: "mid" },
    { id: 19, nx: 0.45, ny: 0.87, bias: "mid" },
    { id: 20, nx: 0.60, ny: 0.20, bias: "front" },
    { id: 21, nx: 0.60, ny: 0.80, bias: "front" },
    { id: 22, nx: 0.24, ny: 0.31, bias: "rear" },
    { id: 23, nx: 0.24, ny: 0.69, bias: "rear" },
  ];

  function createInitialState() {
    const weapons = {};
    Data.WEAPONS.forEach(function (w) {
      weapons[w.id] = {
        count: w.id === "main_array" ? 1 : w.id === "minigun" ? 1 : w.id === "escort_drone" ? 2 : 0,
        lv: 1,
      };
    });
    return {
      gold: 80,
      totalGoldEarned: 80,
      totalKills: 0,
      stage: 1,
      maxStage: 1,
      campaignCleared: false,
      mothershipLv: 1,
      weapons: weapons,
      turrets: [{ padId: 7, weaponId: "minigun", mergeTier: 1 }],
      speed: 1,
      autoNext: true,
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return createInitialState();
      const parsed = JSON.parse(raw);
      const base = createInitialState();
      const s = Object.assign(base, parsed);
      Data.WEAPONS.forEach(function (w) {
        if (!s.weapons[w.id]) s.weapons[w.id] = { count: 0, lv: 1 };
      });
      if (!Array.isArray(s.turrets)) s.turrets = [];
      return s;
    } catch (e) {
      return createInitialState();
    }
  }

  function saveState(state) {
    try {
      localStorage.setItem(
        SAVE_KEY,
        JSON.stringify({
          gold: state.gold,
          totalGoldEarned: state.totalGoldEarned,
          totalKills: state.totalKills,
          stage: state.stage,
          maxStage: state.maxStage,
          campaignCleared: state.campaignCleared,
          mothershipLv: state.mothershipLv,
          weapons: state.weapons,
          turrets: state.turrets,
          speed: state.speed,
          autoNext: state.autoNext,
        })
      );
    } catch (e) {}
  }

  function createEngine(canvasMain, _unusedFx, callbacks) {
    const cb = callbacks || {};
    let state = loadState();
    const ctx = canvasMain.getContext("2d");

    let W = 1280;
    let H = 640;
    let dpr = 1;
    let shake = 0;

    // 星空背景粒子（极简深空微星，还原参考图深邃纯黑宇宙感）
    // depth 越大越靠近镜头：视差滚动更快、更亮，整体形成母舰自左向右缓慢推进的流动感
    const stars = [];
    const starColors = ["#ffffff", "#bfe6ff", "#ffd59a", "#e1b3ff", "#99f6ff"];
    const STAR_DRIFT_BASE = 14; // 最靠近镜头一层的视差速度（px/s），刻意很慢
    // 星野整体自右向左漂移（母舰向前飞行时星星向后退）
    for (let i = 0; i < 190; i++) {
      const depth = 0.25 + Math.random() * 0.75;
      stars.push({
        nx: Math.random(),
        ny: Math.random(),
        r: (0.65 + Math.random() * 1.45) * (0.62 + depth * 0.55),
        phase: Math.random() * Math.PI * 2,
        speed: 0.8 + Math.random() * 2.2,
        color: starColors[i % starColors.length],
        depth: depth,
        // 视差速度：越近越快，但整体仍然很慢
        drift: STAR_DRIFT_BASE * depth * (0.85 + Math.random() * 0.3),
        // 微量垂直漂移，避免整片星空像贴图一样机械平移
        vny: (Math.random() - 0.5) * 0.006 * depth,
        // 最近一层的少数星点带极短拖尾，强化“在前进”的体感
        streak: depth > 0.86,
      });
    }

    // 实体集合
    const turretEntities = [];
    const droneEntities = [];
    const enemies = [];
    const enemyShots = []; // 敌方母舰射出的能量弹（可被我方拦截）
    const beams = [];
    const missiles = [];
    const shockwaves = [];
    const warpBeams = [];
    const sparks = [];
    const floatTexts = [];

    let shipHp = 0;
    let shipShield = 0;
    let shipHitFlash = 0;
    let shipMainCooldown = 0;
    let shipMuzzles = [{ dx: 64, dy: -14 }, { dx: 64, dy: 14 }];
    // 战败标记：母舰血量被打空即判负，冻结战场等待玩家重整
    let defeated = false;
    // 敌方母舰开火节奏与拦截统计
    let citadelCooldown = 2.4;
    let interceptCount = 0;

    function shipPos() {
      return { x: W * 0.135, y: H * 0.52 };
    }
    function citadelPos() {
      return { x: W * 0.885, y: H * 0.52 };
    }
    function padCoords(padId) {
      const slot = PAD_SLOTS_2D[padId] || PAD_SLOTS_2D[0];
      return { x: slot.nx * W, y: slot.ny * H, slot: slot };
    }

    // 母舰碰撞半径：随形态放大，敌舰贴到这里才算「走到母舰位置」
    function shipRadius() {
      const info = Data.getMothershipTier(state.mothershipLv);
      return 56 + Math.min(24, info.tier * 3.4 + info.ascension * 2.4);
    }

    // 敌舰的进攻落点：环绕母舰外圈的一个固定角度，飞到该点后才开火
    // 落点紧贴母舰装甲外缘（略按舰体大小外推），真正的「走到母舰位置」
    function enemyReachPos(e) {
      const sp = shipPos();
      // 紧贴母舰装甲外缘（略按舰体尺寸外推）
      const r = shipRadius() + 2 + e.def.scale * 3;
      return {
        x: sp.x + Math.cos(e.slotAngle) * r,
        y: sp.y + Math.sin(e.slotAngle) * r,
      };
    }

    // 包围角度分配：优先选当前最空的方位槽，避免多艘敌舰堆在同一点
    function pickSlotAngle(isBoss) {
      const SLOTS = 18;
      const arc = isBoss ? 0.55 : 1.45; // BOSS 集中从正面压上，小怪环绕包围
      const counts = new Array(SLOTS).fill(0);
      for (let i = 0; i < enemies.length; i++) {
        const o = enemies[i];
        if (o.dead || o.def.isBoss !== isBoss) continue;
        // 把已有敌舰的方位归到最近的槽
        const a = Math.atan2(Math.sin(o.slotAngle), Math.cos(o.slotAngle));
        let idx = Math.round(((a + arc) / (arc * 2)) * (SLOTS - 1));
        idx = Math.max(0, Math.min(SLOTS - 1, idx));
        counts[idx]++;
      }
      let bestIdx = 0;
      let bestCount = Infinity;
      const start = Math.floor(Math.random() * SLOTS);
      for (let k = 0; k < SLOTS; k++) {
        const idx = (start + k) % SLOTS;
        if (counts[idx] < bestCount) {
          bestCount = counts[idx];
          bestIdx = idx;
        }
      }
      const t = bestIdx / (SLOTS - 1); // 0..1
      // 加一点抖动，避免队列看起来像刻度尺
      return -arc + t * arc * 2 + (Math.random() - 0.5) * (arc * 2) / SLOTS;
    }

    // 初始化/同步母舰血盾
    function syncShipStats(fullRestore) {
      const st = Data.getMothershipStats(state.mothershipLv);
      if (fullRestore || shipHp <= 0) {
        shipHp = st.maxHp;
        shipShield = st.maxShield;
      } else {
        shipHp = Math.min(shipHp, st.maxHp);
        shipShield = Math.min(shipShield, st.maxShield);
      }
    }

    function rebuildTurrets() {
      turretEntities.length = 0;
      state.turrets.forEach(function (t) {
        const p = padCoords(t.padId);
        turretEntities.push({
          data: t,
          x: p.x,
          y: p.y,
          aimAngle: 0,
          recoil: 0,
          flash: 0,
          cooldown: Math.random() * 0.25,
        });
      });
    }

    function syncDrones() {
      const desired = Math.min(
        Data.getMothershipStats(state.mothershipLv).maxDrones,
        (state.weapons.escort_drone && state.weapons.escort_drone.count) || 0
      );
      const sp = shipPos();
      while (droneEntities.length < desired) {
        const idx = droneEntities.length;
        droneEntities.push({
          x: sp.x + 50 + (idx % 4) * 35,
          y: sp.y + (idx % 2 === 0 ? -1 : 1) * (60 + idx * 14),
          vx: 120,
          vy: (idx % 2 === 0 ? -60 : 60),
          angle: 0,
          phase: idx * 1.35,
          orbitY: 0.18 + ((idx * 0.19) % 0.64),
          cooldown: Math.random() * 0.35,
          trail: [],
        });
      }
      while (droneEntities.length > desired) {
        droneEntities.pop();
      }
    }

    // =================================================================
    //  霓虹特效触发器
    // =================================================================
    function spawnBeam(x1, y1, x2, y2, hex, width, dur) {
      if (beams.length > 110) beams.shift();
      beams.push({
        x1: x1,
        y1: y1,
        x2: x2,
        y2: y2,
        color: Neon.hexToStr(hex),
        width: width || 2.4,
        life: 0,
        maxLife: dur || 0.2,
      });
    }

    function spawnShockwave(x, y, hex, maxR) {
      if (shockwaves.length > 48) shockwaves.shift();
      shockwaves.push({
        x: x,
        y: y,
        color: Neon.hexToStr(hex),
        maxR: maxR || 55,
        life: 0,
        maxLife: 0.44,
      });
    }

    function spawnWarpBeam(x, y, hex, radius) {
      warpBeams.push({
        x: x,
        y: y,
        color: Neon.hexToStr(hex),
        radius: radius || 28,
        life: 0,
        maxLife: 0.56,
      });
      spawnShockwave(x, y, hex, (radius || 28) * 2.8);
    }

    function spawnSparks(x, y, hex, count, speed) {
      const col = Neon.hexToStr(hex);
      const n = Math.min(count || 10, 26);
      for (let i = 0; i < n; i++) {
        if (sparks.length > 260) sparks.shift();
        const a = Math.random() * Math.PI * 2;
        const spd = (speed || 150) * (0.4 + Math.random() * 0.9);
        sparks.push({
          x: x,
          y: y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          color: i % 3 === 0 ? "#ffffff" : col,
          r: 1.5 + Math.random() * 2.2,
          life: 0,
          maxLife: 0.32 + Math.random() * 0.34,
        });
      }
    }

    function spawnFloat(x, y, text, color, size) {
      if (floatTexts.length > 40) floatTexts.shift();
      floatTexts.push({
        x: x,
        y: y,
        text: text,
        color: color || "#ffd166",
        size: size || 13,
        life: 0,
        maxLife: 1.05,
      });
    }

    // =================================================================
    //  100 关波次导演
    // =================================================================
    let stageCfg = null;
    let spawnIdx = 0;
    let spawnTimer = 0;
    let stageKills = 0;
    let stageClearCooldown = 0;
    let goldTickAcc = 0;

    function startStage(stageNum, clearExisting) {
      state.stage = Math.max(1, Math.floor(stageNum));
      if (state.stage > state.maxStage) state.maxStage = state.stage;
      stageCfg = Data.getStageConfig(state.stage);
      spawnIdx = 0;
      spawnTimer = 0.1;
      stageKills = 0;
      stageClearCooldown = 0;
      citadelCooldown = 2.4;

      if (clearExisting) {
        enemies.length = 0;
        enemyShots.length = 0;
      }
      if (cb.onStageChange) cb.onStageChange(stageCfg);
    }

    // 重整出击：清空战场、恢复满血盾，重新打当前关
    function reviveAndRestart() {
      const wasDefeated = defeated;
      defeated = false;
      syncShipStats(true);
      enemies.length = 0;
      enemyShots.length = 0;
      const sp = shipPos();
      spawnWarpBeam(sp.x, sp.y, 0x00e5ff, 46);
      spawnShockwave(sp.x, sp.y, 0x00e5ff, 200);
      startStage(state.stage, true);
      saveState(state);
      if (wasDefeated && cb.onBanner) {
        cb.onBanner("母舰重整完成！第 " + state.stage + " 关重新开战", "#00e5ff");
      }
    }

    function spawnEnemy(typeKey) {
      const def = Data.ENEMY_TYPES[typeKey];
      const cp = citadelPos();
      const sy = def.isBoss ? H * 0.52 : H * (0.14 + Math.random() * 0.72);
      const sx = cp.x - 18;
      const hp = Math.round(stageCfg.baseHp * def.hpMult);
      const gold = Math.max(1, Math.round(stageCfg.baseGold * def.goldMult));
      const dmg = Math.max(1, Math.round(stageCfg.baseDmg * def.dmgMult));

      // 包围方位：选当前最空的方位槽（敌舰必须飞到母舰身边才开火）
      const slotAngle = pickSlotAngle(!!def.isBoss);

      enemies.push({
        typeKey: typeKey,
        def: def,
        x: sx,
        y: sy,
        angle: Math.PI,
        slotAngle: slotAngle,
        hp: hp,
        maxHp: hp,
        gold: gold,
        dmg: dmg,
        // 像素速度随画布宽度比例缩放，保证所有分辨率节奏一致
        // 基准取 960 宽；过慢会让 BOSS 在路上磨蹭太久，过快则失去「缓推逼近」的压迫感
        speed: def.speed * Math.max(20, W * 0.032),
        wobblePhase: Math.random() * Math.PI * 2,
        slowTimer: 0,
        slowFactor: 1,
        hitFlash: 0,
        attackCooldown: 1.0,
        attacking: false,
        dead: false,
      });

      spawnShockwave(sx, sy, def.color, def.isBoss ? 86 : 30);
      if (def.isBoss && cb.onBanner) {
        cb.onBanner("⚠ " + stageCfg.bossLabel + " 降临：" + def.name, "#ff477e");
      }
    }

    function damageEnemy(enemy, amount) {
      if (enemy.dead) return;
      enemy.hp -= amount;
      enemy.hitFlash = 0.09;
      if (enemy.hp <= 0) {
        enemy.dead = true;
        state.totalKills += 1;
        stageKills += 1;

        const reward = enemy.gold;
        state.gold += reward;
        state.totalGoldEarned += reward;

        spawnSparks(enemy.x, enemy.y, enemy.def.color, enemy.def.isBoss ? 26 : 12, enemy.def.isBoss ? 240 : 150);
        spawnShockwave(enemy.x, enemy.y, enemy.def.color, enemy.def.isBoss ? 125 : 44);
        spawnFloat(enemy.x, enemy.y - 12, "+" + Data.fmtNum(reward) + "G", "#ffd166", enemy.def.isBoss ? 17 : 12);
        Audio.explode(enemy.def.isBoss);
        if (enemy.def.isBoss) shake = Math.max(shake, 11);
        if (cb.onKill) cb.onKill(enemy);
      }
    }

    // =================================================================
    //  战败与敌方母舰能量弹（可被我方拦截）
    // =================================================================
    function triggerDefeat() {
      if (defeated) return;
      defeated = true;
      const sp = shipPos();
      shipHp = 0;
      shipShield = 0;
      enemyShots.length = 0;
      spawnShockwave(sp.x, sp.y, 0xff477e, 260);
      spawnShockwave(sp.x, sp.y, 0xffd166, 180);
      spawnSparks(sp.x, sp.y, 0xff477e, 26, 280);
      spawnFloat(sp.x, sp.y - 74, "母舰装甲击穿", "#ff477e", 20);
      shake = 16;
      shipHitFlash = 1;
      Audio.explode(true);
      if (cb.onBanner) {
        cb.onBanner("✖ 母舰被击沉！第 " + state.stage + " 关失守，点击「重整出击」继续", "#ff477e");
      }
      if (cb.onDefeat) cb.onDefeat();
    }

    // 敌方母舰（右侧星环堡垒）从双核心环口发射能量弹
    function fireCitadelShot() {
      if (defeated) return;
      const cp = citadelPos();
      const sp = shipPos();
      const side = Math.random() < 0.5 ? -1 : 1;
      const ox = cp.x - 26;
      const oy = cp.y + side * 74;
      const ang = Math.atan2(sp.y - oy, sp.x - ox) + (Math.random() - 0.5) * 0.2;
      const speed = Math.max(170, W * 0.26);
      const baseDmg = stageCfg ? stageCfg.baseDmg : 14;

      enemyShots.push({
        x: ox,
        y: oy,
        vx: Math.cos(ang) * speed,
        vy: Math.sin(ang) * speed,
        dmg: Math.max(1, Math.round(baseDmg * 1.5)),
        r: 7.5,
        color: 0xff477e,
        life: 0,
        maxLife: 7,
        trail: [{ x: ox, y: oy }],
      });

      spawnSparks(ox, oy, 0xff477e, 8, 150);
      spawnShockwave(ox, oy, 0xff477e, 42);
      Audio.fire("nova_laser");
    }

    // 最近的可拦截能量弹（只拦截已经进入我方防区的弹）
    function findIncomingShot(ox, oy, rangePx) {
      const sp = shipPos();
      const guardR = W * 0.62;
      let best = null;
      let bestD = 1e9;
      for (let i = 0; i < enemyShots.length; i++) {
        const s = enemyShots[i];
        if (Math.hypot(sp.x - s.x, sp.y - s.y) > guardR) continue;
        const d = Math.hypot(s.x - ox, s.y - oy);
        if (d > rangePx || d >= bestD) continue;
        bestD = d;
        best = s;
      }
      return best;
    }

    function interceptShot(shot, ox, oy, hex) {
      const idx = enemyShots.indexOf(shot);
      if (idx === -1) return;
      enemyShots.splice(idx, 1);
      interceptCount += 1;
      spawnBeam(ox, oy, shot.x, shot.y, hex, 2.2, 0.16);
      spawnSparks(shot.x, shot.y, hex, 8, 170);
      spawnShockwave(shot.x, shot.y, hex, 34);
      spawnFloat(shot.x, shot.y - 10, "拦截", "#39ff6a", 11);
    }

    function updateEnemyShots(dt) {
      const sp = shipPos();
      const sRad = shipRadius();
      for (let i = enemyShots.length - 1; i >= 0; i--) {
        const s = enemyShots[i];
        s.life += dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.trail.push({ x: s.x, y: s.y });
        if (s.trail.length > 10) s.trail.shift();

        if (s.life > s.maxLife || s.x < -60 || s.x > W + 60 || s.y < -60 || s.y > H + 60) {
          enemyShots.splice(i, 1);
          continue;
        }

        if (Math.hypot(sp.x - s.x, sp.y - s.y) <= sRad) {
          let rem = s.dmg;
          if (shipShield > 0) {
            const abs = Math.min(shipShield, rem);
            shipShield -= abs;
            rem -= abs;
          }
          if (rem > 0) shipHp -= rem;
          shipHitFlash = 1;
          shake = Math.max(shake, 4.5);
          spawnSparks(s.x, s.y, s.color, 12, 190);
          spawnShockwave(s.x, s.y, s.color, 58);
          enemyShots.splice(i, 1);
          if (shipHp <= 0) {
            triggerDefeat();
            break;
          }
        }
      }
    }

    // 索敌：在像素射程内优先打击最接近左侧母舰的敌军
    function findTarget(ox, oy, rangePx, preferBoss) {
      let best = null;
      let bestScore = -1e9;
      const r2 = rangePx * rangePx;
      for (let i = 0; i < enemies.length; i++) {
        const e = enemies[i];
        if (e.dead) continue;
        const dx = e.x - ox;
        const dy = e.y - oy;
        const d2 = dx * dx + dy * dy;
        if (d2 > r2) continue;
        let score = -e.x * 1.4 - Math.sqrt(d2) * 0.2;
        if (preferBoss && e.def.isBoss) score += 260;
        if (score > bestScore) {
          bestScore = score;
          best = e;
        }
      }
      return best;
    }

    // =================================================================
    //  各类武器自动开火
    // =================================================================
    function fireMothershipMain() {
      if (enemies.length === 0 && enemyShots.length === 0) return;
      const sp = shipPos();
      const wState = state.weapons.main_array;
      const dmg = Data.getWeaponDamage("main_array", wState.lv, 1 + Math.floor(wState.count / 4), state.mothershipLv);
      const info = Data.getMothershipTier(state.mothershipLv);
      const beamCol = info.tier >= 6 ? info.color : 0xffaa2b;
      const rangePx = W * 0.68;

      const shots = Math.min(shipMuzzles.length, 1 + Math.floor(wState.count * 0.8));
      let fired = false;
      for (let s = 0; s < shots; s++) {
        const m = shipMuzzles[s % shipMuzzles.length];
        const mx = sp.x + m.dx;
        const my = sp.y + m.dy;

        // 优先拦截逼近的敌方能量弹（主炮射界内）
        const incoming = findIncomingShot(mx, my, rangePx);
        if (incoming) {
          interceptShot(incoming, mx, my, beamCol);
          fired = true;
          continue;
        }

        const target = findTarget(sp.x, sp.y, rangePx, s % 2 === 0);
        if (!target || target.dead) continue;
        spawnBeam(mx, my, target.x, target.y, beamCol, 2.8, 0.2);
        spawnSparks(target.x, target.y, beamCol, 4, 110);
        damageEnemy(target, dmg);
        fired = true;
      }
      if (fired) Audio.fire("main_array");
    }

    function fireTurret(te) {
      const wId = te.data.weaponId;
      const wDef = Data.WEAPON_MAP[wId];
      const wState = state.weapons[wId];
      // 按画布宽度折算射程，让敌军踏入中央星海交火区时火力全开
      const rangePx = (wDef.range / 36) * W * 0.82;

      // 炮台优先反导：拦下逼近母舰的敌方能量弹（不占用常规索敌）
      const incoming = findIncomingShot(te.x, te.y, rangePx);
      if (incoming) {
        const ia = Math.atan2(incoming.y - te.y, incoming.x - te.x);
        te.aimAngle = ia;
        te.recoil = 1.0;
        te.flash = 1.0;
        interceptShot(incoming, te.x + Math.cos(ia) * 24, te.y + Math.sin(ia) * 24, wDef.hex);
        Audio.fire(wId);
        return true;
      }

      const target = findTarget(te.x, te.y, rangePx, wId === "railgun" || wId === "nova_laser");
      if (!target) return false;

      const ang = Math.atan2(target.y - te.y, target.x - te.x);
      te.aimAngle = ang;
      te.recoil = 1.0;
      te.flash = 1.0;

      const mx = te.x + Math.cos(ang) * 24;
      const my = te.y + Math.sin(ang) * 24;

      const dmg = Data.getWeaponDamage(wId, wState.lv, te.data.mergeTier, state.mothershipLv);

      if (wId === "minigun") {
        const tx = target.x + (Math.random() - 0.5) * 14;
        const ty = target.y + (Math.random() - 0.5) * 14;
        spawnBeam(mx, my, tx, ty, wDef.hex, 1.9, 0.14);
        damageEnemy(target, dmg);
        spawnSparks(tx, ty, wDef.hex, 3, 120);
      } else if (wId === "acid_beam") {
        spawnBeam(mx, my, target.x, target.y, wDef.hex, 2.9 + te.data.mergeTier * 0.4, 0.24);
        target.slowTimer = Math.max(target.slowTimer, wDef.slowDuration);
        target.slowFactor = Math.min(target.slowFactor, wDef.slowFactor);
        damageEnemy(target, dmg);
        spawnSparks(target.x, target.y, wDef.hex, 5, 130);
      } else if (wId === "railgun") {
        // 电青磁轨炮：直线贯穿整排敌人
        const ex = mx + Math.cos(ang) * rangePx;
        const ey = my + Math.sin(ang) * rangePx;
        spawnBeam(mx, my, ex, ey, wDef.hex, 3.4 + te.data.mergeTier * 0.45, 0.28);
        const ux = Math.cos(ang);
        const uy = Math.sin(ang);
        let hits = 0;
        const maxPierce = wDef.pierce + te.data.mergeTier;
        for (let i = 0; i < enemies.length; i++) {
          const e = enemies[i];
          if (e.dead) continue;
          const vx = e.x - mx;
          const vy = e.y - my;
          const proj = vx * ux + vy * uy;
          if (proj < 0 || proj > rangePx) continue;
          const perp = Math.abs(vx * -uy + vy * ux);
          if (perp < 22 * e.def.scale) {
            damageEnemy(e, dmg);
            spawnSparks(e.x, e.y, wDef.hex, 5, 140);
            hits++;
            if (hits >= maxPierce) break;
          }
        }
      } else if (wId === "nova_laser") {
        spawnBeam(mx, my, target.x, target.y, wDef.hex, 3.8 + te.data.mergeTier * 0.5, 0.28);
        const splashPx = (wDef.splashRadius + te.data.mergeTier * 0.45) * 24;
        spawnShockwave(target.x, target.y, wDef.hex, splashPx);
        for (let i = 0; i < enemies.length; i++) {
          const e = enemies[i];
          if (e.dead) continue;
          const dist = Math.hypot(e.x - target.x, e.y - target.y);
          if (dist <= splashPx) {
            damageEnemy(e, dmg * (dist < 28 ? 1 : 0.72));
          }
        }
        spawnSparks(target.x, target.y, wDef.hex, 9, 175);
      } else if (wId === "missile_pod") {
        const salvo = wDef.salvo + Math.min(4, te.data.mergeTier - 1);
        for (let m = 0; m < salvo; m++) {
          const pick = enemies[(m * 2) % enemies.length] || target;
          const spreadAng = ang + (m - (salvo - 1) / 2) * 0.45;
          missiles.push({
            x: mx,
            y: my,
            vx: Math.cos(spreadAng) * 260,
            vy: Math.sin(spreadAng) * 260,
            target: pick,
            dmg: dmg,
            splashPx: wDef.splashRadius * 24,
            color: wDef.color,
            life: 0,
            trail: [],
          });
        }
      }

      Audio.fire(wId);
      return true;
    }

    // =================================================================
    //  购物篮兑换与升级接口
    // =================================================================
    function upgradeMothership() {
      const cost = Data.getMothershipCost(state.mothershipLv);
      if (state.gold < cost) return false;
      state.gold -= cost;
      const prevTier = Data.getMothershipTier(state.mothershipLv);
      state.mothershipLv += 1;
      const nextTier = Data.getMothershipTier(state.mothershipLv);

      syncShipStats(true);
      syncDrones();
      Audio.evolve();

      const sp = shipPos();
      const evolved = nextTier.tier > prevTier.tier || nextTier.ascension > prevTier.ascension;
      spawnWarpBeam(sp.x, sp.y, nextTier.color, 58);
      spawnShockwave(sp.x, sp.y, nextTier.accent, 190);
      shake = Math.max(shake, evolved ? 10 : 5);
      spawnFloat(
        sp.x,
        sp.y - 78,
        evolved ? "★ 母舰形态进化 · " + nextTier.name : "母舰升级 LV." + state.mothershipLv,
        "#ffd166",
        evolved ? 17 : 14
      );
      if (evolved && cb.onBanner) {
        cb.onBanner("★ 母舰进化完成：" + nextTier.name + "（外观与火力全面跃升）", "#ffd166");
      }
      saveState(state);
      // 战败状态下升级母舰视为重整出击
      if (defeated) reviveAndRestart();
      return true;
    }

    function deployWeapon(wId) {
      const wDef = Data.WEAPON_MAP[wId];
      const wState = state.weapons[wId];
      const cost = Data.getDeployCost(wId, wState.count);
      if (state.gold < cost) return false;

      state.gold -= cost;
      wState.count += 1;

      const sp = shipPos();
      if (wDef.kind === "ship") {
        spawnWarpBeam(sp.x + 36, sp.y, wDef.hex, 36);
        spawnFloat(sp.x + 30, sp.y - 52, "母舰主炮阵列 +" + wState.count, wDef.color, 14);
      } else if (wDef.kind === "drone") {
        syncDrones();
        spawnWarpBeam(sp.x + 70, sp.y + (Math.random() - 0.5) * 120, wDef.hex, 28);
        spawnFloat(sp.x + 70, sp.y - 40, "出击护卫战机 #" + wState.count, wDef.color, 14);
      } else {
        const unlocked = Data.getMothershipStats(state.mothershipLv).padSlots;
        const used = {};
        state.turrets.forEach(function (t) {
          used[t.padId] = true;
        });

        let chosenPad = -1;
        for (let i = 0; i < unlocked; i++) {
          if (!used[i] && PAD_SLOTS_2D[i].bias === wDef.padBias) {
            chosenPad = i;
            break;
          }
        }
        if (chosenPad === -1) {
          for (let i = 0; i < unlocked; i++) {
            if (!used[i]) {
              chosenPad = i;
              break;
            }
          }
        }

        if (chosenPad !== -1) {
          state.turrets.push({ padId: chosenPad, weaponId: wId, mergeTier: 1 });
          rebuildTurrets();
          const p = padCoords(chosenPad);
          spawnWarpBeam(p.x, p.y, wDef.hex, 30);
          spawnFloat(p.x, p.y - 26, "派发 " + wDef.name, wDef.color, 13);
        } else {
          let targetT = null;
          for (let i = 0; i < state.turrets.length; i++) {
            const t = state.turrets[i];
            if (t.weaponId === wId && (!targetT || t.mergeTier < targetT.mergeTier)) {
              targetT = t;
            }
          }
          if (!targetT && state.turrets.length > 0) {
            targetT = state.turrets[0];
            targetT.weaponId = wId;
          }
          if (targetT) {
            targetT.mergeTier += 1;
            rebuildTurrets();
            const p = padCoords(targetT.padId);
            spawnWarpBeam(p.x, p.y, wDef.hex, 40);
            spawnFloat(p.x, p.y - 30, "★ 合体升阶 " + wDef.name + " Mk." + targetT.mergeTier, wDef.color, 14);
          }
        }
      }

      Audio.buy();
      saveState(state);
      return true;
    }

    function upgradeWeapon(wId) {
      const wDef = Data.WEAPON_MAP[wId];
      const wState = state.weapons[wId];
      const cost = Data.getWeaponUpgradeCost(wId, wState.lv);
      if (state.gold < cost) return false;

      state.gold -= cost;
      wState.lv += 1;
      Audio.buy();

      const sp = shipPos();
      if (wDef.kind === "ship" || wDef.kind === "drone") {
        spawnShockwave(sp.x, sp.y, wDef.hex, 135);
        spawnFloat(sp.x + 20, sp.y - 58, wDef.name + " 科技 Lv." + wState.lv, wDef.color, 14);
      } else {
        turretEntities.forEach(function (te) {
          if (te.data.weaponId === wId) {
            spawnShockwave(te.x, te.y, wDef.hex, 52);
          }
        });
        spawnFloat(W * 0.42, H * 0.45, wDef.name + " 科技 Lv." + wState.lv, wDef.color, 14);
      }
      saveState(state);
      return true;
    }

    // =================================================================
    //  每帧模拟更新 + 平面霓虹深空渲染
    // =================================================================
    let lastTime = performance.now();
    let elapsed = 0;
    let saveTimer = 0;
    let frameDt = 0; // 当前帧真实 dt（秒），供背景星空视差滚动使用

    function tick(now) {
      requestAnimationFrame(tick);
      const rawDt = Math.max(0, Math.min(0.05, (now - lastTime) / 1000));
      lastTime = now;
      frameDt = rawDt;
      const dt = rawDt * state.speed;
      elapsed += dt;

      // 0. 战败后冻结战场：只跑特效与渲染，等待玩家重整或升级母舰
      if (defeated) {
        updateEffects(rawDt);
        if (shake > 0) shake = Math.max(0, shake - rawDt * 28);
        renderScene(elapsed);
        if (cb.onFrame) {
          cb.onFrame({
            state: state,
            econ: Data.calcGoldPerSec(state),
            goldTickProgress: goldTickAcc,
            shipHp: 0,
            shipMaxHp: Data.getMothershipStats(state.mothershipLv).maxHp,
            shipShield: 0,
            shipMaxShield: Data.getMothershipStats(state.mothershipLv).maxShield,
            stageCfg: stageCfg,
            stageKills: stageKills,
            stageTotal: stageCfg.totalCount,
            enemiesAlive: enemies.length,
            defeated: true,
            intercepts: interceptCount,
          });
        }
        return;
      }

      // 1. 左上角每秒金币增长与击杀加速
      const econ = Data.calcGoldPerSec(state);
      state.gold += econ.rate * dt;
      state.totalGoldEarned += econ.rate * dt;
      goldTickAcc += dt;
      if (goldTickAcc >= 1.0) {
        goldTickAcc -= 1.0;
        if (cb.onGoldPulse) cb.onGoldPulse(econ.rate);
      }

      // 2. 母舰自修
      const shipStats = Data.getMothershipStats(state.mothershipLv);
      shipShield = Math.min(shipStats.maxShield, shipShield + shipStats.regenPerSec * 0.75 * dt);
      shipHp = Math.min(shipStats.maxHp, shipHp + shipStats.regenPerSec * 0.35 * dt);
      if (shipHitFlash > 0) shipHitFlash = Math.max(0, shipHitFlash - rawDt * 4);
      if (shake > 0) shake = Math.max(0, shake - rawDt * 28);

      // 3. 波次刷怪与通关检测
      if (spawnIdx < stageCfg.queue.length) {
        spawnTimer -= dt;
        if (spawnTimer <= 0) {
          const item = stageCfg.queue[spawnIdx];
          spawnEnemy(item.type);
          spawnIdx++;
          spawnTimer = spawnIdx < stageCfg.queue.length ? stageCfg.queue[spawnIdx].delay : 0;
        }
      } else if (enemies.length === 0) {
        if (stageClearCooldown <= 0) {
          stageClearCooldown = 1.5;
          state.gold += stageCfg.clearBonus;
          state.totalGoldEarned += stageCfg.clearBonus;
          Audio.stageClear();
          spawnFloat(W * 0.5, H * 0.42, "STAGE " + state.stage + " 肃清! +" + Data.fmtNum(stageCfg.clearBonus) + "G", "#39ff6a", 18);
          if (state.stage === Data.MAX_CAMPAIGN_STAGE && !state.campaignCleared) {
            state.campaignCleared = true;
            if (cb.onCampaignVictory) cb.onCampaignVictory();
          }
          if (state.stage + 1 > state.maxStage) state.maxStage = state.stage + 1;
          // 清掉残留的敌方能量弹，避免过关后还被上一波弹幕击伤
          enemyShots.length = 0;
          saveState(state);
        } else {
          stageClearCooldown -= dt;
          if (stageClearCooldown <= 0) {
            startStage(state.autoNext ? state.stage + 1 : state.stage, false);
          }
        }
      }

      // 4. 敌军飞行包围母舰，只有飞到母舰身边才开火
      const sp = shipPos();
      const sRad = shipRadius();
      for (let i = enemies.length - 1; i >= 0; i--) {
        const e = enemies[i];
        if (e.dead) {
          enemies.splice(i, 1);
          continue;
        }
        if (e.slowTimer > 0) {
          e.slowTimer -= dt;
          if (e.slowTimer <= 0) e.slowFactor = 1;
        }
        if (e.hitFlash > 0) e.hitFlash -= rawDt;

        // 目标：母舰外圈的专属落点（不同敌舰从不同方向包抄）
        const reach = enemyReachPos(e);
        const dx = reach.x - e.x;
        const dy = reach.y - e.y;
        const dist = Math.hypot(dx, dy);
        // 到达判定以「到母舰的距离」为准：只要贴到母舰装甲外缘就算到位
        // （这样即使落点被画布边界截断，敌舰也不会卡在外面永远飞不到）
        const distToShip = Math.hypot(sp.x - e.x, sp.y - e.y);
        const arrived = dist < 14 || distToShip <= sRad + 16;

        if (!arrived) {
          const step = e.speed * e.slowFactor * dt;
          const ux = dist > 0.0001 ? dx / dist : -1;
          const uy = dist > 0.0001 ? dy / dist : 0;
          // 微幅摇摆让包围编队灵动而不僵硬
          const wob = Math.sin(elapsed * 2.6 + e.wobblePhase) * 22 * dt;
          const mv = Math.min(step, dist);
          e.x += ux * mv - uy * wob;
          e.y += uy * mv + ux * wob;
          e.y = Math.max(38, Math.min(H - 38, e.y));
          e.x = Math.max(24, Math.min(W - 24, e.x));
          e.angle = Math.atan2(uy, ux);
          e.attacking = false;
          e.attackCooldown = Math.min(e.attackCooldown, e.def.isBoss ? 0.45 : 0.6);
        } else {
          e.attacking = true;
          e.angle = Math.atan2(sp.y - e.y, sp.x - e.x);
          e.attackCooldown -= dt;
          if (e.attackCooldown <= 0) {
            e.attackCooldown = e.def.isBoss ? 1.15 : 1.5;
            // 弹道从敌舰指向母舰装甲外缘，而不是穿过母舰
            const ang = Math.atan2(sp.y - e.y, sp.x - e.x);
            const hx = sp.x + Math.cos(ang) * sRad * 0.85 + (Math.random() - 0.5) * 22;
            const hy = sp.y + Math.sin(ang) * sRad * 0.85 + (Math.random() - 0.5) * 22;
            spawnBeam(e.x, e.y, hx, hy, e.def.color, e.def.isBoss ? 3.6 : 1.8, 0.2);
            spawnSparks(hx, hy, e.def.color, 5, 110);
            shipHitFlash = 1;
            shake = Math.max(shake, e.def.isBoss ? 5.5 : 1.6);

            let rem = e.dmg;
            if (shipShield > 0) {
              const abs = Math.min(shipShield, rem);
              shipShield -= abs;
              rem -= abs;
            }
            if (rem > 0) shipHp -= rem;

            if (shipHp <= 0) {
              triggerDefeat();
              break;
            }
          }
        }
      }

      // 5. 敌方母舰定期向我方母舰发射能量弹（可被我方火力拦截）
      if (!defeated) {
        citadelCooldown -= dt;
        if (citadelCooldown <= 0) {
          const bossStage = stageCfg && stageCfg.isBossStage;
          citadelCooldown = (bossStage ? 2.1 : 3.2) + Math.random() * 1.4;
          fireCitadelShot();
        }
      }

      // 6. 敌方能量弹飞行 + 命中我方母舰
      updateEnemyShots(dt);
      // 本帧若已被击沉，跳过后续开火（下一帧进入战败冻结分支）
      if (defeated) {
        updateEffects(rawDt);
        renderScene(elapsed);
        return;
      }

      // 7. 母舰主炮自动开火
      shipMainCooldown -= dt;
      if (shipMainCooldown <= 0 && (enemies.length > 0 || enemyShots.length > 0)) {
        shipMainCooldown = 1 / Data.getWeaponFireRate("main_array", state.weapons.main_array.lv, 1);
        fireMothershipMain();
      }

      // 8. 所有悬浮霓虹炮台自动开火
      for (let i = 0; i < turretEntities.length; i++) {
        const te = turretEntities[i];
        te.cooldown -= dt;
        if (te.recoil > 0) te.recoil = Math.max(0, te.recoil - rawDt * 5.5);
        if (te.flash > 0) te.flash = Math.max(0, te.flash - rawDt * 8.5);
        if (te.cooldown <= 0 && (enemies.length > 0 || enemyShots.length > 0)) {
          const wState = state.weapons[te.data.weaponId];
          const rate = Data.getWeaponFireRate(te.data.weaponId, wState.lv, te.data.mergeTier);
          te.cooldown = fireTurret(te) ? 1 / rate : 0.14;
        }
      }

      // 9. 护卫战机群穿梭巡航并扫射（复刻图一星际战机穿梭空战感）
      for (let i = 0; i < droneEntities.length; i++) {
        const d = droneEntities[i];
        const target = findTarget(d.x, d.y, W * 0.72, false);
        const incoming = findIncomingShot(d.x, d.y, W * 0.4);
        const goalX = target ? Math.max(W * 0.25, target.x - 135) : W * (0.34 + Math.sin(elapsed * 0.9 + d.phase) * 0.14);
        const goalY = target
          ? target.y + Math.sin(elapsed * 2.4 + d.phase) * 95
          : H * d.orbitY + Math.cos(elapsed * 1.4 + d.phase) * 75;

        const desiredVx = (goalX - d.x) * 2.1;
        const desiredVy = (goalY - d.y) * 2.1;
        d.vx += (desiredVx - d.vx) * Math.min(1, dt * 3.4);
        d.vy += (desiredVy - d.vy) * Math.min(1, dt * 3.4);
        const spd = Math.hypot(d.vx, d.vy);
        if (spd > 280) {
          d.vx = (d.vx / spd) * 280;
          d.vy = (d.vy / spd) * 280;
        }
        d.x = Math.max(30, Math.min(W - 40, d.x + d.vx * dt));
        d.y = Math.max(30, Math.min(H - 30, d.y + d.vy * dt));
        d.angle = Math.atan2(d.vy, d.vx);

        d.trail.push({ x: d.x, y: d.y });
        if (d.trail.length > 10) d.trail.shift();

        d.cooldown -= dt;
        if (d.cooldown <= 0 && incoming) {
          const wState = state.weapons.escort_drone;
          d.cooldown = 1 / Data.getWeaponFireRate("escort_drone", wState.lv, 1);
          interceptShot(incoming, d.x, d.y, 0x5ce1e6);
        } else if (d.cooldown <= 0 && target && !target.dead) {
          const wState = state.weapons.escort_drone;
          const dmg = Data.getWeaponDamage("escort_drone", wState.lv, 1, state.mothershipLv);
          d.cooldown = 1 / Data.getWeaponFireRate("escort_drone", wState.lv, 1);
          spawnBeam(d.x, d.y, target.x, target.y, 0x5ce1e6, 1.8, 0.14);
          damageEnemy(target, dmg);
          spawnSparks(target.x, target.y, 0x5ce1e6, 3, 100);
        }
      }

      // 10. 追踪导弹更新
      for (let i = missiles.length - 1; i >= 0; i--) {
        const m = missiles[i];
        m.life += dt;
        if (m.life > 3.2) {
          missiles.splice(i, 1);
          continue;
        }
        if (!m.target || m.target.dead) {
          m.target = findTarget(m.x, m.y, W, false);
        }
        if (m.target && !m.target.dead) {
          const ang = Math.atan2(m.target.y - m.y, m.target.x - m.x);
          const tvx = Math.cos(ang) * 440;
          const tvy = Math.sin(ang) * 440;
          m.vx += (tvx - m.vx) * Math.min(1, dt * 6.5);
          m.vy += (tvy - m.vy) * Math.min(1, dt * 6.5);
        }
        m.x += m.vx * dt;
        m.y += m.vy * dt;
        m.trail.push({ x: m.x, y: m.y });
        if (m.trail.length > 11) m.trail.shift();

        if (m.target && !m.target.dead && Math.hypot(m.target.x - m.x, m.target.y - m.y) < 26) {
          spawnShockwave(m.x, m.y, m.color, m.splashPx);
          spawnSparks(m.x, m.y, m.color, 10, 175);
          for (let j = 0; j < enemies.length; j++) {
            const e = enemies[j];
            if (!e.dead && Math.hypot(e.x - m.x, e.y - m.y) <= m.splashPx) {
              damageEnemy(e, m.dmg);
            }
          }
          missiles.splice(i, 1);
        }
      }

      // 12. 更新粒子与光束生命周期
      updateEffects(rawDt);

      // 13. 渲染纯平面霓虹宇宙主战场
      renderScene(elapsed);

      // 14. 同步 HUD 与自动存档
      if (cb.onFrame) {
        cb.onFrame({
          state: state,
          econ: econ,
          goldTickProgress: goldTickAcc,
          shipHp: shipHp,
          shipMaxHp: shipStats.maxHp,
          shipShield: shipShield,
          shipMaxShield: shipStats.maxShield,
          stageCfg: stageCfg,
          stageKills: stageKills,
          stageTotal: stageCfg.totalCount,
          enemiesAlive: enemies.length,
          defeated: defeated,
          intercepts: interceptCount,
        });
      }

      saveTimer += rawDt;
      if (saveTimer >= 5.0) {
        saveTimer = 0;
        saveState(state);
      }
    }

    // 特效生命周期更新（战败冻结时也要跑，保证爆炸/飘字能正常演完）
    function updateEffects(rawDt) {
      for (let i = beams.length - 1; i >= 0; i--) {
        beams[i].life += rawDt;
        if (beams[i].life >= beams[i].maxLife) beams.splice(i, 1);
      }
      for (let i = shockwaves.length - 1; i >= 0; i--) {
        shockwaves[i].life += rawDt;
        if (shockwaves[i].life >= shockwaves[i].maxLife) shockwaves.splice(i, 1);
      }
      for (let i = warpBeams.length - 1; i >= 0; i--) {
        warpBeams[i].life += rawDt;
        if (warpBeams[i].life >= warpBeams[i].maxLife) warpBeams.splice(i, 1);
      }
      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i];
        s.life += rawDt;
        if (s.life >= s.maxLife) {
          sparks.splice(i, 1);
        } else {
          s.x += s.vx * rawDt;
          s.y += s.vy * rawDt;
          s.vx *= 0.96;
          s.vy *= 0.96;
        }
      }
      for (let i = floatTexts.length - 1; i >= 0; i--) {
        floatTexts[i].life += rawDt;
        floatTexts[i].y -= 26 * rawDt;
        if (floatTexts[i].life >= floatTexts[i].maxLife) floatTexts.splice(i, 1);
      }
    }

    function renderScene(t) {
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // 深邃纯黑宇宙背景（完美贴合参考图的高对比霓虹黑底）
      ctx.fillStyle = "#020309";
      ctx.fillRect(0, 0, W, H);

      // 轻微震屏偏移
      if (shake > 0.2) {
        ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
      }

      // 1. 缓慢流动的视差星空：整片星野自右向左漂移，模拟母舰持续向前推进
      // 注：与游戏速度倍率无关，始终用真实帧时间，保证背景恒定缓慢
      for (let i = 0; i < stars.length; i++) {
        const st = stars[i];
        // 自右向左：nx 减小；越靠前的层越快
        st.nx -= (st.drift * Math.min(0.05, frameDt)) / Math.max(1, W);
        st.ny += st.vny * Math.min(0.05, frameDt);
        // 从左侧出场后从右侧重新进入（无缝循环）
        if (st.nx < -0.02) st.nx += 1.04;
        if (st.ny > 1.02) st.ny -= 1.04;
        else if (st.ny < -0.02) st.ny += 1.04;

        const px = st.nx * W;
        const py = st.ny * H;
        const alpha = (0.2 + 0.5 * st.depth) * (0.62 + 0.38 * Math.sin(t * st.speed + st.phase));
        ctx.fillStyle = st.color;
        ctx.globalAlpha = alpha;

        if (st.streak) {
          // 最近层带极短拖尾，方向与运动一致（向右拖出），强化前进感
          const tail = Math.max(2.5, st.drift * 0.35);
          ctx.strokeStyle = st.color;
          ctx.lineWidth = st.r * 0.9;
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(px + tail, py);
          ctx.lineTo(px, py);
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.arc(px, py, st.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;

      // 2. 已解锁但未占用的极淡虚线星位提示（不破坏深空纯净感）
      const unlocked = Data.getMothershipStats(state.mothershipLv).padSlots;
      const occupied = {};
      state.turrets.forEach(function (tr) {
        occupied[tr.padId] = true;
      });
      ctx.save();
      ctx.setLineDash([4, 5]);
      ctx.strokeStyle = "rgba(0, 229, 255, 0.14)";
      ctx.lineWidth = 1;
      for (let i = 0; i < unlocked; i++) {
        if (occupied[i]) continue;
        const p = padCoords(i);
        ctx.beginPath();
        ctx.arc(p.x, p.y, 13, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();

      // 3. 右侧敌方巨型霓虹星环堡垒
      const cp = citadelPos();
      Neon.drawEnemyCitadel(ctx, cp.x, cp.y, t, stageCfg ? stageCfg.tint : 0xc94bff, stageCfg && stageCfg.isBossStage);

      // 4. 左侧无限进化平面霓虹母舰
      const sp = shipPos();
      const bobY = Math.sin(t * 2.0) * 5.5;
      const mainCount = state.weapons.main_array ? state.weapons.main_array.count : 1;
      shipMuzzles = Neon.drawMothership(ctx, sp.x, sp.y + bobY, state.mothershipLv, mainCount, t, shipHitFlash);

      // 5. 战场悬浮霓虹武器炮台阵
      for (let i = 0; i < turretEntities.length; i++) {
        Neon.drawTurretPod(ctx, turretEntities[i], t);
      }

      // 6. 护卫战机尾迹与机身
      for (let i = 0; i < droneEntities.length; i++) {
        const d = droneEntities[i];
        if (d.trail.length > 1) {
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          ctx.beginPath();
          for (let k = 0; k < d.trail.length; k++) {
            if (k === 0) ctx.moveTo(d.trail[k].x, d.trail[k].y);
            else ctx.lineTo(d.trail[k].x, d.trail[k].y);
          }
          ctx.strokeStyle = "rgba(255, 160, 40, 0.35)";
          ctx.lineWidth = 2.2;
          ctx.stroke();
          ctx.restore();
        }
        Neon.drawEscortFighter(ctx, d);
      }

      // 7. 敌方舰群与多环 BOSS
      for (let i = 0; i < enemies.length; i++) {
        Neon.drawEnemy(ctx, enemies[i], t);
      }

      // 8. 追踪导弹与尾焰
      for (let i = 0; i < missiles.length; i++) {
        const m = missiles[i];
        if (m.trail.length > 1) {
          Neon.neonStroke(
            ctx,
            function (c) {
              for (let k = 0; k < m.trail.length; k++) {
                if (k === 0) c.moveTo(m.trail[k].x, m.trail[k].y);
                else c.lineTo(m.trail[k].x, m.trail[k].y);
              }
            },
            m.color,
            1.6,
            false
          );
        }
        Neon.drawGlow(ctx, m.x, m.y, 13, m.color, 0.9);
      }

      // 9. 敌方母舰射出的能量弹（霓虹粉红脉冲弹，可被我方拦截）
      for (let i = 0; i < enemyShots.length; i++) {
        const s = enemyShots[i];
        if (s.trail.length > 1) {
          Neon.neonStroke(
            ctx,
            function (c) {
              for (let k = 0; k < s.trail.length; k++) {
                if (k === 0) c.moveTo(s.trail[k].x, s.trail[k].y);
                else c.lineTo(s.trail[k].x, s.trail[k].y);
              }
            },
            s.color,
            2.2,
            false
          );
        }
        const pulse = 1 + Math.sin(t * 16 + i) * 0.16;
        Neon.drawGlow(ctx, s.x, s.y, s.r * 3.1 * pulse, s.color, 0.85);
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r * 0.42, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 10. 多层叠加高能霓虹激光束
      for (let i = 0; i < beams.length; i++) {
        const b = beams[i];
        const fade = 1 - b.life / b.maxLife;
        ctx.save();
        ctx.globalAlpha = fade;
        Neon.neonStroke(
          ctx,
          function (c) {
            c.moveTo(b.x1, b.y1);
            c.lineTo(b.x2, b.y2);
          },
          b.color,
          b.width,
          true
        );
        Neon.drawGlow(ctx, b.x2, b.y2, b.width * 7, b.color, 0.85 * fade);
        ctx.restore();
      }

      // 11. 扩张霓虹冲击波环
      for (let i = 0; i < shockwaves.length; i++) {
        const sw = shockwaves[i];
        const p = sw.life / sw.maxLife;
        const rad = 8 + (1 - Math.pow(1 - p, 3)) * sw.maxR;
        ctx.save();
        ctx.globalAlpha = 1 - p;
        Neon.neonStroke(
          ctx,
          function (c) {
            c.arc(sw.x, sw.y, rad, 0, Math.PI * 2);
          },
          sw.color,
          2.2,
          true
        );
        ctx.restore();
      }

      // 12. 顶部购物篮派发跃迁光柱（从屏幕上沿直落炮位/母舰）
      for (let i = 0; i < warpBeams.length; i++) {
        const wb = warpBeams[i];
        const p = wb.life / wb.maxLife;
        const fade = 1 - p;
        const halfW = wb.radius * (1 - p * 0.7);
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = fade * 0.85;
        const g = ctx.createLinearGradient(wb.x - halfW, 0, wb.x + halfW, 0);
        g.addColorStop(0, Neon.hexToRgba(wb.color, 0));
        g.addColorStop(0.35, Neon.hexToRgba(wb.color, 0.65));
        g.addColorStop(0.5, "#ffffff");
        g.addColorStop(0.65, Neon.hexToRgba(wb.color, 0.65));
        g.addColorStop(1, Neon.hexToRgba(wb.color, 0));
        ctx.fillStyle = g;
        ctx.fillRect(wb.x - halfW, 0, halfW * 2, wb.y);
        ctx.restore();
        Neon.drawGlow(ctx, wb.x, wb.y, halfW * 2.2, wb.color, fade);
      }

      // 13. 霓虹爆炸火花
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (let i = 0; i < sparks.length; i++) {
        const spk = sparks[i];
        const fade = 1 - spk.life / spk.maxLife;
        ctx.globalAlpha = fade;
        ctx.fillStyle = spk.color;
        ctx.beginPath();
        ctx.arc(spk.x, spk.y, spk.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // 14. 飘字提示（金币、合体、进化）
      for (let i = 0; i < floatTexts.length; i++) {
        const ft = floatTexts[i];
        const fade = 1 - Math.pow(ft.life / ft.maxLife, 2);
        ctx.save();
        ctx.globalAlpha = fade;
        ctx.font = "800 " + ft.size + 'px ui-monospace, Menlo, "PingFang SC", sans-serif';
        ctx.textAlign = "center";
        ctx.shadowColor = ft.color;
        ctx.shadowBlur = 10;
        ctx.fillStyle = ft.color;
        ctx.fillText(ft.text, ft.x, ft.y);
        ctx.restore();
      }

      ctx.restore();
    }

    function resize() {
      const parent = canvasMain.parentElement;
      if (!parent) return;
      W = Math.max(360, parent.clientWidth);
      H = Math.max(260, parent.clientHeight);
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvasMain.width = Math.round(W * dpr);
      canvasMain.height = Math.round(H * dpr);
      // 同步所有炮台坐标到新画布比例
      turretEntities.forEach(function (te) {
        const p = padCoords(te.data.padId);
        te.x = p.x;
        te.y = p.y;
      });
    }

    canvasMain.addEventListener("pointerdown", function () {
      Audio.unlock();
    });
    window.addEventListener("resize", resize);

    syncShipStats(true);
    resize();
    rebuildTurrets();
    syncDrones();
    startStage(state.stage, true);
    requestAnimationFrame(tick);

    return {
      getState: function () {
        return state;
      },
      isDefeated: function () {
        return defeated;
      },
      // 调试钩子：用于验证敌军包围与敌方弹幕/拦截行为
      debugState: function () {
        return {
          defeated: defeated,
          intercepts: interceptCount,
          enemyCount: enemies.length,
          enemies: enemies.map(function (e) {
            const rp = enemyReachPos(e);
            return {
              type: e.typeKey,
              x: Math.round(e.x),
              y: Math.round(e.y),
              attacking: e.attacking,
              distReach: Math.round(Math.hypot(rp.x - e.x, rp.y - e.y)),
              reach: { x: Math.round(rp.x), y: Math.round(rp.y) },
              hp: Math.round(e.hp),
            };
          }),
          shots: enemyShots.map(function (s) {
            return { x: Math.round(s.x), y: Math.round(s.y) };
          }),
          ship: { x: Math.round(shipPos().x), y: Math.round(shipPos().y), r: Math.round(shipRadius()) },
        };
      },
      upgradeMothership: upgradeMothership,
      deployWeapon: deployWeapon,
      upgradeWeapon: upgradeWeapon,
      reviveAndRestart: reviveAndRestart,
      goStage: function (s) {
        const clamped = Math.max(1, Math.min(Math.max(1, state.maxStage), Math.floor(s)));
        // 战败状态下切关视为重整（满血）；正常切关不白送回血，避免刷关回血漏洞
        if (defeated) {
          defeated = false;
          syncShipStats(true);
        }
        startStage(clamped, true);
        saveState(state);
      },
      goEndless: function () {
        if (state.maxStage < 101) state.maxStage = 101;
        defeated = false;
        syncShipStats(true);
        startStage(Math.max(101, state.stage), true);
        saveState(state);
      },
      setSpeed: function (sp) {
        state.speed = sp;
        saveState(state);
      },
      setAutoNext: function (v) {
        state.autoNext = !!v;
        saveState(state);
      },
      resetCamera: function () {},
      resetSave: function () {
        localStorage.removeItem(SAVE_KEY);
        state = createInitialState();
        defeated = false;
        interceptCount = 0;
        syncShipStats(true);
        rebuildTurrets();
        syncDrones();
        startStage(1, true);
        saveState(state);
      },
      resize: resize,
    };
  }

  return { createEngine: createEngine };
})();
