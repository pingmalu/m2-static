"use strict";
// =====================================================================
//  拼音冲刺 · 音效层
//  core.js 已提供 ensureAudio / tone / noiseBurst / thump / pluck / sfx 等
//  这里复用它们，并补上打字与撞击专属音效，不会重复创建 AudioContext。
// =====================================================================

const TYPING_SFX = {
  /** 敲对一个字母：清脆短促，音高随连击上升 */
  key(combo) {
    if (!AC || muted) return;
    const f = 620 + Math.min(20, combo) * 26;
    pluck(f, 0.075, 0.11, 0, { type: "sine" });
    noiseBurst(0.02, 0.055, 5200, 0, 1.2, { type: "highpass", dest: uiG });
  },
  /** 敲错：低沉沙哑，不刺耳 */
  wrong() {
    if (!AC || muted) return;
    tone(190, 0.1, "triangle", 0.13, -60, 0, uiG, { lp: 700, lpEnd: 260 });
    noiseBurst(0.06, 0.09, 340, 0, 1.4, { dest: uiG });
  },
  /** 完成一个词：上行琶音 + 能量涌动 */
  complete(len, combo) {
    if (!AC || muted) return;
    const base = 523.25, n = Math.min(6, Math.max(3, Math.ceil(len / 2)));
    for (let i = 0; i < n; i++) pluck(base * Math.pow(2, i * 2 / 12), 0.3, 0.14, i * 0.045, { type: "sine", dest: uiG });
    tone(140, 0.42, "sawtooth", 0.09, 420, 0, uiG, { lp: 500, lpEnd: 2600, atk: 0.02, q: 1.5 });
    if (combo > 0 && combo % 5 === 0) {
      [784, 988, 1319].forEach((f, i) => pluck(f, 0.45, 0.15, 0.1 + i * 0.07, { dest: uiG }));
    }
  },
  /** 撞击建筑：低频冲击 + 碎石 + 金属/木头质感 */
  smash(big, boom) {
    if (!AC || muted) return;
    thump(big ? 110 : 150, 38, big ? 0.42 : 0.26, big ? 0.75 : 0.55);
    noiseBurst(big ? 0.5 : 0.3, 0.45, big ? 320 : 950, 0, 0.6, { fEnd: 120 });
    crackle(0.3, 0.26, big ? 12 : 7, 1500, 0.03);
    if (boom) {
      thump(70, 26, 0.7, 0.7, 0.05, 0.01);
      noiseBurst(0.8, 0.5, 260, 0.04, 0.5, { fEnd: 70, atk: 0.03 });
    }
  },
  /** 冲到暴走档位 */
  boost() {
    if (!AC || muted) return;
    [392, 523, 659, 784, 1047].forEach((f, i) => pluck(f, 0.5, 0.12, i * 0.055, { type: "sine", dest: uiG }));
    whoosh(0.5, 0.32, 300, 3200, 0, { atkFrac: 0.5, dest: uiG });
    thump(90, 34, 0.5, 0.4, 0.1, 0.02);
  },
  /** 恐龙脚落地 */
  step(fast) {
    if (!AC || muted) return;
    thump(fast ? 115 : 90, 48, 0.09, fast ? 0.24 : 0.16);
    noiseBurst(0.06, 0.12, 420, 0, 0.8, { fEnd: 180 });
  },
};
