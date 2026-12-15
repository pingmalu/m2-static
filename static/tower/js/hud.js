"use strict";
// =====================================================================
//  要塞守卫 —— 界面与输入：商店 / 信息面板 / 菜单 / 图鉴 / 主循环
// =====================================================================

const $ = id => document.getElementById(id);

const HUD = {
  cat: CATS[0],
  lastInfoKey: "",
  bannerTimer: 0,

  init() {
    this.buildMenu();
    this.buildTabs();
    this.buildShop();
    this.buildSpells();
    this.buildCodex();
    this.bindEvents();
    this.resize();
    window.addEventListener("resize", () => this.resize());
  },

  // ---------- 主菜单 ----------
  buildMenu() {
    // 五大地貌点缀色与路线标签（参考烬望台）
    const mapLook = {
      canyon: { accent: "#e8b04a", no: "01", tag: "暮色隘口 · 单线迂回" },
      spiral: { accent: "#88c8ff", no: "02", tag: "月下雪原 · 螺旋回廊" },
      twin:   { accent: "#ff7a42", no: "03", tag: "熔岩裂谷 · 双路夹击" },
      fen:    { accent: "#7be888", no: "04", tag: "萤火沼泽 · 交错古道" },
      dunes:  { accent: "#f0c27b", no: "05", tag: "落日台地 · 砂岩长廊" },
    };
    const diffTone = ["easy", "hard", "hell"];
    const diffRank = ["I", "II", "III"];
    const diffBlurb = ["稳健开局", "高压试炼", "极限生存"];
    const maps = $("mapList");
    maps.innerHTML = "";
    MAPS.forEach((m, i) => {
      const look = mapLook[m.id] || { accent: "#e8b04a", no: "0" + (i + 1), tag: "战线" };
      const el = document.createElement("button");
      el.className = "mapBtn" + (i === G.mapIdx ? " on" : "");
      el.style.setProperty("--accent", look.accent);
      el.innerHTML = `<span class="thumb"><canvas class="mapThumb" width="168" height="98"></canvas><span class="scan" aria-hidden="true"></span><span class="no">BIOME ${look.no}</span><span class="pick"></span></span><span class="mapName"><b>${m.name}</b><small>${m.en}</small></span><span class="mapTag">${look.tag}</span><p>${m.desc}</p>`;
      el.onclick = () => { G.mapIdx = i; [...maps.children].forEach((c, k) => c.classList.toggle("on", k === i)); sfx("ui"); };
      maps.appendChild(el);
      drawMapThumb(el.querySelector("canvas"), m);
    });
    const diffs = $("diffList");
    diffs.innerHTML = "";
    DIFFS.forEach((d, i) => {
      const el = document.createElement("button");
      el.className = "diffBtn " + diffTone[i] + (i === G.diffIdx ? " on" : "");
      el.innerHTML = `<span class="diffRank">${diffRank[i]}</span><span class="diffBody"><b>${d.name}<em>${d.en}</em></b><small>${diffBlurb[i]}</small><span class="diffStat">生命 ×${d.hp} · ${d.gold} 金 · ${d.lives} 命</span></span><span class="threat" aria-hidden="true"><i></i><i></i><i></i></span>`;
      el.onclick = () => { G.diffIdx = i; [...diffs.children].forEach((c, k) => c.classList.toggle("on", k === i)); sfx("ui"); };
      diffs.appendChild(el);
    });
    $("bestWave").textContent = G.best ? "最佳纪录\n第 " + G.best + " 波" : "";
    $("menuStats").textContent = `${MAPS.length} 大地貌 · ${TOWERS.length} 种炮塔 · ${ENEMIES.length} 种敌人 · 秘术与圣物`;
  },

  // ---------- 指挥官秘术栏 ----------
  buildSpells() {
    const list = $("spellList");
    if (!list) return;
    list.innerHTML = "";
    const icons = { meteor: "☄️", frostnova: "❄️", overdrive: "🔥", tempest: "⚡" };
    SPELLS.forEach(sp => {
      const btn = document.createElement("button");
      btn.className = "spBtn";
      btn.dataset.id = sp.id;
      btn.style.setProperty("--sc", sp.color);
      btn.innerHTML = `<span class="spKey">${sp.key}</span><span class="spIco">${icons[sp.id] || "✨"}</span><span class="spName">${sp.name}</span><span class="spCost">${sp.cost}</span><span class="spCd"></span>`;
      btn.onclick = () => { ensureAudio(); selectSpell(sp.id); this.refreshSpells(); };
      btn.onmouseenter = ev => this.showTip(`<b>${sp.name} <em>${sp.en} [${sp.key}]</em></b><i>消耗 ${sp.cost} 烬能 · 冷却 ${sp.cd}s</i><p>${sp.desc}</p>`, ev);
      btn.onmousemove = ev => this.moveTip(ev);
      btn.onmouseleave = () => this.hideTip();
      list.appendChild(btn);
    });
  },
  refreshSpells() {
    const bar = $("spellBar");
    if (!bar) return;
    bar.style.display = G.scene === "play" ? "flex" : "none";
    if (G.scene !== "play") return;
    const fill = $("emberFill"), val = $("emberVal");
    if (fill) fill.style.width = clamp(G.ember / G.maxEmber * 100, 0, 100).toFixed(1) + "%";
    if (val) val.textContent = Math.floor(G.ember) + "/" + G.maxEmber;
    const list = $("spellList");
    if (!list) return;
    for (const btn of list.children) {
      const sp = spellById(btn.dataset.id);
      const cd = G.spellCd[sp.id] || 0;
      const poor = G.ember < sp.cost;
      btn.classList.toggle("on", G.spellMode === sp.id || (sp.id === "overdrive" && G.overdrive > 0));
      btn.classList.toggle("poor", poor && cd <= 0);
      btn.classList.toggle("cooling", cd > 0);
      const cdEl = btn.querySelector(".spCd");
      if (cdEl) cdEl.textContent = cd > 0 ? Math.ceil(cd) + "s" : "";
    }
  },
  refreshComboAndRelics() {
    const ch = $("comboHud");
    if (ch) {
      if (G.scene === "play" && G.combo >= 3) {
        ch.style.display = "flex";
        const tier = G.combo >= 50 ? "+35% 金" : G.combo >= 25 ? "+20% 金" : G.combo >= 10 ? "+10% 金" : "蓄势中";
        $("comboNum").textContent = G.combo + " 连击";
        $("comboTier").textContent = tier;
        const maxT = hasRelic("war_cadence") ? 6.0 : 4.0;
        $("comboFill").style.width = clamp(G.comboT / maxT * 100, 0, 100).toFixed(1) + "%";
      } else {
        ch.style.display = "none";
      }
    }
    const rb = $("relicBar");
    if (rb) {
      const key = G.relics.join(",");
      if (rb.dataset.key !== key) {
        rb.dataset.key = key;
        rb.innerHTML = "";
        for (const id of G.relics) {
          const r = RELICS.find(x => x.id === id);
          if (!r) continue;
          const el = document.createElement("span");
          el.className = "relicPill";
          el.style.setProperty("--rc", r.color);
          el.innerHTML = `<span>${r.icon}</span><b>${r.name}</b>`;
          el.onmouseenter = ev => this.showTip(`<b>${r.icon} ${r.name} <em>${r.en}</em></b><i>圣物祝福</i><p>${r.desc}</p>`, ev);
          el.onmousemove = ev => this.moveTip(ev);
          el.onmouseleave = () => this.hideTip();
          rb.appendChild(el);
        }
      }
      rb.style.display = G.scene === "play" && G.relics.length ? "flex" : "none";
    }
  },
  showRelicModal(choices) {
    const box = $("relicChoices");
    if (!box) return;
    box.innerHTML = "";
    choices.forEach((r, idx) => {
      const card = document.createElement("button");
      card.className = "relicCard";
      card.style.setProperty("--rc", r.color);
      card.innerHTML = `<span class="rcKey">${idx + 1}</span><span class="rcIco">${r.icon}</span><b>${r.name}</b><em>${r.en}</em><p>${r.desc}</p>`;
      card.onclick = () => { pickRelic(r.id); this.refreshComboAndRelics(); this.refreshInfo(true); };
      box.appendChild(card);
    });
    this.showOverlay("relicModal");
  },
  hideRelicModal() {
    this.showOverlay(null);
  },

  // ---------- 商店 ----------
  buildTabs() {
    const tabs = $("tabs");
    tabs.innerHTML = "";
    CATS.forEach(c => {
      const b = document.createElement("button");
      b.textContent = c; b.dataset.cat = c;
      b.className = c === this.cat ? "on" : "";
      b.onclick = () => this.setCat(c);
      tabs.appendChild(b);
    });
  },
  setCat(c) {
    this.cat = c;
    [...$("tabs").children].forEach(b => b.classList.toggle("on", b.dataset.cat === c));
    [...$("shop").children].forEach(el => (el.style.display = el.dataset.cat === c ? "" : "none"));
    sfx("ui");
  },
  buildShop() {
    const shop = $("shop");
    shop.innerHTML = "";
    const idxInCat = {};
    TOWERS.forEach(def => {
      idxInCat[def.cat] = (idxInCat[def.cat] || 0) + 1;
      const el = document.createElement("div");
      el.className = "card"; el.dataset.id = def.id; el.dataset.cat = def.cat;
      el.style.display = def.cat === this.cat ? "" : "none";
      el.appendChild(R.makeIcon("tower", def, 44));
      el.insertAdjacentHTML("beforeend", `<span class="key">${idxInCat[def.cat]}</span><b>${def.name}</b><i>${def.cost}</i>`);
      el.onclick = () => this.selectBuild(def.id);
      el.onmouseenter = ev => this.showTip(towerTipHtml(def), ev);
      el.onmousemove = ev => this.moveTip(ev);
      el.onmouseleave = () => this.hideTip();
      shop.appendChild(el);
    });
  },
  selectBuild(id) {
    if (G.scene !== "play") return;
    ensureAudio();
    G.spellMode = null;
    if (G.build === id) { G.build = null; } else { G.build = id; G.sel = null; }
    sfx("ui");
    this.refreshShop(true);
    this.refreshInfo(true);
    this.refreshSpells();
  },
  refreshShop(force) {
    const cards = $("shop").children;
    for (const el of cards) {
      const def = DEF_BY_ID[el.dataset.id];
      const poor = G.gold < def.cost;
      if (force || el._poor !== poor) { el.classList.toggle("poor", poor); el._poor = poor; }
      const on = G.build === def.id;
      if (force || el._on !== on) { el.classList.toggle("on", on); el._on = on; }
    }
  },

  // ---------- 信息面板 ----------
  refreshInfo(force) {
    const t = G.sel;
    const key = t ? t.id + ":" + t.level + ":" + t.mode + ":" + Math.round(G.gold / 10) + ":" + t.souls + ":" + t.kills + ":" + t.buff.range + t.buff.rate + t.buff.dmg : G.build ? "b:" + G.build : "none";
    if (!force && key === this.lastInfoKey) return;
    this.lastInfoKey = key;
    const box = $("info");
    if (t) {
      const s = statsOf(t), d = t.def, up = upgradeCost(t);
      const buffs = [];
      if (t.buff.range) buffs.push("射程+" + Math.round(t.buff.range * 100) + "%");
      if (t.buff.rate) buffs.push("攻速+" + Math.round(t.buff.rate * 100) + "%");
      if (t.buff.dmg) buffs.push("伤害+" + Math.round(t.buff.dmg * 100) + "%");
      box.innerHTML = `
        <div class="ihead"><b>${d.name}</b><em>${d.en} · Lv${t.level}</em></div>
        <p class="idesc">${d.desc}</p>
        <div class="irows">${statRows(d, s, t)}</div>
        ${buffs.length ? `<p class="ibuff">光环：${buffs.join(" · ")}</p>` : ""}
        <p class="imeta">击杀 ${t.kills} · 总伤害 ${fmtNum(t.dmgDone)}</p>
        <div class="ibtns">
          <button id="btnMode" ${d.proj === "none" || d.forceMode || ["curse", "gravity", "chrono", "quake", "storm", "pulse", "drone"].includes(d.proj) ? "disabled" : ""}>目标：${TARGET_NAMES[t.mode]} <kbd>T</kbd></button>
          <button id="btnUp" class="primary" ${t.level >= 4 ? "disabled" : G.gold < up ? "class=poor" : ""}>${t.level >= 4 ? "已满级" : "升级 " + up + " 金"} <kbd>U</kbd></button>
          <button id="btnSell" class="danger">出售 +${sellValue(t)} <kbd>X</kbd></button>
        </div>`;
      $("btnMode").onclick = () => { cycleMode(t); this.refreshInfo(true); };
      $("btnUp").onclick = () => { upgradeTower(t); this.refreshInfo(true); };
      $("btnSell").onclick = () => { sellTower(t); this.refreshInfo(true); };
    } else if (G.build) {
      const d = DEF_BY_ID[G.build];
      box.innerHTML = `<div class="ihead"><b>${d.name}</b><em>${d.en} · ${d.cost} 金</em></div><p class="idesc">${d.desc}</p>
        <div class="irows">${statRows(d, statsOf({ def: d, level: 1, buff: { range: 0, rate: 0, dmg: 0 }, souls: 0 }))}</div>
        <p class="imeta">在空地上点击放置 · 右键 / Esc 取消</p>`;
    } else {
      box.innerHTML = `<div class="ihead"><b>要塞守卫 · 烬望版</b><em>Fortress Defense</em></div>
        <p class="idesc">在左侧地图空地建造炮塔，收集战场鎏金晶核，施放烽火秘术，每 5 波自选圣物祝福，每 10 波迎战 Boss。</p>
        <p class="imeta">秘术：<kbd>Q</kbd> 陨星 · <kbd>E</kbd> 霜狱 · <kbd>R</kbd> 鼓舞 · <kbd>F</kbd> 金雨<br>战术：<kbd>Shift+点击</kbd>/<kbd>G</kbd> 集火 · <kbd>C</kbd> AI代打 · <kbd>V</kbd> 移轴景深<br>操作：<kbd>1-9</kbd> 选塔 · <kbd>Tab</kbd> 切类 · <kbd>U</kbd> 升级 · <kbd>X</kbd> 出售 · <kbd>WASD</kbd> 漫游 · <kbd>H</kbd> 归位</p>`;
    }
  },

  // ---------- 顶栏 ----------
  refreshTop() {
    $("gold").textContent = Math.floor(G.gold);
    $("lives").textContent = G.lives;
    $("wave").textContent = G.wave;
    $("enemies").textContent = G.enemies.length + (G.spawnsLeft ? "+" + G.spawnsLeft : "");
    const b = $("btnWave");
    if (G.waveActive) { b.textContent = "第 " + G.wave + " 波进行中"; b.disabled = true; }
    else if (G.wave === 0) { b.textContent = "开始第 1 波"; b.disabled = false; }
    else { b.textContent = "下一波 (" + Math.ceil(G.countdown) + "s) +" + Math.floor(G.countdown * 2.5) + "金"; b.disabled = false; }
    $("btnPause").textContent = G.paused ? "▶" : "⏸";
    $("btnPause").classList.toggle("on", G.paused);
    const bAi = $("btnAI"); if (bAi) { bAi.classList.toggle("on", G.aiMode); bAi.textContent = G.aiMode ? "AI 接管中" : "AI 代打"; }
    const bDof = $("btnDof"); if (bDof) bDof.classList.toggle("on", G.dof);
    [...$("speedSeg").children].forEach(x => x.classList.toggle("on", +x.dataset.speed === G.speed));
    // 下一波预览
    const pv = $("wavePreview");
    const nw = G.nextWave;
    if (nw && !G.waveActive) {
      const key = "w" + nw.num;
      if (pv.dataset.key !== key) {
        pv.dataset.key = key;
        pv.innerHTML = `<span class="pvt">下一波 #${nw.num}</span>`;
        for (const g of nw.groups) {
          const d = ENEMY_BY_ID[g.id];
          const el = document.createElement("span");
          el.className = "pvi" + (d.boss ? " boss" : "");
          el.appendChild(R.makeIcon("enemy", d, 28));
          el.insertAdjacentHTML("beforeend", `<i>×${g.n}</i>`);
          el.title = d.name + "：" + d.desc;
          pv.appendChild(el);
        }
      }
      pv.style.display = "";
    } else pv.style.display = "none";
  },

  banner(txt, color) {
    const b = $("banner");
    b.textContent = txt; b.style.color = color || "#fff";
    b.classList.remove("show"); void b.offsetWidth; b.classList.add("show");
  },

  // ---------- 提示 ----------
  showTip(html, ev) { const t = $("tip"); t.innerHTML = html; t.style.display = "block"; this.moveTip(ev); },
  moveTip(ev) {
    const t = $("tip"); const r = t.getBoundingClientRect();
    let x = ev.clientX - r.width - 14, y = ev.clientY + 12;
    if (x < 8) x = ev.clientX + 14;
    if (y + r.height > window.innerHeight - 8) y = window.innerHeight - r.height - 8;
    t.style.left = x + "px"; t.style.top = y + "px";
  },
  hideTip() { $("tip").style.display = "none"; },

  // ---------- 图鉴 ----------
  buildCodex() {
    const tw = $("codexTowers"); tw.innerHTML = "";
    TOWERS.forEach(d => {
      const el = document.createElement("div"); el.className = "cx";
      el.appendChild(R.makeIcon("tower", d, 40));
      el.insertAdjacentHTML("beforeend", `<div><b>${d.name} <em>${d.en}</em> <i>${d.cost} 金 · ${d.cat}</i></b><p>${d.desc}</p></div>`);
      tw.appendChild(el);
    });
  },
  refreshCodexEnemies() {
    const en = $("codexEnemies"); en.innerHTML = "";
    ENEMIES.forEach(d => {
      const seen = G.seen.has(d.id);
      const el = document.createElement("div"); el.className = "cx" + (d.boss ? " boss" : "") + (seen ? "" : " unk");
      el.appendChild(R.makeIcon("enemy", d, 40));
      const tags = [];
      if (d.flying) tags.push("飞行"); if (d.undead) tags.push("亡灵"); if (d.mech) tags.push("机械"); if (d.boss) tags.push("BOSS");
      if (d.immune) for (const k in d.immune) tags.push("免疫" + DTYPE_NAME[k]);
      if (d.resist) for (const k in d.resist) tags.push((d.resist[k] >= 1 ? "免疫" : "抗") + DTYPE_NAME[k]);
      el.insertAdjacentHTML("beforeend", seen
        ? `<div><b>${d.name} <em>${d.en}</em></b><i>生命 ${d.hp} · 速度 ${d.speed} · 护甲 ${d.armor} · 赏金 ${d.reward}${tags.length ? " · " + tags.join(" ") : ""}</i><p>${d.desc}</p></div>`
        : `<div><b>？？？</b><i>尚未遭遇${d.boss ? " · BOSS" : ""}</i><p>首次出现：第 ${d.minWave >= 999 ? "?" : d.minWave} 波</p></div>`);
      en.appendChild(el);
    });
  },

  // ---------- 事件 ----------
  bindEvents() {
    $("btnStart").onclick = () => { ensureAudio(); startGame(G.mapIdx, G.diffIdx); };
    $("btnRestart").onclick = () => { ensureAudio(); startGame(G.mapIdx, G.diffIdx); };
    $("btnToMenu").onclick = () => { G.scene = "menu"; this.showOverlay("menu"); this.buildMenu(); };
    $("btnMenu").onclick = () => { if (G.scene === "play") { G.paused = true; this.showOverlay("pause"); } };
    $("btnResume").onclick = () => { G.paused = false; this.showOverlay(null); };
    $("btnQuit").onclick = () => { G.scene = "menu"; G.paused = false; this.showOverlay("menu"); this.buildMenu(); };
    $("btnCodex").onclick = () => { this.refreshCodexEnemies(); this.showOverlay("codex"); if (G.scene === "play") G.paused = true; };
    $("btnCodexMenu").onclick = () => { this.refreshCodexEnemies(); this.showOverlay("codex"); };
    $("btnCloseCodex").onclick = () => { this.showOverlay(G.scene === "menu" ? "menu" : null); };
    [...$("codexTabs").children].forEach(b => b.onclick = () => {
      [...$("codexTabs").children].forEach(x => x.classList.toggle("on", x === b));
      $("codexTowers").style.display = b.dataset.k === "towers" ? "" : "none";
      $("codexEnemies").style.display = b.dataset.k === "enemies" ? "" : "none";
    });
    $("btnWave").onclick = () => { ensureAudio(); callWaveEarly(); };
    $("btnPause").onclick = () => { G.paused = !G.paused; sfx("ui"); };
    $("btnMute").onclick = () => { ensureAudio(); $("btnMute").textContent = toggleMute() ? "🔇" : "🔊"; };
    if ($("btnAI")) $("btnAI").onclick = () => { ensureAudio(); G.aiMode = !G.aiMode; sfx("ui"); this.banner(G.aiMode ? "AI 指挥官已接管战局" : "已切换为手动指挥", "#e8b04a"); this.refreshTop(); };
    if ($("btnDof")) $("btnDof").onclick = () => { G.dof = !G.dof; sfx("ui"); this.banner(G.dof ? "移轴微缩景深：开启" : "移轴微缩景深：关闭", "#ffe2a0"); this.refreshTop(); };
    if ($("btnHome")) $("btnHome").onclick = () => { R.resetCam(); sfx("ui"); };
    [...$("speedSeg").children].forEach(b => b.onclick = () => { G.speed = +b.dataset.speed; sfx("ui"); });

    const stage = $("stage");
    stage.addEventListener("mousemove", ev => { G.hover = this.cellAt(ev); G.hoverWorld = R.pickWorld(ev.clientX, ev.clientY); });
    stage.addEventListener("mouseleave", () => { G.hover = null; G.hoverWorld = null; });
    // 右键：未拖拽旋转视角时取消秘术 / 建造 / 选中
    stage.addEventListener("contextmenu", ev => { ev.preventDefault(); if (window.__camDragMoved && window.__camDragMoved() > 4) return; G.spellMode = null; G.build = null; G.sel = null; this.refreshShop(true); this.refreshInfo(true); this.refreshSpells(); });
    stage.addEventListener("mousedown", ev => {
      if (ev.button !== 0 || G.scene !== "play") return;
      ensureAudio();
      const world = R.pickWorld(ev.clientX, ev.clientY);
      if (G.spellMode && world) {
        if (castSpell(G.spellMode, world.x, world.y)) this.refreshSpells();
        return;
      }
      if (ev.shiftKey && !G.build && world) {
        if (markEnemyAt(world.x, world.y)) return;
      }
      const cell = this.cellAt(ev);
      if (!cell) return;
      if (G.build) {
        if (placeTower(G.build, cell.c, cell.r)) { if (!ev.shiftKey) G.build = null; }
      } else {
        G.sel = towerAt(cell.c, cell.r);
        if (G.sel) sfx("ui");
      }
      this.refreshShop(true); this.refreshInfo(true);
    });
    // 触摸：点按等同左键
    stage.addEventListener("touchstart", ev => {
      const t = ev.changedTouches[0];
      G.hover = this.cellAt(t);
      G.hoverWorld = R.pickWorld(t.clientX, t.clientY);
      stage.dispatchEvent(new MouseEvent("mousedown", { button: 0, clientX: t.clientX, clientY: t.clientY }));
      ev.preventDefault();
    }, { passive: false });

    window.addEventListener("keydown", ev => {
      if (ev.target.tagName === "INPUT") return;
      const k = ev.code;
      // 圣物三选一期间支持 1/2/3 快选
      if (G.pendingRelics && G.pendingRelics.length) {
        if (/^Digit[1-3]$/.test(k)) {
          const r = G.pendingRelics[+k.slice(5) - 1];
          if (r) { pickRelic(r.id); this.refreshComboAndRelics(); this.refreshInfo(true); }
        }
        return;
      }
      if (k === "Escape") { if (G.spellMode || G.build || G.sel) { G.spellMode = null; G.build = null; G.sel = null; this.refreshShop(true); this.refreshInfo(true); this.refreshSpells(); } else if (G.scene === "play") { G.paused = !G.paused; this.showOverlay(G.paused ? "pause" : null); } return; }
      if (G.scene !== "play") return;
      if (k === "Space") { ev.preventDefault(); G.paused = !G.paused; return; }
      if (k === "KeyN") { callWaveEarly(); return; }
      if (k === "Minus" || k === "NumpadSubtract") { G.speed = Math.max(1, G.speed - 1); return; }
      if (k === "Equal" || k === "NumpadAdd") { G.speed = Math.min(3, G.speed + 1); return; }
      if (k === "KeyM") { ensureAudio(); $("btnMute").textContent = toggleMute() ? "🔇" : "🔊"; return; }
      if (k === "KeyC") { ensureAudio(); G.aiMode = !G.aiMode; sfx("ui"); this.banner(G.aiMode ? "AI 指挥官已接管战局" : "已切换为手动指挥", "#e8b04a"); this.refreshTop(); return; }
      if (k === "KeyV") { G.dof = !G.dof; sfx("ui"); this.banner(G.dof ? "移轴微缩景深：开启" : "移轴微缩景深：关闭", "#ffe2a0"); this.refreshTop(); return; }
      if (k === "KeyH") { R.resetCam(); sfx("ui"); return; }
      if (k === "KeyQ") { ensureAudio(); selectSpell("meteor"); this.refreshSpells(); return; }
      if (k === "KeyE") { ensureAudio(); selectSpell("frostnova"); this.refreshSpells(); return; }
      if (k === "KeyR") { ensureAudio(); selectSpell("overdrive"); this.refreshSpells(); return; }
      if (k === "KeyF") { ensureAudio(); selectSpell("tempest"); this.refreshSpells(); return; }
      if (k === "KeyG" && G.hoverWorld) { markEnemyAt(G.hoverWorld.x, G.hoverWorld.y); return; }
      if (k === "Tab") { ev.preventDefault(); this.setCat(CATS[(CATS.indexOf(this.cat) + (ev.shiftKey ? CATS.length - 1 : 1)) % CATS.length]); return; }
      if (k === "KeyU" && G.sel) { upgradeTower(G.sel); this.refreshInfo(true); return; }
      if (k === "KeyX" && G.sel) { sellTower(G.sel); this.refreshInfo(true); return; }
      if (k === "KeyT" && G.sel) { cycleMode(G.sel); this.refreshInfo(true); return; }
      if (/^Digit[1-9]$/.test(k)) {
        const n = +k.slice(5) - 1;
        const list = TOWERS.filter(t => t.cat === this.cat);
        if (list[n]) this.selectBuild(list[n].id);
      }
    });
  },
  /** 屏幕坐标 → 网格（由 3D 渲染层做射线拾取） */
  cellAt(ev) { return R.pickCell(ev.clientX, ev.clientY); },
  resize() { R.resize(); },
  showOverlay(name) {
    ["menu", "over", "codex", "pause", "relicModal"].forEach(n => { const el = $(n); if (el) el.classList.toggle("hide", n !== name); });
  },
  onStart() {
    R.resetCam();
    this.showOverlay(null);
    this.refreshShop(true); this.refreshInfo(true); this.refreshTop(); this.refreshSpells(); this.refreshComboAndRelics();
    this.banner(G.map.name + " · " + G.diff.name, "#ffe2a0");
    this.resize();
  },
  onOver() {
    $("overWave").textContent = G.wave;
    $("overStats").textContent = `击杀 ${G.kills} · 最高连击 ${G.maxCombo} · 得分 ${G.score} · 炮塔 ${G.towers.length} 座 · ${G.map.name}`;
    $("overBest").textContent = G.wave >= G.best && G.wave > 0 ? "新纪录！" : "最佳纪录：第 " + G.best + " 波";
    this.showOverlay("over");
  },
};

function statRows(d, s, t) {
  const rows = [];
  if (d.dmg) rows.push(["伤害", Math.round(s.dmg) + (d.proj === "beam" ? "/秒" : "") + " <small>" + DTYPE_NAME[d.dtype] + "</small>"]);
  if (d.range && d.range < 50) rows.push(["射程", (s.range / CELL).toFixed(1) + " 格" + (d.minRange ? "（最小 " + d.minRange + "）" : "")]);
  else if (d.range >= 50) rows.push(["射程", "全图"]);
  if (d.rate && d.proj !== "beam" && d.proj !== "cone" && d.proj !== "gravity") rows.push([d.proj === "chrono" ? "冷却" : "攻速", d.proj === "chrono" ? (1 / s.rate).toFixed(1) + " 秒" : s.rate.toFixed(2) + " /秒"]);
  if (s.splash) rows.push(["溅射", (s.splash / CELL).toFixed(1) + " 格"]);
  if (s.pierce) rows.push(["贯穿", s.pierce >= 99 ? "无限" : s.pierce + " 名"]);
  if (s.chain) rows.push(["连锁", s.chain + " 个目标"]);
  if (s.pellets) rows.push(["弹丸", s.pellets + " 枚"]);
  if (s.split) rows.push(["分裂", s.split + " 道"]);
  if (s.slow) rows.push(["减速", Math.round(s.slow.f * 100) + "% / " + s.slow.t.toFixed(1) + "s"]);
  if (s.burn) rows.push(["灼烧", Math.round(s.burn.dps) + "/秒 × " + s.burn.t + "s"]);
  if (s.poison) rows.push(["中毒", Math.round(s.poison.dps) + "/秒 × " + s.poison.t + "s，破甲 " + s.poison.armor]);
  if (s.stun) rows.push(["眩晕", s.stun.toFixed(2) + " 秒"]);
  if (s.knock) rows.push(["击退", s.knock.toFixed(1) + " 格"]);
  if (s.pull) rows.push(["牵引", s.pull.toFixed(1) + " 格/秒"]);
  if (s.freeze) rows.push(["冻结", s.freeze.toFixed(1) + " 秒"]);
  if (s.curse) rows.push(["易伤", "+" + Math.round(s.curse * 100) + "%"]);
  if (s.income) rows.push(["产出", s.income + " 金/波"]);
  if (s.aura) for (const k in s.aura) rows.push(["光环", { range: "射程", rate: "攻速", dmg: "伤害" }[k] + " +" + Math.round(s.aura[k] * 100) + "%"]);
  if (s.crit) rows.push(["暴击", Math.round(s.crit * 100) + "% × " + s.critMul]);
  if (s.execute) rows.push(["处决", "< " + Math.round(s.execute * 100) + "% 生命"]);
  if (d.drones) rows.push(["无人机", (t ? t.drones.length : d.drones) + " 架"]);
  if (d.soul) rows.push(["灵魂", (t ? t.souls : 0) + " / 150"]);
  if (d.rampMax) rows.push(["蓄力", "最高 ×" + d.rampMax]);
  if (d.air === false) rows.push(["对空", "<span class=no>不可</span>"]);
  if (d.mechMul) rows.push(["对机械", "×" + d.mechMul]);
  if (d.undeadMul) rows.push(["对亡灵", "×" + d.undeadMul]);
  return rows.map(([k, v]) => `<span class="k">${k}</span><span class="v">${v}</span>`).join("");
}
function towerTipHtml(d) {
  const s = statsOf({ def: d, level: 1, buff: { range: 0, rate: 0, dmg: 0 }, souls: 0 });
  return `<b>${d.name} <em>${d.en}</em></b><i>${d.cost} 金 · ${d.cat}</i><p>${d.desc}</p><div class="irows">${statRows(d, s)}</div>`;
}
/** 主菜单地图缩略图：棋盘草地、双层路线、出生点与要塞 */
function drawMapThumb(c, m) {
  const g = c.getContext("2d"), sx = c.width / COLS, sy = c.height / ROWS;
  g.fillStyle = m.theme.grass; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = m.theme.grass2;
  for (let r = 0; r < ROWS; r++) for (let cc = 0; cc < COLS; cc++) if ((cc + r) & 1) g.fillRect(cc * sx, r * sy, sx + 0.5, sy + 0.5);
  const strokePath = (w, color) => {
    g.strokeStyle = color; g.lineWidth = w; g.lineCap = "square"; g.lineJoin = "miter";
    for (const wps of m.paths) {
      g.beginPath();
      wps.forEach(([cc, rr], i) => (i ? g.lineTo((cc + 0.5) * sx, (rr + 0.5) * sy) : g.moveTo((cc + 0.5) * sx, (rr + 0.5) * sy)));
      g.stroke();
    }
  };
  strokePath(sx * 1.45, m.theme.path2);
  strokePath(sx * 0.72, m.theme.path);
  for (const wps of m.paths) {
    const [cc, rr] = wps[0], x = (cc + 0.5) * sx, y = (rr + 0.5) * sy;
    g.fillStyle = "#d1b3ff"; g.beginPath(); g.arc(x, y, 4.2, 0, TAU); g.fill();
    g.strokeStyle = "#7a4fd0"; g.lineWidth = 1.5; g.stroke();
  }
  const [ec, er] = m.paths[0][m.paths[0].length - 1];
  const bx = (ec + 0.5) * sx, by = (er + 0.5) * sy;
  g.fillStyle = "#ffe082"; g.fillRect(bx - 4.5, by - 4.5, 9, 9);
  g.fillStyle = "#f5c542"; g.fillRect(bx - 2.2, by - 2.2, 4.4, 4.4);
}

// ---------------------------------------------------------------------
//  逻辑帧（由 render.js 的主循环每帧调用）
// ---------------------------------------------------------------------
let hudAcc = 0;
function gameTick(dtRaw) {
  dtRaw = Math.min(0.05, dtRaw);
  if (G.scene === "play" && !G.paused) {
    const step = dtRaw / 2;
    for (let i = 0; i < G.speed * 2; i++) { update(step); if (G.scene !== "play") break; }
  } else updateFx(dtRaw);
  hudAcc += dtRaw;
  if (hudAcc > 0.1) { hudAcc = 0; if (G.scene === "play") { HUD.refreshTop(); HUD.refreshShop(false); HUD.refreshInfo(false); HUD.refreshSpells(); HUD.refreshComboAndRelics(); } }
}

/** 由 render.js（three.js 就绪后）调用 */
function bootTD() {
  HUD.init();
  HUD.showOverlay("menu");
  window.__tower = G;
  const ld = document.getElementById("loading");
  if (ld) ld.classList.add("hide");
}
