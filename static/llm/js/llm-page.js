/*********************************
 * 功能：大模型天梯表页面交互
 *   - 拉取 /api/llm 并渲染（全量 DOM 支持浏览器查找）
 *   - 厂商 / 推理等级 / 交叉验证源数量筛选
 *   - 点击行加入对比列（localStorage 持久化）
 *   - 点击对比列表头只收起对比列，已选内容保留
 *   - 搜索结果行前的厂商图标（Angular 指令，SVG 不走插值）
 **********************************/
// 必须在 Angular 自动启动前注册（脚本在 DOMContentLoaded 之前执行）
if (window.angular) {
  angular.module('searchModule').directive('llmVendorIcon', function () {
    return {
      restrict: 'A',
      link: function (scope, element, attrs) {
        // 厂商名只做图标表的键，不拼进 HTML
        function paint(vendor) {
          var markup = vendor && window.LLM_VENDOR_LOGOS ? window.LLM_VENDOR_LOGOS[vendor] : '';
          if (!markup) {
            element.addClass('vl-empty').empty();
            return;
          }
          element.removeClass('vl-empty').html(markup);
        }
        attrs.$observe('llmVendorIcon', paint);
      }
    };
  });
}

$(document).ready(function () {
  function compareKey() {
    var view = window.LlmView;
    return 'm2_llm_compare' + (view && view.board ? '_' + view.key : '');
  }

  function readCompare() {
    try {
      var value = JSON.parse(localStorage.getItem(compareKey()) || '[]');
      var view = window.LlmView;
      var seen = Object.create(null);
      if (!view || !Array.isArray(value)) return [];
      return value.map(function (saved) {
        return saved.id ? view.byId[saved.id] : view.byName[saved.name];
      }).filter(function (row) {
        if (!row || seen[row.id]) return false;
        seen[row.id] = true;
        return true;
      });
    } catch (e) {
      return [];
    }
  }

  function writeCompare(items) {
    try {
      localStorage.setItem(compareKey(), JSON.stringify(items.map(function (item) { return {id: item.id}; })));
    } catch (e) {
      /* 配额不足时静默降级 */
    }
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function compareRowHtml(item) {
    var maxMark = window.LlmView.max || 1;
    var width = Math.min(100, Math.max(2, Math.round((parseFloat(item.mark) || 0) / maxMark * 100)));
    var tags = [];
    if (item.vendor) tags.push(item.vendor);
    if (item.effort) tags.push(item.effort);
    var logos = window.LLM_VENDOR_LOGOS || {};
    var icon = item.vendor && logos[item.vendor]
      ? '<i class="vl" aria-hidden="true">' + logos[item.vendor] + '</i>'
      : '';
    return '<tr class="chose_one" data-key="' + escapeHtml(item.id) + '">'
      + '<td>' + escapeHtml(item.rank || '-') + '</td>'
      + '<td>' + icon + escapeHtml(item.name)
      + (tags.length ? ' <span class="cmp-tag">' + escapeHtml(tags.join(' · ')) + '</span>' : '')
      + '</td>'
      + '<td style="text-align:left;">' + (item.rank ? '<div style="width:' + width + '%">' : '')
      + escapeHtml(window.LlmView.markText(item)) + (item.rank ? '</div>' : '') + '</td></tr>';
  }

  // 表头点掉对比列后只是收起；已选仍在 localStorage，再点榜单行会重新展开
  var compareHidden = false;
  var compareVisible = null;

  function setCompareVisible(visible) {
    var next = !!visible;
    if (compareVisible !== next) {
      compareVisible = next;
      if (next) {
        $('#chose_list').stop(true, true).fadeIn(200, positionCompare);
        $('#renew_list').stop(true, true).slideUp(200);
      } else {
        $('#chose_list').stop(true, true).fadeOut(200);
        $('#renew_list').stop(true, true).slideDown(200);
      }
    }
    positionCompare();
  }

  function renderCompare() {
    var items = readCompare();
    var $body = $('#chose_list tbody');
    $body.find('tr.chose_one').remove();
    for (var i = 0; i < items.length; i++) {
      $body.append($(compareRowHtml(items[i])));
    }
    setCompareVisible(items.length > 0 && !compareHidden);
  }

  function positionCompare() {
    if (window.bmPinCompare) window.bmPinCompare('sync');
  }

  function addToCompare(item) {
    var items = readCompare();
    var key = item.id;
    var wasHidden = compareHidden;
    compareHidden = false;
    for (var i = 0; i < items.length; i++) {
      if (items[i].id === key) {
        // 收起后再点同一行：把对比列展开，并闪一下已有的那一行
        if (wasHidden) setCompareVisible(true);
        flashRow(key);
        return;
      }
    }
    items.push(item);
    writeCompare(items);
    renderCompare();
  }

  // 搜索结果点击：由 menu.js 的 Angular 模板调用。
  // 只加入对比列（已存在则闪烁），不隐藏搜索面板、不清空输入。
  window.addSearchToCompare = function (url, title, summary, extra) {
    var view = window.LlmView;
    if (!view) return;
    var row = (extra && view.byId[extra.id]) || view.byName[title];
    if (row) addToCompare(row);
  };

  function flashRow(key) {
    var $row = $('#chose_list tr.chose_one').filter(function () {
      return $(this).attr('data-key') === key;
    });
    if (!$row.length) return;
    $row.addClass('chose_flash');
    setTimeout(function () { $row.removeClass('chose_flash'); }, 700);
  }

  // ---- 筛选 ----------------------------------------------------------------
  var activeVendor = '';
  var activeEffort = '';
  var activeSources = 0;

  function applyFilters() {
    var shown = 0;
    $('#left tbody tr[data-row]').each(function () {
      var $tr = $(this);
      var ok = true;
      if (activeVendor && $tr.attr('data-vendor') !== activeVendor) ok = false;
      if (ok && activeEffort && $tr.attr('data-effort') !== activeEffort) ok = false;
      if (ok && activeSources) {
        if (Number($tr.attr('data-families')) < activeSources) ok = false;
      }
      $tr.toggle(ok);
      if (ok) shown++;
    });
    $('#left .llm-group').each(function () {
      $(this).toggle($(this).nextUntil('.llm-group').filter(':visible').length > 0);
    });
    $('#filters .fchip').removeClass('on');
    if (activeVendor) $('#filters .fchip[data-filter-vendor="' + activeVendor + '"]').addClass('on');
    if (activeEffort) $('#filters .fchip[data-filter-effort="' + activeEffort + '"]').addClass('on');
    if (activeSources) $('#filters .fchip[data-filter-sources="' + activeSources + '"]').addClass('on');
    if (!activeVendor && !activeEffort && !activeSources) $('#filters .fchip.reset').addClass('on');
    $('#filter_toggle').toggleClass('has-filter', !!(activeVendor || activeEffort || activeSources));
  }

  // 筛选条展开/收起，状态写入 localStorage，刷新后保留
  $(document).on('click', '#filter_toggle', function () {
    var $btn = $(this);
    var open = $('#filters').hasClass('is-collapsed');
    $('#filters').toggleClass('is-collapsed', !open);
    $btn.toggleClass('on', open);
    var label = open ? '收起筛选' : '展开筛选';
    $btn.attr({ 'aria-expanded': open ? 'true' : 'false', title: label, 'aria-label': label });
    $btn.find('.ftog-text').text(open ? '收起' : '筛选');
    try {
      localStorage.setItem('m2_llm_filters_open', open ? '1' : '0');
    } catch (e) {
      /* 写不进存储时，只保留这一次的展开状态 */
    }
  });

  $(document).on('click', '#filters .fchip', function () {
    var $chip = $(this);
    // 「全部」按钮：清空该维度的筛选（空字符串的属性仍然存在，用 hasAttr 判断维度）
    if ($chip.hasClass('reset')) {
      if ($chip.is('[data-filter-vendor]')) activeVendor = '';
      else if ($chip.is('[data-filter-effort]')) activeEffort = '';
      else if ($chip.is('[data-filter-sources]')) activeSources = 0;
      applyFilters();
      return;
    }
    if (typeof $chip.attr('data-filter-vendor') !== 'undefined') {
      var value = $chip.attr('data-filter-vendor');
      activeVendor = activeVendor === value ? '' : value;
    } else if (typeof $chip.attr('data-filter-effort') !== 'undefined') {
      var effort = $chip.attr('data-filter-effort');
      activeEffort = activeEffort === effort ? '' : effort;
    } else if (typeof $chip.attr('data-filter-sources') !== 'undefined') {
      var sources = parseInt($chip.attr('data-filter-sources'), 10) || 0;
      activeSources = activeSources === sources ? 0 : sources;
    }
    applyFilters();
  });

  // ---- 渲染 ----------------------------------------------------------------
  // 右侧「更新历史」不折行：量出最长那一行需要多宽，写到 <html> 的 --bm-hist-w，
  // #right 用它、#left 用剩余宽度，一行永远是一行（窄屏放不下时才缩一档字号）。
  var HIST_MIN_W = 212;
  var HIST_MAX_W = 560;
  var HIST_PAD = 12;
  var HIST_FONT_STEPS = [0, -1, -2];

  // 基准字号只读一次（样式表里的值）。如果每次都 getComputedStyle 当前 pre，
  // 会把上一轮写回的行内字号当成基准，窄屏反复 resize 时 11px → 9px → 7px
  // 一直往下缩且不会恢复。
  var histBaseFont = '';

  function fitHistory() {
    var pre = document.querySelector('#renew_list pre');
    var host = document.getElementById('center');
    if (!pre || !host) return;
    // 面板被对比列隐藏（display:none）时量出来全是 0，跳过，等显示回来再算
    if (!pre.clientWidth && !pre.getBoundingClientRect().width) return;
    var cv = document.createElement('canvas');
    var ctx = cv.getContext ? cv.getContext('2d') : null;
    if (!ctx) return;
    var cs = getComputedStyle(pre);
    if (!histBaseFont) histBaseFont = cs.fontSize || '11px';
    var baseSize = parseFloat(histBaseFont) || 11;
    var family = cs.fontFamily;
    var lines = (pre.textContent || '').split('\n');
    var vw = window.innerWidth || 1440;
    var avail = vw <= 902 ? vw - 24 : Math.min(HIST_MAX_W, Math.round(vw * 0.45));
    var fallback = null;
    for (var s = 0; s < HIST_FONT_STEPS.length; s++) {
      var size = baseSize + HIST_FONT_STEPS[s];
      ctx.font = size + 'px ' + family;
      var max = 0;
      for (var i = 0; i < lines.length; i++) {
        var w = ctx.measureText(lines[i]).width;
        if (w > max) max = w;
      }
      var need = Math.ceil(max) + HIST_PAD;
      fallback = { width: need, fontSize: size };
      if (need <= avail) break;
    }
    if (!fallback) return;
    var w = Math.max(HIST_MIN_W, Math.min(fallback.width, avail));
    document.documentElement.style.setProperty('--bm-hist-w', w + 'px');
    // 历史是多个 <pre> 块（每 HIST_CHUNK_DAYS 天一块），字号必须一起改：
    // 未布局的块靠 contain-intrinsic-size（按 18px/行 估）撑高度，
    // 只改第一块会让后面块的实际高度与估高不一致，滚动条会跳。
    var pres = document.querySelectorAll('#renew_list pre');
    for (var p = 0; p < pres.length; p++) {
      if (pres[p].style.fontSize !== fallback.fontSize + 'px') {
        pres[p].style.fontSize = fallback.fontSize + 'px';
      }
    }
    // 文字宽度是 canvas 估的，且字号与宽度同时变化时一次测量可能仍拿到旧布局：
    // 按真实溢出量反复补，最多 4 轮（与 compare-pin.js 的 fitChoseWidth 同思路）。
    for (var round = 0; round < 4; round++) {
      var over = pre.scrollWidth - pre.clientWidth;
      if (over <= 1) break;
      var next = Math.min(avail, w + over + 2);
      if (next === w) break;
      w = next;
      document.documentElement.style.setProperty('--bm-hist-w', w + 'px');
    }
  }

  // 窄屏表头适配：
  //   1) 「综合得分」与右侧「总数/更新日期」放不下时依次隐藏日期、总数，避免文字重叠；
  //   2) 「大模型」列永远只显示一行：宽度不够时依次把后面的徽标（源 → 推理等级 → 厂商）隐藏。
  var HIDE_ORDER = ['src', 'effort', 'vendor'];

  function measureCtx() {
    var cv = document.createElement('canvas');
    return cv.getContext ? cv.getContext('2d') : null;
  }

  function textWidth(ctx, text, font) {
    ctx.font = font;
    return ctx.measureText(text).width;
  }

  function fontOf(el) {
    var cs = getComputedStyle(el);
    // 不要用 cs.font：Chrome 会返回带 line-height 的简写（"600 12px / 28px Arial"），
    // canvas 的 font 不认这种写法会静默回退成 10px sans-serif，量出来的宽度全是错的。
    return cs.fontStyle + ' ' + cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily;
  }

  function setHdInfoMode(mode) {
    var infos = document.querySelectorAll('#info');
    for (var i = 0; i < infos.length; i++) {
      var info = infos[i];
      if (info.getAttribute('data-mode') === mode) continue;
      info.setAttribute('data-mode', mode);
      var totalEl = info.querySelector('.info-total');
      var dateEl = info.querySelector('.info-date');
      if (dateEl) dateEl.style.display = mode === 'full' ? '' : 'none';
      if (totalEl) totalEl.style.display = (mode === 'full' || mode === 'total') ? '' : 'none';
    }
  }

  function fitHead() {
    var info = document.getElementById('info');
    if (!info) return;
    var th = info.parentNode;
    var label = th ? th.querySelector('.hd-label') : null;
    if (!label) return;
    // 直接量真实布局（比用 canvas 估算可靠：不同系统字体、缩放都会影响）
    // 标题与右侧数字之间至少留 4px，否则隐藏日期；还不够就再隐藏总数。
    var GAP = 4;
    setHdInfoMode('full');
    if (!th.getBoundingClientRect().width) return;
    if (info.getBoundingClientRect().left - label.getBoundingClientRect().right < GAP) {
      setHdInfoMode('total');
      if (info.getBoundingClientRect().left - label.getBoundingClientRect().right < GAP) {
        setHdInfoMode('none');
      }
    }
  }

  // 缓存整表每行「图标 + 完整模型名 + 全部徽标」的自然内容宽度（不含单元格左右 padding）：
  //   1) 避免窄屏 data-bh 隐藏徽标后 offsetWidth 变成 0，导致旋转屏幕/拉宽窗口时漏算徽标宽度；
  //   2) 用实际内容的 P98 宽度与 #left 容器宽度动态计算「大模型」列宽，消除模型列与综合得分列之间的多余空白，
  //      并保证 21:9/32:9 超宽屏、16:9/16:10 桌面、4:3/分屏、平板与手机横竖屏等任意长宽比下比例均衡。
  var rowMetricsCache = null;
  var lastNameColW = 0;
  var lastTableW = 0;

  function collectRowMetrics(rows, ctx) {
    var list = [];
    var needs = [];
    for (var i = 0; i < rows.length; i++) {
      var tr = rows[i];
      var cell = tr.children[1];
      if (!cell) continue;
      var nameEl = cell.querySelector('.mname');
      if (!nameEl) continue;
      var baseW = textWidth(ctx, nameEl.textContent, fontOf(nameEl));
      if (cell.querySelector('.vl')) baseW += 19; // 厂商图标 14px + margin 5px
      var badges = cell.querySelectorAll('.v, .e, .src');
      var widths = [], kinds = [], badgeSum = 0;
      for (var j = 0; j < badges.length; j++) {
        var bw = badges[j]._bw;
        if (!bw) {
          var ow = badges[j].offsetWidth;
          if (ow > 0) {
            bw = ow + 6;
            badges[j]._bw = bw;
          } else {
            bw = Math.ceil(textWidth(ctx, badges[j].textContent, fontOf(badges[j]))) + 16;
          }
        }
        widths.push(bw);
        badgeSum += bw;
        kinds.push(badges[j].classList.contains('v') ? 'vendor'
          : badges[j].classList.contains('e') ? 'effort' : 'src');
      }
      list.push({ tr: tr, baseW: baseW, widths: widths, kinds: kinds });
      needs.push(Math.ceil(baseW + badgeSum));
    }
    needs.sort(function (a, b) { return a - b; });
    var p98 = needs.length ? needs[Math.min(needs.length - 1, Math.floor(needs.length * 0.98))] : 280;
    var maxNeed = needs.length ? needs[needs.length - 1] : 310;
    return { rows: list, p98Content: p98, maxContent: maxNeed };
  }

  function syncStickyWidths(table) {
    var clip = document.querySelector('#left .bm-sticky-clip');
    if (!table || !clip) return;
    var headThs = table.querySelectorAll('thead th');
    var stickyHead = clip.querySelector('.sticky-thead');
    var stickyThs = stickyHead ? stickyHead.querySelectorAll('th') : [];
    var total = 0;
    for (var i = 0; i < headThs.length; i++) {
      var w = Math.round(headThs[i].getBoundingClientRect().width || headThs[i].offsetWidth || 0);
      total += w;
      if (stickyThs[i]) stickyThs[i].style.width = w + 'px';
    }
    if (total > 0 && stickyHead) {
      stickyHead.style.width = total + 'px';
      clip.style.width = total + 'px';
    }
  }

  // 徽标优先级：厂商 > 推理等级 > 源。逐行量「模型名 + 保留的徽标」是否超宽，
  // 超了就把这一行后面的徽标依次隐藏（源 → 推理等级 → 厂商），
  // 保证大模型列始终是一行，名字过长时自己省略。逐行判断，不是全表一刀切。
  function fitRows() {
    var table = document.querySelector('#left table');
    if (!table) return;
    var rows = table.querySelectorAll('tbody tr');
    if (!rows.length) return;
    var firstCell = rows[0].children[1];
    if (!firstCell) return;
    var tableW = table.getBoundingClientRect().width;
    if (!tableW) return;

    if (!rowMetricsCache || rowMetricsCache.rows.length !== rows.length) {
      var ctx = measureCtx();
      if (!ctx) return;
      rowMetricsCache = collectRowMetrics(rows, ctx);
    }

    var cs = getComputedStyle(firstCell);
    var padX = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
    var cap = Math.min(
      rowMetricsCache.maxContent + padX + 4,
      Math.max(rowMetricsCache.p98Content + padX + 18, 296)
    );
    var targetColW = Math.round(Math.min(cap, Math.min(tableW * 0.48, 130 + tableW * 0.19)));
    var nameCol = table.querySelector('col.lc-name');
    var colChanged = false;
    if (nameCol && targetColW > 0 && Math.abs(targetColW - lastNameColW) >= 1) {
      lastNameColW = targetColW;
      nameCol.style.width = targetColW + 'px';
      colChanged = true;
    }
    if (colChanged || Math.abs(tableW - lastTableW) >= 1) {
      lastTableW = tableW;
      syncStickyWidths(table);
    }

    var cellW = firstCell.getBoundingClientRect().width;
    if (!cellW) return;
    var avail = cellW - padX;
    var list = rowMetricsCache.rows;
    for (var i = 0; i < list.length; i++) {
      var item = list[i];
      var level = 0;
      while (level < HIDE_ORDER.length) {
        var total = item.baseW;
        for (var k = 0; k < item.widths.length; k++) {
          var rank = HIDE_ORDER.indexOf(item.kinds[k]);
          if (rank >= 0 && rank < level) continue;
          total += item.widths[k];
        }
        if (total <= avail) break;
        level += 1;
      }
      var tag = level ? String(level) : '';
      if (item.tr.getAttribute('data-bh') !== tag) {
        if (tag) item.tr.setAttribute('data-bh', tag);
        else item.tr.removeAttribute('data-bh');
      }
    }
  }

  var fitScheduled = false;
  function scheduleFit() {
    if (fitScheduled) return;
    fitScheduled = true;
    var run = function () {
      fitScheduled = false;
      fitRows();
      fitHead();
    };
    if (window.requestAnimationFrame) window.requestAnimationFrame(run);
    else setTimeout(run, 16);
  }

  window.bmFitLlmHead = function () {
    fitRows();
    fitHead();
  };

  var leftObserver = null;
  var lastObservedLeftW = 0;
  function observeLeftBox() {
    if (!window.ResizeObserver) return;
    var left = document.getElementById('left');
    if (!left) return;
    if (leftObserver) leftObserver.disconnect();
    leftObserver = new ResizeObserver(function (entries) {
      var w = entries && entries[0] && entries[0].contentRect
        ? entries[0].contentRect.width
        : left.getBoundingClientRect().width;
      if (w > 0 && Math.abs(w - lastObservedLeftW) > 0.5) {
        lastObservedLeftW = w;
        scheduleFit();
      }
    });
    leftObserver.observe(left);
  }

  function afterRender() {
    rowMetricsCache = null;
    lastNameColW = 0;
    lastTableW = 0;
    if (!document.querySelector('#left .sticky-enabled')) tabtit();
    fitHistory();
    observeLeftBox();
    scheduleFit();
  }

  window.addEventListener('resize', function () {
    if (document.querySelector('#left table')) {
      scheduleFit();
      fitHistory();
    }
  }, { passive: true });

  function showDetails(row) {
    var view = window.LlmView;
    var dialog = document.getElementById('llm-details');
    var notes = [view.labels[row.status] + ' · ' + view.markText(row)];
    if (row.first_seen) notes.push('首次收录 ' + row.first_seen
      + (row.first_mark != null ? '（当时 ' + row.first_mark.toFixed(2) + ' 分）' : ''));
    if (row.last_seen) notes.push('最近观测批次 ' + row.last_seen);
    if (row.status === 'stale') notes.push('本批没有匹配的观测，保留历史记录');
    if (view.board) notes.push(view.board.label);
    else if (row.sources && row.sources.length && row.confidence != null && row.families != null) {
      notes.push(row.families + ' 个独立来源家族 · 覆盖强度 ' + Math.round(row.confidence * 100) + '%');
      notes.push('跨榜一致性 ' + (row.agreement == null ? '不足两家，无法计算' : Math.round(row.agreement * 100) + '%'));
    }
    var observations = row.observations || {};
    var sources = view.board ? [view.board.source] : Object.keys(observations);
    var detail = sources.map(function (s) {
      var o = observations[s];
      var label = view.sourceLabel[s] || s;
      var outcome = view.board ? view.markText(row) : row.excluded[s] ||
        (row.weights[s] ? '校准 ' + (row.detail[s] * 100).toFixed(2) + ' · 权重 ' + row.weights[s].toFixed(3) : '仅供参考');
      var raw = o.raw_points != null ? o.raw_points : o.raw_value != null ? o.raw_value : o.intelligence_index;
      var measurement = raw != null ? '原始 ' + raw : '归一 ' + o.value.toFixed(4);
      var family = s.indexOf('arena_') === 0 ? 'arena' : s;
      var test = !view.board && row.without_family;
      if (test && Object.prototype.hasOwnProperty.call(test, family) && (family !== 'arena' || s === 'arena_agent')) {
        outcome += ' · 去掉该家族后' + (test[family] == null ? '无法排名' : ' ' + test[family].toFixed(2));
      }
      return '<li><b>' + escapeHtml(label) + '</b> · ' + escapeHtml(outcome)
        + '<br>' + escapeHtml([o.raw, o.effort, o.harness, o.router ? '路由系统' : '', o.date, measurement, o.origin === 'mirror' ? '镜像补充' : ''].filter(Boolean).join(' · ')) + '</li>';
    });
    dialog.querySelector('h3').textContent = row.name;
    dialog.querySelector('p').textContent = notes.join(' · ');
    dialog.querySelector('ul').innerHTML = detail.join('');
    dialog.showModal();
  }

  var detailsDialog = document.getElementById('llm-details');
  if (detailsDialog) {
    detailsDialog.addEventListener('click', function (event) {
      if (event.target !== detailsDialog) return;
      var rect = detailsDialog.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right
          || event.clientY < rect.top || event.clientY > rect.bottom) {
        detailsDialog.close();
      }
    });
  }

  function switchView(json, key) {
    if (window.LlmView.key === key) return;
    var next = document.createElement('div');
    next.innerHTML = window.renderLlm(json, key);
    ['#llm-nav', '#filters', '#left tbody', '#infohide'].forEach(function (sel) {
      document.querySelector(sel).innerHTML = next.querySelector(sel).innerHTML;
    });
    $('#left .hd-label').text(next.querySelector('.hd-label').textContent);
    $('#left .info-total b').text(next.querySelector('.info-total b').textContent);
    activeVendor = activeEffort = '';
    activeSources = 0;
    $('#filter_toggle').removeClass('has-filter');
    var scope = window.angular && angular.element(document.getElementById('search_body')).scope();
    if (scope && scope.greeting) scope.$apply(function () { scope.change(); });
    compareHidden = false;
    renderCompare();
    afterRender();
  }

  function onSuccess(json) {
    if (!json || !json.data || !json.data.history) {
      $('#center').html('<div style="padding:2rem;font-size:14px;color:#a00">'
        + '天梯表数据加载失败，请稍后刷新重试。</div>');
      $('#spinner').fadeOut(200);
      return;
    }
    $('#center').html(window.renderLlm(json));

    $('#llm-nav').on('click', '[data-board]', function () {
      switchView(json, $(this).attr('data-board'));
    });
    $('#left tbody').on('click', 'tr[data-row]', function (event) {
      var row = window.LlmView.rows[Number(this.getAttribute('data-row'))];
      if ($(event.target).closest('.llm-detail').length) showDetails(row);
      else addToCompare(row);
    });

    // 点击对比列行 → 移除
    $('#chose_list').on('click', 'tr.chose_one', function () {
      var key = $(this).attr('data-key');
      writeCompare(readCompare().filter(function (item) {
        return item.id !== key;
      }));
      renderCompare();
    });

    // 点击对比列表头 → 只收起，不清已选
    $('#chose_head').on('click', function () {
      if (!readCompare().length) return;
      compareHidden = true;
      setCompareVisible(false);
    });

    $('#spinner').fadeOut(300);
    renderCompare();
    afterRender();
  }

  function onFail() {
    $('#spinner').fadeOut(200);
    $('#center').html('<div style="padding:2rem;font-size:14px;color:#a00">'
      + '天梯表数据加载失败，请稍后刷新重试。</div>');
  }

  fetch(callurl, { cache: 'no-cache' })
    .then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.json();
    })
    .then(onSuccess, onFail);
});

