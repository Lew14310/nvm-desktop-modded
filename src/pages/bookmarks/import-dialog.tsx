import { LoaderCircle } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import {
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui';
import { bookmarkChromeProfiles, bookmarkImport } from '@/services/cmds';

type Props = {
  onClose: () => void;
  onImported: (items: Nvmd.Bookmark[]) => void;
};

/** 打开即扫描，关掉就卸载，扫描结果不用手动清空 */
export const ImportDialog: React.FC<Props> = ({ onClose, onImported }) => {
  const { t } = useTranslation();
  const [profiles, setProfiles] = useState<Nvmd.BookmarkProfile[]>([]);
  const [scanning, setScanning] = useState(true);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [importing, setImporting] = useState(false);

  useEffect(() => {
    let alive = true;
    bookmarkChromeProfiles()
      .then((found) => {
        if (!alive) return;
        setProfiles(found);
        // 默认勾选书签最多的那个 profile
        const best = [...found].sort((a, b) => b.count - a.count)[0];
        setPicked(best ? new Set([best.path]) : new Set());
      })
      .catch((error: unknown) => {
        if (alive) toast.error(String(error));
      })
      .finally(() => {
        if (alive) setScanning(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  const runImport = async () => {
    if (!picked.size) return;
    setImporting(true);
    try {
      const summary = await bookmarkImport([...picked]);
      onImported(summary.items);
      onClose();
      toast.success(
        t('Bookmark-Import-Done', {
          added: summary.added,
          skipped: summary.skipped,
        }),
      );
    } catch (error) {
      toast.error(String(error));
    } finally {
      setImporting(false);
    }
  };

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogContent className='sm:max-w-md'>
        <DialogHeader>
          <DialogTitle>{t('Bookmark-Import-Title')}</DialogTitle>
          <DialogDescription>{t('Bookmark-Import-Desc')}</DialogDescription>
        </DialogHeader>

        <div className='scrollbar-hidden max-h-64 min-h-16 overflow-y-auto rounded-lg border border-border/60'>
          {scanning ? (
            <div className='flex h-16 items-center justify-center gap-2 text-xs text-muted-foreground'>
              <LoaderCircle
                className='size-3.5 animate-spin motion-reduce:animate-none'
                aria-hidden='true'
              />
              {t('Bookmark-Import-Scanning')}
            </div>
          ) : profiles.length ? (
            <ul className='divide-y divide-border/50'>
              {profiles.map((profile) => (
                <li key={profile.path}>
                  <label className='flex cursor-pointer items-center gap-2.5 px-2.5 py-2 hover:bg-muted/40'>
                    <Checkbox
                      checked={picked.has(profile.path)}
                      onCheckedChange={() =>
                        setPicked((prev) => {
                          const next = new Set(prev);
                          if (next.has(profile.path)) next.delete(profile.path);
                          else next.add(profile.path);
                          return next;
                        })
                      }
                    />
                    <span className='min-w-0 flex-1'>
                      <span className='block truncate text-xs font-medium'>
                        {profile.browser} · {profile.profile}
                      </span>
                      <span className='block truncate text-[10px] text-muted-foreground'>
                        {profile.path}
                      </span>
                    </span>
                    <span className='shrink-0 text-[11px] text-muted-foreground tabular-nums'>
                      {profile.count}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          ) : (
            <div className='flex h-16 items-center justify-center px-4 text-center text-xs text-muted-foreground'>
              {t('Bookmark-Import-Empty')}
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant='ghost' onClick={onClose}>
            {t('Cancel')}
          </Button>
          <Button
            disabled={importing || !picked.size}
            onClick={() => void runImport()}
          >
            {importing ? (
              <LoaderCircle
                className='size-3.5 animate-spin motion-reduce:animate-none'
                aria-hidden='true'
              />
            ) : null}
            {t('Bookmark-Import-Run')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
