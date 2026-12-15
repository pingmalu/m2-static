"use strict";
// =====================================================================
//  恐龙地下城 · Dino Dungeons —— 核心模块：工具 / 颜色 / 音频 / 输入
// =====================================================================

const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const rand = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
const randi = (a, b) => Math.floor(rand(a, b + 1));
const pick = arr => arr[Math.floor(Math.random() * arr.length)];
const sgn = v => (v < 0 ? -1 : 1);
const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
const easeOut = t => 1 - (1 - t) * (1 - t);
const easeInOut = t => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
/** 角度差归一化到 [-PI, PI] */
function angDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= TAU;
  while (d < -Math.PI) d += TAU;
  return d;
}

/** 整数坐标哈希 → [0,1) */
function hash2(x, y, s = 0) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** 平滑值噪声 */
function vnoise(x, y, s) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi, s), b = hash2(xi + 1, yi, s), c = hash2(xi, yi + 1, s), d = hash2(xi + 1, yi + 1, s);
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}

// ---------- 颜色工具（带缓存，绘制时每帧会大量调用）----------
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
const _h2 = n => (n < 16 ? "0" : "") + n.toString(16);
const _mixCache = new Map();
function mix(a, b, t) {
  t = Math.round(clamp(t, 0, 1) * 24) / 24;
  const k = a + b + t;
  let r = _mixCache.get(k);
  if (r) return r;
  const A = hexToRgb(a), B = hexToRgb(b);
  r = "#" + _h2(Math.round(A[0] + (B[0] - A[0]) * t)) + _h2(Math.round(A[1] + (B[1] - A[1]) * t)) + _h2(Math.round(A[2] + (B[2] - A[2]) * t));
  _mixCache.set(k, r);
  return r;
}
const lighten = (c, t) => mix(c, "#ffffff", t);
const darken = (c, t) => mix(c, "#000000", t);
function rgba(hex, a) {
  const c = hexToRgb(hex);
  return "rgba(" + c[0] + "," + c[1] + "," + c[2] + "," + a + ")";
}

// =====================================================================
//  音频：WebAudio 分层合成音效（低频冲击体 / 金属分音 / 扫频噪声 / 拨奏）
//        + 程序生成卷积混响 + 母带压缩 + 程序化背景音乐
// =====================================================================
let AC = null, masterG = null, sfxG = null, uiG = null, musicG = null, muted = false, musicTimer = 0;

function ensureAudio() {
  if (AC) { if (AC.state === "suspended") AC.resume(); return; }
  try {
    AC = new (window.AudioContext || window.webkitAudioContext)();
    // 母带压缩：多层音效叠加时不削波，整体听感更“粘合”
    const comp = AC.createDynamicsCompressor();
    comp.threshold.value = -14; comp.knee.value = 20; comp.ratio.value = 4.5; comp.attack.value = 0.003; comp.release.value = 0.22;
    comp.connect(AC.destination);
    masterG = AC.createGain(); masterG.gain.value = muted ? 0 : 0.9; masterG.connect(comp);
    // 混响：程序生成的石砌地牢脉冲响应（1.8 秒，尾部逐渐变暗）
    const conv = AC.createConvolver(); conv.buffer = makeIR(1.8, 3.0, 0.75);
    const revG = AC.createGain(); revG.gain.value = 0.8; conv.connect(revG); revG.connect(masterG);
    const bus = (vol, send) => { const g = AC.createGain(), s = AC.createGain(); g.gain.value = vol; s.gain.value = send; g.connect(masterG); g.connect(s); s.connect(conv); return g; };
    sfxG = bus(0.6, 0.3);     // 游戏音效：较多混响，像在石头大厅里
    uiG = bus(0.5, 0.08);     // 界面/提示音：基本干声，保持清晰
    musicG = bus(0.38, 0.18); // 背景音乐
    startMusic();
  } catch (e) { AC = null; }
}
/** 生成脉冲响应：指数衰减的立体声噪声，尾部用逐渐变强的一阶低通模拟高频被墙面吸收 */
function makeIR(seconds, decay, damp) {
  const sr = AC.sampleRate, len = Math.floor(sr * seconds), pre = Math.floor(sr * 0.012);
  const buf = AC.createBuffer(2, len, sr);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let lp = 0;
    for (let i = pre; i < len; i++) {
      const p = (i - pre) / (len - pre);
      lp += ((Math.random() * 2 - 1) - lp) * (1 - damp * p);
      d[i] = lp * Math.pow(1 - p, decay);
    }
  }
  return buf;
}
function toggleMute() {
  muted = !muted;
  if (masterG) masterG.gain.value = muted ? 0 : 0.9;
  return muted;
}
/** 随机音高抖动：避免连续音效听起来像机关枪一样完全相同 */
const jit = (v, p) => v * (1 + (Math.random() * 2 - 1) * (p || 0.06));
/** 输出到总线，可选轻微随机声像，让音效有空间感 */
function out(node, dest, pan) {
  if (pan && AC.createStereoPanner) {
    const p = AC.createStereoPanner(); p.pan.value = clamp((Math.random() * 2 - 1) * pan, -1, 1);
    node.connect(p); p.connect(dest || sfxG);
  } else node.connect(dest || sfxG);
}
/**
 * 基础音色：f 频率 / d 时长 / type 波形 / vol 音量 / slide 滑音(Hz) / delay 延迟 / dest 总线
 * o: { atk 起音秒数, lp 低通起点, lpEnd 低通终点, q 滤波共振, pan 随机声像 }
 * 带起音包络避免爆音；square/sawtooth 默认经过随时间闭合的低通，去掉刺耳的高次谐波
 */
function tone(f, d, type, vol, slide, delay, dest, o) {
  if (!AC || muted) return;
  o = o || {};
  const t = AC.currentTime + (delay || 0), atk = o.atk || 0.005;
  const osc = AC.createOscillator(), g = AC.createGain();
  osc.type = type || "square";
  osc.frequency.setValueAtTime(f, t);
  if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, f + slide), t + d);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(vol, t + atk);
  g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  let n = osc;
  if (o.lp || osc.type === "square" || osc.type === "sawtooth") {
    const lp = AC.createBiquadFilter(); lp.type = "lowpass"; lp.Q.value = o.q || 0.7;
    const f0 = o.lp || clamp(f * 6, 600, 8000), f1 = o.lpEnd || Math.max(80, f0 * 0.35);
    lp.frequency.setValueAtTime(f0, t); lp.frequency.exponentialRampToValueAtTime(f1, t + d);
    osc.connect(lp); n = lp;
  }
  n.connect(g); out(g, dest, o.pan);
  osc.start(t); osc.stop(t + d + 0.05);
}
let _noiseBuf = null;
function noiseBuffer() {
  if (!_noiseBuf) {
    _noiseBuf = AC.createBuffer(1, AC.sampleRate * 2, AC.sampleRate);
    const arr = _noiseBuf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < arr.length; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + w * 0.0990460;
      b1 = 0.96300 * b1 + w * 0.2965164;
      b2 = 0.57000 * b2 + w * 1.0526913;
      arr[i] = (b0 + b1 + b2 + w * 0.1848) * 0.22;
    }
  }
  return _noiseBuf;
}
/**
 * 噪声爆发：d 时长 / vol / freq 滤波中心 / delay / q
 * o: { type 滤波类型(默认 bandpass), fEnd 滤波扫频终点, atk 起音, dest 总线, pan 随机声像 }
 */
function noiseBurst(d, vol, freq, delay, q, o) {
  if (!AC || muted) return;
  o = o || {};
  const t = AC.currentTime + (delay || 0);
  const s = AC.createBufferSource(); s.buffer = noiseBuffer(); s.loop = true;
  const f = AC.createBiquadFilter(); f.type = o.type || "bandpass"; f.Q.value = q || 0.8;
  f.frequency.setValueAtTime(freq || 1200, t);
  if (o.fEnd) f.frequency.exponentialRampToValueAtTime(o.fEnd, t + d);
  const g = AC.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(vol, t + (o.atk || 0.003));
  g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  s.connect(f); f.connect(g); out(g, o.dest, o.pan === undefined ? 0.3 : o.pan);
  s.start(t, Math.random() * 1.5); s.stop(t + d + 0.05);
}
/** 低频冲击体（类似底鼓）：f0→f1 快速下滑的正弦，是所有撞击 / 爆炸的“肉” */
function thump(f0, f1, d, vol, delay, atk, dest) {
  if (!AC || muted) return;
  const t = AC.currentTime + (delay || 0);
  const o = AC.createOscillator(), g = AC.createGain();
  o.type = "sine";
  o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + d * 0.6);
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + (atk || 0.004)); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  o.connect(g); g.connect(dest || sfxG);
  o.start(t); o.stop(t + d + 0.05);
}
/** 金属敲击：一组非谐波分音（钟 / 铁砧式比例）+ 瞬态噪声，带随机失谐，每次听起来都略有不同 */
const METAL_RATIOS = [1, 1.47, 2.09, 2.56, 3.01, 3.84];
function metal(f, d, vol, delay, o) {
  if (!AC || muted) return;
  o = o || {};
  const t = AC.currentTime + (delay || 0), n = o.partials || 5;
  const hp = AC.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = o.hp || f * 0.6;
  out(hp, o.dest, o.pan === undefined ? 0.25 : o.pan);
  for (let i = 0; i < n; i++) {
    const osc = AC.createOscillator(), eg = AC.createGain();
    osc.type = "sine";
    osc.frequency.value = f * METAL_RATIOS[i] * (1 + (Math.random() - 0.5) * 0.02);
    const a = vol / (1 + i * 0.9), dd = d * (1 - i * 0.12);
    eg.gain.setValueAtTime(0.0001, t); eg.gain.linearRampToValueAtTime(a, t + 0.002); eg.gain.exponentialRampToValueAtTime(0.0001, t + dd);
    osc.connect(eg); eg.connect(hp);
    osc.start(t); osc.stop(t + dd + 0.05);
  }
  noiseBurst(0.03, vol * 0.8, f * 2.5, delay, 1.5, { dest: o.dest });
}
/** 乐音拨奏：三角 / 正弦 + 随衰减闭合的低通，用于界面、金币、提示与旋律，柔和悦耳 */
function pluck(f, d, vol, delay, o) {
  o = o || {};
  const dest = o.dest || uiG;
  tone(f, d, o.type || "triangle", vol, 0, delay, dest, { atk: o.atk || 0.004, lp: f * 5, lpEnd: f * 1.2, q: 1 });
  tone(f, d * 0.8, "sine", vol * 0.5, 0, delay, dest, { atk: 0.004 });
}
/** 呼啸 / 挥动：带通噪声从 f0 扫到 f1，音量先起后落 */
function whoosh(d, vol, f0, f1, delay, o) {
  o = o || {};
  noiseBurst(d, vol, f0, delay, o.q || 1.4, { fEnd: f1, atk: d * (o.atkFrac || 0.4), dest: o.dest, pan: o.pan });
}
/** 噼啪 / 碎屑：在 d 秒内随机撒 n 个极短噪声颗粒（火焰、电弧、碎石、火花） */
function crackle(d, vol, n, freq, delay, o) {
  o = o || {};
  for (let i = 0; i < n; i++) {
    noiseBurst(0.012 + Math.random() * 0.03, vol * (0.4 + Math.random() * 0.6), freq * (0.6 + Math.random() * 0.9),
      (delay || 0) + Math.random() * d, o.q || 2.5, { type: o.type || "bandpass", pan: 0.5, dest: o.dest });
  }
}
// ---------- 背景音乐用乐器 ----------
function bassNote(f, d, vol, delay) { tone(f, d, "triangle", vol, 0, delay, musicG, { atk: 0.01, lp: 600, lpEnd: 180 }); tone(f, d * 0.9, "sine", vol * 0.6, 0, delay, musicG, { atk: 0.01 }); }
function padNote(f, d, vol, delay) { tone(f, d, "sawtooth", vol, 0, delay, musicG, { atk: d * 0.35, lp: 1100, lpEnd: 500, q: 0.5 }); }
function kick(vol, delay) { thump(130, 42, 0.2, vol, delay, 0.002, musicG); }
function snare(vol, delay) { noiseBurst(0.12, vol, 1800, delay, 0.7, { dest: musicG, pan: 0 }); thump(210, 140, 0.06, vol * 0.7, delay, 0.002, musicG); }
function hat(vol, delay) { noiseBurst(0.03, vol, 9000, delay, 1, { type: "highpass", dest: musicG, pan: 0.15 }); }
const SFX = {
  // ---- 近战 / 受击：低频冲击体 + 滤波噪声 + 高频瞬态 ----
  swing() { whoosh(0.2, 0.3, jit(900), 300); },
  hit() { thump(jit(170), 60, 0.14, 0.55); noiseBurst(0.09, 0.4, jit(800), 0, 0.9, { fEnd: 300 }); noiseBurst(0.03, 0.3, 3000, 0, 1, { type: "highpass" }); },
  crit() { thump(200, 50, 0.2, 0.7); noiseBurst(0.14, 0.5, 1400, 0, 0.8, { fEnd: 400 }); metal(jit(1800), 0.3, 0.12, 0.01); thump(70, 30, 0.35, 0.4, 0.02, 0.02); },
  hurt() { tone(jit(210), 0.28, "sawtooth", 0.3, -120, 0, sfxG, { lp: 1100, lpEnd: 350, atk: 0.01 }); thump(150, 60, 0.12, 0.4); noiseBurst(0.12, 0.25, 600, 0, 0.7); },
  die() { tone(320, 0.7, "sawtooth", 0.28, -230, 0, sfxG, { lp: 900, lpEnd: 200, atk: 0.02 }); thump(120, 40, 0.4, 0.5, 0.45); noiseBurst(0.3, 0.3, 400, 0.45, 0.6); },
  // ---- 移动 ----
  jump() { whoosh(0.18, 0.18, 400, 1600); tone(jit(260), 0.14, "sine", 0.12, 260); },
  djump() { whoosh(0.16, 0.2, 500, 2200); tone(330, 0.12, "sine", 0.12, 330); tone(520, 0.12, "triangle", 0.08, 260, 0.05); },
  land() { thump(jit(110), 50, 0.12, 0.4); noiseBurst(0.08, 0.25, 350, 0, 0.7, { fEnd: 150 }); },
  dash() { whoosh(0.28, 0.35, 500, 2800, 0, { atkFrac: 0.3 }); tone(420, 0.2, "sawtooth", 0.05, -260, 0, sfxG, { lp: 1200 }); },
  fall() { whoosh(0.3, 0.3, 1800, 300); thump(140, 45, 0.25, 0.45, 0.2); noiseBurst(0.15, 0.3, 350, 0.2, 0.6); },
  wing() { whoosh(0.22, 0.22, 300, 900, 0, { q: 0.8, atkFrac: 0.5 }); },
  stam() { pluck(330, 0.14, 0.1, 0, { type: "sine" }); },
  // ---- 拾取 / 成长：柔和拨奏 + 空间混响 ----
  coin() { pluck(1319, 0.1, 0.16); pluck(1760, 0.22, 0.16, 0.07); },
  gem() { [1047, 1319, 1568, 2093].forEach((f, i) => pluck(f, 0.3, 0.14, i * 0.05, { type: "sine", dest: sfxG })); noiseBurst(0.3, 0.06, 7000, 0, 1, { type: "highpass", atk: 0.1 }); },
  eat() { for (let i = 0; i < 3; i++) { thump(jit(240), 110, 0.08, 0.35, i * 0.1); noiseBurst(0.06, 0.25, 1400, i * 0.1, 1.2, { fEnd: 500 }); } },
  heal() { [523, 659, 784, 1047].forEach((f, i) => pluck(f, 0.4, 0.14, i * 0.07, { type: "sine", dest: sfxG })); },
  equip() { metal(jit(1200), 0.25, 0.18); [523, 659, 784, 1047].forEach((f, i) => pluck(f, 0.22, 0.12, 0.08 + i * 0.06)); },
  chest() { tone(160, 0.3, "sawtooth", 0.12, 50, 0, sfxG, { lp: 700, lpEnd: 400, atk: 0.05 }); noiseBurst(0.25, 0.12, 900, 0, 1.5, { fEnd: 1500, atk: 0.1 }); [330, 392, 494, 659, 784].forEach((f, i) => pluck(f, 0.35, 0.16, 0.25 + i * 0.07, { dest: sfxG })); },
  egg() { crackle(0.25, 0.3, 8, 2500); [392, 494, 587, 784, 988].forEach((f, i) => pluck(f, 0.3, 0.15, 0.15 + i * 0.06, { dest: sfxG })); },
  petUp() { [659, 784, 988, 1319].forEach((f, i) => pluck(f, 0.25, 0.13, i * 0.05, { dest: sfxG })); },
  level() { [523, 659, 784, 1047, 1319].forEach((f, i) => pluck(f, 0.45, 0.15, i * 0.09, { dest: sfxG })); padNote(262, 1.2, 0.08, 0); padNote(392, 1.2, 0.06, 0); },
  revive() { [392, 523, 659, 880].forEach((f, i) => pluck(f, 0.35, 0.15, i * 0.08, { type: "sine", dest: sfxG })); noiseBurst(0.5, 0.06, 6000, 0, 1, { type: "highpass", atk: 0.2 }); },
  clear() { [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => pluck(f, 0.5, 0.15, i * 0.11, { dest: sfxG })); [262, 330, 392].forEach(f => padNote(f, 1.6, 0.06, 0.3)); },
  // ---- 恐龙：低通锯齿“喉音” + 次低频 + 气息噪声 ----
  roar() { tone(jit(120), 0.75, "sawtooth", 0.3, -50, 0, sfxG, { lp: 900, lpEnd: 300, atk: 0.04, q: 2 }); tone(62, 0.8, "square", 0.2, -22, 0, sfxG, { lp: 400, atk: 0.04 }); noiseBurst(0.6, 0.3, 350, 0, 0.6, { atk: 0.05 }); thump(90, 40, 0.5, 0.4, 0, 0.03); },
  bossRoar() { tone(jit(85), 1.2, "sawtooth", 0.35, -35, 0, sfxG, { lp: 800, lpEnd: 200, atk: 0.06, q: 2 }); tone(45, 1.3, "square", 0.25, -14, 0, sfxG, { lp: 300, atk: 0.06 }); noiseBurst(1.0, 0.35, 280, 0, 0.6, { atk: 0.08 }); thump(70, 28, 1.0, 0.5, 0, 0.05); },
  spit() { whoosh(0.18, 0.25, 2200, 500); tone(480, 0.14, "sine", 0.15, -280); noiseBurst(0.08, 0.2, 900, 0.12, 0.8); },
  ram() { thump(130, 40, 0.3, 0.7); noiseBurst(0.22, 0.5, 550, 0, 0.6, { fEnd: 200 }); thump(60, 28, 0.45, 0.4, 0.02, 0.03); crackle(0.2, 0.2, 5, 1500, 0.03); },
  transform() { [196, 262, 330, 392, 523, 784, 1047].forEach((f, i) => pluck(f, 0.3, 0.14, i * 0.06, { dest: sfxG })); tone(110, 1.0, "sawtooth", 0.18, 80, 0, sfxG, { lp: 600, lpEnd: 2400, atk: 0.1 }); noiseBurst(0.6, 0.25, 800, 0, 0.8, { fEnd: 4000, atk: 0.3 }); thump(80, 30, 0.6, 0.4, 0.3, 0.03); },
  // ---- 元素 / 环境 ----
  fire() { noiseBurst(0.18, 0.2, 700, 0, 0.5, { atk: 0.03 }); crackle(0.18, 0.2, 5, 2500); },
  zap() { crackle(0.14, 0.35, 10, 4500, 0, { type: "highpass" }); tone(1200, 0.14, "sawtooth", 0.1, -900, 0, sfxG, { lp: 5000, lpEnd: 800 }); },
  smash() { thump(95, 35, 0.35, 0.7); noiseBurst(0.35, 0.5, 300, 0, 0.5, { fEnd: 120 }); crackle(0.3, 0.25, 7, 1200, 0.04); },
  brk() { noiseBurst(0.16, 0.4, 1000, 0, 0.7, { fEnd: 300 }); thump(150, 60, 0.1, 0.3); crackle(0.25, 0.3, 8, 1800, 0.02); },
  collapse() { noiseBurst(0.8, 0.55, 240, 0, 0.5, { fEnd: 90, atk: 0.05 }); thump(75, 28, 0.7, 0.55, 0, 0.04); crackle(0.7, 0.35, 14, 1000, 0.1); noiseBurst(0.4, 0.3, 900, 0.15, 0.7); },
  portal() { [262, 330, 392, 523, 659, 784].forEach((f, i) => pluck(f, 0.6, 0.13, i * 0.08, { type: "sine", dest: sfxG })); noiseBurst(0.8, 0.12, 2000, 0, 1.2, { fEnd: 6000, atk: 0.3 }); padNote(131, 1.2, 0.08, 0); },
  // ---- 枪械：加特林（高频短促）/ 马克沁（低沉厚重，带弹壳落地声） ----
  gatling() { thump(jit(200), 80, 0.05, 0.3); noiseBurst(0.05, 0.3, jit(2400), 0, 1.2, { fEnd: 900 }); noiseBurst(0.02, 0.25, 5000, 0, 1, { type: "highpass" }); },
  maxim() { thump(jit(130), 50, 0.1, 0.45); noiseBurst(0.09, 0.4, jit(1000), 0, 0.9, { fEnd: 300 }); noiseBurst(0.03, 0.3, 4000, 0, 1, { type: "highpass" }); metal(jit(3200), 0.08, 0.04, 0.09, { partials: 3 }); },
  gunSpin() { tone(140, 0.14, "sawtooth", 0.05, 110, 0, sfxG, { lp: 900 }); noiseBurst(0.12, 0.08, 1800, 0, 2, { fEnd: 2600 }); },
  // ---- 界面 / 系统：干声拨奏 ----
  ui() { pluck(880, 0.08, 0.12, 0, { type: "sine" }); },
  join() { pluck(523, 0.12, 0.14); pluck(784, 0.25, 0.14, 0.1); },
  leave() { pluck(784, 0.12, 0.14); pluck(392, 0.25, 0.14, 0.1); },
  warn() { for (let i = 0; i < 3; i++) pluck(880, 0.18, 0.16, i * 0.25); },
};
const _lastSnd = {};
const _sndGap = { gatling: 30, maxim: 60 };
function sfx(name) {
  if (!AC || muted) return;
  const now = performance.now();
  if (now - (_lastSnd[name] || 0) < (_sndGap[name] || 45)) return;
  _lastSnd[name] = now;
  const f = SFX[name];
  if (f) f();
}
/** 程序化背景音乐：C-G-Am-F 循环 —— 柔和贝斯 + 暖音垫 + 拨奏琶音 + 五声音阶旋律 + 轻鼓组 */
function startMusic() {
  if (musicTimer || !AC) return;
  const bpm = 128, sd = 60 / bpm / 2;
  let step = 0, next = AC.currentTime + 0.15;
  const roots = [130.81, 98.0, 110.0, 87.31];
  const chords = [[261.6, 329.6, 392.0], [196.0, 246.9, 392.0], [220.0, 261.6, 329.6], [174.6, 220.0, 261.6]];
  const penta = [523.3, 587.3, 659.3, 783.99, 880.0, 1046.5];
  let mi = 2;
  const schedule = (t, i) => {
    const bar = Math.floor(i / 8) % 4, s = i % 8, d = t - AC.currentTime;
    if (s % 2 === 0) bassNote(roots[bar], sd * 1.8, 0.2, d);
    if (s === 0) chords[bar].forEach(f => padNote(f, sd * 8, 0.03, d));
    if (s === 0 || s === 4) kick(0.28, d);
    if (s === 4) snare(0.08, d);
    if (s % 2 === 1) hat(0.04, d);
    pluck(chords[bar][[0, 1, 2, 1, 0, 1, 2, 1][s]], sd * 0.9, 0.03, d, { dest: musicG });
    if (Math.random() < 0.55) {
      mi = clamp(mi + pick([-1, 0, 1, 1, -2]), 0, penta.length - 1);
      pluck(penta[mi], sd * 1.6, 0.06, d, { type: "sine", dest: musicG });
    }
  };
  musicTimer = setInterval(() => {
    if (!AC || AC.state !== "running") { next = AC ? AC.currentTime + 0.1 : 0; return; }
    while (next < AC.currentTime + 0.3) { schedule(next, step++); next += sd; }
  }, 80);
}

// =====================================================================
//  输入：键盘（4 套按键）+ 手柄（Xbox 标准映射）
// =====================================================================
/** 4 位玩家的键盘布局（sprint：冲刺加速；bag：打开背包） */
const KEYMAPS = [
  { name: "WASD", up: "KeyW", down: "KeyS", left: "KeyA", right: "KeyD", atk: ["KeyJ"], jump: ["KeyK", "Space"], dash: ["KeyL"], roar: ["KeyI"], sprint: ["ShiftLeft"], bag: ["KeyU"], hint: "WASD 移动 · J攻击 · K/空格跳 · L翻滚 · I咆哮 · 左Shift冲刺 · U背包" },
  { name: "方向键", up: "ArrowUp", down: "ArrowDown", left: "ArrowLeft", right: "ArrowRight", atk: ["Period"], jump: ["Slash"], dash: ["ShiftRight"], roar: ["Comma"], sprint: ["Quote"], bag: ["Semicolon"], hint: "方向键 · . 攻击 · / 跳 · 右Shift翻滚 · , 咆哮 · ' 冲刺 · ; 背包" },
  { name: "TFGH", up: "KeyT", down: "KeyG", left: "KeyF", right: "KeyH", atk: ["KeyR"], jump: ["KeyY"], dash: ["KeyV"], roar: ["KeyB"], sprint: ["KeyC"], bag: ["KeyN"], hint: "TFGH 移动 · R攻击 · Y跳 · V翻滚 · B咆哮 · C冲刺 · N背包" },
  { name: "小键盘", up: "Numpad8", down: "Numpad5", left: "Numpad4", right: "Numpad6", atk: ["Numpad0"], jump: ["Numpad1"], dash: ["Numpad3"], roar: ["NumpadEnter"], sprint: ["Numpad2"], bag: ["Numpad7"], hint: "小键盘 8456 · 0攻击 · 1跳 · 3翻滚 · Enter咆哮 · 2冲刺 · 7背包" },
];
const keysDown = new Map(); // code → 按下时间戳
const GAME_KEYS = new Set();
for (const m of KEYMAPS) [m.up, m.down, m.left, m.right, ...m.atk, ...m.jump, ...m.dash, ...m.roar, ...m.sprint, ...m.bag].forEach(c => GAME_KEYS.add(c));
["Space", "Enter", "Escape", "Equal", "Minus", "NumpadAdd", "NumpadSubtract", "Tab"].forEach(c => GAME_KEYS.add(c));

const kbAxis = (neg, pos) => {
  const a = keysDown.get(neg), b = keysDown.get(pos);
  if (a !== undefined && b !== undefined) return b > a ? 1 : -1; // 同时按下时以后按的为准，避免卡顿
  return b !== undefined ? 1 : a !== undefined ? -1 : 0;
};
const kbAny = list => { for (const c of list) if (keysDown.has(c)) return true; return false; };

/** 读取键盘对应玩家的原始输入 */
function readKeyboard(i) {
  const m = KEYMAPS[i];
  let mx = kbAxis(m.left, m.right), my = kbAxis(m.up, m.down);
  if (mx && my) { mx *= Math.SQRT1_2; my *= Math.SQRT1_2; } // 斜向不加速
  return { mx, my, atk: kbAny(m.atk), jump: kbAny(m.jump), dash: kbAny(m.dash), roar: kbAny(m.roar), sprint: kbAny(m.sprint) ? 1 : 0, bag: kbAny(m.bag) };
}

// ---------- 手柄 ----------
const PAD_DEAD = 0.2;
const PADS = []; // 按 gamepad.index 存放当前帧状态
function radial(x, y) {
  const m = Math.hypot(x, y);
  if (m < PAD_DEAD) return [0, 0];
  const s = Math.min(1, (m - PAD_DEAD) / (1 - PAD_DEAD)) / m;
  return [x * s, y * s];
}
/** 每帧轮询手柄，并计算边沿触发（start/back/a/b/x/y 与方向键导航） */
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
      if (mx && my) { mx *= Math.SQRT1_2; my *= Math.SQRT1_2; }
    }
    const [ax, ay] = radial(gp.axes[2] || 0, gp.axes[3] || 0);
    const prev = PADS[i];
    // RT 线性扳机 → 冲刺强度（0..1）；部分浏览器把扳机映射到 axes 上，这里兼容两者
    let rt = bv(7);
    if (!rt && gp.axes.length > 5 && gp.axes[5] > -0.98) rt = Math.max(0, (gp.axes[5] + 1) / 2);
    const cur = {
      index: i, id: gp.id, gp, mx, my, ax, ay, hasAim: Math.hypot(ax, ay) > 0.35,
      atk: b(2) || b(5), jump: b(0), dash: b(1) || b(6), roar: b(3) || b(4), sprint: rt > 0.06 ? Math.min(1, rt) : 0,
      start: b(9), back: b(8), a: b(0), b: b(1), x: b(2), y: b(3),
      // 菜单导航方向（十字键或左摇杆）
      up: b(12) || my < -0.6, down: b(13) || my > 0.6, left: b(14) || mx < -0.6, right: b(15) || mx > 0.6,
    };
    for (const k of ["start", "back", "a", "b", "x", "y", "up", "down", "left", "right"]) cur[k + "Edge"] = cur[k] && !(prev && prev[k]);
    PADS[i] = cur;
  }
}
function rumble(padIdx, strong, weak, ms) {
  const p = PADS[padIdx];
  if (!p || !p.gp) return;
  const act = p.gp.vibrationActuator;
  if (act && act.playEffect) {
    try { act.playEffect("dual-rumble", { duration: ms, strongMagnitude: strong, weakMagnitude: weak }).catch(() => {}); } catch (e) {}
  }
}
const connectedPads = () => PADS.filter(Boolean);

function clearInput() { keysDown.clear(); }
