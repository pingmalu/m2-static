/* 4-Player Same-Screen Gamepad & Smart Menu Driver for Frostline Zero (/whiteout).
 * Features:
 *  - Up to 4 gamepads (P1..P4) with instant Drop-In (press A/Start) & Drop-Out (hold Back+Start 0.6s or unplug)
 *  - Optional "Keyboard+Mouse P1 + Gamepad P2..P4" mode toggle
 *  - Directional focus in menus and camp, LT hold to deploy, inventory shortcuts
 *  - Virtual cursor with drag-and-drop & wheel scrolling
 *  - Per-controller dual-rumble haptic feedback
 */
(function (root) {
  'use strict';

  const DEADZONE_L = 0.16;
  const DEADZONE_R = 0.18;
  const BTN_COUNT = 16;
  const KEY_R = 18;
  const KEY_RETURN = 39;
  const KEY_ESCAPE = 48;
  const DEPLOY_HOLD = 0.6;

  const SLOT_COLORS = ['#E8BC76', '#66E2B8', '#6EC6FF', '#FF8C74'];

  function applyStick(rx, ry, dz) {
    const x = Number.isFinite(rx) ? rx : 0;
    const y = Number.isFinite(ry) ? ry : 0;
    const mag = Math.hypot(x, y);
    if (mag <= dz) return [0, 0];
    const norm = Math.min(1, (mag - dz) / (1 - dz));
    const curved = norm * norm * 0.35 + norm * 0.65;
    const s = curved / mag;
    return [x * s, y * s];
  }

  function listGamepads() {
    const out = [];
    try {
      if (!navigator.getGamepads) return out;
      const pads = navigator.getGamepads();
      if (!pads) return out;
      for (let i = 0; i < pads.length; i++) {
        const p = pads[i];
        if (p && p.connected) out.push(p);
      }
      out.sort((a, b) => (a.mapping === 'standard' ? 0 : 1) - (b.mapping === 'standard' ? 0 : 1) || a.index - b.index);
    } catch (_) {}
    return out;
  }

  function shortPadName(id) {
    return String(id || 'Gamepad').replace(/\s*\(.*?\)\s*/g, '').trim().slice(0, 18) || '标准手柄';
  }

  function makeEmptySlot(slotNum) {
    return {
      slot: slotNum,
      color: SLOT_COLORS[slotNum - 1],
      joined: slotNum === 1,
      padIndex: null,
      name: '',
      active: false,
      lx: 0, ly: 0, rx: 0, ry: 0, lt: 0, rt: 0,
      btns: new Array(BTN_COUNT).fill(false),
      prevBtns: new Array(BTN_COUNT).fill(false),
      pressed: new Array(BTN_COUNT).fill(false),
      released: new Array(BTN_COUNT).fill(false),
      leaveHold: 0,
    };
  }

  function createGamepadDriver(opts) {
    const canvas = opts.canvas;
    const getHost = opts.getHost;
    const cursorEl = opts.cursorEl;
    const statusBadgeEl = opts.statusBadgeEl;
    const statusTextEl = opts.statusTextEl;
    const dotsWrapEl = opts.dotsWrapEl;
    const toastEl = opts.toastEl;
    const isModalOpenFn = opts.isModalOpen || (() => false);
    const handleModalInputFn = opts.handleModalInput || (() => {});
    const onSquadChangedFn = opts.onSquadChanged || (() => {});

    let mode = 'menu';
    let subMode = 'title';
    let kbMouseP1 = false;
    const slots = [makeEmptySlot(1), makeEmptySlot(2), makeEmptySlot(3), makeEmptySlot(4)];
    const rawPadPrev = new Map(); // padIndex -> prevBtns[] for unassigned drop-in detection
    const knownPadIndices = new Set();

    let cursorX = 0;
    let cursorY = 0;
    let cursorInitialized = false;
    let cursorMovedRecently = 0;
    let menuDragDown = false;
    let menuRightDown = false;
    let wheelRepeatAt = 0;
    let blockFocus = false;
    let focusStep = 0;
    let dpadRepeatAt = 0;
    let deployHold = null;
    let deployNow = false;
    let toastTimer = null;

    function showToast(msg) {
      if (!toastEl || !msg) return;
      toastEl.textContent = msg;
      toastEl.classList.add('show');
      if (toastTimer) clearTimeout(toastTimer);
      toastTimer = setTimeout(() => {
        toastEl.classList.remove('show');
      }, 2600);
    }

    function updateBadge() {
      const joinedCount = slots.filter(s => s.joined && (s.slot === 1 || s.padIndex !== null)).length;
      const connectedPads = listGamepads().length;
      if (dotsWrapEl) {
        for (let i = 0; i < 4; i++) {
          const dot = dotsWrapEl.children[i];
          if (!dot) continue;
          const s = slots[i];
          const online = s.joined && (s.slot === 1 ? (kbMouseP1 || s.padIndex !== null) : s.padIndex !== null);
          dot.classList.toggle('on', online);
          dot.classList.toggle('pad', s.padIndex !== null);
        }
      }
      if (!statusBadgeEl || !statusTextEl) return;
      const p1Pad = slots[0].padIndex !== null;
      statusBadgeEl.classList.toggle('connected', connectedPads > 0);
      statusBadgeEl.classList.toggle('active', slots.some(s => s.active));
      if (joinedCount > 1) {
        statusTextEl.textContent = joinedCount + 'P 同屏 · ' + connectedPads + '手柄';
      } else if (connectedPads > 0) {
        const firstPad = listGamepads()[0];
        const nm = firstPad ? shortPadName(firstPad.id) : '手柄';
        statusTextEl.textContent = kbMouseP1 ? ('键鼠1P · 手柄待加入') : ((slots[0].active ? '手柄操控 · ' : '手柄就绪 · ') + nm);
      } else {
        statusTextEl.textContent = '小队 1P / 手柄';
      }
      if (p1Pad || connectedPads > 0) {
        statusBadgeEl.dataset.pads = String(connectedPads);
      }
    }

    function emitSquadChange() {
      updateBadge();
      onSquadChangedFn(getUiSnapshot());
    }

    function assignConnectedPads() {
      const pads = listGamepads();
      const byIdx = new Map();
      for (const p of pads) byIdx.set(p.index, p);

      // Detect newly plugged or unplugged pads
      for (const p of pads) {
        if (!knownPadIndices.has(p.index)) {
          knownPadIndices.add(p.index);
          if (pads.length > 1 || kbMouseP1) {
            const nextEmpty = slots.findIndex((s, i) => i >= 1 && !s.joined);
            if (nextEmpty >= 1) {
              showToast('检测到新手柄 · 按 A 或 Start 加入 P' + (nextEmpty + 1));
            }
          }
        }
      }
      for (const oldIdx of Array.from(knownPadIndices)) {
        if (!byIdx.has(oldIdx)) {
          knownPadIndices.delete(oldIdx);
          rawPadPrev.delete(oldIdx);
          for (let i = 0; i < 4; i++) {
            if (slots[i].padIndex === oldIdx) {
              slots[i].padIndex = null;
              slots[i].name = '';
              slots[i].active = false;
              slots[i].btns.fill(false);
              slots[i].prevBtns.fill(false);
              slots[i].pressed.fill(false);
              slots[i].released.fill(false);
              slots[i].lx = slots[i].ly = slots[i].rx = slots[i].ry = slots[i].lt = slots[i].rt = 0;
              if (i >= 1 && slots[i].joined) {
                slots[i].joined = false;
                showToast('P' + (i + 1) + ' 手柄已断开，已离开小队');
                emitSquadChange();
              }
            }
          }
        }
      }

      const usedPadIndices = new Set();
      for (let i = 0; i < 4; i++) {
        if (slots[i].padIndex !== null && byIdx.has(slots[i].padIndex)) {
          usedPadIndices.add(slots[i].padIndex);
        }
      }

      // Bind P1 to first available pad when not in kbMouseP1 mode
      if (!kbMouseP1 && slots[0].joined && slots[0].padIndex === null) {
        const avail = pads.find(p => !usedPadIndices.has(p.index));
        if (avail) {
          slots[0].padIndex = avail.index;
          slots[0].name = shortPadName(avail.id);
          usedPadIndices.add(avail.index);
          emitSquadChange();
        }
      } else if (kbMouseP1 && slots[0].padIndex !== null) {
        const freedIdx = slots[0].padIndex;
        slots[0].padIndex = null;
        slots[0].name = '';
        slots[0].active = false;
        usedPadIndices.delete(freedIdx);
        // Move freed pad into P2 if P2 is open
        if (!slots[1].joined) {
          slots[1].joined = true;
          slots[1].padIndex = freedIdx;
          const pObj = byIdx.get(freedIdx);
          slots[1].name = pObj ? shortPadName(pObj.id) : '标准手柄';
          slots[1].active = true;
          usedPadIndices.add(freedIdx);
          showToast('P1 已切回键鼠，手柄自动加入为 P2');
        }
        emitSquadChange();
      }

      // Any joined P2..P4 slot missing a pad takes an unused pad
      for (let i = 1; i < 4; i++) {
        if (slots[i].joined && slots[i].padIndex === null) {
          const avail = pads.find(p => !usedPadIndices.has(p.index));
          if (avail) {
            slots[i].padIndex = avail.index;
            slots[i].name = shortPadName(avail.id);
            usedPadIndices.add(avail.index);
            emitSquadChange();
          }
        }
      }

      // Check unassigned pads for Drop-In (press A=0 or Start=9)
      for (const p of pads) {
        if (usedPadIndices.has(p.index)) {
          rawPadPrev.delete(p.index);
          continue;
        }
        const prev = rawPadPrev.get(p.index) || [false, false];
        const rawB = p.buttons || [];
        const downA = !!(rawB[0] && (rawB[0].pressed || rawB[0].value > 0.35));
        const downStart = !!(rawB[9] && (rawB[9].pressed || rawB[9].value > 0.35));
        const trigger = (downA && !prev[0]) || (downStart && !prev[1]);
        rawPadPrev.set(p.index, [downA, downStart]);
        if (trigger) {
          const targetIdx = slots.findIndex((s, i) => i >= 1 && !s.joined);
          if (targetIdx >= 1) {
            slots[targetIdx].joined = true;
            slots[targetIdx].padIndex = p.index;
            slots[targetIdx].name = shortPadName(p.id);
            slots[targetIdx].active = true;
            // Latch button as already down so drop-in press doesn't trigger extra in-game click
            slots[targetIdx].prevBtns.fill(false);
            if (downA) slots[targetIdx].prevBtns[0] = true;
            if (downStart) slots[targetIdx].prevBtns[9] = true;
            usedPadIndices.add(p.index);
            rawPadPrev.delete(p.index);
            showToast('P' + (targetIdx + 1) + ' 已加入同屏小队！');
            emitSquadChange();
          }
        }
      }

      return byIdx;
    }

    function sampleSlot(slot, padObj, dt) {
      if (!padObj) {
        slot.lx = slot.ly = slot.rx = slot.ry = slot.lt = slot.rt = 0;
        slot.btns.fill(false);
        slot.pressed.fill(false);
        slot.released.fill(false);
        slot.leaveHold = 0;
        return false;
      }
      const rawButtons = padObj.buttons || [];
      let anyActivity = false;
      for (let i = 0; i < BTN_COUNT; i++) {
        const b = rawButtons[i];
        const down = !!(b && (b.pressed || b.value > 0.35));
        slot.pressed[i] = down && !slot.prevBtns[i];
        slot.released[i] = !down && slot.prevBtns[i];
        slot.btns[i] = down;
        slot.prevBtns[i] = down;
        if (down) anyActivity = true;
      }
      slot.lt = rawButtons[6] ? (rawButtons[6].value || (slot.btns[6] ? 1 : 0)) : 0;
      slot.rt = rawButtons[7] ? (rawButtons[7].value || (slot.btns[7] ? 1 : 0)) : 0;

      const axes = padObj.axes || [];
      const lStick = applyStick(axes[0], axes[1], DEADZONE_L);
      const rStick = applyStick(axes[2], axes[3], DEADZONE_R);
      slot.lx = lStick[0];
      slot.ly = lStick[1];
      slot.rx = rStick[0];
      slot.ry = rStick[1];
      if (slot.lx !== 0 || slot.ly !== 0 || slot.rx !== 0 || slot.ry !== 0) {
        anyActivity = true;
      }
      if (anyActivity && !slot.active) {
        slot.active = true;
        updateBadge();
      }

      // Drop-out shortcut for P2..P4: hold Back(8) + Start(9) for 0.6s
      if (slot.slot >= 2 && slot.btns[8] && slot.btns[9]) {
        slot.leaveHold += dt;
        if (slot.leaveHold >= 0.6) {
          slot.leaveHold = 0;
          leaveSlot(slot.slot);
          return false;
        }
      } else {
        slot.leaveHold = 0;
      }
      return true;
    }

    function updateCursorVisual() {
      if (!cursorEl || !canvas) return;
      const p1 = slots[0];
      const show = !blockFocus && !kbMouseP1 && p1.padIndex !== null && p1.active && mode === 'menu' && !isModalOpenFn();
      cursorEl.classList.toggle('block-focus', blockFocus && p1.active);
      cursorEl.style.display = show ? 'block' : 'none';
      if (!show) return;
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0 || canvas.width <= 0 || canvas.height <= 0) return;
      const cssX = rect.left + (cursorX / canvas.width) * rect.width;
      const cssY = rect.top + (cursorY / canvas.height) * rect.height;
      cursorEl.style.transform = 'translate3d(' + cssX.toFixed(1) + 'px,' + cssY.toFixed(1) + 'px,0)' + (menuDragDown ? ' scale(0.84)' : '');
      cursorEl.classList.toggle('down', menuDragDown);
    }

    function ensureCursorInit() {
      if (!canvas) return;
      if (!cursorInitialized || cursorX <= 0 || cursorY <= 0 || cursorX > canvas.width || cursorY > canvas.height) {
        cursorX = Math.max(1, canvas.width * 0.5);
        cursorY = Math.max(1, canvas.height * 0.5);
        cursorInitialized = true;
      }
    }

    function releaseMenuPointer(host) {
      blockFocus = false;
      focusStep = dpadRepeatAt = 0;
      deployHold = null;
      deployNow = false;
      if (menuDragDown && host) host.mouse(2, 0, cursorX, cursorY);
      if (menuRightDown && host) host.mouse(2, 2, cursorX, cursorY);
      menuDragDown = false;
      menuRightDown = false;
    }

    function setMode(nextMode, nextSubMode) {
      const clean = (nextMode === 'combat' || nextMode === 'base') ? nextMode : 'menu';
      const cleanSub = nextSubMode || (clean === 'menu' ? 'other' : clean);
      if (mode === clean && subMode === cleanSub) return;
      const useFocus = slots[0].active && (mode !== 'menu' || blockFocus);
      releaseMenuPointer(getHost());
      mode = clean;
      subMode = cleanSub;
      blockFocus = useFocus && mode === 'menu' && subMode !== 'map' && subMode !== 'other';
      updateCursorVisual();
    }

    function onMouseOrKey() {
      if (kbMouseP1) return; // Keep P2..P4 gamepads active while P1 uses mouse/keyboard
      const p1 = slots[0];
      if (!p1.active) return;
      p1.active = false;
      releaseMenuPointer(getHost());
      updateCursorVisual();
      updateBadge();
    }

    function joinSlot(slotNum) {
      const idx = slotNum - 1;
      if (idx < 1 || idx > 3) return false;
      const s = slots[idx];
      if (s.joined) return true;
      const pads = listGamepads();
      const used = new Set(slots.filter(x => x.padIndex !== null).map(x => x.padIndex));
      const avail = pads.find(p => !used.has(p.index));
      if (!avail) {
        showToast('暂无空闲手柄：请先连接第 ' + (used.size + 1) + ' 个手柄或开启「键鼠 1P」');
        return false;
      }
      s.joined = true;
      s.padIndex = avail.index;
      s.name = shortPadName(avail.id);
      s.active = true;
      showToast('P' + slotNum + ' 已加入同屏小队');
      emitSquadChange();
      return true;
    }

    function leaveSlot(slotNum) {
      const idx = slotNum - 1;
      if (idx < 1 || idx > 3) return false;
      const s = slots[idx];
      if (!s.joined) return false;
      s.joined = false;
      s.padIndex = null;
      s.name = '';
      s.active = false;
      s.lx = s.ly = s.rx = s.ry = s.lt = s.rt = 0;
      s.btns.fill(false);
      s.prevBtns.fill(false);
      s.pressed.fill(false);
      s.released.fill(false);
      showToast('P' + slotNum + ' 已离开同屏小队');
      emitSquadChange();
      return true;
    }

    function setP1KeyboardMode(enabled) {
      const next = !!enabled;
      if (kbMouseP1 === next) return;
      kbMouseP1 = next;
      releaseMenuPointer(getHost());
      assignConnectedPads();
      emitSquadChange();
    }

    function updateDeployHold(p1, dt) {
      // Only a fresh LT press on this tab can deploy. A held sprint/scroll
      // trigger must be released first, including after a modal or disconnect.
      if (subMode !== 'deploy' || !p1.btns[6] || p1.btns[0] || p1.btns[1] ||
          p1.btns[4] || p1.btns[5] || p1.btns[9]) {
        deployHold = null;
      } else if (p1.pressed[6]) {
        deployHold = 0;
      } else if (deployHold !== null) {
        deployHold += dt;
        if (deployHold >= DEPLOY_HOLD) {
          deployNow = true;
          deployHold = null;
        }
      }
    }

    function updateFocus(p1, now) {
      // Let Lua pick the adjacent rendered control. The stick still drives
      // the free pointer, including while dragging an inventory item.
      if (p1.lx || p1.ly || (mode === 'base' && p1.pressed[1])) blockFocus = false;
      if (menuDragDown || menuRightDown || subMode === 'map' || subMode === 'other') return;
      const dir = p1.btns[12] ? 12 : p1.btns[13] ? 13 : p1.btns[14] ? 14 : p1.btns[15] ? 15 : 0;
      if (!dir) {
        dpadRepeatAt = 0;
      } else if (p1.pressed[dir] || (blockFocus && dpadRepeatAt && now >= dpadRepeatAt)) {
        blockFocus = true;
        focusStep = dir;
        dpadRepeatAt = now + (p1.pressed[dir] ? 330 : 135);
      }
    }

    function tick(dt) {
      focusStep = 0;
      deployNow = false;
      const oldPad = slots[0].padIndex;
      const byIdx = assignConnectedPads();
      if (oldPad !== slots[0].padIndex) releaseMenuPointer(getHost());
      for (let i = 0; i < 4; i++) {
        const s = slots[i];
        const padObj = (s.joined && s.padIndex !== null) ? byIdx.get(s.padIndex) : null;
        sampleSlot(s, padObj, dt);
      }

      const p1 = slots[0];
      if (isModalOpenFn()) {
        releaseMenuPointer(getHost());
        if (!kbMouseP1 && p1.padIndex !== null && p1.active) {
          handleModalInputFn(p1);
        }
        updateCursorVisual();
        return;
      }

      const host = getHost();
      if (!kbMouseP1 && p1.padIndex !== null && p1.active && (mode === 'base' || mode === 'menu')) {
        updateFocus(p1, performance.now());
      }
      if (!kbMouseP1 && p1.padIndex !== null && p1.active && mode === 'menu' && host && canvas) {
        ensureCursorInit();
        cursorMovedRecently = Math.max(0, cursorMovedRecently - dt);

        const now = performance.now();
        updateDeployHold(p1, dt);
        const bunker = subMode === 'bunker' || subMode === 'deploy' || subMode === 'stash' || subMode === 'sale' || subMode === 'sell_qty' || subMode === 'pending';
        const stashLike = subMode === 'stash' || subMode === 'sale' || subMode === 'sell_qty' || subMode === 'pending';
        const vx = p1.lx, vy = p1.ly;
        if (!blockFocus && (vx !== 0 || vy !== 0)) {
          const speedMult = p1.btns[4] ? 0.45 : ((!bunker && p1.btns[5]) ? 1.65 : 1.0);
          const baseSpeed = Math.max(canvas.width, canvas.height) * 0.60;
          cursorX = Math.max(2, Math.min(canvas.width - 2, cursorX + vx * baseSpeed * speedMult * dt));
          cursorY = Math.max(2, Math.min(canvas.height - 2, cursorY + vy * baseSpeed * speedMult * dt));
          cursorMovedRecently = 1.6;
          host.mouse(0, 0, cursorX, cursorY);
        }

        // Focused A is dispatched by Lua, never by the old cursor position.
        if (p1.pressed[0] && !blockFocus && subMode !== 'end') {
          if (subMode === 'title' && cursorMovedRecently <= 0) {
            host.key(true, KEY_RETURN, false);
            host.key(false, KEY_RETURN, false);
          } else {
            menuDragDown = true;
            host.mouse(0, 0, cursorX, cursorY);
            host.mouse(1, 0, cursorX, cursorY);
          }
        } else if (p1.released[0] && menuDragDown) {
          menuDragDown = false;
          host.mouse(2, 0, cursorX, cursorY);
        }

        // X (2): Right click (disabled in loot and stash sub-modes so Lua X works cleanly)
        if (!blockFocus && subMode !== 'loot' && !stashLike) {
          if (p1.pressed[2]) {
            menuRightDown = true;
            host.mouse(0, 0, cursorX, cursorY);
            host.mouse(1, 2, cursorX, cursorY);
          } else if (p1.released[2] && menuRightDown) {
            menuRightDown = false;
            host.mouse(2, 2, cursorX, cursorY);
          }
        }

        // B (1): Back / Escape (unless settings/map toggle handled by Start/D-Pad Up)
        if (p1.pressed[1]) {
          host.key(true, KEY_ESCAPE, false);
          host.key(false, KEY_ESCAPE, false);
        }

        // Start (9): Escape / Close Pause Settings
        if (p1.pressed[9] && !bunker) {
          host.key(true, KEY_ESCAPE, false);
          host.key(false, KEY_ESCAPE, false);
        }

        // Y (3): Rotate in Bag. Loot uses Y for safebox; stash modes handle Y directly in Lua.
        if (p1.pressed[3] && subMode !== 'loot' && !stashLike) {
          host.key(true, KEY_R, false);
          host.key(false, KEY_R, false);
        }

        // Scroll with LT/RT or Right Stick Y (LT/RT reserved in deploy, stash, sell_qty)
        const trigScroll = subMode !== 'deploy' && subMode !== 'stash' && subMode !== 'sell_qty';
        const scrollDir = ((trigScroll && p1.lt > 0.45) || p1.ry < -0.50) ? 1 : (((trigScroll && p1.rt > 0.45) || p1.ry > 0.50) ? -1 : 0);
        if (scrollDir !== 0 && now >= wheelRepeatAt) {
          host.wheel(scrollDir);
          wheelRepeatAt = now + 105;
        } else if (scrollDir === 0) {
          wheelRepeatAt = 0;
        }
      }

      updateCursorVisual();
    }

    function poll() {
      const modalOpen = isModalOpenFn();
      const pads = listGamepads();
      if (pads.length === 0 && !kbMouseP1) return null;

      const p1 = slots[0];
      const p1Block = modalOpen || kbMouseP1 || p1.padIndex === null;
      const outSlots = slots.map(s => {
        const blockThis = modalOpen || (s.slot === 1 && kbMouseP1);
        return {
          slot: s.slot,
          joined: s.joined && (s.slot === 1 || s.padIndex !== null),
          connected: s.padIndex !== null,
          active: !blockThis && s.active && s.padIndex !== null,
          lx: blockThis ? 0 : s.lx,
          ly: blockThis ? 0 : s.ly,
          rx: blockThis ? 0 : s.rx,
          ry: blockThis ? 0 : s.ry,
          lt: blockThis ? 0 : s.lt,
          rt: blockThis ? 0 : s.rt,
          btns: blockThis ? [] : s.btns,
          pressed: blockThis ? [] : s.pressed,
          released: blockThis ? [] : s.released,
        };
      });

      return {
        connected: !p1Block,
        active: !p1Block && p1.active,
        blockFocus: !p1Block && blockFocus,
        focusStep: p1Block ? 0 : focusStep,
        deployProgress: p1Block || deployHold === null ? 0 : deployHold / DEPLOY_HOLD,
        deployNow: !p1Block && deployNow,
        kbMouseP1,
        lx: p1Block ? 0 : p1.lx,
        ly: p1Block ? 0 : p1.ly,
        rx: p1Block ? 0 : p1.rx,
        ry: p1Block ? 0 : p1.ry,
        lt: p1Block ? 0 : p1.lt,
        rt: p1Block ? 0 : p1.rt,
        btns: p1Block ? [] : p1.btns,
        pressed: p1Block ? [] : p1.pressed,
        released: p1Block ? [] : p1.released,
        slots: outSlots,
      };
    }

    function rumble(strong, weak, ms, slotNum) {
      const idx = (Number(slotNum) || 1) - 1;
      const s = slots[idx];
      if (!s || s.padIndex === null || !s.active) return;
      const pads = listGamepads();
      const pad = pads.find(p => p.index === s.padIndex);
      if (!pad) return;
      const act = pad.vibrationActuator;
      if (!act || typeof act.playEffect !== 'function') return;
      try {
        act.playEffect('dual-rumble', {
          startDelay: 0,
          duration: Math.max(20, Math.min(400, Number(ms) || 60)),
          weakMagnitude: Math.max(0, Math.min(1, Number(weak) || 0)),
          strongMagnitude: Math.max(0, Math.min(1, Number(strong) || 0)),
        }).catch(() => {});
      } catch (_) {}
    }

    function getUiSnapshot() {
      const pads = listGamepads();
      return {
        kbMouseP1,
        connectedPads: pads.length,
        mode,
        subMode,
        slots: slots.map(s => ({
          slot: s.slot,
          color: s.color,
          joined: s.joined,
          padIndex: s.padIndex,
          name: s.slot === 1 && kbMouseP1 ? '键盘 + 鼠标' : (s.name || ''),
          active: s.active,
        })),
      };
    }

    window.addEventListener('blur', () => releaseMenuPointer(getHost()));
    window.addEventListener('gamepadconnected', () => emitSquadChange());
    window.addEventListener('gamepaddisconnected', () => emitSquadChange());

    emitSquadChange();

    return {
      tick,
      poll,
      setMode,
      rumble,
      onMouseOrKey,
      joinSlot,
      leaveSlot,
      setP1KeyboardMode,
      getUiSnapshot,
      getStatus: () => {
        const snap = getUiSnapshot();
        return {
          connected: slots[0].padIndex !== null,
          active: slots[0].active,
          mode,
          subMode,
          padName: slots[0].name,
          kbMouseP1,
          joinedCount: snap.slots.filter(s => s.joined && (s.slot === 1 || s.padIndex !== null)).length,
          connectedPads: snap.connectedPads,
        };
      },
    };
  }

  root.WhiteoutGamepad = { create: createGamepadDriver };
})(typeof globalThis !== 'undefined' ? globalThis : this);
