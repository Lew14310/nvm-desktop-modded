import { FolderOpen } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHandle,
  DrawerHeader,
  DrawerTitle,
} from '@/components/ui';
import { cn } from '@/lib/utils';

import { leafName } from './tile';

type Props = {
  /** 完整路径，标题只显示末级目录名 */
  folder: string;
  count: number;
  onClose: () => void;
  children: React.ReactNode;
};

/**
 * 点开文件夹后的右侧抽屉：和 Node 分组抽屉同一套组件与外观。
 * 网格内容由收藏页传进来（编辑、删除、勾选这些状态都留在那边），
 * 这里只负责铺版和底部翻页点。
 */
export const FolderView: React.FC<Props> = ({
  folder,
  count,
  onClose,
  children,
}) => {
  const { t } = useTranslation();
  const scrollRef = useRef<HTMLDivElement>(null);
  const [pages, setPages] = useState(1);
  const [page, setPage] = useState(0);

  // 关闭时先让抽屉播完退出动画，再通知父级卸载
  const [open, setOpen] = useState(true);
  const closeTimer = useRef<number | null>(null);
  useEffect(
    () => () => {
      if (closeTimer.current) window.clearTimeout(closeTimer.current);
    },
    [],
  );

  const requestClose = () => {
    setOpen(false);
    if (closeTimer.current) return;
    closeTimer.current = window.setTimeout(() => onClose(), 320);
  };

  // 一屏放不下时用点表示页数，滚动位置换算成当前页
  useEffect(() => {
    const host = scrollRef.current;
    if (!host) return;
    const sync = () => {
      const total = Math.max(
        1,
        Math.ceil(host.scrollHeight / host.clientHeight),
      );
      setPages(total);
      setPage(
        Math.min(total - 1, Math.round(host.scrollTop / host.clientHeight)),
      );
    };
    sync();
    host.addEventListener('scroll', sync, { passive: true });
    const observer = new ResizeObserver(sync);
    observer.observe(host);
    return () => {
      host.removeEventListener('scroll', sync);
      observer.disconnect();
    };
  }, [count]);

  const jumpTo = (index: number) => {
    const host = scrollRef.current;
    if (!host) return;
    host.scrollTo({ top: index * host.clientHeight, behavior: 'smooth' });
  };

  return (
    <Drawer
      direction='right'
      handleOnly
      open={open}
      onOpenChange={(openState) => {
        if (!openState) requestClose();
      }}
    >
      <DrawerContent className='gap-0' aria-label={leafName(folder)}>
        <DrawerHandle aria-label={t('Drawer-Drag')} />
        <DrawerHeader className='shrink-0 gap-3 rounded-t-2xl bg-surface-40 bg-linear-to-br from-primary/8 to-transparent p-5 sm:p-6'>
          <span className='grid size-10 place-items-center rounded-xl bg-background text-primary shadow-xs'>
            <FolderOpen className='size-5' aria-hidden='true' />
          </span>
          <div className='flex min-w-0 items-start gap-3'>
            <div className='min-w-0 flex-1 space-y-1.5'>
              <DrawerTitle className='truncate text-xl font-semibold tracking-tight'>
                {leafName(folder)}
              </DrawerTitle>
              <DrawerDescription
                className='truncate text-xs leading-relaxed'
                title={folder}
              >
                {folder}
              </DrawerDescription>
            </div>
            <span className='mt-0.5 grid h-[18px] min-w-[18px] shrink-0 place-items-center rounded-full bg-primary px-1.5 text-[10px] leading-none font-semibold text-primary-foreground tabular-nums'>
              {count > 99 ? '99+' : count}
            </span>
          </div>
        </DrawerHeader>

        <div
          ref={scrollRef}
          className='scrollbar-hidden min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5 sm:px-6 sm:py-6'
        >
          <div className='grid grid-cols-[repeat(auto-fill,4.5rem)] gap-x-2.5 gap-y-4 pb-1'>
            {children}
          </div>
        </div>

        {pages > 1 && (
          <div className='flex shrink-0 items-center justify-center gap-1.5 pb-4'>
            {Array.from({ length: pages }, (_, index) => (
              <button
                key={index}
                type='button'
                aria-label={`${index + 1} / ${pages}`}
                aria-current={index === page}
                onClick={() => jumpTo(index)}
                className={cn(
                  'size-1.5 cursor-pointer rounded-full transition-colors',
                  index === page
                    ? 'bg-foreground/75'
                    : 'bg-foreground/25 hover:bg-foreground/45',
                )}
              />
            ))}
          </div>
        )}
      </DrawerContent>
    </Drawer>
  );
};
