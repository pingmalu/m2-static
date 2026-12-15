"use strict";
// =====================================================================
//  地下城狂飙 · Dungeon Kart —— 核心模块：工具 / 颜色 / 音频 / 输入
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
/** 指数平滑：dt 无关的阻尼系数 */
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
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
/** 秒 → "m:ss.mmm" */
function fmtTime(t) {
  if (!(t >= 0)) return "--:--.---";
  const m = Math.floor(t / 60), s = t - m * 60;
  return m + ":" + (s < 10 ? "0" : "") + s.toFixed(3);
}

// ---------- 颜色工具（带缓存）----------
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
//        + 程序生成卷积混响 + 母带压缩 + 多层引擎声 + 程序化背景音乐
// =====================================================================
let AC = null, masterG = null, sfxG = null, uiG = null, musicG = null, engG = null, muted = false, musicTimer = 0;
let musicTempo = 1;   // 决赛圈加速

function ensureAudio() {
  if (AC) { if (AC.state === "suspended") AC.resume(); return; }
  try {
    AC = new (window.AudioContext || window.webkitAudioContext)();
    // 母带压缩：引擎 + 音效 + 音乐叠加时不削波
    const comp = AC.createDynamicsCompressor();
    comp.threshold.value = -14; comp.knee.value = 20; comp.ratio.value = 4.5; comp.attack.value = 0.003; comp.release.value = 0.22;
    comp.connect(AC.destination);
    masterG = AC.createGain(); masterG.gain.value = muted ? 0 : 0.9; masterG.connect(comp);
    // 混响：较短、偏亮的地下隧道（1.1 秒）
    const conv = AC.createConvolver(); conv.buffer = makeIR(1.1, 2.6, 0.6);
    const revG = AC.createGain(); revG.gain.value = 0.8; conv.connect(revG); revG.connect(masterG);
    const bus = (vol, send) => { const g = AC.createGain(), s = AC.createGain(); g.gain.value = vol; s.gain.value = send; g.connect(masterG); g.connect(s); s.connect(conv); return g; };
    sfxG = bus(0.6, 0.24);    // 游戏音效
    uiG = bus(0.5, 0.06);     // 界面 / 倒计时：干声清晰
    musicG = bus(0.36, 0.14); // 背景音乐
    engG = bus(0.5, 0.08);    // 引擎：少量混响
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
/** 随机音高抖动：避免连续音效听起来完全相同 */
const jit = (v, p) => v * (1 + (Math.random() * 2 - 1) * (p || 0.06));
/** 输出到总线，可选轻微随机声像 */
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
/** 金属敲击：一组非谐波分音（钟 / 铁砧式比例）+ 瞬态噪声，带随机失谐 */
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
/** 乐音拨奏：三角 / 正弦 + 随衰减闭合的低通，用于界面、道具、提示与旋律 */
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
/** 噼啪 / 碎屑：在 d 秒内随机撒 n 个极短噪声颗粒（火花、碎石、电弧） */
function crackle(d, vol, n, freq, delay, o) {
  o = o || {};
  for (let i = 0; i < n; i++) {
    noiseBurst(0.012 + Math.random() * 0.03, vol * (0.4 + Math.random() * 0.6), freq * (0.6 + Math.random() * 0.9),
      (delay || 0) + Math.random() * d, o.q || 2.5, { type: o.type || "bandpass", pan: 0.5, dest: o.dest });
  }
}
/** 水泡：随机上滑的短正弦，叠加成咕噜声 */
function bubbles(d, vol, n, f0, delay) {
  for (let i = 0; i < n; i++) {
    const f = f0 * (0.7 + Math.random() * 0.8);
    tone(f, 0.06 + Math.random() * 0.06, "sine", vol * (0.5 + Math.random() * 0.5), f * 0.6, (delay || 0) + Math.random() * d, sfxG, { pan: 0.4 });
  }
}
/** 爆炸：次低频 + 低通扫频噪声 + 碎屑噼啪，size 0.5~2 控制规模 */
function boom(size, delay) {
  const s = size || 1, dl = delay || 0;
  thump(140 * s, 30, 0.35 * s, 0.6, dl);
  thump(70, 26, 0.7 * s, 0.5, dl, 0.03);
  noiseBurst(0.55 * s, 0.6, 1400, dl, 0.5, { type: "lowpass", fEnd: 110, atk: 0.006 });
  noiseBurst(0.08, 0.35, 3500, dl, 0.8, { type: "highpass" });
  crackle(0.45 * s, 0.3, Math.round(8 * s), 1500, dl + 0.05);
}
// ---------- 背景音乐用乐器 ----------
function bassNote(f, d, vol, delay) { tone(f, d, "triangle", vol, 0, delay, musicG, { atk: 0.01, lp: 600, lpEnd: 180 }); tone(f, d * 0.9, "sine", vol * 0.6, 0, delay, musicG, { atk: 0.01 }); }
function padNote(f, d, vol, delay) { tone(f, d, "sawtooth", vol, 0, delay, musicG, { atk: d * 0.35, lp: 1100, lpEnd: 500, q: 0.5 }); }
function kick(vol, delay) { thump(130, 42, 0.2, vol, delay, 0.002, musicG); }
function snare(vol, delay) { noiseBurst(0.12, vol, 1800, delay, 0.7, { dest: musicG, pan: 0 }); thump(210, 140, 0.06, vol * 0.7, delay, 0.002, musicG); }
function hat(vol, delay) { noiseBurst(0.03, vol, 9000, delay, 1, { type: "highpass", dest: musicG, pan: 0.15 }); }
const SFX = {
  // ---- 界面 / 倒计时：干声拨奏 ----
  ui() { pluck(880, 0.08, 0.12, 0, { type: "sine" }); },
  join() { pluck(523, 0.12, 0.14); pluck(784, 0.25, 0.14, 0.1); },
  leave() { pluck(784, 0.12, 0.14); pluck(392, 0.25, 0.14, 0.1); },
  beep() { pluck(440, 0.3, 0.22, 0, { type: "sine", dest: sfxG }); },
  countFinal() { pluck(660, 0.2, 0.16, 0, { type: "sine", dest: sfxG }); },
  go() { pluck(880, 0.6, 0.24, 0, { type: "sine", dest: sfxG }); pluck(1320, 0.5, 0.14, 0.03, { dest: sfxG }); whoosh(0.4, 0.2, 800, 4000, 0, { atkFrac: 0.2 }); },
  tick() { pluck(1600, 0.03, 0.07, 0, { type: "sine" }); },
  points() { pluck(880, 0.1, 0.1); pluck(1175, 0.16, 0.1, 0.07); },
  warn() { for (let i = 0; i < 2; i++) pluck(520, 0.16, 0.16, i * 0.2); },
  // ---- 车辆动作：冲击体 + 轮胎噪声 ----
  hop() { whoosh(0.12, 0.15, 500, 1800); tone(jit(280), 0.12, "sine", 0.1, 240); thump(180, 90, 0.06, 0.2); },
  land() { thump(jit(120), 50, 0.12, 0.45); noiseBurst(0.1, 0.25, 420, 0, 0.7, { fEnd: 180 }); },
  // 轮胎尖啸：高 Q 带通噪声，中心频率随机抖动
  driftLoop() { noiseBurst(0.11, 0.1, jit(1900, 0.1), 0, 4, { atk: 0.02, pan: 0.2 }); noiseBurst(0.1, 0.05, 600, 0, 1.2); },
  spark1() { pluck(880, 0.14, 0.1, 0, { dest: sfxG }); crackle(0.08, 0.15, 3, 4000); },
  spark2() { pluck(1100, 0.14, 0.12, 0, { dest: sfxG }); pluck(1320, 0.16, 0.1, 0.06, { dest: sfxG }); crackle(0.1, 0.2, 5, 4500); },
  spark3() { [1100, 1480, 1760].forEach((f, i) => pluck(f, 0.18, 0.12, i * 0.05, { dest: sfxG })); crackle(0.14, 0.25, 7, 5000); },
  boost() { whoosh(0.5, 0.35, 400, 3200, 0, { atkFrac: 0.3 }); tone(180, 0.45, "sawtooth", 0.16, 420, 0, sfxG, { lp: 500, lpEnd: 2600, atk: 0.03 }); thump(90, 40, 0.3, 0.3); },
  pad() { whoosh(0.3, 0.25, 600, 3600, 0, { atkFrac: 0.25 }); pluck(523, 0.3, 0.12, 0, { dest: sfxG }); pluck(784, 0.3, 0.1, 0.06, { dest: sfxG }); },
  bump() { thump(jit(140), 60, 0.14, 0.5); noiseBurst(0.1, 0.35, 500, 0, 0.8, { fEnd: 200 }); metal(jit(900), 0.1, 0.06, 0, { partials: 3 }); },
  wall() { thump(jit(110), 40, 0.22, 0.65); noiseBurst(0.16, 0.45, 700, 0, 0.6, { fEnd: 220 }); metal(jit(600), 0.25, 0.12); crackle(0.15, 0.15, 4, 1500, 0.02); },
  spin() { tone(600, 0.5, "sawtooth", 0.14, -450, 0, sfxG, { lp: 1800, lpEnd: 300 }); noiseBurst(0.4, 0.3, 1200, 0, 3, { fEnd: 500, atk: 0.02 }); },
  slip() { tone(420, 0.2, "sine", 0.12, 360); noiseBurst(0.18, 0.1, 2000, 0, 2, { fEnd: 3500 }); },
  trick() { whoosh(0.2, 0.2, 600, 2800); pluck(1200, 0.18, 0.1, 0.06, { dest: sfxG }); },
  respawn() { [392, 523, 659, 880].forEach((f, i) => pluck(f, 0.3, 0.14, i * 0.07, { type: "sine", dest: sfxG })); noiseBurst(0.5, 0.06, 5000, 0, 1, { type: "highpass", atk: 0.2 }); },
  splash() { thump(150, 60, 0.2, 0.3); noiseBurst(0.4, 0.4, 800, 0, 0.5, { type: "lowpass", fEnd: 300, atk: 0.01 }); bubbles(0.4, 0.1, 6, 500, 0.08); },
  // ---- 道具 ----
  box() { metal(jit(2400), 0.2, 0.1, 0, { partials: 4 }); [988, 1319, 1568].forEach((f, i) => pluck(f, 0.18, 0.12, i * 0.06, { dest: sfxG })); },
  got() { pluck(784, 0.12, 0.14, 0, { dest: sfxG }); pluck(1175, 0.24, 0.14, 0.08, { dest: sfxG }); },
  throwIt() { whoosh(0.18, 0.25, 1600, 500, 0, { atkFrac: 0.2 }); tone(380, 0.15, "sine", 0.1, -180); },
  explode() { boom(1.1); },
  fuse() { noiseBurst(0.1, 0.1, 4500, 0, 2, { type: "highpass" }); crackle(0.1, 0.1, 3, 6000); },
  pearl() { whoosh(0.3, 0.15, 1500, 5000, 0, { atkFrac: 0.3 }); [660, 880, 1320, 1760].forEach((f, i) => pluck(f, 0.4, 0.14, i * 0.05, { type: "sine", dest: sfxG })); },
  potion() { bubbles(0.3, 0.14, 7, 700); noiseBurst(0.3, 0.12, 2200, 0, 0.6, { atk: 0.05 }); tone(900, 0.35, "sine", 0.1, 500, 0.1, sfxG); },
  web() { noiseBurst(0.3, 0.3, 2600, 0, 1.4, { fEnd: 700, atk: 0.02 }); tone(300, 0.3, "triangle", 0.12, -180); },
  shield() { [392, 523, 659].forEach((f, i) => pluck(f, 0.3, 0.14, i * 0.06, { dest: sfxG })); noiseBurst(0.3, 0.08, 1500, 0, 1, { type: "highpass", fEnd: 6000, atk: 0.1 }); },
  shieldPop() { metal(jit(2800), 0.2, 0.14, 0, { partials: 4 }); noiseBurst(0.15, 0.3, 2000, 0, 1.2, { fEnd: 800 }); thump(220, 110, 0.08, 0.25); },
  creeperHiss() { noiseBurst(0.55, 0.25, 3200, 0, 1.2, { atk: 0.25, fEnd: 5000 }); },
  lightning() { noiseBurst(0.06, 0.5, 5000, 0, 0.8, { type: "highpass" }); tone(2400, 0.08, "square", 0.2, -2000, 0, sfxG, { lp: 7000 }); boom(1.4, 0.05); noiseBurst(1.2, 0.35, 400, 0.15, 0.5, { type: "lowpass", fEnd: 70, atk: 0.1 }); },
  arrow() { whoosh(0.14, 0.25, 3000, 1200, 0, { atkFrac: 0.15 }); },
  arrowHit() { thump(jit(220), 110, 0.08, 0.35); noiseBurst(0.1, 0.3, 1200, 0, 1, { fEnd: 500 }); metal(jit(1500), 0.08, 0.05, 0, { partials: 3 }); },
  horn() { tone(392, 0.32, "sawtooth", 0.18, 0, 0, sfxG, { lp: 1400, lpEnd: 1000, atk: 0.02 }); tone(494, 0.32, "sawtooth", 0.14, 0, 0, sfxG, { lp: 1400, lpEnd: 1000, atk: 0.02 }); },
  // ---- 环境机关 ----
  piston() { noiseBurst(0.08, 0.3, 2500, 0, 1, { type: "highpass", fEnd: 800 }); thump(120, 70, 0.18, 0.4, 0.02); metal(jit(500), 0.15, 0.1, 0.05); },
  cart() { noiseBurst(0.3, 0.2, 1500, 0, 2.5, { atk: 0.03 }); crackle(0.3, 0.15, 6, 2500); tone(300, 0.25, "triangle", 0.06, 40); },
  // ---- 比赛进程 ----
  lap() { [659, 784, 1047].forEach((f, i) => pluck(f, 0.3, 0.14, i * 0.08, { dest: sfxG })); },
  finalLap() { [523, 659, 784, 1047, 1319].forEach((f, i) => pluck(f, 0.35, 0.14, i * 0.08, { dest: sfxG })); padNote(262, 1.0, 0.08, 0); },
  finish() { [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => pluck(f, 0.5, 0.15, i * 0.11, { dest: sfxG })); [262, 330, 392].forEach(f => padNote(f, 1.6, 0.06, 0.3)); },
  lose() { tone(400, 0.7, "sawtooth", 0.16, -280, 0, sfxG, { lp: 1200, lpEnd: 250, atk: 0.02 }); thump(120, 50, 0.3, 0.3, 0.5); },
};
const _lastSnd = {};
const _sndGap = { driftLoop: 70, tick: 40, fuse: 120 };
function sfx(name) {
  if (!AC || muted) return;
  const now = performance.now();
  if (now - (_lastSnd[name] || 0) < (_sndGap[name] || 45)) return;
  _lastSnd[name] = now;
  const f = SFX[name];
  if (f) f();
}

// ---------- 引擎声：每位真人玩家一组多层振荡器，音高 / 滤波 / 怠速抖动随车速变化 ----------
const ENGINES = [];
/** 软削波曲线：给锯齿波加上类似排气管的饱和失真 */
function softClipCurve(k) {
  const n = 1024, c = new Float32Array(n), kk = Math.tanh(k);
  for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; c[i] = Math.tanh(k * x) / kk; }
  return c;
}
function engineFor(i) {
  if (!AC) return null;
  let e = ENGINES[i];
  if (e) return e;
  // 两个轻微失谐的锯齿（主体）+ 低八度方波（排气脉冲）+ 正弦次低频（车身共振）
  const o1 = AC.createOscillator(), o2 = AC.createOscillator(), o3 = AC.createOscillator(), sub = AC.createOscillator();
  o1.type = "sawtooth"; o2.type = "sawtooth"; o2.detune.value = 9; o3.type = "square"; o3.detune.value = -1200; sub.type = "sine";
  const mixG = AC.createGain(); mixG.gain.value = 0.45;
  const shaper = AC.createWaveShaper(); shaper.curve = softClipCurve(2.5); shaper.oversample = "2x";
  const lp = AC.createBiquadFilter(); lp.type = "lowpass"; lp.Q.value = 1.3; lp.frequency.value = 500;
  // 怠速抖动：LFO 调制音量，车速越低越明显（像发动机一下一下地点火）
  const am = AC.createGain(); am.gain.value = 1;
  const lfo = AC.createOscillator(), lfoG = AC.createGain(); lfo.type = "sine"; lfo.frequency.value = 14; lfoG.gain.value = 0.35;
  lfo.connect(lfoG); lfoG.connect(am.gain);
  const subG = AC.createGain(); subG.gain.value = 0.5;
  const g = AC.createGain(); g.gain.value = 0;
  o1.connect(mixG); o2.connect(mixG); o3.connect(mixG); mixG.connect(shaper); shaper.connect(lp); lp.connect(am);
  sub.connect(subG); subG.connect(am); am.connect(g); g.connect(engG);
  [o1, o2, o3, sub, lfo].forEach(o => o.start());
  e = { o1, o2, o3, sub, lp, lfo, lfoG, g };
  ENGINES[i] = e;
  return e;
}
/** 更新引擎声：ratio 0..1 速度比；on 是否发声；boost 是否加速中 */
function setEngine(i, ratio, on, boost) {
  const e = engineFor(i);
  if (!e) return;
  const t = AC.currentTime, r = clamp(ratio, 0, 1.3);
  const target = on && !muted ? 0.06 + r * 0.08 + (boost ? 0.05 : 0) : 0;
  e.g.gain.setTargetAtTime(target / (1 + i * 0.1), t, 0.08);
  const f = (55 + r * 150 + (boost ? 45 : 0)) * (1 + i * 0.03);
  e.o1.frequency.setTargetAtTime(f, t, 0.06);
  e.o2.frequency.setTargetAtTime(f, t, 0.06);
  e.o3.frequency.setTargetAtTime(f, t, 0.06);
  e.sub.frequency.setTargetAtTime(f * 0.5, t, 0.06);
  e.lp.frequency.setTargetAtTime(350 + r * 2200 + (boost ? 800 : 0), t, 0.08);
  e.lfo.frequency.setTargetAtTime(f / 4, t, 0.1);                          // 抖动频率与点火频率相关
  e.lfoG.gain.setTargetAtTime(0.35 * (1 - clamp(r, 0, 1)) + 0.05, t, 0.1); // 高速时抖动平滑掉
}
function silenceEngines() { for (let i = 0; i < ENGINES.length; i++) if (ENGINES[i]) setEngine(i, 0, false); }

/** 程序化背景音乐：地下城风格进行曲，Am-F-C-G 循环 —— 贝斯 + 音垫 + 拨奏琶音 + 旋律 + 鼓组 */
function startMusic() {
  if (musicTimer || !AC) return;
  const bpm = 138;
  let step = 0, next = AC.currentTime + 0.15;
  const roots = [110.0, 87.31, 130.81, 98.0];
  const chords = [[220.0, 261.6, 329.6], [174.6, 220.0, 261.6], [261.6, 329.6, 392.0], [196.0, 246.9, 293.7]];
  const scale = [440.0, 493.9, 523.3, 587.3, 659.3, 698.5, 784.0, 880.0];
  let mi = 3;
  const schedule = (t, i, sd) => {
    const bar = Math.floor(i / 8) % 4, s = i % 8, d = t - AC.currentTime;
    if (s % 2 === 0) bassNote(roots[bar], sd * 1.6, 0.22, d);
    if (s === 0) chords[bar].forEach(f => padNote(f, sd * 8, 0.028, d));
    if (s === 0 || s === 4) kick(0.3, d);                                   // 底鼓
    if (s === 2 || s === 6) snare(0.1, d);                                  // 军鼓
    if (s % 2 === 1) hat(0.045, d);                                         // 踩镲
    pluck(chords[bar][[0, 1, 2, 1, 0, 2, 1, 2][s]], sd * 0.8, 0.03, d, { dest: musicG });
    if (Math.random() < 0.6) {
      mi = clamp(mi + pick([-1, 0, 1, 1, -2, 2]), 0, scale.length - 1);
      pluck(scale[mi], sd * 1.4, 0.065, d, { dest: musicG });
    }
  };
  musicTimer = setInterval(() => {
    if (!AC || AC.state !== "running") { next = AC ? AC.currentTime + 0.1 : 0; return; }
    const sd = 60 / (bpm * musicTempo) / 2;
    while (next < AC.currentTime + 0.3) { schedule(next, step++, sd); next += sd; }
  }, 80);
}

// =====================================================================
//  输入：键盘（4 套按键）+ 手柄（Xbox 标准映射）
// =====================================================================
/** 4 位玩家的键盘布局：up 油门 / down 刹车倒车 / left right 转向 / drift 跳跃漂移 / item 道具 / horn 喇叭 */
const KEYMAPS = [
  { name: "WASD", up: "KeyW", down: "KeyS", left: "KeyA", right: "KeyD", drift: ["ShiftLeft", "KeyK"], item: ["KeyJ", "Space"], horn: ["KeyL"], cam: ["KeyV"], hint: "WASD 开车 · 左Shift/K 漂移 · J/空格 道具 · L 喇叭 · V 视角" },
  { name: "方向键", up: "ArrowUp", down: "ArrowDown", left: "ArrowLeft", right: "ArrowRight", drift: ["ShiftRight", "Slash"], item: ["Period", "Enter"], horn: ["Comma"], cam: ["Backslash"], hint: "方向键 开车 · 右Shift// 漂移 · . /回车 道具 · , 喇叭 · \\ 视角" },
  { name: "TFGH", up: "KeyT", down: "KeyG", left: "KeyF", right: "KeyH", drift: ["KeyY"], item: ["KeyR"], horn: ["KeyB"], cam: ["KeyN"], hint: "TFGH 开车 · Y 漂移 · R 道具 · B 喇叭 · N 视角" },
  { name: "小键盘", up: "Numpad8", down: "Numpad5", left: "Numpad4", right: "Numpad6", drift: ["Numpad0"], item: ["NumpadEnter", "Numpad1"], horn: ["Numpad3"], cam: ["NumpadSubtract"], hint: "小键盘 8456 开车 · 0 漂移 · Enter/1 道具 · 3 喇叭 · - 视角" },
];
const keysDown = new Map(); // code → 按下时间戳
const keysEdge = new Set(); // 本帧刚按下
const GAME_KEYS = new Set();
for (const m of KEYMAPS) [m.up, m.down, m.left, m.right, ...m.drift, ...m.item, ...m.horn].forEach(c => GAME_KEYS.add(c));
["Space", "Enter", "Escape", "Tab", "NumpadAdd", "NumpadSubtract"].forEach(c => GAME_KEYS.add(c));

const kbAxis = (neg, pos) => {
  const a = keysDown.get(neg), b = keysDown.get(pos);
  if (a !== undefined && b !== undefined) return b > a ? 1 : -1; // 同时按下时以后按的为准
  return b !== undefined ? 1 : a !== undefined ? -1 : 0;
};
const kbAny = list => { for (const c of list) if (keysDown.has(c)) return true; return false; };
const kbEdge = code => keysEdge.has(code);
const kbAnyEdge = list => { for (const c of list) if (keysEdge.has(c)) return true; return false; };

/** 读取键盘对应玩家的原始输入 */
function readKeyboard(i) {
  const m = KEYMAPS[i];
  return {
    steer: kbAxis(m.left, m.right),
    throttle: keysDown.has(m.up) ? 1 : 0,
    brake: keysDown.has(m.down) ? 1 : 0,
    drift: kbAny(m.drift), driftEdge: kbAnyEdge(m.drift),
    item: kbAny(m.item), itemEdge: kbAnyEdge(m.item),
    horn: kbAnyEdge(m.horn),
    up: kbEdge(m.up), down: kbEdge(m.down), left: kbEdge(m.left), right: kbEdge(m.right),
  };
}
function endFrameInput() { keysEdge.clear(); }

// ---------- 手柄 ----------
const PAD_DEAD = 0.18;
const PADS = []; // 按 gamepad.index 存放当前帧状态
function radial(x, y) {
  const m = Math.hypot(x, y);
  if (m < PAD_DEAD) return [0, 0];
  const s = Math.min(1, (m - PAD_DEAD) / (1 - PAD_DEAD)) / m;
  return [x * s, y * s];
}
/** 每帧轮询手柄，并计算边沿触发 */
function pollPads() {
  const list = navigator.getGamepads ? navigator.getGamepads() : [];
  for (let i = 0; i < Math.max(list.length, PADS.length); i++) {
    const gp = list[i];
    if (!gp || !gp.connected) { PADS[i] = null; continue; }
    const b = k => !!(gp.buttons[k] && gp.buttons[k].pressed);
    const bv = k => (gp.buttons[k] ? (typeof gp.buttons[k].value === "number" ? gp.buttons[k].value : (gp.buttons[k].pressed ? 1 : 0)) : 0);
    let [mx, my] = radial(gp.axes[0] || 0, gp.axes[1] || 0);
    let steer = mx;
    if (b(14) || b(15)) steer = (b(15) ? 1 : 0) - (b(14) ? 1 : 0);  // 十字键优先
    // RT / LT 线性扳机；部分浏览器把扳机映射到 axes 上，这里兼容两者
    let rt = bv(7), lt = bv(6);
    if (!rt && gp.axes.length > 5 && gp.axes[5] > -0.98) rt = Math.max(0, (gp.axes[5] + 1) / 2);
    if (!lt && gp.axes.length > 4 && gp.axes[4] > -0.98) lt = Math.max(0, (gp.axes[4] + 1) / 2);
    const prev = PADS[i];
    const cur = {
      index: i, id: gp.id, gp,
      steer, mx, my,
      throttle: rt > 0.04 ? Math.min(1, rt) : 0,
      brake: lt > 0.04 ? Math.min(1, lt) : 0,
      drift: b(0) || b(5) || b(4), item: b(2) || b(1), horn: b(3),
      a: b(0), b: b(1), x: b(2), y: b(3), lb: b(4), rb: b(5), start: b(9), back: b(8),
      up: b(12) || my < -0.6, down: b(13) || my > 0.6, left: b(14) || mx < -0.6, right: b(15) || mx > 0.6,
    };
    for (const k of ["a", "b", "x", "y", "lb", "rb", "start", "back", "up", "down", "left", "right", "drift", "item", "horn"]) cur[k + "Edge"] = cur[k] && !(prev && prev[k]);
    PADS[i] = cur;
  }
}
function rumble(padIdx, strong, weak, ms) {
  if (padIdx < 0) return;
  const p = PADS[padIdx];
  if (!p || !p.gp) return;
  const act = p.gp.vibrationActuator;
  if (act && act.playEffect) {
    try { act.playEffect("dual-rumble", { duration: ms, strongMagnitude: strong, weakMagnitude: weak }).catch(() => {}); } catch (e) {}
  }
}
const connectedPads = () => PADS.filter(Boolean);
function clearInput() { keysDown.clear(); keysEdge.clear(); }
