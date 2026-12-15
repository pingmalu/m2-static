// 折纸家园 · 3D 小工具：顶点色纸片几何、各类模型、动物贴图精灵、特效
import { H, TAU, rng } from './hs-core.js?v=2';
import { ITEMS } from './hs-data.js?v=2';

let T = null;
let PAPER = null; // 共享纸质材质（顶点色）
let GLOW = null; // 发光纸（火焰/魔法）
const geoCache = new Map();

export function initKit() {
  T = H.T;
  const mats = H.ctx.materials;
  PAPER = mats.paper({ color: '#ffffff', side: 2 });
  GLOW = mats.paper({ color: '#ffffff', side: 2, emissive: '#ffb347', emissiveIntensity: 2.4, fibre: 'none', vary: false });
}

export const mat = {
  get paper() {
    return PAPER;
  },
  get glow() {
    return GLOW;
  },
};

// ---------------- 几何拼装器 ----------------
const _c = { r: 1, g: 1, b: 1 };
function col(hex, shade = 1) {
  const c = new T.Color(hex);
  _c.r = c.r * shade;
  _c.g = c.g * shade;
  _c.b = c.b * shade;
  return _c;
}

export class GB {
  constructor() {
    this.p = [];
    this.n = [];
    this.c = [];
    this.u = [];
    this.i = [];
  }
  _v(x, y, z, nx, ny, nz, c, u = 0, v = 0) {
    this.p.push(x, y, z);
    this.n.push(nx, ny, nz);
    this.c.push(c.r, c.g, c.b, 1);
    this.u.push(u, v);
    return this.p.length / 3 - 1;
  }
  // 平面多边形：pts 为二维点 [x0,y0,...]，放到 o + x*U + y*V 平面上
  poly(pts, hex, o = [0, 0, 0], U = [1, 0, 0], V = [0, 1, 0], shade = 1) {
    const shape = new T.Shape();
    shape.moveTo(pts[0], pts[1]);
    for (let k = 2; k < pts.length; k += 2) shape.lineTo(pts[k], pts[k + 1]);
    shape.closePath();
    const sg = new T.ShapeGeometry(shape, 1);
    const pos = sg.getAttribute('position');
    const idx = sg.getIndex();
    const nx = U[1] * V[2] - U[2] * V[1];
    const ny = U[2] * V[0] - U[0] * V[2];
    const nz = U[0] * V[1] - U[1] * V[0];
    const nl = Math.hypot(nx, ny, nz) || 1;
    const c = col(hex, shade);
    const base = this.p.length / 3;
    for (let k = 0; k < pos.count; k++) {
      const x = pos.getX(k);
      const y = pos.getY(k);
      this._v(o[0] + U[0] * x + V[0] * y, o[1] + U[1] * x + V[1] * y, o[2] + U[2] * x + V[2] * y, nx / nl, ny / nl, nz / nl, c, x, y);
    }
    if (idx) for (let k = 0; k < idx.count; k++) this.i.push(base + idx.getX(k));
    else for (let k = 0; k < pos.count; k++) this.i.push(base + k);
    sg.dispose();
    return this;
  }
  // 竖直纸片（绕 Y 轴旋转 yaw），pts 为 (x, y) 剪影
  card(pts, hex, x = 0, y = 0, z = 0, yaw = 0, shade = 1) {
    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);
    return this.poly(pts, hex, [x, y, z], [cy, 0, -sy], [0, 1, 0], shade);
  }
  // 平铺在地面上的纸片（pts 的 y 映射到世界 -z）
  flat(pts, hex, x = 0, y = 0.005, z = 0, yaw = 0, shade = 1) {
    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);
    return this.poly(pts, hex, [x, y, z], [cy, 0, -sy], [-sy, 0, -cy], shade);
  }
  quad(a, b, c, d, hex, shade = 1) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl; ny /= nl; nz /= nl;
    const cc = col(hex, shade);
    const i0 = this._v(...a, nx, ny, nz, cc, 0, 0);
    const i1 = this._v(...b, nx, ny, nz, cc, 1, 0);
    const i2 = this._v(...c, nx, ny, nz, cc, 1, 1);
    const i3 = this._v(...d, nx, ny, nz, cc, 0, 1);
    this.i.push(i0, i1, i2, i0, i2, i3);
    return this;
  }
  tri(a, b, c, hex, shade = 1) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const nl = Math.hypot(nx, ny, nz) || 1;
    const cc = col(hex, shade);
    const i0 = this._v(...a, nx / nl, ny / nl, nz / nl, cc);
    const i1 = this._v(...b, nx / nl, ny / nl, nz / nl, cc);
    const i2 = this._v(...c, nx / nl, ny / nl, nz / nl, cc);
    this.i.push(i0, i1, i2);
    return this;
  }
  // 轴对齐盒子（cx,cz 为底面中心，y0 为底面高度）
  box(cx, y0, cz, w, h, d, hex, opt = {}) {
    const x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - d / 2, z1 = cz + d / 2, y1 = y0 + h;
    const top = opt.top || hex;
    this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], top, 1.06); // 顶
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], hex, 1); // 前 +z
    this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], hex, 0.82); // 后
    this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], hex, 0.9); // 右
    this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], hex, 0.9); // 左
    if (opt.bottom) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], hex, 0.7);
    return this;
  }
  // 绕 Y 轴旋转的盒子（围栏横杆等）
  rbox(cx, y0, cz, w, h, d, yaw, hex) {
    const g = new GB().box(0, y0, 0, w, h, d, hex);
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const base = this.p.length / 3;
    for (let k = 0; k < g.p.length; k += 3) {
      const x = g.p[k], z = g.p[k + 2];
      this.p.push(cx + x * c + z * s, g.p[k + 1], cz - x * s + z * c);
      const nx = g.n[k], nz = g.n[k + 2];
      this.n.push(nx * c + nz * s, g.n[k + 1], -nx * s + nz * c);
    }
    this.c.push(...g.c);
    this.u.push(...g.u);
    for (const ix of g.i) this.i.push(base + ix);
    return this;
  }
  // 两张交叉的竖直纸片（立体书常用手法），pts 为剪影
  cross(pts, hex, x = 0, y = 0, z = 0, yaw = 0, spread = 0.62, shade = 1) {
    this.card(pts, hex, x, y, z + 0.002, yaw + spread / 2, shade);
    this.card(pts, hex, x, y, z - 0.002, yaw - spread / 2, shade * 0.9);
    return this;
  }
  build() {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new T.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new T.BufferAttribute(new Float32Array(this.c), 4));
    g.setAttribute('uv', new T.Float32BufferAttribute(this.u, 2));
    g.setIndex(this.i);
    g.computeBoundingSphere();
    return g;
  }
}

// ---------------- 剪影小工具 ----------------
export function blob(r, n = 9, seed = 1, rx = 1, ry = 1, cx = 0, cy = 0) {
  const R = rng(seed);
  const pts = [];
  for (let k = 0; k < n; k++) {
    const a = (k / n) * TAU;
    const rr = r * (0.82 + R() * 0.3);
    pts.push(cx + Math.cos(a) * rr * rx, cy + Math.sin(a) * rr * ry);
  }
  return pts;
}
export function circle(r, n = 10, cx = 0, cy = 0) {
  const pts = [];
  for (let k = 0; k < n; k++) {
    const a = (k / n) * TAU;
    pts.push(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  }
  return pts;
}
export function rect(w, h, cx = 0, y0 = 0) {
  return [cx - w / 2, y0, cx + w / 2, y0, cx + w / 2, y0 + h, cx - w / 2, y0 + h];
}
function star(r1, r2, n = 5, cx = 0, cy = 0) {
  const pts = [];
  for (let k = 0; k < n * 2; k++) {
    const a = (k / (n * 2)) * TAU + Math.PI / 2;
    const r = k % 2 ? r2 : r1;
    pts.push(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  }
  return pts;
}
function ring(r1, r2, n = 24) {
  // 环形用两个半环拼
  const g = new GB();
  for (let k = 0; k < n; k++) {
    const a0 = (k / n) * TAU, a1 = ((k + 1) / n) * TAU;
    g.quad(
      [Math.cos(a0) * r1, 0, Math.sin(a0) * r1],
      [Math.cos(a0) * r2, 0, Math.sin(a0) * r2],
      [Math.cos(a1) * r2, 0, Math.sin(a1) * r2],
      [Math.cos(a1) * r1, 0, Math.sin(a1) * r1],
      '#ffffff',
    );
  }
  return g.build();
}

function cached(key, fn) {
  let g = geoCache.get(key);
  if (!g) {
    g = fn();
    geoCache.set(key, g);
  }
  return g;
}

export function mesh(geo, material = PAPER, shadow = true) {
  const m = new T.Mesh(geo, material);
  m.castShadow = shadow;
  m.receiveShadow = true;
  return m;
}

// ---------------- 资源节点模型 ----------------
const TREE_PAL = {
  heartland: ['#5f9a46', '#6fae4f', '#4e8a3d'],
  blossom: ['#f2a7c0', '#f7bcd0', '#e98fb0'],
  pinewood: ['#3f6f52', '#4a7d5c', '#355f47'],
  snow: ['#4d7a66', '#5b8a73', '#dfe9f3'],
  desert: ['#7fa95b', '#8bb565', '#6f9a4f'],
};

export function treeGeo(biome, variant) {
  return cached(`tree:${biome}:${variant}`, () => {
    const g = new GB();
    const pal = TREE_PAL[biome] || TREE_PAL.heartland;
    const s = variant * 7 + 3;
    if (biome === 'desert') {
      // 仙人掌
      const c = pal[variant % 3];
      g.cross([-0.045, 0, 0.045, 0, 0.05, 0.42, 0.03, 0.47, -0.03, 0.47, -0.05, 0.42], c, 0, 0, 0, 0);
      g.cross([0.04, 0.18, 0.12, 0.18, 0.13, 0.32, 0.1, 0.34, 0.09, 0.22, 0.04, 0.22], c, 0, 0, 0, 0);
      g.cross([-0.04, 0.24, -0.11, 0.24, -0.12, 0.36, -0.09, 0.38, -0.08, 0.28, -0.04, 0.28], c, 0, 0, 0, 0);
      g.cross(circle(0.025, 6, 0, 0.49), '#f27fa0', 0, 0, 0, 0);
      return g.build();
    }
    g.cross(rect(0.055, 0.34), '#8a5a35', 0, 0, 0, 0);
    if (biome === 'pinewood' || biome === 'snow') {
      for (let k = 0; k < 3; k++) {
        const y = 0.2 + k * 0.17, w = 0.32 - k * 0.08;
        g.cross([-w, y, w, y, 0, y + 0.26], pal[k % 2], 0, 0, 0, 0);
        if (biome === 'snow') g.cross([-w * 0.5, y + 0.13, w * 0.5, y + 0.13, 0, y + 0.26], '#eef4fb', 0, 0, 0.001, 0);
      }
    } else {
      const r = 0.24 + (variant % 3) * 0.02;
      g.cross(blob(r, 11, s, 1, 0.92, 0, 0.5), pal[variant % 3], 0, 0, 0, 0);
      g.cross(blob(r * 0.55, 8, s + 5, 1, 0.8, -0.08, 0.58), pal[(variant + 1) % 3], 0, 0, 0.004, 0, 0.62, 1.05);
      if (variant % 2 === 0 && biome === 'heartland') {
        for (let k = 0; k < 4; k++) g.card(circle(0.022, 6, -0.12 + k * 0.08, 0.42 + (k % 2) * 0.12), '#d8433a', 0, 0, 0.012);
      }
    }
    return g.build();
  });
}

export function rockGeo(variant, big = false) {
  return cached(`rock:${variant}:${big}`, () => {
    const g = new GB();
    const R = rng(variant * 31 + 7);
    const w = (big ? 0.24 : 0.17) + R() * 0.05;
    const h = (big ? 0.3 : 0.2) + R() * 0.05;
    const pts = [-w, 0];
    const n = 6;
    for (let k = 0; k <= n; k++) {
      const a = Math.PI - (k / n) * Math.PI;
      pts.push(Math.cos(a) * w * (0.85 + R() * 0.2), Math.sin(a) * h * (0.75 + R() * 0.35));
    }
    pts.push(w, 0);
    const c = ['#9a958c', '#a8a39a', '#8c887f'][variant % 3];
    g.cross(pts, c, 0, 0, 0, 0, 0.9);
    g.card([-w * 0.3, h * 0.35, -w * 0.05, h * 0.55, -w * 0.12, h * 0.6], '#6d6a63', 0, 0, 0.01);
    g.flat(blob(w * 0.9, 8, variant + 2, 1, 0.6), '#7f7b73', 0, 0.004, 0);
    return g.build();
  });
}

export function bushGeo(withBerries) {
  return cached(`bush:${withBerries}`, () => {
    const g = new GB();
    g.cross(blob(0.15, 9, 4, 1.2, 0.75, 0, 0.1), '#4f8f45', 0, 0, 0, 0);
    g.cross(blob(0.09, 7, 9, 1.1, 0.8, 0.07, 0.15), '#5fa152', 0, 0, 0.003, 0);
    if (withBerries) {
      const spots = [[-0.08, 0.12], [0.02, 0.18], [0.09, 0.1], [-0.02, 0.07], [0.12, 0.17]];
      for (const [x, y] of spots) g.card(circle(0.022, 6, x, y), '#d8304a', 0, 0, 0.03);
    }
    return g.build();
  });
}

export function tuftGeo(variant) {
  return cached(`tuft:${variant}`, () => {
    const g = new GB();
    const R = rng(variant * 13 + 1);
    for (let k = 0; k < 5; k++) {
      const x = (k - 2) * 0.03, h = 0.1 + R() * 0.08, lean = (R() - 0.5) * 0.08;
      g.cross([x - 0.012, 0, x + 0.012, 0, x + lean, h], k % 2 ? '#7cae53' : '#93c060', 0, 0, 0, 0, 0.9);
    }
    return g.build();
  });
}

export function shellGeo(variant) {
  return cached(`shell:${variant}`, () => {
    const g = new GB();
    const c = ['#f6d4c8', '#f3e3c3', '#f5c6d6'][variant % 3];
    const fan = [0, 0];
    for (let k = 0; k <= 6; k++) {
      const a = Math.PI * 0.15 + (k / 6) * Math.PI * 0.7;
      fan.push(Math.cos(a) * 0.06 * (k % 2 ? 0.92 : 1), Math.sin(a) * 0.06);
    }
    g.card(fan, c, 0, 0.002, 0, 0);
    g.flat(fan, c, 0, 0.006, 0.02, variant);
    return g.build();
  });
}

export function pumpkinGeo() {
  return cached('wildpumpkin', () => {
    const g = new GB();
    g.cross(blob(0.09, 10, 3, 1.3, 0.85, 0, 0.075), '#f0902c', 0, 0, 0, 0);
    g.card(rect(0.016, 0.04, 0, 0.14), '#6b4a2a', 0, 0, 0.01);
    g.card(blob(0.04, 6, 2, 1.4, 0.6, 0.06, 0.16), '#4e8f3c', 0, 0, 0.012);
    return g.build();
  });
}

// ---------------- 建筑模型 ----------------
export function fenceGeo(kind) {
  return cached(`fence:${kind}`, () => {
    const g = new GB();
    const c = kind === 'gate' ? '#c9935a' : '#a8743f';
    for (const x of [-0.23, 0.23]) g.box(x, 0, 0, 0.045, 0.32, 0.045, '#8a5c33', { top: '#9c6a3c' });
    if (kind === 'gate') {
      g.box(0, 0.04, 0, 0.4, 0.24, 0.025, c);
      g.rbox(0, 0.07, 0.016, 0.42, 0.03, 0.01, -0.5, '#8a5c33');
      g.box(0.13, 0.13, 0.02, 0.03, 0.03, 0.012, '#4a3a2a');
    } else {
      g.box(0, 0.1, 0, 0.5, 0.035, 0.025, c);
      g.box(0, 0.21, 0, 0.5, 0.035, 0.025, c);
    }
    return g.build();
  });
}

export function campfireGeo() {
  return cached('campfire', () => {
    const g = new GB();
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * TAU;
      g.box(Math.cos(a) * 0.12, 0, Math.sin(a) * 0.12, 0.06, 0.045, 0.05, '#8f8a82', { top: '#a29d94' });
    }
    g.rbox(0, 0.02, 0, 0.2, 0.035, 0.035, 0.6, '#6b4428');
    g.rbox(0, 0.04, 0, 0.2, 0.035, 0.035, -0.6, '#7a4e2e');
    return g.build();
  });
}
export function flameGeo(scale = 1) {
  return cached(`flame:${scale}`, () => {
    const g = new GB();
    const s = scale;
    g.cross([-0.07 * s, 0, 0.07 * s, 0, 0.04 * s, 0.1 * s, 0, 0.2 * s, -0.04 * s, 0.1 * s], '#ff8a2a', 0, 0, 0, 0, 1.2);
    g.cross([-0.035 * s, 0, 0.035 * s, 0, 0, 0.12 * s], '#ffe27a', 0, 0.005, 0.01, 0, 1.2);
    return g.build();
  });
}
export function torchGeo() {
  return cached('torch', () => new GB().box(0, 0, 0, 0.03, 0.3, 0.03, '#7a4e2e').box(0, 0.27, 0, 0.05, 0.05, 0.05, '#4a3020').build());
}
export function pethouseGeo() {
  return cached('pethouse', () => {
    const g = new GB();
    g.box(0, 0, 0, 0.42, 0.24, 0.34, '#c98a52', { top: '#b77a45' });
    g.card([-0.07, 0, 0.07, 0, 0.07, 0.1, 0, 0.15, -0.07, 0.1], '#3b2a1e', 0, 0, 0.171);
    const y = 0.24;
    g.quad([-0.25, y, 0.2], [0.25, y, 0.2], [0.25, y + 0.15, 0], [-0.25, y + 0.15, 0], '#b8473a');
    g.quad([0.25, y, -0.2], [-0.25, y, -0.2], [-0.25, y + 0.15, 0], [0.25, y + 0.15, 0], '#a33e33', 0.85);
    g.tri([-0.21, y, 0.17], [-0.21, y, -0.17], [-0.21, y + 0.14, 0], '#c98a52', 0.9);
    g.tri([0.21, y, -0.17], [0.21, y, 0.17], [0.21, y + 0.14, 0], '#c98a52', 0.9);
    g.card(rect(0.16, 0.035, 0, 0.17), '#f3e6cc', 0, 0, 0.172);
    return g.build();
  });
}
export function farmlandGeo() {
  return cached('farmland', () => {
    const g = new GB();
    g.box(0, 0, 0, 0.48, 0.025, 0.48, '#6e4a30', { top: '#7a5236' });
    for (let k = -1; k <= 1; k++) g.box(0, 0.025, k * 0.15, 0.44, 0.012, 0.035, '#5b3b25');
    return g.build();
  });
}

// 作物：stage 0 种子 / 1 嫩芽 / 2 生长 / 3 成熟
export function cropGeo(type, stage) {
  return cached(`crop:${type}:${stage}`, () => {
    const g = new GB();
    const leaf = type === 'berrybush' ? '#3f8a46' : '#5aa04a';
    const spots = [[-0.12, -0.12], [0.12, -0.12], [-0.12, 0.12], [0.12, 0.12]];
    for (const [x, z] of spots) {
      if (stage === 0) {
        g.flat(circle(0.018, 5), '#3e2a1a', x, 0.04, z);
        continue;
      }
      const h = stage === 1 ? 0.06 : stage === 2 ? 0.11 : 0.13;
      if (type === 'berrybush' && stage >= 2) {
        g.cross(blob(0.07 * (stage === 3 ? 1.2 : 0.9), 7, 5, 1.2, 0.8, 0, 0.06), leaf, x, 0.03, z, 0);
        if (stage === 3) for (const [bx, by] of [[-0.03, 0.06], [0.03, 0.09], [0.04, 0.04]]) g.card(circle(0.018, 6, bx, by), '#d8304a', x, 0.03, z + 0.03);
        continue;
      }
      g.cross([-0.012, 0, 0.012, 0, 0.04, h * 0.8, 0.02, h, -0.015, h * 0.6], leaf, x - 0.015, 0.03, z, 0);
      g.cross([0.012, 0, -0.012, 0, -0.04, h * 0.85, -0.02, h, 0.015, h * 0.6], leaf, x + 0.015, 0.03, z, 0);
      if (stage === 3 && type === 'carrot') g.card([-0.025, 0.035, 0.025, 0.035, 0, -0.01], '#f08a2c', x, 0.03, z + 0.02);
      if (stage === 3 && type === 'pumpkin') g.cross(blob(0.055, 9, 3, 1.3, 0.85, 0, 0.045), '#f2902e', x, 0.03, z + 0.02, 0);
    }
    return g.build();
  });
}
export function saplingGeo() {
  return cached('sapling', () => {
    const g = new GB();
    g.cross(rect(0.018, 0.12), '#8a5a35', 0, 0, 0, 0);
    g.cross(blob(0.05, 7, 2, 1, 0.8, 0, 0.13), '#6fae4f', 0, 0, 0, 0);
    return g.build();
  });
}

// ---------------- 小木屋（可走进去） ----------------
// 门朝 +z（朝向镜头），返回 { base, front, roof, inner } 四组网格；尺寸 w×d 为室内
export function buildCabin(w, d, opts = {}) {
  const wallH = 0.72, th = 0.05, door = 0.62;
  const wood = opts.wall || '#c58b55', woodDark = '#a8713f', trim = '#7b4b2a';
  const roofC = opts.roof || '#b8473a';
  const hw = w / 2, hd = d / 2;

  const base = new GB();
  base.box(0, 0, 0, w + th * 2, 0.03, d + th * 2, '#9b6a40', { top: '#c79a63' });
  for (let k = -hw + 0.12; k < hw; k += 0.24) base.box(k, 0.03, 0, 0.008, 0.003, d, '#a3754a');
  base.box(0, 0, -hd - th / 2, w + th * 2, wallH, th, wood); // 后墙
  base.box(-hw - th / 2, 0, 0, th, wallH, d, woodDark); // 左墙
  base.box(hw + th / 2, 0, 0, th, wallH, d, woodDark); // 右墙
  for (let y = 0.16; y < wallH; y += 0.16) {
    base.box(0, y, -hd + 0.002, w, 0.012, 0.004, '#a8713f');
  }
  // 侧窗
  for (const sx of [-1, 1]) {
    base.box(sx * (hw + th / 2 + 0.002 * sx), 0.3, 0, 0.008, 0.2, 0.26, '#cfe7f2');
    base.box(sx * (hw + th / 2 + 0.004 * sx), 0.3, 0, 0.01, 0.2, 0.02, trim);
  }

  const front = new GB();
  const side = (w - door) / 2;
  front.box(-hw + side / 2 - th / 2, 0, hd + th / 2, side + th, wallH, th, wood);
  front.box(hw - side / 2 + th / 2, 0, hd + th / 2, side + th, wallH, th, wood);
  front.box(0, 0.56, hd + th / 2, door, wallH - 0.56, th, wood);
  front.box(-door / 2, 0, hd + th + 0.004, 0.03, 0.58, 0.01, trim);
  front.box(door / 2, 0, hd + th + 0.004, 0.03, 0.58, 0.01, trim);
  front.box(0, 0.56, hd + th + 0.004, door + 0.06, 0.03, 0.01, trim);
  for (const sx of [-1, 1]) {
    const x = sx * (door / 2 + side / 2);
    front.box(x, 0.32, hd + th + 0.003, Math.min(0.24, side * 0.6), 0.18, 0.008, '#cfe7f2');
    front.box(x, 0.32, hd + th + 0.006, 0.02, 0.18, 0.008, trim);
  }
  // 门牌
  front.box(0, 0.6, hd + th + 0.01, 0.16, 0.06, 0.01, '#f3e6cc');

  const roof = new GB();
  const rh = 0.42, ov = 0.12, y = wallH;
  roof.quad([-hw - ov, y - 0.02, hd + ov + th], [hw + ov, y - 0.02, hd + ov + th], [hw + ov, y + rh, 0], [-hw - ov, y + rh, 0], roofC);
  roof.quad([hw + ov, y - 0.02, -hd - ov - th], [-hw - ov, y - 0.02, -hd - ov - th], [-hw - ov, y + rh, 0], [hw + ov, y + rh, 0], roofC, 0.82);
  roof.tri([-hw - th, y, hd + th], [-hw - th, y, -hd - th], [-hw - th, y + rh - 0.02, 0], wood, 0.85);
  roof.tri([hw + th, y, -hd - th], [hw + th, y, hd + th], [hw + th, y + rh - 0.02, 0], wood, 0.85);
  for (let k = 1; k < 4; k++) {
    const t = k / 4;
    roof.quad(
      [-hw - ov, y - 0.02 + rh * t + 0.004, (hd + ov + th) * (1 - t)],
      [hw + ov, y - 0.02 + rh * t + 0.004, (hd + ov + th) * (1 - t)],
      [hw + ov, y - 0.02 + rh * t + 0.024, (hd + ov + th) * (1 - t) - 0.03],
      [-hw - ov, y - 0.02 + rh * t + 0.024, (hd + ov + th) * (1 - t) - 0.03],
      '#9e3a30',
    );
  }
  roof.box(hw * 0.5, y + 0.1, -hd * 0.3, 0.12, 0.4, 0.12, '#8f8a82', { top: '#5a5650' });

  return { base: base.build(), front: front.build(), roof: roof.build(), wallH, th, door };
}

export function bedGeo(color) {
  return cached(`bed:${color}`, () => {
    const g = new GB();
    g.box(0, 0, 0, 0.3, 0.1, 0.5, '#8a5a35', { top: '#9c6a3c' });
    g.box(0, 0.1, 0.04, 0.28, 0.04, 0.4, color);
    g.box(0, 0.1, -0.18, 0.24, 0.05, 0.1, '#f6efe0');
    g.box(0, 0, -0.25, 0.3, 0.22, 0.03, '#7a4e2e');
    return g.build();
  });
}
export function tableGeo() {
  return cached('worktable', () => {
    const g = new GB();
    g.box(0, 0, 0, 0.4, 0.2, 0.28, '#9c6a3c', { top: '#c08a52' });
    g.box(-0.08, 0.2, 0, 0.12, 0.03, 0.08, '#8f8a82');
    g.rbox(0.08, 0.205, 0.02, 0.14, 0.02, 0.025, 0.6, '#6b4428');
    g.box(0.12, 0.2, -0.06, 0.04, 0.06, 0.04, '#d8b46a');
    return g.build();
  });
}
export function troughGeo() {
  return cached('trough', () => {
    const g = new GB();
    g.box(0, 0, 0, 0.42, 0.1, 0.2, '#8a5a35', { top: '#5b3b25' });
    g.box(-0.2, 0, 0, 0.03, 0.14, 0.22, '#7a4e2e');
    g.box(0.2, 0, 0, 0.03, 0.14, 0.22, '#7a4e2e');
    return g.build();
  });
}
export function troughFoodGeo() {
  return cached('troughfood', () => {
    const g = new GB();
    for (let k = 0; k < 6; k++) g.box(-0.14 + k * 0.056, 0.08, (k % 2) * 0.03 - 0.015, 0.05, 0.035, 0.05, ['#d8304a', '#f08a2c', '#e9c46a'][k % 3]);
    return g.build();
  });
}
export function rugGeo() {
  return cached('rug', () => new GB().flat(blob(0.28, 12, 3, 1.4, 0.9), '#d77b6a', 0, 0.035, 0).flat(blob(0.18, 10, 5, 1.4, 0.9), '#f0c27a', 0, 0.037, 0).build());
}

// ---------------- 怪物 ----------------
export function zombieGeo() {
  return cached('zombie', () => {
    const g = new GB();
    g.card(rect(0.05, 0.2, -0.045, 0), '#4a4f5a', 0, 0, 0);
    g.card(rect(0.05, 0.19, 0.045, 0), '#4a4f5a', 0, 0, 0);
    g.card([-0.11, 0.18, 0.11, 0.18, 0.12, 0.34, 0.08, 0.4, -0.08, 0.4, -0.12, 0.34, -0.09, 0.26, -0.11, 0.22], '#5e7c6a', 0, 0, 0.002);
    g.card([-0.11, 0.18, -0.06, 0.15, -0.02, 0.19, 0.03, 0.14, 0.08, 0.18, 0.11, 0.16, 0.11, 0.2, -0.11, 0.2], '#4c6656', 0, 0, 0.004);
    g.card(rect(0.17, 0.15, 0, 0.39), '#8fbf7a', 0, 0, 0.003);
    g.card(rect(0.17, 0.035, 0, 0.51), '#3b4a33', 0, 0, 0.005);
    g.card(circle(0.022, 6, -0.04, 0.46), '#ff4a3a', 0, 0, 0.008);
    g.card(circle(0.022, 6, 0.04, 0.46), '#ff4a3a', 0, 0, 0.008);
    g.card([-0.04, 0.415, 0.04, 0.415, 0.035, 0.425, -0.035, 0.425], '#2c3328', 0, 0, 0.008);
    return g.build();
  });
}
export function zombieArmGeo() {
  return cached('zombiearm', () => new GB().card([0, -0.02, 0.17, -0.025, 0.18, 0.02, 0, 0.025], '#8fbf7a', 0, 0, 0.01).build());
}
export function ghostGeo() {
  return cached('ghost', () => {
    const g = new GB();
    const pts = [];
    for (let k = 0; k <= 8; k++) {
      const a = Math.PI - (k / 8) * Math.PI;
      pts.push(Math.cos(a) * 0.15, 0.3 + Math.sin(a) * 0.15);
    }
    for (let k = 0; k <= 6; k++) pts.push(0.15 - (k / 6) * 0.3, k % 2 ? 0.02 : 0.07);
    g.card(pts, '#eef3ff', 0, 0, 0);
    g.card(blob(0.028, 7, 2, 0.8, 1.2, -0.055, 0.33), '#1c1f33', 0, 0, 0.004);
    g.card(blob(0.028, 7, 3, 0.8, 1.2, 0.055, 0.33), '#1c1f33', 0, 0, 0.004);
    g.card(blob(0.025, 7, 4, 1, 1.3, 0, 0.24), '#1c1f33', 0, 0, 0.004);
    return g.build();
  });
}
let GHOST_MAT = null;
export function ghostMat() {
  if (!GHOST_MAT) GHOST_MAT = new T.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.82, side: 2, depthWrite: false, emissive: new T.Color('#6a7fb0'), emissiveIntensity: 0.6 });
  return GHOST_MAT;
}

// ---------------- 手持清理工具（砍树斧 / 矿镐 / 镰刀） ----------------
// 握柄原点在 (0,0,0)，朝 +z 伸出，挂在角色左手枢轴上随动作挥舞
export function toolGeo(kind = 'axe') {
  return cached(`tool:${kind}`, () => {
    const g = new GB();
    if (kind === 'pickaxe') {
      // 木柄 + 双尖矿镐头
      g.box(0, -0.015, 0.13, 0.032, 0.032, 0.34, '#8a5a35', { top: '#a57044' });
      g.box(0, -0.02, 0.27, 0.042, 0.055, 0.06, '#5c6066');
      g.box(0, -0.095, 0.275, 0.026, 0.11, 0.042, '#8b939e', { top: '#b8c0ca' });
      g.box(0, 0.035, 0.275, 0.026, 0.095, 0.04, '#8b939e', { top: '#b8c0ca' });
      g.tri([0, -0.13, 0.26], [0, -0.13, 0.295], [0, -0.185, 0.25], '#d5dce4');
      g.tri([0, 0.11, 0.26], [0, 0.11, 0.295], [0, 0.155, 0.25], '#d5dce4');
    } else if (kind === 'sickle') {
      // 轻巧折纸弯镰（清理灌木 / 草丛 / 花丛）
      g.box(0, -0.015, 0.07, 0.03, 0.03, 0.18, '#8a5a35', { top: '#a57044' });
      g.flat([0, 0.14, 0.03, 0.16, 0.05, 0.24, -0.02, 0.31, -0.14, 0.29, -0.19, 0.21, -0.12, 0.23, -0.04, 0.25, 0.01, 0.21], '#cfd6df', 0, 0.005, 0);
      g.flat([0, 0.14, 0.03, 0.16, 0.05, 0.24, -0.02, 0.31, -0.14, 0.29, -0.19, 0.21, -0.12, 0.23, -0.04, 0.25, 0.01, 0.21], '#eef3f8', 0, -0.005, 0);
    } else {
      // 折纸伐木斧（木柄 + 斧背 + 亮银斧刃）
      g.box(0, -0.015, 0.13, 0.032, 0.034, 0.34, '#8a5a35', { top: '#a97448' });
      g.box(0, -0.02, 0.27, 0.044, 0.058, 0.068, '#5a6069');
      g.box(0, -0.095, 0.272, 0.024, 0.09, 0.092, '#9ba4b0', { top: '#cfd6df' });
      g.box(0, -0.125, 0.274, 0.014, 0.032, 0.105, '#eef3f8');
    }
    return g.build();
  });
}

// ---------------- 投射物 ----------------
export function projGeo(kind) {
  return cached(`proj:${kind}`, () => {
    const g = new GB();
    if (kind === 'bolt') {
      g.cross(star(0.07, 0.03), '#ffe58a', 0, -0.0, 0, 0, 1.57);
    } else if (kind === 'arrow') {
      g.flat([-0.16, -0.008, 0.1, -0.008, 0.1, -0.03, 0.16, 0, 0.1, 0.03, 0.1, 0.008, -0.16, 0.008], '#8a5a35', 0, 0, 0);
      g.flat([-0.16, 0, -0.2, -0.03, -0.13, 0], '#f3e6cc', 0, 0.002, 0);
    } else {
      g.card(circle(0.03, 8, -0.02, 0), '#f27fa0', 0, 0, 0);
      g.card([0.005, 0, 0.015, 0, 0.015, 0.11, 0.06, 0.08, 0.06, 0.1, 0.005, 0.13], '#f27fa0', 0, 0, 0);
    }
    return g.build();
  });
}

// ---------------- 动物精灵（复用游戏剪纸动物图集） ----------------
let ANIMAL_MAT = null;
let ANIMAL_DEPTH = null;
export function animalAtlas() {
  const A = H.ctx.animals;
  return A && A.atlas ? A.atlas : null;
}
export class AnimalSprite {
  constructor(id, art) {
    const atlas = animalAtlas();
    this.ok = false;
    this.mesh = new T.Group();
    if (!atlas) return;
    const sets = atlas.sets[id] || atlas.sets[Object.keys(atlas.sets)[0]];
    this.set = (art && sets.find((s) => s.art === art)) || sets[0];
    this.size = 1.5 * ((atlas.species[id] && atlas.species[id].size) || 1);
    if (!ANIMAL_MAT) {
      ANIMAL_MAT = new T.MeshLambertMaterial({ map: atlas.texture, alphaTest: 0.42, side: 2 });
      ANIMAL_DEPTH = new T.MeshDepthMaterial({ map: atlas.texture, alphaTest: 0.42 });
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0], 3));
    const n = [0, 0.72, 0.7];
    g.setAttribute('normal', new T.Float32BufferAttribute([...n, ...n, ...n, ...n], 3));
    g.setAttribute('uv', new T.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.geo = g;
    this.card = new T.Mesh(g, ANIMAL_MAT);
    this.card.castShadow = true;
    this.card.customDepthMaterial = ANIMAL_DEPTH;
    this.mesh.add(this.card);
    this.frame = null;
    this.face = 1;
    this.ok = true;
    this.pose(this.set.stand, 1);
  }
  pose(fr, face) {
    if (!this.ok || !fr) return;
    if (fr === this.frame && face === this.face) return;
    this.frame = fr;
    this.face = face;
    const w = fr.w * this.size, h = fr.h * this.size;
    const pos = this.geo.getAttribute('position');
    const a = face < 0 ? 1 - fr.a : fr.a;
    const x0 = -a * w;
    pos.setXYZ(0, x0, 0, 0);
    pos.setXYZ(1, x0 + w, 0, 0);
    pos.setXYZ(2, x0 + w, h, 0);
    pos.setXYZ(3, x0, h, 0);
    pos.needsUpdate = true;
    const uv = this.geo.getAttribute('uv');
    let u0 = fr.u0, u1 = fr.u0 + fr.du;
    if (face < 0) [u0, u1] = [u1, u0];
    uv.setXY(0, u0, fr.v0);
    uv.setXY(1, u1, fr.v0);
    uv.setXY(2, u1, fr.v0 + fr.dv);
    uv.setXY(3, u0, fr.v0 + fr.dv);
    uv.needsUpdate = true;
    this.geo.computeBoundingSphere();
    this.h = h;
  }
  dispose() {
    if (this.geo) this.geo.dispose();
  }
}

// ---------------- 物品图标贴图（emoji 画到画布上，掉落物用） ----------------
let ICON_TEX = null;
const ICON_UV = {};
let ICON_MAT = null;
export function iconMaterial() {
  if (ICON_MAT) return ICON_MAT;
  const ids = Object.keys(ITEMS);
  const cell = 64, cols = 8, rows = Math.ceil(ids.length / cols);
  const cv = document.createElement('canvas');
  cv.width = cell * cols;
  cv.height = cell * rows;
  const g = cv.getContext('2d');
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `${cell * 0.72}px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif`;
  ids.forEach((id, k) => {
    const cx = (k % cols) * cell + cell / 2, cy = Math.floor(k / cols) * cell + cell / 2;
    g.fillStyle = 'rgba(255,248,230,0.92)';
    g.beginPath();
    g.arc(cx, cy, cell * 0.46, 0, TAU);
    g.fill();
    g.fillStyle = '#000';
    g.fillText(ITEMS[id].icon, cx, cy + 2);
    ICON_UV[id] = [(k % cols) / cols, 1 - (Math.floor(k / cols) + 1) / rows, 1 / cols, 1 / rows];
  });
  ICON_TEX = new T.CanvasTexture(cv);
  ICON_TEX.colorSpace = 'srgb';
  ICON_MAT = new T.MeshBasicMaterial({ map: ICON_TEX, alphaTest: 0.3, side: 2 });
  return ICON_MAT;
}
export function iconGeo(id) {
  iconMaterial();
  return cached(`icon:${id}`, () => {
    const [u, v, du, dv] = ICON_UV[id] || [0, 0, 0.1, 0.1];
    const s = 0.17;
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute([-s / 2, 0, 0, s / 2, 0, 0, s / 2, s, 0, -s / 2, s, 0], 3));
    g.setAttribute('uv', new T.Float32BufferAttribute([u, v, u + du, v, u + du, v + dv, u, v + dv], 2));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    return g;
  });
}

// ---------------- 特效：纸屑、扩散环、挥砍弧 ----------------
export class FX {
  constructor(scene) {
    this.scene = scene;
    this.max = 160;
    const g = new GB().card([-0.02, -0.014, 0.02, -0.014, 0.02, 0.014, -0.02, 0.014], '#ffffff').build();
    this.bits = new T.InstancedMesh(g, new T.MeshLambertMaterial({ side: 2 }), this.max);
    this.bits.frustumCulled = false;
    this.bits.count = this.max;
    this.parts = [];
    this.free = [];
    const c = new T.Color('#ffffff');
    this._m = new T.Matrix4();
    this._q = new T.Quaternion();
    this._e = new T.Euler();
    this._s = new T.Vector3();
    this._p = new T.Vector3();
    for (let k = 0; k < this.max; k++) {
      this.free.push(k);
      this.bits.setColorAt(k, c);
      this._hide(k);
    }
    scene.add(this.bits);
    this.ringGeo = ring(0.92, 1, 32);
    this.rings = [];
    this.slashGeo = new GB().flat([-0.3, 0.05, -0.15, 0.22, 0, 0.27, 0.15, 0.22, 0.3, 0.05, 0.15, 0.15, 0, 0.18, -0.15, 0.15], '#ffffff').build();
  }
  _hide(k) {
    this._m.makeScale(0, 0, 0);
    this.bits.setMatrixAt(k, this._m);
  }
  burst(x, y, z, colors, n = 12, power = 1) {
    const cc = new T.Color();
    for (let k = 0; k < n && this.free.length; k++) {
      const id = this.free.pop();
      const a = Math.random() * TAU;
      const sp = (0.4 + Math.random() * 0.8) * power;
      cc.set(colors[k % colors.length]);
      this.bits.setColorAt(id, cc);
      this.parts.push({ id, x, y, z, vx: Math.cos(a) * sp, vy: (1 + Math.random() * 1.4) * power, vz: Math.sin(a) * sp * 0.6, t: 0, life: 0.7 + Math.random() * 0.5, rx: Math.random() * 6, ry: Math.random() * 6 });
    }
    if (this.bits.instanceColor) this.bits.instanceColor.needsUpdate = true;
  }
  ring(x, z, radius, color = '#fff2c0', life = 0.5, y = 0.03) {
    const m = new T.Mesh(this.ringGeo, new T.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, side: 2, depthWrite: false }));
    m.position.set(x, y, z);
    m.renderOrder = 6;
    this.scene.add(m);
    this.rings.push({ m, t: 0, life, r: radius, kind: 'ring' });
  }
  slash(x, y, z, yaw, color = '#fff6dc', scale = 1) {
    const m = new T.Mesh(this.slashGeo, new T.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, side: 2, depthWrite: false }));
    m.position.set(x, y, z);
    m.rotation.y = yaw;
    m.scale.setScalar(scale);
    m.renderOrder = 6;
    this.scene.add(m);
    this.rings.push({ m, t: 0, life: 0.22, r: scale, kind: 'slash' });
  }
  update(dt) {
    for (let k = this.parts.length - 1; k >= 0; k--) {
      const p = this.parts[k];
      p.t += dt;
      if (p.t >= p.life) {
        this._hide(p.id);
        this.free.push(p.id);
        this.parts.splice(k, 1);
        continue;
      }
      p.vy -= 4.5 * dt;
      p.x += p.vx * dt;
      p.y = Math.max(0.01, p.y + p.vy * dt);
      p.z += p.vz * dt;
      p.rx += dt * 9;
      p.ry += dt * 7;
      const s = 1 - (p.t / p.life) * 0.6;
      this._e.set(p.rx, p.ry, 0);
      this._q.setFromEuler(this._e);
      this._s.set(s, s, s);
      this._p.set(p.x, p.y, p.z);
      this._m.compose(this._p, this._q, this._s);
      this.bits.setMatrixAt(p.id, this._m);
    }
    this.bits.instanceMatrix.needsUpdate = true;
    for (let k = this.rings.length - 1; k >= 0; k--) {
      const r = this.rings[k];
      r.t += dt;
      const u = r.t / r.life;
      if (u >= 1) {
        this.scene.remove(r.m);
        r.m.material.dispose();
        this.rings.splice(k, 1);
        continue;
      }
      if (r.kind === 'ring') {
        const s = r.r * (0.25 + 0.75 * Math.sqrt(u));
        r.m.scale.set(s, 1, s);
      } else r.m.scale.setScalar(r.r * (0.7 + u * 0.5));
      r.m.material.opacity = 0.85 * (1 - u);
    }
  }
}
