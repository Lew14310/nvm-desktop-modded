import { modalShadowClassName } from './surface-styles';
import { cn } from '@/lib/utils';
import * as React from 'react';
import { Drawer as DrawerPrimitive } from 'vaul';

const DrawerCloseContext = React.createContext<{ close: () => void }>({
  close: () => {},
});

function Drawer({
  onOpenChange,
  ...props
}: React.ComponentProps<typeof DrawerPrimitive.Root>) {
  const value = React.useMemo(
    () => ({ close: () => onOpenChange?.(false) }),
    [onOpenChange],
  );
  return (
    <DrawerCloseContext.Provider value={value}>
      <DrawerPrimitive.Root onOpenChange={onOpenChange} {...props} />
    </DrawerCloseContext.Provider>
  );
}

function DrawerTrigger({
  ...props
}: React.ComponentProps<typeof DrawerPrimitive.Trigger>) {
  return <DrawerPrimitive.Trigger data-slot='drawer-trigger' {...props} />;
}

function DrawerPortal({
  ...props
}: React.ComponentProps<typeof DrawerPrimitive.Portal>) {
  return <DrawerPrimitive.Portal data-slot='drawer-portal' {...props} />;
}

function DrawerClose({
  ...props
}: React.ComponentProps<typeof DrawerPrimitive.Close>) {
  return <DrawerPrimitive.Close data-slot='drawer-close' {...props} />;
}

function DrawerOverlay({
  className,
  ...props
}: React.ComponentProps<typeof DrawerPrimitive.Overlay>) {
  return (
    <DrawerPrimitive.Overlay
      data-slot='drawer-overlay'
      className={cn(
        'fixed inset-0 z-40 bg-black/20 supports-backdrop-filter:backdrop-blur-xs',
        className,
        'hidden',
      )}
      {...props}
    />
  );
}

function DrawerContent({
  className,
  children,
  ...props
}: React.ComponentProps<typeof DrawerPrimitive.Content>) {
  return (
    <DrawerPortal data-slot='drawer-portal'>
      <DrawerOverlay />
      <DrawerPrimitive.Content
        data-slot='drawer-content'
        className={cn(
          'group/drawer-content fixed z-40 after:hidden! flex h-auto flex-col bg-popover text-sm text-popover-foreground outline-none data-[vaul-drawer-direction=bottom]:inset-x-3 data-[vaul-drawer-direction=bottom]:bottom-3 data-[vaul-drawer-direction=bottom]:max-h-[90dvh] data-[vaul-drawer-direction=bottom]:rounded-2xl data-[vaul-drawer-direction=left]:inset-y-3 data-[vaul-drawer-direction=left]:left-3 data-[vaul-drawer-direction=left]:w-[clamp(28rem,42vw,42rem)] data-[vaul-drawer-direction=left]:max-w-[calc(100dvw-1.5rem)] data-[vaul-drawer-direction=left]:rounded-2xl data-[vaul-drawer-direction=right]:inset-y-3 data-[vaul-drawer-direction=right]:right-3 data-[vaul-drawer-direction=right]:w-[clamp(28rem,42vw,42rem)] data-[vaul-drawer-direction=right]:max-w-[calc(100dvw-1.5rem)] data-[vaul-drawer-direction=right]:rounded-2xl data-[vaul-drawer-direction=top]:inset-x-3 data-[vaul-drawer-direction=top]:top-3 data-[vaul-drawer-direction=top]:max-h-[90dvh] data-[vaul-drawer-direction=top]:rounded-2xl',
          modalShadowClassName,
          className,
        )}
        {...props}
      >
        <div className='mx-auto mt-4 hidden h-1 w-24 shrink-0 rounded-full bg-muted group-data-[vaul-drawer-direction=bottom]/drawer-content:block' />
        {children}
      </DrawerPrimitive.Content>
    </DrawerPortal>
  );
}

type HandleDrag = {
  pointerId: number;
  startX: number;
  width: number;
  panel: HTMLElement;
  moved: number;
  dir: -1 | 0 | 1;
};

function DrawerHandle({ className, ...props }: React.ComponentProps<'div'>) {
  const { close } = React.useContext(DrawerCloseContext);
  const dragRef = React.useRef<HandleDrag | null>(null);
  const stopRef = React.useRef<(() => void) | null>(null);

  React.useEffect(
    () => () => {
      stopRef.current?.();
      stopRef.current = null;
    },
    [],
  );

  const reset = (drag: HandleDrag) => {
    const { panel } = drag;
    panel.style.animation = '';
    panel.style.transition = 'transform 240ms cubic-bezier(0.22, 1, 0.36, 1)';
    panel.style.transformOrigin = 'right center';
    panel.style.transform = 'translate3d(0, 0, 0) scaleX(1)';
    const clear = () => {
      panel.style.transition = '';
      panel.style.transform = '';
      panel.style.transformOrigin = '';
    };
    stopRef.current?.();
    const timer = window.setTimeout(clear, 260);
    stopRef.current = () => window.clearTimeout(timer);
  };

  const flyOut = (drag: HandleDrag) => {
    const { panel, width, dir } = drag;
    const target = dir > 0 ? width + 40 : -(width + 40);
    const current = panel.style.transform || 'translate3d(0, 0, 0)';
    stopRef.current?.();
    const animation = panel.animate(
      [
        { transform: current, opacity: 1 },
        { transform: `translate3d(${target}px, 0, 0) scaleX(1)`, opacity: 1 },
      ],
      {
        duration: dir > 0 ? 240 : 280,
        easing:
          dir > 0
            ? 'cubic-bezier(0.4, 0, 1, 1)'
            : 'cubic-bezier(0.55, 0, 0.85, 0.45)',
        fill: 'forwards',
      },
    );
    stopRef.current = () => animation.cancel();
    animation.onfinish = () => {
      stopRef.current = null;
      // 面板已经滑出视野：禁止 vaul 的退场动画把面板闪回原位
      panel.style.animation = 'none';
      panel.style.transform = `translate3d(${target}px, 0, 0) scaleX(1)`;
      close();
    };
  };

  return (
    <div
      data-slot='drawer-handle'
      className={cn(
        // Vaul injects unlayered handle styles; explicit overrides keep this handle rem-based.
        'absolute! top-1/2! left-1! mx-0! h-10! w-1! -translate-y-1/2 cursor-grab touch-none rounded-full! bg-muted-foreground/25! select-none active:cursor-grabbing',
        className,
      )}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        const panel = event.currentTarget.closest<HTMLElement>(
          '[data-slot="drawer-content"]',
        );
        if (!panel) return;
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        panel.style.transition = 'none';
        panel.style.animation = 'none';
        dragRef.current = {
          pointerId: event.pointerId,
          startX: event.clientX,
          width: panel.getBoundingClientRect().width,
          panel,
          moved: 0,
          dir: 0,
        };
      }}
      onPointerMove={(event) => {
        const drag = dragRef.current;
        if (!drag || drag.pointerId !== event.pointerId) return;
        const dx = event.clientX - drag.startX;
        drag.moved = Math.max(drag.moved, Math.abs(dx));
        if (Math.abs(dx) < 1) return;
        drag.dir = dx > 0 ? 1 : -1;
        const { panel, width } = drag;
        panel.style.transformOrigin = 'right center';
        if (dx > 0) {
          // 向右：整块跟手位移
          panel.style.transform = `translate3d(${dx}px, 0, 0)`;
        } else {
          // 向左：右缘固定，越拉越紧的果冻拉伸，永远拉不满
          const eased =
            1 - Math.exp(-Math.abs(dx) / Math.max(width * 0.3, 130));
          panel.style.transform = `translate3d(${-eased * 26}px, 0, 0) scaleX(${1 + eased * 0.075})`;
        }
      }}
      onPointerUp={(event) => {
        const drag = dragRef.current;
        if (!drag || drag.pointerId !== event.pointerId) return;
        dragRef.current = null;
        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
          event.currentTarget.releasePointerCapture(event.pointerId);
        }
        if (drag.moved < 4 || drag.dir === 0) {
          reset(drag);
          return;
        }
        flyOut(drag);
      }}
      onPointerCancel={(event) => {
        const drag = dragRef.current;
        if (!drag || drag.pointerId !== event.pointerId) return;
        dragRef.current = null;
        reset(drag);
      }}
      {...props}
    />
  );
}

function DrawerHeader({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot='drawer-header'
      className={cn(
        'flex flex-col gap-0.5 p-4 group-data-[vaul-drawer-direction=bottom]/drawer-content:text-center group-data-[vaul-drawer-direction=top]/drawer-content:text-center md:gap-0.5 md:text-left',
        className,
      )}
      {...props}
    />
  );
}

function DrawerFooter({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot='drawer-footer'
      className={cn(
        'mt-auto flex flex-col gap-2 bg-linear-to-tr from-primary/8 to-transparent p-4',
        className,
      )}
      {...props}
    />
  );
}

function DrawerTitle({
  className,
  ...props
}: React.ComponentProps<typeof DrawerPrimitive.Title>) {
  return (
    <DrawerPrimitive.Title
      data-slot='drawer-title'
      className={cn('text-base font-medium text-foreground', className)}
      {...props}
    />
  );
}

function DrawerDescription({
  className,
  ...props
}: React.ComponentProps<typeof DrawerPrimitive.Description>) {
  return (
    <DrawerPrimitive.Description
      data-slot='drawer-description'
      className={cn('text-sm text-muted-foreground', className)}
      {...props}
    />
  );
}

export {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerHandle,
  DrawerOverlay,
  DrawerPortal,
  DrawerTitle,
  DrawerTrigger,
};
