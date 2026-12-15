/*********************************
* 功能：天梯榜搜索结果面板增强
*   1. 面板可拖动到屏幕任意位置（拖动阈值 4px，不影响行点击加入对比）
*   2. 拖动后的位置写入 localStorage，刷新后保留
*   3. 点击搜索区（输入框 + 结果面板）以外地区时隐藏面板，输入内容保留
*   4. 输入框重新聚焦时，若已有输入内容则重新检索并展开面板
* 依赖：jQuery（menu.js 内置）、Angular searchCtrl（menu.js）
**********************************/
(function ($) {
  'use strict';
  var POS_KEY = 'm2_benchmark_search_pos';
  var $panel = $('#search_result');
  if (!$panel.length) return;

  function clamp(v, min, max) { return Math.min(Math.max(v, min), max); }

  // 按视口坐标定位（面板是 position:fixed），并限制在屏幕内
  function applyPos(left, top) {
    var w = $panel.outerWidth(), h = $panel.outerHeight();
    left = clamp(left, 0, Math.max(0, $(window).width() - w));
    top = clamp(top, 0, Math.max(0, $(window).height() - h));
    $panel.css({ left: left + 'px', top: top + 'px', right: 'auto' }).addClass('dragged');
  }

  // 恢复上次拖动的位置（刷新也保留）
  try {
    var saved = JSON.parse(localStorage.getItem(POS_KEY) || 'null');
    if (saved && typeof saved.left === 'number' && typeof saved.top === 'number') {
      applyPos(saved.left, saved.top);
    }
  } catch (e) { /* 忽略损坏的存储 */ }

  var dragging = false, moved = false;
  var startX = 0, startY = 0, baseLeft = 0, baseTop = 0;

  function pointFrom(e) {
    var t = (e.touches && e.touches[0]) ||
      (e.originalEvent && e.originalEvent.touches && e.originalEvent.touches[0]);
    return t ? { x: t.clientX, y: t.clientY } : { x: e.clientX, y: e.clientY };
  }

  $panel.on('mousedown touchstart', function (e) {
    if ($(e.target).closest('#search_close').length) return; // 关闭按钮不拖
    // 点在滚动条上不拖（避免拖动代替滚动）
    if (e.target.clientWidth && e.originalEvent.offsetX > e.target.clientWidth) return;
    // 触屏：结果列表可滚动时保留原生滚动（从表头/边缘拖动面板）
    if (e.type === 'touchstart') {
      var nei = document.getElementById('search_nei');
      if (nei && $.contains(nei, e.target) && nei.scrollHeight > nei.clientHeight) return;
    }
    var p = pointFrom(e);
    var rect = $panel[0].getBoundingClientRect();
    dragging = true; moved = false;
    startX = p.x; startY = p.y;
    baseLeft = rect.left; baseTop = rect.top;
  });

  function onMove(e) {
    if (!dragging) return;
    var p = pointFrom(e);
    var dx = p.x - startX, dy = p.y - startY;
    if (!moved && Math.abs(dx) < 4 && Math.abs(dy) < 4) return; // 阈值内视为点击
    moved = true;
    applyPos(baseLeft + dx, baseTop + dy);
    if (e.cancelable) e.preventDefault(); // 阻止文本选中 / 触摸滚动
  }
  $(document).on('mousemove', onMove);
  // touchmove 需要 passive:false 才能 preventDefault
  document.addEventListener('touchmove', onMove, { passive: false });

  function onUp() {
    if (!dragging) return;
    dragging = false;
    if (moved) {
      var rect = $panel[0].getBoundingClientRect();
      try {
        localStorage.setItem(POS_KEY, JSON.stringify({ left: rect.left, top: rect.top }));
      } catch (e) { /* 存储不可用时本次会话仍生效 */ }
    }
  }
  $(document).on('mouseup touchend touchcancel', onUp);

  // 拖动结束后抑制那次 click（捕获阶段拦截，避免误触发行点击 / 链接跳转）
  $panel[0].addEventListener('click', function (e) {
    if (moved) {
      e.stopPropagation();
      e.preventDefault();
      moved = false;
    }
  }, true);

  // 从下而上同步收起并淡出（外框、表头排名栏、列表与关闭按钮一起渐变消失）
  function hideSearchPanel() {
    if (!$panel.is(':visible') || $panel.hasClass('is-hiding')) return;
    $panel.stop(true, false).addClass('is-hiding').animate(
      { height: 0, paddingTop: 0, paddingBottom: 0, opacity: 0 },
      200,
      function () {
        $panel.hide().removeClass('is-hiding').css({
          height: '', paddingTop: '', paddingBottom: '', opacity: ''
        });
      }
    );
  }

  function showSearchPanel() {
    var wasVisible = $panel.is(':visible');
    if (wasVisible && !$panel.hasClass('is-hiding')) return;
    $panel.stop(true, false).removeClass('is-hiding').css({
      height: '', paddingTop: '', paddingBottom: ''
    });
    if (wasVisible) {
      $panel.animate({ opacity: 1 }, 150, function () {
        $panel.css('opacity', '');
      });
    } else {
      $panel.css('opacity', '').fadeIn(200);
    }
  }

  window.hideSearchPanel = hideSearchPanel;
  window.showSearchPanel = showSearchPanel;

  // 点击搜索区以外：只隐藏面板，保留输入内容（localStorage 已持久化）
  $(document).on('mousedown touchstart', function (e) {
    if ($(e.target).closest('#search_body').length) return;
    hideSearchPanel();
    if ($('#inpt_search').val().length === 0) {
      $('#inpt_search').parent('label').removeClass('active');
    }
  });

  // 重新聚焦：模型里还有查询才重新检索。关闭后模型已空，浏览器回填的文字直接清掉。
  $('#inpt_search').on('focus', function () {
    var scope = window.angular &&
      window.angular.element(document.getElementById('search_body')).scope();
    if (scope && !scope.greeting) {
      if (this.value) {
        this.value = '';
        $(this).parent('label').removeClass('active');
      }
      return;
    }
    if (!$(this).val() || ($panel.is(':visible') && !$panel.hasClass('is-hiding'))) return;
    if (scope) {
      scope.$apply(function () { scope.change(); });
    }
  });

  // 窗口尺寸变化时把面板拉回屏幕内
  $(window).on('resize', function () {
    if (!$panel.hasClass('dragged')) return;
    var rect = $panel[0].getBoundingClientRect();
    applyPos(rect.left, rect.top);
  });
})(jQuery);
