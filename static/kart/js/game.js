"use strict";
// =====================================================================
//  地下城狂飙 · 游戏状态机：大厅 / 倒计时 / 比赛 / 冲线 / 结算 / 锦标赛
//  输入采集、名次、圈数、加速带、视角切换、音效、存档（最多 2 位真人，双人分屏）
// =====================================================================

const MAX_SLOTS = 2, GRID_SIZE = 8;   // 最多 2 位真人（双人分屏），其余为 AI
const CUP_POINTS = [10, 8, 6, 5, 4, 3, 2, 1];
const LAP_OPTIONS = [2, 3, 5];
const SAVE_KEY = "kart.save.v1";

const G = {
  phase: "lobby", phaseT: 0, time: 0, countdown: 0, raceNo: 0,
  slots: [], settings: { track: 0, mode: "single", aiLevel: 1, laps: 1 },
  T: null, trackGen: 0, karts: [], humans: [], projs: [], traps: [],
  flash: 0, shake: 0, slow: 1, slowT: 0, humanProg: null, ranked: [], finishOrder: [], firstFinishT: -1, allHumanDoneT: -1,
  cupIdx: 0, cupOrder: [0, 1, 2], cupPoints: new Map(), cupDone: false,
  results: null, paused: false, pauseSel: 0, showHelp: false, banner: null, toasts: [],
  view: { w: 1280, h: 720, scale: 1 },
  save: { best: {}, wins: 0, races: 0 },
  musicFinal: false,
};
window.G = G;

function newSlot() { return { active: false, padIndex: -1, kbIndex: -1, typeIdx: 3, ready: false, camMode: "fp" }; }
for (let i = 0; i < MAX_SLOTS; i++) G.slots.push(newSlot());
const activeSlots = () => G.slots.filter(s => s.active);
const padSlot = idx => G.slots.find(s => s.active && s.padIndex === idx);
const kbSlot = idx => G.slots.find(s => s.active && s.kbIndex === idx);
function setPhase(p) { G.phase = p; G.phaseT = 0; }

// ---------- 存档 ----------
function loadSave() { try { const s = JSON.parse(localStorage.getItem(SAVE_KEY)); if (s && s.best) G.save = Object.assign(G.save, s); } catch (e) {} }
function writeSave() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(G.save)); } catch (e) {} }
loadSave();

// ---------- 提示 ----------
function toast(k, text, color) { if (!k || k.isAI) return; G.toasts.push({ slot: k.slot, text, color: color || "#fff", t: 1.6 }); }
/** 横幅：slot 指定则只显示在该玩家的视口中 */
function banner(text, sub, color, dur, slot) { G.banner = { text, sub: sub || "", color: color || "#fff", t: dur || 2, dur: dur || 2, slot }; }

// =====================================================================
//  大厅
// =====================================================================
function joinSlot(o) {
  const s = G.slots.find(x => !x.active);
  if (!s) return null;
  s.active = true; s.padIndex = o.padIndex === undefined ? -1 : o.padIndex; s.kbIndex = o.kbIndex === undefined ? -1 : o.kbIndex;
  s.typeIdx = randi(0, 3); s.ready = false;
  ensureAudio(); sfx("join");
  return s;
}
function leaveSlot(s) { Object.assign(s, newSlot()); sfx("leave"); }
function slotType(s, d) { s.typeIdx = (s.typeIdx + d + 4) % 4; sfx("ui"); }
function setTrack(d) { G.settings.track = (G.settings.track + d + TRACKS.length) % TRACKS.length; sfx("ui"); }
function cycleAI() { G.settings.aiLevel = (G.settings.aiLevel + 1) % 3; sfx("ui"); }
function toggleMode() { G.settings.mode = G.settings.mode === "single" ? "cup" : "single"; sfx("ui"); }
function cycleLaps() { G.settings.laps = (G.settings.laps + 1) % LAP_OPTIONS.length; sfx("ui"); }
const lapsCount = () => LAP_OPTIONS[G.settings.laps];

function updateLobby(dt) {
  // 仅在「刚返回大厅」后的一小段时间忽略加入 / 发车
  // 否则暂停菜单或结算用的 A、空格、回车、J 会在同一帧把比赛又开起来
  if (G.lobbyArm > 0) G.lobbyArm -= dt;
  const arm = !(G.lobbyArm > 0);
  for (const p of PADS) {
    if (!p) continue;
    const s = padSlot(p.index);
    if (!s) { if (arm && (p.aEdge || p.startEdge)) joinSlot({ padIndex: p.index }); continue; }
    if (p.leftEdge) slotType(s, -1);
    if (p.rightEdge) slotType(s, 1);
    if (p.upEdge) setTrack(-1);
    if (p.downEdge) setTrack(1);
    if (p.xEdge) cycleAI();
    if (p.yEdge) toggleMode();
    if (p.rbEdge || p.lbEdge) cycleLaps();
    if (p.bEdge) leaveSlot(s);
    if (arm && (p.startEdge || p.aEdge)) tryStart();
  }
  for (let i = 0; i < MAX_SLOTS; i++) {
    const m = KEYMAPS[i], s = kbSlot(i);
    if (kbAnyEdge(m.item)) { if (!arm) continue; if (!s) joinSlot({ kbIndex: i }); else tryStart(); continue; }
    if (!s) continue;
    if (kbEdge(m.left)) slotType(s, -1);
    if (kbEdge(m.right)) slotType(s, 1);
    if (kbEdge(m.up)) setTrack(-1);
    if (kbEdge(m.down)) setTrack(1);
    if (kbAnyEdge(m.drift)) leaveSlot(s);
    if (kbAnyEdge(m.horn)) cycleAI();
  }
  if (kbEdge("Tab")) cycleAI();
  if (kbEdge("KeyC")) toggleMode();
  if (kbEdge("KeyL")) cycleLaps();
  for (const k of ["Digit1", "Digit2", "Digit3", "Digit4", "Digit5"]) if (kbEdge(k)) { const idx = +k.slice(5) - 1; if (idx < TRACKS.length) { G.settings.track = idx; sfx("ui"); } }
}
function tryStart() {
  if (activeSlots().length === 0) return;
  if (G.settings.mode === "cup") { G.cupIdx = 0; G.cupPoints = new Map(); G.cupDone = false; const n = TRACKS.length; G.cupOrder = [G.settings.track, (G.settings.track + 1) % n, (G.settings.track + 2) % n]; startRace(G.cupOrder[0]); }
  else startRace(G.settings.track);
}

// =====================================================================
//  开赛
// =====================================================================
const _trackCache = new Map();
/** 把赛道上的箱子 / 机关恢复到开赛前，避免回到大厅后还停在爆炸、被吃掉的状态 */
function resetTrackLive(T) {
  if (!T) return;
  for (const b of T.items) { b.alive = true; b.t = 0; }
  for (const hz of T.hazards) { hz.t = 0; hz.dead = false; hz.fuse = 0; hz.fired = false; hz.respawn = 0; }
  for (const sc of (T.shortcuts || [])) { if (sc.piston) { sc.piston.t = 0; sc.piston.fired = false; } }
}
function getTrack(idx) {
  let T = _trackCache.get(idx);
  if (!T) { T = buildTrack(TRACKS[idx]); _trackCache.set(idx, T); }
  resetTrackLive(T);
  return T;
}
/** 吃掉本帧已经用来确认菜单的按键，避免同一下又被大厅当成加入 / 发车 */
function consumeMenuEdges() {
  keysEdge.clear();
  for (const p of PADS) {
    if (!p) continue;
    for (const k of ["a", "b", "x", "y", "lb", "rb", "start", "back", "up", "down", "left", "right", "drift", "item", "horn"]) p[k + "Edge"] = false;
  }
}
function startRace(trackIdx) {
  ensureAudio();
  G.raceNo++;
  G.trackIdx = trackIdx; G.T = getTrack(trackIdx); G.trackGen++;
  G.karts = []; G.projs = []; G.traps = []; G.flash = 0; G.shake = 0; G.slow = 1; G.slowT = 0; G.toasts = []; G.banner = null;
  G.finishOrder = []; G.firstFinishT = -1; G.anyFinishT = -1; G.allHumanDoneT = -1; G.results = null; G.paused = false; G.time = 0; G.musicFinal = false; musicTempo = 1;
  G.laps = lapsCount();
  const humans = activeSlots(), T = G.T;
  // 起跑格顺序：真人与 AI 交错；锦标赛中按积分倒序（领先者靠后）
  const order = [];
  let hi = 0, ai = 0;
  const humanList = humans.slice();
  if (G.settings.mode === "cup" && G.cupIdx > 0) humanList.sort((a, b) => (G.cupPoints.get("h" + G.slots.indexOf(a)) || 0) - (G.cupPoints.get("h" + G.slots.indexOf(b)) || 0));
  for (let i = 0; i < GRID_SIZE; i++) {
    if (i % 2 === 0 && ai < GRID_SIZE - humanList.length) order.push({ ai: ai++ });
    else if (hi < humanList.length) order.push({ h: humanList[hi++] });
    else order.push({ ai: ai++ });
  }
  const aiPals = AI_PALS.slice().sort(() => Math.random() - 0.5);
  order.forEach((o, gi) => {
    const sp = T.grid8[gi];
    if (o.h) {
      const s = o.h, slotIdx = G.slots.indexOf(s);
      const k = newKart({ slot: slotIdx, typeIdx: s.typeIdx, pal: PLAYER_PALS[slotIdx], name: PLAYER_PALS[slotIdx].name, padIndex: s.padIndex, kbIndex: s.kbIndex, camMode: s.camMode, x: sp.x, y: sp.y, z: sp.z, heading: sp.heading });
      k.cupKey = "h" + slotIdx;
      G.karts.push(k);
    } else {
      const pal = aiPals[o.ai % aiPals.length], typeIdx = randi(0, 3);
      const k = newKart({ slot: -1, isAI: true, typeIdx, pal, name: pal.name, x: sp.x, y: sp.y, z: sp.z, heading: sp.heading });
      k.cupKey = "a" + pal.name;
      initAI(k, G.settings.aiLevel);
      G.karts.push(k);
    }
  });
  G.humans = G.karts.filter(k => !k.isAI);
  for (const k of G.karts) { k.hint = -1; const pr = trackProject(T, k.x, k.y); k.hint = pr.i; k.s = pr.s; k.lat = pr.lat; k.proj = pr; k.gz = pr.z; k.cp = N_CHECKPOINTS - 1; k.lap = 0; k.progress = -T.L + k.s; k.lapStart = 0; k.revT = 0; k.rank = G.karts.indexOf(k) + 1; }
  G.countdown = 3.6;
  setPhase("countdown");
  sfx("beep");
  if (window.onRaceStart) window.onRaceStart();
}

// =====================================================================
//  输入采集
// =====================================================================
function gatherInputs(dt) {
  for (const k of G.karts) {
    if (k.isAI || k.finished) { if (!k.ai) initAI(k, 1); updateAI(k, G.T, G, dt); continue; }
    const inp = k.input;
    inp.driftEdge = false; inp.itemEdge = false; inp.horn = false;
    const pad = k.padIndex >= 0 ? PADS[k.padIndex] : null;
    if (k.padIndex >= 0 && !pad) {
      // 手柄断开：AI 临时接管
      if (!k.ai) initAI(k, 1);
      updateAI(k, G.T, G, dt); k.aiMul = 1; k.autopilot = true; continue;
    }
    k.autopilot = false;
    if (pad) {
      inp.steer = pad.steer; inp.throttle = pad.throttle; inp.brake = pad.brake;
      inp.drift = pad.drift; inp.driftEdge = pad.driftEdge; inp.item = pad.item; inp.itemEdge = pad.itemEdge; inp.horn = pad.hornEdge;
      inp.itemBack = pad.brake > 0.3 || pad.down;
      // 没有线性扳机的手柄：A 既是漂移也可以用 RB 代替油门
      if (pad.throttle === 0 && pad.rb) inp.throttle = 1;
    } else if (k.kbIndex >= 0) {
      const kb = readKeyboard(k.kbIndex);
      inp.steer = kb.steer; inp.throttle = kb.throttle; inp.brake = kb.brake;
      inp.drift = kb.drift; inp.driftEdge = kb.driftEdge; inp.item = kb.item; inp.itemEdge = kb.itemEdge; inp.horn = kb.horn;
      inp.itemBack = kb.brake > 0;
    }
    if (inp.horn && k.hornT <= 0) { k.hornT = 0.6; sfx("horn"); fxEvent("horn", k); }
  }
}

// =====================================================================
//  比赛更新
// =====================================================================
function updateCountdown(dt) {
  const prev = Math.ceil(G.countdown);
  G.countdown -= dt;
  const cur = Math.ceil(G.countdown);
  if (cur !== prev && cur > 0 && cur <= 3) sfx("beep");
  gatherInputs(dt);
  for (const k of G.karts) { if (k.input.throttle > 0.5) k.revT += dt; else k.revT = 0; k.t += dt; }
  if (G.countdown <= 0) {
    setPhase("race"); sfx("go"); banner("GO!", "", "#7dff7d", 0.9);
    for (const k of G.karts) {
      if (k.revT > 0.05 && k.revT < 1.0) { startBoost(k, 1.42, 0.9, "start"); fxEvent("boostStart", k, { level: 2 }); toast(k, "完美起步！", "#7dff7d"); }
      else if (k.revT > 1.8) { k.slowT = 1.1; toast(k, "起步熄火…", "#ff8a8a"); }
      k.lapStart = 0;
    }
  }
}
function updateRace(dt) {
  const T = G.T;
  G.time += dt;
  gatherInputs(dt);
  // 真人平均进度（AI 橡皮筋参考）
  let hp = 0, hn = 0;
  for (const k of G.humans) if (!k.autopilot) { hp += k.progress; hn++; }
  G.humanProg = hn ? hp / hn : null;
  updateHazards(G, T, dt);
  for (const k of G.karts) {
    updateKart(k, T, dt, true);
    if (k.lapEvent) { k.lapEvent = false; onLap(k); }
    // 加速带
    if (k.onGround && !k.falling) {
      if (k.padCd > 0) k.padCd -= dt;
      else {
        const pads = k.onShortcut && k.shortcutObj && k.shortcutObj.pad ? [k.shortcutObj.pad] : T.pads;
        for (const pad of pads) {
          let ds, dl;
          if (k.onShortcut && k.shortcutObj) { const sp = shortcutProject(k.shortcutObj, k.x, k.y); ds = sp.s - pad.s; dl = sp.lat - pad.lat; }
          else { ds = k.proj.s - pad.s; if (ds < -T.L / 2) ds += T.L; if (ds > T.L / 2) ds -= T.L; dl = k.proj.lat - pad.lat; }
          if (Math.abs(ds) < pad.len / 2 && Math.abs(dl) < pad.w / 2 + 6) { startBoost(k, PH.PAD_POW, PH.PAD_DUR, "pad"); k.padCd = 0.6; sfx("pad"); fxEvent("boostStart", k, { level: 3 }); if (!k.isAI) rumble(k.padIndex, 0.4, 0.8, 200); break; }
        }
      }
    }
    // 道具使用
    if (k.input.itemEdge && k.item && !k.finished) useItem(k, T, G, !!k.input.itemBack);
  }
  collideKarts(G.karts);
  updateSlipstream(G.karts, T, dt);
  updateItemBoxes(T, G.karts, dt);
  updateProjectiles(G, T, dt);
  rankKarts();
  for (const k of G.karts) updateRoulette(k, dt, k.rank, G.karts.length);
  // 冲线
  for (const k of G.karts) {
    if (!k.finished && k.lap > G.laps) {
      k.finished = true; k.finishT = G.time; G.finishOrder.push(k); k.finishRank = G.finishOrder.length;
      if (G.anyFinishT === undefined || G.anyFinishT < 0) G.anyFinishT = G.time;
      if (!k.isAI) {
        sfx(k.finishRank <= 3 ? "finish" : "lose");
        banner(k.finishRank === 1 ? "冲线！第 1 名" : "冲线！第 " + k.finishRank + " 名", k.name + " · " + fmtTime(k.finishT), k.pal.ui, 2.4, k.slot);
        G.slow = 0.35; G.slowT = 1.1; rumble(k.padIndex, 0.6, 1, 600);
        fxEvent("finish", k);
        if (G.firstFinishT < 0) G.firstFinishT = G.time;
      }
    }
  }
  const humansDone = G.humans.every(k => k.finished);
  if (humansDone && G.allHumanDoneT < 0) G.allHumanDoneT = G.time;
  if ((G.allHumanDoneT >= 0 && G.time - G.allHumanDoneT > 2.6) || (G.firstFinishT >= 0 && G.time - G.firstFinishT > 40) || (G.anyFinishT >= 0 && G.time - G.anyFinishT > 60)) finishRace();
  // 慢镜头
  if (G.slowT > 0) { G.slowT -= dt / Math.max(G.slow, 0.05); if (G.slowT <= 0) G.slow = 1; }
  if (G.flash > 0) G.flash -= dt * 1.6;
  if (G.shake > 0) G.shake = Math.max(0, G.shake - dt * 1.5);
  // 决赛圈音乐
  if (!G.musicFinal && G.humans.some(k => k.lap === G.laps && !k.finished)) { G.musicFinal = true; musicTempo = 1.12; }
  // 引擎声
  for (const k of G.humans) setEngine(k.slot, clamp(Math.abs(k.speed) / PH.TOP, 0, 1.3), !k.falling, k.boostT > 0);
}
function onLap(k) {
  const T = G.T;
  if (k.lap >= 2) {
    const lt = G.time - k.lapStart;
    k.lapTimes.push(lt);
    if (!k.bestLap || lt < k.bestLap) k.bestLap = lt;
    if (!k.isAI) {
      const id = T.def.id, best = G.save.best[id];
      if (!best || lt < best) { G.save.best[id] = lt; writeSave(); toast(k, "新纪录 " + fmtTime(lt), "#ffd43b"); }
      else toast(k, "单圈 " + fmtTime(lt), "#cfe8ff");
    }
  }
  k.lapStart = G.time;
  if (!k.isAI && k.lap === G.laps && G.laps > 1) { sfx("finalLap"); banner("最后一圈！", k.name, k.pal.ui, 1.6, k.slot); }
  else if (!k.isAI && k.lap > 1 && k.lap <= G.laps) sfx("lap");
}
function rankKarts() {
  const arr = G.karts.slice().sort((a, b) => {
    if (a.finished && b.finished) return a.finishRank - b.finishRank;
    if (a.finished) return -1; if (b.finished) return 1;
    return b.progress - a.progress;
  });
  arr.forEach((k, i) => { const r = i + 1; if (!k.isAI && k.rank !== r && G.time > 1) { if (r < k.rank) sfx("points"); } k.rank = r; });
  G.ranked = arr;
}
/** 只切换这一名真人的视角，并记在槽位上，下一局沿用 */
function toggleKartCam(k) {
  if (!k || k.isAI) return;
  k.camMode = k.camMode === "chase" ? "fp" : "chase";
  const s = k.slot >= 0 ? G.slots[k.slot] : null;
  if (s) s.camMode = k.camMode;
  toast(k, k.camMode === "fp" ? "视角：第一人称" : "视角：追尾", "#cfe8ff");
  sfx("ui");
}
/** 键盘各自切自己的视角（手柄在全局轮询里用 Back） */
function pollCamKeys() {
  if (G.phase !== "race" && G.phase !== "countdown") return;
  for (const k of G.humans) {
    if (k.kbIndex < 0) continue;
    const keys = KEYMAPS[k.kbIndex].cam;
    if (keys && kbAnyEdge(keys)) toggleKartCam(k);
  }
}
function finishRace() {
  // 未完赛的 AI 按进度补齐名次
  const rest = G.karts.filter(k => !k.finished).sort((a, b) => b.progress - a.progress);
  for (const k of rest) { k.finished = true; k.finishT = G.time + (rest.indexOf(k) + 1) * 1.3 + Math.random(); G.finishOrder.push(k); k.finishRank = G.finishOrder.length; }
  rankKarts();
  G.results = G.finishOrder.slice();
  G.save.races++; if (G.results[0] && !G.results[0].isAI) G.save.wins++; writeSave();
  if (G.settings.mode === "cup") {
    for (const k of G.results) G.cupPoints.set(k.cupKey, (G.cupPoints.get(k.cupKey) || 0) + CUP_POINTS[k.finishRank - 1]);
    for (const k of G.karts) k.cupTotal = G.cupPoints.get(k.cupKey) || 0;
  }
  silenceEngines(); musicTempo = 1;
  setPhase("results");
}
function cupStandings() {
  const arr = G.karts.slice().sort((a, b) => (b.cupTotal || 0) - (a.cupTotal || 0) || a.finishRank - b.finishRank);
  return arr;
}
/** 结算界面确认 */
function resultsConfirm() {
  if (G.phaseT < 1.2) return;
  sfx("ui");
  if (G.settings.mode === "cup") {
    if (G.phase === "results") { setPhase("cup"); return; }
    if (G.phase === "cup") {
      G.cupIdx++;
      if (G.cupIdx >= G.cupOrder.length) { G.cupDone = true; setPhase("cupFinal"); return; }
      startRace(G.cupOrder[G.cupIdx]); return;
    }
    if (G.phase === "cupFinal") { toLobby(); return; }
  }
  toLobby();
}
function rematch() { sfx("ui"); if (G.settings.mode === "cup") { G.cupIdx = 0; G.cupPoints = new Map(); startRace(G.cupOrder[0]); } else startRace(G.trackIdx); }
function toLobby() {
  G.phase = "lobby"; G.phaseT = 0; G.paused = false; G.karts = []; G.humans = []; G.projs = []; G.traps = []; G.banner = null; G.toasts = []; G.results = null;
  G.flash = 0; G.shake = 0; G.slow = 1; G.slowT = 0; G.musicFinal = false;
  if (typeof UI !== "undefined") UI.showHelp = false;
  silenceEngines(); musicTempo = 1;
  FX_QUEUE.length = 0;
  resetTrackLive(G.T);
  consumeMenuEdges();
  G.lobbyArm = 0.35;
}

// ---------- 暂停 ----------
function camModeLabel(mode) { return mode === "chase" ? "追尾" : "第一人称"; }
/** 暂停菜单：每位真人一行，只改自己的视角 */
function pauseItems() {
  const items = [{ id: "resume", label: "继续比赛" }];
  const multi = G.humans.length > 1;
  for (const k of G.humans) items.push({ id: "camera", kart: k, label: (multi ? k.name + " " : "") + "视角：" + camModeLabel(k.camMode) });
  items.push({ id: "restart", label: "重新开始" }, { id: "lobby", label: "返回大厅" }, { id: "help", label: "操作说明" });
  return items;
}
function togglePause() {
  if (G.phase !== "race" && G.phase !== "countdown") return;
  G.paused = !G.paused; G.pauseSel = 0; sfx("ui");
  if (G.paused) { clearInput(); silenceEngines(); }
}
function pauseAction(it) {
  if (!it) return;
  if (it.id === "resume") togglePause();
  else if (it.id === "camera") toggleKartCam(it.kart);
  else if (it.id === "restart") { G.paused = false; rematch(); }
  else if (it.id === "lobby") toLobby();
  else if (it.id === "help") UI.showHelp = !UI.showHelp;
}

// =====================================================================
//  总更新
// =====================================================================
function updateGame(dt) {
  G.phaseT += dt;
  for (let i = G.toasts.length - 1; i >= 0; i--) { G.toasts[i].t -= dt; if (G.toasts[i].t <= 0) G.toasts.splice(i, 1); }
  if (G.banner) { G.banner.t -= dt; if (G.banner.t <= 0) G.banner = null; }
  switch (G.phase) {
    case "lobby": updateLobby(dt); break;
    case "countdown": if (!G.paused) updateCountdown(dt); break;
    case "race": {
      if (G.paused) break;
      const sdt = dt * G.slow;
      const n = Math.max(1, Math.ceil(sdt / (1 / 60)));
      for (let i = 0; i < n; i++) { updateRace(sdt / n); if (G.phase !== "race") break; }
      break;
    }
    case "results": case "cup": case "cupFinal": {
      // 结算时车辆继续缓慢绕圈（背景）
      for (const k of G.karts) { if (!k.ai) initAI(k, 1); updateAI(k, G.T, G, dt); updateKart(k, G.T, dt, true); }
      collideKarts(G.karts);
      break;
    }
  }
}
