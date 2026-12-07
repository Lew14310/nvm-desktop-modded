import { type LucideIcon } from 'lucide-react';
import { type ReactNode } from 'react';

import { cn } from '@/lib/utils';

/**
 * 页面头部：一行「小图标 + 标题 + 灰字说明」，右侧可放操作。
 * 版式**对齐 node 页「版本目录」那一行**（14px 标题 / 3.5 图标 / pb-2.5 /
 * border-border/60）：说明不占独立一行，跟 node 的「共 N 个版本」一样
 * 接在标题后面当小灰字，头才不会比 node 高一截。
 */
export function PageHeader({
  icon: Icon,
  title,
  description,
  actions,
  className,
}: {
  icon: LucideIcon;
  title: string;
  description?: string;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <header
      className={cn(
        'flex shrink-0 items-center justify-between gap-3 border-b border-border/60 pb-2.5',
        className,
      )}
    >
      <h2 className='flex min-w-0 items-center gap-1.5 text-sm font-semibold'>
        <Icon
          className='size-3.5 shrink-0 text-muted-foreground'
          strokeWidth={1.7}
          aria-hidden='true'
        />
        <span className='shrink-0'>{title}</span>
        {description && (
          <span className='min-w-0 truncate text-[0.6875rem] font-normal text-muted-foreground'>
            {description}
          </span>
        )}
      </h2>
      {actions && (
        <div className='flex shrink-0 items-center gap-2'>{actions}</div>
      )}
    </header>
  );
}
