import { ArrowDown, ArrowUp, EyeOff, ListOrdered, Pin } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { PageHeader } from '@/components/page-header';
import { Button, Switch } from '@/components/ui';
import { moveKey, resolveHidden, resolveNav } from '@/lib/nav-order';
import { cn } from '@/lib/utils';
import { useAppContext } from '@/app-context';
import { NAV_ITEMS } from './nav-items';
import { SettingTabs } from './setting-tabs';

/**
 * 菜单设置：顺序、显隐、启动后默认打开哪一页。
 *
 * 只存键名（见 lib/nav-order），所以这里改的是一串字符串，文案和图标仍由
 * nav-items.ts 提供。设置项本身不允许隐藏——它是进入这里的唯一入口。
 */
function NavSettingsPage() {
  const { t } = useTranslation();
  const { settings, updateSetting } = useAppContext();

  // 全量清单（含已隐藏的），隐藏项在下面标灰但仍然可以调位置
  const ordered = resolveNav(NAV_ITEMS, settings.nav_order, null);
  const hidden = new Set(resolveHidden(settings.nav_hidden));
  const visible = ordered.filter((item) => !hidden.has(item.key));
  // 兜底：配置里指向的项被隐藏/删掉时，落到第一个可见项
  const defaultNav =
    visible.find((item) => item.key === settings.default_nav)?.key ??
    visible[0]?.key;

  const save = (patch: Partial<Nvmd.Setting>) => {
    void updateSetting({ ...settings, ...patch });
  };

  const move = (key: string, delta: -1 | 1) => {
    save({
      nav_order: moveKey(
        ordered.map((item) => item.key),
        key,
        delta,
      ),
    });
  };

  const toggleHidden = (key: string, next: boolean) => {
    const nextHidden = new Set(hidden);
    if (next) nextHidden.add(key);
    else nextHidden.delete(key);

    // 全隐藏会让导航变空，最后一项不让关
    if (nextHidden.size >= NAV_ITEMS.length) return;

    const patch: Partial<Nvmd.Setting> = { nav_hidden: [...nextHidden] };
    // 把当前默认页藏掉了，就顺手把默认页挪到剩下的第一项
    if (next && settings.default_nav === key) {
      const fallback = NAV_ITEMS.find(
        (item) => !nextHidden.has(item.key) && item.key !== 'setting',
      );
      patch.default_nav = fallback?.key ?? 'bookmark';
    }
    save(patch);
  };

  return (
    <div className='flex h-full min-h-0 flex-col gap-2.5'>
      <PageHeader
        icon={ListOrdered}
        title={t('Nav-Config')}
        description={t('Nav-Desc')}
      />
      <SettingTabs />
      <div className='scrollbar-hidden min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain pb-2'>
        <section className='space-y-3 rounded-xl bg-surface-35 p-4'>
          <div className='space-y-1'>
            <h3 className='flex items-center gap-2 text-xs font-semibold'>
              <Pin className='size-3.5 text-muted-foreground' />
              {t('Nav-Default')}
            </h3>
            <p className='text-xs leading-relaxed text-muted-foreground'>
              {t('Nav-Default-Hint')}
            </p>
          </div>
          <div className='flex flex-wrap gap-1.5'>
            {visible.map((item) => {
              const text = item.literal ? item.label : t(item.label);
              return (
                <Button
                  key={item.key}
                  type='button'
                  variant='ghost'
                  size='sm'
                  onClick={() => save({ default_nav: item.key })}
                  className={cn(
                    'h-7 gap-1.5 px-2 text-xs font-medium',
                    defaultNav === item.key
                      ? 'bg-muted text-foreground ring-1 ring-primary/45 ring-inset'
                      : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
                  )}
                >
                  <item.icon className='size-3.5' strokeWidth={1.7} />
                  {text}
                </Button>
              );
            })}
          </div>
        </section>

        <section className='space-y-2 rounded-xl bg-surface-35 p-4'>
          <div className='space-y-1 pb-1'>
            <h3 className='text-xs font-semibold'>{t('Nav-Order')}</h3>
            <p className='text-xs leading-relaxed text-muted-foreground'>
              {t('Nav-Order-Hint')}
            </p>
          </div>
          {ordered.map((item, index) => {
            const text = item.literal ? item.label : t(item.label);
            const isHidden = hidden.has(item.key);
            const isSetting = item.key === 'setting';
            return (
              <div
                key={item.key}
                className={cn(
                  'flex items-center gap-2 rounded-lg px-2 py-1.5 transition-colors',
                  isHidden ? 'opacity-50' : 'hover:bg-muted/40',
                )}
              >
                <item.icon
                  className='size-4 shrink-0 text-muted-foreground'
                  strokeWidth={1.7}
                />
                <span
                  className={cn(
                    'min-w-0 flex-1 truncate text-xs',
                    isHidden && 'line-through',
                  )}
                >
                  {text}
                </span>
                <Button
                  type='button'
                  variant='ghost'
                  size='sm'
                  aria-label={t('Nav-Up')}
                  disabled={index === 0}
                  onClick={() => move(item.key, -1)}
                  className='size-6 shrink-0 p-0 text-muted-foreground'
                >
                  <ArrowUp className='size-3.5' />
                </Button>
                <Button
                  type='button'
                  variant='ghost'
                  size='sm'
                  aria-label={t('Nav-Down')}
                  disabled={index === ordered.length - 1}
                  onClick={() => move(item.key, 1)}
                  className='size-6 shrink-0 p-0 text-muted-foreground'
                >
                  <ArrowDown className='size-3.5' />
                </Button>
                <Switch
                  checked={!isHidden}
                  disabled={isSetting}
                  onCheckedChange={(next) => toggleHidden(item.key, !next)}
                  aria-label={text}
                />
              </div>
            );
          })}
          <p className='flex items-center gap-1.5 pt-1 text-[11px] text-muted-foreground'>
            <EyeOff className='size-3' />
            {t('Nav-Keep-Setting')}
          </p>
        </section>
      </div>
    </div>
  );
}

export const Component = NavSettingsPage;
export default NavSettingsPage;
