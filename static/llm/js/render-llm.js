/* 当前名次由服务端计算。只有旧快照才回退到首次收录分。 */
(function (global) {
  'use strict';

  var VENDOR_ORDER = [];
  var EFFORT_LABEL = { max: 'Max', high: 'High', medium: 'Med', low: 'Low' };
  var SOURCE_LABEL = {
    aa: 'Artificial Analysis',
    aa_v4: 'AA Index v4',
    arena_agent: 'Arena Agent',
    arena_coding: 'Arena Coding',
    arena_text: 'Arena Text',
    tbench: 'Terminal-Bench',
    livebench: 'LiveBench',
    aicodingdaily: 'AI Coding Daily',
    opencompass: 'OpenCompass',
    superclue: 'SuperCLUE',
    seal: 'Scale SEAL',
    benchleader: 'BenchLeader'
  };

  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // 兼容尚无 current 的旧快照。
  function collectRanking(history) {
    // history 存的是日期倒序；按正序扫，保留每个型号首次入库的 mark（冻结）
    var days = (history || []).slice().sort(function (a, b) {
      var da = (a && a.date) || '';
      var db = (b && b.date) || '';
      return da < db ? -1 : da > db ? 1 : 0;
    });
    var merged = {};
    var order = [];
    for (var i = 0; i < days.length; i++) {
      var items = (days[i] && days[i].items) || [];
      for (var j = 0; j < items.length; j++) {
        var item = items[j];
        var name = item && item.name;
        if (!name || merged[name]) continue;
        merged[name] = item;
        order.push(name);
      }
    }
    var list = [];
    for (var k = 0; k < order.length; k++) list.push(merged[order[k]]);
    list.sort(function (a, b) {
      return (b.mark || 0) - (a.mark || 0) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
    });
    return list.map(function (r, i) {
      return Object.assign({}, r, { id: r.name, rank: i + 1, status: 'ranked' });
    });
  }

  // 厂商图标：内联 SVG（scripts/fetch_vendor_logos.py 生成），currentColor 跟随文字颜色。
  // 没有映射的厂商返回空串，行里仍有文字厂商徽标兜底。
  function vendorIcon(vendor) {
    if (!vendor) return '';
    var logos = global.LLM_VENDOR_LOGOS || {};
    var markup = logos[vendor];
    if (!markup) return '';
    return '<i class="vl" aria-hidden="true" title="' + escapeHtml(vendor) + '">' + markup + '</i>';
  }

  function vendorBadge(vendor) {
    if (!vendor) return '';
    var index = VENDOR_ORDER.indexOf(vendor);
    if (index < 0) { VENDOR_ORDER.push(vendor); index = VENDOR_ORDER.length - 1; }
    return '<span class="v v' + (index % 8) + '">' + escapeHtml(vendor) + '</span>';
  }

  function effortBadge(effort) {
    if (!effort) return '';
    var label = EFFORT_LABEL[effort] || effort;
    return '<span class="e e-' + escapeHtml(effort) + '" title="推理等级">' + escapeHtml(label) + '</span>';
  }

  var labels = { ranked: '综合榜', estimated: '估算', outside: '超出校准范围',
    pending: '待验证', stale: '本期缺测', specialty: '专项榜' };

  function markText(item) {
    if (item.rank) return item.mark.toFixed(2);
    if (item.estimate != null) return '估算 ' + item.estimate.toFixed(2);
    return labels[item.status] || '—';
  }

  function displayBoard(data, key) {
    var current = data.current;
    var board = current && current.boards && current.boards[key];
    var overall = current ? current.records.concat(current.others || []) : collectRanking(data.history);
    var byId = Object.create(null);
    overall.forEach(function (r) { byId[r.id] = r; });
    var rows = board ? board.records.map(function (r) {
      return Object.assign({}, byId[r.id], r);
    }) : overall;
    var lookup = Object.create(null);
    var names = Object.create(null);
    rows.forEach(function (row) {
      lookup[row.id] = row;
      names[row.name] = row;
    });
    global.LlmView = { key: board ? key : 'overall', byId: lookup, byName: names,
      rows: rows, labels: labels, markText: markText, sourceLabel: SOURCE_LABEL,
      max: rows.length ? rows[0].mark : 0, board: board };
    return rows;
  }

  function buildNavigation(data, view) {
    if (!data.current) return '';
    var current = data.current;
    var html = '<div id="llm-nav"><div class="llm-tabs" role="group" aria-label="评测维度">';
    function tab(key, label, count) {
      html += '<button type="button" data-board="' + escapeHtml(key) + '" aria-pressed="'
        + (view.key === key) + '">' + escapeHtml(label) + ' <small>' + count + '</small></button>';
    }
    tab('overall', '综合', current.records.length);
    Object.keys(current.boards || {}).forEach(function (key) {
      var b = current.boards[key];
      tab(key, b.title, b.records.length);
    });
    html += '</div><div class="llm-caption">';
    if (view.board) html += escapeHtml(view.board.label);
    else {
      html += '正式排名 ' + current.records.length + ' 项';
      ['estimated', 'outside', 'pending', 'stale'].forEach(function (s) {
        if (current.counts && current.counts[s]) html += ' · <a href="#group-' + s + '">' + labels[s] + ' ' + current.counts[s] + '</a>';
      });
    }
    return html + '</div></div>';
  }

  function buildRows(items) {
    var max = global.LlmView.max;
    var html = '';
    var lastStatus = '';
    items.forEach(function (item, i) {
      var status = item.status;
      if (!item.rank && status !== lastStatus) {
        html += '<tr class="llm-group" id="group-' + status + '"><td colspan="3">'
          + labels[status] + ' · 不计入综合排名</td></tr>';
      }
      lastStatus = status;
      var width = max && item.rank ? Math.max(1, Math.round(item.mark / max * 100)) : 0;
      var sources = item.sources || [];
      var families = item.families == null ? sources.length : item.families;
      var tip = sources.map(function (s) { return SOURCE_LABEL[s] || s; }).join(' / ');
      var badge = sources.length
        ? '<span class="src' + (item.rank ? '' : ' src-solo') + '" title="' + escapeHtml(tip) + '">'
          + sources.length + ' 源</span>'
        : '';
      var score = escapeHtml(markText(item));
      html += '<tr data-row="' + i + '" data-vendor="' + escapeHtml(item.vendor || '') + '"'
        + ' data-effort="' + escapeHtml(item.effort || '') + '" data-families="' + families + '">'
        + '<td>' + (item.rank || '—') + '</td>'
        + '<td>' + vendorIcon(item.vendor) + '<span class="mname" title="' + escapeHtml(item.name) + '">' + escapeHtml(item.name) + '</span>'
        + vendorBadge(item.vendor) + effortBadge(item.effort)
        + badge + '</td>'
        + '<td><button type="button" class="llm-detail" aria-label="' + escapeHtml(item.name) + ' 评分明细" title="查看评分明细">ⓘ</button>'
        + (item.rank ? '<div style="width:' + width + '%">' + score + '</div>' : '<span class="llm-unranked">' + score + '</span>')
        + '</td></tr>';
    });
    return html;
  }

  // 右侧更新历史：按日期切块（每块一个 <pre>），屏幕外的块靠 content-visibility:auto
  // 跳过排版。全量文本仍在 DOM 里，所以 Ctrl+f 能搜到历史里的任何型号。
  // 不切块的话：今天是 1 天/367 行（约 1 万字），但 history 是 append-only，
  // 一年后会变成单个十几万字符的 <pre>（实测 4000 行单块排版 51ms）。
  var HIST_CHUNK_DAYS = 120;

  function buildHistory(history) {
    var html = '';
    var list = history || [];
    for (var i = 0; i < list.length; i += HIST_CHUNK_DAYS) {
      var lines = [];
      var stop = Math.min(i + HIST_CHUNK_DAYS, list.length);
      for (var k = i; k < stop; k++) {
        var day = list[k];
        var items = (day && day.items) || [];
        if (!items.length) continue;
        lines.push(day.date + '  (+' + items.length + ')');
        for (var j = 0; j < items.length; j++) {
          var item = items[j];
          var extra = [];
          if (item.vendor) extra.push(item.vendor);
          if (item.effort) extra.push('推理 ' + (EFFORT_LABEL[item.effort] || item.effort));
          lines.push((j + 1) + '.' + (item.name || '') + (extra.length ? '（' + extra.join('，') + '）' : ''));
        }
        lines.push('');
      }
      if (!lines.length) continue;
      // 块高按 CSS 固定行高 18px 推算，
      // 写成 contain-intrinsic-size 让未布局的块也有正确高度，滚动条不会跳。
      html += '<pre style="contain-intrinsic-size:auto ' + Math.round(lines.length * 18) + 'px">'
        + escapeHtml(lines.join('\r\n')) + '</pre>';
    }
    return html;
  }

  /**
   * 对外主函数：renderLlm(json) → HTML 字符串（与 renderBenchmark 同构）
   */
  function renderLlm(payload, boardKey) {
    var data = payload && payload.data ? payload.data : payload;
    var history = data.history || [];
    var lastUpdate = (data.current && data.current.date) || data.last_update || '';
    var items = displayBoard(data, boardKey);
    var view = global.LlmView;
    var total = items.filter(function (row) { return row.rank; }).length;
    if (global.BenchmarkLocalSearch && global.BenchmarkLocalSearch.build) {
      global.BenchmarkLocalSearch.build(items);
    }

    // 统计：厂商分布、推理等级分布。
    // 厂商 chip 按「该厂商最高分模型在总榜中的名次」排序（等效厂商实力排名），
    // 数量仍显示在 chip 上，但不再作为排序主键。
    var vendors = {};
    var vendorBestRank = {};
    var efforts = { max: 0, high: 0, medium: 0, low: 0 };
    for (var i = 0; i < items.length; i++) {
      var item = items[i];
      if (item.vendor) {
        vendors[item.vendor] = (vendors[item.vendor] || 0) + 1;
        // items 已按 mark 降序，首次出现即该厂商最佳名次
        if (vendorBestRank[item.vendor] == null) vendorBestRank[item.vendor] = item.rank || Infinity;
      }
      if (item.effort && efforts[item.effort] != null) efforts[item.effort] += 1;
    }
    var vendorChips = '';
    Object.keys(vendors)
      .sort(function (a, b) {
        return vendorBestRank[a] - vendorBestRank[b]
          || vendors[b] - vendors[a]
          || (a < b ? -1 : a > b ? 1 : 0);
      })
      .slice(0, 12)
      .forEach(function (name) {
        vendorChips += '<button type="button" class="fchip" data-filter-vendor="' + escapeHtml(name) + '"'
          + ' title="' + (isFinite(vendorBestRank[name]) ? '该厂商最高排名 #' + vendorBestRank[name] : '暂无名次') + '">'
          + vendorIcon(name) + escapeHtml(name) + '<i>' + vendors[name] + '</i></button>';
      });

    // 筛选条默认收起；展开状态记在 localStorage，刷新后保留
    var filtersOpen = false;
    try {
      filtersOpen = localStorage.getItem('m2_llm_filters_open') === '1';
    } catch (e) {
      filtersOpen = false;
    }
    var filterLabel = filtersOpen ? '收起筛选' : '展开筛选';
    var filterText = filtersOpen ? '收起' : '筛选';
    var filterIcon = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">'
      + '<path fill="currentColor" d="M10 18h4v-2h-4v2zM3 6v2h18V6H3zm3 7h12v-2H6v2z"/></svg>';

    var html = '';
    html += '<div id="head"><a href="/llm">大模型性能天梯表</a>'
      + '<button type="button" id="filter_toggle" class="ftog' + (filtersOpen ? ' on' : '') + '"'
      + ' title="' + filterLabel + '" aria-label="' + filterLabel + '"'
      + ' aria-expanded="' + (filtersOpen ? 'true' : 'false') + '" aria-controls="filters">'
      + filterIcon + '<span class="ftog-text">' + filterText + '</span></button>'
      + '</div>';
    html += buildNavigation(data, view);
    html += '<div id="filters"' + (filtersOpen ? '' : ' class="is-collapsed"') + '>'
      + '<div class="frow"><span class="flabel">厂商</span>' + vendorChips
      + '<button type="button" class="fchip reset" data-filter-vendor="">全部</button></div>'
      + '<div class="frow"><span class="flabel">推理</span>'
      + '<button type="button" class="fchip" data-filter-effort="max">Max<i>' + efforts.max + '</i></button>'
      + '<button type="button" class="fchip" data-filter-effort="high">High<i>' + efforts.high + '</i></button>'
      + '<button type="button" class="fchip" data-filter-effort="medium">Med<i>' + efforts.medium + '</i></button>'
      + '<button type="button" class="fchip" data-filter-effort="low">Low<i>' + efforts.low + '</i></button>'
      + '<button type="button" class="fchip reset" data-filter-effort="">全部</button></div>'
      + '<div class="frow"' + (view.board ? ' hidden' : '') + '><span class="flabel">独立来源</span>'
      + '<button type="button" class="fchip" data-filter-sources="2">≥2 家</button>'
      + '<button type="button" class="fchip" data-filter-sources="3">≥3 家</button>'
      + '<button type="button" class="fchip reset" data-filter-sources="">全部</button></div>'
      + '</div>';

    html += '<div id="left"><table><colgroup>'
      + '<col class="lc-rank"><col class="lc-name"><col class="lc-mark">'
      + '</colgroup><thead><tr>'
      + '<th>排名</th>'
      + '<th>大模型</th>'
      + '<th><div class="hd-label">' + (view.board ? '专项得分' : '综合得分') + '</div>'
      + '<div id="info"><span class="info-total">总数 <b>' + total + '</b></span>'
      + '<span class="info-date">更新日期 <b>' + escapeHtml(lastUpdate) + '</b></span></div></th>'
      + '</tr></thead>';
    html += '<tbody>' + buildRows(items) + '</tbody></table></div>';
    html += '<div id="infohide" style="display:none;">总数:' + total + ' , 更新日期 ' + lastUpdate + '</div>';

    html += '<div id="right"><div id="renew_list"><div class="panel">'
      + '<h4>评分口径</h4>'
      + (data.current ? '<p>综合榜依据 AA ' + escapeHtml(((data.methodology || {}).versions || {}).aa || "") + ' 与 Arena Agent，按固定标尺校准。各来源取最佳实测配置，同机构及工程类评测限权。同分并列。</p>'
        + '<p>估算区仅供参考。证据不足、超出校准范围或缺测的型号保留可查。专项榜按各自来源单独排名。</p>'
        + '<p>点击 ⓘ 查看配置、证据和未计分原因。上次新增 ' + escapeHtml(data.last_update) + '。</p>'
        : '<p>旧版快照按首次收录分排序。</p>')
      + '<h4>使用说明</h4>'
      + '<div class="intro-list">'
      + '<p>查询请：连续按两下s  或  Ctrl + f</p>'
      + '<p>每日采集，校验通过后更新</p>'
      + '<p>点击左侧每一行可以选取进行对比</p>'
      + '<p>点击对比列每一行可以移出对比列</p>'
      + '<p>点击对比列表头只隐藏对比列，已选内容会保留</p>'
      + '</div>'
      + '<h4>更新历史</h4>' + buildHistory(history)
      + '</div></div></div>';

    return html;
  }

  // 供 menu.js 的搜索面板零请求检索：与 BenchmarkLocalSearch 接口一致
  var localIndex = null;

  function buildSearchIndex(items) {
    var records = [];
    var docs = [];
    var ranks = [];
    var fuzzy = global.FuzzySearch;
    for (var i = 0; i < items.length; i++) {
      var item = items[i];
      var vendor = item.vendor || '';
      records.push({
        id: item.id, status: item.status, status_label: labels[item.status], estimate: item.estimate,
        rank: item.rank,
        title: item.name,
        mark: item.mark,
        vendor: vendor,
        effort: item.effort || '',
        summary: [vendor, item.rank ? '排名 ' + item.rank : labels[item.status],
          item.rank ? '得分 ' + item.mark : '', item.effort ? '推理 ' + item.effort : ''].filter(Boolean).join(' · ')
      });
      ranks.push(item.rank || items.length);
      docs.push(fuzzy ? fuzzy.prepare(item.name.replace(/\+/g, " plus "), fuzzy.vendorHaystack(item.name, vendor)) : null);
    }
    localIndex = { records: records, docs: docs, ranks: ranks, kind: 'llm' };
  }

  function searchLocal(query, limit) {
    if (!localIndex || !global.FuzzySearch) return [];
    var idxs = global.FuzzySearch.bestIndices(
      localIndex.docs, String(query || "").replace(/\+/g, " plus "), limit || 50, localIndex.ranks
    );
    var records = localIndex.records;
    var max = 0;
    for (var i = 0; i < idxs.length; i++) {
      if (records[idxs[i]].mark > max) max = records[idxs[i]].mark;
    }
    var out = [];
    for (var j = 0; j < idxs.length; j++) {
      var r = records[idxs[j]];
      out.push({
        id: r.id, status: r.status, status_label: r.status_label, estimate: r.estimate,
        rank: r.rank, title: r.title, mark: r.mark, url: '/llm',
        vendor: r.vendor, effort: r.effort, summary: r.summary,
        width: r.rank && max > 0 ? Math.max(2, Math.round(r.mark / max * 100)) : 0
      });
    }
    return out;
  }

  global.BenchmarkLocalSearch = {
    ready: function (kind) { return !!(localIndex && (!kind || kind === 'llm')); },
    search: searchLocal,
    build: buildSearchIndex
  };

  global.renderLlm = renderLlm;
})(window);
