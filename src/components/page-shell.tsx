import { type LucideIcon } from 'lucide-react';
import { type ReactNode } from 'react';

import { PageHeader } from '@/components/page-header';
import { cn } from '@/lib/utils';

/**
 * 设置类页面的统一外壳：标题区 + 可滚动内容区。
 * 已经自带标题的页面（主题、设置、提示）直接渲染各自的内容体，不用这个壳。
 */
export function PageShell({
  icon: Icon,
  title,
  description,
  actions,
  tabs,
  children,
  className,
}: {
  icon: LucideIcon;
  title: string;
  description?: string;
  actions?: ReactNode;
  /** 页头下面的二级菜单（如设置的 设置/主题/提示/配置），跟着页头一起不滚动 */
  tabs?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn('flex h-full min-h-0 flex-col gap-2.5', className)}>
      <PageHeader
        icon={Icon}
        title={title}
        description={description}
        actions={actions}
      />
      {tabs}
      <div className='scrollbar-hidden min-h-0 flex-1 overflow-y-auto overscroll-contain pb-2'>
        {children}
      </div>
    </section>
  );
}
