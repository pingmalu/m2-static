/*********************************
 * 功能：对比列跟随主表表头
 * 滚动时对比列保持 position:fixed，top 跟主表表头的视口坐标走，
 * 一直到贴住导航下沿后一起吸顶。不再在 absolute / fixed 之间切换，
 * 所以越过原来的 63px 阈值不会跳一下。
 * 搜索框聚焦会把导航拉回来，这里在同一帧把两侧表头重新对齐。
 **********************************/
(function () {
  'use strict';

  var NAV = 32;
  var FOLLOW_MS = 220;
  var scheduled = false;
  var followUntil = 0;

  // 对比列与右侧说明栏同宽：平时用 --bm-hist-w，
  // 只有当对比列某一行真放不下时，才把 --bm-chose-w 调大（主表同步收窄，
  // 对比列左侧始终与主表右侧对齐）。上限：60% 视口 / 720px，且主表至少留 320px。
  var CHOSE_MIN_W = 212;
  var CHOSE_MAX_W = 720;
  var MAIN_MIN_W = 320;
  var CHOSE_PAD = 2; // 表格自身边框/含入误差

  function panelBaseWidth() {
    var v = getComputedStyle(document.getElementById('center') || document.documentElement)
      .getPropertyValue('--bm-hist-w');
    var n = parseFloat(v);
    return n > 0 ? n : CHOSE_MIN_W;
  }

  function isNarrow() {
    return !!(window.matchMedia && window.matchMedia('(max-width: 902px)').matches);
  }

  // 量出对比列需要的宽度：取每行「排名 + 型号 + 得分」不折行所需的宽。
  // 数字/型号用 canvas 量（不受当前容器宽度影响），再加上单元格 padding。
  var measureCtx = null;
  function textWidth(text, font) {
    if (!measureCtx) {
      var cv = document.createElement('canvas');
      measureCtx = cv.getContext ? cv.getContext('2d') : null;
    }
    if (!measureCtx) return 0;
    measureCtx.font = font;
    return measureCtx.measureText(text).width;
  }

  function cellFont(el) {
    var cs = getComputedStyle(el);
    return cs.fontStyle + ' ' + cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily;
  }

  function needChoseWidth(list) {
    var rows = list.querySelectorAll('tr');
    if (!rows.length) return 0;
    var need = 0;
    for (var i = 0; i < rows.length; i++) {
      var cells = rows[i].children;
      if (!cells.length) continue;
      var w = 0;
      for (var j = 0; j < cells.length; j++) {
        var cell = cells[j];
        var cs = getComputedStyle(cell);
        // 得分格里的 div 是百分比宽度条，只看文字（数值）本身的宽
        var text = (cell.textContent || '').replace(/\s+/g, ' ').trim();
        var inner = cell.querySelector('div');
        if (inner) text = (inner.textContent || '').trim();
        var pad = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
        w += Math.ceil(textWidth(text, cellFont(cell))) + pad;
      }
      if (w > need) need = w;
    }
    return need + CHOSE_PAD;
  }

  var lastChoseW = -1;

  function listVisible(list) {
    if (!list) return false;
    // 不能只看行内 style.display：初始是 CSS 的 display:none，行内为空
    if (list.style.display === 'none') return false;
    var cs = getComputedStyle(list);
    return cs.display !== 'none' && cs.visibility !== 'hidden';
  }

  function fitChoseWidth() {
    var list = document.getElementById('chose_list');
    if (!listVisible(list)) {
      // 对比列收起：主表恢复成「只让出右栏宽度」
      if (lastChoseW !== -1 || document.documentElement.classList.contains('bm-compare-on')) {
        lastChoseW = -1;
        document.documentElement.classList.remove('bm-compare-on');
        document.documentElement.style.removeProperty('--bm-chose-w');
      }
      return;
    }
    var base = panelBaseWidth();
    // 窄屏是叠加模式，宽度与右栏一致，不参与主表宽度计算
    if (isNarrow()) {
      if (lastChoseW !== -1) {
        lastChoseW = -1;
        document.documentElement.classList.remove('bm-compare-on');
        document.documentElement.style.removeProperty('--bm-chose-w');
      }
      return;
    }
    var vw = window.innerWidth || 1440;
    // 上限：不超过 60% 视口 / 720px，且主表至少留 MAIN_MIN_W
    var cap = Math.min(CHOSE_MAX_W, Math.round(vw * 0.6), vw - MAIN_MIN_W);
    if (cap < base) cap = base;
    var need = needChoseWidth(list);
    var w = Math.max(base, Math.min(need, cap));
    // 值没变就不写（否则写样式 → 主表变窄 → ResizeObserver 再触发，来回抖）
    var applied = w > base + 1 ? w : -1;
    if (applied !== lastChoseW) {
      lastChoseW = applied;
      // 展开对比列就加 bm-compare-on：主表不再留 11px 间隙，对比列左侧紧贴主表右侧。
      // 宽度仍等于右栏时不需要 --bm-chose-w（--bm-panel-w 回退到 --bm-hist-w）。
      if (applied > 0) document.documentElement.style.setProperty('--bm-chose-w', applied + 'px');
      else document.documentElement.style.removeProperty('--bm-chose-w');
    }
    document.documentElement.classList.add('bm-compare-on');
    // canvas 估宽可能差几像素（字体差异、内联标签等）：按真实溢出量反复补，最多 4 轮
    for (var i = 0; i < 4; i++) {
      var over = list.scrollWidth - list.clientWidth;
      if (over <= 1) break;
      var next = Math.min(cap, (lastChoseW > 0 ? lastChoseW : base) + over + 2);
      if (next === lastChoseW) break;
      lastChoseW = next;
      document.documentElement.style.setProperty('--bm-chose-w', next + 'px');
    }
  }

  function navStick() {
    return document.documentElement.classList.contains('bm-nav-hidden') ? 0 : NAV;
  }

  function shown(el) {
    if (!el || el.style.display === 'none') return false;
    return el.getClientRects().length > 0;
  }

  // 当前用户看见的那条表头。高度不在这里改：表格行高是最小值，
  // 把吸顶时量到的高度写回对比列，滚回顶部后缩不回去，两边就会差几个像素。
  function headerMetrics() {
    var bar = document.querySelector('#left .bm-head-sticky');
    if (bar && bar.getClientRects().length) {
      return bar.getBoundingClientRect();
    }
    var thead = document.querySelector('#left thead');
    if (!thead) return null;
    var tr = thead.getBoundingClientRect();
    var line = navStick();
    var clip = document.querySelector('#left .bm-sticky-clip');
    if (shown(clip) && tr.top <= line + 1) return clip.getBoundingClientRect();
    return { top: Math.max(line, tr.top), height: tr.height };
  }

  function clearInlineHeight(head) {
    if (!head) return;
    if (head.style.height) head.style.height = '';
    var cells = head.children;
    for (var i = 0; i < cells.length; i++) {
      if (cells[i].style && cells[i].style.height) cells[i].style.height = '';
    }
  }

  function measure() {
    var list = document.getElementById('chose_list');
    if (!listVisible(list)) return;
    var m = headerMetrics();
    if (!m || !(m.height > 0)) return;

    if (list.style.position !== 'fixed') list.style.position = 'fixed';
    if (list.style.right !== '0px') list.style.right = '0px';
    if (list._bmTop !== m.top) {
      list.style.top = m.top + 'px';
      list._bmTop = m.top;
    }
    // 清掉以前按测量值写上的行内高度，改由样式表锁死
    clearInlineHeight(document.getElementById('chose_head'));
  }

  // 对比列宽度重算（展开/增减行/窗口宽度变化时）
  window.bmFitCompareWidth = fitChoseWidth;

  function apply() {
    // 大模型的克隆表头先按导航状态归位，再量它的真实像素
    if (window.bmRepositionSticky) window.bmRepositionSticky();
    fitChoseWidth();
    measure();
  }

  function schedule() {
    if (scheduled) return;
    scheduled = true;
    window.requestAnimationFrame(function () {
      scheduled = false;
      apply();
      if (window.performance.now() < followUntil) schedule();
    });
  }

  // 导航显隐有 0.1s 的 top 过渡，这段时间每帧跟着走，避免一侧先到位
  function follow() {
    followUntil = window.performance.now() + FOLLOW_MS;
    schedule();
  }

  // mode: 'sync' 立刻对齐（展开对比列）；'follow' 跟着导航动画走
  window.bmPinCompare = function (mode) {
    if (mode === 'follow') {
      follow();
      return;
    }
    if (mode === 'sync') apply();
    schedule();
  };
  window.bmMeasureCompare = measure;

  var ro = null;
  var watched = [];

  function watchBox() {
    if (!window.ResizeObserver) return;
    if (!ro) ro = new ResizeObserver(function () { schedule(); });
    var els = [
      document.getElementById('head'),
      document.getElementById('filters'),
      document.querySelector('#left .bm-head-sticky'),
      document.querySelector('#left thead')
    ];
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      if (!el || watched.indexOf(el) !== -1) continue;
      watched.push(el);
      ro.observe(el);
    }
  }

  function bind() {
    // 滚动当帧就量，避免 rAF 晚一帧造成对比列拖在表头后面
    window.addEventListener('scroll', function () {
      measure();
      schedule();
    }, { passive: true });
    window.addEventListener('resize', schedule, { passive: true });
    if (window.MutationObserver) {
      new MutationObserver(function () { follow(); }).observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['class']
      });
      var center = document.getElementById('center');
      if (center) {
        new MutationObserver(function () {
          watchBox();
          schedule();
        }).observe(center, { childList: true });
      }
    }
    watchBox();
    schedule();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind);
  else bind();
  window.addEventListener('load', schedule);
})();
