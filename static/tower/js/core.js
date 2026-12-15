"use strict";
// =====================================================================
//  要塞守卫 · Fortress Defense —— 核心模块：工具函数 / 颜色 / 音频
// =====================================================================

const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const rand = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
const randi = (a, b) => Math.floor(rand(a, b + 1));
const pick = arr => arr[Math.floor(Math.random() * arr.length)];
const sgn0 = v => (v < 0 ? -1 : v > 0 ? 1 : 0);
const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
const easeOut = t => 1 - (1 - t) * (1 - t);
/** 角度差归一化到 [-PI, PI] */
function angDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= TAU;
  while (d < -Math.PI) d += TAU;
  return d;
}
/** 整数坐标哈希 → [0,1)，用于地图装饰的确定性随机 */
function hash2(x, y, s = 0) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
/** 数字简写：1234 → 1.2k */
function fmtNum(n) {
  if (n >= 1e6) return (n / 1e6).toFixed(1) + "m";
  if (n >= 1e4) return (n / 1e3).toFixed(1) + "k";
  return Math.round(n).toString();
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
//  音频：共享 ProAudio 引擎 + 塔防专属音效与 BGM
// =====================================================================
const PA = ProAudio.create({
  profile: { irSeconds: 1.55, irDecay: 3.0, irDamp: 0.72, sfxSend: 0.32, musicVol: 0.34, musicSend: 0.18 },
});
const {
  ensureAudio: _ensurePA,
  toggleMute: _togglePA,
  tone,
  noiseBurst,
  thump,
  metal,
  pluck,
  whoosh,
  crackle,
  boom,
  bassNote,
  padNote,
  kick,
  snare,
  hat,
  jit,
  makeSfxPlayer,
} = PA;
let musicTimer = 0;
let musicG = null;

function ensureAudio() {
  _ensurePA();
  musicG = PA.musicBus;
  startMusic();
}
function toggleMute() {
  return _togglePA();
}

const SFX = {
  ui() {
    pluck(880, 0.08, 0.12, 0, { type: "sine" });
  },
  place() {
    metal(jit(520), 0.2, 0.14, 0, { partials: 4 });
    thump(jit(150), 70, 0.1, 0.32, 0.02);
    noiseBurst(0.1, 0.18, 600, 0.03, 0.8, { fEnd: 220 });
  },
  upgrade() {
    [523, 659, 784, 1047].forEach((f, i) => pluck(f, 0.22, 0.14, i * 0.06, { dest: PA.sfxBus }));
    metal(jit(900), 0.18, 0.08, 0.05, { partials: 3 });
  },
  sell() {
    pluck(784, 0.12, 0.14);
    pluck(392, 0.22, 0.14, 0.08);
  },
  error() {
    tone(jit(190), 0.22, "sawtooth", 0.22, -80, 0, PA.sfxBus, { lp: 800, lpEnd: 280, atk: 0.01 });
    thump(120, 55, 0.08, 0.25);
  },
  shoot() {
    thump(jit(220), 85, 0.05, 0.28);
    noiseBurst(0.05, 0.28, jit(2600), 0, 1.3, { fEnd: 900 });
    noiseBurst(0.02, 0.18, 5500, 0, 1, { type: "highpass" });
  },
  heavy() {
    thump(jit(95), 38, 0.22, 0.55);
    noiseBurst(0.2, 0.42, 480, 0, 0.65, { fEnd: 160 });
    crackle(0.15, 0.22, 4, 1200, 0.04);
  },
  sniper() {
    whoosh(0.14, 0.32, 3200, 900, 0, { atkFrac: 0.15, q: 1.8 });
    thump(jit(180), 70, 0.08, 0.4, 0.08);
    metal(jit(1400), 0.12, 0.1, 0.06, { partials: 3 });
  },
  zap() {
    crackle(0.12, 0.35, 12, 4800, 0, { type: "highpass" });
    tone(1800, 0.1, "sawtooth", 0.12, -1500, 0, PA.sfxBus, { lp: 6000, lpEnd: 900 });
  },
  flame() {
    noiseBurst(0.14, 0.16, 750, 0, 0.55, { atk: 0.02 });
    crackle(0.14, 0.2, 6, 2400, 0);
  },
  frost() {
    pluck(jit(1568), 0.2, 0.12, 0, { type: "sine", dest: PA.sfxBus });
    tone(2200, 0.18, "sine", 0.1, -600, 0.03, PA.sfxBus);
    noiseBurst(0.12, 0.12, 6000, 0, 1.2, { type: "highpass", atk: 0.04 });
  },
  laser() {
    tone(180, 0.12, "sawtooth", 0.08, 420, 0, PA.sfxBus, { lp: 2200, lpEnd: 4000, atk: 0.002 });
    noiseBurst(0.1, 0.1, 4000, 0, 2, { fEnd: 8000, type: "bandpass" });
  },
  explode() {
    boom(0.95);
  },
  nuke() {
    boom(1.8);
    thump(45, 22, 1.1, 0.55, 0.08, 0.04);
    noiseBurst(1.0, 0.45, 180, 0.12, 0.45, { type: "lowpass", fEnd: 60, atk: 0.05 });
  },
  quake() {
    thump(55, 28, 0.45, 0.62);
    noiseBurst(0.35, 0.45, 160, 0, 0.55, { fEnd: 70, atk: 0.01 });
    crackle(0.3, 0.25, 8, 800, 0.06);
  },
  storm() {
    whoosh(0.35, 0.28, 400, 2200, 0, { atkFrac: 0.35, q: 0.9 });
    noiseBurst(0.25, 0.18, 1200, 0.05, 0.7, { fEnd: 400 });
  },
  chrono() {
    [880, 660, 440, 330].forEach((f, i) => pluck(f, 0.28, 0.13, i * 0.05, { type: "sine", dest: PA.sfxBus }));
    whoosh(0.4, 0.15, 800, 4000, 0, { atkFrac: 0.5 });
  },
  holy() {
    [659, 988, 1319, 1760].forEach((f, i) => pluck(f, 0.28, 0.13, i * 0.05, { type: "sine", dest: PA.sfxBus }));
    padNote(196, 0.8, 0.06, 0);
  },
  die() {
    thump(jit(200), 70, 0.12, 0.4);
    noiseBurst(0.14, 0.32, 900, 0, 0.85, { fEnd: 350 });
    tone(jit(280), 0.14, "triangle", 0.12, -140, 0, PA.sfxBus, { lp: 1200, lpEnd: 400 });
  },
  bossDie() {
    boom(1.2);
    [262, 330, 392, 523, 659].forEach((f, i) => pluck(f, 0.35, 0.14, 0.15 + i * 0.09, { dest: PA.sfxBus }));
    padNote(131, 1.0, 0.08, 0.2);
  },
  coin() {
    pluck(1319, 0.1, 0.16);
    pluck(1760, 0.22, 0.16, 0.07);
  },
  leak() {
    tone(jit(280), 0.35, "sawtooth", 0.22, -180, 0, PA.sfxBus, { lp: 900, lpEnd: 300, atk: 0.02 });
    thump(130, 60, 0.15, 0.35, 0.08);
    noiseBurst(0.2, 0.22, 450, 0.05, 0.65);
  },
  wave() {
    [392, 523, 659].forEach((f, i) => pluck(f, 0.28, 0.14, i * 0.09, { dest: PA.sfxBus }));
    whoosh(0.25, 0.18, 500, 2000, 0.02, { atkFrac: 0.25 });
  },
  boss() {
    tone(jit(95), 0.85, "sawtooth", 0.28, -35, 0, PA.sfxBus, { lp: 850, lpEnd: 220, atk: 0.05, q: 2 });
    thump(70, 30, 0.65, 0.45, 0, 0.04);
    noiseBurst(0.5, 0.28, 260, 0.05, 0.6, { atk: 0.06 });
  },
  lose() {
    tone(360, 0.65, "sawtooth", 0.2, -220, 0, PA.sfxBus, { lp: 1100, lpEnd: 240, atk: 0.02 });
    [330, 294, 262, 220].forEach((f, i) => pluck(f, 0.38, 0.14, i * 0.22, { dest: PA.sfxBus }));
    thump(100, 45, 0.35, 0.35, 0.5);
  },
  blink() {
    whoosh(0.12, 0.2, 1800, 5000, 0, { atkFrac: 0.2 });
    pluck(1320, 0.12, 0.1, 0, { type: "sine", dest: PA.sfxBus });
  },
  heal() {
    [523, 659, 784].forEach((f, i) => pluck(f, 0.32, 0.12, i * 0.06, { type: "sine", dest: PA.sfxBus }));
  },
  hex() {
    tone(520, 0.32, "sawtooth", 0.14, -320, 0, PA.sfxBus, { lp: 1400, lpEnd: 450 });
    crackle(0.2, 0.2, 6, 1800, 0.05);
  },
  shield() {
    metal(jit(1100), 0.22, 0.14);
    pluck(880, 0.2, 0.1, 0.04, { type: "sine", dest: PA.sfxBus });
  },
  freeze() {
    pluck(1760, 0.22, 0.12, 0, { type: "sine", dest: PA.sfxBus });
    noiseBurst(0.18, 0.16, 4500, 0, 1.4, { type: "highpass", fEnd: 2000, atk: 0.03 });
    tone(2400, 0.2, "sine", 0.08, -900, 0.04, PA.sfxBus);
  },
};
const sfx = makeSfxPlayer(SFX, {
  shoot: 55,
  flame: 110,
  laser: 140,
  zap: 65,
  frost: 85,
  heavy: 75,
  die: 48,
  coin: 48,
});

/** 程序化背景音乐：Dm-Bb-F-C — 贝斯 + 音垫 + 轻鼓 + 旋律 */
function startMusic() {
  if (musicTimer || !PA.ctx) return;
  const AC = PA.ctx;
  const bpm = 112;
  let step = 0;
  let next = AC.currentTime + 0.15;
  const roots = [73.42, 58.27, 87.31, 65.41];
  const chords = [
    [146.8, 174.6, 220.0],
    [116.5, 146.8, 174.6],
    [174.6, 220.0, 261.6],
    [130.8, 164.8, 196.0],
  ];
  const scale = [293.7, 349.2, 392.0, 440.0, 523.3, 587.3, 698.5];
  let mi = 2;
  const schedule = (t, i, sd) => {
    const bar = Math.floor(i / 8) % 4;
    const s = i % 8;
    const d = t - AC.currentTime;
    if (s % 2 === 0) bassNote(roots[bar], sd * 1.8, 0.18, d);
    if (s === 0) chords[bar].forEach((f) => padNote(f, sd * 8, 0.028, d));
    if (s === 0 || s === 4) kick(0.26, d);
    if (s === 4) snare(0.09, d);
    if (s % 2 === 1) hat(0.04, d);
    pluck(chords[bar][[0, 1, 2, 1, 0, 2, 1, 0][s]], sd * 0.95, 0.032, d, { dest: musicG });
    if (s % 2 === 0 && Math.random() < 0.52) {
      mi = clamp(mi + pick([-1, 0, 1, 1, -2, 2]), 0, scale.length - 1);
      pluck(scale[mi], sd * 1.6, 0.065, d, { type: "sine", dest: musicG });
    }
  };
  musicTimer = setInterval(() => {
    if (!PA.ctx || PA.ctx.state !== "running") {
      next = PA.ctx ? PA.ctx.currentTime + 0.1 : 0;
      return;
    }
    const sd = 60 / bpm / 2;
    while (next < PA.ctx.currentTime + 0.3) {
      schedule(next, step++, sd);
      next += sd;
    }
  }, 80);
}
