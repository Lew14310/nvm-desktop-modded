import { Keyboard, Pin, PinOff, Sparkles, Star, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { PageHeader } from '@/components/page-header';
import { Button, Switch } from '@/components/ui';
import { comboFromEvent, formatCombo } from '@/lib/launcher-hotkey';
import { cn } from '@/lib/utils';
import {
  launcherOverview,
  launcherSetGlobalHotkeys,
  launcherSetHotkeys,
  launcherSetShortcut,
  launcherPin,
} from '@/services/cmds';
import { LauncherGlyph } from './launcher-glyph';
import { SettingTabs } from './setting-tabs';

/**
 * 收藏夹配置：启动器「搜索系统软件」那一栏的常用软件。
 *
 * 排序固定按打开次数，置顶的永远在最前；每条可以钉住，也可以录一个组合键，
 * 但那个组合键只在 Alt+Space 唤起面板后才认（面板收起时按键归别的程序）。
 */
function LauncherSettingsPage() {
  const { t } = useTranslation();
  const [apps, setApps] = useState<Nvmd.LauncherHit[]>([]);
  const [hotkeys, setHotkeys] = useState(true);
  const [globalHotkeys, setGlobalHotkeys] = useState(false);
  // 上一次注册失败（被别的程序占用）的组合键
  const [failedKeys, setFailedKeys] = useState<string[]>([]);
  // 正在录快捷键的那一条（path），同一时刻只录一条
  const [recording, setRecording] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  // 每次改完（置顶/快捷键/开关）自增一次，触发重读
  const [version, setVersion] = useState(0);

  const reload = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    let alive = true;
    launcherOverview(0)
      .then((overview) => {
        if (!alive) return;
        setApps(overview.apps);
        setHotkeys(overview.hotkeys);
        setGlobalHotkeys(overview.globalHotkeys);
      })
      .catch(() => {
        if (alive) setApps([]);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [version]);

  // 录制时吃掉所有按键：Esc 取消，Backspace 清空，其余要求至少带一个修饰键
  useEffect(() => {
    if (!recording) return;
    const onKeyDown = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopPropagation();
      if (event.key === 'Escape') {
        setRecording(null);
        return;
      }
      if (event.key === 'Backspace' || event.key === 'Delete') {
        const path = recording;
        setRecording(null);
        void launcherSetShortcut(path, '').then(reload);
        return;
      }
      const combo = comboFromEvent(event);
      if (!combo) return;
      const path = recording;
      setRecording(null);
      void launcherSetShortcut(path, combo).then(reload);
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [recording, reload]);

  const togglePin = (app: Nvmd.LauncherHit) => {
    void launcherPin(app.path, !app.pinned).then(reload);
  };

  const toggleHotkeys = (next: boolean) => {
    setHotkeys(next);
    void launcherSetHotkeys(next).then(reload);
  };

  const toggleGlobalHotkeys = (next: boolean) => {
    setGlobalHotkeys(next);
    launcherSetGlobalHotkeys(next)
      .then((failed) => {
        setFailedKeys(failed);
        if (failed.length) {
          toast.warning(
            t('Launcher-Hotkeys-Global-Failed', {
              keys: failed.map(formatCombo).join('、'),
            }),
          );
        }
      })
      .catch(() => {
        setGlobalHotkeys(!next); // 存盘失败就退回原状态，别让开关撒谎
        toast.error(t('Launcher-Hotkeys-Global-Error'));
      })
      .finally(reload);
  };

  return (
    <div className='flex h-full min-h-0 flex-col gap-2.5'>
      <PageHeader
        icon={Star}
        title={t('Launcher-Config')}
        description={t('Launcher-Desc-Short')}
      />
      <SettingTabs />
      <div className='scrollbar-hidden min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain pb-2'>
        <section className='space-y-3 rounded-xl bg-surface-35 p-4'>
          <div className='flex items-start justify-between gap-4'>
            <div className='min-w-0 space-y-1'>
              <h3 className='flex items-center gap-2 text-xs font-semibold'>
                <Keyboard className='size-3.5 text-muted-foreground' />
                {t('Launcher-Hotkeys')}
              </h3>
              <p className='text-xs leading-relaxed text-muted-foreground'>
                {t('Launcher-Hotkeys-Desc')}
              </p>
            </div>
            <Switch
              checked={hotkeys}
              onCheckedChange={toggleHotkeys}
              aria-label={t('Launcher-Hotkeys')}
            />
          </div>

          {/* 面板外：把同一批组合键注册成系统全局键，依赖上面那个总开关 */}
          <div
            className={cn(
              'space-y-1 border-t border-border/50 pt-3',
              !hotkeys && 'opacity-50',
            )}
          >
            <div className='flex items-start justify-between gap-4'>
              <div className='min-w-0 space-y-1'>
                <h4 className='text-xs font-semibold'>
                  {t('Launcher-Hotkeys-Global')}
                </h4>
                <p className='text-xs leading-relaxed text-muted-foreground'>
                  {t('Launcher-Hotkeys-Global-Desc')}
                </p>
              </div>
              <Switch
                checked={globalHotkeys}
                disabled={!hotkeys}
                onCheckedChange={toggleGlobalHotkeys}
                aria-label={t('Launcher-Hotkeys-Global')}
              />
            </div>
            {failedKeys.length > 0 && (
              <p className='text-[10px] leading-relaxed text-destructive'>
                {t('Launcher-Hotkeys-Global-Failed', {
                  keys: failedKeys.map(formatCombo).join('、'),
                })}
              </p>
            )}
          </div>
        </section>

        <section className='space-y-3 rounded-xl bg-surface-35 p-4'>
          <div className='flex items-center justify-between gap-3'>
            <h3 className='flex items-center gap-2 text-xs font-semibold'>
              <Sparkles className='size-3.5 text-muted-foreground' />
              {t('Launcher-Favorites')}
              <span className='rounded-full bg-muted px-1.5 py-0.5 text-[10px] leading-none text-muted-foreground tabular-nums'>
                {apps.length}
              </span>
            </h3>
            <span className='text-[10px] text-muted-foreground/70'>
              {t('Launcher-Favorites-Hint')}
            </span>
          </div>

          {apps.length === 0 ? (
            <p className='rounded-lg bg-inset-70 px-3 py-6 text-center text-xs text-muted-foreground'>
              {loading ? t('Launcher-Loading') : t('Launcher-Empty')}
            </p>
          ) : (
            <ul className='space-y-1.5'>
              {apps.map((app, index) => {
                const isRecording = recording === app.path;
                return (
                  <li
                    key={app.path}
                    className={cn(
                      'flex items-center gap-3 rounded-lg bg-inset-70 px-3 py-2',
                      app.pinned && 'ring-1 ring-primary/35 ring-inset',
                    )}
                  >
                    <span className='w-4 shrink-0 text-center text-[10px] text-muted-foreground/60 tabular-nums'>
                      {index + 1}
                    </span>
                    <LauncherGlyph hit={app} className='size-5' />
                    <div className='min-w-0 flex-1'>
                      <p className='truncate text-xs font-medium'>
                        {app.name}
                        {app.ext && (
                          <span className='text-muted-foreground/60'>
                            .{app.ext}
                          </span>
                        )}
                      </p>
                      <p className='truncate text-[10px] text-muted-foreground/70'>
                        {t('Launcher-Count', { count: app.count })}
                        <span className='mx-1'>·</span>
                        <span title={app.path}>{app.path}</span>
                      </p>
                    </div>

                    {isRecording ? (
                      <span className='shrink-0 rounded-md bg-primary/12 px-2 py-1 text-[10px] font-medium text-primary'>
                        {t('Launcher-Recording')}
                      </span>
                    ) : app.shortcut ? (
                      <button
                        type='button'
                        onClick={() => setRecording(app.path)}
                        title={t('Launcher-Shortcut-Edit')}
                        className='flex shrink-0 items-center gap-1 rounded-md bg-foreground/8 px-2 py-1 text-[10px] font-medium tabular-nums transition-colors hover:bg-foreground/14'
                      >
                        {formatCombo(app.shortcut)}
                        <X
                          className='size-3 text-muted-foreground hover:text-foreground'
                          onClick={(event) => {
                            event.stopPropagation();
                            void launcherSetShortcut(app.path, '').then(reload);
                          }}
                        />
                      </button>
                    ) : (
                      <Button
                        type='button'
                        variant='ghost'
                        size='xs'
                        className='shrink-0 text-[10px] text-muted-foreground'
                        onClick={() => setRecording(app.path)}
                      >
                        {t('Launcher-Shortcut-Set')}
                      </Button>
                    )}

                    <Button
                      type='button'
                      variant='ghost'
                      size='icon-xs'
                      className={cn(
                        'shrink-0',
                        app.pinned
                          ? 'text-primary'
                          : 'text-muted-foreground hover:text-foreground',
                      )}
                      title={t(app.pinned ? 'Launcher-Unpin' : 'Launcher-Pin')}
                      aria-label={t(
                        app.pinned ? 'Launcher-Unpin' : 'Launcher-Pin',
                      )}
                      onClick={() => togglePin(app)}
                    >
                      {app.pinned ? (
                        <Pin className='size-3.5 fill-current' />
                      ) : (
                        <PinOff className='size-3.5' />
                      )}
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

export const Component = LauncherSettingsPage;
export default LauncherSettingsPage;
