/* ===== Lab 首页交互脚本：分类筛选、即时搜索、自适应视图切换、增强预览弹窗 ===== */
(function () {
  var mainEl = document.getElementById('mainContent');
  var tabs = Array.prototype.slice.call(document.querySelectorAll('.filter-tab'));
  var groups = Array.prototype.slice.call(document.querySelectorAll('.group'));
  var cards = Array.prototype.slice.call(document.querySelectorAll('.card'));
  var searchBox = document.getElementById('searchBox');
  var searchInput = document.getElementById('searchInput');
  var searchClear = document.getElementById('searchClear');
  var emptyState = document.getElementById('emptyState');
  var emptyReset = document.getElementById('emptyReset');
  var liveRegion = document.getElementById('liveRegion');
  var viewBtns = Array.prototype.slice.call(document.querySelectorAll('.view-btn'));
  var toolbarWrap = document.getElementById('toolbarWrap');
  var toolbarSentinel = document.getElementById('toolbarSentinel');
  var backTopBtn = document.getElementById('backTop');

  var activeFilter = 'all';
  var manualView = null;
  var mobileMql = window.matchMedia ? window.matchMedia('(max-width: 560px)') : null;

  /* 入场动画结束后释放动画层，避免筛选/主题切换闪烁 */
  setTimeout(function () {
    document.documentElement.classList.add('is-settled');
  }, 800);

  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  /* ===== 视图模式：手机端自动默认紧凑列表，桌面默认网格，支持手动覆盖 ===== */
  function setView(mode) {
    var next = mode === 'list' ? 'list' : 'grid';
    if (mainEl) {
      mainEl.setAttribute('data-view', next);
    }
    viewBtns.forEach(function (btn) {
      var active = btn.dataset.view === next;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  }

  function syncResponsiveView() {
    if (manualView) {
      setView(manualView);
      return;
    }
    setView(mobileMql && mobileMql.matches ? 'list' : 'grid');
  }

  viewBtns.forEach(function (btn) {
    btn.addEventListener('click', function () {
      manualView = btn.dataset.view === 'list' ? 'list' : 'grid';
      setView(manualView);
    });
  });

  if (mobileMql) {
    var onMobileChange = function () {
      syncResponsiveView();
    };
    if (mobileMql.addEventListener) {
      mobileMql.addEventListener('change', onMobileChange);
    } else if (mobileMql.addListener) {
      mobileMql.addListener(onMobileChange);
    }
  }
  syncResponsiveView();

  /* ===== 统一筛选与搜索管线 ===== */
  function updateView() {
    document.documentElement.classList.add('is-settled');
    var query = searchInput ? searchInput.value.trim().toLowerCase() : '';
    if (searchBox) {
      searchBox.classList.toggle('has-value', query.length > 0);
    }

    var totalVisible = 0;

    groups.forEach(function (group) {
      var groupKey = group.dataset.group;
      var groupEnabled = activeFilter === 'all' || groupKey === activeFilter;
      var groupCards = Array.prototype.slice.call(group.querySelectorAll('.card'));
      var visibleInGroup = 0;

      groupCards.forEach(function (card) {
        var haystack = card.dataset.search || '';
        var matched = groupEnabled && (!query || haystack.indexOf(query) !== -1);
        card.classList.toggle('is-hidden', !matched);
        if (matched) {
          visibleInGroup += 1;
        }
      });

      totalVisible += visibleInGroup;
      group.classList.toggle('is-hidden', !groupEnabled || visibleInGroup === 0);

      var countEl = group.querySelector('.group-count');
      if (countEl) {
        var totalInGroup = Number(countEl.dataset.total || groupCards.length);
        countEl.textContent = query
          ? pad2(visibleInGroup) + ' / ' + pad2(totalInGroup)
          : pad2(totalInGroup);
      }
    });

    if (emptyState) {
      emptyState.classList.toggle('is-visible', totalVisible === 0);
    }
    if (liveRegion) {
      liveRegion.textContent = query || activeFilter !== 'all'
        ? '当前显示 ' + totalVisible + ' 个项目'
        : '';
    }
  }

  function applyFilter(target) {
    activeFilter = target || 'all';
    tabs.forEach(function (t) {
      var active = t.dataset.filter === activeFilter;
      t.classList.toggle('is-active', active);
      t.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    updateView();
  }

  function clearSearch(focusInput) {
    if (!searchInput) return;
    searchInput.value = '';
    updateView();
    if (focusInput) {
      searchInput.focus();
    }
  }

  tabs.forEach(function (tab) {
    tab.addEventListener('click', function () {
      applyFilter(tab.dataset.filter);
    });
  });

  if (searchInput) {
    searchInput.addEventListener('input', updateView);
  }
  if (searchClear) {
    searchClear.addEventListener('click', function () {
      clearSearch(true);
    });
  }
  if (emptyReset) {
    emptyReset.addEventListener('click', function () {
      activeFilter = 'all';
      tabs.forEach(function (t) {
        var active = t.dataset.filter === 'all';
        t.classList.toggle('is-active', active);
        t.setAttribute('aria-selected', active ? 'true' : 'false');
      });
      clearSearch(true);
    });
  }

  /* 英雄区统计标签与页脚快速跳转 */
  document.querySelectorAll('[data-jump]').forEach(function (link) {
    link.addEventListener('click', function (e) {
      var groupKey = link.dataset.jump;
      if (searchInput && searchInput.value.trim()) {
        searchInput.value = '';
      }
      applyFilter('all');
      var targetEl = document.getElementById('group-' + groupKey);
      if (targetEl) {
        e.preventDefault();
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  });

  /* ===== 吸顶工具栏阴影与返回顶部按钮 ===== */
  if (toolbarWrap && toolbarSentinel && 'IntersectionObserver' in window) {
    var stickyObs = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          toolbarWrap.classList.toggle('is-stuck', !entry.isIntersecting);
        });
      },
      { threshold: 0, rootMargin: '-56px 0px 0px 0px' }
    );
    stickyObs.observe(toolbarSentinel);
  }

  function syncScrollState() {
    var y = window.scrollY || window.pageYOffset || 0;
    if (backTopBtn) {
      backTopBtn.classList.toggle('is-visible', y > 420);
    }
    if (toolbarWrap && !('IntersectionObserver' in window)) {
      toolbarWrap.classList.toggle('is-stuck', y > 180);
    }
  }

  window.addEventListener('scroll', syncScrollState, { passive: true });
  syncScrollState();

  if (backTopBtn) {
    backTopBtn.addEventListener('click', function () {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  var footerTop = document.getElementById('footerTop');
  if (footerTop) {
    footerTop.addEventListener('click', function (e) {
      e.preventDefault();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  /* ===== 增强版图片预览弹窗（支持上一项 / 下一项、键盘导航） ===== */
  var lb = document.getElementById('lightbox');
  var lbImg = document.getElementById('lbImg');
  var lbMeta = document.getElementById('lbMeta');
  var lbTitle = document.getElementById('lbTitle');
  var lbDesc = document.getElementById('lbDesc');
  var lbLink = document.getElementById('lbLink');
  var lbClose = document.getElementById('lbClose');
  var lbPrev = document.getElementById('lbPrev');
  var lbNext = document.getElementById('lbNext');
  var lastTrigger = null;
  var activeList = [];
  var activeIdx = -1;

  function getVisibleTriggers() {
    return cards
      .filter(function (c) { return !c.classList.contains('is-hidden'); })
      .map(function (c) { return c.querySelector('.card-zoom'); })
      .filter(Boolean);
  }

  function renderLightboxItem(trigger) {
    if (!trigger) return;
    lbImg.src = trigger.dataset.previewSrc || '';
    lbImg.alt = (trigger.dataset.previewTitle || '') + ' 预览';
    lbMeta.textContent = (trigger.dataset.previewIndex || '') + ' / ' + (trigger.dataset.previewSubtitle || '');
    lbTitle.textContent = trigger.dataset.previewTitle || '';
    lbDesc.textContent = trigger.dataset.previewDesc || '';
    lbLink.href = trigger.dataset.previewHref || '#';

    if (lbPrev) lbPrev.disabled = activeIdx <= 0;
    if (lbNext) lbNext.disabled = activeIdx < 0 || activeIdx >= activeList.length - 1;
  }

  function openLightbox(trigger) {
    if (!lb || !trigger) return;
    lastTrigger = trigger;
    activeList = getVisibleTriggers();
    activeIdx = activeList.indexOf(trigger);
    renderLightboxItem(trigger);
    lb.classList.add('is-open');
    lb.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
    if (lbClose) lbClose.focus();
  }

  function stepLightbox(delta) {
    var nextIdx = activeIdx + delta;
    if (nextIdx < 0 || nextIdx >= activeList.length) return;
    activeIdx = nextIdx;
    renderLightboxItem(activeList[activeIdx]);
  }

  function closeLightbox() {
    if (!lb || !lb.classList.contains('is-open')) return;
    lb.classList.remove('is-open');
    lb.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
    if (lastTrigger && typeof lastTrigger.focus === 'function') {
      lastTrigger.focus();
    }
  }

  document.querySelectorAll('.card-zoom').forEach(function (z) {
    z.addEventListener('click', function () {
      openLightbox(z);
    });
  });

  if (lbClose) lbClose.addEventListener('click', closeLightbox);
  if (lbPrev) lbPrev.addEventListener('click', function () { stepLightbox(-1); });
  if (lbNext) lbNext.addEventListener('click', function () { stepLightbox(1); });
  if (lb) {
    lb.addEventListener('click', function (e) {
      if (e.target === lb) closeLightbox();
    });
  }

  /* 全局快捷键：/ 聚焦搜索，Esc 关闭弹窗或清空搜索，左右方向键切换预览 */
  document.addEventListener('keydown', function (e) {
    if (lb && lb.classList.contains('is-open')) {
      if (e.key === 'Escape') {
        closeLightbox();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        stepLightbox(-1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        stepLightbox(1);
      }
      return;
    }

    var tag = e.target && e.target.tagName ? e.target.tagName.toLowerCase() : '';
    var isEditing = tag === 'input' || tag === 'textarea' || (e.target && e.target.isContentEditable);

    if (e.key === '/' && !isEditing && !e.metaKey && !e.ctrlKey && !e.altKey) {
      if (searchInput) {
        e.preventDefault();
        searchInput.focus();
        searchInput.select();
      }
    } else if (e.key === 'Escape' && document.activeElement === searchInput) {
      if (searchInput.value) {
        clearSearch(true);
      } else {
        searchInput.blur();
      }
    }
  });
})();
