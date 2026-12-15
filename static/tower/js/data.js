"use strict";
// =====================================================================
//  要塞守卫 —— 数据表：炮塔 / 敌人 / 地图 / 难度
// =====================================================================

/** 炮塔分类（侧栏页签顺序） */
const CATS = ["物理", "元素", "支援", "特殊"];

/** 等级倍率：Lv1 ~ Lv4 */
const LV = [
  { dmg: 1, range: 1, rate: 1 },
  { dmg: 1.6, range: 1.08, rate: 1.1 },
  { dmg: 2.5, range: 1.16, rate: 1.2 },
  { dmg: 4.0, range: 1.25, rate: 1.3 },
];
/** 升级费用倍率（相对基础造价），下标 = 当前等级 - 1 */
const UP_COST = [0.8, 1.2, 1.8];
const SELL_RATE = 0.7;

/**
 * 炮塔定义
 *  range: 射程（格）  dmg: 单次伤害  rate: 每秒攻击次数  dtype: 伤害类型
 *  proj: 攻击方式  bullet 直射 / homing 追踪 / arc 曲射 / instant 即时 / beam 持续光束 /
 *        cone 扇形 / chain 连锁 / prism 分裂 / pulse 脉冲 / quake 震地 / storm 风暴 /
 *        gravity 引力 / chrono 时停 / drone 无人机 / curse 诅咒光环 / none 被动
 *  air: 是否可对空（默认 true）  look: 外观参数
 */
const TOWERS = [
  // ---------- 物理 ----------
  { id: "arrow", name: "箭塔", en: "Arrow", cat: "物理", cost: 50, color: "#d9b26f", range: 3.2, dmg: 12, rate: 2.2, dtype: "physical", proj: "bullet", pspeed: 15,
    look: { kind: "gun", barrels: 1, len: 16, w: 4 }, desc: "基础单体射手，性价比高，可对空。" },
  { id: "ballista", name: "弩炮", en: "Ballista", cat: "物理", cost: 120, color: "#a67c52", range: 4.5, dmg: 48, rate: 0.7, dtype: "physical", proj: "bullet", pspeed: 20, pierce: 3,
    look: { kind: "gun", barrels: 1, len: 24, w: 5, bow: true }, desc: "重弩射出长矛，可贯穿 3 名敌人。" },
  { id: "gatling", name: "加特林", en: "Gatling", cat: "物理", cost: 160, color: "#b0b7bd", range: 3.0, dmg: 7, rate: 3, rampMax: 3, dtype: "physical", proj: "bullet", pspeed: 22,
    look: { kind: "gun", barrels: 3, len: 18, w: 3 }, desc: "持续射击同一目标时转速提升，最高 3 倍射速。" },
  { id: "sniper", name: "狙击塔", en: "Sniper", cat: "物理", cost: 220, color: "#6f93b3", range: 7.5, dmg: 160, rate: 0.45, crit: 0.25, critMul: 3, dtype: "physical", proj: "instant",
    look: { kind: "gun", barrels: 1, len: 28, w: 3, scope: true }, desc: "超远射程，25% 概率造成 3 倍暴击。" },
  { id: "cannon", name: "加农炮", en: "Cannon", cat: "物理", cost: 140, color: "#8a8a8a", range: 3.4, dmg: 40, rate: 0.8, splash: 1.1, dtype: "physical", proj: "bullet", pspeed: 11, air: false,
    look: { kind: "gun", barrels: 1, len: 17, w: 9 }, desc: "炮弹命中造成范围伤害，无法对空。" },
  { id: "mortar", name: "迫击炮", en: "Mortar", cat: "物理", cost: 260, color: "#6f7d6a", range: 6.5, minRange: 2, dmg: 90, rate: 0.4, splash: 1.6, dtype: "physical", proj: "arc", air: false,
    look: { kind: "gun", barrels: 1, len: 11, w: 12 }, desc: "远程曲射，大范围溅射，有 2 格最小射程，无法对空。" },
  { id: "shotgun", name: "霰弹塔", en: "Shotgun", cat: "物理", cost: 110, color: "#c76a48", range: 2.3, dmg: 9, rate: 1.1, pellets: 7, spread: 0.55, dtype: "physical", proj: "bullet", pspeed: 17,
    look: { kind: "gun", barrels: 2, len: 15, w: 4 }, desc: "近距离喷射 7 枚弹丸，贴脸威力巨大。" },
  { id: "rocket", name: "火箭塔", en: "Rocket", cat: "物理", cost: 240, color: "#e05252", range: 4.2, dmg: 70, rate: 0.6, splash: 0.9, dtype: "physical", proj: "homing", pspeed: 9,
    look: { kind: "gun", barrels: 2, len: 14, w: 6, pod: true }, desc: "追踪火箭，命中后小范围爆炸。" },
  { id: "spike", name: "穿刺者", en: "Impaler", cat: "物理", cost: 200, color: "#8fa37a", range: 4.0, dmg: 30, rate: 1.2, pierce: 99, dtype: "physical", proj: "bullet", pspeed: 24,
    look: { kind: "gun", barrels: 1, len: 22, w: 4, spikes: true }, desc: "射出贯穿一切的钢刺，直线上所有敌人受伤。" },
  // ---------- 元素 ----------
  { id: "flame", name: "火焰塔", en: "Flame", cat: "元素", cost: 130, color: "#ff8a2a", range: 2.4, dmg: 13, rate: 8, cone: 0.6, burn: { dps: 8, t: 3 }, dtype: "fire", proj: "cone", air: false,
    look: { kind: "gun", barrels: 1, len: 13, w: 7, tank: true }, desc: "扇形喷火，附加持续灼烧，无法对空。" },
  { id: "frost", name: "冰霜塔", en: "Frost", cat: "元素", cost: 120, color: "#7fdcff", range: 3.2, dmg: 10, rate: 1.4, splash: 0.9, slow: { f: 0.5, t: 2 }, dtype: "frost", proj: "bullet", pspeed: 13,
    look: { kind: "orb" }, desc: "冰弹溅射并让敌人减速 50%。" },
  { id: "tesla", name: "特斯拉", en: "Tesla", cat: "元素", cost: 210, color: "#8fe8ff", range: 3.0, dmg: 28, rate: 1.3, chain: 4, chainRange: 2.2, dtype: "lightning", proj: "chain",
    look: { kind: "coil" }, desc: "闪电在最多 4 个敌人间跳跃。" },
  { id: "poison", name: "毒液塔", en: "Venom", cat: "元素", cost: 150, color: "#8fdc46", range: 3.3, dmg: 8, rate: 1.5, poison: { dps: 10, t: 4, armor: 4 }, dtype: "poison", proj: "bullet", pspeed: 12,
    look: { kind: "orb", drip: true }, desc: "剧毒持续伤害并腐蚀 4 点护甲。" },
  { id: "laser", name: "激光塔", en: "Laser", cat: "元素", cost: 280, color: "#ff5fe0", range: 3.6, dmg: 40, rate: 1, rampMax: 2.5, dtype: "magic", proj: "beam",
    look: { kind: "gun", barrels: 1, len: 18, w: 5, lens: true }, desc: "持续光束，锁定同一目标时伤害递增至 2.5 倍。" },
  { id: "quake", name: "震地塔", en: "Quake", cat: "元素", cost: 230, color: "#b5825f", range: 2.6, dmg: 45, rate: 0.55, stun: 0.4, dtype: "physical", proj: "quake", air: false,
    look: { kind: "piston" }, desc: "周期性震击范围内所有地面敌人并短暂眩晕。" },
  { id: "storm", name: "风暴塔", en: "Storm", cat: "元素", cost: 190, color: "#c4f09a", range: 3.0, dmg: 18, rate: 0.8, knock: 0.9, dtype: "magic", proj: "storm",
    look: { kind: "fan" }, desc: "狂风将范围内敌人向后吹退 0.9 格。" },
  { id: "prism", name: "光棱塔", en: "Prism", cat: "元素", cost: 320, color: "#ffd76a", range: 4.0, dmg: 55, rate: 0.9, split: 3, splitMul: 0.5, chainRange: 2.4, dtype: "magic", proj: "prism",
    look: { kind: "crystal" }, desc: "主光束命中后分裂为 3 道折射光束。" },
  { id: "emp", name: "电磁塔", en: "EMP", cat: "元素", cost: 180, color: "#5ad0f5", range: 3.0, dmg: 22, rate: 1, stun: 0.25, breakShield: true, mechMul: 2.5, dtype: "lightning", proj: "pulse",
    look: { kind: "coil", rings: true }, desc: "脉冲清除护盾、短暂眩晕，对机械单位 2.5 倍伤害。" },
  // ---------- 支援 ----------
  { id: "radar", name: "雷达塔", en: "Radar", cat: "支援", cost: 150, color: "#9fd3ec", range: 2.5, aura: { range: 0.2 }, proj: "none",
    look: { kind: "dish" }, desc: "范围内炮塔射程 +20%（同类光环不叠加）。" },
  { id: "drum", name: "战鼓塔", en: "War Drum", cat: "支援", cost: 170, color: "#ec8a6f", range: 2.5, aura: { rate: 0.25 }, proj: "none",
    look: { kind: "drum" }, desc: "范围内炮塔攻速 +25%（同类光环不叠加）。" },
  { id: "forge", name: "锻造塔", en: "Forge", cat: "支援", cost: 200, color: "#f6ae6c", range: 2.5, aura: { dmg: 0.25 }, proj: "none",
    look: { kind: "forge" }, desc: "范围内炮塔伤害 +25%（同类光环不叠加）。" },
  { id: "mine", name: "淘金塔", en: "Gold Mine", cat: "支援", cost: 180, color: "#ffd84a", range: 0, income: 35, proj: "none",
    look: { kind: "mine" }, desc: "每波结束产出 35 金币，升级后更多。" },
  { id: "curse", name: "诅咒塔", en: "Curse", cat: "支援", cost: 210, color: "#b06cf0", range: 3.0, curse: 0.3, proj: "curse",
    look: { kind: "orb", eye: true }, desc: "范围内敌人受到的所有伤害 +30%。" },
  { id: "chrono", name: "时间塔", en: "Chrono", cat: "支援", cost: 300, color: "#d39cff", range: 2.8, rate: 0.14, freeze: 2, proj: "chrono",
    look: { kind: "clock" }, desc: "每 7 秒冻结范围内所有敌人 2 秒。" },
  // ---------- 特殊 ----------
  { id: "silo", name: "导弹井", en: "Silo", cat: "特殊", cost: 420, color: "#c2c9d1", range: 99, dmg: 320, rate: 0.18, splash: 1.8, dtype: "fire", proj: "homing", pspeed: 7, forceMode: "strong",
    look: { kind: "silo" }, desc: "全图射程，锁定最强敌人发射重型导弹。" },
  { id: "gravity", name: "引力井", en: "Gravity", cat: "特殊", cost: 280, color: "#7b3fd6", range: 2.6, dmg: 12, rate: 4, pull: 1.3, slow: { f: 0.4, t: 0.3 }, dtype: "magic", proj: "gravity",
    look: { kind: "vortex" }, desc: "持续牵引、减速并伤害范围内所有敌人。" },
  { id: "hive", name: "蜂巢塔", en: "Hive", cat: "特殊", cost: 260, color: "#ffc233", range: 3.4, dmg: 9, rate: 3, drones: 3, dtype: "physical", proj: "drone", pspeed: 16,
    look: { kind: "hive" }, desc: "释放 3 架无人机自动巡逻攻击，升级增加数量。" },
  { id: "holy", name: "圣光塔", en: "Holy", cat: "特殊", cost: 340, color: "#fff2a8", range: 3.4, dmg: 60, rate: 0.9, execute: 0.12, undeadMul: 2, dtype: "magic", proj: "instant",
    look: { kind: "crystal", halo: true }, desc: "生命低于 12% 的非 Boss 直接处决，对亡灵 2 倍伤害。" },
  { id: "necro", name: "死灵塔", en: "Necro", cat: "特殊", cost: 250, color: "#6dd3a0", range: 3.0, dmg: 25, rate: 1.0, dtype: "magic", proj: "bullet", pspeed: 11, soul: true,
    look: { kind: "orb", skull: true }, desc: "每击杀一名敌人永久 +1 伤害（上限 150）。" },
  { id: "nuke", name: "核弹塔", en: "Nuke", cat: "特殊", cost: 900, color: "#dff7e3", range: 5.5, dmg: 900, rate: 0.085, splash: 2.6, dtype: "fire", proj: "arc", cluster: true,
    look: { kind: "silo", trefoil: true }, desc: "每 12 秒向敌群最密集处投放核弹。" },
];

/**
 * 敌人定义
 *  hp 基础生命  speed 格/秒  armor 护甲（物理减伤）  reward 金币
 *  flying 飞行（走直线，仅可对空炮塔能攻击）  undead 亡灵  mech 机械  boss
 *  resist: {类型: 减伤比例}  immune: {类型: true}  noSlow 免疫减速
 *  特性：regen 每秒回血 / split 死亡分裂 / shield 护盾（占最大生命比例）/ heal 群体治疗 /
 *        berserk 血越少越快 / spawn 周期召唤 / blink 向前闪现 / phase 相位（周期无敌）/
 *        steal 漏怪偷金 / transform 低血变身 / summon Boss 召唤 / hex 封印炮塔 / stunTowers 震慑炮塔
 *  minWave 首次出现波次（999 = 仅由其他单位产生）
 */
const ENEMIES = [
  { id: "goblin", name: "哥布林", en: "Goblin", hp: 40, speed: 1.6, armor: 0, reward: 4, color: "#7cb342", size: 10, shape: "humanoid", minWave: 1, desc: "最常见的炮灰。" },
  { id: "wolf", name: "野狼", en: "Wolf", hp: 30, speed: 2.8, armor: 0, reward: 5, color: "#9e9e9e", size: 9, shape: "beast", minWave: 2, desc: "速度很快，成群出现。" },
  { id: "orc", name: "兽人", en: "Orc", hp: 110, speed: 1.2, armor: 2, reward: 8, color: "#558b2f", size: 13, shape: "humanoid", minWave: 3, desc: "结实的前排。" },
  { id: "skeleton", name: "骷髅兵", en: "Skeleton", hp: 70, speed: 1.4, armor: 6, reward: 7, color: "#e0e0e0", size: 11, shape: "skull", undead: true, resist: { poison: 1 }, minWave: 4, desc: "亡灵，高护甲，免疫毒。" },
  { id: "slime", name: "史莱姆", en: "Slime", hp: 60, speed: 1.1, armor: 0, reward: 6, color: "#4dd0e1", size: 12, shape: "blob", split: { id: "slimelet", n: 2 }, minWave: 4, desc: "死亡后分裂成 2 只小史莱姆。" },
  { id: "slimelet", name: "小史莱姆", en: "Slimelet", hp: 20, speed: 1.6, armor: 0, reward: 2, color: "#80deea", size: 7, shape: "blob", minWave: 999, desc: "史莱姆的碎片。" },
  { id: "bat", name: "蝙蝠", en: "Bat", hp: 35, speed: 2.6, armor: 0, reward: 5, color: "#8d6e63", size: 8, shape: "bat", flying: true, minWave: 5, desc: "飞行单位，无视地形直奔终点。" },
  { id: "troll", name: "巨魔", en: "Troll", hp: 260, speed: 0.9, armor: 3, reward: 14, color: "#33691e", size: 16, shape: "humanoid", regen: 8, minWave: 6, desc: "每秒持续回血。" },
  { id: "ghost", name: "幽灵", en: "Ghost", hp: 90, speed: 1.5, armor: 0, reward: 9, color: "#b3e5fc", size: 11, shape: "ghost", undead: true, phase: { on: 3, off: 1.5 }, resist: { physical: 0.5 }, minWave: 7, desc: "周期性进入相位，物理伤害减半。" },
  { id: "shield", name: "盾卫", en: "Shieldbearer", hp: 150, speed: 1.1, armor: 5, reward: 11, color: "#90a4ae", size: 13, shape: "humanoid", shield: 0.8, minWave: 8, desc: "携带能量护盾，电磁塔可直接击碎。" },
  { id: "shaman", name: "萨满", en: "Shaman", hp: 120, speed: 1.2, armor: 1, reward: 12, color: "#ab47bc", size: 11, shape: "humanoid", heal: { r: 2, pct: 0.08, cd: 2.5 }, minWave: 9, desc: "周期性治疗周围友军。" },
  { id: "runner", name: "疾行者", en: "Runner", hp: 45, speed: 3.6, armor: 0, reward: 6, color: "#ffca28", size: 8, shape: "humanoid", minWave: 9, desc: "极快，血量很低。" },
  { id: "berserker", name: "狂战士", en: "Berserker", hp: 220, speed: 1.2, armor: 2, reward: 13, color: "#e53935", size: 13, shape: "humanoid", berserk: 1.2, minWave: 10, desc: "血量越低跑得越快。" },
  { id: "golem", name: "石魔", en: "Golem", hp: 600, speed: 0.6, armor: 15, reward: 22, color: "#8d6e63", size: 18, shape: "golem", resist: { poison: 1, frost: 0.5 }, minWave: 11, desc: "极高护甲，用魔法或元素对付它。" },
  { id: "spider", name: "母蛛", en: "Brood Spider", hp: 200, speed: 1.3, armor: 2, reward: 14, color: "#5d4037", size: 14, shape: "spider", spawn: { id: "spiderling", cd: 4, n: 2 }, minWave: 12, desc: "不断产下小蜘蛛。" },
  { id: "spiderling", name: "小蜘蛛", en: "Spiderling", hp: 25, speed: 2.4, armor: 0, reward: 2, color: "#795548", size: 6, shape: "spider", minWave: 999, desc: "母蛛的后代。" },
  { id: "assassin", name: "刺客", en: "Assassin", hp: 130, speed: 2.0, armor: 1, reward: 12, color: "#546e7a", size: 10, shape: "humanoid", blink: { cd: 4, d: 2.5 }, minWave: 13, desc: "每 4 秒向前闪现 2.5 格。" },
  { id: "demon", name: "恶魔", en: "Demon", hp: 300, speed: 1.3, armor: 4, reward: 16, color: "#e64a19", size: 14, shape: "demon", immune: { fire: true }, minWave: 14, desc: "免疫火焰伤害。" },
  { id: "frostgiant", name: "冰霜巨人", en: "Frost Giant", hp: 700, speed: 0.8, armor: 8, reward: 24, color: "#81d4fa", size: 19, shape: "golem", immune: { frost: true }, noSlow: true, minWave: 15, desc: "免疫冰霜与减速。" },
  { id: "thief", name: "盗贼", en: "Thief", hp: 90, speed: 2.4, armor: 0, reward: 10, color: "#a1887f", size: 9, shape: "humanoid", steal: 30, minWave: 15, desc: "漏过去会偷走 30 金币。" },
  { id: "mech", name: "机械蛛", en: "Mech Spider", hp: 420, speed: 1.1, armor: 10, reward: 20, color: "#90a4ae", size: 15, shape: "mech", mech: true, resist: { poison: 1 }, minWave: 16, desc: "机械单位，免疫毒，怕电磁。" },
  { id: "wyvern", name: "飞龙", en: "Wyvern", hp: 380, speed: 1.7, armor: 3, reward: 20, color: "#26a69a", size: 15, shape: "dragon", flying: true, minWave: 17, desc: "结实的飞行单位。" },
  { id: "witch", name: "女巫", en: "Witch", hp: 240, speed: 1.2, armor: 1, reward: 18, color: "#8e24aa", size: 11, shape: "humanoid", hex: { cd: 7, t: 3, r: 3 }, minWave: 18, desc: "每 7 秒封印一座附近炮塔 3 秒。" },
  { id: "vampire", name: "吸血鬼", en: "Vampire", hp: 320, speed: 1.5, armor: 3, reward: 20, color: "#ad1457", size: 12, shape: "humanoid", undead: true, transform: { id: "bat_lord", at: 0.3 }, minWave: 19, desc: "生命低于 30% 时化身血蝠飞行逃逸。" },
  { id: "bat_lord", name: "血蝠", en: "Blood Bat", hp: 100, speed: 3.2, armor: 0, reward: 6, color: "#d81b60", size: 10, shape: "bat", flying: true, undead: true, minWave: 999, desc: "吸血鬼的化身。" },
  { id: "siege", name: "攻城车", en: "Siege Engine", hp: 1400, speed: 0.5, armor: 20, reward: 40, color: "#6d4c41", size: 20, shape: "mech", mech: true, resist: { poison: 1 }, minWave: 22, desc: "重装机械，移动缓慢。" },
  { id: "wraith", name: "怨灵", en: "Wraith", hp: 500, speed: 1.9, armor: 0, reward: 24, color: "#5e35b1", size: 13, shape: "ghost", undead: true, flying: true, phase: { on: 2.5, off: 1.5 }, resist: { physical: 0.6 }, minWave: 25, desc: "飞行相位单位。" },
  { id: "juggernaut", name: "重装兵", en: "Juggernaut", hp: 1100, speed: 0.9, armor: 12, reward: 36, color: "#546e7a", size: 17, shape: "humanoid", shield: 1.0, minWave: 28, desc: "巨大的护盾与护甲。" },
  { id: "hellhound", name: "地狱犬", en: "Hellhound", hp: 420, speed: 2.6, armor: 4, reward: 24, color: "#bf360c", size: 12, shape: "beast", immune: { fire: true }, berserk: 0.8, minWave: 30, desc: "快速，免疫火，越伤越快。" },
  // ---------- Boss ----------
  { id: "kingslime", name: "史莱姆王", en: "King Slime", hp: 1800, speed: 0.8, armor: 0, reward: 120, color: "#00acc1", size: 28, shape: "blob", boss: true, split: { id: "slime", n: 5 }, minWave: 10, desc: "Boss。死亡后分裂成 5 只史莱姆。" },
  { id: "titan", name: "泰坦", en: "Titan", hp: 5000, speed: 0.6, armor: 12, reward: 220, color: "#8d6e63", size: 30, shape: "golem", boss: true, stunTowers: { cd: 8, t: 2, r: 3 }, minWave: 20, desc: "Boss。周期性震慑周围炮塔。" },
  { id: "lich", name: "巫妖王", en: "Lich King", hp: 7000, speed: 0.7, armor: 6, reward: 300, color: "#3949ab", size: 26, shape: "skull", boss: true, undead: true, summon: { id: "skeleton", cd: 6, n: 3 }, resist: { poison: 1, frost: 0.5 }, minWave: 30, desc: "Boss。不断召唤骷髅兵。" },
  { id: "dragonlord", name: "龙王", en: "Dragon Lord", hp: 9000, speed: 1.0, armor: 8, reward: 400, color: "#d32f2f", size: 30, shape: "dragon", boss: true, flying: true, immune: { fire: true }, regen: 30, minWave: 40, desc: "Boss。飞行、回血、免疫火。" },
  { id: "voidlord", name: "虚空领主", en: "Void Lord", hp: 14000, speed: 0.8, armor: 10, reward: 600, color: "#4527a0", size: 32, shape: "demon", boss: true, phase: { on: 5, off: 2 }, summon: { id: "wraith", cd: 8, n: 2 }, stunTowers: { cd: 10, t: 1.5, r: 3.5 }, minWave: 50, desc: "Boss。相位、召唤怨灵、震慑炮塔。" },
];

/** 地图：网格 24×14，paths 为路径点（列, 行），可有多条路线（五大地貌参考烬望台） */
const MAPS = [
  { id: "canyon", name: "灰烬峡谷", en: "Ashen Canyon", seed: 11, theme: { grass: "#3d463c", grass2: "#485245", path: "#847866", path2: "#736858" },
    paths: [[[0, 2], [6, 2], [6, 7], [2, 7], [2, 11], [11, 11], [11, 4], [17, 4], [17, 10], [23, 10]]],
    desc: "暮色山口单线迂回，多个 U 形拐角，适合范围炮塔交叉火力。" },
  { id: "spiral", name: "霜降回廊", en: "Frost Spiral", seed: 23, theme: { grass: "#4d596b", grass2: "#5c697d", path: "#8994a6", path2: "#758094" },
    paths: [[[0, 1], [22, 1], [22, 12], [2, 12], [2, 4], [19, 4], [19, 9], [6, 9], [6, 7], [12, 7]]],
    desc: "月下雪原超长螺旋回廊，要塞孤悬中心，光环塔与减速塔绝佳。" },
  { id: "twin", name: "烬痕双崖", en: "Ember Rift", seed: 37, theme: { grass: "#3a2e2c", grass2: "#463532", path: "#6e5c54", path2: "#5a4a44" },
    paths: [[[0, 3], [8, 3], [8, 7], [15, 7], [15, 11], [23, 11]], [[0, 10], [4, 10], [4, 7], [15, 7], [15, 11], [23, 11]]],
    desc: "熔岩裂谷双路夹击，在裂谷汇合点构筑毁灭性的集火阵地。" },
  { id: "fen", name: "泥沼幽径", en: "Fen Hollow", seed: 53, theme: { grass: "#31482c", grass2: "#3b5634", path: "#6b6852", path2: "#5c5946" },
    paths: [[[0, 6], [5, 6], [5, 2], [12, 2], [12, 11], [18, 11], [18, 5], [23, 5]], [[0, 11], [9, 11], [9, 6], [15, 6], [15, 2], [20, 2], [20, 5], [23, 5]]],
    desc: "萤火迷雾交织的双重湿地古道，多处十字交汇，策略深度拉满。" },
  { id: "dunes", name: "暮色台地", en: "Dusk Dunes", seed: 71, theme: { grass: "#927858", grass2: "#a68a64", path: "#c4a87e", path2: "#b0946c" },
    paths: [[[0, 1], [7, 1], [7, 5], [14, 5], [14, 1], [21, 1], [21, 9], [11, 9], [11, 12], [23, 12]]],
    desc: "落日余晖下的砂岩古道，长直道与急弯交替，狙击与穿刺大显神威。" },
];

/** 难度 */
const DIFFS = [
  { id: 0, name: "普通", en: "Normal", hp: 1.0, gold: 450, lives: 20, reward: 1.0 },
  { id: 1, name: "困难", en: "Hard", hp: 1.4, gold: 380, lives: 15, reward: 0.9 },
  { id: 2, name: "地狱", en: "Inferno", hp: 1.9, gold: 320, lives: 10, reward: 0.85 },
];

/** 指挥官主动秘术（消耗烬能，Q/E/R/F 施放，避免与 WASD 视角漫游冲突） */
const SPELLS = [
  { id: "meteor", key: "Q", name: "陨星天火", en: "Meteor", cost: 35, cd: 10, radius: 2.8, target: "ground", color: "#ff8a3c",
    desc: "点击战场召唤天火陨星，0.55 秒后轰击大范围敌人并附加猛烈灼烧。" },
  { id: "frostnova", key: "E", name: "霜狱结界", en: "Frost Nova", cost: 30, cd: 12, radius: 3.4, target: "ground", color: "#7fc4ff",
    desc: "点击战场释放寒霜结界，冻结范围内敌人 3.5 秒、震碎护盾并附加易伤。" },
  { id: "overdrive", key: "R", name: "烽火鼓舞", en: "Beacon Surge", cost: 45, cd: 18, radius: 0, target: "global", color: "#ffd54f",
    desc: "点燃要塞主烽火 6 秒：全场炮塔攻速 +65%、伤害 +35%，并获得金色光环。" },
  { id: "tempest", key: "F", name: "雷霆金雨", en: "Gilded Storm", cost: 60, cd: 22, radius: 0, target: "global", color: "#b388ff",
    desc: "召唤 8 道天雷劈向场上最强敌人，每次命中掉落额外金币与烬能晶核。" },
];

/** 圣物祝福（每 5 波三选一） */
const RELICS = [
  { id: "ember_arrows", name: "余烬箭镞", en: "Ember Tips", icon: "🔥", color: "#ff8a3c",
    desc: "所有物理炮塔命中时附加额外 20% 火焰灼烧伤害。" },
  { id: "frost_shatter", name: "碎冰共鸣", en: "Shatter", icon: "❄️", color: "#7fc4ff",
    desc: "处于减速或冻结状态的敌人受到的所有伤害 +28%。" },
  { id: "gold_fever", name: "鎏金税令", en: "Gilded Tax", icon: "🪙", color: "#f5c542",
    desc: "击杀赏金 +20%，每波结束额外获得当前金币 10% 的利息（上限 180）。" },
  { id: "master_mason", name: "宗师石匠", en: "Master Mason", icon: "⚒️", color: "#d4a66a",
    desc: "炮塔升级费用 -20%，所有炮塔射程 +12%。" },
  { id: "beacon_heart", name: "烬火之心", en: "Cinder Heart", icon: "✨", color: "#ffb74d",
    desc: "烬能获取速度 +50%，主动秘术冷却时间 -25%。" },
  { id: "iron_bastion", name: "要塞壁垒", en: "Iron Bastion", icon: "🛡️", color: "#69f0ae",
    desc: "立即恢复 5 点要塞生命，之后每通过 3 波自动恢复 1 点生命。" },
  { id: "keen_optics", name: "鹰眼镜片", en: "Keen Optics", icon: "🎯", color: "#80d8ff",
    desc: "所有炮塔获得 +14% 暴击率（暴击造成 2.1 倍伤害）。" },
  { id: "arcane_surge", name: "元素过载", en: "Arcane Surge", icon: "⚡", color: "#ce93d8",
    desc: "元素与特殊炮塔伤害 +22%，溅射半径 +18%。" },
  { id: "war_cadence", name: "战鼓连鸣", en: "War Cadence", icon: "🥁", color: "#ff8a80",
    desc: "所有炮塔攻速 +18%，连击狂热持续时间延长 50%。" },
  { id: "executioner", name: "审判之刃", en: "Executioner", icon: "⚔️", color: "#fff176",
    desc: "所有炮塔对生命低于 15% 的非 Boss 敌人直接处决，对 Boss 伤害 +15%。" },
];

const DTYPE_NAME = { physical: "物理", fire: "火焰", frost: "冰霜", lightning: "闪电", poison: "毒素", magic: "魔法" };
