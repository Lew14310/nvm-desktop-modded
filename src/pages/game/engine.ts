/**
 * 战斗与成长引擎（纯逻辑，不碰 React / DOM）。
 *
 * 数据流：meta（存档，可序列化） → derive(meta) 派生属性 → battle tick 推进 →
 * 掉落/经验写回 meta。UI 只读，动作走 Game 的方法，保证「存档只有一份」。
 */

import type { FxKind, MonsterKind } from './assets';
import { SCENES } from './scenes';
import {
  ACHIEVEMENTS,
  AFFIX_POOL,
  DAILY_QUESTS,
  CODEX_MAX,
  REALMS,
  realmLevelCap,
  type AchvDef,
  BUILDINGS,
  BUILDING_MAX,
  CLASSES,
  DUNGEONS,
  QUALITY_AFFIX,
  QUALITY_COLORS,
  QUALITY_MULT,
  QUALITY_NAMES,
  SLOTS,
  SLOT_FLAT,
  SLOT_MAIN,
  ITEM_POWER_FACTOR,
  avgQualityMult,
  SKILLS,
  STAR_MAX,
  TALENTS,
  CHEST_MAX,
  CHEST_SECONDS,
  CODEX_TIERS,
  EXPEDITIONS,
  FLOOR_MODS,
  NO_MOD,
  codexGoldBonus,
  modRerollCost,
  doctrineByKey,
  type AutoRules,
  type DoctrineKey,
  type FloorModDef,
  type BuildingKey,
  type ClassKey,
  type Item,
  SETS,
  type Quality,
  type SetKey,
  type SkillDef,
  type SlotKey,
  type StatKey,
  type TalentEffect,
  buildingCost,
  cpReq,
  depthCap,
  enhanceCost,
  expNeed,
  killExp,
  killGold,
  mobAtk,
  mobDef,
  mobHp,
  qualityWeights,
  skillCost,
  skillLevelCap,
  starCost,
  starTier,
} from './data';

export const SAVE_KEY = 'nvmd.riftwalker.save.v1';

/** 日志里的数字缩写：时间线是给眼睛读的，不是给表格读的 */
function compact(n: number) {
  if (!Number.isFinite(n)) return '0';
  if (Math.abs(n) >= 1e8) return `${(n / 1e8).toFixed(1)}亿`;
  if (Math.abs(n) >= 1e4) return `${(n / 1e4).toFixed(1)}万`;
  return `${Math.round(n)}`;
}
/** 能轮回的最低历史层数 */
export const REBIRTH_DEPTH = 60;
/** 每点烬印（轮回等级）的全局加成 */
export const REBIRTH_BONUS = 0.06;
/** 等级硬上限：之后要靠境界突破（后续版本）才能继续升 */
export const LEVEL_HARD_CAP = 200;
/**
 * 当前真正生效的等级上限 = min(硬上限, 境界上限, 深度墙)。
 *
 * 深度墙必须按「可下潜深度」算，不能只认已通关深度：`depthCap(lv) = 6 + lv` 与
 * 深度墙 `5 + 0.9·depth` 一旦都用 m.depth，会互相卡死——Lv95 只能到 101 层，
 * 101 层给的上限又正好是 95，`level < cap` 永远不成立，等级和深度一起停住。
 * 取 depthCap(lv)-2 做保底后，深度墙的斜率（0.95）小于 1，等级总能自己往上走。
 */
function levelCapOf(level: number, depth: number, realm: number) {
  const reach = Math.max(depth, depthCap(level) - 2);
  return Math.min(
    LEVEL_HARD_CAP,
    realmLevelCap(realm),
    5 + Math.floor(reach * 0.95),
  );
}
/**
 * 存档版本 2：强化等级从装备搬到槽位（换装继承）、星级改成 10 大星 × 10 层。
 * 旧档在读档时自动迁移，不再直接丢弃。
 */
const SAVE_VERSION = 4;
/** 自动再战：延迟秒数、最多连续几次 */
const AUTO_RETRY_DELAY = 1.8;
/** 连输这么多次就判定「这层打不动了」，自动往下降级，而不是停手 */
const AUTO_DROP_STREAK = 3;
/** 重铸成本：紫装起每次翻 1.6 倍，逼玩家在「洗词缀」和「强化」之间取舍 */
export function rerollCost(item: Item) {
  const n = item.rerolls ?? 0;
  return {
    gold: Math.round(300 * (item.quality + 1) * 1.6 ** n),
    soul: Math.floor(1 + n * 0.5),
  };
}

/** 背包上限：300 格。满了按评分保留，低分装备被新掉落挤掉并自动熔炼 */
export const BAG_MAX = 300;
/** 分解收益：品质越高越值钱，够买几次强化 */
const salvageGold = (item: Item) => Math.round(12 * 1.8 ** item.quality);

export type HeroMeta = { unlocked: boolean; star: number };

export type Meta = {
  v: number;
  cls: ClassKey;
  depth: number;
  best: number;
  level: number;
  exp: number;
  gold: number;
  soul: number;
  pages: number;
  stones: number;
  heroes: Record<ClassKey, HeroMeta>;
  skills: Record<ClassKey, (string | null)[]>;
  skillLv: Record<string, number>;
  gear: Record<ClassKey, Partial<Record<SlotKey, Item>>>;
  /** 槽位强化等级：等级跟着格子走，换装/脱下都不会消失 */
  enh: Record<ClassKey, Partial<Record<SlotKey, number>>>;
  talents: Record<string, number>;
  buildings: Partial<Record<BuildingKey, number>>;
  dungeonDay: string;
  dungeonUsed: Record<string, number>;
  /** 背包：掉落先入包，自动装备只是「从包里挑出更好的穿上」 */
  bag: Item[];
  autoEquip: boolean;
  /** 倒地后自动再战：连续失败到上限就自动停手，避免无限掉层 */
  autoRetry: boolean;
  kills: number;
  lastSeen: number;
  autoAdvance: boolean;
  speed: 1 | 2 | 3;
  rebirth: number;
  /** 挂机层：>0 时固定在这层刷，不再自动往上推；0 = 跟随主线 */
  farmDepth: number;
  /** 扫荡次数按本地日期重置 */
  sweepDay: string;
  sweepUsed: number;
  /** 每日任务 */
  dailyDay: string;
  dailyProg: Record<string, number>;
  dailyClaimed: string[];
  /** 已领取的成就 */
  achv: string[];
  /** 境界：0 = 淬体，等级上限 20*(realm+1) */
  realm: number;
  /** 自动分解：品质 <= 该值时直接熔掉；-1 = 关闭 */
  autoSalvage: number;
  /** 图鉴：见过的装备 `${cls}-${slot}-${quality}` */
  codex: string[];
  /** 累计强化次数（成就用） */
  enhanceCount: number;
  /** 挂机宝箱：累积秒数 + 待开个数 */
  chestAcc: number;
  chests: number;
  /** 已领过的 10 层里程碑（层数） */
  milestones: number[];
  /** 已领奖的图鉴品质档（quality 下标） */
  codexClaimed: number[];
  /** 远征：返程时间戳、时长与出发层数，null = 没派人 */
  expedition: { endAt: number; hours: number; depth: number } | null;
  /** 自动采购：挂机时自动花金币强化/盖楼，keep 是保留不动的金币 */
  autoBuy: { enhance: boolean; building: boolean; keep: number };
  /** 战术人格：纯挂机时替玩家决策的「性格」 */
  doctrine: DoctrineKey;
  /** 自动整理规则：回来不用手动清包 */
  autoRules: AutoRules;
  /** 时间线：挂机期间发生了什么，回来直接读故事而不是翻表格 */
  log: GameLog[];
};

export type LogKind =
  | 'fail'
  | 'drop'
  | 'realm'
  | 'mile'
  | 'melt'
  | 'idle'
  | 'event';

export type GameLog = {
  /** 时间戳（毫秒） */
  at: number;
  kind: LogKind;
  text: string;
};

export function newMeta(cls: ClassKey): Meta {
  const other: ClassKey = cls === 'warrior' ? 'mage' : 'warrior';
  return {
    v: SAVE_VERSION,
    cls,
    depth: 1,
    best: 1,
    level: 1,
    exp: 0,
    gold: 0,
    soul: 0,
    pages: 0,
    stones: 0,
    heroes: {
      [cls]: { unlocked: true, star: 1 },
      [other]: { unlocked: false, star: 1 },
    } as Record<ClassKey, HeroMeta>,
    skills: { warrior: [null, null], mage: [null, null] },
    skillLv: {},
    gear: { warrior: {}, mage: {} },
    enh: { warrior: {}, mage: {} },
    talents: {},
    buildings: {},
    dungeonDay: '',
    dungeonUsed: {},
    bag: [],
    autoEquip: true,
    autoRetry: true,
    kills: 0,
    lastSeen: Date.now(),
    autoAdvance: true,
    speed: 1,
    rebirth: 0,
    farmDepth: 0,
    sweepDay: '',
    sweepUsed: 0,
    dailyDay: '',
    dailyProg: {},
    dailyClaimed: [],
    achv: [],
    realm: 0,
    autoSalvage: -1,
    codex: [],
    enhanceCount: 0,
    chestAcc: 0,
    chests: 0,
    milestones: [],
    codexClaimed: [],
    expedition: null,
    autoBuy: { enhance: false, building: false, keep: 0 },
    doctrine: 'hunter',
    // 默认只锁「烬灭」：紫装也自动锁的话，锁定的又不会被 keepBest 淘汰，
    // 背包会被一堆锁定紫装塞死，新掉落反而全熔光。
    autoRules: { lockQuality: 4, meltBelow: 0.6, keepBest: 2 },
    log: [],
  };
}

// ---------------------------------------------------------------- 派生属性

export type Derived = {
  atk: number;
  hpMax: number;
  def: number;
  spd: number;
  cr: number;
  cdmg: number;
  cdr: number;
  reduce: number;
  dodge: number;
  regen: number;
  goldMult: number;
  expMult: number;
  skillMult: number;
  defIgnore: number;
  cp: number;
};

export function talentPoints(m: Meta) {
  return Math.floor(m.level / 2) + m.rebirth * 3;
}

export function talentSpent(m: Meta) {
  return Object.values(m.talents).reduce((a, b) => a + b, 0);
}

/** 天赋总等级（含装备词条前，先只算手动点数） */
function talentLevel(m: Meta, id: string) {
  return m.talents[id] ?? 0;
}

function talentSum(m: Meta, key: keyof TalentEffect) {
  let total = 0;
  for (const node of TALENTS) {
    const lv = talentLevel(m, node.id);
    if (!lv) continue;
    const v = node.effect[key];
    if (typeof v === 'number') total += v * lv;
  }
  return total;
}

/** 星级倍率：每层 +0.6%，满 100 层也只有 ×1.594（原来是 1.25^(★-1)） */
export function starMult(star: number) {
  return 1 + 0.006 * (Math.max(1, star) - 1);
}

/** 槽位强化等级：强化绑在格子上，与当前穿的是哪件装备无关 */
export function slotEnh(m: Meta, cls: ClassKey, slot: SlotKey) {
  return m.enh[cls]?.[slot] ?? 0;
}

// 派生属性每帧会被问很多次（普攻、技能 CD、UI），按「元数据版本」缓存一层
let deriveEpoch = 0;
const deriveCache = new Map<string, Derived>();

export function invalidateDerive() {
  deriveEpoch++;
  deriveCache.clear();
}

export function derive(m: Meta, cls: ClassKey): Derived {
  const cacheKey = `${cls}:${deriveEpoch}`;
  const cached = deriveCache.get(cacheKey);
  if (cached) return cached;
  const def0 = CLASSES[cls];
  // 等级基础值必须是多项式：旧版 1.16^lv 在 Lv60 就有 63k 攻击，
  // 光等级本身就能把战力顶到几十万，再乘装备直接起飞。
  const base =
    (cls === 'warrior' ? 16 : 13.6) * (1 + 0.07 * (m.level - 1)) ** 1.55;
  const star = m.heroes[cls].star;

  // 装备：主属性直接加，词条按加法合并
  let gearAtk = 0;
  let gearHp = 0;
  let gearDef = 0;
  let gearSpd = 0;
  let gearCr = 0;
  let gearCdmg = 0;
  let gearCdr = 0;
  let pctAtk = 0;
  let pctHp = 0;
  let pctDef = 0;
  let pctSpd = 0;
  let goldPct = 0;
  let expPct = 0;

  const setCount: Partial<Record<SetKey, number>> = {};
  for (const slot of SLOTS[cls]) {
    const item = m.gear[cls][slot.key];
    if (!item) continue;
    if (item.set) setCount[item.set] = (setCount[item.set] ?? 0) + 1;
    const enh = 1 + 0.06 * (m.enh[cls]?.[slot.key] ?? 0);
    gearAtk += (item.major.atk ?? 0) * enh;
    gearHp += (item.major.hp ?? 0) * enh;
    gearDef += (item.major.def ?? 0) * enh;
    gearSpd += (item.major.spd ?? 0) * enh;
    gearCr += (item.major.cr ?? 0) * enh;
    gearCdmg += (item.major.cdmg ?? 0) * enh;
    for (const a of item.affixes) {
      if (a.key === 'atk') pctAtk += a.value;
      else if (a.key === 'hp') pctHp += a.value;
      else if (a.key === 'def') pctDef += a.value;
      else if (a.key === 'spd') pctSpd += a.value;
      else if (a.key === 'cr') gearCr += a.value;
      else if (a.key === 'cdmg') gearCdmg += a.value;
      else if (a.key === 'cdr') gearCdr += a.value;
      else if (a.key === 'gold') goldPct += a.value;
      else if (a.key === 'exp') expPct += a.value;
    }
  }

  // 套装：只按件数给固定的加成，不做动态倍率，方便玩家心算
  let setReduce = 0;
  for (const [key, n] of Object.entries(setCount) as [SetKey, number][]) {
    if (n >= 2) {
      if (key === 'blade' || key === 'rift') pctAtk += 0.12;
      else if (key === 'frost') pctHp += 0.15;
      else if (key === 'ember') gearCdmg += 0.25;
    }
    if (n >= 4) {
      if (key === 'blade') gearCr += 0.1;
      else if (key === 'rift') gearCdmg += 0.3;
      else if (key === 'frost') setReduce += 0.08;
      else if (key === 'ember') pctSpd += 0.1;
    }
  }

  const tAtk =
    cls === 'warrior' ? talentSum(m, 'atkPct') : talentSum(m, 'matkPct');
  const tHp = talentSum(m, 'hpPct');
  const tDef = talentSum(m, 'defPct');
  const tSpd = talentSum(m, 'spdPct');
  const tCr = talentSum(m, 'crit');
  const tCdmg = talentSum(m, 'critDmg');
  const tCdr = talentSum(m, 'cdr');

  const reb = 1 + REBIRTH_BONUS * m.rebirth;
  // 战术人格：孤狼打得狠、拾荒攒钱快，差异必须落在战斗与收益上，
  // 否则「设了就忘」的人格只是个标签，玩家感受不到
  const doc = doctrineByKey(m.doctrine);
  // 图鉴：每 10 种 +1% 全属性。原来只有「0/60」这个数字，收集了也没任何反馈，
  // 等于白做一个系统。60 种集满 = +6%，长期目标但不会破坏平衡。
  const codexBoost = 1 + Math.floor((m.codex?.length ?? 0) / 10) * 0.01;
  const atkRaw =
    (base + gearAtk) *
    (1 + pctAtk + tAtk) *
    starMult(star) *
    reb *
    codexBoost *
    doc.atk;
  const hpRaw =
    (base * def0.hpMult + gearHp) *
    (1 + pctHp + tHp) *
    starMult(star) *
    reb *
    codexBoost;
  const defRaw =
    (base * def0.defMult + gearDef) *
    (1 + pctDef + tDef) *
    starMult(star) *
    reb *
    codexBoost;
  const spd = Math.min(
    4,
    def0.spd * (1 + gearSpd + pctSpd + tSpd) * (cls === 'mage' ? 1 : 1),
  );
  const cr = Math.min(0.75, def0.cr + gearCr + tCr);
  const cdmg = def0.cdmg + gearCdmg + tCdmg;
  const cdr = Math.min(0.75, gearCdr + tCdr);
  const reduce = Math.min(0.6, talentSum(m, 'reduce') + setReduce);
  const dodge = Math.min(0.4, talentSum(m, 'dodge'));
  const skillMult = 1 + talentSum(m, 'skillMult');
  const defIgnore = talentSum(m, 'defIgnore');

  const cp =
    def0.k *
    (atkRaw * 2 + defRaw * 1.5 + hpRaw * 0.15) *
    (1 + cr * (cdmg - 1)) *
    spd *
    (1 + 0.02 * activeSkillLevelSum(m, cls));

  const result: Derived = {
    atk: atkRaw,
    hpMax: Math.max(1, hpRaw),
    def: defRaw,
    spd,
    cr,
    cdmg,
    cdr,
    reduce,
    dodge,
    regen: talentSum(m, 'regen'),
    goldMult:
      (1 + goldPct + talentSum(m, 'goldPct') + codexGoldBonus(m.codex.length)) *
      doc.gold,
    expMult: (1 + expPct) * doc.exp,
    skillMult,
    defIgnore,
    cp,
  };
  deriveCache.set(cacheKey, result);
  return result;
}

function activeSkillLevelSum(m: Meta, cls: ClassKey) {
  return m.skills[cls].reduce(
    (sum, id) => sum + (id ? (m.skillLv[id] ?? 1) : 0),
    0,
  );
}

/** 队伍 DPS 估算：普攻期望 × 技能加成粗估，用来锚定怪物血量（保证 TTK ≈ 2.5s） */
export function teamDps(m: Meta) {
  let dps = 0;
  for (const cls of ['warrior', 'mage'] as ClassKey[]) {
    if (!m.heroes[cls].unlocked) continue;
    const dv = derive(m, cls);
    dps += dv.atk * dv.spd * (1 + dv.cr * (dv.cdmg - 1));
  }
  return Math.max(1, dps * 1.3);
}

export function teamCp(m: Meta) {
  let cp = 0;
  for (const cls of ['warrior', 'mage'] as ClassKey[]) {
    if (m.heroes[cls].unlocked) cp += derive(m, cls).cp;
  }
  return cp;
}

export function bigNode(m: Meta, id: string) {
  return (m.talents[id] ?? 0) > 0;
}

// ---------------------------------------------------------------- 掉落

let seed = Date.now() % 2147483647;
function rnd() {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
}

function pickQuality(d: number, bonus: number): Quality {
  const w = qualityWeights(d).slice();
  // 观星台 / 天赋 L4：把权重往高品质偏
  const lift = 1 + bonus;
  for (let i = 2; i < w.length; i++) w[i] *= lift;
  const total = w.reduce((a, b) => a + b, 0);
  let r = rnd() * total;
  for (let i = 0; i < w.length; i++) {
    r -= w[i];
    if (r <= 0) return i as Quality;
  }
  return 0;
}

/** 由「部位 + 强度 + 品质」算出主属性：掉落与旧档重定标共用一份算法 */
export function buildMajor(slot: SlotKey, power: number, quality: Quality) {
  const major: Partial<Record<StatKey, number>> = {};
  for (const [k, w] of Object.entries(SLOT_MAIN[slot])) {
    major[k as StatKey] = (w as number) * power;
  }
  // 比率属性按件给固定值，只随品质微调，绝不乘 power（乘了就是暴击率 470%）
  for (const [k, v] of Object.entries(SLOT_FLAT[slot])) {
    major[k as StatKey] =
      (major[k as StatKey] ?? 0) + (v as number) * (1 + 0.15 * quality);
  }
  return major;
}

export function makeItem(m: Meta, cls: ClassKey, depth: number): Item {
  const obs = m.buildings.observatory ?? 0;
  const bonus = Math.min(0.18, obs * 0.006) + talentSum(m, 'dropWeight');
  const quality = pickQuality(depth, bonus);
  const slot = SLOTS[cls][Math.floor(rnd() * SLOTS[cls].length)].key;
  // 除以本层段平均品质：深层掉的东西品质天然更好，不归一化等于凭空多送一倍数值
  const power =
    (cpReq(depth) * ITEM_POWER_FACTOR * QUALITY_MULT[quality]) /
    avgQualityMult(depth);
  const major = buildMajor(slot, power, quality);
  const affixes: { key: StatKey; value: number }[] = [];
  const count = QUALITY_AFFIX[quality];
  for (let i = 0; i < count; i++) {
    const pool = AFFIX_POOL[Math.floor(rnd() * AFFIX_POOL.length)];
    affixes.push({
      key: pool.key,
      value: pool.min + rnd() * (pool.max - pool.min),
    });
  }
  // 紫（铭纹）以上才有套装标签；一半给本职业套、一半给通用套
  let set: SetKey | undefined;
  if (quality >= 2 && rnd() < 0.24) {
    const own = SETS.filter((x) => x.cls === cls);
    const both = SETS.filter((x) => x.cls === 'both');
    const pool = rnd() < 0.5 ? own : both;
    set = pool[Math.floor(rnd() * pool.length)].key;
  }

  return {
    id: `${Date.now().toString(36)}-${Math.floor(rnd() * 1e6).toString(36)}`,
    cls,
    slot,
    quality,
    power,
    major,
    affixes,
    set,
    rerolls: 0,
    depth,
  };
}

/**
 * 装备评分：主属性加权 + 词条加权（粗略，够「一键最优」和满包替换用）。
 * 不含强化：强化属于槽位，同格子比高低时两边等级一样，算进来只会白算。
 */
export function gearScore(item: Item, cls: ClassKey) {
  let score = 0;
  const weights: Partial<Record<StatKey, number>> = {
    atk: cls === 'warrior' ? 2 : 0.2,
    hp: 0.15,
    def: 1.5,
    spd: 1200,
    cr: 800,
    cdmg: 200,
  };
  for (const [k, v] of Object.entries(item.major)) {
    score += (v as number) * (weights[k as StatKey] ?? 0);
  }
  for (const a of item.affixes) {
    if (a.key === 'cdr') score += a.value * 900;
    else if (a.key === 'gold' || a.key === 'exp') score += a.value * 400;
    else score += a.value * 1000;
  }
  return score;
}

// ---------------------------------------------------------------- 运行时

export type EnemyType = 'mob' | 'elite' | 'boss';

export type Enemy = {
  id: number;
  /** 用哪张精灵表，绘制层据此取帧 */
  kind: MonsterKind;
  x: number;
  y: number;
  hp: number;
  max: number;
  def: number;
  type: EnemyType;
  breakT: number;
  burnT: number;
  burnStacks: number;
  burnDps: number;
  bleedT: number;
  bleedDps: number;
  freezeT: number;
  hitT: number;
  atkT: number;
  dead: boolean;
};

export type FloatText = {
  x: number;
  y: number;
  text: string;
  color: string;
  size: number;
  life: number;
  max: number;
  vy: number;
};

export type Particle = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  color: string;
  size: number;
};

/** 掉落物：从怪物身上弹起、漂浮两秒后消失，纯视觉 */
export type LootDrop = {
  x: number;
  y: number;
  vy: number;
  item: Item;
  life: number;
  max: number;
};

export type EnhanceResult =
  | { ok: true }
  | { ok: false; reason: 'empty' | 'gold' | 'stone'; need?: number };

/** 所有「点了应该有反应」的操作统一返回它，UI 才能把失败原因说出来 */
export type ActFail =
  | 'gold'
  | 'soul'
  | 'pages'
  | 'points'
  | 'prereq'
  | 'locked'
  | 'max'
  | 'unknown';
export type ActResult =
  | { ok: true }
  | { ok: false; reason: ActFail; need?: number };

export type Projectile = {
  x: number;
  y: number;
  tx: number;
  ty: number;
  life: number;
  max: number;
  color: string;
};

export type HeroRt = {
  cls: ClassKey;
  hp: number;
  max: number;
  downT: number;
  atkT: number;
  /** >0 表示正在出招，画面切成攻击帧 */
  swingT: number;
  cds: Record<string, number>;
  dodgeReady: boolean;
  buffT: number;
  buffSpd: number;
  regenT: number;
  bigT: number;
};

export type BattleRt = {
  enemies: Enemy[];
  texts: FloatText[];
  particles: Particle[];
  bullets: Projectile[];
  heroes: HeroRt[];
  combo: number;
  comboT: number;
  gcd: number;
  floorT: number;
  wave: number;
  spawnT: number;
  /** 「等级不足」提示的节流计时 */
  capT: number;
  shake: number;
  flash: number;
  /** 闪光颜色：普通升级白光，高品质掉落用品质色 */
  flashTint: string;
  /** 本层随机场景（scenes.ts 的下标），开局随机换一张 */
  scene: number;
  paused: boolean;
  failed: boolean;
  chain: Record<string, number>;
  lastDrop: Item | null;
  dropPulse: number;
  drops: LootDrop[];
  dps: number;
  dpsT: number;
  /** 本层怪物单次攻击力 */
  enemyDamage: number;
  /** 自动再战倒计时（秒） */
  retryIn: number;
  /** 连续失败次数，通关一层清零 */
  failStreak: number;
  /**
   * 换场门闩。只靠 spawnT 挡不住：startFloor 会把 spawnT 归零，
   * 而 enemies 在这 0.4s 空窗里是空数组（every 为 true），
   * 于是每帧都能再触发一次 clearFloor，层数一帧加好几层。
   */
  clearing: boolean;
  /** 成就检查节流计时 */
  achievementT: number;
  /** 当前层词缀（进场随机，重掷才换） */
  mod: FloorModDef;
  /** 词缀对应的层数：同层反复重开不换词缀，换层才重掷 */
  modDepth: number;
  /** 战场事件：灵潮双倍 / 商队路过，left 为剩余秒数 */
  event: { kind: 'surge' | 'merchant'; left: number; total: number } | null;
  /** 下一个事件倒计时 */
  eventCd: number;
  /** 自动采购节流 */
  buyT: number;
  /** 攻击/技能特效，纯表现层，不改数值 */
  fx: Fx[];
  /** 本层伤害构成：普攻 / 技能 / 终结 */
  dmg: Record<string, number>;
};

export type Fx = {
  kind: FxKind;
  x: number;
  y: number;
  life: number;
  max: number;
  size: number;
};

export const CW = 960;
export const CH = 400;
const HERO_X = [300, 210];

export type Snapshot = {
  /**
   * 引擎版本号，每次 emit +1。
   * 项目开了 React Compiler，只依赖 game（稳定引用）的组件会被自动 memo 跳过重渲染，
   * 所以所有面板必须读 snapshot 里的「每次新建」字段，不能直接读 game.meta。
   */
  version: number;
  cls: ClassKey;
  rebirth: number;
  depth: number;
  best: number;
  level: number;
  exp: number;
  expMax: number;
  gold: number;
  soul: number;
  pages: number;
  stones: number;
  cp: number;
  req: number;
  /** 当前等级能到的最深层 */
  depthCap: number;
  /** 天赋：浅拷贝，保证引用每帧都变 */
  talents: Record<string, number>;
  talentTotal: number;
  talentLeft: number;
  skillLv: Record<string, number>;
  skills: Record<ClassKey, (string | null)[]>;
  /** 星级/解锁状态（不是运行时英雄，运行时英雄在 heroes 里） */
  heroMeta: Record<ClassKey, HeroMeta>;
  buildings: Partial<Record<BuildingKey, number>>;
  dungeonDay: string;
  dungeonUsed: Record<string, number>;
  heroes: {
    cls: ClassKey;
    name: string;
    hp: number;
    max: number;
    downT: number;
    star: number;
  }[];
  combo: number;
  failed: boolean;
  paused: boolean;
  speed: number;
  auto: boolean;
  kills: number;
  chain: Record<string, number>;
  lastDrop: Item | null;
  bag: Item[];
  /** 装备快照：每次都是新引用，面板读它才能跟着挂机一起刷新 */
  gear: Record<ClassKey, Partial<Record<SlotKey, Item>>>;
  /** 槽位强化等级快照：强化跟着格子走，换装继承 */
  enh: Record<ClassKey, Partial<Record<SlotKey, number>>>;
  /** 背包容量上限 */
  bagMax: number;
  autoEquip: boolean;
  autoRetry: boolean;
  /** 自动再战倒计时（秒），0 表示不会自动开打 */
  retryIn: number;
  /** 当前连续失败次数 */
  failStreak: number;
  /** 下一层的战斗参数（挂机模式下就是当前刷的那层） */
  nextFloor: {
    depth: number;
    kind: EnemyType;
    count: number;
    hp: number;
    ttk: number;
    damage: number;
    req: number;
  };
  /** 挂机层：0 = 跟随主线；>0 = 固定刷该层 */
  farmDepth: number;
  /** 今日剩余扫荡次数 */
  sweepLeft: number;
  /** 每日任务进度（跨天自动视为 0） */
  daily: {
    id: string;
    name: string;
    target: number;
    cur: number;
    claimed: boolean;
    gold: number;
    stones: number;
    soul: number;
  }[];
  achv: {
    id: string;
    name: string;
    desc: string;
    gold: number;
    stones: number;
    got: boolean;
  }[];
  /** 境界 */
  realm: number;
  realmCap: number;
  /** 真正生效的等级上限（含深度墙），可能低于 realmCap */
  levelCap: number;
  realmNext: { name: string; soul: number; pages: number } | null;
  autoSalvage: number;
  /** 图鉴收集进度 */
  codex: number;
  codexMax: number;
  /** 已收集的图鉴 key（`cls-slot-quality`），面板据此画格子 */
  codexKeys: string[];
  /** 图鉴分档领取状态 */
  codexTiers: {
    quality: number;
    need: number;
    got: number;
    claimed: boolean;
    gold: number;
    stones: number;
    soul: number;
  }[];
  /** 挂机宝箱：待开个数与下一箱进度 */
  chests: number;
  chestProgress: number;
  chestNextIn: number;
  /** 当前层词缀 */
  mod: FloorModDef;
  modCost: number;
  /** 战场事件：灵潮双倍 / 商队 */
  event: { kind: 'surge' | 'merchant'; left: number; total: number } | null;
  /** 远征：进行中或可领取 */
  expedition: {
    hours: number;
    endAt: number;
    depth: number;
    ready: boolean;
    leftMs: number;
  } | null;
  /** 自动采购开关 */
  autoBuy: { enhance: boolean; building: boolean; keep: number };
  /** 战术人格：纯挂机时替你决策的性格 */
  doctrine: DoctrineKey;
  /** 自动整理规则 */
  autoRules: AutoRules;
  /** 时间线：旧 → 新 */
  log: GameLog[];
  /** 已领过的里程碑层数 */
  milestones: number[];
  /** 本层伤害构成 */
  damage: { name: string; value: number; pct: number }[];
  /** 副本次数按本地日期重置，日期由引擎给，避免组件里调 Date 影响渲染纯度 */
  today: string;
};

export class Game {
  meta: Meta;
  rt: BattleRt;
  listeners = new Set<() => void>();
  version = 0;
  /**
   * 已删档标记。页面卸载时 effect 清理会调 save()，
   * 不挡住它的话刚删掉的存档会被立刻写回去，重置看起来「没反应」。
   */
  deleted = false;
  /** 上一帧时间戳（UI 用于算帧率/速度） */
  now = 0;

  constructor(meta: Meta) {
    this.meta = meta;
    invalidateDerive();
    this.rt = this.freshRuntime();
    this.startFloor();
  }

  private freshRuntime(): BattleRt {
    return {
      enemies: [],
      texts: [],
      particles: [],
      bullets: [],
      heroes: [],
      combo: 0,
      comboT: 0,
      gcd: 0,
      floorT: 0,
      wave: 0,
      spawnT: 0,
      shake: 0,
      flash: 0,
      flashTint: '#ffffff',
      scene: 0,
      paused: false,
      failed: false,
      chain: {},
      lastDrop: null,
      dropPulse: 0,
      drops: [],
      dps: 0,
      dpsT: 0,
      enemyDamage: 0,
      retryIn: 0,
      failStreak: 0,
      clearing: false,
      capT: 0,
      fx: [],
      dmg: {},
      achievementT: 0,
      mod: NO_MOD,
      modDepth: 0,
      event: null,
      eventCd: 70 + Math.random() * 50,
      buyT: 0,
    };
  }

  subscribe(fn: () => void) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit() {
    invalidateDerive();
    this.version++;
    for (const fn of this.listeners) fn();
  }

  // ------------------------------------------------------------ 基础动作

  heroClasses(): ClassKey[] {
    return (['warrior', 'mage'] as ClassKey[]).filter(
      (c) => this.meta.heroes[c].unlocked,
    );
  }

  /** 随机一个层词缀；exclude 用于重掷（保证能换一个） */
  private rollMod(exclude?: FloorModDef): FloorModDef {
    const pool = FLOOR_MODS.filter((x) => x.key !== exclude?.key);
    return pool[Math.floor(Math.random() * pool.length)] ?? NO_MOD;
  }

  /** 花金币重掷当前层词缀，想刷「富矿」就得多掏钱 */
  rerollMod(): ActResult {
    const m = this.meta;
    const cost = modRerollCost(m.depth);
    if (m.gold < cost)
      return { ok: false, reason: 'gold', need: cost - m.gold };
    m.gold -= cost;
    this.rt.mod = this.rollMod(this.rt.mod);
    this.rt.modDepth = m.depth;
    this.emit();
    return { ok: true };
  }

  startFloor() {
    const m = this.meta;
    const rt = this.rt;
    rt.enemies = [];
    rt.texts = [];
    rt.particles = [];
    rt.bullets = [];
    rt.drops = [];
    rt.fx = [];
    rt.dmg = {};
    rt.floorT = 0;
    rt.wave = 0;
    rt.spawnT = 0;
    rt.clearing = false;
    rt.failed = false;
    rt.paused = false;
    // 词缀绑层：同一层反复重开保持同一个词缀，只有换层才重掷
    if (rt.modDepth !== m.depth) {
      rt.mod = this.rollMod();
      rt.modDepth = m.depth;
    }
    // 每场战斗换一张场景：先随机、再排掉上一张，连续两层撞同一张会很廉价
    {
      const n = SCENES.length;
      const prev = rt.scene;
      let pick = Math.floor(Math.random() * n);
      if (pick === prev)
        pick = (pick + 1 + Math.floor(Math.random() * (n - 1))) % n;
      rt.scene = pick;
    }
    rt.heroes = this.heroClasses().map((cls, i) => {
      const dv = derive(m, cls);
      return {
        cls,
        hp: dv.hpMax,
        max: dv.hpMax,
        downT: 0,
        atkT: 0.3 + i * 0.15,
        swingT: 0,
        cds: {},
        dodgeReady: true,
        buffT: 0,
        buffSpd: 0,
        regenT: 2,
        bigT: 0,
      };
    });
    this.spawnWave();
  }

  /**
   * 单层战斗参数。刷怪和「下一层预览」共用一份算法，
   * 否则预览里算的和真打起来的不一样，玩家会觉得数字是假的。
   */
  floorStats(d: number) {
    const m = this.meta;
    const isBoss = d % 10 === 0;
    const isElite = !isBoss && d % 5 === 0;
    const cp = teamCp(m);
    const req = cpReq(d);
    // 战力远高于门槛时怪会变脆，但保底 0.45 倍，不会脆到一击清场
    const ratio = Math.min(2.2, Math.max(0.45, (req / Math.max(1, cp)) ** 0.3));
    const dps = teamDps(m);
    // 不用「dps×0.85」保底了：那条保底等于「无论多深都 0.85 秒清一只」，
    // 层数就会一直往上滚、把战力滚成天文数字。现在怪血只认深度阶梯，
    // 战力不够就真的打不动，层数自然停在「战力≈门槛」的地方。
    const hpBase = Math.max(mobHp(d) * ratio, dps * 0.35);
    const mul = isBoss ? 8 : isElite ? 5 : 1;
    const count = isBoss ? 1 : isElite ? 4 : 6;
    const refHp = Math.max(
      ...this.heroClasses().map((c) => derive(m, c).hpMax),
    );
    // 词缀挂在这一层上：预览与实际刷怪读的是同一个 rt.mod
    const mod = this.rt.mod;
    return {
      depth: d,
      kind: (isBoss ? 'boss' : isElite ? 'elite' : 'mob') as EnemyType,
      count,
      hp: hpBase * mul * mod.hp,
      damage: Math.max(mobAtk(d), refHp * 0.012) * mod.atk,
      /** 清空本层预计秒数：玩家最关心的其实是「这层要打多久」 */
      ttk: (hpBase * mul * count * mod.hp) / Math.max(1, dps),
      req,
    };
  }

  private spawnWave() {
    const d = this.meta.depth;
    const rt = this.rt;
    const st = this.floorStats(d);
    rt.wave++;
    const type = st.kind;

    for (let i = 0; i < st.count; i++) {
      const hp = st.hp;
      rt.enemies.push({
        id: Math.floor(Math.random() * 1e9),
        kind:
          st.kind === 'boss'
            ? 'skeleton'
            : st.kind === 'elite'
              ? 'ghost'
              : i % 2 === 0
                ? 'bat'
                : 'frog',
        x: CW - 120 - (i % 4) * 120 - Math.random() * 40,
        y: 200 + ((i % 3) - 1) * 62 + Math.random() * 20,
        hp,
        max: hp,
        def: mobDef(d),
        type,
        breakT: 0,
        burnT: 0,
        burnStacks: 0,
        burnDps: 0,
        bleedT: 0,
        bleedDps: 0,
        freezeT: 0,
        hitT: 0,
        atkT: 1.2 + Math.random(),
        dead: false,
      });
    }
    rt.enemyDamage = st.damage;
  }

  // ------------------------------------------------------------ 主循环

  tick(dtRaw: number) {
    const rt = this.rt;
    // 倒地后仍要推进「自动再战」倒计时（此时 rt.failed 为真，下面会早退）
    if (rt.failed) {
      if (rt.retryIn > 0) {
        rt.retryIn = Math.max(0, rt.retryIn - dtRaw);
        if (rt.retryIn === 0) this.retry(true);
      }
      return;
    }
    if (rt.paused) return;
    const speed = this.meta.speed;
    const dt = Math.min(0.05, dtRaw) * speed;

    rt.floorT += dt;
    rt.gcd = Math.max(0, rt.gcd - dt);
    for (const d of rt.drops) {
      d.life -= dt;
      d.y += d.vy * dt;
      d.vy += 150 * dt;
    }
    if (rt.drops.length) rt.drops = rt.drops.filter((d) => d.life > 0);
    rt.shake = Math.max(0, rt.shake - dt * 30);
    rt.capT = Math.max(0, rt.capT - dt);
    rt.flash = Math.max(0, rt.flash - dt * 2.6);
    rt.dropPulse = Math.max(0, rt.dropPulse - dt);
    if (rt.comboT > 0) {
      rt.comboT -= dt;
      if (rt.comboT <= 0) rt.combo = 0;
    }

    this.tickStatuses(dt);
    this.tickHeroes(dt);
    this.tickEnemies(dt);
    this.tickTexts(dt);
    this.tickParticles(dt);
    this.tickBullets(dt);

    if (this.rt.achievementT > 0) {
      this.rt.achievementT -= dt;
    } else {
      this.rt.achievementT = 2;
      this.checkAchievements();
    }

    this.tickIdle(dtRaw, dt);

    if (rt.enemies.every((e) => e.dead) && rt.spawnT <= 0) {
      this.clearFloor();
    }
  }

  /**
   * 挂机副系统：宝箱、战场事件、自动采购。
   * 宝箱按真实秒累积（不受 2×/3× 加速影响），事件用游戏时间推进。
   */
  private tickIdle(dtRaw: number, dt: number) {
    const m = this.meta;
    const rt = this.rt;

    // 挂机宝箱：攒满 6 个就停，逼你回来开
    if (m.chests < CHEST_MAX) {
      m.chestAcc += dtRaw;
      if (m.chestAcc >= CHEST_SECONDS) {
        m.chestAcc -= CHEST_SECONDS;
        m.chests = Math.min(CHEST_MAX, m.chests + 1);
        this.floatAt(CW / 2, 120, '挂机宝箱 +1', '#ffc857', 18, true);
        this.flashScreen(0.22, '#ffc857');
      }
    }

    // 战场事件：灵潮（双倍收益）或商队（点一下领金币）
    if (rt.event) {
      rt.event.left -= dt;
      if (rt.event.left <= 0) {
        rt.event = null;
        rt.eventCd = 55 + Math.random() * 45;
      }
    } else {
      rt.eventCd -= dt;
      if (rt.eventCd <= 0) {
        const surge = Math.random() < 0.65;
        rt.event = surge
          ? { kind: 'surge', left: 18, total: 18 }
          : { kind: 'merchant', left: 12, total: 12 };
        this.floatAt(
          CW / 2,
          108,
          surge ? '裂隙涌动 · 收益翻倍' : '流浪商队路过',
          surge ? '#c9a3ff' : '#7fd6a3',
          17,
          true,
        );
      }
    }

    // 自动采购：4 秒一轮，先强化再盖楼
    rt.buyT -= dtRaw;
    if (rt.buyT <= 0) {
      rt.buyT = 4;
      this.autoSpend();
    }
  }

  /** 自动花金币：强化优先（战力提升最直接），强不动了再挑最便宜的楼 */
  private autoSpend() {
    const m = this.meta;
    const cfg = m.autoBuy;
    if (!cfg.enhance && !cfg.building) return;
    if (cfg.enhance && m.gold > cfg.keep) {
      const r = this.enhanceAll();
      if (r.levels > 0) return;
    }
    if (!cfg.building) return;
    let best: BuildingKey | null = null;
    let bestCost = Infinity;
    for (const b of BUILDINGS) {
      if (m.level < b.unlock) continue;
      const lv = m.buildings[b.key] ?? 0;
      if (lv >= BUILDING_MAX) continue;
      const cost = buildingCost(lv + 1);
      if (cost <= m.gold - cfg.keep && cost < bestCost) {
        best = b.key;
        bestCost = cost;
      }
    }
    if (best) this.upgradeBuilding(best);
  }

  setAutoBuy(patch: Partial<Meta['autoBuy']>) {
    Object.assign(this.meta.autoBuy, patch);
    this.emit();
  }

  /** 记一条时间线。挂机游戏的价值有一半在这里：回来读的是「发生了什么」 */
  private logEvent(kind: LogKind, text: string) {
    const m = this.meta;
    m.log.push({ at: Date.now(), kind, text });
    if (m.log.length > 60) m.log.splice(0, m.log.length - 60);
  }

  setDoctrine(key: DoctrineKey) {
    const m = this.meta;
    if (m.doctrine === key) return;
    m.doctrine = key;
    // 人格带攻击倍率，派生属性是按 epoch 缓存的，不作废会一直显示旧人格的战力
    invalidateDerive();
    this.logEvent('event', `战术人格切换为「${doctrineByKey(key).name}」`);
    this.emit();
  }

  setAutoRules(patch: Partial<AutoRules>) {
    Object.assign(this.meta.autoRules, patch);
    // 改完立刻整理一次，玩家能马上看到结果，而不是等下一次掉落
    this.trimBag();
    this.emit();
  }

  /** 开宝箱：一个或全开，奖励按当前层缩放 */
  openChests(all = false): {
    ok: boolean;
    count: number;
    gold: number;
    stones: number;
    soul: number;
    items: number;
  } {
    const m = this.meta;
    const n = all ? m.chests : Math.min(1, m.chests);
    if (n <= 0)
      return { ok: false, count: 0, gold: 0, stones: 0, soul: 0, items: 0 };
    m.chests -= n;
    const d = m.depth;
    let gold = 0;
    let stones = 0;
    let soul = 0;
    let items = 0;
    for (let i = 0; i < n; i++) {
      gold += Math.round(killGold(d) * 55 * (1 + Math.random() * 0.4));
      stones += 2 + Math.floor(d / 12);
      if (Math.random() < 0.3) soul += 1 + Math.floor(d / 40);
      if (Math.random() < 0.25) {
        this.pickup(makeItem(m, m.cls, d), CW / 2, 160);
        items += 1;
      }
    }
    m.gold += gold;
    m.stones += stones;
    m.soul += soul;
    this.flashScreen(0.4, '#ffc857');
    this.emit();
    return { ok: true, count: n, gold, stones, soul, items };
  }

  /** 商队：点一下领金币，领完立刻进入下一个冷却 */
  claimMerchant(): { ok: boolean; gold: number } {
    const rt = this.rt;
    if (!rt.event || rt.event.kind !== 'merchant')
      return { ok: false, gold: 0 };
    const gold = Math.round(killGold(this.meta.depth) * 90);
    this.meta.gold += gold;
    rt.event = null;
    rt.eventCd = 60 + Math.random() * 40;
    this.floatAt(CW / 2, 120, `商队 +${gold}`, '#7fd6a3', 18, true);
    this.emit();
    return { ok: true, gold };
  }

  /** 远征：派出去 N 小时，按出发时的层数结算 */
  startExpedition(hours: number): ActResult {
    const m = this.meta;
    if (m.expedition) return { ok: false, reason: 'locked' };
    if (!EXPEDITIONS.some((e) => e.hours === hours))
      return { ok: false, reason: 'unknown' };
    m.expedition = {
      endAt: Date.now() + hours * 3600_000,
      hours,
      depth: m.depth,
    };
    this.emit();
    return { ok: true };
  }

  collectExpedition(): {
    ok: boolean;
    gold: number;
    soul: number;
    items: number;
  } {
    const m = this.meta;
    const ex = m.expedition;
    if (!ex) return { ok: false, gold: 0, soul: 0, items: 0 };
    if (Date.now() < ex.endAt) return { ok: false, gold: 0, soul: 0, items: 0 };
    const def = EXPEDITIONS.find((e) => e.hours === ex.hours) ?? EXPEDITIONS[0];
    const gold = Math.round(killGold(ex.depth) * 30 * 60 * ex.hours * 0.8);
    const soul = def.soul;
    // 远征捎回一件装备，层数取出发时的深度
    this.pickup(makeItem(m, m.cls, ex.depth), CW / 2, 160);
    m.gold += gold;
    m.soul += soul;
    m.expedition = null;
    this.emit();
    return { ok: true, gold, soul, items: 1 };
  }

  /** 图鉴集齐一档领奖（每档 12 格：2 职业 × 6 部位） */
  claimCodex(quality: number): ActResult {
    const m = this.meta;
    const tier = CODEX_TIERS.find((t) => t.quality === quality);
    if (!tier) return { ok: false, reason: 'unknown' };
    if (m.codexClaimed.includes(quality)) return { ok: false, reason: 'max' };
    const got = m.codex.filter((k) => k.endsWith(`-${quality}`)).length;
    if (got < tier.need)
      return { ok: false, reason: 'prereq', need: tier.need - got };
    m.codexClaimed.push(quality);
    m.gold += tier.gold;
    m.stones += tier.stones;
    m.soul += tier.soul;
    this.flashScreen(0.3, '#c9a3ff');
    this.emit();
    return { ok: true };
  }

  private tickStatuses(dt: number) {
    for (const e of this.rt.enemies) {
      if (e.dead) continue;
      e.hitT = Math.max(0, e.hitT - dt);
      if (e.breakT > 0) e.breakT -= dt;
      if (e.freezeT > 0) e.freezeT -= dt;
      if (e.burnT > 0) {
        e.burnT -= dt;
        e.hp -= e.burnDps * dt;
        if (e.hp <= 0) this.killEnemy(e);
      }
      if (e.bleedT > 0) {
        e.bleedT -= dt;
        e.hp -= e.bleedDps * dt;
        if (e.hp <= 0) this.killEnemy(e);
      }
    }
  }

  private tickHeroes(dt: number) {
    const m = this.meta;
    for (const h of this.rt.heroes) {
      const dv = derive(m, h.cls);
      h.max = dv.hpMax;

      if (h.downT > 0) {
        h.downT -= dt;
        if (h.downT <= 0) h.hp = h.max * 0.3;
        continue;
      }

      // 再生
      h.regenT -= dt;
      if (h.regenT <= 0) {
        h.regenT = 2;
        if (dv.regen > 0) h.hp = Math.min(h.max, h.hp + h.max * dv.regen * 3);
      }

      h.buffT = Math.max(0, h.buffT - dt);
      const spd = dv.spd * (1 + (h.buffT > 0 ? h.buffSpd : 0));

      // 普通攻击
      h.atkT -= dt;
      h.swingT = Math.max(0, h.swingT - dt);
      if (h.atkT <= 0 && spd > 0) {
        h.atkT = 1 / spd;
        h.swingT = Math.min(0.34, 1 / spd);
        // 战士普攻带横扫（最多 2 个，单体 75%），法师单体满额——这让开局清场不至于太慢
        const targets = this.nearestEnemies(h.cls, h.cls === 'warrior' ? 2 : 1);
        for (const t of targets) {
          this.heroHit(
            h.cls,
            t,
            dv.atk * (targets.length > 1 ? 0.75 : 1),
            false,
            'atk',
          );
        }
        const first = targets[0];
        if (first) {
          if (h.cls === 'warrior')
            this.spawnFx('slash', first.x, first.y, 150, 0.26);
          else this.spawnFx('bolt', first.x, first.y, 110, 0.3);
        }
      }

      // 技能：自动释放，全局 GCD 0.2s
      for (const id of m.skills[h.cls]) {
        if (!id) continue;
        const def = SKILLS.find((s) => s.id === id);
        if (!def) continue;
        const cd = this.skillCd(h.cls, def);
        const left = h.cds[id] ?? 0;
        if (left > 0) {
          h.cds[id] = left - dt;
          continue;
        }
        if (this.rt.gcd > 0) continue;
        const ok = this.castSkill(h, def, dv);
        if (ok) {
          h.cds[id] = cd;
          this.rt.gcd = 0.2;
          break;
        }
      }

      // 天赋大节点
      if (bigNode(m, 'S6') && h.cls === 'warrior') {
        h.bigT -= dt;
        if (h.bigT <= 0) {
          h.bigT = 5;
          const target = this.nearestEnemy('warrior');
          if (target) this.heroHit('warrior', target, dv.atk * 4, false, 'big');
        }
      }
      if (bigNode(m, 'A6')) {
        h.bigT = h.bigT <= 0 ? 8 : h.bigT - dt;
        if (h.bigT <= 0) {
          h.bigT = 8;
          h.dodgeReady = true;
        }
      }
    }
  }

  private tickEnemies(dt: number) {
    const rt = this.rt;
    const damage = rt.enemyDamage ?? 10;
    // 只有最靠前的两个怪能打到人（前排顶住），不然 6 只一起动手必死
    const front = rt.enemies
      .filter((e) => !e.dead && e.hp > 0)
      .sort((a, b) => a.x - b.x)
      .slice(0, 2)
      .map((e) => e.id);
    for (const e of rt.enemies) {
      if (e.dead || e.freezeT > 0) continue;
      if (!front.includes(e.id)) continue;
      e.atkT -= dt;
      if (e.atkT <= 0) {
        e.atkT = e.type === 'boss' ? 1.6 : 1.5;
        const targets = rt.heroes.filter((h) => h.downT <= 0);
        if (!targets.length) continue;
        // 战士承受 80%，法师 20%；单人期 100%
        let target = targets[0];
        if (targets.length > 1) {
          target = Math.random() < 0.8 ? targets[0] : targets[1];
        }
        this.enemyHit(
          target,
          damage * (e.type === 'boss' ? 1.8 : e.type === 'elite' ? 1.3 : 1),
        );
      }
    }
  }

  private enemyHit(target: HeroRt, raw: number) {
    const m = this.meta;
    const dv = derive(m, target.cls);
    if (Math.random() < dv.dodge) {
      this.float(target, '闪避', '#8aa0b8', 16);
      return;
    }
    let dmg = raw * (1 - dv.reduce);
    dmg = Math.max(1, dmg);
    target.hp -= dmg;

    if (target.hp <= 0) {
      const undying = bigNode(m, 'V6');
      if (undying && Math.random() < 0.5) {
        target.hp = target.max * 0.3;
        this.float(target, '不屈', '#7fd4a3', 18);
      } else {
        target.hp = 0;
        target.downT = 30;
        this.float(target, '倒地', '#d9484c', 20);
        this.shake(6);
        if (this.rt.heroes.every((h) => h.hp <= 0)) this.failFloor();
      }
    }
  }

  private failFloor() {
    const m = this.meta;
    const rt = this.rt;
    rt.failed = true;
    rt.paused = true;
    rt.combo = 0;
    rt.failStreak += 1;
    const before = m.depth;
    const doc = doctrineByKey(m.doctrine);
    // 人格决定「退不退、退几层」：孤狼宁可在原地磨，拾荒一碰壁就撤
    let retreat = rt.failStreak >= doc.patience ? doc.retreat : 0;
    // 连输 3 次说明这层真的打不动了。纯挂机玩家不在场，「停手等他来点」
    // 等于八小时只打了三架——所以这里改成按战力反推一个打得过的层，继续刷。
    const hardDrop = rt.failStreak >= AUTO_DROP_STREAK;
    if (hardDrop) {
      const cp = teamCp(m);
      // 留余量：刚好等于门槛的层会「赢一层又死回来」来回锯，
      // 多留 15% 才能一次退到真打得动的地方
      const margin =
        doc.key === 'wolf' ? 1.05 : doc.key === 'scavenger' ? 1.25 : 1.15;
      let safe = m.depth;
      while (safe > 1 && cp < cpReq(safe) * margin) safe -= 1;
      retreat = Math.max(retreat, m.depth - safe, 1);
    }
    // 已通关的 10 层检查点不倒退：卡关时只在你冲不过去的那一层反复尝试，
    // 而不是每次死都往回掉 3 层，让人感觉「明明打过了又退回去」。
    // 但自动降级要越过检查点，否则永远退不到打得过的层。
    const gate = Math.floor(m.best / 10) * 10;
    const floor0 =
      retreat > 0
        ? Math.max(1, hardDrop ? 1 : gate, m.depth - retreat)
        : m.depth;
    m.depth = Math.min(m.depth, floor0);
    // 自动再战：只要开着就一直重来（降级后打的是打得过的层，不会空转）
    rt.retryIn = m.autoRetry ? AUTO_RETRY_DELAY : 0;
    this.shake(14);
    // 只在换层或本轮首次倒地时记一条：挂机时会连续死，全记会刷屏
    if (m.depth !== before || rt.failStreak === 1) {
      this.logEvent(
        'fail',
        m.depth !== before
          ? `第 ${before} 层被击退，退回 ${m.depth} 层`
          : `第 ${m.depth} 层倒地，原地再来`,
      );
    }
    this.emit();
  }

  /** auto=true 表示由倒计时触发：保留连续失败计数，手点则清零 */
  retry(auto = false) {
    const rt = this.rt;
    if (!auto) rt.failStreak = 0;
    rt.retryIn = 0;
    rt.failed = false;
    rt.paused = false;
    this.startFloor();
    this.emit();
  }

  setAutoRetry(on: boolean) {
    this.meta.autoRetry = on;
    if (!on) this.rt.retryIn = 0;
    this.emit();
  }

  private clearFloor() {
    const m = this.meta;
    const rt = this.rt;
    if (rt.clearing) return;
    rt.clearing = true;
    rt.spawnT = 0.45;
    if (m.farmDepth > 0) {
      // 挂机刷层：原地重开，不推进（刷装备/刷材料）
      m.depth = m.farmDepth;
      rt.failStreak = 0;
      this.emit();
      window.setTimeout(() => {
        if (this.rt.failed) {
          this.rt.clearing = false;
          return;
        }
        this.startFloor();
      }, 300 / m.speed);
      return;
    }
    // 等级不够就卡在当前层原地刷：想更深只能升级，想升级只能刷这层
    if (m.depth >= depthCap(m.level)) {
      if (rt.capT <= 0) {
        rt.capT = 8;
        this.floatAt(
          CW / 2,
          100,
          `等级不足 · 升到 Lv${m.level + 1} 继续下潜`,
          '#ffc857',
          16,
        );
      }
      rt.failStreak = 0;
      this.emit();
      window.setTimeout(() => {
        if (this.rt.failed) {
          this.rt.clearing = false;
          return;
        }
        this.startFloor();
      }, 300 / m.speed);
      return;
    }
    // 层清空：推进
    m.depth += 1;
    m.best = Math.max(m.best, m.depth);
    this.questTick('floor');
    for (const h of rt.heroes) {
      if (h.downT > 0) continue;
      const bonus = m.depth % 5 === 0 ? 0.2 : 0.08;
      h.hp = Math.min(h.max, h.hp + h.max * bonus);
    }
    rt.failStreak = 0;
    if (m.depth % 10 === 0) {
      this.flashScreen(0.6, '#c9a3ff');
      this.floatAt(CW / 2, 90, `裂隙之门 · 第 ${m.depth} 层`, '#c9a3ff', 22);
      this.grantMilestone(m.depth);
    }
    this.emit();
    window.setTimeout(() => {
      if (this.rt.failed) {
        this.rt.clearing = false;
        return;
      }
      this.startFloor();
    }, 400 / m.speed);
  }

  /** 每 10 层首通大奖：资源 + 一件比本层略好的装备 */
  private grantMilestone(depth: number) {
    const m = this.meta;
    if (m.milestones.includes(depth)) return;
    m.milestones.push(depth);
    const gold = Math.round(killGold(depth) * 120);
    const stones = 5 + Math.floor(depth / 10) * 2;
    const soul = 2 + Math.floor(depth / 20);
    m.gold += gold;
    m.stones += stones;
    m.soul += soul;
    this.pickup(makeItem(m, m.cls, depth + 3), CW / 2, 150);
    this.floatAt(
      CW / 2,
      130,
      `里程碑 +${gold} 金 · +${stones} 石`,
      '#ffc857',
      16,
      true,
    );
    this.flashScreen(0.5, '#ffc857');
    this.logEvent('mile', `首通第 ${depth} 层，里程碑 +${gold} 金`);
  }

  // ------------------------------------------------------------ 伤害

  private nearestEnemies(cls: ClassKey, n: number): Enemy[] {
    const alive = this.rt.enemies.filter((e) => !e.dead && e.hp > 0);
    if (!alive.length) return [];
    if (cls === 'warrior') return alive.sort((a, b) => a.x - b.x).slice(0, n);
    return alive.sort((a, b) => a.hp - b.hp).slice(0, n);
  }

  private nearestEnemy(cls: ClassKey): Enemy | null {
    const alive = this.rt.enemies.filter((e) => !e.dead && e.hp > 0);
    if (!alive.length) return null;
    // 战士打最近（最靠左），法师打血最少
    if (cls === 'warrior') return alive.sort((a, b) => a.x - b.x)[0];
    return alive.sort((a, b) => a.hp - b.hp)[0];
  }

  private heroHit(
    cls: ClassKey,
    target: Enemy,
    atk: number,
    isSkill: boolean,
    kind: 'atk' | 'skill' | 'big',
  ) {
    const m = this.meta;
    const dv = derive(m, cls);
    const d = m.depth;
    const defE =
      target.def * (1 - dv.defIgnore) * (target.breakT > 0 ? 0.75 : 1);
    const magic = cls === 'mage';
    const pen = magic ? 0.3 : 0;
    const eff = magic
      ? (defE * (1 - pen)) / (defE * (1 - pen) + 800 + 40 * d)
      : defE / (defE + 800 + 40 * d);
    const crit = Math.random() < dv.cr;
    const critMul = crit ? dv.cdmg : 1;
    const skillMul = isSkill ? dv.skillMult : 1;
    let dmg = Math.max(1, atk * (1 - eff) * critMul * skillMul);
    const bucket = kind === 'atk' ? '普攻' : kind === 'big' ? '终结' : '技能';
    this.rt.dmg[bucket] = (this.rt.dmg[bucket] ?? 0) + dmg;
    target.hp -= dmg;
    target.hitT = 0.12;
    this.rt.combo++;
    this.rt.comboT = 3;

    const color = crit ? '#FFD34E' : kind === 'skill' ? '#c9a3ff' : '#ffffff';
    this.floatAt(
      target.x,
      target.y - 26,
      `${Math.round(dmg)}`,
      color,
      crit ? 26 : 18,
      crit,
    );

    if (crit && bigNode(m, 'L6') && Math.random() < 0.2) {
      target.hp -= dmg;
      this.floatAt(target.x, target.y - 52, '命运', '#ffb454', 16);
    }

    if (kind === 'skill' || kind === 'big') this.chainCheck(cls, target);

    if (target.hp <= 0) this.killEnemy(target);
  }

  private chainCheck(cls: ClassKey, target: Enemy) {
    const rt = this.rt;
    // 碎骨：破防状态下法师技能 +60%
    if (cls === 'mage' && target.breakT > 0) {
      rt.chain['碎骨'] = (rt.chain['碎骨'] ?? 0) + 1;
      this.floatAt(target.x + 20, target.y - 40, '连携·碎骨', '#9fd9ff', 15);
      target.hp -= target.max * 0.02;
    }
    // 霜封：冻结状态下战士技能 +30% 暴击（这里表现为额外伤害）
    if (cls === 'warrior' && target.freezeT > 0) {
      rt.chain['霜封'] = (rt.chain['霜封'] ?? 0) + 1;
      target.hp -= target.max * 0.02;
      this.floatAt(target.x + 20, target.y - 40, '连携·霜封', '#a8e6ff', 15);
    }
    // 焚天：燃烧状态下战士裂地扩散
    if (cls === 'warrior' && target.burnT > 0 && (rt.chain['焚天'] ?? 0) >= 0) {
      rt.chain['焚天'] = (rt.chain['焚天'] ?? 0) + 1;
      target.burnT += 2;
    }
    if (target.hp <= 0) this.killEnemy(target);
  }

  private castSkill(h: HeroRt, def: SkillDef, dv: Derived): boolean {
    const rt = this.rt;
    const m = this.meta;
    const alive = rt.enemies.filter((e) => !e.dead && e.hp > 0);
    if (!alive.length && def.kind !== 'buff') return false;

    // 保命优先：血量 <35% 且是影步
    if (def.id === 'yingbu') {
      if (h.hp / h.max > 0.35) return false;
      h.buffT = def.buff!.dur;
      h.buffSpd = def.buff!.spd;
      h.dodgeReady = true;
      this.floatAt(HERO_X[rt.heroes.indexOf(h)], 250, '影步', '#8ae6c3', 18);
      this.emit();
      return true;
    }

    const lv = m.skillLv[def.id] ?? 1;
    const mult = def.mult * (1 + 0.09 * (lv - 1)) * dv.skillMult;
    const atk = dv.atk;

    if (def.kind === 'buff') return false;

    if (def.kind === 'single') {
      const target = this.nearestEnemy(h.cls);
      if (!target) return false;
      this.bullet(h, target);
      h.swingT = 0.5;
      let extra = 1;
      if (def.id === 'duanyue') {
        extra += (1 - h.hp / h.max) * 4;
        target.bleedT = 3;
        target.bleedDps = dv.atk * 0.6;
      }
      this.heroHit(h.cls, target, atk * mult * extra, true, 'skill');
      this.spawnFx(this.skillFx(def), target.x, target.y, 190, 0.5);
      if (def.id === 'duanyue') this.addParticles(target, '#d9484c', 10);
      return true;
    }

    // AOE：命中同层全部（≤6）
    const targets = alive.slice(0, 6);
    h.swingT = 0.55;
    for (const t of targets) {
      this.bullet(h, t);
      this.heroHit(h.cls, t, atk * mult * 0.82, true, 'skill');
      this.applyStatus(def, t, dv);
      if (t.hp <= 0) this.killEnemy(t);
    }
    const fxAt = targets[Math.floor(targets.length / 2)] ?? {
      x: CW / 2,
      y: 200,
    };
    this.spawnFx(this.skillFx(def), fxAt.x, fxAt.y, 260, 0.55);
    this.addParticles(
      targets[0] ?? { x: CW / 2, y: 200 },
      def.cls === 'mage' ? '#c9a3ff' : '#ffd9a0',
      12,
    );
    this.shake(2.5);

    if (def.rain) {
      rt.chain['星陨'] = 1;
      const start = performance.now();
      const loop = () => {
        if (!rt.chain['星陨'] || rt.failed) return;
        if (performance.now() - start > def.rain!.dur * 1000) {
          rt.chain['星陨'] = 0;
          return;
        }
        for (const t of rt.enemies.filter((e) => !e.dead)) {
          this.heroHit(
            h.cls,
            t,
            atk * def.rain!.mult * (1 + 0.09 * (lv - 1)),
            true,
            'skill',
          );
        }
        window.setTimeout(loop, def.rain!.interval * 1000);
      };
      window.setTimeout(loop, def.rain!.interval * 1000);
    }
    return true;
  }

  private skillFx(def: SkillDef): FxKind {
    const n = def.name;
    if (def.cls === 'warrior')
      return n.includes('斩') || n.includes('岳') ? 'slashFire' : 'slash';
    if (n.includes('火') || n.includes('陨')) return 'fire';
    if (n.includes('雷') || n.includes('冰') || n.includes('锁'))
      return 'lightning';
    return 'bolt';
  }

  private applyStatus(def: SkillDef, t: Enemy, dv: Derived) {
    if (!def.status) return;
    if (def.status === 'break') t.breakT = 3;
    if (def.status === 'burn') {
      t.burnT = 3;
      t.burnStacks = Math.min(5, t.burnStacks + 1);
      t.burnDps = dv.atk * 0.5 * t.burnStacks;
    }
    if (def.status === 'freeze') t.freezeT = 1.5;
    if (def.status === 'bleed') {
      t.bleedT = 3;
      t.bleedDps = dv.atk * 0.6;
    }
  }

  private skillCd(cls: ClassKey, def: SkillDef) {
    const dv = derive(this.meta, cls);
    return def.cd / (1 + dv.cdr);
  }

  private bullet(h: HeroRt, e: Enemy) {
    const idx = this.rt.heroes.indexOf(h);
    this.rt.bullets.push({
      x: HERO_X[idx] + 40,
      y: 250,
      tx: e.x,
      ty: e.y,
      life: 0.16,
      max: 0.16,
      color: h.cls === 'mage' ? '#c9a3ff' : '#ffd9a0',
    });
  }

  /** 播一段攻击/技能特效，纯表现，不影响伤害 */
  private spawnFx(kind: FxKind, x: number, y: number, size = 120, dur = 0.35) {
    if (this.rt.fx.length > 40) this.rt.fx.shift();
    this.rt.fx.push({ kind, x, y, life: dur, max: dur, size });
  }

  private killEnemy(e: Enemy) {
    if (e.dead) return;
    e.dead = true;
    const m = this.meta;
    const d = m.depth;
    const dual = this.heroClasses().length > 1;
    const dvW = derive(m, 'warrior');
    /** 灵潮事件期间收益翻倍 */
    const surge = this.rt.event?.kind === 'surge' ? 2 : 1;

    const gold =
      killGold(d) * (dual ? 1.25 : 1) * dvW.goldMult * this.rt.mod.gold * surge;
    const exp = killExp(d) * dvW.expMult * this.rt.mod.exp * surge;
    m.gold += gold;
    m.kills += 1;
    this.questTick('kill');
    this.gainExp(exp);

    if (e.type === 'elite') {
      if (Math.random() < (dual ? 0.16 : 0.08)) m.soul += 1;
      if (Math.random() < 0.03) m.pages += 1;
      m.stones += 1 + Math.floor(Math.random() * 2);
    }
    if (e.type === 'boss') {
      m.soul += dual ? 6 : 3;
      m.pages += 1 + Math.floor(Math.random() * 2);
      m.stones += 3;
      this.flashScreen(0.5, '#d9484c');
      this.shake(8);
    }

    // 装备掉落：先进包，再由「自动装备」挑走更好的那件
    const dropChance = e.type === 'boss' ? 1 : e.type === 'elite' ? 0.5 : 0.14;
    const lucky = 1 + talentSum(m, 'dropWeight');
    if (Math.random() < dropChance * lucky * this.rt.mod.drop * surge) {
      const cls: ClassKey = dual
        ? Math.random() < 0.5
          ? 'warrior'
          : 'mage'
        : m.cls;
      this.pickup(makeItem(m, cls, d), e.x, e.y);
    }

    this.floatAt(e.x, e.y - 44, `+${Math.round(gold)}`, '#ffc857', 15);
    this.addParticles(e, '#ffd9a0', e.type === 'boss' ? 26 : 8);
    this.emit();
  }

  /** 在背包或已装备部位里找一件 */
  findItem(id: string): Item | null {
    const m = this.meta;
    const inBag = m.bag.find((x) => x.id === id);
    if (inBag) return inBag;
    for (const c of this.heroClasses()) {
      for (const slot of Object.keys(m.gear[c]) as SlotKey[]) {
        const it = m.gear[c][slot];
        if (it?.id === id) return it;
      }
    }
    return null;
  }

  /** 重铸：只洗词缀，主属性与强化等级保留 */
  reroll(itemId: string): ActResult {
    const m = this.meta;
    const item = this.findItem(itemId);
    if (!item) return { ok: false, reason: 'unknown' };
    // 白装没有词缀，洗了也是空数组，直接拒绝免得白花钱
    if (QUALITY_AFFIX[item.quality] === 0)
      return { ok: false, reason: 'prereq' };
    const cost = rerollCost(item);
    if (m.gold < cost.gold)
      return { ok: false, reason: 'gold', need: cost.gold - m.gold };
    if (m.soul < cost.soul)
      return { ok: false, reason: 'soul', need: cost.soul - m.soul };
    m.gold -= cost.gold;
    m.soul -= cost.soul;
    const count = QUALITY_AFFIX[item.quality];
    item.affixes = [];
    for (let i = 0; i < count; i++) {
      const pool = AFFIX_POOL[Math.floor(rnd() * AFFIX_POOL.length)];
      item.affixes.push({
        key: pool.key,
        value: pool.min + rnd() * (pool.max - pool.min),
      });
    }
    item.rerolls = (item.rerolls ?? 0) + 1;
    this.emit();
    return { ok: true };
  }

  /** 拾取：先判能不能直接穿上，再决定入包 / 顶掉低价值 / 自己进熔炉 */
  private pickup(item: Item, x: number, y: number) {
    const m = this.meta;
    // 图鉴：见过的「职业-部位-品质」算一种，收集度给永久小加成
    const key = `${item.cls}-${item.slot}-${item.quality}`;
    if (!m.codex.includes(key)) m.codex.push(key);
    // 自动分解：阈值以下直接熔成资源，不占背包、不打断视觉
    if (m.autoSalvage >= 0 && item.quality <= m.autoSalvage) {
      this.meltItem(item);
      return;
    }

    // 自动整理：纯挂机玩家回来不该还要一件件点「锁定 / 分解」。
    // 先上锁（高品质），再判断值不值得占格（明显不如同部位最好的那件就熔）。
    const rules = m.autoRules;
    if (rules.lockQuality < 6 && item.quality >= rules.lockQuality) {
      item.lock = true;
    }
    if (!item.lock && rules.meltBelow > 0) {
      const cur = m.gear[item.cls][item.slot];
      let bestScore = cur ? gearScore(cur, item.cls) : 0;
      for (const b of m.bag) {
        if (b.cls === item.cls && b.slot === item.slot) {
          bestScore = Math.max(bestScore, gearScore(b, b.cls));
        }
      }
      if (
        bestScore > 0 &&
        gearScore(item, item.cls) < bestScore * rules.meltBelow
      ) {
        this.meltItem(item);
        return;
      }
    }

    // 自动装备：比身上强就直接穿（强化等级本来就在格子上，穿上即继承）
    const worn = m.autoEquip && this.wear(item, true);
    if (!worn) {
      // 包满 300：新装备必须打赢包内评分垫底的那件才配留下，
      // 否则它自己就是低价值，直接熔炼不占格
      if (m.bag.length >= BAG_MAX) {
        // 只在未加锁的里面找垫底；全锁说明玩家不想让任何一件被顶掉
        let worst = -1;
        for (let i = 0; i < m.bag.length; i++) {
          if (m.bag[i].lock) continue;
          if (
            worst < 0 ||
            gearScore(m.bag[i], m.bag[i].cls) <
              gearScore(m.bag[worst], m.bag[worst].cls)
          )
            worst = i;
        }
        if (worst < 0) {
          this.meltItem(item);
          this.floatAt(x, y - 66, '背包已满 · 全锁', '#9aa4b2', 12);
          return;
        }
        if (
          gearScore(item, item.cls) <= gearScore(m.bag[worst], m.bag[worst].cls)
        ) {
          const gain = salvageGold(item);
          this.meltItem(item);
          this.floatAt(x, y - 66, `已熔 +${Math.round(gain)}`, '#9aa4b2', 12);
          return;
        }
        this.meltItem(m.bag.splice(worst, 1)[0]);
      }
      m.bag.unshift(item);
      // 每次入包都过一遍整理规则：同部位只留最优的 N 件。
      // 只在换装时整理的话，从不换装的玩家包里会一直堆同类垃圾。
      this.trimBag();
    } else {
      // 换下来的旧装回包可能把包顶满
      this.trimBag();
    }

    this.rt.lastDrop = item;
    this.rt.dropPulse = 1.2;
    // 紫(铭纹)及以上才值得打断视觉：品质色闪光 + 炸开的粒子 + 品质名飞字
    const q = item.quality;
    const color = QUALITY_COLORS[q];
    const life = q >= 3 ? 3.4 : q === 2 ? 2.8 : 2.2;
    this.rt.drops.push({ x, y: y - 20, vy: -70, item, life, max: life });
    if (q >= 2) {
      this.flashScreen(q >= 3 ? 0.62 : 0.32, color);
      this.addParticles({ x, y: y - 20 }, color, q >= 3 ? 26 : 14);
      this.floatAt(
        x,
        y - 66,
        q >= 3 ? `${QUALITY_NAMES[q]}！` : QUALITY_NAMES[q],
        color,
        q >= 3 ? 20 : 15,
        q >= 3,
      );
      if (q >= 3) this.shake(6);
      if (q >= 3) {
        const slotName =
          SLOTS[item.cls].find((s) => s.key === item.slot)?.name ?? '';
        this.logEvent('drop', `拾得 ${QUALITY_NAMES[q]} · ${slotName}`);
      }
    }
  }

  /** 熔炼一件：金币 + 强化石，计入每日分解任务 */
  private meltItem(item: Item) {
    const m = this.meta;
    m.gold += salvageGold(item);
    m.stones += item.quality >= 2 ? item.quality - 1 : 0;
    this.questTick('salvage');
  }

  /** 包超上限时把评分最低的熔掉，保证包里永远是价值最高的那 300 件（已加锁的不动） */
  private trimBag() {
    const m = this.meta;
    // 同部位只留评分最高的 N 件（未锁的）。纯挂机玩家包会被同类垃圾塞满，
    // 按部位收敛比按总量淘汰更符合「我要的不是数量，是那件最好的」。
    const keep = m.autoRules.keepBest;
    if (keep > 0 && m.bag.length > keep) {
      const groups = new Map<string, Item[]>();
      for (const it of m.bag) {
        if (it.lock) continue;
        const k = `${it.cls}-${it.slot}`;
        const list = groups.get(k);
        if (list) list.push(it);
        else groups.set(k, [it]);
      }
      for (const list of groups.values()) {
        if (list.length <= keep) continue;
        list.sort((a, b) => gearScore(b, b.cls) - gearScore(a, a.cls));
        for (const junk of list.slice(keep)) {
          const i = m.bag.indexOf(junk);
          if (i >= 0) this.meltItem(m.bag.splice(i, 1)[0]);
        }
      }
    }
    while (m.bag.length > BAG_MAX) {
      let worst = -1;
      for (let i = 0; i < m.bag.length; i++) {
        if (m.bag[i].lock) continue;
        if (
          worst < 0 ||
          gearScore(m.bag[i], m.bag[i].cls) <
            gearScore(m.bag[worst], m.bag[worst].cls)
        )
          worst = i;
      }
      // 全都锁上了就不再动：宁可暂时超上限，也不熔一件玩家点名保留的
      if (worst < 0) break;
      this.meltItem(m.bag.splice(worst, 1)[0]);
    }
  }

  /** 穿上背包里的装备；被换下的旧装备回包（不会凭空消失） */
  wear(item: Item, auto = false) {
    const m = this.meta;
    const cur = m.gear[item.cls][item.slot];
    // 自动换装不碰已加锁的部位：玩家锁上就是为了「这件别动」
    if (
      auto &&
      cur &&
      (cur.lock || gearScore(item, item.cls) <= gearScore(cur, item.cls))
    )
      return false;
    if (cur) m.bag.unshift(cur);
    m.gear[item.cls][item.slot] = item;
    const idx = m.bag.findIndex((x) => x.id === item.id);
    if (idx >= 0) m.bag.splice(idx, 1);
    this.emit();
    return true;
  }

  /** 分解背包物品，换金币 + 强化石；已加锁的拒绝 */
  salvage(itemId: string) {
    const m = this.meta;
    const idx = m.bag.findIndex((x) => x.id === itemId);
    if (idx < 0) return { ok: false as const, reason: 'missing' as const };
    const item = m.bag[idx];
    if (item.lock) return { ok: false as const, reason: 'locked' as const };
    m.bag.splice(idx, 1);
    this.meltItem(item);
    this.emit();
    return { ok: true as const, gain: salvageGold(item) };
  }

  /** 批量熔炼某品质以下，已加锁的跳（返回熔掉的件数） */
  salvageAllBelow(quality: number) {
    const m = this.meta;
    const keep: Item[] = [];
    let count = 0;
    for (const item of m.bag) {
      if (item.quality < quality && !item.lock) {
        this.meltItem(item);
        count += 1;
      } else keep.push(item);
    }
    m.bag = keep;
    if (count) this.emit();
    return count;
  }

  /**
   * 一键熔炼：保留「已加锁」和「每个职业-部位评分最高的那件」，其余全熔。
   * 每格留一件保底，避免一键把当前能用的替换装也清空。
   */
  salvageJunk() {
    const m = this.meta;
    const bestOf = new Map<string, { id: string; score: number }>();
    for (const it of m.bag) {
      if (it.lock) continue;
      const key = `${it.cls}-${it.slot}`;
      const score = gearScore(it, it.cls);
      const cur = bestOf.get(key);
      if (!cur || score > cur.score) bestOf.set(key, { id: it.id, score });
    }
    const keep: Item[] = [];
    let count = 0;
    let gold = 0;
    for (const it of m.bag) {
      const best = bestOf.get(`${it.cls}-${it.slot}`)?.id === it.id;
      if (it.lock || best) {
        keep.push(it);
        continue;
      }
      gold += salvageGold(it);
      count += 1;
      this.meltItem(it);
    }
    m.bag = keep;
    if (count) this.emit();
    return { count, gold };
  }

  /** 锁定/解锁：锁上后不会被自动换装顶掉、不会被满包替换、不会被熔炼 */
  toggleLock(id: string) {
    const m = this.meta;
    let hit = false;
    const flip = (x: Item) => {
      if (x.id !== id) return x;
      hit = true;
      return { ...x, lock: !x.lock };
    };
    m.bag = m.bag.map(flip);
    for (const k of Object.keys(m.gear) as ClassKey[]) {
      for (const s of Object.keys(m.gear[k] ?? {}) as SlotKey[]) {
        const it = m.gear[k][s];
        if (it) m.gear[k][s] = flip(it);
      }
    }
    if (hit) this.emit();
    return hit;
  }

  setAutoEquip(on: boolean) {
    this.meta.autoEquip = on;
    if (on) {
      const snapshot = [...this.meta.bag];
      for (const item of snapshot) this.wear(item, true);
    }
    this.emit();
  }

  gainExp(amount: number) {
    const m = this.meta;
    m.exp += amount;
    // 等级跟着深度走：不设墙的话，层数越快→经验越多→等级越高→属性越强→层数更快，
    // 这个正反馈会让 Lv 在一分钟内冲到三位数，属性溢出成 Infinity。
    const cap = levelCapOf(m.level, m.depth, m.realm);
    let guard = 0;
    while (m.level < cap && m.exp >= expNeed(m.level) && guard++ < 50) {
      m.exp -= expNeed(m.level);
      m.level += 1;
      if (
        m.level === 25 &&
        !m.heroes[m.cls === 'warrior' ? 'mage' : 'warrior'].unlocked
      ) {
        const other: ClassKey = m.cls === 'warrior' ? 'mage' : 'warrior';
        m.heroes[other].unlocked = true;
        m.soul += 20;
        m.pages += 10;
        this.floatAt(
          CW / 2,
          150,
          `${CLASSES[other].name} 加入队伍`,
          '#c9a3ff',
          22,
        );
        this.flashScreen(0.8, '#c9a3ff');
      }
    }
    if (m.level >= cap) m.exp = Math.min(m.exp, expNeed(m.level) - 1);
    this.autoSlots();
  }

  /** 自动装配：Lv5 开第一槽、Lv30 开第二槽，避免玩家不知道该点技能 */
  private autoSlots() {
    const m = this.meta;
    for (const cls of this.heroClasses()) {
      const pool = SKILLS.filter((s) => s.cls === cls && m.level >= s.unlock);
      if (m.level >= 5 && !m.skills[cls][0] && pool[0])
        m.skills[cls][0] = pool[0].id;
      if (m.level >= 30 && !m.skills[cls][1] && pool[1])
        m.skills[cls][1] = pool[1].id;
    }
  }

  // ------------------------------------------------------------ 视觉小料

  private float(h: HeroRt, text: string, color: string, size: number) {
    const idx = this.rt.heroes.indexOf(h);
    this.floatAt(HERO_X[idx], 230, text, color, size);
  }

  private floatAt(
    x: number,
    y: number,
    text: string,
    color: string,
    size: number,
    big = false,
  ) {
    this.rt.texts.push({
      x,
      y,
      text,
      color,
      size,
      life: big ? 0.6 : 0.7,
      max: big ? 0.6 : 0.7,
      vy: -46,
    });
    if (this.rt.texts.length > 60) this.rt.texts.shift();
  }

  /** 全屏闪光：tint 传品质色就能让掉落一瞬间染上紫/金，不传就是默认白光 */
  private flashScreen(a: number, tint = '#ffffff') {
    this.rt.flash = Math.max(this.rt.flash, a);
    this.rt.flashTint = tint;
  }

  private addParticles(at: { x: number; y: number }, color: string, n: number) {
    for (let i = 0; i < n; i++) {
      this.rt.particles.push({
        x: at.x,
        y: at.y,
        vx: (Math.random() - 0.5) * 220,
        vy: (Math.random() - 0.5) * 220,
        life: 0.5 + Math.random() * 0.3,
        max: 0.8,
        color,
        size: 1.5 + Math.random() * 2.5,
      });
    }
    if (this.rt.particles.length > 160) this.rt.particles.splice(0, 60);
  }

  private shake(v: number) {
    this.rt.shake = Math.max(this.rt.shake, v);
  }

  private tickTexts(dt: number) {
    const t = this.rt.texts;
    for (let i = t.length - 1; i >= 0; i--) {
      const f = t[i];
      f.life -= dt;
      f.y += f.vy * dt;
      if (f.life <= 0) t.splice(i, 1);
    }
  }

  private tickParticles(dt: number) {
    const p = this.rt.particles;
    for (let i = p.length - 1; i >= 0; i--) {
      const q = p[i];
      q.life -= dt;
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      q.vy += 260 * dt;
      if (q.life <= 0) p.splice(i, 1);
    }
    const fx = this.rt.fx;
    for (let i = fx.length - 1; i >= 0; i--) {
      fx[i].life -= dt;
      if (fx[i].life <= 0) fx.splice(i, 1);
    }
  }

  private tickBullets(dt: number) {
    const b = this.rt.bullets;
    for (let i = b.length - 1; i >= 0; i--) {
      b[i].life -= dt;
      if (b[i].life <= 0) b.splice(i, 1);
    }
  }

  // ------------------------------------------------------------ 玩家动作

  equip(item: Item) {
    this.meta.gear[item.cls][item.slot] = item;
    this.emit();
  }

  /** 强化当前格子（不是装备实例），换装后等级留在格子里 */
  enhance(slot: SlotKey, cls: ClassKey): EnhanceResult {
    const m = this.meta;
    if (!m.gear[cls][slot]) return { ok: false, reason: 'empty' };
    const lv = slotEnh(m, cls, slot);
    const cost = enhanceCost(lv);
    const smith = m.buildings.smith ?? 0;
    const goldCost = Math.round(cost.gold * (1 - Math.min(0.45, smith * 0.03)));
    if (m.gold < goldCost) return { ok: false, reason: 'gold', need: goldCost };
    if (m.stones < cost.stone)
      return { ok: false, reason: 'stone', need: cost.stone };
    m.gold -= goldCost;
    m.stones -= cost.stone;
    m.enh[cls][slot] = lv + 1;
    m.enhanceCount += 1;
    this.questTick('enhance');
    this.emit();
    return { ok: true };
  }

  /**
   * 一键强化：按「轮」推进，每轮把所有槽位统一 +1 级。
   * 轮内只要有任意一格付不起就整轮停手，所以强化等级永远齐平，等级低的先升。
   */
  enhanceAll(cls?: ClassKey): {
    levels: number;
    gold: number;
    stone: number;
    blocked: 'gold' | 'stone' | 'none';
    /** 收手时整体再升一级还差多少 */
    needGold: number;
    needStone: number;
    /** 收手时最高与最低等级之差（0 = 全部位齐平） */
    gap: number;
  } {
    const m = this.meta;
    let levels = 0;
    let gold = 0;
    let stone = 0;
    let blocked: 'gold' | 'stone' | 'none' = 'none';
    let needGold = 0;
    let needStone = 0;
    const classes = cls ? [cls] : this.heroClasses();
    const smith = m.buildings.smith ?? 0;
    const discount = 1 - Math.min(0.45, smith * 0.03);

    // 只强化「有装备的槽位」：空格子强化了也没属性可加
    const targets: { cls: ClassKey; slot: SlotKey }[] = [];
    for (const c of classes) {
      for (const slot of Object.keys(m.gear[c]) as SlotKey[]) {
        if (m.gear[c][slot]) targets.push({ cls: c, slot });
      }
    }

    const collect = () =>
      targets.map((t) => {
        const lv = slotEnh(m, t.cls, t.slot);
        const cost = enhanceCost(lv);
        return {
          ...t,
          lv,
          gold: Math.round(cost.gold * discount),
          stone: cost.stone,
        };
      });

    for (let round = 0; round < 500; round++) {
      const batch = collect();
      if (!batch.length) break;
      // 只补到「本轮最低等级 +1」，避免某一件卡在高等级、其余跟不上
      const target = Math.min(...batch.map((b) => b.lv)) + 1;
      const todo = batch.filter((b) => b.lv < target);
      const g = todo.reduce((a, b) => a + b.gold, 0);
      const s = todo.reduce((a, b) => a + b.stone, 0);
      if (m.gold < g) {
        blocked = 'gold';
        needGold = g - m.gold;
        needStone = Math.max(0, s - m.stones);
        break;
      }
      if (m.stones < s) {
        blocked = 'stone';
        needStone = s - m.stones;
        needGold = Math.max(0, g - m.gold);
        break;
      }
      m.gold -= g;
      m.stones -= s;
      for (const b of todo) m.enh[b.cls][b.slot] = b.lv + 1;
      levels += todo.length;
      m.enhanceCount += todo.length;
      this.questTick('enhance', todo.length);
      gold += g;
      stone += s;
    }

    const levelsOf = () => targets.map((t) => slotEnh(m, t.cls, t.slot));
    const gapNow = () => {
      const all = levelsOf();
      return all.length ? Math.max(...all) - Math.min(...all) : 0;
    };

    // 整轮买不起时退一步：只补「等级最低」的槽位。
    // 但只在各部位本来就不齐平时才这么做——已经齐平就停手，否则会把齐平又拆开。
    if (blocked !== 'none' && gapNow() > 0) {
      for (let i = 0; i < 500; i++) {
        const batch = collect();
        if (!batch.length) break;
        const minLv = Math.min(...batch.map((b) => b.lv));
        const pick = batch.find(
          (b) => b.lv === minLv && m.gold >= b.gold && m.stones >= b.stone,
        );
        if (!pick) break;
        m.gold -= pick.gold;
        m.stones -= pick.stone;
        m.enh[pick.cls][pick.slot] = pick.lv + 1;
        levels += 1;
        m.enhanceCount += 1;
        this.questTick('enhance', 1);
        gold += pick.gold;
        stone += pick.stone;
        blocked = 'none';
      }
    }

    const gap = gapNow();
    if (levels > 0) this.emit();
    return { levels, gold, stone, blocked, needGold, needStone, gap };
  }

  /** 升一层星：每颗大星 10 层，满级 100 层 */
  starUp(cls: ClassKey): ActResult {
    const m = this.meta;
    const hero = m.heroes[cls];
    if (!hero.unlocked) return { ok: false, reason: 'locked' };
    if (hero.star >= STAR_MAX) return { ok: false, reason: 'max' };
    const discount = 1 - Math.min(0.435, (m.buildings.soulAltar ?? 0) * 0.015);
    const need = Math.ceil(starCost(hero.star) * discount);
    if (m.soul < need) return { ok: false, reason: 'soul', need };
    m.soul -= need;
    hero.star += 1;
    this.flashScreen(0.7, '#ffc857');
    this.emit();
    return { ok: true };
  }

  setSkillSlot(cls: ClassKey, index: number, id: string | null) {
    this.meta.skills[cls][index] = id;
    this.emit();
  }

  upgradeSkill(id: string): ActResult {
    const m = this.meta;
    const lv = m.skillLv[id] ?? 1;
    const def = SKILLS.find((s) => s.id === id);
    if (!def) return { ok: false, reason: 'unknown' };
    if (m.level < def.unlock)
      return { ok: false, reason: 'locked', need: def.unlock };
    const cap = skillLevelCap(m.heroes[def.cls].star, m.talents.W5 ?? 0);
    if (lv >= cap) return { ok: false, reason: 'max' };
    const cost = skillCost(lv);
    if (m.pages < cost.pages)
      return { ok: false, reason: 'pages', need: cost.pages };
    if (m.gold < cost.gold)
      return { ok: false, reason: 'gold', need: cost.gold };
    m.gold -= cost.gold;
    m.pages -= cost.pages;
    m.skillLv[id] = lv + 1;
    this.emit();
    return { ok: true };
  }

  addTalent(id: string): ActResult {
    const m = this.meta;
    const node = TALENTS.find((t) => t.id === id);
    if (!node) return { ok: false, reason: 'unknown' };
    const cur = m.talents[id] ?? 0;
    if (cur >= node.max) return { ok: false, reason: 'max' };
    if (node.size === 'big') {
      // 大节点要求本线中节点全满
      const mids = TALENTS.filter(
        (t) => t.line === node.line && t.size === 'mid',
      );
      if (!mids.every((t) => (m.talents[t.id] ?? 0) >= t.max))
        return { ok: false, reason: 'prereq' };
    }
    const left = talentPoints(m) - talentSpent(m);
    if (left <= 0) return { ok: false, reason: 'points' };
    m.talents[id] = cur + 1;
    this.emit();
    return { ok: true };
  }

  resetTalents() {
    this.meta.talents = {};
    this.emit();
  }

  upgradeBuilding(key: BuildingKey): ActResult {
    const m = this.meta;
    const def = BUILDINGS.find((b) => b.key === key);
    if (!def) return { ok: false, reason: 'unknown' };
    if (m.level < def.unlock)
      return { ok: false, reason: 'locked', need: def.unlock };
    const lv = m.buildings[key] ?? 0;
    if (lv >= BUILDING_MAX) return { ok: false, reason: 'max' };
    const cost = buildingCost(lv + 1);
    if (m.gold < cost) return { ok: false, reason: 'gold', need: cost };
    m.gold -= cost;
    m.buildings[key] = lv + 1;
    this.emit();
    return { ok: true };
  }

  runDungeon(key: string): string {
    const m = this.meta;
    const def = DUNGEONS.find((d) => d.key === key);
    if (!def || m.level < def.unlock) return '等级不足';
    const today = new Date().toDateString();
    if (m.dungeonDay !== today) {
      m.dungeonDay = today;
      m.dungeonUsed = {};
    }
    const used = m.dungeonUsed[key] ?? 0;
    if (used >= def.times) return '今日次数已用完';
    const soulBonus = 1 + talentSum(m, 'soulPct');
    m.dungeonUsed[key] = used + 1;
    m.gold += def.gold;
    m.stones += def.stone;
    m.soul += Math.round(def.soul * soulBonus);
    m.pages += def.pages;
    this.questTick('dungeon');
    this.gainExp(def.gold * 2);
    this.emit();
    return `获得 ${def.stone} 强化石 · ${def.soul} 魂晶`;
  }

  togglePause() {
    this.rt.paused = !this.rt.paused;
    this.emit();
  }

  setSpeed(s: 1 | 2 | 3) {
    this.meta.speed = s;
    this.emit();
  }

  setAuto(on: boolean) {
    this.meta.autoAdvance = on;
    this.emit();
  }

  /** 挂机层：0 = 跟随主线推进；>0 = 固定在该层反复刷，不再自动加层 */
  setFarmDepth(depth: number) {
    const m = this.meta;
    const target = Math.max(0, Math.min(m.best, Math.floor(depth)));
    m.farmDepth = target;
    if (target > 0) m.depth = target;
    this.startFloor();
    this.emit();
  }

  /** 扫荡：把已通关的层直接结算成资源，不用看战斗。每日次数受织机加成。 */
  sweep(): {
    ok: boolean;
    gold: number;
    exp: number;
    floors: number;
    left: number;
  } {
    const m = this.meta;
    const today = new Date().toDateString();
    if (m.sweepDay !== today) {
      m.sweepDay = today;
      m.sweepUsed = 0;
    }
    const limit = 10 + (m.buildings.loom ?? 0) * 2;
    if (m.sweepUsed >= limit)
      return { ok: false, gold: 0, exp: 0, floors: 0, left: 0 };
    // 扫荡结算「已通关的最高层」，不是当前层：玩家想扫的是他打得过的最肥那层
    const base = Math.max(1, m.farmDepth > 0 ? m.farmDepth : m.best);
    m.sweepUsed += 1;
    const floors = 1;
    const n = 6 * floors;
    const gold = Math.floor(killGold(base) * n * (1 + talentSum(m, 'goldPct')));
    const exp = Math.floor(killExp(base) * n);
    m.gold += gold;
    m.stones += 1;
    this.gainExp(exp);
    this.emit();
    return { ok: true, gold, exp, floors, left: limit - m.sweepUsed };
  }

  /** 跨天重置每日任务 */
  private ensureDaily() {
    const m = this.meta;
    const today = new Date().toDateString();
    if (m.dailyDay === today) return false;
    m.dailyDay = today;
    m.dailyProg = {};
    m.dailyClaimed = [];
    return true;
  }

  private questTick(id: string, n = 1) {
    const m = this.meta;
    this.ensureDaily();
    m.dailyProg[id] = (m.dailyProg[id] ?? 0) + n;
  }

  claimDaily(id: string): ActResult {
    const m = this.meta;
    this.ensureDaily();
    const q = DAILY_QUESTS.find((x) => x.id === id);
    if (!q) return { ok: false, reason: 'unknown' };
    if (m.dailyClaimed.includes(id)) return { ok: false, reason: 'max' };
    const cur = m.dailyProg[id] ?? 0;
    if (cur < q.target)
      return { ok: false, reason: 'prereq', need: q.target - cur };
    m.dailyClaimed.push(id);
    m.gold += q.gold;
    m.stones += q.stones;
    m.soul += q.soul;
    this.emit();
    return { ok: true };
  }

  /** 成就达成即自动发奖，返回本次新拿到的 */
  checkAchievements(): AchvDef[] {
    const m = this.meta;
    const got: AchvDef[] = [];
    const maxStar = Math.max(m.heroes.warrior.star, m.heroes.mage.star);
    const cond: Record<string, boolean> = {
      d10: m.best >= 10,
      d30: m.best >= 30,
      d60: m.best >= 60,
      d100: m.best >= 100,
      k1000: m.kills >= 1000,
      e100: m.enhanceCount >= 100,
      star5: starTier(maxStar) >= 5,
      r1: m.rebirth >= 1,
    };
    for (const a of ACHIEVEMENTS) {
      if (m.achv.includes(a.id) || !cond[a.id]) continue;
      m.achv.push(a.id);
      m.gold += a.gold;
      m.stones += a.stones;
      got.push(a);
    }
    if (got.length) this.emit();
    return got;
  }

  breakthrough(): ActResult {
    const m = this.meta;
    const def = REALMS[m.realm];
    if (!def) return { ok: false, reason: 'max' };
    const cap = realmLevelCap(m.realm);
    if (m.level < cap)
      return { ok: false, reason: 'prereq', need: cap - m.level };
    if (m.soul < def.soul)
      return { ok: false, reason: 'soul', need: def.soul - m.soul };
    if (m.pages < def.pages)
      return { ok: false, reason: 'pages', need: def.pages - m.pages };
    m.soul -= def.soul;
    m.pages -= def.pages;
    m.realm += 1;
    this.logEvent(
      'realm',
      `突破至「${REALMS[m.realm]?.name ?? '更高境界'}」，等级上限放开到 Lv${realmLevelCap(m.realm)}`,
    );
    this.emit();
    return { ok: true };
  }

  setAutoSalvage(q: number) {
    this.meta.autoSalvage = q;
    this.emit();
  }

  /** 轮回：清空等级/装备/资源，换永久烬印（每点 +6% 全属性、+3 天赋点） */
  rebirthNow(): ActResult {
    const m = this.meta;
    if (m.best < REBIRTH_DEPTH)
      return { ok: false, reason: 'locked', need: REBIRTH_DEPTH };
    const gain = 1 + Math.floor(m.best / 50);
    m.rebirth += gain;
    m.level = 1;
    m.exp = 0;
    m.depth = 1;
    m.best = 1;
    m.gold = 0;
    m.stones = 0;
    m.soul = 0;
    m.pages = 0;
    m.gear = { warrior: {}, mage: {} };
    m.enh = { warrior: {}, mage: {} };
    m.bag = [];
    m.talents = {};
    m.skillLv = {};
    m.skills = { warrior: [null, null], mage: [null, null] };
    m.heroes.warrior.star = 1;
    m.heroes.mage.star = 1;
    m.farmDepth = 0;
    // 建筑、图鉴、成就、击杀数保留：轮回只清「这一周目的角色成长」
    invalidateDerive();
    this.startFloor();
    this.emit();
    return { ok: true };
  }

  /** 离线结算：返回结算明细，由 UI 弹窗展示 */
  offlineReport(): {
    hours: number;
    gold: number;
    exp: number;
    soul: number;
    kills: number;
    drops: number;
    rare: Item | null;
    chests: number;
    /** 离开时长带来的额外倍率：一天开一次比一小时开一次更划算 */
    bonus: number;
    /** 离线期间的时间线，回来直接读故事 */
    timeline: GameLog[];
    /** 夜间奇遇：回来当信读，不需要做选择 */
    letters: { title: string; body: string; tone: 'good' | 'bad' | 'odd' }[];
  } | null {
    const m = this.meta;
    const herb = m.buildings.herb ?? 0;
    const capH = herb > 0 ? 8 + herb : 8;
    // lastSeen 缺失/被写坏时 ms 会是 NaN，接着 gold 变 NaN，
    // 界面上金币就是「无限」，而所有 `gold < cost` 比较都会变 false —— 老存档必炸的点
    const ms =
      Date.now() - (Number.isFinite(m.lastSeen) ? m.lastSeen : Date.now());
    if (!Number.isFinite(ms) || ms <= 0) {
      m.lastSeen = Date.now();
      return null;
    }
    const hours = Math.min(capH, ms / 3600_000);
    if (hours < 0.05) {
      m.lastSeen = Date.now();
      return null;
    }
    // 长途加成：<2h ×1，4h ×1.35，8h ×1.7，10h+ ×2。
    // 纯挂机玩家一天开一次，收益必须明显高于每小时点开一次，否则「放着不管」就不成立。
    const bonus = hours < 2 ? 1 : hours < 6 ? 1.35 : hours < 10 ? 1.7 : 2;
    const eff = (0.55 + (herb > 0 ? Math.min(0.6, herb * 0.015) : 0)) * bonus;
    // 收益倍率要跟在线击杀用同一套：词条/天赋/图鉴/人格都算进去，
    // 否则「拾荒金币 +35%」只在开着窗口时才成立，纯挂机反而吃不到。
    const dvOff = derive(m, m.cls);
    const perHourGold = killGold(m.depth) * 30 * 60 * eff * dvOff.goldMult;
    const perHourExp = killExp(m.depth) * 30 * 60 * eff * dvOff.expMult;
    const kills = Math.floor(30 * 60 * eff * hours);
    const drops = Math.max(0, Math.round(kills * 0.14));

    // 夜间奇遇：先定结果再算钱，保证信里写的和账上一致
    const letters: {
      title: string;
      body: string;
      tone: 'good' | 'bad' | 'odd';
    }[] = [];
    let goldMult = 1;
    let expMult = 1;
    let soulAdd = 0;
    let extraItem = false;
    const roll = Math.random();
    if (roll < 0.16) {
      goldMult = 1.25;
      letters.push({
        title: '拾荒者的木箱',
        body: '门口多了个没署名的木箱，压着一块刻了裂隙的石板。箱子是满的。',
        tone: 'good',
      });
    } else if (roll < 0.3) {
      goldMult = 0.82;
      expMult = 0.82;
      extraItem = true;
      letters.push({
        title: '裂隙风暴',
        body: '夜里裂隙翻了一次，仓架倒了一半。风暴停时，有件东西被卷到了你脚边。',
        tone: 'bad',
      });
    } else if (roll < 0.42) {
      soulAdd = 2 + Math.floor(hours * 0.5);
      letters.push({
        title: '一封没有称呼的信',
        body: '「你不在的时候，祭坛自己亮过一次。别问是谁点的。」',
        tone: 'odd',
      });
    }

    const gold = Math.floor(perHourGold * hours * goldMult);
    const exp = Math.floor(perHourExp * hours * expMult);
    const soul = Math.floor(
      ((m.buildings.soulAltar ?? 0) > 0
        ? 0.6 * 1.22 ** ((m.buildings.soulAltar ?? 0) - 1)
        : 0) * hours,
    );
    const bank = m.buildings.bank ?? 0;
    const bankGold = bank > 0 ? 40 * 1.22 ** (bank - 1) * hours : 0;
    const addGold = Number.isFinite(gold + bankGold) ? gold + bankGold : 0;
    const addSoul = Number.isFinite(soul + soulAdd) ? soul + soulAdd : 0;
    m.gold += addGold;
    m.soul += addSoul;
    this.gainExp(Number.isFinite(exp) ? exp : 0);
    m.lastSeen = Date.now();
    // 离线也在攒宝箱，回来一次能开一批（上限 6 个）
    m.chests = Math.min(
      CHEST_MAX,
      m.chests + Math.floor(hours * (3600 / CHEST_SECONDS)),
    );
    let rare: Item | null = null;
    if (kills > 30 || extraItem) {
      rare = makeItem(m, m.cls, m.depth);
      this.pickup(rare, CW / 2, 200);
    }

    // 时间线：按段拆分真实总量，不编造层数与战斗结果。
    // 每段的金币/击杀加起来就是上面的结算数字，玩家核对得上才可信。
    const timeline: GameLog[] = [];
    const segs = Math.min(6, Math.max(2, Math.round(hours / 1.5)));
    const segH = hours / segs;
    const now = Date.now();
    let leftGold = addGold;
    for (let i = segs; i >= 1; i--) {
      const at = now - i * segH * 3600_000;
      const segKills = Math.round(kills / segs);
      const segGold = i === 1 ? leftGold : Math.round(addGold / segs);
      leftGold -= segGold;
      const t = Math.random();
      let text: string;
      if (i === segs) {
        text = `入夜 · 队伍停在第 ${m.depth} 层，开始自动清场`;
      } else if (t < 0.45) {
        text = `清剿 ${compact(segKills)} 只，得 ${compact(segGold)} 金`;
      } else if (t < 0.72) {
        text = `熔炼杂物一批，换 ${compact(segGold)} 金`;
      } else if (t < 0.86) {
        text = `挂机宝箱 +1，留在原地没动`;
      } else {
        text = `夜里很安静，只有裂隙在响`;
      }
      timeline.push({ at, kind: 'idle', text });
    }
    if (rare) {
      timeline.push({
        at: now - 60_000,
        kind: 'drop',
        text: `拾得 ${QUALITY_NAMES[rare.quality]} · ${
          SLOTS[rare.cls].find((s) => s.key === rare!.slot)?.name ?? ''
        }`,
      });
    }
    for (const l of letters) {
      timeline.push({ at: now - 30_000, kind: 'event', text: l.title });
    }
    // 写进存档日志：战报面板与下次打开都能看到这一夜
    m.log.push(...timeline);
    if (m.log.length > 60) m.log.splice(0, m.log.length - 60);
    this.emit();
    return {
      hours,
      gold: addGold,
      exp,
      soul: addSoul,
      kills,
      drops,
      rare,
      chests: m.chests,
      bonus,
      timeline,
      letters,
    };
  }

  snapshot(): Snapshot {
    const m = this.meta;
    const tp = talentPoints(m);
    const ts = talentSpent(m);
    return {
      version: this.version,
      cls: m.cls,
      rebirth: m.rebirth,
      depth: m.depth,
      best: m.best,
      level: m.level,
      exp: m.exp,
      expMax: expNeed(m.level),
      gold: m.gold,
      soul: m.soul,
      pages: m.pages,
      stones: m.stones,
      cp: teamCp(m),
      req: cpReq(m.depth),
      depthCap: depthCap(m.level),
      talents: { ...m.talents },
      talentTotal: tp,
      talentLeft: tp - ts,
      skillLv: { ...m.skillLv },
      skills: { warrior: [...m.skills.warrior], mage: [...m.skills.mage] },
      heroMeta: {
        warrior: { ...m.heroes.warrior },
        mage: { ...m.heroes.mage },
      },
      buildings: { ...m.buildings },
      dungeonDay: m.dungeonDay,
      dungeonUsed: { ...m.dungeonUsed },
      heroes: this.rt.heroes.map((h) => ({
        cls: h.cls,
        name: CLASSES[h.cls].name,
        hp: h.hp,
        max: h.max,
        downT: h.downT,
        star: m.heroes[h.cls].star,
      })),
      combo: this.rt.combo,
      failed: this.rt.failed,
      paused: this.rt.paused,
      speed: m.speed,
      auto: m.autoAdvance,
      kills: m.kills,
      chain: { ...this.rt.chain },
      lastDrop: this.rt.lastDrop,
      bag: [...this.meta.bag],
      gear: {
        warrior: { ...this.meta.gear.warrior },
        mage: { ...this.meta.gear.mage },
      },
      enh: {
        warrior: { ...this.meta.enh.warrior },
        mage: { ...this.meta.enh.mage },
      },
      bagMax: BAG_MAX,
      autoEquip: this.meta.autoEquip,
      autoRetry: this.meta.autoRetry,
      retryIn: this.rt.retryIn,
      failStreak: this.rt.failStreak,
      nextFloor: this.floorStats(m.farmDepth > 0 ? m.farmDepth : m.depth + 1),
      daily: (() => {
        const fresh = m.dailyDay === new Date().toDateString();
        return DAILY_QUESTS.map((q) => ({
          id: q.id,
          name: q.name,
          target: q.target,
          cur: fresh ? Math.min(q.target, m.dailyProg[q.id] ?? 0) : 0,
          claimed: fresh && m.dailyClaimed.includes(q.id),
          gold: q.gold,
          stones: q.stones,
          soul: q.soul,
        }));
      })(),
      achv: ACHIEVEMENTS.map((a) => ({
        id: a.id,
        name: a.name,
        desc: a.desc,
        gold: a.gold,
        stones: a.stones,
        got: m.achv.includes(a.id),
      })),
      realm: m.realm,
      realmCap: realmLevelCap(m.realm),
      levelCap: levelCapOf(m.level, m.depth, m.realm),
      realmNext: REALMS[m.realm] ?? null,
      autoSalvage: m.autoSalvage,
      codex: m.codex.length,
      codexMax: CODEX_MAX,
      codexKeys: [...m.codex],
      codexTiers: (() => {
        const count = [0, 0, 0, 0, 0];
        for (const k of m.codex) {
          const q = Number(k.slice(k.lastIndexOf('-') + 1));
          if (q >= 0 && q < count.length) count[q] += 1;
        }
        return CODEX_TIERS.map((t) => ({
          quality: t.quality,
          need: t.need,
          got: Math.min(t.need, count[t.quality] ?? 0),
          claimed: m.codexClaimed.includes(t.quality),
          gold: t.gold,
          stones: t.stones,
          soul: t.soul,
        }));
      })(),
      chests: m.chests,
      chestProgress: Math.min(1, m.chestAcc / CHEST_SECONDS),
      chestNextIn: Math.max(0, Math.ceil(CHEST_SECONDS - m.chestAcc)),
      mod: { ...this.rt.mod },
      modCost: modRerollCost(m.depth),
      event: this.rt.event ? { ...this.rt.event } : null,
      expedition: m.expedition
        ? {
            hours: m.expedition.hours,
            endAt: m.expedition.endAt,
            depth: m.expedition.depth,
            ready: Date.now() >= m.expedition.endAt,
            leftMs: Math.max(0, m.expedition.endAt - Date.now()),
          }
        : null,
      autoBuy: { ...m.autoBuy },
      doctrine: m.doctrine,
      autoRules: { ...m.autoRules },
      log: [...m.log],
      milestones: [...m.milestones],
      damage: (() => {
        const entries = Object.entries(this.rt.dmg).sort((a, b) => b[1] - a[1]);
        const total = entries.reduce((acc, [, v]) => acc + v, 0) || 1;
        return entries.slice(0, 4).map(([name, value]) => ({
          name,
          value,
          pct: value / total,
        }));
      })(),
      farmDepth: m.farmDepth,
      sweepLeft:
        m.sweepDay === new Date().toDateString()
          ? Math.max(0, 10 + (m.buildings.loom ?? 0) * 2 - m.sweepUsed)
          : 10 + (m.buildings.loom ?? 0) * 2,
      today: new Date().toDateString(),
    };
  }

  save() {
    if (this.deleted) return;
    this.meta.lastSeen = Date.now();
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(this.meta));
    } catch {
      // 存档失败不影响游戏，下一轮再试
    }
  }

  reset() {
    this.deleted = true;
    try {
      localStorage.removeItem(SAVE_KEY);
    } catch {
      // 忽略
    }
  }
}

export function loadMeta(): Meta | null {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const m = JSON.parse(raw) as Meta;
    if (!m || typeof m !== 'object') return null;
    // 未来版本的档不认（防止旧程序把新档写坏）；旧档往下逐版迁移
    const ver = typeof m.v === 'number' && Number.isFinite(m.v) ? m.v : 1;
    if (ver > SAVE_VERSION) return null;
    // 老存档补默认值：以前只补了 bag，少了 talents/buildings/skillLv
    // 会让孤营、天赋、星级面板一渲染就抛异常 → 看着就是「点了没反应」
    const base = newMeta(m.cls ?? 'warrior');
    // 任何非有限数字都当坏档修掉：NaN 会让「钱不够」的比较全部变 false
    const num = (v: unknown, d: number) =>
      typeof v === 'number' && Number.isFinite(v) ? v : d;
    m.level = Math.max(1, num(m.level, 1));
    m.exp = Math.max(0, num(m.exp, 0));
    m.gold = Math.max(0, num(m.gold, 0));
    m.soul = Math.max(0, num(m.soul, 0));
    m.stones = Math.max(0, num(m.stones, 0));
    m.pages = Math.max(0, num(m.pages, 0));
    m.depth = Math.max(1, num(m.depth, 1));
    m.best = Math.max(m.depth, num(m.best, m.depth));
    // 旧档可能停在远超上限的层（旧版没有等级墙），读档时压回当前等级允许的深度
    m.best = Math.min(m.best, Math.max(depthCap(m.level), 1));
    m.depth = Math.min(m.depth, m.best);
    m.kills = Math.max(0, num(m.kills, 0));
    m.rebirth = Math.max(0, num(m.rebirth, 0));
    m.farmDepth = Math.max(0, num(m.farmDepth, 0));
    m.sweepDay = m.sweepDay ?? '';
    m.sweepUsed = Math.max(0, num(m.sweepUsed, 0));
    m.dailyDay = m.dailyDay ?? '';
    m.dailyProg = m.dailyProg ?? {};
    m.dailyClaimed = Array.isArray(m.dailyClaimed) ? m.dailyClaimed : [];
    m.achv = Array.isArray(m.achv) ? m.achv : [];
    m.realm = Math.max(0, num(m.realm, 0));
    m.autoSalvage = Number.isFinite(m.autoSalvage) ? m.autoSalvage : -1;
    m.codex = Array.isArray(m.codex) ? m.codex : [];
    m.enhanceCount = Math.max(0, num(m.enhanceCount, 0));
    m.chestAcc = Math.max(0, num(m.chestAcc, 0));
    m.chests = Math.min(CHEST_MAX, Math.max(0, num(m.chests, 0)));
    m.milestones = Array.isArray(m.milestones)
      ? m.milestones.filter((n) => Number.isFinite(n))
      : [];
    m.codexClaimed = Array.isArray(m.codexClaimed)
      ? m.codexClaimed.filter((n) => Number.isFinite(n))
      : [];
    m.expedition =
      m.expedition &&
      Number.isFinite(m.expedition.endAt) &&
      Number.isFinite(m.expedition.hours)
        ? {
            endAt: m.expedition.endAt,
            hours: m.expedition.hours,
            depth: Number.isFinite(m.expedition.depth)
              ? m.expedition.depth
              : m.depth,
          }
        : null;
    m.autoBuy = {
      enhance: !!m.autoBuy?.enhance,
      building: !!m.autoBuy?.building,
      keep: Math.max(0, num(m.autoBuy?.keep, 0)),
    };
    // 战术人格与自动整理
    m.doctrine = (['wolf', 'hunter', 'scavenger'] as DoctrineKey[]).includes(
      m.doctrine,
    )
      ? m.doctrine
      : 'hunter';
    // 老档不自动开启整理：一升级就熔掉几十件会让玩家以为丢东西了，
    // 默认全关，让他在挂机面板自己开。
    m.autoRules =
      ver >= 4
        ? {
            lockQuality: Math.max(
              0,
              Math.min(6, num(m.autoRules?.lockQuality, 6)),
            ),
            meltBelow: Math.max(
              0,
              Math.min(0.95, num(m.autoRules?.meltBelow, 0)),
            ),
            keepBest: Math.max(0, Math.min(10, num(m.autoRules?.keepBest, 0))),
          }
        : { lockQuality: 6, meltBelow: 0, keepBest: 0 };
    m.log = Array.isArray(m.log)
      ? m.log
          .filter(
            (e) =>
              e &&
              typeof e === 'object' &&
              Number.isFinite(e.at) &&
              typeof e.text === 'string',
          )
          .slice(-60)
      : [];
    m.speed = ([1, 2, 3].includes(m.speed) ? m.speed : 1) as 1 | 2 | 3;
    m.lastSeen = num(m.lastSeen, Date.now());
    m.bag = Array.isArray(m.bag) ? m.bag : [];
    m.autoEquip = m.autoEquip ?? true;
    m.autoRetry = m.autoRetry ?? true;
    m.talents = m.talents ?? {};
    m.buildings = m.buildings ?? {};
    for (const k of Object.keys(m.buildings) as BuildingKey[]) {
      if (!Number.isFinite(m.buildings[k])) delete m.buildings[k];
    }
    for (const k of Object.keys(m.talents)) {
      if (!Number.isFinite(m.talents[k])) delete m.talents[k];
    }
    m.skillLv = m.skillLv ?? {};
    m.dungeonUsed = m.dungeonUsed ?? {};
    m.dungeonDay = m.dungeonDay ?? '';
    m.enh = m.enh ?? { warrior: {}, mage: {} };
    for (const k of Object.keys(base.heroes) as ClassKey[]) {
      m.heroes = m.heroes ?? base.heroes;
      m.heroes[k] = m.heroes[k] ?? base.heroes[k];
      m.heroes[k].star = Math.min(
        STAR_MAX,
        Math.max(1, num(m.heroes[k].star, 1)),
      );
      m.skills = m.skills ?? base.skills;
      m.skills[k] = m.skills[k] ?? base.skills[k];
      m.gear = m.gear ?? base.gear;
      m.gear[k] = m.gear[k] ?? base.gear[k];
      m.enh[k] = m.enh[k] ?? {};
    }

    // v1 → v2 迁移：星级 1..10 扩成 10 大星×10 层（1 星当作一整颗星），
    // 装备上的强化等级搬到槽位，老玩家换装后等级不再凭空消失
    if (ver < 2) {
      for (const k of Object.keys(base.heroes) as ClassKey[]) {
        m.heroes[k].star = Math.min(
          STAR_MAX,
          Math.max(1, Math.round(m.heroes[k].star * 10)),
        );
        for (const [slot, item] of Object.entries(m.gear[k] ?? {})) {
          const lv = (item as Item & { enhance?: number })?.enhance;
          if (typeof lv === 'number' && lv > 0) m.enh[k][slot as SlotKey] = lv;
        }
      }
    }
    // v2 → v3 迁移：全局数值重定标。
    // 旧版所有曲线都是指数，Lv60 战力能到 6018 京；存档里的装备/金币已经不可用。
    // 这里按旧公式反推「这件装备原本是第几层掉的」，再用新曲线重算，
    // 并把层数与资源压回新经济撑得住的量级——否则一进游戏钱多到点不完。
    if (ver < 3) {
      // 层数上限按等级算：新曲线下 Lv60 只该站在 70 层附近，
      // 直接封到 90 会让存档一读进来就卡在打不过的层上反复倒地。
      const cap = Math.min(90, Math.max(10, Math.round(m.level * 1.15)));
      const rebase = (item: Item) => {
        const q = QUALITY_MULT[item.quality] ?? 1;
        const oldPower = Number.isFinite(item.power) ? item.power : 0;
        // 旧公式：power = 83.5 × 1.0944^d × 0.5 × Q，反解掉落层数
        const raw =
          oldPower > 0
            ? Math.log(oldPower / (41.75 * q)) / Math.log(1.0944)
            : 1;
        const d = Math.min(
          cap,
          Math.max(1, Math.round(Number.isFinite(raw) ? raw : 1)),
        );
        item.depth = d;
        item.power = (cpReq(d) * ITEM_POWER_FACTOR * q) / avgQualityMult(d);
        item.major = buildMajor(item.slot, item.power, item.quality);
        return item;
      };
      m.best = Math.min(cap, m.best);
      m.depth = Math.min(m.best, m.depth);
      m.farmDepth = Math.min(m.farmDepth, m.best);
      m.level = Math.min(m.level, realmLevelCap(m.realm));
      m.gold = Math.min(m.gold, Math.round(killGold(m.best) * 1200));
      m.stones = Math.min(m.stones, 600);
      m.soul = Math.min(m.soul, 800);
      m.pages = Math.min(m.pages, 400);
      m.bag = m.bag.filter((x) => x && typeof x === 'object').map(rebase);
      for (const k of Object.keys(base.heroes) as ClassKey[]) {
        for (const [slot, item] of Object.entries(m.gear[k] ?? {})) {
          if (item) (m.gear[k] as Record<string, Item>)[slot] = rebase(item);
        }
        for (const slot of Object.keys(m.enh[k] ?? {}) as SlotKey[]) {
          m.enh[k][slot] = Math.min(30, Math.max(0, m.enh[k][slot] ?? 0));
        }
      }
    }
    m.v = SAVE_VERSION;
    return m;
  } catch {
    return null;
  }
}
