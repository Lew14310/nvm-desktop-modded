import { AppWindow, FileText } from 'lucide-react';

import { cn } from '@/lib/utils';

/**
 * 启动器的图标格子。
 *
 * 后端从 exe / lnk 里抽出了 32px 的真实图标（PNG data URL），有就画它；
 * 取不到（非 Windows、网络盘、权限不足）再退回通用形状图标，至少不会空一块。
 */
export function LauncherGlyph({
  hit,
  className,
}: {
  hit: Pick<Nvmd.LauncherHit, 'kind' | 'icon'>;
  className?: string;
}) {
  if (hit.icon) {
    return (
      <img
        src={hit.icon}
        alt=''
        draggable={false}
        className={cn(
          'size-4 shrink-0 rounded-[3px] object-contain',
          className,
        )}
      />
    );
  }
  const Icon = hit.kind === 'app' ? AppWindow : FileText;
  return (
    <Icon
      className={cn('size-4 shrink-0 text-muted-foreground', className)}
      strokeWidth={1.7}
      aria-hidden='true'
    />
  );
}
