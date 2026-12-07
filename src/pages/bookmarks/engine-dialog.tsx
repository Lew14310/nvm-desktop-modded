import { Link2, Trash2, Type } from 'lucide-react';
import { useState } from 'react';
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

import { colorFor } from './colors';
import type { SearchEngine } from './engines';

type Props = {
  engine: SearchEngine | null;
  onClose: () => void;
  onSave: (engine: SearchEngine) => void;
  onDelete: (id: string) => void;
};

export const EngineDialog: React.FC<Props> = ({
  engine,
  onClose,
  onSave,
  onDelete,
}) => {
  const { t } = useTranslation();
  const [name, setName] = useState(engine?.name ?? '');
  const [url, setUrl] = useState(engine?.url ?? '');
  const [icon, setIcon] = useState(engine?.icon ?? '');

  const submit = () => {
    const trimmed = url.trim();
    if (!name.trim() || !trimmed) {
      toast.error(t('Bookmark-Engine-Required'));
      return;
    }
    onSave({
      id: engine?.id ?? `e${Date.now()}`,
      name: name.trim(),
      url: trimmed,
      icon: icon.trim(),
      color: engine?.color ?? colorFor(name.trim() || trimmed),
    });
    onClose();
    toast.success(t('Bookmark-Saved'));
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
            {engine
              ? t('Bookmark-Engine-Edit-Title')
              : t('Bookmark-Engine-Title')}
          </DialogTitle>
          <DialogDescription>{t('Bookmark-Engine-Url-Hint')}</DialogDescription>
        </DialogHeader>

        <div className='grid gap-2.5'>
          <div className='flex items-center gap-2'>
            <span
              className='grid size-10 shrink-0 place-items-center overflow-hidden rounded-xl text-sm font-semibold text-white'
              style={{ backgroundColor: engine?.color ?? colorFor(name) }}
            >
              {icon ? (
                <img
                  src={icon}
                  alt=''
                  className='size-full object-contain'
                  referrerPolicy='no-referrer'
                />
              ) : (
                (name.trim() || '?').slice(0, 1).toUpperCase()
              )}
            </span>
            <div className='grid flex-1 gap-2'>
              <div className='relative'>
                <Type
                  className='pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground'
                  aria-hidden='true'
                />
                <Input
                  autoFocus
                  value={name}
                  placeholder={t('Bookmark-Engine-Name')}
                  aria-label={t('Bookmark-Engine-Name')}
                  className='h-8 pl-8 text-xs'
                  onChange={(event) => setName(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') submit();
                  }}
                />
              </div>
            </div>
          </div>

          <div className='relative'>
            <Link2
              className='pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground'
              aria-hidden='true'
            />
            <Input
              value={url}
              placeholder='https://www.google.com/search?q=%s'
              aria-label={t('Bookmark-Engine-Url')}
              className='h-8 pl-8 text-xs'
              onChange={(event) => setUrl(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') submit();
              }}
            />
          </div>

          <div className='relative'>
            <Input
              value={icon}
              placeholder={t('Bookmark-Engine-Icon')}
              aria-label={t('Bookmark-Engine-Icon')}
              className='h-8 text-xs'
              onChange={(event) => setIcon(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') submit();
              }}
            />
          </div>

          <p className='text-[11px] leading-4 text-muted-foreground'>
            {t('Bookmark-Engine-Url-Hint')}
          </p>
        </div>

        <DialogFooter className={cn(engine && 'sm:justify-between')}>
          {engine && (
            <Button
              variant='ghost'
              className='text-destructive hover:text-destructive'
              onClick={() => {
                onDelete(engine.id);
                onClose();
              }}
            >
              <Trash2 className='size-3.5' aria-hidden='true' />
              {t('Bookmark-Delete')}
            </Button>
          )}
          <div className='flex gap-2'>
            <Button variant='ghost' onClick={onClose}>
              {t('Cancel')}
            </Button>
            <Button onClick={submit}>{t('Bookmark-Done')}</Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
