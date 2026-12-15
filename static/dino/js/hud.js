"use strict";
// =====================================================================
//  2D 叠加层：HUD / 菜单 / 暂停菜单 / 背包 / 关卡结算 / 帮助 / 世界空间标签（血条、伤害数字）
//  通过 HUD.project(x, y, z) 把世界坐标投影到叠加层坐标（由 render.js 提供）
// =====================================================================

const FONT = '"Trebuchet MS","Microsoft YaHei","PingFang SC","Segoe UI",sans-serif';
const UI = { rects: [], pauseRects: [], showHelp: false, avatars: [], hudScale: 1 };
const HUD = { project: null };
const SHOW_X = [-165, -55, 55, 165];   // 主菜单展示台 X 坐标（与 render.js 共用）

// ---------- 文本 / 形状辅助 ----------
function txt(g, s, x, y, size, fill, align, stroke, sw) {
  g.font = "900 " + size + "px " + FONT; g.textAlign = align || "left"; g.textBaseline = "middle"; g.lineJoin = "round";
  g.lineWidth = sw === undefined ? Math.max(2, size * 0.2) : sw; g.strokeStyle = stroke || "rgba(20,10,40,.92)";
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

// ---------- 2D 图标（装备栏 / 宝石 / 增益） ----------
function drawWeaponShape(g, kind, rar, len) {
  const line = "#2a1a1a";
  if (kind === "sword") {
    const bc = BLADE_COL[rar];
    g.fillStyle = "#6b4423"; g.fillRect(-2.5, -4, 5, 12);
    g.fillStyle = "#ffcf3d"; g.fillRect(-8, -8, 16, 5);
    g.beginPath(); g.moveTo(-4, -8); g.lineTo(-4, -len + 8); g.lineTo(0, -len); g.lineTo(4, -len + 8); g.lineTo(4, -8); g.closePath();
    g.fillStyle = bc; g.fill(); g.strokeStyle = line; g.lineWidth = 1.8; g.lineJoin = "round"; g.stroke();
    g.fillStyle = "rgba(255,255,255,.65)"; g.fillRect(-1.5, -len + 10, 2, len - 22);
  } else if (kind === "hammer") {
    g.fillStyle = "#7a4e26"; g.fillRect(-2.8, -len * 0.8, 5.6, len * 0.8 + 6);
    g.strokeStyle = line; g.lineWidth = 1.5; g.strokeRect(-2.8, -len * 0.8, 5.6, len * 0.8 + 6);
    const hc = ["#a8b0ba", "#7fb8e8", "#b890f0", "#ffd75e"][rar];
    g.fillStyle = hc; g.fillRect(-15, -len * 0.8 - 18, 30, 22);
    g.fillStyle = "rgba(255,255,255,.35)"; g.fillRect(-15, -len * 0.8 - 18, 30, 6);
    g.strokeRect(-15, -len * 0.8 - 18, 30, 22);
    g.fillStyle = "#555"; g.fillRect(-15, -len * 0.8 - 9, 30, 3);
  } else if (kind === "fire") {
    g.fillStyle = "#7a4e26"; g.fillRect(-2.5, -len * 0.7, 5, len * 0.7 + 6);
    const f = Math.sin(animT * 16) * 2.5;
    g.fillStyle = "#ff5a1f"; g.beginPath(); g.moveTo(-8, -len * 0.7); g.quadraticCurveTo(-8 + f, -len * 0.7 - 16, 0, -len * 0.7 - 28 - f); g.quadraticCurveTo(8 - f, -len * 0.7 - 16, 8, -len * 0.7); g.fill();
    g.fillStyle = "#ffc43b"; g.beginPath(); g.moveTo(-4.5, -len * 0.7); g.quadraticCurveTo(-3, -len * 0.7 - 11, 0, -len * 0.7 - 18); g.quadraticCurveTo(4, -len * 0.7 - 11, 4.5, -len * 0.7); g.fill();
  } else if (kind === "thunder") {
    g.fillStyle = "#6b4aa0"; g.fillRect(-2.2, -len * 0.82, 4.4, len * 0.82 + 6);
    const pu = 0.6 + 0.4 * Math.sin(animT * 9);
    const gr = g.createRadialGradient(0, -len * 0.88, 1, 0, -len * 0.88, 16);
    gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.35, "rgba(120,220,255," + pu + ")"); gr.addColorStop(1, "rgba(120,220,255,0)");
    g.fillStyle = gr; g.beginPath(); g.arc(0, -len * 0.88, 16, 0, TAU); g.fill();
    g.fillStyle = "#bff4ff"; g.beginPath(); g.arc(0, -len * 0.88, 6, 0, TAU); g.fill();
    g.strokeStyle = "#2a1a4a"; g.lineWidth = 1.5; g.stroke();
  } else if (kind === "gatling") {
    // 加特林：机匣 + 一束枪管
    g.fillStyle = "#4a5868"; g.fillRect(-8, -6, 16, 14); g.strokeStyle = line; g.lineWidth = 1.5; g.strokeRect(-8, -6, 16, 14);
    for (let k = -2; k <= 2; k++) { g.fillStyle = k % 2 ? "#9aa8b8" : "#7b8794"; g.fillRect(k * 3 - 1.2, -len * 0.9, 2.4, len * 0.9 - 6); }
    g.fillStyle = "#36414d"; g.fillRect(-8, -len * 0.9 + 2, 16, 3); g.fillRect(-8, -len * 0.5, 16, 3);
    g.fillStyle = "#5ef2ff"; g.fillRect(-6, 0, 12, 2.5); g.fillStyle = "#ffb020"; g.fillRect(-3, -len * 0.9 - 3, 6, 3);
  } else if (kind === "maxim") {
    // 马克沁：粗套筒 + 防盾
    g.fillStyle = "#5a4a6a"; g.fillRect(-7, -4, 14, 12); g.strokeStyle = line; g.lineWidth = 1.5; g.strokeRect(-7, -4, 14, 12);
    g.fillStyle = "#6b7280"; g.fillRect(-4.5, -len * 0.85, 9, len * 0.85 - 4); g.strokeRect(-4.5, -len * 0.85, 9, len * 0.85 - 4);
    for (let k = 0; k < 4; k++) { g.fillStyle = "#4a5058"; g.fillRect(-4.5, -len * 0.8 + k * 6, 9, 1.5); }
    g.fillStyle = "#4a5568"; g.fillRect(-12, -len * 0.45, 24, 14); g.strokeRect(-12, -len * 0.45, 24, 14);
    g.fillStyle = "#39ff7a"; g.fillRect(-8, -len * 0.45 + 5, 16, 3); g.fillStyle = "#2a3038"; g.fillRect(-2, -len * 0.98, 4, 8);
  }
}
function tri2(g, x1, y1, x2, y2, x3, y3, fill, line) {
  g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.lineTo(x3, y3); g.closePath();
  g.fillStyle = fill; g.fill();
  if (line) { g.strokeStyle = line; g.lineWidth = 1.6; g.lineJoin = "round"; g.stroke(); }
}
function drawItemIcon(g, it, x, y, s) {
  g.save(); g.translate(x, y);
  const k = s / 40;
  g.scale(k, k);
  if (it.slot === "weapon") {
    g.rotate(0.6); g.translate(0, 18);
    drawWeaponShape(g, it.kind, it.rar, 34);
  } else if (it.slot === "helmet") {
    const m = MATS[it.rar], line = darken(m.dark, 0.5);
    g.fillStyle = line; g.beginPath(); g.ellipse(0, 3, 17, 16, 0, Math.PI, TAU); g.rect(-17, 3, 34, 9); g.fill();
    g.fillStyle = m.main; g.beginPath(); g.ellipse(0, 3, 15, 14, 0, Math.PI, TAU); g.rect(-15, 3, 30, 7); g.fill();
    g.fillStyle = m.dark; g.fillRect(-15, 2, 30, 4);
    g.fillStyle = "rgba(255,255,255,.45)"; g.beginPath(); g.ellipse(-5, -6, 6, 3, -0.4, 0, TAU); g.fill();
    if (it.rar >= 2) { tri2(g, -14, -2, -20, -16, -8, -8, m.trim, line); tri2(g, 14, -2, 20, -16, 8, -8, m.trim, line); }
    if (it.rar >= 3) tri2(g, -4, -10, 0, -22, 4, -10, "#fff", line);
    g.fillStyle = "#111"; g.fillRect(-9, 6, 18, 4);
  } else if (it.slot === "armor") {
    const m = MATS[it.rar], line = darken(m.dark, 0.5);
    g.beginPath(); g.moveTo(-14, -14); g.lineTo(-6, -17); g.lineTo(0, -12); g.lineTo(6, -17); g.lineTo(14, -14); g.lineTo(16, -2); g.lineTo(11, 0); g.lineTo(11, 16); g.lineTo(-11, 16); g.lineTo(-11, 0); g.lineTo(-16, -2); g.closePath();
    g.fillStyle = m.main; g.fill(); g.strokeStyle = line; g.lineWidth = 2.2; g.lineJoin = "round"; g.stroke();
    g.fillStyle = m.trim; g.fillRect(-2, -12, 4, 28); g.fillStyle = m.dark; g.fillRect(-11, 6, 22, 4);
    if (it.rar >= 3) { g.fillStyle = "#fff"; g.beginPath(); g.arc(0, -4, 3, 0, TAU); g.fill(); }
  } else if (it.slot === "charm") {
    const c = CHARM_COL[it.kind] || "#fff";
    g.strokeStyle = "#ffe08a"; g.lineWidth = 2.5; g.beginPath(); g.moveTo(-14, -16); g.quadraticCurveTo(0, 0, 14, -16); g.stroke();
    g.fillStyle = c; g.strokeStyle = "#2a1a2a"; g.lineWidth = 2; g.beginPath(); g.moveTo(0, -4); g.lineTo(11, 7); g.lineTo(0, 20); g.lineTo(-11, 7); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = "rgba(255,255,255,.7)"; g.beginPath(); g.moveTo(-1, 0); g.lineTo(5, 6); g.lineTo(-1, 10); g.lineTo(-5, 6); g.closePath(); g.fill();
  }
  g.restore();
}
function drawGem(g, x, y, s, spin) {
  const w = s * (0.55 + 0.45 * Math.abs(Math.cos(spin)));
  g.fillStyle = "#0d4a2a"; g.beginPath(); g.moveTo(x, y - s - 2); g.lineTo(x + w + 2, y); g.lineTo(x, y + s + 2); g.lineTo(x - w - 2, y); g.closePath(); g.fill();
  g.fillStyle = "#3ee07a"; g.beginPath(); g.moveTo(x, y - s); g.lineTo(x + w, y); g.lineTo(x, y + s); g.lineTo(x - w, y); g.closePath(); g.fill();
  g.fillStyle = "#b6ffd0"; g.beginPath(); g.moveTo(x, y - s); g.lineTo(x - w, y); g.lineTo(x, y); g.closePath(); g.fill();
}
function drawBuffOrb(g, kind, x, y, s) {
  const b = BUFFS[kind];
  const gr = g.createRadialGradient(x, y, 1, x, y, s);
  gr.addColorStop(0, "#fff"); gr.addColorStop(0.45, b.color); gr.addColorStop(1, rgba(b.color, 0));
  g.fillStyle = gr; g.beginPath(); g.arc(x, y, s, 0, TAU); g.fill();
  g.fillStyle = "#fff"; g.font = "bold " + Math.round(s * 0.95) + "px sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
  g.strokeStyle = b.color; g.lineWidth = 3; g.strokeText(b.sym, x, y + 1); g.fillText(b.sym, x, y + 1);
}

// =====================================================================
//  世界空间标签：血条 / 名牌 / 拾取物名称 / 建筑名 / 传送门 / 伤害数字
// =====================================================================
function drawWorldOverlays(g) {
  const P = HUD.project;
  if (!P) return;
  for (const e of G.enemies) {
    const S = SPECIES[e.sp];
    if (e.dead || e.spawnT > 0 || e === G.boss) continue;
    const special = e.elite || e.mech || S.boss || S.fly;
    if (e.hp >= e.maxhp && !special) continue;
    const s = P(e.x, e.y, e.z + dinoDims(enemySkin(e.sp, e.mech)).top * e.scale + 12);
    if (!s) continue;
    const bw = 46 * Math.max(0.8, Math.min(2.2, e.scale)), bx = s.x - bw / 2, by = s.y;
    g.fillStyle = "#1a0f1f"; rrect(g, bx - 2, by - 2, bw + 4, 10, 4); g.fill();
    g.fillStyle = e.mech ? "#5ef2ff" : e.elite ? "#ffb02e" : "#ff5a5a"; rrect(g, bx, by, Math.max(2, bw * e.hp / e.maxhp), 6, 3); g.fill();
    g.fillStyle = "rgba(255,255,255,.35)"; g.fillRect(bx + 2, by + 1, Math.max(0, bw * e.hp / e.maxhp - 4), 1.5);
    let tag = (e.elite ? "★" : "") + (e.mech && !S.mech ? "机甲" : "") + (S.boss || S.fly ? S.name : "") + " Lv" + e.lvl;
    let col = e.elite ? "#ffd43b" : e.mech ? "#9ff0ff" : "#fff";
    if (e.down > 0) { tag += " 倒地"; col = "#ffe14d"; }
    else if (e.state === "rest") { tag += " 休息中·可攻击"; col = "#7dff7d"; }
    else if (e.fly && e.airMove) { tag += " 飞行·跳起攻击"; col = "#bfe8ff"; }
    txt(g, tag.trim(), s.x, by - 8, 11, col, "center", null, 2.5);
  }
  // 宠物：主人颜色的小名牌 + 血条
  for (const pt of G.pets) {
    const o = G.players[pt.owner];
    if (!o || !o.active) continue;
    const s = P(pt.x, pt.y, pt.z + dinoDims(SKINS[pt.sp]).top * petScale(pt) + 10);
    if (!s) continue;
    const bw = 34, bx = s.x - bw / 2, by = s.y;
    g.fillStyle = "#1a0f1f"; rrect(g, bx - 2, by - 2, bw + 4, 8, 3); g.fill();
    g.fillStyle = pt.down > 0 ? "#777" : "#58e06a"; rrect(g, bx, by, Math.max(2, bw * pt.hp / pt.maxhp), 4, 2); g.fill();
    txt(g, o.name + "·" + PET_DEF[pt.sp].name + " Lv" + pt.lvl + (pt.down > 0 ? " 晕倒" : ""), s.x, by - 7, 10, pt.down > 0 ? "#aaa" : o.pal.ui, "center", null, 2.5);
  }
  for (const p of G.players) {
    if (!p.active) continue;
    if (p.dead) {
      const s = P(p.x, p.y, p.z + 62);
      if (!s) continue;
      txt(g, p.name + " 倒下", s.x, s.y, 14, p.pal.ui, "center");
      g.fillStyle = "rgba(0,0,0,.6)"; rrect(g, s.x - 30, s.y + 12, 60, 8, 4); g.fill();
      g.fillStyle = "#7dff7d"; rrect(g, s.x - 29, s.y + 13, 58 * p.revProg, 6, 3); g.fill();
      continue;
    }
    const ptop = dinoDims(playerSkin(p.idx, pTier(p), p.form)).top * pScale(p);
    const s = P(p.x, p.y, p.z + ptop + 16);
    if (!s) continue;
    const bw = 64, bx = s.x - bw / 2, by = s.y, mx = pMaxHp(p);
    g.fillStyle = "#1a0f1f"; rrect(g, bx - 3, by - 3, bw + 6, 16, 6); g.fill();
    g.fillStyle = "#4b1d26"; rrect(g, bx, by, bw, 10, 4); g.fill();
    g.fillStyle = "#ffe9a8"; rrect(g, bx, by, Math.max(2, bw * p.hpGhost / mx), 10, 4); g.fill();
    const fr = p.hp / mx;
    g.fillStyle = fr > 0.3 ? "#58e06a" : "#ff5555"; rrect(g, bx, by, Math.max(2, bw * fr), 10, 4); g.fill();
    g.fillStyle = "rgba(255,255,255,.35)"; g.fillRect(bx + 3, by + 2, Math.max(0, bw * fr - 6), 2);
    const label = p.name + (p.form ? " · " + FORMS[p.form].name : "");
    txt(g, label, s.x, by - 9, 12, p.form ? FORMS[p.form].color : p.pal.ui, "center", null, 3);
    if (p.sprint > 0.5 && Math.hypot(p.vx, p.vy) > RAM_MIN) txt(g, "冲撞！", s.x, by - 24, 12, "#ffd43b", "center", null, 3);
  }
  for (const pk of G.pickups) {
    if (pk.t < 0.3) continue;
    if (pk.kind !== "item" && pk.kind !== "form" && pk.kind !== "xpgem" && pk.kind !== "egg") continue;
    let near = false;
    for (const p of G.players) if (p.active && !p.dead && dist(p.x, p.y, pk.x, pk.y) < 190) near = true;
    if (!near) continue;
    const s = P(pk.x, pk.y, pk.z + 58);
    if (!s) continue;
    if (pk.kind === "item") {
      const it = pk.data;
      txt(g, it.name, s.x, s.y, 14, RARITY[it.rar].color, "center");
      txt(g, it.desc, s.x, s.y + 16, 12, "#fff", "center", null, 3);
    } else if (pk.kind === "form") {
      txt(g, "变身道具 · " + FORMS[pk.data].name + " · 获得" + WEAPON_DEF[FORMS[pk.data].weapon].name, s.x, s.y, 14, FORMS[pk.data].color, "center");
    } else if (pk.kind === "egg") {
      txt(g, "召唤蛋 · " + PET_DEF[pk.data].name, s.x, s.y, 14, "#ffe9a8", "center");
      txt(g, "孵出小恐龙伙伴（最多 3 只）", s.x, s.y + 15, 11, "#fff", "center", null, 3);
    } else txt(g, ["小", "中", "大"][pk.data - 1] + "经验宝石", s.x, s.y, 13, "#ffe14d", "center");
  }
  // 建筑名牌（靠近时显示）
  for (const b of LV.blds) {
    if (b.collapsed) continue;
    let near = false;
    for (const p of G.players) if (p.active && !p.dead && dist(p.x, p.y, b.x, b.y) < 330) near = true;
    if (!near) continue;
    const s = P(b.x, b.y + b.fd / 2, b.gz + b.wallH + 34);
    if (!s) continue;
    const col = b.sign || "#ffeaa0";
    txt(g, b.name + (b.food ? " · 打破有食物" : b.kind === "ruin" ? " · 有宝箱" : " · 可拆除"), s.x, s.y, 14, col, "center");
    g.fillStyle = "rgba(0,0,0,.5)"; rrect(g, s.x - 32, s.y + 11, 64, 6, 3); g.fill();
    g.fillStyle = col; rrect(g, s.x - 31, s.y + 12, 62 * b.alive / b.total, 4, 2); g.fill();
  }
  // 传送门标签
  const PT = LV.portal;
  if (PT && G.phase === "play") {
    const s = P(PT.x, PT.y, PT.gz + 150);
    if (s) {
      if (PT.open) {
        txt(g, "传送门 · 全员站入", s.x, s.y, 16, "#9ff0ff", "center");
        if (G.portalT > 0) { g.fillStyle = "rgba(0,0,0,.55)"; rrect(g, s.x - 50, s.y + 14, 100, 10, 5); g.fill(); g.fillStyle = "#9ff0ff"; rrect(g, s.x - 48, s.y + 16, 96 * clamp(G.portalT / 1.5, 0, 1), 6, 3); g.fill(); }
      } else txt(g, "传送门（未开启）", s.x, s.y, 13, "rgba(160,220,255,.7)", "center", null, 3);
    }
  }
  for (const t of G.texts) {
    const s = P(t.x, t.y, t.z);
    if (!s) continue;
    const k = t.life / t.max, pop = 1 + Math.max(0, (k - 0.8) * 3);
    g.globalAlpha = Math.min(1, k * 2.5);
    txt(g, t.txt, s.x, s.y, t.size * pop, t.col, "center");
  }
  g.globalAlpha = 1;
}

// =====================================================================
//  HUD
// =====================================================================
function drawHUD(g, ui, lw, lh) {
  const act = G.players;
  const hs = Math.min(1, lw / 1240), lwp = lw / hs, lhp = lh / hs;
  const pw = Math.min(318, (lwp - 24) / 4), ph = 118, y0 = lhp - ph - 8, xs = (lwp - pw * 4) / 2;
  const tipY = lh - (ph + 8) * hs - 14;
  UI.hudScale = ui * hs; UI.avatars = [];
  g.save(); g.scale(hs, hs);
  for (let i = 0; i < MAX_PLAYERS; i++) {
    const p = act[i], x = xs + i * pw, w = pw - 8;
    if (!p.active) {
      const nextFree = act.findIndex(q => !q.active) === i;
      if (nextFree) {
        g.globalAlpha = 0.55; g.fillStyle = "rgba(20,18,46,.5)"; rrect(g, x + 2, y0 + 30, w, ph - 40, 12); g.fill();
        g.strokeStyle = PLAYER_PALS[i].ui; g.setLineDash([6, 5]); g.lineWidth = 2; g.stroke(); g.setLineDash([]);
        txt(g, "P" + (i + 1) + " · " + PLAYER_PALS[i].name + "  + 加入", x + w / 2 + 2, y0 + 56, 16, PLAYER_PALS[i].ui, "center");
        txt(g, "按 + 键 / 手柄 Start / 暂停菜单", x + w / 2 + 2, y0 + 80, 12, "#fff", "center", null, 3);
        g.globalAlpha = 1;
      }
      continue;
    }
    drawPlayerPanel(g, p, x + 2, y0, w, ph);
  }
  for (let i = 0; i < MAX_PLAYERS; i++) if (act[i].active && act[i].bagOpen) drawBag(g, act[i], xs + i * pw + 2, y0, pw - 8);
  g.restore();
  // 左上信息：关卡 / 目标进度 / 危险等级
  const mm = Math.floor(G.levelTime / 60), ss = Math.floor(G.levelTime % 60);
  g.fillStyle = "rgba(20,18,46,.62)"; rrect(g, 10, 10, 250, 104, 12); g.fill();
  g.strokeStyle = "rgba(255,255,255,.25)"; g.lineWidth = 2; g.stroke();
  txt(g, "第 " + G.level + " 关 · " + LV.name, 22, 28, 16, ["#9be87a", "#ffd88a", "#bfe8ff", "#ff9a5a"][LV.biome], "left");
  const goalDone = G.levelKills >= G.levelGoal, bossName = SPECIES[bossFor(G.level)].name;
  let goalTxt, goalCol;
  if (!goalDone) { goalTxt = "击败敌人 " + Math.min(G.levelKills, G.levelGoal) + " / " + G.levelGoal + (G.bossLevel ? " → " + bossName : ""); goalCol = "#fff"; }
  else if (G.bossLevel && !G.bossDone) { goalTxt = "击败" + bossName + "！"; goalCol = "#ff8787"; }
  else { goalTxt = "传送门已开启 · 前往下一关"; goalCol = "#9ff0ff"; }
  txt(g, goalTxt, 22, 50, 14, goalCol, "left", null, 3);
  bar(g, 22, 62, 226, 8, goalDone ? 1 : G.levelKills / G.levelGoal, "#2b2a5a", goalDone ? "#9ff0ff" : "#7dff7d", 4);
  txt(g, "危险 Lv." + G.danger + "   击败 " + G.levelKills + "   " + String(mm).padStart(2, "0") + ":" + String(ss).padStart(2, "0"), 22, 84, 13, "#ffb3b3", "left", null, 3);
  txt(g, "建筑 " + LV.blds.filter(b => !b.collapsed).length + "/" + LV.blds.length + " · 拆掉可获宝物", 22, 102, 12, "#ffeaa0", "left", null, 3);
  // 传送门方向指示
  const PT = LV.portal;
  if (PT && PT.open && G.phase === "play") {
    const c = allyCenter();
    if (c) {
      const dx = PT.x - c.x, dy = PT.y - c.y, d = Math.hypot(dx, dy);
      if (d > 500) {
        const a = Math.atan2(dy, dx), cx = lw / 2, cy = lh * 0.5, R = Math.min(lw, lh) * 0.36;
        const ax = cx + Math.cos(a) * R, ay = cy + Math.sin(a) * R * 0.8;
        g.save(); g.translate(ax, ay); g.rotate(a);
        const pu = 0.6 + 0.4 * Math.sin(animT * 6);
        g.fillStyle = "rgba(159,240,255," + pu + ")"; g.strokeStyle = "rgba(10,30,50,.8)"; g.lineWidth = 3;
        g.beginPath(); g.moveTo(22, 0); g.lineTo(-12, -14); g.lineTo(-6, 0); g.lineTo(-12, 14); g.closePath(); g.fill(); g.stroke();
        g.restore();
        txt(g, "传送门 " + Math.round(d / 10) + "m", ax, ay + 26, 13, "#9ff0ff", "center", null, 3);
      }
    }
  }
  // 提示
  let ty = 126;
  for (const t of G.toasts) {
    const a = Math.min(1, t.t * 1.5);
    g.globalAlpha = a; g.fillStyle = "rgba(20,18,46,.6)";
    g.font = "900 14px " + FONT; const tw = g.measureText(t.txt).width + 24;
    rrect(g, 10, ty - 12, tw, 24, 10); g.fill();
    txt(g, t.txt, 22, ty, 14, t.col, "left", null, 3); ty += 30;
  }
  g.globalAlpha = 1;
  // Boss 血条
  if (G.boss && !G.boss.dead) {
    const b = G.boss, bw = Math.min(560, lw - 560), bx = (lw - bw) / 2, by = 18;
    g.fillStyle = "rgba(15,8,20,.8)"; rrect(g, bx - 5, by - 5, bw + 10, 36, 12); g.fill();
    g.fillStyle = "#4b1520"; rrect(g, bx, by, bw, 26, 8); g.fill();
    const gr = g.createLinearGradient(0, by, 0, by + 26); gr.addColorStop(0, b.enraged ? "#ff8a3d" : "#ff6a6a"); gr.addColorStop(1, b.enraged ? "#c2310f" : "#c4202e");
    g.fillStyle = gr; rrect(g, bx, by, Math.max(4, bw * b.hp / b.maxhp), 26, 8); g.fill();
    g.fillStyle = "rgba(255,255,255,.3)"; g.fillRect(bx + 6, by + 4, Math.max(0, bw * b.hp / b.maxhp - 12), 4);
    // 飞行 Boss：提示当前是否可打
    const flyTip = b.state === "rest" ? "  · 落地休息 · 快打它！" : b.fly && b.airMove ? "  · 飞行中 · 跳起攻击" : "";
    txt(g, SPECIES[b.sp].name + "  Lv." + b.lvl + (b.enraged ? "  · 暴怒" : "") + flyTip, lw / 2, by + 14, 16, b.state === "rest" ? "#7dff7d" : "#fff", "center");
  }
  drawRadar(g, lw - 78, 84, 62);
  // 连杀
  if (G.combo.n >= 3) {
    const k = Math.min(1, G.combo.t), s = 26 + Math.min(18, G.combo.n);
    g.globalAlpha = k;
    txt(g, "×" + G.combo.n + " 连杀!", lw - 24, 190, s, "#ffd43b", "right");
    g.globalAlpha = 1;
  }
  // 横幅
  if (G.banner) {
    const b = G.banner, u = 1 - b.t / b.max, a = Math.min(1, b.t * 2, u * 6), sc = 1 + Math.max(0, 0.25 - u * 1.2);
    g.save(); g.globalAlpha = a; g.translate(lw / 2, lh * 0.3); g.scale(sc, sc);
    txt(g, b.txt, 0, 0, 50, b.col, "center", null, 10);
    if (b.sub) txt(g, b.sub, 0, 46, 19, "#fff", "center", null, 5);
    g.restore(); g.globalAlpha = 1;
  }
  if (G.tip > 0) {
    g.globalAlpha = Math.min(1, G.tip);
    txt(g, "冲刺（Shift / RT）高速撞击敌人 · 空中再按跳跃可二段跳 · 背包（U / Back）切换/丢弃装备 · 捡召唤蛋召唤小恐龙 · H 操作说明", lw / 2, tipY, 14, "#fff", "center", null, 4);
    g.globalAlpha = 1;
  }
  if (G.wipeT > 0) {
    g.fillStyle = "rgba(60,0,10,.5)"; g.fillRect(0, 0, lw, lh);
    txt(g, "团灭了…", lw / 2, lh / 2 - 20, 56, "#ff8787", "center", null, 9);
    txt(g, "全员将在 " + Math.ceil(G.wipeT) + " 秒后复活", lw / 2, lh / 2 + 34, 22, "#fff", "center", null, 5);
  }
}
function drawRadar(g, cx, cy, r) {
  g.fillStyle = "rgba(20,18,46,.6)"; g.beginPath(); g.arc(cx, cy, r, 0, TAU); g.fill();
  g.strokeStyle = "rgba(255,255,255,.3)"; g.lineWidth = 2; g.stroke();
  g.strokeStyle = "rgba(255,255,255,.12)"; g.beginPath(); g.arc(cx, cy, r / 2, 0, TAU); g.moveTo(cx - r, cy); g.lineTo(cx + r, cy); g.moveTo(cx, cy - r); g.lineTo(cx, cy + r); g.stroke();
  const R = 1300, k = r / R, c = G.cam;
  const dot = (x, y, col, s, edge, sq) => {
    let dx = (x - c.x) * k, dy = (y - c.y) * k;
    const m = Math.hypot(dx, dy);
    if (m > r - 3) { if (!edge) return; dx *= (r - 3) / m; dy *= (r - 3) / m; }
    g.fillStyle = col;
    if (sq) g.fillRect(cx + dx - s, cy + dy - s, s * 2, s * 2);
    else { g.beginPath(); g.arc(cx + dx, cy + dy, s, 0, TAU); g.fill(); }
  };
  // 场地边界
  g.save(); g.beginPath(); g.arc(cx, cy, r - 1, 0, TAU); g.clip();
  g.strokeStyle = "rgba(255,255,255,.25)"; g.lineWidth = 2; g.beginPath(); g.arc(cx - c.x * k, cy - c.y * k, LV.R * k, 0, TAU); g.stroke();
  g.restore();
  for (const b of LV.blds) if (!b.collapsed) dot(b.x, b.y, b.sign || "#c9c9d6", 2.6, false, true);
  for (const pk of G.pickups) if ((pk.kind === "item" && pk.data.rar >= 2) || pk.kind === "form") dot(pk.x, pk.y, pk.kind === "form" ? FORMS[pk.data].color : RARITY[pk.data.rar].color, 3);
  for (const ch of world.chunks.values()) for (const o of ch.objs) if (o.type === "chest" && !o.dead) dot(o.x, o.y, "#ffd43b", 3.2);
  for (const pk of G.pickups) if (pk.kind === "egg") dot(pk.x, pk.y, "#ffe9a8", 3);
  for (const e of G.enemies) if (!e.dead) dot(e.x, e.y, e === G.boss ? "#ff2a2a" : SPECIES[e.sp].boss ? "#ff7a2a" : e.mech ? "#9ff0ff" : e.elite ? "#ffb02e" : "#ff6b6b", e === G.boss ? 5 : SPECIES[e.sp].boss ? 4 : 2, !!SPECIES[e.sp].boss);
  if (LV.portal) dot(LV.portal.x, LV.portal.y, LV.portal.open ? "#9ff0ff" : "rgba(159,240,255,.4)", LV.portal.open ? 4.5 : 3, true);
  for (const pt of G.pets) { const o = G.players[pt.owner]; if (o && o.active) dot(pt.x, pt.y, pt.down > 0 ? "#777" : o.pal.ui, 1.8); }
  for (const p of G.players) if (p.active) dot(p.x, p.y, p.dead ? "#888" : p.pal.ui, 3.6);
}
function drawPlayerPanel(g, p, x, y, w, h) {
  const pal = p.pal;
  g.fillStyle = "rgba(20,16,44,.78)"; rrect(g, x, y + 12, w, h - 12, 14); g.fill();
  g.strokeStyle = p.form ? FORMS[p.form].color : pal.ui; g.lineWidth = 3; g.stroke();
  // 头像：挖空一块，由 3D 渲染器在此区域绘制实时恐龙头像
  g.save(); rrect(g, x + 8, y + 22, 62, 62, 12); g.clip(); g.clearRect(x + 8, y + 22, 62, 62); g.restore();
  const hsc = UI.hudScale;
  UI.avatars[p.idx] = { x: (x + 8) * hsc, y: (y + 22) * hsc, w: 62 * hsc, h: 62 * hsc };
  g.strokeStyle = "rgba(0,0,0,.4)"; g.lineWidth = 2; rrect(g, x + 8, y + 22, 62, 62, 12); g.stroke();
  const bx = x + 80, bw = Math.max(60, w - 90);
  txt(g, p.name, bx, y + 8 + 14, 17, pal.ui, "left");
  txt(g, "Lv." + p.lvl + " " + TIER_NAMES[pTier(p)], bx + 36, y + 22, 13, "#fff", "left", null, 3.5);
  drawGem(g, x + w - 52, y + 22, 7, animT * 2);
  txt(g, "" + p.gems, x + w - 40, y + 22, 15, "#7dffb0", "left", null, 3.5);
  // 宠物：数量 + 最高等级
  const pets = petsOf(p);
  if (pets.length) {
    const top = pets.reduce((m, pt) => Math.max(m, pt.lvl), 1);
    txt(g, "🦖×" + pets.length + " Lv" + top, x + w - 56, y + 40, 11, pets.some(pt => pt.lvlFlash > 0) ? "#ffe14d" : "#ffe9a8", "right", null, 3);
  }
  if (p.dead) {
    g.fillStyle = "rgba(0,0,0,.55)"; rrect(g, x, y + 12, w, h - 12, 14); g.fill();
    txt(g, "倒下了 · 队友靠近恐龙蛋救援", x + w / 2, y + 52, 15, "#ff9a9a", "center", null, 4);
    g.fillStyle = "rgba(0,0,0,.6)"; rrect(g, x + 20, y + 68, w - 40, 14, 7); g.fill();
    g.fillStyle = "#7dff7d"; rrect(g, x + 22, y + 70, Math.max(0, (w - 44) * p.revProg), 10, 5); g.fill();
    txt(g, "自动复活 " + Math.max(0, Math.ceil(14 - p.deadT)) + "s", x + w / 2, y + 96, 12, "#fff", "center", null, 3);
    return;
  }
  // 厚血条
  const mx = pMaxHp(p), hy = y + 36, hh = 24;
  g.fillStyle = "#12080f"; rrect(g, bx - 3, hy - 3, bw + 6, hh + 6, 10); g.fill();
  g.fillStyle = "#4a1b25"; rrect(g, bx, hy, bw, hh, 8); g.fill();
  g.fillStyle = "#ffeaa0"; rrect(g, bx, hy, Math.max(4, bw * clamp(p.hpGhost / mx, 0, 1)), hh, 8); g.fill();
  const fr = clamp(p.hp / mx, 0, 1);
  const hg = g.createLinearGradient(0, hy, 0, hy + hh);
  if (fr > 0.3) { hg.addColorStop(0, "#ff7e7e"); hg.addColorStop(0.5, "#ee3b4b"); hg.addColorStop(1, "#b81d36"); }
  else { const pu = 0.5 + 0.5 * Math.sin(animT * 10); hg.addColorStop(0, mix("#ff7e7e", "#ffffff", pu * 0.5)); hg.addColorStop(1, "#c4122b"); }
  g.fillStyle = hg; rrect(g, bx, hy, Math.max(6, bw * fr), hh, 8); g.fill();
  g.save(); rrect(g, bx, hy, bw, hh, 8); g.clip();
  g.fillStyle = "rgba(255,255,255,.3)"; g.fillRect(bx + 4, hy + 3, Math.max(0, bw * fr - 8), 4);
  g.fillStyle = "rgba(0,0,0,.22)"; for (let t = 25; t < mx; t += 25) g.fillRect(bx + bw * t / mx - 1, hy, 2, hh);
  if (p.shieldHp > 0) { g.fillStyle = "rgba(255,225,100,.9)"; g.fillRect(bx, hy + hh - 5, bw * clamp(p.shieldHp / mx, 0, 1), 5); }
  g.restore();
  txt(g, Math.ceil(p.hp) + " / " + mx, bx + bw / 2, hy + hh / 2 + 1, 15, "#fff", "center");
  // 经验 + 体力
  const xy = hy + hh + 6;
  const xf = clamp(p.xp / xpNeed(p.lvl), 0, 1);
  const xg = g.createLinearGradient(bx, 0, bx + bw / 2, 0); xg.addColorStop(0, "#5ad1ff"); xg.addColorStop(1, "#b07bff");
  bar(g, bx, xy, bw / 2 - 3, 7, xf, "#2b2a5a", xg, 3);
  const sf = clamp(p.stam / 100, 0, 1);
  bar(g, bx + bw / 2 + 3, xy, bw / 2 - 3, 7, sf, "#1e3a3a", p.exhausted ? "#6b7a8a" : sf < 0.3 ? "#ffb02e" : "#5ef2c0", 3);
  if (p.sprint > 0.2) { g.fillStyle = "rgba(255,255,255," + (0.3 * p.sprint) + ")"; rrect(g, bx + bw / 2 + 3, xy, (bw / 2 - 3) * sf, 7, 3); g.fill(); }
  // 装备槽
  const sy = xy + 12, slots = ["weapon", "helmet", "armor", "charm"], ico = ["武", "盔", "甲", "符"];
  for (let k = 0; k < 4; k++) {
    const sx = bx + k * 28, it = p.eq[slots[k]];
    g.fillStyle = "rgba(0,0,0,.45)"; rrect(g, sx, sy, 25, 25, 6); g.fill();
    if (it) {
      g.strokeStyle = RARITY[it.rar].color; g.lineWidth = 2.5; rrect(g, sx, sy, 25, 25, 6); g.stroke();
      drawItemIcon(g, it, sx + 12.5, sy + 12.5, 22);
    } else {
      g.strokeStyle = "rgba(255,255,255,.25)"; g.lineWidth = 1.5; g.setLineDash([3, 3]); rrect(g, sx, sy, 25, 25, 6); g.stroke(); g.setLineDash([]);
      txt(g, k === 0 ? "牙" : ico[k], sx + 12.5, sy + 13, 12, "rgba(255,255,255,.35)", "center", null, 0);
    }
  }
  // 背包按钮
  const bgx = bx + 4 * 28 + 2;
  g.fillStyle = p.bagOpen ? "rgba(255,225,120,.3)" : "rgba(0,0,0,.45)"; rrect(g, bgx, sy, 34, 25, 6); g.fill();
  g.strokeStyle = p.bag.length >= BAG_CAP ? "#ff8787" : p.bagOpen ? "#ffe066" : "rgba(255,255,255,.3)"; g.lineWidth = 1.5; rrect(g, bgx, sy, 34, 25, 6); g.stroke();
  txt(g, "包", bgx + 9, sy + 12.5, 12, "#ffeaa0", "center", null, 0);
  txt(g, p.bag.length + "/" + BAG_CAP, bgx + 24, sy + 12.5, 10, p.bag.length >= BAG_CAP ? "#ff8787" : "#fff", "center", null, 2);
  // 咆哮能量 / 翻滚冷却 / 变身计时
  const rx = bgx + 40, rw = Math.max(20, bx + bw - rx);
  const rf = p.roarMeter / 100;
  bar(g, rx, sy + 2, rw, 9, rf, "#3a2a14", rf >= 1 ? mix("#ffb02e", "#ffffff", 0.5 + 0.5 * Math.sin(animT * 12)) : "#ff9f1c", 4);
  txt(g, rf >= 1 ? "咆哮!" : "咆哮", rx + rw / 2, sy + 6.5, 9, "#fff", "center", null, 2.5);
  const dr = clamp(1 - p.dashCD / 0.8, 0, 1);
  bar(g, rx, sy + 15, rw, 5, dr, "rgba(0,0,0,.5)", dr >= 1 ? "#6ee7ff" : "#3b7a8a", 2.5);
  if (p.form) {
    const F = FORMS[p.form], ff = clamp(p.formT / F.dur, 0, 1);
    bar(g, x + 8, y + 86, 62, 6, ff, "rgba(0,0,0,.6)", F.color, 3);
    txt(g, WEAPON_DEF[F.weapon].name.slice(0, 3) + " " + Math.ceil(p.formT) + "s", x + 39, y + 100, 11, F.color, "center", null, 3);
  }
  // 增益图标
  let bxx = bx;
  for (const k of Object.keys(BUFFS)) {
    if (p.buffs[k] <= 0) continue;
    drawBuffOrb(g, k, bxx + 8, y + 4, 9);
    g.strokeStyle = "#fff"; g.lineWidth = 2; g.beginPath(); g.arc(bxx + 8, y + 4, 12, -Math.PI / 2, -Math.PI / 2 + TAU * clamp(p.buffs[k] / 14, 0, 1)); g.stroke();
    bxx += 28;
  }
}

/** 背包面板：画在玩家面板上方 */
function drawBag(g, p, x, y, w) {
  const cols = 5, cell = 44, gap = 6, gw = cols * cell + (cols - 1) * gap, pw2 = Math.max(w, gw + 28);
  const px = clamp(x + w / 2 - pw2 / 2, 6, 1240 - pw2), ph2 = 2 * cell + gap + 118, py = y - ph2 - 6;
  g.fillStyle = "rgba(14,12,36,.92)"; rrect(g, px, py, pw2, ph2, 14); g.fill();
  g.strokeStyle = p.pal.ui; g.lineWidth = 3; g.stroke();
  txt(g, p.name + " 的背包  " + p.bag.length + "/" + BAG_CAP, px + 14, py + 18, 15, p.pal.ui, "left");
  txt(g, "移动选择 · 攻击/跳跃 装备 · 咆哮键 吃掉(经验) · 翻滚键 丢弃 · 背包键/Back 关闭", px + pw2 - 12, py + 18, 10, "#cfd8ff", "right", null, 2.5);
  const gx0 = px + (pw2 - gw) / 2, gy0 = py + 34;
  for (let i = 0; i < BAG_CAP; i++) {
    const c = i % cols, r = Math.floor(i / cols), sx = gx0 + c * (cell + gap), sy = gy0 + r * (cell + gap), it = p.bag[i];
    g.fillStyle = "rgba(0,0,0,.5)"; rrect(g, sx, sy, cell, cell, 8); g.fill();
    if (it) {
      g.strokeStyle = RARITY[it.rar].color; g.lineWidth = 2; rrect(g, sx, sy, cell, cell, 8); g.stroke();
      drawItemIcon(g, it, sx + cell / 2, sy + cell / 2, 34);
      const cur = p.eq[it.slot];
      if (cur && it.score > cur.score) txt(g, "↑", sx + cell - 8, sy + 9, 13, "#7dff7d", "center", null, 2.5);
    } else { g.strokeStyle = "rgba(255,255,255,.15)"; g.lineWidth = 1.5; g.setLineDash([3, 3]); rrect(g, sx, sy, cell, cell, 8); g.stroke(); g.setLineDash([]); }
    if (i === p.bagSel && p.bag.length) { g.strokeStyle = "#ffe066"; g.lineWidth = 3; rrect(g, sx - 3, sy - 3, cell + 6, cell + 6, 10); g.stroke(); }
  }
  const iy = gy0 + 2 * cell + gap + 10;
  const it = p.bag[p.bagSel];
  if (it) {
    txt(g, it.name, px + 14, iy + 8, 15, RARITY[it.rar].color, "left");
    txt(g, it.desc + "  (Lv." + it.ilvl + ")", px + 14, iy + 28, 13, "#fff", "left", null, 3);
    const cur = p.eq[it.slot];
    txt(g, cur ? "当前：" + cur.name + " · " + cur.desc : "当前：空", px + 14, iy + 48, 12, cur && cur.score > it.score ? "#ff9a9a" : "#9be87a", "left", null, 3);
    txt(g, cur && cur.score > it.score ? "比当前装备弱" : "装备后更强 ↑", px + pw2 - 14, iy + 48, 12, cur && cur.score > it.score ? "#ff9a9a" : "#7dff7d", "right", null, 3);
  } else txt(g, "背包是空的 · 捡到的装备会自动放进来", px + pw2 / 2, iy + 24, 13, "#cfd8ff", "center", null, 3);
}

function drawHelp(g, lw, lh) {
  g.fillStyle = "rgba(10,8,30,.85)"; g.fillRect(0, 0, lw, lh);
  const bw = Math.min(1040, lw - 40), bx = (lw - bw) / 2, by = Math.max(14, (lh - 600) / 2);
  txt(g, "操作说明", lw / 2, by + 20, 32, "#ffd43b", "center");
  const cw = bw / 4;
  for (let i = 0; i < 4; i++) {
    const x = bx + i * cw, m = KEYMAPS[i], pal = PLAYER_PALS[i];
    g.fillStyle = "rgba(255,255,255,.07)"; rrect(g, x + 4, by + 48, cw - 8, 236, 12); g.fill();
    g.strokeStyle = pal.ui; g.lineWidth = 2.5; g.stroke();
    txt(g, "P" + (i + 1) + " · " + pal.name + " · " + m.name, x + cw / 2, by + 68, 15, pal.ui, "center");
    const lines = m.hint.split("·").map(s => s.trim());
    lines.forEach((l, k) => txt(g, l, x + cw / 2, by + 96 + k * 26, 13, "#fff", "center", null, 3));
  }
  const lines = [
    "Xbox 手柄：左摇杆 移动 · 右摇杆 瞄准 · RT 冲刺（线性，越按越快）· A 跳（空中再按二段跳）· B/LT 翻滚 · X/RB 攻击 · Y/LB 咆哮 · Back 背包 · Start 暂停/加入",
    "撞击：冲刺到高速后撞上敌人会造成伤害并撞飞对方；冲刺撞墙/箱子也能撞坏。连续攻击第三下是重击（仰头蓄力猛咬 / 回旋斩），暴击时会仰头怒吼",
    "关卡：击败规定数量的敌人后 Boss 登场，击败 Boss 开启传送门，全员站入进入下一关；每关都有 Boss（暴龙王 → 风神翼龙 → 阿根廷龙 → 机甲暴龙轮换）；进度自动保存，主菜单可选关",
    "风神翼龙在空中盘旋放风刃、俯冲、尖啸召唤翼龙：跳起来或用远程武器打它，攻击几次后它会落地震击并休息，这时是输出的最佳时机",
    "背包容量 10：更强的装备自动穿上（旧的进背包），打开背包可切换 / 吃掉 / 丢弃；机械/变异道具变身后获得加特林 / 马克沁，按住攻击扫射，形态可带入下一关",
    "小恐龙伙伴：捡到召唤蛋可孵出小恐龙（最多 3 只），它们会自动打怪、吃经验升级、晕倒后会归队；翼龙在空中飞，要跳起来打，它累了会落地休息",
    "建筑都能拆（店铺掉食物、拆到一半会坍塌掉宝物）；巨兽（阿根廷龙 / 机甲恐龙）踩踏范围极大，看准红色预警躲开；高处台地要跳上去，岩浆会烫人",
  ];
  lines.forEach((l, k) => txt(g, l, lw / 2, by + 310 + k * 25, 12.5, "#ffeaa0", "center", null, 3.5));
  txt(g, "按 H / Esc / 手柄 B 关闭", lw / 2, by + 498, 16, "#fff", "center");
}

// =====================================================================
//  菜单（3D 展示台由 render.js 绘制，这里只画文字与可点击区域）
// =====================================================================
/** 关卡预览图缓存：每帧最多生成一张，避免卡顿 */
const _lvPrev = new Map();
let _lvPrevBudget = 0;
function levelPreview(n) {
  let c = _lvPrev.get(n);
  if (c || _lvPrevBudget <= 0) return c || null;
  _lvPrevBudget--;
  c = document.createElement("canvas"); c.width = 128; c.height = 76;
  const g = c.getContext("2d");
  withLevelPreview(n, () => {
    const R = LV.R, W = c.width, H = c.height, sc = (H / 2 - 3) / (R + 40), cx = W / 2, cy = H / 2;
    // 地形：按像素采样高度 / 群系
    const img = g.createImageData(W, H), d = img.data;
    for (let py = 0; py < H; py++) for (let px = 0; px < W; px++) {
      const wx = (px - cx) / sc, wy = (py - cy) / sc, i = (py * W + px) * 4;
      let r = 14, gg = 16, b = 34;
      if (Math.hypot(wx, wy) <= R + 36) {
        const h = terrainH(wx, wy), T = TERRAIN[biomeAt(wx, wy)];
        const col = hexToRgb(h >= 120 ? T.side2 : T.top[Math.floor(hash2(px, py, 3) * 4)]);
        const sh = h >= 120 ? 0.55 : 0.78 + Math.min(0.3, h / 84 * 0.3);
        r = col[0] * sh; gg = col[1] * sh; b = col[2] * sh;
      }
      d[i] = r; d[i + 1] = gg; d[i + 2] = b; d[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    // 水池 / 岩浆 / 冰面 / 营地 / 宝箱
    for (const ch of world.chunks.values()) for (const o of ch.objs) {
      const ox = cx + o.x * sc, oy = cy + o.y * sc;
      if (o.flat && o.pr) { g.fillStyle = o.type === "pond" ? "#2f8fe0" : o.type === "lava" ? "#ff6a1f" : "#bfe6ff"; g.beginPath(); g.arc(ox, oy, Math.max(1.2, o.pr * sc), 0, TAU); g.fill(); }
      else if (o.type === "bonfire" && o.camp) { g.fillStyle = "#ffb02e"; g.fillRect(ox - 1.5, oy - 1.5, 3, 3); }
      else if (o.type === "chest") { g.fillStyle = "#ffd43b"; g.fillRect(ox - 1, oy - 1, 2, 2); }
    }
    // 建筑
    for (const b of LV.blds) { g.fillStyle = b.sign || (b.kind === "tower" ? "#5b5f6e" : b.kind === "ruin" ? "#b8a98a" : "#c9ccd4"); g.fillRect(cx + (b.x - b.fw / 2) * sc, cy + (b.y - b.fd / 2) * sc, Math.max(2, b.fw * sc), Math.max(2, b.fd * sc)); }
    // 传送门 / 出生点 / 边界
    if (LV.portal) { const px = cx + LV.portal.x * sc, py = cy + LV.portal.y * sc; g.fillStyle = "#9ff0ff"; g.beginPath(); g.arc(px, py, 3, 0, TAU); g.fill(); g.strokeStyle = "rgba(159,240,255,.6)"; g.lineWidth = 1; g.beginPath(); g.arc(px, py, 5.5, 0, TAU); g.stroke(); }
    g.fillStyle = "#fff"; g.beginPath(); g.arc(cx, cy, 2.5, 0, TAU); g.fill();
    g.strokeStyle = "rgba(255,255,255,.35)"; g.lineWidth = 1; g.beginPath(); g.arc(cx, cy, R * sc, 0, TAU); g.stroke();
  });
  _lvPrev.set(n, c);
  return c;
}
/** 关卡选择条：已解锁关卡 + 一张锁定的下一关，带预览地图 */
function drawLevelSelect(g, lw, lh) {
  _lvPrevBudget = 1;
  const maxL = SAVE.unlocked, total = maxL + 1;
  const cw = 128, chh = 112, gap = 10, maxShow = Math.max(3, Math.min(7, Math.floor((lw - 40) / (cw + gap))));
  const show = Math.min(maxShow, total);
  const first = clamp(G.selLevel - Math.floor(show / 2), 1, Math.max(1, total - show + 1));
  const stripW = show * (cw + gap) - gap, sx0 = lw / 2 - stripW / 2, sy0 = lh * 0.6;
  txt(g, "选择关卡  ← →   ·   已解锁 " + maxL + " 关 · 进度自动保存", lw / 2, sy0 - 14, 13, "#ffeaa0", "center", null, 3.5);
  if (first > 1) txt(g, "◀", sx0 - 16, sy0 + chh / 2, 18, "#fff", "center", null, 3);
  if (first + show - 1 < total) txt(g, "▶", sx0 + stripW + 16, sy0 + chh / 2, 18, "#fff", "center", null, 3);
  for (let k = 0; k < show; k++) {
    const n = first + k, x = sx0 + k * (cw + gap), y = sy0, locked = n > maxL, sel = n === G.selLevel;
    UI.rects.push({ x, y, w: cw, h: chh, level: n, locked });
    g.fillStyle = sel ? "rgba(255,255,255,.14)" : "rgba(10,8,30,.6)"; rrect(g, x, y, cw, chh, 10); g.fill();
    g.strokeStyle = locked ? "rgba(255,255,255,.2)" : sel ? "#7dff7d" : "rgba(255,255,255,.35)"; g.lineWidth = sel ? 3 : 1.5; g.stroke();
    const pv = locked ? null : levelPreview(n), pw = cw - 8, ph = Math.round(76 * pw / 128);
    g.save(); rrect(g, x + 4, y + 4, pw, ph, 6); g.clip();
    if (pv) g.drawImage(pv, x + 4, y + 4, pw, ph);
    else { g.fillStyle = "#101428"; g.fillRect(x + 4, y + 4, pw, ph); txt(g, locked ? "🔒" : "…", x + cw / 2, y + 4 + ph / 2, locked ? 26 : 20, "rgba(255,255,255,.5)", "center", null, 0); }
    g.restore();
    // 每关都有 Boss：标注该关的 Boss 名
    txt(g, "第 " + n + " 关", x + cw / 2, y + ph + 18, 14, locked ? "rgba(255,255,255,.4)" : sel ? "#7dff7d" : "#fff", "center", null, 3);
    txt(g, locked ? "通关上一关解锁" : BIOME_NAMES[LEVEL_BIOMES[(n - 1) % 4]] + " · " + SPECIES[bossFor(n)].name, x + cw / 2, y + ph + 32, 10, locked ? "rgba(255,255,255,.35)" : "#ff8787", "center", null, 2.5);
  }
}
function drawMenu(g, lw, lh, dt) {
  const t = animT;
  let gr = g.createLinearGradient(0, 0, 0, lh * 0.42);
  gr.addColorStop(0, "rgba(10,8,30,.78)"); gr.addColorStop(1, "rgba(10,8,30,0)");
  g.fillStyle = gr; g.fillRect(0, 0, lw, lh * 0.42);
  gr = g.createLinearGradient(0, lh * 0.66, 0, lh);
  gr.addColorStop(0, "rgba(10,8,30,0)"); gr.addColorStop(1, "rgba(10,8,30,.85)");
  g.fillStyle = gr; g.fillRect(0, lh * 0.66, lw, lh * 0.34);
  const title = "恐龙地下城";
  g.save(); g.translate(lw / 2, lh * 0.16);
  g.font = "900 78px " + FONT;
  let tw = 0; const cwid = []; for (const ch of title) { const m = g.measureText(ch).width + 6; cwid.push(m); tw += m; }
  let cx = -tw / 2;
  const cols = ["#ff6b6b", "#ffb02e", "#ffe14d", "#7dff7d", "#4dd4ff"];
  [...title].forEach((ch, i) => {
    const yy = Math.sin(t * 3 + i * 0.7) * 6;
    txt(g, ch, cx + cwid[i] / 2, yy, 78, cols[i % cols.length], "center", "#2a1250", 14);
    cx += cwid[i];
  });
  txt(g, "D I N O   D U N G E O N S  ·  关 卡 闯 关 版", 0, 62, 20, "#ffffff", "center", "#2a1250", 6);
  g.restore();
  const n = G.selCount, P = HUD.project;
  UI.rects = [];
  for (let i = 0; i < 4; i++) {
    const on = i < n, s = P ? P(SHOW_X[i], 0, 0) : null, sTop = P ? P(SHOW_X[i], 0, 120) : null;
    if (!s || !sTop) continue;
    const slotW = 140, rx = s.x - slotW / 2, ry = sTop.y - 24, rh = s.y + 54 - ry;
    UI.rects.push({ x: rx, y: ry, w: slotW, h: rh, i });
    g.fillStyle = on ? "rgba(255,255,255,.07)" : "rgba(255,255,255,.03)"; rrect(g, rx, ry, slotW, rh, 16); g.fill();
    g.strokeStyle = on ? PLAYER_PALS[i].ui : "rgba(255,255,255,.2)"; g.lineWidth = on ? 2.5 : 2; if (!on) g.setLineDash([8, 6]); g.stroke(); g.setLineDash([]);
    txt(g, on ? "P" + (i + 1) + " " + PLAYER_PALS[i].name : "+", s.x, sTop.y - 4, on ? 18 : 32, on ? PLAYER_PALS[i].ui : "rgba(255,255,255,.45)", "center");
    if (on) {
      const m = KEYMAPS[i], pad = connectedPads()[i];
      txt(g, m.name, s.x, s.y + 22, 14, "#fff", "center", null, 4);
      txt(g, pad ? "🎮 手柄已连接" : "键盘 / 手柄", s.x, s.y + 42, 12, pad ? "#7dff7d" : "#cfd8ff", "center", null, 3.5);
    }
  }
  drawLevelSelect(g, lw, lh);
  const pulse = 0.5 + 0.5 * Math.sin(t * 4);
  const btnW = 400, btnH = 52, bx = lw / 2 - btnW / 2, by = lh * 0.8;
  UI.rects.push({ x: bx, y: by, w: btnW, h: btnH, start: true });
  g.fillStyle = mix("#3ec45a", "#8dff8a", pulse * 0.35); rrect(g, bx, by, btnW, btnH, 16); g.fill();
  g.strokeStyle = "#145a26"; g.lineWidth = 4; g.stroke();
  txt(g, (G.selLevel > 1 ? "继续闯关 · 第 " + G.selLevel + " 关" : "开始闯关 · 第 1 关") + "  (Enter / 手柄 A)", lw / 2, by + btnH / 2 + 1, 21, "#fff", "center", "#145a26", 6);
  txt(g, "↑↓ 或 1-4 选择玩家数 · ←→ 选择关卡 · 也可点击恐龙 / 关卡卡片 · 游戏中按暂停随时增减玩家 · H 查看操作", lw / 2, by + btnH + 24, 14, "#ffeaa0", "center", null, 4);
  const pads = connectedPads().length;
  txt(g, pads ? "检测到 " + pads + " 个手柄 · Xbox 手柄即插即用，Start 随时加入 · RT 冲刺" : "未检测到手柄 · 连接 Xbox 手柄后按任意键激活", lw / 2, by + btnH + 46, 13, pads ? "#7dff7d" : "#9aa5ff", "center", null, 4);
}
function drawPause(g, lw, lh) {
  g.fillStyle = "rgba(10,8,30,.66)"; g.fillRect(0, 0, lw, lh);
  const items = pauseItems();
  G.pauseSel = clamp(G.pauseSel, 0, items.length - 1);
  const bw = 440, ih = 44, bh = 110 + items.length * ih, bx = lw / 2 - bw / 2, by = lh / 2 - bh / 2;
  g.fillStyle = "rgba(20,16,44,.9)"; rrect(g, bx, by, bw, bh, 18); g.fill();
  g.strokeStyle = "rgba(255,255,255,.3)"; g.lineWidth = 2; g.stroke();
  txt(g, "暂停", lw / 2, by + 34, 40, "#fff", "center", null, 8);
  txt(g, "第 " + G.level + " 关 · ↑↓ / 摇杆选择 · Enter / A 确认 · Esc / B 继续", lw / 2, by + 68, 13, "#cfd8ff", "center", null, 3);
  UI.pauseRects = [];
  items.forEach((it, i) => {
    const y = by + 92 + i * ih, sel = i === G.pauseSel;
    UI.pauseRects.push({ x: bx + 20, y: y, w: bw - 40, h: ih - 6, i });
    g.fillStyle = sel ? "rgba(255,255,255,.16)" : "rgba(255,255,255,.05)"; rrect(g, bx + 20, y, bw - 40, ih - 6, 10); g.fill();
    if (sel) { g.strokeStyle = it.col || "#fff"; g.lineWidth = 2.5; g.stroke(); txt(g, "▶", bx + 36, y + (ih - 6) / 2, 14, it.col || "#fff", "center", null, 3); }
    txt(g, it.t, bx + 56, y + (ih - 6) / 2, 17, it.col || "#fff", "left", null, 4);
  });
}
/** 关卡结算 */
function drawClear(g, lw, lh) {
  const S = G.clearStats;
  if (!S) return;
  const k = Math.min(1, G.clearT * 2);
  g.fillStyle = "rgba(10,8,30," + (0.6 * k) + ")"; g.fillRect(0, 0, lw, lh);
  const bw = Math.min(640, lw - 40), bh = 300 + S.players.length * 34, bx = lw / 2 - bw / 2, by = lh / 2 - bh / 2;
  g.save(); g.globalAlpha = k; g.translate(0, (1 - k) * -30);
  g.fillStyle = "rgba(20,16,44,.92)"; rrect(g, bx, by, bw, bh, 20); g.fill();
  g.strokeStyle = "#9ff0ff"; g.lineWidth = 3; g.stroke();
  txt(g, "第 " + S.level + " 关 通关！", lw / 2, by + 46, 46, "#7dff7d", "center", null, 9);
  const mm = Math.floor(S.time / 60), ss = Math.floor(S.time % 60);
  txt(g, "击败 " + S.kills + " 只敌人 · 用时 " + String(mm).padStart(2, "0") + ":" + String(ss).padStart(2, "0") + " · 累计拆楼 " + G.run.blds + " · 累计装备 " + G.run.items, lw / 2, by + 90, 16, "#ffeaa0", "center", null, 4);
  S.players.forEach((p, i) => {
    const y = by + 130 + i * 34;
    g.fillStyle = "rgba(255,255,255,.06)"; rrect(g, bx + 30, y - 14, bw - 60, 30, 8); g.fill();
    txt(g, p.name + " · " + p.pal.name, bx + 44, y, 16, p.pal.ui, "left");
    txt(g, "Lv." + p.lvl + " " + TIER_NAMES[Math.min(3, Math.floor((p.lvl - 1) / 5))], bx + bw / 2 - 20, y, 15, "#fff", "left", null, 3.5);
    txt(g, "击杀 " + p.kills + "   宝石 " + p.gems + (p.pets ? "   🦖" + p.pets : ""), bx + bw - 44, y, 15, "#7dffb0", "right", null, 3.5);
  });
  const ny = by + bh - 70;
  const nb = S.level + 1;
  txt(g, "下一关：第 " + nb + " 关 · " + BIOME_NAMES[LEVEL_BIOMES[(nb - 1) % 4]] + (nb % 3 === 0 ? " · Boss：" + SPECIES[bossFor(nb)].name : "") + " · 进度已保存", lw / 2, ny, 17, "#9ff0ff", "center", null, 4);
  const pu = 0.6 + 0.4 * Math.sin(animT * 5);
  txt(g, "Enter / 手柄 A / 点击 继续  (" + Math.max(0, Math.ceil(10 - G.clearT)) + "s 后自动)", lw / 2, ny + 34, 15, "rgba(255,255,255," + pu + ")", "center", null, 3.5);
  g.restore();
}
