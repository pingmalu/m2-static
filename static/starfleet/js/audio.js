"use strict";
// =====================================================================
//  霓虹母舰 · 科幻程序化音效引擎（基于 WebAudio，自动限流防爆音）
// =====================================================================
window.StarfleetAudio = (function () {
  let ctx = null;
  let master = null;
  let muted = false;
  const lastPlayed = {};

  function ensure() {
    if (muted) return false;
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.28;
      master.connect(ctx.destination);
    }
    if (ctx.state === "suspended") {
      ctx.resume().catch(function () {});
    }
    return true;
  }

  // 按音效类型做最小间隔节流，避免大量炮塔齐射时失真
  function throttle(key, minMs) {
    const now = performance.now();
    if (lastPlayed[key] && now - lastPlayed[key] < minMs) return false;
    lastPlayed[key] = now;
    return true;
  }

  function playTone(freq1, freq2, dur, type, vol) {
    if (!ensure()) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type || "sawtooth";
    osc.frequency.setValueAtTime(freq1, t);
    if (freq2 && freq2 !== freq1) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freq2), t + dur);
    }
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol || 0.14, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  return {
    unlock: function () {
      ensure();
    },
    isMuted: function () {
      return muted;
    },
    setMuted: function (m) {
      muted = !!m;
      if (master) master.gain.value = muted ? 0 : 0.28;
    },
    // 各类武器开火音效
    fire: function (wId) {
      if (muted) return;
      if (wId === "minigun") {
        if (!throttle("minigun", 65)) return;
        playTone(620 + Math.random() * 140, 180, 0.055, "square", 0.06);
      } else if (wId === "acid_beam") {
        if (!throttle("acid", 95)) return;
        playTone(980, 520, 0.11, "triangle", 0.075);
      } else if (wId === "railgun") {
        if (!throttle("rail", 120)) return;
        playTone(1450, 220, 0.16, "sawtooth", 0.11);
      } else if (wId === "nova_laser") {
        if (!throttle("nova", 130)) return;
        playTone(420, 130, 0.22, "sawtooth", 0.12);
      } else if (wId === "missile_pod") {
        if (!throttle("missile", 150)) return;
        playTone(320, 760, 0.13, "triangle", 0.08);
      } else {
        if (!throttle("laser", 80)) return;
        playTone(840 + Math.random() * 160, 340, 0.075, "triangle", 0.07);
      }
    },
    // 怪物击爆音效
    explode: function (isBoss) {
      if (muted) return;
      if (!throttle(isBoss ? "eboss" : "ekill", isBoss ? 120 : 55)) return;
      if (isBoss) {
        playTone(190, 36, 0.55, "sawtooth", 0.26);
        playTone(480, 70, 0.42, "triangle", 0.18);
      } else {
        playTone(260 + Math.random() * 110, 62, 0.14, "sawtooth", 0.09);
      }
    },
    // 购买并派发武器音效
    buy: function () {
      if (!ensure()) return;
      playTone(520, 1040, 0.12, "triangle", 0.15);
      setTimeout(function () {
        playTone(780, 1320, 0.14, "sine", 0.13);
      }, 55);
    },
    // 母舰进化史诗和弦
    evolve: function () {
      if (!ensure()) return;
      [330, 440, 659, 880, 1175].forEach(function (f, i) {
        setTimeout(function () {
          playTone(f, f * 1.12, 0.28, "triangle", 0.14);
        }, i * 55);
      });
    },
    // 过关提示音
    stageClear: function () {
      if (!ensure()) return;
      [523, 659, 784, 1046].forEach(function (f, i) {
        setTimeout(function () {
          playTone(f, f, 0.22, "sine", 0.12);
        }, i * 65);
      });
    },
  };
})();
