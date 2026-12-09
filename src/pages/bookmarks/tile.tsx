import { Check, MoreHorizontal, Pencil, Pin, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui';
import { cn } from '@/lib/utils';

import { colorFor } from './colors';

export function hostOf(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url.replace(/^https?:\/\//, '').split('/')[0];
  }
}

/** 路径末级：`收藏夹栏/技术/前端` → `前端` */
export function leafName(folder: string) {
  return folder.split('/').filter(Boolean).pop() || folder;
}

export function glyphText(
  item: Pick<Nvmd.Bookmark, 'iconText' | 'title' | 'url'>,
) {
  const raw = (item.iconText || item.title || hostOf(item.url)).trim();
  return raw ? Array.from(raw).slice(0, 2).join('') : '?';
}

type GlyphProps = {
  item: Nvmd.Bookmark;
  /** renders the image or the solid block, no size of its own */
  className?: string;
};

/**
 * 图标本体：纯色块 / 在线图 / 本地上传图 / 域名 favicon 逐级兜底。
 * 外层负责圆角与尺寸，这里只铺满。
 */
export const BookmarkGlyph: React.FC<GlyphProps> = ({ item, className }) => {
  const mode = item.iconType || 'auto';
  const signature = `${mode}|${item.icon}|${item.url}`;
  // 换网址/换图标就重新从第一候选开始，用签名比对代替 effect 重置
  const [attempt, setAttempt] = useState({ signature, stage: 0 });
  const stage = attempt.signature === signature ? attempt.stage : 0;

  const candidates = useMemo(() => {
    if (mode === 'color') return [];
    const list: string[] = [];
    if (item.icon) list.push(item.icon);
    const host = hostOf(item.url);
    if (host) {
      list.push(`https://${host}/favicon.ico`);
      list.push(`https://www.google.com/s2/favicons?domain=${host}&sz=64`);
    }
    return list;
  }, [mode, item.icon, item.url]);

  const solid = mode === 'color' || stage >= candidates.length;

  if (!solid) {
    const src = candidates[stage];
    return (
      <img
        src={src}
        alt=''
        loading='lazy'
        referrerPolicy='no-referrer'
        draggable={false}
        className={cn('size-full object-contain', className)}
        onError={() => setAttempt({ signature, stage: stage + 1 })}
      />
    );
  }

  return (
    <span
      className={cn(
        'grid size-full place-items-center font-semibold text-white',
        className,
      )}
      style={{
        backgroundColor:
          mode === 'color'
            ? item.color || colorFor(item.url)
            : colorFor(item.url),
        fontSize: '1rem',
        lineHeight: 1,
      }}
      aria-hidden='true'
    >
      {glyphText(item)}
    </span>
  );
};

type FolderCardProps = {
  /** 完整路径，卡片上只显示末级 */
  folder: string;
  items: Nvmd.Bookmark[];
  onOpen: () => void;
};

/**
 * 文件夹卡片：四宫格预览前四条书签，右上角挂总数徽标。
 * 尺寸、圆角、阴影都跟书签磁贴对齐，混排在一张网格里不会参差。
 */
export const FolderCard: React.FC<FolderCardProps> = ({
  folder,
  items,
  onOpen,
}) => {
  const preview = items.slice(0, 4);

  return (
    <div
      data-bookmark-id={`folder:${folder}`}
      className='flex min-w-0 flex-col items-center gap-2'
    >
      <button
        type='button'
        onClick={onOpen}
        title={folder}
        className={cn(
          'group/card relative grid size-[72px] cursor-pointer place-items-center rounded-2xl',
          'bg-gradient-to-b from-card to-muted/60 ring-1 ring-border/50 shadow-sm',
          'transition-[transform,box-shadow] duration-150 motion-reduce:transition-none',
          'hover:-translate-y-0.5 hover:ring-border hover:shadow-lg motion-reduce:hover:translate-y-0',
          'focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none',
        )}
      >
        <span
          className={cn(
            'grid gap-1',
            preview.length === 1 ? 'size-8' : 'size-10 grid-cols-2 grid-rows-2',
          )}
        >
          {preview.map((item) => (
            <span
              key={item.id}
              className='overflow-hidden rounded-sm bg-card/60'
            >
              <BookmarkGlyph item={item} />
            </span>
          ))}
        </span>
        <span className='absolute top-0.5 right-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-foreground/70 px-1 text-[9px] leading-none font-medium text-background tabular-nums'>
          {items.length > 99 ? '99+' : items.length}
        </span>
      </button>

      <span
        className='line-clamp-2 h-8 w-full text-center text-[11px] leading-4 text-foreground/80'
        title={folder}
      >
        {leafName(folder)}
      </span>
    </div>
  );
};

type TileProps = {
  item: Nvmd.Bookmark;
  dragging: boolean;
  hovered: boolean;
  selectMode: boolean;
  selected: boolean;
  onOpen: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onTogglePin: () => void;
  onToggleSelect: () => void;
  onDragStart: (event: React.DragEvent) => void;
  onDragEnd: () => void;
  onDragOver: (event: React.DragEvent) => void;
  onDrop: (event: React.DragEvent) => void;
  /** 文件夹浮层里不允许拖动，传 false 关掉 */
  dragEnabled?: boolean;
};

export const BookmarkTile: React.FC<TileProps> = ({
  item,
  dragging,
  hovered,
  selectMode,
  selected,
  onOpen,
  onEdit,
  onDelete,
  onTogglePin,
  onToggleSelect,
  onDragStart,
  onDragEnd,
  onDragOver,
  onDrop,
  dragEnabled = true,
}) => {
  const { t } = useTranslation();
  const solid = (item.iconType || 'auto') === 'color';

  return (
    <div
      data-bookmark-id={item.id}
      className='group relative flex min-w-0 flex-col items-center gap-2'
    >
      <button
        type='button'
        draggable={!selectMode && dragEnabled}
        title={item.url}
        onClick={() => (selectMode ? onToggleSelect() : onOpen())}
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
        onDragOver={onDragOver}
        onDrop={onDrop}
        className={cn(
          'relative grid size-[72px] cursor-pointer place-items-center overflow-hidden rounded-2xl',
          'bg-gradient-to-b from-card to-muted/60 ring-1 ring-border/50 shadow-sm',
          'transition-[transform,box-shadow] duration-150 motion-reduce:transition-none',
          'hover:-translate-y-0.5 hover:ring-border hover:shadow-lg motion-reduce:hover:translate-y-0',
          'focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none',
          solid && 'from-transparent to-transparent',
          selected
            ? 'ring-2 ring-primary shadow-md'
            : dragging
              ? 'opacity-40'
              : hovered && 'ring-2 ring-primary/60',
        )}
      >
        <span
          className={cn(
            'overflow-hidden',
            solid ? 'size-full rounded-2xl' : 'size-10 rounded-xl',
          )}
        >
          <BookmarkGlyph item={item} />
        </span>
        {item.pinned && (
          <span className='absolute right-1 bottom-1 grid size-3.5 place-items-center rounded-full bg-background/85 shadow-xs'>
            <Pin className='size-2 text-primary' aria-hidden='true' />
          </span>
        )}
      </button>

      {selectMode ? (
        <button
          type='button'
          aria-label={t('Bookmark-Select')}
          aria-pressed={selected}
          onClick={onToggleSelect}
          className={cn(
            'absolute -top-1 -right-1 grid size-5 cursor-pointer place-items-center rounded-full border shadow-sm transition-colors',
            selected
              ? 'border-primary bg-primary text-primary-foreground'
              : 'border-border bg-background/95 text-transparent hover:border-primary/60',
          )}
        >
          <Check className='size-3' aria-hidden='true' />
        </button>
      ) : (
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <button
                type='button'
                aria-label={t('Bookmark-Edit')}
                className={cn(
                  'absolute -top-1 -right-1 grid size-5 cursor-pointer place-items-center rounded-full',
                  'border border-border/70 bg-background text-muted-foreground shadow-sm',
                  'opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100',
                  'hover:text-foreground',
                )}
              >
                <MoreHorizontal className='size-3' aria-hidden='true' />
              </button>
            }
          />
          <DropdownMenuContent align='end' className='w-36'>
            <DropdownMenuItem onClick={onEdit}>
              <Pencil className='size-3.5' aria-hidden='true' />
              {t('Bookmark-Edit')}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={onTogglePin}>
              <Pin className='size-3.5' aria-hidden='true' />
              {item.pinned ? t('Bookmark-Unpin') : t('Bookmark-Pin')}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant='destructive' onClick={onDelete}>
              <Trash2 className='size-3.5' aria-hidden='true' />
              {t('Bookmark-Delete')}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}

      <span
        className='line-clamp-2 h-8 w-full text-center text-[11px] leading-4 text-foreground/80'
        title={item.title || hostOf(item.url)}
      >
        {item.title || hostOf(item.url)}
      </span>
    </div>
  );
};
