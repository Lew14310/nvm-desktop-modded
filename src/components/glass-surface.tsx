import './glass-surface.css';

import { cn } from '@/lib/utils';

type GlassSurfaceProps = Omit<React.ComponentProps<'div'>, 'children'> & {
  /** 宽度，数字按 px 处理；默认撑满父容器 */
  width?: number | string;
  /** 高度，数字按 px 处理；'auto' 时由内容或 className 决定 */
  height?: number | string;
  borderRadius?: number | string;
  /** 0–1，底色浓度；0 时只剩描边与高光 */
  backgroundOpacity?: number;
  /** 背景模糊半径（px），透明桌面窗口下不会模糊到桌面 */
  blur?: number;
  saturation?: number;
  contentClassName?: string;
  children?: React.ReactNode;
};

export function GlassSurface({
  width = '100%',
  height = 'auto',
  borderRadius = 12,
  backgroundOpacity = 0.08,
  blur = 12,
  saturation = 1.4,
  className,
  contentClassName,
  style,
  children,
  ...props
}: GlassSurfaceProps) {
  const px = (value: number | string) =>
    typeof value === 'number' ? `${value}px` : value;

  return (
    <div
      {...props}
      className={cn('glass-surface', className)}
      style={
        {
          width: px(width),
          height: px(height),
          borderRadius: px(borderRadius),
          '--gs-frost': backgroundOpacity,
          '--gs-blur': `${blur}px`,
          '--gs-saturation': saturation,
          ...style,
        } as React.CSSProperties
      }
    >
      <span className='glass-surface__sheen' aria-hidden='true' />
      <span className='glass-surface__rim' aria-hidden='true' />
      <div className={cn('glass-surface__content', contentClassName)}>
        {children}
      </div>
    </div>
  );
}
