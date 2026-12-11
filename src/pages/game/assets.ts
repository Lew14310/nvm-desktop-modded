/**
 * 游戏美术资源映射。
 *
 * 图片由 scripts/build-game-assets.py 从桌面素材库产出到 public/game/，
 * 这里只写「哪个槽位用哪张图」，不要在组件里拼路径。
 *
 * 素材来源（全部 CC0 / 可商用，许可见素材库 `素材索引与许可.md`）：
 * - 装备：496 RPG icons、armorIcons32x32、Kyrise's 16x16 RPG Icon Pack
 * - 品质底框：make_quality_icons 生成
 * - 怪物：chibi monsters（16x16，3~4 帧横排）
 * - 建筑：本地 AI 生成，已抠图
 */

import type { BuildingKey, ClassKey, SlotKey } from './data';

const BASE = import.meta.env.BASE_URL;

/** 槽位图标：战士板甲 / 法师布甲，两套造型要能一眼分开 */
export const EQUIP_ICON: Record<ClassKey, Record<SlotKey, string>> = {
  warrior: {
    weapon: `${BASE}game/equip/warrior-weapon.png`,
    head: `${BASE}game/equip/warrior-head.png`,
    chest: `${BASE}game/equip/warrior-chest.png`,
    gloves: `${BASE}game/equip/warrior-gloves.png`,
    boots: `${BASE}game/equip/warrior-boots.png`,
    trinket: `${BASE}game/equip/warrior-trinket.png`,
  },
  mage: {
    weapon: `${BASE}game/equip/mage-weapon.png`,
    head: `${BASE}game/equip/mage-head.png`,
    chest: `${BASE}game/equip/mage-chest.png`,
    gloves: `${BASE}game/equip/mage-gloves.png`,
    boots: `${BASE}game/equip/mage-boots.png`,
    trinket: `${BASE}game/equip/mage-trinket.png`,
  },
};

export const equipIcon = (cls: ClassKey, slot: SlotKey) =>
  EQUIP_ICON[cls][slot];

/** 品质底框，下标即 Quality（0 凡铁 … 4 烬灭） */
export const QUALITY_FRAME = [0, 1, 2, 3, 4].map(
  (q) => `${BASE}game/equip/frame-q${q}.png`,
);

export type MonsterKind = 'bat' | 'frog' | 'ghost' | 'skeleton';

/** 怪物精灵表：横向 N 帧，每帧 16×16 */
export const MONSTER_SHEET: Record<
  MonsterKind,
  { src: string; frames: number; fw: number; fh: number }
> = {
  bat: { src: `${BASE}game/monster/bat.png`, frames: 3, fw: 16, fh: 16 },
  frog: { src: `${BASE}game/monster/frog.png`, frames: 3, fw: 16, fh: 16 },
  ghost: { src: `${BASE}game/monster/ghost.png`, frames: 3, fw: 16, fh: 16 },
  skeleton: {
    src: `${BASE}game/monster/skeleton.png`,
    frames: 4,
    fw: 16,
    fh: 16,
  },
};

export const BUILDING_ICON: Record<BuildingKey, string> = {
  smith: `${BASE}game/building/smith.png`,
  soulAltar: `${BASE}game/building/soulAltar.png`,
  herb: `${BASE}game/building/herb.png`,
  observatory: `${BASE}game/building/observatory.png`,
  bank: `${BASE}game/building/bank.png`,
  arena: `${BASE}game/building/arena.png`,
  loom: `${BASE}game/building/loom.png`,
  shrine: `${BASE}game/building/shrine.png`,
};

/** 角色立绘：224 见方 14 帧，前 7 待机 / 后 7 攻击（scripts/build-game-heroes.py 烘焙） */
export const HERO_SHEET: Record<
  ClassKey,
  { src: string; cell: number; idle: number }
> = {
  warrior: { src: `${BASE}game/hero/warrior.png`, cell: 224, idle: 7 },
  mage: { src: `${BASE}game/hero/mage.png`, cell: 224, idle: 7 },
};

export type FxKind =
  | 'slash'
  | 'slashFire'
  | 'bolt'
  | 'fire'
  | 'lightning'
  | 'spark';

/** 攻击/技能特效表：全部横向排列，cell 为单帧边长 */
export const FX_SHEET: Record<
  FxKind,
  { src: string; cell: number; frames: number }
> = {
  slash: { src: `${BASE}game/fx/slash.png`, cell: 160, frames: 6 },
  slashFire: { src: `${BASE}game/fx/slash_fire.png`, cell: 160, frames: 6 },
  bolt: { src: `${BASE}game/fx/bolt.png`, cell: 128, frames: 8 },
  fire: { src: `${BASE}game/fx/fire.png`, cell: 96, frames: 14 },
  lightning: { src: `${BASE}game/fx/lightning.png`, cell: 160, frames: 5 },
  spark: { src: `${BASE}game/fx/spark.png`, cell: 64, frames: 7 },
};
