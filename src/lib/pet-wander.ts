/**
 * 桌宠自动散步的纯计算：八个方位选方向 + 按动画自带步幅/逐帧曲线算位移。
 * 位移严格跟 move_strides 的 stride 与 curve 走（每圈 10.04s 走 stride 像素），
 * 脚步和距离对齐，不会出现「人站着飘」的脚滑感。
 * 单独拆成模块便于直接测试（不依赖 React / DOM）。
 */
import {
  MOVE_CURVES,
  MOVE_LOOP_SECONDS,
  type MoveClipKey,
} from './pet-move-curves';

export type WanderBounds = {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
};

/** 八个方位：右、右下、下、左下、左、左上、上、右上 */
export const WANDER_DIRS = [
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [-1, -1],
  [0, -1],
  [1, -1],
] as const;

export type WanderDir = (typeof WANDER_DIRS)[number];

/** 一步至少要挪出这么多像素才算走了一步 */
const MIN_STEP = 70;

/** 各走动素材的脾气：随机权重、最多连走几圈、连走概率 */
const CLIP_TRAITS: Record<
  MoveClipKey,
  { weight: number; maxLoops: number; loopChance: number }
> = {
  // 漂浮踏步：正面漂浮小步，步幅 90px/圈，慢悠悠
  'move-float': { weight: 0.24, maxLoops: 2, loopChance: 0.35 },
  // 螃蟹走路：侧身迈步，步幅 220px/圈
  'move-crab': { weight: 0.5, maxLoops: 2, loopChance: 0.45 },
  // 左转奔跑：转身冲刺 + 趴一下再爬起来，步幅 240px/圈
  'move-run': { weight: 0.26, maxLoops: 1, loopChance: 0 },
};

export type WanderPlan = {
  src: string;
  clip: MoveClipKey;
  stride: number;
  curve: readonly number[];
  loops: number;
  /** 整段时长（秒）= loops × MOVE_LOOP_SECONDS */
  duration: number;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  /** 螃蟹/奔跑素材默认朝左，朝右走时水平镜像 */
  mirror: boolean;
  dir: WanderDir;
};

function unitOf(dir: WanderDir): { x: number; y: number } {
  const len = dir[0] !== 0 && dir[1] !== 0 ? Math.SQRT2 : 1;
  return { x: dir[0] / len, y: dir[1] / len };
}

/** 从当前位置沿某个方位还能走多远（碰到可达界为止） */
function rayRoom(
  cur: { x: number; y: number },
  bounds: WanderBounds,
  dir: WanderDir,
): number {
  const u = unitOf(dir);
  let room = Number.POSITIVE_INFINITY;
  if (u.x > 0) room = Math.min(room, (bounds.maxX - cur.x) / u.x);
  if (u.x < 0) room = Math.min(room, (cur.x - bounds.minX) / -u.x);
  if (u.y > 0) room = Math.min(room, (bounds.maxY - cur.y) / u.y);
  if (u.y < 0) room = Math.min(room, (cur.y - bounds.minY) / -u.y);
  return Math.max(0, room);
}

/** 按空间挑一段步子合得上的素材：正上/正下只走正面漂浮；其余在步幅放得下的素材里按权重抽 */
function pickClip(
  dir: WanderDir,
  room: number,
  rand: () => number,
): MoveClipKey {
  if (dir[0] === 0) return 'move-float';
  const keys = Object.keys(CLIP_TRAITS) as MoveClipKey[];
  const eligible = keys.filter((key) => MOVE_CURVES[key].stride <= room);
  const pool =
    eligible.length > 0 ? eligible : (['move-float'] as MoveClipKey[]);
  const total = pool.reduce((sum, key) => sum + CLIP_TRAITS[key].weight, 0);
  let roll = rand() * total;
  for (const key of pool) {
    roll -= CLIP_TRAITS[key].weight;
    if (roll <= 0) return key;
  }
  return pool[pool.length - 1];
}

/**
 * 规划一段走动：八个方位随机尝试，取第一个走得动（≥70px）的方向；
 * 素材的圈数按步幅整圈量化（1~2 圈，靠边自动减到 1 圈或夹到剩余空间）。
 */
export function planWanderLeg(
  cur: { x: number; y: number },
  bounds: WanderBounds,
  rand: () => number = Math.random,
): WanderPlan | null {
  // 给每个方位一个随机权重再排序 = 随机顺序尝试
  const order = WANDER_DIRS.map((dir) => ({ dir, key: rand() })).sort(
    (a, b) => a.key - b.key,
  );
  for (const { dir } of order) {
    const room = rayRoom(cur, bounds, dir);
    if (room < MIN_STEP) continue;
    const clip = pickClip(dir, room, rand);
    const meta = MOVE_CURVES[clip];
    const traits = CLIP_TRAITS[clip];
    let loops = traits.maxLoops > 1 && rand() < traits.loopChance ? 2 : 1;
    while (loops > 1 && loops * meta.stride > room) loops -= 1;
    const distance = Math.min(loops * meta.stride, room);
    if (distance < MIN_STEP) continue;
    const u = unitOf(dir);
    const toX = Math.min(
      Math.max(cur.x + u.x * distance, bounds.minX),
      bounds.maxX,
    );
    const toY = Math.min(
      Math.max(cur.y + u.y * distance, bounds.minY),
      bounds.maxY,
    );
    return {
      src: meta.src,
      clip,
      stride: meta.stride,
      curve: meta.curve,
      loops,
      duration: loops * MOVE_LOOP_SECONDS,
      fromX: cur.x,
      fromY: cur.y,
      toX,
      toY,
      mirror: clip !== 'move-float' && dir[0] > 0,
      dir,
    };
  }
  return null;
}

/**
 * 按墙钟时间算位移累计进度（0..1）：curve[i] 是第 i 帧的圈内进度，
 * 静帧段曲线走平 → 原地不动，动帧段推进 → 按动画脚步同步平移。
 */
export function wanderProgress(
  clip: MoveClipKey,
  loops: number,
  elapsed: number,
): number {
  const totalLoops = Math.max(1, Math.floor(loops));
  const total = totalLoops * MOVE_LOOP_SECONDS;
  if (!Number.isFinite(elapsed) || elapsed <= 0) return 0;
  if (elapsed >= total) return 1;
  const curve = MOVE_CURVES[clip].curve;
  const last = curve.length - 1;
  const loopIndex = Math.min(
    Math.floor(elapsed / MOVE_LOOP_SECONDS),
    totalLoops - 1,
  );
  const intra = elapsed - loopIndex * MOVE_LOOP_SECONDS;
  const pos = (intra / MOVE_LOOP_SECONDS) * last;
  const lo = Math.min(Math.floor(pos), last);
  const hi = Math.min(lo + 1, last);
  const frac = pos - lo;
  const within = curve[lo] + (curve[hi] - curve[lo]) * frac;
  const progress = (loopIndex + within) / totalLoops;
  return Math.min(1, Math.max(0, progress));
}
