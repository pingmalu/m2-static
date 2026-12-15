"use strict";
// =====================================================================
//  共享程序化音效引擎：分层 WebAudio 合成 + 卷积混响 + 母带压缩
// =====================================================================
window.ProAudio = (function () {
  const METAL_RATIOS = [1, 1.47, 2.09, 2.56, 3.01, 3.84];
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const jit = (v, p) => v * (1 + (Math.random() * 2 - 1) * (p || 0.06));

  /**
   * @param {object} [opts]
   * @param {object} [opts.profile] 混响/总线参数
   * @param {boolean} [opts.uiBus] 是否单独 UI 干声总线
   */
  function create(opts) {
    opts = opts || {};
    const profile = Object.assign(
      {
        masterVol: 0.9,
        irSeconds: 1.35,
        irDecay: 2.75,
        irDamp: 0.64,
        sfxVol: 0.62,
        sfxSend: 0.27,
        uiVol: 0.52,
        uiSend: 0.07,
        musicVol: 0.36,
        musicSend: 0.15,
      },
      opts.profile || {}
    );
    const useUi = opts.uiBus !== false;

    let AC = null;
    let masterG = null;
    let sfxG = null;
    let uiG = null;
    let musicG = null;
    let muted = !!opts.muted;
    let _noiseBuf = null;

    function makeIR(seconds, decay, damp) {
      const sr = AC.sampleRate;
      const len = Math.floor(sr * seconds);
      const pre = Math.floor(sr * 0.012);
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

    function out(node, dest, pan) {
      if (pan && AC.createStereoPanner) {
        const p = AC.createStereoPanner();
        p.pan.value = clamp((Math.random() * 2 - 1) * pan, -1, 1);
        node.connect(p);
        p.connect(dest || sfxG);
      } else node.connect(dest || sfxG);
    }

    function ensureAudio() {
      if (AC) {
        if (AC.state === "suspended") AC.resume();
        return;
      }
      try {
        AC = new (window.AudioContext || window.webkitAudioContext)();
        const comp = AC.createDynamicsCompressor();
        comp.threshold.value = -14;
        comp.knee.value = 20;
        comp.ratio.value = 4.5;
        comp.attack.value = 0.003;
        comp.release.value = 0.22;
        comp.connect(AC.destination);
        masterG = AC.createGain();
        masterG.gain.value = muted ? 0 : profile.masterVol;
        masterG.connect(comp);
        const conv = AC.createConvolver();
        conv.buffer = makeIR(profile.irSeconds, profile.irDecay, profile.irDamp);
        const revG = AC.createGain();
        revG.gain.value = 0.82;
        conv.connect(revG);
        revG.connect(masterG);
        const bus = (vol, send) => {
          const g = AC.createGain();
          const s = AC.createGain();
          g.gain.value = vol;
          s.gain.value = send;
          g.connect(masterG);
          g.connect(s);
          s.connect(conv);
          return g;
        };
        sfxG = bus(profile.sfxVol, profile.sfxSend);
        if (useUi) uiG = bus(profile.uiVol, profile.uiSend);
        else uiG = sfxG;
        musicG = bus(profile.musicVol, profile.musicSend);
      } catch (e) {
        AC = null;
      }
    }

    function toggleMute() {
      muted = !muted;
      if (masterG) masterG.gain.value = muted ? 0 : profile.masterVol;
      if (opts.onMute) opts.onMute(muted);
      return muted;
    }

    function setMuted(m) {
      muted = !!m;
      if (masterG) masterG.gain.value = muted ? 0 : profile.masterVol;
    }

    function noiseBuffer() {
      if (!_noiseBuf) {
        _noiseBuf = AC.createBuffer(1, AC.sampleRate * 2, AC.sampleRate);
        const arr = _noiseBuf.getChannelData(0);
        let b0 = 0;
        let b1 = 0;
        let b2 = 0;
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

    function tone(f, d, type, vol, slide, delay, dest, o) {
      if (!AC || muted) return;
      o = o || {};
      const t = AC.currentTime + (delay || 0);
      const atk = o.atk || 0.005;
      const osc = AC.createOscillator();
      const g = AC.createGain();
      osc.type = type || "square";
      osc.frequency.setValueAtTime(f, t);
      if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, f + slide), t + d);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol, t + atk);
      g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      let n = osc;
      if (o.lp || osc.type === "square" || osc.type === "sawtooth") {
        const lp = AC.createBiquadFilter();
        lp.type = "lowpass";
        lp.Q.value = o.q || 0.7;
        const f0 = o.lp || clamp(f * 6, 600, 8000);
        const f1 = o.lpEnd || Math.max(80, f0 * 0.35);
        lp.frequency.setValueAtTime(f0, t);
        lp.frequency.exponentialRampToValueAtTime(f1, t + d);
        osc.connect(lp);
        n = lp;
      }
      n.connect(g);
      out(g, dest, o.pan);
      osc.start(t);
      osc.stop(t + d + 0.05);
    }

    function noiseBurst(d, vol, freq, delay, q, o) {
      if (!AC || muted) return;
      o = o || {};
      const t = AC.currentTime + (delay || 0);
      const s = AC.createBufferSource();
      s.buffer = noiseBuffer();
      s.loop = true;
      const f = AC.createBiquadFilter();
      f.type = o.type || "bandpass";
      f.Q.value = q || 0.8;
      f.frequency.setValueAtTime(freq || 1200, t);
      if (o.fEnd) f.frequency.exponentialRampToValueAtTime(o.fEnd, t + d);
      const g = AC.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol, t + (o.atk || 0.003));
      g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      s.connect(f);
      f.connect(g);
      out(g, o.dest, o.pan === undefined ? 0.28 : o.pan);
      s.start(t, Math.random() * 1.5);
      s.stop(t + d + 0.05);
    }

    function thump(f0, f1, d, vol, delay, atk, dest) {
      if (!AC || muted) return;
      const t = AC.currentTime + (delay || 0);
      const o = AC.createOscillator();
      const g = AC.createGain();
      o.type = "sine";
      o.frequency.setValueAtTime(f0, t);
      o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + d * 0.6);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol, t + (atk || 0.004));
      g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(g);
      g.connect(dest || sfxG);
      o.start(t);
      o.stop(t + d + 0.05);
    }

    function metal(f, d, vol, delay, o) {
      if (!AC || muted) return;
      o = o || {};
      const t = AC.currentTime + (delay || 0);
      const n = o.partials || 5;
      const hp = AC.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = o.hp || f * 0.6;
      out(hp, o.dest, o.pan === undefined ? 0.25 : o.pan);
      for (let i = 0; i < n; i++) {
        const osc = AC.createOscillator();
        const eg = AC.createGain();
        osc.type = "sine";
        osc.frequency.value = f * METAL_RATIOS[i] * (1 + (Math.random() - 0.5) * 0.02);
        const a = vol / (1 + i * 0.9);
        const dd = d * (1 - i * 0.12);
        eg.gain.setValueAtTime(0.0001, t);
        eg.gain.linearRampToValueAtTime(a, t + 0.002);
        eg.gain.exponentialRampToValueAtTime(0.0001, t + dd);
        osc.connect(eg);
        eg.connect(hp);
        osc.start(t);
        osc.stop(t + dd + 0.05);
      }
      noiseBurst(0.03, vol * 0.75, f * 2.5, delay, 1.5, { dest: o.dest });
    }

    function pluck(f, d, vol, delay, o) {
      o = o || {};
      const dest = o.dest || uiG;
      tone(f, d, o.type || "triangle", vol, 0, delay, dest, {
        atk: o.atk || 0.004,
        lp: f * 5,
        lpEnd: f * 1.2,
        q: 1,
      });
      tone(f, d * 0.8, "sine", vol * 0.5, 0, delay, dest, { atk: 0.004 });
    }

    function whoosh(d, vol, f0, f1, delay, o) {
      o = o || {};
      noiseBurst(d, vol, f0, delay, o.q || 1.4, {
        fEnd: f1,
        atk: d * (o.atkFrac || 0.4),
        dest: o.dest,
        pan: o.pan,
      });
    }

    function crackle(d, vol, n, freq, delay, o) {
      o = o || {};
      for (let i = 0; i < n; i++) {
        noiseBurst(
          0.012 + Math.random() * 0.03,
          vol * (0.4 + Math.random() * 0.6),
          freq * (0.6 + Math.random() * 0.9),
          (delay || 0) + Math.random() * d,
          o.q || 2.5,
          { type: o.type || "bandpass", pan: 0.5, dest: o.dest }
        );
      }
    }

    function boom(size, delay) {
      const s = size || 1;
      const dl = delay || 0;
      thump(140 * s, 30, 0.35 * s, 0.58, dl);
      thump(70, 26, 0.7 * s, 0.48, dl, 0.03);
      noiseBurst(0.55 * s, 0.58, 1400, dl, 0.5, { type: "lowpass", fEnd: 110, atk: 0.006 });
      noiseBurst(0.08, 0.32, 3500, dl, 0.8, { type: "highpass" });
      crackle(0.45 * s, 0.28, Math.round(8 * s), 1500, dl + 0.05);
    }

    function bubbles(d, vol, n, f0, delay) {
      for (let i = 0; i < n; i++) {
        const f = f0 * (0.7 + Math.random() * 0.8);
        tone(f, 0.06 + Math.random() * 0.06, "sine", vol * (0.5 + Math.random() * 0.5), f * 0.6, (delay || 0) + Math.random() * d, sfxG, {
          pan: 0.4,
        });
      }
    }

    function bassNote(f, d, vol, delay) {
      tone(f, d, "triangle", vol, 0, delay, musicG, { atk: 0.01, lp: 600, lpEnd: 180 });
      tone(f, d * 0.9, "sine", vol * 0.6, 0, delay, musicG, { atk: 0.01 });
    }
    function padNote(f, d, vol, delay) {
      tone(f, d, "sawtooth", vol, 0, delay, musicG, { atk: d * 0.35, lp: 1100, lpEnd: 500, q: 0.5 });
    }
    function kick(vol, delay) {
      thump(130, 42, 0.2, vol, delay, 0.002, musicG);
    }
    function snare(vol, delay) {
      noiseBurst(0.12, vol, 1800, delay, 0.7, { dest: musicG, pan: 0 });
      thump(210, 140, 0.06, vol * 0.7, delay, 0.002, musicG);
    }
    function hat(vol, delay) {
      noiseBurst(0.03, vol, 9000, delay, 1, { type: "highpass", dest: musicG, pan: 0.15 });
    }

    function makeSfxPlayer(SFX, gapMap, defaultGap) {
      const last = {};
      return function sfx(name) {
        if (!AC || muted) return;
        const now = performance.now();
        if (now - (last[name] || 0) < (gapMap && gapMap[name] !== undefined ? gapMap[name] : defaultGap || 42)) return;
        last[name] = now;
        const fn = SFX[name];
        if (fn) fn();
      };
    }

    return {
      ensureAudio,
      toggleMute,
      setMuted,
      get muted() {
        return muted;
      },
      get ctx() {
        return AC;
      },
      get master() {
        return masterG;
      },
      get sfxBus() {
        return sfxG;
      },
      get uiBus() {
        return uiG;
      },
      get musicBus() {
        return musicG;
      },
      tone,
      noiseBurst,
      thump,
      metal,
      pluck,
      whoosh,
      crackle,
      boom,
      bubbles,
      bassNote,
      padNote,
      kick,
      snare,
      hat,
      jit,
      makeSfxPlayer,
      connect: out,
    };
  }

  return { create, jit };
})();
