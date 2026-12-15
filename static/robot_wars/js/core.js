"use strict";
// =====================================================================
//  机器人大战 · Robot Wars —— 核心模块：工具 / 音频 / 输入 / 特效队列
// =====================================================================

const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const rand = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
const randi = (a, b) => Math.floor(rand(a, b + 1));
const pick = arr => arr[Math.floor(Math.random() * arr.length)];
const sgn = v => (v < 0 ? -1 : v > 0 ? 1 : 0);
const dist2 = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);
const easeOut = t => 1 - (1 - t) * (1 - t);
const easeInOut = t => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
/** 角度差归一化到 [-PI, PI] */
function angDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= TAU;
  while (d < -Math.PI) d += TAU;
  return d;
}
/** 向目标值以固定速率逼近 */
function approach(v, target, step) {
  if (v < target) return Math.min(target, v + step);
  if (v > target) return Math.max(target, v - step);
  return v;
}
function fmtTime(sec) {
  sec = Math.max(0, Math.ceil(sec));
  const m = Math.floor(sec / 60), s = sec % 60;
  return m + ":" + (s < 10 ? "0" : "") + s;
}

// ---------- 颜色工具 ----------
const _rgbCache = new Map();
function hexToRgb(h) {
  let c = _rgbCache.get(h);
  if (c) return c;
  let s = h.replace("#", "");
  if (s.length === 3) s = s.split("").map(x => x + x).join("");
  c = [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
  _rgbCache.set(h, c);
  return c;
}
function rgba(hex, a) {
  const c = hexToRgb(hex);
  return "rgba(" + c[0] + "," + c[1] + "," + c[2] + "," + a + ")";
}
const _h2 = n => (n < 16 ? "0" : "") + n.toString(16);
function mix(a, b, t) {
  t = clamp(t, 0, 1);
  const A = hexToRgb(a), B = hexToRgb(b);
  return "#" + _h2(Math.round(A[0] + (B[0] - A[0]) * t)) + _h2(Math.round(A[1] + (B[1] - A[1]) * t)) + _h2(Math.round(A[2] + (B[2] - A[2]) * t));
}

/** 四位玩家的主题色（转播风格：红 / 蓝 / 黄 / 绿） */
const PLAYER_COLORS = ["#ff3b2f", "#2f8bff", "#ffd23f", "#3fe07a"];
const PLAYER_COLORS_DARK = ["#7a160f", "#123f7a", "#7a6210", "#146a38"];

// =====================================================================
//  特效队列：逻辑层只往队列里推事件，渲染层每帧消费（解耦 three.js）
//  { type: "sparks"|"smoke"|"debris"|"ring"|"flash"|"shake"|"text"|"actioncam"|"flame", x,y,z, color, n, text, ... }
// =====================================================================
const FX = [];
function fx(type, x, y, z, extra) {
  const e = { type, x, y, z };
  if (extra) Object.assign(e, extra);
  FX.push(e);
  return e;
}

// =====================================================================
//  音频：WebAudio 合成音效 + 观众氛围 + 程序化摇滚背景乐
// =====================================================================
let AC = null, masterG = null, sfxG = null, musicG = null, crowdG = null, muted = false, musicTimer = 0;
let crowdLevel = 0, crowdTarget = 0.18;

function ensureAudio() {
  if (AC) { if (AC.state === "suspended") AC.resume(); return; }
  try {
    AC = new (window.AudioContext || window.webkitAudioContext)();
    masterG = AC.createGain(); masterG.gain.value = muted ? 0 : 1; masterG.connect(AC.destination);
    sfxG = AC.createGain(); sfxG.gain.value = 0.6; sfxG.connect(masterG);
    musicG = AC.createGain(); musicG.gain.value = 0.42; musicG.connect(masterG);
    startCrowd();
    startMusic();
  } catch (e) { AC = null; }
}
function toggleMute() {
  muted = !muted;
  if (masterG) masterG.gain.value = muted ? 0 : 1;
  return muted;
}
function tone(f, d, type, vol, slide, delay, dest) {
  if (!AC || muted) return;
  const t = AC.currentTime + (delay || 0);
  const o = AC.createOscillator(), g = AC.createGain();
  o.type = type || "square";
  o.frequency.setValueAtTime(f, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, f + slide), t + d);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  o.connect(g); g.connect(dest || sfxG);
  o.start(t); o.stop(t + d + 0.03);
}
let _noiseBuf = null;
function noiseBuffer() {
  if (!_noiseBuf) {
    _noiseBuf = AC.createBuffer(1, AC.sampleRate * 2, AC.sampleRate);
    const arr = _noiseBuf.getChannelData(0);
    for (let i = 0; i < arr.length; i++) arr[i] = Math.random() * 2 - 1;
  }
  return _noiseBuf;
}
function noiseBurst(d, vol, freq, delay, q, type) {
  if (!AC || muted) return;
  const t = AC.currentTime + (delay || 0);
  const s = AC.createBufferSource(); s.buffer = noiseBuffer(); s.loop = true;
  const f = AC.createBiquadFilter(); f.type = type || "bandpass"; f.frequency.value = freq || 1200; f.Q.value = q || 0.8;
  const g = AC.createGain();
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  s.connect(f); f.connect(g); g.connect(sfxG);
  s.start(t, Math.random() * 1.5); s.stop(t + d + 0.03);
}
/** 观众氛围：持续的低通噪声，随比赛激烈程度起伏 */
function startCrowd() {
  if (!AC) return;
  const s = AC.createBufferSource(); s.buffer = noiseBuffer(); s.loop = true;
  const f = AC.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 900; f.Q.value = 0.4;
  const f2 = AC.createBiquadFilter(); f2.type = "highpass"; f2.frequency.value = 180;
  crowdG = AC.createGain(); crowdG.gain.value = 0.0;
  s.connect(f); f.connect(f2); f2.connect(crowdG); crowdG.connect(masterG);
  s.start();
}
/** 观众欢呼脉冲（0..1） */
function crowdCheer(amount) { crowdTarget = Math.min(1, crowdTarget + amount); }
function updateCrowd(dt, base) {
  crowdTarget = approach(crowdTarget, base, dt * 0.35);
  crowdLevel += (crowdTarget - crowdLevel) * Math.min(1, dt * 3);
  if (crowdG) crowdG.gain.value = crowdLevel * 0.22;
}

/** 旋转刀盘的持续呼啸：按转速调节音高与音量 */
let spinOsc = null, spinGain = null;
function updateSpinnerWhine(rpmMax01) {
  if (!AC || muted) { return; }
  if (!spinOsc) {
    spinOsc = AC.createOscillator(); spinOsc.type = "sawtooth";
    spinGain = AC.createGain(); spinGain.gain.value = 0;
    const f = AC.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 1400;
    spinOsc.connect(f); f.connect(spinGain); spinGain.connect(sfxG);
    spinOsc.start();
  }
  spinOsc.frequency.value = 60 + rpmMax01 * 260;
  spinGain.gain.value = rpmMax01 > 0.02 ? 0.03 + rpmMax01 * 0.08 : 0;
}

const SFX = {
  clang() { noiseBurst(0.14, 0.5, 1600, 0, 1.0); tone(420, 0.1, "square", 0.14, -200); tone(180, 0.18, "triangle", 0.18, -60, 0.01); },
  clangBig() { noiseBurst(0.3, 0.7, 900, 0, 0.8); tone(120, 0.3, "square", 0.34, -60); tone(260, 0.16, "sawtooth", 0.16, -140, 0.02); },
  spinHit() { noiseBurst(0.22, 0.75, 2400, 0, 1.3); tone(900, 0.1, "sawtooth", 0.18, -500); tone(140, 0.28, "square", 0.3, -60, 0.02); },
  flip() { noiseBurst(0.18, 0.5, 2800, 0, 0.5, "highpass"); tone(220, 0.25, "square", 0.22, 320); },
  hammer() { tone(90, 0.3, "square", 0.4, -50); noiseBurst(0.3, 0.6, 500, 0, 0.6); tone(60, 0.35, "sawtooth", 0.25, -20, 0.02); },
  swing() { noiseBurst(0.14, 0.25, 1500, 0, 1.2); tone(300, 0.1, "triangle", 0.08, 300); },
  clamp() { tone(160, 0.2, "sawtooth", 0.2, -60); noiseBurst(0.12, 0.3, 700, 0.05, 0.9); tone(90, 0.3, "square", 0.14, -30, 0.1); },
  land() { noiseBurst(0.16, 0.45, 500, 0, 0.7); tone(100, 0.2, "square", 0.22, -50); },
  boost() { noiseBurst(0.3, 0.35, 2200, 0, 0.6); tone(240, 0.3, "sawtooth", 0.12, 400); },
  srimech() { tone(180, 0.12, "square", 0.14, 120); noiseBurst(0.25, 0.3, 1800, 0.05, 0.6, "highpass"); tone(140, 0.2, "triangle", 0.16, -40, 0.3); },
  horn() { tone(330, 0.35, "sawtooth", 0.25, 0); tone(415, 0.35, "sawtooth", 0.25, 0); },
  siren() { for (let i = 0; i < 3; i++) { tone(520, 0.45, "square", 0.16, 300, i * 0.5); tone(820, 0.45, "square", 0.12, -300, i * 0.5 + 0.25); } },
  pitOpen() { noiseBurst(0.9, 0.55, 300, 0, 0.5); tone(70, 0.9, "sawtooth", 0.3, -30); },
  pitFall() { tone(400, 0.9, "sawtooth", 0.3, -340); noiseBurst(0.4, 0.4, 600, 0.6, 0.6); },
  flame() { noiseBurst(0.5, 0.3, 900, 0, 0.4); },
  explode() { noiseBurst(0.8, 0.85, 350, 0, 0.5); tone(60, 0.8, "square", 0.42, -35); noiseBurst(0.5, 0.5, 1800, 0.08, 0.6); },
  spark() { noiseBurst(0.08, 0.25, 3500, 0, 1.4); },
  beep() { tone(880, 0.12, "square", 0.22); },
  beepHi() { tone(1320, 0.4, "square", 0.3); tone(1760, 0.4, "square", 0.18, 0, 0.02); },
  ui() { tone(660, 0.07, "square", 0.1); },
  join() { tone(523, 0.1, "square", 0.14); tone(784, 0.18, "square", 0.14, 0, 0.1); },
  leave() { tone(784, 0.1, "square", 0.14); tone(392, 0.18, "square", 0.14, 0, 0.1); },
  win() { [392, 523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, 0.3, "square", 0.16, 0, i * 0.11)); tone(196, 1.3, "triangle", 0.22, 0, 0.3); },
  gavel() { tone(140, 0.12, "square", 0.3, -40); noiseBurst(0.1, 0.4, 800, 0, 0.9); },
  stun() { tone(1200, 0.4, "sine", 0.1, -400); },
  button() { tone(600, 0.08, "square", 0.2, -200); noiseBurst(0.06, 0.2, 1800); },
  tesla() { noiseBurst(0.28, 0.5, 3600, 0, 2.0); tone(1400, 0.12, "sawtooth", 0.16, -900); tone(2200, 0.18, "square", 0.12, -1400, 0.05); },
  saw() { noiseBurst(0.18, 0.45, 2900, 0, 1.8); tone(680, 0.16, "sawtooth", 0.16, 180); },
  ram() { tone(110, 0.26, "square", 0.36, -60); noiseBurst(0.22, 0.55, 650, 0, 0.7); },
};
const _lastSnd = {};
const _sndGap = { spark: 60, clang: 70, flame: 400 };
function sfx(name) {
  if (!AC || muted) return;
  const now = performance.now();
  if (now - (_lastSnd[name] || 0) < (_sndGap[name] || 45)) return;
  _lastSnd[name] = now;
  const f = SFX[name];
  if (f) f();
}
/** 程序化背景音乐：E 小调强力和弦 + 节奏贝斯 + 军鼓，电视转播竞技感 */
function startMusic() {
  if (musicTimer || !AC) return;
  const bpm = 140, sd = 60 / bpm / 2;
  let step = 0, next = AC.currentTime + 0.2;
  const roots = [82.41, 82.41, 98.0, 73.42];               // E E G D
  const chords = [[164.8, 246.9], [164.8, 246.9], [196.0, 293.7], [146.8, 220.0]];
  const lead = [329.6, 392.0, 440.0, 493.9, 587.3, 659.3];
  let li = 2;
  const schedule = (t, i) => {
    const bar = Math.floor(i / 8) % 4, s = i % 8, d = t - AC.currentTime;
    const intense = (window.G && G.phase === "fight") ? 1 : 0.55;
    if (s % 2 === 0 || s === 3 || s === 7) tone(roots[bar], sd * 1.6, "sawtooth", 0.12 * intense, 0, d, musicG);
    if (s === 0 || s === 4 || s === 6) chords[bar].forEach(f => tone(f, sd * 1.8, "square", 0.03 * intense, 0, d, musicG));
    if (s === 2 || s === 6) noiseBurst(0.09, 0.09 * intense, 2200, d, 0.9);
    if (s === 0 || s === 4) tone(55, sd * 0.9, "sine", 0.22 * intense, -25, d, musicG);
    if (intense > 0.9 && Math.random() < 0.45) {
      li = clamp(li + pick([-1, 0, 1, 1, -2, 2]), 0, lead.length - 1);
      tone(lead[li], sd * 1.3, "square", 0.045, 0, d, musicG);
    }
  };
  musicTimer = setInterval(() => {
    if (!AC || AC.state !== "running") { next = AC ? AC.currentTime + 0.1 : 0; return; }
    // 标签页后台时定时器被节流：丢弃积压的音符，避免切回时一次性补发几百个音（爆音+卡顿）
    if (next < AC.currentTime - 0.25) next = AC.currentTime + 0.05;
    while (next < AC.currentTime + 0.3) { schedule(next, step++); next += sd; }
  }, 80);
}

// =====================================================================
//  输入：键盘（2 套按键）+ 手柄（Xbox 标准映射，最多 4 个）
// =====================================================================
/** 两位键盘玩家的按键布局 */
const KEYMAPS = [
  { name: "WASD", up: "KeyW", down: "KeyS", left: "KeyA", right: "KeyD", weapon: ["Space"], boost: ["ShiftLeft"], srimech: ["KeyE"], taunt: ["KeyQ"], join: "Space", hint: "WASD 驾驶 · 空格 武器 · 左Shift 冲刺 · E 自翻正 · Q 鸣笛" },
  { name: "方向键", up: "ArrowUp", down: "ArrowDown", left: "ArrowLeft", right: "ArrowRight", weapon: ["Enter", "NumpadEnter"], boost: ["ShiftRight"], srimech: ["Slash"], taunt: ["Period"], join: "Enter", hint: "方向键 驾驶 · 回车 武器 · 右Shift 冲刺 · / 自翻正 · . 鸣笛" },
];
const keysDown = new Map(); // code → 按下时间戳
const keyEdges = new Set(); // 本帧新按下的键
const GAME_KEYS = new Set();
for (const m of KEYMAPS) [m.up, m.down, m.left, m.right, ...m.weapon, ...m.boost, ...m.srimech, ...m.taunt].forEach(c => GAME_KEYS.add(c));
["Space", "Enter", "Escape", "Tab", "KeyC", "KeyV", "KeyP", "KeyM", "KeyH", "Digit1", "Digit2", "Digit3", "Digit4", "Backspace"].forEach(c => GAME_KEYS.add(c));

const kbAxis = (neg, pos) => {
  const a = keysDown.get(neg), b = keysDown.get(pos);
  if (a !== undefined && b !== undefined) return b > a ? 1 : -1; // 同时按下时以后按的为准
  return b !== undefined ? 1 : a !== undefined ? -1 : 0;
};
const kbAny = list => { for (const c of list) if (keysDown.has(c)) return true; return false; };
const kbEdge = code => keyEdges.has(code);

/** 读取键盘对应玩家的原始输入 */
function readKeyboard(i) {
  const m = KEYMAPS[i];
  return {
    steer: kbAxis(m.left, m.right), throttle: -kbAxis(m.up, m.down),
    weapon: kbAny(m.weapon) ? 1 : 0, boost: kbAny(m.boost), srimech: kbAny(m.srimech),
    tauntEdge: m.taunt.some(kbEdge), weaponEdge: m.weapon.some(kbEdge),
  };
}

// ---------- 手柄 ----------
const PAD_DEAD = 0.18;
const PADS = []; // 按 gamepad.index 存放当前帧状态
function radial(x, y) {
  const m = Math.hypot(x, y);
  if (m < PAD_DEAD) return [0, 0];
  const s = Math.min(1, (m - PAD_DEAD) / (1 - PAD_DEAD)) / m;
  return [x * s, y * s];
}
/** 每帧轮询手柄，计算边沿触发 */
function pollPads() {
  const list = navigator.getGamepads ? navigator.getGamepads() : [];
  for (let i = 0; i < Math.max(list.length, PADS.length); i++) {
    const gp = list[i];
    if (!gp || !gp.connected) { PADS[i] = null; continue; }
    const b = k => !!(gp.buttons[k] && gp.buttons[k].pressed);
    const bv = k => (gp.buttons[k] ? (typeof gp.buttons[k].value === "number" ? gp.buttons[k].value : (gp.buttons[k].pressed ? 1 : 0)) : 0);
    let [mx, my] = radial(gp.axes[0] || 0, gp.axes[1] || 0);
    if (b(14) || b(15) || b(12) || b(13)) { // 十字键优先
      mx = (b(15) ? 1 : 0) - (b(14) ? 1 : 0);
      my = (b(13) ? 1 : 0) - (b(12) ? 1 : 0);
    }
    const [ax, ay] = radial(gp.axes[2] || 0, gp.axes[3] || 0);
    const prev = PADS[i];
    // 扳机：部分浏览器把扳机映射到 axes 上，这里兼容两者
    let rt = bv(7), lt = bv(6);
    if (!rt && gp.axes.length > 5 && gp.axes[5] > -0.98) rt = Math.max(0, (gp.axes[5] + 1) / 2);
    if (!lt && gp.axes.length > 4 && gp.axes[4] > -0.98) lt = Math.max(0, (gp.axes[4] + 1) / 2);
    const cur = {
      index: i, id: gp.id, gp, mx, my, ax, ay, rt, lt,
      a: b(0), b: b(1), x: b(2), y: b(3), lb: b(4), rb: b(5), start: b(9), back: b(8), ls: b(10), rs: b(11),
      up: b(12) || my < -0.6, down: b(13) || my > 0.6, left: b(14) || mx < -0.6, right: b(15) || mx > 0.6,
    };
    for (const k of ["start", "back", "a", "b", "x", "y", "lb", "rb", "up", "down", "left", "right", "ls", "rs"]) cur[k + "Edge"] = cur[k] && !(prev && prev[k]);
    PADS[i] = cur;
  }
}
/** 手柄震动（强 / 弱马达幅度 0..1，时长 ms） */
function rumble(padIdx, strong, weak, ms) {
  const p = PADS[padIdx];
  if (!p || !p.gp) return;
  const act = p.gp.vibrationActuator;
  if (act && act.playEffect) {
    try { act.playEffect("dual-rumble", { duration: ms, strongMagnitude: clamp(strong, 0, 1), weakMagnitude: clamp(weak, 0, 1) }).catch(() => {}); } catch (e) {}
  }
}
const connectedPads = () => PADS.filter(Boolean);

function clearInput() { keysDown.clear(); keyEdges.clear(); }
function endFrameInput() { keyEdges.clear(); }
