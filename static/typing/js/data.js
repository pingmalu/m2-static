"use strict";
// =====================================================================
//  拼音冲刺 · 课程词库 / 建筑图鉴 / 键盘布局
//  词库按「关卡」递进：单音节 → 双音节 → 三音节 → 短句 → 长句
//  每条：{ w: 词语, p: 拼音串(无声调，连续的字母), tip: 释义 }
//  拼音串就是玩家实际要敲的按键序列，因此天然把「拼音输入」变成打字练习。
// =====================================================================

const LESSONS = [
  {
    name: "第一课 · 认识键盘",
    sub: "声母韵母 / 单音节",
    desc: "用最慢的速度，跟着高亮按键敲出第一个音节",
    color: "#7be06a",
    words: [
      { w: "啊", p: "a", tip: "张口就是 a" },
      { w: "我", p: "wo", tip: "w + o" },
      { w: "你", p: "ni", tip: "n + i" },
      { w: "好", p: "hao", tip: "h + ao" },
      { w: "大", p: "da", tip: "d + a" },
      { w: "小", p: "xiao", tip: "x + iao" },
      { w: "山", p: "shan", tip: "翘舌 sh" },
      { w: "水", p: "shui", tip: "sh + ui" },
      { w: "火", p: "huo", tip: "h + uo" },
      { w: "龙", p: "long", tip: "l + ong" },
      { w: "跑", p: "pao", tip: "p + ao" },
      { w: "飞", p: "fei", tip: "f + ei" },
      { w: "石", p: "shi", tip: "整体认读 shi" },
      { w: "月", p: "yue", tip: "整体认读 yue" },
      { w: "云", p: "yun", tip: "整体认读 yun" },
      { w: "风", p: "feng", tip: "后鼻音 eng" },
    ],
  },
  {
    name: "第二课 · 词语连打",
    sub: "双音节词",
    desc: "两个音节连起来，手指开始跑动",
    color: "#4dd4ff",
    words: [
      { w: "恐龙", p: "konglong", tip: "k + ong / l + ong" },
      { w: "苹果", p: "pingguo", tip: "后鼻音 ing" },
      { w: "森林", p: "senlin", tip: "平舌 s" },
      { w: "城堡", p: "chengbao", tip: "翘舌 ch" },
      { w: "宝石", p: "baoshi", tip: "整体认读 shi" },
      { w: "火山", p: "huoshan", tip: "h + uo / sh + an" },
      { w: "星星", p: "xingxing", tip: "后鼻音 ing ×2" },
      { w: "月亮", p: "yueliang", tip: "整体认读 yue" },
      { w: "朋友", p: "pengyou", tip: "后鼻音 eng" },
      { w: "奔跑", p: "benpao", tip: "前鼻音 en" },
      { w: "战士", p: "zhanshi", tip: "翘舌 zh + sh" },
      { w: "宝藏", p: "baozang", tip: "平舌 z" },
      { w: "草原", p: "caoyuan", tip: "平舌 c + 撮口 yuan" },
      { w: "天空", p: "tiankong", tip: "前鼻 ian / 后鼻 ong" },
    ],
  },
  {
    name: "第三课 · 地牢短语",
    sub: "三音节 / 四字",
    desc: "连续音节不中断，能量开始暴涨",
    color: "#b266ff",
    words: [
      { w: "小恐龙", p: "xiaokonglong", tip: "三个音节连打" },
      { w: "地下城", p: "dixiacheng", tip: "翘舌 cheng" },
      { w: "大冒险", p: "damaoxian", tip: "x + ian" },
      { w: "冲冲冲", p: "chongchongchong", tip: "翘舌 ch ×3" },
      { w: "水晶矿", p: "shuijingkuang", tip: "sh + ui / j + ing" },
      { w: "守护者", p: "shouhuzhe", tip: "翘舌 sh / zh" },
      { w: "龙卷风", p: "longjuanfeng", tip: "撮口 juan" },
      { w: "披荆斩棘", p: "pijingzhanji", tip: "四字挑战" },
      { w: "势不可挡", p: "shibukedang", tip: "四字挑战" },
      { w: "所向披靡", p: "suoxiangpimi", tip: "平舌 s + 三音节" },
      { w: "风驰电掣", p: "fengchidianche", tip: "翘舌 ch ×2" },
      { w: "轰轰烈烈", p: "honghonglielie", tip: "后鼻音 ong ×2" },
    ],
  },
  {
    name: "第四课 · 勇者短句",
    sub: "完整句子",
    desc: "一口气敲完一整句，让恐龙彻底暴走",
    color: "#ffc02e",
    words: [
      { w: "恐龙出击", p: "konglongchuji", tip: "短句 · 出发" },
      { w: "我要变强", p: "woyaobianqiang", tip: "短句 · 立志" },
      { w: "撞碎一切", p: "zhuangsuiyiqie", tip: "短句 · 破坏" },
      { w: "能量全开", p: "nengliangquankai", tip: "短句 · 爆发" },
      { w: "冲向地牢深处", p: "chongxiangdilaoshenchu", tip: "长句 · 深入" },
      { w: "我的尾巴甩得最快", p: "wodeweibashuaidezui kuai", tip: "长句 · 极速" },
      { w: "敲完这行就冲刺", p: "qiaowanzhehangjiuchongci", tip: "长句 · 冲刺" },
      { w: "拼音打字真好玩", p: "pinyindazizhenhaowan", tip: "长句 · 收尾" },
    ],
  },
];

// 修正：长句里不允许空格，统一去掉（首字母序列即按键序列）
for (const L of LESSONS) for (const w of L.words) w.p = w.p.replace(/\s+/g, "").toLowerCase();

// =====================================================================
//  建筑图鉴：地牢风格体素建筑，越靠后的关卡越复杂
//  每种建筑有：名称 / 配色 / 体素尺寸 / 结构类型 / 能量奖励 / 耐久
// =====================================================================
const BUILDINGS = [
  { id: "crate", name: "木箱", col: "#d9a660", dark: "#8d5d26", trim: "#f0c887", hp: 1, energy: 8, style: "crate", scale: 1.0 },
  { id: "barrel", name: "火药桶", col: "#b5703a", dark: "#6b7280", trim: "#d9a066", hp: 1, energy: 12, style: "barrel", scale: 1.0, boom: true },
  { id: "lantern", name: "石灯柱", col: "#8f959e", dark: "#3b3f4a", trim: "#ffd27a", hp: 1, energy: 10, style: "lantern", scale: 1.0, glow: true },
  { id: "house", name: "村民小屋", col: "#c58a4e", dark: "#8d5a2c", trim: "#b5453a", hp: 2, energy: 18, style: "house", scale: 1.25, roof: true },
  { id: "tower", name: "瞭望塔", col: "#a8adb5", dark: "#6b7079", trim: "#5b5f6e", hp: 2, energy: 24, style: "tower", scale: 1.1, roof: true },
  { id: "temple", name: "符文神殿", col: "#b8a98a", dark: "#6e634c", trim: "#7df9ff", hp: 3, energy: 30, style: "temple", scale: 1.35, glow: true, roof: true },
  { id: "castle", name: "地牢要塞", col: "#5b5f6e", dark: "#30333c", trim: "#ffb020", hp: 4, energy: 45, style: "castle", scale: 1.6, glow: true, roof: true },
];
const BY_ID = Object.fromEntries(BUILDINGS.map(b => [b.id, b]));

/** 每关允许出现的建筑池（关卡越高，越硬越大） */
const LEVEL_POOL = [
  ["crate", "barrel", "lantern"],
  ["crate", "barrel", "lantern", "house"],
  ["house", "tower", "lantern", "barrel"],
  ["house", "tower", "temple", "barrel"],
  ["tower", "temple", "castle", "house"],
  ["temple", "castle", "tower", "house"],
];

// =====================================================================
//  键盘：QWERTY 三行 + 数字行（用于 UI 提示）
// =====================================================================
const KEY_ROWS = [
  ["q", "w", "e", "r", "t", "y", "u", "i", "o", "p"],
  ["a", "s", "d", "f", "g", "h", "j", "k", "l"],
  ["z", "x", "c", "v", "b", "n", "m"],
];
const FINGER = {
  q: "L4", a: "L4", z: "L4", w: "L3", s: "L3", x: "L3", e: "L2", d: "L2", c: "L2",
  r: "L1", f: "L1", t: "L1", g: "L1", v: "L1", b: "L1",
  y: "R1", h: "R1", u: "R1", j: "R1", n: "R1", m: "R1",
  i: "R2", k: "R2", o: "R3", l: "R3", p: "R4",
};
const FINGER_NAME = { L4: "左小指", L3: "左无名指", L2: "左中指", L1: "左食指", R1: "右食指", R2: "右中指", R3: "右无名指", R4: "右小指" };
/** 标准 touch typing 指法：每根手指的「归位键」、所属手、基准位置序号 */
/** 归位键：本游戏键盘只有 3 行，右手小指以 P 为基准 */
const FINGER_HOME = { L4: "a", L3: "s", L2: "d", L1: "f", R1: "j", R2: "k", R3: "l", R4: "p" };
const FINGER_SHORT = { L4: "小指", L3: "无名指", L2: "中指", L1: "食指", R1: "食指", R2: "中指", R3: "无名指", R4: "小指" };
const FINGER_ORDER = ["L4", "L3", "L2", "L1", "R1", "R2", "R3", "R4"];
const HAND_COLOR = { L: "#5ef2ff", R: "#ff8fd0" };
const HAND_NAME = { L: "左手", R: "右手" };
/** 每根手指负责的键区（标准指法），用于键盘上淡色标记管辖范围 */
const FINGER_ZONE = {
  L4: ["q", "a", "z"], L3: ["w", "s", "x"], L2: ["e", "d", "c"], L1: ["r", "t", "f", "g", "v", "b"],
  R1: ["y", "u", "h", "j", "n", "m"], R2: ["i", "k"], R3: ["o", "l"], R4: ["p"],
};
