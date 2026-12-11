import { useEffect, useRef } from 'react';

import {
  FX_SHEET,
  HERO_SHEET,
  MONSTER_SHEET,
  equipIcon,
  type FxKind,
  type MonsterKind,
} from './assets';
import { QUALITY_COLORS, QUALITY_NAMES, type ClassKey } from './data';
import { CH, CW, type Game, type HeroRt } from './engine';
import { drawScene, sceneName, SCENES } from './scenes';

/**
 * 战斗画面：Canvas 绘制。
 * 怪物走 chibi 精灵表（16×16，3~4 帧）；
 * 角色是 520 套人形帧动画里挑的 224 见方 14 帧表（前 7 待机 / 后 7 攻击，见 assets.ts）；
 * 攻击与技能播素材库的刀光/法术帧。
 */

const HERO_X = [340, 190];
const HERO_Y = 258;
/** 立绘绘制高度：战士举剑所以格子高，画出来要比法师大一点点才协调 */
const HERO_H: Record<ClassKey, number> = { warrior: 150, mage: 134 };

/** 精灵与掉落图标共用的图片缓存，加载完成后下一帧自动出现 */
const cache = new Map<string, HTMLImageElement>();
function image(src: string) {
  let im = cache.get(src);
  if (!im) {
    im = new Image();
    im.src = src;
    cache.set(src, im);
  }
  return im;
}

function drawHero(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  h: HeroRt,
  hpRate: number,
  down: boolean,
  t: number,
) {
  const warm = h.cls === 'warrior';
  // 脚下光晕：深色背景里没有它，深色盔甲会糊成一团
  const halo = ctx.createRadialGradient(x, y + 24, 2, x, y + 24, 62);
  halo.addColorStop(
    0,
    warm ? 'rgba(240,183,121,.38)' : 'rgba(160,107,212,.38)',
  );
  halo.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(x - 62, y - 34, 124, 124);

  const sheet = HERO_SHEET[h.cls];
  const im = image(sheet.src);
  const size = HERO_H[h.cls];
  const cell = sheet.cell;
  // 待机：慢速循环；出招：切到后 7 帧攻击
  const idleN = sheet.idle;
  const progress = Math.max(0, Math.min(1, (0.34 - h.swingT) / 0.34));
  const frame =
    h.swingT > 0
      ? idleN + Math.min(6, Math.floor(progress * 7))
      : Math.floor(t * 7) % idleN;

  ctx.save();
  ctx.translate(x, y + 55);
  if (down) ctx.globalAlpha = 0.28;
  // 待机上下呼吸，出招时压一下重心
  const bob = h.swingT > 0 ? 2 : Math.sin(t * 2.4 + x) * 2;
  ctx.translate(0, bob);

  if (im.complete && im.naturalWidth > 0) {
    ctx.drawImage(
      im,
      frame * cell,
      0,
      cell,
      cell,
      -size / 2,
      -size + 12,
      size,
      size,
    );
  } else {
    ctx.fillStyle = warm ? '#f0b779' : '#c9a3ff';
    ctx.fillRect(-12, -size + 12, 24, size);
  }

  if (down) {
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = 'rgba(255,255,255,.5)';
    ctx.font = '600 11px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('倒地', 0, -size + 4);
  }

  ctx.globalAlpha = down ? 0.3 : 1;
  const barY = 14;
  ctx.fillStyle = 'rgba(0,0,0,.55)';
  ctx.fillRect(-26, barY, 52, 4);
  ctx.fillStyle =
    hpRate > 0.5 ? '#5cc98a' : hpRate > 0.25 ? '#e0b34c' : '#d9484c';
  ctx.fillRect(-26, barY, 52 * Math.max(0, hpRate), 4);
  ctx.restore();
}

/** 特效帧：所有表都是横向排列，按 life 进度取帧 */
function drawFx(
  ctx: CanvasRenderingContext2D,
  kind: FxKind,
  x: number,
  y: number,
  size: number,
  progress: number,
) {
  const sheet = FX_SHEET[kind];
  const im = image(sheet.src);
  if (!im.complete || im.naturalWidth <= 0) return;
  const frame = Math.min(sheet.frames - 1, Math.floor(progress * sheet.frames));
  const half = size / 2;
  ctx.save();
  ctx.globalAlpha = progress > 0.8 ? (1 - progress) / 0.2 : 1;
  // 刀光沿着敌人方向摆一点角度，别像贴在脸上的方形贴纸
  if (kind === 'slash' || kind === 'slashFire') ctx.rotate(-0.35);
  ctx.drawImage(
    im,
    frame * sheet.cell,
    0,
    sheet.cell,
    sheet.cell,
    x - half,
    y - half,
    size,
    size,
  );
  ctx.restore();
}

function drawEnemy(
  ctx: CanvasRenderingContext2D,
  e: {
    kind: MonsterKind;
    x: number;
    y: number;
    hp: number;
    max: number;
    type: 'mob' | 'elite' | 'boss';
    breakT: number;
    burnT: number;
    freezeT: number;
    bleedT: number;
    hitT: number;
  },
  t: number,
) {
  const sheet = MONSTER_SHEET[e.kind];
  const im = image(sheet.src);
  // 16px 的像素图，放大倍数取整数才不会糊
  const zoom = e.type === 'boss' ? 9 : e.type === 'elite' ? 6 : 4;
  const size = sheet.fw * zoom;
  const frame = Math.floor(t * 6 + e.x * 0.01) % sheet.frames;

  ctx.save();
  ctx.translate(e.x, e.y + Math.sin(t * 3 + e.x) * 2);
  if (e.freezeT > 0) ctx.globalAlpha = 0.9;
  if (e.hitT > 0) ctx.filter = 'brightness(2.2) saturate(0.3)';
  ctx.imageSmoothingEnabled = false;

  if (im.complete && im.naturalWidth > 0) {
    ctx.drawImage(
      im,
      frame * sheet.fw,
      0,
      sheet.fw,
      sheet.fh,
      -size / 2,
      -size / 2,
      size,
      size,
    );
  } else {
    // 图还没加载完，先用色块顶上，避免怪「隐形」
    ctx.fillStyle =
      e.type === 'boss'
        ? '#d9484c'
        : e.type === 'elite'
          ? '#c07ad4'
          : '#7b8ba3';
    ctx.fillRect(-size / 2, -size / 2, size, size);
  }

  if (e.freezeT > 0) {
    ctx.globalAlpha = 0.45;
    ctx.fillStyle = '#8fd8ff';
    ctx.fillRect(-size / 2, -size / 2, size, size);
    ctx.globalAlpha = 1;
  }
  if (e.burnT > 0) {
    ctx.strokeStyle = 'rgba(255,140,60,.9)';
    ctx.lineWidth = 2;
    ctx.strokeRect(-size / 2 - 2, -size / 2 - 2, size + 4, size + 4);
  }
  if (e.breakT > 0) {
    ctx.strokeStyle = 'rgba(255,80,80,.8)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 4]);
    ctx.strokeRect(-size / 2 - 4, -size / 2 - 4, size + 8, size + 8);
    ctx.setLineDash([]);
  }
  ctx.restore();

  // 血条（精灵图很小，条要浮在头顶且不压住图）
  const w = Math.max(30, size * 0.8);
  const top = e.y - size / 2 - 12;
  const rate = Math.max(0, e.hp / e.max);
  ctx.fillStyle = 'rgba(0,0,0,.5)';
  ctx.fillRect(e.x - w / 2, top, w, 4);
  ctx.fillStyle =
    e.type === 'boss' ? '#d9484c' : rate > 0.4 ? '#d9484c' : '#ff8a5c';
  ctx.fillRect(e.x - w / 2, top, w * rate, 4);
  if (e.type === 'boss') {
    ctx.font = '600 10px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(255,220,220,.85)';
    ctx.fillText('首领', e.x, top - 5);
  }
}

/** 掉落物：品质色光柱 + 图标上浮；紫色以上额外炸光环、放射光与环绕星点 */
function drawDrops(ctx: CanvasRenderingContext2D, g: Game, t: number) {
  for (const d of g.rt.drops) {
    const k = d.life / d.max;
    const age = d.max - d.life;
    const q = d.item.quality;
    const color = QUALITY_COLORS[q];
    const rare = q >= 2;
    const epic = q >= 3;
    const bob = Math.sin(t * 6) * 2;
    ctx.save();
    ctx.globalAlpha = Math.min(1, k * 1.8);

    // 落地冲击环：一出生就炸开一圈，越稀有越大越亮
    if (rare && age < 0.7) {
      const p = age / 0.7;
      ctx.globalAlpha = (1 - p) * 0.85;
      ctx.strokeStyle = color;
      ctx.lineWidth = 3 * (1 - p) + 1;
      // 落在地面而不是压在名字上：扁一点，像一圈冲击波
      ctx.beginPath();
      ctx.ellipse(
        d.x,
        d.y + 60,
        (epic ? 26 : 18) + p * (epic ? 120 : 82),
        ((epic ? 26 : 18) + p * (epic ? 120 : 82)) * 0.24,
        0,
        0,
        Math.PI * 2,
      );
      ctx.stroke();
      ctx.globalAlpha = Math.min(1, k * 1.8);
    }

    // 光柱：稀有品质加宽一倍，并在顶端补一圈光晕
    const beamW = epic ? 40 : rare ? 26 : 18;
    const beamTop = d.y - (epic ? 124 : 78);
    const glow = ctx.createLinearGradient(d.x, d.y - 10, d.x, beamTop);
    glow.addColorStop(0, `${color}dd`);
    glow.addColorStop(0.55, `${color}66`);
    glow.addColorStop(1, `${color}00`);
    ctx.fillStyle = glow;
    ctx.fillRect(d.x - beamW / 2, beamTop, beamW, d.y - 10 - beamTop);

    if (rare) {
      // 放射光：缓慢旋转的 8 道短线，远看就是「闪」
      const rays = epic ? 10 : 8;
      const rot = t * (epic ? 0.9 : 0.55);
      ctx.strokeStyle = `${color}cc`;
      ctx.lineWidth = epic ? 2.5 : 1.6;
      for (let i = 0; i < rays; i++) {
        const a = rot + (i * Math.PI * 2) / rays;
        const r0 = 26;
        const r1 = (epic ? 74 : 52) + Math.sin(t * 6 + i) * 8;
        ctx.beginPath();
        ctx.moveTo(d.x + Math.cos(a) * r0, d.y - 2 + Math.sin(a) * r0 * 0.55);
        ctx.lineTo(d.x + Math.cos(a) * r1, d.y - 2 + Math.sin(a) * r1 * 0.55);
        ctx.stroke();
      }
      // 外圈呼吸光晕
      const halo = ctx.createRadialGradient(
        d.x,
        d.y - 2 + bob,
        6,
        d.x,
        d.y - 2 + bob,
        epic ? 56 : 42,
      );
      halo.addColorStop(0, `${color}66`);
      halo.addColorStop(1, `${color}00`);
      ctx.fillStyle = halo;
      ctx.fillRect(d.x - 60, d.y - 62 + bob, 120, 120);
    }

    // 图标框：稀有品质加外描边光，史诗再加一层内发光
    const box = rare ? 44 : 40;
    const half = box / 2;
    ctx.fillStyle = 'rgba(10,8,14,.9)';
    ctx.fillRect(d.x - half, d.y - half + bob, box, box);
    if (rare) {
      ctx.shadowColor = color;
      ctx.shadowBlur = epic ? 16 : 9;
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = rare ? 2 : 1.5;
    ctx.strokeRect(d.x - half, d.y - half + bob, box, box);
    ctx.shadowBlur = 0;

    const im = image(equipIcon(d.item.cls, d.item.slot));
    if (im.complete && im.naturalWidth > 0) {
      const ip = box - 6;
      ctx.drawImage(im, d.x - ip / 2, d.y - ip / 2 + bob, ip, ip);
    }

    // 环绕星点：只给紫以上，绕图标转圈
    if (rare) {
      const n = epic ? 6 : 4;
      for (let i = 0; i < n; i++) {
        const a = -t * (epic ? 2.2 : 1.6) + (i * Math.PI * 2) / n;
        const rx = half + 6;
        const px = d.x + Math.cos(a) * rx;
        const py = d.y + bob + Math.sin(a) * rx * 0.42;
        ctx.globalAlpha =
          Math.min(1, k * 1.8) * (0.5 + 0.5 * Math.sin(t * 8 + i));
        ctx.fillStyle = epic ? '#fff2c8' : color;
        ctx.fillRect(px - 1.5, py - 1.5, 3, 3);
      }
      ctx.globalAlpha = Math.min(1, k * 1.8);
    }

    if (rare) {
      const pulse = 0.55 + Math.sin(t * 9) * 0.45;
      const gx = d.x + half - 2;
      const gy = d.y - half + bob + 2;
      const gr = (epic ? 9 : 6) * (0.7 + pulse * 0.5);
      const star = ctx.createRadialGradient(gx, gy, 0, gx, gy, gr * 1.6);
      star.addColorStop(0, `rgba(255,255,255,${0.85 * pulse})`);
      star.addColorStop(0.45, `${color}cc`);
      star.addColorStop(1, `${color}00`);
      ctx.fillStyle = star;
      ctx.beginPath();
      ctx.arc(gx, gy, gr * 1.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = `rgba(255,255,255,${0.8 * pulse})`;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(gx - gr, gy);
      ctx.lineTo(gx + gr, gy);
      ctx.moveTo(gx, gy - gr);
      ctx.lineTo(gx, gy + gr);
      ctx.stroke();
    }

    ctx.font = `700 ${epic ? 13 : 11}px ui-monospace, monospace`;
    ctx.textAlign = 'center';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(0,0,0,.8)';
    ctx.strokeText(QUALITY_NAMES[q], d.x, d.y + half + 14 + bob);
    if (rare) {
      ctx.shadowColor = color;
      ctx.shadowBlur = 10;
    }
    ctx.fillStyle = color;
    ctx.fillText(QUALITY_NAMES[q], d.x, d.y + half + 14 + bob);
    ctx.shadowBlur = 0;
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}

export function BattleCanvas({ game }: { game: Game }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const gameRef = useRef(game);
  gameRef.current = game;

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    let last = performance.now();
    let time = 0;

    const resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const rect = canvas.getBoundingClientRect();
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.06, (now - last) / 1000);
      last = now;
      const g = gameRef.current;
      g.tick(dt);
      time += dt;

      const rect = canvas.getBoundingClientRect();
      const scale = Math.min(rect.width / CW, rect.height / CH);
      const ox = (rect.width - CW * scale) / 2;
      const oy = (rect.height - CH * scale) / 2;

      // 画面是 960×400，容器更「方」时上下会留边。别留成两条死黑：
      // 上下补边区要延续「场景里那套天际渐变」，否则纯色补边 vs 带内渐变，
      // 眼睛会读成一块浮在画面里的矩形窗口。
      const sc = SCENES[g.rt.scene % SCENES.length];
      const f1 = Math.max(0, Math.min(1, oy / rect.height));
      const f2 = Math.max(0, Math.min(1, (oy + CH * scale) / rect.height));
      const outer = ctx.createLinearGradient(0, 0, 0, rect.height);
      outer.addColorStop(0, sc.sky[0]);
      outer.addColorStop(Math.max(0.002, f1), sc.sky[1]);
      outer.addColorStop(Math.min(0.998, f2), sc.ground[0]);
      outer.addColorStop(1, sc.ground[1]);
      ctx.fillStyle = outer;
      ctx.fillRect(0, 0, rect.width, rect.height);

      ctx.save();
      ctx.translate(ox, oy);
      ctx.scale(scale, scale);

      const shake = g.rt.shake;
      if (shake > 0) {
        ctx.translate(
          (Math.random() - 0.5) * shake,
          (Math.random() - 0.5) * shake,
        );
      }

      // 场景：每场随机一张（天际/远山/中景结构/地面/环境粒子/暗角）
      drawScene(ctx, g.rt.scene, time, CW, CH);

      for (const e of g.rt.enemies) {
        if (e.dead) continue;
        drawEnemy(ctx, e, time);
      }

      // 特效画在怪之上、人之下：刀光盖住被砍的怪，又不糊住角色
      for (const f of g.rt.fx) {
        drawFx(ctx, f.kind, f.x, f.y, f.size, 1 - f.life / f.max);
      }

      for (const b of g.rt.bullets) {
        const p = 1 - b.life / b.max;
        const x = b.x + (b.tx - b.x) * p;
        const y = b.y + (b.ty - b.y) * p;
        ctx.strokeStyle = b.color;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(x - (b.tx - b.x) * 0.04, y - (b.ty - b.y) * 0.04);
        ctx.lineTo(x, y);
        ctx.stroke();
      }

      drawDrops(ctx, g, time);

      g.rt.heroes.forEach((h, i) => {
        drawHero(
          ctx,
          HERO_X[i] ?? 300,
          HERO_Y,
          h,
          h.hp / h.max,
          h.downT > 0,
          time,
        );
      });

      for (const p of g.rt.particles) {
        ctx.globalAlpha = Math.max(0, p.life / p.max);
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x, p.y, p.size, p.size);
      }
      ctx.globalAlpha = 1;

      for (const f of g.rt.texts) {
        const k = f.life / f.max;
        ctx.globalAlpha = Math.min(1, k * 1.6);
        ctx.font = `${f.size}px ui-monospace, SFMono-Regular, Menlo, monospace`;
        ctx.textAlign = 'center';
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(0,0,0,.65)';
        ctx.strokeText(f.text, f.x, f.y);
        ctx.fillStyle = f.color;
        ctx.fillText(f.text, f.x, f.y);
      }
      ctx.globalAlpha = 1;

      ctx.font = '600 13px ui-monospace, monospace';
      ctx.textAlign = 'left';
      ctx.fillStyle = 'rgba(255,255,255,.3)';
      ctx.fillText(`深度 ${g.meta.depth}`, 26, 34);
      ctx.font = '500 11px ui-monospace, monospace';
      ctx.fillStyle = 'rgba(255,255,255,.2)';
      ctx.fillText(sceneName(g.rt.scene), 26, 50);
      if (g.rt.combo >= 20) {
        ctx.font = '700 30px ui-monospace, monospace';
        ctx.fillStyle =
          g.rt.combo >= 100
            ? '#d9484c'
            : g.rt.combo >= 50
              ? '#ffb454'
              : '#ffd34e';
        ctx.fillText(`${g.rt.combo} COMBO`, 26, 74);
      }

      ctx.restore();

      if (g.rt.flash > 0) {
        // 品质掉落时闪的是品质色，比一刀白光更有「出货」的感觉
        ctx.globalAlpha = Math.min(0.5, g.rt.flash * 0.5);
        ctx.fillStyle = g.rt.flashTint;
        ctx.fillRect(0, 0, rect.width, rect.height);
        ctx.globalAlpha = 1;
      }
    };

    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, []);

  return (
    <canvas
      ref={ref}
      className='size-full rounded-lg border border-white/5 bg-[#0c0912]'
    />
  );
}
