var globalnu = 32;
function tabtit(){
	$('table').each(function() {
		var $t = $(this);
		if($t.find('thead').length === 0 || $t.find('th').length === 0) return;
		if($t.hasClass('sticky-enabled')) return; // 已初始化过，避免重复包装

		var $w	   = $(window),
			$thead = $t.find('thead').clone(),
			// 只有 tbody 里含 <th> 才需要左侧固定列；否则不整表 clone（几万行时非常慢）
			needStickyCol = $t.find('tbody th').length > 0,
			$col   = needStickyCol ? $t.find('thead, tbody').clone() : null;

		// Add class, remove margins, reset width and wrap table
		$t
		.addClass('sticky-enabled')
		.css({
			margin: 0,
			width: '100%'
		}).wrap('<div class="sticky-wrap" />');

		if($t.hasClass('overflow-y')) $t.removeClass('overflow-y').parent().addClass('overflow-y');

		// 吸顶表放进固定 26px 的裁剪层。表格行高是最小值，滚动吸住后
		// 克隆表会比原表头高出几个像素；裁剪层把多出来的部分切掉。
		$t.after('<div class="bm-sticky-clip"><table class="sticky-thead"></table></div>');

		// If <tbody> contains <th>, then we create sticky column and intersect (advanced)
		if(needStickyCol) {
			$t.after('<table class="sticky-col" /><table class="sticky-intersect" />');
		}

		// Create shorthand for things
		var $stickyClip  = $t.siblings('.bm-sticky-clip'),
			$stickyHead  = $stickyClip.children('.sticky-thead'),
			$stickyCol   = $t.siblings('.sticky-col'),
			$stickyInsct = $t.siblings('.sticky-intersect'),
			$stickyWrap  = $t.parent('.sticky-wrap');

		$stickyHead.append($thead);

		if(needStickyCol) {
			$stickyCol
			.append($col)
				.find('thead th:gt(0)').remove()
				.end()
				.find('tbody td').remove();

			$stickyInsct.html('<thead><tr><th>'+$t.find('thead th:first-child').html()+'</th></tr></thead>');
		}

		// 缓存节点数组：原来在循环里反复做 jQuery 查询，几万行时是 O(n²)
		var headThs    = $t.find('thead th').toArray(),
			bodyRows   = $t.find('tr').toArray(),
			stickyThs  = $stickyHead.find('th').toArray(),
			colRows    = needStickyCol ? $stickyCol.find('tr').toArray() : [],
			firstRows  = bodyRows.slice(0, 3),
			allowance  = 0;

		// Set widths
		// 关键：必须用 border-box 宽度（offsetWidth / getBoundingClientRect）来同步，
		// 因为 .sticky-wrap 下的 th 是 box-sizing:border-box；
		// jQuery .width() 返回的是内容宽（不含 padding），会导致吸顶表头比表体窄、列错位。
		// 同时吸顶表用 table-layout:fixed + 宽度等于各列之和，避免自动布局重新分配空间。
		var setWidths = function () {
				var total = 0;
				for(var i = 0; i < headThs.length; i++) {
					var rect = headThs[i].getBoundingClientRect();
					var w = Math.round(rect.width || headThs[i].offsetWidth || 0);
					total += w;
					if(stickyThs[i]) stickyThs[i].style.width = w + 'px';
				}

				// 裁剪层和表同宽，避免吸顶条比表体宽出一截
				if(total > 0) {
					$stickyHead.width(total);
					$stickyClip.width(total);
				}

				// Set width of sticky table col（只有存在固定列时才需要同步每行高度）
				if(needStickyCol) {
					var n = Math.min(bodyRows.length, colRows.length);
					for(var j = 0; j < n; j++) {
						colRows[j].style.height = bodyRows[j].offsetHeight + 'px';
					}
					var colW = headThs[0] ? Math.round(headThs[0].getBoundingClientRect().width) : 0;
					$stickyCol.find('th').add($stickyInsct.find('th')).width(colW);
				}
			},
			repositionStickyHead = function () {
				// Return value of calculated allowance
				if(!allowance) allowance = calcAllowance();
				// 跟导航显隐用同一条吸顶线，不读可能过期的 globalnu
				var stick = document.documentElement.classList.contains('bm-nav-hidden') ? 0 : 32;

				// Check if wrapper parent is overflowing along the y-axis
				if($t.height() > $stickyWrap.height()) {
					// If it is overflowing (advanced layout)
					// Position sticky header based on wrapper scrollTop()
					if($stickyWrap.scrollTop() > 0) {
						$stickyClip.css({ display: 'none', top: $stickyWrap.scrollTop() });
						$stickyInsct.css({ display: 'none', top: $stickyWrap.scrollTop() });
					} else {
						$stickyClip.css({ display: 'none', top: 0 });
						$stickyInsct.css({ display: 'none', top: 0 });
					}
				} else {
					// If it is not overflowing (basic layout)
					// Position sticky header based on viewport scrollTop
					var abc = $t.offset().top - stick;
					// alert(abc);
					if($w.scrollTop() > abc && $w.scrollTop() < $t.offset().top + $t.outerHeight() - allowance) {
						// 表留在裁剪层里用 table 布局；显隐和 top 只加在裁剪层上
						$stickyClip.css({ display: 'block', top: stick });
						$stickyInsct.css({ display: 'table', top: stick });
					} else {
						$stickyClip.css({ display: 'none', top: 0 });
						$stickyInsct.css({ display: 'none', top: 0 });
					}
				}
				if (window.bmMeasureCompare) window.bmMeasureCompare();
			},
			repositionStickyCol = function () {
				if(!needStickyCol) return;
				if($stickyWrap.scrollLeft() > 0) {
					// When left of wrapping parent is out of view
					$stickyCol.add($stickyInsct).css({
						opacity: 1,
						left: $stickyWrap.scrollLeft()
					});
				} else {
					// When left of wrapping parent is in view
					$stickyCol
					.css({ opacity: 0 })
					.add($stickyInsct).css({ left: 0 });
				}
			},
			calcAllowance = function () {
				var a = 0;
				// Calculate allowance（只取前 3 行，避免 :lt() 在几万行上做选择器扫描）
				for(var i = 0; i < firstRows.length; i++) {
					a += $(firstRows[i]).height();
				}

				// Set fail safe limit (last three row might be too tall)
				// Set arbitrary limit at 0.25 of viewport height, or you can use an arbitrary pixel value
				if(a > $w.height()) {
					a = $w.height();
				}

				// Add the height of sticky header
				a += $stickyHead.height();
				return a;
			};

		// 延后到浏览器自己的渲染帧里量宽度：不阻塞首屏，也不和 CSS 动画抢主线程
		// （后台标签页里 rAF 不触发，所以再加一个 setTimeout 保底，避免宽度永远算不出来）
		var widthsDone = false;
		var doSetWidths = function () {
			if (widthsDone) return;
			widthsDone = true;
			setWidths();
			// 大布局（几万行）做完后再开启汉堡按钮动画，避免动画被这次布局卡住
			if (window.enableHamburgerAnim) window.enableHamburgerAnim();
		};
		if (window.requestAnimationFrame && !document.hidden) {
			window.requestAnimationFrame(function () { setTimeout(doSetWidths, 0); });
			setTimeout(doSetWidths, 200);
		} else {
			setTimeout(doSetWidths, 0);
		}

		$stickyWrap.scroll($.throttle(1, function() {
			repositionStickyHead();
			repositionStickyCol();
		}));

		window.bmRepositionSticky = repositionStickyHead;

		$w
		.load(setWidths)
		.resize($.debounce(1, function () {
			setWidths();
			repositionStickyHead();
			repositionStickyCol();
		}))
		.scroll($.throttle(1, repositionStickyHead));
	});
}
