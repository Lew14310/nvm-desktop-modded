import { X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui';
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
 * 点开文件夹后的放大视图：标题 + 玻璃面板 + 磁贴网格。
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

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const jumpTo = (index: number) => {
    const host = scrollRef.current;
    if (!host) return;
    host.scrollTo({ top: index * host.clientHeight, behavior: 'smooth' });
  };

  // 挂到 body：内容区外层有 backdrop-filter，会把它变成 fixed 的包含块，
  // 直接渲染的话浮层盖不住顶部导航
  return createPortal(
    <div
      className='fixed inset-0 z-50 flex flex-col bg-background/70 px-6 pt-6 pb-4 backdrop-blur-xl'
      role='dialog'
      aria-modal='true'
      aria-label={leafName(folder)}
    >
      <header className='mx-auto flex w-full max-w-5xl shrink-0 items-start justify-between gap-3 pb-4'>
        <div className='min-w-0'>
          <h2 className='truncate text-lg font-semibold text-foreground'>
            {leafName(folder)}
          </h2>
          <p className='mt-0.5 truncate text-[11px] text-muted-foreground'>
            {folder}
            <span className='ml-2 tabular-nums'>{count}</span>
          </p>
        </div>
        <Button
          type='button'
          variant='ghost'
          size='icon-sm'
          className='shrink-0 rounded-full text-muted-foreground'
          aria-label={t('Close')}
          onClick={onClose}
        >
          <X className='size-4' aria-hidden='true' />
        </Button>
      </header>

      <div className='mx-auto flex min-h-0 w-full max-w-5xl flex-1 flex-col rounded-2xl border border-border/50 bg-card/50 p-4 shadow-xs backdrop-blur-md'>
        <div
          ref={scrollRef}
          className='scrollbar-hidden min-h-0 flex-1 overflow-y-auto overscroll-contain px-1'
        >
          <div className='grid grid-cols-[repeat(auto-fill,minmax(5.25rem,1fr))] gap-x-4 gap-y-6 pb-1'>
            {children}
          </div>
        </div>

        {pages > 1 && (
          <div className='flex shrink-0 items-center justify-center gap-1.5 pt-3'>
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
      </div>
    </div>,
    document.body,
  );
};
