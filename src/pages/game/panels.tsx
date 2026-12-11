import { useState, type ReactNode } from 'react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

import { BUILDING_ICON, QUALITY_FRAME, equipIcon } from './assets';
import {
  BUILDINGS,
  BUILDING_MAX,
  CLASSES,
  DUNGEONS,
  DOCTRINES,
  EXPEDITIONS,
  QUALITY_COLORS,
  QUALITY_NAMES,
  SKILLS,
  SLOTS,
  REALMS,
  STAT_NAMES,
  STAR_MAX,
  STAR_PER_TIER,
  setByKey,
  TALENTS,
  TALENT_LINES,
  buildingCost,
  enhanceCost,
  fmt,
  fmtPct,
  killExp,
  killGold,
  skillCost,
  skillLevelCap,
  starCost,
  starLayer,
  starTier,
  type ClassKey,
  type SlotKey,
  type StatKey,
} from './data';
import {
  REBIRTH_BONUS,
  REBIRTH_DEPTH,
  derive,
  gearScore,
  rerollCost,
  type Game,
  type Snapshot,
} from './engine';

const PCT_STATS: StatKey[] = [
  'cr',
  'cdmg',
  'cdr',
  'gold',
  'exp',
  'atk',
  'hp',
  'def',
  'spd',
];
/** 主属性里以比率存的三项，直接 fmt 会显示成 0（比如冷却缩减 7% 变 +0） */
const MAJOR_PCT = new Set<StatKey>(['cr', 'cdmg', 'cdr']);

function majorText(key: StatKey, value: number) {
  return MAJOR_PCT.has(key)
    ? `+${(value * 100).toFixed(1)}%`
    : `+${fmt(value)}`;
}

/** 强化每级 +6%，这里只算强化带来的那部分，用来在背包里对照 */
const enhDelta = (value: number, lv: number) => value * 0.06 * lv;

/** 剩余时长：远征用，超过 1 小时显示 h+m */
const fmtLeft = (ms: number) => {
  const total = Math.ceil(ms / 60000);
  const h = Math.floor(total / 60);
  const m = total % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
};

/** 时间线用：只显示时分，跨天也看得懂「这一夜是什么时候发生的」 */
const clockOf = (at: number) => {
  const d = new Date(at);
  return `${String(d.getHours()).padStart(2, '0')}:${String(
    d.getMinutes(),
  ).padStart(2, '0')}`;
};

const LOG_COLOR: Record<string, string> = {
  fail: '#d9484c',
  drop: '#e0b34c',
  realm: '#c9a3ff',
  mile: '#ffc857',
  melt: '#9aa4b2',
  idle: '#8aa0b8',
  event: '#7fd6a3',
};

/** 主属性：合计值 + 金色标注强化贡献，一眼能看出换了这件是赚还是亏 */
function MajorStats({
  major,
  lv,
}: {
  major: Partial<Record<StatKey, number>>;
  lv: number;
}) {
  return (
    <>
      {Object.entries(major).map(([k, v]) => {
        const key = k as StatKey;
        const bonus = enhDelta(v, lv);
        return (
          <span key={k}>
            {STAT_NAMES[key]}
            {majorText(key, v + bonus)}
            {lv > 0 && (
              <span className='text-[#ffc857]/85'>
                （强化 +
                {MAJOR_PCT.has(key)
                  ? `${(bonus * 100).toFixed(1)}%`
                  : fmt(bonus)}
                ）
              </span>
            )}
          </span>
        );
      })}
    </>
  );
}

/** 强化等级标签：槽位等级 0 也写上「未强化」，免得看着像没生效 */
function EnhTag({ lv }: { lv: number }) {
  if (lv <= 0) {
    return (
      <span className='shrink-0 rounded bg-muted/60 px-1 text-[9px] leading-4 text-muted-foreground/70'>
        未强化
      </span>
    );
  }
  return (
    <span className='shrink-0 rounded bg-[#ffc857]/15 px-1 font-mono text-[9px] leading-4 text-[#ffc857]'>
      强化 +{lv}
    </span>
  );
}

export type PanelKey =
  | 'hero'
  | 'gear'
  | 'bag'
  | 'talent'
  | 'skill'
  | 'star'
  | 'dungeon'
  | 'idle'
  | 'daily'
  | 'camp'
  | 'codex'
  | 'report';

export const PANELS: { key: PanelKey; name: string }[] = [
  { key: 'hero', name: '角色' },
  { key: 'gear', name: '装备' },
  { key: 'bag', name: '背包' },
  { key: 'talent', name: '天赋' },
  { key: 'skill', name: '技能' },
  { key: 'star', name: '星级' },
  { key: 'dungeon', name: '副本' },
  { key: 'idle', name: '挂机' },
  { key: 'daily', name: '日常' },
  { key: 'camp', name: '孤营' },
  { key: 'codex', name: '图鉴' },
  { key: 'report', name: '战报' },
];

const card = 'rounded-lg border border-border/60 bg-card/60 p-2.5';
const label = 'text-[11px] text-muted-foreground';
const row = 'flex items-center justify-between gap-2 text-xs';

/**
 * 装备小图标：品质底框垫底 + 槽位图叠在上面。
 * 底框本身是不透明色块，所以压到 45% 当光晕用，太实会把像素图吃掉。
 */
export function ItemIcon({
  cls,
  slot,
  quality,
  enhance = 0,
  size = 34,
}: {
  cls: ClassKey;
  slot: SlotKey;
  quality: number;
  /** 强化等级：>0 时右下角挂 +N 角标 */
  enhance?: number;
  size?: number;
}) {
  return (
    <span
      className='relative inline-flex shrink-0 items-center justify-center'
      style={{ width: size, height: size }}
    >
      <img
        src={QUALITY_FRAME[quality]}
        alt=''
        draggable={false}
        className='absolute inset-0 size-full opacity-60'
      />
      <img
        src={equipIcon(cls, slot)}
        alt=''
        draggable={false}
        className='relative h-[86%] w-[86%] object-contain'
        style={{ imageRendering: 'pixelated' }}
      />
      {enhance > 0 && (
        <span
          className='pointer-events-none absolute -bottom-0.5 -right-0.5 rounded-sm bg-black/85 px-[2px] font-mono leading-[10px] text-[#ffc857]'
          style={{ fontSize: Math.max(8, Math.round(size * 0.26)) }}
        >
          +{enhance}
        </span>
      )}
    </span>
  );
}

function StatLine({ name, value }: { name: string; value: string }) {
  return (
    <div className={row}>
      <span className={label}>{name}</span>
      <span className='font-mono text-foreground/90'>{value}</span>
    </div>
  );
}

function HeroPanel({ game, snap }: { game: Game; snap: Snapshot }) {
  const m = game.meta;
  return (
    <div className='space-y-2'>
      <div className={card}>
        <div className={row}>
          <span className='text-xs font-medium'>共享等级</span>
          <span className='font-mono text-sm'>Lv {snap.level}</span>
        </div>
        <div className='mt-1.5 h-1.5 overflow-hidden rounded bg-muted'>
          <div
            className='h-full bg-[#d9484c] transition-[width]'
            style={{
              width: `${Math.min(100, (snap.exp / snap.expMax) * 100).toFixed(1)}%`,
            }}
          />
        </div>
        <div className='mt-1 flex justify-between text-[11px] text-muted-foreground'>
          <span>
            {fmt(snap.exp)} / {fmt(snap.expMax)}
          </span>
          <span>战力 {fmt(snap.cp)}</span>
        </div>
        {snap.level >= snap.levelCap && (
          <div className='mt-1 text-[11px] text-[#e0b34c]'>
            {snap.levelCap < snap.realmCap
              ? '已到当前深度给的等级上限，再往下打一层就会放宽'
              : '已到境界等级上限，去「日常」突破境界'}
          </div>
        )}
        <div className='mt-1 text-[11px] text-muted-foreground'>
          第 {snap.depth} 层门槛 {fmt(snap.req)}
          {snap.depth >= snap.depthCap ? (
            <span className='ml-2 text-[#e0b34c]'>
              · 等级不足，上限 {snap.depthCap} 层
            </span>
          ) : (
            snap.cp >= snap.req * 1.6 && (
              <span className='ml-1 text-[#e0b34c]'>碾压中</span>
            )
          )}
        </div>
      </div>

      {(Object.keys(CLASSES) as ClassKey[]).map((cls) => {
        const hero = snap.heroMeta[cls];
        const dv = derive(m, cls);
        return (
          <div key={cls} className={cn(card, !hero.unlocked && 'opacity-40')}>
            <div className='mb-1.5 flex items-baseline justify-between'>
              <span className='text-xs font-medium'>
                {CLASSES[cls].name}
                <span className='ml-1 text-[11px] text-muted-foreground'>
                  {CLASSES[cls].role}
                </span>
              </span>
              <span className='font-mono text-[11px] text-[#e0b34c]'>
                ★{starTier(hero.star)}
                <span className='ml-1 text-muted-foreground'>
                  {starLayer(hero.star)}/{STAR_PER_TIER}
                </span>
              </span>
            </div>
            {hero.unlocked && (
              <div className='mb-1.5 flex gap-1'>
                {SLOTS[cls].map((slot) => {
                  const it = snap.gear[cls][slot.key];
                  return it ? (
                    <ItemIcon
                      key={slot.key}
                      cls={cls}
                      slot={slot.key}
                      quality={it.quality}
                      enhance={snap.enh[cls][slot.key] ?? 0}
                      size={22}
                    />
                  ) : (
                    <span
                      key={slot.key}
                      title={slot.name}
                      className='size-[22px] rounded-sm bg-muted/40'
                    />
                  );
                })}
              </div>
            )}
            {hero.unlocked ? (
              <div className='grid grid-cols-2 gap-x-3'>
                <StatLine name='攻击' value={fmt(dv.atk)} />
                <StatLine name='生命' value={fmt(dv.hpMax)} />
                <StatLine name='防御' value={fmt(dv.def)} />
                <StatLine name='攻速' value={dv.spd.toFixed(2)} />
                <StatLine name='暴击' value={fmtPct(dv.cr)} />
                <StatLine name='暴伤' value={fmtPct(dv.cdmg, 0)} />
                <StatLine name='冷却' value={fmtPct(dv.cdr)} />
                <StatLine name='战力' value={fmt(dv.cp)} />
              </div>
            ) : (
              <p className='text-[11px] text-muted-foreground'>Lv25 解锁</p>
            )}
          </div>
        );
      })}
    </div>
  );
}

function GearPanel({ game, snap }: { game: Game; snap: Snapshot }) {
  const [cls, setCls] = useState<ClassKey>(snap.cls);
  return (
    <div className='space-y-2'>
      <div className='flex items-center gap-1'>
        {(Object.keys(CLASSES) as ClassKey[]).map((c) => (
          <button
            key={c}
            onClick={() => setCls(c)}
            className={cn(
              'rounded px-2 py-1 text-[11px]',
              cls === c
                ? 'bg-[#d9484c]/15 text-foreground'
                : 'text-muted-foreground',
            )}
          >
            {CLASSES[c].name}
          </button>
        ))}
        <Button
          size='sm'
          variant='outline'
          className='ml-auto h-6 px-2 text-[11px]'
          onClick={() => {
            const r = game.enhanceAll(cls);
            const tail =
              r.gap > 0
                ? `还有部位落后 ${r.gap} 级，整体再升一级需 ${r.needStone} 石`
                : '全部位已齐平';
            if (r.levels > 0) {
              toast(`强化 ${r.levels} 次`, {
                description: `消耗 ${fmt(r.gold)} 金币 / ${r.stone} 强化石 · ${tail}`,
              });
            } else if (r.blocked === 'stone') {
              toast.error('强化石不足', {
                description: `整体再升一级还差 ${r.needStone} 石`,
              });
            } else if (r.blocked === 'gold') {
              toast.error('金币不足', {
                description: `整体再升一级还差 ${fmt(r.needGold)} 金币`,
              });
            } else {
              toast.error('没有可强化的部位', {
                description: '先穿装备再一键强化',
              });
            }
          }}
        >
          一键强化
        </Button>
      </div>
      {SLOTS[cls].map((slot) => {
        const item = snap.gear[cls][slot.key];
        // 强化等级读槽位，不读装备——换装备后这里的数字不会归零
        const lv = snap.enh[cls][slot.key] ?? 0;
        const cost = item ? enhanceCost(lv) : null;
        const smith = snap.buildings.smith ?? 0;
        const goldCost = cost
          ? Math.round(cost.gold * (1 - Math.min(0.45, smith * 0.03)))
          : 0;
        const canAfford =
          !!cost && snap.gold >= goldCost && snap.stones >= cost.stone;
        return (
          <div
            key={slot.key}
            className={cn(
              card,
              'flex gap-2',
              item?.lock && 'ring-1 ring-[#e0b34c]/35',
            )}
          >
            {item ? (
              <ItemIcon
                cls={cls}
                slot={slot.key}
                quality={item.quality}
                enhance={lv}
                size={38}
              />
            ) : (
              <span className='flex size-[38px] shrink-0 items-center justify-center rounded bg-muted/40 text-[10px] text-muted-foreground'>
                空
              </span>
            )}
            <div className='min-w-0 flex-1'>
              <div className={row}>
                <span
                  className='truncate text-xs'
                  style={{
                    color: item ? QUALITY_COLORS[item.quality] : undefined,
                  }}
                >
                  {slot.name}
                  {item && `·${QUALITY_NAMES[item.quality]}`}
                </span>
                <div className='flex shrink-0 items-center gap-1'>
                  {item ? (
                    <EnhTag lv={lv} />
                  ) : (
                    <span className='font-mono text-[11px] text-muted-foreground'>
                      —
                    </span>
                  )}
                  {item && (
                    <button
                      onClick={() => game.toggleLock(item.id)}
                      title={
                        item.lock
                          ? '已锁定：自动换装不会顶掉这件'
                          : '锁定这件，避免被自动换装顶掉'
                      }
                      className={cn(
                        'rounded px-1 text-[10px] leading-4 transition-colors',
                        item.lock
                          ? 'bg-[#e0b34c]/20 text-[#e0b34c]'
                          : 'text-muted-foreground/50 hover:text-foreground',
                      )}
                    >
                      {item.lock ? '已锁' : '锁定'}
                    </button>
                  )}
                </div>
              </div>
              {item ? (
                <>
                  <div className='mt-0.5 flex flex-wrap gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground'>
                    <MajorStats major={item.major} lv={lv} />
                    {item.affixes.map((a, i) => (
                      <span key={i} className='text-[#7fb2d9]'>
                        {STAT_NAMES[a.key]}
                        {PCT_STATS.includes(a.key)
                          ? `+${(a.value * 100).toFixed(1)}%`
                          : `+${fmt(a.value)}`}
                      </span>
                    ))}
                  </div>
                  <Button
                    size='sm'
                    variant='outline'
                    className={cn(
                      'mt-1 h-6 w-full text-[11px]',
                      !canAfford && 'text-muted-foreground',
                    )}
                    disabled={!canAfford}
                    onClick={() => game.enhance(slot.key, cls)}
                  >
                    {canAfford
                      ? `强化 +${lv + 1} · ${fmt(goldCost)} 金 / ${cost!.stone} 石`
                      : snap.gold < goldCost
                        ? `金币不足 · 还差 ${fmt(goldCost - snap.gold)}`
                        : `强化石不足 · 还差 ${cost!.stone - snap.stones}`}
                  </Button>
                </>
              ) : (
                <p className='mt-1 text-[10px] text-muted-foreground'>
                  还没掉落，继续推层
                </p>
              )}
            </div>
          </div>
        );
      })}
      <p className='px-1 text-[10px] text-muted-foreground'>
        强化加在格子上：换装、分解都不会掉级。掉落的装备比身上强就自动穿上，被换下的回包；
        锁定的部位不会被自动换装覆盖。
      </p>
    </div>
  );
}

function BagPanel({ game, snap }: { game: Game; snap: Snapshot }) {
  // 300 格里按评分从高到低排：低价值会被自动替换，人只需要盯最上面那几件
  const bag = [...snap.bag].sort(
    (a, b) => gearScore(b, b.cls) - gearScore(a, a.cls),
  );
  return (
    <div className='space-y-2'>
      <div className={cn(card, 'flex items-center justify-between gap-2')}>
        <div className='text-[11px]'>
          <div>
            背包 <span className='font-mono text-foreground'>{bag.length}</span>
            <span className='text-muted-foreground'> / {snap.bagMax}</span>
          </div>
          <div className='text-[10px] text-muted-foreground'>
            自动装备 {snap.autoEquip ? '开' : '关'} · 满包按评分替换低价值
          </div>
        </div>
        <div className='flex gap-1'>
          <Button
            size='sm'
            variant={snap.autoEquip ? 'default' : 'outline'}
            className='h-6 px-2 text-[11px]'
            onClick={() => game.setAutoEquip(!snap.autoEquip)}
          >
            {snap.autoEquip ? '自动' : '手动'}
          </Button>
          <Button
            size='sm'
            variant='outline'
            className='h-6 px-2 text-[11px]'
            disabled={bag.every((x) => x.lock)}
            onClick={() => {
              const r = game.salvageJunk();
              if (r.count) {
                toast(`熔炼 ${r.count} 件`, {
                  description: `+${fmt(r.gold)} 金币 · 每格最强与已加锁的都留着`,
                });
              } else {
                toast('没有可熔的装备', {
                  description: '每个部位只剩最强的一件，其余都已加锁',
                });
              }
            }}
          >
            一键熔炼
          </Button>
        </div>
      </div>

      {bag.length === 0 && (
        <p
          className={cn(
            card,
            'py-6 text-center text-[11px] text-muted-foreground',
          )}
        >
          背包空着。小怪 14%、精英 50%、首领必掉，会自动收进来。
        </p>
      )}

      {bag.map((item) => {
        const slotName =
          SLOTS[item.cls].find((s) => s.key === item.slot)?.name ?? item.slot;
        const worn = snap.gear[item.cls][item.slot];
        const score = gearScore(item, item.cls);
        const better = !worn || score > gearScore(worn, item.cls);
        // 这件穿上去会继承该格子的强化等级
        const lv = snap.enh[item.cls][item.slot] ?? 0;
        return (
          <div
            key={item.id}
            className={cn(
              card,
              'flex items-start gap-2',
              item.lock && 'ring-1 ring-[#e0b34c]/35',
            )}
          >
            <ItemIcon
              cls={item.cls}
              slot={item.slot}
              quality={item.quality}
              enhance={lv}
              size={34}
            />
            <div className='min-w-0 flex-1'>
              <div className='flex items-center gap-1'>
                <span
                  className='min-w-0 flex-1 truncate text-[11px]'
                  style={{ color: QUALITY_COLORS[item.quality] }}
                >
                  {CLASSES[item.cls].name} · {slotName} ·{' '}
                  {QUALITY_NAMES[item.quality]}
                </span>
                <button
                  onClick={() => game.toggleLock(item.id)}
                  title={
                    item.lock
                      ? '已锁定：不会被自动换装顶掉，也不会被熔炼'
                      : '锁定这件，避免被顶掉或熔炼'
                  }
                  className={cn(
                    'shrink-0 rounded px-1 text-[10px] leading-4 transition-colors',
                    item.lock
                      ? 'bg-[#e0b34c]/20 text-[#e0b34c]'
                      : 'text-muted-foreground/50 hover:text-foreground',
                  )}
                >
                  {item.lock ? '已锁' : '锁定'}
                </button>
              </div>
              <div className='mt-0.5 flex flex-wrap items-center gap-1'>
                <EnhTag lv={lv} />
                {item.set && (
                  <span className='shrink-0 rounded bg-[#c9a3ff]/15 px-1 text-[9px] leading-4 text-[#c9a3ff]'>
                    {setByKey(item.set)?.name}
                  </span>
                )}
                {better && (
                  <span className='shrink-0 rounded bg-[#d9484c]/20 px-1 text-[9px] leading-4 text-[#ff8a8e]'>
                    更强
                  </span>
                )}
              </div>
              {/* 主属性 + 词缀全列：背包里点开就能比，不用穿上去试 */}
              <div className='mt-0.5 flex flex-wrap gap-x-2 gap-y-0.5 text-[10px] text-muted-foreground'>
                <MajorStats major={item.major} lv={lv} />
                {item.affixes.map((a, i) => (
                  <span key={i} className='text-[#7fb2d9]'>
                    {STAT_NAMES[a.key]}
                    {PCT_STATS.includes(a.key)
                      ? `+${(a.value * 100).toFixed(1)}%`
                      : `+${fmt(a.value)}`}
                  </span>
                ))}
              </div>
              <div className='text-[9px] text-muted-foreground/60'>
                评分 {fmt(score)} · 强度 {fmt(item.power)}
                {worn && ` · 身上 ${fmt(gearScore(worn, item.cls))}`}
              </div>
            </div>
            <div className='flex shrink-0 flex-col gap-1'>
              <button
                onClick={() => game.wear(item)}
                className='rounded bg-[#d9484c]/15 px-1.5 text-[10px] text-foreground hover:bg-[#d9484c]/30'
              >
                穿上
              </button>
              {item.quality > 0 && (
                <button
                  onClick={() => {
                    const r = game.reroll(item.id);
                    const cost = rerollCost(item);
                    if (r.ok) {
                      toast('词缀已重洗', {
                        description: `消耗 ${fmt(cost.gold)} 金币 / ${cost.soul} 魂晶`,
                      });
                    } else if (r.reason === 'gold') {
                      toast.error('金币不足', {
                        description: `还差 ${fmt(cost.gold - snap.gold)} 金币`,
                      });
                    } else if (r.reason === 'soul') {
                      toast.error('魂晶不足', {
                        description: `还差 ${cost.soul - snap.soul} 魂晶`,
                      });
                    }
                  }}
                  className='rounded bg-[#c9a3ff]/15 px-1.5 text-[10px] text-[#c9a3ff] hover:bg-[#c9a3ff]/25'
                >
                  重铸 {fmt(rerollCost(item).gold)}
                </button>
              )}
              <button
                disabled={item.lock}
                title={item.lock ? '已锁定，先解锁再分解' : undefined}
                onClick={() => {
                  const r = game.salvage(item.id);
                  if (r.ok) {
                    toast(`已分解 · +${fmt(r.gain)} 金币`, {
                      description: '强化等级在格子上，不会跟着装备走',
                    });
                  } else if (r.reason === 'locked') {
                    toast.error('装备已锁定', {
                      description: '先把标题右边的「已锁」点开',
                    });
                  }
                }}
                className={cn(
                  'rounded bg-muted px-1.5 text-[10px] text-muted-foreground',
                  item.lock
                    ? 'cursor-not-allowed opacity-40'
                    : 'hover:text-foreground',
                )}
              >
                分解
              </button>
            </div>
          </div>
        );
      })}
      <p className='px-1 text-[10px] leading-4 text-muted-foreground'>
        包满 {snap.bagMax}{' '}
        后，只有评分高于包内垫底的新掉落才配留下，被顶掉的那件直接熔成金币与强化石。
        锁定后既不会被顶掉，也不会被一键熔炼碰；一键熔炼每格留最强的一件。
        强化等级存在格子上，换装、分解都不会掉级。
      </p>
    </div>
  );
}

// 小工具：面板内选职业页签
function TalentPanel({ game, snap }: { game: Game; snap: Snapshot }) {
  // 读 snap 而不是 game.meta：React Compiler 会把只依赖 game 的组件自动 memo，
  // 可变对象改了也不会重渲染（这是「点完天赋不实时更新」的真正原因）。
  const talents = snap.talents;
  const points = snap.talentTotal;
  const left = snap.talentLeft;
  const pick = (id: string) => {
    const r = game.addTalent(id);
    if (r.ok) return;
    const msg =
      r.reason === 'points'
        ? `没有可用天赋点（每 2 级 +1，当前 Lv${snap.level} → ${points} 点）`
        : r.reason === 'prereq'
          ? '要先点满本线的中节点'
          : r.reason === 'max'
            ? '这一条已经满了'
            : '这一条暂时点不了';
    toast.error('加不了点', { description: msg });
  };
  return (
    <div className='space-y-2'>
      <div className={cn(card, row)}>
        <span className='text-xs'>
          天赋点 <span className='font-mono text-foreground'>{left}</span>
          <span className='text-muted-foreground'> / {points}</span>
        </span>
        <Button
          size='sm'
          variant='ghost'
          className='h-6 text-[11px]'
          onClick={() => game.resetTalents()}
        >
          重置
        </Button>
      </div>
      {left <= 0 && (
        <p className='px-1 text-[11px] text-muted-foreground'>
          暂无点数：角色每升 2 级给 1 点，主线推层升级后回来点。
        </p>
      )}
      {TALENT_LINES.map((line) => (
        <div key={line.key} className={card}>
          <div className='mb-1 flex items-baseline justify-between'>
            <span className='text-xs font-medium'>{line.name}</span>
            <span className='text-[10px] text-muted-foreground'>
              {line.favor}
            </span>
          </div>
          <div className='space-y-1'>
            {TALENTS.filter((t) => t.line === line.key).map((node) => {
              const lv = talents[node.id] ?? 0;
              const midsDone = TALENTS.filter(
                (t) => t.line === node.line && t.size === 'mid',
              ).every((t) => (talents[t.id] ?? 0) >= t.max);
              const can = lv < node.max && (node.size !== 'big' || midsDone);
              const ready = can && left > 0;
              return (
                <div
                  key={node.id}
                  className={cn(row, 'rounded px-1 py-0.5 hover:bg-muted/40')}
                >
                  <span className='min-w-0 truncate text-[11px]'>
                    <span className='text-muted-foreground'>{node.id}</span>{' '}
                    {node.name}
                    <span className='ml-1 text-[10px] text-muted-foreground'>
                      {node.per}
                    </span>
                  </span>
                  <button
                    onClick={() => pick(node.id)}
                    className={cn(
                      'shrink-0 rounded px-1.5 font-mono text-[11px]',
                      lv >= node.max
                        ? 'text-[#e0b34c]'
                        : ready
                          ? 'bg-[#d9484c]/15 text-foreground hover:bg-[#d9484c]/25'
                          : 'text-muted-foreground/50 hover:bg-muted/60',
                    )}
                  >
                    {lv}/{node.max}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

function SkillPanel({ game, snap }: { game: Game; snap: Snapshot }) {
  return (
    <div className='space-y-2'>
      {(Object.keys(CLASSES) as ClassKey[]).map((cls) => {
        if (!snap.heroMeta[cls].unlocked) return null;
        const cap = skillLevelCap(
          snap.heroMeta[cls].star,
          snap.talents.W5 ?? 0,
        );
        return (
          <div key={cls} className={card}>
            <div className='mb-1 text-xs font-medium'>
              {CLASSES[cls].name} · 上阵 2 技能
            </div>
            <div className='space-y-1'>
              {SKILLS.filter((s) => s.cls === cls).map((s) => {
                const lv = snap.skillLv[s.id] ?? 1;
                const slot = snap.skills[cls].indexOf(s.id);
                const locked = snap.level < s.unlock;
                const cost = skillCost(lv);
                return (
                  <div
                    key={s.id}
                    className={cn(
                      'rounded px-1 py-0.5',
                      locked && 'opacity-40',
                    )}
                  >
                    <div className={row}>
                      <span className='text-[11px]'>
                        {s.name}
                        <span className='ml-1 text-[10px] text-muted-foreground'>
                          CD {s.cd}s · Lv{lv}
                        </span>
                      </span>
                      <div className='flex shrink-0 gap-1'>
                        {[0, 1].map((i) => (
                          <button
                            key={i}
                            disabled={locked}
                            onClick={() =>
                              game.setSkillSlot(
                                cls,
                                i,
                                slot === i ? null : s.id,
                              )
                            }
                            className={cn(
                              'rounded px-1.5 text-[10px]',
                              slot === i
                                ? 'bg-[#d9484c] text-white'
                                : 'bg-muted text-muted-foreground',
                            )}
                          >
                            {i + 1}
                          </button>
                        ))}
                        <button
                          disabled={locked || lv >= cap}
                          onClick={() => {
                            const r = game.upgradeSkill(s.id);
                            if (r.ok) {
                              toast(`${s.name} → Lv${lv + 1}`, {
                                description: `消耗 ${fmt(cost.gold)} 金币 / ${cost.pages} 残页`,
                              });
                            } else if (r.reason === 'pages') {
                              toast.error('残页不足', {
                                description: `还差 ${cost.pages - snap.pages} 残页`,
                              });
                            } else if (r.reason === 'gold') {
                              toast.error('金币不足', {
                                description: `还差 ${fmt(cost.gold - snap.gold)} 金币`,
                              });
                            } else {
                              toast.error('满级了', {
                                description: '升星可以提高技能等级上限',
                              });
                            }
                          }}
                          className={cn(
                            'rounded px-1.5 text-[10px]',
                            lv >= cap
                              ? 'text-muted-foreground/50'
                              : 'bg-muted text-foreground',
                          )}
                        >
                          {fmt(cost.gold)}
                        </button>
                      </div>
                    </div>
                    <div className='text-[10px] text-muted-foreground'>
                      {locked ? `Lv${s.unlock} 解锁` : s.desc}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function StarPanel({ game, snap }: { game: Game; snap: Snapshot }) {
  return (
    <div className='space-y-2'>
      <p className={cn(card, 'text-[11px] leading-5 text-muted-foreground')}>
        一颗大星要点亮 <span className='font-mono text-foreground'>10 层</span>{' '}
        才算满，满级是 ★10 共 100 层。每层只加 0.6%
        全属性，靠层数堆不动机器，得靠装备与天赋。
      </p>
      {(Object.keys(CLASSES) as ClassKey[]).map((cls) => {
        const hero = snap.heroMeta[cls];
        const tier = starTier(hero.star);
        const layer = starLayer(hero.star);
        const maxed = hero.star >= STAR_MAX;
        const discount =
          1 - Math.min(0.435, (snap.buildings.soulAltar ?? 0) * 0.015);
        const need = maxed ? 0 : Math.ceil(starCost(hero.star) * discount);
        const mult = 1 + 0.006 * (hero.star - 1);
        return (
          <div key={cls} className={cn(card, !hero.unlocked && 'opacity-40')}>
            <div className={row}>
              <span className='text-xs'>{CLASSES[cls].name}</span>
              <span className='font-mono text-xs text-[#e0b34c]'>
                ★{tier}
                <span className='ml-1 text-muted-foreground'>
                  {layer}/{STAR_PER_TIER}
                </span>
              </span>
            </div>
            {/* 本颗大星的 10 层进度条：还差几层一眼看出来 */}
            <div className='mt-1.5 flex gap-0.5'>
              {Array.from({ length: STAR_PER_TIER }, (_, i) => (
                <span
                  key={i}
                  className={cn(
                    'h-1.5 flex-1 rounded-sm',
                    i < layer ? 'bg-[#e0b34c]' : 'bg-muted',
                  )}
                />
              ))}
            </div>
            <div className='mt-1 text-[11px] text-muted-foreground'>
              倍率 ×{mult.toFixed(3)} · 已点 {hero.star}/{STAR_MAX} 层
            </div>
            {!maxed && hero.unlocked && snap.soul < need && (
              <div className='text-[10px] text-[#e0b34c]/80'>
                魂晶不足 · 还差 {fmt(need - snap.soul)}（副本 / 挂机掉落）
              </div>
            )}
            <Button
              size='sm'
              variant='outline'
              disabled={!hero.unlocked || maxed}
              className='mt-1.5 h-6 w-full text-[11px]'
              onClick={() => {
                const r = game.starUp(cls);
                if (r.ok) {
                  const next = hero.star + 1;
                  toast(
                    `${CLASSES[cls].name} → ★${starTier(next)} 第 ${starLayer(next)} 层`,
                    {
                      description: `全属性倍率 ×${(1 + 0.006 * (next - 1)).toFixed(3)}`,
                    },
                  );
                } else if (r.reason === 'soul') {
                  toast.error('魂晶不足', {
                    description: `还差 ${fmt((r.need ?? 0) - snap.soul)} 魂晶`,
                  });
                } else {
                  toast.error('升不了星', {
                    description: '已满级或角色未解锁',
                  });
                }
              }}
            >
              {maxed
                ? '已满级'
                : snap.soul < need
                  ? `升层 · 还差 ${fmt(need - snap.soul)}`
                  : `升层 · ${need} 魂晶`}
            </Button>
          </div>
        );
      })}
    </div>
  );
}

function DungeonPanel({ game, snap }: { game: Game; snap: Snapshot }) {
  const used = snap.dungeonDay === snap.today ? snap.dungeonUsed : {};
  return (
    <div className='space-y-2'>
      {DUNGEONS.map((d) => {
        const left = d.times - (used[d.key] ?? 0);
        return (
          <div
            key={d.key}
            className={cn(card, snap.level < d.unlock && 'opacity-40')}
          >
            <div className={row}>
              <span className='text-xs'>{d.name}</span>
              <span className='text-[11px] text-muted-foreground'>
                {left}/{d.times} 次
              </span>
            </div>
            <div className='text-[11px] text-muted-foreground'>
              {d.desc} · {d.stone} 石 / {d.soul} 魂晶 / {d.pages} 残页
            </div>
            <Button
              size='sm'
              variant='outline'
              disabled={snap.level < d.unlock || left <= 0}
              className='mt-1.5 h-6 w-full text-[11px]'
              onClick={() => game.runDungeon(d.key)}
            >
              {snap.level < d.unlock
                ? `Lv${d.unlock} 解锁`
                : left <= 0
                  ? '今日已尽'
                  : '挑战'}
            </Button>
          </div>
        );
      })}
    </div>
  );
}

function CampPanel({ game, snap }: { game: Game; snap: Snapshot }) {
  return (
    <div className='space-y-2'>
      {BUILDINGS.map((b) => {
        const lv = snap.buildings[b.key] ?? 0;
        const locked = snap.level < b.unlock;
        const maxed = lv >= BUILDING_MAX;
        const cost = buildingCost(lv + 1);
        const short = cost - snap.gold;
        return (
          <div key={b.key} className={cn(card, 'flex gap-2')}>
            <img
              src={BUILDING_ICON[b.key]}
              alt={b.name}
              draggable={false}
              className='size-16 shrink-0 self-center object-contain'
              style={{
                filter: locked
                  ? 'grayscale(1) brightness(.45)'
                  : lv === 0
                    ? 'brightness(.75)'
                    : undefined,
              }}
            />
            <div className='min-w-0 flex-1'>
              <div className={row}>
                <span className='text-xs'>
                  {b.name}
                  <span className='ml-1 font-mono text-[11px] text-muted-foreground'>
                    Lv{lv}
                  </span>
                </span>
                <span className='text-[10px] text-muted-foreground'>
                  {maxed ? '满级' : `升级 ${fmt(cost)}`}
                </span>
              </div>
              <div className='text-[10px] text-muted-foreground'>
                {locked ? `Lv${b.unlock} 解锁` : b.perLevel(Math.max(1, lv))}
              </div>
              <Button
                size='sm'
                variant='outline'
                disabled={locked || maxed}
                className='mt-1 h-6 w-full text-[11px]'
                onClick={() => {
                  const r = game.upgradeBuilding(b.key);
                  if (r.ok) {
                    toast(`${b.name} → Lv${lv + 1}`, {
                      description: `消耗 ${fmt(cost)} 金币`,
                    });
                  } else if (r.reason === 'gold') {
                    toast.error('金币不足', {
                      description: `还差 ${fmt(cost - snap.gold)} 金币`,
                    });
                  } else if (r.reason === 'locked') {
                    toast.error('还没解锁', {
                      description: `角色到 Lv${r.need} 才能修这座`,
                    });
                  } else {
                    toast.error('升不了', { description: '已经满级了' });
                  }
                }}
              >
                {locked
                  ? `Lv${b.unlock} 解锁`
                  : maxed
                    ? '满级'
                    : short > 0
                      ? `还差 ${fmt(short)}`
                      : '升级'}
              </Button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function IdlePanel({ game, snap }: { game: Game; snap: Snapshot }) {
  const [confirm, setConfirm] = useState(false);
  const farming = snap.farmDepth > 0;
  const base = farming ? snap.farmDepth : snap.depth;
  const nf = snap.nextFloor;
  const isBoss = nf.kind === 'boss';
  const isElite = nf.kind === 'elite';
  const canRebirth = snap.best >= REBIRTH_DEPTH;
  const gain = 1 + Math.floor(snap.best / 50);

  const step = (delta: number) => {
    const v = Math.max(1, Math.min(snap.best, base + delta));
    game.setFarmDepth(v);
  };

  return (
    <div className='space-y-2'>
      <div className={card}>
        <div className={row}>
          <span className='text-xs font-medium'>战术人格</span>
          <span className='text-[10px] text-muted-foreground'>
            不在时替你决策
          </span>
        </div>
        <div className='mt-1.5 space-y-1'>
          {DOCTRINES.map((d) => {
            const on = snap.doctrine === d.key;
            return (
              <button
                key={d.key}
                onClick={() => game.setDoctrine(d.key)}
                className={cn(
                  'w-full rounded border px-1.5 py-1 text-left transition-colors',
                  on
                    ? 'border-[#c9a3ff]/60 bg-[#c9a3ff]/10'
                    : 'border-border/60 hover:border-border',
                )}
              >
                <div className='flex items-center justify-between'>
                  <span
                    className={cn(
                      'text-[11px] font-medium',
                      on && 'text-[#c9a3ff]',
                    )}
                  >
                    {d.name}
                    <span className='ml-1 text-[9px] font-normal text-muted-foreground'>
                      {d.tag}
                    </span>
                  </span>
                  {on && (
                    <span className='text-[9px] text-[#c9a3ff]'>使用中</span>
                  )}
                </div>
                <p className='mt-0.5 text-[10px] leading-4 text-muted-foreground'>
                  {d.desc}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      <div className={card}>
        <div className={row}>
          <span className='text-xs font-medium'>自动整理</span>
          <span className='text-[10px] text-muted-foreground'>
            挂几小时回来不用清包
          </span>
        </div>
        <div className='mt-1.5 space-y-1.5'>
          <div className={row}>
            <span className='text-[11px] text-muted-foreground'>自动上锁</span>
            <select
              value={snap.autoRules.lockQuality}
              onChange={(e) =>
                game.setAutoRules({ lockQuality: Number(e.target.value) })
              }
              className='h-6 rounded border border-border bg-card px-1 text-[10px] text-foreground outline-none'
            >
              <option value={6}>关闭</option>
              {QUALITY_NAMES.map((n, i) => (
                <option key={n} value={i}>
                  {n}以上
                </option>
              ))}
            </select>
          </div>
          <div className={row}>
            <span className='text-[11px] text-muted-foreground'>
              熔掉明显更差的
            </span>
            <select
              value={snap.autoRules.meltBelow}
              onChange={(e) =>
                game.setAutoRules({ meltBelow: Number(e.target.value) })
              }
              className='h-6 rounded border border-border bg-card px-1 text-[10px] text-foreground outline-none'
            >
              <option value={0}>关闭</option>
              <option value={0.6}>低于 60%</option>
              <option value={0.7}>低于 70%</option>
              <option value={0.8}>低于 80%</option>
            </select>
          </div>
          <div className={row}>
            <span className='text-[11px] text-muted-foreground'>
              同部位保留
            </span>
            <select
              value={snap.autoRules.keepBest}
              onChange={(e) =>
                game.setAutoRules({ keepBest: Number(e.target.value) })
              }
              className='h-6 rounded border border-border bg-card px-1 text-[10px] text-foreground outline-none'
            >
              <option value={0}>不限制</option>
              <option value={1}>最优 1 件</option>
              <option value={2}>最优 2 件</option>
              <option value={3}>最优 3 件</option>
            </select>
          </div>
        </div>
        <p className='mt-1 text-[10px] leading-4 text-muted-foreground'>
          已锁的装备永远不会被熔、也不会被自动换下。规则改完立即生效。
        </p>
      </div>

      <div className={card}>
        <div className={row}>
          <span className='text-xs font-medium'>挂机宝箱</span>
          <span className='font-mono text-[11px] text-[#ffc857]'>
            {snap.chests} / 6
          </span>
        </div>
        <div className='mt-1 h-1.5 overflow-hidden rounded bg-muted'>
          <div
            className='h-full bg-[#ffc857]'
            style={{ width: `${(snap.chestProgress * 100).toFixed(1)}%` }}
          />
        </div>
        <div className='mt-1 flex justify-between text-[10px] text-muted-foreground'>
          <span>每 10 分钟一箱，最多攒 6 个</span>
          <span>
            {snap.chests >= 6
              ? '已攒满'
              : `下一箱 ${Math.ceil(snap.chestNextIn / 60)} 分钟`}
          </span>
        </div>
        <Button
          size='sm'
          variant='outline'
          disabled={snap.chests <= 0}
          className='mt-1.5 h-6 w-full text-[11px]'
          onClick={() => {
            const r = game.openChests(true);
            if (r.ok) {
              toast(`开了 ${r.count} 个宝箱`, {
                description: `+${fmt(r.gold)} 金 · +${r.stones} 石${
                  r.soul ? ` · +${r.soul} 魂晶` : ''
                }${r.items ? ` · ${r.items} 件装备` : ''}`,
              });
            }
          }}
        >
          {snap.chests > 0 ? `全部开箱（${snap.chests}）` : '还没有箱子'}
        </Button>
      </div>

      <div className={card}>
        <div className={row}>
          <span className='text-xs font-medium'>本层词缀</span>
          <span className='text-[11px] text-[#c9a3ff]'>{snap.mod.name}</span>
        </div>
        <div className='text-[10px] text-muted-foreground'>{snap.mod.desc}</div>
        <Button
          size='sm'
          variant='outline'
          disabled={snap.gold < snap.modCost}
          className='mt-1.5 h-6 w-full text-[11px]'
          onClick={() => {
            const r = game.rerollMod();
            if (r.ok) toast('词缀已重掷');
            else
              toast.error('金币不足', {
                description: `还差 ${fmt(r.need ?? 0)}`,
              });
          }}
        >
          {snap.gold < snap.modCost
            ? `重掷还差 ${fmt(snap.modCost - snap.gold)}`
            : `重掷 · ${fmt(snap.modCost)} 金`}
        </Button>
      </div>

      {snap.event && (
        <div className={cn(card, 'border-[#c9a3ff]/40')}>
          <div className={row}>
            <span className='text-xs font-medium'>
              {snap.event.kind === 'surge' ? '裂隙涌动 · 收益翻倍' : '流浪商队'}
            </span>
            <span className='font-mono text-[11px] text-[#ffc857]'>
              {Math.ceil(snap.event.left)}s
            </span>
          </div>
          {snap.event.kind === 'surge' ? (
            <div className='text-[10px] text-muted-foreground'>
              金币、经验、掉落全部 ×2，抓紧清场。
            </div>
          ) : (
            <Button
              size='sm'
              variant='outline'
              className='mt-1.5 h-6 w-full text-[11px]'
              onClick={() => {
                const r = game.claimMerchant();
                if (r.ok)
                  toast('收下商队货物', {
                    description: `+${fmt(r.gold)} 金币`,
                  });
              }}
            >
              拦下商队
            </Button>
          )}
        </div>
      )}

      <div className={card}>
        <div className={row}>
          <span className='text-xs font-medium'>挂机模式</span>
          <span className='text-[11px] text-muted-foreground'>
            {farming ? `固定 ${snap.farmDepth} 层` : '跟随主线'}
          </span>
        </div>
        <div className='mt-1.5 flex items-center gap-1'>
          <button
            onClick={() => game.setFarmDepth(0)}
            className={cn(
              'rounded px-1.5 py-0.5 text-[11px]',
              farming
                ? 'bg-muted text-muted-foreground'
                : 'bg-[#d9484c] text-white',
            )}
          >
            跟随主线
          </button>
          <span className='ml-auto font-mono text-[11px] text-muted-foreground'>
            第
          </span>
          <button
            onClick={() => step(-10)}
            className='rounded bg-muted px-1.5 py-0.5 text-[11px]'
          >
            -10
          </button>
          <button
            onClick={() => step(-1)}
            className='rounded bg-muted px-1.5 py-0.5 text-[11px]'
          >
            -1
          </button>
          <span className='min-w-8 text-center font-mono text-xs'>{base}</span>
          <button
            onClick={() => step(1)}
            className='rounded bg-muted px-1.5 py-0.5 text-[11px]'
          >
            +1
          </button>
          <button
            onClick={() => step(10)}
            className='rounded bg-muted px-1.5 py-0.5 text-[11px]'
          >
            +10
          </button>
          <span className='font-mono text-[11px] text-muted-foreground'>
            层
          </span>
        </div>
        <div className='mt-1 text-[10px] text-muted-foreground'>
          选定层会原地反复刷、不再自动加层；最高只能选到已通关的 {snap.best}{' '}
          层。
        </div>
      </div>

      <div className={card}>
        <div className={row}>
          <span className='text-xs font-medium'>下一层预览</span>
          <span
            className={cn(
              'rounded px-1 text-[10px]',
              isBoss
                ? 'bg-[#d9484c]/20 text-[#ff8b8e]'
                : isElite
                  ? 'bg-[#c9a3ff]/20 text-[#c9a3ff]'
                  : 'bg-muted text-muted-foreground',
            )}
          >
            {isBoss ? 'BOSS' : isElite ? '精英' : '小怪'}
          </span>
        </div>
        <div className='mt-1 grid grid-cols-2 gap-x-2 gap-y-0.5 text-[11px]'>
          <span className='text-muted-foreground'>
            第 {nf.depth} 层 · {nf.count} 只
          </span>
          <span className='text-muted-foreground'>怪血 {fmt(nf.hp)}</span>
          <span className='text-muted-foreground'>
            预计 {nf.ttk.toFixed(1)}s 清场
          </span>
          <span className='text-muted-foreground'>
            怪伤 {fmt(nf.damage)}/次
          </span>
        </div>
      </div>

      <div className={card}>
        <div className={row}>
          <span className='text-xs font-medium'>扫荡</span>
          <span className='text-[11px] text-muted-foreground'>
            今日剩 {snap.sweepLeft} 次
          </span>
        </div>
        <div className='text-[10px] text-muted-foreground'>
          直接结算当前层 6 只怪的金币与经验，不看战斗。升级裂隙织机可加次数。
        </div>
        <Button
          size='sm'
          variant='outline'
          disabled={snap.sweepLeft <= 0}
          className='mt-1.5 h-6 w-full text-[11px]'
          onClick={() => {
            const r = game.sweep();
            if (r.ok) {
              toast(`扫荡 ${snap.depth} 层`, {
                description: `+${fmt(r.gold)} 金币 · +${fmt(r.exp)} 经验 · 剩 ${r.left} 次`,
              });
            } else {
              toast.error('今日扫荡用完了', {
                description: '明天再来，或升级裂隙织机提高上限',
              });
            }
          }}
        >
          {snap.sweepLeft <= 0 ? '今日已尽' : '扫荡一次'}
        </Button>
      </div>

      <div className={card}>
        <div className={row}>
          <span className='text-xs font-medium'>轮回</span>
          <span className='font-mono text-[11px] text-[#e0b34c]'>
            烬印 {snap.rebirth}
          </span>
        </div>
        <div className='text-[10px] leading-relaxed text-muted-foreground'>
          清空等级、装备、金币与天赋，换永久加成：每点烬印 +
          {(REBIRTH_BONUS * 100).toFixed(0)}% 攻防血、+3
          天赋点。建筑与图鉴保留。
        </div>
        <div className='mt-1 text-[10px] text-muted-foreground'>
          历史最高 {snap.best} / {REBIRTH_DEPTH} 层 · 本次可得{' '}
          {canRebirth ? `+${gain} 烬印` : '—'}
        </div>
        <Button
          size='sm'
          variant={confirm ? 'destructive' : 'outline'}
          disabled={!canRebirth}
          className='mt-1.5 h-6 w-full text-[11px]'
          onClick={() => {
            if (!confirm) {
              setConfirm(true);
              window.setTimeout(() => setConfirm(false), 4000);
              return;
            }
            const r = game.rebirthNow();
            setConfirm(false);
            if (r.ok) {
              toast(`轮回 +${gain} 烬印`, {
                description: '从第 1 层重新开始，永久加成已生效',
              });
            } else {
              toast.error('还不能轮回', {
                description: `历史最高层要达到 ${r.need ?? REBIRTH_DEPTH} 层`,
              });
            }
          }}
        >
          {!canRebirth
            ? `需历史 ${REBIRTH_DEPTH} 层`
            : confirm
              ? '再点一次确认轮回'
              : '轮回'}
        </Button>
      </div>

      <div className={card}>
        <div className={row}>
          <span className='text-xs font-medium'>远征</span>
          <span className='text-[10px] text-muted-foreground'>离线也走</span>
        </div>
        {snap.expedition ? (
          snap.expedition.ready ? (
            <Button
              size='sm'
              variant='outline'
              className='mt-1.5 h-6 w-full text-[11px]'
              onClick={() => {
                const r = game.collectExpedition();
                if (r.ok) {
                  toast('远征归来', {
                    description: `+${fmt(r.gold)} 金 · +${r.soul} 魂晶 · ${r.items} 件装备`,
                  });
                }
              }}
            >
              领取战利品
            </Button>
          ) : (
            <div className='mt-1 flex justify-between text-[11px]'>
              <span className='text-muted-foreground'>
                {snap.expedition.hours} 小时 · 出发层 {snap.expedition.depth}
              </span>
              <span className='font-mono text-[#5cc98a]'>
                {fmtLeft(snap.expedition.leftMs)}
              </span>
            </div>
          )
        ) : (
          <div className='mt-1 flex gap-1'>
            {EXPEDITIONS.map((e) => (
              <button
                key={e.hours}
                onClick={() => game.startExpedition(e.hours)}
                className='flex-1 rounded bg-muted px-1 py-0.5 text-[10px] text-muted-foreground hover:text-foreground'
              >
                {e.name} · {e.hours}h
              </button>
            ))}
          </div>
        )}
        <div className='mt-1 text-[10px] text-muted-foreground'>
          按出发层结算金币，回来还捎一件装备。
        </div>
      </div>

      <div className={card}>
        <div className={row}>
          <span className='text-xs font-medium'>自动采购</span>
          <span className='text-[10px] text-muted-foreground'>
            挂机时自动花
          </span>
        </div>
        <div className='mt-1 flex gap-1'>
          <button
            onClick={() => game.setAutoBuy({ enhance: !snap.autoBuy.enhance })}
            className={cn(
              'flex-1 rounded px-1 py-0.5 text-[10px]',
              snap.autoBuy.enhance
                ? 'bg-[#d9484c] text-white'
                : 'bg-muted text-muted-foreground hover:text-foreground',
            )}
          >
            自动强化
          </button>
          <button
            onClick={() =>
              game.setAutoBuy({ building: !snap.autoBuy.building })
            }
            className={cn(
              'flex-1 rounded px-1 py-0.5 text-[10px]',
              snap.autoBuy.building
                ? 'bg-[#d9484c] text-white'
                : 'bg-muted text-muted-foreground hover:text-foreground',
            )}
          >
            自动盖楼
          </button>
        </div>
        <div className='mt-1 flex items-center gap-1 text-[10px] text-muted-foreground'>
          <span className='shrink-0'>保留</span>
          {[0, 1000, 10000, 100000].map((k) => (
            <button
              key={k}
              onClick={() => game.setAutoBuy({ keep: k })}
              className={cn(
                'flex-1 rounded px-1 py-0.5',
                snap.autoBuy.keep === k
                  ? 'bg-[#d9484c] text-white'
                  : 'bg-muted text-muted-foreground',
              )}
            >
              {k === 0 ? '不留' : fmt(k)}
            </button>
          ))}
        </div>
        <div className='mt-1 text-[10px] text-muted-foreground'>
          每 4 秒花一次：先补强化，强化不动了再挑最便宜的建筑。
        </div>
      </div>
    </div>
  );
}

function DailyPanel({ game, snap }: { game: Game; snap: Snapshot }) {
  const next = snap.realmNext;
  const realmName = REALMS[snap.realm]?.name ?? '破界';
  return (
    <div className='space-y-2'>
      <div className={card}>
        <div className={row}>
          <span className='text-xs font-medium'>境界</span>
          <span className='text-[11px] text-[#e0b34c]'>
            {realmName} · 上限 Lv{snap.levelCap}
          </span>
        </div>
        <div className='mt-1 h-1.5 overflow-hidden rounded bg-muted'>
          <div
            className='h-full bg-[#e0b34c]'
            style={{
              width: `${Math.min(100, (snap.level / snap.levelCap) * 100).toFixed(1)}%`,
            }}
          />
        </div>
        <div className='mt-1 flex justify-between text-[10px] text-muted-foreground'>
          <span>
            Lv{snap.level} / {snap.levelCap}
          </span>
          {next && (
            <span>
              突破需 {next.soul} 魂晶 · {next.pages} 残页
            </span>
          )}
        </div>
        {snap.levelCap < snap.realmCap && (
          <div className='mt-1.5 rounded bg-[#e0b34c]/10 px-1.5 py-1 text-[10px] leading-relaxed text-[#e0b34c]'>
            境界还留着 Lv{snap.realmCap} 的余量，但当前深度只够升到 Lv
            {snap.levelCap} —— 再往下打几层就会放宽，不用等。
          </div>
        )}
        <Button
          size='sm'
          variant='outline'
          disabled={!next}
          className='mt-1.5 h-6 w-full text-[11px]'
          onClick={() => {
            const r = game.breakthrough();
            if (r.ok) {
              toast(`突破 · ${next?.name ?? ''}`, {
                description: `等级上限提到 Lv${snap.realmCap + 20}`,
              });
            } else if (r.reason === 'prereq') {
              toast.error('等级不够', { description: `还要再升 ${r.need} 级` });
            } else if (r.reason === 'soul') {
              toast.error('魂晶不足', { description: `还差 ${r.need} 魂晶` });
            } else if (r.reason === 'pages') {
              toast.error('残页不足', { description: `还差 ${r.need} 残页` });
            } else {
              toast.error('已到最高境界');
            }
          }}
        >
          {!next
            ? '已达最高境界'
            : snap.level < snap.realmCap
              ? `还需 ${snap.realmCap - snap.level} 级`
              : '突破境界'}
        </Button>
      </div>

      <div className={card}>
        <div className={row}>
          <span className='text-xs font-medium'>每日任务</span>
          <span className='text-[10px] text-muted-foreground'>跨天重置</span>
        </div>
        <div className='mt-1 space-y-1'>
          {snap.daily.map((q) => {
            const done = q.cur >= q.target;
            return (
              <div key={q.id} className='rounded px-1 py-0.5'>
                <div className={row}>
                  <span className='min-w-0 truncate text-[11px]'>{q.name}</span>
                  <button
                    disabled={!done || q.claimed}
                    onClick={() => {
                      const r = game.claimDaily(q.id);
                      if (r.ok) {
                        toast('任务奖励已领', {
                          description: `+${fmt(q.gold)} 金币 · +${q.stones} 石${q.soul ? ` · +${q.soul} 魂晶` : ''}`,
                        });
                      } else {
                        toast.error('还领不了');
                      }
                    }}
                    className={cn(
                      'shrink-0 rounded px-1.5 text-[10px]',
                      q.claimed
                        ? 'text-muted-foreground/50'
                        : done
                          ? 'bg-[#d9484c]/20 text-[#ff8a8e] hover:bg-[#d9484c]/30'
                          : 'bg-muted text-muted-foreground',
                    )}
                  >
                    {q.claimed
                      ? '已领'
                      : done
                        ? '领取'
                        : `${q.cur}/${q.target}`}
                  </button>
                </div>
                <div className='mt-0.5 h-1 overflow-hidden rounded bg-muted/60'>
                  <div
                    className='h-full bg-[#d9484c]/70'
                    style={{
                      width: `${Math.min(100, (q.cur / q.target) * 100).toFixed(1)}%`,
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className={card}>
        <div className={row}>
          <span className='text-xs font-medium'>自动分解</span>
          <span className='text-[11px] text-muted-foreground'>
            {snap.autoSalvage < 0
              ? '关闭'
              : `${QUALITY_NAMES[snap.autoSalvage]}及以下`}
          </span>
        </div>
        <div className='mt-1 flex gap-1'>
          {[
            { v: -1, label: '关' },
            { v: 0, label: '凡铁' },
            { v: 1, label: '精钢' },
            { v: 2, label: '铭纹' },
          ].map((o) => (
            <button
              key={o.v}
              onClick={() => game.setAutoSalvage(o.v)}
              className={cn(
                'flex-1 rounded px-1 py-0.5 text-[10px]',
                snap.autoSalvage === o.v
                  ? 'bg-[#d9484c] text-white'
                  : 'bg-muted text-muted-foreground hover:text-foreground',
              )}
            >
              {o.label}
            </button>
          ))}
        </div>
        <div className='mt-1 text-[10px] text-muted-foreground'>
          低于阈值的掉落直接熔成金币与强化石，不占背包。
        </div>
      </div>

      <div className={card}>
        <div className={row}>
          <span className='text-xs font-medium'>本层伤害构成</span>
          <span className='text-[10px] text-muted-foreground'>
            图鉴 {snap.codex}/{snap.codexMax}
          </span>
        </div>
        {snap.damage.length === 0 && (
          <div className='mt-1 text-[10px] text-muted-foreground'>
            本层还没打出伤害
          </div>
        )}
        {snap.damage.map((d) => (
          <div key={d.name} className='mt-1'>
            <div className='flex justify-between text-[10px]'>
              <span>{d.name}</span>
              <span className='font-mono text-muted-foreground'>
                {fmt(d.value)} · {(d.pct * 100).toFixed(0)}%
              </span>
            </div>
            <div className='mt-0.5 h-1 overflow-hidden rounded bg-muted/60'>
              <div
                className='h-full bg-[#c9a3ff]/70'
                style={{ width: `${(d.pct * 100).toFixed(1)}%` }}
              />
            </div>
          </div>
        ))}
      </div>

      <div className={card}>
        <div className='mb-1 text-xs font-medium'>成就</div>
        <div className='space-y-0.5'>
          {snap.achv.map((a) => (
            <div
              key={a.id}
              className={cn(row, 'rounded px-1 py-0.5', a.got && 'opacity-50')}
            >
              <span className='min-w-0 truncate text-[11px]'>
                {a.name}
                <span className='ml-1 text-[10px] text-muted-foreground'>
                  {a.desc}
                </span>
              </span>
              <span
                className={cn(
                  'shrink-0 text-[10px]',
                  a.got ? 'text-[#5cc98a]' : 'text-muted-foreground',
                )}
              >
                {a.got ? '已达成' : `+${fmt(a.gold)}`}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/** 图鉴：60 格 = 2 职业 × 6 部位 × 5 品质，按品质分档领取 */
function CodexPanel({ game, snap }: { game: Game; snap: Snapshot }) {
  const have = new Set(snap.codexKeys);
  const bonus = Math.floor(snap.codex / 12);
  return (
    <div className='space-y-2'>
      <div className={card}>
        <div className={row}>
          <span className='text-xs font-medium'>裂隙图鉴</span>
          <span className='font-mono text-[11px]'>
            {snap.codex} / {snap.codexMax}
          </span>
        </div>
        <div className='mt-1 h-1.5 overflow-hidden rounded bg-muted'>
          <div
            className='h-full bg-[#c9a3ff]'
            style={{
              width: `${((snap.codex / snap.codexMax) * 100).toFixed(1)}%`,
            }}
          />
        </div>
        <div className='mt-1 text-[10px] text-muted-foreground'>
          每集齐 12 格全队金币 +1%（当前 +{bonus}%）。掉落过的装备自动记入。
        </div>
      </div>

      {snap.codexTiers.map((t) => {
        const cells: { key: string; cls: ClassKey; slot: SlotKey }[] = [];
        for (const cls of ['warrior', 'mage'] as ClassKey[]) {
          for (const s of SLOTS[cls])
            cells.push({
              key: `${cls}-${s.key}-${t.quality}`,
              cls,
              slot: s.key,
            });
        }
        const full = t.got >= t.need;
        return (
          <div key={t.quality} className={card}>
            <div className={row}>
              <span
                className='text-[11px]'
                style={{ color: QUALITY_COLORS[t.quality] }}
              >
                {QUALITY_NAMES[t.quality]}
              </span>
              <span className='font-mono text-[10px] text-muted-foreground'>
                {t.got}/{t.need}
              </span>
            </div>
            <div className='mt-1 grid grid-cols-6 gap-1'>
              {cells.map((c) => {
                const got = have.has(c.key);
                const name =
                  SLOTS[c.cls].find((s) => s.key === c.slot)?.name ?? '';
                return (
                  <div
                    key={c.key}
                    title={`${CLASSES[c.cls].name} · ${name}`}
                    className={cn(
                      'flex aspect-square items-center justify-center rounded border text-[10px]',
                      !got && 'text-muted-foreground/40',
                    )}
                    style={{
                      borderColor: got ? QUALITY_COLORS[t.quality] : undefined,
                      background: got
                        ? `${QUALITY_COLORS[t.quality]}1f`
                        : undefined,
                      color: got ? QUALITY_COLORS[t.quality] : undefined,
                    }}
                  >
                    {got ? name.slice(0, 1) : '?'}
                  </div>
                );
              })}
            </div>
            <Button
              size='sm'
              variant='outline'
              disabled={!full || t.claimed}
              className='mt-1.5 h-6 w-full text-[11px]'
              onClick={() => {
                const r = game.claimCodex(t.quality);
                if (r.ok) {
                  toast(`${QUALITY_NAMES[t.quality]}图鉴集齐`, {
                    description: `+${fmt(t.gold)} 金 · +${t.stones} 石 · +${t.soul} 魂晶`,
                  });
                } else {
                  toast.error('还集不齐', {
                    description: `还差 ${r.need ?? 0} 格`,
                  });
                }
              }}
            >
              {t.claimed
                ? '已领取'
                : full
                  ? `领取 · +${fmt(t.gold)} 金`
                  : `还差 ${t.need - t.got} 格`}
            </Button>
          </div>
        );
      })}
    </div>
  );
}

/** 战报：里程碑进度 + 当前层每小时收益估算 */
function ReportPanel({ snap }: { snap: Snapshot }) {
  const next = Math.floor(snap.best / 10) * 10 + 10;
  const miles: number[] = [];
  for (let d = 10; d <= Math.max(50, next); d += 10) miles.push(d);
  const perHourKill = 30 * 60;
  return (
    <div className='space-y-2'>
      <div className={card}>
        <div className={row}>
          <span className='text-xs font-medium'>时间线</span>
          <span className='text-[10px] text-muted-foreground'>
            {snap.log.length} 条记录
          </span>
        </div>
        {snap.log.length === 0 ? (
          <p className='mt-1 text-[10px] leading-4 text-muted-foreground'>
            还没有记录。挂着不管，回来这里会写满这一夜发生过什么。
          </p>
        ) : (
          <div className='mt-1 max-h-60 space-y-0.5 overflow-y-auto pr-1'>
            {[...snap.log].reverse().map((e, i) => (
              <div
                key={`${e.at}-${i}`}
                className='flex gap-1.5 text-[10px] leading-4'
              >
                <span className='shrink-0 font-mono text-muted-foreground/70'>
                  {clockOf(e.at)}
                </span>
                <span style={{ color: LOG_COLOR[e.kind] ?? undefined }}>
                  {e.text}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className={card}>
        <div className={row}>
          <span className='text-xs font-medium'>里程碑</span>
          <span className='text-[10px] text-muted-foreground'>
            每 10 层首通
          </span>
        </div>
        <div className='mt-1 grid grid-cols-5 gap-1'>
          {miles.map((d) => {
            const got = snap.milestones.includes(d);
            const reached = snap.best >= d;
            return (
              <div
                key={d}
                className={cn(
                  'rounded border px-1 py-0.5 text-center text-[10px]',
                  got
                    ? 'border-[#ffc857]/50 bg-[#ffc857]/10 text-[#ffc857]'
                    : reached
                      ? 'border-border text-foreground'
                      : 'border-border/40 text-muted-foreground/50',
                )}
              >
                {d}
              </div>
            );
          })}
        </div>
        <div className='mt-1 text-[10px] text-muted-foreground'>
          下一个 {next} 层 · 已领 {snap.milestones.length} 个
        </div>
      </div>

      <div className={card}>
        <div className='text-xs font-medium'>第 {snap.depth} 层收益</div>
        <div className='mt-1 space-y-0.5 text-[11px] text-muted-foreground'>
          <div className='flex justify-between'>
            <span>单只小怪</span>
            <span className='font-mono text-foreground'>
              +{fmt(killGold(snap.depth))} 金 · +{fmt(killExp(snap.depth))} 经验
            </span>
          </div>
          <div className='flex justify-between'>
            <span>挂机一小时（估）</span>
            <span className='font-mono text-foreground'>
              +{fmt(killGold(snap.depth) * perHourKill * 0.6)} 金
            </span>
          </div>
          <div className='flex justify-between'>
            <span>词缀加成</span>
            <span className='font-mono text-[#ffc857]'>
              {snap.mod.gold !== 1 ? `金 ×${snap.mod.gold.toFixed(2)} ` : ''}
              {snap.mod.exp !== 1 ? `经验 ×${snap.mod.exp.toFixed(2)} ` : ''}
              {snap.mod.gold === 1 && snap.mod.exp === 1 ? '无' : ''}
            </span>
          </div>
        </div>
        <div className='mt-1 text-[10px] text-muted-foreground'>
          每小时按 1800 只怪折算，实际取决于清场速度与词缀。
        </div>
      </div>

      <div className={card}>
        <div className='text-xs font-medium'>累计</div>
        <div className='mt-1 grid grid-cols-2 gap-y-0.5 text-[11px] text-muted-foreground'>
          <span>击杀 {fmt(snap.kills)}</span>
          <span>历史最高 {snap.best} 层</span>
          <span>
            图鉴 {snap.codex}/{snap.codexMax}
          </span>
          <span>烬印 {snap.rebirth}</span>
        </div>
      </div>
    </div>
  );
}

export function GamePanel({
  game,
  snap,
  panel,
}: {
  game: Game;
  snap: Snapshot;
  panel: PanelKey;
}) {
  // 不要用 useMemo 包这里：面板读的是 game.meta（可变对象），
  // 缓存住元素会让内部数据（装备图标、建筑等级）在挂机时停更，只能靠切页签才刷新。
  let body: ReactNode = null;
  switch (panel) {
    case 'hero':
      body = <HeroPanel game={game} snap={snap} />;
      break;
    case 'gear':
      body = <GearPanel game={game} snap={snap} />;
      break;
    case 'bag':
      body = <BagPanel game={game} snap={snap} />;
      break;
    case 'talent':
      body = <TalentPanel game={game} snap={snap} />;
      break;
    case 'skill':
      body = <SkillPanel game={game} snap={snap} />;
      break;
    case 'star':
      body = <StarPanel game={game} snap={snap} />;
      break;
    case 'dungeon':
      body = <DungeonPanel game={game} snap={snap} />;
      break;
    case 'idle':
      body = <IdlePanel game={game} snap={snap} />;
      break;
    case 'daily':
      body = <DailyPanel game={game} snap={snap} />;
      break;
    case 'camp':
      body = <CampPanel game={game} snap={snap} />;
      break;
    case 'codex':
      body = <CodexPanel game={game} snap={snap} />;
      break;
    case 'report':
      body = <ReportPanel snap={snap} />;
      break;
    default:
      break;
  }

  return <div className='min-h-0 flex-1 overflow-y-auto pr-1'>{body}</div>;
}
