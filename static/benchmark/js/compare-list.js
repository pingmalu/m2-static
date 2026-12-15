/*********************************
* 功能：天梯榜右侧对比列的本地存储（CPU / GPU / 硬盘各自独立）
* 说明：搜索结果点击后写入 localStorage，刷新页面或切换到其它榜单再回来都能恢复
**********************************/
(function (global) {
  'use strict';

  var PREFIX = 'm2_benchmark_compare_';
  var listeners = {};

  function storage() {
    try {
      return global.localStorage || null;
    } catch (e) {
      return null; // 隐私模式等场景下不可用，静默降级为内存态
    }
  }

  function normalizeKind(kind) {
    return (kind === 'cpu' || kind === 'gpu' || kind === 'hard') ? kind : 'cpu';
  }

  function keyOf(kind) {
    return PREFIX + normalizeKind(kind);
  }

  function keyForItem(item) {
    if (!item) return '';
    if (item.key) return String(item.key).toLowerCase();
    // 名称 + 得分作为唯一标识，避免同名型号（不同分数）互相覆盖
    var name = String(item.name || '').trim().replace(/\s+/g, ' ').toLowerCase();
    var mark = parseInt(item.mark, 10) || 0;
    return name + '|' + mark;
  }

  function get(kind) {
    var store = storage();
    if (!store) return [];
    try {
      var value = JSON.parse(store.getItem(keyOf(kind)) || '[]');
      return Array.isArray(value) ? value : [];
    } catch (e) {
      return [];
    }
  }

  function notify(kind, items) {
    var list = listeners[normalizeKind(kind)] || [];
    for (var i = 0; i < list.length; i++) {
      try {
        list[i](items);
      } catch (e) {
        // 单个监听器出错不影响其它监听器
      }
    }
  }

  function set(kind, items) {
    var store = storage();
    if (store) {
      try {
        store.setItem(keyOf(kind), JSON.stringify(items));
      } catch (e) {
        // 存储配额不足等情况：本次会话仍然生效
      }
    }
    notify(kind, items);
  }

  function add(kind, item) {
    kind = normalizeKind(kind);
    var key = keyForItem(item);
    if (!key) return false;

    var items = get(kind);
    for (var i = 0; i < items.length; i++) {
      if (keyForItem(items[i]) === key) return false; // 已存在，不重复添加
    }

    items.push({
      key: key,
      name: String(item.name || ''),
      rank: parseInt(item.rank, 10) || 0,
      mark: parseInt(item.mark, 10) || 0
    });
    set(kind, items);
    return true;
  }

  function remove(kind, key) {
    kind = normalizeKind(kind);
    key = String(key || '').toLowerCase();
    var items = get(kind);
    var kept = [];
    for (var i = 0; i < items.length; i++) {
      if (keyForItem(items[i]) !== key) kept.push(items[i]);
    }
    set(kind, kept);
  }

  function clear(kind) {
    set(normalizeKind(kind), []);
  }

  // 从搜索索引的 summary（"CPU · 排名 1 · 得分 171059"）里取排名和得分
  function parseSummary(summary) {
    var text = String(summary || '');
    var rank = /排名\s*(\d+)/.exec(text);
    var mark = /得分\s*(\d+)/.exec(text);
    return {
      rank: rank ? parseInt(rank[1], 10) : 0,
      mark: mark ? parseInt(mark[1], 10) : 0
    };
  }

  function kindFromUrl(url) {
    var match = /^\/(cpu|gpu|hard)(?:[?#].*)?$/.exec(String(url || ''));
    return match ? match[1] : null;
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // 重复添加时闪烁对比列里已存在的行（按 data-key 精确匹配，避免 id 含特殊字符导致选择器失效）。
  function flashExisting(kind, item, delayMs) {
    var $ = global.jQuery;
    if (!$) return;
    kind = normalizeKind(kind);
    var pageKind = String(global.callurl || '').split('/').pop();
    if (pageKind !== kind) return;
    var key = keyForItem(item);
    if (!key) return;
    function run() {
      var $list = $('#chose_list');
      var $row = $list.find('tr.chose_one').filter(function () {
        return String($(this).attr('data-key') || '').toLowerCase() === key;
      }).first();
      if (!$row.length) return;
      var prevTimer = $row.data('flashTimer');
      if (prevTimer) clearTimeout(prevTimer);
      $row.removeClass('chose_flash');
      // 强制回流，保证连续重复点击时动画每次都能重新触发
      void $row[0].offsetWidth;
      $row.addClass('chose_flash');
      $row.data('flashTimer', setTimeout(function () {
        $row.removeClass('chose_flash').removeData('flashTimer');
      }, 680));
    }
    if (delayMs > 0) {
      setTimeout(run, delayMs);
    } else {
      run();
    }
  }

  function onChange(kind, fn) {
    kind = normalizeKind(kind);
    if (!listeners[kind]) listeners[kind] = [];
    listeners[kind].push(fn);
  }

  global.BenchmarkCompare = {
    get: get,
    add: add,
    remove: remove,
    clear: clear,
    onChange: onChange,
    parseSummary: parseSummary,
    kindFromUrl: kindFromUrl,
    keyForItem: keyForItem,
    flashExisting: flashExisting,
    escapeHtml: escapeHtml
  };
})(window);
