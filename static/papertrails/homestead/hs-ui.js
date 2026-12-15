// 折纸家园 · 界面：HUD、头顶提示、飘字、家园手册（合成/家园/动物/职业/设置）、触屏按钮
import { H, clamp, dist, inv, bus, toast, chime } from './hs-core.js?v=2';
import { ITEMS, ICON, NAME, RECIPES, CABIN, CABIN_MAX, CLASSES, CLASS_IDS, DIFFICULTY, DAY_LEN, NIGHT_LEN, GOALS, speciesOf } from './hs-data.js?v=2';
import { home, homeDoor } from './hs-world.js?v=2';
import { animals, monsters, capacity, feedAnimal, setAnimalMode } from './hs-creatures.js?v=2';

let api = null;
const $ = (sel, root = document) => root.querySelector(sel);
const el = (tag, cls, html) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html !== undefined) e.innerHTML = html;
  return e;
};
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export const SPECIES_ICON = {
  cat: '🐱', dog: '🐶', fox: '🦊', desert_fox: '🦊', arctic_fox: '🦊', sheep: '🐑', lamb: '🐑', cow: '🐄', camel: '🐫', hen: '🐔', chick: '🐤', duck: '🦆',
  rabbit: '🐰', snow_hare: '🐇', squirrel: '🐿️', hedgehog: '🦔', deer: '🦌', reindeer: '🦌', penguin: '🐧', songbird: '🐦', frog: '🐸', lizard: '🦎', owl: '🦉',
};
const spIcon = (id) => SPECIES_ICON[id] || '🐾';
const ROLE = { pet: '伙伴', guard: '护卫', farm: '家畜' };

// 每位玩家的按键提示
const KEYS = [
  { interact: 'E', use: 'F', skill: 'Q', next: 'Z/X' },
  { interact: ';', use: '.', skill: "'", next: ',' },
  { interact: 'P', use: 'Y', skill: '[', next: ']' },
  { interact: '7', use: '9', skill: '1', next: '3' },
];
const PADKEYS = { interact: 'Ⓑ', use: 'Ⓧ', skill: 'LB', next: 'RB' };
function padConnected(slot) {
  const pads = navigator.getGamepads ? [...navigator.getGamepads()].filter((g) => g && g.connected) : [];
  const i = slot - (H.ctx.gamepads.padOffset | 0);
  return i >= 0 && i < pads.length;
}
function keyLabel(slot, act) {
  return padConnected(slot) ? PADKEYS[act] : KEYS[slot][act];
}

// ======================= DOM 骨架 =======================
let hud, cards, invBox, clockBox, goalBox, arrowBox, tags, floats, panel, fade, touch;
const cardEls = [];
const tagEls = [];

export function initUI(a) {
  api = a;
  hud = el('div', '', '');
  hud.id = 'hs-hud';
  clockBox = el('div', 'hs-clock');
  goalBox = el('div', 'hs-goal');
  const tl = el('div', 'hs-tl');
  tl.append(clockBox, goalBox);
  cards = el('div', 'hs-cards');
  invBox = el('div', 'hs-inv');
  arrowBox = el('div', 'hs-arrow');
  hud.append(tl, cards, invBox, arrowBox);
  tags = el('div');
  tags.id = 'hs-tags';
  floats = el('div');
  floats.id = 'hs-floats';
  fade = el('div');
  fade.id = 'hs-fade';
  document.body.append(tags, floats, hud, fade);
  for (let k = 0; k < 4; k++) {
    const c = el('div', 'hs-card');
    c.style.setProperty('--hc', (H.ctx.heroes[k] && H.ctx.heroes[k].badgeHex) || '#ffc45a');
    cards.append(c);
    cardEls.push(c);
    const t = el('div', 'hs-tag');
    t.style.setProperty('--hc', (H.ctx.heroes[k] && H.ctx.heroes[k].badgeHex) || '#ffc45a');
    tags.append(t);
    tagEls.push(t);
  }
  invBox.addEventListener('click', () => openPanel('craft', 0));
  arrowBox.addEventListener('click', () => openPanel('home', 0));
  buildPanel();
  buildTopbarButton();
  buildTouch();
  bus.on('gain', ({ id, n, at }) => floatText(at, `+${n} ${ICON(id)}`, '#fff2c0'));
  bus.on('dmgText', ({ x, z, y, text, color }) => floatText({ x, z, y }, text, color));
  bus.on('inv', () => panel.classList.contains('open') && renderPanel());
  bus.on('animals', () => panel.classList.contains('open') && tab === 'animals' && renderPanel());
  patchHelp();
}

function buildTopbarButton() {
  const bar = document.querySelector('#pt-topbar .pt-bar-group:last-child');
  if (!bar) return;
  const b = el('button', 'pt-pill', '🏡 家园 <small style="opacity:.6">C</small>');
  b.type = 'button';
  b.addEventListener('click', () => openPanel(null, 0));
  bar.insertBefore(b, bar.firstChild);
}

// 菜单里的操作说明补上家园按键
function patchHelp() {
  const keys = document.querySelector('#pt-modal .pt-keys');
  if (!keys) return;
  const rows = [
    ['跳跃（按住跳更高，可跳过石头/矮丛/围栏）', 'A / Space'],
    ['交互：收养 / 喂食 / 采摘 / 播种 / 睡觉', 'B / E'],
    ['使用：砍树敲石 / 攻击 / 放置建筑', 'X / F（按住连击）'],
    ['职业技能', 'LB / Q'],
    ['切换手持物品', 'RB / Z·X'],
    ['家园手册（合成 / 扩建 / 动物 / 职业）', 'Back / C'],
    ['P2 / P3 家园键', '; . \' , / P Y [ ]'],
    ['P4 家园键', '小键盘 7 9 1 3'],
  ];
  for (const [a, b] of rows) keys.append(el('div', '', `<span>${esc(a)}</span><kbd>${esc(b)}</kbd>`));
  const hint = document.getElementById('hint');
  if (hint) hint.innerHTML = 'WASD 行走 · 按住空格跳更高 · E 交互/收养 · F 砍树/攻击/建造 · Q 技能 · C 家园手册<br>手柄：A 跳 · B 交互 · X 使用 · LB 技能 · RB 换物品 · Back 手册';
}

// ======================= HUD 刷新 =======================
const _v = { x: 0, y: 0, z: 0 };
let V3 = null;
function toScreen(x, y, z) {
  if (!V3) V3 = new H.T.Vector3();
  V3.set(x, y, z).project(H.ctx.camera);
  _v.x = ((V3.x + 1) / 2) * innerWidth;
  _v.y = ((1 - V3.y) / 2) * innerHeight;
  _v.z = V3.z;
  return _v;
}

function fmtTime(s) {
  s = Math.max(0, Math.ceil(s));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

let hudT = 0;
export function updateUI(dt) {
  hudT -= dt;
  const party = H.ctx.party;
  // 头顶提示每帧跟随
  for (let k = 0; k < 4; k++) {
    const p = party.players[k];
    const t = tagEls[k];
    const ps = p.hs;
    if (!p.active || panelOpen()) {
      t.style.display = 'none';
      continue;
    }
    const s = toScreen(p.position.x, p.position.y + 0.95, p.position.z);
    if (s.z > 1) {
      t.style.display = 'none';
      continue;
    }
    t.style.display = '';
    t.style.transform = `translate(${s.x.toFixed(1)}px, ${s.y.toFixed(1)}px) translate(-50%, -100%)`;
    const prompt = ps.prompt ? `<b>${esc(keyLabel(k, 'interact'))}</b>${esc(ps.prompt.label)}` : '';
    const chop = !ps.place && ps.chopHint ? `<b>${esc(keyLabel(k, 'use'))}</b>${esc(ps.chopHint)}` : '';
    const place = ps.place ? `<i class="${ps.place.ok ? 'ok' : 'bad'}">${esc(keyLabel(k, 'use'))} ${ps.place.ok ? '放置' : esc(ps.place.why)}</i>` : '';
    const showHp = ps.hp < ps.max - 0.05 || ps.hurtT < 3;
    const hp = showHp ? `<span class="hp"><span style="width:${((ps.hp / ps.max) * 100).toFixed(0)}%"></span></span>` : '';
    const key = prompt + '|' + chop + '|' + place + '|' + hp;
    if (t._k !== key) {
      t._k = key;
      t.innerHTML = `${prompt ? `<div class="pr">${prompt}</div>` : ''}${chop ? `<div class="pr ch">${chop}</div>` : ''}${place ? `<div class="pl">${place}</div>` : ''}${hp}`;
    }
  }
  if (hudT > 0) return;
  hudT = 0.2;
  // 时钟
  const dn = H.ctx.daynight;
  const c = H.state.clock;
  const night = dn.night;
  const left = (night ? NIGHT_LEN : DAY_LEN) - c.t;
  const mob = monsters.filter((m) => !m.dying).length;
  const diff = DIFFICULTY[H.state.difficulty];
  clockBox.innerHTML = `${night ? '🌙' : '☀️'} 第 <b>${H.state.day}</b> 天 · ${night ? '夜晚' : '白天'}${H.state.auto ? ` <small>${fmtTime(left)} 后${night ? '天亮' : '入夜'}</small>` : ''}${mob ? ` <span class="mob">👻×${mob}</span>` : ''}${!night && H.state.auto && left < 30 && diff.mul ? ' <span class="mob">怪物快来了！</span>' : ''}`;
  // 新手目标
  const g = GOALS.find((x) => !H.state.goals[x.id]);
  const done = GOALS.filter((x) => H.state.goals[x.id]).length;
  goalBox.style.display = g ? '' : 'none';
  if (g) goalBox.innerHTML = `🎯 ${esc(g.text)} <small>${done}/${GOALS.length}</small>`;
  // 玩家卡片
  for (let k = 0; k < 4; k++) {
    const p = party.players[k];
    const ce = cardEls[k];
    ce.style.display = p.active ? '' : 'none';
    if (!p.active) continue;
    const ps = p.hs;
    const C = CLASSES[ps.cls];
    const sel = api.selItem(ps);
    const hearts = `<span class="bar"><span style="width:${((ps.hp / ps.max) * 100).toFixed(0)}%"></span></span><small>${Math.ceil(ps.hp)}/${ps.max}</small>`;
    const item = sel === 'hand' ? '✋ 空手' : `${ICON(sel)} ${esc(NAME(sel))}×${inv.count(sel)}`;
    const sk = ps.skillCd > 0 ? `<small class="cd">${Math.ceil(ps.skillCd)}s</small>` : `<small class="rdy">${esc(keyLabel(k, 'skill'))} ${esc(C.skill.name)}</small>`;
    ce.innerHTML = `<div class="r1"><b>P${k + 1}</b> ${C.icon} ${esc(C.name)} ${hearts}</div><div class="r2"><span class="it">${item} <small>${esc(keyLabel(k, 'next'))}</small></span>${sk}</div>`;
  }
  // 背包
  const ids = Object.keys(ITEMS).filter((id) => inv.count(id) > 0);
  const tools = ['axe', 'pickaxe', 'spear', 'staff', 'charm'].filter((id) => inv.count(id) > 0).map((id) => ICON(id)).join('');
  invBox.innerHTML = `<div class="hd">🎒 背包 <small>C 合成</small>${tools ? ` <span class="tools" title="已拥有的工具（自动生效）">${tools}</span>` : ''}</div><div class="grid">${ids
    .filter((id) => ITEMS[id].cat !== 'tool')
    .map((id) => `<span title="${esc(NAME(id))}">${ICON(id)}<b>${inv.count(id)}</b></span>`)
    .join('') || '<small>空空如也，去砍树摘果子吧</small>'}</div>`;
  // 回家指引
  const f = party.focusTarget.position;
  const st = H.state.home;
  const d = dist(f.x, f.z, st.x, st.z);
  if (d > 4) {
    const a = toScreen(f.x, 0, f.z);
    const ax = a.x, ay = a.y;
    const b = toScreen(st.x, 0, st.z);
    const ang = Math.atan2(b.y - ay, b.x - ax);
    arrowBox.style.display = '';
    arrowBox.innerHTML = `<span class="ar" style="transform:rotate(${ang.toFixed(2)}rad)">➤</span> 🏠 ${Math.round(d / 0.5)} 步`;
  } else {
    const fed = [...animals.values()].filter((x) => x.d.mode === 'home');
    const hungry = fed.filter((x) => x.d.hunger < 40).length;
    arrowBox.style.display = fed.length ? '' : 'none';
    arrowBox.innerHTML = `🥣 食槽 ${H.state.trough}${hungry ? ` · <span class="mob">${hungry} 只饿了</span>` : ''}`;
  }
}

// ======================= 飘字 =======================
function floatText(at, text, color) {
  let x, y, z;
  if (at) {
    x = at.x;
    z = at.z;
    y = at.y ?? 0.4;
  } else {
    const p = H.ctx.party.focusTarget.position;
    x = p.x;
    z = p.z;
    y = 0.9;
  }
  const s = toScreen(x, (H.ctx.world.heightAt(x, z) || 0) + y, z);
  if (s.z > 1) return;
  const e = el('div', 'hs-float', esc(text));
  e.style.left = `${s.x}px`;
  e.style.top = `${s.y}px`;
  e.style.color = color;
  floats.append(e);
  setTimeout(() => e.remove(), 1100);
}

export function flashPlayer(slot) {
  const c = cardEls[slot];
  if (!c) return;
  c.classList.remove('hurt');
  void c.offsetWidth;
  c.classList.add('hurt');
}

export function sleepFade(cb) {
  fade.classList.add('on');
  chime('lantern');
  setTimeout(() => {
    try {
      cb();
    } finally {
      setTimeout(() => fade.classList.remove('on'), 400);
    }
  }, 900);
}

// ======================= 家园手册 =======================
const TABS = [
  ['craft', '🛠️ 合成'],
  ['home', '🏡 家园'],
  ['animals', '🐾 动物'],
  ['class', '🧙 职业'],
  ['settings', '⚙️ 设置'],
];
let tab = 'craft';
let who = 0; // 打开手册的玩家
let focus = 0;
let confirmKey = '';

function buildPanel() {
  panel = el('div');
  panel.id = 'hs-panel';
  panel.innerHTML = `<div class="hs-box"><div class="hs-head"><div class="hs-title">家园手册 <small></small></div><div class="hs-tabs"></div><button class="pt-btn hs-x" type="button">关闭 (C / Esc)</button></div><div class="hs-body"></div><div class="hs-foot">鼠标点击 · 键盘 ←→↑↓ 选择 Enter 确认 Tab 切页 · 手柄 十字键选择 A 确认 LB/RB 切页 B 关闭</div></div>`;
  document.body.append(panel);
  const tabs = $('.hs-tabs', panel);
  for (const [id, label] of TABS) {
    const b = el('button', 'hs-tab', label);
    b.type = 'button';
    b.dataset.tab = id;
    b.addEventListener('click', () => {
      tab = id;
      focus = 0;
      renderPanel();
    });
    tabs.append(b);
  }
  $('.hs-x', panel).addEventListener('click', closePanel);
  panel.addEventListener('click', (e) => {
    if (e.target === panel) closePanel();
  });
  panel.addEventListener('pointerdown', (e) => e.stopPropagation());
}

export function panelOpen() {
  return !!(panel && panel.classList.contains('open'));
}
export function openPanel(t, slot = 0) {
  if (t) tab = t;
  who = slot | 0;
  focus = 0;
  confirmKey = '';
  panel.classList.add('open');
  document.body.dataset.modalOpen = '1';
  for (const p of H.ctx.party.players) if (p.hs) p.hs.useHeld = false;
  renderPanel();
  chime('scrap');
}
export function closePanel() {
  panel.classList.remove('open');
  delete document.body.dataset.modalOpen;
  const cv = document.getElementById('atlas');
  cv && cv.focus && cv.focus();
}

function chip(id, need) {
  const have = inv.count(id);
  return `<span class="chip ${have >= need ? 'ok' : 'no'}">${ICON(id)} ${esc(NAME(id))} ${have}/${need}</span>`;
}

function renderPanel() {
  for (const b of panel.querySelectorAll('.hs-tab')) b.classList.toggle('active', b.dataset.tab === tab);
  $('.hs-title small', panel).textContent = `P${who + 1} 正在查看 · 背包全队共享`;
  const body = $('.hs-body', panel);
  let html = '';
  if (tab === 'craft') html = renderCraft();
  else if (tab === 'home') html = renderHome();
  else if (tab === 'animals') html = renderAnimals();
  else if (tab === 'class') html = renderClass();
  else html = renderSettings();
  body.innerHTML = html;
  for (const b of body.querySelectorAll('[data-act]')) b.addEventListener('click', () => act(b.dataset.act, b.dataset.arg));
  setFocus(focus);
}

function renderCraft() {
  const table = api.nearTable(who);
  const all = Object.keys(ITEMS).filter((id) => inv.count(id) > 0);
  let h = `<div class="hs-sec"><h4>🎒 共享背包</h4><div class="hs-bag">${all.map((id) => `<span title="${esc(ITEMS[id].desc || NAME(id))}">${ICON(id)} ${esc(NAME(id))} <b>${inv.count(id)}</b></span>`).join('') || '<small>空空如也</small>'}</div></div>`;
  h += `<div class="hs-note">${table ? '✅ 在小木屋里，可以使用工作台配方' : '🛠️ 标着「工作台」的配方需要进小木屋才能做'}</div>`;
  const cats = [...new Set(RECIPES.map((r) => r.cat))];
  for (const cat of cats) {
    h += `<div class="hs-sec"><h4>${esc(cat)}</h4><div class="hs-grid">`;
    for (const r of RECIPES.filter((x) => x.cat === cat)) {
      const outId = Object.keys(r.out)[0];
      const ok = api.canCraft(r, who);
      const it = ITEMS[outId];
      h += `<button class="hs-rec hs-nav ${ok ? 'can' : ''}" type="button" data-act="craft" data-arg="${r.id}" title="${esc(it.desc || '')}"><div class="t">${ICON(outId)} <b>${esc(NAME(outId))}</b> ×${r.out[outId]}${r.table ? ` <span class="tb ${table ? 'ok' : ''}">工作台</span>` : ''}</div><div class="c">${Object.entries(r.cost).map(([k, v]) => chip(k, v)).join('')}</div>${it.desc ? `<div class="d">${esc(it.desc)}</div>` : ''}</button>`;
    }
    h += '</div></div>';
  }
  return h;
}

function renderHome() {
  const st = H.state.home;
  const L = CABIN[st.level];
  const next = CABIN[st.level + 1];
  const party = H.ctx.party;
  const atHome = party.activePlayers.some((p) => dist(p.position.x, p.position.z, st.x, st.z) < 4.5);
  let h = `<div class="hs-sec"><h4>🏡 小木屋 · ${st.level} 级</h4><div class="hs-note">床位 ${L.beds} 张 · 可养动物 ${capacity()} 只（宠物屋每座 +4）· 全队共用这个家，走进门屋顶会掀开</div>`;
  if (next) {
    h += `<div class="hs-row"><div class="c">${Object.entries(next.cost).map(([k, v]) => chip(k, v)).join('')}</div><button class="pt-btn primary hs-nav" type="button" data-act="upgrade">扩建到 ${st.level + 1} 级（${next.beds} 床 · ${next.cap} 只动物）</button></div><div class="hs-note">贝壳木饰板 = 3 木板 + 2 贝壳（在工作台做）。贝壳在水边能捡到。</div>`;
  } else h += '<div class="hs-note">已经扩建到最大啦！想要更多房间可以做「小木屋套件」另盖一座。</div>';
  h += '</div>';
  h += `<div class="hs-sec"><h4>🥣 喂食槽：${H.state.trough} 份饲料</h4><div class="hs-note">在家的动物饿了会自己去食槽吃；每份食物按营养折算成饲料。</div><div class="hs-row"><button class="pt-btn hs-nav" type="button" data-act="trough" ${atHome ? '' : 'disabled'}>${atHome ? '放 3 份食物进食槽' : '回到家附近才能添饲料'}</button><button class="pt-btn hs-nav" type="button" data-act="gohome">🏠 全员传送回家</button></div></div>`;
  const s = H.state.stats;
  h += `<div class="hs-sec"><h4>📜 家园记录</h4><div class="hs-note">第 ${H.state.day} 天 · 合成 ${s.crafted | 0} 次 · 收获 ${s.harvested | 0} 次 · 击退怪物 ${s.kills | 0} 只 · 建筑 ${H.state.structs.length} 座 · 动物 ${H.state.animals.length} 只</div></div>`;
  h += `<div class="hs-sec"><h4>💡 小贴士</h4><ul class="hs-tips"><li>家附近砍掉的树、敲掉的石头不会再长回来——慢慢开垦出自己的院子。</li><li>做开垦铲后手持它按「使用」开垦农田，再按「交互」播种；成熟后交互收获。</li><li>夜里幽灵和丧尸会冲向小木屋：用围栏围住院子（留栅栏门），火把和篝火能吓退幽灵。</li><li>狗狗和狐狸是护卫，会主动咬怪物；所有人都进屋上床可以直接睡到天亮。</li></ul></div>`;
  return h;
}

function renderAnimals() {
  const list = [...animals.values()];
  let h = `<div class="hs-sec"><h4>🐾 我的动物 ${list.length}/${capacity()}</h4><div class="hs-note">野外看到动物靠近按「交互」收养：小猫免费，其他动物要 1 份食物（游侠免费）。跟随的动物会一直跟着主人；让它回家后在院子里养。</div>`;
  if (!list.length) h += '<div class="hs-note">还没有动物。去野外找一只小猫吧！</div>';
  h += '<div class="hs-alist">';
  for (const a of list) {
    const d = a.d;
    const sp = speciesOf(d.sp);
    const hu = Math.round(d.hunger);
    const ck = `rel:${d.uid}`;
    h += `<div class="hs-an"><div class="t">${spIcon(d.sp)} <b>${esc(sp.name)}</b> <small>${ROLE[sp.role] || ''} · ${d.mode === 'follow' ? `跟着 P${d.owner + 1}` : '在家'}${sp.produce ? ` · 产${ICON(sp.produce)}` : ''}</small></div>
      <div class="bars"><span>饱食</span><span class="bar ${hu < 30 ? 'low' : ''}"><span style="width:${hu}%"></span></span><span>生命</span><span class="bar hp"><span style="width:${Math.round((d.hp / sp.hp) * 100)}%"></span></span></div>
      <div class="b"><button class="pt-btn hs-nav" type="button" data-act="feed" data-arg="${d.uid}">喂食</button><button class="pt-btn hs-nav" type="button" data-act="mode" data-arg="${d.uid}">${d.mode === 'follow' ? '回家' : `跟随 P${who + 1}`}</button><button class="pt-btn hs-nav" type="button" data-act="release" data-arg="${d.uid}">${confirmKey === ck ? '确认放生？' : '放生'}</button></div></div>`;
  }
  return h + '</div></div>';
}

function renderClass() {
  const party = H.ctx.party;
  let h = '<div class="hs-note">每位玩家可以选不同的职业，随时可以更换（技能冷却会重置）。</div>';
  for (const p of party.activePlayers) {
    const ps = p.hs;
    h += `<div class="hs-sec"><h4 style="color:${H.ctx.heroes[p.slot].badgeHex}">P${p.slot + 1} · ${esc(H.ctx.heroes[p.slot].name)}</h4><div class="hs-grid">`;
    for (const id of CLASS_IDS) {
      const C = CLASSES[id];
      h += `<button class="hs-rec hs-nav ${ps.cls === id ? 'cur' : ''}" type="button" data-act="class" data-arg="${p.slot}:${id}"><div class="t">${C.icon} <b>${esc(C.name)}</b> <small>❤${C.hp}</small>${ps.cls === id ? ' <span class="tb ok">当前</span>' : ''}</div><div class="d">${esc(C.desc)}</div></button>`;
    }
    h += '</div></div>';
  }
  return h;
}

function renderSettings() {
  let h = '<div class="hs-sec"><h4>👻 怪物难度</h4><div class="hs-row">';
  for (const id in DIFFICULTY) h += `<button class="pt-btn hs-nav ${H.state.difficulty === id ? 'active' : ''}" type="button" data-act="diff" data-arg="${id}">${DIFFICULTY[id].name}</button>`;
  h += `</div></div><div class="hs-sec"><h4>🌗 昼夜</h4><div class="hs-row"><button class="pt-btn hs-nav ${H.state.auto ? 'active' : ''}" type="button" data-act="auto">自动昼夜循环：${H.state.auto ? '开' : '关'}</button></div><div class="hs-note">白天 ${DAY_LEN / 60} 分钟、夜晚 ${NIGHT_LEN / 60} 分钟；也可以按 N 手动切换。</div></div>`;
  h += `<div class="hs-sec"><h4>🎮 家园操作</h4><div class="pt-keys hs-keys">
    <div><span>跳跃（按住跳更高）</span><kbd>Space / A</kbd></div>
    <div><span>交互 收养/喂食/采摘/播种/睡觉</span><kbd>E / B</kbd></div>
    <div><span>使用 砍树/敲石/攻击/建造（按住连击）</span><kbd>F / X</kbd></div>
    <div><span>职业技能</span><kbd>Q / LB</kbd></div>
    <div><span>切换手持物品</span><kbd>Z·X / RB</kbd></div>
    <div><span>家园手册</span><kbd>C / Back</kbd></div>
    <div><span>P2 交互/使用/技能/换物</span><kbd>; . ' ,</kbd></div>
    <div><span>P3 交互/使用/技能/换物</span><kbd>P Y [ ]</kbd></div>
    <div><span>P4 交互/使用/技能/换物</span><kbd>小键盘 7 9 1 3</kbd></div>
    <div><span>地图 / 菜单</span><kbd>Tab·Y / Esc·Start</kbd></div></div></div>`;
  h += `<div class="hs-sec"><h4>💾 存档</h4><div class="hs-note">进度自动保存在本浏览器（每个世界种子一份存档，种子 ${H.state.seed}）。</div><div class="hs-row"><button class="pt-btn hs-nav" type="button" data-act="reset">${confirmKey === 'reset' ? '⚠️ 再点一次确认清空' : '清空本世界存档并重开'}</button></div></div>`;
  return h;
}

function animalByUid(uid) {
  for (const a of animals.values()) if (a.d.uid === uid) return a;
  return null;
}

function act(name, arg) {
  if (name === 'craft') {
    const r = RECIPES.find((x) => x.id === arg);
    if (r) api.craft(r, who);
  } else if (name === 'upgrade') api.upgradeCabin();
  else if (name === 'trough') api.depositTrough(3);
  else if (name === 'gohome') {
    closePanel();
    api.goHome();
    return;
  } else if (name === 'feed') {
    const a = animalByUid(arg);
    if (a && !feedAnimal(a)) toast('没有可以喂的食物');
  } else if (name === 'mode') {
    const a = animalByUid(arg);
    if (a) setAnimalMode(a, a.d.mode === 'follow' ? 'home' : 'follow', who);
  } else if (name === 'release') {
    const a = animalByUid(arg);
    if (a) {
      if (confirmKey === `rel:${arg}`) {
        api.releaseAnimal(a);
        confirmKey = '';
      } else confirmKey = `rel:${arg}`;
    }
  } else if (name === 'class') {
    const [s, c] = arg.split(':');
    api.setClass(+s, c);
  } else if (name === 'diff') api.setDifficulty(arg);
  else if (name === 'auto') api.toggleAuto();
  else if (name === 'reset') {
    if (confirmKey === 'reset') return api.resetSave();
    confirmKey = 'reset';
  }
  renderPanel();
}

function navs() {
  return [...panel.querySelectorAll('.hs-body .hs-nav')];
}
function setFocus(i) {
  const list = navs();
  if (!list.length) return;
  focus = clamp(i, 0, list.length - 1);
  list.forEach((b, k) => b.classList.toggle('focus', k === focus));
  list[focus].scrollIntoView({ block: 'nearest' });
}
function switchTab(dir) {
  const i = TABS.findIndex((t) => t[0] === tab);
  tab = TABS[(i + dir + TABS.length) % TABS.length][0];
  focus = 0;
  confirmKey = '';
  renderPanel();
  chime('scrap');
}
// 上下按网格列数跳行
function cols() {
  const list = navs();
  if (list.length < 2) return 1;
  const y0 = list[focus].getBoundingClientRect().top;
  let n = 0;
  for (const b of list) if (Math.abs(b.getBoundingClientRect().top - y0) < 4) n++;
  return Math.max(1, n);
}
function activate() {
  const b = navs()[focus];
  if (b && !b.disabled) b.click();
}

export function panelKey(e) {
  const c = e.code;
  if (c === 'Escape' || c === 'KeyC') return closePanel(), true;
  if (c === 'Tab' || c === 'KeyQ' || c === 'KeyE') return switchTab(c === 'KeyQ' || (c === 'Tab' && e.shiftKey) ? -1 : 1), true;
  if (c === 'ArrowLeft' || c === 'KeyA') return setFocus(focus - 1), true;
  if (c === 'ArrowRight' || c === 'KeyD') return setFocus(focus + 1), true;
  if (c === 'ArrowUp' || c === 'KeyW') return setFocus(focus - cols()), true;
  if (c === 'ArrowDown' || c === 'KeyS') return setFocus(focus + cols()), true;
  if (c === 'Enter' || c === 'Space' || c === 'KeyF') return activate(), true;
  return false;
}
export function panelPad(slot, k) {
  if (k === 'b' || k === 'back') closePanel();
  else if (k === 'lb') switchTab(-1);
  else if (k === 'rb') switchTab(1);
  else if (k === 'left') setFocus(focus - 1);
  else if (k === 'right') setFocus(focus + 1);
  else if (k === 'up') setFocus(focus - cols());
  else if (k === 'down') setFocus(focus + cols());
  else if (k === 'a') {
    who = slot;
    activate();
  }
}

// ======================= 触屏按钮 =======================
function buildTouch() {
  if (!(matchMedia && matchMedia('(pointer: coarse)').matches)) return;
  touch = el('div');
  touch.id = 'hs-touch';
  const btns = [
    ['jump', '🦘', '跳'],
    ['use', '⚔️', '使用'],
    ['interact', '✋', '交互'],
    ['skill', '✨', '技能'],
    ['next', '🔄', '换物'],
    ['panel', '🎒', '手册'],
  ];
  for (const [id, icon, label] of btns) {
    const b = el('button', `hs-tb hs-tb-${id}`, `${icon}<small>${label}</small>`);
    b.type = 'button';
    const down = (e) => {
      e.preventDefault();
      e.stopPropagation();
      const p = H.ctx.party.players[0];
      if (id === 'jump') {
        H.ctx.Mf.tj = true;
        p.jump && p.jump();
      } else if (id === 'use') {
        p.hs.useHeld = true;
        touchQueue(0, 'use');
      } else touchQueue(0, id);
    };
    const up = (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (id === 'jump') H.ctx.Mf.tj = false;
      if (id === 'use') H.ctx.party.players[0].hs.useHeld = false;
    };
    b.addEventListener('pointerdown', down);
    b.addEventListener('pointerup', up);
    b.addEventListener('pointercancel', up);
    b.addEventListener('pointerleave', up);
    touch.append(b);
  }
  document.body.append(touch);
}
function touchQueue(slot, actName) {
  window.dispatchEvent(new CustomEvent('hs:action', { detail: { slot, act: actName } }));
}
