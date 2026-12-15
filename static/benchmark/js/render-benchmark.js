/*********************************
 * 功能：把天梯榜 API（/api/{cpu,gpu,hard}）返回的 JSON（data.history）渲染成页面 HTML
 *
 * 接口结构：
 *   { code, message, data: { type, last_update, history: [
 *       { date: "2026-01-14", items: [ {rank, name, mark}, ... ] }, ...
 *   ] } }
 *
 * 视觉结构与旧版一致：
 *   - #left：按 mark 降序排列的完整榜单（等价旧版 list）+ 吸顶表头
 *   - #infohide：总数 + 更新日期
 *   - #right #renew_list：说明文案 + 更新历史（按日期倒序）
 *
 * ⚠ 性能设计（/hard 有 1.8 万行，旧实现会卡死主线程）
 *
 * 页面实际走 paintBenchmark 的分块静态渲染（见 renderBenchmarkChunked）：
 * 全量行都在 DOM 里（Ctrl+f 能搜到任何一行），但每 CHUNK_ROWS 行放进一个
 * `content-visibility:auto` 的块，屏幕外的块完全跳过布局/绘制。
 * 模糊索引空闲时分批建，右侧历史首屏之后才铺。下面 1)~5) 是 renderBenchmark 整页 HTML 退路。
 *
 * ⚠ 为什么不能只渲染视口附近的几十行（虚拟滚动）
 *
 * 曾经用过「只保留视口上下约一百行、滚动时复用节点」的虚拟列表。性能没问题，
 * 但浏览器 Ctrl+f（页内查找）只在已渲染的 DOM 里找：屏幕外的 1.7 万行对查找
 * 完全不可见，用户搜「更新历史」里看得到的型号会显示「找不到」。
 * 现在改成「全量行 + 分块 content-visibility」：
 *   - 首屏只布局第一块，实测布局耗时 2~5ms（旧虚拟列表首帧也是这个量级）；
 *   - 滚动时只布局新进入视口的块，实测每帧 30~35ms（和虚拟列表持平）；
 *   - 内存 +5MB 左右（8.9 万个节点），可接受；
 *   - Ctrl+f 命中任意一行，浏览器自动滚动过去，块进入视口即被布局，位置精确。
 * 对照数据（/hard 17923 行）：整表一次性布局 588ms（旧的分块表格方案）、
 * 分块 + content-visibility 只有 2~5ms。所以「全量 DOM」比「虚拟列表」并不更慢。
 *
 * 1) 不再用「单个 <table> 往同一个 <tbody> 里追加」。
 *    那样每追加一批行都要对整张表重新布局，实测 1.8 万行要 2.7 秒，
 *    并产生十几个 400~600ms 的长任务。改成「每 CHUNK_ROWS 行一张小表」后
 *    每次追加只布局自己这一张表，总耗时降到 ~1 秒且没有长任务（实测 0 个）。
 *
 * 2) 每张小表 table-layout:fixed + <colgroup>，列宽只算一次，
 *    不必为了确定列宽去测量全部单元格（auto 布局要扫全表）。
 *
 * 3) 每张小表 content-visibility:auto + contain-intrinsic-size，
 *    屏幕外的表完全跳过布局/绘制；滚动时只有进入视口的表才计算。
 *
 * 4) 右侧更新历史（/hard 约 47 万字符、单块高度 40 万像素）也按日期切块，
 *    同样用 content-visibility，避免加载时一次性排版几十万行文本。
 *
 * 5) 行点击/悬停改成事件委托 + CSS，不再给 1.8 万个 <tr> 各绑两个监听器
 *    （原来光绑定就要 ~130ms，还常驻几万个监听器）。
 **********************************/
(function (global) {
  'use strict';

  var LABEL = { cpu: 'CPU', gpu: 'GPU', hard: '硬盘' };
  var KIND_LABEL = { cpu: 'CPU', gpu: 'GPU', hard: 'HARD' };
  var HEAD_TITLE = { cpu: 'CPU性能天梯表', gpu: '显卡性能天梯表', hard: '硬盘性能天梯表' };

  // 每张分表多少行。必须是偶数，否则 tbody tr:nth-child(2n-1) 的隔行底色
  // 会在每张分表开头错位（每张分表有自己的 tbody，:nth-child 从 1 重新数）。
  var CHUNK_ROWS = 400;
  // 右侧更新历史每个 <pre> 放多少天
  var HIST_CHUNK_DAYS = 150;

  // Cloudflare 邮箱保护还原：<span class="__cf_email__" data-cfemail="XX..">...</span>
  function decodeCfEmail(name) {
    return String(name).replace(
      /<span class="__cf_email__" data-cfemail="([0-9a-fA-F]+)">[\s\S]*?<\/span>/g,
      function (_all, code) {
        var key = parseInt(code.slice(0, 2), 16);
        var out = '';
        for (var i = 2; i < code.length - 1; i += 2) {
          out += String.fromCharCode(parseInt(code.slice(i, i + 2), 16) ^ key);
        }
        return out;
      }
    );
  }

  // 绝大多数型号没有邮箱混淆，indexOf 比直接跑正则便宜
  function cleanName(name) {
    var s = name || '';
    if (s.indexOf('__cf_email__') !== -1) return decodeCfEmail(s);
    return s;
  }

  // HTML 转义，避免型号名里的 < > & " 破坏表格结构
  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // 历史数据里残留的 HTML 实体还原成普通字符。
  // Passmark 早期抓取把型号截断成了 `Intel SSD 530 120GB 2.5&quot`（少个分号），
  // 前端如果原样显示，Ctrl+f 搜 `2.5"` 就搜不到；服务端搜索索引用 html.unescape，
  // 这里用 textarea 走同一套解码规则，两边名字才对得上。
  function unescapeEntities(s) {
    var str = String(s || '');
    if (str.indexOf('&') === -1) return str;
    var ta = document.createElement('textarea');
    ta.innerHTML = str;
    return ta.value;
  }

  // 名字归一化：还原 HTML 实体 + 折叠空白，与服务端搜索索引
  // （app/services/benchmark_search.py::clean_name）完全一致，
  // 否则前端排名会比搜索接口偏一位（/hard 有 34 个名字带 &quot; 或双空格）。
  function normalizeName(raw) {
    var s = unescapeEntities(cleanName(raw));
    return s.indexOf('  ') === -1 && s.indexOf('\n') === -1 && s.indexOf('\t') === -1
      ? s.replace(/^\s+|\s+$/g, '')
      : s.replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '');
  }

  // 服务端搜索索引（app/services/benchmark_search.py::_build）的去重口径：
  // 忽略大小写与反斜杠差异，同一型号只保留首次出现的那条。
  // 前端必须用同一口径，否则历史里的重复型号会挤进主表，排名和搜索接口对不上。
  function dedupKey(name) {
    return name.replace(/\\/g, '').toLowerCase();
  }

  // 收集 history 中所有型号，按分数降序（同分按名称升序）生成排名
  function collectRanking(history) {
    var items = [];
    var seen = {};
    for (var i = 0; i < history.length; i++) {
      var day = history[i];
      var dayItems = day.items || [];
      for (var j = 0; j < dayItems.length; j++) {
        var name = normalizeName(dayItems[j].name);
        if (!name) continue;
        var key = dedupKey(name);
        if (seen[key]) continue;
        seen[key] = 1;
        items.push({
          name: name,
          mark: parseInt(dayItems[j].mark, 10) || 0
        });
      }
    }
    items.sort(function (a, b) {
      return (b.mark - a.mark) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
    });
    return items;
  }

  // 行宽算法与旧版一致：round(mark / 最高分 * 100)，最高分为 100%
  function rowWidth(mark, max) {
    return max > 0 ? Math.floor(mark / max * 100 + 0.5) : 0;
  }

  function buildRows(items, max, from, to) {
    var html = '';
    for (var i = from; i < to; i++) {
      html += '<tr><td>' + (i + 1) + '</td>'
        + '<td>' + escapeHtml(items[i].name) + '</td>'
        + '<td><div style="width: ' + rowWidth(items[i].mark, max) + '%">' + items[i].mark + '</div></td></tr>';
    }
    return html;
  }

  function colgroupHtml() {
    return '<colgroup><col class="bm-col-rank"><col class="bm-col-name"><col></colgroup>';
  }

  // 表头单独一张表：既是普通表头，也是吸顶表头（吸顶时直接复用它的结构）
  // #info 拆成 .info-total / .info-date 两个 span：窄屏放不下时与 /llm 一样
  // 依次隐藏日期、总数（见 renderBenchmarkChunked 里的 fitHead），而不是整串被裁掉。
  function headTableHtml(label, total, lastUpdate) {
    var info = '<span class="info-total">总数:' + total + '</span>'
      + '<span class="info-date">更新日期 ' + escapeHtml(lastUpdate || '') + '</span>';
    return '<table class="bm-table bm-head">' + colgroupHtml() + '<thead><tr>'
      + '<th>排名</th>'
      + '<th>' + label + '</th>'
      + '<th><div class="hd-label" style="float:left;">性能</div><div id="info" style="float:right;font-weight:lighter;">' + info + '</div></th>'
      + '</tr></thead></table>';
  }

  function chunkTableHtml(rowsHtml) {
    return '<table class="bm-table bm-chunk">' + colgroupHtml()
      + '<tbody>' + rowsHtml + '</tbody></table>';
  }

  // 右侧更新历史：按日期切块，每块一个 <pre>，屏幕外的块跳过排版
  function buildHistoryHtml(history) {
    var html = '';
    if (!history.length) return html;
    for (var i = 0; i < history.length; i += HIST_CHUNK_DAYS) {
      var lines = [];
      var stop = Math.min(i + HIST_CHUNK_DAYS, history.length);
      for (var k = i; k < stop; k++) {
        var day = history[k];
        lines.push(day.date);
        var items = day.items || [];
        for (var j = 0; j < items.length; j++) {
          lines.push((j + 1) + '.' + normalizeName(items[j].name));
        }
        lines.push(''); // 每组之间空一行
      }
      html += '<pre class="bm-hist bm-hist-wrap">' + escapeHtml(lines.join('\r\n')) + '</pre>';
    }
    return html;
  }

  // 右侧说明栏：结构与 /llm 一致（<h4> 小标题加粗 + <p> 正文），
  // 不再用单个 <pre> 硬撑行（那样小标题无法加粗）。
  var INTRO_ITEMS = [
    '查询请：连续按两下s  或  Ctrl + f',
    '榜单每日自动更新',
    '点击左侧每一行可以选取进行对比',
    '点击对比列每一行可以移出对比列',
    '点击对比列表头只隐藏对比列，已选内容会保留'
  ];

  function buildIntroHtml() {
    var html = '<h4>使用说明</h4>';
    for (var i = 0; i < INTRO_ITEMS.length; i++) {
      html += '<p>' + escapeHtml(INTRO_ITEMS[i]) + '</p>';
    }
    // 更新历史：加粗小标题，不带冒号（原来写的是「更新历史：」）
    html += '<h4>更新历史</h4>';
    return html;
  }

  function buildRightHtml(history) {
    return '<div id="right"><div id="renew_list">'
      + buildIntroHtml()
      + buildHistoryHtml(history)
      + '</div></div>';
  }

  // 当前页的模糊检索索引。1.8 万条 prepare 大约要 100ms+，不能挡在首屏前面，
  // 所以空闲时按几毫秒一批建完；建完之前搜索仍走原来的网络接口。
  var localIndex = null;
  var indexToken = 0;

  function scheduleLocalIndex(type, items) {
    var token = ++indexToken;
    localIndex = null;
    var len = items.length;
    var records = new Array(len);
    var docs = new Array(len);
    var ranks = new Array(len);
    var label = LABEL[type] || type;
    var kindLabel = KIND_LABEL[type] || String(type).toUpperCase();
    var url = '/' + type;
    var fuzzy = global.FuzzySearch;
    var i = 0;

    function later(fn) {
      if (global.requestIdleCallback) global.requestIdleCallback(fn, { timeout: 500 });
      else global.setTimeout(function () { fn(null); }, 1);
    }

    function step(deadline) {
      if (token !== indexToken) return;
      var nowFn = global.performance && global.performance.now ? global.performance.now.bind(global.performance) : null;
      var t0 = nowFn ? nowFn() : 0;
      var budget = (deadline && deadline.timeRemaining) ? Math.max(4, deadline.timeRemaining()) : 8;
      while (i < len) {
        var item = items[i];
        var rank = i + 1;
        records[i] = {
          rank: rank,
          title: item.name,
          mark: item.mark,
          url: url,
          kind: type,
          kindLabel: kindLabel,
          summary: label + ' · 排名 ' + rank + ' · 得分 ' + item.mark
        };
        ranks[i] = rank;
        docs[i] = fuzzy
          ? fuzzy.prepare(item.name, fuzzy.vendorHaystack(item.name, ''))
          : null;
        i++;
        if (nowFn && (i & 63) === 0 && nowFn() - t0 > budget) break;
      }
      if (token !== indexToken) return;
      if (i < len) later(step);
      else localIndex = { kind: type, records: records, docs: docs, ranks: ranks };
    }

    if (!len) {
      localIndex = { kind: type, records: records, docs: docs, ranks: ranks };
      return;
    }
    later(step);
  }

  function searchLocalIndex(query, limit) {
    if (!localIndex || !global.FuzzySearch) return [];
    var records = localIndex.records;
    if (!records.length) return [];
    var idxs = global.FuzzySearch.bestIndices(
      localIndex.docs, query, limit || 50, localIndex.ranks
    );
    var maxMark = 0;
    for (var r = 0; r < idxs.length; r++) {
      if (records[idxs[r]].mark > maxMark) maxMark = records[idxs[r]].mark;
    }
    var out = new Array(idxs.length);
    for (var j = 0; j < idxs.length; j++) {
      var rec = records[idxs[j]];
      out[j] = {
        rank: rec.rank,
        title: rec.title,
        mark: rec.mark,
        url: rec.url,
        kind: rec.kind,
        kindLabel: rec.kindLabel,
        summary: rec.summary,
        width: maxMark > 0 ? Math.max(2, Math.round(rec.mark / maxMark * 100)) : 0
      };
    }
    return out;
  }

  global.BenchmarkLocalSearch = {
    ready: function (kind) {
      return !!(localIndex && (!kind || localIndex.kind === kind));
    },
    search: searchLocalIndex
  };

  // 当前榜单的元信息（对比列按最高分算百分比宽度时用，避免再去查 DOM）
  function publishMeta(type, items) {
    global.BenchmarkMeta = {
      kind: type,
      total: items.length,
      max: items.length ? items[0].mark : 0,
      items: items
    };
  }

  /**
   * 对外主函数：renderBenchmark(json)
   * 返回整页 HTML 字符串（一次性 innerHTML 用，适用于小数据量）。
   */
  function renderBenchmark(payload) {
    var data = payload && payload.data ? payload.data : payload;
    var type = data.type || 'cpu';
    var label = LABEL[type] || type;
    var title = HEAD_TITLE[type] || (label + '性能天梯表');
    var history = data.history || [];
    var lastUpdate = data.last_update || '';

    var items = collectRanking(history);
    scheduleLocalIndex(type, items);
    publishMeta(type, items);
    var total = items.length;
    var max = total ? items[0].mark : 0;

    var html = '';
    html += '<div id="head"><a href="/' + type + '">' + title + '</a></div>\r\n';
    html += '<div id="left">' + headTableHtml(label, total, lastUpdate);
    for (var i = 0; i < total; i += CHUNK_ROWS) {
      html += chunkTableHtml(buildRows(items, max, i, Math.min(i + CHUNK_ROWS, total)));
    }
    html += '</div>';
    html += '<div id="infohide" style="display:none;">总数:' + total + ' , 更新日期 ' + lastUpdate + '</div>';
    html += buildRightHtml(history);

    return html;
  }

  global.renderBenchmark = renderBenchmark;

  /**
   * 页面实际走这里：全量行分块静态渲染（Ctrl+f 能搜到任意一行）。
   * 行在 DOM 里，但每 CHUNK_ROWS 行包进一个 content-visibility:auto 的块，
   * 屏幕外的块完全跳过布局/绘制，首帧与滚动开销和虚拟列表持平。
   * 模糊索引和右侧历史都推迟到首屏之后，避免挡住第一帧。
   */
  var vlistCleanup = null;

  function buildHistoryLines(history) {
    var lines = [];
    for (var i = 0; i < history.length; i++) {
      var day = history[i];
      lines.push(day.date);
      var items = day.items || [];
      for (var j = 0; j < items.length; j++) {
        lines.push((j + 1) + '.' + normalizeName(items[j].name));
      }
      lines.push('');
    }
    return lines;
  }

  /*
   * 右侧更新历史：不折行，靠右栏自适应加宽来容纳。
   *
   * 以前写死 212px，一行放不下就被裁掉半截；后来改成按宽度预折行，又变成一行变多行。
   * 现在：先用 canvas 量出最长那一行的像素宽，把宽度写到 CSS 变量 --bm-hist-w，
   * #right 用这个宽度、#left 用 calc(100% - 宽度) 收缩，两边永远不重叠。
   * 上限 45% 视口（最多 560px），常规数据最长也就 ~380px，完全放得下。
   * 窄屏（<=902px）时右栏在下方占满整行，实在放不下才缩一档字号
   * （行高仍锁 14px：历史块的高度是按「行数 × 14px」写的）。
   */
  var measureCtx = null;
  var HIST_MIN_W = 212;
  var HIST_MAX_W = 560;
  var HIST_PAD = 12;   // pre 的 margin-left
  var HIST_FONT_STEPS = [0, -1, -2]; // 相对基准字号的缩小档（px）

  function getMeasureCtx() {
    if (!measureCtx) {
      var cv = document.createElement('canvas');
      measureCtx = cv.getContext ? cv.getContext('2d') : null;
    }
    return measureCtx;
  }

  // 量出「最长那一行」需要的像素宽。按字号档位依次尝试：先用基准字号，
  // 只有当可用宽度真放不下时才缩一档字号（行高仍锁 14px，滚动位置不会错）。
  function measureHistory(lines, pre, maxAllowed) {
    var ctx = getMeasureCtx();
    if (!ctx || !lines.length) return null;
    var cs = global.getComputedStyle(pre);
    var baseSize = parseFloat(cs.fontSize) || 12;
    var family = cs.fontFamily;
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
      var got = { width: need, fontSize: size };
      if (need <= maxAllowed) return got;
      fallback = got; // 放到最后一档（最小字号）还没放下，就用它
    }
    return fallback;
  }

  function renderBenchmarkChunked(payload, options) {
    var opts = options || {};
    var host = opts.container;
    var onDone = opts.onDone;

    if (vlistCleanup) {
      vlistCleanup();
      vlistCleanup = null;
    }

    var data = payload && payload.data ? payload.data : payload;
    var type = data.type || 'cpu';
    var label = LABEL[type] || type;
    var title = HEAD_TITLE[type] || (label + '性能天梯表');
    var history = data.history || [];
    var lastUpdate = data.last_update || '';

    var items = collectRanking(history);
    publishMeta(type, items);
    var total = items.length;
    var max = total ? items[0].mark : 0;

    var shell = '';
    shell += '<div id="head"><a href="/' + type + '">' + title + '</a></div>\r\n';
    shell += '<div id="left">'
      + '<div class="bm-head-sticky">'
      + '<div class="bm-c-rank">排名</div>'
      + '<div class="bm-c-name">' + label + '</div>'
      + '<div class="bm-c-mark"><span class="hd-label" style="float:left;">性能</span><span id="info" style="float:right;font-weight:lighter;"><span class="info-total">总数:' + total + '</span><span class="info-date">更新日期 ' + escapeHtml(lastUpdate) + '</span></span></div>'
      + '</div>'
      + '<div class="bm-vlist"></div>'
      + '</div>';
    shell += '<div id="infohide" style="display:none;">总数:' + total + ' , 更新日期 ' + lastUpdate + '</div>';
    shell += '<div id="right"><div id="renew_list">'
      + buildIntroHtml()
      + '</div></div>';

    var keepY = global.scrollY || global.pageYOffset || 0;
    host.innerHTML = shell;

    var ROW_H = 24;
    var CHUNK_ROWS = 400;
    var vlist = host.querySelector('#left .bm-vlist');
    var renew = host.querySelector('#renew_list');
    var histLines = [];
    var histBaseFont = '';

    // 行在文档流里，容器不再固定高度（原来的虚拟列表要写死 total*24px）
    vlist.style.height = '';

    // 分块铺行：每 CHUNK_ROWS 行一个 content-visibility:auto 的块。
    // 屏幕外的块不参与布局/绘制（块高用 CSS 的 contain-intrinsic-size 固定成
    // 行数 * 24px），所以即使 1.8 万行全在 DOM 里，首帧布局也只有 2~5ms。
    // 行在 DOM 里 ⇒ 浏览器 Ctrl+f 能命中任何一行，滚动位置也精确。
    function rowsHtml(from, to) {
      var html = '';
      for (var i = from; i < to; i++) {
        var it = items[i];
        html += '<div class="bm-row' + ((i & 1) ? ' bm-odd' : '') + '" data-bm="' + i + '">'
          + '<div class="bm-c-rank">' + (i + 1) + '</div>'
          + '<div class="bm-c-name">' + escapeHtml(it.name) + '</div>'
          + '<div class="bm-c-mark"><div class="bm-bar" style="width: ' + rowWidth(it.mark, max) + '%">'
          + it.mark + '</div></div></div>';
      }
      return html;
    }

    // 页面 HTML 在浏览器里缓存一周，缓存期内拿到的还是旧 HTML（引用旧的 ?v=，
    // 但 CDN 上同 key 的文件已是新代码），于是旧 callmalu.js 会配新 render-benchmark.js。
    // 旧交互层只认 row._bm，所以这里把行号也写到 _bm 上做兼容。
    function bindRowIndex() {
      var rows = vlist.querySelectorAll('.bm-row[data-bm]');
      for (var i = 0; i < rows.length; i++) {
        rows[i]._bm = parseInt(rows[i].getAttribute('data-bm'), 10);
      }
    }

    var chunkStarts = [];
    for (var cs = 0; cs < total; cs += CHUNK_ROWS) chunkStarts.push(cs);

    function chunkHtml(start) {
      var end = Math.min(start + CHUNK_ROWS, total);
      var n = end - start;
      // 块高写进 style：contain-intrinsic-size 是「未布局时的估算高度」，
      // 必须等于真实高度，否则滚动条长度会跳。
      return '<div class="bm-chunk" style="height:' + (n * ROW_H) + 'px;contain-intrinsic-size:auto ' + (n * ROW_H) + 'px">'
        + rowsHtml(start, end) + '</div>';
    }

    // 先铺 4 块（1600 行，足够覆盖首屏 + 下方缓冲），剩下的按帧补完。
    // 这样首帧不用等 8.9 万个节点解析（整块 innerHTML 实测约 100~200ms）。
    var FIRST_CHUNKS = 4;
    var firstN = Math.min(FIRST_CHUNKS, chunkStarts.length);
    var initial = '';
    for (var ci = 0; ci < firstN; ci++) initial += chunkHtml(chunkStarts[ci]);
    vlist.innerHTML = initial;
    bindRowIndex();

    var nextChunk = firstN;
    var fillCancelled = false;
    var raf = global.requestAnimationFrame || function (fn) { return global.setTimeout(fn, 16); };

    function fillRest() {
      if (fillCancelled || nextChunk >= chunkStarts.length) return;
      // 每帧只铺一块（400 行 ≈ 2000 个节点，约 1~3ms）
      vlist.insertAdjacentHTML('beforeend', chunkHtml(chunkStarts[nextChunk]));
      nextChunk++;
      bindRowIndex();
      if (nextChunk < chunkStarts.length) raf(fillRest);
    }
    if (nextChunk < chunkStarts.length) raf(fillRest);

    // 右侧更新历史：同样全量进 DOM（Ctrl+f 要能搜到历史里的型号），
    // 按 HIST_CHUNK_DAYS 天切块 + content-visibility:auto，屏幕外的块不排版。
    function buildHistoryChunks() {
      var html = '';
      for (var i = 0; i < history.length; i += HIST_CHUNK_DAYS) {
        var lines = [];
        var stop = Math.min(i + HIST_CHUNK_DAYS, history.length);
        for (var k = i; k < stop; k++) {
          var day = history[k];
          lines.push(day.date);
          var dayItems = day.items || [];
          for (var j = 0; j < dayItems.length; j++) {
            lines.push((j + 1) + '.' + normalizeName(dayItems[j].name));
          }
          lines.push('');
        }
        html += '<pre class="bm-hist" style="content-visibility:auto;contain-intrinsic-size:auto '
          + (lines.length * 14) + 'px">' + escapeHtml(lines.join('\r\n')) + '</pre>';
      }
      return html;
    }

    function layoutHistory() {
      var vw = global.innerWidth || 1440;
      // 窄屏右栏在下方占满整行，可用宽度就是视口宽度；宽屏时最多占 45%
      var avail = vw <= 902 ? vw - 24 : Math.min(HIST_MAX_W, Math.round(vw * 0.45));
      var pre = renew.querySelector('pre.bm-hist');
      if (!pre) return;
      var pres = renew.querySelectorAll('pre.bm-hist');
      // measureHistory 用当前字号做基准，而我们又会把量出来的字号写回去。
      // 先把**所有**块还原成基准字号，否则每次 resize 都会在上一次缩小过的字号上再缩一档
      // （与 /llm 的 fitHistory 同一个坑，2026-12-09 在 /llm 修过，这里一并对齐）。
      if (!histBaseFont) histBaseFont = getComputedStyle(pre).fontSize;
      for (var b = 0; b < pres.length; b++) {
        if (pres[b].style.fontSize && pres[b].style.fontSize !== histBaseFont) {
          pres[b].style.fontSize = histBaseFont;
        }
      }
      var m = measureHistory(histLines, pre, avail);
      if (!m) return;
      var w = Math.max(HIST_MIN_W, Math.min(m.width, avail));
      // --bm-hist-w 写在 <html> 上：CSS 里由它派生 --bm-panel-w，#right / #left 都用
      global.document.documentElement.style.setProperty('--bm-hist-w', w + 'px');
      // 历史是多个 <pre> 块，字号必须一起改：只改第一块的话，窄屏时后面块仍是基准字号，
      // 长行被 #renew_list 裁掉；且块高是按行数 × 14px 估的，字号不影响行高，不会跳滚动条。
      for (var p = 0; p < pres.length; p++) {
        if (pres[p].style.fontSize !== m.fontSize + 'px') {
          pres[p].style.fontSize = m.fontSize + 'px';
        }
      }
      // canvas 估宽与真实排版可能差几像素，且字号与宽度同时变化时一次测量可能
      // 仍拿到旧布局：按真实溢出量反复补，最多 4 轮（与 compare-pin.js 同思路）。
      for (var round = 0; round < 4; round++) {
        var over = pre.scrollWidth - pre.clientWidth;
        if (over <= 1) break;
        var next = Math.min(avail, w + over + 2);
        if (next === w) break;
        w = next;
        global.document.documentElement.style.setProperty('--bm-hist-w', w + 'px');
      }
    }

    // 窄屏表头适配（与 /llm 的 fitHead 同一套做法）：「性能」与右侧
    // 「总数 / 更新日期」挤不下时依次隐藏日期、总数，避免文字重叠或被表头
    // 的 overflow:hidden 裁成看不懂的半截。吸顶表头宽度随 --bm-panel-w 变
    // （展开对比列、右栏加宽都会挤到它），所以除了 resize 还用 ResizeObserver
    // 盯着吸顶表头本身的宽度变化。
    function setHdInfoMode(mode) {
      var info = host.querySelector('#info');
      if (!info || info.getAttribute('data-mode') === mode) return;
      info.setAttribute('data-mode', mode);
      var totalEl = info.querySelector('.info-total');
      var dateEl = info.querySelector('.info-date');
      if (dateEl) dateEl.style.display = mode === 'full' ? '' : 'none';
      if (totalEl) totalEl.style.display = (mode === 'full' || mode === 'total') ? '' : 'none';
    }

    function fitHead() {
      var info = host.querySelector('#info');
      if (!info) return;
      var cell = info.parentNode;
      var label = cell ? cell.querySelector('.hd-label') : null;
      if (!label) return;
      if (!cell.getBoundingClientRect().width) return;
      // 直接量真实布局：标题与右侧数字之间至少留 4px 间隙。
      // #info 是 float:right，太窄时会掉到「性能」下一行（被 28px 表头裁掉），
      // 那种情况水平间隙看起来还够，所以要先看它有没有换行。
      function crowded() {
        var ir = info.getBoundingClientRect();
        var lr = label.getBoundingClientRect();
        return ir.top > lr.top + 2 || ir.left - lr.right < 4;
      }
      setHdInfoMode('full');
      if (crowded()) {
        setHdInfoMode('total');
        if (crowded()) setHdInfoMode('none');
      }
    }

    var fitHeadScheduled = false;
    function scheduleFitHead() {
      if (fitHeadScheduled) return;
      fitHeadScheduled = true;
      var run = function () { fitHeadScheduled = false; fitHead(); };
      if (global.requestAnimationFrame) global.requestAnimationFrame(run);
      else global.setTimeout(run, 16);
    }

    var headObserver = null;
    if (global.ResizeObserver) {
      headObserver = new global.ResizeObserver(function () { scheduleFitHead(); });
      var stickyHead = host.querySelector('#left .bm-head-sticky');
      if (stickyHead) headObserver.observe(stickyHead);
    }
    scheduleFitHead();

    function onResize() {
      // 视口宽度变了，右栏可用宽度也跟着变（窄屏/宽屏切换时要重算）
      if (histLines.length) layoutHistory();
      scheduleFitHead();
    }

    global.addEventListener('resize', onResize, { passive: true });

    vlistCleanup = function () {
      fillCancelled = true;
      global.removeEventListener('resize', onResize);
      if (headObserver) headObserver.disconnect();
    };

    // 历史文本不参与第一帧：下一帧再铺（1.8 万行主表优先）。
    // 不折行：量出最长那一行需要多宽，写到 --bm-hist-w，一行永远是一行。
    var histArmed = false;
    function armHistory() {
      if (histArmed || fillCancelled) return;
      histArmed = true;
      histLines = buildHistoryLines(history);
      renew.insertAdjacentHTML('beforeend', buildHistoryChunks());
      layoutHistory();
    }
    if (global.requestAnimationFrame) global.requestAnimationFrame(armHistory);
    else global.setTimeout(armHistory, 16);

    // 搜索索引放进空闲时间，滚动时每批只占几毫秒
    scheduleLocalIndex(type, items);

    if (keepY) global.scrollTo(0, keepY);
    if (onDone) onDone();

    var handle = {
      cancel: function () {
        if (vlistCleanup) {
          vlistCleanup();
          vlistCleanup = null;
        }
      },
      // 布局变化（展开/收起对比列、字体变化）后由调用方触发重排；
      // 行高固定 24px，主表不需要重绘，只需重算右栏宽度。
      refresh: onResize
    };
    global.__bmView = handle;
    return handle;
  }

  global.renderBenchmarkChunked = renderBenchmarkChunked;

  function boardSig(payload) {
    var data = payload && payload.data ? payload.data : payload;
    if (!data || !data.history) return '';
    return (data.type || '') + '|' + (data.last_update || '') + '|' + data.history.length;
  }

  // 首屏入口：同一份数据不重复铺 DOM。调用方可以先画缓存再换新数据。
  function paintBenchmark(payload) {
    var sig = boardSig(payload);
    if (!sig) return '';
    var host = document.getElementById('center');
    if (!host) return '';
    if (global.__bmSig === sig && host.querySelector('.bm-vlist')) return sig;
    renderBenchmarkChunked(payload, { container: host });
    var info = document.getElementById('info');
    var hide = document.getElementById('infohide');
    // shell 里已把总数/日期拆成 .info-total / .info-date 两个 span（fitHead 要靠
    // 它们逐级隐藏），这里只在旧结构（没有 span）时才回退到整串文本拷贝，
    // 否则 textContent 会把 span 冲掉，窄屏就没法只隐藏日期了。
    if (info && hide && !info.querySelector('.info-total')) info.textContent = hide.textContent;
    var spinner = document.getElementById('spinner');
    if (spinner) spinner.style.display = 'none';
    if (global.performance && global.performance.mark) {
      try { global.performance.mark('bm-rows'); } catch (e) { /* 重复 mark 忽略 */ }
    }
    global.__bmSig = sig;
    if (global.onBenchmarkPaint) {
      try { global.onBenchmarkPaint(); } catch (e2) { /* 交互层还没挂上 */ }
    }
    return sig;
  }

  global.paintBenchmark = paintBenchmark;

  // 吸顶表头已由 CSS position:sticky 接管，保留兼容空接口
  global.initBenchmarkSticky = function () {};
  global.syncBenchmarkSticky = function () {};
})(window);
