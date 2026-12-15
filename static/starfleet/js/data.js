"use strict";
// =====================================================================
//  霓虹母舰 · 游戏核心数值、武器库、母舰进化链与 100 关星海波次配置
// =====================================================================
window.StarfleetData = (function () {
  // 数字格式化：兼顾早期精确与后期大数可读性
  function fmtNum(n) {
    if (!isFinite(n)) return "∞";
    const abs = Math.abs(n);
    if (abs < 1000) return Math.floor(n).toString();
    if (abs < 10000) return Math.floor(n).toLocaleString("en-US");
    const units = ["K", "M", "B", "T", "Qa", "Qi", "Sx", "Sp", "Oc"];
    let idx = -1;
    let val = n;
    while (Math.abs(val) >= 1000 && idx < units.length - 1) {
      val /= 1000;
      idx++;
    }
    const fixed = Math.abs(val) >= 100 ? 0 : Math.abs(val) >= 10 ? 1 : 2;
    return val.toFixed(fixed) + units[idx];
  }

  function fmtRate(n) {
    if (n < 10) return n.toFixed(1);
    if (n < 1000) return Math.round(n).toString();
    return fmtNum(n);
  }

  // ===================================================================
  //  母舰进化形态（无限升级，等级越高外观越霸气炫酷）
  // ===================================================================
  const MOTHERSHIP_TIERS = [
    {
      tier: 1,
      minLv: 1,
      name: "侦察护卫舰",
      en: "SCOUT FRIGATE",
      color: 0x00e5ff,
      accent: 0xff9d2e,
      desc: "轻型双引擎护卫舰体，装备基础离子主炮",
    },
    {
      tier: 2,
      minLv: 3,
      name: "堡垒战列艇",
      en: "BUNKER CORVETTE",
      color: 0xff9d2e,
      accent: 0x00e5ff,
      desc: "加装重型侧翼装甲与四联矢量推进器",
    },
    {
      tier: 3,
      minLv: 6,
      name: "先锋巡洋舰",
      en: "VANGUARD CRUISER",
      color: 0xffb03b,
      accent: 0x39ff6a,
      desc: "展开后掠式星翼与背部旋转聚能环",
    },
    {
      tier: 4,
      minLv: 10,
      name: "无畏级母舰",
      en: "DREADNOUGHT CARRIER",
      color: 0xff8c24,
      accent: 0xc94bff,
      desc: "多层复合战舰装甲、双舷炮甲板与双层护盾光环",
    },
    {
      tier: 5,
      minLv: 15,
      name: "霸主泰坦舰",
      en: "SOVEREIGN TITAN",
      color: 0xff7043,
      accent: 0x00e5ff,
      desc: "展开巨型光刃能量翼与三重反向星环反应堆",
    },
    {
      tier: 6,
      minLv: 22,
      name: "星穹利维坦",
      en: "CELESTIAL LEVIATHAN",
      color: 0xc94bff,
      accent: 0xffd166,
      desc: "悬浮晶体背鳍、环绕轨道能量塔与星穹光冕",
    },
    {
      tier: 7,
      minLv: 30,
      name: "欧米茄灭星母舰",
      en: "OMEGA STAR-EATER",
      color: 0xffd166,
      accent: 0xff3b9a,
      desc: "超新星反应核心与全息卫星阵，每升 5 级持续觉醒更高阶光翼",
    },
  ];

  // 根据母舰当前等级获取视觉形态信息（支持 30 级以上无限强化形态）
  function getMothershipTier(lv) {
    let cur = MOTHERSHIP_TIERS[0];
    for (let i = 0; i < MOTHERSHIP_TIERS.length; i++) {
      if (lv >= MOTHERSHIP_TIERS[i].minLv) cur = MOTHERSHIP_TIERS[i];
    }
    const extraAscension = lv >= 35 ? Math.floor((lv - 30) / 5) : 0;
    const roman = ["", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];
    const suffix =
      extraAscension > 0
        ? " · 超限 " + (roman[extraAscension] || "MK." + (extraAscension + 1))
        : "";
    return {
      tier: cur.tier,
      ascension: extraAscension,
      name: cur.name + suffix,
      en: cur.en + (extraAscension > 0 ? " +" + extraAscension : ""),
      color: cur.color,
      accent: cur.accent,
      desc: cur.desc,
      // 距离下一次形态进化的等级提示
      nextTierLv: (function () {
        for (let i = 0; i < MOTHERSHIP_TIERS.length; i++) {
          if (MOTHERSHIP_TIERS[i].minLv > lv) return MOTHERSHIP_TIERS[i].minLv;
        }
        return Math.floor(lv / 5) * 5 + 5;
      })(),
    };
  }

  // 母舰核心升级费用（无限升级）
  function getMothershipCost(lv) {
    return Math.round(55 * Math.pow(1.34, lv - 1) + lv * 15);
  }

  // 母舰属性：血量、护盾、每秒自修、全军伤害光环、允许部署的地面炮塔上限
  function getMothershipStats(lv) {
    const maxHp = Math.round(600 * Math.pow(1.24, lv - 1) + lv * 180);
    const maxShield = Math.round(350 * Math.pow(1.25, lv - 1) + lv * 120);
    const regenPerSec = Math.round((maxHp * 0.03 + maxShield * 0.06));
    const dpsAura = Math.pow(1.17, lv - 1) * (1 + (lv - 1) * 0.08);
    // 地面炮台解锁格数：初始 6 格，随母舰升级逐步解锁全部 24 格
    const padSlots = Math.min(24, 6 + Math.floor((lv - 1) * 1.1));
    // 护卫战机同时在场上上限
    const maxDrones = Math.min(18, 3 + Math.floor(lv / 2));
    return { maxHp, maxShield, regenPerSec, dpsAura, padSlots, maxDrones };
  }

  // ===================================================================
  //  购物篮武器系统配置（购买即派发到战场，且全部可无限升级）
  // ===================================================================
  const WEAPONS = [
    {
      id: "main_array",
      kind: "ship", // 挂载在母舰舰体上的内置主炮阵列
      name: "母舰主炮",
      en: "SHIP ARRAY",
      short: "主炮连射",
      color: "#ffd166",
      hex: 0xffd166,
      deployBaseCost: 45,
      deployScale: 1.38,
      upgradeBaseCost: 40,
      upgradeScale: 1.31,
      baseDmg: 20,
      fireRate: 1.9,
      range: 30,
      maxUnits: 12, // 每增购一级增加一门舰载炮口（满 12 门后自动强化倍伤）
      desc: "强化母舰舰首与侧舷离子主炮，自动倾泻高能光弹",
    },
    {
      id: "minigun",
      kind: "turret",
      name: "双联加特林",
      en: "TWIN MINIGUN",
      short: "极速扫射",
      color: "#ff8822",
      hex: 0xff8822,
      deployBaseCost: 35,
      deployScale: 1.33,
      upgradeBaseCost: 45,
      upgradeScale: 1.30,
      baseDmg: 10,
      fireRate: 5.5,
      range: 17,
      padBias: "front", // 优先部署在前排与右侧火力位
      desc: "高速旋转双管机炮，炽橙弹幕持续压制敌群",
    },
    {
      id: "acid_beam",
      kind: "turret",
      name: "酸能射线炮",
      en: "ACID PLASMA",
      short: "激光减速",
      color: "#39ff6a",
      hex: 0x39ff6a,
      deployBaseCost: 65,
      deployScale: 1.34,
      upgradeBaseCost: 60,
      upgradeScale: 1.30,
      baseDmg: 26,
      fireRate: 2.3,
      range: 19,
      slowFactor: 0.62,
      slowDuration: 2.0,
      padBias: "top", // 对应参考图左上霓虹绿光束炮阵
      desc: "高能荧光绿射线炮，灼烧护甲并大幅减速敌人",
    },
    {
      id: "railgun",
      kind: "turret",
      name: "磁轨离子炮",
      en: "ION RAILGUN",
      short: "直线贯穿",
      color: "#00e5ff",
      hex: 0x00e5ff,
      deployBaseCost: 110,
      deployScale: 1.35,
      upgradeBaseCost: 90,
      upgradeScale: 1.31,
      baseDmg: 58,
      fireRate: 1.15,
      range: 23,
      pierce: 4,
      padBias: "bottom", // 对应参考图左下电光蓝离子炮
      desc: "穿透型电青磁轨激光，一发贯穿整排敌方单位",
    },
    {
      id: "nova_laser",
      kind: "turret",
      name: "新星虚空炮",
      en: "NOVA LASER",
      short: "紫爆范围",
      color: "#c94bff",
      hex: 0xc94bff,
      deployBaseCost: 175,
      deployScale: 1.36,
      upgradeBaseCost: 135,
      upgradeScale: 1.31,
      baseDmg: 72,
      fireRate: 1.05,
      range: 21,
      splashRadius: 4.2,
      padBias: "mid", // 对应参考图紫光新星炮
      desc: "霓虹紫新星重炮，命中后引爆扩张冲击波造成范围伤害",
    },
    {
      id: "missile_pod",
      kind: "turret",
      name: "风暴导弹巢",
      en: "STORM MISSILE",
      short: "追踪齐射",
      color: "#ff477e",
      hex: 0xff477e,
      deployBaseCost: 260,
      deployScale: 1.37,
      upgradeBaseCost: 190,
      upgradeScale: 1.32,
      baseDmg: 62,
      fireRate: 0.9,
      salvo: 3,
      range: 25,
      splashRadius: 3.1,
      padBias: "rear",
      desc: "一次齐射多枚追踪霓虹导弹，抛物线覆盖打击全场",
    },
    {
      id: "escort_drone",
      kind: "drone",
      name: "护卫战机群",
      en: "ESCORT DRONE",
      short: "自动巡航",
      color: "#5ce1e6",
      hex: 0x5ce1e6,
      deployBaseCost: 95,
      deployScale: 1.36,
      upgradeBaseCost: 85,
      upgradeScale: 1.30,
      baseDmg: 22,
      fireRate: 3.2,
      range: 18,
      desc: "从母舰出击的自主霓虹战机，盘旋追击并扫射敌舰",
    },
  ];

  const WEAPON_MAP = {};
  WEAPONS.forEach(function (w) {
    WEAPON_MAP[w.id] = w;
  });

  function getDeployCost(wId, currentCount) {
    const w = WEAPON_MAP[wId];
    return Math.round(w.deployBaseCost * Math.pow(w.deployScale, currentCount));
  }

  function getWeaponUpgradeCost(wId, currentLv) {
    const w = WEAPON_MAP[wId];
    return Math.round(w.upgradeBaseCost * Math.pow(w.upgradeScale, currentLv - 1));
  }

  // 单个武器单位的当前伤害（含武器等级 + 炮台合成阶数 + 母舰光环）
  function getWeaponDamage(wId, weaponLv, mergeTier, mothershipLv) {
    const w = WEAPON_MAP[wId];
    const lvMult = Math.pow(1.23, weaponLv - 1) * (1 + (weaponLv - 1) * 0.25);
    const tierMult = Math.pow(1.85, (mergeTier || 1) - 1);
    const shipAura = getMothershipStats(mothershipLv).dpsAura;
    return w.baseDmg * lvMult * tierMult * shipAura;
  }

  // 武器射速随等级小幅提升，保持画面爽快而不卡顿
  function getWeaponFireRate(wId, weaponLv, mergeTier) {
    const w = WEAPON_MAP[wId];
    const bonus = 1 + Math.min(1.4, (weaponLv - 1) * 0.04 + ((mergeTier || 1) - 1) * 0.12);
    return w.fireRate * bonus;
  }

  // ===================================================================
  //  24 个斜视 3D 战场炮台部署位（对称交错火力网，复刻参考图交叉射线美学）
  // ===================================================================
  const TURRET_PADS = [
    // 上侧弧线阵地（酸能绿 & 紫光炮视角绝佳）
    { id: 0, x: -7.5, z: -6.8, bias: "top" },
    { id: 1, x: -3.5, z: -7.5, bias: "top" },
    { id: 2, x: 0.8, z: -7.2, bias: "mid" },
    { id: 3, x: 4.8, z: -6.2, bias: "front" },

    // 下侧弧线阵地（电光蓝 & 炽橙加特林近景震撼）
    { id: 4, x: -7.5, z: 6.8, bias: "bottom" },
    { id: 5, x: -3.5, z: 7.5, bias: "bottom" },
    { id: 6, x: 0.8, z: 7.2, bias: "front" },
    { id: 7, x: 4.8, z: 6.2, bias: "front" },

    // 中近翼防卫圈
    { id: 8, x: -5.5, z: -3.6, bias: "mid" },
    { id: 9, x: -5.5, z: 3.6, bias: "bottom" },
    { id: 10, x: -1.4, z: -4.2, bias: "top" },
    { id: 11, x: -1.4, z: 4.2, bias: "mid" },

    // 前沿突击火力点
    { id: 12, x: 2.8, z: -3.6, bias: "front" },
    { id: 13, x: 2.8, z: 3.6, bias: "front" },
    { id: 14, x: -9.8, z: -9.0, bias: "rear" },
    { id: 15, x: -9.8, z: 9.0, bias: "rear" },

    // 外扩重装阵地（母舰升级解锁）
    { id: 16, x: -6.0, z: -9.6, bias: "top" },
    { id: 17, x: -6.0, z: 9.6, bias: "bottom" },
    { id: 18, x: -1.5, z: -9.8, bias: "mid" },
    { id: 19, x: -1.5, z: 9.8, bias: "mid" },
    { id: 20, x: 6.8, z: -8.6, bias: "front" },
    { id: 21, x: 6.8, z: 8.6, bias: "front" },
    { id: 22, x: -9.2, z: -4.8, bias: "rear" },
    { id: 23, x: -9.2, z: 4.8, bias: "rear" },
  ];

  // ===================================================================
  //  10 大星域 × 10 关 = 100 关战役 + 101+ 无尽模式
  // ===================================================================
  const SECTORS = [
    { name: "霓虹星域前哨", en: "NEON FRONTIER", tint: 0x00e5ff, fog: 0x040917 },
    { name: "棱镜虫群带", en: "PRISM SWARM", tint: 0x39ff6a, fog: 0x041210 },
    { name: "赛博堡垒裂谷", en: "CYBER BASTION", tint: 0xff8822, fog: 0x120906 },
    { name: "等离子风暴廊道", en: "PLASMA STORM", tint: 0x48a8ff, fog: 0x050b1c },
    { name: "虚空主宰星区", en: "VOID DOMINION", tint: 0xc94bff, fog: 0x10051b },
    { name: "猩红无畏防线", en: "CRIMSON LINE", tint: 0xff3b6b, fog: 0x16050b },
    { name: "星界奇点带", en: "ASTRAL SINGULARITY", tint: 0x00ffd5, fog: 0x031317 },
    { name: "亥伯龙要塞", en: "HYPERION CITADEL", tint: 0xffb830, fog: 0x140d05 },
    { name: "日蚀枢纽", en: "ECLIPSE NEXUS", tint: 0xa066ff, fog: 0x0d061c },
    { name: "欧米茄核心 · 决战", en: "OMEGA CORE", tint: 0xffd166, fog: 0x160912 },
  ];

  // 10 种霓虹几何体敌人原型（复刻参考图发光三角/方块/棱柱等赛博造型）
  const ENEMY_TYPES = {
    tri_scout: {
      name: "三角突袭艇",
      shape: "tri",
      color: 0xff49db,
      hpMult: 0.72,
      speed: 4.6,
      dmgMult: 0.8,
      goldMult: 0.9,
      scale: 0.95,
    },
    cube_trooper: {
      name: "赛博方块兵",
      shape: "cube",
      color: 0x00e5ff,
      hpMult: 1.0,
      speed: 3.3,
      dmgMult: 1.0,
      goldMult: 1.0,
      scale: 1.05,
    },
    diamond_lancer: {
      name: "棱晶枪骑",
      shape: "diamond",
      color: 0x39ff6a,
      hpMult: 1.15,
      speed: 4.1,
      dmgMult: 1.15,
      goldMult: 1.15,
      scale: 1.1,
    },
    hex_tank: {
      name: "六角重装艇",
      shape: "hex",
      color: 0xff9d2e,
      hpMult: 2.35,
      speed: 2.1,
      dmgMult: 1.65,
      goldMult: 1.8,
      scale: 1.45,
    },
    prism_stealth: {
      name: "虚空幽灵棱柱",
      shape: "prism",
      color: 0xc94bff,
      hpMult: 1.4,
      speed: 4.8,
      dmgMult: 1.3,
      goldMult: 1.35,
      scale: 1.15,
    },
    ring_carrier: {
      name: "星环巡逻舰",
      shape: "ring",
      color: 0xff477e,
      hpMult: 3.1,
      speed: 1.85,
      dmgMult: 1.9,
      goldMult: 2.3,
      scale: 1.65,
    },
    mini_boss: {
      name: "星区精英母体",
      shape: "miniboss",
      color: 0xffaa2b,
      hpMult: 7.5,
      speed: 1.55,
      dmgMult: 3.2,
      goldMult: 6.0,
      scale: 2.25,
      isBoss: true,
    },
    sector_boss: {
      name: "星域主宰战舰",
      shape: "boss",
      color: 0xc94bff,
      hpMult: 15.0,
      speed: 1.25,
      dmgMult: 5.0,
      goldMult: 14.0,
      scale: 3.0,
      isBoss: true,
    },
    omega_boss: {
      name: "欧米茄终极核心",
      shape: "omega",
      color: 0xffd166,
      hpMult: 26.0,
      speed: 1.05,
      dmgMult: 7.5,
      goldMult: 35.0,
      scale: 3.7,
      isBoss: true,
    },
  };

  // 生成第 stage 关（1~100 及 101+ 无尽）的完整波次数据
  function getStageConfig(stage) {
    const s = Math.max(1, Math.floor(stage));
    const sectorIdx = Math.min(9, Math.floor((s - 1) / 10));
    const sector = SECTORS[sectorIdx];
    const isOmega = s === 100 || (s > 100 && s % 20 === 0);
    const isSectorBoss = !isOmega && s % 10 === 0;
    const isMiniBoss = !isOmega && !isSectorBoss && s % 5 === 0;

    // 血量、金币与伤害随关卡平滑递进
    const baseHp = Math.round(34 * Math.pow(1.132, s - 1) * (1 + s * 0.045));
    const baseGold = Math.round(9 * Math.pow(1.116, s - 1) * (1 + s * 0.035));
    const baseDmg = Math.round(14 * Math.pow(1.135, s - 1) + s * 4);

    // 根据关卡阶段解锁更丰富的怪物组合
    const pool = ["tri_scout", "cube_trooper"];
    if (s >= 3) pool.push("diamond_lancer");
    if (s >= 6) pool.push("hex_tank");
    if (s >= 11) pool.push("prism_stealth");
    if (s >= 18) pool.push("ring_carrier");

    const normalCount = Math.min(34, 10 + Math.floor(s * 0.32) + (s % 10 === 0 ? 4 : 0));
    const spawnInterval = Math.max(0.28, 1.05 - Math.min(0.68, s * 0.008));

    const queue = [];
    for (let i = 0; i < normalCount; i++) {
      // 同一关内有序穿插不同造型敌人，开局立即刷出首批敌舰快速开火
      const pick = pool[(i * 3 + s) % pool.length];
      queue.push({ type: pick, delay: i === 0 ? 0.05 : i === 1 ? 0.25 : spawnInterval });
    }
    if (isOmega) {
      queue.push({ type: "omega_boss", delay: 1.4 });
    } else if (isSectorBoss) {
      queue.push({ type: "sector_boss", delay: 1.2 });
    } else if (isMiniBoss) {
      queue.push({ type: "mini_boss", delay: 1.0 });
    }

    const stageClearBonus = Math.round(baseGold * (isOmega ? 28 : isSectorBoss ? 14 : isMiniBoss ? 7 : 3.5));

    return {
      stage: s,
      sectorIdx: sectorIdx,
      sectorName: s > 100 ? "无尽星海 · 深度 " + (s - 100) : sector.name,
      sectorEn: s > 100 ? "ENDLESS SECTOR" : sector.en,
      tint: sector.tint,
      fog: sector.fog,
      baseHp: baseHp,
      baseGold: baseGold,
      baseDmg: baseDmg,
      isBossStage: isOmega || isSectorBoss || isMiniBoss,
      bossLabel: isOmega ? "终极 BOSS" : isSectorBoss ? "星域 BOSS" : isMiniBoss ? "精英首领" : "",
      queue: queue,
      totalCount: queue.length,
      clearBonus: stageClearBonus,
    };
  }

  // 计算每秒金币产出与击杀加速倍率（核心机制 1：击杀越多金币加速越快）
  function calcGoldPerSec(state) {
    // 击杀加速倍率：每击杀一只怪物永久加速，前期肉眼可见快速抬升，后期平滑增长
    const k = state.totalKills || 0;
    const killSpeedMult = 1 + k * 0.03 + Math.pow(k, 0.78) * 0.14;
    const stageFactor = Math.pow(1.106, Math.max(0, (state.maxStage || 1) - 1));
    const shipFactor = 1 + (state.mothershipLv - 1) * 0.35;
    const base = (5.0 + stageFactor * 3.8) * shipFactor;
    return {
      rate: base * killSpeedMult,
      killSpeedMult: killSpeedMult,
    };
  }

  return {
    MAX_CAMPAIGN_STAGE: 100,
    fmtNum: fmtNum,
    fmtRate: fmtRate,
    MOTHERSHIP_TIERS: MOTHERSHIP_TIERS,
    getMothershipTier: getMothershipTier,
    getMothershipCost: getMothershipCost,
    getMothershipStats: getMothershipStats,
    WEAPONS: WEAPONS,
    WEAPON_MAP: WEAPON_MAP,
    getDeployCost: getDeployCost,
    getWeaponUpgradeCost: getWeaponUpgradeCost,
    getWeaponDamage: getWeaponDamage,
    getWeaponFireRate: getWeaponFireRate,
    TURRET_PADS: TURRET_PADS,
    SECTORS: SECTORS,
    ENEMY_TYPES: ENEMY_TYPES,
    getStageConfig: getStageConfig,
    calcGoldPerSec: calcGoldPerSec,
  };
})();
