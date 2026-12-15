"use strict";
// =====================================================================
//  机器人大战 · HUD（2D Canvas 覆盖层）：大厅 / 选手卡 / 计时器 / 字幕条 / 解说滚动 / 结算 / 暂停帮助
// =====================================================================

const TICKER = [];   // 解说：{ text, color, t }
const FLOATERS = []; // 浮动文字：{ x, y, z, text, color, t, big }
function say(text, color) {
  TICKER.unshift({ text, color: color || "#fff", t: 6.5 });
  if (TICKER.length > 4) TICKER.length = 4;
}
function addFloater(x, y, z, text, color, big) { FLOATERS.push({ x, y, z, text, color: color || "#fff", t: 1.2, big: !!big, vy: 1.6 }); }

const FONT_HEAD = "Impact, 'Arial Black', 'Microsoft YaHei', sans-serif";
const FONT_UI = "'Segoe UI', 'Microsoft YaHei', Roboto, sans-serif";
const RED = "#e5141c", GOLD = "#ffd23f";

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
}
function textShadow(ctx, text, x, y, color, blur) {
  ctx.shadowColor = "rgba(0,0,0,0.8)"; ctx.shadowBlur = blur || 6; ctx.shadowOffsetY = 2;
  ctx.fillStyle = color; ctx.fillText(text, x, y);
  ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
}
function bar(ctx, x, y, w, h, k, color, bg) {
  ctx.fillStyle = bg || "rgba(0,0,0,0.55)"; roundRect(ctx, x, y, w, h, h / 2); ctx.fill();
  if (k > 0) { ctx.fillStyle = color; roundRect(ctx, x, y, Math.max(h, w * clamp(k, 0, 1)), h, h / 2); ctx.fill(); }
}
/** 斜切转播风格色块 */
function slab(ctx, x, y, w, h, color, skew) {
  skew = skew === undefined ? 14 : skew;
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.moveTo(x + skew, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w - skew, y + h); ctx.lineTo(x, y + h); ctx.closePath(); ctx.fill();
}
function controllerLabel(r) {
  if (r.isAI) return "AI · " + AI_LEVELS[r.aiLevel].name;
  if (r.padIndex >= 0) return "手柄 " + (r.padIndex + 1);
  return "键盘 " + KEYMAPS[r.kbIndex].name;
}

/** HUD 主绘制。project(x,y,z) → {x,y,ok} */
function drawHUD(ctx, W, H, dt, project, stats) {
  ctx.clearRect(0, 0, W, H);
  ctx.textBaseline = "middle";
  const t = performance.now() / 1000;
  switch (G.phase) {
    case "lobby": drawLobby(ctx, W, H, t); break;
    case "intro": drawFightHUD(ctx, W, H, dt, project, t); drawIntro(ctx, W, H, t); break;
    case "countdown": drawFightHUD(ctx, W, H, dt, project, t); drawCountdown(ctx, W, H); break;
    case "fight": drawFightHUD(ctx, W, H, dt, project, t); break;
    case "ko": drawFightHUD(ctx, W, H, dt, project, t); drawKO(ctx, W, H, t); break;
    case "judges": drawFightHUD(ctx, W, H, dt, project, t); drawJudges(ctx, W, H, t); break;
    case "results": drawResults(ctx, W, H, t); break;
  }
  if (G.phase !== "lobby") drawTicker(ctx, W, H, dt);
  if (G.paused) drawPause(ctx, W, H);
  if (G.showHelp) drawHelp(ctx, W, H);
  if (G.showStats) {
    ctx.textAlign = "right";
    ctx.font = "bold 14px Consolas, monospace";
    const fps = stats.fps ? stats.fps.toFixed(1) : "--";
    textShadow(ctx, fps + " FPS  ·  " + stats.width + " × " + stats.height, W - 16, H - 38, "#ffffff", 5);
  }
  // 镜头与快捷键
  ctx.font = "12px " + FONT_UI; ctx.textAlign = "right";
  const cam = { broadcast: "转播镜头", follow: "跟随镜头", free: "自由镜头" }[G.camMode];
  textShadow(ctx, (muted ? "🔇 " : "") + "镜头: " + cam + " [C]  帮助 [H]  帧率 [F]", W - 14, H - 14, "rgba(255,255,255,0.55)", 3);
}

// ---------- 大厅 ----------
function drawLobby(ctx, W, H, t) {
  // 中心通透暗角渐晕：完整透出赛场中央聚光灯下的 3D 金属机甲实时旋转展台！
  const vig = ctx.createRadialGradient(W / 2, H * 0.36, Math.min(W, H) * 0.14, W / 2, H * 0.45, Math.max(W, H) * 0.72);
  vig.addColorStop(0, "rgba(6,8,14,0.06)");
  vig.addColorStop(0.55, "rgba(6,8,14,0.34)");
  vig.addColorStop(1, "rgba(4,5,9,0.78)");
  ctx.fillStyle = vig; ctx.fillRect(0, 0, W, H);

  const shade = ctx.createLinearGradient(0, 0, 0, H);
  shade.addColorStop(0, "rgba(3,6,11,.94)");
  shade.addColorStop(0.26, "rgba(3,6,11,.03)");
  shade.addColorStop(0.49, "rgba(3,6,11,0)");
  shade.addColorStop(0.68, "rgba(3,6,11,.87)");
  shade.addColorStop(1, "#06090e");
  ctx.fillStyle = shade; ctx.fillRect(0, 0, W, H);
  ctx.textAlign = "center";
  const titleSize = Math.min(82, H * 0.085);
  ctx.font = titleSize + "px " + FONT_HEAD;
  textShadow(ctx, "ROBOT WARS", W/2, H*0.078, "#f2f4f8", 10);
  ctx.font = "bold " + Math.min(16, H*0.018) + "px " + FONT_UI;
  textShadow(ctx, "机 甲 格 斗    /    " + FAMILIES.length + " 系列    ·    " + ROBOT_TYPE_LIST.length + " 款机甲", W/2, H*0.146, GOLD, 4);
  // 四个席位工程参数卡（下置通透排布，留出中央 3D 展台视野）
  // 小窗口按同一比例缩放参数卡，防止说明文字挤进控制栏。
  const scale = Math.min(1, W / 1220, H / 810);
  ctx.save();
  ctx.scale(scale, scale);
  W /= scale; H /= scale;
  const n = 4, gap = 14, cw = Math.min(295, (W - 56 - gap * (n - 1)) / n), ch = Math.min(286, H * 0.38);
  const x0 = (W - (cw * n + gap * (n - 1))) / 2, y0 = Math.min(H * 0.58, H - ch - Math.max(106, H * 0.14));
  for (let i = 0; i < n; i++) {
    const s = G.slots[i], x = x0 + i * (cw + gap), y = y0, color = PLAYER_COLORS[i];
    ctx.fillStyle = s.active ? "rgba(14,19,27,0.95)" : "rgba(12,17,26,0.83)";
    roundRect(ctx, x, y, cw, ch, 10); ctx.fill();
    ctx.strokeStyle = s.active ? color : "rgba(255,255,255,0.14)"; ctx.lineWidth = s.active ? 2.5 : 1; ctx.stroke();
    slab(ctx, x, y, cw, 30, s.active ? color : "rgba(255,255,255,0.08)", 0);
    ctx.textAlign = "left"; ctx.font = `bold 15px ${FONT_HEAD}`;
    ctx.fillStyle = s.active ? "#111" : "#999"; ctx.fillText("P" + (i + 1) + (s.active ? "   " + (s.typeIdx + 1) + "/" + ROBOT_TYPE_LIST.length : ""), x + 12, y + 15);
    ctx.textAlign = "right"; ctx.font = `12px ${FONT_UI}`;
    ctx.fillText(s.active ? (s.padIndex >= 0 ? "手柄 " + (s.padIndex + 1) : "键盘 " + KEYMAPS[s.kbIndex].name) : "待命槽", x + cw - 12, y + 15);
    ctx.textAlign = "center";
    if (!s.active) {
      const fillAI = i < Math.max(G.total, humanSlots().length) && i >= humanSlots().length;
      ctx.font = `bold 17px ${FONT_UI}`; ctx.fillStyle = fillAI ? GOLD : "rgba(255,255,255,0.42)";
      ctx.fillText(fillAI ? "AI 驾驶员 · " + AI_LEVELS[G.aiLevel].name : "等待参赛", x + cw / 2, y + ch / 2 - 22);
      ctx.font = `12px ${FONT_UI}`; ctx.fillStyle = "rgba(255,255,255,0.5)";
      ctx.fillText("手柄按 A 加入", x + cw / 2, y + ch / 2 + 8);
      if (!kbSlot(0)) ctx.fillText("键盘 1 按 空格 加入", x + cw / 2, y + ch / 2 + 28);
      else if (!kbSlot(1)) ctx.fillText("键盘 2 按 回车 加入", x + cw / 2, y + ch / 2 + 28);
      continue;
    }
    const type = ROBOT_TYPES[ROBOT_TYPE_LIST[s.typeIdx]];
    ctx.font = `bold 13px ${FONT_UI}`; ctx.fillStyle = "rgba(255,255,255,0.65)";
    ctx.fillText("◀  " + type.name + "  ▶", x + cw / 2, y + 48);
    ctx.font = `900 22px ${FONT_HEAD}`; textShadow(ctx, s.name, x + cw / 2, y + 76, color, 8);
    ctx.font = `11px ${FONT_UI}`; ctx.fillStyle = "rgba(200,215,235,0.68)";
    ctx.fillText(`整备质量 ${type.mass}kg · 装甲 ${type.hp} · 贴地铲 ${Math.round(type.wedge * 100)}%`, x + cw / 2, y + 98);
    drawTypeIcon(ctx, type.family, x + cw / 2, y + 134, color, t);
    let yy = y + 170;
    ctx.font = `11px ${FONT_UI}`;
    for (const k in type.stats) {
      ctx.textAlign = "left"; ctx.fillStyle = "#aaa"; ctx.fillText(k, x + 16, yy);
      bar(ctx, x + 50, yy - 4, cw - 66, 8, type.stats[k] / 5, color);
      yy += 16;
    }
    ctx.textAlign = "center"; ctx.fillStyle = "rgba(255,255,255,0.78)"; ctx.font = `11px ${FONT_UI}`;
    wrapText(ctx, type.desc, x + cw / 2, yy + 8, cw - 24, 14);
  }
  // 底部设置与开战提示
  const yS = y0 + ch + 21;
  ctx.textAlign = "center"; ctx.font = `bold 16px ${FONT_UI}`;
  const humans = humanSlots().length, total = Math.max(G.total, humans, 2);
  const modeName = humans <= 1 ? "单人锦标赛 vs AI" : total === humans && humans === 2 ? "双人同屏对决" : "多机大乱斗";
  textShadow(ctx, `同场机甲：${total} 台 (↑/↓ 或 2/3/4)   ·   AI 等级：${AI_LEVELS[G.aiLevel].name} (Y / Tab)   ·   赛制：${modeName}`, W / 2, yS, "#fff", 4);
  ctx.font = `13px ${FONT_UI}`;
  textShadow(ctx, "◀ ▶ / LB RB 切换 " + ROBOT_TYPE_LIST.length + " 款机甲（中央 3D 展台实时预览）   ·   B / Q / . 退出席位", W / 2, yS + 24, "rgba(255,255,255,0.65)", 3);
  if (!humans) {
    ctx.font = "bold 23px " + FONT_UI;
    textShadow(ctx, "按空格、回车或手柄 A 加入", W / 2, yS + 54, GOLD, 6);
  } else {
    const pulse = 0.91 + Math.sin(t * 4) * 0.09;
    ctx.font = `900 ${Math.min(30, W * 0.028)}px ${FONT_HEAD}`;
    textShadow(ctx, "按 START / A / 空格 / 回车 开战", W / 2, yS + 54, `rgba(255,210,63,${pulse})`, 12);
  }
  ctx.font = `11px ${FONT_UI}`;
  textShadow(ctx, "手柄：左摇杆 驾驶 · RT/A 武器 · RB 冲刺 · B 自翻正 · X 鸣笛 · LB 镜头      键盘1：" + KEYMAPS[0].hint + "      键盘2：" + KEYMAPS[1].hint, W / 2, H - 16, "rgba(255,255,255,0.5)", 3);
  ctx.restore();
}
function wrapText(ctx, text, x, y, maxW, lh) {
  let line = "";
  for (const ch of text) {
    if (ctx.measureText(line + ch).width > maxW) { ctx.fillText(line, x, y); line = ch; y += lh; } else line += ch;
  }
  if (line) ctx.fillText(line, x, y);
}
/** 大厅工程蓝图示意图标（对应 8 款 BattleBots 原型机结构） */
function drawTypeIcon(ctx, id, cx, cy, color, t) {
  ctx.save(); ctx.translate(cx, cy); ctx.scale(0.84, 0.84);
  ctx.fillStyle = color; ctx.strokeStyle = "#cbd5e1"; ctx.lineWidth = 2;
  if (id === "spinner") {
    ctx.fillRect(-38, -12, 34, 24);
    ctx.beginPath(); ctx.moveTo(-4, -10); ctx.lineTo(24, 0); ctx.lineTo(-4, 10); ctx.stroke();
    ctx.fillStyle = "#e2e8f0";
    for (const sy of [-15, 15]) { ctx.beginPath(); ctx.arc(-26, sy, 7, 0, TAU); ctx.fill(); }
    ctx.save(); ctx.translate(24, 0); ctx.rotate(t * 11);
    ctx.fillStyle = "#f8fafc"; ctx.fillRect(-5, -30, 10, 60);
    ctx.restore();
  } else {
    roundRect(ctx, -30, -13, 56, 26, 4); ctx.fill();
    ctx.fillStyle = "#1e293b";
    for (const sx of [-20, 16]) for (const sy of [-15, 15]) { ctx.beginPath(); ctx.arc(sx, sy, 6, 0, TAU); ctx.fill(); }
    switch (id) {
      case "flipper": ctx.save(); ctx.translate(-4, 0); ctx.rotate(-0.15 - Math.max(0, Math.sin(t * 3.2)) * 0.65); ctx.fillStyle = "#e2e8f0"; ctx.fillRect(0, -4, 42, 7); ctx.restore(); break;
      case "hammer": { ctx.save(); ctx.translate(-8, -8); ctx.rotate(-0.85 + Math.max(0, Math.sin(t * 3.2)) * 1.5); ctx.strokeStyle = "#e2e8f0"; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(26, -18); ctx.lineTo(48, -6); ctx.stroke(); ctx.fillStyle = "#cbd5e1"; ctx.beginPath(); ctx.moveTo(46, -14); ctx.lineTo(58, 2); ctx.lineTo(42, 0); ctx.closePath(); ctx.fill(); ctx.restore(); break; }
      case "crusher": { const o = 4 + Math.max(0, Math.sin(t * 3)) * 8; ctx.fillStyle = "#e2e8f0"; ctx.fillRect(24, -o - 4, 26, 5); ctx.fillRect(24, o - 1, 26, 5); break; }
      case "drum": { ctx.fillStyle = "#eab308"; ctx.fillRect(24, -14, 15, 28); ctx.fillStyle = "#f8fafc"; const off = ((t * 42) % 14) - 7; ctx.fillRect(25, off - 2, 13, 4); break; }
      case "saw": { ctx.strokeStyle = "#94a3b8"; ctx.lineWidth = 2.5; for (const sy of [-11, 0, 11]) { ctx.beginPath(); ctx.moveTo(24, sy); ctx.lineTo(42, sy); ctx.stroke(); } ctx.save(); ctx.translate(-4, -6); ctx.rotate(-0.45 + Math.max(0, Math.sin(t * 3.4)) * 0.9); ctx.strokeStyle = "#e2e8f0"; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(36, -8); ctx.stroke(); ctx.translate(38, -8); ctx.rotate(t * 14); ctx.fillStyle = "#ff8822"; ctx.beginPath(); ctx.arc(0, 0, 11, 0, TAU); ctx.fill(); ctx.fillStyle = "#f8fafc"; ctx.beginPath(); ctx.arc(0, 0, 7, 0, TAU); ctx.fill(); ctx.restore(); break; }
      case "rammer": { const ext = Math.max(0, Math.sin(t * 4)) * 9; ctx.fillStyle = "#475569"; ctx.fillRect(25 + ext, -17, 10, 34); ctx.fillStyle = "#eab308"; ctx.fillRect(27 + ext, -11, 5, 22); break; }
      case "tesla": { ctx.strokeStyle = "#66f0ff"; ctx.lineWidth = 2; const r0 = 14 + (Math.sin(t * 8) * 0.5 + 0.5) * 16; ctx.beginPath(); ctx.arc(0, 0, r0, 0, TAU); ctx.stroke(); ctx.fillStyle = "#d97736"; ctx.beginPath(); ctx.arc(-10, 0, 5.5, 0, TAU); ctx.arc(10, 0, 5.5, 0, TAU); ctx.fill(); break; }
    }
  }
  ctx.restore();
}

// ---------- 对战 HUD ----------
function drawFightHUD(ctx, W, H, dt, project, t) {
  const n = G.robots.length, cw = Math.min(290, (W - 40 - (n - 1) * 12) / n), gap = 12;
  const x0 = (W - (cw * n + gap * (n - 1))) / 2, y0 = 16;
  G.robots.forEach((r, i) => {
    const x = x0 + i * (cw + gap), y = y0, color = r.color;
    ctx.globalAlpha = r.out ? 0.5 : 1;
    ctx.fillStyle = "rgba(10,10,16,0.78)"; roundRect(ctx, x, y, cw, 74, 8); ctx.fill();
    slab(ctx, x, y, 64, 74, color, 0);
    ctx.textAlign = "center"; ctx.font = `900 24px ${FONT_HEAD}`; ctx.fillStyle = "#111"; ctx.fillText(r.isAI ? "AI" : "P" + (r.slot + 1), x + 32, y + 30);
    ctx.font = `11px ${FONT_UI}`; ctx.fillText(r.type.short, x + 32, y + 56);
    ctx.textAlign = "left"; ctx.font = `bold 17px ${FONT_HEAD}`;
    textShadow(ctx, r.name, x + 76, y + 16, "#fff", 3);
    // 状态（覆盖在控制器标签位置）
    let status = "";
    if (r.out) status = r.outReason === "pit" ? "坠入深渊" : r.outReason === "counted" ? "读秒淘汰" : "KO";
    else if (r.countOut >= 0) status = "读秒 " + Math.ceil(r.countOut);
    else if (r.srimechT > 0) status = "翻正中";
    else if (r.inverted) status = "翻倒！";
    else if (r.stunT > 0) status = "眩晕";
    else if (r.clampedBy) status = "被夹住";
    ctx.textAlign = "right";
    if (status) { ctx.font = `900 14px ${FONT_HEAD}`; textShadow(ctx, status, x + cw - 10, y + 16, status === "KO" ? RED : GOLD, 6); }
    else { ctx.font = `11px ${FONT_UI}`; ctx.fillStyle = "rgba(255,255,255,0.5)"; ctx.fillText(controllerLabel(r), x + cw - 10, y + 16); }
    // HP
    const hpK = r.hp / r.maxHp;
    bar(ctx, x + 76, y + 30, cw - 88, 12, hpK, hpK > 0.5 ? "#3fe07a" : hpK > 0.25 ? GOLD : RED);
    // 武器槽
    let wk = 0, wlabel = "武器";
    if (r.type.family === "spinner" || r.type.family === "drum") { wk = r.w.rpm / r.type.rpmMax; wlabel = "转速 " + Math.round(r.w.rpm); }
    else { wk = r.w.cd > 0 ? 1 - r.w.cd / r.type.weaponCd : 1; wlabel = r.w.clampTarget ? "夹持中" : r.w.cd > 0 ? "装填" : "就绪"; }
    bar(ctx, x + 76, y + 48, (cw - 88) * 0.62, 8, wk, "#7fc8ff");
    const boostMax = BOOST_CD * (r.type.boostCdMul || 1);
    const bk = r.boostCd > 0 ? 1 - r.boostCd / boostMax : 1;
    bar(ctx, x + 76 + (cw - 88) * 0.66, y + 48, (cw - 88) * 0.34, 8, bk, bk >= 1 ? "#ffb347" : "#8a6a30");
    ctx.font = `10px ${FONT_UI}`; ctx.textAlign = "left"; ctx.fillStyle = "rgba(255,255,255,0.6)";
    ctx.fillText(wlabel, x + 76, y + 64); ctx.textAlign = "right"; ctx.fillText("冲刺", x + cw - 10, y + 64);
    ctx.globalAlpha = 1;
  });
  // 计时器
  const tl = G.timeLeft, urgent = tl < 30 && G.phase === "fight";
  ctx.textAlign = "center";
  ctx.font = `900 ${urgent ? 50 + Math.sin(t * 12) * 3 : 46}px ${FONT_HEAD}`;
  const ty = 124;
  slab(ctx, W / 2 - 80, ty - 28, 160, 56, "rgba(10,10,16,0.75)");
  textShadow(ctx, fmtTime(tl), W / 2, ty, urgent ? RED : "#fff", 8);
  // 机器人头顶标签 + 读秒
  for (const r of G.all) {
    const b = r.body;
    const p = project(b.x, b.y + 1.9, b.z);
    if (!p.ok) continue;
    if (r.isHouse) { ctx.font = `bold 12px ${FONT_UI}`; textShadow(ctx, "巡场 · " + r.name, p.x, p.y, "rgba(255,120,120,0.8)", 3); continue; }
    if (r.out) continue;
    ctx.font = `bold 13px ${FONT_UI}`; textShadow(ctx, r.name, p.x, p.y - 10, r.color, 4);
    bar(ctx, p.x - 26, p.y + 2, 52, 5, r.hp / r.maxHp, r.hp / r.maxHp > 0.3 ? r.color : RED);
    if (r.countOut >= 0 && r.srimechT <= 0) { ctx.font = `900 ${40 + (r.countOut % 1) * 16}px ${FONT_HEAD}`; textShadow(ctx, String(Math.ceil(r.countOut)), p.x, p.y - 50, RED, 10); }
    if (r.inverted && r.srimechT <= 0 && !r.isAI && r.hp > 0) { ctx.font = `bold 12px ${FONT_UI}`; textShadow(ctx, r.padIndex >= 0 ? "按 B 自翻正" : "按 " + (r.kbIndex === 0 ? "E" : "/") + " 自翻正", p.x, p.y + 18, GOLD, 4); }
  }
  // 浮动文字
  for (let i = FLOATERS.length - 1; i >= 0; i--) {
    const f = FLOATERS[i];
    f.t -= dt; f.y += f.vy * dt;
    if (f.t <= 0) { FLOATERS.splice(i, 1); continue; }
    const p = project(f.x, f.y, f.z);
    if (!p.ok) continue;
    ctx.globalAlpha = clamp(f.t * 1.5, 0, 1);
    // 弹出动画：出现瞬间放大再回弹
    const age = 1.2 - f.t, pop = age < 0.12 ? 1 + (1 - age / 0.12) * 0.9 : 1;
    ctx.font = `900 ${Math.round((f.big ? 34 : 22) * pop)}px ${FONT_HEAD}`;
    textShadow(ctx, f.text, p.x, p.y, f.color, f.big ? 12 : 6);
    if (f.big) { ctx.lineWidth = 2; ctx.strokeStyle = "rgba(0,0,0,0.7)"; ctx.strokeText(f.text, p.x, p.y); }
    ctx.globalAlpha = 1;
  }
  // 受击 / 命中 屏幕边缘闪光
  if (G.hitFlash.t > 0) {
    const a = G.hitFlash.strength * (G.hitFlash.t / 0.35);
    const grd = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.7);
    grd.addColorStop(0, rgba(G.hitFlash.color, 0)); grd.addColorStop(1, rgba(G.hitFlash.color, a));
    ctx.fillStyle = grd; ctx.fillRect(0, 0, W, H);
  }
  // 深渊警报
  if (ARENA.pit.timer >= 0) {
    ctx.font = `900 30px ${FONT_HEAD}`;
    textShadow(ctx, "⚠ 深渊开启倒计时 " + Math.ceil(ARENA.pit.timer) + " ⚠", W / 2, 170, Math.sin(t * 16) > 0 ? RED : GOLD, 10);
  }
}
function drawCountdown(ctx, W, H) {
  const c = G.countdown, n = Math.ceil(c), frac = c - Math.floor(c);
  ctx.textAlign = "center";
  if (n > 0) {
    ctx.font = `900 ${180 + (1 - frac) * 80}px ${FONT_HEAD}`;
    ctx.globalAlpha = clamp(frac * 2, 0, 1);
    textShadow(ctx, String(n), W / 2, H / 2, n === 1 ? RED : "#fff", 30);
    ctx.globalAlpha = 1;
  }
  ctx.font = `bold 20px ${FONT_UI}`;
  textShadow(ctx, "3 · 2 · 1 · ACTIVATE!", W / 2, H / 2 + 120, GOLD, 6);
}
function drawIntro(ctx, W, H, t) {
  const r = G.robots[G.intro.idx];
  if (!r) return;
  const k = clamp((1.0 - G.intro.t) / 0.25, 0, 1), slide = (1 - easeOut(k)) * -400;
  const x = 40 + slide, y = H - 190, w = Math.min(560, W - 80);
  slab(ctx, x, y, w, 56, r.color);
  slab(ctx, x + 10, y + 56, w - 60, 40, "rgba(10,10,16,0.9)");
  ctx.textAlign = "left"; ctx.font = `900 36px ${FONT_HEAD}`; ctx.fillStyle = "#111"; ctx.fillText(r.name, x + 30, y + 28);
  ctx.font = `bold 16px ${FONT_UI}`; ctx.fillStyle = "#fff"; ctx.fillText(r.type.name + "   ·   " + controllerLabel(r) + "   ·   " + Object.entries(r.type.stats).map(([k, v]) => k + " " + "★".repeat(v)).join("  "), x + 30, y + 76);
  ctx.textAlign = "center"; ctx.font = `bold 14px ${FONT_UI}`;
  textShadow(ctx, "选手介绍 · 按任意键跳过", W / 2, 170, "rgba(255,255,255,0.6)", 3);
}
function drawKO(ctx, W, H, t) {
  const k = clamp(G.phaseT / 0.25, 0, 1);
  ctx.textAlign = "center";
  ctx.font = `900 ${140 * easeOut(k)}px ${FONT_HEAD}`;
  textShadow(ctx, G.winner ? "KO!" : "DOUBLE KO!", W / 2, H / 2 - 20, RED, 30);
  if (G.winner) { ctx.font = `900 34px ${FONT_HEAD}`; textShadow(ctx, G.winner.name + " 获胜！", W / 2, H / 2 + 70, G.winner.color, 10); }
}
function drawJudges(ctx, W, H, t) {
  const k = clamp(G.phaseT / 0.4, 0, 1);
  ctx.fillStyle = `rgba(5,5,10,${0.55 * k})`; ctx.fillRect(0, 0, W, H);
  ctx.textAlign = "center";
  ctx.font = `900 ${64 * easeOut(k)}px ${FONT_HEAD}`;
  textShadow(ctx, "JUDGES' DECISION", W / 2, H * 0.22, GOLD, 20);
  ctx.font = `bold 20px ${FONT_UI}`; textShadow(ctx, "裁判正在从 伤害 · 进攻性 · 控场 三方面评分…", W / 2, H * 0.22 + 56, "#fff", 4);
  const alive = G.robots.filter(r => !r.out), maxOf = key => Math.max(0.001, ...G.robots.map(r => r.score[key]));
  const prog = clamp((G.phaseT - 0.6) / 2.6, 0, 1);
  const rowH = 70, y0 = H * 0.4, w = Math.min(640, W - 80), x0 = (W - w) / 2;
  alive.forEach((r, i) => {
    const y = y0 + i * rowH;
    slab(ctx, x0, y, w, 56, "rgba(10,10,16,0.85)");
    slab(ctx, x0, y, 150, 56, r.color);
    ctx.textAlign = "left"; ctx.font = `900 20px ${FONT_HEAD}`; ctx.fillStyle = "#111"; ctx.fillText(r.name, x0 + 22, y + 28);
    const cats = [["伤害", "damage", "#ff6b5a"], ["进攻", "aggression", "#ffb347"], ["控场", "control", "#7fc8ff"]];
    cats.forEach(([label, key, col], j) => {
      const bx = x0 + 170 + j * ((w - 190) / 3), bw = (w - 190) / 3 - 16;
      ctx.font = `12px ${FONT_UI}`; ctx.fillStyle = "#aaa"; ctx.fillText(label, bx, y + 14);
      bar(ctx, bx, y + 26, bw, 12, (r.score[key] / maxOf(key)) * prog, col);
      ctx.textAlign = "right"; ctx.fillStyle = "#fff"; ctx.fillText((r.score[key] / maxOf(key) * 5 * prog).toFixed(1), bx + bw, y + 48); ctx.textAlign = "left";
    });
  });
}
function drawResults(ctx, W, H, t) {
  const res = G.results; if (!res) return;
  const k = clamp(G.phaseT / 0.5, 0, 1);
  ctx.fillStyle = `rgba(5,5,10,${0.6 * k})`; ctx.fillRect(0, 0, W, H);
  ctx.textAlign = "center";
  const win = res.winner;
  ctx.font = `bold 22px ${FONT_UI}`; textShadow(ctx, res.reason, W / 2, H * 0.14, GOLD, 6);
  ctx.font = `900 ${Math.min(84, W * 0.08) * easeOut(k)}px ${FONT_HEAD}`;
  textShadow(ctx, win ? win.name + "  获胜！" : "无人获胜", W / 2, H * 0.14 + 70, win ? win.color : "#fff", 24);
  if (win) { ctx.font = `bold 18px ${FONT_UI}`; textShadow(ctx, win.type.name + "  ·  " + controllerLabel(win) + "  ·  剩余装甲 " + Math.round(win.hp / win.maxHp * 100) + "%", W / 2, H * 0.14 + 118, "#fff", 4); }
  // 排名表
  const rowH = 54, w = Math.min(760, W - 60), x0 = (W - w) / 2, y0 = H * 0.14 + 160;
  ctx.font = `12px ${FONT_UI}`; ctx.fillStyle = "#999"; ctx.textAlign = "left";
  const cols = [["名次", 0], ["机器人", 60], ["结果", 270], ["伤害", 400], ["进攻", 490], ["控场", 580], ["总分", 680]];
  for (const [label, dx] of cols) ctx.fillText(label, x0 + dx + 12, y0 - 16);
  res.rows.forEach((row, i) => {
    const r = row.r, y = y0 + i * rowH;
    slab(ctx, x0, y, w, 44, i === 0 ? "rgba(255,210,63,0.16)" : "rgba(10,10,16,0.8)", 0);
    slab(ctx, x0, y, 50, 44, r.color, 0);
    ctx.font = `900 22px ${FONT_HEAD}`; ctx.fillStyle = "#111"; ctx.fillText(String(i + 1), x0 + 16, y + 22);
    ctx.font = `bold 17px ${FONT_HEAD}`; ctx.fillStyle = "#fff"; ctx.fillText(r.name, x0 + 72, y + 16);
    ctx.font = `11px ${FONT_UI}`; ctx.fillStyle = "#aaa"; ctx.fillText(r.type.short + " · " + controllerLabel(r), x0 + 72, y + 33);
    ctx.font = `bold 14px ${FONT_UI}`; ctx.fillStyle = row.alive ? "#3fe07a" : RED;
    ctx.fillText(row.alive ? "存活 " + Math.round(r.hp / r.maxHp * 100) + "%" : ({ pit: "坠入深渊", counted: "读秒淘汰", ko: "KO" })[r.outReason] + " @" + fmtTime(r.outT), x0 + 282, y + 22);
    ctx.font = `bold 15px ${FONT_UI}`;
    const vals = [[row.dmg, "#ff6b5a", 400], [row.agg, "#ffb347", 490], [row.ctl, "#7fc8ff", 580]];
    for (const [v, c, dx] of vals) { ctx.fillStyle = c; ctx.fillText(v.toFixed(1), x0 + dx + 12, y + 22); }
    ctx.fillStyle = "#fff"; ctx.font = `900 20px ${FONT_HEAD}`; ctx.fillText(row.total.toFixed(1), x0 + 692, y + 22);
  });
  if (performance.now() >= G.resultsReadyAt) {
    ctx.textAlign = "center"; ctx.font = `900 24px ${FONT_HEAD}`;
    textShadow(ctx, "A / 空格 / 回车  再战        B / Esc  返回大厅", W / 2, H - 70, `rgba(255,210,63,${0.65 + Math.sin(t * 5) * 0.35})`, 10);
  }
}
// ---------- 解说字幕条 ----------
function drawTicker(ctx, W, H, dt) {
  for (let i = TICKER.length - 1; i >= 0; i--) { TICKER[i].t -= dt; if (TICKER[i].t <= 0) TICKER.splice(i, 1); }
  if (!TICKER.length) return;
  const x = 24, y = H - 60, w = Math.min(760, W - 48);
  const first = TICKER[0];
  const alpha = clamp(first.t, 0, 1);
  ctx.globalAlpha = alpha;
  slab(ctx, x, y, 110, 34, RED);
  slab(ctx, x + 100, y, w - 100, 34, "rgba(10,10,16,0.85)");
  ctx.textAlign = "left"; ctx.font = `900 16px ${FONT_HEAD}`; ctx.fillStyle = "#fff"; ctx.fillText("LIVE 解说", x + 22, y + 17);
  ctx.font = `bold 15px ${FONT_UI}`; ctx.fillStyle = first.color;
  ctx.save(); ctx.beginPath(); ctx.rect(x + 110, y, w - 120, 34); ctx.clip();
  ctx.fillText(first.text, x + 124, y + 17); ctx.restore();
  ctx.globalAlpha = 1;
  for (let i = 1; i < TICKER.length; i++) {
    const m = TICKER[i];
    ctx.globalAlpha = clamp(m.t / 3, 0, 0.7);
    ctx.font = `13px ${FONT_UI}`; textShadow(ctx, m.text, x + 124, y - 18 * i - 4, m.color, 3);
  }
  ctx.globalAlpha = 1;
}
// ---------- 暂停 / 帮助 ----------
function drawPause(ctx, W, H) {
  ctx.fillStyle = "rgba(5,5,10,0.6)"; ctx.fillRect(0, 0, W, H);
  ctx.textAlign = "center";
  ctx.font = `900 72px ${FONT_HEAD}`; textShadow(ctx, "PAUSED", W / 2, H / 2 - 60, "#fff", 20);
  ctx.font = `bold 18px ${FONT_UI}`; textShadow(ctx, "Start / P / Esc 继续      Y / Backspace 返回大厅", W / 2, H / 2 + 10, GOLD, 6);
  drawControlsBlock(ctx, W / 2, H / 2 + 60);
}
function drawHelp(ctx, W, H) {
  ctx.fillStyle = "rgba(5,5,10,0.78)"; ctx.fillRect(W / 2 - 360, 60, 720, H - 120);
  ctx.textAlign = "center"; ctx.font = `900 34px ${FONT_HEAD}`; textShadow(ctx, "规则 & 操作", W / 2, 100, GOLD, 8);
  ctx.font = `14px ${FONT_UI}`; ctx.fillStyle = "#ddd"; ctx.textAlign = "left";
  const lines = [
    "· 3 分钟一局，最后一台能动的机器人获胜；时间到由裁判按 伤害 / 进攻 / 控场 评分。",
    "· 真实物理机制：含前铲贴地博弈(潜入敌底削减其抓地力)、陀螺进动(高速滚筒转向单侧翘轮)、差速滑移与外挂护甲脱落。",
    "· 装甲归零 = 主电源瘫痪读秒 10 秒淘汰；翻倒后可按 自翻正 恢复正姿；坠入深渊直接淘汰。",
    "· BattleBox 机关：地面升降圆锯(Killsaws)、墙边旋转绞龙(Screws)、角落粉碎重锤(Pulverizers)、气动弹射板与烈焰喷口。",
    "· 角落红色 CPZ 由 680kg 重装巡场机器人守卫，可将对手铲入禁区借刀杀人！",
    "· 8 系列 · 24 款机甲：Hydra弹射铲 / Tombstone偏置刀盘 / Shatter战锤 / Quantum液压颚 / Minotaur战鼓 / SawBlaze火锯 / 六轮冲城 / 磁暴线圈",
    "· 过载冲刺撞击可爆发巨额动能冲击，质量越大冲量越强。",
  ];
  lines.forEach((l, i) => ctx.fillText(l, W / 2 - 330, 150 + i * 26));
  drawControlsBlock(ctx, W / 2, 360);
  ctx.textAlign = "center"; ctx.fillStyle = "#888"; ctx.fillText("按 H 关闭", W / 2, H - 90);
}
function drawControlsBlock(ctx, cx, y) {
  ctx.textAlign = "center"; ctx.font = `13px ${FONT_UI}`;
  const rows = [
    ["手柄", "左摇杆/十字键 驾驶 · RT 或 A 武器(刀盘按住蓄转) · RB/LT 冲刺 · B 自翻正 · X 鸣笛 · LB 切换镜头 · Back 自由镜头 · Start 暂停"],
    ["键盘 1", KEYMAPS[0].hint],
    ["键盘 2", KEYMAPS[1].hint],
    ["通用", "C 切换镜头 · V 自由镜头(鼠标拖拽/滚轮) · M 静音 · H 帮助 · P/Esc 暂停"],
  ];
  rows.forEach(([k, v], i) => {
    ctx.fillStyle = GOLD; ctx.textAlign = "right"; ctx.fillText(k, cx - 260, y + i * 24);
    ctx.fillStyle = "#ddd"; ctx.textAlign = "left"; ctx.fillText(v, cx - 245, y + i * 24);
  });
}
