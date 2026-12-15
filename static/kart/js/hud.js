"use strict";
// =====================================================================
//  地下城狂飙 · 2D 叠加层：大厅 / 倒计时 / 比赛 HUD / 小地图 / 横幅 / 结算 / 锦标赛积分 / 暂停 / 帮助
//  HUD.project(x, y, z) 把世界坐标投影到叠加层坐标（由 render.js 提供）
// =====================================================================

const FONT = '"Trebuchet MS","Microsoft YaHei","PingFang SC","Segoe UI",sans-serif';
const UI = { rects: [], pauseRects: [], showHelp: false };
const HUD = { project: null, animT: 0 };

// ---------- 文本 / 形状辅助 ----------
function txt(g, s, x, y, size, fill, align, stroke, sw) {
  g.font = "900 " + size + "px " + FONT; g.textAlign = align || "left"; g.textBaseline = "middle"; g.lineJoin = "round";
  g.lineWidth = sw === undefined ? Math.max(2, size * 0.18) : sw; g.strokeStyle = stroke || "rgba(16,10,30,.9)";
  if (g.lineWidth > 0) g.strokeText(s, x, y);
  g.fillStyle = fill || "#fff"; g.fillText(s, x, y);
}
function rrect(g, x, y, w, h, r) {
  if (!(w > 0 && h > 0)) { g.beginPath(); return; }
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
function bar(g, x, y, w, h, frac, bg, fg, r) {
  g.fillStyle = bg; rrect(g, x, y, w, h, r || h / 2); g.fill();
  if (frac > 0) { g.fillStyle = fg; rrect(g, x, y, Math.max(h, w * clamp(frac, 0, 1)), h, r || h / 2); g.fill(); }
}
function panel(g, x, y, w, h, col, alpha) {
  g.fillStyle = "rgba(14,10,28," + (alpha === undefined ? 0.78 : alpha) + ")"; rrect(g, x, y, w, h, 12); g.fill();
  g.strokeStyle = col || "rgba(255,255,255,.18)"; g.lineWidth = 2; g.stroke();
}
function rankSuffix(r) { return r === 1 ? "st" : r === 2 ? "nd" : r === 3 ? "rd" : "th"; }
const RANK_COL = ["#ffd43b", "#d8dde6", "#d08a4a", "#9fb4c8", "#9fb4c8", "#9fb4c8", "#9fb4c8", "#9fb4c8"];

// ---------- 道具图标 ----------
function drawItemIcon(g, id, x, y, s) {
  g.save(); g.translate(x, y); const k = s / 40; g.scale(k, k);
  g.lineJoin = "round";
  switch (id) {
    case "tnt": g.fillStyle = "#d83a3a"; g.fillRect(-15, -14, 30, 28); g.fillStyle = "#f4f0e0"; g.fillRect(-15, -5, 30, 10); g.fillStyle = "#2a1a1a"; g.font = "900 9px " + FONT; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("TNT", 0, 0); g.strokeStyle = "#5a1a1a"; g.lineWidth = 2; g.strokeRect(-15, -14, 30, 28); g.fillStyle = "#ffcf3d"; g.fillRect(-2, -20, 4, 7); break;
    case "pearl": { const gr = g.createRadialGradient(-5, -5, 2, 0, 0, 16); gr.addColorStop(0, "#c8fff2"); gr.addColorStop(0.5, "#1fd1a6"); gr.addColorStop(1, "#0a5a4a"); g.fillStyle = gr; g.beginPath(); g.arc(0, 0, 15, 0, TAU); g.fill(); g.strokeStyle = "#063a30"; g.lineWidth = 2; g.stroke(); break; }
    case "potion": case "potion3": {
      g.fillStyle = "#4a3a2a"; g.fillRect(-4, -19, 8, 6);
      g.fillStyle = "#cfe8ff"; g.beginPath(); g.moveTo(-5, -13); g.lineTo(5, -13); g.lineTo(5, -6); g.lineTo(13, 8); g.lineTo(13, 15); g.lineTo(-13, 15); g.lineTo(-13, 8); g.lineTo(-5, -6); g.closePath(); g.fill(); g.strokeStyle = "#2a3a5a"; g.lineWidth = 2; g.stroke();
      g.fillStyle = id === "potion3" ? "#5ef2ff" : "#39c6ff"; g.beginPath(); g.moveTo(-8, 2); g.lineTo(8, 2); g.lineTo(11, 11); g.lineTo(-11, 11); g.closePath(); g.fill();
      break;
    }
    case "web": g.strokeStyle = "#f0f0f8"; g.lineWidth = 2.2; for (let i = 0; i < 4; i++) { const a = i * Math.PI / 4; g.beginPath(); g.moveTo(-Math.cos(a) * 16, -Math.sin(a) * 16); g.lineTo(Math.cos(a) * 16, Math.sin(a) * 16); g.stroke(); } for (let r = 5; r <= 15; r += 5) { g.beginPath(); for (let i = 0; i <= 8; i++) { const a = i * Math.PI / 4; const px = Math.cos(a) * r, py = Math.sin(a) * r; if (i) g.lineTo(px, py); else g.moveTo(px, py); } g.stroke(); } break;
    case "shield": g.fillStyle = "#ffd43b"; g.beginPath(); g.moveTo(-14, -14); g.lineTo(14, -14); g.lineTo(14, 2); g.quadraticCurveTo(14, 12, 0, 17); g.quadraticCurveTo(-14, 12, -14, 2); g.closePath(); g.fill(); g.strokeStyle = "#6a4a00"; g.lineWidth = 2; g.stroke(); g.fillStyle = "#3a6ad8"; g.fillRect(-3, -12, 6, 24); g.fillRect(-11, -4, 22, 6); break;
    case "creeper": g.fillStyle = "#5aa04a"; g.fillRect(-14, -14, 28, 28); g.fillStyle = "#3f7a34"; for (let i = 0; i < 6; i++) g.fillRect(-14 + (i * 7) % 28, -14 + Math.floor(i * 11) % 28, 5, 5); g.fillStyle = "#101810"; g.fillRect(-10, -8, 7, 6); g.fillRect(3, -8, 7, 6); g.fillRect(-3, -2, 6, 8); g.fillRect(-7, 2, 4, 8); g.fillRect(3, 2, 4, 8); break;
    case "lightning": g.fillStyle = "#ffe766"; g.beginPath(); g.moveTo(4, -18); g.lineTo(-10, 2); g.lineTo(-1, 2); g.lineTo(-5, 18); g.lineTo(10, -4); g.lineTo(1, -4); g.closePath(); g.fill(); g.strokeStyle = "#6a4a00"; g.lineWidth = 2; g.stroke(); break;
    case "arrows": g.strokeStyle = "#8a6a3a"; g.lineWidth = 3; g.beginPath(); g.moveTo(-14, 14); g.lineTo(12, -12); g.stroke(); g.fillStyle = "#d8dde6"; g.beginPath(); g.moveTo(16, -16); g.lineTo(4, -12); g.lineTo(12, -4); g.closePath(); g.fill(); g.fillStyle = "#ff5d5d"; g.beginPath(); g.moveTo(-14, 14); g.lineTo(-8, 4); g.lineTo(-4, 8); g.closePath(); g.fill(); break;
    default: g.fillStyle = "#888"; g.beginPath(); g.arc(0, 0, 12, 0, TAU); g.fill();
  }
  g.restore();
}

// ---------- 小地图（按赛道缓存） ----------
const _miniCache = new Map();
function miniMap(T, size) {
  const key = T.def.id + "|" + size;
  let m = _miniCache.get(key);
  if (m) return m;
  const c = document.createElement("canvas"); c.width = c.height = size * 2; const g = c.getContext("2d"); g.scale(2, 2);
  const b = T.bounds, pad = 14, sw = b.x1 - b.x0, sh = b.y1 - b.y0, sc = Math.min((size - pad * 2) / sw, (size - pad * 2) / sh);
  const ox = (size - sw * sc) / 2 - b.x0 * sc, oy = (size - sh * sc) / 2 - b.y0 * sc;
  const P = (x, y) => [x * sc + ox, y * sc + oy];
  g.lineCap = "round"; g.lineJoin = "round";
  const road = (X, Y, n, closed, w, col) => { g.beginPath(); for (let i = 0; i < n; i++) { const p = P(X[i], Y[i]); if (i) g.lineTo(p[0], p[1]); else g.moveTo(p[0], p[1]); } if (closed) g.closePath(); g.strokeStyle = col; g.lineWidth = w; g.stroke(); };
  road(T.X, T.Y, T.n, true, 10 * sc * 14 / 10 + 4, "rgba(0,0,0,.55)");
  road(T.X, T.Y, T.n, true, 10 * sc * 14 / 10, T.theme.minimap);
  for (const sc of (T.shortcuts || [])) { g.setLineDash([4, 4]); road(sc.X, sc.Y, sc.n, false, 4, "#ffe066"); g.setLineDash([]); }
  // 起点
  const p0 = P(T.X[0], T.Y[0]), nx = -T.TY[0], ny = T.TX[0];
  g.strokeStyle = "#fff"; g.lineWidth = 3; g.beginPath(); g.moveTo(p0[0] - nx * 9, p0[1] - ny * 9); g.lineTo(p0[0] + nx * 9, p0[1] + ny * 9); g.stroke();
  m = { c, P, size };
  _miniCache.set(key, m);
  return m;
}
function drawMiniMap(g, x, y, size, withKarts) {
  const T = G.T; if (!T) return;
  const m = miniMap(T, size);
  g.save(); g.globalAlpha = 0.95; g.drawImage(m.c, x, y, size, size); g.restore();
  if (!withKarts) return;
  for (const k of G.karts.slice().sort((a, b) => (a.isAI ? 0 : 1) - (b.isAI ? 0 : 1))) {
    const p = m.P(k.x, k.y), px = x + p[0], py = y + p[1];
    if (k.isAI) { g.fillStyle = "rgba(230,230,240,.8)"; g.beginPath(); g.arc(px, py, 3.2, 0, TAU); g.fill(); }
    else {
      g.fillStyle = k.pal.ui; g.strokeStyle = "#1a1028"; g.lineWidth = 2;
      g.beginPath(); g.arc(px, py, 6, 0, TAU); g.fill(); g.stroke();
      txt(g, k.name, px, py - 11, 10, k.pal.ui, "center", "#1a1028", 3);
    }
  }
  // 道具箱 / 投射物
  for (const p of G.projs) { const q = m.P(p.x, p.y); g.fillStyle = p.kind === "creeper" ? "#5aa04a" : "#ff6a4a"; g.fillRect(x + q[0] - 2, y + q[1] - 2, 4, 4); }
}

// =====================================================================
//  大厅
// =====================================================================
function drawLobby(g, W, H) {
  UI.rects = [];
  const t = HUD.animT;
  // 背景暗化（3D 预览在下层转动）
  const grd = g.createLinearGradient(0, 0, 0, H); grd.addColorStop(0, "rgba(10,6,24,.72)"); grd.addColorStop(0.5, "rgba(10,6,24,.35)"); grd.addColorStop(1, "rgba(10,6,24,.8)");
  g.fillStyle = grd; g.fillRect(0, 0, W, H);
  // 标题
  txt(g, "地下城狂飙", W / 2, 62, 54, "#ffd43b", "center", "#3a1a00", 10);
  txt(g, "DUNGEON KART  ·  3D 体素卡丁车道具赛  ·  第一人称 · 双人分屏", W / 2, 106, 17, "#cfe8ff", "center", "rgba(0,0,0,.8)", 4);
  // ---- 玩家卡片（最多 2 位）----
  const cw = Math.min(330, (W - 80) / 2 - 14), ch = 236, gap = 24, x0 = (W - (cw * MAX_SLOTS + gap * (MAX_SLOTS - 1))) / 2, y0 = 136;
  for (let i = 0; i < MAX_SLOTS; i++) {
    const s = G.slots[i], x = x0 + i * (cw + gap), pal = PLAYER_PALS[i];
    panel(g, x, y0, cw, ch, s.active ? pal.ui : "rgba(255,255,255,.12)", s.active ? 0.82 : 0.5);
    txt(g, pal.name, x + 16, y0 + 24, 22, pal.ui, "left");
    if (!s.active) {
      txt(g, "按 A / Start", x + cw / 2, y0 + 90, 18, "#cfd6e6", "center");
      txt(g, "或键盘道具键加入", x + cw / 2, y0 + 116, 14, "#9aa3b5", "center");
      txt(g, KEYMAPS[i].name + "  " + KEYMAPS[i].item.map(keyLabel).join("/"), x + cw / 2, y0 + 150, 13, "#7f8aa0", "center");
      UI.rects.push({ x, y: y0, w: cw, h: ch, join: i });
      continue;
    }
    const type = KART_TYPES[s.typeIdx];
    txt(g, s.padIndex >= 0 ? "🎮 手柄 " + (s.padIndex + 1) : "⌨ " + KEYMAPS[s.kbIndex].name, x + cw - 14, y0 + 24, 12, "#b8c2d6", "right", null, 3);
    txt(g, "◀", x + 24, y0 + 72, 20, "#fff", "center"); txt(g, "▶", x + cw - 24, y0 + 72, 20, "#fff", "center");
    UI.rects.push({ x, y: y0 + 50, w: cw / 2, h: 50, slot: i, d: -1 }); UI.rects.push({ x: x + cw / 2, y: y0 + 50, w: cw / 2, h: 50, slot: i, d: 1 });
    txt(g, type.name + "  " + type.en, x + cw / 2, y0 + 64, 20, pal.accent, "center");
    txt(g, type.desc, x + cw / 2, y0 + 88, 12, "#cfd6e6", "center", null, 3);
    const stats = [["极速", type.speed], ["加速", type.accel], ["操控", type.handle], ["重量", type.weight]];
    stats.forEach(([n, v], j) => { const yy = y0 + 112 + j * 22; txt(g, n, x + 16, yy, 12, "#b8c2d6", "left", null, 3); bar(g, x + 52, yy - 5, cw - 70, 10, (v - 0.6) / 0.9, "rgba(255,255,255,.12)", pal.ui); });
    txt(g, s.padIndex >= 0 ? "B 退出" : KEYMAPS[s.kbIndex].drift.map(keyLabel).join("/") + " 退出", x + cw / 2, y0 + ch - 18, 12, "#8f9ab0", "center", null, 3);
  }
  // ---- 设置 ----
  const sy = y0 + ch + 18, T = TRACKS[G.settings.track], th = THEMES[T.theme];
  const sw = Math.min(760, W - 60), sx = (W - sw) / 2;
  panel(g, sx, sy, sw, 118, "rgba(255,255,255,.16)", 0.72);
  // 赛道
  const mm = 100; drawMiniMapDef(g, G.settings.track, sx + 12, sy + 9, mm);
  txt(g, "赛道  ▲▼", sx + mm + 28, sy + 22, 13, "#9aa3b5", "left", null, 3);
  txt(g, th.name, sx + mm + 28, sy + 48, 26, th.minimap, "left");
  txt(g, th.en + "  ·  " + (G.settings.track + 1) + "/" + TRACKS.length, sx + mm + 28, sy + 74, 13, "#cfd6e6", "left", null, 3);
  const best = G.save.best[T.id];
  txt(g, "最佳单圈 " + (best ? fmtTime(best) : "--"), sx + mm + 28, sy + 96, 13, "#ffd43b", "left", null, 3);
  UI.rects.push({ x: sx, y: sy, w: mm + 260, h: 118, track: 1 });
  // 其它设置
  const ox = sx + sw - 300, rows = [
    ["模式  Y / C", G.settings.mode === "cup" ? "锦标赛 · 三站积分" : "单场比赛", "mode"],
    ["AI 难度  X / Tab", AI_LEVELS[G.settings.aiLevel].name + " · " + AI_LEVELS[G.settings.aiLevel].en, "ai"],
    ["圈数  RB / L", lapsCount() + " 圈", "laps"],
  ];
  rows.forEach(([n, v, id], i) => {
    const yy = sy + 20 + i * 34;
    txt(g, n, ox, yy, 12, "#9aa3b5", "left", null, 3); txt(g, v, ox + 290, yy, 17, "#fff", "right");
    UI.rects.push({ x: ox - 10, y: yy - 15, w: 300, h: 30, setting: id });
  });
  // 开始提示
  const n = activeSlots().length;
  const pulse = 0.75 + 0.25 * Math.sin(t * 4);
  if (n > 0) { txt(g, "按 Start / A / 回车  发车！", W / 2, sy + 150, 26, "rgba(125,255,125," + pulse + ")", "center"); UI.rects.push({ x: W / 2 - 200, y: sy + 128, w: 400, h: 44, start: 1 }); }
  else txt(g, "至少需要 1 位玩家加入", W / 2, sy + 150, 20, "rgba(255,255,255," + pulse + ")", "center");
  txt(g, "H 操作说明 · M 静音 · F 全屏 · 战绩 " + G.save.wins + " 胜 / " + G.save.races + " 场", W / 2, H - 22, 13, "#8f9ab0", "center", null, 3);
  if (UI.showHelp) drawHelp(g, W, H);
}
function drawMiniMapDef(g, idx, x, y, size) {
  const T = getTrackPreview(idx); if (!T) return;
  const m = miniMap(T, size);
  g.drawImage(m.c, x, y, size, size);
}
const _previewCache = new Map();
function getTrackPreview(idx) { let T = _previewCache.get(idx); if (!T) { T = _trackCache.get(idx) || buildTrack(TRACKS[idx]); _trackCache.set(idx, T); _previewCache.set(idx, T); } return T; }
function keyLabel(code) { return code.replace("Key", "").replace("Arrow", "").replace("Numpad", "小键盘").replace("ShiftLeft", "左Shift").replace("ShiftRight", "右Shift").replace("Period", ".").replace("Slash", "/").replace("Comma", ",").replace("Space", "空格").replace("Enter", "回车"); }

// =====================================================================
//  比赛 HUD（每个视口一套：第一人称 / 双人分屏）
//  view = { k 玩家车, x, y, w, h（叠加层逻辑坐标）, project(x,y,z) 该视口相机的投影 }
// =====================================================================
function drawViewHUD(g, v, split) {
  const k = v.k, pal = k.pal, t = HUD.animT, W = v.w, H = v.h;
  g.save(); g.translate(v.x, v.y);
  g.beginPath(); g.rect(0, 0, W, H); g.clip();
  const sc = split ? 0.85 : 1;
  // ---- 左下：名次 + 圈数 ----
  const r = k.finished ? k.finishRank : k.rank;
  const bx = 18, by = H - 18;
  txt(g, "" + r, bx + 30 * sc, by - 40 * sc, 72 * sc, RANK_COL[r - 1] || "#fff", "center", "rgba(0,0,0,.9)", 8 * sc);
  txt(g, rankSuffix(r), bx + 64 * sc, by - 62 * sc, 16 * sc, "#fff", "center", null, 3);
  const lapTxt = k.finished ? "完赛 " + fmtTime(k.finishT) : "第 " + clamp(k.lap, 1, G.laps) + " / " + G.laps + " 圈";
  txt(g, lapTxt, bx + 74 * sc, by - 30 * sc, 18 * sc, "#fff", "left", null, 4);
  txt(g, k.name + (k.autopilot ? " (自动)" : "") + " · " + k.type.name + " · " + (k.camMode === "chase" ? "追尾" : "车内"), bx + 74 * sc, by - 8 * sc, 13 * sc, pal.ui, "left", null, 3);
  // ---- 右下：道具槽 + 速度 / 状态条 ----
  const ix = W - 18 - 30 * sc, iy = H - 18 - 52 * sc, is = 60 * sc;
  g.fillStyle = "rgba(0,0,0,.5)"; rrect(g, ix - is / 2, iy - is / 2, is, is, 12 * sc); g.fill(); g.strokeStyle = k.item ? pal.ui : "rgba(255,255,255,.3)"; g.lineWidth = 2; g.stroke();
  if (k.roulette > 0) drawItemIcon(g, ITEM_LIST[k.rouletteIdx], ix, iy, 40 * sc);
  else if (k.item) { drawItemIcon(g, k.item, ix, iy, 44 * sc); if (k.itemCharges > 1) txt(g, "×" + k.itemCharges, ix + 22 * sc, iy + 22 * sc, 14 * sc, "#fff", "center", "#000", 3); }
  const sw = 150 * sc, sx = ix - is / 2 - 12 - sw, sy = H - 18 - 22 * sc;
  const spd = clamp(Math.abs(k.speed) / (PH.TOP * 1.5), 0, 1);
  bar(g, sx, sy, sw, 9 * sc, spd, "rgba(0,0,0,.45)", k.boostT > 0 ? "#ffd43b" : pal.ui);
  txt(g, Math.round(Math.abs(k.speed) / 4.2) + " km/h", sx + sw, sy - 12 * sc, 13 * sc, "#e8ecf4", "right", null, 3);
  let stTxt = "", stCol = "#fff", stFrac = -1;
  if (k.drift) {
    stCol = ["#9fd8ff", "#5ab6ff", "#ff9a3a", "#d070ff"][k.mtLevel];
    stFrac = k.mtLevel >= 3 ? 1 : (k.charge - (k.mtLevel ? PH.CHARGE[k.mtLevel - 1] : 0)) / ((k.mtLevel ? PH.CHARGE[k.mtLevel] : PH.CHARGE[0]) - (k.mtLevel ? PH.CHARGE[k.mtLevel - 1] : 0));
    stTxt = k.mtLevel >= 3 ? "MAX!" : "漂移 LV" + k.mtLevel;
  } else if (k.gliding) { stTxt = "滑翔中！"; stCol = "#38f0ff"; }
  else if (k.antiGrav) { stTxt = "反重力加速"; stCol = "#ff4de8"; }
  else if (k.shieldT > 0) { stTxt = "盾牌"; stCol = "#ffd43b"; stFrac = k.shieldT / PH.SHIELD_DUR; }
  else if (k.shrinkT > 0) { stTxt = "被缩小"; stCol = "#c58bff"; stFrac = k.shrinkT / PH.SHRINK_DUR; }
  else if (k.slowT > 0) { stTxt = "减速中"; stCol = "#ff9a9a"; }
  else if (k.slipT > 0.15) { stTxt = "尾流"; stCol = "#7dff7d"; stFrac = k.slipT / 0.9; }
  else if (k.boostT > 0) { stTxt = "加速！"; stCol = "#ffd43b"; stFrac = Math.min(1, k.boostT / 1.0); }
  if (stTxt) { if (stFrac >= 0) bar(g, sx, sy + 13 * sc, sw, 7 * sc, stFrac, "rgba(0,0,0,.45)", stCol); txt(g, stTxt, sx, sy - 12 * sc, 13 * sc, stCol, "left", null, 3); }
  // ---- 顶部中央：赛道 / 计时 / 名次表 ----
  if (!split || v.y === 0) { txt(g, G.T.theme.name + "   " + fmtTime(G.time), W / 2, 20, 15 * sc, "#fff", "center", null, 4); }
  // ---- 右上：小地图 ----
  const ms = clamp(Math.min(W, H) * (split ? 0.3 : 0.22), 90, 170);
  drawMiniMap(g, W - ms - 12, 12, ms, true);
  // ---- 左上：名次表 ----
  if (W > 700) {
    const lx = 36, ly = 22;
    G.ranked.forEach((o, i) => {
      const y = ly + i * 18 * sc, col = o.isAI ? "#cfd6e6" : o.pal.ui;
      txt(g, (i + 1) + "", lx, y, 12 * sc, RANK_COL[i] || "#fff", "right", null, 3);
      txt(g, o.name, lx + 8, y, 12 * sc, o === k ? "#ffd43b" : col, "left", null, 3);
    });
  }
  // ---- 中央提示：逆行 / 提示 / 横幅 ----
  if (k.wrongWay && Math.floor(t * 4) % 2 === 0) txt(g, "⚠ 逆行！请掉头", W / 2, H * 0.3, 26 * sc, "#ff5d5d", "center");
  const toasts = G.toasts.filter(o => o.slot === k.slot);
  toasts.forEach((o, i) => { const a = Math.min(1, o.t * 2); txt(g, o.text, W / 2, H * 0.62 + i * 20 * sc, 16 * sc, rgba(o.color, a), "center", "rgba(0,0,0," + a * 0.8 + ")", 4); });
  drawBanner(g, W, H, k.slot, sc);
  // ---- 世界标签：其他真人头顶名牌 ----
  if (v.project) for (const o of G.humans) {
    if (o === k || o.falling) continue;
    const p = v.project(o.x, o.y, o.z + 40);
    if (!p || p.x < 0 || p.x > W || p.y < 0 || p.y > H) continue;
    txt(g, o.name, p.x, p.y, 14 * sc, o.pal.ui, "center", "rgba(0,0,0,.85)", 4);
    g.fillStyle = o.pal.ui; g.beginPath(); g.moveTo(p.x - 6, p.y + 9); g.lineTo(p.x + 6, p.y + 9); g.lineTo(p.x, p.y + 16); g.closePath(); g.fill();
  }
  // 受击红闪
  if (k.hurtT > 0) { g.fillStyle = "rgba(255,40,40," + (k.hurtT * 0.5) + ")"; g.fillRect(0, 0, W, H); }
  g.restore();
}
function drawRaceHUD(g, W, H, views) {
  const split = views.length > 1;
  for (const v of views) drawViewHUD(g, v, split);
  if (split) { g.fillStyle = "#0a0614"; g.fillRect(0, H / 2 - 2, W, 4); }
  if (G.phase === "countdown") drawCountdown(g, W, H);
}
function drawCountdown(g, W, H) {
  const c = G.countdown, n = Math.ceil(c);
  if (c > 3) { txt(g, "准备…", W / 2, H / 2 - 40, 40, "#fff", "center"); return; }
  const frac = c - Math.floor(c), s = 1 + (1 - frac) * 0.4;
  g.save(); g.translate(W / 2, H / 2 - 40); g.scale(s, s);
  txt(g, "" + n, 0, 0, 120, ["#7dff7d", "#ffd43b", "#ff5d5d"][clamp(n - 1, 0, 2)], "center", "rgba(0,0,0,.9)", 12);
  g.restore();
  txt(g, "按住油门等 GO · 起步太早会熄火", W / 2, H / 2 + 50, 15, "#cfd6e6", "center", null, 4);
}
function drawBanner(g, W, H, slot, sc) {
  const b = G.banner; if (!b) return;
  if (b.slot !== undefined && b.slot !== slot) return;
  const a = Math.min(1, b.t * 3, (b.dur - b.t) * 4 + 0.2);
  g.save(); g.globalAlpha = clamp(a, 0, 1);
  const s = (1 + Math.max(0, (b.t - (b.dur - 0.25)) / 0.25) * 0.4) * (sc || 1);
  g.translate(W / 2, H * 0.36); g.scale(s, s);
  g.fillStyle = "rgba(0,0,0,.45)"; rrect(g, -260, -40, 520, 80, 16); g.fill();
  txt(g, b.text, 0, b.sub ? -10 : 0, 44, b.color, "center", "rgba(0,0,0,.9)", 8);
  if (b.sub) txt(g, b.sub, 0, 24, 16, "#fff", "center", null, 4);
  g.restore();
}

// =====================================================================
//  结算 / 锦标赛
// =====================================================================
function drawResults(g, W, H) {
  UI.rects = [];
  g.fillStyle = "rgba(8,6,20,.72)"; g.fillRect(0, 0, W, H);
  const T = G.T, isCup = G.settings.mode === "cup";
  txt(g, G.phase === "results" ? "比赛结果" : G.phase === "cup" ? "锦标赛积分  第 " + (G.cupIdx + 1) + " / 3 站" : "锦标赛总冠军", W / 2, 52, 40, "#ffd43b", "center", "#3a1a00", 8);
  txt(g, T.theme.name + " · " + T.theme.en, W / 2, 90, 15, T.theme.minimap, "center", null, 4);
  const list = G.phase === "results" ? G.results : cupStandings();
  const rw = Math.min(680, W - 40), rx = (W - rw) / 2, ry = 116, rh = 40;
  list.forEach((k, i) => {
    const y = ry + i * (rh + 4), isH = !k.isAI, appear = clamp((G.phaseT - i * 0.12) * 4, 0, 1);
    if (appear <= 0) return;
    g.save(); g.globalAlpha = appear; g.translate((1 - appear) * 40, 0);
    g.fillStyle = isH ? rgba(k.pal.ui, 0.28) : "rgba(255,255,255,.07)"; rrect(g, rx, y, rw, rh, 8); g.fill();
    if (isH) { g.strokeStyle = k.pal.ui; g.lineWidth = 2; g.stroke(); }
    const r = G.phase === "results" ? k.finishRank : i + 1;
    txt(g, r + "", rx + 34, y + rh / 2, 26, RANK_COL[r - 1] || "#fff", "center", "rgba(0,0,0,.9)", 5);
    txt(g, k.name + (isH ? "" : "  (AI)"), rx + 70, y + rh / 2, 20, isH ? k.pal.ui : "#dfe6f0", "left");
    txt(g, k.type.name, rx + 230, y + rh / 2, 14, "#9aa3b5", "left", null, 3);
    if (G.phase === "results") {
      txt(g, fmtTime(k.finishT), rx + rw - 180, y + rh / 2, 16, "#fff", "right", null, 3);
      txt(g, "最快 " + fmtTime(k.bestLap), rx + rw - 20, y + rh / 2, 13, "#cfd6e6", "right", null, 3);
      if (isCup) txt(g, "+" + CUP_POINTS[k.finishRank - 1], rx + rw - 300, y + rh / 2, 16, "#7dff7d", "right", null, 3);
    } else {
      txt(g, (k.cupTotal || 0) + " 分", rx + rw - 20, y + rh / 2, 20, i === 0 ? "#ffd43b" : "#fff", "right");
      if (G.phase === "cup") txt(g, "本站 +" + CUP_POINTS[k.finishRank - 1], rx + rw - 140, y + rh / 2, 14, "#7dff7d", "right", null, 3);
    }
    g.restore();
  });
  if (G.phase === "cupFinal" && list[0]) txt(g, "🏆 " + list[0].name + " 夺得锦标赛冠军！", W / 2, ry + 8 * 44 + 18, 26, list[0].isAI ? "#fff" : list[0].pal.ui, "center");
  const by = H - 56, pulse = 0.7 + 0.3 * Math.sin(HUD.animT * 4);
  if (G.phaseT > 1.2) {
    const label = G.phase === "results" ? (isCup ? "A / 回车  查看积分" : "A / 回车  返回大厅") : G.phase === "cup" ? (G.cupIdx + 1 < 3 ? "A / 回车  下一站" : "A / 回车  总成绩") : "A / 回车  返回大厅";
    txt(g, label, W / 2 - 150, by, 20, "rgba(125,255,125," + pulse + ")", "center");
    UI.rects.push({ x: W / 2 - 300, y: by - 20, w: 300, h: 40, confirm: 1 });
    txt(g, "Y / R  再来一局", W / 2 + 150, by, 20, "#cfe8ff", "center");
    UI.rects.push({ x: W / 2, y: by - 20, w: 300, h: 40, rematch: 1 });
  }
}

// =====================================================================
//  暂停 / 帮助
// =====================================================================
function drawPause(g, W, H) {
  UI.pauseRects = [];
  g.fillStyle = "rgba(8,6,20,.6)"; g.fillRect(0, 0, W, H);
  txt(g, "暂停", W / 2, H / 2 - 120, 44, "#fff", "center");
  pauseItems().forEach((it, i) => {
    const y = H / 2 - 50 + i * 50, sel = i === G.pauseSel;
    g.fillStyle = sel ? "rgba(255,212,59,.25)" : "rgba(255,255,255,.08)"; rrect(g, W / 2 - 140, y - 20, 280, 40, 10); g.fill();
    if (sel) { g.strokeStyle = "#ffd43b"; g.lineWidth = 2; g.stroke(); }
    txt(g, it.label, W / 2, y, 20, sel ? "#ffd43b" : "#fff", "center");
    UI.pauseRects.push({ x: W / 2 - 140, y: y - 20, w: 280, h: 40, i });
  });
  if (UI.showHelp) drawHelp(g, W, H);
}
function drawHelp(g, W, H) {
  const w = Math.min(820, W - 40), h = Math.min(520, H - 40), x = (W - w) / 2, y = (H - h) / 2;
  panel(g, x, y, w, h, "#ffd43b", 0.92);
  txt(g, "操作说明", W / 2, y + 30, 26, "#ffd43b", "center");
  const lines = [
    "🎮 手柄：左摇杆转向 · RT 油门 / LT 刹车倒车 · A（或 LB/RB）跳跃并按住漂移 · X / B 使用道具（按住 LT 向后丢） · Y 喇叭 · Back/View 只切换自己的视角 · Start 暂停",
    "⌨ 键盘：P1 " + KEYMAPS[0].hint,
    "　　　　P2 " + KEYMAPS[1].hint,
    "视角：每人独立，默认第一人称。手柄 Back/View 只切自己那一块画面；键盘 P1 按 V，P2 按 \\ 。2 位玩家时自动上下分屏。",
    "漂移：转向中按漂移键起跳并按住，车身侧滑时持续蓄力，火花 蓝 → 橙 → 紫 三级，松开即喷射加速。",
    "跳台与反重力：蓝色发光滑翔跳台可展开滑翔翼凌空飞跃，落地获加速；霓虹反重力弯道提升极速与抓地力。",
    "道具：TNT、末影珍珠（瞬移）、迅捷药水、三连药水、蜘蛛网（陷阱）、盾牌、苦力怕（追踪）、闪电（前方全体缩小）、骷髅弓。落后者更容易拿到强力道具。",
    "机关：旋转火焰棒、坠落石碑、苦力怕、横穿矿车、推人活塞、发射器、岩浆滴落。每条赛道含多条分叉捷径！",
    "起步：倒计时结束前一瞬间按住油门可获得完美起步；按得太早会熄火。",
    "全局：H 帮助 · M 静音 · F 全屏 · Esc / P 暂停",
  ];
  let yy = y + 66;
  for (const ln of lines) { wrapText(g, ln, x + 24, yy, w - 48, 14, "#e8ecf4", 20); yy += 20 * Math.ceil(g.measureText(ln).width / (w - 48)) + 8; }
  txt(g, "按 H / B / Esc 关闭", W / 2, y + h - 22, 14, "#9aa3b5", "center", null, 3);
}
function wrapText(g, s, x, y, maxW, size, col, lh) {
  g.font = "700 " + size + "px " + FONT; g.textAlign = "left"; g.textBaseline = "middle";
  let line = "", yy = y;
  for (const ch of s) {
    const test = line + ch;
    if (g.measureText(test).width > maxW && line) { txt(g, line, x, yy, size, col, "left", null, 3); line = ch; yy += lh; }
    else line = test;
  }
  if (line) txt(g, line, x, yy, size, col, "left", null, 3);
}
