"use strict";
// =====================================================================
//  霓虹母舰 · 平面 2D 霓虹矢量绘景与发光特效库（高帧率多层霓虹管渲染）
// =====================================================================
window.StarfleetNeon = (function () {
  const glowCache = {};

  function hexToStr(hex) {
    if (typeof hex === "string") return hex;
    return "#" + ("000000" + (hex & 0xffffff).toString(16)).slice(-6);
  }

  function hexToRgba(hex, alpha) {
    const num = typeof hex === "string" ? parseInt(hex.replace("#", ""), 16) : hex;
    const r = (num >> 16) & 255;
    const g = (num >> 8) & 255;
    const b = num & 255;
    return "rgba(" + r + "," + g + "," + b + "," + alpha + ")";
  }

  // 预渲染径向霓虹光晕贴图，叠加绘制极快且泛光柔和
  function getGlowSprite(hex) {
    const key = hexToStr(hex);
    if (glowCache[key]) return glowCache[key];
    const size = 128;
    const c = document.createElement("canvas");
    c.width = size;
    c.height = size;
    const ctx = c.getContext("2d");
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0, "rgba(255,255,255,0.95)");
    g.addColorStop(0.18, hexToRgba(key, 0.82));
    g.addColorStop(0.48, hexToRgba(key, 0.28));
    g.addColorStop(1, hexToRgba(key, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    glowCache[key] = c;
    return c;
  }

  function drawGlow(ctx, x, y, radius, hex, alpha) {
    const sp = getGlowSprite(hex);
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = alpha == null ? 0.8 : alpha;
    ctx.drawImage(sp, x - radius, y - radius, radius * 2, radius * 2);
    ctx.restore();
  }

  // 多层叠加霓虹灯管描边：外层柔和光晕 + 饱和霓虹管 + 亮白灯芯
  function neonStroke(ctx, pathFn, hex, lineW, hotCore) {
    const col = hexToStr(hex);
    const w = lineW || 2;
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.globalCompositeOperation = "lighter";

    // 外层泛光
    ctx.beginPath();
    pathFn(ctx);
    ctx.strokeStyle = hexToRgba(col, 0.2);
    ctx.lineWidth = w * 5.2;
    ctx.stroke();

    // 中层霓虹晕染
    ctx.beginPath();
    pathFn(ctx);
    ctx.strokeStyle = hexToRgba(col, 0.48);
    ctx.lineWidth = w * 2.4;
    ctx.stroke();

    // 主体霓虹灯管
    ctx.beginPath();
    pathFn(ctx);
    ctx.strokeStyle = col;
    ctx.lineWidth = w;
    ctx.stroke();

    // 白炽核心灯丝
    if (hotCore !== false) {
      ctx.beginPath();
      pathFn(ctx);
      ctx.strokeStyle = "rgba(255,255,255,0.82)";
      ctx.lineWidth = Math.max(0.8, w * 0.38);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 霓虹填充 + 发光双层描边
  function neonFillAndStroke(ctx, pathFn, hex, lineW, fillAlpha) {
    const col = hexToStr(hex);
    ctx.save();
    ctx.beginPath();
    pathFn(ctx);
    ctx.fillStyle = hexToRgba(col, fillAlpha == null ? 0.2 : fillAlpha);
    ctx.fill();
    ctx.restore();
    neonStroke(ctx, pathFn, col, lineW, true);
  }

  // ===================================================================
  //  左侧：无限进化平面霓虹母舰（致敬参考图橙金双线圆弧装甲巨舰 + 持续进化）
  // ===================================================================
  function drawMothership(ctx, x, y, lv, mainArrayCount, t, hitFlash) {
    const info = window.StarfleetData.getMothershipTier(lv);
    const tier = info.tier;
    const asc = info.ascension;
    // 参考图主色调为炽热霓虹橙金，高阶逐步融入紫红/星金超限光环
    const primary = tier >= 6 ? hexToStr(info.color) : "#ff9b26";
    const accent = tier >= 4 ? hexToStr(info.accent) : "#ffd166";
    const scale = 0.88 + Math.min(0.56, (tier - 1) * 0.08 + Math.min(asc, 6) * 0.025);

    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);

    // 底部宏大星舰能量泛光
    drawGlow(ctx, -6, 0, 125 + tier * 10, primary, 0.22 + (hitFlash > 0 ? 0.16 : 0));

    // 1. 尾部多联高能等离子喷口（随阶数从 2 喷口一路增至 10 喷口）
    const jetCount = Math.min(10, 2 + tier + (asc > 0 ? 2 : 0));
    const jetSpread = Math.min(54, 18 + jetCount * 5.2);
    for (let i = 0; i < jetCount; i++) {
      const frac = jetCount === 1 ? 0 : i / (jetCount - 1) - 0.5;
      const jy = frac * jetSpread * 2;
      const jx = -68 - Math.abs(frac) * 10;
      const flick = 0.85 + Math.sin(t * 24 + i * 2.1) * 0.18;
      const flameLen = (34 + (i % 2 === 0 ? 12 : 4) + tier * 2.5) * flick;
      const flameH = 4.6 + (tier >= 5 ? 1.2 : 0);

      // 外焰光晕
      drawGlow(ctx, jx - flameLen * 0.45, jy, flameLen * 0.72, primary, 0.35);

      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const grad = ctx.createLinearGradient(jx, jy, jx - flameLen, jy);
      grad.addColorStop(0, "#ffffff");
      grad.addColorStop(0.28, "#ffe08a");
      grad.addColorStop(0.65, primary);
      grad.addColorStop(1, "rgba(255,100,0,0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(jx, jy - flameH);
      ctx.lineTo(jx - flameLen, jy - flameH * 0.35);
      ctx.lineTo(jx - flameLen * 1.15, jy);
      ctx.lineTo(jx - flameLen, jy + flameH * 0.35);
      ctx.lineTo(jx, jy + flameH);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // 喷口金属环
      neonStroke(
        ctx,
        function (c) {
          c.rect(jx, jy - flameH * 0.85, 9, flameH * 1.7);
        },
        primary,
        1.5,
        false
      );
    }

    // 2. 高阶母舰后掠全息能量光翼（Tier 3+ 逐步展开，Tier 5+ 变为巨型双层光刃）
    if (tier >= 3) {
      const wingSpan = 64 + tier * 9 + Math.min(28, asc * 5);
      [-1, 1].forEach(function (side) {
        neonFillAndStroke(
          ctx,
          function (c) {
            c.moveTo(-22, side * 34);
            c.lineTo(-56, side * wingSpan);
            c.lineTo(-14, side * (wingSpan * 0.86));
            c.lineTo(24, side * 38);
            c.closePath();
          },
          tier >= 5 ? accent : primary,
          1.8,
          0.16
        );

        // 翼面发光能量肋条
        if (tier >= 5) {
          neonStroke(
            ctx,
            function (c) {
              c.moveTo(-48, side * (wingSpan * 0.92));
              c.lineTo(8, side * 42);
              c.moveTo(-36, side * (wingSpan * 0.72));
              c.lineTo(14, side * 39);
            },
            primary,
            1.3,
            true
          );
        }
      });
    }

    // 3. 主舰体标志性双层圆弧装甲轮廓（高度还原参考图左舰经典凹凸圆舱线条）
    function hullPath(c, pad) {
      const p = pad || 0;
      c.moveTo(-66 - p, -20 - p * 0.5);
      c.quadraticCurveTo(-60 - p, -36 - p, -44 - p, -38 - p);
      // 上侧前中圆弧装甲鼓包
      c.arc(-26, -34, 19 + p, Math.PI * 1.05, Math.PI * 1.92);
      c.arc(10, -34, 18 + p, Math.PI * 1.08, Math.PI * 1.88);
      // 舰首装甲锥部
      c.lineTo(44 + p, -26 - p * 0.5);
      c.quadraticCurveTo(64 + p, -16 - p * 0.3, 72 + p, 0);
      c.quadraticCurveTo(64 + p, 16 + p * 0.3, 44 + p, 26 + p * 0.5);
      // 下侧对称圆弧装甲鼓包
      c.arc(10, 34, 18 + p, Math.PI * 0.12, Math.PI * 0.92);
      c.arc(-26, 34, 19 + p, Math.PI * 0.08, Math.PI * 0.95);
      c.quadraticCurveTo(-60 - p, 36 + p, -66 - p, 20 + p * 0.5);
      c.closePath();
    }

    // 内部柔和暖橙渐变填充
    ctx.save();
    ctx.beginPath();
    hullPath(ctx, 0);
    const bodyGrad = ctx.createLinearGradient(-68, 0, 72, 0);
    bodyGrad.addColorStop(0, hexToRgba(primary, 0.38));
    bodyGrad.addColorStop(0.55, hexToRgba(primary, 0.22));
    bodyGrad.addColorStop(1, hexToRgba(accent, 0.32));
    ctx.fillStyle = bodyGrad;
    ctx.fill();
    ctx.restore();

    // 双重外霓虹轮廓线（复刻参考图内/外双圈霓虹管风格）
    neonStroke(ctx, function (c) { hullPath(c, 5.5); }, primary, 1.5, false);
    neonStroke(ctx, function (c) { hullPath(c, 0); }, primary, 2.3, true);

    // 4. 舰体内装甲甲板与散热格栅细节
    neonStroke(
      ctx,
      function (c) {
        c.roundRect(-52, -21, 90, 42, 18);
      },
      primary,
      1.3,
      false
    );

    // 四个圆舱装甲鼓包细节（后双散热槽 + 前双舰载炮座）
    const blisters = [
      { bx: -26, by: -34, r: 13.5, kind: "vent" },
      { bx: -26, by: 34, r: 13.5, kind: "vent" },
      { bx: 10, by: -34, r: 13.0, kind: "turret" },
      { bx: 10, by: 34, r: 13.0, kind: "turret" },
    ];
    if (tier >= 4) {
      blisters.push({ bx: 42, by: -26, r: 9.5, kind: "node" });
      blisters.push({ bx: 42, by: 26, r: 9.5, kind: "node" });
    }
    blisters.forEach(function (b) {
      neonFillAndStroke(
        ctx,
        function (c) {
          c.arc(b.bx, b.by, b.r, 0, Math.PI * 2);
        },
        primary,
        1.5,
        0.18
      );
      if (b.kind === "vent") {
        // 内部竖向霓虹散热栅栏（参考图圆舱内三条发光槽）
        neonStroke(
          ctx,
          function (c) {
            for (let k = -1; k <= 1; k++) {
              c.moveTo(b.bx + k * 4.2, b.by - b.r * 0.55);
              c.lineTo(b.bx + k * 4.2, b.by + b.r * 0.55);
            }
          },
          accent,
          1.1,
          false
        );
      } else if (b.kind === "turret") {
        // 舱内双管副炮轮廓
        neonStroke(
          ctx,
          function (c) {
            c.rect(b.bx - 4, b.by - 5, 9, 10);
            c.moveTo(b.bx + 5, b.by - 2.6);
            c.lineTo(b.bx + 14, b.by - 2.6);
            c.moveTo(b.bx + 5, b.by + 2.6);
            c.lineTo(b.bx + 14, b.by + 2.6);
          },
          accent,
          1.35,
          true
        );
      } else {
        drawGlow(ctx, b.bx, b.by, 14, accent, 0.65);
      }
    });

    // 舰内供能导管（从中央反应核心弯折连接至舰首炮口）
    neonStroke(
      ctx,
      function (c) {
        c.moveTo(16, -6);
        c.quadraticCurveTo(32, -18, 46, -20);
        c.moveTo(16, 6);
        c.quadraticCurveTo(32, 18, 46, 20);
      },
      accent,
      1.35,
      false
    );

    // 5. 舰首主炮阵列（随 main_array 数量增加炮管数，返回世界坐标炮口偏移）
    const muzzleOffsets = [];
    const gunPairs = Math.min(4, Math.max(1, Math.ceil(mainArrayCount / 2)));
    const barrelRows = [
      { x: 56, y: -17, len: 22 },
      { x: 56, y: 17, len: 22 },
      { x: 64, y: 0, len: 20 },
      { x: 46, y: -33, len: 18 },
      { x: 46, y: 33, len: 18 },
      { x: 34, y: -46, len: 17 },
      { x: 34, y: 46, len: 17 },
    ];
    const activeCount = Math.min(barrelRows.length, 2 + gunPairs);
    for (let i = 0; i < activeCount; i++) {
      const br = barrelRows[i];
      neonFillAndStroke(
        ctx,
        function (c) {
          c.rect(br.x - 4, br.y - 4.2, br.len * 0.55, 8.4);
        },
        primary,
        1.4,
        0.28
      );
      neonStroke(
        ctx,
        function (c) {
          c.moveTo(br.x + br.len * 0.45, br.y - 2.2);
          c.lineTo(br.x + br.len, br.y - 2.2);
          c.moveTo(br.x + br.len * 0.45, br.y + 2.2);
          c.lineTo(br.x + br.len, br.y + 2.2);
        },
        accent,
        1.6,
        true
      );
      muzzleOffsets.push({ dx: (br.x + br.len) * scale, dy: br.y * scale });
    }

    // 6. 中央反应堆核心 & 高阶星环护盾（Tier 2+ 持续叠加旋转霓虹光环与环绕卫星）
    const corePulse = 9 + Math.sin(t * 5) * 1.8;
    drawGlow(ctx, 2, 0, corePulse * 3.2, accent, 0.72);
    neonFillAndStroke(
      ctx,
      function (c) {
        c.roundRect(-14, -9, 28, 18, 6);
      },
      accent,
      1.6,
      0.32
    );

    if (tier >= 2) {
      const ringCount = Math.min(4, tier - 1 + Math.floor(asc / 2));
      for (let r = 0; r < ringCount; r++) {
        const rad = 52 + r * 15;
        const rot = t * (r % 2 === 0 ? 0.65 : -0.5) + r;
        ctx.save();
        ctx.rotate(rot);
        neonStroke(
          ctx,
          function (c) {
            c.arc(0, 0, rad, -0.55, 0.55);
            c.moveTo(Math.cos(Math.PI - 0.55) * rad, Math.sin(Math.PI - 0.55) * rad);
            c.arc(0, 0, rad, Math.PI - 0.55, Math.PI + 0.55);
          },
          r % 2 === 0 ? accent : primary,
          1.4,
          false
        );
        ctx.restore();
      }
    }

    // Tier 6+：环绕母舰的悬浮霓虹轨道能量星塔（30 级后每升 5 级继续增员）
    if (tier >= 6) {
      const satCount = Math.min(12, 4 + (tier >= 7 ? 2 : 0) + asc);
      const satR = 88 + Math.min(26, asc * 4);
      for (let s = 0; s < satCount; s++) {
        const a = t * 0.9 + (s / satCount) * Math.PI * 2;
        const sx = Math.cos(a) * satR;
        const sy = Math.sin(a) * satR * 0.85;
        const satCol = s % 2 === 0 ? accent : primary;
        drawGlow(ctx, sx, sy, 15, satCol, 0.65);
        neonFillAndStroke(
          ctx,
          function (c) {
            c.moveTo(sx + 7, sy);
            c.lineTo(sx, sy - 6);
            c.lineTo(sx - 7, sy);
            c.lineTo(sx, sy + 6);
            c.closePath();
          },
          satCol,
          1.4,
          0.35
        );
      }
    }

    ctx.restore();
    return muzzleOffsets;
  }

  // ===================================================================
  //  右侧：敌方巨型紫色双星环核心堡垒（精准还原参考图右侧霓虹紫环母体）
  // ===================================================================
  function drawEnemyCitadel(ctx, x, y, t, tintHex, bossPulse) {
    const col = hexToStr(tintHex || 0xc94bff);
    const scale = 1 + (bossPulse ? Math.sin(t * 6) * 0.04 : 0);

    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);

    drawGlow(ctx, 0, 0, 145, col, 0.28);

    // 外层双霓虹巨环
    const R = 84;
    neonStroke(ctx, function (c) { c.arc(0, 0, R + 6, 0, Math.PI * 2); }, col, 1.8, false);
    neonStroke(ctx, function (c) { c.arc(0, 0, R - 4, 0, Math.PI * 2); }, col, 2.4, true);

    // 缓慢旋转的环形能量脊柱 + 上下双核心反应环（复刻图一右侧斜轴双核结构）
    ctx.rotate(-0.22 + Math.sin(t * 0.55) * 0.14);

    // 连接上下双核的中轴能量导柱
    neonFillAndStroke(
      ctx,
      function (c) {
        c.roundRect(-6.5, -R + 10, 13, (R - 10) * 2, 6);
      },
      col,
      1.8,
      0.26
    );

    // 中心枢纽节点
    neonFillAndStroke(
      ctx,
      function (c) {
        c.arc(0, 0, 14, 0, Math.PI * 2);
      },
      col,
      1.8,
      0.32
    );
    drawGlow(ctx, 0, 0, 22, "#ffffff", 0.5);

    // 上下两大同心聚能核心环
    [-R + 6, R - 6].forEach(function (ny) {
      drawGlow(ctx, 0, ny, 48, col, 0.72);
      neonFillAndStroke(ctx, function (c) { c.arc(0, ny, 28, 0, Math.PI * 2); }, col, 2.2, 0.3);
      neonStroke(ctx, function (c) { c.arc(0, ny, 19, 0, Math.PI * 2); }, col, 1.6, false);
      neonFillAndStroke(ctx, function (c) { c.arc(0, ny, 9, 0, Math.PI * 2); }, "#ffffff", 1.5, 0.85);
    });

    // 左右环壁椭圆护盾节点
    [-R, R].forEach(function (nx) {
      neonFillAndStroke(
        ctx,
        function (c) {
          c.ellipse(nx, 0, 8, 15, 0, 0, Math.PI * 2);
        },
        col,
        1.7,
        0.3
      );
    });

    ctx.restore();
  }

  // ===================================================================
  //  部署到战场的平面霓虹悬浮武器炮台（随合成阶数 Mk.II / Mk.III 升级造型）
  // ===================================================================
  function drawTurretPod(ctx, te, t) {
    const wDef = window.StarfleetData.WEAPON_MAP[te.data.weaponId];
    const col = wDef.color;
    const tier = te.data.mergeTier || 1;
    const x = te.x;
    const y = te.y;
    const baseR = 16 + Math.min(7, (tier - 1) * 2.2);

    ctx.save();
    ctx.translate(x, y);

    // 底座微光与双层霓虹悬浮光框
    drawGlow(ctx, 0, 0, baseR * 2.1, col, 0.25 + te.flash * 0.35);

    // 缓慢旋转的外围霓虹八角/圆环能量基座
    ctx.save();
    ctx.rotate(t * 0.65 * (te.data.padId % 2 === 0 ? 1 : -1));
    neonFillAndStroke(
      ctx,
      function (c) {
        c.arc(0, 0, baseR, 0, Math.PI * 2);
      },
      col,
      1.6,
      0.16
    );
    if (tier >= 2) {
      neonStroke(
        ctx,
        function (c) {
          for (let k = 0; k < 4; k++) {
            const a = (k * Math.PI) / 2;
            c.moveTo(Math.cos(a - 0.32) * (baseR + 4.5), Math.sin(a - 0.32) * (baseR + 4.5));
            c.arc(0, 0, baseR + 4.5, a - 0.32, a + 0.32);
          }
        },
        col,
        1.5,
        false
      );
    }
    ctx.restore();

    // 旋转炮塔头（朝向瞄准角）
    ctx.rotate(te.aimAngle);
    const kick = -te.recoil * 6;
    ctx.translate(kick, 0);

    // 炮身主体
    neonFillAndStroke(
      ctx,
      function (c) {
        c.roundRect(-10, -8.5, 20, 17, 5);
      },
      col,
      1.7,
      0.34
    );

    // 按武器类型与合成阶数绘制专属多联霓虹炮管
    const wId = te.data.weaponId;
    if (wId === "minigun" || wId === "acid_beam") {
      const ys = tier >= 3 ? [-6.5, -2.2, 2.2, 6.5] : [-4, 4];
      neonStroke(
        ctx,
        function (c) {
          ys.forEach(function (by) {
            c.moveTo(8, by);
            c.lineTo(24 + tier * 1.5, by);
          });
        },
        col,
        2.1,
        true
      );
    } else if (wId === "railgun") {
      const len = 28 + tier * 2;
      neonStroke(
        ctx,
        function (c) {
          c.moveTo(6, -5);
          c.lineTo(len, -3.5);
          c.moveTo(6, 5);
          c.lineTo(len, 3.5);
          c.moveTo(14, -4.5);
          c.lineTo(14, 4.5);
          c.moveTo(21, -4);
          c.lineTo(21, 4);
        },
        col,
        2.0,
        true
      );
    } else if (wId === "nova_laser") {
      neonFillAndStroke(
        ctx,
        function (c) {
          c.arc(10, 0, 5.5 + tier * 0.6, 0, Math.PI * 2);
        },
        col,
        1.9,
        0.5
      );
      neonStroke(
        ctx,
        function (c) {
          c.moveTo(14, -4);
          c.lineTo(24, -1.5);
          c.moveTo(14, 4);
          c.lineTo(24, 1.5);
        },
        col,
        2.0,
        true
      );
    } else {
      // 风暴导弹巢
      neonStroke(
        ctx,
        function (c) {
          [-5.5, 0, 5.5].forEach(function (by) {
            c.rect(5, by - 2.2, 12, 4.4);
          });
        },
        col,
        1.6,
        true
      );
    }

    // 炮口爆闪
    if (te.flash > 0.05) {
      drawGlow(ctx, 25, 0, 22 * te.flash, col, 0.9 * te.flash);
    }

    ctx.restore();

    // 合成升阶徽标（Mk.2 / Mk.3…）
    if (tier > 1) {
      ctx.save();
      ctx.font = "800 9px ui-monospace, Menlo, monospace";
      ctx.textAlign = "center";
      ctx.fillStyle = "#ffffff";
      ctx.shadowColor = col;
      ctx.shadowBlur = 6;
      ctx.fillText("MK." + tier, x, y + baseR + 11);
      ctx.restore();
    }
  }

  // ===================================================================
  //  自主巡航的平面霓虹护卫战机（复刻参考图灵动穿梭的双翼霓虹战机）
  // ===================================================================
  function drawEscortFighter(ctx, d) {
    const col = "#ffaa33";
    const accent = "#5ce1e6";
    ctx.save();
    ctx.translate(d.x, d.y);
    ctx.rotate(d.angle);

    // 尾部推进微焰
    drawGlow(ctx, -12, 0, 12, col, 0.72);

    // 双翼星际战机（参考图同款锋利机鼻 + 宽双翼 + 翼尖短炮）
    neonFillAndStroke(
      ctx,
      function (c) {
        c.moveTo(16, 0);
        c.lineTo(2, -3.5);
        c.lineTo(-4, -14);
        c.lineTo(-9, -12);
        c.lineTo(-6, -3);
        c.lineTo(-12, 0);
        c.lineTo(-6, 3);
        c.lineTo(-9, 12);
        c.lineTo(-4, 14);
        c.lineTo(2, 3.5);
        c.closePath();
      },
      col,
      1.5,
      0.34
    );

    // 蓝色能量驾驶舱微光
    drawGlow(ctx, 2, 0, 6, accent, 0.85);
    ctx.restore();
  }

  // ===================================================================
  //  平面霓虹敌人与巨型多环 BOSS
  // ===================================================================
  function drawEnemy(ctx, e, t) {
    const def = e.def;
    const col = e.hitFlash > 0 ? "#ffffff" : hexToStr(def.color);
    const r = 13 * def.scale;

    ctx.save();
    ctx.translate(e.x, e.y);

    drawGlow(ctx, 0, 0, r * (def.isBoss ? 2.5 : 1.9), col, def.isBoss ? 0.5 : 0.34);

    if (def.shape === "tri") {
      // 锋利紫粉鱼雷突袭艇（复刻参考图左侧袭来的紫色小飞船）
      ctx.save();
      ctx.rotate(e.angle);
      neonFillAndStroke(
        ctx,
        function (c) {
          c.moveTo(r * 1.15, 0);
          c.quadraticCurveTo(0, -r * 0.65, -r, -r * 0.45);
          c.lineTo(-r * 0.65, 0);
          c.lineTo(-r, r * 0.45);
          c.quadraticCurveTo(0, r * 0.65, r * 1.15, 0);
          c.closePath();
        },
        col,
        1.7,
        0.32
      );
      drawGlow(ctx, -r * 0.9, 0, 10, col, 0.7);
      ctx.restore();
    } else if (def.shape === "cube") {
      ctx.save();
      ctx.rotate(t * 1.6 + e.wobblePhase);
      neonFillAndStroke(
        ctx,
        function (c) {
          c.rect(-r * 0.72, -r * 0.72, r * 1.44, r * 1.44);
        },
        col,
        1.8,
        0.24
      );
      neonStroke(
        ctx,
        function (c) {
          c.rect(-r * 0.36, -r * 0.36, r * 0.72, r * 0.72);
        },
        col,
        1.1,
        false
      );
      ctx.restore();
    } else if (def.shape === "diamond") {
      ctx.save();
      ctx.rotate(e.angle);
      neonFillAndStroke(
        ctx,
        function (c) {
          c.moveTo(r * 1.25, 0);
          c.lineTo(0, -r * 0.75);
          c.lineTo(-r * 1.05, 0);
          c.lineTo(0, r * 0.75);
          c.closePath();
        },
        col,
        1.8,
        0.28
      );
      ctx.restore();
    } else if (def.shape === "hex" || def.shape === "prism") {
      ctx.save();
      ctx.rotate(t * 1.1 + e.wobblePhase);
      neonFillAndStroke(
        ctx,
        function (c) {
          for (let k = 0; k < 6; k++) {
            const a = (k / 6) * Math.PI * 2;
            const px = Math.cos(a) * r;
            const py = Math.sin(a) * r;
            if (k === 0) c.moveTo(px, py);
            else c.lineTo(px, py);
          }
          c.closePath();
        },
        col,
        2.0,
        0.26
      );
      neonStroke(ctx, function (c) { c.arc(0, 0, r * 0.45, 0, Math.PI * 2); }, "#ffffff", 1.2, false);
      ctx.restore();
    } else if (def.shape === "ring") {
      ctx.save();
      ctx.rotate(t * 2.0);
      neonStroke(ctx, function (c) { c.arc(0, 0, r, 0, Math.PI * 2); }, col, 2.0, true);
      neonFillAndStroke(ctx, function (c) { c.arc(0, 0, r * 0.48, 0, Math.PI * 2); }, col, 1.6, 0.35);
      neonStroke(
        ctx,
        function (c) {
          c.moveTo(-r, 0);
          c.lineTo(r, 0);
          c.moveTo(0, -r);
          c.lineTo(0, r);
        },
        col,
        1.2,
        false
      );
      ctx.restore();
    } else {
      // 精英首领 / 星域 BOSS / 第 100 关欧米茄终极核心（多层旋转霓虹巨环战舰）
      ctx.save();
      ctx.rotate(t * 0.9);
      neonStroke(ctx, function (c) { c.arc(0, 0, r, 0, Math.PI * 2); }, col, 2.6, true);
      neonStroke(ctx, function (c) { c.arc(0, 0, r * 0.78, 0, Math.PI * 2); }, col, 1.5, false);

      const spokes = def.shape === "omega" ? 6 : 4;
      for (let s = 0; s < spokes; s++) {
        const a = (s / spokes) * Math.PI * 2;
        const sx = Math.cos(a) * r * 0.88;
        const sy = Math.sin(a) * r * 0.88;
        neonFillAndStroke(ctx, function (c) { c.arc(sx, sy, r * 0.2, 0, Math.PI * 2); }, col, 1.6, 0.4);
      }

      ctx.rotate(-t * 2.2);
      neonFillAndStroke(
        ctx,
        function (c) {
          for (let k = 0; k < 6; k++) {
            const a = (k / 6) * Math.PI * 2;
            const px = Math.cos(a) * r * 0.46;
            const py = Math.sin(a) * r * 0.46;
            if (k === 0) c.moveTo(px, py);
            else c.lineTo(px, py);
          }
          c.closePath();
        },
        def.shape === "omega" ? "#ff3b9a" : "#00e5ff",
        2.0,
        0.42
      );
      drawGlow(ctx, 0, 0, r * 0.9, "#ffffff", 0.72);
      ctx.restore();
    }

    // 减速冰绿光环提示
    if (e.slowTimer > 0) {
      neonStroke(ctx, function (c) { c.arc(0, 0, r + 4, 0, Math.PI * 2); }, "#39ff6a", 1.1, false);
    }

    ctx.restore();

    // 极简悬浮血条（满血普通小怪不遮挡视觉，受伤或 BOSS 显示）
    if (def.isBoss || e.hp < e.maxHp) {
      const bw = def.isBoss ? Math.max(76, r * 2.1) : Math.max(28, r * 1.6);
      const bh = def.isBoss ? 5 : 3;
      const bx = e.x - bw / 2;
      const by = e.y - r - (def.isBoss ? 14 : 9);
      const ratio = Math.max(0, Math.min(1, e.hp / e.maxHp));
      ctx.save();
      ctx.fillStyle = "rgba(4,8,18,0.82)";
      ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
      ctx.fillStyle = def.isBoss ? "#ff477e" : "#39ff6a";
      ctx.fillRect(bx, by, bw * ratio, bh);
      ctx.restore();
    }
  }

  return {
    hexToStr: hexToStr,
    hexToRgba: hexToRgba,
    drawGlow: drawGlow,
    neonStroke: neonStroke,
    neonFillAndStroke: neonFillAndStroke,
    drawMothership: drawMothership,
    drawEnemyCitadel: drawEnemyCitadel,
    drawTurretPod: drawTurretPod,
    drawEscortFighter: drawEscortFighter,
    drawEnemy: drawEnemy,
  };
})();
