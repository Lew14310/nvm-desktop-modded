/**
 * 《孤刃·裂隙行者》配表
 *
 * 数值全部来自 GDD v0.3（C:\Users\Administrator\WorkBuddy\2026-12-11-08-57-19）。
 * 这里是「唯一数值来源」：引擎只读这张表算，UI 只读结果，不在组件里写死数字。
 */

export type ClassKey = 'warrior' | 'mage';

export type ClassDef = {
  key: ClassKey;
  name: string;
  role: string;
  /** CP 职业系数 K */
  k: number;
  atkMult: number;
  hpMult: number;
  defMult: number;
  spd: number;
  cr: number;
  cdmg: number;
};

export const CLASSES: Record<ClassKey, ClassDef> = {
  warrior: {
    key: 'warrior',
    name: '孤刃',
    role: '战士',
    k: 1,
    atkMult: 1,
    hpMult: 10,
    defMult: 0.3,
    spd: 1,
    cr: 0.05,
    cdmg: 1.5,
  },
  mage: {
    key: 'mage',
    name: '烬语',
    role: '法师',
    k: 1.05,
    atkMult: 0.85,
    hpMult: 10,
    defMult: 0.22,
    spd: 0.9,
    cr: 0.08,
    cdmg: 1.7,
  },
};

// ---------------------------------------------------------------- 推层与经验

/**
 * 深度阶梯：整个游戏的唯一数值骨架，多项式而不是指数。
 *
 * 旧版处处用 `1.09^depth`：门槛、怪血、装备数值各自指数增长还相乘，
 * Lv60 的战力直接飙到 6018 京（6e19）。改成 (1+0.075·(d-1))^1.6 后：
 * d=60 → 15 倍、d=100 → 30 倍、d=200 → 84 倍、d=600 → 400 倍，
 * 涨得慢但不停，永远不可能出现「京」以上的天文数字。
 */
export const ladder = (d: number) => (1 + 0.075 * Math.max(0, d - 1)) ** 1.6;

/** 第 d 层所需队伍战力 */
export const cpReq = (d: number) => 60 * ladder(d);

/**
 * 能下潜到的最深层数：由等级决定（Lv60 = 66 层）。
 * 没有这条上限时，只要战力略高于门槛就能一直往下滚，
 * 层数涨→装备涨→战力涨→层数再涨，几分钟就把数值滚成「京」。
 * 绑住之后：想更深，只能升级；想升级，只能去刷当前上限层。
 */
export const depthCap = (lv: number) => 6 + lv;
/** L → L+1 所需经验 */
/**
 * 经验也走多项式：100×(1+0.16·(lv-1))^2.2。
 * 旧版 400×1.2^lv 配指数掉落，会「越刷越快」；现在等级越高单级越久，
 * 纯挂机到 Lv60 约两小时，且不会因为层数一高就瞬间满级。
 */
export const expNeed = (lv: number) =>
  Math.round(90 * (1 + 0.16 * (lv - 1)) ** 2.2);
/** 单只小怪经验 */
export const killExp = (d: number) => 4 * ladder(d);
/** 单只小怪金币 */
export const killGold = (d: number) => 1.6 * ladder(d);
/** 敌人 DEF（GDD 只给了减伤结构，这里取 20d 作为闭合值） */
export const mobDef = (d: number) => 20 * d;

/**
 * 怪物血量/伤害同样长在深度阶梯上（约 0.57 / 0.03 倍门槛），
 * 不再跟着玩家 DPS 同步上涨——装备变强就能推进，跟不上就自然卡关。
 */
export const mobHp = (d: number) => 34 * ladder(d);
export const mobAtk = (d: number) => 2 * ladder(d);

// ---------------------------------------------------------------- 技能

export type SkillKind = 'aoe' | 'single' | 'buff';
export type StatusKey = 'break' | 'burn' | 'freeze' | 'bleed';

export type SkillDef = {
  id: string;
  cls: ClassKey;
  name: string;
  unlock: number;
  cd: number;
  /** Lv1 倍率 */
  mult: number;
  kind: SkillKind;
  status?: StatusKey;
  desc: string;
  /** 立即生效的 buff（影步） */
  buff?: { spd: number; dur: number; dodge: boolean };
  /** 持续伤害（星陨） */
  rain?: { dur: number; interval: number; mult: number };
};

export const SKILLS: SkillDef[] = [
  {
    id: 'zhangang',
    cls: 'warrior',
    name: '斩钢',
    unlock: 5,
    cd: 8,
    mult: 1.8,
    kind: 'aoe',
    desc: '扇形斩击，命中同层最多 6 个目标',
  },
  {
    id: 'yingbu',
    cls: 'warrior',
    name: '影步',
    unlock: 14,
    cd: 15,
    mult: 0,
    kind: 'buff',
    desc: '8 秒内攻速 +40%，并闪避一次致命伤',
    buff: { spd: 0.4, dur: 8, dodge: true },
  },
  {
    id: 'liedi',
    cls: 'warrior',
    name: '裂地',
    unlock: 32,
    cd: 12,
    mult: 2.2,
    kind: 'aoe',
    status: 'break',
    desc: '圆形震地，造成伤害并使目标破防 3 秒',
  },
  {
    id: 'duanyue',
    cls: 'warrior',
    name: '断岳',
    unlock: 48,
    cd: 30,
    mult: 5,
    kind: 'single',
    status: 'bleed',
    desc: '单体 500%，每损失 1% 生命额外 +4%，附加流血',
  },
  {
    id: 'huoyu',
    cls: 'mage',
    name: '火雨',
    unlock: 5,
    cd: 9,
    mult: 1.7,
    kind: 'aoe',
    status: 'burn',
    desc: '范围火雨，附加每秒 50% 燃烧 3 秒',
  },
  {
    id: 'bingsuo',
    cls: 'mage',
    name: '冰锁',
    unlock: 16,
    cd: 14,
    mult: 1.5,
    kind: 'aoe',
    status: 'freeze',
    desc: '范围冰锁，冻结目标 1.5 秒',
  },
  {
    id: 'xushi',
    cls: 'mage',
    name: '虚蚀',
    unlock: 34,
    cd: 18,
    mult: 3.2,
    kind: 'single',
    desc: '单体 320%，本次自带 50% 法术穿透',
  },
  {
    id: 'xingyun',
    cls: 'mage',
    name: '星陨',
    unlock: 50,
    cd: 45,
    mult: 1.8,
    kind: 'aoe',
    desc: '10 秒内每 0.6 秒对全场造成 180% 伤害',
    rain: { dur: 10, interval: 0.6, mult: 1.8 },
  },
];

export const skillById = (id: string) => SKILLS.find((s) => s.id === id);

/** 技能升级消耗：金币 300×1.55^L，残页 ceil(1.45^(L-1)) */
export const skillCost = (lv: number) => ({
  gold: 300 * 1.55 ** lv,
  pages: Math.ceil(1.45 ** (lv - 1)),
});

/** 技能等级上限：基础 10，每两颗大星 +1（最多 +5），天赋 W5 +3 */
export function skillLevelCap(star: number, w5: number) {
  return 10 + Math.min(5, Math.floor(starTier(star) / 2)) + w5;
}

// ---------------------------------------------------------------- 装备

export type SlotKey =
  | 'weapon'
  | 'head'
  | 'chest'
  | 'gloves'
  | 'boots'
  | 'trinket';

export type StatKey =
  | 'atk'
  | 'hp'
  | 'def'
  | 'spd'
  | 'cr'
  | 'cdmg'
  | 'cdr'
  | 'gold'
  | 'exp';

export type Quality = 0 | 1 | 2 | 3 | 4;

export const QUALITY_NAMES = ['凡铁', '精钢', '铭纹', '传承', '烬灭'];
export const QUALITY_COLORS = [
  '#9aa4b2',
  '#4a90d9',
  '#a06bd4',
  '#e08a3c',
  '#d9484c',
];
export const QUALITY_MULT = [1, 1.35, 1.85, 2.6, 3.6];
export const QUALITY_AFFIX = [0, 1, 2, 3, 3];

export const SLOTS: Record<ClassKey, { key: SlotKey; name: string }[]> = {
  warrior: [
    { key: 'weapon', name: '重剑' },
    { key: 'head', name: '头盔' },
    { key: 'chest', name: '重甲' },
    { key: 'gloves', name: '护手' },
    { key: 'boots', name: '战靴' },
    { key: 'trinket', name: '战徽' },
  ],
  mage: [
    { key: 'weapon', name: '法杖' },
    { key: 'head', name: '兜帽' },
    { key: 'chest', name: '法袍' },
    { key: 'gloves', name: '护腕' },
    { key: 'boots', name: '布履' },
    { key: 'trinket', name: '星石' },
  ],
};

/** 槽位主属性权重：item.power × 权重 = 数值 */
export const SLOT_MAIN: Record<SlotKey, Partial<Record<StatKey, number>>> = {
  weapon: { atk: 0.55 },
  head: { hp: 2.6, def: 0.22 },
  chest: { hp: 4, def: 0.4 },
  gloves: { atk: 0.16 },
  boots: { hp: 1.2 },
  trinket: {},
};

/**
 * 比率属性必须是「绝对值」，不能乘 item.power。
 * 旧版 `cr: 0.004 × power`（power 随层数指数涨）让暴击率涨到 470%、
 * 暴伤 2740%，再乘进战力公式 → 战力直接爆到 6018 京。
 * 现在暴击/攻速/暴伤按件给固定值，跟深度无关。
 */
export const SLOT_FLAT: Record<SlotKey, Partial<Record<StatKey, number>>> = {
  weapon: { cr: 0.015 },
  head: {},
  chest: {},
  gloves: { spd: 0.02 },
  boots: { spd: 0.025 },
  trinket: { cr: 0.02, cdmg: 0.1 },
};

/**
 * 装备强度系数：一件装备的数值 = 本层战力门槛 × 0.11 × 品质倍率。
 * 这样「同层一身装备 ≈ 0.55 倍门槛」，必须靠等级、强化、星级补足，
 * 而不会像旧版 0.5 那样，穿齐就能越过门槛无限下潜、把数值滚成天文数字。
 * 0.04 是实测值：同层六件穿满约 0.55~0.65 倍门槛，深度始终被等级卡住。
 */
export const ITEM_POWER_FACTOR = 0.08;

export type Affix = { key: StatKey; value: number };

export const AFFIX_POOL: {
  key: StatKey;
  min: number;
  max: number;
  pct?: boolean;
}[] = [
  { key: 'atk', min: 0.04, max: 0.12, pct: true },
  { key: 'hp', min: 0.05, max: 0.15, pct: true },
  { key: 'def', min: 0.05, max: 0.15, pct: true },
  { key: 'spd', min: 0.02, max: 0.06, pct: true },
  { key: 'cr', min: 0.01, max: 0.03 },
  { key: 'cdmg', min: 0.05, max: 0.15 },
  { key: 'cdr', min: 0.02, max: 0.06 },
  { key: 'gold', min: 0.05, max: 0.15, pct: true },
  { key: 'exp', min: 0.05, max: 0.15, pct: true },
];

export const STAT_NAMES: Record<StatKey, string> = {
  atk: '攻击',
  hp: '生命',
  def: '防御',
  spd: '攻速',
  cr: '暴击',
  cdmg: '暴伤',
  cdr: '冷却缩减',
  gold: '金币',
  exp: '经验',
};

export type SetKey = 'blade' | 'rift' | 'frost' | 'ember';

export type SetDef = {
  key: SetKey;
  name: string;
  /** 限定职业；both = 两职业通用 */
  cls: ClassKey | 'both';
  two: string;
  four: string;
};

/** 套装：只加「已有的」属性通道，不引入新概念，读数才好懂 */
export const SETS: SetDef[] = [
  {
    key: 'blade',
    name: '孤刃之誓',
    cls: 'warrior',
    two: '攻击 +12%',
    four: '暴击 +10%',
  },
  {
    key: 'rift',
    name: '裂隙回响',
    cls: 'mage',
    two: '攻击 +12%',
    four: '暴击伤害 +30%',
  },
  {
    key: 'frost',
    name: '霜誓',
    cls: 'both',
    two: '生命 +15%',
    four: '减伤 +8%',
  },
  {
    key: 'ember',
    name: '烬火',
    cls: 'both',
    two: '暴击伤害 +25%',
    four: '攻速 +10%',
  },
];

export const setByKey = (k: string) => SETS.find((s) => s.key === k);

export type Item = {
  id: string;
  cls: ClassKey;
  slot: SlotKey;
  quality: Quality;
  power: number;
  /**
   * 强化等级不存在装备上，存在「槽位」上（见 Meta.enh）。
   * 换装时等级留在格子里，所以新装备一穿上就继承当前强化。
   */
  major: Partial<Record<StatKey, number>>;
  affixes: Affix[];
  /** 套装标签：同套集齐 2/4 件触发效果 */
  set?: SetKey;
  /** 重铸次数：每洗一次涨价 */
  rerolls?: number;
  /**
   * 锁定：不会被自动装备顶掉、不会被满包替换、不会被熔炼。
   * 可选字段，旧存档里没有就是未锁。
   */
  lock?: boolean;
  /** 掉出这一件时的层数：数值重定标与图鉴都靠它反推 */
  depth: number;
};

/** 该层段掉落品质的平均倍率：用来把「同层一身」的强度归一化，别让深层高品装备白送一倍数值 */
export function avgQualityMult(d: number) {
  const w = qualityWeights(d);
  const total = w.reduce((a, b) => a + b, 0) || 1;
  return w.reduce((a, x, i) => a + (x / total) * QUALITY_MULT[i], 0);
}

/** 掉落品质权重（按层段） */
export function qualityWeights(d: number): number[] {
  if (d <= 30) return [62, 28, 9, 1, 0];
  if (d <= 80) return [45, 38, 14, 2.8, 0.2];
  if (d <= 140) return [30, 40, 24, 5.5, 0.5];
  if (d <= 200) return [18, 35, 33, 12, 2];
  return [8, 27, 40, 20, 5];
}

/** 强化：50×1.25^n 金币 + 强化石 ceil(1.12^n)（配套新金币曲线） */
export const enhanceCost = (n: number) => ({
  gold: 50 * 1.25 ** n,
  stone: Math.ceil(1.12 ** n),
});

/**
 * 星级：10 颗大星，每颗星 10 层，共 100 层。
 * 「一层星满」不再是终点——每点亮一颗大星要连点 10 次，满级是 10×10。
 * 属性只按层线性加（每层 +0.6%，满级 ×1.594），
 * 相比原来 1.25^9 = ×7.45 的指数爆炸是断崖式削弱。
 */
export const STAR_MAX = 100;
export const STAR_PER_TIER = 10;
/** 第 star 层属于第几颗大星（1..10） */
export const starTier = (star: number) =>
  Math.floor((Math.max(1, star) - 1) / STAR_PER_TIER) + 1;
/** 当前大星内已经点亮到第几层（1..10） */
export const starLayer = (star: number) =>
  ((Math.max(1, star) - 1) % STAR_PER_TIER) + 1;
/** 从 star 层升到 star+1 层的魂晶消耗：逐层小幅递增，100 层满约 3.7k 魂晶 */
export const starCost = (star: number) => Math.ceil(3 * 1.04 ** (star - 1));

// ---------------------------------------------------------------- 天赋

export type TalentEffect = {
  atkPct?: number;
  matkPct?: number;
  physSkill?: number;
  magicSkill?: number;
  defIgnore?: number;
  critDmg?: number;
  spdPct?: number;
  dodge?: number;
  cdr?: number;
  skillMult?: number;
  hpPct?: number;
  defPct?: number;
  reduce?: number;
  regen?: number;
  crit?: number;
  goldPct?: number;
  dropWeight?: number;
  soulPct?: number;
  skillCap?: number;
  big?: string;
};

export type TalentNode = {
  id: string;
  line: string;
  name: string;
  size: 'small' | 'mid' | 'big';
  max: number;
  per: string;
  effect: TalentEffect;
};

export const TALENT_LINES: { key: string; name: string; favor: string }[] = [
  { key: 'S', name: '力量 · 锋', favor: '战士全额生效' },
  { key: 'A', name: '敏捷 · 疾', favor: '战士全额，法师攻速减半' },
  { key: 'I', name: '智力 · 焰', favor: '法师全额生效' },
  { key: 'W', name: '意志 · 技能核心', favor: '双职业共用' },
  { key: 'V', name: '体质 · 骨', favor: '双职业共用' },
  { key: 'L', name: '幸运 · 缘', favor: '双职业共用' },
];

export const TALENTS: TalentNode[] = [
  {
    id: 'S1',
    line: 'S',
    name: '蛮力',
    size: 'small',
    max: 5,
    per: 'ATK +3%',
    effect: { atkPct: 0.03 },
  },
  {
    id: 'S2',
    line: 'S',
    name: '重击',
    size: 'small',
    max: 5,
    per: '物理技能伤害 +4%',
    effect: { physSkill: 0.04 },
  },
  {
    id: 'S3',
    line: 'S',
    name: '破防',
    size: 'small',
    max: 5,
    per: '无视 DEF 5%',
    effect: { defIgnore: 0.05 },
  },
  {
    id: 'S4',
    line: 'S',
    name: '狂怒',
    size: 'mid',
    max: 3,
    per: '连击≥30 时 ATK +3%',
    effect: { atkPct: 0.03 },
  },
  {
    id: 'S5',
    line: 'S',
    name: '巨力',
    size: 'mid',
    max: 3,
    per: '暴伤 +8%',
    effect: { critDmg: 0.08 },
  },
  {
    id: 'S6',
    line: 'S',
    name: '断岳',
    size: 'big',
    max: 1,
    per: '每 5 秒额外自动斩击 400%',
    effect: { big: 'autoSlash' },
  },
  {
    id: 'A1',
    line: 'A',
    name: '迅足',
    size: 'small',
    max: 5,
    per: '攻速 +2%',
    effect: { spdPct: 0.02 },
  },
  {
    id: 'A2',
    line: 'A',
    name: '残影',
    size: 'small',
    max: 5,
    per: '闪避 +1.2%',
    effect: { dodge: 0.012 },
  },
  {
    id: 'A3',
    line: 'A',
    name: '追击',
    size: 'small',
    max: 5,
    per: '击杀后 2s 攻速 +4%',
    effect: { spdPct: 0.02 },
  },
  {
    id: 'A4',
    line: 'A',
    name: '轻身',
    size: 'mid',
    max: 3,
    per: '受击后攻速 +5%',
    effect: { spdPct: 0.02 },
  },
  {
    id: 'A5',
    line: 'A',
    name: '疾风',
    size: 'mid',
    max: 3,
    per: '连击伤害 +2%',
    effect: { critDmg: 0.04 },
  },
  {
    id: 'A6',
    line: 'A',
    name: '瞬影',
    size: 'big',
    max: 1,
    per: '每 8 秒闪避一次并反击 200%',
    effect: { big: 'autoDodge' },
  },
  {
    id: 'I1',
    line: 'I',
    name: '灵智',
    size: 'small',
    max: 5,
    per: 'MATK +3%',
    effect: { matkPct: 0.03 },
  },
  {
    id: 'I2',
    line: 'I',
    name: '穿法',
    size: 'small',
    max: 5,
    per: '法术穿透 +4%',
    effect: { defIgnore: 0.04 },
  },
  {
    id: 'I3',
    line: 'I',
    name: '元素',
    size: 'small',
    max: 5,
    per: '法术技能伤害 +4%',
    effect: { magicSkill: 0.04 },
  },
  {
    id: 'I4',
    line: 'I',
    name: '秘能',
    size: 'mid',
    max: 3,
    per: '法术暴伤 +8%',
    effect: { critDmg: 0.08 },
  },
  {
    id: 'I5',
    line: 'I',
    name: '咏唱',
    size: 'mid',
    max: 3,
    per: '咏唱速度 +3%',
    effect: { spdPct: 0.03 },
  },
  {
    id: 'I6',
    line: 'I',
    name: '禁忌之名',
    size: 'big',
    max: 1,
    per: '法术暴击 25% 概率附加燃烧+破防',
    effect: { big: 'forbidden' },
  },
  {
    id: 'W1',
    line: 'W',
    name: '凝神',
    size: 'small',
    max: 5,
    per: '技能 CDR +1.5%',
    effect: { cdr: 0.015 },
  },
  {
    id: 'W2',
    line: 'W',
    name: '洞彻',
    size: 'small',
    max: 5,
    per: '技能倍率 +3%',
    effect: { skillMult: 0.03 },
  },
  {
    id: 'W3',
    line: 'W',
    name: '蓄势',
    size: 'small',
    max: 5,
    per: '技能释放后 3s ATK +2%',
    effect: { atkPct: 0.02 },
  },
  {
    id: 'W4',
    line: 'W',
    name: '通玄',
    size: 'mid',
    max: 3,
    per: 'CDR +2%',
    effect: { cdr: 0.02 },
  },
  {
    id: 'W5',
    line: 'W',
    name: '明心',
    size: 'mid',
    max: 3,
    per: '技能等级上限 +1',
    effect: { skillCap: 1 },
  },
  {
    id: 'W6',
    line: 'W',
    name: '万法归一',
    size: 'big',
    max: 1,
    per: 'CDR +20%，技能首放 ×1.5',
    effect: { cdr: 0.2, big: 'origin' },
  },
  {
    id: 'V1',
    line: 'V',
    name: '强健',
    size: 'small',
    max: 5,
    per: 'HP +4%',
    effect: { hpPct: 0.04 },
  },
  {
    id: 'V2',
    line: 'V',
    name: '铁皮',
    size: 'small',
    max: 5,
    per: 'DEF +5%',
    effect: { defPct: 0.05 },
  },
  {
    id: 'V3',
    line: 'V',
    name: '硬化',
    size: 'small',
    max: 5,
    per: '减伤 +1%',
    effect: { reduce: 0.01 },
  },
  {
    id: 'V4',
    line: 'V',
    name: '再生',
    size: 'mid',
    max: 3,
    per: '每 2s 回复 0.6% 生命',
    effect: { regen: 0.006 },
  },
  {
    id: 'V5',
    line: 'V',
    name: '血厚',
    size: 'mid',
    max: 3,
    per: 'HP<30% 减伤 +4%',
    effect: { reduce: 0.04 },
  },
  {
    id: 'V6',
    line: 'V',
    name: '不屈之躯',
    size: 'big',
    max: 1,
    per: '每 120s 免死一次',
    effect: { big: 'undying' },
  },
  {
    id: 'L1',
    line: 'L',
    name: '机敏',
    size: 'small',
    max: 5,
    per: '暴击率 +1%',
    effect: { crit: 0.01 },
  },
  {
    id: 'L2',
    line: 'L',
    name: '锐眼',
    size: 'small',
    max: 5,
    per: '暴伤 +6%',
    effect: { critDmg: 0.06 },
  },
  {
    id: 'L3',
    line: 'L',
    name: '拾荒',
    size: 'small',
    max: 5,
    per: '金币 +3%',
    effect: { goldPct: 0.03 },
  },
  {
    id: 'L4',
    line: 'L',
    name: '天眷',
    size: 'mid',
    max: 3,
    per: '紫以上掉落权重 ×1.04',
    effect: { dropWeight: 0.04 },
  },
  {
    id: 'L5',
    line: 'L',
    name: '奇遇',
    size: 'mid',
    max: 3,
    per: '魂晶/残页 +5%',
    effect: { soulPct: 0.05 },
  },
  {
    id: 'L6',
    line: 'L',
    name: '命运之刃',
    size: 'big',
    max: 1,
    per: '暴击 20% 概率再触发一次',
    effect: { big: 'fate' },
  },
];

export const talentById = (id: string) => TALENTS.find((t) => t.id === id);

// ---------------------------------------------------------------- 建筑

export type BuildingKey =
  | 'smith'
  | 'soulAltar'
  | 'herb'
  | 'observatory'
  | 'bank'
  | 'arena'
  | 'loom'
  | 'shrine';

export type BuildingDef = {
  key: BuildingKey;
  name: string;
  unlock: number;
  desc: string;
  /** 每级效果文案 */
  perLevel: (lv: number) => string;
};

export const BUILDINGS: BuildingDef[] = [
  {
    key: 'smith',
    name: '铁匠铺',
    unlock: 8,
    desc: '强化折扣 / 分解收益',
    perLevel: (lv) => `强化消耗 −${(lv * 3).toFixed(0)}%`,
  },
  {
    key: 'soulAltar',
    name: '魂坛',
    unlock: 12,
    desc: '魂晶产出',
    perLevel: (lv) => `${(0.6 * 1.22 ** (lv - 1)).toFixed(1)} /h`,
  },
  {
    key: 'herb',
    name: '药庐',
    unlock: 16,
    desc: '离线容量 / 层间回血',
    perLevel: (lv) => `离线上限 ${8 + lv}h，效率 +${(lv * 1.5).toFixed(0)}%`,
  },
  {
    key: 'observatory',
    name: '观星台',
    unlock: 22,
    desc: '掉落品质',
    perLevel: (lv) => `紫以上权重 +${(lv * 0.6).toFixed(1)}%`,
  },
  {
    key: 'bank',
    name: '钱庄',
    unlock: 28,
    desc: '金币产出',
    perLevel: (lv) => `${(40 * 1.22 ** (lv - 1)).toFixed(0)} /h`,
  },
  {
    key: 'arena',
    name: '演武场',
    unlock: 34,
    desc: '经验产出',
    perLevel: (lv) => `${(30 * 1.22 ** (lv - 1)).toFixed(0)} /h`,
  },
  {
    key: 'loom',
    name: '裂隙织机',
    unlock: 42,
    desc: '自动化（自动分解 / 自动换装）',
    perLevel: (lv) => (lv >= 5 ? '自动分解白装' : '—'),
  },
  {
    key: 'shrine',
    name: '祭坛',
    unlock: 55,
    desc: '轮回',
    perLevel: (lv) => `轮回收益 +${(lv * 3).toFixed(0)}%`,
  },
];

export const buildingCost = (lv: number) => Math.round(250 * 1.38 ** (lv - 1));
export const BUILDING_MAX = 30;

// ---------------------------------------------------------------- 副本

export type DungeonDef = {
  key: string;
  name: string;
  unlock: number;
  times: number;
  gold: number;
  stone: number;
  soul: number;
  pages: number;
  desc: string;
};

export const DUNGEONS: DungeonDef[] = [
  {
    key: 'shiku',
    name: '碎石窟',
    unlock: 10,
    times: 3,
    gold: 60,
    stone: 4,
    soul: 1,
    pages: 1,
    desc: '强化石为主',
  },
  {
    key: 'shuangya',
    name: '霜牙窟',
    unlock: 20,
    times: 3,
    gold: 180,
    stone: 8,
    soul: 2,
    pages: 2,
    desc: '魂晶与残页',
  },
  {
    key: 'canyue',
    name: '残月塔',
    unlock: 35,
    times: 2,
    gold: 600,
    stone: 16,
    soul: 4,
    pages: 4,
    desc: '高品质装备',
  },
  {
    key: 'liejie',
    name: '裂界之门',
    unlock: 50,
    times: 1,
    gold: 1800,
    stone: 30,
    soul: 8,
    pages: 8,
    desc: '大量魂晶',
  },
];

// ---------------------------------------------------------------- 格式化

const UNITS = ['', '万', '亿', '兆', '京'];

/** 中文大数：1946 → 1,946；15000 → 1.5万 */
export function fmt(n: number): string {
  if (!Number.isFinite(n)) return '∞';
  if (n < 0) return '-' + fmt(-n);
  if (n < 10000) return Math.round(n).toLocaleString('en-US');
  let i = 0;
  let v = n;
  while (v >= 10000 && i < UNITS.length - 1) {
    v /= 10000;
    i++;
  }
  return `${v.toFixed(v < 10 ? 2 : 1)}${UNITS[i]}`;
}

export function fmtPct(n: number, digits = 1) {
  return `${(n * 100).toFixed(digits)}%`;
}

// ---------------------------------------------------------------- 日常 / 成就 / 境界

export type QuestDef = {
  id: string;
  name: string;
  target: number;
  gold: number;
  stones: number;
  soul: number;
};

/** 每日任务：给「今天该干嘛」一个明确答案，也是每天回来的理由 */
export const DAILY_QUESTS: QuestDef[] = [
  {
    id: 'kill',
    name: '击杀 200 只怪',
    target: 200,
    gold: 200,
    stones: 4,
    soul: 0,
  },
  {
    id: 'floor',
    name: '推进 15 层',
    target: 15,
    gold: 170,
    stones: 2,
    soul: 1,
  },
  {
    id: 'enhance',
    name: '强化 20 次',
    target: 20,
    gold: 140,
    stones: 0,
    soul: 0,
  },
  {
    id: 'salvage',
    name: '分解 10 件装备',
    target: 10,
    gold: 110,
    stones: 3,
    soul: 0,
  },
  {
    id: 'dungeon',
    name: '挑战副本 2 次',
    target: 2,
    gold: 260,
    stones: 5,
    soul: 2,
  },
];

export type AchvDef = {
  id: string;
  name: string;
  desc: string;
  gold: number;
  stones: number;
};

export const ACHIEVEMENTS: AchvDef[] = [
  { id: 'd10', name: '初入裂隙', desc: '到达第 10 层', gold: 120, stones: 3 },
  { id: 'd30', name: '下潜者', desc: '到达第 30 层', gold: 320, stones: 6 },
  { id: 'd60', name: '深渊常客', desc: '到达第 60 层', gold: 900, stones: 15 },
  {
    id: 'd100',
    name: '裂隙行者',
    desc: '到达第 100 层',
    gold: 2600,
    stones: 40,
  },
  {
    id: 'k1000',
    name: '千杀',
    desc: '累计击杀 1000 只',
    gold: 500,
    stones: 10,
  },
  { id: 'e100', name: '匠人', desc: '累计强化 100 次', gold: 500, stones: 10 },
  { id: 'star5', name: '五星', desc: '任一角色到 5 星', gold: 500, stones: 10 },
  { id: 'r1', name: '轮回者', desc: '完成 1 次轮回', gold: 1500, stones: 30 },
];

/** 境界突破：每 20 级一道墙，突破后才继续升级 */
export type RealmDef = { name: string; soul: number; pages: number };

export const REALMS: RealmDef[] = [
  // 第一档刻意压得很低：Lv20 时魂晶来源还很少（魂坛离线 0.6/h、日任务 3/天），
  // 要 20 魂晶会让玩家卡两天才第一次摸到「境界」，体验断层。
  { name: '淬体', soul: 8, pages: 4 },
  { name: '通脉', soul: 60, pages: 30 },
  { name: '凝魂', soul: 180, pages: 90 },
  { name: '化境', soul: 500, pages: 260 },
  { name: '破界', soul: 1400, pages: 700 },
];

/** 当前境界的等级上限 */
export const realmLevelCap = (realm: number) => 20 * (realm + 1);

/** 图鉴条目：职业 × 部位 × 品质，共 60 种 */
export const CODEX_MAX = 60;

// ---------------------------------------------------------------- 挂机：宝箱 / 词缀 / 远征 / 图鉴

/** 挂机宝箱：每 10 分钟攒一个，最多叠 6 个，回来一次开完 */
export const CHEST_SECONDS = 600;
export const CHEST_MAX = 6;

/** 层词缀：进场时随机一个，挂在当前层上，影响怪的血攻与掉落 */
export type FloorModKey = 'none' | 'fury' | 'rich' | 'barren' | 'tide';
export type FloorModDef = {
  key: FloorModKey;
  name: string;
  desc: string;
  /** 怪血倍率 */
  hp: number;
  /** 怪攻倍率 */
  atk: number;
  gold: number;
  exp: number;
  drop: number;
};

/**
 * 战术人格：纯挂机时替你做完所有决策。
 * 玩家设一次，之后离线几小时也按这套性格推进——所以人格的差异必须落在
 * 「退不退层 / 收益高低 / 打得狠不狠」上，不能是需要现场操作的机制。
 */
export type DoctrineKey = 'wolf' | 'hunter' | 'scavenger';

export type DoctrineDef = {
  key: DoctrineKey;
  name: string;
  tag: string;
  desc: string;
  /** 金币收益倍率 */
  gold: number;
  /** 经验收益倍率 */
  exp: number;
  /** 攻击力倍率 */
  atk: number;
  /** 触发退层时退几层；0 = 原地重来 */
  retreat: number;
  /** 连续失败几次才触发退层 */
  patience: number;
};

export const DOCTRINES: DoctrineDef[] = [
  {
    key: 'wolf',
    name: '孤狼',
    tag: '只进不退',
    desc: '伤害 +12% · 收益 +10%，被击退也原地重来，代价是永远卡在打不过的那层',
    gold: 1.1,
    exp: 1.1,
    atk: 1.12,
    retreat: 0,
    patience: 99,
  },
  {
    key: 'hunter',
    name: '猎手',
    tag: '稳扎稳打',
    desc: '卡关两次退一层，收益与推进最平衡，适合大多数时候开着不管',
    gold: 1,
    exp: 1,
    atk: 1,
    retreat: 1,
    patience: 2,
  },
  {
    key: 'scavenger',
    name: '拾荒',
    tag: '闷声发财',
    desc: '金币 +35% · 经验 -10%，卡一次就退两层，推进慢但攒钱最快',
    gold: 1.35,
    exp: 0.9,
    atk: 0.96,
    retreat: 2,
    patience: 1,
  },
];

export const doctrineByKey = (k: string) =>
  DOCTRINES.find((d) => d.key === k) ?? DOCTRINES[1];

/** 自动整理：挂机几小时回来不该还要手动清包 */
export type AutoRules = {
  /** 品质 >= 该值自动上锁；6 = 关闭 */
  lockQuality: number;
  /** 低于「同部位最高评分 × 该比例」直接熔；0 = 关闭 */
  meltBelow: number;
  /** 每个「职业-部位」最多保留几件未锁的 */
  keepBest: number;
};

export const DEFAULT_AUTO_RULES: AutoRules = {
  lockQuality: 6,
  meltBelow: 0,
  keepBest: 0,
};

export const FLOOR_MODS: FloorModDef[] = [
  {
    key: 'none',
    name: '平静',
    desc: '无额外效果',
    hp: 1,
    atk: 1,
    gold: 1,
    exp: 1,
    drop: 1,
  },
  {
    key: 'fury',
    name: '狂暴',
    desc: '怪攻 +30% · 掉落 +50%',
    hp: 1,
    atk: 1.3,
    gold: 1.1,
    exp: 1,
    drop: 1.5,
  },
  {
    key: 'rich',
    name: '富矿',
    desc: '金币 +60% · 怪血 +25%',
    hp: 1.25,
    atk: 1,
    gold: 1.6,
    exp: 1,
    drop: 1,
  },
  {
    key: 'barren',
    name: '贫瘠',
    desc: '怪血 -20% · 怪攻 -10% · 经验 -20%',
    hp: 0.8,
    atk: 0.9,
    gold: 0.9,
    exp: 0.8,
    drop: 1,
  },
  {
    key: 'tide',
    name: '灵潮',
    desc: '经验 +50% · 掉落 -20%',
    hp: 1,
    atk: 1,
    gold: 1,
    exp: 1.5,
    drop: 0.8,
  },
];

export const NO_MOD = FLOOR_MODS[0];

/** 重掷词缀的价格：跟着层数涨，避免低层无限刷「富矿」 */
/** 重掷词缀：跟着本层门槛走，别用 1.06^depth（那是指数） */
export const modRerollCost = (depth: number) => Math.round(cpReq(depth) * 2);

/** 远征：派人出去 N 小时，回来带资源（按当前层数结算） */
export type ExpeditionDef = { hours: number; soul: number; name: string };
export const EXPEDITIONS: ExpeditionDef[] = [
  { hours: 2, soul: 3, name: '短途探查' },
  { hours: 4, soul: 8, name: '深入裂隙' },
  { hours: 8, soul: 20, name: '深渊远征' },
];

/** 图鉴分档：2 职业 × 6 部位 = 每档 12 格，集齐领奖 */
export type CodexTier = {
  quality: number;
  need: number;
  gold: number;
  stones: number;
  soul: number;
};
export const CODEX_TIERS: CodexTier[] = [
  { quality: 0, need: 12, gold: 150, stones: 4, soul: 1 },
  { quality: 1, need: 12, gold: 420, stones: 10, soul: 3 },
  { quality: 2, need: 12, gold: 1300, stones: 20, soul: 8 },
  { quality: 3, need: 12, gold: 3500, stones: 40, soul: 18 },
  { quality: 4, need: 12, gold: 9000, stones: 80, soul: 40 },
];

/** 图鉴总进度加成：每集齐 12 格，全队金币 +1% */
export const codexGoldBonus = (collected: number) =>
  Math.floor(collected / 12) * 0.01;
