/* Offline Bootstrap, Mobile Touch & 4P Gamepad Platform Bridge for Frostline Zero (/whiteout). */
(async function () {
  'use strict';

  const canvas = document.getElementById('canvas');
  const loaderEl = document.getElementById('loader');
  const loaderFill = document.getElementById('loader-fill');
  const loaderStatus = document.getElementById('loader-status');
  const errorEl = document.getElementById('error');

  function setProgress(pct, text) {
    if (loaderFill) loaderFill.style.width = Math.max(2, Math.min(100, pct)) + '%';
    if (loaderStatus && text) loaderStatus.textContent = text;
  }

  function loadScriptWithRetry(src, maxAttempts, checkReady) {
    return new Promise((resolve, reject) => {
      let attempt = 0;
      function tryNext() {
        attempt++;
        const s = document.createElement('script');
        s.src = src + (src.indexOf('?') === -1 ? '?' : '&') + 'r=' + Date.now() + '_' + attempt;
        const fail = () => {
          try { if (s.parentNode) s.parentNode.removeChild(s); } catch (_) {}
          if (attempt < maxAttempts) {
            setTimeout(tryNext, 350 * attempt);
          } else {
            reject(Error('无法加载引擎脚本 ' + src + '，请检查网络或刷新页面重试'));
          }
        };
        s.onload = () => {
          if (!checkReady || checkReady()) resolve();
          else fail();
        };
        s.onerror = fail;
        document.body.appendChild(s);
      }
      tryNext();
    });
  }

  function showError(err) {
    const msg = String((err && (err.stack || err.message)) || err);
    window.__toyError = msg;
    console.error('[Whiteout]', err);
    if (errorEl) {
      errorEl.textContent = msg + '\n\n（请刷新页面重试）';
      const btn = document.createElement('button');
      btn.textContent = '重新加载游戏';
      btn.style.cssText = 'display:block;margin-top:14px;padding:8px 18px;border:1px solid #e8bc76;border-radius:6px;background:#2a3c36;color:#f5ead6;font-size:14px;cursor:pointer;';
      btn.onclick = () => { try { location.reload(); } catch (_) {} };
      errorEl.appendChild(btn);
      errorEl.style.display = 'block';
    }
    if (loaderEl) loaderEl.classList.add('hidden');
  }

  const KEY_MAP = {
    KeyA: 1, KeyB: 2, KeyC: 3, KeyD: 4, KeyE: 5, KeyF: 6, KeyG: 7, KeyH: 8, KeyI: 9,
    KeyJ: 10, KeyK: 11, KeyL: 12, KeyM: 13, KeyN: 14, KeyO: 15, KeyP: 16, KeyQ: 17,
    KeyR: 18, KeyS: 19, KeyT: 20, KeyU: 21, KeyV: 22, KeyW: 23, KeyX: 24, KeyY: 25, KeyZ: 26,
    Digit0: 27, Digit1: 28, Digit2: 29, Digit3: 30, Digit4: 31, Digit5: 32, Digit6: 33, Digit7: 34, Digit8: 35, Digit9: 36,
    Backspace: 37, Tab: 38, Enter: 39, NumpadEnter: 41,
    ShiftLeft: 106, ShiftRight: 107, ControlLeft: 108, ControlRight: 109,
    AltLeft: 110, AltRight: 111, MetaLeft: 62, MetaRight: 63,
    Pause: 46, CapsLock: 47, Escape: 48, Space: 49,
    PageUp: 50, PageDown: 51, End: 52, Home: 53,
    ArrowLeft: 54, ArrowUp: 55, ArrowRight: 56, ArrowDown: 57,
    Insert: 60, Delete: 61,
    Numpad0: 65, Numpad1: 66, Numpad2: 67, Numpad3: 68, Numpad4: 69,
    Numpad5: 70, Numpad6: 71, Numpad7: 72, Numpad8: 73, Numpad9: 74,
    F1: 80, F2: 81, F3: 82, F4: 83, F5: 84, F6: 85, F7: 86, F8: 87, F9: 88, F10: 89, F11: 90, F12: 91,
    Backquote: 129, Backslash: 130, Comma: 139, Equal: 150,
    BracketLeft: 205, Minus: 211, Period: 218, Quote: 223, BracketRight: 225, Semicolon: 227, Slash: 229,
  };

  function createStorage(prefix) {
    const localPrefix = 'whiteout_fz:' + prefix + ':';
    function readLocal() {
      const files = new Map();
      try {
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k && k.startsWith(localPrefix)) {
            files.set(k.slice(localPrefix.length), localStorage.getItem(k) || '');
          }
        }
      } catch (_) {}
      return files;
    }
    return {
      async restoreInto(FS) {
        FS.mkdirTree('/save');
        const files = readLocal();
        for (const [name, content] of files) {
          if (!name || name.includes('..') || name.startsWith('/')) continue;
          const target = '/save/' + name;
          const dir = target.slice(0, target.lastIndexOf('/')) || '/save';
          FS.mkdirTree(dir);
          FS.writeFile(target, content, { encoding: 'utf8' });
        }
      },
      save(name, text) {
        try { localStorage.setItem(localPrefix + name, text); } catch (_) {}
      },
      remove(name) {
        try { localStorage.removeItem(localPrefix + name); } catch (_) {}
      },
      flushNow() {},
    };
  }

  function createAudioSystem() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    let ctx = null;
    const buffers = new Map();
    const decoding = new Map();
    const metas = new Map();

    function ensureContext() {
      if (!ctx && AudioCtx) ctx = new AudioCtx();
      if (ctx && ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      return ctx;
    }

    async function prepareSound(path, bytes) {
      if (buffers.has(path)) return metas.get(path);
      if (decoding.has(path)) return decoding.get(path);
      const ac = ensureContext();
      if (!ac) return { duration: 1, frequency: 44100 };
      const copy = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
      const task = ac.decodeAudioData(copy).then(buf => {
        buffers.set(path, buf);
        const meta = { duration: buf.duration || 0.1, frequency: buf.sampleRate || 44100 };
        metas.set(path, meta);
        decoding.delete(path);
        return meta;
      }).catch(() => {
        decoding.delete(path);
        return { duration: 1, frequency: 44100 };
      });
      decoding.set(path, task);
      return task;
    }

    function createVoice() {
      let src = null;
      let gainNode = null;
      let panNode = null;
      let playing = false;
      let currentGain = 1;
      let playToken = 0;

      function ensureNodes() {
        const ac = ensureContext();
        if (!ac) return null;
        if (!gainNode) {
          gainNode = ac.createGain();
          gainNode.gain.value = currentGain;
          if (typeof ac.createStereoPanner === 'function') {
            panNode = ac.createStereoPanner();
            panNode.connect(gainNode);
          }
          gainNode.connect(ac.destination);
        }
        return ac;
      }

      function stop() {
        ++playToken;
        if (src) {
          try { src.onended = null; src.stop(); src.disconnect(); } catch (_) {}
          src = null;
        }
        playing = false;
      }

      return {
        async play(path, loop, frequency, pan) {
          stop();
          const token = ++playToken;
          const ac = ensureNodes();
          if (!ac) return;
          let buf = buffers.get(path);
          if (!buf && decoding.has(path)) {
            if (!loop) return;
            await decoding.get(path);
            if (token !== playToken) return;
            buf = buffers.get(path);
          }
          if (!buf) return;
          src = ac.createBufferSource();
          src.buffer = buf;
          src.loop = !!loop;
          if (frequency > 0 && buf.sampleRate > 0) {
            src.playbackRate.value = Math.max(0.25, Math.min(4.0, frequency / buf.sampleRate));
          }
          if (panNode) {
            panNode.pan.value = Math.max(-1, Math.min(1, Number(pan) || 0));
            src.connect(panNode);
          } else {
            src.connect(gainNode);
          }
          const finishedSrc = src;
          finishedSrc.onended = () => {
            try { finishedSrc.disconnect(); } catch (_) {}
            if (token === playToken) {
              playing = false;
              if (src === finishedSrc) src = null;
            }
          };
          playing = true;
          try { src.start(); } catch (_) { playing = false; }
        },
        stop,
        playing: () => playing,
        setGain(v) {
          currentGain = v;
          if (gainNode) gainNode.gain.value = v;
        },
        setFrequency(freq) {
          if (src && src.buffer && freq > 0 && src.buffer.sampleRate > 0) {
            src.playbackRate.value = Math.max(0.25, Math.min(4.0, freq / src.buffer.sampleRate));
          }
        },
        dispose() {
          stop();
          if (panNode) { try { panNode.disconnect(); } catch (_) {} panNode = null; }
          if (gainNode) { try { gainNode.disconnect(); } catch (_) {} gainNode = null; }
        },
      };
    }

    return {
      resume: ensureContext,
      prepareSound,
      getPreparedSoundMeta: path => metas.get(path) || null,
      createVoice,
    };
  }

  try {
    const assetsCfg = (window.__WHITEOUT_ASSETS && typeof window.__WHITEOUT_ASSETS === 'object') ? window.__WHITEOUT_ASSETS : {};
    const manifestPath = assetsCfg.manifest || '/static/whiteout/manifest.json';
    const runtimeJsPath = assetsCfg.runtimeJs || '/static/whiteout/ToyRuntime.js';
    const runtimeWasmPath = assetsCfg.runtimeWasm || '/static/whiteout/ToyRuntime.wasm';

    setProgress(8, '读取游戏配置…');
    const manifestResp = await fetch(manifestPath);
    if (!manifestResp.ok) throw Error('Failed to load ' + manifestPath + ': ' + manifestResp.status);
    const manifest = await manifestResp.json();
    if (manifest.title) document.title = manifest.title;

    let safeInsetsPhys = { left: 0, top: 0, right: 0, bottom: 0 };
    let host = null;
    let runtimeReady = false;

    const ua = navigator.userAgent || '';
    const isIOS = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
    const isAndroid = /Android/i.test(ua);
    const isDesktopOS = /Windows NT|Macintosh|Linux x86_64/i.test(ua) && !isAndroid && !isIOS;
    const isTouchCapable = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);
    const isTouchPrimary = !isDesktopOS && !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);

    function isMobileDevice() {
      return isIOS || isAndroid || isTouchPrimary || (isTouchCapable && Math.min(window.innerWidth, window.innerHeight) < 820);
    }

    function getPlatformName() {
      if (isIOS) return 'iOS';
      if (isAndroid) return 'Android';
      if (isMobileDevice()) return 'Android';
      return 'Web';
    }

    // Measure CSS env(safe-area-inset-*) via invisible probe
    const safeProbe = document.createElement('div');
    safeProbe.style.cssText =
      'position:fixed;visibility:hidden;pointer-events:none;' +
      'padding-top:env(safe-area-inset-top,0px);padding-right:env(safe-area-inset-right,0px);' +
      'padding-bottom:env(safe-area-inset-bottom,0px);padding-left:env(safe-area-inset-left,0px);';
    document.body.appendChild(safeProbe);

    function readSafeCssInsets() {
      try {
        const cs = getComputedStyle(safeProbe);
        return {
          top: parseFloat(cs.paddingTop) || 0,
          right: parseFloat(cs.paddingRight) || 0,
          bottom: parseFloat(cs.paddingBottom) || 0,
          left: parseFloat(cs.paddingLeft) || 0,
        };
      } catch (_) {
        return { top: 0, right: 0, bottom: 0, left: 0 };
      }
    }

    let rotatedCanvas = false;
    let highResolution = false;
    const stage = canvas.parentElement;

    function computeViewport() {
      const rawDpr = window.devicePixelRatio || 1;
      const vv = window.visualViewport;
      const width = Math.max(1, Math.round(vv ? vv.width : window.innerWidth));
      const height = Math.max(1, Math.round(vv ? vv.height : window.innerHeight));
      const isMob = isMobileDevice();
      rotatedCanvas = manifest.orientation === 'landscape' && isMob && height > width;
      const cssW = rotatedCanvas ? height : width;
      const cssH = rotatedCanvas ? width : height;
      const maxDpr = isMob ? (highResolution ? 3 : 2) : 4;
      let dpr = Math.min(maxDpr, Math.max(1, rawDpr));
      const maxPixels = isMob ? (highResolution ? 4096000 : 2073600) : 8294400;
      const area = cssW * cssH;
      if (area * dpr * dpr > maxPixels) {
        dpr = Math.max(1, Math.sqrt(maxPixels / area));
      }
      const sa = readSafeCssInsets();
      if (rotatedCanvas) {
        // Clockwise 90deg rotation maps device edges -> landscape game edges
        safeInsetsPhys = {
          left: Math.round(sa.top * dpr),
          top: Math.round(sa.right * dpr),
          right: Math.round(sa.bottom * dpr),
          bottom: Math.round(sa.left * dpr),
        };
      } else {
        const isLandscape = cssW > cssH;
        safeInsetsPhys = {
          left: Math.round(sa.left * dpr),
          top: Math.round((isLandscape ? 0 : sa.top) * dpr),
          right: Math.round(sa.right * dpr),
          bottom: Math.round(sa.bottom * dpr),
        };
      }
      return {
        cssW,
        cssH,
        dpr,
        physW: Math.round(cssW * dpr),
        physH: Math.round(cssH * dpr),
      };
    }

    function applyViewport(notifyRuntime) {
      const vp = computeViewport();
      const vv = window.visualViewport;
      const offTop = vv ? Math.round(vv.offsetTop || 0) : 0;
      const offLeft = vv ? Math.round(vv.offsetLeft || 0) : 0;
      stage.style.top = offTop + 'px';
      stage.style.left = offLeft + 'px';
      stage.style.width = vp.cssW + 'px';
      stage.style.height = vp.cssH + 'px';
      stage.style.transformOrigin = '0 0';
      stage.style.transform = rotatedCanvas ? 'translateX(' + vp.cssH + 'px) rotate(90deg)' : '';
      canvas.style.width = vp.cssW + 'px';
      canvas.style.height = vp.cssH + 'px';
      if (canvas.width !== vp.physW || canvas.height !== vp.physH) {
        canvas.width = vp.physW;
        canvas.height = vp.physH;
      }
      document.body.classList.toggle('is-mobile', isMobileDevice());
      if (notifyRuntime && runtimeReady && host) {
        host.resize(vp.physW, vp.physH, vp.dpr);
      }
      return vp;
    }

    applyViewport(false);
    const storage = createStorage(manifest.storageKey || manifest.slug || 'whiteout');
    const audioSys = createAudioSystem();

    // ============================================================================
    // Squad & Gamepad Modal Controller (accessible via Touch, Mouse, or Gamepad!)
    // ============================================================================
    const gpHelpBtn = document.getElementById('gp-help-btn');
    const gpHelpModal = document.getElementById('gp-help-modal');
    const gpHelpClose = document.getElementById('gp-help-close');
    const squadSlotsEl = document.getElementById('squad-slots');
    const kbP1Toggle = document.getElementById('kb-p1-toggle');
    const modalTabs = gpHelpModal ? Array.from(gpHelpModal.querySelectorAll('.gp-tab-btn')) : [];
    const modalPanes = gpHelpModal ? Array.from(gpHelpModal.querySelectorAll('.gp-tab-pane')) : [];
    let modalActiveTab = 'squad';
    let modalFocusIdx = 0;
    let modalCooldownUntil = 0;

    function isModalOpen() {
      return !!(gpHelpModal && !gpHelpModal.hidden);
    }

    function setModalTab(tabId) {
      modalActiveTab = tabId === 'keys' ? 'keys' : 'squad';
      modalTabs.forEach(btn => {
        const active = btn.dataset.tab === modalActiveTab;
        btn.classList.toggle('active', active);
      });
      modalPanes.forEach(pane => {
        pane.hidden = pane.dataset.pane !== modalActiveTab;
      });
      modalFocusIdx = 0;
      refreshModalFocusHighlight();
    }

    function modalFocusableButtons() {
      if (!gpHelpModal || gpHelpModal.hidden) return [];
      const list = [];
      if (modalActiveTab === 'squad') {
        if (kbP1Toggle) list.push(kbP1Toggle);
        if (squadSlotsEl) {
          squadSlotsEl.querySelectorAll('button:not(:disabled)').forEach(b => list.push(b));
        }
      }
      if (gpHelpClose) list.push(gpHelpClose);
      return list;
    }

    function refreshModalFocusHighlight() {
      if (!gpHelpModal) return;
      gpHelpModal.querySelectorAll('.gp-focus').forEach(el => el.classList.remove('gp-focus'));
      const items = modalFocusableButtons();
      if (!items.length) return;
      modalFocusIdx = ((modalFocusIdx % items.length) + items.length) % items.length;
      items[modalFocusIdx].classList.add('gp-focus');
    }

    function renderSquadModal(snap) {
      if (!squadSlotsEl || !snap) return;
      if (kbP1Toggle) {
        kbP1Toggle.checked = !!snap.kbMouseP1;
      }
      squadSlotsEl.innerHTML = '';
      for (const s of snap.slots) {
        const card = document.createElement('div');
        card.className = 'sq-slot' + (s.joined && (s.slot === 1 || s.padIndex !== null) ? ' joined' : '');
        card.style.setProperty('--slot-col', s.color);

        const badge = document.createElement('span');
        badge.className = 'sq-tag';
        badge.textContent = 'P' + s.slot;

        const info = document.createElement('div');
        info.className = 'sq-info';
        const title = document.createElement('strong');
        const sub = document.createElement('span');

        if (s.slot === 1) {
          title.textContent = snap.kbMouseP1 ? '键盘 + 鼠标' : (s.padIndex !== null ? s.name : '触屏 / 键鼠（接入1号手柄即用）');
          sub.textContent = '主机位 · 始终在队';
        } else if (s.joined && s.padIndex !== null) {
          title.textContent = s.name;
          sub.textContent = '在队中 · 长按 View+Start 可退出';
        } else {
          title.textContent = '空余玩家位';
          sub.textContent = '新接入的手柄按 A 或 Start 即可加入';
        }
        info.appendChild(title);
        info.appendChild(sub);

        card.appendChild(badge);
        card.appendChild(info);

        if (s.slot >= 2) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'sq-btn';
          if (s.joined && s.padIndex !== null) {
            btn.textContent = '离开';
            btn.onclick = () => gamepad && gamepad.leaveSlot(s.slot);
          } else {
            btn.textContent = '加入';
            btn.onclick = () => gamepad && gamepad.joinSlot(s.slot);
          }
          card.appendChild(btn);
        }
        squadSlotsEl.appendChild(card);
      }
      refreshModalFocusHighlight();
    }

    function openSquadModal(tab) {
      if (!gpHelpModal) return;
      gpHelpModal.hidden = false;
      if (tab) setModalTab(tab);
      if (gamepad) renderSquadModal(gamepad.getUiSnapshot());
    }

    function closeSquadModal() {
      if (!gpHelpModal) return;
      gpHelpModal.hidden = true;
      ensureCanvasFocus();
    }

    function handleModalGamepadInput(p1) {
      const now = performance.now();
      if (p1.pressed[1] || p1.pressed[9]) {
        closeSquadModal();
        return;
      }
      if (p1.pressed[4]) setModalTab('squad');
      if (p1.pressed[5]) setModalTab('keys');
      const items = modalFocusableButtons();
      if (!items.length) return;
      let move = 0;
      if (p1.pressed[12] || p1.pressed[14]) move = -1;
      else if (p1.pressed[13] || p1.pressed[15]) move = 1;
      else if (now >= modalCooldownUntil) {
        if (p1.ly < -0.55) { move = -1; modalCooldownUntil = now + 200; }
        else if (p1.ly > 0.55) { move = 1; modalCooldownUntil = now + 200; }
      }
      if (move !== 0) {
        modalFocusIdx = (modalFocusIdx + move + items.length) % items.length;
        refreshModalFocusHighlight();
      }
      if (p1.pressed[0]) {
        const target = items[modalFocusIdx];
        if (target) target.click();
      }
    }

    const gamepad = window.WhiteoutGamepad ? window.WhiteoutGamepad.create({
      canvas,
      getHost: () => host,
      cursorEl: document.getElementById('gamepad-cursor'),
      statusBadgeEl: document.getElementById('gp-status'),
      statusTextEl: document.getElementById('gp-status-text'),
      dotsWrapEl: document.getElementById('gp-dots'),
      toastEl: document.getElementById('gp-toast'),
      isModalOpen,
      handleModalInput: handleModalGamepadInput,
      onSquadChanged: snap => {
        if (isModalOpen()) renderSquadModal(snap);
      },
    }) : null;

    if (gpHelpBtn) {
      gpHelpBtn.addEventListener('click', e => {
        e.stopPropagation();
        if (isModalOpen() && modalActiveTab === 'keys') closeSquadModal();
        else openSquadModal('keys');
      });
    }
    const gpStatusPill = document.getElementById('gp-status');
    if (gpStatusPill) {
      gpStatusPill.addEventListener('click', e => {
        e.stopPropagation();
        if (isModalOpen() && modalActiveTab === 'squad') closeSquadModal();
        else openSquadModal('squad');
      });
    }
    if (gpHelpClose) {
      gpHelpClose.addEventListener('click', e => {
        e.stopPropagation();
        closeSquadModal();
      });
    }
    if (gpHelpModal) {
      gpHelpModal.addEventListener('click', e => {
        if (e.target === gpHelpModal) closeSquadModal();
      });
      modalTabs.forEach(btn => {
        btn.addEventListener('click', e => {
          e.stopPropagation();
          setModalTab(btn.dataset.tab);
        });
      });
    }
    if (kbP1Toggle) {
      kbP1Toggle.addEventListener('change', () => {
        if (gamepad) gamepad.setP1KeyboardMode(kbP1Toggle.checked);
      });
    }

    // Mobile Fullscreen + Landscape Lock helper button
    const mobileFsBtn = document.getElementById('mobile-fs-btn');
    if (mobileFsBtn) {
      mobileFsBtn.addEventListener('click', async e => {
        e.stopPropagation();
        toggleFullscreenNow();
        try {
          if (screen.orientation && typeof screen.orientation.lock === 'function') {
            await screen.orientation.lock('landscape');
          }
        } catch (_) {}
      });
    }

    let currentCursorVisible = true;
    function applyCursorStyle(visible) {
      currentCursorVisible = !!visible;
      const hide = !currentCursorVisible;
      document.documentElement.classList.toggle('hide-cursor', hide);
      document.body.classList.toggle('hide-cursor', hide);
      canvas.classList.toggle('hide-cursor', hide);
      if (hide) {
        const hiddenCursor = 'url("data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=") 0 0, none';
        canvas.style.setProperty('cursor', hiddenCursor, 'important');
        document.documentElement.style.setProperty('cursor', hiddenCursor, 'important');
        document.body.style.setProperty('cursor', hiddenCursor, 'important');
      } else {
        canvas.style.setProperty('cursor', 'default', 'important');
        document.documentElement.style.removeProperty('cursor');
        document.body.style.removeProperty('cursor');
      }
    }

    const LOCK_KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyR', 'KeyT', 'KeyF', 'KeyG', 'KeyH', 'Escape'];
    let pointerLockEnabled = false;
    let pointerLockCombatActive = false;
    let pointerLockBlocked = false;
    let unloadGuardActive = false;
    let vMouseX = 0;
    let vMouseY = 0;

    function getFullscreenEl() {
      return document.fullscreenElement || document.webkitFullscreenElement || document.mozFullScreenElement || document.msFullscreenElement || null;
    }
    function isFullscreenNow() { return !!getFullscreenEl(); }
    function isFullscreenSupported() {
      const root = document.documentElement;
      if (document.fullscreenEnabled === false && document.webkitFullscreenEnabled === false) return false;
      return !!(root && (root.requestFullscreen || root.webkitRequestFullscreen || root.mozRequestFullScreen || root.msRequestFullscreen));
    }
    function isPointerLocked() {
      return (document.pointerLockElement || document.webkitPointerLockElement || document.mozPointerLockElement) === canvas;
    }
    function isPointerLockSupported() {
      return !isMobileDevice() && !!(canvas && (canvas.requestPointerLock || canvas.webkitRequestPointerLock));
    }
    function syncKeyboardLock(fsActive) {
      try {
        if (!navigator.keyboard) return;
        if (fsActive && typeof navigator.keyboard.lock === 'function') {
          Promise.resolve(navigator.keyboard.lock(LOCK_KEYS)).catch(() => {});
        } else if (!fsActive && typeof navigator.keyboard.unlock === 'function') {
          navigator.keyboard.unlock();
        }
      } catch (_) {}
    }
    function emitDisplayChange() {
      if (!runtimeReady || !host) return;
      try {
        const fs = isFullscreenNow() ? 'true' : 'false';
        const pl = isPointerLocked() ? 'true' : 'false';
        const fsSup = isFullscreenSupported() ? 'true' : 'false';
        const plSup = (isPointerLockSupported() && !pointerLockBlocked) ? 'true' : 'false';
        host.eval(
          'SendEvent("ToyDisplayChange",VariantMap({' +
          'Fullscreen=Variant(' + fs + '),' +
          'PointerLocked=Variant(' + pl + '),' +
          'FullscreenSupported=Variant(' + fsSup + '),' +
          'PointerLockSupported=Variant(' + plSup + ')}))'
        );
      } catch (_) {}
    }
    function exitPointerLockSafe() {
      if (!isPointerLocked()) return;
      try {
        const exitFn = document.exitPointerLock || document.webkitExitPointerLock || document.mozExitPointerLock;
        if (exitFn) exitFn.call(document);
      } catch (_) {}
    }
    function requestPointerLockFromGesture() {
      if (pointerLockBlocked || !pointerLockEnabled || !pointerLockCombatActive || isPointerLocked() || imeActive) return;
      if (!isPointerLockSupported()) return;
      try {
        const req = canvas.requestPointerLock || canvas.webkitRequestPointerLock;
        if (!req) return;
        let res;
        try {
          res = req.call(canvas, { unadjustedMovement: true });
        } catch (_) {
          res = req.call(canvas);
        }
        if (res && typeof res.catch === 'function') {
          res.catch(err => {
            const name = err && err.name;
            if (name === 'NotSupportedError' || name === 'SecurityError') {
              try {
                const retry = req.call(canvas);
                if (retry && typeof retry.catch === 'function') {
                  retry.catch(e2 => {
                    if (e2 && e2.name === 'SecurityError') {
                      pointerLockBlocked = true;
                      emitDisplayChange();
                    }
                  });
                }
              } catch (_) {}
            }
          });
        }
      } catch (_) {}
    }
    function toggleFullscreenNow() {
      if (isFullscreenNow()) {
        try {
          const exitFn = document.exitFullscreen || document.webkitExitFullscreen || document.mozCancelFullScreen || document.msExitFullscreen;
          if (exitFn) {
            const p = exitFn.call(document);
            if (p && typeof p.catch === 'function') p.catch(() => {});
          }
          return { ok: true, fullscreen: false, supported: true };
        } catch (err) {
          return { ok: false, fullscreen: isFullscreenNow(), supported: isFullscreenSupported(), message: String(err && err.message || err) };
        }
      }
      if (!isFullscreenSupported()) {
        return { ok: false, fullscreen: false, supported: false, message: '当前浏览器不支持全屏 API，请按 F11' };
      }
      try {
        const root = document.documentElement;
        const reqFn = root.requestFullscreen || root.webkitRequestFullscreen || root.mozRequestFullScreen || root.msRequestFullscreen;
        let p;
        try {
          p = reqFn.call(root, { navigationUI: 'hide' });
        } catch (_) {
          p = reqFn.call(root);
        }
        if (p && typeof p.catch === 'function') {
          p.catch(() => { emitDisplayChange(); });
        }
        return { ok: true, fullscreen: true, supported: true };
      } catch (err) {
        return { ok: false, fullscreen: false, supported: isFullscreenSupported(), message: '全屏请求被浏览器拦截，请按 F11' };
      }
    }
    function getDisplayState() {
      return {
        fullscreen: isFullscreenNow(),
        fullscreenSupported: isFullscreenSupported(),
        pointerLocked: isPointerLocked(),
        pointerLockSupported: isPointerLockSupported() && !pointerLockBlocked,
        keyboardLockSupported: !!(navigator.keyboard && typeof navigator.keyboard.lock === 'function'),
        inIframe: false,
      };
    }

    for (const evName of ['fullscreenchange', 'webkitfullscreenchange', 'mozfullscreenchange', 'MSFullscreenChange']) {
      document.addEventListener(evName, () => {
        const fs = isFullscreenNow();
        document.body.classList.toggle('is-fullscreen', fs);
        syncKeyboardLock(fs);
        applyViewport(true);
        positionMobileImeBar();
        applyCursorStyle(currentCursorVisible);
        emitDisplayChange();
      });
    }
    for (const evName of ['pointerlockchange', 'webkitpointerlockchange', 'mozpointerlockchange']) {
      document.addEventListener(evName, () => {
        if (isPointerLocked()) {
          vMouseX = Math.max(0, Math.min(canvas.width || 1, lastMouseXY[0] || (canvas.width * 0.5)));
          vMouseY = Math.max(0, Math.min(canvas.height || 1, lastMouseXY[1] || (canvas.height * 0.5)));
          lastMouseXY = [vMouseX, vMouseY];
        }
        applyCursorStyle(currentCursorVisible);
        emitDisplayChange();
      });
    }
    document.addEventListener('pointerlockerror', () => emitDisplayChange());
    window.addEventListener('beforeunload', e => {
      if (!unloadGuardActive) return;
      e.preventDefault();
      e.returnValue = '';
    });

    // IME + mobile input bar
    const imeBar = document.createElement('div');
    imeBar.id = 'toy-mobile-ime-bar';
    imeBar.style.cssText =
      'position:fixed;left:50%;top:8px;transform:translateX(-50%);' +
      'width:min(92vw,500px);max-width:500px;box-sizing:border-box;' +
      'display:none;align-items:center;gap:6px;padding:6px 8px;' +
      'background:rgba(10,17,22,0.96);border:1.5px solid #7dd3b0;border-radius:8px;' +
      'box-shadow:0 6px 24px rgba(0,0,0,0.65);z-index:10050;pointer-events:auto;' +
      'font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif;';

    const imeInput = document.createElement('input');
    imeInput.id = 'toy-ime-input';
    imeInput.type = 'text';
    imeInput.disabled = true;
    imeInput.tabIndex = -1;
    imeInput.autocomplete = 'off';
    imeInput.setAttribute('autocorrect', 'off');
    imeInput.setAttribute('autocapitalize', 'off');
    imeInput.setAttribute('enterkeyhint', 'send');
    imeInput.spellcheck = false;

    const imeSendBtn = document.createElement('button');
    imeSendBtn.id = 'toy-ime-send';
    imeSendBtn.type = 'button';
    imeSendBtn.textContent = '确认';
    imeSendBtn.style.cssText =
      'flex:0 0 auto;height:34px;padding:0 14px;border-radius:6px;border:1px solid #7dd3b0;' +
      'background:#1a4b3d;color:#f3f6ec;font-size:14px;font-weight:600;line-height:32px;' +
      'cursor:pointer;touch-action:manipulation;white-space:nowrap;';

    const imeCloseBtn = document.createElement('button');
    imeCloseBtn.id = 'toy-ime-close';
    imeCloseBtn.type = 'button';
    imeCloseBtn.textContent = '收起';
    imeCloseBtn.style.cssText =
      'flex:0 0 auto;height:34px;padding:0 10px;border-radius:6px;border:1px solid rgba(180,202,196,0.35);' +
      'background:#16232a;color:#b8c8c4;font-size:13px;line-height:32px;' +
      'cursor:pointer;touch-action:manipulation;white-space:nowrap;';

    const DESKTOP_IME_STYLE =
      'position:fixed;left:50%;top:28%;width:2px;height:24px;opacity:0.001;font-size:16px;' +
      'border:0;padding:0;margin:0;outline:none;background:transparent;color:transparent;' +
      'caret-color:transparent;pointer-events:none;z-index:9999;';
    const MOBILE_IME_INPUT_STYLE =
      'flex:1 1 auto;min-width:0;height:34px;padding:0 10px;border-radius:6px;' +
      'border:1px solid rgba(125,211,176,0.55);background:#0c1419;color:#f3f6ec;' +
      'font-size:16px;line-height:34px;outline:none;caret-color:#7dd3b0;' +
      'pointer-events:auto;opacity:1;touch-action:manipulation;-webkit-user-select:text;user-select:text;';

    imeInput.style.cssText = DESKTOP_IME_STYLE;
    document.body.appendChild(imeInput);
    imeBar.appendChild(imeSendBtn);
    imeBar.appendChild(imeCloseBtn);
    document.body.appendChild(imeBar);

    let imeActive = false;
    let imeComposing = false;
    let imeMobileBarMode = false;
    let lastPointerType = isMobileDevice() ? 'touch' : 'mouse';

    function shouldUseMobileImeBar() {
      return isMobileDevice() || lastPointerType === 'touch';
    }
    function positionMobileImeBar() {
      if (!imeMobileBarMode) return;
      imeBar.style.top = '10px';
      imeBar.style.left = '50%';
      imeBar.style.transform = 'translateX(-50%)';
      imeBar.style.width = 'min(92vw, 480px)';
    }
    function syncMobileImeValueToLua() {
      if (!runtimeReady || !host) return;
      host.text('\x01' + (imeInput.value || ''));
    }
    function commitMobileImeAndSubmit() {
      imeComposing = false;
      syncMobileImeValueToLua();
      if (runtimeReady && host) {
        const enterCode = KEY_MAP.Enter;
        host.key(true, enterCode, false);
        host.key(false, enterCode, false);
      }
    }

    for (const evName of ['pointerdown', 'pointermove', 'pointerup', 'touchstart', 'touchmove', 'touchend', 'mousedown', 'mouseup', 'click']) {
      imeBar.addEventListener(evName, e => e.stopPropagation());
    }
    imeSendBtn.addEventListener('click', e => {
      e.preventDefault();
      e.stopPropagation();
      commitMobileImeAndSubmit();
    });
    imeCloseBtn.addEventListener('click', e => {
      e.preventDefault();
      e.stopPropagation();
      imeActive = false;
      imeMobileBarMode = false;
      imeBar.style.display = 'none';
      if (imeInput.parentNode === imeBar) {
        imeInput.style.cssText = DESKTOP_IME_STYLE;
        document.body.appendChild(imeInput);
      }
      imeInput.disabled = true;
      imeInput.blur();
      ensureCanvasFocus();
    });

    function ensureCanvasFocus() {
      if (imeActive || isModalOpen()) return;
      try {
        if (!document.hasFocus()) window.focus();
        if (document.activeElement !== canvas) canvas.focus({ preventScroll: true });
      } catch (_) {}
    }

    const platform = {
      name: getPlatformName(),
      mobile: isMobileDevice(),
      getPlatformName,
      isMobile: isMobileDevice,
      getSafeInsets: () => safeInsetsPhys,
      getMenuRect: () => null,
      onBeforeFrame(dt) {
        if (gamepad) gamepad.tick(dt);
      },
      gamepadPoll() {
        return gamepad ? gamepad.poll() : null;
      },
      gamepadSetMode(mode, subMode) {
        document.body.dataset.scene = subMode || mode || 'title';
        if (gamepad) gamepad.setMode(mode, subMode);
      },
      gamepadRumble(strong, weak, ms, slot) {
        if (gamepad) gamepad.rumble(strong, weak, ms, slot);
      },
      setRenderQuality(mode) {
        const enabled = mode === 'high';
        if (highResolution === enabled) return;
        highResolution = enabled;
        requestAnimationFrame(() => applyViewport(true));
      },
      now: () => performance.now(),
      raf: cb => requestAnimationFrame(cb),
      async loadAsset(path) {
        const resp = await fetch('/static/whiteout/assets/' + path);
        if (!resp.ok) throw Error(resp.status + ' loading ' + path);
        return resp.arrayBuffer();
      },
      prepareSound: audioSys.prepareSound,
      getPreparedSoundMeta: audioSys.getPreparedSoundMeta,
      createAudio: audioSys.createVoice,
      resumeAudio: audioSys.resume,
      save: storage.save,
      deleteSave: storage.remove,
      copyText(value) {
        const text = String(value == null ? '' : value);
        if (!text) return false;
        try {
          if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
            navigator.clipboard.writeText(text).catch(() => {});
            return true;
          }
        } catch (_) {}
        return false;
      },
      vibrate(ms) {
        try { if (navigator.vibrate) navigator.vibrate(ms || 15); } catch (_) {}
      },
      setCursorVisible(visible) {
        applyCursorStyle(visible);
      },
      toggleFullscreen() {
        return toggleFullscreenNow();
      },
      getDisplayState() {
        return getDisplayState();
      },
      setPointerLock(opts) {
        const o = (opts && typeof opts === 'object') ? opts : {};
        if (o.enabled !== undefined) pointerLockEnabled = !!o.enabled;
        if (o.combatActive !== undefined) pointerLockCombatActive = !!o.combatActive;
        if (!pointerLockEnabled || !pointerLockCombatActive) {
          exitPointerLockSafe();
        }
        return { ok: true, locked: isPointerLocked(), supported: isPointerLockSupported() && !pointerLockBlocked };
      },
      setUnloadGuard(active) {
        unloadGuardActive = !!active;
        return unloadGuardActive;
      },
      keyboard(visible, opts) {
        imeActive = !!visible;
        imeComposing = false;
        const o = (opts && typeof opts === 'object') ? opts : {};
        try {
          if (imeActive) {
            const useBar = shouldUseMobileImeBar();
            imeMobileBarMode = useBar;
            imeInput.disabled = false;
            imeInput.tabIndex = 0;
            if (useBar) {
              imeInput.placeholder = o.placeholder || '点击此处输入文字…';
              imeInput.maxLength = Number(o.maxLen) > 0 ? Number(o.maxLen) : 50;
              imeSendBtn.textContent = o.submitLabel || '确认';
              if (typeof o.text === 'string') imeInput.value = o.text;
              imeInput.style.cssText = MOBILE_IME_INPUT_STYLE;
              if (imeInput.parentNode !== imeBar) imeBar.insertBefore(imeInput, imeSendBtn);
              positionMobileImeBar();
              imeBar.style.display = 'flex';
            } else {
              imeBar.style.display = 'none';
              if (imeInput.parentNode === imeBar) document.body.appendChild(imeInput);
              imeInput.style.cssText = DESKTOP_IME_STYLE;
              imeInput.value = '';
            }
            imeInput.focus({ preventScroll: true });
          } else {
            imeMobileBarMode = false;
            imeBar.style.display = 'none';
            if (imeInput.parentNode === imeBar) document.body.appendChild(imeInput);
            imeInput.style.cssText = DESKTOP_IME_STYLE;
            imeInput.value = '';
            imeInput.disabled = true;
            imeInput.tabIndex = -1;
            if (document.activeElement === imeInput) imeInput.blur();
            ensureCanvasFocus();
          }
        } catch (_) {}
        return true;
      },
    };

    host = ToyHost.create(platform, manifest.assets || {});

    setProgress(22, '加载 WebAssembly 引擎…');
    if (typeof WebAssembly === 'undefined') throw Error('当前浏览器不支持 WebAssembly');
    if (typeof WebGL2RenderingContext === 'undefined') throw Error('当前浏览器不支持 WebGL2 渲染');
    if (typeof window.createToyRuntime !== 'function') {
      setProgress(24, '正在获取引擎内核…');
      await loadScriptWithRetry(runtimeJsPath, 2, () => typeof window.createToyRuntime === 'function');
    }
    if (typeof window.createToyRuntime !== 'function') {
      throw Error('引擎内核未加载完成（createToyRuntime unavailable）');
    }
    const stderrRing = [];
    const mod = await window.createToyRuntime({
      canvas,
      locateFile: path => (path === 'ToyRuntime.wasm' ? runtimeWasmPath : path),
      SetRendererSize() {},
      print: text => console.log('[Lua]', text),
      printErr: text => {
        stderrRing.push(String(text));
        if (stderrRing.length > 80) stderrRing.shift();
        console.error('[Lua]', text);
      },
    });
    host.attach(mod);

    setProgress(45, '解压游戏脚本…');
    const codeResp = await fetch(manifest.codePack.path);
    if (!codeResp.ok) throw Error('Failed to fetch ' + manifest.codePack.path);
    ToyHost.unpack(mod.FS, await codeResp.arrayBuffer(), manifest.codePack);

    const packs = manifest.assetPacks || [];
    for (let i = 0; i < packs.length; i++) {
      const pack = packs[i];
      const pct = 50 + Math.round(((i + 1) / Math.max(1, packs.length)) * 32);
      setProgress(pct, `解压游戏资源 (${i + 1}/${packs.length})…`);
      const resp = await fetch(pack.path);
      if (!resp.ok) throw Error('Failed to fetch ' + pack.path);
      const entries = ToyHost.unpack(mod.FS, await resp.arrayBuffer(), pack);
      for (const e of entries) {
        if (e.path.startsWith('/game/assets/')) {
          host.registerBundled(e.path.slice('/game/assets/'.length));
        }
      }
    }

    setProgress(86, '同步本地存档…');
    await storage.restoreInto(mod.FS);

    setProgress(93, '启动游戏画面…');
    window.addEventListener('keydown', e => {
      if (imeActive && document.activeElement === imeInput) return;
      const isBrowserReserved =
        e.code === 'F5' || e.code === 'F11' || e.code === 'F12' ||
        ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.code === 'KeyI' || e.code === 'KeyJ' || e.code === 'KeyC')) ||
        ((e.ctrlKey || e.metaKey) && e.code === 'KeyL');
      if (isBrowserReserved) e.stopImmediatePropagation();
    }, true);

    const vp = applyViewport(false);
    mod._sea_configure(vp.physW, vp.physH, vp.dpr);
    mod.callMain([]);
    applyCursorStyle(true);
    if (manifest.title) document.title = manifest.title;
    runtimeReady = true;

    const entryScript = manifest.entry || 'scripts/main.lua';
    host.eval(`dofile("/bootstrap.lua"); dofile("/game/${entryScript}"); Start()`);

    function toCanvasXY(event) {
      const rect = canvas.getBoundingClientRect();
      let cx, cy;
      if (rotatedCanvas) {
        const sy = rect.height > 0 ? canvas.width / rect.height : 1;
        const sx = rect.width > 0 ? canvas.height / rect.width : 1;
        cx = (event.clientY - rect.top) * sy;
        cy = (rect.right - event.clientX) * sx;
      } else {
        const sx = rect.width > 0 ? canvas.width / rect.width : 1;
        const sy = rect.height > 0 ? canvas.height / rect.height : 1;
        cx = (event.clientX - rect.left) * sx;
        cy = (event.clientY - rect.top) * sy;
      }
      return [Number.isFinite(cx) ? cx : 0, Number.isFinite(cy) ? cy : 0];
    }

    canvas.oncontextmenu = () => false;
    canvas.addEventListener('contextmenu', e => {
      e.preventDefault();
      e.stopPropagation();
    }, { capture: true, passive: false });

    // Prevent mobile Safari/Chrome rubber-band scroll & pinch-zoom while allowing modal/IME touch
    document.addEventListener('touchstart', e => {
      if (e.target && (e.target.closest('#gp-help-modal') || e.target.closest('#toy-mobile-ime-bar') || e.target.closest('#whiteout-bar'))) return;
      if (e.touches && e.touches.length > 1) e.preventDefault();
    }, { passive: false });
    document.addEventListener('touchmove', e => {
      if (e.target && (e.target.closest('#gp-help-modal') || e.target.closest('#toy-mobile-ime-bar'))) return;
      e.preventDefault();
    }, { passive: false });
    document.addEventListener('gesturestart', e => e.preventDefault(), { passive: false });

    const heldMouseButtons = new Set();
    const activeTouches = new Set();
    let lastMouseXY = [0, 0];
    function releaseAllMouse() {
      if (!heldMouseButtons.size) return;
      for (const btn of heldMouseButtons) {
        host.mouse(2, btn, lastMouseXY[0], lastMouseXY[1]);
      }
      heldMouseButtons.clear();
    }

    let audioPrewarmed = false;
    function unlockAndPrewarmAudio() {
      audioSys.resume();
      if (audioPrewarmed) return;
      audioPrewarmed = true;
      const allAssets = Object.keys(manifest.assets || {});
      const audioPaths = allAssets.filter(p => /\.(wav|mp3|ogg)$/i.test(p));
      let idx = 0;
      function nextBatch() {
        const slice = audioPaths.slice(idx, idx + 6);
        idx += 6;
        if (!slice.length) return;
        Promise.all(slice.map(p => {
          try {
            const bytes = mod.FS.readFile('/game/assets/' + p);
            return audioSys.prepareSound(p, bytes);
          } catch (_) { return null; }
        })).then(() => setTimeout(nextBatch, 30));
      }
      nextBatch();
    }

    canvas.addEventListener('pointerenter', () => {
      ensureCanvasFocus();
      applyCursorStyle(currentCursorVisible);
    });

    canvas.addEventListener('pointerdown', e => {
      if (gamepad) gamepad.onMouseOrKey();
      lastPointerType = e.pointerType || lastPointerType;
      e.preventDefault();
      if (e.button === 2) e.stopPropagation();
      ensureCanvasFocus();
      unlockAndPrewarmAudio();
      if (e.pointerType === 'touch' || e.button === 2) {
        try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
      }
      const lockedNow = (e.pointerType !== 'touch') && isPointerLocked();
      const [x, y] = lockedNow ? [vMouseX, vMouseY] : toCanvasXY(e);
      if (e.pointerType === 'touch') {
        activeTouches.add(e.pointerId);
        host.touch(0, e.pointerId, x, y, e.pressure || 1);
      } else {
        lastMouseXY = [x, y];
        vMouseX = x;
        vMouseY = y;
        heldMouseButtons.add(e.button);
        host.mouse(0, 0, x, y);
        host.mouse(1, e.button, x, y);
        if (e.button === 0 && !lockedNow && !currentCursorVisible && pointerLockEnabled && pointerLockCombatActive) {
          requestPointerLockFromGesture();
        }
      }
    }, { passive: false });

    canvas.addEventListener('pointermove', e => {
      if (e.pointerType === 'touch') {
        const [x, y] = toCanvasXY(e);
        if (!activeTouches.has(e.pointerId)) return;
        e.preventDefault();
        host.touch(1, e.pointerId, x, y, e.pressure || 1);
      } else {
        if (gamepad && (Math.abs(e.movementX || 0) > 1 || Math.abs(e.movementY || 0) > 1)) {
          gamepad.onMouseOrKey();
        }
        if (e.buttons & 2) {
          e.preventDefault();
          e.stopPropagation();
        }
        let x, y;
        if (isPointerLocked()) {
          const rect = canvas.getBoundingClientRect();
          const sx = rect.width > 0 ? canvas.width / rect.width : (window.devicePixelRatio || 1);
          const sy = rect.height > 0 ? canvas.height / rect.height : (window.devicePixelRatio || 1);
          const rawDx = Math.max(-240, Math.min(240, Number(e.movementX) || 0));
          const rawDy = Math.max(-240, Math.min(240, Number(e.movementY) || 0));
          vMouseX = Math.max(0, Math.min(canvas.width || 1, vMouseX + rawDx * sx));
          vMouseY = Math.max(0, Math.min(canvas.height || 1, vMouseY + rawDy * sy));
          x = vMouseX;
          y = vMouseY;
        } else {
          const pt = toCanvasXY(e);
          x = pt[0];
          y = pt[1];
          vMouseX = x;
          vMouseY = y;
        }
        lastMouseXY = [x, y];
        ensureCanvasFocus();
        host.mouse(0, 0, x, y);
      }
    }, { passive: false });

    function finishPointer(e, isCancel) {
      const lockedNow = (e.pointerType !== 'touch') && isPointerLocked();
      const [x, y] = lockedNow ? [vMouseX, vMouseY] : toCanvasXY(e);
      if (e.pointerType === 'touch') {
        if (!activeTouches.delete(e.pointerId)) return;
        host.touch(isCancel ? 3 : 2, e.pointerId, x, y, 0);
      } else {
        lastMouseXY = [x, y];
        heldMouseButtons.delete(e.button);
        host.mouse(2, e.button, x, y);
      }
    }

    canvas.addEventListener('pointerup', e => {
      e.preventDefault();
      if (e.button === 2) e.stopPropagation();
      try {
        if (canvas.hasPointerCapture && canvas.hasPointerCapture(e.pointerId)) {
          canvas.releasePointerCapture(e.pointerId);
        }
      } catch (_) {}
      finishPointer(e, false);
      if (imeActive && !imeInput.disabled && document.activeElement !== imeInput) {
        try { imeInput.focus({ preventScroll: true }); } catch (_) {}
      } else {
        ensureCanvasFocus();
      }
    }, { passive: false });

    canvas.addEventListener('pointercancel', e => finishPointer(e, true));
    canvas.addEventListener('lostpointercapture', e => finishPointer(e, true));

    canvas.addEventListener('wheel', e => {
      e.preventDefault();
      const dir = e.deltaY < 0 ? 1 : (e.deltaY > 0 ? -1 : 0);
      if (dir !== 0) host.wheel(dir);
    }, { passive: false });

    const heldKeys = new Set();
    function releaseAllKeys() {
      if (!heldKeys.size) return;
      for (const code of heldKeys) host.key(false, code, false);
      heldKeys.clear();
    }

    imeInput.addEventListener('compositionstart', () => { imeComposing = true; });
    imeInput.addEventListener('compositionend', () => {
      imeComposing = false;
      if (imeMobileBarMode) {
        syncMobileImeValueToLua();
      } else {
        const v = imeInput.value;
        imeInput.value = '';
        if (v && runtimeReady) host.text(v);
      }
    });
    imeInput.addEventListener('input', () => {
      if (imeComposing) return;
      if (imeMobileBarMode) {
        syncMobileImeValueToLua();
      } else {
        const v = imeInput.value;
        imeInput.value = '';
        if (v && runtimeReady) host.text(v);
      }
    });
    for (const type of ['keypress', 'keyup']) {
      imeInput.addEventListener(type, e => e.stopPropagation());
    }
    imeInput.addEventListener('keydown', e => {
      e.stopPropagation();
      if (imeComposing || e.isComposing || e.keyCode === 229) return;
      if (imeMobileBarMode) {
        if (e.code === 'Enter' || e.code === 'NumpadEnter' || e.key === 'Enter') {
          e.preventDefault();
          commitMobileImeAndSubmit();
        } else if (e.code === 'Escape' || e.key === 'Escape') {
          e.preventDefault();
          const esc = KEY_MAP.Escape;
          if (esc && runtimeReady) {
            host.key(true, esc, false);
            host.key(false, esc, false);
          }
        }
        return;
      }
      if (e.code === 'Backspace' || e.code === 'Enter' || e.code === 'NumpadEnter' || e.code === 'Escape' || e.code === 'Tab') {
        e.preventDefault();
        const code = KEY_MAP[e.code];
        if (code && runtimeReady) {
          host.key(true, code, e.repeat);
          host.key(false, code, false);
        }
      }
    });

    window.addEventListener('keydown', e => {
      if (isModalOpen()) {
        if (e.code === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          closeSquadModal();
        }
        return;
      }
      if (gamepad) gamepad.onMouseOrKey();
      unlockAndPrewarmAudio();
      if (imeActive && document.activeElement === imeInput) return;
      const code = KEY_MAP[e.code];
      if (code) {
        const isDevOrNavShortcut =
          e.code === 'F5' || e.code === 'F12' || e.code === 'F11' ||
          ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.code === 'KeyI' || e.code === 'KeyJ' || e.code === 'KeyC')) ||
          ((e.ctrlKey || e.metaKey) && e.code === 'KeyL');
        if (isDevOrNavShortcut) {
          e.stopImmediatePropagation();
          return;
        }
        if (!e.metaKey && !e.altKey) e.preventDefault();
        heldKeys.add(code);
        host.key(true, code, e.repeat);
      }
      if (e.key && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        host.text(e.key);
      }
    }, true);

    window.addEventListener('keyup', e => {
      if (imeActive && document.activeElement === imeInput) return;
      const code = KEY_MAP[e.code];
      if (code) {
        heldKeys.delete(code);
        host.key(false, code, false);
      }
    }, true);

    function cancelTouches() {
      for (const id of activeTouches) host.touch(3, id, 0, 0, 0);
      activeTouches.clear();
    }
    window.addEventListener('blur', () => {
      cancelTouches();
      releaseAllKeys();
      releaseAllMouse();
    });
    window.addEventListener('focus', () => {
      ensureCanvasFocus();
      applyCursorStyle(currentCursorVisible);
    });
    const handleViewportChange = () => {
      applyViewport(true);
      positionMobileImeBar();
      applyCursorStyle(currentCursorVisible);
    };
    window.addEventListener('resize', handleViewportChange);
    window.addEventListener('orientationchange', () => setTimeout(handleViewportChange, 120));
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', handleViewportChange);
      window.visualViewport.addEventListener('scroll', handleViewportChange);
    }
    document.addEventListener('visibilitychange', () => {
      const visible = !document.hidden;
      if (!visible) {
        cancelTouches();
        releaseAllKeys();
        releaseAllMouse();
      }
      host.focus(visible);
      if (visible) {
        ensureCanvasFocus();
        applyCursorStyle(currentCursorVisible);
      }
    });

    window.__makerToy = { host, mod, canvas, manifest, storage, gamepad };

    host.startLoop(() => {
      setProgress(100, '就绪');
      if (loaderEl) loaderEl.classList.add('hidden');
      ensureCanvasFocus();
      applyCursorStyle(currentCursorVisible);
      window.__toyReady = true;
      document.body.dataset.toyReady = 'true';
    }, err => {
      const detail = stderrRing.length ? '\n\n' + stderrRing.join('\n') : '';
      const build = [manifest.codePack.path, runtimeWasmPath, canvas.width + '×' + canvas.height].join(' · ');
      showError(String((err && (err.message || err)) || err) + '\n' + build + detail + (err && err.stack ? '\n\n' + err.stack : ''));
    });
  } catch (err) {
    showError(err);
  }
})();
