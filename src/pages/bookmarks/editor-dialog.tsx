import { open as openDialog } from '@tauri-apps/plugin-dialog';
import { ImagePlus, Link2, LoaderCircle, Type } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
} from '@/components/ui';
import { cn } from '@/lib/utils';
import { bookmarkIconDataUrl, bookmarkUpsert } from '@/services/cmds';

import { colorFor, TILE_COLORS } from './colors';
import { BookmarkGlyph, hostOf } from './tile';

type IconMode = 'auto' | 'online' | 'color' | 'upload';

const MODES: IconMode[] = ['auto', 'online', 'color', 'upload'];

const MODE_LABEL: Record<IconMode, string> = {
  auto: 'Bookmark-Icon-Auto',
  online: 'Bookmark-Icon-Online',
  color: 'Bookmark-Icon-Color',
  upload: 'Bookmark-Icon-Upload',
};

interface FormState {
  url: string;
  title: string;
  icon: string;
  iconType: IconMode;
  color: string;
  iconText: string;
}

const blankForm = (): FormState => ({
  url: '',
  title: '',
  icon: '',
  iconType: 'auto',
  color: TILE_COLORS[Math.floor(Math.random() * TILE_COLORS.length)],
  iconText: '',
});

const IMAGE_EXTENSIONS = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'svg'];

/** 本地图标没必要存原图，等比缩到 96px 再转 data URL */
async function shrinkImage(dataUrl: string, size = 96) {
  const image = new Image();
  await new Promise<void>((resolve, reject) => {
    image.onload = () => resolve();
    image.onerror = () => reject(new Error('decode failed'));
    image.src = dataUrl;
  });
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return dataUrl;
  const scale = Math.min(size / image.width, size / image.height, 1);
  const width = Math.max(1, Math.round(image.width * scale));
  const height = Math.max(1, Math.round(image.height * scale));
  ctx.drawImage(image, (size - width) / 2, (size - height) / 2, width, height);
  return canvas.toDataURL('image/png');
}

type Props = {
  item: Nvmd.Bookmark | null;
  onClose: () => void;
  onSaved: (items: Nvmd.Bookmark[]) => void;
};

/** 每次打开都是新实例，表单直接从 item 初始化，不靠 effect 回填 */
export const BookmarkEditor: React.FC<Props> = ({ item, onClose, onSaved }) => {
  const { t } = useTranslation();
  const [form, setForm] = useState<FormState>(() =>
    item
      ? {
          url: item.url,
          title: item.title,
          icon: item.icon,
          iconType: (item.iconType || 'auto') as IconMode,
          color: item.color || TILE_COLORS[0],
          iconText: item.iconText || '',
        }
      : blankForm(),
  );
  const [saving, setSaving] = useState(false);
  const [picking, setPicking] = useState(false);

  const preview = useMemo<Nvmd.Bookmark>(
    () => ({
      id: item?.id ?? 'preview',
      title: form.title || hostOf(form.url) || 'link',
      url: form.url || 'https://example.com',
      icon: form.icon,
      iconType: form.iconType,
      color: form.color,
      iconText: form.iconText,
      folder: '',
      pinned: item?.pinned ?? false,
      sort: item?.sort ?? 0,
      created: item?.created ?? 0,
    }),
    [form, item],
  );

  const pickImage = async () => {
    const picked = await openDialog({
      multiple: false,
      filters: [{ name: 'Image', extensions: IMAGE_EXTENSIONS }],
    });
    if (typeof picked !== 'string') return;
    setPicking(true);
    try {
      const raw = await bookmarkIconDataUrl(picked);
      const small = await shrinkImage(raw);
      setForm((prev) => ({ ...prev, icon: small, iconType: 'upload' }));
    } catch (error) {
      toast.error(String(error));
    } finally {
      setPicking(false);
    }
  };

  const submit = async () => {
    if (!form.url.trim()) {
      toast.error(t('Bookmark-Url-Required'));
      return;
    }
    setSaving(true);
    try {
      const next = await bookmarkUpsert({
        id: item?.id ?? '',
        title: form.title,
        url: form.url,
        icon: form.icon,
        iconType: form.iconType,
        color: form.color,
        iconText: form.iconText,
        folder: item?.folder ?? '',
        pinned: item?.pinned ?? false,
        sort: item?.sort ?? 0,
        created: item?.created ?? 0,
      });
      onSaved(next);
      onClose();
      toast.success(t('Bookmark-Saved'));
    } catch (error) {
      toast.error(String(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogContent className='sm:max-w-sm'>
        <DialogHeader>
          <DialogTitle>
            {item ? t('Bookmark-Edit') : t('Bookmark-Add')}
          </DialogTitle>
          <DialogDescription className='sr-only'>
            {t('Bookmark-Add')}
          </DialogDescription>
        </DialogHeader>

        <div className='grid gap-2.5'>
          <div className='relative'>
            <Link2
              className='pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground'
              aria-hidden='true'
            />
            <Input
              autoFocus
              value={form.url}
              placeholder='https://example.com'
              aria-label={t('Bookmark-Url')}
              className='h-9 pl-8'
              onChange={(event) =>
                setForm((prev) => ({ ...prev, url: event.target.value }))
              }
              onKeyDown={(event) => {
                if (event.key === 'Enter') void submit();
              }}
            />
          </div>

          <div className='relative'>
            <Type
              className='pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground'
              aria-hidden='true'
            />
            <Input
              value={form.title}
              placeholder={t('Bookmark-Name-Placeholder')}
              aria-label={t('Bookmark-Name')}
              className='h-9 pl-8'
              onChange={(event) =>
                setForm((prev) => ({ ...prev, title: event.target.value }))
              }
              onKeyDown={(event) => {
                if (event.key === 'Enter') void submit();
              }}
            />
          </div>

          {/* icon mode switch */}
          <div
            role='tablist'
            aria-label={t('Bookmark-Icon')}
            className='mt-1 flex gap-0.5 rounded-lg bg-surface-40 p-0.5'
          >
            {MODES.map((mode) => (
              <button
                key={mode}
                type='button'
                role='tab'
                aria-selected={form.iconType === mode}
                onClick={() => setForm((prev) => ({ ...prev, iconType: mode }))}
                className={cn(
                  'h-7 flex-1 cursor-pointer rounded-md text-xs transition-colors',
                  form.iconType === mode
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {t(MODE_LABEL[mode])}
              </button>
            ))}
          </div>

          {/* live preview */}
          <div className='flex justify-center py-1'>
            <div
              className={cn(
                'grid size-14 place-items-center overflow-hidden rounded-2xl',
                form.iconType === 'color'
                  ? 'bg-transparent'
                  : 'bg-surface-40 ring-1 ring-border/50',
              )}
              style={
                form.iconType === 'color'
                  ? { backgroundColor: form.color || colorFor(form.url) }
                  : undefined
              }
            >
              <span
                className={cn(
                  'grid size-9 place-items-center overflow-hidden',
                  form.iconType === 'color' && 'size-full',
                )}
              >
                <BookmarkGlyph item={preview} />
              </span>
            </div>
          </div>

          {form.iconType === 'auto' && (
            <p className='text-center text-[11px] text-muted-foreground'>
              {t('Bookmark-Icon-Auto-Hint')}
            </p>
          )}

          {form.iconType === 'online' && (
            <div className='grid gap-1'>
              <Input
                value={form.icon}
                placeholder='https://example.com/logo.png'
                aria-label={t('Bookmark-Icon')}
                className='h-8 text-xs'
                onChange={(event) =>
                  setForm((prev) => ({ ...prev, icon: event.target.value }))
                }
              />
              <span className='text-[11px] text-muted-foreground'>
                {t('Bookmark-Icon-Online-Hint')}
              </span>
            </div>
          )}

          {form.iconType === 'color' && (
            <div className='grid gap-2'>
              <div className='grid grid-cols-9 gap-1.5'>
                {TILE_COLORS.map((color) => (
                  <button
                    key={color}
                    type='button'
                    aria-label={color}
                    onClick={() => setForm((prev) => ({ ...prev, color }))}
                    className={cn(
                      'size-5 cursor-pointer rounded-full ring-offset-1 ring-offset-background transition-transform hover:scale-110',
                      form.color === color
                        ? 'ring-2 ring-foreground/70'
                        : 'ring-1 ring-border/50',
                    )}
                    style={{ backgroundColor: color }}
                  />
                ))}
                <label
                  className='relative size-5 cursor-pointer rounded-full ring-1 ring-border/50'
                  style={{
                    background:
                      'conic-gradient(#f43f5e,#f59e0b,#84cc16,#06b6d4,#6366f1,#d946ef,#f43f5e)',
                  }}
                  title={t('Bookmark-Icon')}
                >
                  <input
                    type='color'
                    value={form.color}
                    aria-label={t('Bookmark-Icon')}
                    className='absolute inset-0 cursor-pointer opacity-0'
                    onChange={(event) =>
                      setForm((prev) => ({
                        ...prev,
                        color: event.target.value,
                      }))
                    }
                  />
                </label>
              </div>

              <div className='relative'>
                <Type
                  className='pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground'
                  aria-hidden='true'
                />
                <Input
                  value={form.iconText}
                  maxLength={2}
                  placeholder={t('Bookmark-Icon-Text-Hint')}
                  aria-label={t('Bookmark-Icon-Text')}
                  className='h-8 pl-8 text-xs'
                  onChange={(event) =>
                    setForm((prev) => ({
                      ...prev,
                      iconText: event.target.value,
                    }))
                  }
                />
              </div>
            </div>
          )}

          {form.iconType === 'upload' && (
            <div className='grid gap-2'>
              <Button
                variant='ghost'
                size='sm'
                className='h-8 justify-center gap-1.5 border border-dashed border-border/70 text-xs'
                disabled={picking}
                onClick={() => void pickImage()}
              >
                {picking ? (
                  <LoaderCircle
                    className='size-3.5 animate-spin motion-reduce:animate-none'
                    aria-hidden='true'
                  />
                ) : (
                  <ImagePlus className='size-3.5' aria-hidden='true' />
                )}
                {t('Bookmark-Icon-Pick')}
              </Button>
              <span className='text-center text-[11px] text-muted-foreground'>
                {t('Bookmark-Icon-Upload-Hint')}
              </span>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant='ghost' onClick={onClose}>
            {t('Cancel')}
          </Button>
          <Button disabled={saving} onClick={() => void submit()}>
            {saving ? (
              <LoaderCircle
                className='size-3.5 animate-spin motion-reduce:animate-none'
                aria-hidden='true'
              />
            ) : null}
            {t('Bookmark-Done')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
