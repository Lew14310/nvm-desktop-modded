import {
  floatingSurfaceClassName,
  floatingOptionClassName,
} from './ui/surface-styles';

export const workspaceStyles = {
  popover: `${floatingSurfaceClassName} p-1.5`,
  option: floatingOptionClassName,
  primaryAction:
    'h-9 gap-2 rounded-xl border-0 bg-primary/10 bg-linear-to-br from-primary/5 to-transparent px-3.5 text-xs text-foreground shadow-xs shadow-primary/5 hover:bg-primary/15',
  /** 页面头里的主操作：矮一档（24px），配合 30px 的页头 */
  headerAction:
    'h-6 gap-1.5 rounded-lg border-0 bg-primary/10 bg-linear-to-br from-primary/5 to-transparent px-2 text-xs text-foreground shadow-xs shadow-primary/5 hover:bg-primary/15',
  refreshAction:
    'group h-8 gap-2 rounded-lg border-0 bg-surface-40 px-3 text-xs font-medium text-muted-foreground hover:bg-surface-hover-80 hover:text-foreground',
  removeAction:
    'h-7 gap-1.5 rounded-lg border-0 bg-surface-50 px-2.5 text-xs text-muted-foreground hover:bg-destructive/10 hover:text-destructive',
  terminalAction:
    'h-7 gap-1.5 rounded-lg border-0 bg-surface-50 px-2.5 text-xs text-muted-foreground hover:bg-surface-hover-80 hover:text-foreground',
  select:
    'h-8 w-full min-w-0 rounded-lg border-0 bg-surface-50 text-xs shadow-none hover:bg-surface-hover-80',
  dialog:
    'flex w-[clamp(28rem,calc(26rem+8vw),36rem)] max-w-[calc(100dvw-2rem)]! max-h-[calc(100dvh-3rem)] flex-col gap-5 overflow-hidden rounded-2xl p-[clamp(1rem,3dvh,1.75rem)] shadow-[0_1.5rem_4rem_-0.75rem_rgb(0_0_0/0.28),0_0.5rem_1.25rem_-0.5rem_rgb(0_0_0/0.16)] dark:shadow-[0_1.5rem_4rem_-0.75rem_rgb(0_0_0/0.65),0_0.5rem_1.25rem_-0.5rem_rgb(0_0_0/0.4)]',
  footer:
    'm-0 flex! shrink-0 flex-row justify-end gap-2 rounded-xl border-0 bg-surface-40 p-3',
};
