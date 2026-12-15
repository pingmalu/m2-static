// 折纸家园 · 静态数据：物品、配方、职业、作物、动物、建筑

// cat: res 资源 / mat 材料 / food 食物 / seed 种子 / place 可放置 / tool 工具
// heal：吃下回复的生命；feed：喂动物增加的饱食度
export const ITEMS = {
  wood: { name: '木材', icon: '🪵', cat: 'res' },
  stone: { name: '石头', icon: '🪨', cat: 'res' },
  fiber: { name: '纤维', icon: '🌾', cat: 'res' },
  shell: { name: '贝壳', icon: '🐚', cat: 'res' },
  bone: { name: '骨头', icon: '🦴', cat: 'res' },
  ecto: { name: '灵质', icon: '🫧', cat: 'res' },
  wool: { name: '羊毛', icon: '🧶', cat: 'res' },

  plank: { name: '木板', icon: '🟫', cat: 'mat' },
  stick: { name: '木棍', icon: '🥢', cat: 'mat' },
  rope: { name: '绳子', icon: '🧵', cat: 'mat' },
  panel: { name: '贝壳木饰板', icon: '🪟', cat: 'mat', desc: '扩建小木屋的主要材料' },
  blanket: { name: '羊毛毯', icon: '🛏️', cat: 'mat', desc: '扩建到第 3 级需要' },
  fertilizer: { name: '肥料', icon: '🍂', cat: 'seed', desc: '对准作物使用：立刻生长一个阶段' },

  seed: { name: '菜种', icon: '🌱', cat: 'seed', crop: 'carrot', desc: '种在农田里，长出胡萝卜' },
  pumpkin_seed: { name: '南瓜籽', icon: '🌰', cat: 'seed', crop: 'pumpkin', desc: '种在农田里，长出南瓜' },
  berry_seed: { name: '浆果籽', icon: '🫐', cat: 'seed', crop: 'berrybush', desc: '种在农田里，长成浆果丛' },
  sapling: { name: '树苗', icon: '🪴', cat: 'place', place: 'ptree', desc: '种在草地上，过一阵会长成大树' },

  berry: { name: '浆果', icon: '🍓', cat: 'food', heal: 1, feed: 25 },
  carrot: { name: '胡萝卜', icon: '🥕', cat: 'food', heal: 2, feed: 40 },
  pumpkin: { name: '南瓜', icon: '🎃', cat: 'food', heal: 3, feed: 60 },
  egg: { name: '鸡蛋', icon: '🥚', cat: 'food', heal: 2, feed: 30 },
  milk: { name: '牛奶', icon: '🥛', cat: 'food', heal: 3, feed: 35 },
  soup: { name: '蔬菜汤', icon: '🍲', cat: 'food', heal: 7, feed: 60 },
  pie: { name: '南瓜派', icon: '🥧', cat: 'food', heal: 12, feed: 80 },
  treat: { name: '宠物零食', icon: '🍪', cat: 'food', heal: 1, feed: 100, desc: '动物最爱，收养狗狗/狐狸也能用' },

  shovel: { name: '开垦铲', icon: '🪏', cat: 'tool', desc: '手持后对着草地「使用」：开垦出一块农田' },
  axe: { name: '石斧', icon: '🪓', cat: 'tool', desc: '砍树更快，攻击 +1' },
  pickaxe: { name: '石镐', icon: '⛏️', cat: 'tool', desc: '敲石头更快' },
  spear: { name: '长矛', icon: '🔱', cat: 'tool', desc: '攻击 +2，攻击距离更远' },
  staff: { name: '星光法杖', icon: '🪄', cat: 'tool', desc: '法术伤害 +2（法师效果翻倍）' },
  charm: { name: '驱灵护符', icon: '🧿', cat: 'tool', desc: '幽灵对你造成的伤害减半' },

  fence: { name: '围栏', icon: '🚧', cat: 'place', place: 'fence', desc: '挡住丧尸和幽灵（玩家可以跳过去）' },
  gate: { name: '栅栏门', icon: '🚪', cat: 'place', place: 'gate', desc: '玩家和动物能通过，怪物过不去' },
  campfire: { name: '篝火', icon: '🔥', cat: 'place', place: 'campfire', desc: '夜里驱赶幽灵，靠近能回血' },
  torch: { name: '火把', icon: '🕯️', cat: 'place', place: 'torch', desc: '小范围驱赶幽灵' },
  pethouse: { name: '宠物屋', icon: '🛖', cat: 'place', place: 'pethouse', desc: '多养 4 只动物' },
  house: { name: '小木屋套件', icon: '🏠', cat: 'place', place: 'house', desc: '再盖一座能走进去的小木屋' },
};

export const ICON = (id) => (ITEMS[id] ? ITEMS[id].icon : '❔');
export const NAME = (id) => (ITEMS[id] ? ITEMS[id].name : id);

// table：需要站在家里工作台旁边才能合成
export const RECIPES = [
  { id: 'plank', cat: '材料', out: { plank: 2 }, cost: { wood: 1 } },
  { id: 'stick', cat: '材料', out: { stick: 2 }, cost: { plank: 1 } },
  { id: 'rope', cat: '材料', out: { rope: 1 }, cost: { fiber: 3 } },
  { id: 'panel', cat: '材料', out: { panel: 1 }, cost: { plank: 3, shell: 2 }, table: true },
  { id: 'blanket', cat: '材料', out: { blanket: 1 }, cost: { wool: 3, rope: 1 }, table: true },
  { id: 'fertilizer', cat: '材料', out: { fertilizer: 2 }, cost: { bone: 1 } },

  { id: 'shovel', cat: '工具', out: { shovel: 1 }, cost: { stick: 2, stone: 1 } },
  { id: 'axe', cat: '工具', out: { axe: 1 }, cost: { stick: 2, stone: 3 }, table: true },
  { id: 'pickaxe', cat: '工具', out: { pickaxe: 1 }, cost: { stick: 2, stone: 3 }, table: true },
  { id: 'spear', cat: '工具', out: { spear: 1 }, cost: { stick: 2, stone: 2, rope: 1 }, table: true },
  { id: 'staff', cat: '工具', out: { staff: 1 }, cost: { stick: 1, ecto: 3, shell: 2 }, table: true },
  { id: 'charm', cat: '工具', out: { charm: 1 }, cost: { ecto: 2, rope: 1, shell: 1 }, table: true },

  { id: 'fence', cat: '建造', out: { fence: 2 }, cost: { stick: 3 } },
  { id: 'gate', cat: '建造', out: { gate: 1 }, cost: { plank: 2, stick: 2 } },
  { id: 'torch', cat: '建造', out: { torch: 2 }, cost: { stick: 1, fiber: 1 } },
  { id: 'campfire', cat: '建造', out: { campfire: 1 }, cost: { wood: 3, stone: 3 } },
  { id: 'pethouse', cat: '建造', out: { pethouse: 1 }, cost: { plank: 6, stone: 4, fiber: 4 }, table: true },
  { id: 'house', cat: '建造', out: { house: 1 }, cost: { plank: 16, stone: 8, panel: 2 }, table: true },

  { id: 'soup', cat: '食物', out: { soup: 1 }, cost: { carrot: 2, pumpkin: 1 } },
  { id: 'pie', cat: '食物', out: { pie: 1 }, cost: { pumpkin: 1, egg: 1, milk: 1 }, table: true },
  { id: 'treat', cat: '食物', out: { treat: 2 }, cost: { berry: 2, seed: 1 } },
];

// 小木屋各等级：内部尺寸、床位、动物上限、升级花费
export const CABIN = [
  null,
  { w: 1.7, d: 1.25, beds: 2, cap: 4 },
  { w: 2.3, d: 1.55, beds: 3, cap: 8, cost: { panel: 4, stone: 6, plank: 6 } },
  { w: 2.9, d: 1.85, beds: 4, cap: 12, cost: { panel: 8, stone: 10, rope: 4, blanket: 2 } },
];
export const CABIN_MAX = 3;

// 职业：hp 生命上限；atk 普攻方式；dmg 基础伤害；range 普攻距离；cd 普攻间隔
export const CLASSES = {
  woodsman: {
    name: '樵夫', icon: '🪓', hp: 12, atk: 'melee', dmg: 2, range: 0.62, cd: 0.42,
    desc: '血厚力大，砍树敲石双倍效率。技能「旋风斩」：环身横扫，击退周围怪物。',
    skill: { name: '旋风斩', cd: 8 },
  },
  mage: {
    name: '法师', icon: '🔮', hp: 8, atk: 'bolt', dmg: 2, range: 4.6, cd: 0.7,
    desc: '远程追踪魔法飞弹，对幽灵伤害翻倍。技能「星辉新星」：大范围星光爆发。',
    skill: { name: '星辉新星', cd: 10 },
  },
  ranger: {
    name: '游侠', icon: '🏹', hp: 10, atk: 'arrow', dmg: 1.6, range: 5.6, cd: 0.55,
    desc: '射程最远，采集浆果/纤维/种子翻倍，收养动物不花食物。技能「驯兽号令」：宠物回满血并狂暴。',
    skill: { name: '驯兽号令', cd: 12 },
  },
  bard: {
    name: '乐师', icon: '🎵', hp: 9, atk: 'note', dmg: 1.2, range: 3.6, cd: 0.55,
    desc: '音符弹幕，身边作物长得更快。技能「治愈之歌」：治疗附近伙伴与动物，催熟作物。',
    skill: { name: '治愈之歌', cd: 14 },
  },
};
export const CLASS_IDS = ['woodsman', 'mage', 'ranger', 'bard'];
export const DEFAULT_CLASS = ['woodsman', 'mage', 'ranger', 'bard'];

// 作物：grow 总生长秒数（3 个阶段平分）；yield 成熟收获
export const CROPS = {
  carrot: { name: '胡萝卜', grow: 150, yield: { carrot: [2, 3], seed: [1, 2] }, color: '#f08a2c', leaf: '#5aa04a' },
  pumpkin: { name: '南瓜', grow: 260, yield: { pumpkin: [1, 2], pumpkin_seed: [1, 2] }, color: '#f2902e', leaf: '#4e8f3c' },
  berrybush: { name: '浆果丛', grow: 200, yield: { berry: [3, 5], berry_seed: [0, 1] }, color: '#d8304a', leaf: '#3f8a46' },
};
export const SAPLING_GROW = 300;

// 动物：role pet 伙伴 / guard 护卫（会咬怪物）/ farm 家畜；adopt 收养要几份食物
// produce 吃饱后定期产出；every 产出间隔（秒）
export const SPECIES = {
  cat: { name: '小猫', role: 'pet', adopt: 0, hp: 6, speed: 0.55 },
  dog: { name: '狗狗', role: 'guard', adopt: 1, hp: 10, speed: 0.65, dmg: 1.4 },
  fox: { name: '狐狸', role: 'guard', adopt: 1, hp: 8, speed: 0.7, dmg: 1.2 },
  desert_fox: { name: '沙狐', role: 'guard', adopt: 1, hp: 8, speed: 0.7, dmg: 1.2 },
  arctic_fox: { name: '北极狐', role: 'guard', adopt: 1, hp: 8, speed: 0.7, dmg: 1.2 },
  sheep: { name: '绵羊', role: 'farm', adopt: 1, hp: 8, speed: 0.4, produce: 'wool', every: 150 },
  lamb: { name: '小羊', role: 'farm', adopt: 1, hp: 6, speed: 0.45, produce: 'wool', every: 210 },
  cow: { name: '奶牛', role: 'farm', adopt: 1, hp: 12, speed: 0.35, produce: 'milk', every: 140 },
  camel: { name: '骆驼', role: 'farm', adopt: 1, hp: 12, speed: 0.4, produce: 'milk', every: 180 },
  hen: { name: '母鸡', role: 'farm', adopt: 1, hp: 4, speed: 0.4, produce: 'egg', every: 90 },
  chick: { name: '小鸡', role: 'farm', adopt: 1, hp: 3, speed: 0.4, produce: 'egg', every: 170 },
  duck: { name: '鸭子', role: 'farm', adopt: 1, hp: 4, speed: 0.4, produce: 'egg', every: 120 },
  rabbit: { name: '兔子', role: 'farm', adopt: 1, hp: 4, speed: 0.6, produce: 'fertilizer', every: 160 },
  snow_hare: { name: '雪兔', role: 'farm', adopt: 1, hp: 4, speed: 0.6, produce: 'fertilizer', every: 160 },
  squirrel: { name: '松鼠', role: 'farm', adopt: 1, hp: 3, speed: 0.6, produce: 'seed', every: 150 },
  hedgehog: { name: '刺猬', role: 'farm', adopt: 1, hp: 5, speed: 0.35, produce: 'fertilizer', every: 200 },
  deer: { name: '小鹿', role: 'farm', adopt: 1, hp: 8, speed: 0.55, produce: 'fertilizer', every: 200 },
  reindeer: { name: '驯鹿', role: 'farm', adopt: 1, hp: 10, speed: 0.5, produce: 'fertilizer', every: 200 },
  penguin: { name: '企鹅', role: 'farm', adopt: 1, hp: 6, speed: 0.35, produce: 'shell', every: 200 },
  songbird: { name: '小鸟', role: 'farm', adopt: 1, hp: 2, speed: 0.6, produce: 'berry_seed', every: 180 },
  frog: { name: '青蛙', role: 'farm', adopt: 1, hp: 3, speed: 0.5, produce: 'fertilizer', every: 220 },
  lizard: { name: '蜥蜴', role: 'farm', adopt: 1, hp: 3, speed: 0.5, produce: 'fertilizer', every: 220 },
  owl: { name: '猫头鹰', role: 'pet', adopt: 1, hp: 4, speed: 0.6 },
};
export const speciesOf = (id) => SPECIES[id] || { name: id, role: 'farm', adopt: 1, hp: 5, speed: 0.45 };

// 可放置建筑：tier 碰撞层级（1 矮：玩家可跳过；3 永远挡住）；block 挡谁：P 玩家 M 丧尸 G 幽灵 A 动物
export const PLACE = {
  fence: { name: '围栏', seg: 0.5, tier: 1, block: 'PMG', hp: 8, grid: 0.25 },
  gate: { name: '栅栏门', seg: 0.5, tier: 1, block: 'MG', hp: 8, grid: 0.25 },
  campfire: { name: '篝火', r: 0.13, tier: 1, block: 'PM', hp: 10, grid: 0.25, light: 1.7 },
  torch: { name: '火把', r: 0.05, tier: 1, block: '', hp: 4, grid: 0.25, light: 1.0 },
  pethouse: { name: '宠物屋', r: 0.24, tier: 3, block: 'PMGA', hp: 20, grid: 0.25 },
  house: { name: '小木屋', box: [1.7, 1.25], tier: 3, block: 'PMGA', hp: 60, grid: 0.5 },
  ptree: { name: '树苗', r: 0.06, tier: 1, block: '', hp: 3, grid: 0.25 },
  farmland: { name: '农田', size: 0.5, tier: 0, block: '', hp: 3, grid: 0.5 },
};

export const DIFFICULTY = {
  peace: { name: '和平', mul: 0 },
  normal: { name: '普通', mul: 1 },
  hard: { name: '困难', mul: 1.7 },
};

export const DAY_LEN = 300; // 白天秒数
export const NIGHT_LEN = 150; // 夜晚秒数

// 新手目标
export const GOALS = [
  { id: 'chop', text: '砍一棵树（靠近树按 F / 手柄 X）' },
  { id: 'plank', text: '打开合成（C）做出木板' },
  { id: 'jump', text: '按住空格 / A 跳上一块石头' },
  { id: 'adopt', text: '在野外找到小猫，按 E / B 收养它' },
  { id: 'farm', text: '做一把开垦铲，在家旁开垦农田并播种' },
  { id: 'fence', text: '做围栏并围住小院，抵御夜里的怪物' },
  { id: 'upgrade', text: '收集木材和贝壳，做贝壳木饰板扩建小木屋' },
];
