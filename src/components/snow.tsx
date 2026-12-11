import { useEffect, useRef, useState } from 'react';

import { SNOW_CHANGED, snowState } from '@/lib/snow';

/** 单色模式下的粒子色：深色底用白雪，浅色底用深蓝灰，否则白点在浅底上等于没画。 */
const TINT = { dark: '255, 255, 255', light: '15, 23, 42' } as const;

/** 重新扫描可积雪表面的间隔（ms） */
const SURFACE_SCAN = 700;
/** 积雪化掉的速度：每帧透明度衰减，约八九秒消一层，攒得住才看得出堆了雪 */
const MELT = 0.0016;

type Flake = {
  x: number;
  y: number;
  r: number;
  vy: number;
  phase: number;
  a: number;
  /** 色相：七彩取随机值，渐变按时间流动 */
  hue: number;
  /** 落在某个表面上不再往下走，慢慢化掉 */
  stuck: boolean;
  /** 停住时所在的表面高度，绘制雪线时按它分组 */
  surfaceY: number;
};

/** 一块可以接雪的水平面：卡片、面板、列表行的顶边 */
type Surface = { y: number; x1: number; x2: number };

const starPath = (ctx: CanvasRenderingContext2D, radius: number) => {
  ctx.beginPath();
  for (let i = 0; i < 10; i += 1) {
    const r = i % 2 === 0 ? radius : radius / 2.4;
    const angle = (Math.PI / 5) * i - Math.PI / 2;
    const x = Math.cos(angle) * r;
    const y = Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
};

/**
 * 面板上的飘雪层：一块不接鼠标事件的画布，盖在内容之上、搜索栏之下。
 *
 * 粒子数按面积算而不是写死，窗口拉到多大都不稀疏、也不至于卡；
 * 页面不可见时停掉 rAF，面板收进托盘以后不该还在后台空转。
 *
 * 积雪不是只堆在面板底部：每隔几百毫秒扫一遍界面里带圆角的块，
 * 把它们的顶边当成「雪面」，粒子落到哪一层就停在哪一层——
 * 卡片、列表行、面板边缘都能挂住雪，且雪会慢慢化掉再重新飘下来。
 */
export function Snow() {
  const ref = useRef<HTMLCanvasElement>(null);
  const [pref, setPref] = useState(snowState);

  useEffect(() => {
    const onChange = () => setPref(snowState());
    window.addEventListener(SNOW_CHANGED, onChange);
    return () => window.removeEventListener(SNOW_CHANGED, onChange);
  }, []);

  useEffect(() => {
    if (!pref.enabled) return;

    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    // 这里不理会 prefers-reduced-motion：雪是用户主动开的装饰，
    // 而这台机器普遍关着系统动画效果，跟着它走等于永远看不到。

    const { shape, tone, drift } = pref;
    // 「文字」样式留空时退回 ❄，否则清空输入后粒子会变成看不见
    const label = pref.text || '❄';

    let w = 1;
    let h = 1;
    let mx = 0;
    let raf = 0;
    let last = 0;
    let clock = 0;
    let live = document.visibilityState !== 'hidden';
    const flakes: Flake[] = [];
    /** 地面 + 界面上各块的顶边，按 y 升序，命中第一个就够 */
    let surfaces: Surface[] = [];

    const spawn = (anywhere: boolean): Flake => ({
      x: Math.random() * w,
      // 从上方进入，保证每颗都会依次经过所有雪面
      y: anywhere ? Math.random() * h : -10 - Math.random() * 40,
      r: 0.8 + Math.random() * 2.2,
      vy: 0.25 + Math.random() * 1.15,
      phase: Math.random() * Math.PI * 2,
      a: 0.32 + Math.random() * 0.55,
      hue: Math.random() * 360,
      stuck: false,
      surfaceY: 0,
    });

    /**
     * 扫一遍界面里能接雪的块。
     *
     * 只认带圆角类的容器（项目里所有卡片都是 rounded-*），并过滤掉
     * 图标按钮那种小块——否则雪会在每个小方块上挂一层，看着像长毛。
     */
    const scanSurfaces = () => {
      const box = canvas.getBoundingClientRect();
      const found: Surface[] = [{ y: h, x1: -20, x2: w + 20 }];
      const nodes = document.querySelectorAll<HTMLElement>(
        'main [class*="rounded-"], main [data-snow-surface]',
      );
      for (const node of nodes) {
        const rect = node.getBoundingClientRect();
        if (rect.width < 90 || rect.height < 18) continue;
        const y = rect.top - box.top;
        if (y < 8 || y > h) continue;
        found.push({
          y,
          x1: rect.left - box.left + 2,
          x2: rect.right - box.left - 2,
        });
      }
      found.sort((a, b) => a.y - b.y);
      surfaces = found;
    };

    const landingY = (flake: Flake, prevY: number): number | null => {
      for (const surface of surfaces) {
        if (flake.x < surface.x1 || flake.x > surface.x2) continue;
        // 这一帧从头落到脚刚好跨过该表面
        if (prevY - flake.r <= surface.y && flake.y + flake.r >= surface.y) {
          return surface.y;
        }
      }
      return null;
    };

    const resize = () => {
      const box = canvas.getBoundingClientRect();
      w = Math.max(1, Math.round(box.width));
      h = Math.max(1, Math.round(box.height));
      // 2 倍封顶：4K 屏上再往上堆像素只是白烧 GPU
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // 密度滑杆 30–250%，按倍率缩放粒子数
      const base = Math.round(((w * h) / 5200) * (pref.density / 100));
      const target = Math.min(320, Math.max(20, base));
      while (flakes.length > target) flakes.pop();
      while (flakes.length < target) flakes.push(spawn(true));

      surfaces = [{ y: h, x1: -20, x2: w + 20 }];
      scanSurfaces();
    };

    const paint = (f: Flake) => {
      if (tone === 'solid') {
        ctx.fillStyle = `rgba(${
          document.documentElement.classList.contains('dark')
            ? TINT.dark
            : TINT.light
        }, ${f.a})`;
      } else {
        // 渐变：色相随时间整体流动；七彩：每颗固定一个随机色相
        const hue = tone === 'gradient' ? (f.hue + clock * 40) % 360 : f.hue;
        ctx.fillStyle = `hsla(${hue}, 88%, 74%, ${f.a})`;
      }

      ctx.save();
      ctx.translate(f.x, f.y);

      if (shape === 'dot') {
        ctx.beginPath();
        ctx.arc(0, 0, f.r, 0, Math.PI * 2);
        ctx.fill();
      } else if (shape === 'star') {
        starPath(ctx, f.r * 1.9);
      } else {
        // flake 用 ❄ 字符，text 用用户输入的字；两者都走 fillText
        ctx.font =
          shape === 'text'
            ? `600 ${Math.round(9 + f.r * 3.4)}px system-ui, sans-serif`
            : `${Math.round(6 + f.r * 4)}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(shape === 'text' ? label : '❄', 0, 0);
      }

      ctx.restore();
    };

    const tick = (now: number) => {
      // 时间差归一化到 60fps：高刷屏上雪才不会下得飞快
      const step = last ? Math.min(50, now - last) / 16.7 : 1;
      last = now;
      clock += step / 60;
      ctx.clearRect(0, 0, w, h);

      const push = (mx - w / 2) / w;
      for (const f of flakes) {
        if (f.stuck) {
          // 积雪：留在原处慢慢化掉，化完再从头飘
          f.a -= MELT * step;
          if (f.a <= 0.05) Object.assign(f, spawn(false));
          paint(f);
          continue;
        }

        const prevY = f.y;
        f.phase += 0.012 * step;
        f.y += f.vy * step;
        // 自身摆动 + 鼠标方向的风，面板窄，风感比全屏网页更明显
        f.x += (Math.sin(f.phase) * 0.3 + push * 0.9) * step;

        if (f.x < -8) f.x = w + 8;
        else if (f.x > w + 8) f.x = -8;

        const ground = landingY(f, prevY);
        if (ground !== null) {
          if (drift) {
            f.stuck = true;
            f.surfaceY = ground;
            // 往上叠 0–4px，多颗落在同一面才有一层雪的厚度
            f.y = ground - f.r * 0.7 - Math.random() * 4;
            f.a = Math.min(1, f.a + 0.3);
          } else {
            Object.assign(f, spawn(false));
          }
        } else if (f.y - f.r > h) {
          Object.assign(f, spawn(false));
        }

        paint(f);
      }

      // 同一层积够几颗，就沿那层表面连一条雪线：单点看着像噪点，连线才像积雪
      if (drift) {
        const rows = new Map<number, { n: number; x1: number; x2: number }>();
        for (const f of flakes) {
          if (!f.stuck) continue;
          const row = rows.get(f.surfaceY) ?? { n: 0, x1: f.x, x2: f.x };
          row.n += 1;
          row.x1 = Math.min(row.x1, f.x);
          row.x2 = Math.max(row.x2, f.x);
          rows.set(f.surfaceY, row);
        }
        ctx.fillStyle = `rgba(${
          document.documentElement.classList.contains('dark')
            ? TINT.dark
            : TINT.light
        }, 0.16)`;
        for (const [y, row] of rows) {
          if (row.n < 3) continue;
          ctx.fillRect(row.x1, y - 1.6, row.x2 - row.x1, 2.4);
        }
      }

      raf = window.requestAnimationFrame(tick);
    };

    const start = () => {
      if (raf || !live) return;
      last = 0;
      raf = window.requestAnimationFrame(tick);
    };
    const stop = () => {
      window.cancelAnimationFrame(raf);
      raf = 0;
    };
    const onVisibility = () => {
      live = document.visibilityState !== 'hidden';
      if (live) start();
      else stop();
    };
    const onMove = (event: MouseEvent) => {
      mx = event.clientX;
    };

    // 面板尺寸跟着设置里的窗口宽高变，ResizeObserver 比 window.resize 准
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();
    start();

    // 页面切换 / 列表滚动后雪面会变，定期重扫即可（几十个矩形，很便宜）
    const scanner = window.setInterval(scanSurfaces, SURFACE_SCAN);

    window.addEventListener('mousemove', onMove);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      stop();
      observer.disconnect();
      window.clearInterval(scanner);
      window.removeEventListener('mousemove', onMove);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [pref]);

  if (!pref.enabled) return null;

  return (
    <canvas
      ref={ref}
      aria-hidden='true'
      className='pointer-events-none absolute inset-0 z-20 size-full'
    />
  );
}
