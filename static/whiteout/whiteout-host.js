/* Offline runtime host bridge between ToyRuntime (WASM/Lua) and browser IO + Gamepad. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ToyHost = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function decodeUtf8(bytes) {
    return new TextDecoder().decode(bytes);
  }

  function bytesOf(value) {
    if (ArrayBuffer.isView(value)) return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
    if (value instanceof ArrayBuffer) return new Uint8Array(value);
    throw Error('Expected ArrayBuffer or TypedArray');
  }

  function adler32(bytes) {
    let a = 1, b = 0;
    for (let start = 0; start < bytes.length; start += 5552) {
      const end = Math.min(start + 5552, bytes.length);
      for (let i = start; i < end; i++) { a += bytes[i]; b += a; }
      a %= 65521;
      b %= 65521;
    }
    return ((b << 16) | a) >>> 0;
  }

  function unpack(FS, buffer, expectedMeta) {
    let bytes = bytesOf(buffer);
    if (expectedMeta && expectedMeta.compressedBytes) {
      if (!globalThis.ToyInflate || !globalThis.ToyInflate.unzlibSync) {
        throw Error('ToyInflate is missing');
      }
      bytes = globalThis.ToyInflate.unzlibSync(bytes);
    }
    if (expectedMeta && expectedMeta.expandedBytes !== undefined) {
      if (bytes.length !== expectedMeta.expandedBytes || adler32(bytes) !== expectedMeta.adler32) {
        throw Error('Pack integrity check failed: ' + (expectedMeta.path || 'pack'));
      }
    }
    if (bytes.length < 12) throw Error('Truncated pack header');
    const magic = String.fromCharCode.apply(null, bytes.subarray(0, 8));
    if (magic !== 'SEACODE1') throw Error('Invalid pack header: ' + magic);
    const headerLen = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(8, true);
    if (headerLen > bytes.length - 12) throw Error('Truncated pack index');
    const entries = JSON.parse(decodeUtf8(bytes.subarray(12, 12 + headerLen)));
    if (!Array.isArray(entries)) throw Error('Invalid pack index');

    const directories = new Set(['/']);
    for (const entry of entries) {
      const dir = entry.path.slice(0, entry.path.lastIndexOf('/')) || '/';
      if (!directories.has(dir)) {
        FS.mkdirTree(dir);
        directories.add(dir);
      }
      const start = 12 + headerLen + entry.offset;
      const slice = bytes.subarray(start, start + entry.size);
      FS.writeFile(entry.path, slice, { canOwn: true });
    }
    FS.mkdirTree('/save');
    FS.mkdirTree('/game/assets');
    return entries;
  }

  function inspectWavMeta(bytes) {
    if (!bytes || bytes.length < 44) return null;
    if (bytes[0] !== 0x52 || bytes[1] !== 0x49 || bytes[2] !== 0x46 || bytes[3] !== 0x46) return null;
    if (bytes[8] !== 0x57 || bytes[9] !== 0x41 || bytes[10] !== 0x56 || bytes[11] !== 0x45) return null;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let pos = 12, sampleRate = 44100, byteRate = 0, dataSize = 0;
    while (pos + 8 <= bytes.length) {
      const id = String.fromCharCode(bytes[pos], bytes[pos + 1], bytes[pos + 2], bytes[pos + 3]);
      const sz = view.getUint32(pos + 4, true);
      if (id === 'fmt ' && pos + 24 <= bytes.length) {
        sampleRate = view.getUint32(pos + 12, true) || 44100;
        byteRate = view.getUint32(pos + 16, true) || 0;
      } else if (id === 'data') {
        dataSize = sz;
        break;
      }
      pos += 8 + sz + (sz & 1);
    }
    if (byteRate > 0 && dataSize > 0) {
      return { duration: Math.max(0.02, dataSize / byteRate), frequency: sampleRate };
    }
    return null;
  }

  function create(platform, assets) {
    let mod = null;
    let frameRate = 60;
    let paused = false;
    let stopped = false;
    const pending = new Map();
    const loaded = new Set();
    const voices = new Map();
    const masterGain = {};
    let nextVoice = 0;
    const stats = { frames: 0, errors: [], assets: 0, started: 0 };

    function load(path) {
      if (loaded.has(path)) return Promise.resolve();
      if (pending.has(path)) return pending.get(path);
      const target = '/game/assets/' + path;
      const info = assets[path];
      if (!info) return Promise.reject(Error('Resource missing from manifest: ' + path));
      const promise = Promise.resolve().then(async () => {
        const data = new Uint8Array(await platform.loadAsset(path, info));
        mod.FS.mkdirTree(target.slice(0, target.lastIndexOf('/')));
        mod.FS.writeFile(target, data, { canOwn: true });
        loaded.add(path);
        ++stats.assets;
      });
      pending.set(path, promise);
      promise.then(() => pending.delete(path), () => pending.delete(path));
      return promise;
    }

    function reply(args, operation) {
      Promise.resolve(operation).then(
        result => {
          if (mod) mod.ccall('sea_reply', null, ['number', 'number', 'string'], [args.requestId, 1, JSON.stringify(result || {})]);
        },
        error => {
          stats.errors.push(String(error));
          if (mod) mod.ccall('sea_reply', null, ['number', 'number', 'string'], [args.requestId, 0, JSON.stringify({ message: String(error) })]);
        }
      );
      return null;
    }

    function voice(id) {
      if (!voices.has(id)) throw Error('Unknown audio voice ' + id);
      return voices.get(id);
    }

    function applyGain(v) {
      const mMaster = masterGain.Master === undefined ? 1 : masterGain.Master;
      const mKind = masterGain[v.kind] === undefined ? 1 : masterGain[v.kind];
      v.audio.setGain(paused ? 0 : Math.max(0, Math.min(1, v.gain * mMaster * mKind)));
    }

    const host = {
      stats,
      load,
      attach(module) {
        mod = module;
        module.ToyHost = host;
        module.SeaHost = host;
      },
      registerBundled(path) {
        loaded.add(path);
      },
      wsHasEvents() {
        return false;
      },
      audioPlaying(id) {
        const v = voices.get(id);
        return !!(v && v.audio && v.audio.playing());
      },
      invoke(op, args) {
        switch (op) {
          case 'info':
            return {
              platform: platform.getPlatformName ? platform.getPlatformName() : platform.name,
              mobile: platform.isMobile ? platform.isMobile() : !!platform.mobile,
              assets,
              menuRect: platform.getMenuRect ? platform.getMenuRect() : null,
              safeInsets: platform.getSafeInsets ? platform.getSafeInsets() : { left: 0, top: 0, right: 0, bottom: 0 },
            };
          case 'asset':
            return reply(args, load(args.path));
          case 'sound':
            return reply(args, load(args.path).then(() => platform.prepareSound(args.path, mod.FS.readFile('/game/assets/' + args.path))));
          case 'soundSync': {
            const fullPath = '/game/assets/' + args.path;
            let bytes;
            try { bytes = mod.FS.readFile(fullPath); } catch (_) { return { ok: false }; }
            const wav = inspectWavMeta(bytes);
            const cached = platform.getPreparedSoundMeta ? platform.getPreparedSoundMeta(args.path) : null;
            if (!cached) {
              Promise.resolve(platform.prepareSound(args.path, bytes)).catch(() => {});
            }
            return {
              ok: true,
              duration: (cached && cached.duration) || (wav && wav.duration) || 1.0,
              frequency: (cached && cached.frequency) || (wav && wav.frequency) || 44100,
            };
          }
          case 'save':
            platform.save(args.name, mod.FS.readFile(args.path, { encoding: 'utf8' }));
            return true;
          case 'deleteSave':
            if (platform.deleteSave) platform.deleteSave(args.name);
            return true;
          case 'frameRate':
            frameRate = Math.max(1, Math.min(120, Number(args.fps) || 60));
            return frameRate;
          case 'renderQuality':
            platform.setRenderQuality(args.mode);
            return true;
          case 'audioCreate': {
            const id = ++nextVoice;
            voices.set(id, { audio: platform.createAudio(), gain: 1, kind: 'Effect' });
            return id;
          }
          case 'audioKind': {
            const v = voice(args.id);
            v.kind = args.kind || 'Effect';
            applyGain(v);
            return true;
          }
          case 'audioPlay': {
            const v = voice(args.id);
            v.gain = args.gain === undefined ? 1 : args.gain;
            applyGain(v);
            Promise.resolve(v.audio.play(args.path, !!args.looped, args.frequency || 0, args.pan || 0)).catch(() => {});
            return true;
          }
          case 'audioStop':
            voice(args.id).audio.stop();
            return true;
          case 'audioPlaying':
            return voice(args.id).audio.playing();
          case 'audioGain': {
            const v = voice(args.id);
            v.gain = args.gain;
            applyGain(v);
            return true;
          }
          case 'audioFrequency':
            voice(args.id).audio.setFrequency(args.frequency);
            return true;
          case 'audioDispose':
            voice(args.id).audio.dispose();
            voices.delete(args.id);
            return true;
          case 'audioMasterGain':
            masterGain[args.kind || 'Master'] = args.gain;
            for (const v of voices.values()) applyGain(v);
            return true;
          case 'audioResume':
            if (platform.resumeAudio) platform.resumeAudio();
            return true;
          case 'keyboard':
            return platform.keyboard ? platform.keyboard(!!args.visible, args) : true;
          case 'copyText':
            return platform.copyText ? platform.copyText(args && args.text) : false;
          case 'openUrl':
            return false;
          case 'takeLinkReturn':
            return null;
          case 'cursor':
            if (platform.setCursorVisible) platform.setCursorVisible(!!args.visible);
            return true;
          case 'toggleFullscreen':
            return platform.toggleFullscreen ? platform.toggleFullscreen() : { ok: false, fullscreen: false, supported: false };
          case 'displayState':
            return platform.getDisplayState ? platform.getDisplayState() : { fullscreen: false, fullscreenSupported: false, pointerLocked: false, pointerLockSupported: false, keyboardLockSupported: false, inIframe: false };
          case 'pointerLock':
            return platform.setPointerLock ? platform.setPointerLock(args) : { ok: false, locked: false, supported: false };
          case 'unloadGuard':
            return platform.setUnloadGuard ? platform.setUnloadGuard(!!(args && args.active)) : false;
          case 'vibrate':
            if (platform.vibrate) platform.vibrate(args.ms || 15);
            return true;
          case 'gamepadPoll':
            return platform.gamepadPoll ? platform.gamepadPoll() : null;
          case 'gamepadMode':
            if (platform.gamepadSetMode) platform.gamepadSetMode(args && args.mode, args && args.subMode);
            return true;
          case 'gamepadRumble':
            if (platform.gamepadRumble) platform.gamepadRumble(args && args.strong, args && args.weak, args && args.ms, args && args.slot);
            return true;
          case 'toySubmitScore':
          case 'toyGetRankList':
          case 'toyGetMyRank':
          case 'toyGetUserProfile':
          case 'toyShareRoom':
          case 'toySocialStatus':
            return reply(args, Promise.resolve({ available: false }));
          case 'toyCheckInputSafety':
            return reply(args, Promise.resolve({ available: false, checked: false, allowed: true, text: (args && args.text) || '' }));
          case 'wsConfig':
            return { enabled: false, serverUrl: '', roomCode: '', inBilibili: false };
          case 'wsConnect':
          case 'wsSend':
            return false;
          case 'wsPoll':
            return [];
          case 'wsClose':
            return true;
          case 'wsState':
            return { state: 'closed', url: '' };
          case 'toySocialConfig':
            return { enabled: false };
          case 'toyNavigate':
            return { ok: false, mode: 'offline' };
          default:
            throw Error('Unimplemented host operation: ' + op);
        }
      },
      eval(source) {
        if (mod.ccall('sea_eval', 'number', ['string'], [source]) !== 0) {
          throw Error('Lua execution failed; see console for traceback');
        }
      },
      resize(w, h, dpr) {
        if (mod) mod._sea_resize(w, h, dpr);
      },
      touch(kind, id, x, y, pressure) {
        if (mod) mod._sea_touch(kind, id, x, y, pressure || 0);
      },
      mouse(kind, button, x, y) {
        if (mod) mod._sea_mouse(kind, button, x, y);
      },
      wheel(delta) {
        if (mod) mod._sea_wheel(delta);
      },
      key(down, keyCode, repeat) {
        if (mod) mod._sea_key(down ? 1 : 0, keyCode, repeat ? 1 : 0);
      },
      text(str) {
        if (mod && str) mod.ccall('sea_text', null, ['string'], [str]);
      },
      focus(visible) {
        paused = !visible;
        for (const v of voices.values()) applyGain(v);
        if (mod) {
          try {
            host.eval('SendEvent("InputFocus",VariantMap({Focus=Variant(' + !!visible + '),Minimized=Variant(' + !visible + ')}))');
          } catch (_) {}
        }
      },
      stop() {
        stopped = true;
        if (mod) {
          try { host.eval('if Stop then Stop() end'); } catch (_) {}
        }
      },
      startLoop(onFirstFrame, onError) {
        let last = 0;
        let prevRaf = 0;
        let estRefreshMs = 16.67;
        let nextRender = 0;
        let firstFrame = true;
        stats.started = platform.now();

        function frame(now) {
          if (stopped) return;
          platform.raf(frame);
          if (prevRaf > 0) {
            const rafGap = now - prevRaf;
            if (rafGap >= 3 && rafGap <= 40) {
              estRefreshMs = estRefreshMs * 0.85 + rafGap * 0.15;
            }
          }
          prevRaf = now;
          if (paused) { last = 0; nextRender = 0; return; }

          const targetFps = Math.max(1, Math.min(120, frameRate || 60));
          const interval = 1000 / targetFps;
          const needPace = (targetFps < 60) || (estRefreshMs < interval - 2.0);
          if (needPace && nextRender > 0 && now < nextRender - 2.2) return;

          const dt = (last && (now - last) < 250) ? Math.min(0.1, Math.max(0.001, (now - last) / 1000)) : 1 / 60;
          last = now;
          if (needPace) {
            nextRender = nextRender ? nextRender + interval : now + interval;
            if (nextRender < now - interval || nextRender > now + interval * 2) {
              nextRender = now + interval;
            }
          } else {
            nextRender = 0;
          }
          try {
            if (platform.onBeforeFrame) platform.onBeforeFrame(dt);
            if (mod._sea_tick(dt)) throw Error('Native Lua/render frame failed');
            ++stats.frames;
            if (firstFrame) {
              firstFrame = false;
              if (onFirstFrame) onFirstFrame();
            }
          } catch (error) {
            stopped = true;
            stats.errors.push(String(error));
            if (onError) onError(error);
            else console.error('[ToyHost] frame failed:', error);
          }
        }
        platform.raf(frame);
      },
    };
    return host;
  }

  return { create, unpack, adler32 };
});
