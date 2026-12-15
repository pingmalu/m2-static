/*********************************
* 功能：天梯榜交互（对比列、滚动固定、搜索加入对比）
* 数据铺列表由 paintBenchmark 负责，这里不再重复拉数、不再用动画改大块高度。
**********************************/
(function () {
  'use strict';

  var wired = false;

  function pageKind() {
    if (window.BenchmarkMeta && window.BenchmarkMeta.kind) return window.BenchmarkMeta.kind;
    var m = String(window.callurl || '').match(/\/(cpu|gpu|hard)(?:\/|$)/i);
    return m ? m[1].toLowerCase() : 'cpu';
  }

  function pageMax() {
    return (window.BenchmarkMeta && window.BenchmarkMeta.max) || 0;
  }

  function hideSpinner() {
    var spinner = document.getElementById('spinner');
    if (spinner) spinner.style.display = 'none';
  }

  function onFail() {
    if (window.__bmSig) return;
    hideSpinner();
    var center = document.getElementById('center');
    if (center && !center.querySelector('.bm-vlist')) {
      center.innerHTML = '<div style="padding:2rem;font-size:14px;color:#a00">天梯表数据加载失败，请稍后刷新重试。</div>';
    }
  }

  // 对比列位置交给 compare-pin.js，这里只在显隐时立刻对齐一次
  function positionChose() {
    if (window.bmPinCompare) window.bmPinCompare('sync');
  }

  function showBoardPanels(compareOn) {
    var list = document.getElementById('chose_list');
    var renew = document.getElementById('renew_list');
    if (list) list.style.display = compareOn ? 'block' : 'none';
    if (renew) renew.style.display = compareOn ? 'none' : '';
    positionChose();
    if (!compareOn && window.__bmView && window.__bmView.refresh) window.__bmView.refresh();
  }

  function trHtml(item) {
    var BC = window.BenchmarkCompare;
    var id = 'cmp_' + BC.keyForItem(item).replace(/[^0-9A-Za-z_\u4e00-\u9fa5]/g, '_');
    var maxMark = pageMax() || 100;
    var width = 100;
    if (item.mark > 0) width = Math.min(100, Math.round(item.mark / maxMark * 100));
    return '<tr id="' + BC.escapeHtml(id) + '" class="chose_one"'
      + ' data-key="' + BC.escapeHtml(BC.keyForItem(item)) + '">'
      + '<td>' + BC.escapeHtml(item.rank || '-') + '</td>'
      + '<td>' + BC.escapeHtml(item.name) + '</td>'
      + '<td style="text-align:left;"><div style="width:' + width + '%">'
      + BC.escapeHtml(item.mark) + '</div></td></tr>';
  }

  function renderCompareList(items) {
    var head = document.getElementById('chose_head');
    if (!head) return;
    var body = head.parentNode;
    var old = body.querySelectorAll('tr.chose_one');
    for (var i = 0; i < old.length; i++) old[i].parentNode.removeChild(old[i]);
    if (items && items.length) {
      var html = '';
      for (var j = 0; j < items.length; j++) html += trHtml(items[j]);
      body.insertAdjacentHTML('beforeend', html);
    }
    showBoardPanels(!!(items && items.length));
  }

  function addItem(item) {
    var BC = window.BenchmarkCompare;
    if (!BC) return;
    if (!BC.add(pageKind(), item)) {
      showBoardPanels(true);
      BC.flashExisting(pageKind(), item, 0);
    }
  }

  function bindOnce() {
    if (wired) return;
    var BC = window.BenchmarkCompare;
    if (!BC) return;
    wired = true;

    document.getElementById('center').addEventListener('click', function (e) {
      var target = e.target;
      if (!target || !target.closest) return;
      var row = target.closest('#left .bm-row');
      if (row && window.BenchmarkMeta && window.BenchmarkMeta.items) {
        // 行号挂在 data-bm 上（分块静态渲染）；_bm 是旧虚拟列表留下的兼容属性
        var raw = row.getAttribute('data-bm');
        var idx = raw !== null ? parseInt(raw, 10) : row._bm;
        if (idx == null || isNaN(idx)) return;
        var item = window.BenchmarkMeta.items[idx];
        if (!item) return;
        addItem({ name: item.name, rank: idx + 1, mark: item.mark });
        return;
      }
      var tr = target.closest('#left tbody tr');
      if (!tr) return;
      var cells = tr.children;
      addItem({
        name: cells[1] ? cells[1].textContent : '',
        rank: cells[0] ? cells[0].textContent : '',
        mark: parseInt(cells[2] ? cells[2].textContent : '', 10) || 0
      });
    });

    document.getElementById('chose_list').addEventListener('click', function (e) {
      var tr = e.target && e.target.closest ? e.target.closest('tr.chose_one') : null;
      if (!tr) return;
      BC.remove(pageKind(), tr.getAttribute('data-key'));
    });

    document.getElementById('chose_head').addEventListener('click', function () {
      showBoardPanels(false);
    });

    BC.onChange(pageKind(), renderCompareList);
  }

  function syncPage() {
    if (!window.__bmSig || !window.BenchmarkCompare) return;
    bindOnce();
    renderCompareList(window.BenchmarkCompare.get(pageKind()));
    hideSpinner();
    if (window.initBenchmarkSticky) window.initBenchmarkSticky(document.getElementById('center'));
  }

  window.onBenchmarkPaint = syncPage;
  window.__bmShowCompare = showBoardPanels;

  function consume(res) {
    if (res && res.cached && window.paintBenchmark) window.paintBenchmark(res.cached);
    syncPage();
    var net = res && res.network;
    if (!net || !net.then) {
      if (!window.__bmSig) onFail();
      return;
    }
    net.then(function (fresh) {
      if (fresh && window.paintBenchmark) window.paintBenchmark(fresh);
      syncPage();
      if (!window.__bmSig) onFail();
    }, function () {
      if (!window.__bmSig) onFail();
    });
  }

  function boot() {
    if (window.__bmReady && window.__bmReady.then) {
      window.__bmReady.then(consume, function () {
        if (!window.__bmSig) onFail();
      });
      return;
    }
    if (window.fetch && window.callurl) {
      window.fetch(window.callurl).then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      }).then(function (json) {
        if (window.paintBenchmark) window.paintBenchmark(json);
        syncPage();
        if (!window.__bmSig) onFail();
      }, onFail);
      return;
    }
    if (window.jQuery && window.callurl) {
      window.jQuery.ajax({ url: window.callurl, dataType: 'json' })
        .done(function (json) {
          if (window.paintBenchmark) window.paintBenchmark(json);
          syncPage();
        })
        .fail(onFail);
    }
  }

  if (window.jQuery) window.jQuery(boot);
  else window.addEventListener('DOMContentLoaded', boot);
})();

// 搜索结果点击：由 menu.js 的 Angular 模板调用。
// 只加入对比列（已存在则闪烁提示），不隐藏搜索面板、不清空输入。
window.addSearchToCompare = function (url, title, summary, extra) {
  var BC = window.BenchmarkCompare;
  if (!BC) return;
  extra = extra || {};
  var kind = extra.kind || BC.kindFromUrl(url);
  if (!kind) return;
  var parsed = BC.parseSummary(summary);
  var item = {
    name: title,
    rank: parseInt(extra.rank, 10) || parsed.rank,
    mark: parseInt(extra.mark, 10) || parsed.mark
  };
  var added = BC.add(kind, item);
  var pageKind = String(window.callurl || '').split('/').pop();
  if (pageKind === kind) {
    if (window.__bmShowCompare) window.__bmShowCompare(true);
    if (!added) BC.flashExisting(kind, item, 0);
  } else {
    var label = { cpu: 'CPU', gpu: 'GPU', hard: 'HARD' }[kind] || kind;
    searchToast((added ? '已加入 ' : '已在 ') + label + ' 对比列');
  }
};

function searchToast(text) {
  var el = document.getElementById('search_toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'search_toast';
    document.body.appendChild(el);
  }
  el.textContent = text;
  el.style.display = 'block';
  clearTimeout(searchToast._t);
  searchToast._t = setTimeout(function () { el.style.display = 'none'; }, 1400);
}
