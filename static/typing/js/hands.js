"use strict";
// =====================================================================
//  拼音冲刺 · 键盘（SVG 整键盘）
//    · 完整键盘：数字行 / Tab / Caps / Shift / Ctrl / Alt / Space，深色键帽 + 浅色字符
//    · 家位键（ASDF JKL;）带小凸点标记
//    · 目标键为顶层克隆高亮（绿色键帽 + 深色字母），不破坏原键节点顺序
//    · 右上角徽章提示该用哪只手 / 哪根手指（不再绘制手部图形）
// =====================================================================

const keyEls = new Map();
const $h = id => document.getElementById(id);

const KB = { U: 44, ROW_H: 34, GAP: 6, TOP: 36 };
const ACTIVE = "#7be06a";

/** 键盘行定义：[标签, 宽度(单位)] */
const KB_ROWS = [
  [["`", 1], ["1", 1], ["2", 1], ["3", 1], ["4", 1], ["5", 1], ["6", 1], ["7", 1], ["8", 1], ["9", 1], ["0", 1], ["-", 1], ["=", 1], ["←", 2]],
  [["Tab", 2], ["Q", 1], ["W", 1], ["E", 1], ["R", 1], ["T", 1], ["Y", 1], ["U", 1], ["I", 1], ["O", 1], ["P", 1], ["[", 1], ["]", 1], ["\\", 1]],
  [["Caps", 1.75], ["A", 1], ["S", 1], ["D", 1], ["F", 1], ["G", 1], ["H", 1], ["J", 1], ["K", 1], ["L", 1], [";", 1], ["'", 1], ["Enter", 2.25]],
  [["Shift", 2.25], ["Z", 1], ["X", 1], ["C", 1], ["V", 1], ["B", 1], ["N", 1], ["M", 1], [",", 1], [".", 1], ["/", 1], ["Shift", 2.75]],
  [["Ctrl", 2], ["Alt", 1.5], ["", 8], ["Alt", 1.5], ["Ctrl", 2]],
];
const MOD_LABEL = { "←": "←", Tab: "Tab", Caps: "Caps", Enter: "Enter", Shift: "Shift", Ctrl: "Ctrl", Alt: "Alt" };

function buildKeyboard(onKey) {
  const svg = $h("handSvg");
  const NS = "http://www.w3.org/2000/svg";
  const mk = (tag, attrs, parent) => {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    (parent || svg).appendChild(e);
    return e;
  };
  const defs = mk("defs", {});
  const filter = mk("filter", { id: "fglow", x: "-90%", y: "-90%", width: "280%", height: "280%" }, defs);
  mk("feGaussianBlur", { stdDeviation: "3.5", result: "b" }, filter);
  const fm = mk("feMerge", {}, filter);
  mk("feMergeNode", { in: "b" }, fm);
  mk("feMergeNode", { in: "SourceGraphic" }, fm);

  // ---------- 键盘：每个键打包成 <g>（键帽 + 文字 + 凸点）----------
  const kbGroup = mk("g", { id: "kbKeys" });
  KB_ROWS.forEach((row, ri) => {
    let x = 0;
    const y = KB.TOP + ri * (KB.ROW_H + KB.GAP);
    for (const [label, units] of row) {
      const w = units * KB.U;
      const isLetter = /^[A-Za-z;']$/.test(label) || [";", "'"].includes(label);
      const home = ["A", "S", "D", "F", "J", "K", "L", ";"].includes(label);
      const key = label ? label.toLowerCase() : "";
      const g = mk("g", {}, kbGroup);
      const rect = mk("rect", {
        x, y, width: w - 4, height: KB.ROW_H, rx: 7,
        fill: "#252b39", stroke: "#39415a", "stroke-width": "1",
      }, g);
      if (isLetter) {
        rect.style.cursor = "pointer";
        rect.addEventListener("pointerdown", () => { ensureAudio(); onKey(key); });
      }
      let notch = null;
      if (isLetter) {
        const lbl = mk("text", {
          x: x + (w - 4) / 2, y: y + KB.ROW_H / 2, "text-anchor": "middle", "dominant-baseline": "central",
          fill: "#c8d2e8", "font-size": 13, "font-weight": "600", "font-family": "var(--mono), monospace",
          "pointer-events": "none", "user-select": "none",
        }, g);
        lbl.textContent = label.toUpperCase();
        if (home) {
          notch = mk("rect", {
            x: x + (w - 4) / 2 - 5, y: y + KB.ROW_H - 7, width: 10, height: 2.4, rx: 1.2,
            fill: "#5f6a86", "pointer-events": "none",
          }, g);
        }
        keyEls.set(key, { x, y, w: w - 4, h: KB.ROW_H, cx: x + (w - 4) / 2, cy: y + KB.ROW_H / 2, rect, text: lbl, notch, home, state: "idle" });
      } else if (label) {
        const fs = units > 3 ? 10 : 11;
        const lbl = mk("text", {
          x: x + (w - 4) / 2, y: y + KB.ROW_H / 2, "text-anchor": "middle", "dominant-baseline": "central",
          fill: "#8a93aa", "font-size": fs, "font-weight": "500", "font-family": "var(--mono), monospace",
          "pointer-events": "none", "user-select": "none",
        }, g);
        lbl.textContent = MOD_LABEL[label] || label.toUpperCase();
      }
      x += w;
    }
  });

  // ---------- 目标键高亮：顶层克隆体（不移动原键，文字顺序永远稳定）----------
  const hl = mk("g", { id: "keyHl", opacity: "0", "pointer-events": "none" });
  mk("rect", { x: 0, y: 0, width: 0, height: 0, rx: 7, fill: ACTIVE, stroke: "#c8ffb4",
    "stroke-width": "2", filter: "url(#fglow)" }, hl);
  mk("text", { x: 0, y: 0, "text-anchor": "middle", "dominant-baseline": "central",
    fill: "#08160b", "font-size": 13, "font-weight": "600", "font-family": "var(--mono), monospace" }, hl);
  mk("rect", { x: 0, y: 0, width: 10, height: 2.4, rx: 1.2, fill: "#0d3a1c", opacity: "0" }, hl);
  return { hl, hlRect: hl.children[0], hlText: hl.children[1], hlNotch: hl.children[2] };
}

let HL = null;   // { hl, hlRect, hlText, hlNotch }

// ---------- 键盘状态 ----------
function paintKey(k, state) {
  k.rect.setAttribute("fill", state === "wrong" ? "#ff6b85" : state === "press" ? "#b9ff9d" : "#252b39");
  k.rect.setAttribute("stroke", state === "wrong" ? "#ffd0d8" : "#39415a");
  k.text.setAttribute("fill", "#c8d2e8");
  if (k.notch) k.notch.setAttribute("fill", "#5f6a86");
}
/** 用顶层克隆体高亮目标键，并在徽章里提示该用的手 / 手指 */
function highlightKey(rec, ch) {
  if (!HL || !rec || !ch) { if (HL) HL.hl.setAttribute("opacity", "0"); return; }
  HL.hl.setAttribute("opacity", "1");
  HL.hlRect.setAttribute("x", rec.x);
  HL.hlRect.setAttribute("y", rec.y);
  HL.hlRect.setAttribute("width", rec.w);
  HL.hlRect.setAttribute("height", rec.h);
  HL.hlText.setAttribute("x", rec.cx);
  HL.hlText.setAttribute("y", rec.cy);
  HL.hlText.textContent = ch.toUpperCase();
  HL.hlNotch.setAttribute("x", rec.cx - 5);
  HL.hlNotch.setAttribute("y", rec.y + rec.h - 7);
  HL.hlNotch.setAttribute("opacity", rec.home ? "1" : "0");

  const badge = $h("fingerBadge");
  if (badge) {
    const f = FINGER[ch], col = HAND_COLOR[f[0]];
    badge.style.borderColor = col + "88";
    badge.style.boxShadow = `0 0 20px ${col}33`;
    const bh = badge.querySelector(".fb-hand");
    if (bh) { bh.textContent = HAND_NAME[f[0]]; bh.style.background = col; }
    const bn = badge.querySelector(".fb-name");
    if (bn) bn.textContent = FINGER_SHORT[f];
    const bk = badge.querySelector(".fb-key");
    if (bk) { bk.textContent = ch.toUpperCase(); bk.style.background = col; bk.style.boxShadow = `0 0 14px ${col}`; }
  }
}

function setNextKey(ch) {
  for (const [, rec] of keyEls) paintKey(rec, "idle");
  highlightKey(ch ? keyEls.get(ch) : null, ch);
}
function popKey(ch, ok) {
  const rec = keyEls.get(ch);
  if (!rec) return;
  rec.rect.setAttribute("fill", ok ? "#b9ff9d" : "#ff6b85");
  rec.text.setAttribute("fill", ok ? "#08160b" : "#08160b");
  setTimeout(() => { rec.rect.setAttribute("fill", "#252b39"); rec.text.setAttribute("fill", "#c8d2e8"); }, 120);
}
function keyCenter(ch) {
  const rec = keyEls.get(ch), svg = $h("handSvg");
  if (!rec || !svg) return [innerWidth / 2, innerHeight - 90];
  const r = svg.getBoundingClientRect(), vb = svg.viewBox.baseVal;
  const sx = vb.width ? r.width / vb.width : 1, sy = vb.height ? r.height / vb.height : 1;
  return [r.left + (rec.cx - vb.x) * sx, r.top + (rec.cy - vb.y) * sy];
}

/** 初始化入口（由 game.js 调用） */
function initKeyboard(onKey) { HL = buildKeyboard(onKey); }
