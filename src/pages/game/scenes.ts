/**
 * 战斗场景：8 套分层背景，纯 Canvas 绘制。
 *
 * 素材库里没有任何场景/背景图（只有图标、建筑、怪物、特效、装备），
 * 与其塞一张 AI 大图进去和像素怪打架，不如按「天际渐变 + 远景剪影 + 近景结构 +
 * 地面 + 环境粒子 + 暗角」分层画——每层都能跟场景主题换色，还能做视差和飘落物。
 *
 * 形状全部由固定种子生成，模块加载时算一次缓存下来，逐帧只是 fill 路径。
 */

export type SceneShape =
  | 'cave'
  | 'fungal'
  | 'lava'
  | 'ruin'
  | 'bone'
  | 'temple'
  | 'star'
  | 'drown';

export type SceneDef = {
  name: string;
  sky: [string, string, string];
  accent: string;
  accentX: number;
  accentY: number;
  far: string;
  near: string;
  /** 中景结构（柱子/钟乳石/蘑菇）用色，介于远景与地面之间 */
  mid: string;
  haze: string;
  ground: [string, string];
  edge: string;
  shape: SceneShape;
  mote: { color: string; vy: number; size: number; n: number; drift: number };
};

export const SCENES: SceneDef[] = [
  {
    name: '裂隙岩窟',
    sky: ['#0b0714', '#1b1029', '#090510'],
    accent: '#8b5cf6',
    accentX: 0.62,
    accentY: 0.34,
    far: '#241a38',
    near: '#0d0818',
    mid: '#150e22',
    haze: 'rgba(139,92,246,.10)',
    ground: ['#150e21', '#06040b'],
    edge: '#6d4aa8',
    shape: 'cave',
    mote: { color: '#b98cff', vy: -16, size: 2, n: 26, drift: 9 },
  },
  {
    name: '幽绿菌林',
    sky: ['#05120e', '#0e2e26', '#03100c'],
    accent: '#3fbf8f',
    accentX: 0.28,
    accentY: 0.4,
    far: '#0e2f24',
    near: '#04120d',
    mid: '#081a14',
    haze: 'rgba(63,191,143,.10)',
    ground: ['#0b1c16', '#020a07'],
    edge: '#2f8f6b',
    shape: 'fungal',
    mote: { color: '#8ff0c4', vy: -7, size: 2, n: 34, drift: 14 },
  },
  {
    name: '熔岩深谷',
    sky: ['#150705', '#3d1209', '#0c0403'],
    accent: '#ff6a2b',
    accentX: 0.72,
    accentY: 0.52,
    far: '#33150c',
    near: '#140605',
    mid: '#1d0a06',
    haze: 'rgba(255,106,43,.13)',
    ground: ['#200b06', '#0a0403'],
    edge: '#c2451a',
    shape: 'lava',
    mote: { color: '#ffb066', vy: -34, size: 3, n: 30, drift: 7 },
  },
  {
    name: '霜封废都',
    sky: ['#08121d', '#133248', '#040b13'],
    accent: '#7fc8ff',
    accentX: 0.4,
    accentY: 0.26,
    far: '#16303f',
    near: '#060f1a',
    mid: '#0a1822',
    haze: 'rgba(127,200,255,.10)',
    ground: ['#0c1723', '#030810'],
    edge: '#4b7fa6',
    shape: 'ruin',
    mote: { color: '#e4f4ff', vy: 40, size: 2, n: 40, drift: 6 },
  },
  {
    name: '枯骨埋场',
    sky: ['#131108', '#2b2513', '#090806'],
    accent: '#d8c070',
    accentX: 0.52,
    accentY: 0.3,
    far: '#2a2415',
    near: '#0c0a06',
    mid: '#171206',
    haze: 'rgba(216,192,112,.09)',
    ground: ['#181409', '#060503'],
    edge: '#8a7742',
    shape: 'bone',
    mote: { color: '#e8d9a8', vy: -5, size: 2, n: 24, drift: 18 },
  },
  {
    name: '血色神殿',
    sky: ['#140608', '#380e13', '#0a0405'],
    accent: '#d9484c',
    accentX: 0.5,
    accentY: 0.24,
    far: '#330f14',
    near: '#120508',
    mid: '#1a070b',
    haze: 'rgba(217,72,76,.10)',
    ground: ['#1b080b', '#070304'],
    edge: '#a32730',
    shape: 'temple',
    mote: { color: '#ff8a92', vy: -9, size: 2, n: 22, drift: 10 },
  },
  {
    name: '星陨台地',
    sky: ['#05091a', '#111b37', '#03050e'],
    accent: '#6b8cff',
    accentX: 0.24,
    accentY: 0.2,
    far: '#182446',
    near: '#050813',
    mid: '#0b1226',
    haze: 'rgba(107,140,255,.10)',
    ground: ['#0a0f20', '#02040b'],
    edge: '#4457a8',
    shape: 'star',
    mote: { color: '#adc0ff', vy: -20, size: 2, n: 30, drift: 12 },
  },
  {
    name: '沉没回廊',
    sky: ['#04101a', '#0b2632', '#01080d'],
    accent: '#3fb6c9',
    accentX: 0.66,
    accentY: 0.44,
    far: '#0e2b38',
    near: '#030c12',
    mid: '#06161d',
    haze: 'rgba(63,182,201,.12)',
    ground: ['#081823', '#01070b'],
    edge: '#2f7f8f',
    shape: 'drown',
    mote: { color: '#a6ecf6', vy: -22, size: 3, n: 26, drift: 8 },
  },
];

const GROUND_Y = 300;
const STEP = 20;

type Art = {
  far: number[];
  near: number[];
  /** 柱状物：废都拱门、神殿立柱、回廊柱子 */
  pillars: { x: number; w: number; h: number; cap: boolean }[];
  /** 尖刺：钟乳石、骨刺 */
  spikes: { x: number; w: number; h: number; top: boolean }[];
  /** 蘑菇伞盖 */
  caps: { x: number; y: number; r: number }[];
  /** 飘在空中的碎石/浮岛 */
  isles: { x: number; y: number; w: number; h: number }[];
};

const ART = new Map<number, Art>();

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** 锯齿山脊：按 STEP 采样高度，越靠结构处起伏越大 */
function ridge(seed: number, base: number, amp: number, rough: number) {
  const r = rng(seed);
  const out: number[] = [];
  let v = base;
  for (let x = 0; x <= 960 + STEP; x += STEP) {
    v += (r() - 0.5) * rough;
    v = Math.max(base - amp, Math.min(base + amp * 0.5, v));
    out.push(v);
  }
  return out;
}

function build(idx: number): Art {
  const s = SCENES[idx];
  const r = rng(idx * 977 + 13);
  const art: Art = {
    far: ridge(idx * 31 + 7, 236, 46, 26),
    near: ridge(idx * 71 + 19, 296, 34, 18),
    pillars: [],
    spikes: [],
    caps: [],
    isles: [],
  };

  if (s.shape === 'ruin' || s.shape === 'temple' || s.shape === 'drown') {
    const n = 5 + Math.floor(r() * 3);
    for (let i = 0; i < n; i++) {
      const w = 12 + r() * 16;
      const h = 90 + r() * 120;
      art.pillars.push({
        x: 40 + (i + 0.5) * (880 / n) + (r() - 0.5) * 40,
        w,
        h,
        cap: r() > 0.3,
      });
    }
  }
  if (s.shape === 'cave' || s.shape === 'lava') {
    for (let i = 0; i < 9; i++) {
      art.spikes.push({
        x: 30 + i * 105 + r() * 50,
        w: 16 + r() * 22,
        h: 40 + r() * 90,
        top: true,
      });
    }
  }
  if (s.shape === 'bone') {
    for (let i = 0; i < 11; i++) {
      art.spikes.push({
        x: 24 + i * 86 + r() * 40,
        w: 8 + r() * 10,
        h: 26 + r() * 64,
        top: false,
      });
    }
  }
  if (s.shape === 'fungal') {
    for (let i = 0; i < 7; i++) {
      art.caps.push({
        x: 40 + i * 132 + r() * 40,
        y: 200 + r() * 60,
        r: 16 + r() * 22,
      });
    }
  }
  if (s.shape === 'star') {
    for (let i = 0; i < 6; i++) {
      art.isles.push({
        x: 80 + i * 150 + r() * 40,
        y: 70 + r() * 90,
        w: 34 + r() * 40,
        h: 10 + r() * 8,
      });
    }
  }
  return art;
}

function artOf(idx: number) {
  let a = ART.get(idx);
  if (!a) {
    a = build(idx);
    ART.set(idx, a);
  }
  return a;
}

function fillRidge(
  ctx: CanvasRenderingContext2D,
  pts: number[],
  color: string | CanvasGradient,
  bottom: number,
) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(-20, bottom);
  pts.forEach((y, i) => ctx.lineTo(i * STEP - 20, y));
  ctx.lineTo(pts.length * STEP + 20, bottom);
  ctx.closePath();
  ctx.fill();
  return pts;
}

/** 主入口：画一整套场景（坐标已由调用方 translate/scale 到 960×400） */
export function drawScene(
  ctx: CanvasRenderingContext2D,
  idx: number,
  t: number,
  w: number,
  h: number,
) {
  const s = SCENES[idx % SCENES.length];
  const art = artOf(idx % SCENES.length);

  // 1. 天际
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, s.sky[0]);
  sky.addColorStop(0.55, s.sky[1]);
  sky.addColorStop(1, s.sky[2]);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // 2. 光源（裂隙口 / 熔岩 / 神殿穹顶），带轻微呼吸
  const ax = w * s.accentX;
  const ay = h * s.accentY;
  const pulse = 0.86 + Math.sin(t * 0.7) * 0.14;
  const glow = ctx.createRadialGradient(ax, ay, 4, ax, ay, 280 * pulse);
  glow.addColorStop(0, s.accent + '55');
  glow.addColorStop(0.45, s.accent + '1c');
  glow.addColorStop(1, s.accent + '00');
  ctx.fillStyle = glow;
  // 画到画面外：画布是「contain」缩放，上下会留黑边，
  // 让光晕溢出场景带才不会在边界上切出一条硬线
  ctx.fillRect(-w, -h, w * 3, h * 3);

  // 细光柱：上下渐隐 + 三层收窄，硬边梯形一眼就假
  for (let i = 0; i < 3; i++) {
    const k = i / 2;
    const beam = ctx.createLinearGradient(0, ay, 0, GROUND_Y);
    beam.addColorStop(0, s.accent + '22');
    beam.addColorStop(0.55, s.accent + '12');
    beam.addColorStop(1, s.accent + '00');
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(ax - 18 - k * 8, ay);
    ctx.lineTo(ax + 18 + k * 8, ay);
    ctx.lineTo(ax + 44 + k * 30, GROUND_Y);
    ctx.lineTo(ax - 44 - k * 30, GROUND_Y);
    ctx.closePath();
    ctx.fill();
  }

  // 3. 远景剪影（远端提亮成雾色，再用一条边缘光勾出轮廓）
  fillRidge(ctx, art.far, s.far, h);
  ctx.globalAlpha = 0.5;
  ctx.strokeStyle = s.edge;
  ctx.lineWidth = 1;
  ctx.beginPath();
  art.far.forEach((y, i) =>
    i ? ctx.lineTo(i * STEP - 20, y) : ctx.moveTo(-20, y),
  );
  ctx.stroke();
  ctx.globalAlpha = 1;

  // 4. 中景结构
  ctx.fillStyle = s.near;
  if (s.shape === 'ruin' || s.shape === 'temple' || s.shape === 'drown') {
    ctx.fillStyle = s.mid;
    for (const p of art.pillars) {
      const top = GROUND_Y - p.h;
      ctx.fillRect(p.x - p.w / 2, top, p.w, p.h);
      if (p.cap) ctx.fillRect(p.x - p.w / 2 - 4, top - 6, p.w + 8, 6);
      ctx.save();
      ctx.globalAlpha = 0.45;
      ctx.strokeStyle = s.edge;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(p.x - p.w / 2 + 0.5, top);
      ctx.lineTo(p.x - p.w / 2 + 0.5, GROUND_Y);
      ctx.stroke();
      ctx.restore();
      // 断柱上的缺口，别全是直筒子
      ctx.fillStyle = s.sky[1];
      ctx.fillRect(p.x - p.w / 2 + 2, top + p.h * 0.45, p.w - 4, 3);
      ctx.fillStyle = s.mid;
    }
  }
  if (art.spikes.length) {
    for (const k of art.spikes) {
      ctx.fillStyle = s.mid;
      ctx.beginPath();
      if (k.top) {
        ctx.moveTo(k.x - k.w / 2, 0);
        ctx.lineTo(k.x + k.w / 2, 0);
        ctx.lineTo(k.x + k.w * 0.1, k.h);
      } else {
        ctx.moveTo(k.x - k.w / 2, GROUND_Y);
        ctx.lineTo(k.x + k.w / 2, GROUND_Y);
        ctx.lineTo(k.x + k.w * 0.15, GROUND_Y - k.h);
      }
      ctx.closePath();
      ctx.fill();
    }
  }
  for (const c of art.caps) {
    ctx.fillStyle = s.mid;
    ctx.fillRect(c.x - 3, c.y, 6, GROUND_Y - c.y);
    ctx.beginPath();
    ctx.ellipse(c.x, c.y, c.r, c.r * 0.62, 0, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = s.near;
    ctx.beginPath();
    ctx.ellipse(c.x, c.y, c.r * 0.5, c.r * 0.3, 0, Math.PI, Math.PI * 2);
    ctx.fill();
  }
  for (const i of art.isles) {
    const bob = Math.sin(t * 0.5 + i.x) * 4;
    ctx.fillStyle = s.near;
    ctx.beginPath();
    ctx.ellipse(i.x, i.y + bob, i.w / 2, i.h / 2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = s.far;
    ctx.beginPath();
    ctx.moveTo(i.x - i.w / 2, i.y + bob);
    ctx.lineTo(i.x + i.w / 2, i.y + bob);
    ctx.lineTo(i.x + i.w * 0.12, i.y + bob + i.h * 1.4);
    ctx.closePath();
    ctx.fill();
  }

  // 5. 近景地面：画到画面外很多，画布上下留边时地面会自然铺满下半屏
  const bot = h * 2.4;
  // 渐变终点要跟填充范围一致。原来只到 h*1.35，可见区域在 40% 处就用完了，
  // 于是「地平线附近一条亮带 + 下面一片死黑」，读起来像地面断了。
  const gd = ctx.createLinearGradient(0, GROUND_Y - 12, 0, bot);
  gd.addColorStop(0, s.ground[0]);
  gd.addColorStop(1, s.ground[1]);
  ctx.fillStyle = gd;
  ctx.fillRect(-w, GROUND_Y - 4, w * 3, bot - GROUND_Y + 4);
  fillRidge(ctx, art.near, gd, bot);

  // 地平高光：一条亮边 + 两道反光，比纯色块有层次
  ctx.strokeStyle = s.edge;
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0, GROUND_Y);
  ctx.lineTo(w, GROUND_Y);
  ctx.stroke();
  ctx.globalAlpha = 0.2;
  ctx.lineWidth = 1;
  for (let i = 0; i < 22; i++) {
    const y = GROUND_Y + 10 + i * 11;
    ctx.beginPath();
    ctx.moveTo(-w, y);
    ctx.lineTo(w * 2, y + 4);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // 6. 地面薄雾
  const fog = ctx.createLinearGradient(0, GROUND_Y - 46, 0, GROUND_Y + 26);
  fog.addColorStop(0, 'rgba(0,0,0,0)');
  fog.addColorStop(0.6, s.haze);
  fog.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = fog;
  ctx.fillRect(-w, GROUND_Y - 46, w * 3, 72);

  // 7. 环境粒子：位置只由 t 和时间种子决定，不存状态
  const m = s.mote;
  for (let i = 0; i < m.n; i++) {
    const seed = i * 137.5;
    const span = h + 40;
    const rise = (((seed * 3.1 + t * m.vy) % span) + span) % span;
    const y = m.vy < 0 ? h + 20 - (span - rise) : rise - 20;
    const x = (seed * 7.3 + Math.sin(t * 0.6 + i) * m.drift + t * 6) % (w + 40);
    const a = 0.18 + (((i * 37) % 10) / 10) * 0.45;
    ctx.globalAlpha = a;
    ctx.fillStyle = m.color;
    const sz = m.size + (i % 3 === 0 ? 1 : 0);
    ctx.fillRect(x - 20, y, sz, sz);
  }
  ctx.globalAlpha = 1;
}

export function sceneName(idx: number) {
  return SCENES[idx % SCENES.length].name;
}
