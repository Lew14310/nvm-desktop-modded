import { Gamepad2, Pause, Play, Snowflake, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { PageHeader } from '@/components/page-header';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

import { HERO_SHEET } from './assets';
import { BattleCanvas } from './battle-canvas';
import {
  CLASSES,
  QUALITY_COLORS,
  QUALITY_NAMES,
  SKILLS,
  SLOTS,
  fmt,
  type ClassKey,
} from './data';
import { Game, derive, loadMeta, newMeta, type Snapshot } from './engine';
import { GamePanel, ItemIcon, PANELS, type PanelKey } from './panels';

/**
 * 《孤刃·裂隙行者》
 *
 * 选职业 → 自动推层 → 掉落/装备/强化 → 等级/双人解锁 → 技能自动释放 →
 * 天赋 6 线 → 独立星级 → 副本 → 孤营建筑 → 境界突破 → 轮回 → 离线结算 → 本地存档。
 */

/** 离线弹窗里的时间线：只显示时分，够判断「这一夜是什么时候发生的事」 */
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

const LETTER_COLOR = {
  good: '#7fd6a3',
  bad: '#d9484c',
  odd: '#c9a3ff',
};

function ClassPick({ onPick }: { onPick: (cls: ClassKey) => void }) {
  return (
    <div className='flex min-h-0 flex-1 items-center justify-center'>
      <div className='w-full max-w-lg space-y-3'>
        <p className='text-center text-xs text-muted-foreground'>
          裂隙之下只剩两个人。选一个先下去。
        </p>
        <div className='grid grid-cols-2 gap-3'>
          {(Object.keys(CLASSES) as ClassKey[]).map((cls) => (
            <button
              key={cls}
              onClick={() => onPick(cls)}
              className='group rounded-xl border border-border/60 bg-card/50 p-4 text-left transition-colors hover:border-[#d9484c]/60 hover:bg-[#d9484c]/5'
            >
              {/* 立绘：整张 14 帧精灵表铺开，只露出第 1 帧（待机） */}
              <div
                className='mx-auto mb-1 h-36 w-36 bg-no-repeat transition-transform duration-300 group-hover:scale-105'
                style={{
                  backgroundImage: `url(${HERO_SHEET[cls].src})`,
                  backgroundSize: '1400% 100%',
                  backgroundPosition: '0% 50%',
                }}
              />
              <div className='flex items-baseline justify-between'>
                <span className='text-sm font-semibold'>
                  {CLASSES[cls].name}
                </span>
                <span className='text-[11px] text-muted-foreground'>
                  {CLASSES[cls].role}
                </span>
              </div>
              <p className='mt-2 text-[11px] leading-relaxed text-muted-foreground'>
                {cls === 'warrior'
                  ? '前排，承受 80% 队伍伤害。一刀一只，稳，血厚容错高。'
                  : '后排，技能自带 30% 法术穿透。更脆更慢，但一发能清一片。'}
              </p>
              <div className='mt-3 flex gap-3 text-[11px] text-muted-foreground'>
                <span>攻速 {CLASSES[cls].spd.toFixed(2)}</span>
                <span>暴击 {(CLASSES[cls].cr * 100).toFixed(0)}%</span>
              </div>
            </button>
          ))}
        </div>
        <p className='text-center text-[11px] text-muted-foreground'>
          Lv25 解锁另一名角色，之后双人同屏。等级共享，星级各自独立。
        </p>
      </div>
    </div>
  );
}

function SkillBar({ game }: { game: Game }) {
  const m = game.meta;
  const slots: {
    id: string;
    cls: ClassKey;
    cd: number;
    left: number;
    ready: boolean;
  }[] = [];
  for (const cls of ['warrior', 'mage'] as ClassKey[]) {
    if (!m.heroes[cls].unlocked) continue;
    const rt = game.rt.heroes.find((h) => h.cls === cls);
    const dv = derive(m, cls);
    for (const id of m.skills[cls]) {
      if (!id) continue;
      const def = SKILLS.find((s) => s.id === id);
      if (!def || !rt) continue;
      const total = def.cd / (1 + dv.cdr);
      const left = Math.max(0, rt.cds[id] ?? 0);
      slots.push({ id, cls, cd: total, left, ready: left <= 0 });
    }
  }

  return (
    <div className='flex items-center gap-1.5'>
      {slots.length === 0 && (
        <span className='text-[11px] text-muted-foreground'>
          Lv5 解锁第一个技能槽（右侧「技能」面板装配）
        </span>
      )}
      {slots.map((s) => {
        const def = SKILLS.find((d) => d.id === s.id)!;
        const pct = s.cd > 0 ? Math.max(0, Math.min(1, s.left / s.cd)) : 0;
        return (
          <div
            key={`${s.cls}-${s.id}`}
            className='relative size-9 overflow-hidden rounded-md border border-border/60 bg-card/70'
            title={`${def.name} · CD ${s.cd.toFixed(1)}s`}
          >
            <span
              className={cn(
                'absolute inset-0 flex items-center justify-center text-[10px]',
                s.ready ? 'text-foreground' : 'text-muted-foreground',
              )}
            >
              {def.name.slice(0, 2)}
            </span>
            {pct > 0 && (
              <span
                className='absolute inset-x-0 bottom-0 bg-black/60'
                style={{ height: `${pct * 100}%` }}
              />
            )}
            <span
              className={cn(
                'absolute inset-x-0 bottom-0 h-0.5',
                s.cls === 'warrior' ? 'bg-[#e0a35c]' : 'bg-[#a06bd4]',
              )}
            />
          </div>
        );
      })}
    </div>
  );
}

export function GamePage() {
  const { t } = useTranslation();
  // 初始存档只在挂载时读一次：放进 useState 的惰性初始化，避免 effect 里 setState
  const [booted] = useState(() => {
    const meta = loadMeta();
    if (!meta) return { game: null, offline: null };
    const g = new Game(meta);
    return { game: g, offline: g.offlineReport() };
  });
  const [game, setGame] = useState<Game | null>(booted.game);
  const [snap, setSnap] = useState<Snapshot | null>(
    () => booted.game?.snapshot() ?? null,
  );
  const [panel, setPanel] = useState<PanelKey>('hero');
  const [offline, setOffline] = useState(booted.offline);
  const [confirmReset, setConfirmReset] = useState(false);

  const boot = useCallback((cls?: ClassKey) => {
    const meta = loadMeta() ?? newMeta(cls ?? 'warrior');
    const g = new Game(meta);
    const report = g.offlineReport();
    if (import.meta.env.DEV)
      (window as unknown as { __rift?: Game }).__rift = g;
    setGame(g);
    setSnap(g.snapshot());
    if (report) setOffline(report);
    g.save();
  }, []);

  useEffect(() => {
    if (!game) return;
    // StrictMode 下 useState 初始化会跑两遍，构造函数里挂的 __game 可能指向被丢弃的那个实例，
    // 调试时读到的是另一份状态（改了不生效）。Here 挂的是页面真正在用的实例。
    if (import.meta.env.DEV)
      (window as unknown as { __game?: Game }).__game = game;
    // 引擎一发事件就重算快照：强化 +N、背包变动、倒地都在点击当帧生效
    const off = game.subscribe(() => setSnap(game.snapshot()));
    const tick = window.setInterval(() => setSnap(game.snapshot()), 180);
    const save = window.setInterval(() => game.save(), 5000);
    const onHide = () => game.save();
    document.addEventListener('visibilitychange', onHide);
    return () => {
      off();
      window.clearInterval(tick);
      window.clearInterval(save);
      document.removeEventListener('visibilitychange', onHide);
      if (import.meta.env.DEV) {
        const w = window as unknown as { __game?: Game };
        if (w.__game === game) delete w.__game;
      }
      game.save();
    };
  }, [game]);

  const doReset = () => {
    game?.reset();
    setConfirmReset(false);
    setGame(null);
    setSnap(null);
    setOffline(null);
  };

  if (!game || !snap) {
    return (
      <div className='flex h-full min-h-0 flex-col gap-2.5'>
        <PageHeader
          icon={Gamepad2}
          title={t('Game-Title')}
          description='2D 平面挂机 · 双职业 · 全自动战斗'
        />
        <ClassPick onPick={(cls) => boot(cls)} />
      </div>
    );
  }

  const heroName =
    snap.heroes.length > 1
      ? `${snap.heroes[0].name} + ${snap.heroes[1].name}`
      : snap.heroes[0]?.name;

  return (
    <div className='flex h-full min-h-0 flex-col gap-2.5'>
      <PageHeader
        icon={Gamepad2}
        title={t('Game-Title')}
        description={`第 ${snap.depth} 层 · ${heroName} · Lv${snap.level}`}
        actions={
          <>
            <button
              onClick={() =>
                game.setSpeed(
                  snap.speed === 3 ? 1 : ((snap.speed + 1) as 2 | 3),
                )
              }
              className='rounded border border-border/60 px-2 py-0.5 font-mono text-[11px] text-muted-foreground hover:text-foreground'
              title='战斗速度'
            >
              ×{snap.speed}
            </button>
            <Button
              size='sm'
              variant='ghost'
              className='h-6 px-1.5'
              onClick={() => game.togglePause()}
              title={snap.paused ? '继续' : '暂停'}
            >
              {snap.paused ? (
                <Play className='size-3.5' />
              ) : (
                <Pause className='size-3.5' />
              )}
            </Button>
            <Button
              size='sm'
              variant='ghost'
              className='h-6 px-1.5 text-muted-foreground hover:text-[#d9484c]'
              onClick={() => setConfirmReset(true)}
              title='删除存档'
            >
              <Trash2 className='size-3.5' />
            </Button>
          </>
        }
      />

      <div className='flex min-h-0 flex-1 gap-2.5'>
        {/* 战斗区 */}
        <div className='flex min-h-0 min-w-0 flex-1 flex-col gap-2'>
          <div className='flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground'>
            <span>
              金币{' '}
              <span className='font-mono text-[#ffc857]'>{fmt(snap.gold)}</span>
            </span>
            <span>
              魂晶{' '}
              <span className='font-mono text-[#a06bd4]'>{fmt(snap.soul)}</span>
            </span>
            <span>
              残页{' '}
              <span className='font-mono text-[#7fb2d9]'>
                {fmt(snap.pages)}
              </span>
            </span>
            <span>
              强化石{' '}
              <span className='font-mono text-[#9aa4b2]'>
                {fmt(snap.stones)}
              </span>
            </span>
            <span className='ml-auto'>
              战力{' '}
              <span className='font-mono text-foreground/80'>
                {fmt(snap.cp)}
              </span>
              <span className='mx-1'>·</span>
              清场{' '}
              <span className='font-mono'>
                {snap.nextFloor.ttk.toFixed(1)}s
              </span>
            </span>
          </div>

          <div className='relative min-h-0 flex-1'>
            <BattleCanvas game={game} />

            {snap.failed && (
              <div className='absolute inset-0 flex flex-col items-center justify-center gap-2 rounded-lg bg-black/65 backdrop-blur-[1px]'>
                <Snowflake className='size-6 text-[#d9484c]' />
                <p className='text-xs text-foreground'>
                  打不过 · 已退到第 {snap.depth} 层
                </p>
                {snap.retryIn > 0 ? (
                  <>
                    <p className='font-mono text-[11px] text-[#ffc857]'>
                      {snap.retryIn.toFixed(1)}s 后自动再战
                    </p>
                    <span className='h-0.5 w-28 overflow-hidden rounded bg-muted'>
                      <span
                        className='block h-full bg-[#d9484c]'
                        style={{
                          width: `${Math.min(100, (1 - snap.retryIn / 1.8) * 100)}%`,
                        }}
                      />
                    </span>
                  </>
                ) : (
                  <p className='text-[11px] text-muted-foreground'>
                    {snap.failStreak >= 3
                      ? `连续失败 ${snap.failStreak} 次，自动再战已停`
                      : '去强化装备、点天赋，或刷副本拿魂晶'}
                  </p>
                )}
                <div className='mt-0.5 flex items-center gap-1.5'>
                  <Button
                    size='sm'
                    className='h-7 text-xs'
                    onClick={() => game.retry()}
                  >
                    再战
                  </Button>
                  <Button
                    size='sm'
                    variant='outline'
                    className='h-7 text-[11px]'
                    onClick={() => game.setAutoRetry(!snap.autoRetry)}
                  >
                    自动再战 {snap.autoRetry ? '开' : '关'}
                  </Button>
                </div>
              </div>
            )}

            {snap.paused && !snap.failed && (
              <div className='absolute inset-x-0 bottom-2 mx-auto w-fit rounded bg-black/60 px-2 py-1 text-[11px] text-muted-foreground'>
                已暂停
              </div>
            )}

            {snap.lastDrop && (
              <div className='absolute bottom-2 left-2 flex items-center gap-2 rounded-md border border-border/50 bg-black/65 px-2 py-1 backdrop-blur-[1px]'>
                <ItemIcon
                  cls={snap.lastDrop.cls}
                  slot={snap.lastDrop.slot}
                  quality={snap.lastDrop.quality}
                  enhance={snap.enh[snap.lastDrop.cls][snap.lastDrop.slot] ?? 0}
                  size={28}
                />
                <div className='leading-tight'>
                  <div className='text-[9px] text-muted-foreground'>
                    最近掉落
                  </div>
                  <div
                    className='text-[11px]'
                    style={{ color: QUALITY_COLORS[snap.lastDrop.quality] }}
                  >
                    {QUALITY_NAMES[snap.lastDrop.quality]} ·{' '}
                    {
                      SLOTS[snap.lastDrop.cls].find(
                        (x) => x.key === snap.lastDrop!.slot,
                      )?.name
                    }
                  </div>
                </div>
              </div>
            )}

            {snap.event && (
              <div className='absolute inset-x-0 top-2 flex justify-center'>
                {snap.event.kind === 'surge' ? (
                  <span className='pointer-events-none rounded bg-[#c9a3ff]/20 px-2 py-0.5 text-[11px] text-[#c9a3ff]'>
                    裂隙涌动 · 收益翻倍 · {Math.ceil(snap.event.left)}s
                  </span>
                ) : (
                  <button
                    onClick={() => game.claimMerchant()}
                    className='rounded bg-[#5cc98a]/20 px-2 py-0.5 text-[11px] text-[#5cc98a] hover:bg-[#5cc98a]/30'
                  >
                    流浪商队 · 点击收取 · {Math.ceil(snap.event.left)}s
                  </button>
                )}
              </div>
            )}

            {Object.keys(snap.chain).length > 0 && (
              <div className='pointer-events-none absolute right-2 top-2 space-y-0.5 text-right'>
                {Object.entries(snap.chain)
                  .filter(([, n]) => n > 0)
                  .map(([name, n]) => (
                    <div key={name} className='text-[11px] text-[#9fd9ff]'>
                      连携·{name} ×{n}
                    </div>
                  ))}
              </div>
            )}
          </div>

          <div className='flex items-center justify-between gap-3'>
            <SkillBar game={game} />
            <div className='flex items-center gap-2 text-[11px] text-muted-foreground'>
              <span>击杀 {snap.kills}</span>
              <span>连击 {snap.combo}</span>
            </div>
          </div>
        </div>

        {/* 面板区 */}
        <div className='flex w-[290px] shrink-0 flex-col gap-2 border-l border-border/60 pl-2.5'>
          <div className='grid shrink-0 grid-cols-6 gap-1'>
            {PANELS.map((p) => (
              <button
                key={p.key}
                onClick={() => setPanel(p.key)}
                className={cn(
                  'rounded py-1 text-center text-[11px] transition-colors',
                  panel === p.key
                    ? 'bg-[#d9484c]/15 text-foreground'
                    : 'text-muted-foreground hover:bg-muted/40',
                )}
              >
                {p.name}
              </button>
            ))}
          </div>
          <GamePanel game={game} snap={snap} panel={panel} />
        </div>
      </div>

      <AlertDialog open={confirmReset} onOpenChange={setConfirmReset}>
        <AlertDialogContent size='sm'>
          <AlertDialogHeader>
            <AlertDialogTitle>删除存档？</AlertDialogTitle>
            <AlertDialogDescription>
              等级、装备、背包、天赋、建筑和当前楼层会全部清空，回到选职业界面。删了就找不回来了。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction variant='destructive' onClick={doReset}>
              确认删除
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {offline && (
        <div className='absolute inset-0 z-50 flex items-center justify-center bg-black/60 p-4'>
          <div className='max-h-full w-80 overflow-y-auto rounded-xl border border-border bg-card p-4'>
            <div className='flex items-center justify-between'>
              <p className='text-sm font-medium'>离线结算</p>
              {offline.bonus > 1 && (
                <span className='rounded bg-[#ffc857]/15 px-1.5 py-0.5 text-[10px] text-[#ffc857]'>
                  长途加成 ×{offline.bonus}
                </span>
              )}
            </div>
            <p className='mt-1 text-[11px] text-muted-foreground'>
              离开了 {offline.hours.toFixed(1)} 小时，队伍一直在打。
            </p>
            <div className='mt-3 space-y-1 text-xs'>
              <div className='flex justify-between'>
                <span className='text-muted-foreground'>金币</span>
                <span className='font-mono text-[#ffc857]'>
                  +{fmt(offline.gold)}
                </span>
              </div>
              <div className='flex justify-between'>
                <span className='text-muted-foreground'>经验</span>
                <span className='font-mono'>+{fmt(offline.exp)}</span>
              </div>
              <div className='flex justify-between'>
                <span className='text-muted-foreground'>魂晶</span>
                <span className='font-mono text-[#a06bd4]'>
                  +{fmt(offline.soul)}
                </span>
              </div>
              <div className='flex justify-between'>
                <span className='text-muted-foreground'>击杀（估）</span>
                <span className='font-mono'>{fmt(offline.kills)}</span>
              </div>
              <div className='flex justify-between'>
                <span className='text-muted-foreground'>掉落（估）</span>
                <span className='font-mono'>{offline.drops} 件</span>
              </div>
              <div className='flex justify-between'>
                <span className='text-muted-foreground'>挂机宝箱</span>
                <span className='font-mono text-[#ffc857]'>
                  {offline.chests} 个待开
                </span>
              </div>
            </div>

            {offline.rare && (
              <div className='mt-2 flex items-center gap-2 rounded border border-border/60 p-1.5'>
                <ItemIcon
                  cls={offline.rare.cls}
                  slot={offline.rare.slot}
                  quality={offline.rare.quality}
                  enhance={0}
                  size={24}
                />
                <div className='leading-tight'>
                  <div
                    className='text-[10px]'
                    style={{ color: QUALITY_COLORS[offline.rare.quality] }}
                  >
                    {QUALITY_NAMES[offline.rare.quality]} ·{' '}
                    {
                      SLOTS[offline.rare.cls].find(
                        (x) => x.key === offline.rare!.slot,
                      )?.name
                    }
                  </div>
                  <div className='text-[9px] text-muted-foreground'>
                    带回的装备 · 已入背包
                  </div>
                </div>
              </div>
            )}

            {offline.timeline.length > 0 && (
              <div className='mt-2 border-t border-border/60 pt-2'>
                <p className='text-[10px] text-muted-foreground'>这一夜</p>
                <div className='mt-1 max-h-32 space-y-0.5 overflow-y-auto pr-1'>
                  {offline.timeline.map((e, i) => (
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
              </div>
            )}

            {offline.letters.map((l, i) => (
              <div
                key={i}
                className='mt-2 rounded border border-border/60 bg-muted/30 p-1.5'
              >
                <p
                  className='text-[10px] font-medium'
                  style={{ color: LETTER_COLOR[l.tone] }}
                >
                  {l.title}
                </p>
                <p className='mt-0.5 text-[10px] leading-4 text-muted-foreground'>
                  {l.body}
                </p>
              </div>
            ))}

            <Button
              size='sm'
              className='mt-3 h-7 w-full text-xs'
              onClick={() => setOffline(null)}
            >
              收下
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

export const Component = GamePage;
export default GamePage;
